import crypto from 'crypto';

export interface ServerlessRequest {
  method?: string;
  headers: Record<string, string | string[] | undefined>;
  body?: Record<string, unknown> | string;
}

export interface ServerlessResponse {
  status: (code: number) => ServerlessResponse;
  setHeader: (name: string, value: string) => void;
  json: (payload: unknown) => void;
}

const SESSION_COOKIE_NAME = 'trilok_admin_sess';
const TEN_YEARS_SECONDS = 10 * 365 * 24 * 60 * 60;
const EPHEMERAL_SECRET = crypto.randomBytes(32).toString('hex');

function getHeader(req: ServerlessRequest, name: string): string {
  const val = req.headers[name.toLowerCase()];
  if (Array.isArray(val)) return val[0] || '';
  return typeof val === 'string' ? val : '';
}

function getEnvPasscode(): string {
  return (process.env.ADMIN_PASSCODE || '').trim();
}

function getSessionSecret(): string {
  const explicit = (process.env.SESSION_SECRET || '').trim();
  if (explicit) return explicit;
  const passcode = getEnvPasscode();
  if (passcode) {
    return crypto.createHash('sha256').update(`trilok-sess-v1:${passcode}`).digest('hex');
  }
  return EPHEMERAL_SECRET;
}

function safeEqualHex(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function isPasscodeConfigured(): boolean {
  return getEnvPasscode().length > 0;
}

export function verifyPasscode(candidate: string): boolean {
  const normalized = candidate.trim();
  const envPasscode = getEnvPasscode();
  if (!normalized || !envPasscode) return false;
  const candidateDigest = crypto.createHash('sha256').update(normalized).digest('hex');
  const envDigest = crypto.createHash('sha256').update(envPasscode).digest('hex');
  return safeEqualHex(candidateDigest, envDigest);
}

export function signSessionToken(): string {
  const data = Buffer.from(JSON.stringify({ role: 'admin', iat: Date.now() }), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', getSessionSecret()).update(data).digest('base64url');
  return `${data}.${sig}`;
}

export function verifySessionCookie(req: ServerlessRequest): boolean {
  const cookieHeader = getHeader(req, 'cookie');
  if (!cookieHeader) return false;
  let token = '';
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    if (key === SESSION_COOKIE_NAME) {
      const raw = part.slice(idx + 1).trim();
      try {
        token = decodeURIComponent(raw);
      } catch {
        token = raw;
      }
      break;
    }
  }
  if (!token) return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [data, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', getSessionSecret()).update(data).digest('base64url');
  if (!safeEqualHex(sig, expectedSig)) return false;
  try {
    const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf8'));
    return parsed?.role === 'admin' && typeof parsed.iat === 'number';
  } catch {
    return false;
  }
}

export function setNoCacheHeaders(res: ServerlessResponse): void {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('Pragma', 'no-cache');
}

export function setAdminCookie(req: ServerlessRequest, res: ServerlessResponse, token: string): void {
  const proto = getHeader(req, 'x-forwarded-proto').split(',')[0].trim();
  const isHttps = proto === 'https' || getHeader(req, 'origin').startsWith('https://');
  const expires = new Date(Date.now() + TEN_YEARS_SECONDS * 1000).toUTCString();
  const attrs = isHttps ? 'HttpOnly; Secure; SameSite=None; Partitioned' : 'HttpOnly; SameSite=Lax';
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; Max-Age=${TEN_YEARS_SECONDS}; Expires=${expires}; ${attrs}`
  );
}

export function clearAdminCookie(req: ServerlessRequest, res: ServerlessResponse): void {
  const proto = getHeader(req, 'x-forwarded-proto').split(',')[0].trim();
  const isHttps = proto === 'https' || getHeader(req, 'origin').startsWith('https://');
  const attrs = isHttps ? 'HttpOnly; Secure; SameSite=None; Partitioned' : 'HttpOnly; SameSite=Lax';
  res.setHeader('Set-Cookie', `${SESSION_COOKIE_NAME}=; Path=/; Max-Age=0; ${attrs}`);
}

export function passesCsrfGuard(req: ServerlessRequest): boolean {
  const method = (req.method || 'GET').toUpperCase();
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) return true;
  if (getHeader(req, 'x-requested-with') === 'TrilokHeights') return true;
  const origin = getHeader(req, 'origin');
  const host = getHeader(req, 'x-forwarded-host') || getHeader(req, 'host');
  if (origin && host) {
    try {
      return new URL(origin).host === host;
    } catch {
      return false;
    }
  }
  return false;
}

export function parseJsonBody(req: ServerlessRequest): Record<string, unknown> {
  if (!req.body) return {};
  if (typeof req.body === 'object') return req.body;
  try {
    const parsed = JSON.parse(req.body);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}
