import { useCallback, useEffect, useState } from 'react';
import { CheckCheck, Search } from 'lucide-react';
import type { AuditLogDoc, NotificationDoc } from '../../../../shared/types.ts';
import { useAuth } from '../../context/AuthContext.tsx';
import { apiFetch } from '../../lib/api.ts';

export function AuditLogsPanel() {
  const { subscribeRealtime } = useAuth();
  const [logs, setLogs] = useState<AuditLogDoc[]>([]);
  const [availableActions, setAvailableActions] = useState<string[]>([]);
  const [search, setSearch] = useState('');
  const [action, setAction] = useState('all');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadLogs = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({
        search,
        action,
        page: String(page),
        limit: '15',
      });
      const res = await apiFetch<{
        logs: AuditLogDoc[];
        availableActions: string[];
        pagination: { total: number; totalPages: number };
      }>(`/api/observability/audit-logs?${params.toString()}`);
      setLogs(res.logs);
      setAvailableActions(res.availableActions);
      setTotal(res.pagination.total);
      setTotalPages(res.pagination.totalPages);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load audit logs.');
    } finally {
      setLoading(false);
    }
  }, [search, action, page]);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  useEffect(() => {
    return subscribeRealtime('audit:new', (log: AuditLogDoc) => {
      if (page === 1 && !search && action === 'all') {
        setLogs((prev) => (prev.some((l) => l._id === log._id) ? prev : [log, ...prev].slice(0, 15)));
        setTotal((t) => t + 1);
      }
    });
  }, [subscribeRealtime, page, search, action]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#0F172A]">Activity & Audit Logs</h1>
          <p className="mt-1 text-xs text-slate-500">
            Immutable, sanitized record of security and administrative events ({total} total events).
          </p>
        </div>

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
              placeholder="Search actor, action, resource..."
              className="pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg w-56 focus:outline-none focus:border-[#1D4ED8]"
            />
          </div>

          <select
            value={action}
            onChange={(e) => {
              setAction(e.target.value);
              setPage(1);
            }}
            className="px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none"
          >
            <option value="all">All actions</option>
            {availableActions.map((act) => (
              <option key={act} value={act}>
                {act}
              </option>
            ))}
          </select>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">{error}</div>
      )}

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
                <th className="py-3 px-4">Timestamp</th>
                <th className="py-3 px-4">Action</th>
                <th className="py-3 px-4">Actor</th>
                <th className="py-3 px-4">Target</th>
                <th className="py-3 px-4">Metadata</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {loading ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-slate-400">
                    Loading audit trail...
                  </td>
                </tr>
              ) : logs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-slate-500">
                    No audit entries match your filters.
                  </td>
                </tr>
              ) : (
                logs.map((log) => {
                  const metaEntries = Object.entries(log.metadata || {});
                  return (
                    <tr key={log._id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-mono text-[11px] text-slate-500 whitespace-nowrap tabular-nums">
                        {new Date(log.createdAt).toLocaleString()}
                      </td>
                      <td className="py-3 px-4 font-mono text-[11px] font-medium text-[#1D4ED8] whitespace-nowrap">
                        {log.action}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-[#0F172A]">{log.userName}</div>
                        <div className="text-slate-500">{log.userEmail}</div>
                      </td>
                      <td className="py-3 px-4 text-slate-600 font-mono text-[11px]">
                        {log.targetResource}
                        {log.targetId ? ` / ${log.targetId.slice(0, 8)}` : ''}
                      </td>
                      <td className="py-3 px-4 text-[11px] text-slate-600 max-w-xs truncate">
                        {metaEntries.length > 0
                          ? metaEntries.map(([k, v]) => `${k}: ${String(v)}`).join(' · ')
                          : '—'}
                      </td>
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
    </div>
  );
}

export function NotificationsPanel({ onNavigateView }: { onNavigateView: (view: string) => void }) {
  const { setUnreadNotifications, subscribeRealtime } = useAuth();
  const [items, setItems] = useState<NotificationDoc[]>([]);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [loading, setLoading] = useState(true);

  const loadNotifications = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ notifications: NotificationDoc[]; unreadCount: number }>(
        `/api/observability/notifications?unreadOnly=${unreadOnly}`
      );
      setItems(res.notifications);
      setUnreadNotifications(res.unreadCount);
    } finally {
      setLoading(false);
    }
  }, [unreadOnly, setUnreadNotifications]);

  useEffect(() => {
    loadNotifications();
  }, [loadNotifications]);

  useEffect(() => {
    return subscribeRealtime('notification:new', (notif: NotificationDoc) => {
      setItems((prev) => (prev.some((n) => n._id === notif._id) ? prev : [notif, ...prev]));
    });
  }, [subscribeRealtime]);

  const markRead = async (id: string) => {
    await apiFetch(`/api/observability/notifications/${id}/read`, { method: 'PATCH' });
    setItems((prev) => prev.map((n) => (n._id === id ? { ...n, isRead: true } : n)));
    setUnreadNotifications((c) => Math.max(0, c - 1));
  };

  const markAllRead = async () => {
    await apiFetch('/api/observability/notifications/mark-all-read', { method: 'POST' });
    setItems((prev) => prev.map((n) => ({ ...n, isRead: true })));
    setUnreadNotifications(0);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#0F172A]">Notifications</h1>
          <p className="mt-1 text-xs text-slate-500">
            Real-time security, invitation, role, and subscription alerts delivered over Socket.IO.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="inline-flex items-center p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setUnreadOnly(false)}
              className={`px-3 py-1 text-xs font-medium rounded-md cursor-pointer ${
                !unreadOnly ? 'bg-white text-[#0F172A] shadow-xs' : 'text-slate-600'
              }`}
            >
              All
            </button>
            <button
              type="button"
              onClick={() => setUnreadOnly(true)}
              className={`px-3 py-1 text-xs font-medium rounded-md cursor-pointer ${
                unreadOnly ? 'bg-white text-[#0F172A] shadow-xs' : 'text-slate-600'
              }`}
            >
              Unread
            </button>
          </div>

          <button
            type="button"
            onClick={markAllRead}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer whitespace-nowrap"
          >
            <CheckCheck className="w-3.5 h-3.5" />
            <span>Mark all read</span>
          </button>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
        {loading ? (
          <div className="p-8 text-center text-xs text-slate-400">Loading notifications...</div>
        ) : items.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            {unreadOnly ? 'No unread notifications.' : 'No notifications yet.'}
          </div>
        ) : (
          items.map((n) => (
            <div
              key={n._id}
              className={`p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                n.isRead ? 'bg-white' : 'bg-[#F8FAFF]'
              }`}
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-xs">
                  <span className="font-semibold text-[#0F172A]">{n.title}</span>
                  <span aria-hidden="true" className="text-slate-300">
                    ·
                  </span>
                  <span className="capitalize text-slate-500">{n.type}</span>
                  {!n.isRead && (
                    <>
                      <span aria-hidden="true" className="text-slate-300">
                        ·
                      </span>
                      <span className="font-medium text-[#1D4ED8]">Unread</span>
                    </>
                  )}
                </div>
                <p className="mt-1 text-xs text-slate-600">{n.message}</p>
                <div className="mt-1.5 font-mono text-[11px] text-slate-400 tabular-nums">
                  {new Date(n.createdAt).toLocaleString()}
                </div>
              </div>

              <div className="flex items-center gap-3 shrink-0">
                {n.linkView && (
                  <button
                    type="button"
                    onClick={() => onNavigateView(n.linkView!)}
                    className="text-xs font-medium text-[#1D4ED8] hover:underline cursor-pointer"
                  >
                    Open
                  </button>
                )}
                {!n.isRead && (
                  <button
                    type="button"
                    onClick={() => markRead(n._id)}
                    className="px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-100 rounded-md cursor-pointer"
                  >
                    Mark read
                  </button>
                )}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
