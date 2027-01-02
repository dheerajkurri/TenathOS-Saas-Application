import { Router } from 'express';
import type { Response } from 'express';
import { z } from 'zod';
import { db } from '../db/store.ts';
import {
  type AuthenticatedRequest,
  authRateLimiter,
  getClientIp,
  requireAuth,
  requirePermission,
  requireTenant,
} from '../middleware/security.ts';
import { emitToTenant } from '../realtime/socket.ts';
import { createNotification, recordAuditLog } from '../services/activity.ts';
import { computeInitials, generateSecureToken, hashPassword, sha256 } from '../services/crypto.ts';
import { sendEmail } from '../services/email.ts';
import {
  deleteGovernmentProof,
  ensureGovernmentProofStorageConfigured,
  GovernmentProofError,
  parseGovernmentProofUpload,
  readGovernmentProof,
  storeGovernmentProof,
} from '../services/governmentProof.ts';

const router = Router();

const inviteSchema = z.object({
  email: z.string().trim().email('Valid email is required').max(160),
  roleId: z.string().trim().min(1, 'Role selection is required'),
});

const acceptInviteSchema = z.object({
  token: z.string().trim().min(16, 'Invalid invitation token'),
  fullName: z.string().trim().min(2, 'Full name is required').max(100),
  jobTitle: z.string().trim().min(1).max(80).default('Team Member'),
  department: z.string().trim().min(1).max(80).default('Engineering'),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(128)
    .regex(/[A-Za-z]/, 'Password must include a letter')
    .regex(/[0-9]/, 'Password must include a number'),
  aadhaar: z.object({
    mimeType: z.enum(['application/pdf', 'image/jpeg', 'image/png']),
    contentBase64: z.string().min(1).max(7_000_000),
  }),
});

const reviewGovernmentProofSchema = z.object({
  status: z.enum(['approved', 'rejected']),
});

const updateEmployeeSchema = z.object({
  roleId: z.string().trim().min(1).optional(),
  status: z.enum(['active', 'suspended']).optional(),
  jobTitle: z.string().trim().min(1).max(80).optional(),
  department: z.string().trim().min(1).max(80).optional(),
});

const punchSchema = z.object({
  action: z.enum(['punch_in', 'punch_out']),
});

const dailyReportSchema = z.object({
  summary: z.string().trim().min(3).max(2000),
  completedTasks: z.string().trim().max(2000).default(''),
  workHours: z.number().min(0).max(24),
});

function sanitizeUserRecord(u: any) {
  return {
    _id: u._id,
    tenantId: u.tenantId,
    email: u.email,
    fullName: u.fullName,
    jobTitle: u.jobTitle,
    department: u.department,
    avatarInitials: u.avatarInitials,
    roleId: u.roleId,
    roleSlug: u.roleSlug,
    roleName: u.roleName,
    isVerified: u.isVerified,
    status: u.status,
    verificationStatus: u.verificationStatus,
    lastLoginAt: u.lastLoginAt,
    createdAt: u.createdAt,
  };
}

function requireCompanyOwner(req: AuthenticatedRequest, res: Response): boolean {
  if (req.user?.roleSlug !== 'company_owner') {
    res.status(403).json({ error: 'Only the Company Owner can review employee Aadhaar documents.' });
    return false;
  }
  return true;
}

// GET /api/employees/government-proofs — Company Owner review queue (metadata only)
router.get('/government-proofs', requireAuth, requireTenant, requirePermission('employees:manage'), async (req: AuthenticatedRequest, res) => {
  if (!requireCompanyOwner(req, res)) return;
  const proofs = await db.find('governmentProofs', {
    tenantId: req.tenantId!,
    subjectType: 'employee',
    status: 'pending',
  });
  const items = await Promise.all(
    proofs.map(async (proof) => {
      const employee = await db.findById('users', proof.subjectId);
      return {
        _id: proof._id,
        employeeId: proof.subjectId,
        employeeName: employee?.fullName || 'Employee',
        email: employee?.email || '',
        uploadedAt: proof.uploadedAt,
      };
    })
  );
  res.json({ proofs: items });
});

