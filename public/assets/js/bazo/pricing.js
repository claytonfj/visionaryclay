// ─── Prix des bracelets seuls : toujours la combinaison la moins chère ───
// Partagé par le navigateur (studio.js) et le serveur (src/bracelets.js).
// Combine les packs « bracelets seuls » (TRIO, CREW…), le prix trio et le prix unitaire :
// 6 bracelets = CREW + 1 (75€) plutôt que 2 × TRIO (80€).

/** Packs utilisables, du plus gros au plus petit (à prix égal, le plus gros l'emporte). */
function packsOf(offers) {
  const B = offers.bracelet;
  const packs = offers.bundles.filter((b) => !b.cds && b.bracelets > 1)
    .map((b) => ({ size: b.bracelets, priceCents: b.priceCents, bundle: b }));
  if (B.trio && !packs.some((p) => p.size === B.trio.qty && p.priceCents <= B.trio.priceCents)) {
    packs.push({ size: B.trio.qty, priceCents: B.trio.priceCents, bundle: null });
  }
  return packs.sort((a, b) => b.size - a.size);
}

/**
 * n bracelets → { priceCents, fullPriceCents, pack, name }
 * pack = plus gros pack utilisé (ou null), name = ex. « CREW + 1 », « TRIO ×2 » (ou null).
 */
export function bestPrice(offers, n) {
  const unit = offers.bracelet.priceCents;
  const packs = packsOf(offers);
  const cost = [0], last = [null];
  for (let k = 1; k <= n; k++) {
    cost[k] = cost[k - 1] + unit;
    last[k] = null;
    for (const p of packs) {
      if (p.size <= k && cost[k - p.size] + p.priceCents < cost[k]) {
        cost[k] = cost[k - p.size] + p.priceCents;
        last[k] = p;
      }
    }
  }
  const used = [];
  let singles = 0;
  for (let k = n; k > 0;) {
    const p = last[k];
    if (p) { used.push(p); k -= p.size; } else { singles++; k--; }
  }
  const pack = used.sort((a, b) => b.size - a.size)[0]?.bundle ?? null;
  const counts = new Map();
  for (const p of used) {
    const label = p.bundle?.name ?? `${p.size} pour ${p.priceCents / 100}€`;
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  const parts = [...counts].map(([label, c]) => (c > 1 ? `${label} ×${c}` : label));
  if (parts.length && singles) parts.push(String(singles));
  return { priceCents: cost[n], fullPriceCents: n * unit, pack, name: parts.length ? parts.join(' + ') : null };
}

/** Prochain pack à portée (ex. « encore 1 pour le pack CREW »), ou null. */
export function nextPack(offers, n, within = 2) {
  const p = packsOf(offers).filter((x) => x.size > n && x.size - n <= within).at(-1);
  return p ? { missing: p.size - n, name: p.bundle?.name ?? `${p.size} pour ${p.priceCents / 100}€` } : null;
}
