import { PDFDocument } from 'pdf-lib';
import { familyKey, parseSku } from '../sku/variants.js';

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

function compareSize(left, right) {
  const a = sizeParts(left);
  const b = sizeParts(right);
  const count = Math.max(a.length, b.length);
  for (let i = 0; i < count; i += 1) {
    const partA = a[i] || { system: '', number: -1, name: '' };
    const partB = b[i] || { system: '', number: -1, name: '' };
    if (partA.system !== partB.system) return partA.system.localeCompare(partB.system);
    if (partA.number !== partB.number) return partA.number - partB.number;
    if (partA.name !== partB.name) return partA.name.localeCompare(partB.name);
  }
  return 0;
}

function sizeParts(size) {
  return String(size || '').split(/\s+/).filter(Boolean).map((part) => {
    const labeled = part.match(/^(IND|UK|US|EU)-(\d{1,2})$/);
    if (labeled) return { system: labeled[1], number: Number(labeled[2]), name: '' };
    if (/^\d+$/.test(part)) return { system: '#', number: Number(part), name: '' };
    return { system: 'Z', number: 0, name: part };
  });
}

function labelOrder(member) {
  const parsed = parseSku(member.sku);
  const article = parsed.baseTokens.filter((token) => !/^\d+$/.test(token)).join(' ');
  const color = parsed.colors.join(' ');
  const size = parsed.sizes.join(' ');
  return {
    pageIndex: member.pageIndex,
    sku: member.sku,
    family: familyKey(parsed),
    color,
    size,
    masterName: [article, color, size].filter(Boolean).join(' ') || member.sku,
  };
}

export function printPlan(groups, unidentified, preserveOrder = true) {
  const labels = mergeApproved(groups).flatMap((group) => group.members.map(labelOrder));
  labels.sort((a, b) => a.family.localeCompare(b.family)
    || a.color.localeCompare(b.color)
    || compareSize(a.size, b.size)
    || (preserveOrder ? a.pageIndex - b.pageIndex : a.sku.localeCompare(b.sku) || a.pageIndex - b.pageIndex));

  const sections = [];
  for (const label of labels) {
    const previous = sections.at(-1);
    const sameBlock = previous
      && previous.family === label.family
      && previous.color === label.color
      && previous.size === label.size;
    if (sameBlock) {
      previous.indices.push(label.pageIndex);
      if (label.masterName.length > previous.masterName.length) previous.masterName = label.masterName;
    }
    else {
      sections.push({
        masterName: label.masterName,
        indices: [label.pageIndex],
        family: label.family,
        color: label.color,
        size: label.size,
      });
    }
  }
  if (unidentified.length) {
    sections.push({
      masterName: 'Unidentified',
      indices: unidentified.map((item) => item.pageIndex).sort((a, b) => a - b),
      family: '\uffff',
      color: '',
      size: '',
    });
  }
  let cursor = 1;
  const withRanges = sections.map((section) => {
    const startPage = cursor;
    cursor += section.indices.length;
    return { ...section, startPage, endPage: cursor - 1 };
  });
  return {
    sections: withRanges,
    indices: withRanges.flatMap((section) => section.indices),
  };
}

export async function generateOutputs(sourceBytes, groups, unidentified, options = {}) {
  const preserveOrder = options.preserveOrder !== false;
  const src = await PDFDocument.load(sourceBytes, { ignoreEncryption: true, updateMetadata: false });
  const plan = printPlan(groups, unidentified, preserveOrder);
  const name = 'labels-in-order.pdf';
  options.onProgress?.({ current: 0, total: 1 });
  if (!plan.indices.length) return { files: [], sections: [] };

  try {
    const bytes = await copyPages(src, plan.indices);
    const verified = await verifyCount(bytes, plan.indices.length);
    options.onProgress?.({ current: 1, total: 1 });
    return {
      sections: plan.sections,
      files: [{
        name,
        masterName: 'All products in order',
        labels: plan.indices.length,
        pages: plan.indices.length,
        verified,
        bytes,
        sections: plan.sections.map((section) => ({
          masterName: section.masterName,
          labels: section.indices.length,
          startPage: section.startPage,
          endPage: section.endPage,
        })),
      }],
    };
  } catch (error) {
    return {
      sections: plan.sections,
      files: [{
        name,
        masterName: 'All products in order',
        labels: plan.indices.length,
        pages: plan.indices.length,
        verified: false,
        error: error?.message || 'Could not copy these pages.',
        bytes: null,
        sections: [],
      }],
    };
  }
}