// GET /api/employees/government-proofs/:id/file — Owner-only, pending document access
router.get('/government-proofs/:id/file', requireAuth, requireTenant, requirePermission('employees:manage'), async (req: AuthenticatedRequest, res) => {
  if (!requireCompanyOwner(req, res)) return;
  const proof = await db.findById('governmentProofs', String(req.params.id));
  if (!proof || proof.tenantId !== req.tenantId || proof.subjectType !== 'employee' || proof.status !== 'pending') {
    res.status(404).json({ error: 'Pending employee proof not found.' });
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
      downloadName: 'employee-aadhaar-proof',
      contentBase64: contents.toString('base64'),
    });
  } catch (err) {
    if (err instanceof GovernmentProofError) {
      res.status(err.statusCode).json({ error: err.message });
      return;
    }
    console.error('[TenantOS] Employee proof download failed:', err);
    res.status(500).json({ error: 'Could not read the encrypted Aadhaar proof.' });
  }
});

// PATCH /api/employees/government-proofs/:id/review — Owner-only approval or rejection
router.patch('/government-proofs/:id/review', requireAuth, requireTenant, requirePermission('employees:manage'), async (req: AuthenticatedRequest, res) => {
  if (!requireCompanyOwner(req, res)) return;
  const parsed = reviewGovernmentProofSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Review status must be approved or rejected.' });
    return;
  }
  const proof = await db.findById('governmentProofs', String(req.params.id));
  if (!proof || proof.tenantId !== req.tenantId || proof.subjectType !== 'employee' || proof.status !== 'pending') {
    res.status(404).json({ error: 'Pending employee proof not found.' });
    return;
  }
  if (!proof.storageKey) {
    res.status(410).json({ error: 'This document has already been deleted.' });
    return;
  }

  const employee = await db.findById('users', proof.subjectId);
  if (!employee || employee.tenantId !== req.tenantId) {
    res.status(404).json({ error: 'Employee account not found.' });
    return;
  }

  try {
    await deleteGovernmentProof(proof.storageKey);
  } catch (err) {
    console.error('[TenantOS] Employee proof deletion failed:', err);
    res.status(500).json({ error: 'Could not delete the reviewed Aadhaar document.' });
    return;
  }

  const reviewedAt = new Date().toISOString();
  await db.updateById('governmentProofs', proof._id, {
    status: parsed.data.status,
    storageKey: null,
    reviewedBy: req.user!._id,
    reviewedAt,
  });
  const updatedEmployee = await db.updateById('users', employee._id, {
    verificationStatus: parsed.data.status,
    status: parsed.data.status === 'approved' && employee.status === 'pending' ? 'active' : employee.status,
    updatedAt: reviewedAt,
  });

  await recordAuditLog({
    tenantId: req.tenantId!,
    userId: req.user!._id,
    userEmail: req.user!.email,
    userName: req.user!.fullName,
    action: `employee.government_proof_${parsed.data.status}`,
    targetResource: 'government_proof',
    targetId: proof._id,
    ipAddress: getClientIp(req),
    metadata: { subjectType: 'employee', status: parsed.data.status },
  });
  if (updatedEmployee) emitToTenant(req.tenantId!, 'employee:updated', sanitizeUserRecord(updatedEmployee));
  res.json({ message: `Employee Aadhaar proof ${parsed.data.status}. The uploaded file was deleted.` });
});

// GET /api/employees — Search, filter, paginate strictly inside req.tenantId
router.get('/', requireAuth, requireTenant, requirePermission('employees:read'), async (req: AuthenticatedRequest, res) => {
  const search = String(req.query.search || '').trim().toLowerCase();
  const status = String(req.query.status || 'all').trim().toLowerCase();
  const roleId = String(req.query.roleId || 'all').trim();
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 10));

  let users = await db.find('users', { tenantId: req.tenantId! }, { sort: { field: 'createdAt', order: 'desc' } });

  if (search) {
    users = users.filter(
      (u) =>
        u.fullName.toLowerCase().includes(search) ||
        u.email.toLowerCase().includes(search) ||
        u.department.toLowerCase().includes(search) ||
        u.jobTitle.toLowerCase().includes(search)
    );
  }
  if (status !== 'all') {
    users = users.filter((u) => u.status === status);
  }
  if (roleId !== 'all') {
    users = users.filter((u) => u.roleId === roleId);
  }

  const total = users.length;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const paginated = users.slice((page - 1) * limit, page * limit).map(sanitizeUserRecord);

  res.json({
    employees: paginated,
    pagination: { page, limit, total, totalPages },
  });
});

