import React, { useMemo, useState } from 'react';
import {
  Activity,
  Bell,
  Building2,
  ChartNoAxesCombined,
  CheckSquare2,
  CreditCard,
  LifeBuoy,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  Shield,
  ShieldAlert,
  ShieldCheck,
  TicketCheck,
  Search,
  UserCircle,
  Users,
  X,
} from 'lucide-react';
import type { PermissionKey } from '../../../shared/types.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { CompanySettingsPanel } from '../components/dashboard/CompanySettingsPanel.tsx';
import { EmployeesPanel } from '../components/dashboard/EmployeesPanel.tsx';
import { AuditLogsPanel, NotificationsPanel } from '../components/dashboard/ObservabilityPanel.tsx';
import { OverviewPanel } from '../components/dashboard/OverviewPanel.tsx';
import { ProfilePanel } from '../components/dashboard/ProfilePanel.tsx';
import { RolesPanel } from '../components/dashboard/RolesPanel.tsx';
import { SubscriptionPanel } from '../components/dashboard/SubscriptionPanel.tsx';
import { SuperAdminPanel } from '../components/dashboard/SuperAdminPanel.tsx';
import { ThemeToggle } from '../components/ThemeToggle.tsx';

type NavItem = {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  permission?: PermissionKey;
  tenantOnly?: boolean;
  superAdminOnly?: boolean;
  employeeOnly?: boolean;
  superSection?: 'dashboard' | 'companies' | 'employees' | 'plans' | 'analytics' | 'access' | 'proofs' | 'notifications' | 'settings' | 'support';
};

const NAV_ITEMS: NavItem[] = [
  { id: 'superadmin', label: 'Dashboard', icon: LayoutDashboard, superAdminOnly: true, superSection: 'dashboard' },
  { id: 'super-companies', label: 'Manage Companies', icon: Building2, superAdminOnly: true, superSection: 'companies' },
  { id: 'super-employees', label: 'Manage Employees', icon: Users, superAdminOnly: true, superSection: 'employees' },
  { id: 'super-plans', label: 'Licenses & Plans', icon: CreditCard, superAdminOnly: true, superSection: 'plans' },
  { id: 'super-analytics', label: 'System Analytics', icon: ChartNoAxesCombined, superAdminOnly: true, superSection: 'analytics' },
  { id: 'super-access', label: 'Access Control', icon: ShieldCheck, superAdminOnly: true, superSection: 'access' },
  { id: 'super-proofs', label: 'Government Proofs', icon: TicketCheck, superAdminOnly: true, superSection: 'proofs' },
  { id: 'super-notifications', label: 'Notifications', icon: Bell, superAdminOnly: true, superSection: 'notifications' },
  { id: 'super-settings', label: 'Settings', icon: Settings, superAdminOnly: true, superSection: 'settings' },
  { id: 'super-support', label: 'Support', icon: LifeBuoy, superAdminOnly: true, superSection: 'support' },
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, permission: 'dashboard:view', tenantOnly: true },
  { id: 'employees', label: 'Employees', icon: Users, permission: 'employees:read', tenantOnly: true },
  { id: 'roles', label: 'Roles & RBAC', icon: Shield, permission: 'roles:read', tenantOnly: true },
  { id: 'subscription', label: 'Subscription', icon: CreditCard, permission: 'subscription:read', tenantOnly: true },
  { id: 'company', label: 'Company Settings', icon: Building2, permission: 'company:read', tenantOnly: true },
  { id: 'audit', label: 'Audit Logs', icon: Activity, permission: 'audit:read', tenantOnly: true },
  { id: 'notifications', label: 'Notifications', icon: Bell, permission: 'notifications:read' },
  { id: 'profile', label: 'Profile & Sessions', icon: UserCircle },
  { id: 'employee-tasks', label: 'My Tasks', icon: CheckSquare2, tenantOnly: true, employeeOnly: true },
  { id: 'employee-modules', label: 'Assigned Modules', icon: ChartNoAxesCombined, tenantOnly: true, employeeOnly: true },
];

