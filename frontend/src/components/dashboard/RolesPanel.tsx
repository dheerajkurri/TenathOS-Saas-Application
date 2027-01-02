import React, { useCallback, useEffect, useState } from 'react';
import { Plus, Save, Trash2 } from 'lucide-react';
import type { PermissionDoc, PermissionKey, RoleDoc } from '../../../../shared/types.ts';
import { useAuth } from '../../context/AuthContext.tsx';
import { apiFetch } from '../../lib/api.ts';

interface RoleWithCount extends RoleDoc {
  memberCount: number;
}

export function RolesPanel() {
  const { hasPermission } = useAuth();
  const [roles, setRoles] = useState<RoleWithCount[]>([]);
  const [permissions, setPermissions] = useState<PermissionDoc[]>([]);
  const [selectedRoleId, setSelectedRoleId] = useState<string>('');
  const [draftPerms, setDraftPerms] = useState<PermissionKey[]>([]);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  // Create custom role state
  const [showCreate, setShowCreate] = useState(false);
  const [newRoleName, setNewRoleName] = useState('');
  const [newRoleDesc, setNewRoleDesc] = useState('');
  const [newRoleLevel, setNewRoleLevel] = useState(40);
  const [creating, setCreating] = useState(false);

  const canManage = hasPermission('roles:manage');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [rolesRes, permsRes] = await Promise.all([
        apiFetch<{ roles: RoleWithCount[] }>('/api/rbac/roles'),
        apiFetch<{ permissions: PermissionDoc[] }>('/api/rbac/permissions'),
      ]);
      setRoles(rolesRes.roles);
      setPermissions(permsRes.permissions);
      if (rolesRes.roles.length > 0) {
        const current = rolesRes.roles.find((r) => r._id === selectedRoleId) || rolesRes.roles[0];
        setSelectedRoleId(current._id);
        setDraftPerms(current.permissions);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load roles and permissions.');
    } finally {
      setLoading(false);
    }
  }, [selectedRoleId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const selectedRole = roles.find((r) => r._id === selectedRoleId) || null;

  const handleSelectRole = (role: RoleWithCount) => {
    setSelectedRoleId(role._id);
    setDraftPerms(role.permissions);
    setError('');
    setFeedback('');
  };

  const togglePermission = (key: PermissionKey) => {
    if (!canManage || !selectedRole || selectedRole.slug === 'company_owner') return;
    setDraftPerms((prev) => (prev.includes(key) ? prev.filter((p) => p !== key) : [...prev, key]));
  };

  const handleSavePermissions = async () => {
    if (!selectedRole) return;
    setSaving(true);
    setError('');
    setFeedback('');
    try {
      await apiFetch(`/api/rbac/roles/${selectedRole._id}`, {
        method: 'PATCH',
        body: { permissions: draftPerms },
      });
      setFeedback(`Permissions saved for "${selectedRole.name}".`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update role permissions.');
    } finally {
      setSaving(false);
    }
  };

  const handleCreateRole = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setError('');
    setFeedback('');
    try {
      const res = await apiFetch<{ role: RoleDoc }>('/api/rbac/roles', {
        method: 'POST',
        body: {
          name: newRoleName,
          description: newRoleDesc,
          level: newRoleLevel,
          permissions: ['dashboard:view', 'employees:read', 'company:read', 'notifications:read'],
        },
      });
      setFeedback(`Custom role "${res.role.name}" created.`);
      setNewRoleName('');
      setNewRoleDesc('');
      setShowCreate(false);
      setSelectedRoleId(res.role._id);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create custom role.');
    } finally {
      setCreating(false);
    }
  };

  const handleDeleteRole = async (role: RoleWithCount) => {
    setError('');
    setFeedback('');
    try {
      await apiFetch(`/api/rbac/roles/${role._id}`, { method: 'DELETE' });
      setFeedback(`Deleted role "${role.name}".`);
      setSelectedRoleId('');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete role.');
    }
  };

  // Group permissions by module
  const groupedPerms = permissions.reduce<Record<string, PermissionDoc[]>>((acc, p) => {
    acc[p.module] = acc[p.module] || [];
    acc[p.module].push(p);
    return acc;
  }, {});

  if (loading) {
    return <div className="h-72 bg-white border border-slate-200 rounded-xl animate-pulse" />;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#0F172A]">Roles & Permissions (RBAC)</h1>
          <p className="mt-1 text-xs text-slate-500">
            Configure least-privilege access matrices enforced across every tenant API endpoint.
          </p>
        </div>
        {canManage && (
          <button
            type="button"
            onClick={() => setShowCreate((v) => !v)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg whitespace-nowrap shrink-0 self-start cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{showCreate ? 'Cancel' : 'Create Custom Role'}</span>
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

      {showCreate && canManage && (
        <form
          onSubmit={handleCreateRole}
          className="bg-white border border-slate-200 rounded-xl p-6 grid grid-cols-1 md:grid-cols-12 gap-4 items-end"
        >
          <div className="md:col-span-4">
            <label className="block text-xs font-medium text-slate-700 mb-1.5">Role name</label>
            <input
              type="text"
              required
              value={newRoleName}
              onChange={(e) => setNewRoleName(e.target.value)}
              placeholder="e.g. Security Auditor"
              className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
            />
          </div>
          <div className="md:col-span-4">
            <label className="block text-xs font-medium text-slate-700 mb-1.5">Description</label>
            <input
              type="text"
              value={newRoleDesc}
              onChange={(e) => setNewRoleDesc(e.target.value)}
              placeholder="Inspects audit trails and compliance logs"
              className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
            />
          </div>
          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1.5">Rank (5-80)</label>
            <input
              type="number"
              min={5}
              max={80}
              value={newRoleLevel}
              onChange={(e) => setNewRoleLevel(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
            />
          </div>
          <div className="md:col-span-2">
            <button
              type="submit"
              disabled={creating}
              className="w-full py-2 px-4 text-sm font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg cursor-pointer"
            >
              {creating ? 'Creating...' : 'Create'}
            </button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Roles List */}
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
          {roles.map((r) => {
            const active = r._id === selectedRoleId;
            return (
              <button
                key={r._id}
                type="button"
                onClick={() => handleSelectRole(r)}
                className={`w-full text-left p-4 transition-colors cursor-pointer ${
                  active ? 'bg-slate-50' : 'hover:bg-slate-50/60'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className={`text-sm font-semibold ${active ? 'text-[#1D4ED8]' : 'text-[#0F172A]'}`}>
                    {r.name}
                  </span>
                  <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                    {r.memberCount} {r.memberCount === 1 ? 'user' : 'users'}
                  </span>
                </div>
                <div className="mt-1 text-xs text-slate-500 line-clamp-2">{r.description}</div>
                <div className="mt-2 flex items-center gap-2 text-[11px] text-slate-400">
                  <span>{r.isSystem ? 'System role' : 'Custom role'}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">Rank {r.level}</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{r.permissions.length} perms</span>
                </div>
              </button>
            );
          })}
        </div>

        {/* Permission Matrix */}
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-6">
          {selectedRole ? (
            <>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-200">
                <div>
                  <h2 className="font-display text-lg font-bold text-[#0F172A]">{selectedRole.name}</h2>
                  <p className="text-xs text-slate-500 mt-0.5">{selectedRole.description}</p>
                </div>
                <div className="flex items-center gap-2">
                  {canManage && !selectedRole.isSystem && (
                    <button
                      type="button"
                      onClick={() => handleDeleteRole(selectedRole)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-red-700 border border-red-200 hover:bg-red-50 rounded-lg cursor-pointer whitespace-nowrap"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete</span>
                    </button>
                  )}
                  {canManage && selectedRole.slug !== 'company_owner' && (
                    <button
                      type="button"
                      onClick={handleSavePermissions}
                      disabled={saving}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F172A] hover:bg-slate-800 disabled:opacity-60 rounded-lg cursor-pointer whitespace-nowrap"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>{saving ? 'Saving...' : 'Save Permissions'}</span>
                    </button>
                  )}
                </div>
              </div>

              {selectedRole.slug === 'company_owner' && (
                <p className="mt-4 text-xs text-slate-500">
                  Company Owner permissions are locked to prevent accidental workspace lockout.
                </p>
              )}

              <div className="mt-5 space-y-6">
                {Object.entries(groupedPerms).map(([moduleName, perms]) => (
                  <div key={moduleName}>
                    <div className="text-xs font-semibold text-slate-700 mb-2.5">{moduleName}</div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {perms.map((perm) => {
                        const checked = draftPerms.includes(perm.key);
                        const locked = !canManage || selectedRole.slug === 'company_owner';
                        return (
                          <label
                            key={perm.key}
                            className={`flex items-start gap-3 p-3 rounded-lg border transition-colors ${
                              checked ? 'border-[#1D4ED8]/40 bg-[#F8FAFF]' : 'border-slate-200 bg-white'
                            } ${locked ? 'opacity-75' : 'cursor-pointer hover:border-slate-300'}`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={locked}
                              onChange={() => togglePermission(perm.key)}
                              className="mt-0.5 accent-[#1D4ED8]"
                            />
                            <div className="min-w-0">
                              <div className="text-xs font-medium text-[#0F172A]">{perm.label}</div>
                              <div className="text-[11px] text-slate-500 mt-0.5">{perm.description}</div>
                              <div className="font-mono text-[10px] text-slate-400 mt-1">{perm.key}</div>
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <p className="text-sm text-slate-500">Select a role to view its permissions.</p>
          )}
        </div>
      </div>
    </div>
  );
}
