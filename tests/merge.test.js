import { PDFDocument, StandardFonts } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { mergePdfBytes } from '../src/lib/pdf/merge.js';
import { extractAllPages } from '../src/lib/pdf/extractText.js';
import { loadNodePdfjs } from './pdfjsNode.js';

async function onePage(word) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage();
  page.drawText(word, { x: 50, y: 700, size: 18, font });
  return doc.save();
}

describe('merge account PDFs', () => {
  it('keeps the first account in front of the second', async () => {
    const merged = await mergePdfBytes([
      await onePage('ACCOUNT ONE'),
      await onePage('ACCOUNT TWO'),
    ]);
    const doc = await PDFDocument.load(merged);
    expect(doc.getPageCount()).toBe(2);
    const pdfjs = await loadNodePdfjs();
    const pages = await extractAllPages(pdfjs, merged);
    expect(pages.map((page) => page.text)).toEqual(['ACCOUNT ONE', 'ACCOUNT TWO']);
  });
});
