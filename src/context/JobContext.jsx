import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { DEFAULT_SETTINGS, LARGE_PDF_BYTES } from '../lib/constants.js';
import { createId } from '../lib/id.js';
import {
  addHistory,
  clearDatabase,
  deleteMapping,
  getAllMappings,
  getSettings,
  listHistory,
  replaceMappings,
  saveSettings,
  updateHistory,
  upsertMappings,
} from '../lib/db.js';
import { buildDemoPdf } from '../lib/demo/samplePdf.js';
import { extractAndGroup } from '../lib/job/extractAndGroup.js';
import {
  approveAll,
  approveGroup,
  createGroup,
  jobStats,
  mappingsFromGroups,
  moveMember,
  rejectGroup,
  renameGroup,
} from '../lib/grouping/actions.js';
import { buildSummary, zipPdfs } from '../lib/export/zip.js';
import { generateOutputs, partitionReady } from '../lib/pdf/generate.js';
import { validatePdf } from '../lib/pdf/validate.js';
import { mergePdfBytes } from '../lib/pdf/merge.js';
import { needsOcr } from '../lib/pdf/needsOcr.js';
import { extractSku, isJunkSku } from '../lib/sku/extractor.js';
import { clusterSkus, reassignSku } from '../lib/sku/matcher.js';

const JobContext = createContext(null);

const initial = {
  view: 'dashboard',
  phase: 'idle',
  file: null,
  info: null,
  previewPage: 1,
  progress: { current: 0, total: 0, message: '' },
  pages: [],
  groups: [],
  unidentified: [],
  outputs: [],
  zipUrl: '',
  warning: '',
  error: '',
  actionError: '',
  preserveOrder: true,
  history: [],
  mappings: [],
  settings: DEFAULT_SETTINGS,
  historyId: null,
  startedAt: 0,
  elapsedMs: 0,
};