// GET /api/employees/invitations — List tenant invitations
router.get('/invitations', requireAuth, requireTenant, requirePermission('employees:read'), async (req: AuthenticatedRequest, res) => {
  const invites = await db.find(
    'invitations',
    { tenantId: req.tenantId! },
    { sort: { field: 'createdAt', order: 'desc' } }
  );
  const now = Date.now();
  const safeInvites = invites.map((inv) => ({
    _id: inv._id,
    tenantId: inv.tenantId,
    email: inv.email,
    roleId: inv.roleId,
    roleName: inv.roleName,
    invitedByName: inv.invitedByName,
    status: inv.status === 'pending' && new Date(inv.expiresAt).getTime() < now ? 'expired' : inv.status,
    expiresAt: inv.expiresAt,
    acceptedAt: inv.acceptedAt,
    createdAt: inv.createdAt,
  }));
  res.json({ invitations: safeInvites });
});

// POST /api/employees/invitations — Invite employee with token, expiry, and subscription seat limit check
router.post('/invitations', requireAuth, requireTenant, requirePermission('employees:invite'), async (req: AuthenticatedRequest, res) => {
  const parsed = inviteSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid invitation input.' });
    return;
  }

  const tenantId = req.tenantId!;
  const email = parsed.data.email.toLowerCase();

  // Check manager invite policy
  if (req.user!.roleSlug === 'manager') {
    const settings = await db.findOne('tenantSettings', { tenantId });
    if (settings && !settings.allowEmployeeInvitesByManagers) {
      res.status(403).json({ error: 'Workspace settings currently disable manager invitations.' });
      return;
    }
  }

  // Enforce subscription plan user limit (active users + pending invites)
  const [existingUsers, existingInvites, sub] = await Promise.all([
    db.find('users', { tenantId }),
    db.find('invitations', { tenantId, status: 'pending' }),
    db.findOne('subscriptions', { tenantId }),
  ]);
  const plan = sub ? await db.findOne('plans', { code: sub.planCode }) : null;
  const activePendingInvites = existingInvites.filter((i) => new Date(i.expiresAt).getTime() > Date.now());
  const projectedSeats = existingUsers.length + activePendingInvites.length;

  if (plan && projectedSeats >= plan.limits.maxUsers) {
    res.status(403).json({
      error: `Seat limit reached (${plan.limits.maxUsers} users on ${plan.name} plan). Upgrade your subscription to invite more employees.`,
      code: 'PLAN_LIMIT_REACHED',
    });
    return;
  }

  // Verify role belongs to THIS tenant and cannot escalate above inviter's level
  const targetRole = await db.findById('roles', parsed.data.roleId);
  if (!targetRole || targetRole.tenantId !== tenantId) {
    res.status(404).json({ error: 'Selected role not found in your organization.' });
    return;
  }
  if (!req.user!.isSuperAdmin && targetRole.level >= req.user!.roleLevel && req.user!.roleSlug !== 'company_owner') {
    res.status(403).json({ error: 'You cannot invite a user with a role equal to or higher than your own.' });
    return;
  }
  if (targetRole.slug === 'company_owner') {
    res.status(403).json({ error: 'Company Owner role cannot be assigned via invitation.' });
    return;
  }

  const existingAccount = await db.findOne('users', { email });
  if (existingAccount) {
    res.status(409).json({ error: 'A user with this email already exists on the platform.' });
    return;
  }

  const duplicatePending = activePendingInvites.find((i) => i.email === email);
  if (duplicatePending) {
    res.status(409).json({ error: 'A pending invitation already exists for this email address.' });
    return;
  }

  const rawToken = generateSecureToken(24);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 72 * 60 * 60 * 1000).toISOString();

  const invitation = await db.insertOne('invitations', {
    tenantId,
    email,
    roleId: targetRole._id,
    roleName: targetRole.name,
    invitedBy: req.user!._id,
    invitedByName: req.user!.fullName,
    tokenHash: sha256(rawToken),
    status: 'pending',
    expiresAt,
    acceptedAt: null,
    createdAt: now.toISOString(),
  });

  const emailDelivery = await sendEmail({
    to: email,
    subject: `You are invited to join ${req.tenant!.name} on TenantOS`,
    body: `${req.user!.fullName} invited you to join ${req.tenant!.name} as ${targetRole.name}. Use invitation token: ${rawToken} (expires in 72 hours).`,
    codeOrToken: rawToken,
  });

  await recordAuditLog({
    tenantId,
    userId: req.user!._id,
    userEmail: req.user!.email,
    userName: req.user!.fullName,
    action: 'employee.invited',
    targetResource: 'invitation',
    targetId: invitation._id,
    ipAddress: getClientIp(req),
    metadata: { invitedEmail: email, role: targetRole.name },
  });

  await createNotification({
    tenantId,
    userId: null,
    type: 'invitation',
    title: 'Employee Invitation Sent',
    message: `${req.user!.fullName} invited ${email} as ${targetRole.name}.`,
    linkView: 'employees',
  });

  emitToTenant(tenantId, 'invitation:updated', {
    _id: invitation._id,
    email: invitation.email,
    roleName: invitation.roleName,
    status: invitation.status,
  });

  res.status(201).json({
    invitation: {
      _id: invitation._id,
      email: invitation.email,
      roleId: invitation.roleId,
      roleName: invitation.roleName,
      status: invitation.status,
      expiresAt: invitation.expiresAt,
      createdAt: invitation.createdAt,
    },
    deliveredVia: emailDelivery.deliveredVia,
    devInviteToken: emailDelivery.deliveredVia === 'dev_preview' ? rawToken : undefined,
  });
});

