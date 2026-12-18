import { describe, expect, it } from 'vitest';
import { extractSku } from '../src/lib/sku/extractor.js';
import { clusterSkus, fuseSimilarity } from '../src/lib/sku/matcher.js';
import { printPlan } from '../src/lib/pdf/generate.js';
import { scoreToken, variantConflict, parseSku } from '../src/lib/sku/variants.js';
import { levenshtein } from '../src/lib/sku/levenshtein.js';
import { DEMO_SPECS } from '../src/lib/demo/demoSpecs.js';
import { mappingsFromGroups, moveMember, rejectGroup, renameGroup } from '../src/lib/grouping/actions.js';

function pagesFrom(skus) {
  return skus.map((sku, pageIndex) => ({
    pageIndex,
    sku,
    reason: sku ? null : 'No SKU field found',
  }));
}

describe('SKU extraction', () => {
  const address = `
MEESHO
Ship To
Asha Verma
12 Residency Road
Bengaluru 560025
Phone 9845011122
AWB 159384756201
||||| |||| | |||
`;

  it('reads a same-line SKU and ignores the address and barcode', () => {
    const found = extractSku(`${address}\nSKU: FURR BROWN 001\nQty: 1`);
    expect(found.sku).toBe('FURR BROWN 001');
    expect(found.method).toBe('same-line');
  });

  it('reads a SKU printed on the next line', () => {
    const found = extractSku('SKU\nFURR BRWN 003\nQty: 1');
    expect(found.sku).toBe('FURR BRWN 003');
    expect(found.method).toBe('next-line');
  });

  it('keeps product words such as phone', () => {
    expect(extractSku('SKU: PHONE CASE MODEL A').sku).toBe('PHONE CASE MODEL A');
  });

  it('reads SKU ID and SKU No. labels', () => {
    expect(extractSku('SKU ID: FURR BLACK 010').sku).toBe('FURR BLACK 010');
    expect(extractSku('SKU No. STRNG RED 002').sku).toBe('STRNG RED 002');
  });

  it('does not invent a SKU from address or barcode text', () => {
    expect(extractSku(address).sku).toBeNull();
    expect(extractSku('X159384756201234\n9876543210').sku).toBeNull();
    expect(extractSku('SKU: 12 Residency Road').sku).toBeNull();
  });

  it('does not treat a Size column header as the product', () => {
    const found = extractSku('SKU Size Qty\nFURR BROWN M 1\nShip To\nAsha Verma\n12 Residency Road');
    expect(found.sku).toBe('FURR BROWN M');
  });

  it('skips a Size label printed under SKU', () => {
    const found = extractSku('SKU\nSize\nM\nFUR BROWN\nQty\n1');
    expect(found.sku).toBe('FUR BROWN M');
  });

  it('keeps the SKU colour when the colour column names a different one', () => {
    const grey = extractSku('SKU Size Qty Color Order No.\nCARPET GRAY IND-10 1 Brown 332185318844697989_1');
    const plain = extractSku('SKU: CARPET IND-7\nColor: Brown');
    const same = extractSku('SKU: CARPET GREY IND-8\nColor: Grey');
    expect(grey.sku).toBe('CARPET GRAY IND-10');
    expect(plain.sku).toBe('CARPET IND-7 Brown');
    expect(same.sku).toBe('CARPET GREY IND-8');
    const result = clusterSkus(pagesFrom([
      grey.sku,
      'CARPET GRAY IND-10',
      plain.sku,
    ]));
    expect(result.groups.find((group) => group.masterName === 'CARPET GRAY IND-10').members).toHaveLength(2);
    expect(result.groups.find((group) => group.masterName === 'CARPET IND-7 Brown').members).toHaveLength(1);
  });

  it('reads a Meesho SKU table without the order number', () => {
    const found = extractSku('Product Details\nSKU Size Qty Color Order No.\nFur black11 IND-5 1 Black 332185318844697989_1');
    expect(found.sku).toBe('Fur black11 IND-5 Black');
  });

  it('groups Fur with Furr, and keeps size, colour, and style number apart', () => {
    const row = (sku) => extractSku(`SKU Size Qty Color Order No.\n${sku}`).sku;
    const result = clusterSkus(pagesFrom([
      row('Fur black11 IND-5 1 Black 332185318844697989_1'),
      row('Furr black11 IND-5 1 Black 332185318844697989_2'),
      row('Fur black11 IND-6 1 Black 332180283108789504_1'),
      row('bowbrown31 IND-7 1 Brown 111111111111111111_1'),
      row('bowbrown32 IND-7 1 Brown 111111111111111112_1'),
      row('bowbrown36 IND-3 1 Brown 111111111111111113_1'),
      row('bowbrown31 IND-6 1 Black 111111111111111114_1'),
      row('bowwhite36 IND-3 1 Cream 111111111111111115_1'),
      row('bowwhite36 IND-3 1 Cream 111111111111111116_1'),
    ]));
    expect(result.groups.map((group) => group.masterName).sort()).toEqual([
      'Fur black IND-6 Black',
      'Furr black IND-5 Black',
      'bowbrown IND-3 Brown',
      'bowbrown IND-6 Black',
      'bowbrown IND-7 Brown',
      'bowwhite IND-3',
    ]);
    const brown = result.groups.find((group) => group.masterName === 'bowbrown IND-7 Brown');
    expect(brown.members).toHaveLength(2);
    expect(brown.members.map((member) => member.sku).sort()).toEqual([
      'bowbrown31 IND-7 Brown',
      'bowbrown32 IND-7 Brown',
    ]);
    expect(result.groups.find((group) => group.masterName === 'Furr black IND-5 Black').members).toHaveLength(2);
    expect(result.groups.find((group) => group.masterName === 'bowwhite IND-3').members).toHaveLength(2);
  });

  it('groups FURR and FUR from label text and keeps sizes apart', () => {
    const brownM = extractSku('SKU Size Qty\nFURR BROWN M 1').sku;
    const brownMisspelled = extractSku('SKU: FUR BROWN\nSize: M\nQty: 1').sku;
    const brownL = extractSku('SKU: FURR BROWN\nSize: L').sku;
    const result = clusterSkus(pagesFrom([brownM, brownMisspelled, brownL]));
    const names = result.groups.map((group) => group.masterName).sort();
    expect(names).toEqual(['FURR BROWN L', 'FURR BROWN M']);
    expect(result.groups.find((group) => group.masterName === 'FURR BROWN M').members).toHaveLength(2);
  });

  it('honours a custom field label', () => {
    const found = extractSku('ITEM CODE: CANVAS TOTE 001', { labels: ['ITEM CODE'] });
    expect(found.sku).toBe('CANVAS TOTE 001');
  });
});

