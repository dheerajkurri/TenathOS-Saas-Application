import type { Server as HttpServer } from 'http';
import { Server as SocketIOServer } from 'socket.io';
import type { AuditLogDoc, NotificationDoc } from '../../../../shared/types.ts';
import { db } from '../db/store.ts';
import { verifyAccessToken } from '../services/crypto.ts';

let ioInstance: SocketIOServer | null = null;
const tenantOnlineUsers = new Map<string, Set<string>>();

export function initSocketServer(httpServer: HttpServer, allowedOrigins: string[]): SocketIOServer {
  ioInstance = new SocketIOServer(httpServer, {
    path: '/socket.io',
    cors: {
      origin: (origin, callback) => {
        if (!origin) return callback(null, true);
        if (allowedOrigins.includes(origin) || origin.includes('localhost') || origin.endsWith('.run.app')) {
          return callback(null, true);
        }
        return callback(new Error('Origin not allowed by Socket.IO CORS policy'));
      },
      credentials: true,
    },
  });

  // Strict JWT authentication & tenant scoping during handshake
  ioInstance.use(async (socket, next) => {
    try {
      const token =
        (socket.handshake.auth?.token as string | undefined) ||
        (socket.handshake.headers.authorization?.replace(/^Bearer\s+/i, '') ?? '');

      if (!token) {
        return next(new Error('Authentication required for real-time connection'));
      }

      const payload = verifyAccessToken(token);
      if (!payload) {
        return next(new Error('Invalid or expired access token'));
      }

      const user = await db.findById('users', payload.sub);
      if (!user || user.status !== 'active' || !user.isVerified) {
        return next(new Error('Account is not active'));
      }

      if (user.tenantId) {
        const tenant = await db.findById('tenants', user.tenantId);
        if (
          !tenant ||
          tenant.status !== 'active' ||
          (tenant.verificationStatus && tenant.verificationStatus !== 'approved')
        ) {
          return next(new Error('Organization workspace is suspended'));
        }
      }

      socket.data.userId = user._id;
      socket.data.tenantId = user.tenantId;
      socket.data.isSuperAdmin = user.isSuperAdmin;
      socket.data.fullName = user.fullName;
      next();
    } catch {
      next(new Error('Socket authentication error'));
    }
  });

  ioInstance.on('connection', (socket) => {
    const userId = socket.data.userId as string;
    const tenantId = socket.data.tenantId as string | null;
    const isSuperAdmin = Boolean(socket.data.isSuperAdmin);

    socket.join(`user:${userId}`);

    if (tenantId) {
      socket.join(`tenant:${tenantId}`);
      if (!tenantOnlineUsers.has(tenantId)) {
        tenantOnlineUsers.set(tenantId, new Set());
      }
      tenantOnlineUsers.get(tenantId)!.add(userId);
      ioInstance?.to(`tenant:${tenantId}`).emit('presence:update', {
        tenantId,
        onlineUserIds: Array.from(tenantOnlineUsers.get(tenantId)!),
      });
    }

    if (isSuperAdmin) {
      socket.join('platform:superadmin');
    }

    socket.on('disconnect', () => {
      if (tenantId && tenantOnlineUsers.has(tenantId)) {
        tenantOnlineUsers.get(tenantId)!.delete(userId);
        ioInstance?.to(`tenant:${tenantId}`).emit('presence:update', {
          tenantId,
          onlineUserIds: Array.from(tenantOnlineUsers.get(tenantId)!),
        });
      }
    });
  });

  return ioInstance;
}

export function emitToTenant(tenantId: string, event: string, payload: unknown): void {
  if (!ioInstance || !tenantId) return;
  ioInstance.to(`tenant:${tenantId}`).emit(event, payload);
}

export function emitToUser(userId: string, event: string, payload: unknown): void {
  if (!ioInstance || !userId) return;
  ioInstance.to(`user:${userId}`).emit(event, payload);
}

export function emitToSuperAdmins(event: string, payload: unknown): void {
  if (!ioInstance) return;
  ioInstance.to('platform:superadmin').emit(event, payload);
}

export function emitAuditEvent(log: AuditLogDoc): void {
  if (log.tenantId) {
    emitToTenant(log.tenantId, 'audit:new', log);
  }
  emitToSuperAdmins('platform:audit', log);
}

export function emitNotificationEvent(notification: NotificationDoc): void {
  if (notification.userId) {
    emitToUser(notification.userId, 'notification:new', notification);
  } else if (notification.tenantId) {
    emitToTenant(notification.tenantId, 'notification:new', notification);
  } else {
    emitToSuperAdmins('notification:new', notification);
  }
}

export function getOnlineUserCount(tenantId: string): number {
  return tenantOnlineUsers.get(tenantId)?.size ?? 0;
}
