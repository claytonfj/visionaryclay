import { h, euros, setLoading, showError, toast } from './common.js';

const $ = (id) => document.getElementById(id);
const STATUS = {
  new: 'NOUVELLE', contacted: 'CLIENT CONTACTÉ', paid: 'PAYÉE', printing: "À L'IMPRIMERIE", done: 'TERMINÉE', cancelled: 'ANNULÉE',
};
const COLOR = { black: 'Noir', white: 'Blanc' };
let currentStatus = '';

async function adminApi(path, method = 'GET', body) {
  const res = await fetch(`/admin/api${path}`, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && path !== '/login') { showLogin(); throw new Error('Session expirée'); }
  if (!res.ok) throw new Error(data.error || 'Erreur');
  return data;
}

function showLogin() {
  $('dash').hidden = true;
  $('login').hidden = false;
  $('password').focus();
}

$('login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = e.submitter;
  setLoading(btn, true);
  try {
    await adminApi('/login', 'POST', { password: $('password').value });
    $('password').value = '';
    $('login').hidden = true;
    await load();
  } catch (err) {
    showError($('login-error'), err.message);
  } finally {
    setLoading(btn, false);
  }
});

$('logout').addEventListener('click', async () => {
  await adminApi('/logout', 'POST').catch(() => {});
  showLogin();
});

document.querySelectorAll('[data-status]').forEach((chip) => chip.addEventListener('click', () => {
  currentStatus = chip.dataset.status;
  document.querySelectorAll('[data-status]').forEach((c) => c.classList.toggle('on', c === chip));
  load();
}));

const fileUrl = (r, f, dl) => `/admin/api/requests/${r.id}/files/${f.split('/').map(encodeURIComponent).join('/')}${dl ? '?dl=1' : ''}`;

function requestCard(r) {
  const pdf = r.files.find((f) => f.endsWith('.pdf'));
  const png = r.files.find((f) => f.startsWith('planche-') && f.endsWith('.png'));
  const preview = r.files.includes('apercu-3d.jpg');

  const statusSel = h('select', { class: 'shop-input', 'aria-label': 'Statut', style: 'min-height:40px;padding:8px 12px;font-size:13px;width:auto' },
    Object.entries(STATUS).map(([v, label]) => h('option', { value: v }, label)));
  statusSel.value = r.status;
  statusSel.addEventListener('change', async () => {
    try { await adminApi(`/requests/${r.id}/status`, 'POST', { status: statusSel.value }); toast('Statut mis à jour ✦'); load(); }
    catch (err) { toast(`⚠️ ${err.message}`); }
  });

  const actions = [
    pdf ? h('a', { class: 'btn-sm', href: fileUrl(r, pdf, true) }, '⬇ PDF imprimerie') : null,
    png ? h('a', { class: 'btn-sm', href: fileUrl(r, png, true) }, '⬇ PNG 300 dpi') : null,
    h('a', { class: 'btn-sm', href: `mailto:${r.email}?subject=${encodeURIComponent(`Ta maquette ${r.number}`)}` }, '✉ Répondre'),
    r.lastError ? h('button', { class: 'btn-sm', type: 'button', onclick: (e) => retry(e.currentTarget, r) }, '↻ Renvoyer les emails') : null,
    statusSel,
  ];

  const bracelets = r.bracelets.map((b, i) => {
    const folder = r.files.filter((f) => f.startsWith(`B${i + 1}-`));
    return h('li', {},
      h('b', {}, `Bracelet ${i + 1} — ${COLOR[b.color] ?? b.color}`),
      h('span', { class: 'admin-tiles' }, folder.map((f, k) => h('a', { href: fileUrl(r, f), target: '_blank', rel: 'noopener', title: `Tuile ${k + 1} : ${b.tiles[k]}` },
        h('img', { src: fileUrl(r, f), alt: `Tuile ${k + 1}`, loading: 'lazy' })))));
  });

  return h('article', { class: 'admin-order' },
    h('header', {},
      h('div', {}, h('div', { class: 'admin-num' }, r.number), h('div', { class: 'admin-meta' }, `${r.createdAt} UTC`)),
      h('span', { class: `status status-${r.status}` }, STATUS[r.status] ?? r.status)),
    h('div', { class: 'cols' },
      h('div', {},
        h('b', {}, r.firstName), h('br'),
        h('a', { href: `mailto:${r.email}` }, r.email),
        r.social ? [h('br'), r.social] : null),
      h('div', {},
        h('b', {}, r.bundleLabel), h('br'),
        `${euros(r.priceCents)}${r.fullPriceCents > r.priceCents ? ` (au lieu de ${euros(r.fullPriceCents)})` : ''} — à régler avec le client`)),
    preview ? h('img', { class: 'admin-preview', src: fileUrl(r, 'apercu-3d.jpg'), alt: 'Aperçu 3D', loading: 'lazy' }) : null,
    h('ul', { class: 'admin-bracelets' }, bracelets),
    r.message ? h('div', { class: 'admin-notes' }, `📝 ${r.message}`) : null,
    r.lastError ? h('div', { class: 'admin-err' }, `⚠️ ${r.lastError}`) : null,
    h('div', { class: 'admin-actions' }, actions));
}

async function retry(btn, r) {
  setLoading(btn, true);
  try {
    const res = await adminApi(`/requests/${r.id}/retry`, 'POST');
    toast(res.error ? `⚠️ ${res.error}` : 'Emails envoyés ✦');
    await load();
  } catch (err) {
    toast(`⚠️ ${err.message}`);
    setLoading(btn, false);
  }
}

async function load() {
  const data = await adminApi(`/requests${currentStatus ? `?status=${currentStatus}` : ''}`);
  $('dash').hidden = false;
  $('stats').replaceChildren(
    h('div', { class: 'admin-stat' }, h('b', {}, String(data.stats.fresh ?? 0)), h('span', {}, 'nouvelles')),
    h('div', { class: 'admin-stat' }, h('b', {}, String(data.stats.ongoing ?? 0)), h('span', {}, 'en cours')),
    h('div', { class: 'admin-stat' }, h('b', {}, euros(data.stats.revenue30 ?? 0)), h('span', {}, 'payé 30 j')));
  $('orders').replaceChildren(...(data.requests.length
    ? data.requests.map(requestCard)
    : [h('p', { class: 'admin-meta' }, 'Aucune maquette ici pour l’instant.')]));
}

load().catch(() => {});
