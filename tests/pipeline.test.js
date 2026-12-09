import { PDFDocument } from 'pdf-lib';
import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { makeTextLabelPdf } from '../src/lib/demo/labelPdf.js';
import { DEMO_SPECS } from '../src/lib/demo/demoSpecs.js';
import { extractAllPages } from '../src/lib/pdf/extractText.js';
import { extractSku } from '../src/lib/sku/extractor.js';
import { clusterSkus } from '../src/lib/sku/matcher.js';
import { generateOutputs, partitionReady, printPlan } from '../src/lib/pdf/generate.js';
import { approveAll } from '../src/lib/grouping/actions.js';
import { buildSummary, zipPdfs } from '../src/lib/export/zip.js';
import { validatePdf } from '../src/lib/pdf/validate.js';
import { normalizePdfError } from '../src/lib/pdf/errors.js';
import { needsOcr } from '../src/lib/pdf/needsOcr.js';
import { loadNodePdfjs } from './pdfjsNode.js';

async function textOf(bytes) {
  const pdfjs = await loadNodePdfjs();
  return extractAllPages(pdfjs, bytes);
}

describe('PDF text extraction and original page copy', () => {
  it('extracts the SKU from every text label and leaves the address page unidentified', async () => {
    const bytes = await makeTextLabelPdf(DEMO_SPECS);
    const pages = await textOf(bytes);
    expect(pages).toHaveLength(DEMO_SPECS.length);
    pages.forEach((page, index) => {
      const found = extractSku(page.text);
      expect(found.sku).toBe(DEMO_SPECS[index].sku);
      if (DEMO_SPECS[index].sku) expect(needsOcr(page.text)).toBe(false);
    });
    expect(needsOcr(pages.at(-1).text)).toBe(false);
    expect(extractSku(pages.at(-1).text).sku).toBeNull();
  });

  it('copies original pages without changing text, size, or rotation', async () => {
    const specs = [
      { sku: 'FURR BROWN 001', format: 'inline' },
      { sku: 'STRONG RED 010', format: 'sku-id', landscape: true, rotate: 90 },
      { sku: 'BLUE BOX M', format: 'next-line' },
    ];
    const bytes = await makeTextLabelPdf(specs);
    const sourcePages = await textOf(bytes);
    const source = await PDFDocument.load(bytes);
    const grouped = clusterSkus(sourcePages.map((page) => ({
      pageIndex: page.pageIndex,
      sku: extractSku(page.text).sku,
    })));
    const { files } = await generateOutputs(bytes, grouped.groups, grouped.unidentified, { preserveOrder: false });
    expect(files).toHaveLength(1);
    expect(files[0].verified).toBe(true);
    const plan = printPlan(grouped.groups, grouped.unidentified, false);
    const redSection = plan.sections.find((section) => section.masterName === 'STRONG RED');
    const copied = await PDFDocument.load(files[0].bytes);
    expect(copied.getPageCount()).toBe(3);
    const redPage = copied.getPage(redSection.startPage - 1);
    expect(redPage.getSize().width).toBeCloseTo(source.getPage(1).getSize().width, 2);
    expect(redPage.getSize().height).toBeCloseTo(source.getPage(1).getSize().height, 2);
    expect(redPage.getRotation().angle).toBe(source.getPage(1).getRotation().angle);

    const copiedText = await textOf(files[0].bytes);
    expect(extractSku(copiedText[redSection.startPage - 1].text).sku).toBe('STRONG RED 010');
    expect(extractSku(copiedText[redSection.startPage - 1].text).sku).toBe(extractSku(sourcePages[1].text).sku);
  });

  it('builds a zip whose PDF page counts match the groups', async () => {
    const bytes = await makeTextLabelPdf(DEMO_SPECS);
    const pages = await textOf(bytes);
    const clustered = clusterSkus(pages.map((page) => ({
      pageIndex: page.pageIndex,
      sku: extractSku(page.text).sku,
      reason: extractSku(page.text).sku ? null : 'No SKU field found',
    })));
    const ready = partitionReady(clustered.groups, clustered.unidentified, pages.length);
    expect(ready.ok).toBe(true);
    const { files } = await generateOutputs(bytes, clustered.groups, clustered.unidentified);
    expect(files.reduce((sum, file) => sum + file.pages, 0)).toBe(DEMO_SPECS.length);
    expect(files.every((file) => file.verified)).toBe(true);
    const blob = await zipPdfs(files, buildSummary({ fileName: 'demo.pdf', pageCount: pages.length, files }));
    const zip = await JSZip.loadAsync(await blob.arrayBuffer());
    const names = Object.keys(zip.files).filter((name) => name.endsWith('.pdf'));
    expect(names).toEqual(['labels-in-order.pdf']);
    const printBytes = await zip.file('labels-in-order.pdf').async('uint8array');
    const printDoc = await PDFDocument.load(printBytes);
    expect(printDoc.getPageCount()).toBe(DEMO_SPECS.length);
    const printText = await textOf(printBytes);
    const brownAt = printText.map((page, index) => (/BROWN|BRWN/.test(extractSku(page.text).sku || '') ? index : -1)).filter((index) => index >= 0);
    expect(brownAt).toHaveLength(3);
    expect(brownAt[2] - brownAt[0]).toBe(2);
  });

  it('sorts and copies a 1000-page label file', async () => {
    const families = [
      'ALPHA', 'BRAVO', 'CHARLIE', 'DELTA', 'ECHO', 'FOXTROT', 'GOLF', 'HOTEL',
      'INDIA', 'JULIET', 'KILO', 'LIMA', 'MIKE', 'NOVEMBER', 'OSCAR', 'PAPA',
      'QUEBEC', 'ROMEO', 'SIERRA', 'TANGO',
    ];
    const specs = [];
    for (const family of families) {
      const name = `${family} WIDGET`;
      const misspelled = `${family} WIDGT`;
      for (let n = 0; n < 40; n += 1) {
        specs.push({
          sku: `${name} ${String(n).padStart(3, '0')}`,
          format: n % 2 ? 'inline' : 'sku-id',
        });
      }
      for (let n = 0; n < 10; n += 1) {
        specs.push({
          sku: `${misspelled} ${String(40 + n).padStart(3, '0')}`,
          format: 'next-line',
        });
      }
    }
    expect(specs).toHaveLength(1000);
    const started = Date.now();
    const bytes = await makeTextLabelPdf(specs);
    const pages = await textOf(bytes);
    expect(pages).toHaveLength(1000);
    const clustered = clusterSkus(pages.map((page) => ({
      pageIndex: page.pageIndex,
      sku: extractSku(page.text).sku,
    })));
    expect(clustered.unidentified).toHaveLength(0);
    expect(clustered.groups).toHaveLength(20);
    expect(clustered.groups.every((group) => group.members.length === 50 && group.approved)).toBe(true);
    const { files } = await generateOutputs(bytes, clustered.groups, []);
    expect(files).toHaveLength(1);
    expect(files[0].pages).toBe(1000);
    expect(files[0].sections).toHaveLength(20);
    expect(files[0].verified).toBe(true);
    const blob = await zipPdfs(files, buildSummary({ fileName: 'bulk.pdf', pageCount: 1000, files }));
    const zip = await JSZip.loadAsync(await blob.arrayBuffer());
    expect(Object.keys(zip.files).filter((name) => name.endsWith('.pdf'))).toEqual(['labels-in-order.pdf']);
    expect(Date.now() - started).toBeLessThan(120000);
  });

  it('rejects a corrupted file and explains password protection', async () => {
    await expect(validatePdf(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]))).rejects.toMatchObject({
      code: 'PDF_CORRUPT',
    });
    const password = normalizePdfError({ name: 'PasswordException', message: 'No password given' });
    expect(password.code).toBe('PDF_PASSWORD');
    const bytes = await makeTextLabelPdf([{ sku: 'BLUE BOX M', format: 'inline' }]);
    await expect(validatePdf(bytes)).resolves.toMatchObject({ pageCount: 1 });
    const approved = approveAll(clusterSkus([{ pageIndex: 0, sku: 'BLUE BOX M' }]).groups);
    expect(partitionReady(approved, [], 1).ok).toBe(true);
  });
});
