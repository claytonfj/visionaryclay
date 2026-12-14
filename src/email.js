import nodemailer from 'nodemailer';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { config, ROOT } from './config.js';

const smtpReady = Boolean(config.smtp.host);

const transport = smtpReady
  ? nodemailer.createTransport({
      host: config.smtp.host,
      port: config.smtp.port,
      secure: config.smtp.secure,
      auth: config.smtp.user ? { user: config.smtp.user, pass: config.smtp.pass } : undefined,
    })
  : nodemailer.createTransport({ jsonTransport: true });

const outbox = path.join(ROOT, 'data', 'mails');

// Logo joint au mail (Content-ID) : s'affiche même sans accès au site (localhost, images bloquées…).
const LOGO_PATH = path.join(ROOT, 'public', 'assets', 'images', 'logo-email.png');
const LOGO_CID = 'logo@visionaryclay';

async function send({ to, subject, html, text, attachments, replyTo }) {
  const from = config.smtp.from || `${config.shopName} <no-reply@localhost>`;
  const logo = { filename: 'logo.png', path: LOGO_PATH, cid: LOGO_CID };
  const info = await transport.sendMail({ from, to, subject, html, text, attachments: [logo, ...(attachments ?? [])], replyTo });
  if (!smtpReady) {
    // Dev : pas de SMTP → l'email est enregistré dans data/mails pour prévisualisation.
    mkdirSync(outbox, { recursive: true });
    const file = path.join(outbox, `${Date.now()}-${subject.replace(/[^a-z0-9]+/gi, '_').slice(0, 50)}.html`);
    let preview = html.replaceAll(`cid:${LOGO_CID}`, path.relative(outbox, LOGO_PATH));
    for (const a of attachments ?? []) if (a.cid && a.path) preview = preview.replaceAll(`cid:${a.cid}`, path.relative(outbox, a.path));
    writeFileSync(file, `<!-- To: ${to} | Subject: ${subject} -->\n${preview}`);
    console.log(`[mail] (SMTP non configuré) "${subject}" → ${to} — aperçu : ${path.relative(ROOT, file)}`);
  }
  return info;
}

// ── Helpers ──────────────────────────────────────────────────────────────────

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const euros = (cents) => `${(cents / 100).toFixed(2).replace('.', ',')} €`;

// Charte VisionaryClay : noir #080808, or #FFD700. Tables + styles inline = compatible Gmail/Outlook/Apple Mail.
const GOLD = '#FFD700';
const PANEL = '#141414';
const MUTED = '#9a9a9a';

