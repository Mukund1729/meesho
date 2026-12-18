import { DEFAULT_LABELS } from '../constants.js';
import { parseSku } from './variants.js';

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function labelsFrom(config) {
  const source = config.labels?.length ? config.labels : DEFAULT_LABELS;
  return [...source]
    .map((label) => String(label).trim())
    .filter(Boolean)
    .sort((a, b) => b.length - a.length);
}

function matchLabel(line, label) {
  const body = escapeRegExp(label);
  const strict = new RegExp(`^[^A-Za-z]{0,4}(?:${body})\\b\\s*[:\\-#.]?\\s*(.*)$`, 'i');
  const match = line.match(strict);
  if (!match) return null;
  return match[1] || '';
}

function lineIsLabel(line, labels) {
  return labels.some((label) => {
    const re = new RegExp(`^[^A-Za-z]{0,4}${escapeRegExp(label)}\\b\\s*[:\\-#.]?\\s*$`, 'i');
    return re.test(line);
  });
}

const FIELD_WORDS = new Set([
  'SIZE', 'SIZES', 'SZ', 'COLOR', 'COLOUR', 'QTY', 'QUANTITY', 'PCS', 'PIECES',
  'PRICE', 'MRP', 'ORDER', 'AWB', 'SKU', 'PRODUCT', 'NAME', 'ITEM', 'CODE',
  'STYLE', 'FREE', 'FREESIZE', 'NO', 'NUMBER', 'ID', 'DETAILS',
]);

const SIZE_TOKENS = new Set([
  'XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL', 'XXXXL', 'XXS', '2XL', '3XL', '4XL', '5XL', '6XL',
  'FREE', 'FREESIZE', 'FS', 'SMALL', 'MEDIUM', 'LARGE',
]);

