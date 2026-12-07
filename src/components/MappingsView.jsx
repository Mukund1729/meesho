import { useMemo, useState } from 'react';
import { useJob } from '../context/JobContext.jsx';
import { downloadBlob } from '../lib/download.js';
import { mappingsFromJson, mappingsFromXlsx, mappingsToJson, mappingsToXlsx } from '../lib/export/mappingsIo.js';
import { formatWhen } from '../lib/format.js';
import { Alert } from './ui.jsx';

export function MappingsView() {
  const job = useJob();
  const { state } = job;
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState(null);
  const [master, setMaster] = useState('');
  const [replace, setReplace] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const rows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return state.mappings;
    return state.mappings.filter((row) => `${row.sku} ${row.master}`.toLowerCase().includes(needle));
  }, [state.mappings, query]);

  async function onImport(file) {
    if (!file) return;
    setError('');
    setMessage('');
    try {
      const rowsToSave = file.name.toLowerCase().endsWith('.json')
        ? mappingsFromJson(await file.text())
        : await mappingsFromXlsx(new Uint8Array(await file.arrayBuffer()));
      await job.importMappings(rowsToSave, replace);
      setMessage(`Imported ${rowsToSave.length} mappings${replace ? ', replacing the previous list' : ''}.`);
    } catch (importError) {
      setError(importError.message || 'Could not import that file.');
    }
  }

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-4">
      <header>
        <p className="font-mono text-xs uppercase tracking-[0.16em] text-stone-500">Memory</p>
        <h2 className="text-3xl font-semibold tracking-tight">SKU mappings</h2>
        <p className="mt-1 max-w-2xl text-sm text-stone-600">
          Approved SKUs are remembered in this browser. The same SKU is grouped automatically next time. Corrections apply to future uploads.
        </p>
      </header>
      {error ? <Alert>{error}</Alert> : null}
      {message ? <Alert tone="pine">{message}</Alert> : null}
      <div className="flex flex-wrap items-center gap-2">
        <input className="field max-w-xs" placeholder="Search" value={query} onChange={(event) => setQuery(event.target.value)} />
        <button
          type="button"
          className="btn btn-ghost"
          onClick={() => downloadBlob('meesho-sku-mappings.json', new Blob([mappingsToJson(state.mappings)], { type: 'application/json' }))}
        >
          Export JSON
        </button>
        <button
          type="button"
          className="btn btn-ghost"
          onClick={async () => {
            const bytes = await mappingsToXlsx(state.mappings);
            downloadBlob('meesho-sku-mappings.xlsx', new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
          }}
        >
          Export Excel
        </button>
        <label className="btn btn-ghost cursor-pointer">
          Import
          <input
            className="sr-only"
            type="file"
            accept="application/json,.json,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,.xlsx"
            onChange={(event) => {
              onImport(event.target.files?.[0]);
              event.target.value = '';
            }}
          />
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={replace} onChange={(event) => setReplace(event.target.checked)} />
          Replace all on import
        </label>
      </div>
      <section className="panel overflow-hidden">
        {rows.length === 0 ? (
          <p className="px-4 py-6 text-sm text-stone-500">No mappings yet. They are saved when you generate PDFs from approved groups.</p>
        ) : (
          <div className="max-h-[640px] overflow-auto">
            <table className="w-full text-left text-sm">
              <thead className="sticky top-0 bg-card text-xs uppercase tracking-wide text-stone-500">
                <tr>
                  <th className="px-4 py-2 font-medium">SKU</th>
                  <th className="px-4 py-2 font-medium">Master product</th>
                  <th className="px-4 py-2 font-medium">Updated</th>
                  <th className="px-4 py-2 font-medium"></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.normalizedSku} className="border-t border-line">
                    <td className="px-4 py-3 font-mono text-xs">{row.sku}</td>
                    <td className="px-4 py-3">
                      {editing === row.normalizedSku ? (
                        <form
                          className="flex gap-2"
                          onSubmit={async (event) => {
                            event.preventDefault();
                            await job.correctMapping(row.sku, master);
                            setEditing(null);
                          }}
                        >
                          <input className="field" value={master} onChange={(event) => setMaster(event.target.value)} />
                          <button type="submit" className="btn btn-pine px-3 py-1">Save</button>
                        </form>
                      ) : row.master}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-stone-500">{formatWhen(row.updatedAt)}</td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        className="btn btn-ghost px-2 py-1 text-xs"
                        onClick={() => {
                          setEditing(row.normalizedSku);
                          setMaster(row.master);
                        }}
                      >
                        Correct
                      </button>
                      <button type="button" className="btn btn-ghost ml-2 px-2 py-1 text-xs" onClick={() => job.removeMapping(row.normalizedSku)}>
                        Delete
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
