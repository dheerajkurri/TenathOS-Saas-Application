let memoryAccessToken: string | null = null;
let refreshPromise: Promise<string | null> | null = null;

export function setMemoryAccessToken(token: string | null): void {
  memoryAccessToken = token;
}

export function getMemoryAccessToken(): string | null {
  return memoryAccessToken;
}

export class ApiError extends Error {
  status: number;
  code?: string;
  data?: any;

  constructor(message: string, status: number, code?: string, data?: any) {
    super(message);
    this.status = status;
    this.code = code;
    this.data = data;
  }
}

async function attemptSilentRefresh(): Promise<string | null> {
  if (!refreshPromise) {
    refreshPromise = (async () => {
      try {
        const res = await fetch('/api/auth/refresh', {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'TenantOS-Client',
          },
        });
        if (!res.ok) {
          memoryAccessToken = null;
          return null;
        }
        const data = await res.json();
        memoryAccessToken = data.accessToken || null;
        return memoryAccessToken;
      } catch {
        memoryAccessToken = null;
        return null;
      } finally {
        refreshPromise = null;
      }
    })();
  }
  return refreshPromise;
}

export async function apiFetch<T = any>(
  path: string,
  options: {
    method?: string;
    body?: unknown;
    skipAuthRefresh?: boolean;
    headers?: Record<string, string>;
  } = {}
): Promise<T> {
  const method = options.method || 'GET';
  const buildHeaders = (token: string | null): Record<string, string> => {
    const h: Record<string, string> = {
      'X-Requested-With': 'TenantOS-Client',
      ...(options.headers || {}),
    };
    if (options.body !== undefined) {
      h['Content-Type'] = 'application/json';
    }
    if (token) {
      h['Authorization'] = `Bearer ${token}`;
    }
    return h;
  };

  let res = await fetch(path, {
    method,
    credentials: 'include',
    headers: buildHeaders(memoryAccessToken),
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  // Transparently refresh access token once on 401 for protected calls
  if (res.status === 401 && !options.skipAuthRefresh && !path.startsWith('/api/auth/login') && !path.startsWith('/api/auth/refresh')) {
    const refreshed = await attemptSilentRefresh();
    if (refreshed) {
      res = await fetch(path, {
        method,
        credentials: 'include',
        headers: buildHeaders(refreshed),
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      });
    }
  }

  const text = await res.text();
  let json: any = {};
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    json = { error: text || 'Unexpected response format' };
  }

  if (!res.ok) {
    throw new ApiError(json.error || `Request failed (${res.status})`, res.status, json.code, json);
  }

  return json as T;
}
