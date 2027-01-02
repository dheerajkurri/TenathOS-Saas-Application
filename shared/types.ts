export type PlanCode = 'free' | 'starter' | 'professional' | 'enterprise';

export type UserStatus = 'active' | 'suspended' | 'pending';
export type TenantStatus = 'active' | 'suspended';
export type InvitationStatus = 'pending' | 'accepted' | 'revoked' | 'expired';
export type SubscriptionStatus = 'active' | 'trialing' | 'past_due' | 'canceled';
export type BillingCycle = 'monthly' | 'annual';
export type GovernmentProofStatus = 'pending' | 'approved' | 'rejected';

export type PermissionKey =
  | 'dashboard:view'
  | 'employees:read'
  | 'employees:invite'
  | 'employees:manage'
  | 'roles:read'
  | 'roles:manage'
  | 'company:read'
  | 'company:manage'
  | 'subscription:read'
  | 'subscription:manage'
  | 'audit:read'
  | 'notifications:read'
  | 'settings:manage'
  | 'platform:superadmin';

export interface PermissionDoc {
  _id: string;
  key: PermissionKey;
  module: string;
  label: string;
  description: string;
}

export interface PlanDoc {
  _id: string;
  code: PlanCode;
  name: string;
  audience: string;
  monthlyPrice: number;
  annualPrice: number;
  limits: {
    maxUsers: number;
    maxWorkspaces: number;
    maxCustomRoles: number;
    auditRetentionDays: number;
    apiRequestsPerDay: number;
  };
  features: {
    customRoles: boolean;
    realtimeAlerts: boolean;
    advancedAnalytics: boolean;
    ssoReady: boolean;
    prioritySupport: boolean;
    auditExport: boolean;
  };
  sortOrder: number;
}

export interface TenantDoc {
  _id: string;
  name: string;
  slug: string;
  industry: string;
  companySize: string;
  website: string;
  country: string;
  timezone: string;
  status: TenantStatus;
  verificationStatus?: GovernmentProofStatus;
  ownerId: string;
  planCode: PlanCode;
  createdAt: string;
  updatedAt: string;
}

export interface RoleDoc {
  _id: string;
  tenantId: string | null;
  name: string;
  slug: string;
  description: string;
  level: number;
  isSystem: boolean;
  permissions: PermissionKey[];
  createdAt: string;
  updatedAt: string;
}

