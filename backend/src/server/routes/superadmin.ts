import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db/store.ts';
import {
  type AuthenticatedRequest,
  getClientIp,
  requireAuth,
  requireSuperAdmin,
} from '../middleware/security.ts';
import { emitToTenant } from '../realtime/socket.ts';
import { recordAuditLog } from '../services/activity.ts';
import {
  deleteGovernmentProof,
  GovernmentProofError,
  readGovernmentProof,
} from '../services/governmentProof.ts';

const router = Router();

const updateTenantStatusSchema = z.object({
  status: z.enum(['active', 'suspended']),
});

const reviewGovernmentProofSchema = z.object({
  status: z.enum(['approved', 'rejected']),
});

// GET /api/superadmin/government-proofs — Pending business license metadata
router.get('/government-proofs', requireAuth, requireSuperAdmin, async (_req, res) => {
  const proofs = await db.find('governmentProofs', {
    subjectType: 'company',
    status: 'pending',
  });
  const items = await Promise.all(
    proofs.map(async (proof) => {
      const [tenant, owner] = await Promise.all([
        db.findById('tenants', proof.subjectId),
        db.findOne('users', { tenantId: proof.tenantId, roleSlug: 'company_owner' }),
      ]);
      return {
        _id: proof._id,
        tenantId: proof.tenantId,
        companyName: tenant?.name || 'Company',
        ownerEmail: owner?.email || '',
        uploadedAt: proof.uploadedAt,
      };
    })
  );
  res.json({ proofs: items });
});

// GET /api/superadmin/government-proofs/:id/file — Download pending company license
router.get('/government-proofs/:id/file', requireAuth, requireSuperAdmin, async (req, res) => {
  const proof = await db.findById('governmentProofs', String(req.params.id));
  if (!proof || proof.subjectType !== 'company' || proof.status !== 'pending') {
    res.status(404).json({ error: 'Pending company proof not found.' });
    return;
  }
  if (!proof.storageKey) {
    res.status(410).json({ error: 'This document has already been deleted.' });
    return;
  }
  try {
    const contents = await readGovernmentProof(proof.storageKey);
    res.setHeader('Cache-Control', 'no-store, private');
    res.setHeader('Pragma', 'no-cache');
    res.json({
      mimeType: proof.mimeType,
      downloadName: 'company-business-license',
      contentBase64: contents.toString('base64'),
    });
  } catch (err) {
    if (err instanceof GovernmentProofError) {
      res.status(err.statusCode).json({ error: err.message });
      return;
    }
    console.error('[TenantOS] Company proof download failed:', err);
    res.status(500).json({ error: 'Could not read the encrypted business license.' });
  }
});

// PATCH /api/superadmin/government-proofs/:id/review — Approve/reject and delete the license file
router.patch('/government-proofs/:id/review', requireAuth, requireSuperAdmin, async (req: AuthenticatedRequest, res) => {
  const parsed = reviewGovernmentProofSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Review status must be approved or rejected.' });
    return;
  }
  const proof = await db.findById('governmentProofs', String(req.params.id));
  if (!proof || proof.subjectType !== 'company' || proof.status !== 'pending') {
    res.status(404).json({ error: 'Pending company proof not found.' });
    return;
  }
  if (!proof.storageKey) {
    res.status(410).json({ error: 'This document has already been deleted.' });
    return;
  }
  const tenant = await db.findById('tenants', proof.subjectId);
  if (!tenant || tenant._id !== proof.tenantId) {
    res.status(404).json({ error: 'Company workspace not found.' });
    return;
  }

  try {
    await deleteGovernmentProof(proof.storageKey);
  } catch (err) {
    console.error('[TenantOS] Company proof deletion failed:', err);
    res.status(500).json({ error: 'Could not delete the reviewed business license.' });
    return;
  }

  const reviewedAt = new Date().toISOString();
  await db.updateById('governmentProofs', proof._id, {
    status: parsed.data.status,
    storageKey: null,
    reviewedBy: req.user!._id,
    reviewedAt,
  });
  const updatedTenant = await db.updateById('tenants', tenant._id, {
    verificationStatus: parsed.data.status,
    updatedAt: reviewedAt,
  });

  await recordAuditLog({
    tenantId: tenant._id,
    userId: req.user!._id,
    userEmail: req.user!.email,
    userName: req.user!.fullName,
    action: `company.government_proof_${parsed.data.status}`,
    targetResource: 'government_proof',
    targetId: proof._id,
    ipAddress: getClientIp(req),
    metadata: { subjectType: 'company', status: parsed.data.status },
  });
  if (updatedTenant) emitToTenant(tenant._id, 'tenant:updated', updatedTenant);
  res.json({ message: `Business license ${parsed.data.status}. The uploaded file was deleted.` });
});