// DELETE /api/employees/invitations/:id — Revoke pending invitation
router.delete('/invitations/:id', requireAuth, requireTenant, requirePermission('employees:invite'), async (req: AuthenticatedRequest, res) => {
  const invite = await db.findById('invitations', String(req.params.id));
  if (!invite || invite.tenantId !== req.tenantId!) {
    res.status(404).json({ error: 'Invitation not found.' });
    return;
  }
  if (invite.status !== 'pending') {
    res.status(400).json({ error: 'Only pending invitations can be revoked.' });
    return;
  }

  await db.updateById('invitations', invite._id, { status: 'revoked' });

  await recordAuditLog({
    tenantId: req.tenantId!,
    userId: req.user!._id,
    userEmail: req.user!.email,
    userName: req.user!.fullName,
    action: 'invitation.revoked',
    targetResource: 'invitation',
    targetId: invite._id,
    ipAddress: getClientIp(req),
    metadata: { email: invite.email },
  });

  emitToTenant(req.tenantId!, 'invitation:updated', { _id: invite._id, status: 'revoked' });
  res.json({ message: 'Invitation revoked.' });
});

// GET /api/employees/invitations/preview?token=... — Public preview of a valid invite token
router.get('/invitations/preview', authRateLimiter, async (req, res) => {
  const rawToken = String(req.query.token || '').trim();
  if (rawToken.length < 16) {
    res.status(400).json({ error: 'Invalid invitation token.' });
    return;
  }
  const invite = await db.findOne('invitations', { tokenHash: sha256(rawToken) });
  if (!invite || invite.status !== 'pending' || new Date(invite.expiresAt).getTime() < Date.now()) {
    res.status(404).json({ error: 'Invitation token is invalid or has expired.' });
    return;
  }
  const tenant = await db.findById('tenants', invite.tenantId);
  res.json({
    email: invite.email,
    roleName: invite.roleName,
    invitedByName: invite.invitedByName,
    tenantName: tenant?.name || 'Organization',
    expiresAt: invite.expiresAt,
  });
});

