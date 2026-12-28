import crypto from 'crypto';
import { Router, type Response } from 'express';
import { z } from 'zod';
import type { AuthSessionResponse, PlanDoc, SubscriptionDoc } from '../../../../shared/types.ts';
import { ensureSuperAdminRole, provisionDefaultRolesForTenant } from '../db/seed.ts';
import { db } from '../db/store.ts';
import {
  type AuthenticatedRequest,
  authRateLimiter,
  getClientIp,
  hydrateSafeUser,
  requireAuth,
  requireCsrfHeader,
} from '../middleware/security.ts';
import { createNotification, recordAuditLog } from '../services/activity.ts';
import {
  computeInitials,
  generateNumericOtp,
  hashPassword,
  sha256,
  signAccessToken,
  signRefreshToken,
  slugifyCompany,
  verifyPassword,
  verifyRefreshToken,
} from '../services/crypto.ts';
import { isSmtpConfigured, sendEmail } from '../services/email.ts';
import {
  ensureGovernmentProofStorageConfigured,
  GovernmentProofError,
  parseGovernmentProofUpload,
  storeGovernmentProof,
  deleteGovernmentProof,
} from '../services/governmentProof.ts';

const router = Router();
const REFRESH_COOKIE_NAME = 'tenantos_rt';

const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(128, 'Password is too long')
  .regex(/[A-Za-z]/, 'Password must include a letter')
  .regex(/[0-9]/, 'Password must include a number');

const governmentProofUploadSchema = z.object({
  mimeType: z.enum(['application/pdf', 'image/jpeg', 'image/png']),
  contentBase64: z.string().min(1).max(7_000_000),
});

const registerCompanySchema = z.object({
  companyName: z.string().trim().min(2, 'Company name must be at least 2 characters').max(120),
  industry: z.string().trim().min(2).max(80).default('Technology'),
  companySize: z.string().trim().min(1).max(40).default('11-50'),
  country: z.string().trim().min(2).max(80).default('United States'),
  fullName: z.string().trim().min(2, 'Full name is required').max(100),
  email: z.string().trim().email('Valid work email is required').max(160),
  password: passwordSchema,
  businessLicense: governmentProofUploadSchema,
});

const verifyEmailSchema = z.object({
  email: z.string().trim().email(),
  otp: z.string().trim().regex(/^\d{6}$/, 'OTP must be a 6-digit code'),
});

const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1).max(128),
});

const forgotPasswordSchema = z.object({
  email: z.string().trim().email(),
});

const resetPasswordSchema = z.object({
  email: z.string().trim().email(),
  otp: z.string().trim().regex(/^\d{6}$/, 'OTP must be a 6-digit code'),
  newPassword: passwordSchema,
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: passwordSchema,
});

const updateProfileSchema = z.object({
  fullName: z.string().trim().min(2).max(100),
  jobTitle: z.string().trim().min(1).max(80),
  department: z.string().trim().min(1).max(80),
});

const claimSuperAdminSchema = z.object({
  fullName: z.string().trim().min(2).max(100),
  email: z.string().trim().email().max(160),
  password: passwordSchema,
});

