import { PDFDocument } from 'pdf-lib';
import { MAX_PDF_BYTES } from '../constants.js';
import { hasPdfHeader, toUint8 } from './bytes.js';
import { normalizePdfError } from './errors.js';

export async function validatePdf(data) {
  const bytes = toUint8(data);
  if (bytes.length < 5 || !hasPdfHeader(bytes)) {
    const error = new Error('This file does not look like a PDF.');
    error.code = 'PDF_CORRUPT';
    throw error;
  }
  if (bytes.length > MAX_PDF_BYTES) {
    const error = new Error('This PDF is over 400 MB. Split it into smaller files, then sort those.');
    error.code = 'PDF_TOO_LARGE';
    throw error;
  }
  try {
    const doc = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
    const pageCount = doc.getPageCount();
    if (!pageCount) {
      const error = new Error('This PDF has no pages.');
      error.code = 'PDF_EMPTY';
      throw error;
    }
    return { pageCount, byteLength: bytes.length };
  } catch (error) {
    if (error.code) throw error;
    throw normalizePdfError(error);
  }
}
