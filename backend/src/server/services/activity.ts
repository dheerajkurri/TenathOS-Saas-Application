import type { AuditLogDoc, NotificationDoc } from '../../../../shared/types.ts';
import { db } from '../db/store.ts';
import { emitAuditEvent, emitNotificationEvent } from '../realtime/socket.ts';

const SENSITIVE_KEY_PATTERN = /(password|secret|token|otp|hash|authorization|cookie)/i;

function sanitizeMetadata(
  input?: Record<string, unknown>
): Record<string, string | number | boolean | null> {
  if (!input) return {};
  const clean: Record<string, string | number | boolean | null> = {};
  for (const [key, val] of Object.entries(input)) {
    if (SENSITIVE_KEY_PATTERN.test(key)) continue;
    if (val === null || typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean') {
      clean[key] = val;
    } else if (Array.isArray(val)) {
      clean[key] = val.map((v) => String(v)).join(', ');
    } else if (val !== undefined) {
      clean[key] = String(val);
    }
  }
  return clean;
}

export async function recordAuditLog(params: {
  tenantId: string | null;
  userId: string;
  userEmail: string;
  userName: string;
  action: string;
  targetResource: string;
  targetId?: string | null;
  ipAddress?: string;
  metadata?: Record<string, unknown>;
}): Promise<AuditLogDoc> {
  const log = await db.insertOne('auditLogs', {
    tenantId: params.tenantId,
    userId: params.userId,
    userEmail: params.userEmail,
    userName: params.userName,
    action: params.action,
    targetResource: params.targetResource,
    targetId: params.targetId ?? null,
    ipAddress: params.ipAddress || '0.0.0.0',
    metadata: sanitizeMetadata(params.metadata),
    createdAt: new Date().toISOString(),
  });

  emitAuditEvent(log);
  return log;
}

export async function createNotification(params: {
  tenantId: string | null;
  userId?: string | null;
  type: NotificationDoc['type'];
  title: string;
  message: string;
  linkView?: string | null;
}): Promise<NotificationDoc> {
  const doc = await db.insertOne('notifications', {
    tenantId: params.tenantId,
    userId: params.userId ?? null,
    type: params.type,
    title: params.title,
    message: params.message,
    isRead: false,
    readAt: null,
    linkView: params.linkView ?? null,
    createdAt: new Date().toISOString(),
  });

  emitNotificationEvent(doc);
  return doc;
}
