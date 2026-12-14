// ─── Studio Bracelet Bazo : création, aperçu 3D, envoi de la maquette ───────
import { h, euros, toast, setLoading, showError } from '../shop/common.js';
import { loadImageFile, drawTile, panDelta, buildSheet, exportTiles, fitZoom, defaultFraming, DEFAULT_BG } from './render.js';
import { createViewer } from './bazo3d.js';
import { prepareRequest } from './static-send.js';

// Version GitHub Pages (scripts/build-pages.mjs) : pas de serveur, le client envoie lui-même son PDF
const STATIC = document.documentElement.hasAttribute('data-static');

const $ = (id) => document.getElementById(id);

const state = {
  offers: null,
  S: null,
  bracelets: [],
  active: 0,
  selected: null,   // index de tuile en cours d'édition
  bundleId: 'auto',
  sent: false,
};
let viewer = null;

const cur = () => state.bracelets[state.active];
const newBracelet = (color = 'black') => ({ color, tiles: Array.from({ length: state.S.tiles }, () => null) });
const filledCount = (b) => b.tiles.filter(Boolean).length;
// Une image remplacée garde la couleur de fond déjà choisie pour la tuile
const newTile = (src, prev) => ({ src, ...defaultFraming(src, state.S), bg: prev?.bg ?? DEFAULT_BG });
const hasWork = () => state.bracelets.some((b) => filledCount(b) > 0);

// ── Prix ──
// Bracelets seuls : 20€ pièce, 50€ les 3 ; un pack « bracelets seuls » au nombre exact (ex. CREW ×5) s'applique s'il est moins cher.
function autoPrice(n) {
  const B = state.offers.bracelet;
  const trios = Math.floor(n / B.trio.qty);
  const base = { price: trios * B.trio.priceCents + (n % B.trio.qty) * B.priceCents, full: n * B.priceCents, pack: null };
  const pack = state.offers.bundles.find((b) => !b.cds && b.bracelets === n && b.priceCents < base.price);
  return pack ? { price: pack.priceCents, full: base.full, pack } : base;
}
const cdBundle = () => state.offers.bundles.find((x) => x.id === state.bundleId && x.cds > 0) ?? null;
function currentQuote() {
  const n = state.bracelets.length;
  const b = cdBundle();
  if (b) return { price: b.priceCents, full: b.fullPriceCents, label: `${b.name} — ${b.contents}`, bundle: b, mismatch: b.bracelets !== n };
  const p = autoPrice(n);
  const label = `${p.pack ? `${p.pack.name} — ` : ''}${n === 1 ? '1 bracelet' : `${n} bracelets`}`;
  return { ...p, label, bundle: null, mismatch: false };
}

// ── Rendu d'une tuile dans un canvas d'aperçu (taille finie) ──
function paintSlot(canvas, tile, index, colorKey) {
  const g = canvas.getContext('2d');
  const k = canvas.width / state.S.tileW;
  g.clearRect(0, 0, canvas.width, canvas.height);
  drawTile(g, tile, state.S, 0, 0, k, 'trim', (gg, x, y, w, hh) => {
    gg.fillStyle = colorKey === 'white' ? '#e9e6df' : '#1d1d21';
    gg.fillRect(x, y, w, hh);
    gg.fillStyle = colorKey === 'white' ? 'rgba(0,0,0,.28)' : 'rgba(255,255,255,.28)';
    gg.font = `600 ${Math.round(hh * 0.26)}px 'Space Grotesk', sans-serif`;
    gg.textAlign = 'center'; gg.textBaseline = 'middle';
    gg.fillText(String(index + 1), x + w / 2, y + hh / 2);
  });
}

