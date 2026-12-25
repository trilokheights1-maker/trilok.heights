export interface AdminAuthStatus {
  authenticated: boolean;
  needsSetup: boolean;
  fcmConfigured: boolean;
  serverReachable: boolean;
  statusCode?: number;
}

const DEFAULT_HEADERS = {
  'Content-Type': 'application/json',
  'X-Requested-With': 'TrilokHeights',
};

export async function fetchAdminAuthStatus(): Promise<AdminAuthStatus> {
  try {
    const res = await fetch('/api/admin/auth/status', {
      credentials: 'include',
      cache: 'no-store',
      headers: { 'X-Requested-With': 'TrilokHeights' },
    });
    const contentType = res.headers.get('content-type') || '';
    if (!res.ok || !contentType.includes('application/json')) {
      return {
        authenticated: false,
        needsSetup: false,
        fcmConfigured: false,
        serverReachable: false,
        statusCode: res.status,
      };
    }
    const data = await res.json();
    return {
      authenticated: Boolean(data.authenticated),
      needsSetup: Boolean(data.needsSetup),
      fcmConfigured: Boolean(data.fcmConfigured),
      serverReachable: true,
    };
  } catch {
    return {
      authenticated: false,
      needsSetup: false,
      fcmConfigured: false,
      serverReachable: false,
    };
  }
}

export async function setupAdminPasscode(
  passcode: string
): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch('/api/admin/auth/setup', {
      method: 'POST',
      credentials: 'include',
      cache: 'no-store',
      headers: DEFAULT_HEADERS,
      body: JSON.stringify({ passcode }),
    });
    const contentType = res.headers.get('content-type') || '';
    const data = contentType.includes('application/json')
      ? await res.json().catch(() => ({}))
      : {};
    if (!res.ok || !contentType.includes('application/json')) {
      return {
        ok: false,
        error:
          data.error ||
          `Could not reach the login server (${res.status}). Please refresh or sign in with Google below.`,
      };
    }
    return { ok: true };
  } catch {
    return {
      ok: false,
      error: 'Connection error. Please refresh or sign in with Google below.',
    };
  }
}

export async function loginAdminPasscode(
  passcode: string
): Promise<{ ok: boolean; error?: string; needsSetup?: boolean; serverUnreachable?: boolean }> {
  const attempt = async () =>
    fetch('/api/admin/auth/login', {
      method: 'POST',
      credentials: 'include',
      cache: 'no-store',
      headers: DEFAULT_HEADERS,
      body: JSON.stringify({ passcode: passcode.trim() }),
    });

  try {
    let res = await attempt();
    if (res.status === 502 || res.status === 503 || res.status === 504) {
      await new Promise((r) => setTimeout(r, 600));
      res = await attempt();
    }
    const contentType = res.headers.get('content-type') || '';
    const isJson = contentType.includes('application/json');
    const data = isJson ? await res.json().catch(() => ({})) : {};

    if (!res.ok) {
      if (res.status === 401) {
        return {
          ok: false,
          error: data.error || 'Incorrect admin password.',
          needsSetup: Boolean(data.needsSetup),
        };
      }
      return {
        ok: false,
        error:
          data.error ||
          `Login server error (${res.status}). Please refresh or sign in with your owner Google account below.`,
        needsSetup: Boolean(data.needsSetup),
        serverUnreachable: true,
      };
    }

    if (!isJson || data.authenticated !== true) {
      return {
        ok: false,
        error: 'Login response was blocked by a browser redirect. Please refresh or sign in with your owner Google account below.',
        serverUnreachable: true,
      };
    }

    return { ok: true };
  } catch {
    return {
      ok: false,
      error: 'Connection error. Please check your internet or sign in with your owner Google account below.',
      serverUnreachable: true,
    };
  }
}

export async function logoutAdminSession(): Promise<void> {
  await fetch('/api/admin/auth/logout', {
    method: 'POST',
    credentials: 'include',
    cache: 'no-store',
    headers: DEFAULT_HEADERS,
  }).catch(() => {});
}

export async function dispatchBookingPushNotification(payload: {
  bookingCode: string;
  fullName: string;
  checkIn: string;
  checkOut: string;
}): Promise<void> {
  await fetch('/api/notifications/notify-booking', {
    method: 'POST',
    credentials: 'include',
    headers: DEFAULT_HEADERS,
    body: JSON.stringify(payload),
  }).catch(() => {});
}
