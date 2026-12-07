import { toUint8 } from './bytes.js';
import { normalizePdfError } from './errors.js';

export function rebuildLines(items) {
  const rows = [];
  for (const item of items || []) {
    const str = item?.str ?? '';
    if (!str.trim()) continue;
    const y = item.transform?.[5];
    const x = item.transform?.[4] ?? 0;
    if (typeof y !== 'number') {
      rows.push({ y: rows.length ? rows[0].y - rows.length : 0, parts: [{ x, str }] });
      continue;
    }
    let row = null;
    for (let i = rows.length - 1; i >= 0 && i >= rows.length - 8; i -= 1) {
      if (Math.abs(rows[i].y - y) <= 4) {
        row = rows[i];
        break;
      }
    }
    if (!row) {
      row = { y, parts: [] };
      rows.push(row);
    }
    row.parts.push({ x, str });
  }
  rows.sort((a, b) => b.y - a.y);
  return rows
    .map((row) => row.parts
      .sort((a, b) => a.x - b.x)
      .map((part) => part.str)
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim())
    .filter(Boolean)
    .join('\n');
}

export async function extractAllPages(pdfjs, data, hooks = {}) {
  const bytes = toUint8(data);
  let doc;
  const pages = [];
  try {
    const task = pdfjs.getDocument({
      data: bytes,
      disableRange: true,
      disableStream: true,
      isEvalSupported: false,
      verbosity: 0,
    });
    doc = await task.promise;
    const total = doc.numPages;
    for (let number = 1; number <= total; number += 1) {
      if (hooks.shouldCancel?.()) {
        const error = new Error('Sorting was cancelled.');
        error.code = 'CANCELLED';
        error.partial = pages;
        throw error;
      }
      try {
        const page = await doc.getPage(number);
        const content = await page.getTextContent();
        pages.push({
          pageIndex: number - 1,
          pageNumber: number,
          text: rebuildLines(content.items).slice(0, 50000),
        });
        page.cleanup?.();
      } catch (error) {
        pages.push({
          pageIndex: number - 1,
          pageNumber: number,
          text: '',
          error: error?.message || 'This page could not be read.',
        });
      }
      if (number % 5 === 0 || number === total) {
        hooks.onProgress?.({ current: number, total });
      }
      if (number % 20 === 0) await new Promise((resolve) => setTimeout(resolve, 0));
    }
    return pages;
  } catch (error) {
    if (error?.code === 'CANCELLED') throw error;
    throw normalizePdfError(error);
  } finally {
    try {
      await doc?.destroy?.();
    } catch {
      // The document is already unusable if destroy fails.
    }
  }
}