// ── Onglets bracelets ──
function renderTabs() {
  const max = state.offers.bracelet.maxPerRequest;
  const tabs = state.bracelets.map((b, i) => h('div', { class: `bz-tab${i === state.active ? ' on' : ''}`, role: 'presentation' },
    h('button', { type: 'button', role: 'tab', 'aria-selected': String(i === state.active), onclick: () => selectBracelet(i) },
      h('span', { class: `sw ${b.color}` }), `Bracelet ${i + 1}`, h('small', {}, ` ${filledCount(b)}/12`)),
    state.bracelets.length > 1
      ? h('button', { type: 'button', class: 'bz-tab-x', 'aria-label': `Supprimer le bracelet ${i + 1}`, onclick: () => removeBracelet(i) }, '×')
      : null));
  const add = state.bracelets.length < max
    ? h('button', { type: 'button', class: 'bz-tab-add', onclick: () => addBracelet() }, '＋ Bracelet')
    : null;
  $('bz-tabs').replaceChildren(...tabs, add ?? '');
}

function selectBracelet(i) {
  state.active = i;
  state.selected = null;
  viewer?.setColor(cur().color);
  viewer?.updateAll();
  renderAll();
}

function addBracelet(silent = false) {
  if (state.bracelets.length >= state.offers.bracelet.maxPerRequest) return;
  state.bracelets.push(newBracelet(cur()?.color ?? 'black'));
  if (!silent) selectBracelet(state.bracelets.length - 1);
}

function removeBracelet(i) {
  const b = state.bracelets[i];
  if (filledCount(b) && !confirm(`Supprimer le bracelet ${i + 1} et ses images ?`)) return;
  state.bracelets.splice(i, 1);
  selectBracelet(Math.min(state.active, state.bracelets.length - 1));
}

// ── Couleur ──
function renderColors() {
  document.querySelectorAll('#bz-colors [data-color]').forEach((btn) => {
    const on = btn.dataset.color === cur().color;
    btn.classList.toggle('on', on);
    btn.setAttribute('aria-checked', String(on));
  });
}

// ── Grille des 12 tuiles ──
let dragFrom = null;
function renderTiles() {
  const b = cur();
  const W = 72, H = Math.round(W * state.S.tileH / state.S.tileW);
  const slots = b.tiles.map((t, i) => {
    const c = h('canvas', { width: W * 2, height: H * 2 });
    paintSlot(c, t, i, b.color);
    const btn = h('button', {
      type: 'button',
      class: `bz-tile${t ? ' filled' : ''}${state.selected === i ? ' sel' : ''}`,
      draggable: t ? 'true' : 'false',
      'aria-label': t ? `Tuile ${i + 1} : ${t.src.name}` : `Tuile ${i + 1} vide : ajouter une image`,
      onclick: () => (t ? selectTile(i) : pickFor(i)),
      ondragstart: (e) => { dragFrom = i; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(i)); },
      ondragend: () => { dragFrom = null; },
      ondragover: (e) => { e.preventDefault(); btn.classList.add('over'); },
      ondragleave: () => btn.classList.remove('over'),
      ondrop: (e) => {
        e.preventDefault(); e.stopPropagation();
        btn.classList.remove('over');
        if (e.dataTransfer.files?.length) addFiles([...e.dataTransfer.files], i, true);
        else if (dragFrom != null && dragFrom !== i) swapTiles(dragFrom, i);
      },
    }, c, h('span', { class: 'bz-tile-n' }, String(i + 1)));
    return btn;
  });
  $('bz-tiles').replaceChildren(...slots);
  $('bz-count').textContent = `${filledCount(b)}/12`;
  $('bz-count').classList.toggle('ok', filledCount(b) === 12);
}

function refreshTile(i) {
  const btn = $('bz-tiles').children[i];
  if (btn) paintSlot(btn.querySelector('canvas'), cur().tiles[i], i, cur().color);
  viewer?.updateTile(i);
}

function swapTiles(a, b) {
  const t = cur().tiles;
  [t[a], t[b]] = [t[b], t[a]];
  if (state.selected === a) state.selected = b; else if (state.selected === b) state.selected = a;
  viewer?.updateTile(a); viewer?.updateTile(b);
  renderTiles(); renderEditor();
}

function moveTile(i, dir) {
  const j = (i + dir + state.S.tiles) % state.S.tiles;
  swapTiles(i, j);
  selectTile(j);
}

