import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';
import { fileURLToPath } from 'url';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

// Trust reverse proxy headers inside AI Studio / Cloud Run
app.set('trust proxy', 1);
app.use(express.json({ limit: '64kb' }));
app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
  if (req.path.startsWith('/api/') && err) {
    res.status(400).json({ error: 'Invalid request body. Please refresh and try again.' });
    return;
  }
  next(err);
});

// Session signing secret (prefers SESSION_SECRET, else derived from ADMIN_PASSCODE so logins survive restarts)
const EPHEMERAL_SESSION_SECRET = crypto.randomBytes(32).toString('hex');
function getSessionSecret(): string {
  const explicit = (process.env.SESSION_SECRET || '').trim();
  if (explicit) return explicit;
  const envPasscode = (process.env.ADMIN_PASSCODE || '').trim();
  if (envPasscode) {
    return crypto.createHash('sha256').update(`trilok-sess-v1:${envPasscode}`).digest('hex');
  }
  return EPHEMERAL_SESSION_SECRET;
}
const SESSION_COOKIE_NAME = 'trilok_admin_sess';
const TEN_YEARS_SECONDS = 10 * 365 * 24 * 60 * 60;

// In-memory store for first-run claimed admin hash (only used when ADMIN_PASSCODE env is unset)
const AUTH_STATE_FILE = path.resolve(__dirname, '.trilok_admin_hash.json');
interface StoredHash {
  salt: string;
  hash: string;
  createdAt: string;
}

function loadClaimedHash(): StoredHash | null {
  try {
    if (fs.existsSync(AUTH_STATE_FILE)) {
      const raw = JSON.parse(fs.readFileSync(AUTH_STATE_FILE, 'utf8'));
      if (raw && typeof raw.salt === 'string' && typeof raw.hash === 'string') {
        return raw;
      }
    }
  } catch {
    // Ignore corrupt state
  }
  return null;
}

function saveClaimedHash(record: StoredHash): void {
  fs.writeFileSync(AUTH_STATE_FILE, JSON.stringify(record), { mode: 0o600 });
}

function hashPasscode(passcode: string, salt?: string): { salt: string; hash: string } {
  const actualSalt = salt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(passcode, actualSalt, 64).toString('hex');
  return { salt: actualSalt, hash: derived };
}

function safeEqualHex(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function verifyPasscode(candidate: string): boolean {
  const normalizedCandidate = candidate.trim();
  if (!normalizedCandidate) return false;
  const envPasscode = (process.env.ADMIN_PASSCODE || '').trim();
  if (envPasscode.length > 0) {
    const candidateDigest = crypto.createHash('sha256').update(normalizedCandidate).digest('hex');
    const envDigest = crypto.createHash('sha256').update(envPasscode).digest('hex');
    return safeEqualHex(candidateDigest, envDigest);
  }
  const claimed = loadClaimedHash();
  if (!claimed) return false;
  const computed = hashPasscode(normalizedCandidate, claimed.salt).hash;
  return safeEqualHex(computed, claimed.hash);
}

function signSessionToken(payload: { role: 'admin'; iat: number }): string {
  const data = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', getSessionSecret()).update(data).digest('base64url');
  return `${data}.${sig}`;
}

function verifySessionToken(token: string | undefined): boolean {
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

function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

function isHttpsRequest(req: Request): boolean {
  const forwardedProto = req.get('X-Forwarded-Proto') || '';
  return req.secure || forwardedProto.split(',')[0].trim() === 'https';
}

function setAdminCookie(req: Request, res: Response, token: string): void {
  const expires = new Date(Date.now() + TEN_YEARS_SECONDS * 1000).toUTCString();
  const attrs = isHttpsRequest(req)
    ? 'HttpOnly; Secure; SameSite=None; Partitioned'
    : 'HttpOnly; SameSite=Lax';
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; Max-Age=${TEN_YEARS_SECONDS}; Expires=${expires}; ${attrs}`
  );
}

function clearAdminCookie(req: Request, res: Response): void {
  const attrs = isHttpsRequest(req)
    ? 'HttpOnly; Secure; SameSite=None; Partitioned'
    : 'HttpOnly; SameSite=Lax';
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=; Path=/; Max-Age=0; ${attrs}`
  );
}

function csrfGuard(req: Request, res: Response, next: NextFunction): void {
  const method = req.method.toUpperCase();
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
    const xRequested = req.get('X-Requested-With');
    const origin = req.get('Origin');
    const host = req.get('X-Forwarded-Host') || req.get('Host');
    let originMatches = false;
    if (origin && host) {
      try {
        originMatches = new URL(origin).host === host;
      } catch {
        originMatches = false;
      }
    }
    if (!originMatches && xRequested !== 'TrilokHeights') {
      res.status(403).json({ error: 'Cross-origin request rejected.' });
      return;
    }
  }
  next();
}

// Simple rate limiter for admin login attempts
const loginAttempts = new Map<string, { count: number; resetAt: number }>();
function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = loginAttempts.get(ip);
  if (!entry || now > entry.resetAt) {
    loginAttempts.set(ip, { count: 1, resetAt: now + 15 * 60 * 1000 });
    return true;
  }
  if (entry.count >= 20) return false;
  entry.count += 1;
  return true;
}

