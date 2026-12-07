import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { createCanvas } from '@napi-rs/canvas';
import { createWorker } from 'tesseract.js';
import { extractSku } from '../src/lib/sku/extractor.js';
import { extractAllPages } from '../src/lib/pdf/extractText.js';
import { needsOcr } from '../src/lib/pdf/needsOcr.js';
import { compareParsed, parseSku } from '../src/lib/sku/variants.js';
import { loadNodePdfjs } from './pdfjsNode.js';

function labelPng(sku) {
  const canvas = createCanvas(1000, 1400);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 1000, 1400);
  ctx.fillStyle = '#111111';
  ctx.font = 'bold 54px sans-serif';
  ctx.fillText('MEESHO SHIPPING LABEL', 70, 140);
  ctx.font = 'bold 48px sans-serif';
  ctx.fillText(`SKU: ${sku}`, 70, 280);
  ctx.font = '32px sans-serif';
  ctx.fillText('Qty: 1', 70, 360);
  ctx.fillText('Ship To', 70, 470);
  ctx.fillText('Asha Verma', 70, 530);
  ctx.fillText('12 Residency Road', 70, 590);
  ctx.fillText('Bengaluru 560025', 70, 650);
  return canvas.toBuffer('image/png');
}

describe('scanned label OCR', () => {
  it('finds no text layer on an image PDF, then reads the SKU with OCR', async () => {
    const sku = 'FURR BROWN 001';
    const png = labelPng(sku);
    const pdf = await PDFDocument.create();
    const image = await pdf.embedPng(png);
    const page = pdf.addPage([396, 612]);
    page.drawImage(image, { x: 0, y: 0, width: 396, height: 612 });
    const bytes = await pdf.save();

    const pdfjs = await loadNodePdfjs();
    const pages = await extractAllPages(pdfjs, bytes);
    expect(pages).toHaveLength(1);
    expect(needsOcr(pages[0].text)).toBe(true);
    expect(extractSku(pages[0].text).sku).toBeNull();

    const worker = await createWorker('eng');
    try {
      const recognized = await worker.recognize(png);
      const found = extractSku(recognized.data.text || '');
      expect(found.sku).toBeTruthy();
      const score = compareParsed(parseSku(found.sku), parseSku(sku)).score;
      expect(score).toBeGreaterThanOrEqual(0.84);
    } finally {
      await worker.terminate();
    }
  });
});
