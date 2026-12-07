export function soften(value) {
  return String(value ?? '')
    .replace(/[_/|]+/g, ' ')
    .replace(/-/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeSkuKey(value) {
  return soften(value).toUpperCase();
}

export function isSequenceSuffix(token) {
  return /^0\d+$/.test(token) || /^\d{3,4}$/.test(token);
}

export function stripSuffixDisplay(value) {
  const parts = soften(value).split(' ').filter(Boolean);
  while (parts.length > 1 && isSequenceSuffix(parts[parts.length - 1].toUpperCase())) {
    parts.pop();
  }
  return parts.join(' ');
}

export function completeness(display) {
  return display.split(/\s+/).filter(Boolean).reduce((sum, token) => sum + token.length, 0);
}
