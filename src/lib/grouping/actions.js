import { createId } from '../id.js';
import { normalizeSkuKey } from '../sku/normalize.js';
import { proposedName, refreshGroup, removePage } from '../sku/matcher.js';

export function approveGroup(groups, groupId) {
  return groups.map((group) => (
    group.id === groupId ? { ...group, approved: true, decision: 'user' } : group
  ));
}

export function approveAll(groups) {
  return groups.map((group) => ({ ...group, approved: true, decision: 'user' }));
}

export function renameGroup(groups, groupId, name) {
  const masterName = String(name || '').replace(/\s+/g, ' ').trim();
  if (!masterName) return groups;
  return groups.map((group) => (
    group.id === groupId
      ? { ...group, masterName, nameLocked: true, decision: 'user' }
      : group
  ));
}

export function rejectGroup(groups, groupId) {
  const group = groups.find((item) => item.id === groupId);
  if (!group) return groups;
  const singles = group.members.map((member) => ({
    id: createId('g'),
    masterName: proposedName(member.sku),
    nameLocked: true,
    approved: true,
    decision: 'user',
    level: 'single',
    confidence: 1,
    ambiguous: false,
    note: 'Split during review',
    members: [{ ...member, via: 'single', score: 1 }],
  }));
  return groups.filter((item) => item.id !== groupId).concat(singles);
}

export function createGroup(groups, name) {
  const masterName = String(name || '').replace(/\s+/g, ' ').trim() || 'New product';
  return [
    ...groups,
    {
      id: createId('g'),
      masterName,
      nameLocked: true,
      approved: true,
      decision: 'user',
      level: 'manual',
      confidence: 1,
      ambiguous: false,
      note: 'Created during review',
      members: [],
    },
  ];
}

export function moveMember(groups, unidentified, pageIndex, targetId) {
  let member = null;
  for (const group of groups) {
    const found = group.members.find((item) => item.pageIndex === pageIndex);
    if (found) member = { ...found };
  }
  const parked = unidentified.find((item) => item.pageIndex === pageIndex);
  if (!member && parked) {
    if (targetId === 'unidentified') return { groups, unidentified, error: null };
    if (!parked.sku) {
      return { groups, unidentified, error: 'Enter a SKU before moving this label into a product.' };
    }
    member = { pageIndex, sku: parked.sku, score: 1, via: 'manual' };
  }
  if (!member) return { groups, unidentified, error: 'That label could not be found.' };

  const removed = removePage(groups, unidentified, pageIndex);
  if (targetId === 'unidentified') {
    return {
      groups: removed.groups.map((group) => refreshGroup(group)),
      unidentified: [
        ...removed.unidentified,
        { pageIndex, sku: member.sku || null, reason: 'Marked during review' },
      ],
      error: null,
    };
  }

  let foundTarget = false;
  const next = removed.groups.map((group) => {
    if (group.id !== targetId) return group;
    foundTarget = true;
    return {
      ...group,
      decision: 'user',
      approved: true,
      members: [...group.members, { ...member, via: 'manual', score: 1 }],
    };
  });
  if (!foundTarget) return { groups, unidentified, error: 'Choose a product group to move this label into.' };
  return {
    groups: next.map((group) => refreshGroup(group)),
    unidentified: removed.unidentified,
    error: null,
  };
}

export function mappingsFromGroups(groups) {
  const rows = [];
  const seen = new Set();
  for (const group of groups) {
    if (!group.approved || !group.masterName) continue;
    const shouldSave = group.members.length > 1
      || group.decision === 'user'
      || group.nameLocked
      || group.members.some((member) => member.via === 'fuzzy' || member.via === 'learned');
    if (!shouldSave) continue;
    for (const member of group.members) {
      if (!member.sku) continue;
      const key = normalizeSkuKey(member.sku);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      rows.push({ sku: member.sku, master: group.masterName });
    }
  }
  return rows;
}

export function jobStats(groups, unidentified, pageCount) {
  const skus = new Set();
  let matched = 0;
  for (const group of groups) {
    for (const member of group.members) {
      if (member.sku) skus.add(normalizeSkuKey(member.sku));
      if (group.approved) matched += 1;
    }
  }
  return {
    total: pageCount,
    uniqueSkus: skus.size,
    groups: groups.filter((group) => group.members.length > 0).length,
    matched,
    unidentified: unidentified.length,
    needsDecision: groups.filter((group) => group.members.length > 0 && !group.approved).length,
  };
}
