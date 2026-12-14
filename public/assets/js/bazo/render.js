// ─── Bracelet Bazo : rendu des tuiles + fichiers d'impression ───────────────
// Cotes reprises de l'outil Custom Cover CD/DVD (planche de tuiles Bazo) :
// bandes de 12 tuiles, fond perdu autour de chaque tuile, traits de coupe hors
// image, page de 210 mm de large dont la hauteur dépend du nombre de bracelets.
// La géométrie exacte (SHEET) vient du serveur : /api/offers.

export const MAX_SRC = 1000; // px, côté le plus long des images gardées en mémoire (affichage)
const MAX_HI = 4096;          // px, plafond du décodage pleine résolution à l'export
export const DEFAULT_BG = '#ffffff'; // fond d'une tuile tant que le client n'en choisit pas

async function decode(file) {
  try {
    return await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Image illisible')); };
      img.src = url;
    });
  }
}

/**
 * Cherche de la transparence dans un canvas. Retourne null si l'image est opaque,
 * sinon la zone réellement dessinée, en fractions { x, y, w, h } : les marges
 * vides autour d'un logo sont ignorées pour qu'il se centre correctement.
 */
function visibleArea(c) {
  const { width: w, height: hh } = c;
  const px = c.getContext('2d').getImageData(0, 0, w, hh).data;
  let clear = 0, x0 = w, y0 = hh, x1 = -1, y1 = -1;
  for (let y = 0; y < hh; y++) {
    for (let x = 0; x < w; x++) {
      const a = px[(y * w + x) * 4 + 3];
      if (a < 250) clear++;
      if (a > 8) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  if (clear < w * hh * 0.005) return null;
  if (x1 < 0) return { x: 0, y: 0, w: 1, h: 1 }; // image entièrement transparente
  x0 = Math.max(0, x0 - 1); y0 = Math.max(0, y0 - 1);
  x1 = Math.min(w, x1 + 2); y1 = Math.min(hh, y1 + 2);
  return { x: x0 / w, y: y0 / hh, w: (x1 - x0) / w, h: (y1 - y0) / hh };
}

/**
 * Charge un fichier image → { canvas, name, w, h, file, crop }.
 * crop = zone visible d'une image transparente (null si l'image est opaque).
 * canvas = copie réduite pour l'affichage ; file = original, relu en pleine
 * résolution au moment de l'export (exportTiles) pour une qualité maximale.
 */
export async function loadImageFile(file) {
  const bmp = await decode(file);
  const iw = bmp.width, ih = bmp.height;
  if (!iw || !ih) throw new Error('Image illisible');
  const k = Math.min(1, MAX_SRC / Math.max(iw, ih));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(iw * k));
  c.height = Math.max(1, Math.round(ih * k));
  const g = c.getContext('2d');
  g.imageSmoothingQuality = 'high';
  g.drawImage(bmp, 0, 0, c.width, c.height);
  if (bmp.close) bmp.close();
  const crop = visibleArea(c);
  let canvas = c;
  if (crop) {
    canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(crop.w * c.width));
    canvas.height = Math.max(1, Math.round(crop.h * c.height));
    canvas.getContext('2d').drawImage(c, -Math.round(crop.x * c.width), -Math.round(crop.y * c.height));
  }
  return { canvas, name: (file.name || 'image').slice(0, 120), w: canvas.width, h: canvas.height, file, crop };
}

/** Zoom auquel l'image tient en entier dans la tuile (1 = la tuile est remplie). */
export function fitZoom(src, S) {
  const rx = (S.tileW + 2 * S.bleed) / src.w, ry = (S.tileH + 2 * S.bleed) / src.h;
  return Math.min(rx, ry) / Math.max(rx, ry);
}

/** Cadrage de départ : une photo remplit la tuile, un logo transparent est visible en entier avec une marge. */
export const defaultFraming = (src, S) => ({ zoom: src.crop ? fitZoom(src, S) * 0.85 : 1, panX: 0, panY: 0 });

/**
 * Position de l'image dans la boîte « fond perdu » d'une tuile (mm) :
 * zoom 1 = remplissage (cover), < 1 = le fond apparaît autour, recadrage pan ∈ [-1, 1].
 */
function placement(tile, S) {
  const bw = S.tileW + 2 * S.bleed, bh = S.tileH + 2 * S.bleed;
  const src = tile.src;
  const s = Math.max(bw / src.w, bh / src.h) * (tile.zoom || 1);
  const dw = src.w * s, dh = src.h * s;
  const x = (bw - dw) / 2 + (tile.panX || 0) * (dw - bw) / 2;
  const y = (bh - dh) / 2 + (tile.panY || 0) * (dh - bh) / 2;
  return { x, y, dw, dh, bw, bh };
}

