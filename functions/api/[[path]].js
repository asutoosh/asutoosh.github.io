// Cloudflare Pages Function: every request to /api/* lands here.
//
//   GET    /api/log               anyone: daily habit ticks only; owner: everything
//   POST   /api/log               owner:  {action: "check" | "day" | "goals", ...}
//   POST   /api/photo?date=...    owner:  body is the image (JPEG, PNG or WebP)
//   GET    /api/photo/<key>       owner:  the image
//   DELETE /api/photo/<key>       owner
//
// "Owner" means the request carries  Authorization: Bearer <LOG_TOKEN>.
//
// Set these up once in the Cloudflare dashboard (Pages project > Settings):
//   DB         Bindings > D1 database. The tables are created on first use.
//   PHOTOS     Bindings > R2 bucket.
//   LOG_TOKEN  Variables and Secrets > type "Secret". 16+ random characters.

const MAX_FAILS = 20;                  // wrong tokens allowed per IP...
const FAIL_WINDOW_MS = 15 * 60 * 1000; // ...per 15 minutes
const MAX_PHOTOS = 6;                  // per day
const MAX_PHOTO_BYTES = 6 * 1024 * 1024;
const MAX_JSON_BYTES = 64 * 1024;

const ID = /^[a-z][a-z0-9_]{0,31}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const KEY = /^\d{4}-\d{2}-\d{2}\/[0-9a-f-]{36}\.(jpg|png|webp)$/;
const TIMES = ['wake', 'sleep'];
const NUMBERS = {
  pushups: [0, 2000],
  pullups: [0, 1000],
  squats: [0, 2000],
  run: [0, 100],
  kcal: [0, 10000],
  protein: [0, 500],
  pages: [0, 2000],
  deep: [0, 24],
};
const IMAGE_TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

const SCHEMA = [
  'CREATE TABLE IF NOT EXISTS days (date TEXT PRIMARY KEY, data TEXT NOT NULL, updated_at TEXT NOT NULL)',
  'CREATE TABLE IF NOT EXISTS goals (id TEXT PRIMARY KEY, value REAL NOT NULL, updated_at TEXT NOT NULL)',
  'CREATE TABLE IF NOT EXISTS photos (key TEXT PRIMARY KEY, date TEXT NOT NULL, created_at TEXT NOT NULL)',
  'CREATE INDEX IF NOT EXISTS photos_by_date ON photos (date)',
  'CREATE TABLE IF NOT EXISTS fails (ip TEXT PRIMARY KEY, count INTEGER NOT NULL, reset_at INTEGER NOT NULL)',
];

// Bearer tokens, not cookies, so any origin may call this. That also lets a
// copy of the site on GitHub Pages use the API on Cloudflare.
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'X-Content-Type-Options': 'nosniff',
};

export async function onRequest(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, '');
  const method = request.method;

  try {
    if (method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });

    if (path === '/api/log') {
      if (method === 'GET') {
        const all = await readAll(await db(env));
        if (!request.headers.get('Authorization')) return json(publicView(all));
        await authorize(request, env);
        return json(all);
      }
      if (method === 'POST') {
        const body = await readJson(request);
        await authorize(request, env);
        return json(await write(await db(env), body));
      }
      return json({ error: 'Use GET or POST.' }, 405);
    }

    if (path === '/api/photo' && method === 'POST') {
      await authorize(request, env);
      return json(await addPhoto(request, env, url.searchParams.get('date')));
    }

    const match = path.match(/^\/api\/photo\/(.+)$/);
    if (match) {
      const key = decodeURIComponent(match[1]);
      if (!KEY.test(key)) return json({ error: 'Not found.' }, 404);
      if (method === 'GET' || method === 'HEAD') {
        await authorize(request, env);
        return getPhoto(env, key, method);
      }
      if (method === 'DELETE') {
        await authorize(request, env);
        return json(await deletePhoto(env, key));
      }
      return json({ error: 'Use GET or DELETE.' }, 405);
    }

    return json({ error: 'Not found.' }, 404);
  } catch (err) {
    if (!err.status) console.error(err);
    return json({ error: err.status ? err.message : 'Something went wrong.' }, err.status || 500);
  }
}

// ---------- helpers ----------
function fail(status, message) {
  const err = new Error(message);
  err.status = status;
  throw err;
}

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

function parse(text, fallback) {
  try { return JSON.parse(text); } catch (e) { return fallback; }
}

async function readJson(request) {
  if (Number(request.headers.get('content-length') || 0) > MAX_JSON_BYTES) fail(413, 'Request is too big.');
  try { return (await request.json()) || {}; } catch (e) { return fail(400, 'Body must be JSON.'); }
}

const schemaReady = new WeakMap();
async function db(env) {
  if (!env.DB) fail(503, 'The database is not connected. Bind a D1 database named DB to this Pages project.');
  if (!schemaReady.has(env.DB)) {
    const ready = env.DB.batch(SCHEMA.map((sql) => env.DB.prepare(sql)));
    schemaReady.set(env.DB, ready);
    ready.catch(() => schemaReady.delete(env.DB));
  }
  await schemaReady.get(env.DB);
  return env.DB;
}