function setRefreshCookie(res: Response, token: string): void {
  const isProdOrHttps = process.env.NODE_ENV === 'production' || Boolean(process.env.APP_URL?.startsWith('https://'));
  const parts = [
    `${REFRESH_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/api/auth',
    'HttpOnly',
    `Max-Age=${7 * 24 * 60 * 60}`,
  ];
  if (isProdOrHttps) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function clearRefreshCookie(res: Response): void {
  const isProdOrHttps = process.env.NODE_ENV === 'production' || Boolean(process.env.APP_URL?.startsWith('https://'));
  const parts = [
    `${REFRESH_COOKIE_NAME}=`,
    'Path=/api/auth',
    'HttpOnly',
    'Max-Age=0',
  ];
  if (isProdOrHttps) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

async function buildSessionResponse(
  userId: string,
  req: AuthenticatedRequest,
  res: Response,
  existingFamilyId?: string
): Promise<AuthSessionResponse> {
  const hydrated = await hydrateSafeUser(userId);
  if (!hydrated) {
    throw new Error('User not found during session creation');
  }

  const accessToken = signAccessToken({
    sub: hydrated.safeUser._id,
    tenantId: hydrated.safeUser.tenantId,
    roleSlug: hydrated.safeUser.roleSlug,
    isSuperAdmin: hydrated.safeUser.isSuperAdmin,
  });

  const familyId = existingFamilyId || crypto.randomBytes(12).toString('hex');
  const jti = crypto.randomBytes(12).toString('hex');
  const refreshToken = signRefreshToken({
    sub: hydrated.safeUser._id,
    tenantId: hydrated.safeUser.tenantId,
    familyId,
    jti,
  });

  const now = new Date();
  const expiresAt = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000).toISOString();

  await db.insertOne('refreshTokens', {
    userId: hydrated.safeUser._id,
    tenantId: hydrated.safeUser.tenantId,
    tokenHash: sha256(refreshToken),
    familyId,
    userAgent: String(req.headers['user-agent'] || 'Unknown').slice(0, 180),
    ipAddress: getClientIp(req),
    expiresAt,
    revokedAt: null,
    createdAt: now.toISOString(),
  });

  setRefreshCookie(res, refreshToken);

  let subscription: SubscriptionDoc | null = null;
  let plan: PlanDoc | null = null;
  if (hydrated.safeUser.tenantId) {
    subscription = await db.findOne('subscriptions', { tenantId: hydrated.safeUser.tenantId });
    if (subscription) {
      plan = await db.findOne('plans', { code: subscription.planCode });
    }
  }

  return {
    accessToken,
    user: hydrated.safeUser,
    tenant: hydrated.tenant,
    subscription,
    plan,
  };
}

// GET /api/auth/superadmin-status — Checks if one-time Super Admin bootstrap is still available
router.get('/superadmin-status', async (_req, res) => {
  const existing = await db.findOne('users', { isSuperAdmin: true });
  const envConfigured = Boolean(process.env.SUPER_ADMIN_EMAIL && process.env.SUPER_ADMIN_PASSWORD);
  res.json({
    canClaim: !existing && !envConfigured,
    configured: Boolean(existing),
    smtpConfigured: isSmtpConfigured(),
    dbMode: db.getMode(),
  });
});

// POST /api/auth/claim-superadmin — One-time first-run Super Admin claim (locks once claimed)
router.post('/claim-superadmin', authRateLimiter, async (req, res) => {
  const envConfigured = Boolean(process.env.SUPER_ADMIN_EMAIL && process.env.SUPER_ADMIN_PASSWORD);
  if (envConfigured) {
    res.status(403).json({ error: 'Super Admin is managed by server environment configuration.' });
    return;
  }
  const existingSuper = await db.findOne('users', { isSuperAdmin: true });
  if (existingSuper) {
    res.status(409).json({ error: 'Super Admin account has already been claimed.' });
    return;
  }

  const parsed = claimSuperAdminSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid input.' });
    return;
  }

  const email = parsed.data.email.toLowerCase();
  const duplicate = await db.findOne('users', { email });
  if (duplicate) {
    res.status(409).json({ error: 'An account with this email already exists.' });
    return;
  }

  const superRole = await ensureSuperAdminRole();
  const now = new Date().toISOString();
  const passwordHash = await hashPassword(parsed.data.password);

  const user = await db.insertOne('users', {
    tenantId: null,
    email,
    passwordHash,
    fullName: parsed.data.fullName,
    jobTitle: 'Platform Super Admin',
    department: 'Platform Governance',
    avatarInitials: computeInitials(parsed.data.fullName),
    roleId: superRole._id,
    roleSlug: superRole.slug,
    roleName: superRole.name,
    isSuperAdmin: true,
    isVerified: true,
    status: 'active',
    otpHash: null,
    otpExpiresAt: null,
    otpPurpose: null,
    lastLoginAt: now,
    createdAt: now,
    updatedAt: now,
  });

  await recordAuditLog({
    tenantId: null,
    userId: user._id,
    userEmail: user.email,
    userName: user.fullName,
    action: 'platform.superadmin_claimed',
    targetResource: 'user',
    targetId: user._id,
    ipAddress: getClientIp(req),
    metadata: { role: 'super_admin' },
  });

  const session = await buildSessionResponse(user._id, req as AuthenticatedRequest, res);
  res.status(201).json(session);
});

// POST /api/auth/register-company
router.post('/register-company', authRateLimiter, async (req, res) => {
  const parsed = registerCompanySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid registration data.' });
    return;
  }

  const email = parsed.data.email.toLowerCase();
  const existingUser = await db.findOne('users', { email });
  if (existingUser) {
    res.status(409).json({ error: 'An account with this email address already exists.' });
    return;
  }

  let proofUpload: ReturnType<typeof parseGovernmentProofUpload>;
  try {
    ensureGovernmentProofStorageConfigured();
    proofUpload = parseGovernmentProofUpload(parsed.data.businessLicense);
  } catch (err) {
    if (err instanceof GovernmentProofError) {
      res.status(err.statusCode).json({ error: err.message, code: 'GOVERNMENT_PROOF_INVALID' });
      return;
    }
    throw err;
  }

  const now = new Date();
  const nowIso = now.toISOString();
  const tenantId = crypto.randomBytes(12).toString('hex');
  const ownerId = crypto.randomBytes(12).toString('hex');
  let proofStorageKey: string | null = null;

  try {
  const storedProof = await storeGovernmentProof(proofUpload.contents);
  proofStorageKey = storedProof.storageKey;
  const tenant = await db.insertOne('tenants', {
    _id: tenantId,
    name: parsed.data.companyName,
    slug: slugifyCompany(parsed.data.companyName),
    industry: parsed.data.industry,
    companySize: parsed.data.companySize,
    website: '',
    country: parsed.data.country,
    timezone: 'UTC',
    status: 'active',
    verificationStatus: 'pending',
    ownerId,
    planCode: 'free',
    createdAt: nowIso,
    updatedAt: nowIso,
  });

  const roles = await provisionDefaultRolesForTenant(tenant._id);
  const ownerRole = roles.find((r) => r.slug === 'company_owner')!;

  const otp = generateNumericOtp(6);
  const otpExpiresAt = new Date(now.getTime() + 15 * 60 * 1000).toISOString();
  const passwordHash = await hashPassword(parsed.data.password);

  const user = await db.insertOne('users', {
    _id: ownerId,
    tenantId: tenant._id,
    email,
    passwordHash,
    fullName: parsed.data.fullName,
    jobTitle: 'Founder & Owner',
    department: 'Executive',
    avatarInitials: computeInitials(parsed.data.fullName),
    roleId: ownerRole._id,
    roleSlug: ownerRole.slug,
    roleName: ownerRole.name,
    isSuperAdmin: false,
    isVerified: false,
    status: 'pending',
    otpHash: sha256(otp),
    otpExpiresAt,
    otpPurpose: 'verify_email',
    lastLoginAt: null,
    createdAt: nowIso,
    updatedAt: nowIso,
  });

  const oneYearLater = new Date(now.getTime() + 365 * 24 * 60 * 60 * 1000).toISOString();
  await db.insertOne('subscriptions', {
    tenantId: tenant._id,
    planCode: 'free',
    billingCycle: 'monthly',
    status: 'active',
    startedAt: nowIso,
    expiresAt: oneYearLater,
    paymentProvider: 'mock_billing',
    history: [
      {
        changedAt: nowIso,
        fromPlan: null,
        toPlan: 'free',
        amount: 0,
        billingCycle: 'monthly',
        changedBy: user.email,
        note: 'Initial tenant workspace provisioning (Mock Billing)',
        mockTransactionId: `MOCK-INIT-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
      },
    ],
    updatedAt: nowIso,
  });

  await db.insertOne('tenantSettings', {
    tenantId: tenant._id,
    allowEmployeeInvitesByManagers: true,
    enforceStrongPasswords: true,
    sessionTimeoutMinutes: 60,
    webhookUrl: '',
    notificationPreferences: {
      emailOnInvite: true,
      emailOnRoleChange: true,
      emailOnBillingChange: true,
      inAppRealtime: true,
    },
    workspaces: [
      {
        id: crypto.randomBytes(6).toString('hex'),
        name: 'Primary Workspace',
        region: 'us-east-1',
        environment: 'production',
        createdAt: nowIso,
      },
    ],
    updatedAt: nowIso,
  });

  await db.insertOne('governmentProofs', {
    tenantId: tenant._id,
    subjectType: 'company',
    subjectId: tenant._id,
    documentType: 'business_license',
    status: 'pending',
    storageKey: proofStorageKey,
    mimeType: proofUpload.mimeType,
    uploadedAt: nowIso,
    reviewedBy: null,
    reviewedAt: null,
  });

  const emailDelivery = await sendEmail({
    to: email,
    subject: `Verify your TenantOS workspace — ${tenant.name}`,
    body: `Welcome to TenantOS. Your 6-digit verification code for ${tenant.name} is ${otp}. This code expires in 15 minutes.`,
    codeOrToken: otp,
  });

  await recordAuditLog({
    tenantId: tenant._id,
    userId: user._id,
    userEmail: user.email,
    userName: user.fullName,
    action: 'company.created',
    targetResource: 'tenant',
    targetId: tenant._id,
    ipAddress: getClientIp(req),
    metadata: { companyName: tenant.name, industry: tenant.industry, plan: 'free' },
  });

  res.status(201).json({
    message: 'Company registered. Please verify your email using the 6-digit OTP code.',
    email: user.email,
    tenantId: tenant._id,
    tenantName: tenant.name,
    deliveredVia: emailDelivery.deliveredVia,
    devOtpPreview: emailDelivery.deliveredVia === 'dev_preview' ? otp : undefined,
  });
  } catch (err) {
    if (proofStorageKey) {
      try {
        const linkedProof = await db.findOne('governmentProofs', { storageKey: proofStorageKey });
        if (!linkedProof) await deleteGovernmentProof(proofStorageKey);
      } catch (cleanupError) {
        console.error('[TenantOS] Failed to remove an unlinked company proof file:', cleanupError);
      }
    }
    if (err instanceof GovernmentProofError) {
      res.status(err.statusCode).json({ error: err.message, code: 'GOVERNMENT_PROOF_STORAGE_ERROR' });
      return;
    }
    console.error('[TenantOS] Company registration failed:', err);
    res.status(500).json({ error: 'Company registration failed. Please retry.' });
  }
});