/**
 * Dessine une tuile. area = 'bleed' (avec fond perdu, pour l'impression)
 * ou 'trim' (taille finie, pour l'aperçu). (ox, oy) = coin haut-gauche en px.
 */
export function drawTile(g, tile, S, ox, oy, pxPerMm, area = 'trim', emptyStyle = null) {
  const inset = area === 'trim' ? S.bleed : 0;
  const w = (area === 'trim' ? S.tileW : S.tileW + 2 * S.bleed) * pxPerMm;
  const h = (area === 'trim' ? S.tileH : S.tileH + 2 * S.bleed) * pxPerMm;
  g.save();
  g.beginPath(); g.rect(ox, oy, w, h); g.clip();
  if (!tile?.src) {
    if (emptyStyle) emptyStyle(g, ox, oy, w, h);
    else { g.fillStyle = '#ffffff'; g.fillRect(ox, oy, w, h); }
  } else {
    g.fillStyle = tile.bg || DEFAULT_BG; g.fillRect(ox, oy, w, h);
    const p = placement(tile, S);
    g.imageSmoothingQuality = 'high';
    g.drawImage(tile.src.canvas,
      ox + (p.x - inset) * pxPerMm, oy + (p.y - inset) * pxPerMm,
      p.dw * pxPerMm, p.dh * pxPerMm);
  }
  g.restore();
}

/** Convertit un déplacement en px (dans un aperçu « trim » de largeur viewW px) en variation de pan. */
export function panDelta(tile, S, dxPx, dyPx, viewW) {
  const pxPerMm = viewW / S.tileW;
  const p = placement(tile, S);
  const ox = p.dw - p.bw, oy = p.dh - p.bh;
  const clamp = (v) => Math.max(-1, Math.min(1, v));
  // ox / oy négatifs = image plus petite que la tuile : elle se déplace jusqu'aux bords
  return {
    panX: Math.abs(ox) > 0.0001 ? clamp((tile.panX || 0) + (dxPx / pxPerMm) * 2 / ox) : 0,
    panY: Math.abs(oy) > 0.0001 ? clamp((tile.panY || 0) + (dyPx / pxPerMm) * 2 / oy) : 0,
  };
}

export const sheetHeight = (S, n) => S.top * 2 + (n - 1) * S.pitch + S.tileH;
export const stripWidth = (S) => S.tiles * S.tileW + (S.tiles - 1) * S.gap;

/** Planche d'impression complète (toutes les bandes) au dpi demandé. */
export function buildSheet(bracelets, S, dpi = S.dpi) {
  const k = dpi / 25.4;
  const n = bracelets.length;
  const pageH = sheetHeight(S, n);
  const c = document.createElement('canvas');
  c.width = Math.round(S.pageW * k);
  c.height = Math.round(pageH * k);
  const g = c.getContext('2d');
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, c.width, c.height);

  const sw = stripWidth(S);
  const x0 = Math.round((S.pageW - sw) / 2 * 100) / 100;
  const rows = bracelets.map((b, i) => ({ y: S.top + i * S.pitch, x0, label: `B${i + 1}` }));

  // Tuiles avec fond perdu
  rows.forEach((r, i) => {
    bracelets[i].tiles.forEach((t, j) => {
      const xl = r.x0 + j * (S.tileW + S.gap);
      drawTile(g, t, S, (xl - S.bleed) * k, (r.y - S.bleed) * k, k, 'bleed');
    });
  });

  // Traits de coupe (hors fond perdu, jamais sur l'image) + repère de bande
  const off = S.bleed + S.markOffset, L = S.markLen;
  g.save();
  g.strokeStyle = '#555';
  g.lineWidth = Math.max(0.5, 0.12 * k);
  g.beginPath();
  rows.forEach((r) => {
    for (let j = 0; j < S.tiles; j++) {
      const xl = r.x0 + j * (S.tileW + S.gap);
      [xl, xl + S.tileW].forEach((x) => {
        g.moveTo(x * k, (r.y - off) * k); g.lineTo(x * k, (r.y - off - L) * k);
        g.moveTo(x * k, (r.y + S.tileH + off) * k); g.lineTo(x * k, (r.y + S.tileH + off + L) * k);
      });
    }
    const xa = r.x0, xb = r.x0 + sw;
    [r.y, r.y + S.tileH].forEach((y) => {
      g.moveTo((xa - off) * k, y * k); g.lineTo((xa - off - L) * k, y * k);
      g.moveTo((xb + off) * k, y * k); g.lineTo((xb + off + L) * k, y * k);
    });
  });
  g.stroke();
  g.fillStyle = '#888';
  g.font = `bold ${2.4 * k}px sans-serif`;
  g.textAlign = 'right';
  g.textBaseline = 'middle';
  rows.forEach((r) => g.fillText(r.label, (r.x0 - off - L - 1.2) * k, (r.y + S.tileH / 2) * k));
  g.restore();
  return c;
}