// ---------- auth ----------
async function sha256(text) {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
}

async function sameSecret(a, b) {
  const [x, y] = await Promise.all([sha256(a), sha256(b)]);
  let diff = 0;
  for (let i = 0; i < x.length; i += 1) diff |= x[i] ^ y[i];
  return diff === 0;
}

async function authorize(request, env) {
  const expected = env.LOG_TOKEN || '';
  if (expected.length < 16) fail(503, 'LOG_TOKEN is not set. Add it as a secret with 16+ characters.');

  const D = await db(env);
  const rawIp = request.headers.get('CF-Connecting-IP') || request.headers.get('X-Forwarded-For') || 'unknown';
  const ip = Array.from(await sha256(rawIp.split(',')[0].trim()), (b) => b.toString(16).padStart(2, '0')).join('').slice(0, 32);
  const now = Date.now();

  const row = await D.prepare('SELECT count, reset_at FROM fails WHERE ip = ?').bind(ip).first();
  if (row && row.reset_at > now && row.count >= MAX_FAILS) fail(429, 'Too many wrong tokens. Try again in 15 minutes.');

  const header = request.headers.get('Authorization') || '';
  const given = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (given && await sameSecret(given, expected)) return;

  await D.prepare(
    'INSERT INTO fails (ip, count, reset_at) VALUES (?1, 1, ?2) ON CONFLICT(ip) DO UPDATE SET ' +
    'count = CASE WHEN fails.reset_at <= ?3 THEN 1 ELSE fails.count + 1 END, ' +
    'reset_at = CASE WHEN fails.reset_at <= ?3 THEN ?2 ELSE fails.reset_at END'
  ).bind(ip, now + FAIL_WINDOW_MS, now).run();
  fail(401, 'Wrong token.');
}

// ---------- validation ----------
function istDate(offsetDays) {
  return new Date(Date.now() + 330 * 60000 + offsetDays * 86400000).toISOString().slice(0, 10);
}

function checkDate(date) {
  if (typeof date !== 'string' || !DATE.test(date)) fail(400, 'Date must look like 2026-12-13.');
  const real = new Date(date + 'T00:00:00Z');
  if (Number.isNaN(real.getTime()) || real.toISOString().slice(0, 10) !== date) fail(400, 'That date does not exist.');
  if (date < '2020-01-01' || date > istDate(1)) fail(400, 'You can only log today or earlier.');
}

function cleanDay(input) {
  const src = input && typeof input === 'object' ? input : {};
  const out = { h: {}, n: {} };

  const habits = src.h && typeof src.h === 'object' ? src.h : {};
  Object.keys(habits).slice(0, 40).forEach((k) => {
    if (ID.test(k) && habits[k] === true) out.h[k] = true;
  });

  const nums = src.n && typeof src.n === 'object' ? src.n : {};
  TIMES.forEach((k) => {
    if (typeof nums[k] === 'string' && TIME.test(nums[k])) out.n[k] = nums[k];
  });
  Object.keys(NUMBERS).forEach((k) => {
    const raw = nums[k];
    if (raw === '' || raw === null || raw === undefined) return;
    const v = Number(raw);
    const [min, max] = NUMBERS[k];
    if (Number.isFinite(v) && v >= min && v <= max) out.n[k] = Math.round(v * 100) / 100;
  });

  if (typeof src.note === 'string' && src.note.trim()) out.note = src.note.trim().slice(0, 280);
  return out;
}

function cleanGoals(input) {
  const src = input && typeof input === 'object' ? input : {};
  const out = {};
  Object.keys(src).slice(0, 40).forEach((k) => {
    if (!ID.test(k)) return;
    const raw = src[k];
    if (raw === null || raw === '') { out[k] = null; return; }
    const v = Number(raw);
    if (Number.isFinite(v) && Math.abs(v) <= 1e9) out[k] = Math.round(v * 100) / 100;
  });
  return out;
}

// ---------- log ----------
async function readAll(D) {
  const [days, goals, photos] = await D.batch([
    D.prepare('SELECT date, data, updated_at FROM days'),
    D.prepare('SELECT id, value, updated_at FROM goals'),
    D.prepare('SELECT key, date, created_at FROM photos ORDER BY created_at'),
  ]);
  const out = { days: {}, goals: {}, updatedAt: null };
  const touch = (t) => { if (t && (!out.updatedAt || t > out.updatedAt)) out.updatedAt = t; };

  (days.results || []).forEach((r) => {
    const day = parse(r.data, null);
    if (day && DATE.test(r.date)) out.days[r.date] = day;
    touch(r.updated_at);
  });
  (goals.results || []).forEach((r) => { out.goals[r.id] = r.value; touch(r.updated_at); });
  (photos.results || []).forEach((r) => {
    const day = out.days[r.date] || (out.days[r.date] = { h: {}, n: {} });
    (day.p || (day.p = [])).push(r.key);
    touch(r.created_at);
  });
  return out;
}

