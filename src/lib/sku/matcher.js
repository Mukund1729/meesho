import Fuse from 'fuse.js';
import { DEFAULT_SETTINGS } from '../constants.js';
import { createId } from '../id.js';
import { completeness, normalizeSkuKey, soften, stripSuffixDisplay } from './normalize.js';
import { compareParsed, isCarpetToken, parseSku, prettifyMaster, rewriteDisplayToken } from './variants.js';

export function fuseSimilarity(query, choices) {
  if (!query || !choices.length) return [];
  const rows = choices.map((name, index) => ({ name, index }));
  const fuse = new Fuse(rows, {
    keys: ['name'],
    includeScore: true,
    threshold: 0.45,
    ignoreLocation: true,
    minMatchCharLength: 2,
  });
  return fuse.search(query).map((result) => ({
    index: result.item.index,
    name: result.item.name,
    similarity: 1 - (result.score ?? 1),
  }));
}

export function proposedName(sku) {
  const pretty = prettifyMaster(stripSuffixDisplay(soften(sku)))
    .replace(/\b([A-Za-z]{3,})\d+\b/g, '$1')
    .replace(/\b(IND|UK|US|EU) (\d{1,2})\b/g, '$1-$2');
  const tokens = pretty.split(/\s+/).filter(Boolean);
  const carpet = tokens.some((token) => isCarpetToken(token));
  return tokens.map((token) => rewriteDisplayToken(token, carpet)).join(' ');
}

export function chooseBestDisplay(skus) {
  let best = '';
  let bestScore = -1;
  for (const sku of skus) {
    if (!sku) continue;
    const display = proposedName(sku);
    const score = completeness(display);
    if (score > bestScore) {
      best = display;
      bestScore = score;
    }
  }
  return best;
}

function resolveConfig(config) {
  return {
    autoThreshold: config.autoThreshold ?? DEFAULT_SETTINGS.autoThreshold,
    suggestThreshold: config.suggestThreshold ?? DEFAULT_SETTINGS.suggestThreshold,
    ambiguityGap: config.ambiguityGap ?? DEFAULT_SETTINGS.ambiguityGap,
  };
}

function blankGroup(partial) {
  return {
    id: createId('g'),
    masterName: partial.masterName,
    nameLocked: !!partial.nameLocked,
    approved: false,
    decision: 'auto',
    level: 'single',
    confidence: 1,
    ambiguous: !!partial.ambiguous,
    note: partial.note || '',
    members: [],
  };
}

function learnedMap(mappings) {
  const map = new Map();
  for (const row of mappings || []) {
    if (!row?.sku || !row?.master) continue;
    map.set(normalizeSkuKey(row.sku), String(row.master).trim());
  }
  return map;
}

function addLearned(groups, page, master) {
  const key = master.toUpperCase();
  let group = groups.find((item) => item.nameLocked && item.masterName.trim().toUpperCase() === key);
  if (!group) {
    group = blankGroup({ masterName: master, nameLocked: true });
    groups.push(group);
  }
  group.members.push({ pageIndex: page.pageIndex, sku: page.sku, score: 1, via: 'learned' });
  return groups;
}

function maybeImproveName(group, sku) {
  if (group.nameLocked) return;
  const candidate = proposedName(sku);
  if (completeness(candidate) > completeness(group.masterName || '')) {
    group.masterName = candidate;
  }
}

export function clusterSkus(pages, mappings = [], config = {}) {
  const settings = resolveConfig(config);
  const known = learnedMap(mappings);
  const groups = [];
  const unidentified = [];
  const loose = [];

  for (const page of pages) {
    if (!page.sku) {
      unidentified.push({
        pageIndex: page.pageIndex,
        sku: null,
        reason: page.reason || 'No SKU field found',
      });
      continue;
    }
    const master = known.get(normalizeSkuKey(page.sku));
    if (master) addLearned(groups, page, master);
    else loose.push({ pageIndex: page.pageIndex, sku: page.sku, parsed: parseSku(page.sku) });
  }

  for (const item of loose) {
    const ranked = rankGroups(groups, item.parsed);
    const ambiguous = isAmbiguous(groups, item, ranked, settings);
    if (ambiguous.flag) {
      const group = blankGroup({
        masterName: proposedName(item.sku),
        ambiguous: true,
        note: ambiguous.otherName
          ? `Kept separate. It also resembles ${ambiguous.otherName}.`
          : 'Kept separate because more than one product was a close match.',
      });
      group.members.push({
        pageIndex: item.pageIndex,
        sku: item.sku,
        score: ranked.bestScore || 1,
        via: 'single',
      });
      groups.push(group);
      continue;
    }

    if (ranked.best && ranked.bestScore >= settings.suggestThreshold) {
      ranked.best.members.push({
        pageIndex: item.pageIndex,
        sku: item.sku,
        score: ranked.bestScore,
        via: 'fuzzy',
      });
      maybeImproveName(ranked.best, item.sku);
      continue;
    }

    const group = blankGroup({ masterName: proposedName(item.sku) });
    group.members.push({ pageIndex: item.pageIndex, sku: item.sku, score: 1, via: 'single' });
    groups.push(group);
  }

  return {
    groups: groups.map((group) => finalizeGroup(group, settings)),
    unidentified,
  };
}

