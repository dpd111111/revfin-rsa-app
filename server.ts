import 'dotenv/config';
import crypto from 'crypto';
import express from 'express';
import type { Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

// Ephemeral in-memory fallback secret if SESSION_SECRET is not set in environment.
const SESSION_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length >= 16
    ? process.env.SESSION_SECRET.trim()
    : crypto.randomBytes(32).toString('hex');

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;
const THIRTY_DAYS_SECONDS = 30 * 24 * 60 * 60;

const OPS_COOKIE_NAME = 'revfin_ops_session';
const STAFF_COOKIE_NAME = 'revfin_staff_session';

const ALLOWED_SHEET_NAMES = new Set([
  'tickets',
  'daily_sessions',
  'inventory_logs',
  'pending_shortages',
  'team_members',
]);

const ALLOWED_SHEETS_HOSTS = new Set([
  'script.google.com',
  'script.googleusercontent.com',
]);

// Simple in-memory sliding-window rate limiter for manager login
const loginAttempts = new Map<string, number[]>();
const LOGIN_WINDOW_MS = 10 * 60 * 1000;
const LOGIN_MAX_ATTEMPTS = 12;

function checkLoginRateLimit(ip: string): boolean {
  const now = Date.now();
  const recent = (loginAttempts.get(ip) || []).filter((ts) => now - ts < LOGIN_WINDOW_MS);
  if (recent.length >= LOGIN_MAX_ATTEMPTS) {
    loginAttempts.set(ip, recent);
    return false;
  }
  recent.push(now);
  loginAttempts.set(ip, recent);
  return true;
}

function sha256Buffer(value: string): Buffer {
  return crypto.createHash('sha256').update(value, 'utf8').digest();
}

function safeEqual(a: string, b: string): boolean {
  return crypto.timingSafeEqual(sha256Buffer(a), sha256Buffer(b));
}

interface ManagerTokenPayload {
  kind: 'OPS';
  sub: string;
  role: 'OPS_MANAGER_CREDENTIAL';
  iat: number;
  exp: number;
}

interface StaffSessionPayload {
  kind: 'STAFF';
  techId?: string;
  fieldManagerId?: string;
  tlId?: string;
  iat: number;
  exp: number;
}

function signPayload(payload: ManagerTokenPayload | StaffSessionPayload): string {
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(body)
    .digest('base64url');
  return `${body}.${sig}`;
}

function verifySignedCookie<T extends { exp: number }>(
  token: string | undefined | null,
  expectedKind: 'OPS' | 'STAFF'
): T | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  if (!body || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(body)
    .digest('base64url');

  if (!safeEqual(sig, expectedSig)) return null;

  try {
    const parsed = JSON.parse(
      Buffer.from(body, 'base64url').toString('utf8')
    ) as T & { kind?: string };
    if (!parsed || parsed.kind !== expectedKind || typeof parsed.exp !== 'number') {
      return null;
    }
    if (Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

function parseCookies(req: Request): Record<string, string> {
  const raw = req.headers.cookie;
  const result: Record<string, string> = {};
  if (!raw) return result;
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (!key) continue;
    try {
      result[key] = decodeURIComponent(val);
    } catch {
      result[key] = val;
    }
  }
  return result;
}

function isHttpsRequest(req: Request): boolean {
  const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  return req.secure || proto === 'https';
}

function buildSessionCookie(req: Request, name: string, value: string, maxAgeSeconds: number): string {
  const encoded = encodeURIComponent(value);
  const base = `${name}=${encoded}; Path=/; Max-Age=${maxAgeSeconds}; HttpOnly`;
  if (isHttpsRequest(req)) {
    return `${base}; Secure; SameSite=None; Partitioned`;
  }
  return `${base}; SameSite=Lax`;
}

function appendSetCookie(res: Response, cookieValue: string): void {
  const existing = res.getHeader('Set-Cookie');
  if (!existing) {
    res.setHeader('Set-Cookie', [cookieValue]);
  } else if (Array.isArray(existing)) {
    res.setHeader('Set-Cookie', [...existing, cookieValue]);
  } else {
    res.setHeader('Set-Cookie', [String(existing), cookieValue]);
  }
}

function validateCsrfRequest(req: Request): boolean {
  const xrw = String(req.headers['x-requested-with'] || '');
  if (xrw === 'RevfinRSA') return true;
  const origin = req.headers.origin;
  if (!origin) return true;
  try {
    const originHost = new URL(origin).host.toLowerCase();
    const forwardedHost = String(req.headers['x-forwarded-host'] || '')
      .split(',')[0]
      .trim()
      .toLowerCase();
    const host = String(req.headers.host || '').trim().toLowerCase();
    return originHost === forwardedHost || originHost === host;
  } catch {
    return false;
  }
}

function getBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  return header.slice(7).trim() || null;
}

function validateWebhookUrl(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return null;
    if (!ALLOWED_SHEETS_HOSTS.has(parsed.hostname.toLowerCase())) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

function sanitizeId(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const clean = raw.trim().slice(0, 128);
  if (!clean || !/^[a-zA-Z0-9_-]+$/.test(clean)) return undefined;
  return clean;
}

async function createServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '2mb' }));

  // Health check
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      sheetsConfigured: Boolean(process.env.SHEET_WEBHOOK_URL?.trim()),
      managerCredentialConfigured: Boolean(
        process.env.MANAGER_USERNAME?.trim() && process.env.MANAGER_PASSWORD?.trim()
      ),
    });
  });

  // Retention policy reference endpoint
  app.get('/api/config/retention', (_req: Request, res: Response) => {
    res.json({
      verificationPhotosDays: 3,
      completedSessionsAndLogsDays: 30,
      pendingShortagesPolicy: 'PERMANENT_UNTIL_RESOLVED',
    });
  });

  // 0. Restore persistent 30-day HTTP-only cookie sessions (Ops + Staff)
  app.get('/api/auth/sessions', (req: Request, res: Response) => {
    const cookies = parseCookies(req);
    const opsPayload = verifySignedCookie<ManagerTokenPayload>(
      cookies[OPS_COOKIE_NAME],
      'OPS'
    );
    const staffPayload = verifySignedCookie<StaffSessionPayload>(
      cookies[STAFF_COOKIE_NAME],
      'STAFF'
    );

    res.json({
      ok: true,
      ops: opsPayload
        ? {
            username: opsPayload.sub,
            role: opsPayload.role,
            expiresAt: new Date(opsPayload.exp).toISOString(),
          }
        : null,
      staff: staffPayload
        ? {
            techId: staffPayload.techId || null,
            fieldManagerId: staffPayload.fieldManagerId || null,
            tlId: staffPayload.tlId || null,
          }
        : { techId: null, fieldManagerId: null, tlId: null },
    });
  });

  // 1. Secure Backend Manager Credential Login -> sets 30-day HTTP-only signed cookie
  app.post('/api/auth/manager-login', (req: Request, res: Response) => {
    if (!validateCsrfRequest(req)) {
      res.status(403).json({ ok: false, message: 'Forbidden origin.' });
      return;
    }

    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkLoginRateLimit(clientIp)) {
      res.status(429).json({
        ok: false,
        message: 'Too many login attempts. Please wait a few minutes and try again.',
      });
      return;
    }

    const expectedUser = process.env.MANAGER_USERNAME?.trim() || '';
    const expectedPass = process.env.MANAGER_PASSWORD?.trim() || '';

    if (!expectedUser || !expectedPass) {
      res.status(503).json({
        ok: false,
        configured: false,
        message:
          'Manager login credentials are not configured on the server yet. Please set MANAGER_USERNAME and MANAGER_PASSWORD in Settings → Secrets.',
      });
      return;
    }

    const rawUsername = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
    const rawPassword = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!rawUsername || !rawPassword || rawUsername.length > 100 || rawPassword.length > 200) {
      res.status(400).json({
        ok: false,
        message: 'Please enter a valid username and password.',
      });
      return;
    }

    const userMatches = safeEqual(rawUsername, expectedUser);
    const passMatches = safeEqual(rawPassword, expectedPass);

    if (!userMatches || !passMatches) {
      res.status(401).json({
        ok: false,
        message: 'Invalid manager username or password.',
      });
      return;
    }

    const now = Date.now();
    const exp = now + THIRTY_DAYS_MS;
    const token = signPayload({
      kind: 'OPS',
      sub: expectedUser,
      role: 'OPS_MANAGER_CREDENTIAL',
      iat: now,
      exp,
    });

    appendSetCookie(
      res,
      buildSessionCookie(req, OPS_COOKIE_NAME, token, THIRTY_DAYS_SECONDS)
    );

    res.json({
      ok: true,
      token,
      username: expectedUser,
      role: 'OPS_MANAGER_CREDENTIAL',
      expiresAt: new Date(exp).toISOString(),
    });
  });

  // 2. Verify active Manager session (cookie OR Bearer header)
  app.get('/api/auth/manager-session', (req: Request, res: Response) => {
    const cookies = parseCookies(req);
    const rawToken = cookies[OPS_COOKIE_NAME] || getBearerToken(req);
    const payload = verifySignedCookie<ManagerTokenPayload>(rawToken, 'OPS');
    if (!payload) {
      res.status(401).json({ ok: false, authenticated: false });
      return;
    }
    res.json({
      ok: true,
      authenticated: true,
      username: payload.sub,
      role: payload.role,
      expiresAt: new Date(payload.exp).toISOString(),
    });
  });

  // 3. Explicit Operations Manager Logout -> clears 30-day HTTP-only cookie
  app.post('/api/auth/manager-logout', (req: Request, res: Response) => {
    if (!validateCsrfRequest(req)) {
      res.status(403).json({ ok: false, message: 'Forbidden origin.' });
      return;
    }
    appendSetCookie(res, buildSessionCookie(req, OPS_COOKIE_NAME, '', 0));
    res.json({ ok: true });
  });

  // 4. Persist Staff Login (Technician / On-Field Manager / TL) in 30-day HTTP-only signed cookie
  app.post('/api/auth/staff-session', (req: Request, res: Response) => {
    if (!validateCsrfRequest(req)) {
      res.status(403).json({ ok: false, message: 'Forbidden origin.' });
      return;
    }

    const role = typeof req.body?.role === 'string' ? req.body.role : '';
    const memberId = sanitizeId(req.body?.memberId);
    if (!memberId || !['TECH', 'FIELD_MANAGER', 'TL'].includes(role)) {
      res.status(400).json({ ok: false, message: 'Invalid staff session payload.' });
      return;
    }

    const cookies = parseCookies(req);
    const existing = verifySignedCookie<StaffSessionPayload>(
      cookies[STAFF_COOKIE_NAME],
      'STAFF'
    );
    const now = Date.now();
    const exp = now + THIRTY_DAYS_MS;

    const updated: StaffSessionPayload = {
      kind: 'STAFF',
      techId: role === 'TECH' ? memberId : existing?.techId,
      fieldManagerId: role === 'FIELD_MANAGER' ? memberId : existing?.fieldManagerId,
      tlId: role === 'TL' ? memberId : existing?.tlId,
      iat: now,
      exp,
    };

    const token = signPayload(updated);
    appendSetCookie(
      res,
      buildSessionCookie(req, STAFF_COOKIE_NAME, token, THIRTY_DAYS_SECONDS)
    );

    res.json({ ok: true });
  });

  // 5. Explicit Staff Logout (clears a specific role or all staff roles)
  app.post('/api/auth/staff-logout', (req: Request, res: Response) => {
    if (!validateCsrfRequest(req)) {
      res.status(403).json({ ok: false, message: 'Forbidden origin.' });
      return;
    }

    const role = typeof req.body?.role === 'string' ? req.body.role : 'ALL';
    if (role === 'ALL') {
      appendSetCookie(res, buildSessionCookie(req, STAFF_COOKIE_NAME, '', 0));
      res.json({ ok: true });
      return;
    }

    const cookies = parseCookies(req);
    const existing = verifySignedCookie<StaffSessionPayload>(
      cookies[STAFF_COOKIE_NAME],
      'STAFF'
    );
    if (!existing) {
      res.json({ ok: true });
      return;
    }

    const next: StaffSessionPayload = {
      kind: 'STAFF',
      techId: role === 'TECH' ? undefined : existing.techId,
      fieldManagerId: role === 'FIELD_MANAGER' ? undefined : existing.fieldManagerId,
      tlId: role === 'TL' ? undefined : existing.tlId,
      iat: Date.now(),
      exp: existing.exp,
    };

    if (!next.techId && !next.fieldManagerId && !next.tlId) {
      appendSetCookie(res, buildSessionCookie(req, STAFF_COOKIE_NAME, '', 0));
    } else {
      appendSetCookie(
        res,
        buildSessionCookie(req, STAFF_COOKIE_NAME, signPayload(next), THIRTY_DAYS_SECONDS)
      );
    }

    res.json({ ok: true });
  });

  // 6. Silent Google Sheets Background Backup Proxy (reads SHEET_WEBHOOK_URL from server env)
  app.post('/api/sheets/sync', async (req: Request, res: Response) => {
    const rawSheetName = typeof req.body?.sheetName === 'string' ? req.body.sheetName.trim() : '';
    if (!ALLOWED_SHEET_NAMES.has(rawSheetName)) {
      res.status(400).json({ ok: false, message: 'Invalid sheetName.' });
      return;
    }

    const payload = req.body?.payload;
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      res.status(400).json({ ok: false, message: 'Payload must be a JSON object.' });
      return;
    }

    const rawWebhookUrl = process.env.SHEET_WEBHOOK_URL?.trim() || '';
    if (!rawWebhookUrl) {
      res.json({ ok: false, skipped: true });
      return;
    }

    const validatedUrl = validateWebhookUrl(rawWebhookUrl);
    if (!validatedUrl) {
      res.json({ ok: false, skipped: true });
      return;
    }

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 8000);
      const response = await fetch(validatedUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sheetName: rawSheetName,
          timestamp: new Date().toISOString(),
          data: payload,
        }),
        signal: controller.signal,
      });
      clearTimeout(timeout);

      res.json({
        ok: response.ok,
        status: response.status,
      });
    } catch {
      res.json({ ok: false, skipped: true });
    }
  });

  // Mount Vite middleware in dev OR static dist in production
  const distPath = path.resolve(__dirname, 'dist');
  const distIndex = path.join(distPath, 'index.html');
  let mountedVite = false;

  if (!IS_PROD) {
    try {
      const { createServer: createViteServer } = await import('vite');
      const vite = await createViteServer({
        server: { middlewareMode: true },
        appType: 'spa',
      });
      app.use(vite.middlewares);
      mountedVite = true;
    } catch (err) {
      console.warn('Vite dev middleware unavailable, falling back to static dist:', err);
    }
  }

  if (!mountedVite) {
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      if (fs.existsSync(distIndex)) {
        res.sendFile(distIndex);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Revfin RSA server listening on http://0.0.0.0:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start Revfin RSA server:', err);
  process.exit(1);
});
