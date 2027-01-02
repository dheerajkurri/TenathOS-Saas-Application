import React, { useCallback, useEffect, useState } from 'react';
import { Plus, Save, Trash2 } from 'lucide-react';
import type { TenantDoc, TenantSettingsDoc } from '../../../../shared/types.ts';
import { useAuth } from '../../context/AuthContext.tsx';
import { apiFetch } from '../../lib/api.ts';

interface CompanyOperationsItem {
  employee: {
    _id: string;
    email: string;
    fullName: string;
    jobTitle: string;
    department: string;
    roleName: string;
    isVerified: boolean;
    status: 'active' | 'suspended' | 'pending';
    verificationStatus?: 'pending' | 'approved' | 'rejected';
  };
  attendanceToday: { punchInAt: string | null; punchOutAt: string | null; workMinutes: number } | null;
  dailyReportToday: { summary: string; completedTasks: string; workHours: number; submittedAt: string } | null;
  reportCount: number;
  scorecard: { overallScore: number } | null;
}

export function CompanySettingsPanel() {
  const { hasPermission, refreshSessionData } = useAuth();
  const [tenant, setTenant] = useState<TenantDoc | null>(null);
  const [settings, setSettings] = useState<TenantSettingsDoc | null>(null);
  const [loading, setLoading] = useState(true);
  const [savingCompany, setSavingCompany] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [operations, setOperations] = useState<CompanyOperationsItem[]>([]);

  // Workspace creation form
  const [wsName, setWsName] = useState('');
  const [wsRegion, setWsRegion] = useState<'us-east-1' | 'us-west-2' | 'eu-central-1' | 'ap-southeast-1'>('us-east-1');
  const [wsEnv, setWsEnv] = useState<'production' | 'staging' | 'sandbox'>('staging');
  const [creatingWs, setCreatingWs] = useState(false);

  const canManageCompany = hasPermission('company:manage');
  const canManageSettings = hasPermission('settings:manage');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch<{ tenant: TenantDoc; settings: TenantSettingsDoc }>('/api/tenants/current');
      setTenant(res.tenant);
      setSettings(res.settings);
      try {
        const operationsRes = await apiFetch<{ items: CompanyOperationsItem[] }>(
          '/api/employees/operations/company'
        );
        setOperations(operationsRes.items);
      } catch {
        setOperations([]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load company settings.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSaveCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tenant) return;
    setSavingCompany(true);
    setError('');
    setFeedback('');
    try {
      const res = await apiFetch<{ tenant: TenantDoc }>('/api/tenants/current', {
        method: 'PATCH',
        body: {
          name: tenant.name,
          industry: tenant.industry,
          companySize: tenant.companySize,
          website: tenant.website,
          country: tenant.country,
          timezone: tenant.timezone,
        },
      });
      setTenant(res.tenant);
      setFeedback('Company profile updated.');
      await refreshSessionData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update company profile.');
    } finally {
      setSavingCompany(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    setSavingSettings(true);
    setError('');
    setFeedback('');
    try {
      const res = await apiFetch<{ settings: TenantSettingsDoc }>('/api/tenants/settings', {
        method: 'PATCH',
        body: {
          allowEmployeeInvitesByManagers: settings.allowEmployeeInvitesByManagers,
          enforceStrongPasswords: settings.enforceStrongPasswords,
          sessionTimeoutMinutes: settings.sessionTimeoutMinutes,
          webhookUrl: settings.webhookUrl,
          notificationPreferences: settings.notificationPreferences,
        },
      });
      setSettings(res.settings);
      setFeedback('Workspace security and notification policies saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save workspace settings.');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleCreateWorkspace = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingWs(true);
    setError('');
    setFeedback('');
    try {
      const res = await apiFetch<{ settings: TenantSettingsDoc }>('/api/tenants/workspaces', {
        method: 'POST',
        body: { name: wsName, region: wsRegion, environment: wsEnv },
      });
      setSettings(res.settings);
      setWsName('');
      setFeedback('Workspace instance provisioned.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create workspace.');
    } finally {
      setCreatingWs(false);
    }
  };

  const handleDeleteWorkspace = async (id: string) => {
    setError('');
    setFeedback('');
    try {
      const res = await apiFetch<{ settings: TenantSettingsDoc }>(`/api/tenants/workspaces/${id}`, {
        method: 'DELETE',
      });
      setSettings(res.settings);
      setFeedback('Workspace removed.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete workspace.');
    }
  };

  if (loading || !tenant || !settings) {
    return <div className="h-80 bg-white border border-slate-200 rounded-xl animate-pulse" />;
  }

  const inputClass =
    'w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg text-[#0F172A] focus:outline-none focus:border-[#1D4ED8] disabled:bg-slate-50';

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-[#0F172A]">Company & Workspace Settings</h1>
        <p className="mt-1 text-xs text-slate-500">
          Organization identity, isolated workspace instances, and tenant security governance.
        </p>
      </div>

      {error && (
        <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">{error}</div>
      )}
      {feedback && (
        <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
          {feedback}
        </div>
      )}

      {/* Company Profile Form */}
      <form onSubmit={handleSaveCompany} className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex items-center justify-between pb-4 border-b border-slate-100">
          <div>
            <h2 className="font-display text-base font-semibold text-[#0F172A]">Organization Profile</h2>
            <p className="text-xs text-slate-500 font-mono">Slug: {tenant.slug} · ID: {tenant._id}</p>
          </div>
          {canManageCompany && (
            <button
              type="submit"
              disabled={savingCompany}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{savingCompany ? 'Saving...' : 'Save Profile'}</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">Company name</label>
            <input
              type="text"
              disabled={!canManageCompany}
              value={tenant.name}
              onChange={(e) => setTenant({ ...tenant, name: e.target.value })}
              className={inputClass}
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">Industry</label>
            <input
              type="text"
              disabled={!canManageCompany}
              value={tenant.industry}
              onChange={(e) => setTenant({ ...tenant, industry: e.target.value })}
              className={inputClass}
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">Company size</label>
            <select
              disabled={!canManageCompany}
              value={tenant.companySize}
              onChange={(e) => setTenant({ ...tenant, companySize: e.target.value })}
              className={inputClass}
            >
              <option value="1-10">1–10 employees</option>
              <option value="11-50">11–50 employees</option>
              <option value="51-200">51–200 employees</option>
              <option value="201-1000">201–1,000 employees</option>
              <option value="1000+">1,000+ employees</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">Website URL</label>
            <input
              type="url"
              disabled={!canManageCompany}
              value={tenant.website}
              onChange={(e) => setTenant({ ...tenant, website: e.target.value })}
              placeholder="https://company.com"
              className={inputClass}
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">Country</label>
            <input
              type="text"
              disabled={!canManageCompany}
              value={tenant.country}
              onChange={(e) => setTenant({ ...tenant, country: e.target.value })}
              className={inputClass}
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">Timezone</label>
            <select
              disabled={!canManageCompany}
              value={tenant.timezone}
              onChange={(e) => setTenant({ ...tenant, timezone: e.target.value })}
              className={inputClass}
            >
              <option value="UTC">UTC</option>
              <option value="America/New_York">America/New_York</option>
              <option value="America/Los_Angeles">America/Los_Angeles</option>
              <option value="Europe/London">Europe/London</option>
              <option value="Europe/Berlin">Europe/Berlin</option>
              <option value="Asia/Kolkata">Asia/Kolkata</option>
              <option value="Asia/Singapore">Asia/Singapore</option>
            </select>
          </div>
        </div>
      </form>

      {/* Company customer/member operations */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100">
          <h2 className="font-display text-base font-semibold text-[#0F172A]">Customer, Employee & Attendance Details</h2>
          <p className="mt-1 text-xs text-slate-500">
            Today&apos;s attendance, daily work report, employee identity, and Aadhaar verification status.
          </p>
        </div>
        {operations.length === 0 ? (
          <div className="p-6 text-xs text-slate-500">No employee customer records found.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] text-slate-500">
                  <th className="py-3 px-4">Employee / Customer</th>
                  <th className="py-3 px-4">Contact & Role</th>
                  <th className="py-3 px-4">Attendance Today</th>
                  <th className="py-3 px-4">Daily Report</th>
                  <th className="py-3 px-4">Aadhaar</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {operations.map((item) => (
                  <tr key={item.employee._id}>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-[#0F172A]">{item.employee.fullName}</div>
                      <div className="mt-0.5 text-[11px] text-slate-500">
                        {item.employee.jobTitle} · {item.employee.department}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="text-[#0F172A]">{item.employee.email}</div>
                      <div className="mt-0.5 text-[11px] text-slate-500">{item.employee.roleName}</div>
                    </td>
                    <td className="py-3 px-4">
                      {item.attendanceToday ? (
                        <>
                          <div className="text-emerald-700">
                            {item.attendanceToday.punchInAt
                              ? `In ${new Date(item.attendanceToday.punchInAt).toLocaleTimeString()}`
                              : 'Not punched in'}
                          </div>
                          <div className="mt-0.5 text-slate-500">
                            {item.attendanceToday.punchOutAt
                              ? `Out ${new Date(item.attendanceToday.punchOutAt).toLocaleTimeString()}`
                              : 'Still working'}
                            {' · '}
                            {item.attendanceToday.workMinutes} min
                          </div>
                        </>
                      ) : (
                        <span className="text-slate-500">No punch record</span>
                      )}
                    </td>
                    <td className="py-3 px-4 max-w-[280px]">
                      {item.dailyReportToday ? (
                        <>
                          <div className="line-clamp-2 text-[#0F172A]">{item.dailyReportToday.summary}</div>
                          <div className="mt-1 text-[11px] text-slate-500">
                            {item.dailyReportToday.workHours} hours · {item.reportCount} reports
                          </div>
                        </>
                      ) : (
                        <span className="text-slate-500">Not submitted</span>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`capitalize font-medium ${
                          item.employee.verificationStatus === 'approved'
                            ? 'text-emerald-700'
                            : item.employee.verificationStatus === 'rejected'
                              ? 'text-red-700'
                              : 'text-amber-700'
                        }`}
                      >
                        {item.employee.verificationStatus || 'pending'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Workspaces Manager */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="pb-4 border-b border-slate-100">
          <h2 className="font-display text-base font-semibold text-[#0F172A]">Tenant Workspaces</h2>
          <p className="text-xs text-slate-500">
            Provision isolated environments within your subscription workspace quota.
          </p>
        </div>

        <div className="divide-y divide-slate-100">
          {settings.workspaces.map((ws) => (
            <div key={ws.id} className="py-3 flex items-center justify-between gap-4 text-xs">
              <div>
                <div className="font-semibold text-[#0F172A]">{ws.name}</div>
                <div className="text-slate-500 mt-0.5">
                  <span className="font-mono">{ws.region}</span> · <span className="capitalize">{ws.environment}</span>{' '}
                  · Created {new Date(ws.createdAt).toLocaleDateString()}
                </div>
              </div>
              {canManageCompany && settings.workspaces.length > 1 && (
                <button
                  type="button"
                  onClick={() => handleDeleteWorkspace(ws.id)}
                  className="p-1.5 text-slate-400 hover:text-red-700 cursor-pointer"
                  title="Delete workspace"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
          ))}
        </div>

        {canManageCompany && (
          <form onSubmit={handleCreateWorkspace} className="pt-4 border-t border-slate-100 grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
            <div className="md:col-span-5">
              <label className="block text-xs font-medium text-slate-700 mb-1">New workspace name</label>
              <input
                type="text"
                required
                value={wsName}
                onChange={(e) => setWsName(e.target.value)}
                placeholder="e.g. EU Staging Vault"
                className={inputClass}
              />
            </div>
            <div className="md:col-span-3">
              <label className="block text-xs font-medium text-slate-700 mb-1">Region</label>
              <select
                value={wsRegion}
                onChange={(e) => setWsRegion(e.target.value as any)}
                className={inputClass}
              >
                <option value="us-east-1">us-east-1</option>
                <option value="us-west-2">us-west-2</option>
                <option value="eu-central-1">eu-central-1</option>
                <option value="ap-southeast-1">ap-southeast-1</option>
              </select>
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Environment</label>
              <select value={wsEnv} onChange={(e) => setWsEnv(e.target.value as any)} className={inputClass}>
                <option value="production">Production</option>
                <option value="staging">Staging</option>
                <option value="sandbox">Sandbox</option>
              </select>
            </div>
            <div className="md:col-span-2">
              <button
                type="submit"
                disabled={creatingWs}
                className="w-full inline-flex items-center justify-center gap-1 py-2 px-3 text-xs font-semibold text-white bg-[#0F172A] hover:bg-slate-800 rounded-lg cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add</span>
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Security & Policy Settings */}
      <form onSubmit={handleSaveSettings} className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex items-center justify-between pb-4 border-b border-slate-100">
          <div>
            <h2 className="font-display text-base font-semibold text-[#0F172A]">Security & Notification Policies</h2>
            <p className="text-xs text-slate-500">Enforced across all members belonging to this tenant.</p>
          </div>
          {canManageSettings && (
            <button
              type="submit"
              disabled={savingSettings}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F172A] hover:bg-slate-800 rounded-lg cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{savingSettings ? 'Saving...' : 'Save Policies'}</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <label className="flex items-start gap-3 p-3.5 border border-slate-200 rounded-lg text-xs">
            <input
              type="checkbox"
              disabled={!canManageSettings}
              checked={settings.allowEmployeeInvitesByManagers}
              onChange={(e) =>
                setSettings({ ...settings, allowEmployeeInvitesByManagers: e.target.checked })
              }
              className="mt-0.5 accent-[#1D4ED8]"
            />
            <div>
              <div className="font-medium text-[#0F172A]">Allow Managers to invite employees</div>
              <div className="text-slate-500 mt-0.5">When unchecked, only Owner and Admins can send invites.</div>
            </div>
          </label>

          <label className="flex items-start gap-3 p-3.5 border border-slate-200 rounded-lg text-xs">
            <input
              type="checkbox"
              disabled={!canManageSettings}
              checked={settings.enforceStrongPasswords}
              onChange={(e) => setSettings({ ...settings, enforceStrongPasswords: e.target.checked })}
              className="mt-0.5 accent-[#1D4ED8]"
            />
            <div>
              <div className="font-medium text-[#0F172A]">Enforce strong password rules</div>
              <div className="text-slate-500 mt-0.5">Requires alphanumeric credentials of at least 8 characters.</div>
            </div>
          </label>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Idle session timeout (minutes)
            </label>
            <input
              type="number"
              min={15}
              max={1440}
              disabled={!canManageSettings}
              value={settings.sessionTimeoutMinutes}
              onChange={(e) =>
                setSettings({ ...settings, sessionTimeoutMinutes: Number(e.target.value) || 60 })
              }
              className={`${inputClass} font-mono`}
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              HTTPS audit webhook endpoint (optional)
            </label>
            <input
              type="url"
              disabled={!canManageSettings}
              value={settings.webhookUrl}
              onChange={(e) => setSettings({ ...settings, webhookUrl: e.target.value })}
              placeholder="https://hooks.company.com/tenantos"
              className={inputClass}
            />
          </div>
        </div>
      </form>
    </div>
  );
}
