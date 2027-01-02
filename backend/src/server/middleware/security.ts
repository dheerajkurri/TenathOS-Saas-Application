import type { NextFunction, Request, Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import type { PermissionKey, SafeUser, TenantDoc } from '../../../../shared/types.ts';
import { db } from '../db/store.ts';
import { verifyAccessToken } from '../services/crypto.ts';

export interface AuthenticatedRequest extends Request {
  user?: SafeUser;
  tenant?: TenantDoc | null;
  tenantId?: string | null;
}

const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function sanitizeObject(value: unknown, depth = 0): unknown {
  if (depth > 8 || value === null || typeof value !== 'object') {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeObject(item, depth + 1));
  }
  const clean: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
    if (DANGEROUS_KEYS.has(key) || key.startsWith('$') || key.includes('.')) {
      continue;
    }
    clean[key] = sanitizeObject(val, depth + 1);
  }
  return clean;
}

/**
 * Strips MongoDB operator injection keys ($gt, $ne, $where, dotted paths) and prototype pollution keys.
 */
export function noSqlSanitizeMiddleware(req: Request, _res: Response, next: NextFunction): void {
  if (req.body && typeof req.body === 'object') {
    req.body = sanitizeObject(req.body);
  }
  if (req.query && typeof req.query === 'object') {
    for (const key of Object.keys(req.query)) {
      if (DANGEROUS_KEYS.has(key) || key.startsWith('$')) {
        delete req.query[key];
      } else if (typeof req.query[key] === 'object' && req.query[key] !== null) {
        // Prevent query object injection like ?email[$ne]=foo
        req.query[key] = '';
      }
    }
  }
  next();
}

export function getClientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.length > 0) {
    return fwd.split(',')[0].trim();
  }
  return req.ip || req.socket.remoteAddress || '0.0.0.0';
}

export const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: process.env.NODE_ENV === 'test' ? 1000 : 80,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many authentication attempts. Please try again shortly.' },
});

export const apiRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: process.env.NODE_ENV === 'test' ? 2000 : 240,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Rate limit exceeded. Please slow down.' },
});

export async function hydrateSafeUser(userId: string): Promise<{
  safeUser: SafeUser;
  tenant: TenantDoc | null;
} | null> {
  const user = await db.findById('users', userId);
  if (!user) return null;

  const role = await db.findById('roles', user.roleId);
  const tenant = user.tenantId ? await db.findById('tenants', user.tenantId) : null;

  const safeUser: SafeUser = {
    _id: user._id,
    tenantId: user.tenantId,
    email: user.email,
    fullName: user.fullName,
    jobTitle: user.jobTitle,
    department: user.department,
    avatarInitials: user.avatarInitials,
    roleId: user.roleId,
    roleSlug: role?.slug || user.roleSlug,
    roleName: role?.name || user.roleName,
    roleLevel: role?.level ?? (user.isSuperAdmin ? 100 : 10),
    permissions: role?.permissions || [],
    isSuperAdmin: user.isSuperAdmin,
    isVerified: user.isVerified,
    status: user.status,
    verificationStatus: user.verificationStatus,
    lastLoginAt: user.lastLoginAt,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };

  return { safeUser, tenant };
}

/**
 * Verifies Bearer JWT access token, checks active user & tenant status, and attaches req.user & req.tenantId.
 */
export async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication token required.' });
    return;
  }

  const token = header.slice(7).trim();
  const payload = verifyAccessToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Invalid or expired access token.' });
    return;
  }

  const hydrated = await hydrateSafeUser(payload.sub);
  if (!hydrated) {
    res.status(401).json({ error: 'Account no longer exists.' });
    return;
  }

  if (!hydrated.safeUser.isVerified) {
    res.status(403).json({ error: 'Email verification required before accessing this resource.' });
    return;
  }

  if (hydrated.safeUser.status !== 'active') {
    res.status(403).json({ error: 'Your account is suspended. Contact your organization administrator.' });
    return;
  }

  if (hydrated.tenant && hydrated.tenant.status !== 'active' && !hydrated.safeUser.isSuperAdmin) {
    res.status(403).json({ error: 'This organization workspace is currently suspended.' });
    return;
  }
  if (
    hydrated.tenant &&
    hydrated.tenant.verificationStatus &&
    hydrated.tenant.verificationStatus !== 'approved' &&
    !hydrated.safeUser.isSuperAdmin
  ) {
    res.status(403).json({
      error: 'Your company business license has not been approved yet.',
      code: `COMPANY_PROOF_${hydrated.tenant.verificationStatus.toUpperCase()}`,
    });
    return;
  }

  req.user = hydrated.safeUser;
  req.tenant = hydrated.tenant;
  req.tenantId = hydrated.safeUser.tenantId;
  next();
}

/**
 * Strict Tenant Isolation Guard:
 * Ensures the caller belongs to an active tenant workspace and rejects any attempt
 * to pass a different tenantId via header, query, or body (IDOR & cross-tenant protection).
 */
export function requireTenant(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  if (!req.user || !req.tenantId || !req.tenant) {
    res.status(403).json({ error: 'Tenant workspace membership is required for this endpoint.' });
    return;
  }

  const requestedHeaderTenant = req.headers['x-tenant-id'];
  const requestedQueryTenant = typeof req.query.tenantId === 'string' ? req.query.tenantId : undefined;
  const requestedBodyTenant =
    req.body && typeof req.body === 'object' && typeof req.body.tenantId === 'string'
      ? req.body.tenantId
      : undefined;

  for (const candidate of [requestedHeaderTenant, requestedQueryTenant, requestedBodyTenant]) {
    if (candidate && candidate !== req.tenantId) {
      res.status(403).json({ error: 'Cross-tenant access denied.' });
      return;
    }
  }

  next();
}

/**
 * RBAC Permission Enforcement Middleware
 */
export function requirePermission(permission: PermissionKey) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (req.user.isSuperAdmin) {
      next();
      return;
    }
    if (!req.user.permissions.includes(permission)) {
      res.status(403).json({
        error: `Insufficient permissions. Required permission: ${permission}.`,
      });
      return;
    }
    next();
  };
}

/**
 * Strict Platform Super Admin Guard
 */
export function requireSuperAdmin(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  if (!req.user || !req.user.isSuperAdmin || !req.user.permissions.includes('platform:superadmin')) {
    res.status(403).json({ error: 'Super Admin authorization required.' });
    return;
  }
  next();
}

/**
 * CSRF protection helper for cookie-authenticated endpoints (refresh / logout).
 */
export function requireCsrfHeader(req: Request, res: Response, next: NextFunction): void {
  const customHeader = req.headers['x-requested-with'];
  if (customHeader === 'TenantOS-Client') {
    next();
    return;
  }
  const origin = req.headers.origin;
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      if (originHost === host) {
        next();
        return;
      }
    } catch {
      // fall through
    }
  }
  res.status(403).json({ error: 'CSRF check failed.' });
}
