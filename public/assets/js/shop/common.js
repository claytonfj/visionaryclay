// ─── VisionaryClay : utilitaires partagés (rendu, toasts) ───────────

// ── Rendu ──
/** 2500 → "25€", 6375 → "63,75€" (style du site) */
export const euros = (cents) => (cents % 100 === 0 ? `${cents / 100}€` : `${(cents / 100).toFixed(2).replace('.', ',')}€`);

/** Crée un élément DOM. Le texte est toujours échappé (textContent). */
export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs ?? {})) {
    if (v === false || v == null) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'svg') el.innerHTML = v; // icône statique uniquement
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) if (c != null && c !== false) el.append(c instanceof Node ? c : String(c));
  return el;
}

let toastTimer;
export function toast(message) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 3200);
}

export function setLoading(btn, loading, label) {
  btn.disabled = loading;
  btn.classList.toggle('loading', loading);
  if (label) btn.textContent = label;
}

export function showError(container, message) {
  container.replaceChildren(h('div', { class: 'shop-alert error', role: 'alert' }, message));
  container.hidden = false;
  container.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

