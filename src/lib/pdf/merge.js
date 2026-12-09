import { PDFDocument } from 'pdf-lib';
import { toUint8 } from './bytes.js';

export async function mergePdfBytes(parts) {
  const out = await PDFDocument.create();
  for (const part of parts) {
    const src = await PDFDocument.load(toUint8(part), { ignoreEncryption: true, updateMetadata: false });
    const copied = await out.copyPages(src, src.getPageIndices());
    copied.forEach((page) => out.addPage(page));
  }
  return out.save();
}