// POST /api/employees/invitations/accept — Public endpoint to accept invitation & create account
router.post('/invitations/accept', authRateLimiter, async (req, res) => {
  const parsed = acceptInviteSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid invitation acceptance.' });
    return;
  }

  const invite = await db.findOne('invitations', { tokenHash: sha256(parsed.data.token) });
  if (!invite || invite.status !== 'pending') {
    res.status(400).json({ error: 'Invitation is invalid or has already been used.' });
    return;
  }
  if (new Date(invite.expiresAt).getTime() < Date.now()) {
    await db.updateById('invitations', invite._id, { status: 'expired' });
    res.status(400).json({ error: 'Invitation has expired. Request a fresh invitation from your admin.' });
    return;
  }

  const duplicate = await db.findOne('users', { email: invite.email });
  if (duplicate) {
    res.status(409).json({ error: 'An account with this email already exists.' });
    return;
  }

  const role = await db.findById('roles', invite.roleId);
  if (!role || role.tenantId !== invite.tenantId) {
    res.status(400).json({ error: 'Assigned role no longer exists.' });
    return;
  }

  let aadhaarUpload: ReturnType<typeof parseGovernmentProofUpload>;
  try {
    ensureGovernmentProofStorageConfigured();
    aadhaarUpload = parseGovernmentProofUpload(parsed.data.aadhaar);
  } catch (err) {
    if (err instanceof GovernmentProofError) {
      res.status(err.statusCode).json({ error: err.message, code: 'GOVERNMENT_PROOF_INVALID' });
      return;
    }
    throw err;
  }

  let proofStorageKey: string | null = null;
  let proofRecordCreated = false;
  try {
  const storedProof = await storeGovernmentProof(aadhaarUpload.contents);
  proofStorageKey = storedProof.storageKey;
  const nowIso = new Date().toISOString();
  const passwordHash = await hashPassword(parsed.data.password);

  const user = await db.insertOne('users', {
    tenantId: invite.tenantId,
    email: invite.email,
    passwordHash,
    fullName: parsed.data.fullName,
    jobTitle: parsed.data.jobTitle,
    department: parsed.data.department,
    avatarInitials: computeInitials(parsed.data.fullName),
    roleId: role._id,
    roleSlug: role.slug,
    roleName: role.name,
    isSuperAdmin: false,
    isVerified: true, // Invited via verified email token
    status: 'pending',
    verificationStatus: 'pending',
    otpHash: null,
    otpExpiresAt: null,
    otpPurpose: null,
    lastLoginAt: null,
    createdAt: nowIso,
    updatedAt: nowIso,
  });

  await db.insertOne('governmentProofs', {
    tenantId: invite.tenantId,
    subjectType: 'employee',
    subjectId: user._id,
    documentType: 'aadhaar',
    status: 'pending',
    storageKey: proofStorageKey,
    mimeType: aadhaarUpload.mimeType,
    uploadedAt: nowIso,
    reviewedBy: null,
    reviewedAt: null,
  });
  proofRecordCreated = true;

  await db.updateById('invitations', invite._id, { status: 'accepted', acceptedAt: nowIso });

  await recordAuditLog({
    tenantId: invite.tenantId,
    userId: user._id,
    userEmail: user.email,
    userName: user.fullName,
    action: 'invitation.accepted',
    targetResource: 'user',
    targetId: user._id,
    ipAddress: getClientIp(req),
    metadata: { role: role.name },
  });

  await createNotification({
    tenantId: invite.tenantId,
    userId: null,
    type: 'employee',
    title: 'New Team Member Joined',
    message: `${user.fullName} accepted their invitation and joined as ${role.name}.`,
    linkView: 'employees',
  });

  emitToTenant(invite.tenantId, 'employee:updated', sanitizeUserRecord(user));
  emitToTenant(invite.tenantId, 'invitation:updated', { _id: invite._id, status: 'accepted' });

  res.status(201).json({
    message: 'Invitation accepted. Sign-in will be available after your Aadhaar is approved by the company owner.',
    email: user.email,
  });
  } catch (err) {
    if (proofStorageKey && !proofRecordCreated) {
      try {
        await deleteGovernmentProof(proofStorageKey);
      } catch (cleanupError) {
        console.error('[TenantOS] Failed to remove an unlinked Aadhaar file:', cleanupError);
      }
    }
    if (err instanceof GovernmentProofError) {
      res.status(err.statusCode).json({ error: err.message, code: 'GOVERNMENT_PROOF_STORAGE_ERROR' });
      return;
    }
    console.error('[TenantOS] Employee invitation acceptance failed:', err);
    res.status(500).json({ error: 'Could not complete invitation acceptance. Please contact your company owner.' });
  }
});