// ── Ajout d'images ──
let pickTarget = null;
function pickFor(i) {
  pickTarget = i;
  $('bz-files').click();
}

async function addFiles(files, startAt = null, overwriteFirst = false) {
  files = files.filter((f) => f.type.startsWith('image/') || /\.(jpe?g|png|webp|gif|heic|heif|avif|bmp)$/i.test(f.name));
  if (!files.length) return toast('Choisis des fichiers image.');
  const b = cur();
  const N = state.S.tiles;
  // Cibles : la tuile visée (remplacée), puis les tuiles vides dans l'ordre
  const targets = [];
  const begin = startAt ?? b.tiles.findIndex((t) => !t);
  if (begin < 0 && startAt == null) return toast('Les 12 tuiles sont remplies : retire ou remplace une image.');
  if (overwriteFirst && startAt != null) targets.push(startAt);
  for (let k = 0; k < N && targets.length < files.length; k++) {
    const i = (Math.max(0, begin) + k) % N;
    if (!b.tiles[i] && !targets.includes(i)) targets.push(i);
  }
  const used = files.slice(0, targets.length);
  let failed = 0;
  for (let n = 0; n < used.length; n++) {
    try {
      const src = await loadImageFile(used[n]);
      b.tiles[targets[n]] = newTile(src, b.tiles[targets[n]]);
      if (state.bracelets[state.active] === b) refreshTile(targets[n]);
    } catch { failed++; }
  }
  renderTiles(); renderTabs(); renderTotal();
  if (failed) toast(`${failed} image(s) illisible(s) — essaie en JPG ou PNG.`);
  else if (files.length > used.length) toast(`${files.length - used.length} image(s) en trop : 12 tuiles max par bracelet.`);
  else if (filledCount(b) === N) toast('Bracelet complet ✦ Vérifie-le en 3D !');
}

function fillRepeat() {
  const b = cur();
  const srcs = b.tiles.filter(Boolean);
  if (!srcs.length) return toast('Ajoute au moins une image.');
  let k = 0;
  b.tiles = b.tiles.map((t) => t ?? { ...srcs[k++ % srcs.length] });
  viewer?.updateAll();
  renderAll();
}

function clearAll() {
  if (!filledCount(cur()) || !confirm('Retirer toutes les images de ce bracelet ?')) return;
  cur().tiles = cur().tiles.map(() => null);
  state.selected = null;
  viewer?.updateAll();
  renderAll();
}

// ── Éditeur de tuile (recadrage, couleur de fond) ──
const BG_COLORS = [
  ['#ffffff', 'Blanc'], ['#000000', 'Noir'], ['#8e8e93', 'Gris'], ['#f3e6cf', 'Crème'],
  ['#ffd700', 'Or'], ['#ff7a00', 'Orange'], ['#e10600', 'Rouge'], ['#ff5fa2', 'Rose'],
  ['#7b2ff7', 'Violet'], ['#0a3cff', 'Bleu'], ['#4cc9f0', 'Bleu ciel'], ['#0f9d58', 'Vert'],
];
// Curseur de zoom logarithmique : même précision pour un petit logo et pour une photo agrandie
const ZOOM_MAX = 4;
const minZoom = (t) => fitZoom(t.src, state.S) * 0.3;

function renderBg() {
  const bg = cur().tiles[state.selected]?.bg;
  if (!bg) return;
  let preset = false;
  document.querySelectorAll('#bz-ed-bg [data-bg]').forEach((btn) => {
    const on = btn.dataset.bg === bg;
    preset ||= on;
    btn.classList.toggle('on', on);
    btn.setAttribute('aria-pressed', String(on));
  });
  $('bz-ed-bg-custom').value = bg;
  $('bz-ed-bg-custom').parentElement.classList.toggle('on', !preset);
}

function setBg(color) {
  const t = cur().tiles[state.selected];
  if (!t) return;
  t.bg = color;
  renderBg();
  paintEditor();
  refreshTile(state.selected);
}