// ---------------------------------------------------------
// Admin Auth Routes
// ---------------------------------------------------------
app.use('/api/admin', (_req: Request, res: Response, next: NextFunction) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('Pragma', 'no-cache');
  next();
});

app.get('/api/admin/auth/status', (req: Request, res: Response) => {
  const envConfigured = (process.env.ADMIN_PASSCODE || '').trim().length > 0;
  const claimed = loadClaimedHash() !== null;
  const cookies = parseCookies(req.headers.cookie);
  const authenticated = verifySessionToken(cookies[SESSION_COOKIE_NAME]);
  res.json({
    authenticated,
    needsSetup: !envConfigured && !claimed,
    fcmConfigured: (process.env.FCM_SERVER_KEY || '').trim().length > 0,
  });
});

app.post('/api/admin/auth/setup', csrfGuard, (req: Request, res: Response) => {
  const envConfigured = (process.env.ADMIN_PASSCODE || '').trim().length > 0;
  if (envConfigured) {
    res.status(409).json({ error: 'Admin passcode is managed via server environment.' });
    return;
  }
  if (loadClaimedHash() !== null) {
    res.status(409).json({ error: 'Admin passcode has already been claimed.' });
    return;
  }
  const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
  if (passcode.length < 6 || passcode.length > 64) {
    res.status(400).json({ error: 'Passcode must be between 6 and 64 characters.' });
    return;
  }
  const { salt, hash } = hashPasscode(passcode);
  saveClaimedHash({ salt, hash, createdAt: new Date().toISOString() });
  const token = signSessionToken({ role: 'admin', iat: Date.now() });
  setAdminCookie(req, res, token);
  res.json({ authenticated: true });
});

app.post('/api/admin/auth/login', csrfGuard, (req: Request, res: Response) => {
  const envConfigured = (process.env.ADMIN_PASSCODE || '').trim().length > 0;
  if (!envConfigured && !loadClaimedHash()) {
    res.status(409).json({ error: 'Admin passcode not set up yet.', needsSetup: true });
    return;
  }
  const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode : '';
  if (!passcode || !verifyPasscode(passcode)) {
    const ip = req.ip || 'unknown';
    if (!checkRateLimit(ip)) {
      res.status(429).json({ error: 'Too many incorrect attempts. Please wait a few minutes.' });
      return;
    }
    res.status(401).json({ error: 'Incorrect admin password.' });
    return;
  }
  // Valid password always succeeds with a persistent session cookie (unlimited concurrent devices)
  loginAttempts.delete(req.ip || 'unknown');
  const token = signSessionToken({ role: 'admin', iat: Date.now() });
  setAdminCookie(req, res, token);
  res.json({ authenticated: true });
});

app.post('/api/admin/auth/logout', csrfGuard, (req: Request, res: Response) => {
  clearAdminCookie(req, res);
  res.json({ authenticated: false });
});

// ---------------------------------------------------------
// Booking Notification Dispatch Endpoint (FCM hook)
// ---------------------------------------------------------
app.post('/api/notifications/notify-booking', csrfGuard, async (req: Request, res: Response) => {
  const bookingCode = typeof req.body?.bookingCode === 'string' ? req.body.bookingCode.slice(0, 32) : '';
  const fullName = typeof req.body?.fullName === 'string' ? req.body.fullName.slice(0, 100) : '';
  const checkIn = typeof req.body?.checkIn === 'string' ? req.body.checkIn.slice(0, 10) : '';
  const checkOut = typeof req.body?.checkOut === 'string' ? req.body.checkOut.slice(0, 10) : '';

  if (!bookingCode || !fullName || !checkIn || !checkOut) {
    res.status(400).json({ error: 'Missing required notification fields.' });
    return;
  }

  const serverKey = (process.env.FCM_SERVER_KEY || '').trim();
  if (!serverKey) {
    res.json({ dispatched: false, reason: 'FCM server key not configured yet.' });
    return;
  }

  try {
    const fcmRes = await fetch('https://fcm.googleapis.com/fcm/send', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `key=${serverKey}`,
      },
      body: JSON.stringify({
        to: '/topics/trilok-admin',
        notification: {
          title: 'Trilok Heights — New Booking Request',
          body: `${fullName} · ${checkIn} to ${checkOut} (${bookingCode})`,
          click_action: '/admin?tab=bookings',
        },
        data: { bookingCode, checkIn, checkOut },
      }),
    });
    res.json({ dispatched: fcmRes.ok });
  } catch {
    res.json({ dispatched: false, reason: 'FCM dispatch failed.' });
  }
});

// ---------------------------------------------------------
// Health Endpoint
// ---------------------------------------------------------
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ ok: true });
});

// ---------------------------------------------------------
// Vite Dev Middleware / Production Static Serving
// ---------------------------------------------------------
async function startServer() {
  if (!isProd) {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Trilok Heights server listening on port ${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
