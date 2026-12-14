import 'dotenv/config';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const env = process.env;
const str = (key, fallback = '') => (env[key] ?? fallback).trim();
const int = (key, fallback) => {
  const n = Number.parseInt(env[key] ?? '', 10);
  return Number.isFinite(n) ? n : fallback;
};

const isProd = str('NODE_ENV') === 'production';

export const config = {
  isProd,
  port: int('PORT', 3000),
  baseUrl: str('BASE_URL', 'http://localhost:3000').replace(/\/+$/, ''),
  trustProxy: int('TRUST_PROXY', 0),
  shopName: str('SHOP_NAME', 'VisionaryClay'),
  // Reçoit les maquettes de bracelets (fichiers d'impression en pièce jointe)
  ownerEmail: str('SHOP_OWNER_EMAIL'),

  adminPassword: str('ADMIN_PASSWORD'),
  sessionSecret: str('SESSION_SECRET'),

  // Dossier où sont rangées les maquettes reçues (une sous-dossier par demande)
  uploadsDir: str('UPLOADS_DIR') || path.join(ROOT, 'data', 'bracelets'),

  smtp: {
    host: str('SMTP_HOST'),
    port: int('SMTP_PORT', 465),
    secure: str('SMTP_SECURE', '1') === '1',
    user: str('SMTP_USER'),
    pass: str('SMTP_PASS'),
    from: str('MAIL_FROM'),
  },
};

export const offers = JSON.parse(readFileSync(path.join(ROOT, 'config/offers.json'), 'utf8'));

/** Refuse de démarrer en production avec une config dangereuse ou incomplète. */
export function assertConfig() {
  const problems = [];
  if (isProd) {
    if (!config.baseUrl.startsWith('https://')) problems.push('BASE_URL doit être en https en production');
    if (config.adminPassword.length < 12) problems.push('ADMIN_PASSWORD trop court (12 caractères min.)');
    if (config.sessionSecret.length < 32) problems.push('SESSION_SECRET trop court (32 caractères min.)');
    if (!config.smtp.host) problems.push('SMTP_HOST manquant (réception des maquettes par email)');
    if (!config.ownerEmail) problems.push('SHOP_OWNER_EMAIL manquant');
  }
  if (problems.length) {
    const msg = `Configuration invalide :\n - ${problems.join('\n - ')}`;
    if (isProd) throw new Error(msg);
    console.warn(`⚠️  ${msg}\n(mode développement : démarrage quand même)`);
  }
}
