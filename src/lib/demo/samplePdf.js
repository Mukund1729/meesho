import { PDFDocument } from 'pdf-lib';
import { DEMO_SCAN_SKU, DEMO_SPECS } from './demoSpecs.js';
import { makeTextLabelPdf } from './labelPdf.js';

export async function buildDemoPdf() {
  const pdf = await PDFDocument.load(await makeTextLabelPdf(DEMO_SPECS));
  const image = await pdf.embedPng(await renderScannedLabel(DEMO_SCAN_SKU));
  const page = pdf.addPage([396, 612]);
  page.drawImage(image, { x: 0, y: 0, width: 396, height: 612 });
  return pdf.save();
}

export const DEMO_PAGE_COUNT = DEMO_SPECS.length + 1;

async function renderScannedLabel(sku) {
  const canvas = document.createElement('canvas');
  canvas.width = 1000;
  canvas.height = 1400;
  const context = canvas.getContext('2d');
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = '#111111';
  context.font = 'bold 54px sans-serif';
  context.fillText('MEESHO SHIPPING LABEL', 70, 140);
  context.font = 'bold 48px sans-serif';
  context.fillText(`SKU: ${sku}`, 70, 280);
  context.font = '32px sans-serif';
  context.fillText('Qty: 1', 70, 360);
  context.fillText('Ship To', 70, 470);
  context.fillText('Asha Verma', 70, 530);
  context.fillText('12 Residency Road', 70, 590);
  context.fillText('Bengaluru 560025', 70, 650);
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  return new Uint8Array(await blob.arrayBuffer());
}
