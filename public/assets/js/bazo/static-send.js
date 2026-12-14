// ─── Version GitHub Pages : PDF fabriqué dans le navigateur, envoyé par le client ───
import { sheetPdf } from './pdf.js';
import { sheetHeight } from './render.js';
import { toast } from '../shop/common.js';

const CONTACT = 'contact.visionaryclay@gmail.com';
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const $ = (id) => document.getElementById(id);

function newNumber() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  const rnd = crypto.getRandomValues(new Uint8Array(4));
  return `BZ-${String(d.getFullYear()).slice(2)}${p(d.getMonth() + 1)}${p(d.getDate())}-${Array.from(rnd, (x) => ALPHABET[x % 32]).join('')}`;
}

const decode = (url) => Uint8Array.from(atob(url.slice(url.indexOf(',') + 1)), (c) => c.charCodeAt(0));

let pdfUrl = null;

/** Fabrique le PDF, lance son téléchargement et prépare les boutons de l'écran final. */
export function prepareRequest({ firstName, email, social, message, label, price, bracelets, colors, tiles, S }) {
  const number = newNumber();
  const colorOf = (b) => colors.find((c) => c.value === b.color)?.label ?? b.color;
  const pdf = sheetPdf(tiles.map((row) => row.map(decode)), { ...S, pageH: sheetHeight(S, bracelets.length) }, `Bracelets Bazo ${number}`);
  // La couleur n'est pas visible sur la planche : elle est dans le nom du fichier et dans le message
  const name = `${number}-${bracelets.map((b, i) => `B${i + 1}-${colorOf(b).toLowerCase()}`).join('-')}.pdf`;
  const file = new File([pdf], name, { type: 'application/pdf' });
  const text = [
    `Maquette ${number}`,
    `Prénom : ${firstName}`,
    `Email : ${email}`,
    social && `Insta / TikTok : ${social}`,
    `Formule : ${label} (${price})`,
    ...bracelets.map((b, i) => `Bracelet ${i + 1} : ${colorOf(b)}`),
    message && `Message : ${message}`,
    `Fichier à joindre : ${name}`,
  ].filter(Boolean).join('\n');

  if (pdfUrl) URL.revokeObjectURL(pdfUrl);
  pdfUrl = URL.createObjectURL(file);
  const dl = $('sd-download');
  dl.href = pdfUrl;
  dl.download = name;
  $('sd-number').textContent = number;
  $('sd-mail').href = `mailto:${CONTACT}?subject=${encodeURIComponent(`Maquette bracelet ${number}`)}&body=${encodeURIComponent(text.replace(/\n/g, '\r\n'))}`;
  $('sd-copy').onclick = () => navigator.clipboard.writeText(text)
    .then(() => toast('Message copié ✦'), () => toast('Copie impossible sur ce navigateur.'));
  const share = $('sd-share');
  share.hidden = !navigator.canShare?.({ files: [file] });
  share.onclick = () => navigator.share({ files: [file], title: `Maquette ${number}`, text }).catch(() => {});
  dl.click();
}
