import mongoose, { Schema, type Model } from 'mongoose';
import type {
  AuditLogDoc,
  GovernmentProofDoc,
  InvitationDoc,
  NotificationDoc,
  PermissionDoc,
  PlanDoc,
  RefreshTokenDoc,
  RoleDoc,
  SubscriptionDoc,
  TenantDoc,
  TenantSettingsDoc,
  UserDoc,
  EmployeeOperationsDoc,
} from '../../../../shared/types.ts';

const tenantSchema = new Schema<TenantDoc>(
  {
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 120 },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true, index: true },
    industry: { type: String, default: 'Technology', maxlength: 80 },
    companySize: { type: String, default: '11-50', maxlength: 40 },
    website: { type: String, default: '', maxlength: 200 },
    country: { type: String, default: 'United States', maxlength: 80 },
    timezone: { type: String, default: 'UTC', maxlength: 80 },
    status: { type: String, enum: ['active', 'suspended'], default: 'active', index: true },
    verificationStatus: { type: String, enum: ['pending', 'approved', 'rejected'], default: 'approved', index: true },
    ownerId: { type: String, required: true, index: true },
    planCode: {
      type: String,
      enum: ['free', 'starter', 'professional', 'enterprise'],
      default: 'free',
      index: true,
    },
  },
  { timestamps: true }
);

const permissionSchema = new Schema<PermissionDoc>({
  key: { type: String, required: true, unique: true, index: true },
  module: { type: String, required: true },
  label: { type: String, required: true },
  description: { type: String, required: true },
});

const roleSchema = new Schema<RoleDoc>(
  {
    tenantId: { type: String, default: null, index: true },
    name: { type: String, required: true, trim: true, maxlength: 60 },
    slug: { type: String, required: true, lowercase: true, trim: true },
    description: { type: String, default: '', maxlength: 240 },
    level: { type: Number, required: true, min: 1, max: 100 },
    isSystem: { type: Boolean, default: false },
    permissions: [{ type: String, required: true }],
  },
  { timestamps: true }
);
roleSchema.index({ tenantId: 1, slug: 1 }, { unique: true });

const userSchema = new Schema<UserDoc>(
  {
    tenantId: { type: String, default: null, index: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, index: true },
    passwordHash: { type: String, required: true },
    fullName: { type: String, required: true, trim: true, minlength: 2, maxlength: 100 },
    jobTitle: { type: String, default: 'Team Member', maxlength: 80 },
    department: { type: String, default: 'Operations', maxlength: 80 },
    avatarInitials: { type: String, required: true, maxlength: 4 },
    roleId: { type: String, required: true, index: true },
    roleSlug: { type: String, required: true },
    roleName: { type: String, required: true },
    isSuperAdmin: { type: Boolean, default: false, index: true },
    isVerified: { type: Boolean, default: false },
    status: { type: String, enum: ['active', 'suspended', 'pending'], default: 'pending', index: true },
    verificationStatus: { type: String, enum: ['pending', 'approved', 'rejected'], default: null, index: true },
    otpHash: { type: String, default: null },
    otpExpiresAt: { type: String, default: null },
    otpPurpose: { type: String, enum: ['verify_email', 'reset_password', null], default: null },
    lastLoginAt: { type: String, default: null },
  },
  { timestamps: true }
);
userSchema.index({ tenantId: 1, status: 1 });

const invitationSchema = new Schema<InvitationDoc>({
  tenantId: { type: String, required: true, index: true },
  email: { type: String, required: true, lowercase: true, trim: true },
  roleId: { type: String, required: true },
  roleName: { type: String, required: true },
  invitedBy: { type: String, required: true },
  invitedByName: { type: String, required: true },
  tokenHash: { type: String, required: true, unique: true, index: true },
  status: { type: String, enum: ['pending', 'accepted', 'revoked', 'expired'], default: 'pending' },
  expiresAt: { type: String, required: true },
  acceptedAt: { type: String, default: null },
  createdAt: { type: String, required: true },
});
invitationSchema.index({ tenantId: 1, email: 1, status: 1 });

