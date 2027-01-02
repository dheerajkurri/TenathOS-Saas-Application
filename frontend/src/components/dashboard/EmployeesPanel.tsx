import React, { useCallback, useEffect, useState } from 'react';
import { Check, Copy, Search, Trash2, UserPlus } from 'lucide-react';
import type { RoleDoc } from '../../../../shared/types.ts';
import { useAuth } from '../../context/AuthContext.tsx';
import { apiFetch } from '../../lib/api.ts';
import { downloadGovernmentProof } from '../../lib/governmentProof.ts';

interface EmployeeRow {
  _id: string;
  email: string;
  fullName: string;
  jobTitle: string;
  department: string;
  avatarInitials: string;
  roleId: string;
  roleSlug: string;
  roleName: string;
  isVerified: boolean;
  status: 'active' | 'suspended' | 'pending';
  lastLoginAt: string | null;
  createdAt: string;
}

interface InvitationRow {
  _id: string;
  email: string;
  roleId: string;
  roleName: string;
  invitedByName: string;
  status: 'pending' | 'accepted' | 'revoked' | 'expired';
  expiresAt: string;
  createdAt: string;
}

interface EmployeeProofRow {
  _id: string;
  employeeId: string;
  employeeName: string;
  email: string;
  uploadedAt: string;
}