describe('spelling and variant protection', () => {
  it('measures edits with Levenshtein distance', () => {
    expect(levenshtein('BROWN', 'BRWN')).toBe(1);
    expect(levenshtein('FURR', 'FUR')).toBe(1);
    expect(scoreToken('FURR', 'FUR')).toBeGreaterThan(0.9);
    expect(scoreToken('FURR', 'FER')).toBeGreaterThan(0.9);
    expect(scoreToken('FUR', 'FER')).toBeGreaterThan(0.9);
    expect(scoreToken('CARPET', 'FURR')).toBe(0);
  });

  it('treats grey spellings, happy and furr, and carpet pink or purple as the same', () => {
    const result = clusterSkus(pagesFrom([
      'HAPPY BLACK IND-5',
      'FURR BLOACK IND-5',
      'FUR BLACK IND-5',
      'FUR GREY IND-3',
      'FUR GRAY IND-3',
      'FUR GREP IND-3',
      'BOWGREP IND-4',
      'BOW GRAY IND-4',
      'CARPET PINK IND-6',
      'CARPET PURPLE IND-6',
      'BOW PINK IND-6',
      'BOW PURPLE IND-6',
      'FURR BROWN IND-5',
    ]));
    const plan = printPlan(result.groups, result.unidentified);
    expect(plan.sections.map((section) => section.masterName)).toEqual([
      'BOW GRAY IND-4',
      'BOW PINK IND-6',
      'BOW PURPLE IND-6',
      'CARPET PINK IND-6',
      'FURR BLACK IND-5',
      'FURR BROWN IND-5',
      'FUR GRAY IND-3',
    ]);
    expect(result.groups.find((group) => group.masterName === 'FURR BLACK IND-5').members).toHaveLength(3);
    expect(result.groups.find((group) => group.masterName === 'FUR GRAY IND-3').members).toHaveLength(3);
    expect(result.groups.find((group) => group.masterName === 'CARPET PINK IND-6').members).toHaveLength(2);
    expect(result.groups.filter((group) => group.masterName.startsWith('BOW P'))).toHaveLength(2);
  });

  it('prints carpet brown before grey and sizes from 7 to 10', () => {
    const result = clusterSkus(pagesFrom([
      'CARP GRAY IND-10',
      'CARPET BROWN IND-10',
      'CARPET BROWN IND-7',
      'CARPET BROWN IND-8',
      'CARPET BROWN IND-9',
      'CARPET BROWN MULTI IND-7',
      'CARPET GRAY IND-10',
      'CARPET GRAY IND-7',
      'CARPET GRAY IND-8',
      'CARPET GRAY IND-9',
      'CARPET GRAY BROWN IND-10',
      'CARPET GRAY BROWN IND-7',
    ]));
    const plan = printPlan(result.groups, result.unidentified);
    expect(plan.sections.map((section) => section.masterName)).toEqual([
      'CARPET BROWN IND-7',
      'CARPET BROWN IND-8',
      'CARPET BROWN IND-9',
      'CARPET BROWN IND-10',
      'CARPET BROWN MULTI IND-7',
      'CARPET GRAY IND-7',
      'CARPET GRAY IND-8',
      'CARPET GRAY IND-9',
      'CARPET GRAY IND-10',
      'CARPET GRAY BROWN IND-7',
      'CARPET GRAY BROWN IND-10',
    ]);
    const grayTen = result.groups.find((group) => group.masterName === 'CARPET GRAY IND-10');
    expect(grayTen.members.map((member) => member.sku).sort()).toEqual(['CARP GRAY IND-10', 'CARPET GRAY IND-10']);
  });

  it('treats spacing and light or dark as the same colour', () => {
    const result = clusterSkus(pagesFrom([
      'BOW GREEN IND-4',
      'BOWGREEN GREEN IND-4',
      'BOW GREEN MINT IND-6',
      'BOW PINK IND-4',
      'FURR BROWN IND-3',
      'FUR CREAM IND-3',
      'FURR LIGHT BROWN IND-3',
      'FURRBROWN BROWN IND-3',
    ]));
    const plan = printPlan(result.groups, result.unidentified);
    expect(plan.sections.map((section) => section.masterName)).toEqual([
      'BOW GREEN IND-4',
      'BOW GREEN MINT IND-6',
      'BOW PINK IND-4',
      'FURR BROWN IND-3',
      'FUR CREAM IND-3',
    ]);
    const green = result.groups.find((group) => group.masterName.includes('GREEN') && !group.masterName.includes('MINT') && group.members.some((member) => member.sku.includes('IND-4')));
    expect(green.members.map((member) => member.sku).sort()).toEqual(['BOW GREEN IND-4', 'BOWGREEN GREEN IND-4']);
    const brown = result.groups.find((group) => group.members.some((member) => member.sku.includes('LIGHT BROWN')));
    expect(brown.members).toHaveLength(3);
  });

  it('prints every colour of an article in one block', () => {
    const result = clusterSkus(pagesFrom([
      'CARPET GREEN 101',
      'CARPET PINK 102',
      'CARPET GREAN 103',
      'CARPET PINK 104',
      'FURR RED 105',
    ]));
    const plan = printPlan(result.groups, result.unidentified);
    expect(plan.sections.map((section) => section.masterName)).toEqual([
      'CARPET GREEN',
      'CARPET PINK',
      'FURR RED',
    ]);
    expect(plan.indices).toEqual([0, 2, 1, 3, 4]);
  });

  it('keeps one product family together and prints its colours in order', () => {
    const result = clusterSkus(pagesFrom([
      'FURR BLACK 001',
      'FER BLACK 002',
      'FUR BROWN 003',
      'CARPET PINK 004',
      'FURR BROWN 005',
    ]));
    const black = result.groups.find((group) => group.masterName === 'FURR BLACK');
    const brown = result.groups.find((group) => group.masterName === 'FURR BROWN');
    expect(black.members.map((member) => member.sku).sort()).toEqual(['FER BLACK 002', 'FURR BLACK 001']);
    expect(brown.members).toHaveLength(2);
    expect(result.groups.find((group) => group.masterName === 'CARPET PINK').members).toHaveLength(1);
    const plan = printPlan(result.groups, result.unidentified);
    expect(plan.sections.map((section) => section.masterName)).toEqual([
      'CARPET PINK',
      'FURR BLACK',
      'FURR BROWN',
    ]);
    expect(plan.indices).toEqual([3, 0, 1, 2, 4]);
  });

  it('groups the FURR BROWN spelling family and keeps the full spelling', () => {
    const result = clusterSkus(pagesFrom([
      'FURR BROWN 001',
      'FUR BROWN 002',
      'FURR BRWN 003',
    ]));
    expect(result.groups).toHaveLength(1);
    expect(result.groups[0].masterName).toBe('FURR BROWN');
    expect(result.groups[0].members).toHaveLength(3);
    expect(result.groups[0].approved).toBe(true);
    expect(result.groups[0].level).toBe('high');
  });

  it('canonicalises a colour abbreviation when that is the best available spelling', () => {
    const result = clusterSkus(pagesFrom(['FURR BRWN 001', 'FUR BRWN 002']));
    expect(result.groups).toHaveLength(1);
    expect(result.groups[0].masterName).toBe('FURR BROWN');
  });

  it('does not merge colour, size, or model variants', () => {
    const result = clusterSkus(pagesFrom([
      'FURR BROWN 001',
      'FURR BLACK 001',
      'FURR BLK 002',
      'BLUE BOX M',
      'BLUE BOX L',
      'PHONE CASE MODEL A',
      'PHONE CASE MODEL B',
      'COTTON KURTA RED',
      'COTTON KURTA BLUE',
    ]));
    const names = result.groups.map((group) => group.masterName).sort();
    expect(names).toEqual([
      'BLUE BOX L',
      'BLUE BOX M',
      'COTTON KURTA BLUE',
      'COTTON KURTA RED',
      'FURR BLACK',
      'FURR BROWN',
      'PHONE CASE MODEL A',
      'PHONE CASE MODEL B',
    ]);
    const black = result.groups.find((group) => group.masterName === 'FURR BLACK');
    expect(black.members.map((member) => member.sku).sort()).toEqual(['FURR BLACK 001', 'FURR BLK 002']);
    expect(variantConflict(parseSku('BLUE BOX M'), parseSku('BLUE BOX L'))).toBe(true);
  });

  it('keeps an ambiguous label in its own unapproved group', () => {
    const result = clusterSkus([
      { pageIndex: 0, sku: 'PACKET WIDGET 001' },
      { pageIndex: 1, sku: 'PACKET WIDGIT 001' },
      { pageIndex: 2, sku: 'PACKET WIDGAT 004' },
    ], [
      { sku: 'PACKET WIDGET 001', master: 'PACKET WIDGET' },
      { sku: 'PACKET WIDGIT 001', master: 'PACKET WIDGIT' },
    ]);
    const ambiguous = result.groups.find((group) => group.members.some((member) => member.sku.includes('WIDGAT')));
    expect(ambiguous.level).toBe('ambiguous');
    expect(ambiguous.approved).toBe(false);
    expect(ambiguous.members).toHaveLength(1);
    expect(result.groups.filter((group) => group.level === 'learned')).toHaveLength(2);
  });

  it('asks Fuse to rank a nearer master above a different colour', () => {
    const ranked = fuseSimilarity('FUR BROWN', ['FURR BLACK', 'FURR BROWN']);
    expect(ranked[0].name).toBe('FURR BROWN');
  });

  it('sorts the demo label set the way a reviewer expects', () => {
    const result = clusterSkus(DEMO_SPECS.map((spec, pageIndex) => ({
      pageIndex,
      sku: spec.sku,
      reason: spec.sku ? null : 'No SKU field found',
    })));
    const brown = result.groups.find((group) => group.masterName === 'FURR BROWN');
    const red = result.groups.find((group) => group.masterName === 'STRONG RED');
    expect(brown.members).toHaveLength(3);
    expect(brown.approved).toBe(true);
    expect(red.members).toHaveLength(2);
    expect(result.groups.filter((group) => group.masterName.startsWith('BLUE BOX'))).toHaveLength(2);
    expect(result.groups.filter((group) => group.masterName.startsWith('PHONE CASE'))).toHaveLength(2);
    expect(result.unidentified).toHaveLength(1);
  });
});

