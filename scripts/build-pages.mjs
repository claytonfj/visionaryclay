// Fabrique dist/ : version statique du site pour GitHub Pages (sans serveur ni admin).
//   npm run build:pages            → https://<compte>.github.io/visionaryclay/
//   BASE_PATH=/ npm run build:pages → domaine personnalisé
import { cpSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { publicOffersFrom } from '../src/public-offers.js';

const ROOT = path.join(import.meta.dirname, '..');
const DIST = path.join(ROOT, 'dist');
const BASE = process.env.BASE_PATH ?? '/visionaryclay/';
// admin = serveur uniquement ; Fond.png = 32 Mo, utilisé nulle part
const SKIP = new Set(['.DS_Store', 'admin.html', 'admin.js', 'Fond.png']);

rmSync(DIST, { recursive: true, force: true });
cpSync(path.join(ROOT, 'public'), DIST, { recursive: true, filter: (src) => !SKIP.has(path.basename(src)) });

const offers = JSON.parse(readFileSync(path.join(ROOT, 'config/offers.json'), 'utf8'));
writeFileSync(path.join(DIST, 'offers.json'), JSON.stringify(publicOffersFrom(offers)));

// Textes qui décrivent l'envoi automatique : sans serveur, le client envoie lui-même son PDF.
// Chaque texte doit exister exactement une fois, sinon la fabrication échoue.
const TEXTS = {
  'index.html': [
    ['En un clic. Je reçois directement le fichier d\'impression, au bon format et dans ton ordre. Tu reçois un email de confirmation.',
      'Le site prépare ton fichier d\'impression PDF, au bon format et dans ton ordre. Tu me l\'envoies par mail.'],
    ['Je reçois ta maquette prête à imprimer et je te recontacte pour le règlement. Rien n\'est payé ici.',
      'Le site prépare ton PDF, puis tu me l\'envoies par mail. Je te recontacte pour le règlement. Rien n\'est payé ici.'],
    ['id="sf-submit">✦ Envoyer ma maquette<', 'id="sf-submit">✦ Préparer mon fichier<'],
    ['MAQUETTE ENVOYÉE ✦', 'DERNIÈRE ÉTAPE ✦'],
    ['Merci ! Je reviens vers toi très vite pour le règlement et la livraison. Un email de confirmation vient de partir.',
      'Ton PDF est prêt, mais je ne l\'ai pas encore reçu : envoie-le-moi par mail <b>en pièce jointe</b> à contact.visionaryclay@gmail.com.'],
    ['<img class="bz-done-img" id="sd-img"', `<div class="sd-actions">
        <a class="btn-outline gate-ok" id="sd-download" href="#">1. Télécharger le PDF</a>
        <a class="btn-primary gate-ok" id="sd-mail" href="#">2. Ouvrir le mail et joindre le PDF</a>
        <button type="button" class="btn-outline gate-ok" id="sd-share" hidden>Ou partager le PDF directement</button>
        <button type="button" class="btn-outline gate-ok" id="sd-copy">Copier le message</button>
      </div>
      <img class="bz-done-img" id="sd-img"`],
  ],
  'cgv.html': [
    ['le client crée sa maquette et l\'envoie depuis le site ; il reçoit un email avec son numéro de demande.',
      'le client crée sa maquette sur le site, qui prépare un fichier PDF et un numéro de demande ; il envoie ce fichier au vendeur par email.'],
  ],
  'mentions-legales.html': [
    ['<span class="todo">Nom, adresse et téléphone de l\'hébergeur</span>.',
      'GitHub, Inc. (GitHub Pages), 88 Colin P. Kelly Jr. Street, San Francisco, CA 94107, États-Unis — <a href="https://support.github.com" target="_blank" rel="noopener">support.github.com</a>. GitHub peut enregistrer l\'adresse IP des visiteurs pour des raisons de sécurité.'],
    ['Données collectées : prénom,', 'Le site n\'enregistre aucune donnée : ta maquette est préparée dans ton navigateur. Données reçues quand tu m\'écris : prénom,'],
    ['tant que tu n\'envoies pas ta maquette.', 'tant que tu ne m\'envoies pas toi-même le PDF.'],
  ],
};

for (const file of readdirSync(DIST).filter((f) => f.endsWith('.html'))) {
  let html = readFileSync(path.join(DIST, file), 'utf8');
  for (const [from, to] of TEXTS[file] ?? []) {
    const n = html.split(from).length - 1;
    if (n !== 1) throw new Error(`${file} : texte trouvé ${n} fois au lieu d'une : « ${from.slice(0, 60)} »`);
    html = html.replace(from, () => to);
  }
  html = html.replace('<html lang="fr">', '<html lang="fr" data-static>')
    .replace(/(href|src)="\/(?!\/)/g, `$1="${BASE}`);
  if (!html.includes('data-static')) throw new Error(`${file} : balise <html> inattendue`);
  writeFileSync(path.join(DIST, file), html);
}
writeFileSync(path.join(DIST, '.nojekyll'), '');
console.log(`dist/ prêt (base ${BASE})`);
