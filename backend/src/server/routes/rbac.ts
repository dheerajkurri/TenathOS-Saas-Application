import { Router } from 'express';
import { z } from 'zod';
import type { PermissionKey } from '../../../../shared/types.ts';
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

const ALLOWED_TENANT_PERMISSIONS: PermissionKey[] = [
  'dashboard:view',
  'employees:read',
  'employees:invite',
  'employees:manage',
  'roles:read',
  'roles:manage',
  'company:read',
  'company:manage',
  'subscription:read',
  'subscription:manage',
  'audit:read',
  'notifications:read',
  'settings:manage',
];

const roleBodySchema = z.object({
  name: z.string().trim().min(2, 'Role name must be at least 2 characters').max(60),
  description: z.string().trim().max(240).default(''),
  level: z.number().int().min(5).max(80).default(40),
  permissions: z.array(z.string()).min(1, 'At least one permission is required'),
});

const updateRolePermissionsSchema = z.object({
  name: z.string().trim().min(2).max(60).optional(),
  description: z.string().trim().max(240).optional(),
  permissions: z.array(z.string()).min(1, 'At least one permission is required'),
});

// GET /api/rbac/permissions
router.get('/permissions', requireAuth, async (_req, res) => {
  const all = await db.find('permissions');
  const tenantPermissions = all.filter((p) => p.key !== 'platform:superadmin');
  res.json({ permissions: tenantPermissions });
});

// GET /api/rbac/roles — Lists roles scoped strictly to req.tenantId
router.get('/roles', requireAuth, requireTenant, requirePermission('roles:read'), async (req: AuthenticatedRequest, res) => {
  const [roles, users] = await Promise.all([
    db.find('roles', { tenantId: req.tenantId! }, { sort: { field: 'level', order: 'desc' } }),
    db.find('users', { tenantId: req.tenantId! }),
  ]);

  const enriched = roles.map((r) => ({
    ...r,
    memberCount: users.filter((u) => u.roleId === r._id).length,
  }));

  res.json({ roles: enriched });
});

// POST /api/rbac/roles — Create custom tenant role (enforces plan customRoles feature & limit)
router.post('/roles', requireAuth, requireTenant, requirePermission('roles:manage'), async (req: AuthenticatedRequest, res) => {
  const parsed = roleBodySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid role data.' });
    return;
  }

  const tenantId = req.tenantId!;
  const [sub, existingRoles] = await Promise.all([
    db.findOne('subscriptions', { tenantId }),
    db.find('roles', { tenantId }),
  ]);
  const plan = sub ? await db.findOne('plans', { code: sub.planCode }) : null;
  const customRoleCount = existingRoles.filter((r) => !r.isSystem).length;

  if (plan && (!plan.features.customRoles || customRoleCount >= plan.limits.maxCustomRoles)) {
    res.status(403).json({
      error: `Custom roles require Starter or higher (current plan limit: ${plan.limits.maxCustomRoles} custom roles).`,
      code: 'PLAN_LIMIT_REACHED',
    });
    return;
  }

  // Filter permissions strictly to allowed tenant keys and prevent granting permissions the caller doesn't hold
  const cleanPermissions = Array.from(new Set(parsed.data.permissions)).filter((p): p is PermissionKey =>
    ALLOWED_TENANT_PERMISSIONS.includes(p as PermissionKey)
  );
  if (cleanPermissions.length === 0) {
    res.status(400).json({ error: 'No valid tenant permissions were provided.' });
    return;
  }
  if (!req.user!.isSuperAdmin) {
    const unauthorizedPerm = cleanPermissions.find((p) => !req.user!.permissions.includes(p));
    if (unauthorizedPerm) {
      res.status(403).json({
        error: `Role escalation blocked: you cannot grant permission "${unauthorizedPerm}" that you do not hold.`,
      });
      return;
    }
  }

  const slug = parsed.data.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');

  if (existingRoles.some((r) => r.slug === slug)) {
    res.status(409).json({ error: 'A role with this name already exists in your organization.' });
    return;
  }

  const cappedLevel = Math.min(parsed.data.level, Math.max(10, req.user!.roleLevel - 5));
  const nowIso = new Date().toISOString();

  const role = await db.insertOne('roles', {
    tenantId,
    name: parsed.data.name,
    slug,
    description: parsed.data.description,
    level: cappedLevel,
    isSystem: false,
    permissions: cleanPermissions,
    createdAt: nowIso,
    updatedAt: nowIso,
  });

  await recordAuditLog({
    tenantId,
    userId: req.user!._id,
    userEmail: req.user!.email,
    userName: req.user!.fullName,
    action: 'role.created',
    targetResource: 'role',
    targetId: role._id,
    ipAddress: getClientIp(req),
    metadata: { name: role.name, permissionsCount: cleanPermissions.length },
  });

  emitToTenant(tenantId, 'role:updated', role);
  res.status(201).json({ role });
});

