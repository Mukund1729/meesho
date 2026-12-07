import { useEffect, useState } from 'react';
import { useJob } from '../context/JobContext.jsx';
import { DEFAULT_LABELS, DEFAULT_SETTINGS } from '../lib/constants.js';
import { Alert } from './ui.jsx';

export function SettingsView() {
  const job = useJob();
  const { state } = job;
  const [labels, setLabels] = useState(state.settings.labels.join('\n'));
  const [autoThreshold, setAuto] = useState(state.settings.autoThreshold);
  const [suggestThreshold, setSuggest] = useState(state.settings.suggestThreshold);
  const [ocrEnabled, setOcr] = useState(state.settings.ocrEnabled !== false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    setLabels(state.settings.labels.join('\n'));
    setAuto(state.settings.autoThreshold);
    setSuggest(state.settings.suggestThreshold);
    setOcr(state.settings.ocrEnabled !== false);
  }, [state.settings]);

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4">
      <header>
        <p className="font-mono text-xs uppercase tracking-[0.16em] text-stone-500">Settings</p>
        <h2 className="text-3xl font-semibold tracking-tight">How SKUs are read and grouped</h2>
        <p className="mt-1 text-sm text-stone-600">
          Add a field label if Meesho changes the heading on the label. The sorter only trusts those labels, not nearby address or barcode text.
        </p>
      </header>
      {state.actionError ? <Alert>{state.actionError}</Alert> : null}
      {saved ? <Alert tone="pine">Settings saved in this browser.</Alert> : null}
      <form
        className="panel flex flex-col gap-4 p-5"
        onSubmit={async (event) => {
          event.preventDefault();
          const nextLabels = labels.split(/\n/).map((line) => line.trim()).filter(Boolean);
          await job.updateSettings({
            labels: nextLabels.length ? nextLabels : DEFAULT_LABELS,
            autoThreshold: Number(autoThreshold),
            suggestThreshold: Number(suggestThreshold),
            ocrEnabled,
          });
          setSaved(true);
        }}
      >
        <label className="text-sm font-medium">
          SKU field labels, one per line
          <textarea className="field mt-2 min-h-48 font-mono text-xs" value={labels} onChange={(event) => setLabels(event.target.value)} />
        </label>
        <label className="text-sm font-medium">
          Auto-group when similarity is at least {Math.round(Number(autoThreshold) * 100)}%
          <input className="mt-2 block w-full" type="range" min="0.9" max="0.99" step="0.01" value={autoThreshold} onChange={(event) => setAuto(Number(event.target.value))} />
        </label>
        <label className="text-sm font-medium">
          Suggest a group when similarity is at least {Math.round(Number(suggestThreshold) * 100)}%
          <input className="mt-2 block w-full" type="range" min="0.7" max="0.92" step="0.01" value={suggestThreshold} onChange={(event) => setSuggest(Number(event.target.value))} />
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={ocrEnabled} onChange={(event) => setOcr(event.target.checked)} />
          Use OCR when a page has no text layer
        </label>
        <div className="flex flex-wrap gap-2">
          <button type="submit" className="btn btn-primary">Save settings</button>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => {
              setLabels(DEFAULT_LABELS.join('\n'));
              setAuto(DEFAULT_SETTINGS.autoThreshold);
              setSuggest(DEFAULT_SETTINGS.suggestThreshold);
              setOcr(true);
            }}
          >
            Reset form
          </button>
        </div>
      </form>
      <section className="panel p-5">
        <h3 className="font-semibold">Browser storage</h3>
        <p className="mt-1 text-sm text-stone-600">Mappings, settings, and history live in IndexedDB on this computer.</p>
        <button type="button" className="btn btn-ghost mt-4" onClick={job.clearLibrary}>Clear saved data</button>
      </section>
    </div>
  );
}
