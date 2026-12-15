// Teste l'envoi complet d'une maquette de bracelet : validation, fichiers, PDF, base, admin.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const tmp = mkdtempSync(path.join(tmpdir(), 'vc-test-'));
process.env.NODE_TEST = '1';
process.env.DB_PATH = ':memory:';
process.env.UPLOADS_DIR = tmp;
process.env.ADMIN_PASSWORD = 'test-password-123456';
process.env.SESSION_SECRET = 'x'.repeat(40);
process.env.SMTP_HOST = '';

const { default: app } = await import('../src/server.js');
const { SHEET, sheetHeightMm, autoPrice } = await import('../src/bracelets.js');
const { jpegInfo } = await import('../src/pdf.js');
const { config } = await import('../src/config.js');
const ORIGIN = new URL(config.baseUrl).origin;

let server, base;
before(async () => {
  server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => { server.close(); rmSync(tmp, { recursive: true, force: true }); });

// Images factices : seules les en-têtes (dimensions) sont lues par le serveur
function fakePng(w, h) {
  const b = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0);
  b.writeUInt32BE(13, 8); b.write('IHDR', 12, 'latin1');
  b.writeUInt32BE(w, 16); b.writeUInt32BE(h, 20);
  return `data:image/png;base64,${b.toString('base64')}`;
}
function fakeJpeg(w, h) {
  const sof = Buffer.from([0xff, 0xc0, 0x00, 0x11, 0x08, h >> 8, h & 255, w >> 8, w & 255, 0x03, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1]);
  return `data:image/jpeg;base64,${Buffer.concat([Buffer.from([0xff, 0xd8]), sof, Buffer.from([0xff, 0xd9])]).toString('base64')}`;
}

function payload(n, extra = {}) {
  const k = SHEET.dpi / 25.4, kt = SHEET.tileDpi / 25.4;
  const W = Math.round(SHEET.pageW * k), H = Math.round(sheetHeightMm(n) * k);
  const tw = Math.round((SHEET.tileW + 2 * SHEET.bleed) * kt), th = Math.round((SHEET.tileH + 2 * SHEET.bleed) * kt);
  return {
    firstName: 'Léa', email: 'lea@example.com', social: '@lea', message: 'Merci !', bundleId: 'auto',
    bracelets: Array.from({ length: n }, (_, i) => ({ color: i % 2 ? 'white' : 'black', tiles: Array.from({ length: 12 }, (_, j) => `photo-${j + 1}.jpg`) })),
    files: {
      sheetPng: fakePng(W, H),
      sheetJpg: fakeJpeg(W, H),
      preview: fakeJpeg(900, 600),
      tiles: Array.from({ length: n }, () => Array.from({ length: 12 }, () => fakeJpeg(tw, th))),
    },
    ...extra,
  };
}