// PATCH /api/rbac/roles/:id — Update configurable permissions for a tenant role
router.patch('/roles/:id', requireAuth, requireTenant, requirePermission('roles:manage'), async (req: AuthenticatedRequest, res) => {
  const parsed = updateRolePermissionsSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid role update.' });
    return;
  }

  const role = await db.findById('roles', String(req.params.id));
  if (!role || role.tenantId !== req.tenantId!) {
    res.status(404).json({ error: 'Role not found.' });
    return;
  }

  if (role.slug === 'company_owner') {
    res.status(403).json({ error: 'Company Owner permissions are immutable for workspace safety.' });
    return;
  }

  if (!req.user!.isSuperAdmin && req.user!.roleSlug !== 'company_owner' && role.level >= req.user!.roleLevel) {
    res.status(403).json({ error: 'You cannot edit a role at or above your privilege level.' });
    return;
  }

  const cleanPermissions = Array.from(new Set(parsed.data.permissions)).filter((p): p is PermissionKey =>
    ALLOWED_TENANT_PERMISSIONS.includes(p as PermissionKey)
  );
  if (!req.user!.isSuperAdmin) {
    const unauthorizedPerm = cleanPermissions.find((p) => !req.user!.permissions.includes(p));
    if (unauthorizedPerm) {
      res.status(403).json({
        error: `Privilege escalation blocked: you cannot grant "${unauthorizedPerm}".`,
      });
      return;
    }
  }

  const patch: Record<string, any> = {
    permissions: cleanPermissions,
    updatedAt: new Date().toISOString(),
  };
  if (!role.isSystem && parsed.data.name) patch.name = parsed.data.name;
  if (parsed.data.description !== undefined) patch.description = parsed.data.description;

  const updated = await db.updateById('roles', role._id, patch);

  await recordAuditLog({
    tenantId: req.tenantId!,
    userId: req.user!._id,
    userEmail: req.user!.email,
    userName: req.user!.fullName,
    action: 'permission.updated',
    targetResource: 'role',
    targetId: role._id,
    ipAddress: getClientIp(req),
    metadata: { roleName: updated?.name || role.name, permissionsCount: cleanPermissions.length },
  });

  await createNotification({
    tenantId: req.tenantId!,
    userId: null,
    type: 'role',
    title: 'Role Permissions Updated',
    message: `Permissions for "${updated?.name || role.name}" were updated by ${req.user!.fullName}.`,
    linkView: 'roles',
  });

  emitToTenant(req.tenantId!, 'role:updated', updated);
  res.json({ role: updated });
});

// DELETE /api/rbac/roles/:id — Delete a custom tenant role (only if unassigned)
router.delete('/roles/:id', requireAuth, requireTenant, requirePermission('roles:manage'), async (req: AuthenticatedRequest, res) => {
  const role = await db.findById('roles', String(req.params.id));
  if (!role || role.tenantId !== req.tenantId!) {
    res.status(404).json({ error: 'Role not found.' });
    return;
  }
  if (role.isSystem) {
    res.status(403).json({ error: 'System roles cannot be deleted.' });
    return;
  }

  const assignedUsers = await db.count('users', { tenantId: req.tenantId!, roleId: role._id });
  if (assignedUsers > 0) {
    res.status(400).json({ error: 'Reassign employees holding this role before deleting it.' });
    return;
  }

  await db.deleteById('roles', role._id);

  await recordAuditLog({
    tenantId: req.tenantId!,
    userId: req.user!._id,
    userEmail: req.user!.email,
    userName: req.user!.fullName,
    action: 'role.deleted',
    targetResource: 'role',
    targetId: role._id,
    ipAddress: getClientIp(req),
    metadata: { roleName: role.name },
  });

  emitToTenant(req.tenantId!, 'role:deleted', { _id: role._id });
  res.json({ message: 'Custom role deleted.' });
});

export default router;
