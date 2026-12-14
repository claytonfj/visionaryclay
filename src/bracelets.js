/**
 * Bracelets Bazo personnalisés : réception de la maquette envoyée par le client.
 *
 * Le navigateur compose lui-même les fichiers d'impression (mêmes cotes que
 * l'outil Custom Cover) : planche PNG 300 dpi + JPEG pour le PDF, chaque tuile
 * 01..12 en JPEG 1200 dpi, et une capture de l'aperçu 3D. Le serveur
 * vérifie tout (types, tailles, format de la planche), range les fichiers dans
 * data/bracelets/<numéro>/, fabrique le PDF à la taille exacte en mm, puis
 * envoie la demande par email au vendeur. Aucun paiement sur le site.
 */
import { randomInt } from 'node:crypto';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { config, offers } from './config.js';
import { db } from './db.js';
import { jpegInfo, sheetPdf } from './pdf.js';
import { sendOwnerBraceletRequest, sendCustomerBraceletConfirmation } from './email.js';

const B = offers.bracelet;

/** Planche d'impression (mm) — partagée avec le navigateur via /api/offers. */
export const SHEET = {
  tiles: B.tiles,
  tileW: B.tileWidthMm,
  tileH: B.tileHeightMm,
  gap: 0,          // tuiles collées les unes aux autres dans une bande
  bleed: 0,        // pas de fond perdu : les tuiles se touchent, l'image s'arrête au trait de coupe
  pitch: 22,       // pas vertical entre 2 bandes
  top: 8,          // marge haute / basse
  pageW: 210,      // largeur A4 ; la hauteur dépend du nombre de bracelets
  markOffset: 0.8,
  markLen: 2.5,
  dpi: 300,        // planche PNG / PDF
  tileDpi: 1200,   // tuiles individuelles (utilisées pour le PDF)
};
export const sheetHeightMm = (n) => SHEET.top * 2 + (n - 1) * SHEET.pitch + SHEET.tileH;

export const COLOR_LABEL = Object.fromEntries(B.colors.map((c) => [c.value, c.label]));

// ── Prix (indicatif : affiché et repris dans l'email, rien n'est encaissé ici) ──

// Bracelets seuls : prix unitaire, prix trio ; un pack « bracelets seuls » au nombre
// exact (ex. CREW ×5) s'applique s'il est moins cher.
export function autoPrice(n) {
  const trios = Math.floor(n / B.trio.qty);
  const priceCents = trios * B.trio.priceCents + (n % B.trio.qty) * B.priceCents;
  const pack = offers.bundles.find((x) => !x.cds && x.bracelets === n && x.priceCents < priceCents);
  return { priceCents: pack ? pack.priceCents : priceCents, fullPriceCents: n * B.priceCents, pack };
}

export function quote(bundleId, n) {
  const b = offers.bundles.find((x) => x.id === bundleId && x.cds > 0);
  if (!b) {
    const { pack, ...p } = autoPrice(n);
    const label = `${pack ? `${pack.name} — ` : ''}${n === 1 ? '1 bracelet' : `${n} bracelets`}`;
    return { id: pack?.id ?? 'auto', label, cds: 0, ...p };
  }
  if (b.bracelets !== n) return { error: `Le pack ${b.name} contient ${b.bracelets} bracelet${b.bracelets > 1 ? 's' : ''} : tu en as créé ${n}.` };
  return { id: b.id, label: `${b.name} — ${b.contents}`, cds: b.cds, priceCents: b.priceCents, fullPriceCents: b.fullPriceCents };
}

// ── Validation ──

const dataUrl = (mime, maxBytes) => z.string().max(Math.ceil(maxBytes * 4 / 3) + 64)
  .refine((s) => s.startsWith(`data:${mime};base64,`), 'Fichier invalide');

const fileName = z.string().trim().max(120).transform((s) => s.replace(/[\u0000-\u001f]/g, ''));

