import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { ROOT } from './config.js';

const dbPath = process.env.DB_PATH || path.join(ROOT, 'data', 'shop.db');
if (dbPath !== ':memory:') mkdirSync(path.dirname(dbPath), { recursive: true });

export const db = new DatabaseSync(dbPath);

// Demandes de bracelets Bazo personnalisés (aucun paiement sur le site :
// le règlement se fait ensuite avec le client par DM / email).
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA busy_timeout = 5000;

  CREATE TABLE IF NOT EXISTS bracelet_requests (
    id                  INTEGER PRIMARY KEY AUTOINCREMENT,
    number              TEXT NOT NULL UNIQUE,
    status              TEXT NOT NULL DEFAULT 'new', -- new | contacted | paid | printing | done | cancelled
    first_name          TEXT NOT NULL,
    email               TEXT NOT NULL,
    social              TEXT NOT NULL DEFAULT '',
    message             TEXT NOT NULL DEFAULT '',
    bundle_id           TEXT NOT NULL,
    bundle_label        TEXT NOT NULL,
    bracelets_json      TEXT NOT NULL,
    files_json          TEXT NOT NULL,
    price_cents         INTEGER NOT NULL,
    full_price_cents    INTEGER NOT NULL,
    owner_email_sent    INTEGER NOT NULL DEFAULT 0,
    customer_email_sent INTEGER NOT NULL DEFAULT 0,
    last_error          TEXT,
    created_at          TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX IF NOT EXISTS idx_bracelet_requests_status ON bracelet_requests(status);
`);
