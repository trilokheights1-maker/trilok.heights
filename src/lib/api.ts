export interface AdminAuthStatus {
  authenticated: boolean;
  needsSetup: boolean;
  fcmConfigured: boolean;
}

const DEFAULT_HEADERS = {
  'Content-Type': 'application/json',
  'X-Requested-With': 'TrilokHeights',
};

export async function fetchAdminAuthStatus(): Promise<AdminAuthStatus> {
  const res = await fetch('/api/admin/auth/status', {
    credentials: 'include',
    headers: { 'X-Requested-With': 'TrilokHeights' },
  });
  if (!res.ok) {
    return { authenticated: false, needsSetup: false, fcmConfigured: false };
  }
  return res.json();
}

export async function setupAdminPasscode(
  passcode: string
): Promise<{ ok: boolean; error?: string }> {
  const res = await fetch('/api/admin/auth/setup', {
    method: 'POST',
    credentials: 'include',
    headers: DEFAULT_HEADERS,
    body: JSON.stringify({ passcode }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    return { ok: false, error: data.error || 'Could not save passcode.' };
  }
  return { ok: true };
}

export async function loginAdminPasscode(
  passcode: string
): Promise<{ ok: boolean; error?: string; needsSetup?: boolean }> {
  const attempt = async () =>
    fetch('/api/admin/auth/login', {
      method: 'POST',
      credentials: 'include',
      headers: DEFAULT_HEADERS,
      body: JSON.stringify({ passcode: passcode.trim() }),
    });

  try {
    let res = await attempt();
    if (res.status === 502 || res.status === 503 || res.status === 504) {
      await new Promise((r) => setTimeout(r, 600));
      res = await attempt();
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const fallback =
        res.status === 401
          ? 'Incorrect admin password.'
          : `Login server error (${res.status}). Please refresh and try again.`;
      return {
        ok: false,
        error: data.error || fallback,
        needsSetup: Boolean(data.needsSetup),
      };
    }
    return { ok: true };
  } catch {
    return {
      ok: false,
      error: 'Connection error. Please check your internet and try again.',
    };
  }
}

export async function logoutAdminSession(): Promise<void> {
  await fetch('/api/admin/auth/logout', {
    method: 'POST',
    credentials: 'include',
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