// Visitors only see the sheet, its curve and the year grid, so they get the habit ticks.
// Notes, numbers, goals and photos stay private to the owner token.
function publicView(all) {
  const days = {};
  Object.keys(all.days).forEach((date) => {
    const h = all.days[date].h || {};
    if (Object.keys(h).length) days[date] = { h, n: {} };
  });
  return { days, goals: {}, updatedAt: all.updatedAt };
}

async function write(D, body) {
  const now = new Date().toISOString();

  if (body.action === 'check') return { ok: true };

  if (body.action === 'day') {
    checkDate(body.date);
    const day = cleanDay(body.day);
    const empty = !Object.keys(day.h).length && !Object.keys(day.n).length && !day.note;
    if (empty) await D.prepare('DELETE FROM days WHERE date = ?').bind(body.date).run();
    else {
      await D.prepare(
        'INSERT INTO days (date, data, updated_at) VALUES (?1, ?2, ?3) ' +
        'ON CONFLICT(date) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at'
      ).bind(body.date, JSON.stringify(day), now).run();
    }
    return { ok: true, date: body.date, day, updatedAt: now };
  }

  if (body.action === 'goals') {
    const changes = cleanGoals(body.goals);
    const statements = Object.keys(changes).map((id) => (changes[id] === null
      ? D.prepare('DELETE FROM goals WHERE id = ?').bind(id)
      : D.prepare(
        'INSERT INTO goals (id, value, updated_at) VALUES (?1, ?2, ?3) ' +
        'ON CONFLICT(id) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at'
      ).bind(id, changes[id], now)));
    if (statements.length) await D.batch(statements);
    return { ok: true, goals: changes, updatedAt: now };
  }

  return fail(400, 'Unknown action. Use check, day or goals.');
}

// ---------- photos ----------
function looksLike(bytes, ext) {
  const at = (i, list) => list.every((b, j) => bytes[i + j] === b);
  if (ext === 'jpg') return at(0, [0xff, 0xd8, 0xff]);
  if (ext === 'png') return at(0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  if (ext === 'webp') return at(0, [0x52, 0x49, 0x46, 0x46]) && at(8, [0x57, 0x45, 0x42, 0x50]);
  return false;
}

async function photosFor(D, date) {
  const rows = await D.prepare('SELECT key FROM photos WHERE date = ? ORDER BY created_at').bind(date).all();
  return (rows.results || []).map((r) => r.key);
}

async function addPhoto(request, env, date) {
  checkDate(date);
  if (!env.PHOTOS) fail(503, 'Photo storage is not connected. Bind an R2 bucket named PHOTOS to this Pages project.');
  const type = (request.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
  const ext = IMAGE_TYPES[type];
  if (!ext) fail(415, 'Send a JPEG, PNG or WebP image.');
  if (Number(request.headers.get('content-length') || 0) > MAX_PHOTO_BYTES) fail(413, 'The image is over 6 MB.');

  const bytes = new Uint8Array(await request.arrayBuffer());
  if (!bytes.length) fail(400, 'The image is empty.');
  if (bytes.length > MAX_PHOTO_BYTES) fail(413, 'The image is over 6 MB.');
  if (!looksLike(bytes, ext)) fail(415, 'That file is not the image type it says it is.');

  const D = await db(env);
  if ((await photosFor(D, date)).length >= MAX_PHOTOS) fail(409, `That day already has ${MAX_PHOTOS} photos.`);

  const key = `${date}/${crypto.randomUUID()}.${ext}`;
  await env.PHOTOS.put(key, bytes, { httpMetadata: { contentType: type } });
  await D.prepare('INSERT INTO photos (key, date, created_at) VALUES (?, ?, ?)').bind(key, date, new Date().toISOString()).run();
  return { ok: true, key, date, p: await photosFor(D, date) };
}

async function getPhoto(env, key, method) {
  if (!env.PHOTOS) fail(503, 'Photo storage is not connected.');
  const obj = await env.PHOTOS.get(key);
  if (!obj) return json({ error: 'Not found.' }, 404);
  const ext = key.split('.').pop();
  const headers = {
    ...CORS,
    'Content-Type': (obj.httpMetadata && obj.httpMetadata.contentType) || `image/${ext === 'jpg' ? 'jpeg' : ext}`,
    'Cache-Control': 'private, max-age=31536000, immutable',
    'Content-Security-Policy': 'sandbox',
  };
  if (obj.httpEtag) headers.ETag = obj.httpEtag;
  return new Response(method === 'HEAD' ? null : obj.body, { headers });
}

async function deletePhoto(env, key) {
  if (!env.PHOTOS) fail(503, 'Photo storage is not connected.');
  const D = await db(env);
  const date = key.slice(0, 10);
  await env.PHOTOS.delete(key);
  await D.prepare('DELETE FROM photos WHERE key = ?').bind(key).run();
  return { ok: true, key, date, p: await photosFor(D, date) };
}
