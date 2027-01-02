import { useCallback, useEffect, useState } from 'react';
import { Check, Info } from 'lucide-react';
import type { BillingCycle, PlanCode, PlanDoc, SubscriptionDoc } from '../../../../shared/types.ts';
import { useAuth } from '../../context/AuthContext.tsx';
import { apiFetch } from '../../lib/api.ts';

interface BillingPayload {
  subscription: SubscriptionDoc;
  plan: PlanDoc;
  plans: PlanDoc[];
  usage: {
    usersUsed: number;
    usersLimit: number;
    workspacesUsed: number;
    workspacesLimit: number;
    customRolesUsed: number;
    customRolesLimit: number;
  };
}

export function SubscriptionPanel() {
  const { hasPermission, refreshSessionData } = useAuth();
  const [data, setData] = useState<BillingPayload | null>(null);
  const [cycle, setCycle] = useState<BillingCycle>('monthly');
  const [loading, setLoading] = useState(true);
  const [updatingCode, setUpdatingCode] = useState<PlanCode | null>(null);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  const canManage = hasPermission('subscription:manage');

  const loadBilling = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch<BillingPayload>('/api/billing/subscription');
      setData(res);
      setCycle(res.subscription?.billingCycle || 'monthly');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load subscription details.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadBilling();
  }, [loadBilling]);

  const handleChangePlan = async (planCode: PlanCode) => {
    setError('');
    setFeedback('');
    setUpdatingCode(planCode);
    try {
      const res = await apiFetch<{ message: string }>('/api/billing/subscription/change', {
        method: 'POST',
        body: { planCode, billingCycle: cycle },
      });
      setFeedback(res.message);
      await loadBilling();
      await refreshSessionData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Subscription change failed.');
    } finally {
      setUpdatingCode(null);
    }
  };

  if (loading || !data) {
    return <div className="h-80 bg-white border border-slate-200 rounded-xl animate-pulse" />;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#0F172A]">Subscription & Quotas</h1>
          <p className="mt-1 text-xs text-slate-500">
            Manage plan tiers, seat limits, workspace quotas, and billing audit history.
          </p>
        </div>

        <div className="inline-flex items-center p-1 bg-slate-100 rounded-lg self-start">
          <button
            type="button"
            onClick={() => setCycle('monthly')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
              cycle === 'monthly' ? 'bg-white text-[#0F172A] shadow-xs' : 'text-slate-600'
            }`}
          >
            Monthly
          </button>
          <button
            type="button"
            onClick={() => setCycle('annual')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
              cycle === 'annual' ? 'bg-white text-[#0F172A] shadow-xs' : 'text-slate-600'
            }`}
          >
            Annual (20% off)
          </button>
        </div>
      </div>

      {/* Explicit Mock Billing Transparency Notice */}
      <div className="p-4 rounded-xl bg-white border border-slate-200 flex items-start gap-3 text-xs text-slate-600">
        <Info className="w-4 h-4 text-[#1D4ED8] shrink-0 mt-0.5" />
        <div>
          <span className="font-semibold text-[#0F172A]">Development Mock Billing Provider Active:</span> Plan
          upgrades and downgrades update live MongoDB/store limits and generate mock transaction receipts. No real
          credit card or payment gateway transactions are processed.
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">{error}</div>
      )}
      {feedback && (
        <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
          {feedback}
        </div>
      )}

      {/* Current Subscription Summary Strip */}
      <div className="grid grid-cols-1 md:grid-cols-4 bg-white border border-slate-200 rounded-xl divide-y md:divide-y-0 md:divide-x divide-slate-200">
        <div className="p-5">
          <div className="text-xs text-slate-500">Current Plan</div>
          <div className="mt-1 font-display text-xl font-bold text-[#0F172A]">{data.plan.name}</div>
          <div className="mt-1 text-xs text-emerald-700 font-medium capitalize">{data.subscription.status}</div>
        </div>
        <div className="p-5">
          <div className="text-xs text-slate-500">Seats Used</div>
          <div className="mt-1 font-mono text-xl font-semibold text-[#0F172A] tabular-nums">
            {data.usage.usersUsed} / {data.usage.usersLimit}
          </div>
          <div className="mt-1 text-xs text-slate-500">Active & pending seats</div>
        </div>
        <div className="p-5">
          <div className="text-xs text-slate-500">Workspaces</div>
          <div className="mt-1 font-mono text-xl font-semibold text-[#0F172A] tabular-nums">
            {data.usage.workspacesUsed} / {data.usage.workspacesLimit}
          </div>
          <div className="mt-1 text-xs text-slate-500">Isolated environments</div>
        </div>
        <div className="p-5">
          <div className="text-xs text-slate-500">Renewal / Expiry</div>
          <div className="mt-1 font-mono text-sm font-semibold text-[#0F172A] tabular-nums">
            {new Date(data.subscription.expiresAt).toLocaleDateString()}
          </div>
          <div className="mt-1 text-xs text-slate-500 capitalize">{data.subscription.billingCycle} cycle</div>
        </div>
      </div>

      {/* Plans Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
        {data.plans.map((p) => {
          const isCurrent = p.code === data.subscription.planCode && cycle === data.subscription.billingCycle;
          const price = cycle === 'annual' ? p.annualPrice : p.monthlyPrice;
          return (
            <div
              key={p.code}
              className={`rounded-xl p-6 border flex flex-col justify-between bg-white ${
                p.code === data.subscription.planCode ? 'border-[#1D4ED8]' : 'border-slate-200'
              }`}
            >
              <div>
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-lg font-bold text-[#0F172A]">{p.name}</h3>
                  {p.code === data.subscription.planCode && (
                    <span className="text-[11px] font-semibold text-[#1D4ED8]">Active</span>
                  )}
                </div>
                <p className="mt-1 text-xs text-slate-500">{p.audience}</p>
                <div className="mt-4 font-mono tabular-nums">
                  <span className="text-2xl font-bold text-[#0F172A]">${price}</span>
                  <span className="text-xs text-slate-500"> / mo</span>
                </div>

                <ul className="mt-5 pt-4 border-t border-slate-100 space-y-2 text-xs text-slate-600">
                  <li className="flex items-center gap-2 tabular-nums">
                    <Check className="w-3.5 h-3.5 text-[#1D4ED8] shrink-0" />
                    <span>Up to {p.limits.maxUsers} users</span>
                  </li>
                  <li className="flex items-center gap-2 tabular-nums">
                    <Check className="w-3.5 h-3.5 text-[#1D4ED8] shrink-0" />
                    <span>Up to {p.limits.maxWorkspaces} workspaces</span>
                  </li>
                  <li className="flex items-center gap-2 tabular-nums">
                    <Check className="w-3.5 h-3.5 text-[#1D4ED8] shrink-0" />
                    <span>
                      {p.limits.maxCustomRoles === 0
                        ? 'System roles only'
                        : `Up to ${p.limits.maxCustomRoles} custom roles`}
                    </span>
                  </li>
                  <li className="flex items-center gap-2 tabular-nums">
                    <Check className="w-3.5 h-3.5 text-[#1D4ED8] shrink-0" />
                    <span>{p.limits.auditRetentionDays}-day audit retention</span>
                  </li>
                </ul>
              </div>

              <button
                type="button"
                disabled={!canManage || isCurrent || updatingCode !== null}
                onClick={() => handleChangePlan(p.code)}
                className={`mt-6 w-full py-2 px-3 text-xs font-semibold rounded-lg transition-colors cursor-pointer disabled:opacity-50 ${
                  isCurrent
                    ? 'bg-slate-100 text-slate-500 cursor-default'
                    : 'bg-[#1D4ED8] hover:bg-[#1E40AF] text-white'
                }`}
              >
                {updatingCode === p.code
                  ? 'Updating...'
                  : isCurrent
                    ? 'Current Plan'
                    : !canManage
                      ? 'Owner Access Only'
                      : `Switch to ${p.name}`}
              </button>
            </div>
          );
        })}
      </div>

      {/* Subscription History Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h2 className="font-display text-base font-semibold text-[#0F172A]">Subscription Change History</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
                <th className="py-3 px-4">Timestamp</th>
                <th className="py-3 px-4">Transition</th>
                <th className="py-3 px-4">Cycle</th>
                <th className="py-3 px-4 text-right">Mock Amount</th>
                <th className="py-3 px-4">Reference ID</th>
                <th className="py-3 px-4">Initiated By</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {data.subscription.history.map((entry, idx) => (
                <tr key={`${entry.mockTransactionId}-${idx}`}>
                  <td className="py-3 px-4 font-mono text-[11px] text-slate-500 tabular-nums">
                    {new Date(entry.changedAt).toLocaleString()}
                  </td>
                  <td className="py-3 px-4 font-medium text-[#0F172A] capitalize">
                    {entry.fromPlan ? `${entry.fromPlan} → ${entry.toPlan}` : `Provisioned (${entry.toPlan})`}
                  </td>
                  <td className="py-3 px-4 capitalize text-slate-600">{entry.billingCycle}</td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-[#0F172A]">
                    ${entry.amount}
                  </td>
                  <td className="py-3 px-4 font-mono text-[11px] text-slate-500">{entry.mockTransactionId}</td>
                  <td className="py-3 px-4 text-slate-600">{entry.changedBy}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
