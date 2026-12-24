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
import { emitToTenant, getOnlineUserCount } from '../realtime/socket.ts';
import { recordAuditLog } from '../services/activity.ts';

const router = Router();

const updateTenantSchema = z.object({
  name: z.string().trim().min(2).max(120),
  industry: z.string().trim().min(2).max(80),
  companySize: z.string().trim().min(1).max(40),
  website: z
    .string()
    .trim()
    .max(200)
    .refine(
      (val) => val === '' || /^https?:\/\/[a-zA-Z0-9.-]+/.test(val),
      'Website must start with http:// or https://'
    ),
  country: z.string().trim().min(2).max(80),
  timezone: z.string().trim().min(2).max(80),
});

const updateSettingsSchema = z.object({
  allowEmployeeInvitesByManagers: z.boolean(),
  enforceStrongPasswords: z.boolean(),
  sessionTimeoutMinutes: z.number().int().min(15).max(1440),
  webhookUrl: z
    .string()
    .trim()
    .max(240)
    .refine(
      (val) => val === '' || /^https:\/\/[a-zA-Z0-9.-]+/.test(val),
      'Webhook URL must use https://'
    ),
  notificationPreferences: z.object({
    emailOnInvite: z.boolean(),
    emailOnRoleChange: z.boolean(),
    emailOnBillingChange: z.boolean(),
    inAppRealtime: z.boolean(),
  }),
});

const createWorkspaceSchema = z.object({
  name: z.string().trim().min(2).max(80),
  region: z.enum(['us-east-1', 'us-west-2', 'eu-central-1', 'ap-southeast-1']),
  environment: z.enum(['production', 'staging', 'sandbox']),
});

// GET /api/tenants/current
router.get('/current', requireAuth, requireTenant, requirePermission('company:read'), async (req: AuthenticatedRequest, res) => {
  const tenant = await db.findById('tenants', req.tenantId!);
  const settings = await db.findOne('tenantSettings', { tenantId: req.tenantId! });
  res.json({ tenant, settings });
});

// PATCH /api/tenants/current
router.patch('/current', requireAuth, requireTenant, requirePermission('company:manage'), async (req: AuthenticatedRequest, res) => {
  const parsed = updateTenantSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid company details.' });
    return;
  }

  const updated = await db.updateById('tenants', req.tenantId!, {
    ...parsed.data,
    updatedAt: new Date().toISOString(),
  });

  await recordAuditLog({
    tenantId: req.tenantId!,
    userId: req.user!._id,
    userEmail: req.user!.email,
    userName: req.user!.fullName,
    action: 'company.updated',
    targetResource: 'tenant',
    targetId: req.tenantId!,
    ipAddress: getClientIp(req),
    metadata: { name: parsed.data.name, industry: parsed.data.industry },
  });

  emitToTenant(req.tenantId!, 'tenant:updated', updated);
  res.json({ tenant: updated });
});

// PATCH /api/tenants/settings
router.patch('/settings', requireAuth, requireTenant, requirePermission('settings:manage'), async (req: AuthenticatedRequest, res) => {
  const parsed = updateSettingsSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid settings.' });
    return;
  }

  const settings = await db.findOne('tenantSettings', { tenantId: req.tenantId! });
  if (!settings) {
    res.status(404).json({ error: 'Tenant settings not found.' });
    return;
  }

  const updated = await db.updateById('tenantSettings', settings._id, {
    ...parsed.data,
    updatedAt: new Date().toISOString(),
  });

  await recordAuditLog({
    tenantId: req.tenantId!,
    userId: req.user!._id,
    userEmail: req.user!.email,
    userName: req.user!.fullName,
    action: 'settings.updated',
    targetResource: 'tenantSettings',
    targetId: settings._id,
    ipAddress: getClientIp(req),
    metadata: { sessionTimeoutMinutes: parsed.data.sessionTimeoutMinutes },
  });

  res.json({ settings: updated });
});

// POST /api/tenants/workspaces — Enforces subscription workspace limit
router.post('/workspaces', requireAuth, requireTenant, requirePermission('company:manage'), async (req: AuthenticatedRequest, res) => {
  const parsed = createWorkspaceSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid workspace input.' });
    return;
  }

  const settings = await db.findOne('tenantSettings', { tenantId: req.tenantId! });
  const sub = await db.findOne('subscriptions', { tenantId: req.tenantId! });
  const plan = sub ? await db.findOne('plans', { code: sub.planCode }) : null;

  if (!settings || !plan) {
    res.status(404).json({ error: 'Workspace configuration unavailable.' });
    return;
  }

  if (settings.workspaces.length >= plan.limits.maxWorkspaces) {
    res.status(403).json({
      error: `Your ${plan.name} plan supports up to ${plan.limits.maxWorkspaces} workspace(s). Upgrade your plan to add more workspaces.`,
      code: 'PLAN_LIMIT_REACHED',
    });
    return;
  }

  const newWorkspace = {
    id: crypto.randomBytes(6).toString('hex'),
    name: parsed.data.name,
    region: parsed.data.region,
    environment: parsed.data.environment,
    createdAt: new Date().toISOString(),
  };

  const updated = await db.updateById('tenantSettings', settings._id, {
    workspaces: [...settings.workspaces, newWorkspace],
    updatedAt: new Date().toISOString(),
  });

  await recordAuditLog({
    tenantId: req.tenantId!,
    userId: req.user!._id,
    userEmail: req.user!.email,
    userName: req.user!.fullName,
    action: 'workspace.created',
    targetResource: 'workspace',
    targetId: newWorkspace.id,
    ipAddress: getClientIp(req),
    metadata: { name: newWorkspace.name, region: newWorkspace.region, environment: newWorkspace.environment },
  });

  res.status(201).json({ workspace: newWorkspace, settings: updated });
});

