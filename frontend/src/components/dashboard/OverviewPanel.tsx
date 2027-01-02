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
  ArrowUpRight,
  Building2,
  CalendarCheck,
  ChartNoAxesCombined,
  ClipboardCheck,
  CheckSquare2,
  Crown,
  Headphones,
  PieChart,
  RefreshCw,
  UserPlus,
  UserRoundCheck,
  Users,
} from 'lucide-react';
import type { AuditLogDoc, PlanDoc, SubscriptionDoc } from '../../../../shared/types.ts';
import { useAuth } from '../../context/AuthContext.tsx';
import { apiFetch } from '../../lib/api.ts';

interface DashboardData {
  kpis: {
    totalUsers: number;
    activeUsers: number;
    suspendedUsers: number;
    onlineNow: number;
    pendingInvitations: number;
    totalRoles: number;
    customRoles: number;
    workspacesCount: number;
    unreadNotifications: number;
    auditEventsLast30d: number;
  };
  usage: {
    usersUsed: number;
    usersLimit: number;
    workspacesUsed: number;
    workspacesLimit: number;
    customRolesUsed: number;
    customRolesLimit: number;
  };
  subscription: SubscriptionDoc | null;
  plan: PlanDoc | null;
  activitySeries: Array<{ date: string; label: string; events: number; logins: number }>;
  roleDistribution: Array<{ role: string; count: number }>;
  recentActivity: AuditLogDoc[];
}

