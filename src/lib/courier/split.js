import { PDFDocument } from 'pdf-lib';

export const PARTNERS = [
  { id: 'xpressbees', name: 'Xpressbees', fileName: 'Xpressbees.pdf', pattern: /xpress\s*bees/i },
  { id: 'delhivery', name: 'Delhivery', fileName: 'Delhivery.pdf', pattern: /delhivery|dehlivery/i },
];

export function detectPartner(text) {
  const value = String(text || '');
  let found = null;
  for (const partner of PARTNERS) {
    const match = partner.pattern.exec(value);
    if (!match) continue;
    if (!found || match.index < found.index) found = { id: partner.id, index: match.index };
  }
  return found ? found.id : null;
}

export function assignPartners(pages) {
  const buckets = { xpressbees: [], delhivery: [], other: [] };
  for (const page of pages) {
    const id = detectPartner(page.text);
    buckets[id || 'other'].push(page.pageIndex);
  }
  return buckets;
}

async function copyPages(src, indices) {
  const out = await PDFDocument.create();
  if (!indices.length) return out.save();
  const copied = await out.copyPages(src, indices);
  copied.forEach((page) => out.addPage(page));
  return out.save();
}

export async function buildPartnerPdfs(bytes, pages) {
  const assigned = assignPartners(pages);
  const src = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
  const files = [];
  for (const partner of PARTNERS) {
    const indices = assigned[partner.id];
    const saved = indices.length ? await copyPages(src, indices) : null;
    let verified = !indices.length;
    if (saved) {
      const check = await PDFDocument.load(saved);
      verified = check.getPageCount() === indices.length;
    }
    files.push({
      id: partner.id,
      name: partner.name,
      fileName: partner.fileName,
      labels: indices.length,
      verified,
      bytes: saved,
    });
  }
  return { files, other: assigned.other };
}