// POST /api/auth/verify-email
router.post('/verify-email', authRateLimiter, async (req, res) => {
  const parsed = verifyEmailSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid verification code.' });
    return;
  }

  const email = parsed.data.email.toLowerCase();
  const user = await db.findOne('users', { email });
  if (!user) {
    res.status(400).json({ error: 'Invalid verification request.' });
    return;
  }
  if (user.isVerified) {
    res.status(400).json({ error: 'Email address is already verified. Please sign in.' });
    return;
  }
  if (
    user.otpPurpose !== 'verify_email' ||
    !user.otpHash ||
    !user.otpExpiresAt ||
    new Date(user.otpExpiresAt).getTime() < Date.now()
  ) {
    res.status(400).json({ error: 'Verification code expired. Please request a new code.' });
    return;
  }

  if (sha256(parsed.data.otp) !== user.otpHash) {
    res.status(400).json({ error: 'Incorrect verification code.' });
    return;
  }

  const nowIso = new Date().toISOString();
  await db.updateById('users', user._id, {
    isVerified: true,
    status: 'active',
    otpHash: null,
    otpExpiresAt: null,
    otpPurpose: null,
    lastLoginAt: nowIso,
    updatedAt: nowIso,
  });

  await recordAuditLog({
    tenantId: user.tenantId,
    userId: user._id,
    userEmail: user.email,
    userName: user.fullName,
    action: 'auth.email_verified',
    targetResource: 'user',
    targetId: user._id,
    ipAddress: getClientIp(req),
  });

  const tenant = user.tenantId ? await db.findById('tenants', user.tenantId) : null;
  if (tenant?.verificationStatus === 'pending') {
    res.json({
      message: 'Email verified. Your business license is awaiting Super Admin review before workspace access.',
      verificationPending: true,
    });
    return;
  }

  if (user.tenantId) {
    await createNotification({
      tenantId: user.tenantId,
      userId: user._id,
      type: 'security',
      title: 'Workspace Verified & Activated',
      message: 'Your email address has been verified and your isolated tenant workspace is live.',
      linkView: 'dashboard',
    });
  }

  const session = await buildSessionResponse(user._id, req as AuthenticatedRequest, res);
  res.json(session);
});

