import { PDFDocument } from 'pdf-lib';

export function pdfFileName(master, used) {
  let base = String(master || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .replace(/_+/g, '_')
    .slice(0, 60);
  if (!base) base = 'PRODUCT';
  base = base.toUpperCase();
  let name = `${base}.pdf`;
  let count = 2;
  while (used.has(name.toLowerCase())) {
    name = `${base}_${count}.pdf`;
    count += 1;
  }
  used.add(name.toLowerCase());
  return name;
}

export function partitionReady(groups, unidentified, pageCount) {
  const undecided = groups.filter((group) => group.members.length > 0 && !group.approved);
  if (undecided.length) {
    const labels = undecided.reduce((sum, group) => sum + group.members.length, 0);
    return {
      ok: false,
      message: `${undecided.length} group${undecided.length === 1 ? '' : 's'} (${labels} labels) still need a decision.`,
    };
  }
  const indexes = [];
  for (const group of groups) {
    if (!group.approved) continue;
    for (const member of group.members) indexes.push(member.pageIndex);
  }
  for (const item of unidentified) indexes.push(item.pageIndex);
  if (pageCount != null && indexes.length !== pageCount) {
    return { ok: false, message: `Expected ${pageCount} labels, but ${indexes.length} are assigned.` };
  }
  if (new Set(indexes).size !== indexes.length) {
    return { ok: false, message: 'A label is assigned to more than one group.' };
  }
  return { ok: true, labels: indexes.length };
}

function orderedIndices(members, preserveOrder) {
  const copy = [...members];
  if (preserveOrder) copy.sort((a, b) => a.pageIndex - b.pageIndex);
  else copy.sort((a, b) => a.sku.localeCompare(b.sku) || a.pageIndex - b.pageIndex);
  return copy.map((member) => member.pageIndex);
}

function mergeApproved(groups) {
  const map = new Map();
  for (const group of groups) {
    if (!group.approved || !group.members.length) continue;
    const key = group.masterName.trim().toUpperCase();
    if (!map.has(key)) map.set(key, { masterName: group.masterName.trim(), members: [] });
    map.get(key).members.push(...group.members);
  }
  return [...map.values()];
}

async function copyPages(src, indices) {
  const out = await PDFDocument.create();
  const copied = await out.copyPages(src, indices);
  copied.forEach((page) => out.addPage(page));
  return out.save();
}

async function verifyCount(bytes, expected) {
  const doc = await PDFDocument.load(bytes);
  return doc.getPageCount() === expected;
}

export async function generateOutputs(sourceBytes, groups, unidentified, options = {}) {
  const preserveOrder = options.preserveOrder !== false;
  const src = await PDFDocument.load(sourceBytes, { ignoreEncryption: true, updateMetadata: false });
  const files = [];
  const used = new Set(['unidentified.pdf']);
  const merged = mergeApproved(groups);
  const total = merged.length + (unidentified.length ? 1 : 0);

  for (const group of merged) {
    const indices = orderedIndices(group.members, preserveOrder);
    const name = pdfFileName(group.masterName, used);
    try {
      const bytes = await copyPages(src, indices);
      files.push({
        name,
        masterName: group.masterName,
        labels: indices.length,
        pages: indices.length,
        verified: await verifyCount(bytes, indices.length),
        bytes,
      });
    } catch (error) {
      files.push({
        name,
        masterName: group.masterName,
        labels: indices.length,
        pages: indices.length,
        verified: false,
        error: error?.message || 'Could not copy these pages.',
        bytes: null,
      });
    }
    options.onProgress?.({ current: files.length, total });
  }

  if (unidentified.length) {
    const indices = unidentified.map((item) => item.pageIndex).sort((a, b) => a - b);
    try {
      const bytes = await copyPages(src, indices);
      files.push({
        name: 'Unidentified.pdf',
        masterName: 'Unidentified',
        labels: indices.length,
        pages: indices.length,
        verified: await verifyCount(bytes, indices.length),
        bytes,
      });
    } catch (error) {
      files.push({
        name: 'Unidentified.pdf',
        masterName: 'Unidentified',
        labels: indices.length,
        pages: indices.length,
        verified: false,
        error: error?.message || 'Could not copy unidentified pages.',
        bytes: null,
      });
    }
  }

  return { files };
}
