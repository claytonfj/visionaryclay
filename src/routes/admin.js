import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { config } from '../config.js';
import path from 'node:path';
import { existsSync } from 'node:fs';
import { db } from '../db.js';
import { getRequest, notify, requestDir } from '../bracelets.js';

export const admin = Router();

const COOKIE = 'rd_admin';
const SESSION_HOURS = 12;

const sign = (payload) => createHmac('sha256', config.sessionSecret).update(payload).digest('base64url');
const sha = (s) => createHash('sha256').update(String(s)).digest();

function readSession(req) {
  const raw = (req.headers.cookie ?? '').split(';').map((c) => c.trim()).find((c) => c.startsWith(`${COOKIE}=`));
  if (!raw) return false;
  const [exp, sig] = decodeURIComponent(raw.slice(COOKIE.length + 1)).split('.');
  if (!exp || !sig || Number(exp) < Date.now()) return false;
  const expected = Buffer.from(sign(exp));
  const given = Buffer.from(sig);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

function cookie(value, maxAgeSec) {
  return `${COOKIE}=${encodeURIComponent(value)}; Path=/admin; HttpOnly; SameSite=Strict; Max-Age=${maxAgeSec}${config.isProd ? '; Secure' : ''}`;
}

// Protection CSRF : toute requête modifiante doit venir de notre propre origine.
admin.use((req, res, next) => {
  if (req.method === 'GET') return next();
  const origin = req.get('origin');
  if (origin && origin !== new URL(config.baseUrl).origin) return res.status(403).json({ error: 'Origine refusée' });
  if (!origin && req.get('sec-fetch-site') && req.get('sec-fetch-site') !== 'same-origin') {
    return res.status(403).json({ error: 'Origine refusée' });
  }
  next();
});

const loginLimiter = rateLimit({ windowMs: 15 * 60_000, limit: 8, standardHeaders: 'draft-8', legacyHeaders: false,
  message: { error: 'Trop de tentatives, réessaie dans 15 minutes.' } });

admin.post('/login', loginLimiter, (req, res) => {
  if (!config.adminPassword || !config.sessionSecret) {
    return res.status(503).json({ error: 'Admin désactivé : définis ADMIN_PASSWORD et SESSION_SECRET.' });
  }
  const ok = timingSafeEqual(sha(req.body?.password ?? ''), sha(config.adminPassword));
  if (!ok) return res.status(401).json({ error: 'Mot de passe incorrect' });
  const exp = String(Date.now() + SESSION_HOURS * 3600_000);
  res.setHeader('Set-Cookie', cookie(`${exp}.${sign(exp)}`, SESSION_HOURS * 3600));
  res.json({ ok: true });
});

admin.post('/logout', (_req, res) => {
  res.setHeader('Set-Cookie', cookie('', 0));
  res.json({ ok: true });
});

admin.use((req, res, next) => {
  if (!config.sessionSecret || !readSession(req)) return res.status(401).json({ error: 'Non connecté' });
  res.set('Cache-Control', 'no-store');
  next();
});

const STATUSES = ['new', 'contacted', 'paid', 'printing', 'done', 'cancelled'];

admin.get('/requests', (req, res) => {
  const status = STATUSES.includes(req.query.status) ? req.query.status : null;
  const rows = status
    ? db.prepare('SELECT * FROM bracelet_requests WHERE status = ? ORDER BY id DESC LIMIT 300').all(status)
    : db.prepare('SELECT * FROM bracelet_requests ORDER BY id DESC LIMIT 300').all();
  const stats = db.prepare(`SELECT
      SUM(status = 'new') AS fresh,
      SUM(status IN ('contacted','paid','printing')) AS ongoing,
      COALESCE(SUM(CASE WHEN status IN ('paid','printing','done') AND created_at > datetime('now','-30 days') THEN price_cents END), 0) AS revenue30
    FROM bracelet_requests`).get();
  res.json({
    stats,
    requests: rows.map((r) => ({
      id: r.id,
      number: r.number,
      status: r.status,
      createdAt: r.created_at,
      firstName: r.first_name,
      email: r.email,
      social: r.social,
      message: r.message,
      bundleLabel: r.bundle_label,
      priceCents: r.price_cents,
      fullPriceCents: r.full_price_cents,
      bracelets: JSON.parse(r.bracelets_json),
      files: JSON.parse(r.files_json),
      lastError: r.last_error,
    })),
  });
});

const reqId = (req) => Number.parseInt(req.params.id, 10);

admin.post('/requests/:id/status', (req, res) => {
  const status = String(req.body?.status ?? '');
  if (!STATUSES.includes(status)) return res.status(400).json({ error: 'Statut inconnu' });
  db.prepare('UPDATE bracelet_requests SET status = ? WHERE id = ?').run(status, reqId(req));
  res.json({ ok: true });
});

admin.post('/requests/:id/retry', async (req, res) => {
  await notify(reqId(req));
  const r = getRequest(reqId(req));
  res.json({ ok: !r?.last_error, error: r?.last_error ?? null });
});

// Téléchargement d'un fichier de la demande (uniquement ceux listés en base)
admin.get('/requests/:id/files/*file', (req, res) => {
  const r = getRequest(reqId(req));
  const rel = [].concat(req.params.file).join('/');
  if (!r || !JSON.parse(r.files_json).includes(rel)) return res.status(404).json({ error: 'Fichier introuvable' });
  const dir = requestDir(r.number);
  const full = path.join(dir, rel);
  if (!full.startsWith(dir + path.sep) || !existsSync(full)) return res.status(404).json({ error: 'Fichier introuvable' });
  if (req.query.dl === '1') return res.download(full, rel.replaceAll('/', '_'));
  res.sendFile(full);
});