function selectTile(i) {
  state.selected = i;
  viewer?.focusTile(i);
  renderTiles();
  renderEditor();
  if (window.innerWidth < 900) $('bz-editor').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function renderEditor() {
  const i = state.selected;
  const t = i != null ? cur().tiles[i] : null;
  $('bz-editor').hidden = !t;
  if (!t) return;
  $('bz-ed-num').textContent = String(i + 1);
  $('bz-ed-zoom').min = String(Math.log2(minZoom(t)));
  $('bz-ed-zoom').max = String(Math.log2(ZOOM_MAX));
  $('bz-ed-zoom').value = String(Math.log2(t.zoom));
  renderBg();
  $('bz-ed-name').textContent = t.src.name;
  paintEditor();
}

function paintEditor() {
  const t = cur().tiles[state.selected];
  if (!t) return;
  const c = $('bz-ed-canvas');
  const g = c.getContext('2d');
  const k = c.width / state.S.tileW;
  g.clearRect(0, 0, c.width, c.height);
  drawTile(g, t, state.S, 0, 0, k, 'trim');
}

function setupEditor() {
  const c = $('bz-ed-canvas');
  c.width = 460;
  c.height = Math.round(460 * state.S.tileH / state.S.tileW);
  let drag = null;
  c.addEventListener('pointerdown', (e) => {
    if (state.selected == null) return;
    drag = { x: e.clientX, y: e.clientY };
    c.setPointerCapture(e.pointerId);
  });
  c.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const t = cur().tiles[state.selected];
    if (!t) return;
    const scale = c.width / c.getBoundingClientRect().width;
    Object.assign(t, panDelta(t, state.S, (e.clientX - drag.x) * scale, (e.clientY - drag.y) * scale, c.width));
    drag = { x: e.clientX, y: e.clientY };
    paintEditor();
    refreshTile(state.selected);
  });
  const stop = () => { drag = null; };
  c.addEventListener('pointerup', stop);
  c.addEventListener('pointercancel', stop);

  $('bz-ed-zoom').addEventListener('input', (e) => {
    const t = cur().tiles[state.selected];
    if (!t) return;
    t.zoom = 2 ** Number(e.target.value);
    paintEditor();
    refreshTile(state.selected);
  });
  $('bz-ed-bg').prepend(...BG_COLORS.map(([value, label]) => h('button', {
    type: 'button', class: 'bz-bg', 'data-bg': value, style: `background:${value}`, title: label, 'aria-label': `Fond ${label.toLowerCase()}`, onclick: () => setBg(value),
  })));
  $('bz-ed-bg-custom').addEventListener('input', (e) => setBg(e.target.value));
  document.querySelectorAll('[data-ed]').forEach((btn) => btn.addEventListener('click', () => {
    const i = state.selected;
    if (i == null) return;
    const t = cur().tiles[i];
    switch (btn.dataset.ed) {
      case 'left': return moveTile(i, -1);
      case 'right': return moveTile(i, 1);
      case 'center': Object.assign(t, defaultFraming(t.src, state.S)); renderEditor(); return refreshTile(i);
      case 'fit': Object.assign(t, { zoom: fitZoom(t.src, state.S), panX: 0, panY: 0 }); renderEditor(); return refreshTile(i);
      case 'bg-all': {
        let n = 0;
        cur().tiles.forEach((o, j) => {
          if (!o || j === i) return;
          o.bg = t.bg;
          refreshTile(j);
          n++;
        });
        return toast(n ? `Fond appliqué à ${n} autre${n > 1 ? 's' : ''} tuile${n > 1 ? 's' : ''}.` : 'Aucune autre tuile remplie.');
      }
      case 'apply-all': {
        let n = 0;
        cur().tiles.forEach((o, j) => {
          if (!o || j === i) return;
          Object.assign(o, { zoom: Math.max(minZoom(o), t.zoom), panX: t.panX, panY: t.panY });
          refreshTile(j);
          n++;
        });
        return toast(n ? `Zoom et recadrage appliqués à ${n} tuile${n > 1 ? 's' : ''}.` : 'Aucune autre tuile remplie.');
      }
      case 'replace': return $('bz-ed-file').click();
      case 'remove':
        cur().tiles[i] = null;
        state.selected = null;
        refreshTile(i);
        renderTiles(); renderEditor(); renderTabs();
        return undefined;
      default: return undefined;
    }
  }));
  $('bz-ed-file').addEventListener('change', async (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f || state.selected == null) return;
    try {
      const src = await loadImageFile(f);
      cur().tiles[state.selected] = newTile(src, cur().tiles[state.selected]);
      refreshTile(state.selected);
      renderTiles(); renderEditor();
    } catch { toast('Image illisible — essaie en JPG ou PNG.'); }
  });
  $('bz-ed-close').addEventListener('click', () => { state.selected = null; renderTiles(); renderEditor(); });
}