// GET /api/employees/operations/me — Personal attendance, reports, certificates, progress and salary
router.get('/operations/me', requireAuth, requireTenant, async (req: AuthenticatedRequest, res) => {
  let operations = await db.findOne('employeeOperations', {
    tenantId: req.tenantId!,
    userId: req.user!._id,
  });
  if (!operations) {
    const now = new Date().toISOString();
    operations = await db.insertOne('employeeOperations', {
      tenantId: req.tenantId!,
      userId: req.user!._id,
      attendance: [],
      dailyReports: [],
      certificates: [],
      scorecard: { attendanceScore: 0, workScore: 0, overallScore: 0, updatedAt: now },
      progress: [],
      salary: { baseSalary: 0, currency: 'INR', paymentDay: 1, lastPaidAt: null },
      createdAt: now,
      updatedAt: now,
    });
  }
  res.json({ operations });
});

// POST /api/employees/operations/punch — Punch in/out with server-generated timestamps
router.post('/operations/punch', requireAuth, requireTenant, async (req: AuthenticatedRequest, res) => {
  const parsed = punchSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Select punch_in or punch_out.' });
    return;
  }

  let operations = await db.findOne('employeeOperations', {
    tenantId: req.tenantId!,
    userId: req.user!._id,
  });
  const now = new Date();
  const date = now.toISOString().slice(0, 10);
  if (!operations) {
    operations = await db.insertOne('employeeOperations', {
      tenantId: req.tenantId!,
      userId: req.user!._id,
      attendance: [],
      dailyReports: [],
      certificates: [],
      scorecard: { attendanceScore: 0, workScore: 0, overallScore: 0, updatedAt: now.toISOString() },
      progress: [],
      salary: { baseSalary: 0, currency: 'INR', paymentDay: 1, lastPaidAt: null },
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    });
  }

  const attendance = [...operations.attendance];
  let todayIndex = attendance.findIndex((entry) => entry.date === date);
  if (todayIndex === -1) {
    attendance.push({ date, punchInAt: null, punchOutAt: null, status: 'present', workMinutes: 0 });
    todayIndex = attendance.length - 1;
  }
  const today = attendance[todayIndex];

  if (parsed.data.action === 'punch_in') {
    if (today.punchInAt && !today.punchOutAt) {
      res.status(409).json({ error: 'You are already punched in.' });
      return;
    }
    today.punchInAt = now.toISOString();
    today.punchOutAt = null;
  } else {
    if (!today.punchInAt) {
      res.status(409).json({ error: 'Punch in before punching out.' });
      return;
    }
    if (today.punchOutAt) {
      res.status(409).json({ error: 'You are already punched out.' });
      return;
    }
    today.punchOutAt = now.toISOString();
    today.workMinutes = Math.max(
      0,
      Math.round((new Date(today.punchOutAt).getTime() - new Date(today.punchInAt).getTime()) / 60000)
    );
  }

  const updated = await db.updateById('employeeOperations', operations._id, {
    attendance,
    updatedAt: now.toISOString(),
  });
  res.json({ operations: updated });
});

