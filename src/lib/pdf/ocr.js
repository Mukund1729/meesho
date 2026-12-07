import { createWorker } from 'tesseract.js';
import { getPdfjs } from './browserPdf.js';

export async function ocrPages(file, targets, hooks = {}) {
  const pdfjs = getPdfjs();
  const data = new Uint8Array(await file.arrayBuffer());
  const task = pdfjs.getDocument({
    data,
    disableRange: true,
    disableStream: true,
    isEvalSupported: false,
    verbosity: 0,
  });
  const doc = await task.promise;
  const worker = await createWorker('eng', 1, {
    logger: (message) => hooks.onOcrStatus?.(message),
  });

  try {
    const results = [];
    for (let index = 0; index < targets.length; index += 1) {
      if (hooks.shouldCancel?.()) {
        const error = new Error('Sorting was cancelled.');
        error.code = 'CANCELLED';
        throw error;
      }
      const target = targets[index];
      hooks.onProgress?.({ current: index + 1, total: targets.length });
      const page = await doc.getPage(target.pageNumber);
      const canvas = await renderPage(page);
      const recognized = await worker.recognize(canvas);
      results.push({ pageIndex: target.pageIndex, text: recognized?.data?.text || '' });
      page.cleanup?.();
      canvas.width = 0;
      canvas.height = 0;
    }
    return results;
  } finally {
    await worker.terminate().catch(() => {});
    await doc.destroy?.().catch?.(() => {});
  }
}

async function renderPage(page) {
  const base = page.getViewport({ scale: 1 });
  const scale = Math.min(2.2, 1800 / base.width);
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  const context = canvas.getContext('2d', { willReadFrequently: true });
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: context, viewport }).promise;
  return canvas;
}
