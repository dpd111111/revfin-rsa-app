import 'dotenv/config';
import crypto from 'crypto';
import express, { Request, Response } from 'express';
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

const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours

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
const LOGIN_MAX_ATTEMPTS = 10;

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
  sub: string;
  role: 'OPS_MANAGER_CREDENTIAL';
  iat: number;
  exp: number;
}

function signSessionToken(payload: ManagerTokenPayload): string {
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(body)
    .digest('base64url');
  return `${body}.${sig}`;
}

function verifySessionToken(token: string): ManagerTokenPayload | null {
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
    ) as ManagerTokenPayload;
    if (
      !parsed ||
      typeof parsed.sub !== 'string' ||
      parsed.role !== 'OPS_MANAGER_CREDENTIAL' ||
      typeof parsed.exp !== 'number'
    ) {
      return null;
    }
    if (Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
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

  // 1. Secure Backend Manager Credential Login (Zero hardcoded creds in source)
  app.post('/api/auth/manager-login', (req: Request, res: Response) => {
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
          'Manager credential login is not configured yet. Set MANAGER_USERNAME and MANAGER_PASSWORD in Settings → Secrets, or sign in with Google.',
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
    const exp = now + SESSION_TTL_MS;
    const token = signSessionToken({
      sub: expectedUser,
      role: 'OPS_MANAGER_CREDENTIAL',
      iat: now,
      exp,
    });

    res.json({
      ok: true,
      token,
      username: expectedUser,
      role: 'OPS_MANAGER_CREDENTIAL',
      expiresAt: new Date(exp).toISOString(),
    });
  });

  // 2. Verify active Manager Credential Bearer token
  app.get('/api/auth/manager-session', (req: Request, res: Response) => {
    const token = getBearerToken(req);
    const payload = token ? verifySessionToken(token) : null;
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

  // 3. Logout acknowledgement (stateless Bearer token cleared from JS memory)
  app.post('/api/auth/manager-logout', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  // 4. Google Sheets Live Sync Proxy (reads SHEET_WEBHOOK_URL from server env)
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
      res.json({
        ok: false,
        skipped: true,
        reason: 'SHEET_WEBHOOK_URL is not configured on the server.',
      });
      return;
    }

    const validatedUrl = validateWebhookUrl(rawWebhookUrl);
    if (!validatedUrl) {
      res.status(400).json({
        ok: false,
        message: 'Configured SHEET_WEBHOOK_URL must be a valid Google Apps Script HTTPS URL.',
      });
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
    } catch (error) {
      res.json({
        ok: false,
        skipped: true,
        reason: error instanceof Error ? error.message : 'Sheets webhook request failed.',
      });
    }
  });

  // Mount Vite middleware in dev OR static dist in production
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      const indexFile = path.join(distPath, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Revfin RSA server listening on http://0.0.0.0:${PORT}`);
  });
}

void createServer();