// POST /api/employees/operations/daily-report — Submit today's work report
router.post('/operations/daily-report', requireAuth, requireTenant, async (req: AuthenticatedRequest, res) => {
  const parsed = dailyReportSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Summary and work hours are required.' });
    return;
  }
  let operations = await db.findOne('employeeOperations', {
    tenantId: req.tenantId!,
    userId: req.user!._id,
  });
  const now = new Date();
  if (!operations) {
    operations = await db.insertOne('employeeOperations', {
      tenantId: req.tenantId!,
      userId: req.user!._id,
      attendance: [],
      dailyReports: [],
      certificates: [],
      scorecard: { attendanceScore: 0, workScore: 0, overallScore: 0, updatedAt: now.toISOString() },
      progress: [],
      salary: { baseSalary: 0, currency: 'INR', paymentDay: 1, lastPaidAt: null },
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    });
  }
  const date = now.toISOString().slice(0, 10);
  const reports = operations.dailyReports.filter((report) => report.date !== date);
  reports.unshift({
    date,
    summary: parsed.data.summary,
    completedTasks: parsed.data.completedTasks,
    workHours: parsed.data.workHours,
    submittedAt: now.toISOString(),
  });
  const updated = await db.updateById('employeeOperations', operations._id, {
    dailyReports: reports.slice(0, 100),
    updatedAt: now.toISOString(),
  });
  res.status(201).json({ operations: updated });
});

// GET /api/employees/operations/company — Company owner/manager operations overview
router.get('/operations/company', requireAuth, requireTenant, requirePermission('employees:read'), async (req: AuthenticatedRequest, res) => {
  const employees = await db.find('users', { tenantId: req.tenantId! });
  const operations = await db.find('employeeOperations', { tenantId: req.tenantId! });
  const today = new Date().toISOString().slice(0, 10);
  const items = employees.map((employee) => {
    const record = operations.find((item) => item.userId === employee._id);
    const todayAttendance = record?.attendance.find((entry) => entry.date === today) || null;
    const todayReport = record?.dailyReports.find((entry) => entry.date === today) || null;
    return {
      employee: sanitizeUserRecord(employee),
      attendanceToday: todayAttendance,
      dailyReportToday: todayReport,
      reportCount: record?.dailyReports.length || 0,
      scorecard: record?.scorecard || null,
    };
  });
  res.json({ items, date: today });
});

// GET /api/employees/:id — Strictly isolated by req.tenantId (IDOR protected)
router.get('/:id', requireAuth, requireTenant, requirePermission('employees:read'), async (req: AuthenticatedRequest, res) => {
  const employee = await db.findById('users', String(req.params.id));
  if (!employee || employee.tenantId !== req.tenantId!) {
    res.status(404).json({ error: 'Employee not found.' });
    return;
  }
  res.json({ employee: sanitizeUserRecord(employee) });
});