/** Une tuile seule avec son fond perdu, en JPEG (source = copie d'affichage). */
export function tileJpeg(tile, S, dpi = S.tileDpi) {
  const k = dpi / 25.4;
  const c = document.createElement('canvas');
  c.width = Math.round((S.tileW + 2 * S.bleed) * k);
  c.height = Math.round((S.tileH + 2 * S.bleed) * k);
  drawTile(c.getContext('2d'), tile, S, 0, 0, k, 'bleed');
  return c.toDataURL('image/jpeg', 0.98);
}

/** Réduit une image par moitiés successives jusqu'à ~targetW px de large (rendu net, sans crénelage). */
function stepDown(img, targetW, targetH) {
  let cur = img, w = img.width, h = img.height;
  while (w / 2 >= targetW && h / 2 >= targetH) {
    const c = document.createElement('canvas');
    c.width = Math.round(w / 2); c.height = Math.round(h / 2);
    const g = c.getContext('2d');
    g.imageSmoothingQuality = 'high';
    g.drawImage(cur, 0, 0, c.width, c.height);
    if (cur !== img && cur.width) { cur.width = 0; cur.height = 0; }
    cur = c; w = c.width; h = c.height;
  }
  return cur;
}

/**
 * Toutes les tuiles en JPEG haute définition, à partir des fichiers ORIGINAUX
 * (pas de la copie réduite d'affichage). Une seule image pleine résolution en
 * mémoire à la fois. Retourne [[dataURL × tiles], …] dans l'ordre des bracelets.
 */
export async function exportTiles(bracelets, S, dpi = S.tileDpi, onProgress = () => {}) {
  const k = dpi / 25.4;
  const W = Math.round((S.tileW + 2 * S.bleed) * k);
  const H = Math.round((S.tileH + 2 * S.bleed) * k);
  const out = bracelets.map((b) => b.tiles.map(() => null));
  const groups = new Map(); // src → [[b, j], …]
  bracelets.forEach((b, bi) => b.tiles.forEach((t, j) => {
    if (!groups.has(t.src)) groups.set(t.src, []);
    groups.get(t.src).push([bi, j]);
  }));
  let done = 0;
  for (const [src, slots] of groups) {
    let hi = null;
    try {
      if (src.file) {
        const bmp = await decode(src.file);
        const a = src.crop ?? { x: 0, y: 0, w: 1, h: 1 };
        const sw = bmp.width * a.w, sh = bmp.height * a.h;
        const s = Math.min(1, MAX_HI / Math.max(sw, sh));
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(sw * s)); c.height = Math.max(1, Math.round(sh * s));
        const g = c.getContext('2d');
        g.imageSmoothingQuality = 'high';
        g.drawImage(bmp, bmp.width * a.x, bmp.height * a.y, sw, sh, 0, 0, c.width, c.height);
        if (bmp.close) bmp.close();
        hi = c;
      }
    } catch { hi = null; }
    for (const [bi, j] of slots) {
      const tile = bracelets[bi].tiles[j];
      const c = document.createElement('canvas');
      c.width = W; c.height = H;
      // W / H sont arrondis au pixel : on étire d'une fraction de pixel pour couvrir
      // toute l'image, sinon un liseré sombre apparaît au bord de la tuile.
      c.getContext('2d').scale(W / ((S.tileW + 2 * S.bleed) * k), H / ((S.tileH + 2 * S.bleed) * k));
      if (hi) {
        // Même cadrage que l'aperçu : on ne change que la source (même proportions).
        const p = placement(tile, S);
        const scaled = stepDown(hi, p.dw * k, p.dh * k);
        drawTile(c.getContext('2d'), { ...tile, src: { ...src, canvas: scaled } }, S, 0, 0, k, 'bleed');
        if (scaled !== hi) { scaled.width = 0; scaled.height = 0; }
      } else {
        drawTile(c.getContext('2d'), tile, S, 0, 0, k, 'bleed');
      }
      out[bi][j] = c.toDataURL('image/jpeg', 0.98);
      c.width = 0; c.height = 0;
      onProgress(++done);
    }
    if (hi) { hi.width = 0; hi.height = 0; }
    await new Promise((r) => setTimeout(r, 0)); // laisse respirer l'interface
  }
  return out;
}