// DELETE /api/tenants/workspaces/:workspaceId
router.delete('/workspaces/:workspaceId', requireAuth, requireTenant, requirePermission('company:manage'), async (req: AuthenticatedRequest, res) => {
  const settings = await db.findOne('tenantSettings', { tenantId: req.tenantId! });
  if (!settings) {
    res.status(404).json({ error: 'Tenant settings not found.' });
    return;
  }
  if (settings.workspaces.length <= 1) {
    res.status(400).json({ error: 'Cannot remove the last remaining workspace.' });
    return;
  }

  const targetId = String(req.params.workspaceId);
  const exists = settings.workspaces.find((w) => w.id === targetId);
  if (!exists) {
    res.status(404).json({ error: 'Workspace not found.' });
    return;
  }

  const updated = await db.updateById('tenantSettings', settings._id, {
    workspaces: settings.workspaces.filter((w) => w.id !== targetId),
    updatedAt: new Date().toISOString(),
  });

  await recordAuditLog({
    tenantId: req.tenantId!,
    userId: req.user!._id,
    userEmail: req.user!.email,
    userName: req.user!.fullName,
    action: 'workspace.deleted',
    targetResource: 'workspace',
    targetId,
    ipAddress: getClientIp(req),
    metadata: { name: exists.name },
  });

  res.json({ settings: updated });
});

// GET /api/tenants/dashboard — Tenant-isolated analytics & KPIs
router.get('/dashboard', requireAuth, requireTenant, requirePermission('dashboard:view'), async (req: AuthenticatedRequest, res) => {
  const tenantId = req.tenantId!;
  const [users, invitations, roles, auditLogs, notifications, subscription, settings] = await Promise.all([
    db.find('users', { tenantId }),
    db.find('invitations', { tenantId }),
    db.find('roles', { tenantId }),
    db.find('auditLogs', { tenantId }, { sort: { field: 'createdAt', order: 'desc' }, limit: 100 }),
    db.find('notifications', { tenantId }, { sort: { field: 'createdAt', order: 'desc' }, limit: 10 }),
    db.findOne('subscriptions', { tenantId }),
    db.findOne('tenantSettings', { tenantId }),
  ]);

  const plan = subscription ? await db.findOne('plans', { code: subscription.planCode }) : null;

  const activeUsers = users.filter((u) => u.status === 'active' && u.isVerified).length;
  const suspendedUsers = users.filter((u) => u.status === 'suspended').length;
  const pendingInvitations = invitations.filter(
    (inv) => inv.status === 'pending' && new Date(inv.expiresAt).getTime() > Date.now()
  ).length;

  // Build 7-day activity series from real audit logs
  const today = new Date();
  const activitySeries: Array<{ date: string; label: string; events: number; logins: number }> = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(today.getTime() - i * 24 * 60 * 60 * 1000);
    const isoDay = d.toISOString().slice(0, 10);
    const label = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    const dayLogs = auditLogs.filter((l) => l.createdAt.slice(0, 10) === isoDay);
    activitySeries.push({
      date: isoDay,
      label,
      events: dayLogs.length,
      logins: dayLogs.filter((l) => l.action === 'auth.login').length,
    });
  }

  // Role breakdown from real tenant users
  const roleDistribution = roles.map((r) => ({
    role: r.name,
    count: users.filter((u) => u.roleId === r._id).length,
  }));

  const unreadNotifications = notifications.filter(
    (n) => !n.isRead && (n.userId === null || n.userId === req.user!._id)
  ).length;

  res.json({
    kpis: {
      totalUsers: users.length,
      activeUsers,
      suspendedUsers,
      onlineNow: getOnlineUserCount(tenantId),
      pendingInvitations,
      totalRoles: roles.length,
      customRoles: roles.filter((r) => !r.isSystem).length,
      workspacesCount: settings?.workspaces.length ?? 1,
      unreadNotifications,
      auditEventsLast30d: auditLogs.length,
    },
    usage: {
      usersUsed: users.length,
      usersLimit: plan?.limits.maxUsers ?? 5,
      workspacesUsed: settings?.workspaces.length ?? 1,
      workspacesLimit: plan?.limits.maxWorkspaces ?? 1,
      customRolesUsed: roles.filter((r) => !r.isSystem).length,
      customRolesLimit: plan?.limits.maxCustomRoles ?? 0,
    },
    subscription,
    plan,
    activitySeries,
    roleDistribution,
    recentActivity: auditLogs.slice(0, 8),
  });
});

export default router;
