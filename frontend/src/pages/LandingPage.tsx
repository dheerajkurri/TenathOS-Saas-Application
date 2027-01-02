import { useEffect, useState } from 'react';
import { ArrowRight, Check, KeyRound, ShieldCheck } from 'lucide-react';
import type { PlanDoc } from '../../../shared/types.ts';
import { apiFetch } from '../lib/api.ts';
import { TenantArchitecture3D } from '../components/three/TenantArchitecture3D.tsx';
import { ThemeToggle } from '../components/ThemeToggle.tsx';
import { useTheme } from '../context/ThemeContext.tsx';

export type PublicRoute =
  | 'landing'
  | 'signup'
  | 'login'
  | 'verify'
  | 'forgot'
  | 'accept-invite'
  | 'claim-superadmin';

interface LandingPageProps {
  onNavigate: (route: PublicRoute) => void;
}

export function LandingPage({ onNavigate }: LandingPageProps) {
  const { theme } = useTheme();
  const [plans, setPlans] = useState<PlanDoc[]>([]);
  const [billingCycle, setBillingCycle] = useState<'monthly' | 'annual'>('monthly');
  const [canClaimSuperAdmin, setCanClaimSuperAdmin] = useState(false);

  useEffect(() => {
    apiFetch<{ plans: PlanDoc[] }>('/api/billing/plans')
      .then((res) => setPlans(res.plans || []))
      .catch(() => {});

    apiFetch<{ canClaim: boolean }>('/api/auth/superadmin-status')
      .then((res) => setCanClaimSuperAdmin(Boolean(res.canClaim)))
      .catch(() => {});
  }, []);

  return (
    <div
      className={`relative min-h-screen overflow-hidden ${
        theme === 'dark' ? 'bg-[#080d1a] text-slate-100' : 'bg-slate-50 text-slate-900'
      }`}
    >
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[540px] overflow-hidden" aria-hidden="true">
        <div className="absolute -left-28 top-20 h-72 w-72 rounded-full bg-indigo-300/20 blur-3xl" />
        <div className="absolute right-[-7rem] top-10 h-96 w-96 rounded-full bg-cyan-300/20 blur-3xl" />
      </div>
      {/* Top Bar Contract: Strict 3 zones separated by gap-8 */}
      <header
        className={`sticky top-0 z-30 border-b backdrop-blur-xl ${
          theme === 'dark' ? 'border-indigo-400/10 bg-[#080d1a]/85' : 'border-slate-200 bg-white/90'
        }`}
      >
        <div className="max-w-[1320px] mx-auto px-6 lg:px-10 h-16 flex items-center justify-between gap-8">
          <a
            href="#top"
            className={`flex items-center gap-2.5 font-display text-lg font-bold tracking-tight whitespace-nowrap shrink-0 ${
              theme === 'dark' ? 'text-white' : 'text-slate-900'
            }`}
          >
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br from-indigo-500 via-violet-500 to-cyan-400 text-sm text-white shadow-lg shadow-indigo-500/20">T</span>
            <span>TenantOS</span>
          </a>

          <nav
            className={`hidden md:flex items-center gap-7 text-sm font-medium ${
              theme === 'dark' ? 'text-slate-400' : 'text-slate-600'
            }`}
          >
            <a
              href="#architecture"
              className="hover:text-cyan-300 transition-colors whitespace-nowrap shrink-0"
            >
              Architecture
            </a>
            <a
              href="#capabilities"
              className="hover:text-cyan-300 transition-colors whitespace-nowrap shrink-0"
            >
              Capabilities
            </a>
            <a
              href="#plans"
              className="hover:text-cyan-300 transition-colors whitespace-nowrap shrink-0"
            >
              Plans
            </a>
            <a
              href="#security"
              className="hover:text-cyan-300 transition-colors whitespace-nowrap shrink-0"
            >
              Security
            </a>
          </nav>

          <div className="flex shrink-0 items-center gap-3">
            <ThemeToggle />
            <button
              type="button"
              onClick={() => onNavigate('signup')}
              className="px-4 py-2 text-sm font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Launch Workspace
            </button>
          </div>
        </div>
      </header>

      <main id="top">
        {/* Hero Proposition + Interactive 3D Multi-Tenant Structure */}
        <section id="architecture" className="max-w-[1320px] mx-auto px-6 lg:px-10 pt-12 pb-16 lg:pt-16 lg:pb-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
            <div className="lg:col-span-5 flex flex-col justify-between py-2">
              <div>
                <p className={`text-xs font-medium mb-4 ${theme === 'dark' ? 'text-cyan-300' : 'text-indigo-700'}`}>
                  Secure B2B workspaces · Clear boundaries · Real-time control
                </p>
                <h1
                  className={`font-display text-[clamp(2.25rem,3.6vw,3.4rem)] font-bold leading-[1.08] tracking-tight text-balance ${
                    theme === 'dark' ? 'text-white' : 'text-slate-950'
                  }`}
                >
                  Give every company a workspace it can trust.
                </h1>
                <p className={`mt-5 text-base leading-relaxed max-w-[46ch] ${theme === 'dark' ? 'text-slate-300' : 'text-slate-600'}`}>
                  Keep each organization’s data separate, manage access with flexible roles, and stay in sync with
                  live updates—all from one platform.
                </p>

                <div className="mt-8 grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <button
                    type="button"
                    onClick={() => onNavigate('login')}
                    className="group rounded-2xl border border-indigo-400/20 bg-[#11182a] p-4 text-left hover:border-indigo-400/60 hover:bg-[#171f38] hover:-translate-y-1 shadow-[0_16px_40px_rgba(0,0,0,0.18)]"
                  >
                    <span className="grid h-9 w-9 place-items-center rounded-xl bg-indigo-500/15 text-indigo-300 text-sm font-bold">A</span>
                    <span className="mt-3 block text-sm font-semibold text-white">Company Login</span>
                    <span className="mt-1 block text-xs leading-relaxed text-slate-400">Admin and team workspace</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('accept-invite')}
                    className="group rounded-2xl border border-cyan-400/20 bg-[#11182a] p-4 text-left hover:border-cyan-400/60 hover:bg-[#171f38] hover:-translate-y-1 shadow-[0_16px_40px_rgba(0,0,0,0.18)]"
                  >
                    <span className="grid h-9 w-9 place-items-center rounded-xl bg-cyan-500/15 text-cyan-300 text-sm font-bold">E</span>
                    <span className="mt-3 block text-sm font-semibold text-white">Employee Login</span>
                    <span className="mt-1 block text-xs leading-relaxed text-slate-400">Accept invite or sign in</span>
                  </button>
                  {canClaimSuperAdmin ? (
                    <button
                      type="button"
                      onClick={() => onNavigate('claim-superadmin')}
                      className="group rounded-2xl border border-violet-400/20 bg-[#11182a] p-4 text-left hover:border-violet-400/60 hover:bg-[#171f38] hover:-translate-y-1 shadow-[0_16px_40px_rgba(0,0,0,0.18)]"
                    >
                      <span className="grid h-9 w-9 place-items-center rounded-xl bg-violet-500/15 text-violet-300 text-sm font-bold">S</span>
                      <span className="mt-3 block text-sm font-semibold text-white">Super Admin</span>
                      <span className="mt-1 block text-xs leading-relaxed text-slate-400">First-run platform setup</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onNavigate('login')}
                      className="group rounded-2xl border border-violet-400/20 bg-[#11182a] p-4 text-left hover:border-violet-400/60 hover:bg-[#171f38] hover:-translate-y-1 shadow-[0_16px_40px_rgba(0,0,0,0.18)]"
                    >
                      <span className="grid h-9 w-9 place-items-center rounded-xl bg-violet-500/15 text-violet-300 text-sm font-bold">S</span>
                      <span className="mt-3 block text-sm font-semibold text-white">Super Admin</span>
                      <span className="mt-1 block text-xs leading-relaxed text-slate-400">Platform administration</span>
                    </button>
                  )}
                </div>
              </div>

              <div className={`mt-10 pt-6 border-t text-xs leading-relaxed ${theme === 'dark' ? 'border-slate-200 text-slate-500' : 'border-slate-300 text-slate-600'}`}>
                Interact with the 3D topology on the right: drag to orbit, click any tenant vault to inspect its
                partition key, or expand the internal RBAC, MongoDB, and Socket.IO strata.
              </div>
            </div>

            <div className="lg:col-span-7">
              <TenantArchitecture3D />
            </div>
          </div>

          {/* Full-width 4-Column Quantitative Architecture Strip */}
          <div className="mt-12 grid grid-cols-2 lg:grid-cols-4 border-y border-slate-200 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 bg-white">
            <div className="p-6">
              <div className="font-mono text-2xl font-semibold text-[#0F172A] tabular-nums">11</div>
              <div className="mt-1 text-sm font-medium text-slate-700">Indexed Collections</div>
              <div className="mt-0.5 text-xs text-slate-500">Strict tenantId scoping across every record</div>
            </div>
            <div className="p-6">
              <div className="font-mono text-2xl font-semibold text-[#0F172A] tabular-nums">6 Roles</div>
              <div className="mt-1 text-sm font-medium text-slate-700">Hierarchical RBAC</div>
              <div className="mt-0.5 text-xs text-slate-500">14 granular permissions with escalation guards</div>
            </div>
            <div className="p-6">
              <div className="font-mono text-2xl font-semibold text-[#0F172A] tabular-nums">15m / 7d</div>
              <div className="mt-1 text-sm font-medium text-slate-700">Token Rotation</div>
              <div className="mt-0.5 text-xs text-slate-500">In-memory JWT access + HttpOnly refresh cookies</div>
            </div>
            <div className="p-6">
              <div className="font-mono text-2xl font-semibold text-[#0F172A] tabular-nums">0 Leaks</div>
              <div className="mt-1 text-sm font-medium text-slate-700">Cross-Tenant Defense</div>
              <div className="mt-0.5 text-xs text-slate-500">Middleware & query-level IDOR prevention</div>
            </div>
          </div>
        </section>

        {/* Core Capabilities: Asymmetric Bento Grid */}
        <section id="capabilities" className="max-w-[1320px] mx-auto px-6 lg:px-10 py-16">
          <div className="max-w-2xl mb-12">
            <p className="text-xs font-medium text-slate-500 mb-2">Platform Architecture</p>
            <h2 className="font-display text-3xl font-bold tracking-tight text-[#0F172A] text-balance">
              Engineered end-to-end for multi-company SaaS operations.
            </h2>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-8 flex flex-col justify-between">
              <div>
                <h3 className="font-display text-xl font-semibold text-[#0F172A]">
                  01. Server-Enforced Multi-Tenant Isolation
                </h3>
                <p className="mt-3 text-sm leading-relaxed text-slate-600 max-w-[62ch]">
                  Every API route derives tenant identity strictly from the verified JWT session and active database
                  membership. Any request attempting to tamper with headers, query filters, or document IDs belonging
                  to another company is immediately rejected with HTTP 403 or 404.
                </p>
              </div>
              <div className="mt-8 pt-5 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs text-slate-600">
                <div>
                  <span className="font-semibold text-[#0F172A] block">Compound Indexes</span>
                  tenantId + slug & createdAt
                </div>
                <div>
                  <span className="font-semibold text-[#0F172A] block">NoSQL Sanitization</span>
                  Operator & prototype stripping
                </div>
                <div>
                  <span className="font-semibold text-[#0F172A] block">IDOR Verification</span>
                  Automated cross-tenant test suite
                </div>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-8 flex flex-col justify-between">
              <div>
                <h3 className="font-display text-xl font-semibold text-[#0F172A]">
                  02. Configurable RBAC & Anti-Escalation
                </h3>
                <p className="mt-3 text-sm leading-relaxed text-slate-600">
                  Start with five tenant roles (Company Owner, Company Admin, Manager, Employee, Viewer) plus a
                  strictly segregated Super Admin console. Create custom roles on Starter and above while preventing
                  users from granting permissions they do not possess.
                </p>
              </div>
              <div className="mt-8 pt-5 border-t border-slate-200 text-xs font-mono text-slate-500">
                employees:invite · roles:manage · audit:read
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-8 flex flex-col justify-between">
              <div>
                <h3 className="font-display text-xl font-semibold text-[#0F172A]">
                  03. Real-Time Scoped Socket.IO Channels
                </h3>
                <p className="mt-3 text-sm leading-relaxed text-slate-600">
                  Every WebSocket handshake validates the caller's JWT and joins only their authorized tenant room and
                  personal notification channel. Live presence, invitation acceptances, role updates, and billing alerts
                  stream instantly without leaking across workspaces.
                </p>
              </div>
              <div className="mt-8 pt-5 border-t border-slate-200 text-xs font-mono text-slate-500">
                Room isolation: tenant:&lt;id&gt; · user:&lt;id&gt;
              </div>
            </div>

            <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-8 flex flex-col justify-between">
              <div>
                <h3 className="font-display text-xl font-semibold text-[#0F172A]">
                  04. Complete Lifecycle Auth, OTP Verification & Audit Trails
                </h3>
                <p className="mt-3 text-sm leading-relaxed text-slate-600 max-w-[62ch]">
                  Company owners register and verify email ownership via hashed 6-digit OTPs, invite employees with
                  expiring single-use tokens, manage active refresh sessions, and inspect searchable immutable audit
                  trails that automatically strip passwords, tokens, and secrets before storage.
                </p>
              </div>
              <div className="mt-8 pt-5 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs text-slate-600">
                <div>
                  <span className="font-semibold text-[#0F172A] block">bcrypt Hashing</span>
                  Salted credential storage
                </div>
                <div>
                  <span className="font-semibold text-[#0F172A] block">Replay Detection</span>
                  Automatic token family revocation
                </div>
                <div>
                  <span className="font-semibold text-[#0F172A] block">Subscription Quotas</span>
                  Enforced seat & workspace caps
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Subscription Plans Matrix (Live from GET /api/billing/plans) */}
        <section id="plans" className="bg-white border-y border-slate-200 py-16">
          <div className="max-w-[1320px] mx-auto px-6 lg:px-10">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-10">
              <div>
                <p className="text-xs font-medium text-slate-500 mb-2">Subscription Architecture</p>
                <h2 className="font-display text-3xl font-bold tracking-tight text-[#0F172A]">
                  Predictable quotas enforced at the API layer.
                </h2>
              </div>

              <div className="inline-flex items-center p-1 bg-slate-100 rounded-lg self-start">
                <button
                  type="button"
                  onClick={() => setBillingCycle('monthly')}
                  className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    billingCycle === 'monthly' ? 'bg-white text-[#0F172A] shadow-xs' : 'text-slate-600'
                  }`}
                >
                  Monthly billing
                </button>
                <button
                  type="button"
                  onClick={() => setBillingCycle('annual')}
                  className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    billingCycle === 'annual' ? 'bg-white text-[#0F172A] shadow-xs' : 'text-slate-600'
                  }`}
                >
                  Annual billing (Save 20%)
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
              {plans.map((p) => {
                const price = billingCycle === 'annual' ? p.annualPrice : p.monthlyPrice;
                const isFeatured = p.code === 'professional';
                return (
                  <div
                    key={p.code}
                    className={`rounded-xl p-6 flex flex-col justify-between border ${
                      isFeatured
                        ? theme === 'dark'
                          ? 'border-indigo-400/60 bg-[#11182a]'
                          : 'border-[#1D4ED8] bg-[#F8FAFF]'
                        : 'border-slate-200 bg-white'
                    }`}
                  >
                    <div>
                      <div className="text-xs font-medium text-slate-500">{p.audience}</div>
                      <h3 className="mt-2 font-display text-xl font-bold text-[#0F172A]">{p.name}</h3>
                      <div className="mt-4 flex items-baseline gap-1 font-mono tabular-nums">
                        <span className="text-3xl font-semibold text-[#0F172A]">${price}</span>
                        <span className="text-xs text-slate-500">/ month</span>
                      </div>

                      <div className="mt-6 pt-5 border-t border-slate-200 space-y-2.5 text-xs text-slate-700">
                        <div className="flex justify-between tabular-nums">
                          <span className="text-slate-500">User seats</span>
                          <span className="font-medium text-[#0F172A]">Up to {p.limits.maxUsers}</span>
                        </div>
                        <div className="flex justify-between tabular-nums">
                          <span className="text-slate-500">Workspaces</span>
                          <span className="font-medium text-[#0F172A]">{p.limits.maxWorkspaces}</span>
                        </div>
                        <div className="flex justify-between tabular-nums">
                          <span className="text-slate-500">Custom roles</span>
                          <span className="font-medium text-[#0F172A]">
                            {p.limits.maxCustomRoles === 0 ? 'System roles only' : `Up to ${p.limits.maxCustomRoles}`}
                          </span>
                        </div>
                        <div className="flex justify-between tabular-nums">
                          <span className="text-slate-500">Audit retention</span>
                          <span className="font-medium text-[#0F172A]">{p.limits.auditRetentionDays} days</span>
                        </div>
                        <div className="flex justify-between tabular-nums">
                          <span className="text-slate-500">Daily API quota</span>
                          <span className="font-medium text-[#0F172A]">
                            {p.limits.apiRequestsPerDay.toLocaleString()}
                          </span>
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onNavigate('signup')}
                      className="mt-6 w-full py-2.5 px-4 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer bg-[#1D4ED8] text-white hover:bg-[#1E40AF]"
                    >
                      Start with {p.name}
                    </button>
                  </div>
                );
              })}
            </div>
            <p className="mt-5 text-xs text-slate-500">
              Note: Development environment uses a clearly labeled Mock Billing provider so you can test plan
              upgrades, downgrades, and quota enforcement without processing real payments.
            </p>
          </div>
        </section>

        {/* Security Assurance & Conversion */}
        <section id="security" className="max-w-[1320px] mx-auto px-6 lg:px-10 py-16">
          <div className="bg-[#0F172A] text-white rounded-2xl p-8 lg:p-12 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-7">
              <div className="flex items-center gap-2 text-xs text-slate-300 mb-3">
                <ShieldCheck className="w-4 h-4 text-blue-400" />
                <span>Security-First Engineering</span>
              </div>
              <h2 className="font-display text-2xl lg:text-3xl font-bold tracking-tight text-balance">
                Ready to provision an isolated organization workspace?
              </h2>
              <p className="mt-3 text-sm text-slate-300 leading-relaxed max-w-[58ch]">
                Register your company in under 30 seconds, verify your email with an instant 6-digit OTP, invite team
                members with granular roles, and test real-time notifications and audit logging backed by the server.
              </p>

              <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs text-slate-200">
                {[
                  'Helmet headers, rate limiting & strict CORS',
                  'Hashed OTP & single-use invitation tokens',
                  'Cross-tenant IDOR & role escalation blocks',
                  'Automated security test suite included',
                ].map((item) => (
                  <div key={item} className="flex items-center gap-2">
                    <Check className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                    <span>{item}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="lg:col-span-5 flex flex-col sm:flex-row lg:flex-col gap-3 lg:items-end justify-center">
              <button
                type="button"
                onClick={() => onNavigate('signup')}
                className="inline-flex items-center justify-center gap-2 px-6 py-3.5 text-sm font-semibold bg-[#1D4ED8] hover:bg-[#2563EB] text-white rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer w-full sm:w-auto lg:w-64"
              >
                <span>Create Tenant Workspace</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('login')}
                className="inline-flex items-center justify-center gap-2 px-6 py-3.5 text-sm font-semibold bg-white/10 hover:bg-white/15 text-white border border-white/15 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer w-full sm:w-auto lg:w-64"
              >
                <KeyRound className="w-4 h-4" />
                <span>Sign In to Workspace</span>
              </button>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="max-w-[1320px] mx-auto px-6 lg:px-10 py-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <div className="font-display font-bold text-sm text-[#0F172A]">TenantOS</div>
          <div className="flex items-center gap-6">
            <a href="#architecture" className="hover:text-[#0F172A]">
              Architecture
            </a>
            <a href="#capabilities" className="hover:text-[#0F172A]">
              Capabilities
            </a>
            <a href="#plans" className="hover:text-[#0F172A]">
              Plans
            </a>
            <button
              type="button"
              onClick={() => onNavigate('accept-invite')}
              className="hover:text-[#0F172A] cursor-pointer"
            >
              Accept Invite
            </button>
          </div>
          <div>© {new Date().getFullYear()} TenantOS Architecture. All rights reserved.</div>
        </div>
      </footer>
    </div>
  );
}