const post = (body) => fetch(`${base}/api/bracelets`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

test('offres publiques', async () => {
  const res = await fetch(`${base}/api/offers`);
  assert.equal(res.status, 200);
  const o = await res.json();
  assert.equal(o.bracelet.priceCents, 1500);
  assert.equal(o.bracelet.trio.priceCents, 4000);
  assert.equal(o.sheet.tiles, 12);
  assert.ok(o.bundles.length >= 2);
  assert.ok(!('proposal' in o.bundles[0]));
});

test('maquette 3 bracelets → prix trio, fichiers et PDF à la bonne taille', async () => {
  const res = await post(payload(3));
  const data = await res.json();
  assert.equal(res.status, 201, JSON.stringify(data));
  assert.match(data.number, /^BZ-\d{6}-[A-Z2-9]{4}$/);
  assert.equal(data.priceCents, 4000);
  assert.equal(data.fullPriceCents, 4500);

  const dir = path.join(tmp, data.number);
  const pdf = readFileSync(path.join(dir, `planche-${data.number}.pdf`), 'latin1');
  assert.ok(pdf.startsWith('%PDF-1.4'));
  const box = /\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/.exec(pdf);
  assert.ok(Math.abs(Number(box[1]) - 210 * 72 / 25.4) < 0.01, 'largeur 210 mm');
  assert.ok(Math.abs(Number(box[2]) - sheetHeightMm(3) * 72 / 25.4) < 0.01, 'hauteur selon 3 bandes');
  assert.ok(existsSync(path.join(dir, 'B1-noir', '01-tuile-9,5x13mm.jpg')));
  assert.ok(existsSync(path.join(dir, 'B2-blanc', '12-tuile-9,5x13mm.jpg')));
  assert.ok(existsSync(path.join(dir, 'apercu-3d.jpg')));
  const readme = readFileSync(path.join(dir, 'LISEZ-MOI.txt'), 'utf8');
  assert.match(readme, /Tuile 01 : photo-1\.jpg/);
});

test('prix le plus bas : packs combinés', () => {
  const at = (n) => autoPrice(n);
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 8, 10].map((n) => at(n).priceCents),
    [1500, 3000, 4000, 5500, 6000, 7500, 9000, 10000, 12000]);
  assert.equal(at(6).name, 'CREW + 1');
  assert.equal(at(8).name, 'CREW + TRIO');
  assert.equal(at(10).name, 'CREW ×2');
  assert.equal(at(1).name, null);
});

test('5 bracelets → pack CREW appliqué automatiquement', async () => {
  const res = await post(payload(5));
  const data = await res.json();
  assert.equal(res.status, 201, JSON.stringify(data));
  assert.equal(data.priceCents, 6000);
});

test('bundle CD : nombre de bracelets vérifié', async () => {
  const bad = await post(payload(2, { bundleId: 'pack-artiste' }));
  assert.equal(bad.status, 400);
  assert.match((await bad.json()).error, /1 bracelet/);
  const ok = await post(payload(1, { bundleId: 'pack-artiste' }));
  const d = await ok.json();
  assert.equal(ok.status, 201);
  assert.equal(d.priceCents, 22500);
  assert.equal(d.cds, 10);
});

test('refus : mauvais format de planche, tuile manquante, email invalide', async () => {
  const p = payload(1);
  p.files.sheetPng = fakePng(1000, 1000);
  assert.equal((await post(p)).status, 400);

  const q = payload(1);
  q.files.tiles[0].pop();
  assert.equal((await post(q)).status, 400);

  assert.equal((await post(payload(1, { email: 'pas-un-email' }))).status, 400);
});

test('admin : liste, fichiers protégés, statut', async () => {
  assert.equal((await fetch(`${base}/admin/api/requests`)).status, 401);
  const login = await fetch(`${base}/admin/api/login`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: ORIGIN }, body: JSON.stringify({ password: process.env.ADMIN_PASSWORD }) });
  assert.equal(login.status, 200);
  const cookie = login.headers.get('set-cookie').split(';')[0];
  const list = await (await fetch(`${base}/admin/api/requests`, { headers: { cookie } })).json();
  assert.ok(list.requests.length >= 3);
  const r = list.requests.at(-1);
  assert.equal(r.status, 'new');

  const f = await fetch(`${base}/admin/api/requests/${r.id}/files/${r.files.find((x) => x.endsWith('.pdf'))}`, { headers: { cookie } });
  assert.equal(f.status, 200);
  const traversal = await fetch(`${base}/admin/api/requests/${r.id}/files/..%2F..%2Fsrc%2Fconfig.js`, { headers: { cookie } });
  assert.equal(traversal.status, 404);

  const st = await fetch(`${base}/admin/api/requests/${r.id}/status`, { method: 'POST', headers: { cookie, 'Content-Type': 'application/json', Origin: ORIGIN }, body: JSON.stringify({ status: 'paid' }) });
  assert.equal(st.status, 200);
});

test('jpegInfo lit les dimensions', () => {
  const buf = Buffer.from(fakeJpeg(321, 123).split(',')[1], 'base64');
  assert.deepEqual(jpegInfo(buf), { width: 321, height: 123, components: 3 });
});