export function WorkspaceApp() {
  const { user, tenant, plan, socketConnected, unreadNotifications, liveToast, dismissToast, hasPermission, logout } =
    useAuth();

  const isCompanyRole = Boolean(
    tenant && (user?.roleSlug === 'company_owner' || user?.roleSlug === 'manager' || user?.roleSlug === 'admin')
  );
  const isEmployeeRole = Boolean(tenant && !isCompanyRole);

  const visibleNav = useMemo(() => {
    const items = NAV_ITEMS.filter((item) => {
      if (item.superAdminOnly) return Boolean(user?.isSuperAdmin);
      if (user?.isSuperAdmin && !tenant) return false;
      if (item.tenantOnly && !tenant) return false;
      if (item.employeeOnly && !isEmployeeRole) return false;
      if (item.permission && !hasPermission(item.permission)) return false;
      if (isCompanyRole && ['roles', 'subscription', 'profile'].includes(item.id)) return false;
      return true;
    });
    if (!tenant) return items;
    return items.map((item) => {
      if (isEmployeeRole && item.id === 'dashboard') return { ...item, label: 'My Dashboard' };
      if (isEmployeeRole && item.id === 'profile') return { ...item, label: 'My Employee Profile' };
      if (isEmployeeRole && item.id === 'employees') return { ...item, label: 'Team Directory' };
      if (isCompanyRole && item.id === 'dashboard') return { ...item, label: 'Company Dashboard' };
      if (isCompanyRole && item.id === 'company') return { ...item, label: 'My Company' };
      if (isCompanyRole && item.id === 'employees') return { ...item, label: 'Employees' };
      if (isCompanyRole && item.id === 'audit') return { ...item, label: 'Activity Logs' };
      if (isCompanyRole && item.id === 'notifications') return { ...item, label: 'Support' };
      if (isCompanyRole && item.id === 'profile') return { ...item, label: 'Owner Profile' };
      return item;
    });
  }, [user, tenant, hasPermission, isCompanyRole, isEmployeeRole]);

  const defaultView = user?.isSuperAdmin && !tenant ? 'superadmin' : 'dashboard';
  const [activeView, setActiveView] = useState<string>(defaultView);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const currentNav = visibleNav.find((n) => n.id === activeView) || visibleNav[0];
  const resolvedView = currentNav?.id || 'profile';

  const handleSelectView = (id: string) => {
    setActiveView(id);
    setMobileMenuOpen(false);
  };

  return (
    <div className="min-h-screen bg-[#f7f8ff] text-[#111827] flex">
      {/* Desktop Sidebar (256px) */}
      <aside className="hidden lg:flex lg:flex-col w-64 bg-[#172554] border-r border-indigo-900 shrink-0">
        <div className="h-16 px-5 border-b border-indigo-800/70 flex items-center justify-between">
          <span className="flex items-center gap-2.5 font-display text-lg font-bold tracking-tight text-white">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br from-blue-500 via-indigo-500 to-cyan-400 text-sm text-white shadow-lg shadow-blue-950/30">T</span>
            TenantOS
          </span>
        </div>

        {/* Active Organization Summary */}
        <div className="px-5 py-4 border-b border-indigo-800/70">
          <div className="text-xs font-semibold text-white truncate">
            {tenant ? tenant.name : 'Platform Administration'}
          </div>
          <div className="mt-0.5 text-[11px] text-indigo-200 truncate">
            {tenant ? `${plan?.name || 'Free'} Plan · ${user?.roleName}` : 'Super Admin Governance'}
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            const active = resolvedView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectView(item.id)}
                className={`w-full flex items-center justify-between px-3 py-2 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                  active ? 'bg-blue-600 text-white shadow-sm' : 'text-indigo-100 hover:text-white hover:bg-white/10'
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.id === 'notifications' && unreadNotifications > 0 && (
                  <span
                    className={`font-mono text-[11px] tabular-nums ${
                      active ? 'text-blue-200' : 'text-[#1D4ED8] font-semibold'
                    }`}
                  >
                    {unreadNotifications}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-indigo-800/70 space-y-3">
          <div className="flex items-center gap-2 text-[11px] text-indigo-200">
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${socketConnected ? 'bg-emerald-600' : 'bg-slate-300'}`}
            />
            <span>{socketConnected ? 'Real-time Socket.IO active' : 'Reconnecting live channel...'}</span>
          </div>
          <button
            type="button"
            onClick={logout}
            className="w-full flex items-center gap-2 px-3 py-2 text-xs font-medium text-indigo-100 hover:text-red-300 hover:bg-white/10 rounded-lg transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-900/40" onClick={() => setMobileMenuOpen(false)} />
          <div className="relative w-64 max-w-[82vw] bg-white h-full flex flex-col border-r border-slate-200 z-10">
            <div className="h-16 px-5 border-b border-slate-200 flex items-center justify-between">
              <span className="font-display text-lg font-bold text-[#0F172A]">TenantOS</span>
              <button type="button" onClick={() => setMobileMenuOpen(false)} className="p-1.5 text-slate-500">
                <X className="w-4 h-4" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
              {visibleNav.map((item) => {
                const Icon = item.icon;
                const active = resolvedView === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectView(item.id)}
                    className={`w-full flex items-center justify-between px-3 py-2.5 text-xs font-medium rounded-lg ${
                      active ? 'bg-[#0F172A] text-white' : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className="w-4 h-4" />
                      <span>{item.label}</span>
                    </span>
                    {item.id === 'notifications' && unreadNotifications > 0 && (
                      <span className="font-mono text-[11px]">{unreadNotifications}</span>
                    )}
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-slate-200">
              <button
                type="button"
                onClick={logout}
                className="w-full flex items-center gap-2 px-3 py-2 text-xs font-medium text-red-700 hover:bg-red-50 rounded-lg"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign Out</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Workspace Header */}
        <header className="h-16 bg-white/75 backdrop-blur-xl border-b border-indigo-100/80 px-5 lg:px-8 flex items-center justify-between gap-4 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-[#0F172A]"
              aria-label="Open navigation"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-xs text-slate-500 truncate">
              <span className="font-medium text-slate-700 truncate">
                {tenant ? tenant.name : 'TenantOS Platform'}
              </span>
              <span aria-hidden="true">/</span>
              <span className="font-semibold text-[#0F172A] truncate">{currentNav?.label}</span>
            </div>
          </div>

          {!tenant && user?.isSuperAdmin && (
            <div className="relative hidden md:block w-[320px]">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                placeholder="Search anything..."
                className="h-10 w-full rounded-lg border border-slate-200 bg-slate-50 pl-9 pr-3 text-xs text-slate-800 outline-none focus:border-blue-400"
              />
            </div>
          )}

          <div className="flex items-center gap-3 shrink-0">
            <ThemeToggle />
            <button
              type="button"
              onClick={() => handleSelectView(user?.isSuperAdmin && !tenant ? 'super-notifications' : 'notifications')}
              className="relative p-2 text-slate-600 hover:text-[#0F172A] rounded-lg hover:bg-slate-100 cursor-pointer"
              aria-label="Notifications"
            >
              <Bell className="w-4 h-4" />
              {unreadNotifications > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-4 h-4 px-1 bg-[#1D4ED8] text-white font-mono text-[10px] rounded-full flex items-center justify-center tabular-nums">
                  {unreadNotifications}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => handleSelectView('profile')}
              className="flex items-center gap-2.5 pl-2 pr-1 py-1 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
            >
              <div className="w-7 h-7 rounded-md bg-[#0F172A] text-white text-[11px] font-semibold flex items-center justify-center">
                {user?.avatarInitials}
              </div>
              <div className="hidden sm:block text-left">
                <div className="text-xs font-semibold text-[#0F172A] leading-tight">{user?.fullName}</div>
                <div className="text-[11px] text-slate-500 leading-tight">{user?.roleName}</div>
              </div>
            </button>
          </div>
        </header>

        {/* Live Real-Time Socket.IO Notification Toast */}
        {liveToast && (
          <div className="fixed bottom-5 right-5 z-40 max-w-sm bg-[#0F172A] text-white rounded-xl p-4 shadow-lg border border-slate-700 flex items-start justify-between gap-3">
            <div className="text-xs">
              <div className="font-semibold">{liveToast.title}</div>
              <div className="mt-1 text-slate-300">{liveToast.message}</div>
            </div>
            <button
              type="button"
              onClick={dismissToast}
              className="text-slate-400 hover:text-white cursor-pointer"
              aria-label="Dismiss notification"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Active View Viewport */}
        <main className="flex-1 p-5 lg:p-8 max-w-[1320px] w-full mx-auto">
          {(resolvedView === 'superadmin' ||
            resolvedView === 'super-companies' ||
            resolvedView === 'super-employees' ||
            resolvedView === 'super-plans' ||
            resolvedView === 'super-analytics' ||
            resolvedView === 'super-access' ||
            resolvedView === 'super-proofs' ||
            resolvedView === 'super-notifications' ||
            resolvedView === 'super-settings' ||
            resolvedView === 'super-support') && (
            <SuperAdminPanel
              section={
                currentNav?.superSection ||
                (resolvedView === 'superadmin' ? 'dashboard' : 'dashboard')
              }
              onNavigateView={handleSelectView}
            />
          )}
          {resolvedView === 'dashboard' && <OverviewPanel onNavigateView={handleSelectView} />}
          {resolvedView === 'employees' && <EmployeesPanel />}
          {resolvedView === 'roles' && <RolesPanel />}
          {resolvedView === 'subscription' && <SubscriptionPanel />}
          {resolvedView === 'company' && <CompanySettingsPanel />}
          {resolvedView === 'audit' && <AuditLogsPanel />}
          {resolvedView === 'notifications' && <NotificationsPanel onNavigateView={handleSelectView} />}
          {resolvedView === 'profile' && <ProfilePanel />}
          {resolvedView === 'employee-tasks' && <ProfilePanel />}
          {resolvedView === 'employee-modules' && <ProfilePanel />}
        </main>
      </div>
    </div>
  );
}
