import { Router } from 'express';
import express from 'express';
import rateLimit from 'express-rate-limit';
import { requestSchema, createBraceletRequest, publicOffers } from '../bracelets.js';

export const api = Router();

const parse = (schema, body) => {
  const r = schema.safeParse(body);
  if (!r.success) {
    const err = new Error(r.error.issues?.[0]?.message ?? 'Données invalides');
    err.status = 400;
    err.expose = true;
    throw err;
  }
  return r.data;
};

api.get('/offers', (_req, res) => {
  res.set('Cache-Control', 'public, max-age=60');
  res.json(publicOffers());
});

// Envoi d'une maquette : fichiers d'impression encodés en base64 (≈ 2 à 15 Mo selon le nombre de bracelets)
const sendLimiter = rateLimit({ windowMs: 60 * 60_000, limit: 12, standardHeaders: 'draft-8', legacyHeaders: false,
  message: { error: 'Trop d’envois depuis ta connexion, réessaie dans une heure.' } });

api.post('/bracelets', sendLimiter, express.json({ limit: '120mb' }), async (req, res) => {
  const data = parse(requestSchema, req.body);
  const result = await createBraceletRequest(data);
  res.status(201).json(result);
});