function layout(title, body) {
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="color-scheme" content="dark"><title>${esc(title)}</title></head>
<body style="margin:0;background:#080808;font-family:Helvetica,Arial,sans-serif;color:#ffffff">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#080808;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#0f0f0f;border:1px solid #2a2a2a;border-radius:18px;overflow:hidden">
<tr><td align="center" style="padding:26px 24px 18px;border-bottom:1px solid #2a2a2a"><img src="cid:${LOGO_CID}" width="220" alt="${esc(config.shopName)}" style="display:block;width:220px;max-width:70%;height:auto;border:0"></td></tr>
<tr><td style="padding:26px 24px;font-size:15px;line-height:1.6;color:#e8e8e8">${body}</td></tr>
<tr><td style="padding:16px 24px;border-top:1px solid #2a2a2a;font-size:12px;color:${MUTED}">${esc(config.shopName)} — CD, DVD & bracelets Bazo sur mesure · <a href="${esc(config.baseUrl)}" style="color:${GOLD};text-decoration:none">${esc(config.baseUrl.replace(/^https?:\/\//, ''))}</a></td></tr>
</table></td></tr></table></body></html>`;
}

const h1 = (t) => `<h1 style="font-family:Impact,'Arial Narrow Bold',sans-serif;font-weight:normal;font-size:30px;letter-spacing:1px;margin:0 0 10px;color:#ffffff">${t}</h1>`;
const button = (href, label) => `<a href="${esc(href)}" style="display:inline-block;background:${GOLD};color:#080808;padding:13px 26px;border-radius:100px;text-decoration:none;font-weight:bold;font-size:13px;letter-spacing:1.5px;text-transform:uppercase">${label}</a>`;

function infoBox(title, html) {
  return `<div style="background:${PANEL};border:1px solid #2a2a2a;border-radius:12px;padding:14px 16px;margin:18px 0;font-size:14px;color:#e8e8e8"><span style="font-family:'Courier New',monospace;font-size:11px;letter-spacing:2px;text-transform:uppercase;color:${GOLD}">${title}</span><br>${html}</div>`;
}

const COLOR = { black: 'Noir', white: 'Blanc' };
const priceLine = (r) => (r.full_price_cents > r.price_cents
  ? `<b style="color:${GOLD}">${euros(r.price_cents)}</b> <s style="color:${MUTED}">${euros(r.full_price_cents)}</s>`
  : `<b style="color:${GOLD}">${euros(r.price_cents)}</b>`);

function braceletsList(r) {
  const bracelets = JSON.parse(r.bracelets_json);
  return bracelets.map((b, i) => `<b>Bracelet ${i + 1}</b> (bande B${i + 1}) — ${COLOR[b.color] ?? esc(b.color)}<br>
    <span style="font-size:12px;color:${MUTED}">${b.tiles.map((t, k) => `${k + 1}. ${esc(t || 'image')}`).join(' · ')}</span>`).join('<br><br>');
}

const previewImg = (has) => (has
  ? `<p style="text-align:center;margin:18px 0"><img src="cid:apercu@visionaryclay" width="512" alt="Aperçu 3D" style="display:block;width:100%;max-width:512px;height:auto;border-radius:12px;border:1px solid #2a2a2a;margin:0 auto"></p>`
  : '');

function previewAttachment(dir, files) {
  return files.includes('apercu-3d.jpg')
    ? [{ filename: 'apercu-3d.jpg', path: path.join(dir, 'apercu-3d.jpg'), cid: 'apercu@visionaryclay' }]
    : [];
}

const contactLinks = () => `<a href="https://www.instagram.com/visionary_clay" style="color:${GOLD}">Instagram @visionary_clay</a> · <a href="https://www.tiktok.com/@visionary_clay" style="color:${GOLD}">TikTok @visionary_clay</a>`;

/** Au vendeur : la maquette prête à envoyer à l'imprimerie (PDF seul en pièce jointe). */
export function sendOwnerBraceletRequest(r, dir) {
  const files = JSON.parse(r.files_json);
  const pdf = files.find((f) => f.endsWith('.pdf'));
  const n = JSON.parse(r.bracelets_json).length;
  const html = layout('Nouvelle maquette bracelet', `
    ${h1(`NOUVELLE MAQUETTE ${esc(r.number)}`)}
    <p><b>${esc(r.first_name)}</b><br><a href="mailto:${esc(r.email)}" style="color:${GOLD}">${esc(r.email)}</a>${r.social ? ` — ${esc(r.social)}` : ''}</p>
    ${infoBox('Formule', `${esc(r.bundle_label)}<br>${priceLine(r)} <span style="color:${MUTED}">(à régler avec le client)</span>`)}
    ${infoBox('Fichiers pour l’imprimerie', `En pièce jointe : <b>${esc(pdf)}</b> (taille réelle, traits de coupe : imprimer à 100 %).<br>
      ${n} bande${n > 1 ? 's' : ''} de 12 tuiles, dans l'ordre choisi par le client (tuile 1 à gauche).<br>
      <span style="color:${MUTED}">Les tuiles une par une (JPEG 1200 dpi) sont dans l'admin et dans data/bracelets/${esc(r.number)}/.</span>`)}
    ${infoBox('Bracelets', braceletsList(r))}
    ${r.message ? infoBox('Message du client', esc(r.message).replace(/\n/g, '<br>')) : ''}
    <p>${button(`${config.baseUrl}/admin`, 'Ouvrir l’admin')}</p>`);
  return send({
    to: config.ownerEmail,
    replyTo: r.email,
    subject: `✦ Maquette bracelet ${r.number} — ${r.first_name} (${euros(r.price_cents)})`,
    html,
    // Uniquement la maquette PDF (demande du vendeur) : pas d'aperçu ni de PNG joints.
    attachments: pdf ? [{ filename: pdf, path: path.join(dir, pdf), contentType: 'application/pdf' }] : [],
  });
}

/** Au client : accusé de réception (aucun paiement en ligne). */
export function sendCustomerBraceletConfirmation(r, dir) {
  const files = JSON.parse(r.files_json);
  const html = layout('Maquette reçue', `
    ${h1(`MERCI ${esc(r.first_name.toUpperCase())} !`)}
    <p>J'ai bien reçu la maquette de ton bracelet Bazo.</p>
    <p style="font-family:'Courier New',monospace;font-size:18px;background:#080808;border:1px solid ${GOLD};color:${GOLD};padding:12px 16px;border-radius:12px;letter-spacing:1px;text-align:center">N° de demande : <b>${esc(r.number)}</b></p>
    ${previewImg(files.includes('apercu-3d.jpg'))}
    ${infoBox('Ta formule', `${esc(r.bundle_label)}<br>${priceLine(r)}`)}
    ${infoBox('La suite', `Je vérifie ta maquette et je reviens vers toi très vite par email${r.social ? ' ou en DM' : ''} pour le règlement et la livraison.
      <b>Rien n'est à payer sur le site.</b>`)}
    <p style="color:${MUTED}">Une question ? Réponds à cet email ou écris-moi : ${contactLinks()}.</p>`);
  return send({
    to: r.email,
    replyTo: config.ownerEmail || undefined,
    subject: `Maquette ${r.number} reçue — ${config.shopName}`,
    html,
    text: `Merci ${r.first_name} ! Ta maquette ${r.number} est bien reçue. Je reviens vers toi pour le règlement et la livraison.`,
    attachments: previewAttachment(dir, files),
  });
}