export interface UserDoc {
  _id: string;
  tenantId: string | null;
  email: string;
  passwordHash: string;
  fullName: string;
  jobTitle: string;
  department: string;
  avatarInitials: string;
  roleId: string;
  roleSlug: string;
  roleName: string;
  isSuperAdmin: boolean;
  isVerified: boolean;
  status: UserStatus;
  verificationStatus?: GovernmentProofStatus;
  otpHash: string | null;
  otpExpiresAt: string | null;
  otpPurpose: 'verify_email' | 'reset_password' | null;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface GovernmentProofDoc {
  _id: string;
  tenantId: string;
  subjectType: 'company' | 'employee';
  subjectId: string;
  documentType: 'business_license' | 'aadhaar';
  status: GovernmentProofStatus;
  storageKey: string | null;
  mimeType: 'application/pdf' | 'image/jpeg' | 'image/png';
  uploadedAt: string;
  reviewedBy: string | null;
  reviewedAt: string | null;
}

export interface GovernmentProofUpload {
  mimeType: 'application/pdf' | 'image/jpeg' | 'image/png';
  contentBase64: string;
}

export interface AttendanceEntry {
  date: string;
  punchInAt: string | null;
  punchOutAt: string | null;
  status: 'present' | 'absent' | 'half-day';
  workMinutes: number;
}

export interface DailyReportEntry {
  date: string;
  summary: string;
  completedTasks: string;
  workHours: number;
  submittedAt: string;
}

export interface EmployeeCertificate {
  name: string;
  issuer: string;
  issuedAt: string;
  url: string;
}

export interface EmployeeProgressEntry {
  title: string;
  status: 'not_started' | 'in_progress' | 'completed';
  percentage: number;
  updatedAt: string;
}

export interface EmployeeOperationsDoc {
  _id: string;
  tenantId: string;
  userId: string;
  attendance: AttendanceEntry[];
  dailyReports: DailyReportEntry[];
  certificates: EmployeeCertificate[];
  scorecard: {
    attendanceScore: number;
    workScore: number;
    overallScore: number;
    updatedAt: string;
  };
  progress: EmployeeProgressEntry[];
  salary: {
    baseSalary: number;
    currency: string;
    paymentDay: number;
    lastPaidAt: string | null;
  };
  createdAt: string;
  updatedAt: string;
}

export interface SafeUser {
  _id: string;
  tenantId: string | null;
  email: string;
  fullName: string;
  jobTitle: string;
  department: string;
  avatarInitials: string;
  roleId: string;
  roleSlug: string;
  roleName: string;
  roleLevel: number;
  permissions: PermissionKey[];
  isSuperAdmin: boolean;
  isVerified: boolean;
  status: UserStatus;
  verificationStatus?: GovernmentProofStatus;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface InvitationDoc {
  _id: string;
  tenantId: string;
  email: string;
  roleId: string;
  roleName: string;
  invitedBy: string;
  invitedByName: string;
  tokenHash: string;
  status: InvitationStatus;
  expiresAt: string;
  acceptedAt: string | null;
  createdAt: string;
}

export interface SubscriptionHistoryEntry {
  changedAt: string;
  fromPlan: PlanCode | null;
  toPlan: PlanCode;
  amount: number;
  billingCycle: BillingCycle;
  changedBy: string;
  note: string;
  mockTransactionId: string;
}

export interface SubscriptionDoc {
  _id: string;
  tenantId: string;
  planCode: PlanCode;
  billingCycle: BillingCycle;
  status: SubscriptionStatus;
  startedAt: string;
  expiresAt: string;
  paymentProvider: 'mock_billing';
  history: SubscriptionHistoryEntry[];
  updatedAt: string;
}

export interface AuditLogDoc {
  _id: string;
  tenantId: string | null;
  userId: string;
  userEmail: string;
  userName: string;
  action: string;
  targetResource: string;
  targetId: string | null;
  ipAddress: string;
  metadata: Record<string, string | number | boolean | null>;
  createdAt: string;
}

export interface NotificationDoc {
  _id: string;
  tenantId: string | null;
  userId: string | null;
  type: 'invitation' | 'security' | 'subscription' | 'system' | 'role' | 'employee';
  title: string;
  message: string;
  isRead: boolean;
  readAt: string | null;
  linkView: string | null;
  createdAt: string;
}

export interface RefreshTokenDoc {
  _id: string;
  userId: string;
  tenantId: string | null;
  tokenHash: string;
  familyId: string;
  userAgent: string;
  ipAddress: string;
  expiresAt: string;
  revokedAt: string | null;
  createdAt: string;
}

export interface WorkspaceEntry {
  id: string;
  name: string;
  region: string;
  environment: 'production' | 'staging' | 'sandbox';
  createdAt: string;
}

export interface TenantSettingsDoc {
  _id: string;
  tenantId: string;
  allowEmployeeInvitesByManagers: boolean;
  enforceStrongPasswords: boolean;
  sessionTimeoutMinutes: number;
  webhookUrl: string;
  notificationPreferences: {
    emailOnInvite: boolean;
    emailOnRoleChange: boolean;
    emailOnBillingChange: boolean;
    inAppRealtime: boolean;
  };
  workspaces: WorkspaceEntry[];
  updatedAt: string;
}

export interface DevEmailMessage {
  id: string;
  to: string;
  subject: string;
  body: string;
  codeOrToken?: string;
  createdAt: string;
}

export interface AuthSessionResponse {
  accessToken: string;
  user: SafeUser;
  tenant: TenantDoc | null;
  subscription: SubscriptionDoc | null;
  plan: PlanDoc | null;
}