// PATCH /api/employees/:id — Assign role, suspend/activate, update job info (IDOR & escalation protected)
router.patch('/:id', requireAuth, requireTenant, requirePermission('employees:manage'), async (req: AuthenticatedRequest, res) => {
  const parsed = updateEmployeeSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid employee update.' });
    return;
  }

  const target = await db.findById('users', String(req.params.id));
  if (!target || target.tenantId !== req.tenantId!) {
    res.status(404).json({ error: 'Employee not found.' });
    return;
  }

  if (target.roleSlug === 'company_owner' && target._id !== req.user!._id) {
    res.status(403).json({ error: 'Company Owner account cannot be modified by another user.' });
    return;
  }

  if (target._id === req.user!._id && (parsed.data.status === 'suspended' || parsed.data.roleId)) {
    res.status(400).json({ error: 'You cannot suspend or change your own role.' });
    return;
  }

  const targetCurrentRole = await db.findById('roles', target.roleId);
  if (
    !req.user!.isSuperAdmin &&
    req.user!.roleSlug !== 'company_owner' &&
    targetCurrentRole &&
    targetCurrentRole.level >= req.user!.roleLevel
  ) {
    res.status(403).json({ error: 'Cannot modify a user with equal or higher role privileges.' });
    return;
  }

  const patch: Record<string, any> = { updatedAt: new Date().toISOString() };
  let roleChangedTo: string | null = null;

  if (parsed.data.roleId && parsed.data.roleId !== target.roleId) {
    const newRole = await db.findById('roles', parsed.data.roleId);
    if (!newRole || newRole.tenantId !== req.tenantId!) {
      res.status(404).json({ error: 'Role not found in this organization.' });
      return;
    }
    if (newRole.slug === 'company_owner') {
      res.status(403).json({ error: 'Company Owner role cannot be assigned.' });
      return;
    }
    if (!req.user!.isSuperAdmin && req.user!.roleSlug !== 'company_owner' && newRole.level >= req.user!.roleLevel) {
      res.status(403).json({ error: 'Cannot escalate a user to a role equal to or above your own.' });
      return;
    }
    patch.roleId = newRole._id;
    patch.roleSlug = newRole.slug;
    patch.roleName = newRole.name;
    roleChangedTo = newRole.name;
  }

  if (parsed.data.status) {
    patch.status = parsed.data.status;
    if (parsed.data.status === 'suspended') {
      await db.updateMany('refreshTokens', { userId: target._id }, { revokedAt: new Date().toISOString() });
    }
  }
  if (parsed.data.jobTitle) patch.jobTitle = parsed.data.jobTitle;
  if (parsed.data.department) patch.department = parsed.data.department;

  const updated = await db.updateById('users', target._id, patch);

  await recordAuditLog({
    tenantId: req.tenantId!,
    userId: req.user!._id,
    userEmail: req.user!.email,
    userName: req.user!.fullName,
    action: roleChangedTo
      ? 'role.assigned'
      : parsed.data.status
        ? `employee.${parsed.data.status}`
        : 'employee.updated',
    targetResource: 'user',
    targetId: target._id,
    ipAddress: getClientIp(req),
    metadata: {
      targetEmail: target.email,
      role: roleChangedTo || target.roleName,
      status: parsed.data.status || target.status,
    },
  });

  if (roleChangedTo) {
    await createNotification({
      tenantId: req.tenantId!,
      userId: target._id,
      type: 'role',
      title: 'Role Updated',
      message: `Your workspace role was updated to ${roleChangedTo} by ${req.user!.fullName}.`,
      linkView: 'profile',
    });
  }

  emitToTenant(req.tenantId!, 'employee:updated', sanitizeUserRecord(updated));
  res.json({ employee: sanitizeUserRecord(updated) });
});

// DELETE /api/employees/:id — Remove employee strictly within req.tenantId
router.delete('/:id', requireAuth, requireTenant, requirePermission('employees:manage'), async (req: AuthenticatedRequest, res) => {
  const target = await db.findById('users', String(req.params.id));
  if (!target || target.tenantId !== req.tenantId!) {
    res.status(404).json({ error: 'Employee not found.' });
    return;
  }
  if (target._id === req.user!._id) {
    res.status(400).json({ error: 'You cannot remove your own account.' });
    return;
  }
  if (target.roleSlug === 'company_owner') {
    res.status(403).json({ error: 'Company Owner cannot be removed.' });
    return;
  }

  const targetRole = await db.findById('roles', target.roleId);
  if (
    !req.user!.isSuperAdmin &&
    req.user!.roleSlug !== 'company_owner' &&
    targetRole &&
    targetRole.level >= req.user!.roleLevel
  ) {
    res.status(403).json({ error: 'Cannot remove a user with equal or higher role privileges.' });
    return;
  }

  await db.updateMany('refreshTokens', { userId: target._id }, { revokedAt: new Date().toISOString() });
  await db.deleteById('users', target._id);

  await recordAuditLog({
    tenantId: req.tenantId!,
    userId: req.user!._id,
    userEmail: req.user!.email,
    userName: req.user!.fullName,
    action: 'employee.removed',
    targetResource: 'user',
    targetId: target._id,
    ipAddress: getClientIp(req),
    metadata: { removedEmail: target.email, removedName: target.fullName },
  });

  emitToTenant(req.tenantId!, 'employee:removed', { _id: target._id });
  res.json({ message: 'Employee removed from organization.' });
});

export default router;