// POST /api/auth/resend-otp
router.post('/resend-otp', authRateLimiter, async (req, res) => {
  const parsed = forgotPasswordSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Valid email is required.' });
    return;
  }

  const email = parsed.data.email.toLowerCase();
  const user = await db.findOne('users', { email });
  if (!user || user.isVerified) {
    res.json({ message: 'If an unverified account exists, a new verification code has been issued.' });
    return;
  }

  const otp = generateNumericOtp(6);
  const otpExpiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();
  await db.updateById('users', user._id, {
    otpHash: sha256(otp),
    otpExpiresAt,
    otpPurpose: 'verify_email',
    updatedAt: new Date().toISOString(),
  });

  const delivery = await sendEmail({
    to: email,
    subject: 'Your new TenantOS verification code',
    body: `Your new 6-digit TenantOS verification code is ${otp}. It expires in 15 minutes.`,
    codeOrToken: otp,
  });

  res.json({
    message: 'A fresh verification code has been sent.',
    deliveredVia: delivery.deliveredVia,
    devOtpPreview: delivery.deliveredVia === 'dev_preview' ? otp : undefined,
  });
});

// POST /api/auth/login
router.post('/login', authRateLimiter, async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Valid email and password are required.' });
    return;
  }

  const email = parsed.data.email.toLowerCase();
  const user = await db.findOne('users', { email });
  if (!user) {
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }

  const valid = await verifyPassword(parsed.data.password, user.passwordHash);
  if (!valid) {
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }

  if (!user.isVerified) {
    res.status(403).json({
      error: 'Email verification is required before logging in.',
      code: 'EMAIL_UNVERIFIED',
      email: user.email,
    });
    return;
  }

  if (user.verificationStatus === 'pending') {
    res.status(403).json({
      error: 'Your Aadhaar document is awaiting company-owner review.',
      code: 'GOVERNMENT_PROOF_PENDING',
    });
    return;
  }
  if (user.verificationStatus === 'rejected') {
    res.status(403).json({
      error: 'Your Aadhaar document was not approved. Contact your company owner.',
      code: 'GOVERNMENT_PROOF_REJECTED',
    });
    return;
  }
  if (user.status !== 'active') {
    res.status(403).json({ error: 'Your account is not active. Contact your workspace administrator.' });
    return;
  }

  if (user.tenantId && !user.isSuperAdmin) {
    const tenant = await db.findById('tenants', user.tenantId);
    if (tenant?.verificationStatus === 'pending') {
      res.status(403).json({
        error: 'Your business license is awaiting Super Admin review.',
        code: 'GOVERNMENT_PROOF_PENDING',
      });
      return;
    }
    if (tenant?.verificationStatus === 'rejected') {
      res.status(403).json({
        error: 'Your business license was not approved. Contact TenantOS support.',
        code: 'GOVERNMENT_PROOF_REJECTED',
      });
      return;
    }
    if (!tenant || tenant.status !== 'active') {
      res.status(403).json({ error: 'This organization workspace is currently suspended.' });
      return;
    }
  }

  const nowIso = new Date().toISOString();
  await db.updateById('users', user._id, { lastLoginAt: nowIso, updatedAt: nowIso });

  await recordAuditLog({
    tenantId: user.tenantId,
    userId: user._id,
    userEmail: user.email,
    userName: user.fullName,
    action: 'auth.login',
    targetResource: 'session',
    targetId: user._id,
    ipAddress: getClientIp(req),
    metadata: { role: user.roleSlug },
  });

  const session = await buildSessionResponse(user._id, req as AuthenticatedRequest, res);
  res.json(session);
});