// ── Total ──
function renderTotal() {
  const q = currentQuote();
  $('bz-total').textContent = euros(q.price);
  $('bz-total-old').textContent = q.full > q.price ? euros(q.full) : '';
  const n = state.bracelets.length;
  let sub = q.bundle ? `Pack ${q.bundle.name}` : q.label;
  if (!q.bundle && !q.pack) {
    const B = state.offers.bracelet;
    const left = B.trio.qty - (n % B.trio.qty);
    if (left > 0 && left < B.trio.qty) sub += ` · encore ${left} pour le prix trio`;
  }
  $('bz-total-sub').textContent = sub;
}

function renderAll() {
  renderTabs(); renderColors(); renderTiles(); renderEditor(); renderTotal();
}

// ── Bundles ──
function renderBundles() {
  const grid = $('bd-grid');
  grid.replaceChildren(...state.offers.bundles.map((b) => {
    const goStudio = () => {
      while (state.bracelets.length < b.bracelets) addBracelet(true);
      state.bundleId = b.cds ? b.id : 'auto';
      selectBracelet(state.bracelets.length >= b.bracelets ? 0 : state.active);
      $('bracelets').scrollIntoView({ behavior: 'smooth' });
      toast(b.bracelets > 1 ? `${b.bracelets} bracelets prêts : ajoute tes images ✦` : 'Ajoute tes 12 images ✦');
    };
    return h('article', { class: `bd-card${b.featured ? ' featured' : ''}` },
      h('div', { class: 'bd-tag' }, b.tag),
      h('div', { class: 'bd-name' }, b.name),
      h('p', { class: 'bd-contents' }, b.contents),
      h('div', { class: 'bd-icons' },
        b.cds ? h('span', {}, `CD ×${b.cds}`) : null,
        b.bracelets ? h('span', {}, `Bracelet${b.bracelets > 1 ? 's' : ''} ×${b.bracelets}`) : null),
      h('div', { class: 'bd-price' },
        h('span', { class: 'bd-new' }, euros(b.priceCents)),
        b.fullPriceCents > b.priceCents ? h('span', { class: 'bd-old' }, euros(b.fullPriceCents)) : null,
        b.fullPriceCents > b.priceCents ? h('span', { class: 'bd-save' }, `-${euros(b.fullPriceCents - b.priceCents)}`) : null),
      b.bracelets
        ? h('button', { type: 'button', class: b.featured ? 'btn-primary bd-cta' : 'btn-sm bd-cta', onclick: goStudio },
          b.bracelets > 1 ? 'Créer mes bracelets' : 'Créer mon bracelet')
        : h('a', { href: '#contact-cd', class: b.featured ? 'btn-primary bd-cta' : 'btn-sm bd-cta' }, 'Faire ma demande →'),
      b.cds && !b.bracelets ? h('p', { class: 'bd-cd-note' }, 'Demande en DM ', h('a', { href: 'https://www.instagram.com/visionary_clay', target: '_blank', rel: 'noopener' }, 'Insta'), ' / ',
        h('a', { href: 'https://www.tiktok.com/@visionary_clay', target: '_blank', rel: 'noopener' }, 'TikTok'), ' ou ',
        h('a', { href: 'mailto:contact.visionaryclay@gmail.com?subject=Demande%20CD' }, 'par mail'), '.') : null,
      b.cds && b.bracelets ? h('p', { class: 'bd-cd-note' }, 'Le CD se lance en DM ', h('a', { href: 'https://www.instagram.com/visionary_clay', target: '_blank', rel: 'noopener' }, 'Insta'), ' / ',
        h('a', { href: 'https://www.tiktok.com/@visionary_clay', target: '_blank', rel: 'noopener' }, 'TikTok'), ' ou ',
        h('a', { href: 'mailto:contact.visionaryclay@gmail.com?subject=Bundle%20CD%20%2B%20bracelet' }, 'par mail'), '.') : null);
  }));
}

