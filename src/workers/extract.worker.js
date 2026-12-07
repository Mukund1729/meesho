import { getPdfjs } from '../lib/pdf/browserPdf.js';
import { extractAllPages } from '../lib/pdf/extractText.js';

let cancel = false;

self.onmessage = async (event) => {
  if (event.data?.type === 'cancel') {
    cancel = true;
    return;
  }
  if (event.data?.type !== 'extract') return;
  cancel = false;
  try {
    const pdfjs = getPdfjs();
    const pages = await extractAllPages(pdfjs, event.data.data, {
      shouldCancel: () => cancel,
      onProgress: (progress) => self.postMessage({ type: 'progress', ...progress }),
    });
    self.postMessage({ type: 'done', pages });
  } catch (error) {
    self.postMessage({
      type: 'error',
      message: error?.message || 'Could not read this PDF.',
      code: error?.code || 'EXTRACT_FAILED',
      partial: error?.partial || [],
    });
  }
};
