import { openDB } from 'idb';
import { normalizeSkuKey, soften } from './sku/normalize.js';

const DB_NAME = 'meesho-label-sorter';
const DB_VERSION = 1;
let databasePromise;

export function resetDbCache() {
  databasePromise = null;
}

function database() {
  if (!databasePromise) {
    databasePromise = openDB(DB_NAME, DB_VERSION, {
      upgrade(db) {
        const mappings = db.createObjectStore('mappings', { keyPath: 'normalizedSku' });
        mappings.createIndex('byMaster', 'master');
        db.createObjectStore('history', { keyPath: 'id' });
        db.createObjectStore('settings', { keyPath: 'id' });
      },
    });
  }
  return databasePromise;
}

function cleanMaster(value) {
  return soften(value);
}

export async function getAllMappings() {
  const db = await database();
  const rows = await db.getAll('mappings');
  return rows.sort((a, b) => a.master.localeCompare(b.master) || a.sku.localeCompare(b.sku));
}

export async function upsertMappings(rows) {
  const db = await database();
  const tx = db.transaction('mappings', 'readwrite');
  const now = new Date().toISOString();
  for (const row of rows) {
    const sku = soften(row.sku);
    const master = cleanMaster(row.master);
    const normalizedSku = normalizeSkuKey(sku);
    if (!normalizedSku || !master) continue;
    const existing = await tx.store.get(normalizedSku);
    await tx.store.put({
      normalizedSku,
      sku,
      master,
      createdAt: existing?.createdAt || row.createdAt || now,
      updatedAt: now,
    });
  }
  await tx.done;
}

export async function replaceMappings(rows) {
  const db = await database();
  const tx = db.transaction('mappings', 'readwrite');
  await tx.store.clear();
  await tx.done;
  await upsertMappings(rows);
}

export async function deleteMapping(normalizedSku) {
  const db = await database();
  await db.delete('mappings', normalizedSku);
}

export async function getSettings() {
  const db = await database();
  return db.get('settings', 'preferences');
}

export async function saveSettings(settings) {
  const db = await database();
  await db.put('settings', { ...settings, id: 'preferences' });
}

export async function addHistory(entry) {
  const db = await database();
  await db.put('history', entry);
  const all = await db.getAll('history');
  if (all.length > 40) {
    const extra = all
      .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)))
      .slice(0, all.length - 40);
    const tx = db.transaction('history', 'readwrite');
    for (const row of extra) await tx.store.delete(row.id);
    await tx.done;
  }
  return entry;
}

export async function updateHistory(id, patch) {
  const db = await database();
  const existing = await db.get('history', id);
  if (!existing) return null;
  const next = { ...existing, ...patch, id };
  await db.put('history', next);
  return next;
}

export async function listHistory() {
  const db = await database();
  const rows = await db.getAll('history');
  return rows.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
}

export async function clearDatabase() {
  const db = await database();
  const tx = db.transaction(['mappings', 'history', 'settings'], 'readwrite');
  await tx.objectStore('mappings').clear();
  await tx.objectStore('history').clear();
  await tx.objectStore('settings').clear();
  await tx.done;
}