function rankGroups(groups, parsed) {
  let best = null;
  let bestScore = 0;
  let second = 0;
  let secondName = '';
  for (const group of groups) {
    const score = compareParsed(parsed, parseSku(group.masterName)).score;
    if (score > bestScore) {
      second = bestScore;
      if (best) secondName = best.masterName;
      bestScore = score;
      best = group;
    } else if (score > second) {
      second = score;
      secondName = group.masterName;
    }
  }
  return { best, bestScore, second, secondName };
}

function isAmbiguous(groups, item, ranked, settings) {
  if (!ranked.best || ranked.bestScore < settings.suggestThreshold) return { flag: false };
  if (ranked.second >= settings.suggestThreshold && ranked.bestScore - ranked.second < settings.ambiguityGap) {
    return { flag: true, otherName: ranked.secondName };
  }
  if (groups.length < 2 || ranked.bestScore < settings.suggestThreshold) return { flag: false };
  const rankedFuse = fuseSimilarity(proposedName(item.sku), groups.map((group) => group.masterName));
  if (!rankedFuse.length || rankedFuse[0].name === ranked.best.masterName) return { flag: false };
  const other = groups.find((group) => group.masterName === rankedFuse[0].name);
  if (!other) return { flag: false };
  const otherScore = compareParsed(item.parsed, parseSku(other.masterName)).score;
  if (otherScore >= settings.suggestThreshold && ranked.bestScore - otherScore < settings.ambiguityGap) {
    return { flag: true, otherName: other.masterName };
  }
  return { flag: false };
}

export function finalizeGroup(group, config = {}) {
  const settings = config.autoThreshold ? config : resolveConfig(config);
  if (!group.nameLocked) {
    const best = chooseBestDisplay(group.members.map((member) => member.sku));
    if (best) group.masterName = best;
  }

  if (group.level === 'manual') return group;

  if (group.ambiguous) {
    group.level = 'ambiguous';
    group.confidence = Math.max(...group.members.map((member) => member.score), 0);
    if (group.decision !== 'user') group.approved = false;
    return group;
  }

  const target = parseSku(group.masterName);
  for (const member of group.members) {
    if (member.via === 'learned' || group.members.length === 1) {
      member.score = 1;
      continue;
    }
    const next = compareParsed(parseSku(member.sku), target).score;
    member.score = next > 0 ? next : member.score;
  }

  const confidence = group.members.length ? Math.min(...group.members.map((member) => member.score)) : 1;
  group.confidence = confidence;
  const allLearned = group.members.length > 0 && group.members.every((member) => member.via === 'learned');

  if (allLearned) {
    group.level = 'learned';
    group.confidence = 1;
    if (group.decision !== 'user') group.approved = true;
    return group;
  }
  if (group.members.length <= 1) {
    group.level = 'single';
    group.confidence = 1;
    if (group.decision !== 'user') group.approved = true;
    return group;
  }
  if (confidence >= settings.autoThreshold) {
    group.level = 'high';
    if (group.decision !== 'user') group.approved = true;
    return group;
  }
  group.level = 'medium';
  if (group.decision !== 'user') group.approved = false;
  return group;
}

export function refreshGroup(group, config = {}) {
  return finalizeGroup({
    ...group,
    members: group.members.map((member) => ({ ...member })),
  }, config);
}

export function reassignSku(groups, unidentified, page, mappings = [], config = {}) {
  const settings = resolveConfig(config);
  const removed = removePage(groups, unidentified, page.pageIndex);
  if (!page.sku) {
    return {
      groups: removed.groups,
      unidentified: [
        ...removed.unidentified,
        { pageIndex: page.pageIndex, sku: null, reason: page.reason || 'No SKU field found' },
      ],
    };
  }

  const master = learnedMap(mappings).get(normalizeSkuKey(page.sku));
  let nextGroups;
  if (master) {
    nextGroups = addLearned(removed.groups.map(cloneGroup), page, master);
  } else {
    const draft = removed.groups.map(cloneGroup);
    const item = { pageIndex: page.pageIndex, sku: page.sku, parsed: parseSku(page.sku) };
    const ranked = rankGroups(draft, item.parsed);
    const ambiguous = isAmbiguous(draft, item, ranked, settings);
    if (ambiguous.flag || !ranked.best || ranked.bestScore < settings.suggestThreshold) {
      const group = blankGroup({
        masterName: proposedName(page.sku),
        ambiguous: ambiguous.flag,
        note: ambiguous.otherName ? `Kept separate. It also resembles ${ambiguous.otherName}.` : '',
      });
      group.members.push({ pageIndex: page.pageIndex, sku: page.sku, score: ranked.bestScore || 1, via: 'manual' });
      draft.push(group);
    } else {
      const target = draft.find((group) => group.id === ranked.best.id);
      target.members.push({ pageIndex: page.pageIndex, sku: page.sku, score: ranked.bestScore, via: 'manual' });
      maybeImproveName(target, page.sku);
    }
    nextGroups = draft;
  }

  return {
    groups: nextGroups.map((group) => (
      group.members.some((member) => member.pageIndex === page.pageIndex)
        ? finalizeGroup(group, settings)
        : group
    )),
    unidentified: removed.unidentified,
  };
}

function cloneGroup(group) {
  return { ...group, members: group.members.map((member) => ({ ...member })) };
}

export function removePage(groups, unidentified, pageIndex) {
  return {
    groups: groups
      .map((group) => ({
        ...group,
        members: group.members.filter((member) => member.pageIndex !== pageIndex),
      }))
      .filter((group) => group.members.length > 0 || group.level === 'manual'),
    unidentified: unidentified.filter((item) => item.pageIndex !== pageIndex),
  };
}
