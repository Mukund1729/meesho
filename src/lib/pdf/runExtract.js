import { getPdfjs } from './browserPdf.js';
import { extractAllPages } from './extractText.js';

export function extractPdfFile(file, hooks = {}) {
  return new Promise((resolve, reject) => {
    let worker;
    try {
      worker = new Worker(new URL('../../workers/extract.worker.js', import.meta.url), { type: 'module' });
    } catch (error) {
      extractOnMain(file, hooks).then(resolve, reject);
      return;
    }

    let settled = false;
    const finish = (callback, value) => {
      if (settled) return;
      settled = true;
      clearInterval(timer);
      worker.terminate();
      callback(value);
    };

    const timer = setInterval(() => {
      if (hooks.shouldCancel?.()) worker.postMessage({ type: 'cancel' });
    }, 200);

    worker.onmessage = (event) => {
      const message = event.data || {};
      if (message.type === 'progress') hooks.onProgress?.(message);
      if (message.type === 'done') finish(resolve, message.pages);
      if (message.type === 'error') {
        const error = new Error(message.message);
        error.code = message.code;
        error.partial = message.partial;
        if (error.code === 'CANCELLED' || error.code === 'PDF_PASSWORD' || error.code === 'PDF_CORRUPT') {
          finish(reject, error);
          return;
        }
        finish(() => {}, null);
        extractOnMain(file, hooks).then(resolve, reject);
      }
    };

    worker.onerror = () => {
      finish(() => {}, null);
      extractOnMain(file, hooks).then(resolve, reject);
    };

    file.arrayBuffer().then((buffer) => {
      const copy = buffer.slice(0);
      worker.postMessage({ type: 'extract', data: copy }, [copy]);
    }).catch((error) => finish(reject, error));
  });
}

async function extractOnMain(file, hooks) {
  const pdfjs = getPdfjs();
  const data = await file.arrayBuffer();
  return extractAllPages(pdfjs, data, hooks);
}
