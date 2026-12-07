import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
let loading;

export function loadNodePdfjs() {
  if (!loading) {
    loading = (async () => {
      const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
      const worker = await import('pdfjs-dist/legacy/build/pdf.worker.mjs');
      globalThis.pdfjsWorker = worker;
      const workerPath = require.resolve('pdfjs-dist/legacy/build/pdf.worker.mjs');
      const { pathToFileURL } = await import('node:url');
      pdfjs.GlobalWorkerOptions.workerSrc = pathToFileURL(workerPath).href;
      return pdfjs;
    })();
  }
  return loading;
}