// POST /api/auth/refresh — Rotates HttpOnly refresh token and returns fresh access token
router.post('/refresh', requireCsrfHeader, async (req, res) => {
  const rawToken = req.cookies?.[REFRESH_COOKIE_NAME];
  if (!rawToken || typeof rawToken !== 'string') {
    res.status(401).json({ error: 'No active session.' });
    return;
  }

  const payload = verifyRefreshToken(rawToken);
  if (!payload) {
    clearRefreshCookie(res);
    res.status(401).json({ error: 'Invalid or expired refresh token.' });
    return;
  }

  const tokenHash = sha256(rawToken);
  const stored = await db.findOne('refreshTokens', { tokenHash });
  if (!stored) {
    clearRefreshCookie(res);
    res.status(401).json({ error: 'Refresh session not found.' });
    return;
  }

  // Token reuse detection: revoke entire family if a revoked token is replayed
  if (stored.revokedAt) {
    await db.updateMany('refreshTokens', { familyId: stored.familyId }, { revokedAt: new Date().toISOString() });
    clearRefreshCookie(res);
    res.status(401).json({ error: 'Session revoked due to token reuse detection. Please sign in again.' });
    return;
  }

  if (new Date(stored.expiresAt).getTime() < Date.now()) {
    clearRefreshCookie(res);
    res.status(401).json({ error: 'Session expired. Please sign in again.' });
    return;
  }

  const user = await db.findById('users', stored.userId);
  if (!user || user.status !== 'active' || !user.isVerified) {
    clearRefreshCookie(res);
    res.status(401).json({ error: 'Account is no longer active.' });
    return;
  }
  if (user.tenantId) {
    const tenant = await db.findById('tenants', user.tenantId);
    if (
      !tenant ||
      tenant.status !== 'active' ||
      (tenant.verificationStatus && tenant.verificationStatus !== 'approved')
    ) {
      clearRefreshCookie(res);
      res.status(403).json({
        error: 'Your company business license has not been approved yet.',
        code: 'GOVERNMENT_PROOF_PENDING',
      });
      return;
    }
  }

  // Revoke used token and rotate within same family
  await db.updateById('refreshTokens', stored._id, { revokedAt: new Date().toISOString() });
  const session = await buildSessionResponse(user._id, req as AuthenticatedRequest, res, stored.familyId);
  res.json(session);
});

