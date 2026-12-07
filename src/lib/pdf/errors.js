export function normalizePdfError(error) {
  if (error?.code === 'CANCELLED' || error?.code === 'PDF_PASSWORD' || error?.code === 'PDF_CORRUPT' || error?.code === 'PDF_EMPTY' || error?.code === 'PDF_TOO_LARGE') {
    return error;
  }
  const name = error?.name || '';
  const message = error?.message || 'Could not read this PDF.';
  if (name === 'PasswordException' || /password|encrypt/i.test(message)) {
    const next = new Error('This PDF is password-protected. Unlock it, then upload the file again. Original pages can only be copied from an unlocked PDF.');
    next.code = 'PDF_PASSWORD';
    return next;
  }
  if (name === 'InvalidPDFException' || /invalid pdf|failed to parse|corrupt|not a pdf/i.test(message)) {
    const next = new Error('This PDF could not be read. The file may be corrupted or is not a real PDF.');
    next.code = 'PDF_CORRUPT';
    return next;
  }
  const next = new Error(message);
  next.code = 'PDF_READ_FAILED';
  return next;
}