function cleanValue(value) {
  return value
    .replace(/\s+/g, ' ')
    .replace(/\s+(qty|quantity|pcs|pieces|order\s*id|awb|cod|prepaid|invoice)\b\s*[:#]?\s*.*$/i, '')
    .replace(/\|.*$/, '')
    .replace(/[:\-#.]+$/, '')
    .trim();
}

function isSizeToken(token) {
  if (SIZE_TOKENS.has(token)) return true;
  return /^(2[4-9]|3\d|4[0-6])$/.test(token);
}

export function isJunkSku(value) {
  const tokens = String(value || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
  if (!tokens.length) return true;
  return tokens.every((token) => FIELD_WORDS.has(token) || isSizeToken(token) || /^\d{1,2}$/.test(token));
}

function stripLooseQty(value) {
  const parts = value.split(/\s+/);
  if (parts.length < 3) return value;
  const last = parts[parts.length - 1];
  const prev = parts[parts.length - 2];
  if (!/^[1-9]$/.test(last)) return value;
  if (/^(model|mod|mdl)$/i.test(prev)) return value;
  parts.pop();
  return parts.join(' ');
}

function isPlausibleSku(value, minLength, maxLength) {
  if (!value) return false;
  if (value.length < minLength || value.length > maxLength) return false;
  const letters = value.match(/[A-Za-z]/g);
  if (!letters || letters.length < 2) return false;
  if (/^\d+$/.test(value.replace(/\s+/g, ''))) return false;
  if (/\b(road|street|nagar|colony|district|pincode|pin\s*code)\b/i.test(value)) return false;
  if ((value.match(/,/g) || []).length >= 2) return false;
  if (/\d{10,}/.test(value)) return false;
  if (/^(id|code|no|number)\b/i.test(value)) return false;
  return true;
}

function prepareValue(value) {
  return stripLooseQty(cleanValue(value));
}

function usableSku(value, minLength, maxLength) {
  const prepared = prepareValue(value);
  if (!prepared || isJunkSku(prepared)) return '';
  if (/^(size|sz|colou?r|qty|quantity|pcs|pieces|price|mrp)\b/i.test(prepared)) return '';
  if (!isPlausibleSku(prepared, minLength, maxLength)) return '';
  return prepared;
}

function looksLikeAddress(line) {
  return /\b(road|street|nagar|colony|district|pincode|pin\s*code|ship\s*to|pickup|sold\s*by|customer)\b/i.test(line);
}

function isColumnHeader(line) {
  return /\bsku\b/i.test(line) && /\bsize\b/i.test(line) && /\bqty\b/i.test(line);
}

function isRowSize(token) {
  if (!token) return false;
  if (/^(?:IND|UK|US|EU)-\d{1,2}$/i.test(token)) return true;
  return isSizeToken(token.toUpperCase());
}

function parseColumnRow(line) {
  const parts = line.replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  if (parts.length < 2) return '';
  const hadOrder = /^\d{8,}(?:[_-]\d+)?$/.test(parts[parts.length - 1]);
  if (hadOrder) parts.pop();
  const colorToken = parts[parts.length - 1] || '';
  if (/^[A-Za-z]{3,}$/.test(colorToken) && !/^(ind|uk|us|eu)$/i.test(colorToken)) parts.pop();
  const qtyToken = parts[parts.length - 1] || '';
  const beforeQty = parts[parts.length - 2] || '';
  if (/^[1-9]$/.test(qtyToken) && isRowSize(beforeQty)) parts.pop();
  let size = '';
  if (parts.length > 1 && isRowSize(parts[parts.length - 1])) size = parts.pop();
  const sku = parts.join(' ');
  if (!hadOrder && !size) return '';
  if (!sku || isJunkSku(sku)) return '';
  const color = /^[A-Za-z]{3,}$/.test(colorToken) && !/^(ind|uk|us|eu)$/i.test(colorToken) ? colorToken : '';
  const keptColor = color && !ignoreColorField(sku, color) ? color : '';
  return [sku, size, keptColor].filter(Boolean).join(' ');
}

function ignoreColorField(sku, color) {
  const named = parseSku(sku).colors;
  if (!named.length) return false;
  const incoming = parseSku(String(color)).colors;
  if (!incoming.length) return true;
  return incoming.some((item) => !named.includes(item));
}

function takeFollowingProduct(lines, start, labels, minLength, maxLength) {
  const stop = Math.min(lines.length, start + 8);
  for (let j = start; j < stop; j += 1) {
    const line = lines[j];
    if (looksLikeAddress(line)) break;
    if (lineIsLabel(line, labels)) continue;
    if (/^(size|sz|colou?r|qty|quantity|pcs|pieces|price|mrp|order|awb|sku)\b/i.test(line)) continue;
    const value = usableSku(line, minLength, maxLength);
    if (value) return value;
  }
  return '';
}

function traitOnLine(line, kind) {
  const match = kind === 'size'
    ? line.match(/^(?:size|sz)\s*[:\-.]+\s*(.+)$/i) || line.match(/^(?:size|sz)\s+(.+)$/i)
    : line.match(/^(?:colou?r)\s*[:\-.]+\s*(.+)$/i) || line.match(/^(?:colou?r)\s+(.+)$/i);
  if (!match) return '';
  const first = match[1].replace(/\s+/g, ' ').trim().split(/\s+/)[0] || '';
  if (!first || /^(qty|quantity|pcs|price|sku)$/i.test(first)) return '';
  if (kind === 'size') {
    const token = first.toUpperCase();
    if (token === 'FS' || token === 'FREESIZE') return 'FREE';
    if (isSizeToken(token) || token === 'FREE') return first;
    return '';
  }
  if (isJunkSku(first) || first.length < 3) return '';
  return first;
}

function containsToken(sku, trait) {
  return ` ${sku.toUpperCase()} `.includes(` ${trait.toUpperCase()} `);
}

function bareTrait(lines, index, kind) {
  const label = kind === 'size' ? /^(?:size|sz)\s*[:\-.]?\s*$/i : /^(?:colou?r)\s*[:\-.]?\s*$/i;
  if (!label.test(lines[index])) return '';
  const next = (lines[index + 1] || '').split(/\s+/)[0] || '';
  if (!next) return '';
  if (kind === 'size') {
    const token = next.toUpperCase();
    if (token === 'FS' || token === 'FREESIZE') return 'FREE';
    if (isSizeToken(token) || token === 'FREE') return next;
    return '';
  }
  if (isJunkSku(next) || next.length < 3) return '';
  return next;
}

function withNearbyTraits(sku, lines) {
  let size = '';
  let color = '';
  for (let index = 0; index < lines.length; index += 1) {
    if (!size) size = traitOnLine(lines[index], 'size') || bareTrait(lines, index, 'size');
    if (!color) color = traitOnLine(lines[index], 'color') || bareTrait(lines, index, 'color');
  }
  let result = sku;
  if (color && !containsToken(result, color) && !ignoreColorField(result, color)) result = `${result} ${color}`;
  if (size && !containsToken(result, size)) result = `${result} ${size}`;
  return result.replace(/\s+/g, ' ').trim();
}

function finish(value, method, label, lines) {
  return {
    sku: withNearbyTraits(value, lines),
    confidence: method === 'same-line' ? 0.98 : 0.9,
    label,
    method,
    reason: null,
  };
}

export function extractSku(text, config = {}) {
  const labels = labelsFrom(config);
  const minLength = config.minLength ?? 2;
  const maxLength = config.maxLength ?? 100;
  if (!text || !String(text).trim()) {
    return { sku: null, confidence: 0, label: null, method: null, reason: 'empty' };
  }

  const lines = String(text)
    .split(/\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  for (let i = 0; i < lines.length; i += 1) {
    for (const label of labels) {
      const raw = matchLabel(lines[i], label);
      if (raw === null) continue;
      const prepared = prepareValue(raw);
      const sameLine = usableSku(raw, minLength, maxLength);
      if (sameLine) return finish(sameLine, 'same-line', label, lines);
      const headerOnly = !prepared || isJunkSku(prepared) || /^(size|sz|colou?r|qty|quantity|pcs|pieces|price|mrp)\b/i.test(prepared);
      if (!headerOnly) continue;
      if (isColumnHeader(lines[i])) {
        for (let j = i + 1; j < Math.min(lines.length, i + 3); j += 1) {
          const row = usableSku(parseColumnRow(lines[j]), minLength, maxLength);
          if (row) return finish(row, 'next-line', label, lines);
        }
      }
      const following = takeFollowingProduct(lines, i + 1, labels, minLength, maxLength);
      if (following) return finish(following, 'next-line', label, lines);
    }
  }

  for (let i = 0; i < lines.length; i += 1) {
    const named = lines[i].match(/^(?:product\s*name|item\s*name)\b\s*[:\-.]?\s*(.*)$/i);
    if (!named) continue;
    const sameLine = usableSku(named[1], minLength, maxLength);
    if (sameLine) return finish(sameLine, 'same-line', 'PRODUCT NAME', lines);
    const following = takeFollowingProduct(lines, i + 1, labels, minLength, maxLength);
    if (following) return finish(following, 'next-line', 'PRODUCT NAME', lines);
  }

  return { sku: null, confidence: 0, label: null, method: null, reason: 'not-found' };
}