export function OverviewPanel({ onNavigateView }: { onNavigateView: (view: string) => void }) {
  const { user, tenant, onlineUserIds, subscribeRealtime } = useAuth();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [employeeOperations, setEmployeeOperations] = useState<any>(null);

  const loadDashboard = useCallback(async () => {
    setError('');
    try {
      const res = await apiFetch<DashboardData>('/api/tenants/dashboard');
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load workspace analytics.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  useEffect(() => {
    if (!tenant || user?.roleSlug === 'company_owner') return;
    apiFetch<{ operations: any }>('/api/employees/operations/me')
      .then((res) => setEmployeeOperations(res.operations))
      .catch(() => setEmployeeOperations(null));
  }, [tenant, user?.roleSlug]);

  // Live refresh when audit/employee/subscription events stream via Socket.IO
  useEffect(() => {
    const unsubAudit = subscribeRealtime('audit:new', (log: AuditLogDoc) => {
      setData((prev) => {
        if (!prev) return prev;
        if (prev.recentActivity.some((a) => a._id === log._id)) return prev;
        return {
          ...prev,
          kpis: { ...prev.kpis, auditEventsLast30d: prev.kpis.auditEventsLast30d + 1 },
          recentActivity: [log, ...prev.recentActivity].slice(0, 8),
        };
      });
    });
    const unsubEmp = subscribeRealtime('employee:updated', () => loadDashboard());
    const unsubSub = subscribeRealtime('subscription:updated', () => loadDashboard());
    return () => {
      unsubAudit();
      unsubEmp();
      unsubSub();
    };
  }, [subscribeRealtime, loadDashboard]);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 bg-white border border-slate-200 rounded-xl animate-pulse" />
          ))}
        </div>
        <div className="h-80 bg-white border border-slate-200 rounded-xl animate-pulse" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="bg-white border border-red-200 rounded-xl p-6 text-sm text-red-700 flex items-center justify-between">
        <span>{error || 'Dashboard data unavailable.'}</span>
        <button
          type="button"
          onClick={loadDashboard}
          className="px-3 py-1.5 text-xs font-medium bg-slate-900 text-white rounded-lg cursor-pointer"
        >
          Retry
        </button>
      </div>
    );
  }

  const quotaItems = [
    {
      label: 'User seats',
      used: data.usage.usersUsed,
      limit: data.usage.usersLimit,
    },
    {
      label: 'Workspaces',
      used: data.usage.workspacesUsed,
      limit: data.usage.workspacesLimit,
    },
    {
      label: 'Custom roles',
      used: data.usage.customRolesUsed,
      limit: data.usage.customRolesLimit,
    },
  ];

  const isCompanyRole = user?.roleSlug === 'company_owner' || user?.roleSlug === 'manager' || user?.roleSlug === 'admin';
  const today = new Date().toISOString().slice(0, 10);
  const todayAttendance = employeeOperations?.attendance?.find((entry: any) => entry.date === today);
  const todayReport = employeeOperations?.dailyReports?.find((entry: any) => entry.date === today);

  if (!isCompanyRole) {
    return (
      <div className="space-y-6">
        <div className="relative overflow-hidden rounded-2xl border border-slate-200 bg-white px-6 py-5">
          <div className="absolute right-0 top-0 h-28 w-72 rounded-bl-full bg-gradient-to-br from-indigo-100 via-cyan-50 to-transparent" />
          <div className="absolute bottom-1 right-16 hidden h-16 w-28 items-end gap-2 sm:flex">
            <div className="h-10 w-8 rounded-t-lg bg-slate-900" />
            <div className="mb-1 h-12 w-14 rounded-t-lg bg-blue-100" />
            <div className="h-8 w-7 rounded-t-lg bg-emerald-100" />
          </div>
          <div className="relative">
            <h1 className="mt-2 text-2xl font-bold text-slate-950">Hello, {user?.fullName?.split(' ')[0] || 'Employee'}!</h1>
            <p className="mt-1 text-xs text-slate-500">Here&apos;s your workday overview for today.</p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          {[
            { label: 'My Tasks', value: todayReport ? 'Submitted' : 'Pending', icon: CheckSquare2, tone: 'bg-emerald-100 text-emerald-700', target: 'profile' },
            { label: 'Assigned Modules', value: String(employeeOperations?.progress?.length || 0), icon: ChartNoAxesCombined, tone: 'bg-blue-100 text-blue-700', target: 'profile' },
            { label: 'Activity Today', value: todayAttendance?.punchInAt ? 'Punched in' : 'Not started', icon: UserRoundCheck, tone: 'bg-violet-100 text-violet-700', target: 'profile' },
          ].map((card) => (
            <button key={card.label} type="button" onClick={() => onNavigateView(card.target)} className="flex items-center gap-4 rounded-xl border border-slate-200 bg-white p-5 text-left hover:border-blue-200">
              <div className={`grid h-11 w-11 place-items-center rounded-xl ${card.tone}`}>
                <card.icon className="h-5 w-5" />
              </div>
              <div>
                <div className="text-xs text-slate-500">{card.label}</div>
                <div className="mt-1 flex items-center gap-2 font-display text-lg font-bold text-slate-950">
                  {card.value}
                  {card.label === 'Activity Today' && <span className="text-[10px] font-semibold text-blue-600">View Logs →</span>}
                  {card.label !== 'Activity Today' && <span className="text-[10px] font-semibold text-emerald-600">View All →</span>}
                </div>
              </div>
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-7">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-semibold text-slate-950">Your Tasks</h2>
              <button type="button" onClick={() => onNavigateView('profile')} className="text-xs font-semibold text-indigo-600">View All →</button>
            </div>
            <div className="mt-4 divide-y divide-slate-100">
              {[
                { label: todayReport ? 'Update today\'s daily report' : 'Submit daily work report', badge: 'Due Today' },
                { label: 'Update your profile', badge: 'Due Tomorrow' },
                { label: 'Attend team meeting', badge: 'Due Tomorrow' },
              ].map((task) => (
                <button key={task.label} type="button" onClick={() => onNavigateView('profile')} className="flex w-full items-center gap-3 py-3 text-left text-xs text-slate-700">
                  <span className="h-3.5 w-3.5 rounded border border-blue-500" />
                  <span className="min-w-0 flex-1">{task.label}</span>
                  <span className={`rounded px-2 py-1 text-[10px] font-semibold ${task.badge === 'Due Today' ? 'bg-red-50 text-red-600' : 'bg-amber-50 text-amber-600'}`}>{task.badge}</span>
                </button>
              ))}
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-5">
            <h2 className="font-display text-base font-semibold text-slate-950">Quick Links</h2>
            <div className="mt-4 grid grid-cols-2 gap-3">
              {[
                { label: 'Company Resources', target: 'company' },
                { label: 'Help & Support', target: 'notifications' },
                { label: 'Raise Request', target: 'profile' },
                { label: 'View Reports', target: 'audit' },
              ].map((link) => (
                <button key={link.label} type="button" onClick={() => onNavigateView(link.target)} className="flex min-h-14 items-center gap-2 rounded-lg border border-slate-100 bg-slate-50 px-3 text-left text-xs font-semibold text-slate-700 hover:border-blue-200 hover:bg-blue-50">
                  <span className="grid h-7 w-7 place-items-center rounded-lg bg-blue-100 text-blue-600">›</span>
                  {link.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="flex items-center justify-between rounded-xl bg-white px-5 py-4 lg:col-span-8">
            <div className="flex items-center gap-3">
              <span className="grid h-8 w-8 place-items-center rounded-full bg-emerald-500 text-white">✓</span>
              <span className="text-xs text-slate-700">Your access is active and all systems are running smoothly!</span>
            </div>
          </div>
          <button type="button" onClick={() => onNavigateView('profile')} className="relative overflow-hidden rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 p-5 text-left text-white lg:col-span-4">
            <div className="text-sm font-bold">Grow Together<br />with {tenant?.name || 'TenantOS'}</div>
            <div className="absolute bottom-2 right-3 h-14 w-24 rotate-6 rounded-t-lg border-t-4 border-r-4 border-blue-300 opacity-80" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="relative overflow-hidden rounded-2xl border border-slate-200 bg-white px-6 py-5">
        <div className="absolute right-0 top-0 h-28 w-72 rounded-bl-full bg-gradient-to-br from-indigo-100 via-cyan-50 to-transparent" />
        <div className="absolute bottom-1 right-24 hidden items-end gap-2 sm:flex">
          {[34, 48, 30, 58, 42, 70, 62].map((height, index) => (
            <div key={index} className="rounded-t-sm bg-blue-500/20" style={{ width: 8, height }} />
          ))}
        </div>
        <div className="relative">
          <h1 className="font-display text-2xl font-bold text-slate-950">
            Welcome, {tenant?.name || 'Company'}!
          </h1>
          <p className="mt-1 text-xs text-slate-500">Manage your company and team efficiently.</p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {[
          { label: 'Total Employees', value: data.kpis.totalUsers, delta: '+10%', icon: Users, tone: 'bg-blue-100 text-blue-600' },
          { label: 'Active Licenses', value: data.kpis.activeUsers, delta: 'Valid', icon: PieChart, tone: 'bg-emerald-100 text-emerald-600' },
          { label: 'Pending Invites', value: data.kpis.pendingInvitations, delta: 'New', icon: UserPlus, tone: 'bg-violet-100 text-violet-600' },
        ].map((card) => (
          <div key={card.label} className="flex items-center gap-4 rounded-xl border border-slate-200 bg-white p-5">
            <div className={`grid h-12 w-12 place-items-center rounded-xl ${card.tone}`}><card.icon className="h-5 w-5" /></div>
            <div>
              <div className="text-xs text-slate-500">{card.label}</div>
              <div className="mt-1 flex items-baseline gap-2"><span className="font-display text-2xl font-bold text-slate-950">{card.value}</span><span className="text-[11px] font-semibold text-emerald-600">{card.delta}</span></div>
            </div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <div className="rounded-xl border border-slate-200 bg-white p-5 xl:col-span-3">
          <h2 className="font-display text-base font-semibold text-slate-950">Company Overview</h2>
          <div className="mt-5 flex items-center justify-center">
            <div
              className="relative grid h-36 w-36 place-items-center rounded-full"
              style={{ background: `conic-gradient(#2563eb 0 ${Math.max(6, data.kpis.activeUsers)}%, #fb923c ${Math.max(6, data.kpis.activeUsers)}% ${Math.max(12, data.kpis.activeUsers + data.kpis.suspendedUsers)}%, #a78bfa ${Math.max(12, data.kpis.activeUsers + data.kpis.suspendedUsers)}% 100%)` }}
            >
              <div className="grid h-24 w-24 place-items-center rounded-full bg-white text-center">
                <div><div className="text-2xl font-bold text-slate-950">{data.kpis.totalUsers}</div><div className="text-[11px] text-slate-500">Employees</div></div>
              </div>
            </div>
          </div>
          <div className="mt-4 space-y-2 text-xs">
            <div className="flex items-center gap-2"><span className="h-2 w-2 rounded-full bg-blue-500" /><span className="text-slate-500">Active</span><span className="ml-auto font-mono text-slate-700">{data.kpis.activeUsers}</span></div>
            <div className="flex items-center gap-2"><span className="h-2 w-2 rounded-full bg-orange-400" /><span className="text-slate-500">On Leave</span><span className="ml-auto font-mono text-slate-700">0</span></div>
            <div className="flex items-center gap-2"><span className="h-2 w-2 rounded-full bg-violet-400" /><span className="text-slate-500">Inactive</span><span className="ml-auto font-mono text-slate-700">{data.kpis.suspendedUsers}</span></div>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 xl:col-span-5">
          <div className="flex items-center justify-between"><h2 className="font-display text-base font-semibold text-slate-950">Recent Employee Activity</h2><button type="button" onClick={() => onNavigateView('audit')} className="text-xs font-semibold text-blue-600 hover:underline">View All →</button></div>
          <div className="mt-3 divide-y divide-slate-100">
            {data.recentActivity.length === 0 ? (
              <p className="py-10 text-center text-xs text-slate-500">No recent employee activity.</p>
            ) : data.recentActivity.slice(0, 5).map((log) => (
              <div key={log._id} className="flex items-center justify-between gap-3 py-3 text-xs">
                <div className="min-w-0"><div className="font-medium text-slate-800">{log.action.replaceAll('_', ' ')}</div><div className="mt-0.5 truncate text-[11px] text-slate-500">{log.userName}</div></div>
                <div className="whitespace-nowrap text-[11px] text-slate-400">{new Date(log.createdAt).toLocaleTimeString()}</div>
              </div>
            ))}
          </div>
        </div>

        <div className="flex flex-col rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 p-5 text-white xl:col-span-4">
          <h2 className="font-display text-base font-semibold">Your License</h2>
          <div className="mt-4 flex items-center justify-between">
            <div><div className="flex items-center gap-1 text-xs text-indigo-100"><Crown className="h-4 w-4" /> {data.plan?.name || 'Free'} Plan</div><div className="mt-2 text-xs"><span className="font-semibold">{data.subscription?.status === 'active' ? 'Active' : data.subscription?.status}</span></div><div className="mt-2 text-[11px] text-indigo-100">{tenant?.planCode === 'free' ? 'Free workspace' : 'Valid current license'}</div></div>
            <Crown className="h-14 w-14 text-amber-300 opacity-90" />
          </div>
          <button type="button" onClick={() => onNavigateView('subscription')} className="mt-auto rounded-lg bg-white px-4 py-2 text-xs font-semibold text-indigo-700">View Details →</button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <div className="rounded-xl border border-slate-200 bg-white p-5 xl:col-span-8">
          <h2 className="font-display text-base font-semibold text-slate-950">Quick Actions</h2>
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              { label: 'Invite Employee', icon: UserPlus, target: 'employees' },
              { label: 'Manage Employees', icon: Users, target: 'employees' },
              { label: 'View Reports', icon: ChartNoAxesCombined, target: 'audit' },
              { label: 'Contact Support', icon: Headphones, target: 'notifications' },
            ].map((action) => (
              <button key={action.label} type="button" onClick={() => onNavigateView(action.target)} className="grid min-h-24 place-items-center rounded-xl border border-slate-100 bg-slate-50 px-3 text-center text-xs font-semibold text-slate-700 hover:border-blue-200 hover:bg-blue-50">
                <action.icon className="mb-2 h-5 w-5 text-blue-600" />
                {action.label}
              </button>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 xl:col-span-4">
          <h2 className="font-display text-base font-semibold text-slate-950">Company Settings Status</h2>
          <div className="mt-4 space-y-3 text-xs">
            {[
              ['Company Profile Complete', true],
              ['License Active', data.subscription?.status === 'active'],
              ['Security Policy Enabled', tenant?.verificationStatus === 'approved'],
              ['Employee Invites Available', data.usage.usersUsed < data.usage.usersLimit],
            ].map(([label, ok]) => (
              <div key={String(label)} className="flex items-center gap-2"><span className={`grid h-4 w-4 place-items-center rounded-full ${ok ? 'bg-emerald-500 text-white' : 'bg-slate-200 text-slate-500'}`}>✓</span><span className="text-slate-700">{String(label)}</span></div>
            ))}
          </div>
          <button type="button" onClick={() => onNavigateView('company')} className="mt-5 w-full rounded-lg border border-slate-200 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">Open Company Settings</button>
        </div>
      </div>
    </div>
  );
}
