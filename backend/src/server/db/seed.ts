import type { PermissionDoc, PermissionKey, PlanDoc, RoleDoc } from '../../../../shared/types.ts';
import { db } from './store.ts';
import { computeInitials, hashPassword } from '../services/crypto.ts';

export const SYSTEM_PERMISSIONS: Omit<PermissionDoc, '_id'>[] = [
  {
    key: 'dashboard:view',
    module: 'Dashboard',
    label: 'View Workspace Dashboard',
    description: 'Access workspace KPIs, usage analytics, and activity summary.',
  },
  {
    key: 'employees:read',
    module: 'Employees',
    label: 'View Employees',
    description: 'Search, filter, and inspect employee profiles within the organization.',
  },
  {
    key: 'employees:invite',
    module: 'Employees',
    label: 'Invite Employees',
    description: 'Send, resend, or revoke email invitations for new workspace members.',
  },
  {
    key: 'employees:manage',
    module: 'Employees',
    label: 'Manage Employees',
    description: 'Assign roles, suspend/activate accounts, or remove employees.',
  },
  {
    key: 'roles:read',
    module: 'Roles & RBAC',
    label: 'View Roles & Permissions',
    description: 'Inspect organization roles and their assigned permission matrices.',
  },
  {
    key: 'roles:manage',
    module: 'Roles & RBAC',
    label: 'Manage Roles & Permissions',
    description: 'Create custom roles and modify configurable permission assignments.',
  },
  {
    key: 'company:read',
    module: 'Organization',
    label: 'View Company Profile',
    description: 'Read company profile details, workspaces, and compliance metadata.',
  },
  {
    key: 'company:manage',
    module: 'Organization',
    label: 'Manage Company Profile',
    description: 'Edit company name, industry, region, timezone, and workspace instances.',
  },
  {
    key: 'subscription:read',
    module: 'Subscription',
    label: 'View Subscription & Plans',
    description: 'View active plan limits, usage quotas, and billing history.',
  },
  {
    key: 'subscription:manage',
    module: 'Subscription',
    label: 'Manage Subscription Plan',
    description: 'Upgrade or downgrade subscription plans and billing cadence.',
  },
  {
    key: 'audit:read',
    module: 'Security & Audit',
    label: 'View Audit Logs',
    description: 'Search and filter organization-wide immutable security audit trails.',
  },
  {
    key: 'notifications:read',
    module: 'Notifications',
    label: 'View Notifications',
    description: 'Receive real-time alerts and manage notification read status.',
  },
  {
    key: 'settings:manage',
    module: 'Security & Settings',
    label: 'Manage Workspace Settings',
    description: 'Configure password policy, session timeouts, webhooks, and alert rules.',
  },
  {
    key: 'platform:superadmin',
    module: 'Platform',
    label: 'Platform Super Admin',
    description: 'View platform-wide tenant analytics and manage tenant status.',
  },
];

export const SYSTEM_PLANS: Omit<PlanDoc, '_id'>[] = [
  {
    code: 'free',
    name: 'Free',
    audience: 'For early-stage teams validating multi-tenant workflows',
    monthlyPrice: 0,
    annualPrice: 0,
    limits: {
      maxUsers: 5,
      maxWorkspaces: 1,
      maxCustomRoles: 0,
      auditRetentionDays: 14,
      apiRequestsPerDay: 5000,
    },
    features: {
      customRoles: false,
      realtimeAlerts: true,
      advancedAnalytics: false,
      ssoReady: false,
      prioritySupport: false,
      auditExport: false,
    },
    sortOrder: 1,
  },
  {
    code: 'starter',
    name: 'Starter',
    audience: 'For growing companies onboarding cross-functional departments',
    monthlyPrice: 49,
    annualPrice: 39,
    limits: {
      maxUsers: 25,
      maxWorkspaces: 3,
      maxCustomRoles: 3,
      auditRetentionDays: 90,
      apiRequestsPerDay: 50000,
    },
    features: {
      customRoles: true,
      realtimeAlerts: true,
      advancedAnalytics: true,
      ssoReady: false,
      prioritySupport: false,
      auditExport: true,
    },
    sortOrder: 2,
  },
  {
    code: 'professional',
    name: 'Professional',
    audience: 'For scaling B2B operations requiring granular RBAC and governance',
    monthlyPrice: 149,
    annualPrice: 119,
    limits: {
      maxUsers: 150,
      maxWorkspaces: 10,
      maxCustomRoles: 20,
      auditRetentionDays: 365,
      apiRequestsPerDay: 250000,
    },
    features: {
      customRoles: true,
      realtimeAlerts: true,
      advancedAnalytics: true,
      ssoReady: true,
      prioritySupport: true,
      auditExport: true,
    },
    sortOrder: 3,
  },
  {
    code: 'enterprise',
    name: 'Enterprise',
    audience: 'For regulated organizations with unlimited seats and dedicated SLAs',
    monthlyPrice: 499,
    annualPrice: 399,
    limits: {
      maxUsers: 2000,
      maxWorkspaces: 50,
      maxCustomRoles: 100,
      auditRetentionDays: 1825,
      apiRequestsPerDay: 5000000,
    },
    features: {
      customRoles: true,
      realtimeAlerts: true,
      advancedAnalytics: true,
      ssoReady: true,
      prioritySupport: true,
      auditExport: true,
    },
    sortOrder: 4,
  },
];