// POST /api/auth/logout
router.post('/logout', requireCsrfHeader, async (req: AuthenticatedRequest, res) => {
  const rawToken = req.cookies?.[REFRESH_COOKIE_NAME];
  if (rawToken && typeof rawToken === 'string') {
    const tokenHash = sha256(rawToken);
    const stored = await db.findOne('refreshTokens', { tokenHash });
    if (stored) {
      await db.updateById('refreshTokens', stored._id, { revokedAt: new Date().toISOString() });
      const user = await db.findById('users', stored.userId);
      if (user) {
        await recordAuditLog({
          tenantId: user.tenantId,
          userId: user._id,
          userEmail: user.email,
          userName: user.fullName,
          action: 'auth.logout',
          targetResource: 'session',
          targetId: stored._id,
          ipAddress: getClientIp(req),
        });
      }
    }
  }
  clearRefreshCookie(res);
  res.json({ message: 'Signed out securely.' });
});

// POST /api/auth/forgot-password
router.post('/forgot-password', authRateLimiter, async (req, res) => {
  const parsed = forgotPasswordSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please provide a valid email address.' });
    return;
  }

  const email = parsed.data.email.toLowerCase();
  const user = await db.findOne('users', { email });
  if (!user) {
    res.json({ message: 'If an account matches that email, a password reset code has been sent.' });
    return;
  }

  const otp = generateNumericOtp(6);
  const otpExpiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();
  await db.updateById('users', user._id, {
    otpHash: sha256(otp),
    otpExpiresAt,
    otpPurpose: 'reset_password',
    updatedAt: new Date().toISOString(),
  });

  const delivery = await sendEmail({
    to: email,
    subject: 'TenantOS Password Reset Code',
    body: `Use this 6-digit code to reset your TenantOS password: ${otp}. It expires in 15 minutes.`,
    codeOrToken: otp,
  });

  res.json({
    message: 'If an account matches that email, a password reset code has been sent.',
    deliveredVia: delivery.deliveredVia,
    devOtpPreview: delivery.deliveredVia === 'dev_preview' ? otp : undefined,
  });
});

// POST /api/auth/reset-password
router.post('/reset-password', authRateLimiter, async (req, res) => {
  const parsed = resetPasswordSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid reset request.' });
    return;
  }

  const email = parsed.data.email.toLowerCase();
  const user = await db.findOne('users', { email });
  if (
    !user ||
    user.otpPurpose !== 'reset_password' ||
    !user.otpHash ||
    !user.otpExpiresAt ||
    new Date(user.otpExpiresAt).getTime() < Date.now() ||
    sha256(parsed.data.otp) !== user.otpHash
  ) {
    res.status(400).json({ error: 'Invalid or expired password reset code.' });
    return;
  }

  const nowIso = new Date().toISOString();
  const passwordHash = await hashPassword(parsed.data.newPassword);
  await db.updateById('users', user._id, {
    passwordHash,
    otpHash: null,
    otpExpiresAt: null,
    otpPurpose: null,
    isVerified: true,
    status: user.status === 'pending' ? 'active' : user.status,
    updatedAt: nowIso,
  });

  // Revoke all refresh sessions on password reset
  await db.updateMany('refreshTokens', { userId: user._id }, { revokedAt: nowIso });

  await recordAuditLog({
    tenantId: user.tenantId,
    userId: user._id,
    userEmail: user.email,
    userName: user.fullName,
    action: 'auth.password_reset',
    targetResource: 'user',
    targetId: user._id,
    ipAddress: getClientIp(req),
  });

  res.json({ message: 'Password reset successfully. You can now sign in with your new password.' });
});