// ── Envoi ──
function openSend() {
  const missing = state.bracelets.findIndex((b) => filledCount(b) < state.S.tiles);
  if (missing >= 0) {
    selectBracelet(missing);
    const left = state.S.tiles - filledCount(state.bracelets[missing]);
    toast(`Bracelet ${missing + 1} : il manque ${left} image${left > 1 ? 's' : ''}. Astuce : « Compléter en répétant ».`);
    return;
  }
  renderSendForm();
  $('send-form-wrap').hidden = false;
  $('send-done').hidden = true;
  $('send-overlay').classList.add('open');
  document.body.classList.add('mob-lock');
  setTimeout(() => $('sf-name').focus(), 200);
}
function closeSend() {
  $('send-overlay').classList.remove('open');
  document.body.classList.remove('mob-lock');
}

function renderSendForm() {
  const n = state.bracelets.length;
  const sel = $('sf-bundle');
  const p = autoPrice(n);
  sel.replaceChildren(
    h('option', { value: 'auto' }, `Bracelets seuls${p.pack ? ` (${p.pack.name})` : ''} : ${n === 1 ? '1 bracelet' : `${n} bracelets`} — ${euros(p.price)}`),
    ...state.offers.bundles.filter((b) => b.cds > 0 && b.bracelets > 0)
      .map((b) => h('option', { value: b.id }, `${b.name} (${b.contents}) — ${euros(b.priceCents)}`)));
  if (!cdBundle()) state.bundleId = 'auto';
  sel.value = state.bundleId;
  updateSendSummary();
}

function updateSendSummary() {
  state.bundleId = $('sf-bundle').value;
  const q = currentQuote();
  const hint = $('sf-bundle-hint');
  if (q.mismatch) {
    const need = q.bundle.bracelets, n = state.bracelets.length;
    hint.replaceChildren(`Ce pack contient ${need} bracelet${need > 1 ? 's' : ''}, tu en as créé ${n}. `,
      need > n
        ? h('button', { type: 'button', class: 'bz-link', onclick: () => { while (state.bracelets.length < need) addBracelet(true); closeSend(); selectBracelet(n); toast(`Ajoute les images du bracelet ${n + 1} ✦`); } }, `Ajouter ${need - n} bracelet${need - n > 1 ? 's' : ''}`)
        : 'Supprime des bracelets ou choisis une autre formule.');
    hint.className = 'bz-form-hint warn';
  } else {
    hint.replaceChildren(q.bundle?.cds ? 'Le CD se lance ensuite en DM ou par mail : précise l’album dans ton message.' : '');
    hint.className = 'bz-form-hint';
  }
  $('sf-sum').replaceChildren(
    h('span', {}, q.label),
    h('span', {}, q.full > q.price ? h('s', {}, euros(q.full)) : null, ' ', h('b', {}, euros(q.price))));
  renderTotal();
}

