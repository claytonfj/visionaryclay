/**
 * PDF minimal d'une page contenant une image JPEG pleine page, à la taille
 * EXACTE demandée en millimètres (jamais A4 « ajusté ») : l'imprimeur reçoit
 * les tuiles à leurs vraies cotes.
 */

// Module partagé : utilisé par le serveur (src/pdf.js) et par le navigateur
// (version GitHub Pages). Uniquement des Uint8Array, pas de Buffer.
const u16 = (b, i) => (b[i] << 8) | b[i + 1];
const latin1 = (s) => Uint8Array.from(s, (c) => c.charCodeAt(0) & 0xff);
function concat(parts, length) {
  const out = new Uint8Array(length);
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

/** Lit largeur / hauteur / nombre de composantes d'un JPEG (marqueurs SOFn). */
export function jpegInfo(buf) {
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  let i = 2;
  while (i + 9 < buf.length) {
    if (buf[i] !== 0xff) { i++; continue; }
    const marker = buf[i + 1];
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { i += 2; continue; }
    const len = u16(buf, i + 2);
    // SOF0..SOF15 sauf DHT (C4), JPG (C8), DAC (CC)
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      return { height: u16(buf, i + 5), width: u16(buf, i + 7), components: buf[i + 9] };
    }
    i += 2 + len;
  }
  return null;
}

const MM_TO_PT = 72 / 25.4;

