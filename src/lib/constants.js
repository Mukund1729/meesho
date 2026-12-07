export const DEFAULT_LABELS = [
  'SELLER SKU ID',
  'PRODUCT SKU ID',
  'SELLER SKU',
  'PRODUCT SKU',
  'ITEM SKU',
  'SKU CODE',
  'SKU NUMBER',
  'SKU NO',
  'SKU ID',
  'SKUID',
  'ITEM CODE',
  'STYLE CODE',
  'STYLE NO',
  'SKU',
];

export const DEFAULT_SETTINGS = {
  id: 'preferences',
  labels: DEFAULT_LABELS,
  ocrEnabled: true,
  autoThreshold: 0.93,
  suggestThreshold: 0.84,
  ambiguityGap: 0.05,
  minLength: 2,
  maxLength: 100,
};

export const LEVEL_META = {
  learned: { label: 'Saved mapping', tone: 'pine' },
  high: { label: 'High confidence', tone: 'pine' },
  medium: { label: 'Needs review', tone: 'clay' },
  ambiguous: { label: 'Kept separate', tone: 'stamp' },
  single: { label: 'Single SKU', tone: 'stone' },
  manual: { label: 'Manual group', tone: 'ink' },
};

export const MAX_PDF_BYTES = 400 * 1024 * 1024;
export const LARGE_PDF_BYTES = 80 * 1024 * 1024;