function previewComposite() {
  const n = state.bracelets.length;
  const cols = n > 1 ? 2 : 1, rows = Math.ceil(n / cols);
  const cw = n > 1 ? 600 : 900, ch = n > 1 ? 400 : 600;
  const out = document.createElement('canvas');
  out.width = cw * cols; out.height = ch * rows;
  const g = out.getContext('2d');
  g.fillStyle = '#101013'; g.fillRect(0, 0, out.width, out.height);
  const keep = state.active;
  state.bracelets.forEach((b, i) => {
    state.active = i;
    viewer.setColor(b.color);
    viewer.updateAll();
    const shot = viewer.capture(cw, ch);
    g.drawImage(shot, (i % cols) * cw, Math.floor(i / cols) * ch);
    if (n > 1) {
      g.fillStyle = '#FFD700';
      g.font = '600 26px sans-serif';
      g.fillText(`B${i + 1}`, (i % cols) * cw + 20, Math.floor(i / cols) * ch + 40);
    }
  });
  state.active = keep;
  viewer.setColor(cur().color);
  viewer.updateAll();
  return out;
}

function showDone(preview) {
  state.sent = true;
  const img = $('sd-img');
  img.hidden = !preview;
  if (preview) img.src = preview;
  $('send-form-wrap').hidden = true;
  $('send-done').hidden = false;
}

async function submit(e) {
  e.preventDefault();
  const btn = $('sf-submit');
  const err = $('sf-error');
  err.hidden = true;
  const firstName = $('sf-name').value.trim();
  const email = $('sf-email').value.trim();
  const fields = [[$('sf-name'), !firstName], [$('sf-email'), !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)]];
  fields.forEach(([el, bad]) => el.setAttribute('aria-invalid', String(bad)));
  if (fields.some(([, bad]) => bad)) return showError(err, 'Indique ton prénom et un email valide.');
  if (!$('sf-rights').checked) return showError(err, 'Coche la case pour confirmer que tu peux utiliser ces images.');
  const q = currentQuote();
  if (q.mismatch) return showError(err, 'La formule choisie ne correspond pas au nombre de bracelets.');

  setLoading(btn, true);
  const progress = $('sf-progress');
  progress.hidden = false;
  try {
    progress.textContent = 'Préparation du fichier d’impression…';
    await new Promise((r) => setTimeout(r, 30));
    const S = state.S;
    const sheet = STATIC ? null : buildSheet(state.bracelets, S);
    const sheetPng = sheet?.toDataURL('image/png');
    const sheetJpg = sheet?.toDataURL('image/jpeg', 0.95);
    const total = state.bracelets.length * S.tiles;
    progress.textContent = 'Découpe des tuiles en haute définition…';
    await new Promise((r) => setTimeout(r, 30));
    const tiles = await exportTiles(state.bracelets, S, S.tileDpi,
      (n) => { progress.textContent = `Découpe des tuiles en haute définition… ${n}/${total}`; });
    let preview;
    try { preview = viewer ? previewComposite().toDataURL('image/jpeg', 0.85) : undefined; } catch { preview = undefined; }

    if (STATIC) {
      prepareRequest({
        firstName, email,
        social: $('sf-social').value.trim(),
        message: $('sf-msg').value.trim(),
        label: q.label, price: euros(q.price),
        bracelets: state.bracelets, colors: state.offers.bracelet.colors, tiles, S,
      });
      showDone(preview);
      return;
    }

    progress.textContent = 'Envoi de ta maquette…';
    const body = {
      firstName, email,
      social: $('sf-social').value.trim(),
      message: $('sf-msg').value.trim(),
      bundleId: state.bundleId,
      bracelets: state.bracelets.map((b) => ({ color: b.color, tiles: b.tiles.map((t) => t.src.name) })),
      files: { sheetPng, sheetJpg, preview, tiles },
    };
    const res = await fetch('/api/bracelets', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      .catch(() => { throw new Error('Connexion impossible. Vérifie ta connexion internet et réessaie.'); });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'L’envoi a échoué, réessaie dans un instant.');

    $('sd-number').textContent = data.number;
    showDone(preview);
  } catch (ex) {
    showError(err, ex.message);
  } finally {
    setLoading(btn, false);
    progress.hidden = true;
  }
}

function resetDesign() {
  state.bracelets = [newBracelet(cur()?.color ?? 'black')];
  state.active = 0;
  state.selected = null;
  state.bundleId = 'auto';
  state.sent = false;
  $('send-form').reset();
  viewer?.setColor(cur().color);
  viewer?.updateAll();
  renderAll();
  closeSend();
  $('bracelets').scrollIntoView({ behavior: 'smooth' });
}