export const DEFAULT_TENANT_ROLES: Array<{
  name: string;
  slug: string;
  description: string;
  level: number;
  permissions: PermissionKey[];
}> = [
  {
    name: 'Company Owner',
    slug: 'company_owner',
    description: 'Full administrative control over tenant workspace, billing, roles, and security.',
    level: 90,
    permissions: [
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
    ],
  },
  {
    name: 'Company Admin',
    slug: 'company_admin',
    description: 'Manages employees, invitations, custom roles, and workspace settings.',
    level: 70,
    permissions: [
      'dashboard:view',
      'employees:read',
      'employees:invite',
      'employees:manage',
      'roles:read',
      'roles:manage',
      'company:read',
      'company:manage',
      'subscription:read',
      'audit:read',
      'notifications:read',
      'settings:manage',
    ],
  },
  {
    name: 'Manager',
    slug: 'manager',
    description: 'Oversees team members, invites new hires, and monitors workspace activity.',
    level: 50,
    permissions: [
      'dashboard:view',
      'employees:read',
      'employees:invite',
      'roles:read',
      'company:read',
      'subscription:read',
      'audit:read',
      'notifications:read',
    ],
  },
  {
    name: 'Employee',
    slug: 'employee',
    description: 'Standard organization member with access to workspace dashboard and directory.',
    level: 30,
    permissions: ['dashboard:view', 'employees:read', 'company:read', 'notifications:read'],
  },
  {
    name: 'Viewer',
    slug: 'viewer',
    description: 'Read-only observer access to dashboards and workspace status.',
    level: 10,
    permissions: ['dashboard:view', 'company:read', 'notifications:read'],
  },
];

export async function provisionDefaultRolesForTenant(tenantId: string): Promise<RoleDoc[]> {
  const now = new Date().toISOString();
  const created: RoleDoc[] = [];

  for (const tpl of DEFAULT_TENANT_ROLES) {
    const existing = await db.findOne('roles', { tenantId, slug: tpl.slug });
    if (existing) {
      created.push(existing);
      continue;
    }
    const role = await db.insertOne('roles', {
      tenantId,
      name: tpl.name,
      slug: tpl.slug,
      description: tpl.description,
      level: tpl.level,
      isSystem: true,
      permissions: tpl.permissions,
      createdAt: now,
      updatedAt: now,
    });
    created.push(role);
  }

  return created;
}

export async function ensureSuperAdminRole(): Promise<RoleDoc> {
  const existing = await db.findOne('roles', { tenantId: null, slug: 'super_admin' });
  if (existing) return existing;
  const now = new Date().toISOString();
  return db.insertOne('roles', {
    tenantId: null,
    name: 'Super Admin',
    slug: 'super_admin',
    description: 'Platform-wide governance administrator across all tenants.',
    level: 100,
    isSystem: true,
    permissions: SYSTEM_PERMISSIONS.map((p) => p.key),
    createdAt: now,
    updatedAt: now,
  });
}

export async function seedSystemData(): Promise<void> {
  for (const perm of SYSTEM_PERMISSIONS) {
    const exists = await db.findOne('permissions', { key: perm.key });
    if (!exists) {
      await db.insertOne('permissions', perm);
    }
  }

  for (const plan of SYSTEM_PLANS) {
    const exists = await db.findOne('plans', { code: plan.code });
    if (!exists) {
      await db.insertOne('plans', plan);
    }
  }

  const superRole = await ensureSuperAdminRole();

  // If SUPER_ADMIN_EMAIL and SUPER_ADMIN_PASSWORD are configured in environment, ensure account exists
  const envEmail = process.env.SUPER_ADMIN_EMAIL?.trim().toLowerCase();
  const envPassword = process.env.SUPER_ADMIN_PASSWORD?.trim();
  if (envEmail && envPassword && envPassword.length >= 8) {
    const existingAdmin = await db.findOne('users', { email: envEmail });
    const now = new Date().toISOString();
    const passwordHash = await hashPassword(envPassword);
    if (!existingAdmin) {
      await db.insertOne('users', {
        tenantId: null,
        email: envEmail,
        passwordHash,
        fullName: 'Platform Super Admin',
        jobTitle: 'Chief Platform Architect',
        department: 'Platform Governance',
        avatarInitials: computeInitials('Platform Super Admin'),
        roleId: superRole._id,
        roleSlug: superRole.slug,
        roleName: superRole.name,
        isSuperAdmin: true,
        isVerified: true,
        status: 'active',
        otpHash: null,
        otpExpiresAt: null,
        otpPurpose: null,
        lastLoginAt: null,
        createdAt: now,
        updatedAt: now,
      });
    } else if (!existingAdmin.isSuperAdmin) {
      await db.updateById('users', existingAdmin._id, {
        isSuperAdmin: true,
        roleId: superRole._id,
        roleSlug: superRole.slug,
        roleName: superRole.name,
        passwordHash,
        isVerified: true,
        status: 'active',
        updatedAt: now,
      });
    }
  }
}