// GET /api/auth/me
router.get('/me', requireAuth, async (req: AuthenticatedRequest, res) => {
  let subscription: SubscriptionDoc | null = null;
  let plan: PlanDoc | null = null;
  if (req.tenantId) {
    subscription = await db.findOne('subscriptions', { tenantId: req.tenantId });
    if (subscription) {
      plan = await db.findOne('plans', { code: subscription.planCode });
    }
  }
  res.json({
    user: req.user,
    tenant: req.tenant,
    subscription,
    plan,
  });
});

// PATCH /api/auth/profile
router.patch('/profile', requireAuth, async (req: AuthenticatedRequest, res) => {
  const parsed = updateProfileSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid profile fields.' });
    return;
  }

  const nowIso = new Date().toISOString();
  await db.updateById('users', req.user!._id, {
    fullName: parsed.data.fullName,
    jobTitle: parsed.data.jobTitle,
    department: parsed.data.department,
    avatarInitials: computeInitials(parsed.data.fullName),
    updatedAt: nowIso,
  });

  await recordAuditLog({
    tenantId: req.tenantId ?? null,
    userId: req.user!._id,
    userEmail: req.user!.email,
    userName: parsed.data.fullName,
    action: 'profile.updated',
    targetResource: 'user',
    targetId: req.user!._id,
    ipAddress: getClientIp(req),
    metadata: { jobTitle: parsed.data.jobTitle, department: parsed.data.department },
  });

  const hydrated = await hydrateSafeUser(req.user!._id);
  res.json({ user: hydrated?.safeUser });
});

// POST /api/auth/change-password
router.post('/change-password', requireAuth, async (req: AuthenticatedRequest, res) => {
  const parsed = changePasswordSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid password input.' });
    return;
  }

  const user = await db.findById('users', req.user!._id);
  if (!user) {
    res.status(404).json({ error: 'Account not found.' });
    return;
  }

  const matches = await verifyPassword(parsed.data.currentPassword, user.passwordHash);
  if (!matches) {
    res.status(400).json({ error: 'Current password is incorrect.' });
    return;
  }

  const nowIso = new Date().toISOString();
  const passwordHash = await hashPassword(parsed.data.newPassword);
  await db.updateById('users', user._id, { passwordHash, updatedAt: nowIso });

  await recordAuditLog({
    tenantId: user.tenantId,
    userId: user._id,
    userEmail: user.email,
    userName: user.fullName,
    action: 'auth.password_changed',
    targetResource: 'user',
    targetId: user._id,
    ipAddress: getClientIp(req),
  });

  res.json({ message: 'Password updated successfully.' });
});

// GET /api/auth/sessions
router.get('/sessions', requireAuth, async (req: AuthenticatedRequest, res) => {
  const all = await db.find(
    'refreshTokens',
    { userId: req.user!._id },
    { sort: { field: 'createdAt', order: 'desc' }, limit: 20 }
  );
  const now = Date.now();
  const sessions = all
    .filter((s) => !s.revokedAt && new Date(s.expiresAt).getTime() > now)
    .map((s) => ({
      _id: s._id,
      userAgent: s.userAgent,
      ipAddress: s.ipAddress,
      createdAt: s.createdAt,
      expiresAt: s.expiresAt,
    }));
  res.json({ sessions });
});

// DELETE /api/auth/sessions/:id
router.delete('/sessions/:id', requireAuth, async (req: AuthenticatedRequest, res) => {
  const session = await db.findById('refreshTokens', String(req.params.id));
  if (!session || session.userId !== req.user!._id) {
    res.status(404).json({ error: 'Session not found.' });
    return;
  }
  await db.updateById('refreshTokens', session._id, { revokedAt: new Date().toISOString() });
  res.json({ message: 'Session revoked.' });
});

export default router;
