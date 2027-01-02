import React, { useCallback, useEffect, useState } from 'react';
import { Building2, Clock3, KeyRound, Save, Trash2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import { apiFetch } from '../../lib/api.ts';

interface SessionRow {
  _id: string;
  userAgent: string;
  ipAddress: string;
  createdAt: string;
  expiresAt: string;
}

interface OperationsDoc {
  _id: string;
  attendance: Array<{
    date: string;
    punchInAt: string | null;
    punchOutAt: string | null;
    status: 'present' | 'absent' | 'half-day';
    workMinutes: number;
  }>;
  dailyReports: Array<{
    date: string;
    summary: string;
    completedTasks: string;
    workHours: number;
    submittedAt: string;
  }>;
  certificates: Array<{ name: string; issuer: string; issuedAt: string; url: string }>;
  scorecard: { attendanceScore: number; workScore: number; overallScore: number; updatedAt: string };
  progress: Array<{ title: string; status: string; percentage: number; updatedAt: string }>;
  salary: { baseSalary: number; currency: string; paymentDay: number; lastPaidAt: string | null };
}

export function ProfilePanel() {
  const { user, tenant, refreshSessionData } = useAuth();
  const isEmployeeProfile = Boolean(
    tenant &&
      user?.roleSlug !== 'company_owner' &&
      user?.roleSlug !== 'manager' &&
      user?.roleSlug !== 'admin'
  );
  const [fullName, setFullName] = useState(user?.fullName || '');
  const [jobTitle, setJobTitle] = useState(user?.jobTitle || '');
  const [department, setDepartment] = useState(user?.department || '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [sessions, setSessions] = useState<SessionRow[]>([]);
  const [savingProfile, setSavingProfile] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [operations, setOperations] = useState<OperationsDoc | null>(null);
  const [reportSummary, setReportSummary] = useState('');
  const [completedTasks, setCompletedTasks] = useState('');
  const [workHours, setWorkHours] = useState(8);
  const [operating, setOperating] = useState(false);

  const loadSessions = useCallback(async () => {
    try {
      const res = await apiFetch<{ sessions: SessionRow[] }>('/api/auth/sessions');
      setSessions(res.sessions);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    loadSessions();
  }, [loadSessions]);

  const loadOperations = useCallback(async () => {
    if (!tenant) return;
    try {
      const res = await apiFetch<{ operations: OperationsDoc }>('/api/employees/operations/me');
      setOperations(res.operations);
    } catch {
      // Employee operations are unavailable for super-admin or platform-only sessions.
    }
  }, [tenant]);

  useEffect(() => {
    loadOperations();
  }, [loadOperations]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    setError('');
    setFeedback('');
    try {
      await apiFetch('/api/auth/profile', {
        method: 'PATCH',
        body: { fullName, jobTitle, department },
      });
      await refreshSessionData();
      setFeedback('Profile updated successfully.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Profile update failed.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPassword(true);
    setError('');
    setFeedback('');
    try {
      const res = await apiFetch<{ message: string }>('/api/auth/change-password', {
        method: 'POST',
        body: { currentPassword, newPassword },
      });
      setCurrentPassword('');
      setNewPassword('');
      setFeedback(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Password change failed.');
    } finally {
      setSavingPassword(false);
    }
  };

  const handleRevokeSession = async (id: string) => {
    await apiFetch(`/api/auth/sessions/${id}`, { method: 'DELETE' });
    setSessions((prev) => prev.filter((s) => s._id !== id));
    setFeedback('Refresh session revoked.');
  };

  const handlePunch = async (action: 'punch_in' | 'punch_out') => {
    setOperating(true);
    setError('');
    setFeedback('');
    try {
      const res = await apiFetch<{ operations: OperationsDoc }>('/api/employees/operations/punch', {
        method: 'POST',
        body: { action },
      });
      setOperations(res.operations);
      setFeedback(action === 'punch_in' ? 'Punch-in recorded.' : 'Punch-out recorded.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update punch status.');
    } finally {
      setOperating(false);
    }
  };

  const handleDailyReport = async (e: React.FormEvent) => {
    e.preventDefault();
    setOperating(true);
    setError('');
    setFeedback('');
    try {
      const res = await apiFetch<{ operations: OperationsDoc }>('/api/employees/operations/daily-report', {
        method: 'POST',
        body: { summary: reportSummary, completedTasks, workHours },
      });
      setOperations(res.operations);
      setReportSummary('');
      setCompletedTasks('');
      setFeedback('Daily report submitted.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not submit daily report.');
    } finally {
      setOperating(false);
    }
  };

  const inputClass =
    'w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg text-[#0F172A] focus:outline-none focus:border-[#1D4ED8]';
  const today = new Date().toISOString().slice(0, 10);
  const todayAttendance = operations?.attendance.find((entry) => entry.date === today) || null;
  const todayReport = operations?.dailyReports.find((entry) => entry.date === today) || null;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-[#0F172A]">
          {tenant ? (isEmployeeProfile ? 'Employee Profile & Work Operations' : 'Company Owner Profile') : 'Account Profile & Security'}
        </h1>
        <p className="mt-1 text-xs text-slate-500">
          {user?.email} · Role: <span className="font-medium text-[#0F172A]">{user?.roleName}</span> · Verified
          Account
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

      {tenant && !isEmployeeProfile && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="md:col-span-2 bg-white border border-slate-200 rounded-xl p-6">
            <div className="flex items-center gap-3">
              <div className="grid h-12 w-12 place-items-center rounded-xl bg-indigo-100 text-indigo-700">
                <Building2 className="h-5 w-5" />
              </div>
              <div><h2 className="font-display text-lg font-bold text-[#0F172A]">{tenant.name}</h2><p className="mt-0.5 text-xs text-slate-500">{tenant.industry} · {tenant.country}</p></div>
            </div>
            <div className="mt-5 grid grid-cols-2 gap-4 text-xs">
              <div><div className="text-slate-500">Company size</div><div className="mt-1 font-semibold text-[#0F172A]">{tenant.companySize}</div></div>
              <div><div className="text-slate-500">Timezone</div><div className="mt-1 font-semibold text-[#0F172A]">{tenant.timezone}</div></div>
              <div><div className="text-slate-500">Plan</div><div className="mt-1 font-semibold text-[#0F172A] capitalize">{tenant.planCode}</div></div>
              <div><div className="text-slate-500">Verification</div><div className="mt-1 font-semibold capitalize text-emerald-700">{tenant.verificationStatus || 'approved'}</div></div>
            </div>
          </div>
          <div className="bg-gradient-to-br from-indigo-600 to-violet-600 rounded-xl p-6 text-white">
            <div className="text-xs text-indigo-100">Company Owner</div>
            <div className="mt-2 text-lg font-bold">{user?.fullName}</div>
            <div className="mt-1 text-xs text-indigo-100">{user?.email}</div>
            <div className="mt-5 rounded-lg bg-white/15 px-3 py-2 text-xs">Owner of {tenant.name}</div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <form onSubmit={handleSaveProfile} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h2 className="font-display text-base font-semibold text-[#0F172A]">Personal Information</h2>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">Full name</label>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">Job title</label>
            <input
              type="text"
              required
              value={jobTitle}
              onChange={(e) => setJobTitle(e.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">Department</label>
            <input
              type="text"
              required
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              className={inputClass}
            />
          </div>
          <button
            type="submit"
            disabled={savingProfile}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{savingProfile ? 'Saving...' : 'Update Profile'}</span>
          </button>
        </form>

        <form onSubmit={handleChangePassword} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h2 className="font-display text-base font-semibold text-[#0F172A]">Change Password</h2>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">Current password</label>
            <input
              type="password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              New password (min 8 chars, letters & numbers)
            </label>
            <input
              type="password"
              required
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className={inputClass}
            />
          </div>
          <button
            type="submit"
            disabled={savingPassword}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F172A] hover:bg-slate-800 rounded-lg cursor-pointer"
          >
            <KeyRound className="w-3.5 h-3.5" />
            <span>{savingPassword ? 'Updating...' : 'Change Password'}</span>
          </button>
        </form>
      </div>

      {tenant && isEmployeeProfile && (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="flex items-center gap-2 pb-4 border-b border-slate-100">
              <Building2 className="w-4 h-4 text-[#1D4ED8]" />
              <h2 className="font-display text-base font-semibold text-[#0F172A]">Company Details</h2>
            </div>
            <dl className="mt-4 space-y-3 text-xs">
              <div><dt className="text-slate-500">Company</dt><dd className="mt-0.5 font-semibold text-[#0F172A]">{tenant.name}</dd></div>
              <div><dt className="text-slate-500">Industry</dt><dd className="mt-0.5 text-[#0F172A]">{tenant.industry}</dd></div>
              <div><dt className="text-slate-500">Country / Timezone</dt><dd className="mt-0.5 text-[#0F172A]">{tenant.country} · {tenant.timezone}</dd></div>
              <div><dt className="text-slate-500">Company ID</dt><dd className="mt-0.5 font-mono text-[11px] text-slate-600">{tenant._id}</dd></div>
              {tenant.website && (
                <div><dt className="text-slate-500">Website</dt><dd className="mt-0.5"><a className="text-[#1D4ED8] hover:underline" href={tenant.website} target="_blank" rel="noreferrer">{tenant.website}</a></dd></div>
              )}
              <div><dt className="text-slate-500">Aadhaar / Identity</dt><dd className="mt-0.5 capitalize font-medium text-emerald-700">{user?.verificationStatus || 'Pending'}</dd></div>
            </dl>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <div className="flex items-center gap-2"><Clock3 className="w-4 h-4 text-[#1D4ED8]" /><h2 className="font-display text-base font-semibold text-[#0F172A]">Punch Attendance</h2></div>
              {todayAttendance?.punchInAt && (
                <span className={`text-[11px] font-medium ${todayAttendance.punchOutAt ? 'text-slate-500' : 'text-emerald-700'}`}>
                  {todayAttendance.punchOutAt ? 'Punched out' : 'Working'}
                </span>
              )}
            </div>
            <div className="mt-4 grid grid-cols-2 gap-3 text-xs">
              <div className="rounded-lg border border-slate-200 p-3"><div className="text-slate-500">Punch in</div><div className="mt-1 font-mono text-[#0F172A]">{todayAttendance?.punchInAt ? new Date(todayAttendance.punchInAt).toLocaleTimeString() : '--'}</div></div>
              <div className="rounded-lg border border-slate-200 p-3"><div className="text-slate-500">Punch out</div><div className="mt-1 font-mono text-[#0F172A]">{todayAttendance?.punchOutAt ? new Date(todayAttendance.punchOutAt).toLocaleTimeString() : '--'}</div></div>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-3">
              <button type="button" disabled={operating || Boolean(todayAttendance?.punchInAt && !todayAttendance?.punchOutAt)} onClick={() => handlePunch('punch_in')} className="py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 rounded-lg">Punch In</button>
              <button type="button" disabled={operating || !todayAttendance?.punchInAt || Boolean(todayAttendance?.punchOutAt)} onClick={() => handlePunch('punch_out')} className="py-2 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] disabled:opacity-50 rounded-lg">Punch Out</button>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <h2 className="font-display text-base font-semibold text-[#0F172A] pb-4 border-b border-slate-100">Salary & Scorecard</h2>
            <div className="mt-4 grid grid-cols-2 gap-3">
              <div className="rounded-lg border border-slate-200 p-3"><div className="text-xs text-slate-500">Monthly salary</div><div className="mt-1 font-mono text-lg font-semibold text-[#0F172A]">{operations?.salary.currency || 'INR'} {operations?.salary.baseSalary || 0}</div></div>
              <div className="rounded-lg border border-slate-200 p-3"><div className="text-xs text-slate-500">Overall score</div><div className="mt-1 font-mono text-lg font-semibold text-[#0F172A]">{operations?.scorecard.overallScore || 0}%</div></div>
            </div>
            <div className="mt-3 text-xs text-slate-500">Payment day: {operations?.salary.paymentDay || 1} · Last paid: {operations?.salary.lastPaidAt ? new Date(operations.salary.lastPaidAt).toLocaleDateString() : 'Not recorded'}</div>
          </div>
        </div>
      )}

      {tenant && isEmployeeProfile && (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
          <form onSubmit={handleDailyReport} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="pb-3 border-b border-slate-100">
              <h2 className="font-display text-base font-semibold text-[#0F172A]">Daily Report Submission</h2>
              <p className="mt-1 text-xs text-slate-500">{todayReport ? 'Today&apos;s report is saved; submitting again updates it.' : 'Submit your work summary for today.'}</p>
            </div>
            <div><label className="block text-xs font-medium text-slate-700 mb-1.5">Work summary</label><textarea required rows={3} value={reportSummary} onChange={(e) => setReportSummary(e.target.value)} className={`${inputClass} resize-y`} placeholder="What did you complete today?" /></div>
            <div><label className="block text-xs font-medium text-slate-700 mb-1.5">Completed tasks</label><textarea rows={2} value={completedTasks} onChange={(e) => setCompletedTasks(e.target.value)} className={`${inputClass} resize-y`} placeholder="Task details or ticket numbers" /></div>
            <div><label className="block text-xs font-medium text-slate-700 mb-1.5">Work hours</label><input type="number" min={0} max={24} step={0.5} value={workHours} onChange={(e) => setWorkHours(Number(e.target.value))} className={inputClass} /></div>
            <button type="submit" disabled={operating} className="inline-flex items-center px-4 py-2 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] disabled:opacity-50 rounded-lg">Submit Daily Report</button>
          </form>

          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <h2 className="font-display text-base font-semibold text-[#0F172A] pb-4 border-b border-slate-100">Progress & Certificates</h2>
            <div className="mt-4 space-y-4">
              <div>
                <div className="text-xs font-medium text-slate-700 mb-2">Recent daily reports</div>
                {operations?.dailyReports.length ? operations.dailyReports.slice(0, 5).map((report) => (
                  <div key={`${report.date}-${report.submittedAt}`} className="border-b border-slate-100 py-2 text-xs"><div className="font-medium text-[#0F172A]">{report.date} · {report.workHours} hours</div><div className="mt-1 line-clamp-2 text-slate-500">{report.summary}</div></div>
                )) : <div className="text-xs text-slate-500">No daily reports submitted.</div>}
              </div>
              <div>
                <div className="text-xs font-medium text-slate-700 mb-2">Progress</div>
                {operations?.progress.length ? operations.progress.map((item, index) => (
                  <div key={`${item.title}-${index}`} className="mb-2"><div className="flex justify-between text-xs"><span className="text-[#0F172A]">{item.title}</span><span className="text-slate-500">{item.percentage}%</span></div><div className="mt-1 h-1.5 rounded-full bg-slate-100"><div className="h-full rounded-full bg-[#1D4ED8]" style={{ width: `${item.percentage}%` }} /></div></div>
                )) : <div className="text-xs text-slate-500">No progress items assigned.</div>}
              </div>
              <div><div className="text-xs font-medium text-slate-700 mb-2">Certificates</div>{operations?.certificates.length ? operations.certificates.map((certificate, index) => <a key={`${certificate.name}-${index}`} href={certificate.url} target="_blank" rel="noreferrer" className="block text-xs text-[#1D4ED8] hover:underline">{certificate.name} · {certificate.issuer}</a>) : <div className="text-xs text-slate-500">No certificates uploaded.</div>}</div>
            </div>
          </div>
        </div>
      )}

      {/* Active Refresh Token Sessions */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h2 className="font-display text-base font-semibold text-[#0F172A]">Active Sessions</h2>
          <p className="text-xs text-slate-500">Tracked HttpOnly refresh token families bound to your account.</p>
        </div>
        <div className="divide-y divide-slate-100">
          {sessions.length === 0 ? (
            <div className="p-6 text-xs text-slate-500">No active refresh sessions found.</div>
          ) : (
            sessions.map((s) => (
              <div key={s._id} className="px-5 py-3.5 flex items-center justify-between gap-4 text-xs">
                <div className="min-w-0">
                  <div className="font-medium text-[#0F172A] truncate">{s.userAgent || 'Browser Session'}</div>
                  <div className="text-slate-500 font-mono text-[11px] mt-0.5 tabular-nums">
                    IP {s.ipAddress} · Started {new Date(s.createdAt).toLocaleString()} · Expires{' '}
                    {new Date(s.expiresAt).toLocaleDateString()}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleRevokeSession(s._id)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-red-700 border border-red-200 hover:bg-red-50 rounded-md cursor-pointer whitespace-nowrap"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Revoke</span>
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
