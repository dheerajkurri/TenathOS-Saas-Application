import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';

const BCRYPT_ROUNDS = 10;

// In-memory cryptographically random fallback secrets if env vars aren't set yet in dev preview.
// Never hardcoded! Production deployments must set JWT_ACCESS_SECRET and JWT_REFRESH_SECRET.
const DEV_ACCESS_FALLBACK = crypto.randomBytes(32).toString('hex');
const DEV_REFRESH_FALLBACK = crypto.randomBytes(32).toString('hex');

export function getAccessSecret(): string {
  return process.env.JWT_ACCESS_SECRET?.trim() || DEV_ACCESS_FALLBACK;
}

export function getRefreshSecret(): string {
  return process.env.JWT_REFRESH_SECRET?.trim() || DEV_REFRESH_FALLBACK;
}

export async function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, BCRYPT_ROUNDS);
}

export async function verifyPassword(plain: string, hash: string): Promise<boolean> {
  return bcrypt.compare(plain, hash);
}

export function sha256(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

export function generateNumericOtp(digits = 6): string {
  const max = 10 ** digits;
  const min = 10 ** (digits - 1);
  return String(crypto.randomInt(min, max));
}

export function generateSecureToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString('hex');
}

export interface AccessTokenPayload {
  sub: string;
  tenantId: string | null;
  roleSlug: string;
  isSuperAdmin: boolean;
  type: 'access';
}

export interface RefreshTokenPayload {
  sub: string;
  tenantId: string | null;
  familyId: string;
  jti: string;
  type: 'refresh';
}

export function signAccessToken(payload: Omit<AccessTokenPayload, 'type'>): string {
  return jwt.sign({ ...payload, type: 'access' }, getAccessSecret(), {
    expiresIn: '15m',
    issuer: 'tenantos',
  });
}

export function signRefreshToken(payload: Omit<RefreshTokenPayload, 'type'>): string {
  return jwt.sign({ ...payload, type: 'refresh' }, getRefreshSecret(), {
    expiresIn: '7d',
    issuer: 'tenantos',
  });
}

export function verifyAccessToken(token: string): AccessTokenPayload | null {
  try {
    const decoded = jwt.verify(token, getAccessSecret(), { issuer: 'tenantos' }) as AccessTokenPayload;
    if (decoded.type !== 'access' || !decoded.sub) return null;
    return decoded;
  } catch {
    return null;
  }
}

export function verifyRefreshToken(token: string): RefreshTokenPayload | null {
  try {
    const decoded = jwt.verify(token, getRefreshSecret(), { issuer: 'tenantos' }) as RefreshTokenPayload;
    if (decoded.type !== 'refresh' || !decoded.sub || !decoded.familyId) return null;
    return decoded;
  } catch {
    return null;
  }
}

export function computeInitials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function slugifyCompany(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 42);
  const suffix = crypto.randomBytes(2).toString('hex');
  return `${base || 'org'}-${suffix}`;
}