describe('review decisions', () => {
  it('renames, splits, and moves labels without dropping pages', () => {
    const result = clusterSkus(pagesFrom(['FURR BROWN 001', 'FUR BROWN 002', 'STRONG RED 010']));
    const brown = result.groups.find((group) => group.masterName === 'FURR BROWN');
    const red = result.groups.find((group) => group.masterName === 'STRONG RED');
    const renamed = renameGroup(result.groups, brown.id, 'Furr Brown Throw');
    expect(renamed.find((group) => group.id === brown.id).masterName).toBe('Furr Brown Throw');

    const split = rejectGroup(renamed, brown.id);
    expect(split.some((group) => group.masterName === 'FURR BROWN')).toBe(true);
    expect(split.some((group) => group.masterName === 'FUR BROWN')).toBe(true);

    const source = split.find((group) => group.masterName === 'FUR BROWN');
    const moved = moveMember(split, [], source.members[0].pageIndex, red.id);
    expect(moved.error).toBeNull();
    const target = moved.groups.find((group) => group.id === red.id);
    expect(target.members.map((member) => member.sku)).toContain('FUR BROWN 002');
    const assigned = moved.groups.reduce((sum, group) => sum + group.members.length, 0);
    expect(assigned).toBe(3);
  });

  it('saves grouped approvals and skips untouched single SKUs', () => {
    const result = clusterSkus(pagesFrom(['FURR BROWN 001', 'FUR BROWN 002', 'BLUE BOX M']));
    const rows = mappingsFromGroups(result.groups);
    expect(rows.map((row) => row.sku).sort()).toEqual(['FUR BROWN 002', 'FURR BROWN 001']);
    expect(rows.every((row) => row.master === 'FURR BROWN')).toBe(true);
  });

  it('reuses a saved mapping on the next upload', () => {
    const first = clusterSkus(pagesFrom(['FURR BROWN 001', 'FUR BROWN 002']));
    const mappings = mappingsFromGroups(first.groups);
    const repeat = clusterSkus(pagesFrom(['FURR BROWN 001', 'FUR BROWN 002']), mappings);
    expect(repeat.groups).toHaveLength(1);
    expect(repeat.groups[0].level).toBe('learned');
    expect(repeat.groups[0].members.every((member) => member.via === 'learned')).toBe(true);

    const second = clusterSkus(pagesFrom(['FURR BROWN 001', 'FUR BROWN 002', 'FURR BRWN 009']), mappings);
    const group = second.groups.find((item) => item.masterName === 'FURR BROWN');
    expect(group.members).toHaveLength(3);
    expect(group.members.filter((member) => member.via === 'learned')).toHaveLength(2);
    expect(group.approved).toBe(true);
  });
});