// GET /api/superadmin/overview — Strictly authorized platform-wide analytics
router.get('/overview', requireAuth, requireSuperAdmin, async (_req, res) => {
  const [tenants, users, subscriptions, plans, auditLogs, invitations] = await Promise.all([
    db.find('tenants', {}, { sort: { field: 'createdAt', order: 'desc' } }),
    db.find('users', {}),
    db.find('subscriptions', {}),
    db.find('plans', {}, { sort: { field: 'sortOrder', order: 'asc' } }),
    db.find('auditLogs', {}, { sort: { field: 'createdAt', order: 'desc' }, limit: 40 }),
    db.find('invitations', {}),
  ]);

  const planMap = new Map(plans.map((p) => [p.code, p]));
  let estimatedMrr = 0;
  const planCounts: Record<string, number> = { free: 0, starter: 0, professional: 0, enterprise: 0 };

  for (const sub of subscriptions) {
    planCounts[sub.planCode] = (planCounts[sub.planCode] || 0) + 1;
    const plan = planMap.get(sub.planCode);
    if (plan && sub.status === 'active') {
      estimatedMrr += sub.billingCycle === 'annual' ? plan.annualPrice : plan.monthlyPrice;
    }
  }

  const tenantSummaries = tenants.map((t) => {
    const tenantUsers = users.filter((u) => u.tenantId === t._id);
    const owner = tenantUsers.find((u) => u.roleSlug === 'company_owner') || null;
    const sub = subscriptions.find((s) => s.tenantId === t._id);
    return {
      ...t,
      ownerName: owner?.fullName || 'Not assigned',
      ownerEmail: owner?.email || '',
      ownerVerified: owner?.isVerified || false,
      ownerStatus: owner?.status || 'pending',
      userCount: tenantUsers.length,
      activeUserCount: tenantUsers.filter((u) => u.status === 'active' && u.isVerified).length,
      subscriptionStatus: sub?.status || 'active',
      billingCycle: sub?.billingCycle || 'monthly',
    };
  });

  res.json({
    metrics: {
      totalTenants: tenants.length,
      activeTenants: tenants.filter((t) => t.status === 'active').length,
      suspendedTenants: tenants.filter((t) => t.status === 'suspended').length,
      totalUsers: users.length,
      activeUsers: users.filter((u) => u.status === 'active' && u.isVerified).length,
      pendingInvitations: invitations.filter((i) => i.status === 'pending').length,
      estimatedMockMrr: estimatedMrr,
      dbMode: db.getMode(),
    },
    planDistribution: Object.entries(planCounts).map(([code, count]) => ({
      plan: planMap.get(code as any)?.name || code,
      count,
    })),
    tenants: tenantSummaries,
    platformUsers: users
      .filter((u) => !u.isSuperAdmin)
      .map((u) => ({
        _id: u._id,
        fullName: u.fullName,
        email: u.email,
        roleName: u.roleName,
        roleSlug: u.roleSlug,
        department: u.department,
        jobTitle: u.jobTitle,
        status: u.status,
        isVerified: u.isVerified,
        verificationStatus: u.verificationStatus,
        tenantName: tenants.find((t) => t._id === u.tenantId)?.name || 'Unknown Company',
        lastLoginAt: u.lastLoginAt,
        createdAt: u.createdAt,
      })),
    recentPlatformAudit: auditLogs.slice(0, 25),
  });
});

// PATCH /api/superadmin/tenants/:tenantId/status — Suspend or reactivate a tenant workspace
router.patch('/tenants/:tenantId/status', requireAuth, requireSuperAdmin, async (req: AuthenticatedRequest, res) => {
  const parsed = updateTenantStatusSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Status must be active or suspended.' });
    return;
  }

  const tenantId = String(req.params.tenantId);
  const tenant = await db.findById('tenants', tenantId);
  if (!tenant) {
    res.status(404).json({ error: 'Tenant not found.' });
    return;
  }

  const updated = await db.updateById('tenants', tenantId, {
    status: parsed.data.status,
    updatedAt: new Date().toISOString(),
  });

  await recordAuditLog({
    tenantId,
    userId: req.user!._id,
    userEmail: req.user!.email,
    userName: req.user!.fullName,
    action: `platform.tenant_${parsed.data.status}`,
    targetResource: 'tenant',
    targetId: tenantId,
    ipAddress: getClientIp(req),
    metadata: { tenantName: tenant.name, status: parsed.data.status },
  });

  emitToTenant(tenantId, 'tenant:status_changed', { status: parsed.data.status });
  res.json({ tenant: updated });
});

export default router;
