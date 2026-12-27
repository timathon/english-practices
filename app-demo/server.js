import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { Firestore } from '@google-cloud/firestore';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 8080);
const PUBLIC_DIR = path.join(__dirname, 'public');
const COOKIE_NAME = 'ag_demo_session';

// Uses Application Default Credentials (ADC) or FIRESTORE_EMULATOR_HOST locally
const db = new Firestore(
  process.env.GOOGLE_CLOUD_PROJECT ? { projectId: process.env.GOOGLE_CLOUD_PROJECT } : undefined
);
const usersCol = db.collection('users');
const sessionsCol = db.collection('sessions');

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { hash, salt };
}

function verifyPassword(password, storedHash, salt) {
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(storedHash, 'hex'));
}

async function seedDemoUser() {
  try {
    const ref = usersCol.doc('demo');
    const snap = await ref.get();
    if (!snap.exists) {
      const { hash, salt } = hashPassword('demo123');
      await ref.set({
        username: 'demo',
        password_hash: hash,
        salt,
        created_at: new Date().toISOString(),
      });
    }
  } catch (err) {
    console.warn('Firestore seed skipped (check credentials/emulator):', err.message);
  }
}

// Simple in-memory cache for AI news (5 minutes)
let newsCache = { fetchedAt: 0, source: '', items: [] };
const CACHE_TTL_MS = 5 * 60 * 1000;

const FALLBACK_NEWS = [
  {
    title: 'Google Cloud Run: Deploying containerized AI apps in seconds',
    url: 'https://cloud.google.com/run',
    author: 'cloud',
    points: 0,
    created_at: new Date().toISOString(),
  },
  {
    title: 'Offline fallback: Live Hacker News AI feed is temporarily unreachable',
    url: 'https://news.ycombinator.com/',
    author: 'system',
    points: 0,
    created_at: new Date().toISOString(),
  },
];

async function getLatestAiNews(force = false) {
  const now = Date.now();
  if (!force && newsCache.items.length > 0 && now - newsCache.fetchedAt < CACHE_TTL_MS) {
    return { source: newsCache.source, items: newsCache.items, cached: true };
  }
  try {
    const res = await fetch(
      'https://hn.algolia.com/api/v1/search_by_date?query=AI&tags=story&hitsPerPage=12',
      { signal: AbortSignal.timeout(5000) }
    );
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const items = (data.hits || [])
      .filter((h) => h.title && (h.url || h.objectID))
      .map((h) => ({
        title: h.title,
        url: h.url || `https://news.ycombinator.com/item?id=${h.objectID}`,
        author: h.author || 'unknown',
        points: h.points || 0,
        created_at: h.created_at,
      }));
    newsCache = { fetchedAt: now, source: 'Hacker News (Algolia API)', items };
    return { source: newsCache.source, items, cached: false };
  } catch {
    return { source: 'Fallback (offline)', items: FALLBACK_NEWS, cached: false };
  }
}

function parseCookies(req) {
  const header = req.headers.cookie || '';
  const cookies = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    cookies[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
  }
  return cookies;
}

async function getSessionUser(req) {
  const token = parseCookies(req)[COOKIE_NAME];
  if (!token) return null;
  const snap = await sessionsCol.doc(token).get();
  if (!snap.exists) return null;
  const data = snap.data();
  return { username: data.username, token };
}

async function createSessionCookie(username) {
  const token = crypto.randomBytes(24).toString('hex');
  await sessionsCol.doc(token).set({
    username,
    created_at: new Date().toISOString(),
  });
  return `${COOKIE_NAME}=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=604800`;
}

function sendJson(res, status, data, headers = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', ...headers });
  res.end(JSON.stringify(data));
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > 10_000) reject(new Error('Body too large'));
    });
    req.on('end', () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch {
        reject(new Error('Invalid JSON'));
      }
    });
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const pathname = url.pathname;

  try {
    if (pathname === '/api/health' && req.method === 'GET') {
      return sendJson(res, 200, { ok: true, db: 'firestore' });
    }

    if (pathname === '/api/me' && req.method === 'GET') {
      const user = await getSessionUser(req);
      if (!user) return sendJson(res, 200, { user: null });
      return sendJson(res, 200, { user: { username: user.username } });
    }

    if (pathname === '/api/register' && req.method === 'POST') {
      return sendJson(res, 403, { error: 'Registration is disabled.' });
    }

    if (pathname === '/api/login' && req.method === 'POST') {
      const { username, password } = await readJsonBody(req);
      const cleanUser = String(username || '').trim();
      const cleanPass = String(password || '');
      if (!cleanUser || cleanUser.includes('/')) {
        return sendJson(res, 401, { error: 'Invalid username or password.' });
      }
      const snap = await usersCol.doc(cleanUser).get();
      if (!snap.exists) {
        return sendJson(res, 401, { error: 'Invalid username or password.' });
      }
      const user = snap.data();
      if (!verifyPassword(cleanPass, user.password_hash, user.salt)) {
        return sendJson(res, 401, { error: 'Invalid username or password.' });
      }
      const cookie = await createSessionCookie(user.username);
      return sendJson(res, 200, { user: { username: user.username } }, { 'Set-Cookie': cookie });
    }

    if (pathname === '/api/logout' && req.method === 'POST') {
      const user = await getSessionUser(req);
      if (user) {
        await sessionsCol.doc(user.token).delete();
      }
      return sendJson(
        res,
        200,
        { ok: true },
        { 'Set-Cookie': `${COOKIE_NAME}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0` }
      );
    }

    if (pathname === '/api/news' && req.method === 'GET') {
      const user = await getSessionUser(req);
      if (!user) return sendJson(res, 401, { error: 'Please sign in to view AI news.' });
      const force = url.searchParams.get('refresh') === '1';
      const news = await getLatestAiNews(force);
      return sendJson(res, 200, news);
    }

    if (pathname === '/' || pathname === '/index.html') {
      const html = fs.readFileSync(path.join(PUBLIC_DIR, 'index.html'), 'utf8');
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      return res.end(html);
    }

    sendJson(res, 404, { error: 'Not found' });
  } catch (err) {
    console.error(err);
    sendJson(res, 500, { error: 'Server error' });
  }
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`app-demo listening on http://localhost:${PORT} (DB: Firestore)`);
  seedDemoUser();
});
