import { Router } from 'express';
import { db } from '../db/store.ts';
import {
  type AuthenticatedRequest,
  requireAuth,
  requirePermission,
  requireTenant,
} from '../middleware/security.ts';

const router = Router();

// GET /api/observability/audit-logs — Searchable, filterable, paginated, strictly tenant-scoped
router.get('/audit-logs', requireAuth, requireTenant, requirePermission('audit:read'), async (req: AuthenticatedRequest, res) => {
  const search = String(req.query.search || '').trim().toLowerCase();
  const action = String(req.query.action || 'all').trim();
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 15));

  let logs = await db.find(
    'auditLogs',
    { tenantId: req.tenantId! },
    { sort: { field: 'createdAt', order: 'desc' } }
  );

  if (search) {
    logs = logs.filter(
      (l) =>
        l.action.toLowerCase().includes(search) ||
        l.userEmail.toLowerCase().includes(search) ||
        l.userName.toLowerCase().includes(search) ||
        l.targetResource.toLowerCase().includes(search)
    );
  }
  if (action !== 'all') {
    logs = logs.filter((l) => l.action === action);
  }

  const total = logs.length;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const paginated = logs.slice((page - 1) * limit, page * limit);
  const availableActions = Array.from(new Set(logs.map((l) => l.action))).sort();

  res.json({
    logs: paginated,
    availableActions,
    pagination: { page, limit, total, totalPages },
  });
});

// GET /api/observability/notifications — User & tenant broadcast notifications
router.get('/notifications', requireAuth, requirePermission('notifications:read'), async (req: AuthenticatedRequest, res) => {
  const unreadOnly = req.query.unreadOnly === 'true';

  const all = req.tenantId
    ? await db.find('notifications', { tenantId: req.tenantId }, { sort: { field: 'createdAt', order: 'desc' }, limit: 100 })
    : await db.find('notifications', { tenantId: null }, { sort: { field: 'createdAt', order: 'desc' }, limit: 100 });

  let mine = all.filter((n) => n.userId === null || n.userId === req.user!._id);
  const unreadCount = mine.filter((n) => !n.isRead).length;

  if (unreadOnly) {
    mine = mine.filter((n) => !n.isRead);
  }

  res.json({ notifications: mine, unreadCount });
});

// PATCH /api/observability/notifications/:id/read
router.patch('/notifications/:id/read', requireAuth, requirePermission('notifications:read'), async (req: AuthenticatedRequest, res) => {
  const notif = await db.findById('notifications', String(req.params.id));
  if (!notif) {
    res.status(404).json({ error: 'Notification not found.' });
    return;
  }
  // Strict tenant + user ownership check
  if (notif.tenantId !== req.tenantId) {
    res.status(404).json({ error: 'Notification not found.' });
    return;
  }
  if (notif.userId !== null && notif.userId !== req.user!._id) {
    res.status(404).json({ error: 'Notification not found.' });
    return;
  }

  const updated = await db.updateById('notifications', notif._id, {
    isRead: true,
    readAt: new Date().toISOString(),
  });
  res.json({ notification: updated });
});

// POST /api/observability/notifications/mark-all-read
router.post('/notifications/mark-all-read', requireAuth, requirePermission('notifications:read'), async (req: AuthenticatedRequest, res) => {
  const all = await db.find('notifications', { tenantId: req.tenantId ?? null });
  const nowIso = new Date().toISOString();
  let updatedCount = 0;

  for (const n of all) {
    if (!n.isRead && (n.userId === null || n.userId === req.user!._id)) {
      await db.updateById('notifications', n._id, { isRead: true, readAt: nowIso });
      updatedCount++;
    }
  }

  res.json({ updatedCount });
});

export default router;