const planSchema = new Schema<PlanDoc>({
  code: {
    type: String,
    enum: ['free', 'starter', 'professional', 'enterprise'],
    required: true,
    unique: true,
    index: true,
  },
  name: { type: String, required: true },
  audience: { type: String, required: true },
  monthlyPrice: { type: Number, required: true, min: 0 },
  annualPrice: { type: Number, required: true, min: 0 },
  limits: {
    maxUsers: { type: Number, required: true },
    maxWorkspaces: { type: Number, required: true },
    maxCustomRoles: { type: Number, required: true },
    auditRetentionDays: { type: Number, required: true },
    apiRequestsPerDay: { type: Number, required: true },
  },
  features: {
    customRoles: { type: Boolean, required: true },
    realtimeAlerts: { type: Boolean, required: true },
    advancedAnalytics: { type: Boolean, required: true },
    ssoReady: { type: Boolean, required: true },
    prioritySupport: { type: Boolean, required: true },
    auditExport: { type: Boolean, required: true },
  },
  sortOrder: { type: Number, required: true },
});

const subscriptionSchema = new Schema<SubscriptionDoc>({
  tenantId: { type: String, required: true, unique: true, index: true },
  planCode: {
    type: String,
    enum: ['free', 'starter', 'professional', 'enterprise'],
    required: true,
  },
  billingCycle: { type: String, enum: ['monthly', 'annual'], default: 'monthly' },
  status: { type: String, enum: ['active', 'trialing', 'past_due', 'canceled'], default: 'active' },
  startedAt: { type: String, required: true },
  expiresAt: { type: String, required: true },
  paymentProvider: { type: String, enum: ['mock_billing'], default: 'mock_billing' },
  history: [
    {
      changedAt: String,
      fromPlan: String,
      toPlan: String,
      amount: Number,
      billingCycle: String,
      changedBy: String,
      note: String,
      mockTransactionId: String,
    },
  ],
  updatedAt: { type: String, required: true },
});

const auditLogSchema = new Schema<AuditLogDoc>({
  tenantId: { type: String, default: null, index: true },
  userId: { type: String, required: true, index: true },
  userEmail: { type: String, required: true },
  userName: { type: String, required: true },
  action: { type: String, required: true, index: true },
  targetResource: { type: String, required: true },
  targetId: { type: String, default: null },
  ipAddress: { type: String, default: '0.0.0.0' },
  metadata: { type: Schema.Types.Mixed, default: {} },
  createdAt: { type: String, required: true, index: true },
});
auditLogSchema.index({ tenantId: 1, createdAt: -1 });

const notificationSchema = new Schema<NotificationDoc>({
  tenantId: { type: String, default: null, index: true },
  userId: { type: String, default: null, index: true },
  type: {
    type: String,
    enum: ['invitation', 'security', 'subscription', 'system', 'role', 'employee'],
    required: true,
  },
  title: { type: String, required: true },
  message: { type: String, required: true },
  isRead: { type: Boolean, default: false },
  readAt: { type: String, default: null },
  linkView: { type: String, default: null },
  createdAt: { type: String, required: true },
});
notificationSchema.index({ tenantId: 1, userId: 1, createdAt: -1 });

const refreshTokenSchema = new Schema<RefreshTokenDoc>({
  userId: { type: String, required: true, index: true },
  tenantId: { type: String, default: null, index: true },
  tokenHash: { type: String, required: true, unique: true, index: true },
  familyId: { type: String, required: true, index: true },
  userAgent: { type: String, default: '' },
  ipAddress: { type: String, default: '' },
  expiresAt: { type: String, required: true },
  revokedAt: { type: String, default: null },
  createdAt: { type: String, required: true },
});

const tenantSettingsSchema = new Schema<TenantSettingsDoc>({
  tenantId: { type: String, required: true, unique: true, index: true },
  allowEmployeeInvitesByManagers: { type: Boolean, default: true },
  enforceStrongPasswords: { type: Boolean, default: true },
  sessionTimeoutMinutes: { type: Number, default: 60, min: 15, max: 1440 },
  webhookUrl: { type: String, default: '' },
  notificationPreferences: {
    emailOnInvite: { type: Boolean, default: true },
    emailOnRoleChange: { type: Boolean, default: true },
    emailOnBillingChange: { type: Boolean, default: true },
    inAppRealtime: { type: Boolean, default: true },
  },
  workspaces: [
    {
      id: String,
      name: String,
      region: String,
      environment: { type: String, enum: ['production', 'staging', 'sandbox'] },
      createdAt: String,
    },
  ],
  updatedAt: { type: String, required: true },
});

