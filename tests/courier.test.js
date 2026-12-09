import { PDFDocument, StandardFonts } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { assignPartners, buildPartnerPdfs, detectPartner } from '../src/lib/courier/split.js';
import { mergePdfBytes } from '../src/lib/pdf/merge.js';

async function labelPdf(lines) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  lines.forEach((line) => {
    const page = doc.addPage([300, 400]);
    page.drawText(line, { x: 40, y: 300, size: 14, font });
  });
  return doc.save();
}

describe('delivery partner split', () => {
  it('reads Xpressbees and both spellings of Delhivery', () => {
    expect(detectPartner('Courier\nXpressbees\nAWB 123')).toBe('xpressbees');
    expect(detectPartner('Xpress Bees surface')).toBe('xpressbees');
    expect(detectPartner('Delhivery')).toBe('delhivery');
    expect(detectPartner('Dehlivery prepaid')).toBe('delhivery');
    expect(detectPartner('Shadowfax')).toBeNull();
  });

  it('copies each partner into its own PDF and keeps page order', async () => {
    const bytes = await labelPdf(['Delhivery', 'Xpressbees', 'Delhivery', 'Shadowfax']);
    const pages = [
      { pageIndex: 0, text: 'Delhivery' },
      { pageIndex: 1, text: 'Xpressbees' },
      { pageIndex: 2, text: 'Delhivery' },
      { pageIndex: 3, text: 'Shadowfax' },
    ];
    expect(assignPartners(pages).other).toEqual([3]);
    const { files } = await buildPartnerPdfs(bytes, pages);
    const delhivery = files.find((file) => file.id === 'delhivery');
    const xpress = files.find((file) => file.id === 'xpressbees');
    expect(delhivery.labels).toBe(2);
    expect(xpress.labels).toBe(1);
    expect(delhivery.verified).toBe(true);
    const copied = await PDFDocument.load(delhivery.bytes);
    expect(copied.getPageCount()).toBe(2);
  });

  it('merges two account PDFs before splitting by courier', async () => {
    const first = await labelPdf(['Delhivery']);
    const second = await labelPdf(['Xpressbees', 'Delhivery']);
    const merged = await mergePdfBytes([first, second]);
    const pages = [
      { pageIndex: 0, text: 'Delhivery' },
      { pageIndex: 1, text: 'Xpressbees' },
      { pageIndex: 2, text: 'Delhivery' },
    ];
    const { files } = await buildPartnerPdfs(merged, pages);
    expect(files.find((file) => file.id === 'delhivery').labels).toBe(2);
    expect(files.find((file) => file.id === 'xpressbees').labels).toBe(1);
  });
});