export function JobProvider({ children }) {
  const [state, setState] = useState(initial);
  const stateRef = useRef(state);
  stateRef.current = state;
  const cancelRef = useRef(false);

  const patch = (partial) => {
    const next = { ...stateRef.current, ...partial };
    stateRef.current = next;
    setState(next);
  };

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [stored, history, mappings] = await Promise.all([
          getSettings(),
          listHistory(),
          getAllMappings(),
        ]);
        if (cancelled) return;
        patch({
          settings: {
            ...DEFAULT_SETTINGS,
            ...stored,
            labels: stored?.labels?.length ? stored.labels : DEFAULT_SETTINGS.labels,
          },
          history,
          mappings,
        });
      } catch {
        // Sorting still works for this session if storage is blocked.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const busy = ['extracting', 'ocr', 'matching', 'generating'].includes(state.phase);
    if (!busy) return undefined;
    const onLeave = (event) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', onLeave);
    return () => window.removeEventListener('beforeunload', onLeave);
  }, [state.phase]);

  function revokeOutputs(current = stateRef.current) {
    for (const file of current.outputs || []) {
      if (file.url) URL.revokeObjectURL(file.url);
    }
    if (current.zipUrl) URL.revokeObjectURL(current.zipUrl);
  }

  async function selectFiles(fileList) {
    const picked = [...(fileList || [])].filter(Boolean);
    cancelRef.current = true;
    revokeOutputs();
    patch({
      phase: 'validating',
      view: 'dashboard',
      file: null,
      info: null,
      error: '',
      warning: '',
      actionError: '',
      pages: [],
      groups: [],
      unidentified: [],
      outputs: [],
      zipUrl: '',
      previewPage: 1,
      progress: { current: 0, total: picked.length, message: 'Checking the PDFs' },
    });
    if (!picked.length) {
      patch({ phase: 'idle', progress: { current: 0, total: 0, message: '' } });
      return;
    }
    try {
      const sources = [];
      for (const pickedFile of picked) {
        const bytes = new Uint8Array(await pickedFile.arrayBuffer());
        const info = await validatePdf(bytes);
        sources.push({
          name: pickedFile.name,
          size: pickedFile.size,
          pageCount: info.pageCount,
          bytes,
        });
      }
      const merged = sources.length === 1 ? sources[0].bytes : await mergePdfBytes(sources.map((source) => source.bytes));
      const pageCount = sources.reduce((sum, source) => sum + source.pageCount, 0);
      const size = sources.reduce((sum, source) => sum + source.size, 0);
      const name = sources.length === 1
        ? sources[0].name
        : `${sources.length} Meesho accounts.pdf`;
      const file = new File([merged], name, { type: 'application/pdf' });
      patch({
        phase: 'ready',
        file,
        info: {
          name,
          size,
          pageCount,
          sources: sources.map(({ name: sourceName, size: sourceSize, pageCount: sourcePages }) => ({
            name: sourceName,
            size: sourceSize,
            pageCount: sourcePages,
          })),
          warning: size > LARGE_PDF_BYTES
            ? 'This is a large PDF. Keep this tab open while it sorts.'
            : '',
        },
        progress: { current: 0, total: 0, message: '' },
      });
    } catch (error) {
      patch({
        phase: 'error',
        file: null,
        info: null,
        error: error.message || 'This PDF could not be opened.',
        progress: { current: 0, total: 0, message: '' },
      });
    }
  }

  async function selectFile(file) {
    await selectFiles(file ? [file] : []);
  }

  async function loadDemo() {
    patch({
      phase: 'validating',
      error: '',
      progress: { current: 0, total: 0, message: 'Building the demo PDF' },
    });
    try {
      const bytes = await buildDemoPdf();
      const file = new File([bytes], 'meesho-demo-labels.pdf', { type: 'application/pdf' });
      await selectFile(file);
    } catch (error) {
      patch({
        phase: 'error',
        error: error.message || 'The demo PDF could not be built.',
      });
    }
  }

  function openReview(prepared, clustered, extra) {
    const current = stateRef.current;
    const stats = jobStats(clustered.groups, clustered.unidentified, prepared.length);
    const historyId = current.historyId || createId('run');
    patch({
      phase: 'review',
      view: 'review',
      pages: prepared,
      groups: clustered.groups,
      unidentified: clustered.unidentified,
      historyId,
      warning: extra.warning || '',
      elapsedMs: Date.now() - (current.startedAt || Date.now()),
      progress: { current: prepared.length, total: prepared.length, message: 'Review the groups' },
    });
    const entry = {
      id: historyId,
      fileName: current.file?.name || 'labels.pdf',
      fileSize: current.file?.size || 0,
      pageCount: prepared.length,
      createdAt: new Date().toISOString(),
      uniqueSkus: stats.uniqueSkus,
      groupCount: stats.groups,
      matched: stats.matched,
      unidentified: stats.unidentified,
      status: extra.stopped ? 'cancelled' : 'reviewed',
    };
    addHistory(entry)
      .then(() => listHistory())
      .then((history) => patch({ history }))
      .catch(() => {});
  }

  async function startProcessing() {
    const current = stateRef.current;
    if (!current.file) return;
    cancelRef.current = false;
    patch({
      phase: 'extracting',
      error: '',
      warning: '',
      actionError: '',
      startedAt: Date.now(),
      historyId: createId('run'),
      pages: [],
      groups: [],
      unidentified: [],
      outputs: [],
      zipUrl: '',
      progress: {
        current: 0,
        total: current.info?.pageCount || 0,
        message: 'Reading labels',
      },
    });
    let mappings = current.mappings;
    try {
      mappings = await getAllMappings();
      patch({ mappings });
    } catch {
      mappings = current.mappings;
    }
    try {
      const result = await extractAndGroup(stateRef.current.file, stateRef.current.settings, mappings, {
        shouldCancel: () => cancelRef.current,
        onProgress: (progress) => patch({
          phase: progress.phase || 'extracting',
          progress: {
            current: progress.current,
            total: progress.total,
            message: progress.message,
          },
        }),
      });
      openReview(result.pages, result, {
        warning: result.warning || (cancelRef.current ? 'Sorting stopped. These are the pages that were already read.' : ''),
        stopped: cancelRef.current,
      });
    } catch (error) {
      const partial = error?.partial || [];
      if (error?.code === 'CANCELLED' && partial.length) {
        const prepared = partial.map((page) => {
          if (page.extract) return page;
          const found = extractSku(page.text || '', stateRef.current.settings);
          return {
            pageIndex: page.pageIndex,
            pageNumber: page.pageNumber || page.pageIndex + 1,
            text: page.text || '',
            sku: found.sku,
            extract: found,
            error: page.error || null,
          };
        });
        const clustered = clusterSkus(prepared.map((page) => ({
          pageIndex: page.pageIndex,
          sku: page.sku,
          reason: page.sku ? null : (needsOcr(page.text) ? 'Reading stopped before OCR.' : 'No SKU field found'),
        })), mappings, stateRef.current.settings);
        openReview(prepared, clustered, {
          warning: `Sorting stopped after ${prepared.length} pages. Review what was read, or start over.`,
          stopped: true,
        });
        return;
      }
      if (error?.code === 'CANCELLED') {
        patch({
          phase: 'ready',
          warning: 'Sorting cancelled.',
          progress: { current: 0, total: 0, message: '' },
        });
        return;
      }
      patch({
        phase: 'error',
        view: 'dashboard',
        error: error.message || 'Sorting failed.',
        progress: { current: 0, total: 0, message: '' },
      });
    }
  }

  function cancelProcessing() {
    cancelRef.current = true;
    patch({ warning: 'Stopping after the current page…' });
  }

  function resetJob() {
    cancelRef.current = true;
    revokeOutputs();
    patch({
      view: 'dashboard',
      phase: 'idle',
      file: null,
      info: null,
      previewPage: 1,
      pages: [],
      groups: [],
      unidentified: [],
      outputs: [],
      zipUrl: '',
      warning: '',
      error: '',
      actionError: '',
      historyId: null,
      progress: { current: 0, total: 0, message: '' },
    });
  }

  async function generate() {
    const current = stateRef.current;
    const ready = partitionReady(current.groups, current.unidentified, current.pages.length);
    if (!ready.ok) {
      patch({ actionError: ready.message });
      return;
    }
    if (!current.file) return;
    patch({
      phase: 'generating',
      actionError: '',
      error: '',
      progress: { current: 0, total: 1, message: 'Copying original pages' },
    });
    try {
      const bytes = new Uint8Array(await current.file.arrayBuffer());
      const { files } = await generateOutputs(bytes, current.groups, current.unidentified, {
        preserveOrder: current.preserveOrder,
        onProgress: (progress) => patch({
          progress: {
            current: progress.current,
            total: progress.total,
            message: `Writing PDF ${progress.current} of ${progress.total}`,
          },
        }),
      });
      const zipBlob = await zipPdfs(
        files,
        buildSummary({ fileName: current.file.name, pageCount: current.pages.length, files }),
        (percent) => patch({
          progress: { current: percent, total: 100, message: 'Building the ZIP' },
        }),
      );
      revokeOutputs(current);
      const outputs = files.map((file) => ({
        name: file.name,
        masterName: file.masterName,
        labels: file.labels,
        pages: file.pages,
        verified: file.verified,
        error: file.error || '',
        url: file.bytes ? URL.createObjectURL(new Blob([file.bytes], { type: 'application/pdf' })) : '',
        sections: file.sections || [],
      }));
      const zipUrl = URL.createObjectURL(zipBlob);
      try {
        await upsertMappings(mappingsFromGroups(current.groups));
        if (current.historyId) await updateHistory(current.historyId, { status: 'exported' });
        const [mappings, history] = await Promise.all([getAllMappings(), listHistory()]);
        patch({ mappings, history });
      } catch {
        // The files are still available to download.
      }
      patch({
        phase: 'results',
        view: 'results',
        outputs,
        zipUrl,
        elapsedMs: Date.now() - current.startedAt,
        progress: { current: 1, total: 1, message: 'Ready to download' },
      });
    } catch (error) {
      patch({
        phase: 'review',
        view: 'review',
        error: error.message || 'Could not build the PDFs.',
      });
    }
  }

  function editGroups(produce) {
    setState((current) => {
      const next = produce(current);
      stateRef.current = next;
      return next;
    });
  }

  const stats = useMemo(() => {
    if (state.pages.length) return jobStats(state.groups, state.unidentified, state.pages.length);
    const last = state.history[0];
    if (!last) {
      return { total: 0, uniqueSkus: 0, groups: 0, matched: 0, unidentified: 0, needsDecision: 0 };
    }
    return {
      total: last.pageCount || 0,
      uniqueSkus: last.uniqueSkus || 0,
      groups: last.groupCount || 0,
      matched: last.matched || 0,
      unidentified: last.unidentified || 0,
      needsDecision: 0,
    };
  }, [state.pages, state.groups, state.unidentified, state.history]);

  const value = {
    state,
    stats,
    readiness: partitionReady(state.groups, state.unidentified, state.pages.length || null),
    selectFile,
    selectFiles,
    loadDemo,
    startProcessing,
    cancelProcessing,
    resetJob,
    generate,
    setView: (view) => patch({ view }),
    setPreviewPage: (previewPage) => patch({ previewPage }),
    setPreserveOrder: (preserveOrder) => patch({ preserveOrder }),
    approve: (groupId) => editGroups((current) => ({
      ...current,
      groups: approveGroup(current.groups, groupId),
      actionError: '',
    })),
    approveAllGroups: () => editGroups((current) => ({
      ...current,
      groups: approveAll(current.groups),
      actionError: '',
    })),
    rename: (groupId, name) => editGroups((current) => ({
      ...current,
      groups: renameGroup(current.groups, groupId, name),
      actionError: '',
    })),
    reject: (groupId) => editGroups((current) => ({
      ...current,
      groups: rejectGroup(current.groups, groupId),
      actionError: '',
    })),
    move: (pageIndex, targetId) => editGroups((current) => {
      const result = moveMember(current.groups, current.unidentified, pageIndex, targetId);
      if (result.error) return { ...current, actionError: result.error };
      return { ...current, groups: result.groups, unidentified: result.unidentified, actionError: '' };
    }),
    createProduct: (name) => editGroups((current) => ({
      ...current,
      groups: createGroup(current.groups, name),
      actionError: '',
    })),
    savePageSku: (pageIndex, sku) => editGroups((current) => {
      const clean = sku.trim();
      const placed = reassignSku(
        current.groups,
        current.unidentified,
        { pageIndex, sku: clean || null, reason: clean ? null : 'No SKU field found' },
        current.mappings,
        current.settings,
      );
      return {
        ...current,
        groups: placed.groups,
        unidentified: placed.unidentified,
        pages: current.pages.map((page) => (
          page.pageIndex === pageIndex ? { ...page, sku: clean || null } : page
        )),
        actionError: '',
      };
    }),
    rereadSkus: () => {
      const current = stateRef.current;
      if (!current.pages.length) return false;
      const junk = current.pages.some((page) => page.sku && isJunkSku(page.sku));
      if (!junk) return false;
      const pages = current.pages.map((page) => {
        const found = extractSku(page.text || '', current.settings);
        return { ...page, sku: found.sku, extract: found };
      });
      const changed = pages.some((page, index) => page.sku !== current.pages[index]?.sku);
      if (!changed) return false;
      const clustered = clusterSkus(pages.map((page) => ({
        pageIndex: page.pageIndex,
        sku: page.sku,
        reason: page.sku ? null : 'No SKU field found',
      })), current.mappings, current.settings);
      patch({
        pages,
        groups: clustered.groups,
        unidentified: clustered.unidentified,
        actionError: '',
      });
      return true;
    },
    regroup: () => {
      if (!window.confirm('Read the SKUs from each label again? Grouping decisions on this file will be replaced.')) return;
      editGroups((current) => {
        const pages = current.pages.map((page) => {
          const found = extractSku(page.text || '', current.settings);
          return { ...page, sku: found.sku, extract: found };
        });
        const clustered = clusterSkus(pages.map((page) => ({
          pageIndex: page.pageIndex,
          sku: page.sku,
          reason: page.sku ? null : 'No SKU field found',
        })), current.mappings, current.settings);
        return {
          ...current,
          pages,
          groups: clustered.groups,
          unidentified: clustered.unidentified,
          actionError: '',
        };
      });
    },
    removeMapping: async (key) => {
      await deleteMapping(key);
      patch({ mappings: await getAllMappings() });
    },
    importMappings: async (rows, replace) => {
      if (replace) await replaceMappings(rows);
      else await upsertMappings(rows);
      patch({ mappings: await getAllMappings() });
    },
    correctMapping: async (sku, master) => {
      await upsertMappings([{ sku, master }]);
      patch({ mappings: await getAllMappings() });
    },
    updateSettings: async (settings) => {
      const next = { ...stateRef.current.settings, ...settings, id: 'preferences' };
      if ((next.suggestThreshold ?? 0) >= (next.autoThreshold ?? 1)) {
        patch({ actionError: 'The review threshold must be lower than the auto-group threshold.' });
        return;
      }
      patch({ settings: next, actionError: '' });
      try {
        await saveSettings(next);
      } catch (error) {
        patch({ actionError: error.message || 'Could not save settings.' });
      }
    },
    clearLibrary: async () => {
      if (!window.confirm('Delete saved mappings, history, and settings stored in this browser?')) return;
      await clearDatabase();
      patch({ mappings: [], history: [], settings: DEFAULT_SETTINGS, actionError: '' });
    },
  };

  return <JobContext.Provider value={value}>{children}</JobContext.Provider>;
}

export function useJob() {
  const value = useContext(JobContext);
  if (!value) throw new Error('useJob must be used inside JobProvider');
  return value;
}
