import crypto from 'crypto';
import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db/store.ts';
import {
  type AuthenticatedRequest,
  getClientIp,
  requireAuth,
  requirePermission,
  requireTenant,
} from '../middleware/security.ts';
import { emitToTenant } from '../realtime/socket.ts';
import { createNotification, recordAuditLog } from '../services/activity.ts';

const router = Router();

const changePlanSchema = z.object({
  planCode: z.enum(['free', 'starter', 'professional', 'enterprise']),
  billingCycle: z.enum(['monthly', 'annual']).default('monthly'),
});

// GET /api/billing/plans — Publicly viewable plan catalog
router.get('/plans', async (_req, res) => {
  const plans = await db.find('plans', {}, { sort: { field: 'sortOrder', order: 'asc' } });
  res.json({ plans });
});

// GET /api/billing/subscription — Tenant-isolated subscription, limits, and current usage
router.get('/subscription', requireAuth, requireTenant, requirePermission('subscription:read'), async (req: AuthenticatedRequest, res) => {
  const tenantId = req.tenantId!;
  const [subscription, plans, users, roles, settings] = await Promise.all([
    db.findOne('subscriptions', { tenantId }),
    db.find('plans', {}, { sort: { field: 'sortOrder', order: 'asc' } }),
    db.find('users', { tenantId }),
    db.find('roles', { tenantId }),
    db.findOne('tenantSettings', { tenantId }),
  ]);

  const currentPlan = plans.find((p) => p.code === (subscription?.planCode || 'free')) || plans[0];

  res.json({
    subscription,
    plan: currentPlan,
    plans,
    usage: {
      usersUsed: users.length,
      usersLimit: currentPlan?.limits.maxUsers ?? 5,
      workspacesUsed: settings?.workspaces.length ?? 1,
      workspacesLimit: currentPlan?.limits.maxWorkspaces ?? 1,
      customRolesUsed: roles.filter((r) => !r.isSystem).length,
      customRolesLimit: currentPlan?.limits.maxCustomRoles ?? 0,
    },
  });
});

// POST /api/billing/subscription/change — Upgrade/downgrade using clearly labeled Mock Billing provider
router.post('/subscription/change', requireAuth, requireTenant, requirePermission('subscription:manage'), async (req: AuthenticatedRequest, res) => {
  const parsed = changePlanSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid plan selection.' });
    return;
  }

  const tenantId = req.tenantId!;
  const [subscription, targetPlan, users, roles, settings] = await Promise.all([
    db.findOne('subscriptions', { tenantId }),
    db.findOne('plans', { code: parsed.data.planCode }),
    db.find('users', { tenantId }),
    db.find('roles', { tenantId }),
    db.findOne('tenantSettings', { tenantId }),
  ]);

  if (!subscription || !targetPlan) {
    res.status(404).json({ error: 'Subscription or target plan not found.' });
    return;
  }

  // Enforce downgrade safety checks
  if (users.length > targetPlan.limits.maxUsers) {
    res.status(400).json({
      error: `Cannot downgrade to ${targetPlan.name}: you currently have ${users.length} users, exceeding the ${targetPlan.limits.maxUsers}-user limit.`,
    });
    return;
  }
  const workspacesCount = settings?.workspaces.length ?? 1;
  if (workspacesCount > targetPlan.limits.maxWorkspaces) {
    res.status(400).json({
      error: `Cannot downgrade to ${targetPlan.name}: you have ${workspacesCount} workspaces, exceeding the ${targetPlan.limits.maxWorkspaces}-workspace limit.`,
    });
    return;
  }
  const customRolesCount = roles.filter((r) => !r.isSystem).length;
  if (customRolesCount > targetPlan.limits.maxCustomRoles) {
    res.status(400).json({
      error: `Cannot downgrade to ${targetPlan.name}: remove custom roles (${customRolesCount} active, limit ${targetPlan.limits.maxCustomRoles}).`,
    });
    return;
  }

  const now = new Date();
  const nowIso = now.toISOString();
  const durationDays = parsed.data.billingCycle === 'annual' ? 365 : 30;
  const expiresAt = new Date(now.getTime() + durationDays * 24 * 60 * 60 * 1000).toISOString();
  const amount =
    parsed.data.billingCycle === 'annual' ? targetPlan.annualPrice * 12 : targetPlan.monthlyPrice;

  const historyEntry = {
    changedAt: nowIso,
    fromPlan: subscription.planCode,
    toPlan: targetPlan.code,
    amount,
    billingCycle: parsed.data.billingCycle,
    changedBy: req.user!.email,
    note: `Mock payment simulation (${parsed.data.billingCycle} billing — no real charge processed)`,
    mockTransactionId: `MOCK-TXN-${crypto.randomBytes(5).toString('hex').toUpperCase()}`,
  };

  const updatedSub = await db.updateById('subscriptions', subscription._id, {
    planCode: targetPlan.code,
    billingCycle: parsed.data.billingCycle,
    status: 'active',
    startedAt: nowIso,
    expiresAt,
    history: [historyEntry, ...subscription.history].slice(0, 30),
    updatedAt: nowIso,
  });

  await db.updateById('tenants', tenantId, {
    planCode: targetPlan.code,
    updatedAt: nowIso,
  });

  await recordAuditLog({
    tenantId,
    userId: req.user!._id,
    userEmail: req.user!.email,
    userName: req.user!.fullName,
    action: 'subscription.changed',
    targetResource: 'subscription',
    targetId: subscription._id,
    ipAddress: getClientIp(req),
    metadata: {
      fromPlan: subscription.planCode,
      toPlan: targetPlan.code,
      billingCycle: parsed.data.billingCycle,
      mockAmountUsd: amount,
    },
  });

  await createNotification({
    tenantId,
    userId: null,
    type: 'subscription',
    title: `Plan Updated to ${targetPlan.name}`,
    message: `${req.user!.fullName} switched the organization to ${targetPlan.name} (${parsed.data.billingCycle}, mock billing).`,
    linkView: 'subscription',
  });

  emitToTenant(tenantId, 'subscription:updated', {
    subscription: updatedSub,
    plan: targetPlan,
  });

  res.json({
    subscription: updatedSub,
    plan: targetPlan,
    message: `Subscription updated to ${targetPlan.name} via development mock billing (no real payment charged).`,
  });
});

export default router;
