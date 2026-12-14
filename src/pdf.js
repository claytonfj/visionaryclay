// Le code du PDF est partagé avec le navigateur : public/assets/js/bazo/pdf.js
import * as pdf from '../public/assets/js/bazo/pdf.js';

const toBuffer = (u8) => Buffer.from(u8.buffer, u8.byteOffset, u8.byteLength);

export const jpegInfo = pdf.jpegInfo;
export const jpegToPdf = (...args) => toBuffer(pdf.jpegToPdf(...args));
export const sheetPdf = (...args) => toBuffer(pdf.sheetPdf(...args));
