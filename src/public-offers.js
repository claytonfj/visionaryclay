// Données envoyées au navigateur : /api/offers (serveur) ou offers.json (GitHub Pages).
// Sans dépendance, pour être utilisable par scripts/build-pages.mjs.

/** Planche d'impression (mm) — partagée avec le navigateur. */
export const sheetFrom = ({ bracelet: B }) => ({
  tiles: B.tiles,
  tileW: B.tileWidthMm,
  tileH: B.tileHeightMm,
  gap: 0,          // tuiles collées les unes aux autres dans une bande
  bleed: 0,        // pas de fond perdu : les tuiles se touchent, l'image s'arrête au trait de coupe
  pitch: 22,       // pas vertical entre 2 bandes
  top: 8,          // marge haute / basse
  pageW: 210,      // largeur A4 ; la hauteur dépend du nombre de bracelets
  markOffset: 0.8,
  markLen: 2.5,
  dpi: 300,        // planche PNG / PDF
  tileDpi: 1200,   // tuiles individuelles (utilisées pour le PDF)
});

export function publicOffersFrom(offers) {
  const B = offers.bracelet;
  return {
    bracelet: { priceCents: B.priceCents, trio: B.trio, colors: B.colors, maxPerRequest: B.maxPerRequest },
    sheet: sheetFrom(offers),
    media: offers.media,
    bundles: offers.bundles.map(({ proposal, ...b }) => b),
  };
}
