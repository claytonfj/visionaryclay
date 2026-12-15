# ✦ VisionaryClay — bracelets Bazo personnalisés + CD/DVD sur demande

Version **sans paiement en ligne**. L'ancienne boutique (Stripe + Boxtal) est sauvegardée dans
`~/Desktop/VisionaryClay-sauvegarde-avec-paiement-2026-12-09`.

## Ce que fait le site

| Étape | Qui s'en charge |
|---|---|
| Le client ajoute ses 12 images, les place dans l'ordre, recadre chaque tuile, choisit sa couleur de fond (logos PNG transparents), choisit noir ou blanc | Studio du site (tout reste dans son navigateur) |
| Il voit son bracelet en 3D (même visuel que l'outil Custom Cover CD/DVD), peut en créer plusieurs | Three.js |
| Il clique « Envoyer ma maquette » : prénom, email, pseudo Insta/TikTok, formule | Navigateur → serveur |
| Le serveur vérifie les fichiers, les range dans `data/bracelets/<n°>/`, fabrique le PDF à la taille exacte | Serveur |
| Tu reçois un email avec le **PDF prêt pour l'imprimerie** + le PNG 300 dpi + l'aperçu 3D | SMTP |
| Le client reçoit un accusé de réception avec son n° `BZ-…` | SMTP |
| Tu le recontactes (mail / DM) pour le règlement et la livraison, tu suis l'état dans `/admin` | Toi |

**CD / DVD :** plus de catalogue d'artistes. Toute demande passe par Instagram, TikTok ou mail (liens sur le site).

## Le fichier pour l'imprimerie

Mêmes cotes que la planche Bazo de Custom Cover :
- `planche-BZ-….pdf` : page de 210 mm de large, hauteur selon le nombre de bracelets, une bande de 12 tuiles par bracelet (B1, B2…), tuiles collées de 9,5 × 13 mm (sans espace ni fond perdu), traits de coupe. À imprimer à 100 %.
- `planche-BZ-….png` : la même planche en 300 dpi.
- `B1-noir/01-tuile-9,5x13mm.jpg` … `12-…` : chaque tuile seule, 1200 dpi (recalculée depuis la photo originale), dans l'ordre du client (tuile 1 = à gauche sur la planche).
- `LISEZ-MOI.txt` : client, formule, nom du fichier d'origine de chaque tuile.

Largeur de tuile différente (9 ou 9,5 mm) : change `tileWidthMm` dans `config/offers.json` puis redémarre.

## Prix et bundles

Tout est dans `config/offers.json` (prix en centimes) :
- bracelet 15 €, 3 pour 40 €, 5 pour 60 € (`bracelet.priceCents`, `bracelet.trio`) ;
- `bundles` : cartes de la section Bundles. Ceux marqués `"proposal": true` sont des propositions à valider.
  Un bundle « bracelets seuls » (ex. CREW ×5) s'applique tout seul : le studio prend toujours la combinaison de packs la moins chère.
  Les prix sont aussi écrits en dur dans `public/index.html` (défilant, intro du studio, FAQ, pied de page) et `public/cgv.html`.

Aucun prix n'est encaissé par le site : il est affiché, puis repris dans l'email.

## Démarrer en local

```bash
cd ~/Desktop/VisionaryClay
npm install
npm run dev      # http://localhost:3000
npm test         # teste l'envoi d'une maquette, le PDF, l'admin
```

Sans SMTP configuré, les emails sont enregistrés dans `data/mails/` (ouvrables dans le navigateur).

## Mise en ligne : GitHub Pages (version sans serveur)

Chaque `git push` sur `main` publie le site via `.github/workflows/pages.yml` : https://claytonfj.github.io/visionaryclay/
`npm run build:pages` fabrique la même version dans `dist/`. Pas d'admin ni d'email automatique : le PDF est
fabriqué dans le navigateur du client, qui l'envoie lui-même par mail. Les textes propres à cette version
sont dans `scripts/build-pages.mjs`.

## Mise en ligne avec serveur (envoi automatique + admin)

Hébergeur Node.js avec **disque persistant** (les maquettes et la base sont dans `data/`).
Variables : voir `.env.example` (`BASE_URL` en https, `ADMIN_PASSWORD`, `SESSION_SECRET`, `SMTP_*`, `SHOP_OWNER_EMAIL`).
Pense à remplir l'hébergeur dans `public/mentions-legales.html`.

## Admin

`/admin` : liste des maquettes, aperçu 3D, vignettes des tuiles, téléchargement PDF / PNG, statut
(nouvelle → client contacté → payée → à l'imprimerie → terminée), renvoi des emails si le SMTP a échoué.

## Structure

```
config/offers.json            prix, bundles, taille des tuiles
src/bracelets.js              réception d'une maquette (contrôles, fichiers, prix, emails)
src/pdf.js                    PDF à la taille exacte en mm
src/routes/api.js             /api/offers, /api/bracelets
src/routes/admin.js           /admin/api/*
public/index.html             le site
public/assets/js/bazo/        studio : bazo3d.js (vue 3D), render.js (tuiles + planche), studio.js (interface)
public/assets/css/bazo.css    styles studio + bundles
```