export function jpegToPdf(jpeg, widthMm, heightMm, title = 'Planche') {
  const info = jpegInfo(jpeg);
  if (!info) throw new Error('JPEG invalide');
  const W = (widthMm * MM_TO_PT).toFixed(3);
  const H = (heightMm * MM_TO_PT).toFixed(3);
  const colorSpace = info.components === 1 ? '/DeviceGray' : info.components === 4 ? '/DeviceCMYK' : '/DeviceRGB';
  const content = `q ${W} 0 0 ${H} 0 0 cm /Im0 Do Q`;
  const safeTitle = String(title).replace(/[()\\\r\n]/g, ' ');

  const parts = [];
  const offsets = [];
  let length = 0;
  const push = (chunk) => {
    const b = typeof chunk === 'string' ? latin1(chunk) : chunk;
    parts.push(b);
    length += b.length;
  };
  const obj = (n, body) => { offsets[n] = length; push(`${n} 0 obj\n`); body(); push('\nendobj\n'); };

  push('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
  obj(1, () => push('<< /Type /Catalog /Pages 2 0 R >>'));
  obj(2, () => push('<< /Type /Pages /Kids [3 0 R] /Count 1 >>'));
  obj(3, () => push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /TrimBox [0 0 ${W} ${H}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`));
  obj(4, () => {
    push(`<< /Type /XObject /Subtype /Image /Width ${info.width} /Height ${info.height} /ColorSpace ${colorSpace} /BitsPerComponent 8 /Filter /DCTDecode${info.components === 4 ? ' /Decode [1 0 1 0 1 0 1 0]' : ''} /Length ${jpeg.length} >>\nstream\n`);
    push(jpeg);
    push('\nendstream');
  });
  obj(5, () => push(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`));
  obj(6, () => push(`<< /Title (${safeTitle}) /Producer (VisionaryClay) >>`));

  const xref = length;
  let table = `xref\n0 7\n0000000000 65535 f \n`;
  for (let n = 1; n <= 6; n++) table += `${String(offsets[n]).padStart(10, '0')} 00000 n \n`;
  push(table);
  push(`trailer\n<< /Size 7 /Root 1 0 R /Info 6 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return concat(parts, length);
}

/**
 * Planche d'impression vectorielle : chaque tuile est placée à sa position exacte
 * (mm) avec sa propre image JPEG haute définition (1200 dpi, fond perdu inclus),
 * traits de coupe et repères de bande en vectoriel. Rien n'est ré-échantillonné :
 * la qualité est celle des tuiles envoyées par le navigateur.
 *
 * geo = { pageW, pageH, tileW, tileH, gap, bleed, pitch, top, markOffset, markLen }
 * bands = [[jpeg Uint8Array × 12], …]
 */
export function sheetPdf(bands, geo, title = 'Planche') {
  const pt = (mm) => (mm * MM_TO_PT).toFixed(3);
  const PW = geo.pageW, PH = geo.pageH;
  const n = bands.length, perBand = bands[0]?.length ?? 0;
  const sw = perBand * geo.tileW + (perBand - 1) * geo.gap;
  const x0 = Math.round((PW - sw) / 2 * 100) / 100;
  const bw = geo.tileW + 2 * geo.bleed, bh = geo.tileH + 2 * geo.bleed;
  const off = geo.bleed + geo.markOffset, L = geo.markLen;
  const Y = (yTopMm) => PH - yTopMm; // PDF : origine en bas à gauche

  const images = [];
  let content = '1 1 1 rg 0 0 ' + pt(PW) + ' ' + pt(PH) + ' re f\n';
  bands.forEach((row, i) => {
    const y = geo.top + i * geo.pitch;
    row.forEach((jpeg, j) => {
      const info = jpegInfo(jpeg);
      if (!info) throw new Error('JPEG invalide');
      const name = `Im${images.length}`;
      images.push({ name, jpeg, info });
      const xl = x0 + j * (geo.tileW + geo.gap);
      content += `q ${pt(bw)} 0 0 ${pt(bh)} ${pt(xl - geo.bleed)} ${pt(Y(y - geo.bleed + bh))} cm /${name} Do Q\n`;
    });
  });

  // Traits de coupe (hors fond perdu) — gris foncé, 0,12 mm
  content += `0.333 G ${pt(0.12)} w\n`;
  const line = (xa, ya, xb, yb) => { content += `${pt(xa)} ${pt(Y(ya))} m ${pt(xb)} ${pt(Y(yb))} l\n`; };
  for (let i = 0; i < n; i++) {
    const y = geo.top + i * geo.pitch;
    for (let j = 0; j < perBand; j++) {
      const xl = x0 + j * (geo.tileW + geo.gap);
      for (const x of [xl, xl + geo.tileW]) {
        line(x, y - off, x, y - off - L);
        line(x, y + geo.tileH + off, x, y + geo.tileH + off + L);
      }
    }
    for (const yy of [y, y + geo.tileH]) {
      line(x0 - off, yy, x0 - off - L, yy);
      line(x0 + sw + off, yy, x0 + sw + off + L, yy);
    }
  }
  content += 'S\n';

  // Repères de bande « B1 », « B2 »… alignés à droite devant chaque bande
  const fs = 2.4 * MM_TO_PT;
  content += '0.533 g\n';
  for (let i = 0; i < n; i++) {
    const label = `B${i + 1}`;
    const wMm = label.length * 0.62 * 2.4; // largeur approx. Helvetica-Bold
    const xr = x0 - off - L - 1.2;
    const yc = geo.top + i * geo.pitch + geo.tileH / 2;
    content += `BT /F1 ${fs.toFixed(2)} Tf ${pt(xr - wMm)} ${pt(Y(yc + 0.85))} Td (${label}) Tj ET\n`;
  }

  const parts = [];
  const offsets = [];
  let length = 0;
  const push = (chunk) => {
    const b = typeof chunk === 'string' ? latin1(chunk) : chunk;
    parts.push(b);
    length += b.length;
  };
  const obj = (num, body) => { offsets[num] = length; push(`${num} 0 obj\n`); body(); push('\nendobj\n'); };
  const FIRST_IMG = 7;
  const xobjects = images.map((im, k) => `/${im.name} ${FIRST_IMG + k} 0 R`).join(' ');
  const safeTitle = String(title).replace(/[()\\\r\n]/g, ' ');

  push('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
  obj(1, () => push('<< /Type /Catalog /Pages 2 0 R >>'));
  obj(2, () => push('<< /Type /Pages /Kids [3 0 R] /Count 1 >>'));
  obj(3, () => push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pt(PW)} ${pt(PH)}] /TrimBox [0 0 ${pt(PW)} ${pt(PH)}] /Resources << /Font << /F1 4 0 R >> /XObject << ${xobjects} >> >> /Contents 5 0 R >>`));
  obj(4, () => push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>'));
  obj(5, () => push(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`));
  obj(6, () => push(`<< /Title (${safeTitle}) /Producer (VisionaryClay) >>`));
  images.forEach((im, k) => obj(FIRST_IMG + k, () => {
    const cs = im.info.components === 1 ? '/DeviceGray' : im.info.components === 4 ? '/DeviceCMYK' : '/DeviceRGB';
    push(`<< /Type /XObject /Subtype /Image /Width ${im.info.width} /Height ${im.info.height} /ColorSpace ${cs} /BitsPerComponent 8 /Filter /DCTDecode${im.info.components === 4 ? ' /Decode [1 0 1 0 1 0 1 0]' : ''} /Length ${im.jpeg.length} >>\nstream\n`);
    push(im.jpeg);
    push('\nendstream');
  }));

  const total = FIRST_IMG + images.length;
  const xref = length;
  let table = `xref\n0 ${total}\n0000000000 65535 f \n`;
  for (let k = 1; k < total; k++) table += `${String(offsets[k]).padStart(10, '0')} 00000 n \n`;
  push(table);
  push(`trailer\n<< /Size ${total} /Root 1 0 R /Info 6 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return concat(parts, length);
}
