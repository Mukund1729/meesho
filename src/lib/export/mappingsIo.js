function rowsFrom(mappings) {
  return mappings.map((row) => ({
    SKU: row.sku,
    'Master Product': row.master,
    Updated: row.updatedAt || '',
  }));
}

export function mappingsToJson(mappings) {
  return JSON.stringify({
    version: 1,
    exportedAt: new Date().toISOString(),
    mappings: mappings.map((row) => ({
      sku: row.sku,
      master: row.master,
      updatedAt: row.updatedAt || null,
    })),
  }, null, 2);
}

export function mappingsFromJson(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('That file is not valid JSON.');
  }
  const rows = Array.isArray(data) ? data : data?.mappings;
  if (!Array.isArray(rows)) throw new Error('The JSON file needs a mappings list.');
  return normalizeRows(rows);
}

export async function mappingsToXlsx(mappings) {
  const XLSX = await import('xlsx');
  const sheet = XLSX.utils.json_to_sheet(rowsFrom(mappings));
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, 'Mappings');
  return XLSX.write(book, { type: 'array', bookType: 'xlsx' });
}

export async function mappingsFromXlsx(data) {
  const XLSX = await import('xlsx');
  const book = XLSX.read(data, { type: 'array' });
  const sheet = book.Sheets[book.SheetNames[0]];
  if (!sheet) throw new Error('The spreadsheet has no sheets.');
  const rows = XLSX.utils.sheet_to_json(sheet, { defval: '' });
  return normalizeRows(rows);
}

function normalizeRows(rows) {
  const mappings = [];
  for (const row of rows) {
    const sku = firstValue(row, ['sku', 'SKU', 'Sku']);
    const master = firstValue(row, ['master', 'Master', 'Master Product', 'masterName', 'Product']);
    if (!sku || !master) continue;
    mappings.push({ sku: String(sku).trim(), master: String(master).trim() });
  }
  if (!mappings.length) throw new Error('No SKU and master-product columns were found.');
  return mappings;
}

function firstValue(row, keys) {
  for (const key of keys) {
    if (row[key] != null && String(row[key]).trim()) return row[key];
  }
  const lowered = Object.keys(row).reduce((acc, key) => {
    acc[key.toLowerCase()] = row[key];
    return acc;
  }, {});
  for (const key of keys) {
    const value = lowered[key.toLowerCase()];
    if (value != null && String(value).trim()) return value;
  }
  return '';
}