export const requestSchema = z.object({
  firstName: z.string().trim().min(1, 'Indique ton prénom').max(60),
  email: z.string().trim().max(160).email('Email invalide'),
  social: z.string().trim().max(80).optional().default(''),
  message: z.string().trim().max(1000).optional().default(''),
  bundleId: z.string().max(40),
  bracelets: z.array(z.object({
    color: z.enum(B.colors.map((c) => c.value)),
    tiles: z.array(fileName).length(B.tiles),
  })).min(1).max(B.maxPerRequest),
  files: z.object({
    sheetPng: dataUrl('image/png', 8_000_000),
    sheetJpg: dataUrl('image/jpeg', 6_000_000),
    preview: dataUrl('image/jpeg', 1_500_000).optional(),
    tiles: z.array(z.array(dataUrl('image/jpeg', 3_000_000)).length(B.tiles)).min(1).max(B.maxPerRequest),
  }),
});

const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const pngSize = (buf) => (buf.length > 24 && buf.subarray(0, 8).equals(PNG_SIG)
  ? { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) } : null);

function decode(url) {
  return Buffer.from(url.slice(url.indexOf(',') + 1), 'base64');
}

const badRequest = (message) => Object.assign(new Error(message), { status: 400, expose: true });

/** Vérifie que l'image a bien les proportions de la planche attendue (±1,5 %). */
function checkRatio(size, wMm, hMm, what) {
  if (!size) throw badRequest(`${what} illisible`);
  const expected = wMm / hMm, got = size.width / size.height;
  if (Math.abs(got - expected) / expected > 0.015) throw badRequest(`${what} : format inattendu, recharge la page et réessaie.`);
  const dpi = size.width / (wMm / 25.4);
  if (dpi < 150) throw badRequest(`${what} : résolution trop faible.`);
}

