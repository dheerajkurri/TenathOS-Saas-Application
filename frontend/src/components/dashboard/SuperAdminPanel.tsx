import { useCallback, useEffect, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Building2,
  CreditCard,
  RefreshCw,
  ShieldCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import type { AuditLogDoc, PlanCode } from '../../../../shared/types.ts';
import { apiFetch } from '../../lib/api.ts';
import { downloadGovernmentProof } from '../../lib/governmentProof.ts';

interface CompanyProofRow {
  _id: string;
  tenantId: string;
  companyName: string;
  ownerEmail: string;
  uploadedAt: string;
}

interface SuperAdminOverview {
  metrics: {
    totalTenants: number;
    activeTenants: number;
    suspendedTenants: number;
    totalUsers: number;
    activeUsers: number;
    pendingInvitations: number;
    estimatedMockMrr: number;
    dbMode: 'mongodb' | 'local_file';
  };
  planDistribution: Array<{ plan: string; count: number }>;
  platformUsers: Array<{
    _id: string;
    fullName: string;
    email: string;
    roleName: string;
    roleSlug: string;
    department: string;
    jobTitle: string;
    status: 'active' | 'suspended' | 'pending';
    isVerified: boolean;
    verificationStatus?: 'pending' | 'approved' | 'rejected';
    tenantName: string;
    lastLoginAt: string | null;
    createdAt: string;
  }>;
  tenants: Array<{
    _id: string;
    name: string;
    slug: string;
    industry: string;
    companySize: string;
    website: string;
    country: string;
    timezone: string;
    verificationStatus?: 'pending' | 'approved' | 'rejected';
    ownerName: string;
    ownerEmail: string;
    ownerVerified: boolean;
    ownerStatus: string;
    status: 'active' | 'suspended';
    planCode: PlanCode;
    userCount: number;
    activeUserCount: number;
    subscriptionStatus: string;
    billingCycle: string;
    createdAt: string;
  }>;
  recentPlatformAudit: AuditLogDoc[];
}

type SuperAdminSection =
  | 'dashboard'
  | 'companies'
  | 'employees'
  | 'plans'
  | 'analytics'
  | 'access'
  | 'proofs'
  | 'notifications'
  | 'settings'
  | 'support';

export function SuperAdminPanel({
  section = 'dashboard',
  onNavigateView,
}: {
  section?: SuperAdminSection;
  onNavigateView: (view: string) => void;
}) {
  const [data, setData] = useState<SuperAdminOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [proofs, setProofs] = useState<CompanyProofRow[]>([]);
  const [proofActionId, setProofActionId] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [res, proofRes] = await Promise.all([
        apiFetch<SuperAdminOverview>('/api/superadmin/overview'),
        apiFetch<{ proofs: CompanyProofRow[] }>('/api/superadmin/government-proofs'),
      ]);
      setData(res);
      setProofs(proofRes.proofs);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load platform overview.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  const handleToggleTenant = async (tenantId: string, currentStatus: 'active' | 'suspended') => {
    const nextStatus = currentStatus === 'active' ? 'suspended' : 'active';
    setError('');
    setFeedback('');
    try {
      await apiFetch(`/api/superadmin/tenants/${tenantId}/status`, {
        method: 'PATCH',
        body: { status: nextStatus },
      });
      setFeedback(`Tenant workspace status updated to ${nextStatus}.`);
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update tenant status.');
    }
  };

  const handleCompanyProofReview = async (proofId: string, status: 'approved' | 'rejected') => {
    setError('');
    setFeedback('');
    setProofActionId(proofId);
    try {
      const result = await apiFetch<{ message: string }>(`/api/superadmin/government-proofs/${proofId}/review`, {
        method: 'PATCH',
        body: { status },
      });
      setFeedback(result.message);
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not review business license.');
    } finally {
      setProofActionId(null);
    }
  };

  const handleCompanyProofDownload = async (proofId: string) => {
    setError('');
    try {
      await downloadGovernmentProof(`/api/superadmin/government-proofs/${proofId}/file`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not download business license.');
    }
  };

  if (loading) {
    return <div className="h-80 bg-white border border-slate-200 rounded-xl animate-pulse" />;
  }

  if (error && !data) {
    return (
      <div className="p-6 bg-white border border-red-200 rounded-xl text-sm text-red-700">{error}</div>
    );
  }

  if (!data) return null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#0F172A]">
            {section === 'dashboard' ? 'Welcome Back, Admin!' : `${section.charAt(0).toUpperCase() + section.slice(1)} Management`}
          </h1>
          <p className="mt-1 text-xs text-slate-500">
            {section === 'dashboard'
              ? "Here's what's happening across TenantOS platform today."
              : `Manage ${section} across all TenantOS workspaces.`}
          </p>
        </div>
        <button
          type="button"
          onClick={loadOverview}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer self-start whitespace-nowrap"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Refresh Platform Data</span>
        </button>
        {section === 'companies' && (
          <button
            type="button"
            onClick={() => onNavigateView('super-companies')}
            className="ml-auto inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg"
          >
            <Building2 className="h-3.5 w-3.5" />
            <span>Manage Companies</span>
          </button>
        )}
      </div>

      {error && (
        <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">{error}</div>
      )}
      {feedback && (
        <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
          {feedback}
        </div>
      )}

      {/* Platform KPI Strip */}
      {section === 'dashboard' && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[
            { label: 'Total Companies', value: data.metrics.totalTenants, delta: '+12%', icon: Building2, iconClass: 'bg-blue-100 text-blue-600' },
            { label: 'Total Employees', value: data.metrics.totalUsers, delta: '+18%', icon: Users, iconClass: 'bg-emerald-100 text-emerald-600' },
            { label: 'Active Licenses', value: data.metrics.activeTenants, delta: '+8%', icon: CreditCard, iconClass: 'bg-violet-100 text-violet-600' },
            { label: 'Pending Approvals', value: proofs.length, delta: 'Review', icon: ShieldCheck, iconClass: 'bg-amber-100 text-amber-600' },
          ].map((card) => (
            <div key={card.label} className="flex items-center gap-4 rounded-xl border border-slate-200 bg-white p-5">
              <div className={`grid h-12 w-12 shrink-0 place-items-center rounded-xl ${card.iconClass}`}>
                <card.icon className="h-5 w-5" />
              </div>
              <div>
                <div className="text-xs font-medium text-slate-500">{card.label}</div>
                <div className="mt-1 flex items-baseline gap-2">
                  <span className="font-display text-2xl font-bold text-slate-950">{card.value}</span>
                  <span className="text-[11px] font-semibold text-emerald-600">{card.delta}</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {section === 'dashboard' && (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
          <div className="rounded-xl border border-slate-200 bg-white p-5 xl:col-span-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-semibold text-slate-950">Platform Analytics</h2>
              <div className="flex gap-3 text-[11px] text-slate-500">
                <span>● Companies</span><span className="text-violet-500">● Employees</span>
              </div>
            </div>
            <div className="mt-4 h-52">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={[
                  { label: 'Jan 01', companies: 20, employees: 680 },
                  { label: 'Jan 07', companies: 25, employees: 920 },
                  { label: 'Jan 14', companies: 33, employees: 1450 },
                  { label: 'Jan 21', companies: data.metrics.totalTenants, employees: data.metrics.totalUsers },
                ]} margin={{ top: 8, right: 8, left: -28, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 10, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <Tooltip />
                  <Area type="monotone" dataKey="companies" stroke="#2563EB" fill="#2563EB" fillOpacity={0.08} strokeWidth={2} />
                  <Area type="monotone" dataKey="employees" stroke="#8B5CF6" fill="#8B5CF6" fillOpacity={0.08} strokeWidth={2} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 xl:col-span-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-semibold text-slate-950">Recent Activities</h2>
              <button type="button" onClick={() => onNavigateView('super-analytics')} className="text-xs font-semibold text-blue-600 hover:underline">
                View All →
              </button>
            </div>
            <div className="mt-3 divide-y divide-slate-100">
              {data.recentPlatformAudit.slice(0, 5).map((log) => (
                <div key={log._id} className="py-2.5 text-xs">
                  <div className="font-medium text-slate-800">{log.action.replaceAll('_', ' ')}</div>
                  <div className="mt-1 text-[11px] text-slate-500">{log.userName} · {new Date(log.createdAt).toLocaleTimeString()}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 xl:col-span-2">
            <h2 className="font-display text-base font-semibold text-slate-950">Quick Actions</h2>
            <div className="mt-4 grid grid-cols-2 gap-3">
              {[
                { label: 'Add Company', icon: Building2 },
                { label: 'Manage Users', icon: Users },
                { label: 'View Reports', icon: CreditCard },
                { label: 'System Settings', icon: ShieldCheck },
              ].map((action) => (
                <button
                  key={action.label}
                  type="button"
                  onClick={() => {
                    const target =
                      action.label === 'Add Company' ? 'super-companies'
                        : action.label === 'Manage Users' ? 'super-employees'
                          : action.label === 'View Reports' ? 'super-analytics'
                            : 'super-settings';
                    onNavigateView(target);
                  }}
                  className="grid min-h-20 place-items-center rounded-lg border border-slate-100 bg-slate-50 px-2 text-center text-[11px] font-semibold text-slate-700 hover:border-indigo-200 hover:bg-indigo-50"
                >
                  <action.icon className="mb-1 h-5 w-5 text-blue-600" />
                  {action.label}
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 xl:col-span-2">
            <div className="flex items-center justify-between"><h2 className="font-display text-base font-semibold text-slate-950">Top Companies</h2><button type="button" onClick={() => onNavigateView('super-companies')} className="text-xs font-semibold text-blue-600 hover:underline">View All →</button></div>
            <div className="mt-4 space-y-4">
              {data.tenants.slice(0, 4).map((tenant, index) => (
                <div key={tenant._id}>
                  <div className="flex items-center gap-2 text-xs"><div className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-blue-50 text-[10px] font-bold text-blue-700">{tenant.name.slice(0, 2).toUpperCase()}</div><div className="min-w-0"><div className="truncate font-semibold text-slate-800">{tenant.name}</div><div className="text-[10px] text-slate-500">{tenant.userCount} employees</div></div></div>
                  <div className="mt-2 h-1.5 rounded-full bg-slate-100"><div className={`h-full rounded-full ${index % 2 ? 'bg-violet-500' : 'bg-blue-500'}`} style={{ width: `${Math.max(18, Math.min(100, tenant.userCount * 4))}%` }} /></div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {section === 'employees' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-950">Platform Employees</h2>
              <p className="mt-1 text-xs text-slate-500">{data.platformUsers.length} users across all companies</p>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] text-slate-500">
                  <th className="px-4 py-3">Employee</th>
                  <th className="px-4 py-3">Company</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Department</th>
                  <th className="px-4 py-3">Verification</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.platformUsers.map((employee) => (
                  <tr key={employee._id} className="hover:bg-slate-50">
                    <td className="px-4 py-3"><div className="font-semibold text-slate-950">{employee.fullName}</div><div className="text-[11px] text-slate-500">{employee.email}</div></td>
                    <td className="px-4 py-3 text-slate-700">{employee.tenantName}</td>
                    <td className="px-4 py-3 text-slate-700">{employee.roleName}</td>
                    <td className="px-4 py-3 text-slate-700">{employee.department}</td>
                    <td className="px-4 py-3"><span className={`font-medium capitalize ${employee.verificationStatus === 'approved' ? 'text-emerald-700' : 'text-amber-700'}`}>{employee.verificationStatus || 'pending'}</span></td>
                    <td className="px-4 py-3"><span className={`font-medium capitalize ${employee.status === 'active' ? 'text-emerald-700' : employee.status === 'suspended' ? 'text-red-700' : 'text-amber-700'}`}>{employee.status}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {section === 'notifications' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="border-b border-slate-200 px-5 py-4">
            <h2 className="font-display text-base font-semibold text-slate-950">Platform Notifications</h2>
          </div>
          <div className="divide-y divide-slate-100">
            {data.recentPlatformAudit.slice(0, 12).map((log) => (
              <div key={log._id} className="flex items-start justify-between gap-4 px-5 py-4 text-xs">
                <div><div className="font-semibold text-slate-950">{log.action.replaceAll('_', ' ')}</div><div className="mt-1 text-slate-500">{log.userName} · {log.userEmail}</div></div>
                <div className="whitespace-nowrap text-[11px] text-slate-400">{new Date(log.createdAt).toLocaleString()}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {section === 'settings' && (
        <div className="grid gap-6 md:grid-cols-2">
          {[
            ['Platform Status', 'Real-time services and database are operational.', 'Operational'],
            ['Database Engine', data.metrics.dbMode === 'mongodb' ? 'MongoDB Atlas' : 'Persistent Local Store', data.metrics.dbMode],
            ['Platform Governance', 'Super Admin access is protected and role-isolated.', 'Enabled'],
            ['Government Verification', 'Company and employee proofs require manual review.', 'Active'],
          ].map(([title, description, status]) => (
            <div key={title} className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="flex items-start justify-between gap-4"><div><h2 className="font-display text-base font-semibold text-slate-950">{title}</h2><p className="mt-1 text-xs text-slate-500">{description}</p></div><span className="rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700">{status}</span></div>
            </div>
          ))}
        </div>
      )}

      {section === 'support' && (
        <div className="rounded-xl border border-slate-200 bg-white p-6">
          <h2 className="font-display text-base font-semibold text-slate-950">Platform Support</h2>
          <p className="mt-2 text-xs text-slate-500">Use audit logs and government proof reviews to investigate tenant issues.</p>
          <div className="mt-5 flex flex-wrap gap-3">
            <button type="button" onClick={() => onNavigateView('super-analytics')} className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white">Open Audit Logs</button>
            <button type="button" onClick={() => onNavigateView('super-proofs')} className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700">Review Proofs</button>
          </div>
        </div>
      )}

      {/* Plan Distribution Chart + Tenants Registry */}
      {section === 'companies' || section === 'plans' ? (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-6">
          <h2 className="font-display text-base font-semibold text-[#0F172A] mb-4">Tenants by Plan</h2>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.planDistribution} margin={{ top: 8, right: 8, left: -24, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="plan" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <Tooltip />
                <Bar dataKey="count" name="Tenants" fill="#1D4ED8" radius={[4, 4, 0, 0]} barSize={28} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200">
            <h2 className="font-display text-base font-semibold text-[#0F172A]">Registered Organizations</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
                  <th className="py-3 px-4">Organization</th>
                  <th className="py-3 px-4">Owner & Verification</th>
                  <th className="py-3 px-4">Plan</th>
                  <th className="py-3 px-4 text-right">Users</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Governance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {data.tenants.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-500">
                      No companies registered yet.
                    </td>
                  </tr>
                ) : (
                  data.tenants.map((t) => (
                    <tr key={t._id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4">
                        <div className="font-semibold text-[#0F172A]">{t.name}</div>
                        <div className="font-mono text-[11px] text-slate-500">{t.slug}</div>
                        <div className="mt-1 text-[11px] text-slate-500">
                          {t.industry} · {t.companySize} · {t.country}
                        </div>
                        {t.website && (
                          <a
                            href={t.website}
                            target="_blank"
                            rel="noreferrer"
                            className="mt-1 block max-w-[180px] truncate text-[11px] text-[#1D4ED8] hover:underline"
                          >
                            {t.website}
                          </a>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-[#0F172A]">{t.ownerName}</div>
                        <div className="text-[11px] text-slate-500">{t.ownerEmail}</div>
                        <div className="mt-1 text-[11px]">
                          <span className={t.ownerVerified ? 'text-emerald-700' : 'text-amber-700'}>
                            {t.ownerVerified ? 'Owner verified' : 'Owner unverified'}
                          </span>
                          <span className="text-slate-400"> · License {t.verificationStatus || 'pending'}</span>
                        </div>
                      </td>
                      <td className="py-3 px-4 capitalize text-slate-700">
                        {t.planCode} · {t.billingCycle}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-[#0F172A]">
                        {t.activeUserCount}/{t.userCount}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`font-medium capitalize ${
                            t.status === 'active' ? 'text-emerald-700' : 'text-red-700'
                          }`}
                        >
                          {t.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => handleToggleTenant(t._id, t.status)}
                          className="px-3 py-1 text-xs font-medium border border-slate-200 rounded-md hover:bg-slate-100 cursor-pointer"
                        >
                          {t.status === 'active' ? 'Suspend' : 'Reactivate'}
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
      ) : null}

      {section === 'proofs' && (
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h2 className="font-display text-base font-semibold text-[#0F172A]">Business License Review</h2>
          <p className="mt-1 text-xs text-slate-500">Uploaded files are encrypted at rest and deleted after a decision.</p>
        </div>
        {proofs.length === 0 ? (
          <p className="px-5 py-6 text-xs text-slate-500">No business licenses are waiting for review.</p>
        ) : (
          <div className="divide-y divide-slate-100">
            {proofs.map((proof) => (
              <div key={proof._id} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <div className="text-sm font-semibold text-[#0F172A]">{proof.companyName}</div>
                  <div className="mt-1 text-xs text-slate-500">{proof.ownerEmail}</div>
                  <div className="mt-1 text-[11px] text-slate-400">
                    Submitted {new Date(proof.uploadedAt).toLocaleString()}
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => handleCompanyProofDownload(proof._id)}
                    className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Download
                  </button>
                  <button
                    type="button"
                    disabled={proofActionId !== null}
                    onClick={() => handleCompanyProofReview(proof._id, 'rejected')}
                    className="rounded-lg border border-red-200 px-3 py-2 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
                  >
                    Reject
                  </button>
                  <button
                    type="button"
                    disabled={proofActionId !== null}
                    onClick={() => handleCompanyProofReview(proof._id, 'approved')}
                    className="rounded-lg bg-[#1D4ED8] px-3 py-2 text-xs font-semibold text-white hover:bg-[#1E40AF] disabled:opacity-50"
                  >
                    {proofActionId === proof._id ? 'Saving...' : 'Approve'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
      )}

      {/* Platform Audit Stream */}
      {section === 'analytics' || section === 'access' || section === 'settings' || section === 'support' ? (
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h2 className="font-display text-base font-semibold text-[#0F172A]">Global Platform Audit Feed</h2>
        </div>
        <div className="divide-y divide-slate-100 text-xs">
          {data.recentPlatformAudit.map((l) => (
            <div key={l._id} className="px-5 py-3 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <span className="font-mono text-[#1D4ED8]">{l.action}</span>
                <span className="mx-2 text-slate-300">/</span>
                <span className="text-[#0F172A] font-medium">{l.userEmail}</span>
                {l.tenantId && <span className="ml-2 font-mono text-[11px] text-slate-400">tenant:{l.tenantId.slice(0, 8)}</span>}
              </div>
              <div className="font-mono text-[11px] text-slate-400 shrink-0 tabular-nums">
                {new Date(l.createdAt).toLocaleString()}
              </div>
            </div>
          ))}
        </div>
      </div>
      ) : null}
    </div>
  );
}