export function EmployeesPanel() {
  const { user, hasPermission, subscribeRealtime } = useAuth();
  const [tab, setTab] = useState<'members' | 'invitations' | 'verifications'>('members');
  const [employees, setEmployees] = useState<EmployeeRow[]>([]);
  const [invitations, setInvitations] = useState<InvitationRow[]>([]);
  const [proofs, setProofs] = useState<EmployeeProofRow[]>([]);
  const [roles, setRoles] = useState<RoleDoc[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [roleFilter, setRoleFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  // Invite form state
  const [showInviteForm, setShowInviteForm] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRoleId, setInviteRoleId] = useState('');
  const [inviting, setInviting] = useState(false);
  const [latestDevToken, setLatestDevToken] = useState<{ email: string; token: string } | null>(null);
  const [copiedToken, setCopiedToken] = useState(false);
  const [proofActionId, setProofActionId] = useState<string | null>(null);

  const canInvite = hasPermission('employees:invite');
  const canManage = hasPermission('employees:manage');
  const canReviewProofs = user?.roleSlug === 'company_owner';

  const loadRoles = useCallback(async () => {
    try {
      const res = await apiFetch<{ roles: RoleDoc[] }>('/api/rbac/roles');
      setRoles(res.roles || []);
      const defaultEmployee = res.roles.find((r) => r.slug === 'employee') || res.roles[res.roles.length - 1];
      if (defaultEmployee && !inviteRoleId) {
        setInviteRoleId(defaultEmployee._id);
      }
    } catch {
      // user may not have roles:read
    }
  }, [inviteRoleId]);

  const loadEmployees = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({
        search,
        status: statusFilter,
        roleId: roleFilter,
        page: String(page),
        limit: '10',
      });
      const [empRes, invRes] = await Promise.all([
        apiFetch<{ employees: EmployeeRow[]; pagination: { total: number; totalPages: number } }>(
          `/api/employees?${params.toString()}`
        ),
        apiFetch<{ invitations: InvitationRow[] }>('/api/employees/invitations'),
      ]);
      setEmployees(empRes.employees);
      setTotal(empRes.pagination.total);
      setTotalPages(empRes.pagination.totalPages);
      setInvitations(invRes.invitations);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load employees.');
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, roleFilter, page]);

  useEffect(() => {
    loadRoles();
  }, [loadRoles]);

  useEffect(() => {
    loadEmployees();
  }, [loadEmployees]);

  useEffect(() => {
    const u1 = subscribeRealtime('employee:updated', () => loadEmployees());
    const u2 = subscribeRealtime('employee:removed', () => loadEmployees());
    const u3 = subscribeRealtime('invitation:updated', () => loadEmployees());
    return () => {
      u1();
      u2();
      u3();
    };
  }, [subscribeRealtime, loadEmployees]);

  const loadProofs = useCallback(async () => {
    setError('');
    try {
      const response = await apiFetch<{ proofs: EmployeeProofRow[] }>('/api/employees/government-proofs');
      setProofs(response.proofs);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load Aadhaar review requests.');
    }
  }, []);

  useEffect(() => {
    if (tab === 'verifications' && canReviewProofs) loadProofs();
  }, [tab, canReviewProofs, loadProofs]);

  const handleInviteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setFeedback('');
    setInviting(true);
    try {
      const res = await apiFetch<{ invitation: InvitationRow; devInviteToken?: string }>('/api/employees/invitations', {
        method: 'POST',
        body: { email: inviteEmail, roleId: inviteRoleId },
      });
      setFeedback(`Invitation sent to ${res.invitation.email}.`);
      if (res.devInviteToken) {
        setLatestDevToken({ email: res.invitation.email, token: res.devInviteToken });
      }
      setInviteEmail('');
      setShowInviteForm(false);
      await loadEmployees();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send invitation.');
    } finally {
      setInviting(false);
    }
  };

  const handleRoleChange = async (empId: string, newRoleId: string) => {
    setError('');
    setFeedback('');
    try {
      await apiFetch(`/api/employees/${empId}`, {
        method: 'PATCH',
        body: { roleId: newRoleId },
      });
      setFeedback('Employee role updated.');
      await loadEmployees();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Role update failed.');
    }
  };

  const handleToggleStatus = async (emp: EmployeeRow) => {
    setError('');
    setFeedback('');
    const nextStatus = emp.status === 'active' ? 'suspended' : 'active';
    try {
      await apiFetch(`/api/employees/${emp._id}`, {
        method: 'PATCH',
        body: { status: nextStatus },
      });
      setFeedback(`${emp.fullName} is now ${nextStatus}.`);
      await loadEmployees();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Status update failed.');
    }
  };

  const handleRemoveEmployee = async (emp: EmployeeRow) => {
    setError('');
    setFeedback('');
    try {
      await apiFetch(`/api/employees/${emp._id}`, { method: 'DELETE' });
      setFeedback(`${emp.fullName} removed from organization.`);
      await loadEmployees();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove employee.');
    }
  };

  const handleRevokeInvite = async (invId: string) => {
    setError('');
    setFeedback('');
    try {
      await apiFetch(`/api/employees/invitations/${invId}`, { method: 'DELETE' });
      setFeedback('Invitation revoked.');
      await loadEmployees();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not revoke invitation.');
    }
  };

  const handleEmployeeProofReview = async (proofId: string, status: 'approved' | 'rejected') => {
    setError('');
    setFeedback('');
    setProofActionId(proofId);
    try {
      const response = await apiFetch<{ message: string }>(
        `/api/employees/government-proofs/${proofId}/review`,
        { method: 'PATCH', body: { status } }
      );
      setFeedback(response.message);
      await Promise.all([loadProofs(), loadEmployees()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not review Aadhaar document.');
    } finally {
      setProofActionId(null);
    }
  };

  const handleEmployeeProofDownload = async (proofId: string) => {
    setError('');
    try {
      await downloadGovernmentProof(`/api/employees/government-proofs/${proofId}/file`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not download Aadhaar document.');
    }
  };

  const handleCopyToken = async (token: string) => {
    try {
      await navigator.clipboard.writeText(token);
      setCopiedToken(true);
      setTimeout(() => setCopiedToken(false), 2000);
    } catch {
      // ignore clipboard errors in restricted frames
    }
  };

  const assignableRoles = roles.filter((r) => r.slug !== 'company_owner');

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#0F172A]">Employees & Invitations</h1>
          <p className="mt-1 text-xs text-slate-500">
            Manage members, assign RBAC roles, and send expiring email invitations within your tenant.
          </p>
        </div>
        {canInvite && (
          <button
            type="button"
            onClick={() => setShowInviteForm((v) => !v)}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg whitespace-nowrap shrink-0 self-start cursor-pointer"
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>{showInviteForm ? 'Close Invite Form' : 'Invite Employee'}</span>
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

      {latestDevToken && (
        <div className="p-4 rounded-xl bg-white border border-slate-200 text-xs space-y-2">
          <div className="font-semibold text-[#0F172A]">
            Development Invitation Token for {latestDevToken.email}
          </div>
          <p className="text-slate-600">
            SMTP is not configured in preview mode. Copy this single-use token and paste it on the{' '}
            <span className="font-medium text-[#0F172A]">Accept Employee Invitation</span> page to test onboarding.
          </p>
          <div className="flex items-center gap-2">
            <code className="flex-1 px-3 py-2 bg-slate-50 border border-slate-200 rounded-md font-mono text-[11px] break-all">
              {latestDevToken.token}
            </code>
            <button
              type="button"
              onClick={() => handleCopyToken(latestDevToken.token)}
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#0F172A] text-white rounded-md font-medium whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copiedToken ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedToken ? 'Copied' : 'Copy Token'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Inline Invite Drawer */}
      {showInviteForm && canInvite && (
        <form
          onSubmit={handleInviteSubmit}
          className="bg-white border border-slate-200 rounded-xl p-6 grid grid-cols-1 md:grid-cols-12 gap-4 items-end"
        >
          <div className="md:col-span-5">
            <label className="block text-xs font-medium text-slate-700 mb-1.5">Employee work email</label>
            <input
              type="email"
              required
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
              placeholder="teammate@company.com"
              className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
            />
          </div>
          <div className="md:col-span-4">
            <label className="block text-xs font-medium text-slate-700 mb-1.5">Assigned role</label>
            <select
              value={inviteRoleId}
              onChange={(e) => setInviteRoleId(e.target.value)}
              className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-[#1D4ED8]"
            >
              {assignableRoles.map((r) => (
                <option key={r._id} value={r._id}>
                  {r.name}
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-3">
            <button
              type="submit"
              disabled={inviting}
              className="w-full py-2 px-4 text-sm font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] disabled:opacity-60 rounded-lg cursor-pointer"
            >
              {inviting ? 'Sending...' : 'Send Invitation'}
            </button>
          </div>
        </form>
      )}

      {/* Segmented View Switcher & Filters */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="inline-flex items-center p-1 bg-slate-100 rounded-lg self-start">
          <button
            type="button"
            onClick={() => setTab('members')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              tab === 'members' ? 'bg-white text-[#0F172A] shadow-xs' : 'text-slate-600'
            }`}
          >
            Directory ({total})
          </button>
          <button
            type="button"
            onClick={() => setTab('invitations')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              tab === 'invitations' ? 'bg-white text-[#0F172A] shadow-xs' : 'text-slate-600'
            }`}
          >
            Invitations ({invitations.length})
          </button>
          {canReviewProofs && (
            <button
              type="button"
              onClick={() => setTab('verifications')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                tab === 'verifications' ? 'bg-white text-[#0F172A] shadow-xs' : 'text-slate-600'
              }`}
            >
              Aadhaar Review
            </button>
          )}
        </div>

        {tab === 'members' && (
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Search name, email, department..."
                className="pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg w-56 focus:outline-none focus:border-[#1D4ED8]"
              />
            </div>

            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className="px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none"
            >
              <option value="all">All statuses</option>
              <option value="active">Active</option>
              <option value="suspended">Suspended</option>
            </select>

            <select
              value={roleFilter}
              onChange={(e) => {
                setRoleFilter(e.target.value);
                setPage(1);
              }}
              className="px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none"
            >
              <option value="all">All roles</option>
              {roles.map((r) => (
                <option key={r._id} value={r._id}>
                  {r.name}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Directory Table */}
      {tab === 'members' ? (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
                  <th className="py-3 px-4">Employee</th>
                  <th className="py-3 px-4">Department & Title</th>
                  <th className="py-3 px-4">Role</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Last Login</th>
                  {canManage && <th className="py-3 px-4 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {loading ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-400">
                      Loading organization directory...
                    </td>
                  </tr>
                ) : employees.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-500">
                      No employees match your current filters.
                    </td>
                  </tr>
                ) : (
                  employees.map((emp) => {
                    const isSelf = emp._id === user?._id;
                    const isOwner = emp.roleSlug === 'company_owner';
                    const canModifyRow = canManage && !isSelf && !isOwner;
                    return (
                      <tr key={emp._id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-3">
                            <div className="w-8 h-8 rounded-lg bg-slate-900 text-white text-[11px] font-semibold flex items-center justify-center shrink-0">
                              {emp.avatarInitials}
                            </div>
                            <div className="min-w-0">
                              <div className="font-medium text-[#0F172A] truncate">
                                {emp.fullName} {isSelf && <span className="text-slate-400 font-normal">(You)</span>}
                              </div>
                              <div className="text-slate-500 truncate">{emp.email}</div>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-4 text-slate-600">
                          <div className="text-[#0F172A]">{emp.jobTitle}</div>
                          <div className="text-slate-500">{emp.department}</div>
                        </td>
                        <td className="py-3 px-4">
                          {canModifyRow ? (
                            <select
                              value={emp.roleId}
                              onChange={(e) => handleRoleChange(emp._id, e.target.value)}
                              className="px-2 py-1 text-xs border border-slate-200 rounded-md bg-white"
                            >
                              {assignableRoles.map((r) => (
                                <option key={r._id} value={r._id}>
                                  {r.name}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <span className="font-medium text-[#0F172A]">{emp.roleName}</span>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`font-medium capitalize ${
                              emp.status === 'active'
                                ? 'text-emerald-700'
                                : emp.status === 'suspended'
                                  ? 'text-red-700'
                                  : 'text-amber-700'
                            }`}
                          >
                            {emp.status}
                          </span>
                        </td>
                        <td className="py-3 px-4 font-mono text-[11px] text-slate-500 tabular-nums">
                          {emp.lastLoginAt ? new Date(emp.lastLoginAt).toLocaleDateString() : 'Never'}
                        </td>
                        {canManage && (
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            {canModifyRow ? (
                              <div className="inline-flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => handleToggleStatus(emp)}
                                  className="px-2.5 py-1 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-100 rounded-md cursor-pointer"
                                >
                                  {emp.status === 'active' ? 'Suspend' : 'Activate'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleRemoveEmployee(emp)}
                                  className="p-1.5 text-slate-500 hover:text-red-700 rounded-md cursor-pointer"
                                  title="Remove employee"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                        )}
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {totalPages > 1 && (
            <div className="px-4 py-3 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600">
              <span className="tabular-nums">
                Page {page} of {totalPages}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => p - 1)}
                  className="px-3 py-1 border border-slate-200 rounded-md disabled:opacity-40 cursor-pointer"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => p + 1)}
                  className="px-3 py-1 border border-slate-200 rounded-md disabled:opacity-40 cursor-pointer"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </div>
      ) : tab === 'invitations' ? (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
                  <th className="py-3 px-4">Invited Email</th>
                  <th className="py-3 px-4">Role</th>
                  <th className="py-3 px-4">Invited By</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Expires</th>
                  {canInvite && <th className="py-3 px-4 text-right">Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {invitations.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-500">
                      No invitations sent yet. Click "Invite Employee" above to onboard teammates.
                    </td>
                  </tr>
                ) : (
                  invitations.map((inv) => (
                    <tr key={inv._id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-medium text-[#0F172A]">{inv.email}</td>
                      <td className="py-3 px-4 text-slate-700">{inv.roleName}</td>
                      <td className="py-3 px-4 text-slate-600">{inv.invitedByName}</td>
                      <td className="py-3 px-4 capitalize font-medium text-slate-700">{inv.status}</td>
                      <td className="py-3 px-4 font-mono text-[11px] text-slate-500 tabular-nums">
                        {new Date(inv.expiresAt).toLocaleDateString()}
                      </td>
                      {canInvite && (
                        <td className="py-3 px-4 text-right">
                          {inv.status === 'pending' ? (
                            <button
                              type="button"
                              onClick={() => handleRevokeInvite(inv._id)}
                              className="text-xs font-medium text-red-700 hover:underline cursor-pointer"
                            >
                              Revoke
                            </button>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="border-b border-slate-200 px-5 py-4">
            <h2 className="font-display text-base font-semibold text-[#0F172A]">Employee Aadhaar Review</h2>
            <p className="mt-1 text-xs text-slate-500">
              Only Company Owners can review these encrypted files. Documents are deleted after a decision.
            </p>
          </div>
          {proofs.length === 0 ? (
            <p className="px-5 py-6 text-xs text-slate-500">No Aadhaar documents are waiting for review.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {proofs.map((proof) => (
                <div key={proof._id} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <div className="text-sm font-semibold text-[#0F172A]">{proof.employeeName}</div>
                    <div className="mt-1 text-xs text-slate-500">{proof.email}</div>
                    <div className="mt-1 text-[11px] text-slate-400">
                      Submitted {new Date(proof.uploadedAt).toLocaleString()}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => handleEmployeeProofDownload(proof._id)}
                      className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      Download
                    </button>
                    <button
                      type="button"
                      disabled={proofActionId !== null}
                      onClick={() => handleEmployeeProofReview(proof._id, 'rejected')}
                      className="rounded-lg border border-red-200 px-3 py-2 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
                    >
                      Reject
                    </button>
                    <button
                      type="button"
                      disabled={proofActionId !== null}
                      onClick={() => handleEmployeeProofReview(proof._id, 'approved')}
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
    </div>
  );
}