// ── Numéro lisible : BZ-261209-K7QX ──

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function newNumber() {
  const d = new Date();
  const date = `${String(d.getFullYear()).slice(2)}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  return `BZ-${date}-${Array.from({ length: 4 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('')}`;
}

const pad = (n) => String(n).padStart(2, '0');
export const braceletFolder = (i, color) => `B${i + 1}-${(COLOR_LABEL[color] ?? color).toLowerCase()}`;

export function requestDir(number) {
  if (!/^BZ-\d{6}-[A-Z2-9]{4}$/.test(number)) throw new Error('Numéro invalide');
  return path.join(config.uploadsDir, number);
}

/** Enregistre la demande, ses fichiers, puis envoie les emails. */
export async function createBraceletRequest(input) {
  const data = input;
  const n = data.bracelets.length;
  if (data.files.tiles.length !== n) throw badRequest('Il manque des tuiles.');

  const q = quote(data.bundleId, n);
  if (!q) throw badRequest('Formule inconnue.');
  if (q.error) throw badRequest(q.error);

  // Décodage + contrôles
  const pageH = sheetHeightMm(n);
  const sheetPng = decode(data.files.sheetPng);
  const sheetJpg = decode(data.files.sheetJpg);
  checkRatio(pngSize(sheetPng), SHEET.pageW, pageH, 'Planche PNG');
  const jInfo = jpegInfo(sheetJpg);
  checkRatio(jInfo, SHEET.pageW, pageH, 'Planche PDF');
  const tileW = SHEET.tileW + 2 * SHEET.bleed, tileH = SHEET.tileH + 2 * SHEET.bleed;
  const tiles = data.files.tiles.map((row, b) => row.map((url, k) => {
    const buf = decode(url);
    checkRatio(jpegInfo(buf), tileW, tileH, `Bracelet ${b + 1}, tuile ${k + 1}`);
    return buf;
  }));
  const preview = data.files.preview ? decode(data.files.preview) : null;
  if (preview && !jpegInfo(preview)) throw badRequest('Aperçu invalide');

  // Numéro unique + dossier
  let number, dir;
  for (let attempt = 0; attempt < 5 && !dir; attempt++) {
    number = newNumber();
    const exists = db.prepare('SELECT 1 FROM bracelet_requests WHERE number = ?').get(number);
    if (!exists) dir = requestDir(number);
  }
  if (!dir) throw new Error('Impossible de générer un numéro');

  const files = [];
  const save = (rel, buf) => {
    const full = path.join(dir, rel);
    mkdirSync(path.dirname(full), { recursive: true });
    writeFileSync(full, buf);
    files.push(rel);
  };

  const sizeLabel = `${String(SHEET.tileW).replace('.', ',')}x${SHEET.tileH}mm`;
  // PDF vectoriel construit à partir des tuiles 1200 dpi (pas de la planche 300 dpi)
  const pdf = sheetPdf(tiles, { ...SHEET, pageH }, `Bracelets Bazo ${number}`);
  try {
    save(`planche-${number}.pdf`, pdf);
    save(`planche-${number}.png`, sheetPng);
    if (preview) save('apercu-3d.jpg', preview);
    tiles.forEach((row, b) => row.forEach((buf, k) => {
      save(`${braceletFolder(b, data.bracelets[b].color)}/${pad(k + 1)}-tuile-${sizeLabel}.jpg`, buf);
    }));
    const manifest = [
      `Demande ${number} — ${data.firstName} <${data.email}>${data.social ? ` — ${data.social}` : ''}`,
      `Formule : ${q.label}`,
      `Planche : ${SHEET.pageW} x ${pageH} mm, ${n} bande(s) de ${SHEET.tiles} tuiles collées de ${String(SHEET.tileW).replace('.', ',')} x ${SHEET.tileH} mm, traits de coupe inclus.`,
      'Imprimer à 100 % / taille réelle (pas « ajuster à la page »).',
      '',
      ...data.bracelets.flatMap((br, b) => [
        `Bracelet ${b + 1} (bande B${b + 1}) — ${COLOR_LABEL[br.color]} :`,
        ...br.tiles.map((name, k) => `  Tuile ${pad(k + 1)} : ${name || '(image)'}`),
        '',
      ]),
    ].join('\n');
    save('LISEZ-MOI.txt', Buffer.from(manifest, 'utf8'));
  } catch (err) {
    rmSync(dir, { recursive: true, force: true });
    throw err;
  }

  const res = db.prepare(`INSERT INTO bracelet_requests
      (number, first_name, email, social, message, bundle_id, bundle_label, bracelets_json, files_json, price_cents, full_price_cents)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(number, data.firstName, data.email, data.social, data.message, q.id, q.label,
      JSON.stringify(data.bracelets), JSON.stringify(files), q.priceCents, q.fullPriceCents);
  const id = Number(res.lastInsertRowid);

  await notify(id);
  return { number, priceCents: q.priceCents, fullPriceCents: q.fullPriceCents, label: q.label, cds: q.cds };
}

export const getRequest = (id) => db.prepare('SELECT * FROM bracelet_requests WHERE id = ?').get(id);

/** Emails (idempotent : relançable depuis l'admin si le SMTP a échoué). */
export async function notify(id) {
  const r = getRequest(id);
  if (!r) return;
  const dir = requestDir(r.number);
  const errors = [];
  if (!r.owner_email_sent) {
    try {
      await sendOwnerBraceletRequest(r, dir);
      db.prepare('UPDATE bracelet_requests SET owner_email_sent = 1 WHERE id = ?').run(id);
    } catch (err) { errors.push(`email vendeur : ${err.message}`); }
  }
  if (!r.customer_email_sent) {
    try {
      await sendCustomerBraceletConfirmation(r, dir);
      db.prepare('UPDATE bracelet_requests SET customer_email_sent = 1 WHERE id = ?').run(id);
    } catch (err) { errors.push(`email client : ${err.message}`); }
  }
  db.prepare('UPDATE bracelet_requests SET last_error = ? WHERE id = ?').run(errors.length ? errors.join(' · ').slice(0, 500) : null, id);
  if (errors.length) console.error(`[bracelet ${r.number}]`, errors.join(' · '));
}

/** Données publiques pour le navigateur. */
export function publicOffers() {
  return {
    bracelet: { priceCents: B.priceCents, trio: B.trio, colors: B.colors, maxPerRequest: B.maxPerRequest },
    sheet: SHEET,
    media: offers.media,
    bundles: offers.bundles.map(({ proposal, ...b }) => b),
  };
}