const governmentProofSchema = new Schema<GovernmentProofDoc>({
  tenantId: { type: String, required: true, index: true },
  subjectType: { type: String, enum: ['company', 'employee'], required: true, index: true },
  subjectId: { type: String, required: true, index: true },
  documentType: { type: String, enum: ['business_license', 'aadhaar'], required: true },
  status: { type: String, enum: ['pending', 'approved', 'rejected'], required: true, index: true },
  storageKey: { type: String, default: null },
  mimeType: { type: String, enum: ['application/pdf', 'image/jpeg', 'image/png'], required: true },
  uploadedAt: { type: String, required: true },
  reviewedBy: { type: String, default: null },
  reviewedAt: { type: String, default: null },
});
governmentProofSchema.index({ tenantId: 1, subjectType: 1, status: 1 });

const employeeOperationsSchema = new Schema<EmployeeOperationsDoc>(
  {
    tenantId: { type: String, required: true, index: true },
    userId: { type: String, required: true, index: true },
    attendance: [
      {
        date: String,
        punchInAt: { type: String, default: null },
        punchOutAt: { type: String, default: null },
        status: { type: String, enum: ['present', 'absent', 'half-day'], default: 'present' },
        workMinutes: { type: Number, default: 0 },
      },
    ],
    dailyReports: [
      {
        date: String,
        summary: String,
        completedTasks: String,
        workHours: Number,
        submittedAt: String,
      },
    ],
    certificates: [
      {
        name: String,
        issuer: String,
        issuedAt: String,
        url: String,
      },
    ],
    scorecard: {
      attendanceScore: { type: Number, default: 0 },
      workScore: { type: Number, default: 0 },
      overallScore: { type: Number, default: 0 },
      updatedAt: { type: String, default: '' },
    },
    progress: [
      {
        title: String,
        status: { type: String, enum: ['not_started', 'in_progress', 'completed'] },
        percentage: Number,
        updatedAt: String,
      },
    ],
    salary: {
      baseSalary: { type: Number, default: 0 },
      currency: { type: String, default: 'INR' },
      paymentDay: { type: Number, default: 1 },
      lastPaidAt: { type: String, default: null },
    },
  },
  { timestamps: true }
);
employeeOperationsSchema.index({ tenantId: 1, userId: 1 }, { unique: true });

function getOrCreateModel<T>(name: string, schema: Schema<T>): Model<T> {
  return (mongoose.models[name] as Model<T>) || mongoose.model<T>(name, schema);
}

export const TenantModel = getOrCreateModel<TenantDoc>('Tenant', tenantSchema);
export const PermissionModel = getOrCreateModel<PermissionDoc>('Permission', permissionSchema);
export const RoleModel = getOrCreateModel<RoleDoc>('Role', roleSchema);
export const UserModel = getOrCreateModel<UserDoc>('User', userSchema);
export const InvitationModel = getOrCreateModel<InvitationDoc>('Invitation', invitationSchema);
export const PlanModel = getOrCreateModel<PlanDoc>('Plan', planSchema);
export const SubscriptionModel = getOrCreateModel<SubscriptionDoc>('Subscription', subscriptionSchema);
export const AuditLogModel = getOrCreateModel<AuditLogDoc>('AuditLog', auditLogSchema);
export const NotificationModel = getOrCreateModel<NotificationDoc>('Notification', notificationSchema);
export const RefreshTokenModel = getOrCreateModel<RefreshTokenDoc>('RefreshToken', refreshTokenSchema);
export const TenantSettingsModel = getOrCreateModel<TenantSettingsDoc>(
  'TenantSettings',
  tenantSettingsSchema
);
export const GovernmentProofModel = getOrCreateModel<GovernmentProofDoc>('GovernmentProof', governmentProofSchema);
export const EmployeeOperationsModel = getOrCreateModel<EmployeeOperationsDoc>(
  'EmployeeOperations',
  employeeOperationsSchema
);
