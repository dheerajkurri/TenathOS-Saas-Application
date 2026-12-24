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

const router = Router();

const updateTenantStatusSchema = z.object({
  status: z.enum(['active', 'suspended']),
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
    const sub = subscriptions.find((s) => s.tenantId === t._id);
    return {
      ...t,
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
