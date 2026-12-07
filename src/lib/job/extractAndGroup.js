import { extractSku } from '../sku/extractor.js';
import { clusterSkus } from '../sku/matcher.js';
import { needsOcr } from '../pdf/needsOcr.js';
import { extractPdfFile } from '../pdf/runExtract.js';

export async function extractAndGroup(file, settings, mappings, hooks = {}) {
  const pages = await extractPdfFile(file, {
    shouldCancel: hooks.shouldCancel,
    onProgress: (progress) => hooks.onProgress?.({
      phase: 'extracting',
      current: progress.current,
      total: progress.total,
      message: `Reading label ${progress.current} of ${progress.total}`,
    }),
  });

  if (hooks.shouldCancel?.()) {
    const error = new Error('Sorting was cancelled.');
    error.code = 'CANCELLED';
    error.partial = pages;
    throw error;
  }

  let prepared = pages.map((page) => {
    const found = extractSku(page.text, settings);
    return {
      pageIndex: page.pageIndex,
      pageNumber: page.pageNumber,
      text: page.text,
      sku: found.sku,
      extract: found,
      error: page.error || null,
    };
  });

  const targets = prepared.filter((page) => !page.sku && needsOcr(page.text) && settings.ocrEnabled !== false);
  let warning = '';
  if (targets.length) {
    hooks.onProgress?.({
      phase: 'ocr',
      current: 0,
      total: targets.length,
      message: `Preparing OCR for ${targets.length} scanned ${targets.length === 1 ? 'page' : 'pages'}`,
    });
    try {
      const { ocrPages } = await import('../pdf/ocr.js');
      const recognized = await ocrPages(file, targets, {
        shouldCancel: hooks.shouldCancel,
        onProgress: (progress) => hooks.onProgress?.({
          phase: 'ocr',
          current: progress.current,
          total: progress.total,
          message: `Reading scanned label ${progress.current} of ${progress.total}`,
        }),
      });
      const byIndex = new Map(recognized.map((item) => [item.pageIndex, item.text]));
      prepared = prepared.map((page) => {
        if (!byIndex.has(page.pageIndex)) return page;
        const text = byIndex.get(page.pageIndex) || '';
        const found = extractSku(text, settings);
        return {
          ...page,
          text: text || page.text,
          sku: found.sku,
          extract: found.sku ? { ...found, method: 'ocr' } : found,
        };
      });
    } catch (error) {
      if (error?.code === 'CANCELLED') {
        error.partial = prepared;
        throw error;
      }
      warning = `OCR did not finish (${error.message}). Scanned pages were left for review.`;
    }
  }

  hooks.onProgress?.({ phase: 'matching', current: 1, total: 1, message: 'Grouping similar SKUs' });
  const clustered = clusterSkus(prepared.map((page) => ({
    pageIndex: page.pageIndex,
    sku: page.sku,
    reason: page.sku ? null : reasonFor(page, settings),
  })), mappings, settings);

  return { pages: prepared, groups: clustered.groups, unidentified: clustered.unidentified, warning };
}

function reasonFor(page, settings) {
  if (page.error) return 'This page could not be read.';
  if (needsOcr(page.text) && settings.ocrEnabled === false) return 'No text layer, and OCR is turned off.';
  if (needsOcr(page.text)) return 'OCR could not find a SKU.';
  return 'No SKU field found.';
}
