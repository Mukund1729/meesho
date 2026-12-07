import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  addHistory,
  clearDatabase,
  deleteMapping,
  getAllMappings,
  listHistory,
  replaceMappings,
  resetDbCache,
  saveSettings,
  getSettings,
  upsertMappings,
} from '../src/lib/db.js';
import { mappingsFromJson, mappingsToJson, mappingsFromXlsx, mappingsToXlsx } from '../src/lib/export/mappingsIo.js';
import { clusterSkus } from '../src/lib/sku/matcher.js';

describe('persistent SKU mappings', () => {
  beforeEach(async () => {
    resetDbCache();
    await clearDatabase();
    resetDbCache();
  });

  it('saves, corrects, and reuses mappings across sessions', async () => {
    await upsertMappings([
      { sku: 'FURR BROWN 001', master: 'FURR BROWN' },
      { sku: 'furr   brown   001', master: 'SHOULD NOT WIN' },
    ]);
    let rows = await getAllMappings();
    expect(rows).toHaveLength(1);
    expect(rows[0].master).toBe('SHOULD NOT WIN');

    await upsertMappings([{ sku: 'FURR-BROWN-001', master: 'FURR BROWN' }]);
    rows = await getAllMappings();
    expect(rows).toHaveLength(1);
    expect(rows[0].master).toBe('FURR BROWN');

    const grouped = clusterSkus([
      { pageIndex: 0, sku: 'FURR BROWN 001' },
    ], rows);
    expect(grouped.groups[0].level).toBe('learned');
    expect(grouped.groups[0].masterName).toBe('FURR BROWN');

    await deleteMapping(rows[0].normalizedSku);
    expect(await getAllMappings()).toHaveLength(0);
  });

  it('round-trips JSON and Excel, and keeps processing history', async () => {
    const original = [
      { sku: 'STRONG RED 001', master: 'STRONG RED' },
      { sku: 'FURR BLACK 004', master: 'FURR BLACK' },
    ];
    const parsed = mappingsFromJson(mappingsToJson(original));
    expect(parsed).toEqual(original.map((row) => ({ sku: row.sku, master: row.master })));

    const sheet = await mappingsToXlsx(original);
    const fromSheet = await mappingsFromXlsx(sheet);
    expect(fromSheet.map((row) => row.master).sort()).toEqual(['FURR BLACK', 'STRONG RED']);

    await replaceMappings(fromSheet);
    expect(await getAllMappings()).toHaveLength(2);

    await saveSettings({ id: 'preferences', ocrEnabled: false, labels: ['SKU'] });
    expect((await getSettings()).ocrEnabled).toBe(false);

    await addHistory({
      id: 'run-1',
      fileName: 'labels.pdf',
      pageCount: 12,
      createdAt: '2026-12-07T10:00:00.000Z',
      status: 'reviewed',
    });
    const history = await listHistory();
    expect(history).toHaveLength(1);
    expect(history[0].fileName).toBe('labels.pdf');
  });
});
