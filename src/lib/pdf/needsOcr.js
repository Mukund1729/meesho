export function needsOcr(text) {
  return (text || '').replace(/\s+/g, '').length < 8;
}
