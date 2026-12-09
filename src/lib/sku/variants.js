import { levenshtein, isSingleInsertion } from './levenshtein.js';

const COLORS = new Set([
  'BLACK', 'BROWN', 'RED', 'BLUE', 'GREEN', 'WHITE', 'PINK', 'GRAY', 'YELLOW', 'ORANGE',
  'PURPLE', 'MAROON', 'BEIGE', 'NAVY', 'GOLD', 'SILVER', 'CREAM', 'KHAKI', 'OLIVE', 'TEAL',
  'MAGENTA', 'WINE', 'MUSTARD', 'PEACH', 'CORAL', 'IVORY', 'CHARCOAL', 'MULTI', 'VIOLET',
  'INDIGO', 'TURQUOISE', 'LAVENDER', 'MINT', 'RUST', 'TAN', 'CAMEL', 'OFFWHITE', 'BURGUNDY',
  'LILAC', 'APRICOT',
]);

const MATCH_CANON = {
  BRWN: 'BROWN',
  BRN: 'BROWN',
  BLK: 'BLACK',
  WHT: 'WHITE',
  GRY: 'GRAY',
  GREY: 'GRAY',
  GRN: 'GREEN',
  BLU: 'BLUE',
  ORG: 'ORANGE',
  ORNG: 'ORANGE',
  PNK: 'PINK',
  PRP: 'PURPLE',
  YLW: 'YELLOW',
  SLR: 'SILVER',
  GLD: 'GOLD',
  CRM: 'CREAM',
  MLT: 'MULTI',
  MULTICOLOUR: 'MULTI',
  MULTICOLOR: 'MULTI',
};

const DISPLAY_ABBREV = {
  BRWN: 'BROWN',
  BRN: 'BROWN',
  BLK: 'BLACK',
  WHT: 'WHITE',
  GRY: 'GRAY',
  GRN: 'GREEN',
  BLU: 'BLUE',
  ORG: 'ORANGE',
  ORNG: 'ORANGE',
  PNK: 'PINK',
  PRP: 'PURPLE',
  YLW: 'YELLOW',
  SLR: 'SILVER',
  GLD: 'GOLD',
  CRM: 'CREAM',
  MLT: 'MULTI',
};

const EXACT_SIZES = new Set([
  'XS', 'XL', 'XXL', 'XXXL', 'XXXXL', '2XL', '3XL', '4XL', '5XL', '6XL',
  'FREE', 'FREESIZE', 'FS', 'SMALL', 'MEDIUM', 'LARGE', 'XXS',
]);

const TRAILING_SIZES = new Set(['S', 'M', 'L']);
const NUMERIC_SIZES = new Set(['24', '26', '28', '30', '32', '34', '36', '38', '40', '42', '44', '46']);
const MODEL_WORDS = new Set(['MODEL', 'MOD', 'MDL']);
const SIZE_WORDS = new Set(['SIZE', 'SZ']);

export function prettifyMaster(display) {
  return display
    .split(/\s+/)
    .filter(Boolean)
    .map((token) => DISPLAY_ABBREV[token.toUpperCase()] || token)
    .join(' ');
}

export function scoreToken(left, right) {
  if (!left || !right) return 0;
  if (left === right) return 1;
  if (left.replace(/\D/g, '') !== right.replace(/\D/g, '')) return 0;
  const shorter = left.length <= right.length ? left : right;
  const longer = left.length <= right.length ? right : left;
  if (
    shorter.length >= 3
    && longer.length - shorter.length <= 2
    && spellingKey(left).length >= 2
    && spellingKey(left) === spellingKey(right)
  ) {
    return 0.96;
  }
  if (shorter.length >= 3 && longer.length - shorter.length <= 2 && squeezeRepeats(left) === squeezeRepeats(right)) {
    return 0.96;
  }
  if (shorter.length >= 3 && longer.length === shorter.length + 1 && isSingleInsertion(shorter, longer)) {
    return 0.96;
  }
  if (isAbbreviation(shorter, longer)) return 0.94;
  if (left.length === right.length && shorter.length >= 6 && levenshtein(left, right) === 1) return 0.85;
  return 0;
}

function squeezeRepeats(value) {
  return value.replace(/(.)\1+/g, '$1');
}

export function spellingKey(token) {
  return squeezeRepeats(token).replace(/[AEIOU]/g, '');
}

export function familyKey(parsed) {
  return articleTokens(parsed).map((token) => spellingKey(token)).join(' ');
}

function articleTokens(parsed) {
  return parsed.baseTokens.filter((token) => !/^\d+$/.test(token));
}

const COLOR_BY_SPELLING = new Map();
for (const color of COLORS) {
  const key = spellingKey(color);
  if (!key) continue;
  COLOR_BY_SPELLING.set(key, COLOR_BY_SPELLING.has(key) ? '' : color);
}

function isAbbreviation(shorter, longer) {
  if (shorter.length < 3 || longer.length < 4) return false;
  if (shorter.length >= longer.length) return false;
  if (longer.length - shorter.length > 2) return false;
  if (shorter.length / longer.length < 0.6) return false;
  if (shorter[0] !== longer[0]) return false;
  let index = 0;
  for (const char of longer) {
    if (char === shorter[index]) index += 1;
    if (index === shorter.length) return true;
  }
  return false;
}

