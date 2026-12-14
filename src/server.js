import express from 'express';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import path from 'node:path';
import { config, assertConfig, ROOT } from './config.js';
import { api } from './routes/api.js';
import { admin } from './routes/admin.js';

assertConfig();

const app = express();
app.disable('x-powered-by');
if (config.trustProxy) app.set('trust proxy', config.trustProxy);

app.use(helmet({
  contentSecurityPolicy: {
    useDefaults: true,
    directives: {
      'default-src': ["'self'"],
      // GSAP + Three.js (cdnjs), Google Fonts et images Unsplash
      'script-src': ["'self'", 'https://cdnjs.cloudflare.com'],
      'script-src-attr': ["'none'"],
      'style-src': ["'self'", 'https://fonts.googleapis.com'],
      'style-src-attr': ["'unsafe-inline'"],
      // blob: = photos choisies par le client, affichées localement (jamais envoyées telles quelles)
      'img-src': ["'self'", 'data:', 'blob:', 'https://images.unsplash.com'],
      'media-src': ["'self'"],
      'font-src': ["'self'", 'https://fonts.gstatic.com'],
      'connect-src': ["'self'"],
      'form-action': ["'self'"],
      'frame-ancestors': ["'none'"],
      'upgrade-insecure-requests': config.isProd ? [] : null,
    },
  },
  strictTransportSecurity: config.isProd ? { maxAge: 63072000, includeSubDomains: true } : false,
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
}));
app.use((_req, res, next) => {
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  next();
});

app.use('/api', rateLimit({ windowMs: 60_000, limit: 120, standardHeaders: 'draft-8', legacyHeaders: false }), api);
app.use(express.json({ limit: '50kb' }));
app.use('/admin/api', admin);

app.get('/admin', (_req, res) => res.sendFile(path.join(ROOT, 'public', 'admin.html')));
// Anciennes pages de commande / paiement : il n'y a plus de paiement sur le site
app.get(['/commande', '/commande.html', '/merci', '/merci.html'], (_req, res) => res.redirect(302, '/#bracelets'));
app.use(express.static(path.join(ROOT, 'public'), {
  extensions: ['html'],
  maxAge: config.isProd ? '1h' : 0,
}));

app.use('/api', (_req, res) => res.status(404).json({ error: 'Introuvable' }));
app.use((_req, res) => res.status(404).sendFile(path.join(ROOT, 'public', '404.html')));

// Gestionnaire d'erreurs : jamais de détails techniques côté client.
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, _next) => {
  const status = err.status ?? err.statusCode ?? 500;
  if (status >= 500) console.error(`[error] ${req.method} ${req.path}`, err);
  let message = 'Une erreur est survenue, réessaie dans un instant.';
  if (err.type === 'entity.too.large') message = 'Maquette trop lourde : réduis le nombre de bracelets par envoi.';
  else if (err.type === 'entity.parse.failed') message = 'Requête invalide.';
  else if (err.expose && typeof err.message === 'string') message = err.message;
  res.status(status).json({ error: message });
});

if (process.env.NODE_TEST !== '1') {
  app.listen(config.port, () => {
    console.log(`✦ ${config.shopName} en ligne sur ${config.baseUrl} (port ${config.port})`);
  });
}

export default app;