// ── 3D ──
function waitForThree(ms = 8000) {
  return new Promise((resolve, reject) => {
    if (window.THREE) return resolve();
    const t0 = Date.now();
    const iv = setInterval(() => {
      if (window.THREE) { clearInterval(iv); resolve(); }
      else if (Date.now() - t0 > ms) { clearInterval(iv); reject(new Error('3D indisponible')); }
    }, 100);
  });
}

async function setupViewer() {
  const box = $('bz-canvas');
  const msg = $('bz-canvas-msg');
  try {
    await waitForThree();
    viewer = createViewer(box, state.S, (ctx, i, w, hgt, emptyStyle) => {
      const t = cur().tiles[i];
      drawTile(ctx, t, state.S, 0, 0, w / state.S.tileW, 'trim', emptyStyle);
    });
    viewer.setColor(cur().color);
    viewer.onTileClick((i) => (cur().tiles[i] ? selectTile(i) : pickFor(i)));
    msg.remove();
  } catch (e) {
    console.error('[3D]', e);
    msg.textContent = 'L’aperçu 3D ne peut pas s’afficher sur cet appareil (WebGL désactivé). Tu peux quand même créer et envoyer ton bracelet.';
  }
  document.querySelectorAll('[data-view]').forEach((b) => b.addEventListener('click', () => {
    document.querySelectorAll('[data-view]').forEach((x) => x.classList.toggle('on', x === b));
    viewer?.setView(b.dataset.view);
  }));
  document.querySelectorAll('[data-zoom]').forEach((b) => b.addEventListener('click', () => (b.dataset.zoom === 'in' ? viewer?.zoomIn() : viewer?.zoomOut())));
}

// ── Démarrage ──
async function init() {
  try {
    const res = await fetch(STATIC ? 'offers.json' : '/api/offers');
    if (!res.ok) throw new Error();
    state.offers = await res.json();
  } catch {
    $('bz-studio').replaceChildren(h('div', { class: 'shop-alert error' }, 'Le studio ne peut pas se charger. Recharge la page.'));
    return;
  }
  state.S = state.offers.sheet;
  state.bracelets = [newBracelet('black')];

  renderBundles();
  renderAll();
  setupEditor();
  setupViewer();

  // Couleur
  document.querySelectorAll('#bz-colors [data-color]').forEach((btn) => btn.addEventListener('click', () => {
    cur().color = btn.dataset.color;
    viewer?.setColor(cur().color);
    renderColors(); renderTabs(); renderTiles();
  }));

  // Fichiers
  $('bz-files').addEventListener('change', (e) => {
    const files = [...(e.target.files ?? [])];
    e.target.value = '';
    const target = pickTarget; pickTarget = null;
    if (files.length) addFiles(files, target, target != null);
  });
  const drop = $('bz-drop');
  ['dragenter', 'dragover'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('over'); }));
  ['dragleave', 'drop'].forEach((ev) => drop.addEventListener(ev, () => drop.classList.remove('over')));
  drop.addEventListener('drop', (e) => { e.preventDefault(); addFiles([...(e.dataTransfer.files ?? [])]); });
  $('bz-fill').addEventListener('click', fillRepeat);
  $('bz-clear').addEventListener('click', clearAll);

  // Envoi
  $('bz-send').addEventListener('click', openSend);
  $('sf-bundle').addEventListener('change', updateSendSummary);
  $('send-form').addEventListener('submit', submit);
  document.querySelectorAll('[data-close-send]').forEach((b) => b.addEventListener('click', closeSend));
  $('send-overlay').addEventListener('click', (e) => { if (e.target === e.currentTarget) closeSend(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && $('send-overlay').classList.contains('open')) closeSend(); });
  document.querySelector('[data-new-design]').addEventListener('click', resetDesign);

  window.addEventListener('beforeunload', (e) => {
    if (hasWork() && !state.sent) { e.preventDefault(); e.returnValue = ''; }
  });
}

init();