export function parseSku(raw) {
  const original = String(raw ?? '').replace(/\s+/g, ' ').trim();
  const softened = original.replace(/[_/|]+/g, ' ').replace(/-/g, ' ').replace(/\s+/g, ' ').trim();
  let tokens = softened.toUpperCase().split(' ').filter(Boolean);
  while (tokens.length > 1 && (/^0\d+$/.test(tokens[tokens.length - 1]) || /^\d{3,4}$/.test(tokens[tokens.length - 1]))) {
    tokens.pop();
  }
  tokens = tokens.flatMap((token) => {
    const canon = MATCH_CANON[stripGluedCode(token)] || stripGluedCode(token);
    return splitGluedColors(canon);
  });

  const colors = [];
  const sizes = [];
  const models = [];
  const baseTokens = [];

  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i];
    const next = tokens[i + 1];
    if (token === 'OFF' && next === 'WHITE') {
      colors.push('OFFWHITE');
      i += 1;
      continue;
    }
    if (token === 'FREE' && (next === 'SIZE' || next === 'SZ')) {
      sizes.push('FREE');
      i += 1;
      continue;
    }
    if ((token === 'IND' || token === 'UK' || token === 'US' || token === 'EU') && /^\d{1,2}$/.test(next || '')) {
      sizes.push(`${token}-${next}`);
      i += 1;
      continue;
    }
    if (MODEL_WORDS.has(token) && next) {
      models.push(next);
      i += 1;
      continue;
    }
    if (TONE_WORDS.has(token)) continue;
    if (SIZE_WORDS.has(token)) {
      if (next && isKnownSize(next)) {
        sizes.push(normalizeSize(next));
        i += 1;
      }
      continue;
    }
    if (COLORS.has(token) || colorBySpelling(token)) {
      pushUnique(colors, COLORS.has(token) ? token : colorBySpelling(token));
      continue;
    }
    if (EXACT_SIZES.has(token)) {
      sizes.push(normalizeSize(token));
      continue;
    }
    if (TRAILING_SIZES.has(token) && i === tokens.length - 1) {
      sizes.push(token);
      continue;
    }
    if (NUMERIC_SIZES.has(token) && i === tokens.length - 1) {
      sizes.push(token);
      continue;
    }
    baseTokens.push(token);
  }

  return { original, colors, sizes, models, baseTokens };
}

const TONE_WORDS = new Set(['LIGHT', 'DARK']);
const COLOR_SUFFIXES = [...COLORS].sort((a, b) => b.length - a.length);

function splitGluedColors(token) {
  const pieces = [];
  let rest = token;
  for (let guard = 0; guard < 4 && rest.length > 3; guard += 1) {
    const color = COLOR_SUFFIXES.find((word) => rest.endsWith(word) && rest.length - word.length >= 3);
    const tone = [...TONE_WORDS].find((word) => rest.endsWith(word) && rest.length - word.length >= 3);
    const suffix = color || tone;
    if (!suffix) break;
    pieces.unshift(suffix);
    rest = rest.slice(0, -suffix.length);
  }
  if (!pieces.length || rest.length < 3) return [token];
  return [rest, ...pieces];
}

function colorBySpelling(token) {
  return COLOR_BY_SPELLING.get(spellingKey(token)) || '';
}

function stripGluedCode(token) {
  const match = token.match(/^([A-Z]{3,})(\d+)$/);
  return match ? match[1] : token;
}

function pushUnique(list, value) {
  if (!list.includes(value)) list.push(value);
}

function isKnownSize(token) {
  return EXACT_SIZES.has(token) || TRAILING_SIZES.has(token) || NUMERIC_SIZES.has(token);
}

function normalizeSize(token) {
  if (token === 'FS' || token === 'FREESIZE') return 'FREE';
  return token;
}

export function variantConflict(left, right) {
  return conflicts(left.colors, right.colors)
    || conflicts(left.sizes, right.sizes)
    || conflicts(left.models, right.models);
}

function conflicts(left, right) {
  if (!left.length && !right.length) return false;
  if (!left.length || !right.length) return true;
  if (left.length !== right.length) return true;
  const a = [...left].sort();
  const b = [...right].sort();
  return a.some((value, index) => value !== b[index]);
}

export function compareParsed(left, right) {
  if (variantConflict(left, right)) return { score: 0, conflict: true };
  if (!left.baseTokens.length && !right.baseTokens.length) {
    const hasVariant = left.colors.length || left.sizes.length || left.models.length;
    return { score: hasVariant ? 1 : 0, conflict: false };
  }
  if (left.baseTokens.length !== right.baseTokens.length) return { score: 0, conflict: false };
  return { score: alignmentScore(left.baseTokens, right.baseTokens), conflict: false };
}

function alignmentScore(left, right) {
  let positional = 0;
  let positionalOk = true;
  for (let i = 0; i < left.length; i += 1) {
    const score = scoreToken(left[i], right[i]);
    if (score < 0.84) positionalOk = false;
    positional += score;
  }
  const positionalMean = positionalOk ? positional / left.length : 0;
  return Math.max(positionalMean, greedyScore(left, right));
}

function greedyScore(left, right) {
  const used = new Set();
  let total = 0;
  for (const token of left) {
    let best = 0;
    let bestIndex = -1;
    for (let i = 0; i < right.length; i += 1) {
      if (used.has(i)) continue;
      const score = scoreToken(token, right[i]);
      if (score > best) {
        best = score;
        bestIndex = i;
      }
    }
    if (best < 0.84 || bestIndex < 0) return 0;
    used.add(bestIndex);
    total += best;
  }
  return total / left.length;
}
