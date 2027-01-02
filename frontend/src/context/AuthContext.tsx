import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import type {
  AuthSessionResponse,
  NotificationDoc,
  PermissionKey,
  PlanDoc,
  SafeUser,
  SubscriptionDoc,
  TenantDoc,
} from '../../../shared/types.ts';
import { apiFetch, getMemoryAccessToken, setMemoryAccessToken } from '../lib/api.ts';

interface AuthContextValue {
  user: SafeUser | null;
  tenant: TenantDoc | null;
  subscription: SubscriptionDoc | null;
  plan: PlanDoc | null;
  booting: boolean;
  socketConnected: boolean;
  onlineUserIds: string[];
  unreadNotifications: number;
  liveToast: { id: string; title: string; message: string } | null;
  dismissToast: () => void;
  setSession: (session: AuthSessionResponse) => void;
  refreshSessionData: () => Promise<void>;
  logout: () => Promise<void>;
  hasPermission: (perm: PermissionKey) => boolean;
  setUnreadNotifications: React.Dispatch<React.SetStateAction<number>>;
  subscribeRealtime: (event: string, handler: (payload: any) => void) => () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<SafeUser | null>(null);
  const [tenant, setTenant] = useState<TenantDoc | null>(null);
  const [subscription, setSubscription] = useState<SubscriptionDoc | null>(null);
  const [plan, setPlan] = useState<PlanDoc | null>(null);
  const [booting, setBooting] = useState(true);
  const [socketConnected, setSocketConnected] = useState(false);
  const [onlineUserIds, setOnlineUserIds] = useState<string[]>([]);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [liveToast, setLiveToast] = useState<{ id: string; title: string; message: string } | null>(null);

  const socketRef = useRef<Socket | null>(null);
  const listenersRef = useRef<Map<string, Set<(payload: any) => void>>>(new Map());
  const seenNotifIdsRef = useRef<Set<string>>(new Set());

  const applySession = useCallback((session: AuthSessionResponse) => {
    setMemoryAccessToken(session.accessToken);
    setUser(session.user);
    setTenant(session.tenant);
    setSubscription(session.subscription);
    setPlan(session.plan);
  }, []);

  const refreshSessionData = useCallback(async () => {
    try {
      const data = await apiFetch<{
        user: SafeUser;
        tenant: TenantDoc | null;
        subscription: SubscriptionDoc | null;
        plan: PlanDoc | null;
      }>('/api/auth/me');
      setUser(data.user);
      setTenant(data.tenant);
      setSubscription(data.subscription);
      setPlan(data.plan);
    } catch {
      // ignore if signed out
    }
  }, []);

  const logout = useCallback(async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST', skipAuthRefresh: true });
    } catch {
      // continue local cleanup
    }
    if (socketRef.current) {
      socketRef.current.disconnect();
      socketRef.current = null;
    }
    setMemoryAccessToken(null);
    setUser(null);
    setTenant(null);
    setSubscription(null);
    setPlan(null);
    setSocketConnected(false);
    setOnlineUserIds([]);
    setUnreadNotifications(0);
    seenNotifIdsRef.current.clear();
  }, []);

  // Attempt silent refresh on initial load so sessions survive page reloads without localStorage
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const session = await apiFetch<AuthSessionResponse>('/api/auth/refresh', {
          method: 'POST',
          skipAuthRefresh: true,
        });
        if (active && session?.accessToken) {
          applySession(session);
        }
      } catch {
        // Not logged in — expected on landing page
      } finally {
        if (active) setBooting(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [applySession]);

  // Fetch initial unread notification count once authenticated
  useEffect(() => {
    if (!user) return;
    apiFetch<{ notifications: NotificationDoc[]; unreadCount: number }>('/api/observability/notifications')
      .then((res) => {
        setUnreadNotifications(res.unreadCount);
        res.notifications.forEach((n) => seenNotifIdsRef.current.add(n._id));
      })
      .catch(() => {});
  }, [user]);

  // Connect authenticated, tenant-scoped Socket.IO client
  useEffect(() => {
    const token = getMemoryAccessToken();
    if (!user || !token) {
      if (socketRef.current) {
        socketRef.current.disconnect();
        socketRef.current = null;
        setSocketConnected(false);
      }
      return;
    }

    const socket = io(window.location.origin, {
      path: '/socket.io',
      auth: { token },
      reconnectionAttempts: 8,
      reconnectionDelay: 1500,
    });
    socketRef.current = socket;

    socket.on('connect', () => setSocketConnected(true));
    socket.on('disconnect', () => setSocketConnected(false));

    socket.on('presence:update', (payload: { onlineUserIds: string[] }) => {
      if (Array.isArray(payload?.onlineUserIds)) {
        setOnlineUserIds(payload.onlineUserIds);
      }
    });

    socket.on('notification:new', (notif: NotificationDoc) => {
      if (!notif?._id || seenNotifIdsRef.current.has(notif._id)) return;
      seenNotifIdsRef.current.add(notif._id);
      setUnreadNotifications((c) => c + 1);
      setLiveToast({ id: notif._id, title: notif.title, message: notif.message });
      listenersRef.current.get('notification:new')?.forEach((fn) => fn(notif));
    });

    const forwardedEvents = [
      'audit:new',
      'employee:updated',
      'employee:removed',
      'invitation:updated',
      'role:updated',
      'role:deleted',
      'subscription:updated',
      'tenant:updated',
      'platform:audit',
    ];

    forwardedEvents.forEach((evt) => {
      socket.on(evt, (payload: any) => {
        if (evt === 'subscription:updated' && payload?.subscription) {
          setSubscription(payload.subscription);
          if (payload.plan) setPlan(payload.plan);
        }
        if (evt === 'tenant:updated' && payload?._id) {
          setTenant(payload);
        }
        listenersRef.current.get(evt)?.forEach((fn) => fn(payload));
      });
    });

    return () => {
      socket.disconnect();
      socketRef.current = null;
      setSocketConnected(false);
    };
  }, [user?._id]);

  // Auto-dismiss live toast after 5s
  useEffect(() => {
    if (!liveToast) return;
    const t = window.setTimeout(() => setLiveToast(null), 5000);
    return () => window.clearTimeout(t);
  }, [liveToast]);

  const subscribeRealtime = useCallback((event: string, handler: (payload: any) => void) => {
    if (!listenersRef.current.has(event)) {
      listenersRef.current.set(event, new Set());
    }
    listenersRef.current.get(event)!.add(handler);
    return () => {
      listenersRef.current.get(event)?.delete(handler);
    };
  }, []);

  const hasPermission = useCallback(
    (perm: PermissionKey) => {
      if (!user) return false;
      if (user.isSuperAdmin) return true;
      return user.permissions.includes(perm);
    },
    [user]
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        tenant,
        subscription,
        plan,
        booting,
        socketConnected,
        onlineUserIds,
        unreadNotifications,
        liveToast,
        dismissToast: () => setLiveToast(null),
        setSession: applySession,
        refreshSessionData,
        logout,
        hasPermission,
        setUnreadNotifications,
        subscribeRealtime,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
