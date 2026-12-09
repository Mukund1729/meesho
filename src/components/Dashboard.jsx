import { useState } from 'react';
import { useJob } from '../context/JobContext.jsx';
import { formatBytes, formatWhen, plural } from '../lib/format.js';
import { PdfPreview } from './PdfPreview.jsx';
import { ProgressPanel } from './ProgressPanel.jsx';
import { Alert, Stat } from './ui.jsx';

export function Dashboard() {
  const job = useJob();
  const { state, stats } = job;
  const busy = ['validating', 'extracting', 'ocr', 'matching'].includes(state.phase);
  const [dragOver, setDragOver] = useState(false);

  function takeFiles(list) {
    const files = [...(list || [])].filter(Boolean);
    if (!files.length) return;
    job.selectFiles(files);
  }

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6">
      <header>
        <p className="font-mono text-xs uppercase tracking-[0.16em] text-stone-500">Shipping desk</p>
        <h2 className="mt-1 text-3xl font-semibold tracking-tight">Sort one label PDF into product PDFs</h2>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-stone-600">
          Each page stays exactly as Meesho printed it, including barcodes. The sorter only reads the SKU, groups spelling variants, and copies the original pages into one file per product.
        </p>
      </header>

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <Stat label="Labels" value={stats.total} />
        <Stat label="Unique SKUs" value={stats.uniqueSkus} />
        <Stat label="Product groups" value={stats.groups} />
        <Stat label="Matched" value={stats.matched} />
        <Stat label="Unidentified" value={stats.unidentified} />
      </section>

      {state.error ? <Alert>{state.error}</Alert> : null}
      {state.warning ? <Alert tone="clay">{state.warning}</Alert> : null}
      {busy ? <ProgressPanel progress={state.progress} onCancel={job.cancelProcessing} cancellable={state.phase !== 'validating'} /> : null}

      <section className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="flex flex-col gap-4">
          <label
            className={`panel block cursor-pointer border-dashed px-6 py-10 text-center ${dragOver ? 'border-stamp' : ''}`}
            onDragOver={(event) => {
              event.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(event) => {
              event.preventDefault();
              setDragOver(false);
              takeFiles(event.dataTransfer.files);
            }}
          >
            <input
              className="sr-only"
              type="file"
              accept="application/pdf,.pdf"
              multiple
              onChange={(event) => {
                takeFiles(event.target.files);
                event.target.value = '';
              }}
            />
            <p className="text-lg font-semibold">Drop one or more Meesho label PDFs</p>
            <p className="mt-2 text-sm text-stone-600">Two accounts can be sorted together. One shipping label per page.</p>
            <span className="btn btn-primary mt-5">Choose PDFs</span>
          </label>

          {state.info ? (
            <div className="panel flex flex-wrap items-center justify-between gap-4 p-4">
              <div>
                <p className="font-semibold">{state.info.name}</p>
                <p className="mt-1 font-mono text-xs text-stone-500">
                  {formatBytes(state.info.size)} · {plural(state.info.pageCount, 'page')}
                  {state.info.sources?.length > 1 ? ` · ${plural(state.info.sources.length, 'PDF')}` : ''}
                </p>
                {state.info.sources?.length > 1 ? (
                  <ul className="mt-2 text-sm text-stone-600">
                    {state.info.sources.map((source) => (
                      <li key={source.name}>{source.name} · {plural(source.pageCount, 'page')}</li>
                    ))}
                  </ul>
                ) : null}
                {state.info.warning ? <p className="mt-2 text-sm text-clay">{state.info.warning}</p> : null}
              </div>
              <button
                type="button"
                className="btn btn-primary"
                disabled={busy || !state.file}
                onClick={job.startProcessing}
              >
                Sort labels
              </button>
            </div>
          ) : null}

          <div className="flex flex-wrap items-center gap-3">
            <button type="button" className="btn btn-ghost" onClick={job.loadDemo} disabled={busy}>
              Load a 14-label demo
            </button>
            <p className="text-xs text-stone-500">Includes spelling variants, colour and size splits, one page with no SKU, and one scanned page.</p>
          </div>
        </div>
        {state.file && state.info ? (
          <PdfPreview
            file={state.file}
            pageNumber={Math.min(state.previewPage, state.info.pageCount)}
            pageCount={state.info.pageCount}
            onPage={job.setPreviewPage}
          />
        ) : (
          <div className="panel hidden items-center justify-center p-6 text-sm text-stone-500 lg:flex">
            The first page is previewed here. Later pages open one at a time, so a long file is not rendered up front.
          </div>
        )}
      </section>

      <section className="panel overflow-hidden">
        <div className="border-b border-line px-4 py-3">
          <h3 className="font-semibold">Processing history</h3>
        </div>
        {state.history.length === 0 ? (
          <p className="px-4 py-6 text-sm text-stone-500">Finished sorts are listed here. The PDF itself is not kept.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead className="text-xs uppercase tracking-wide text-stone-500">
                <tr>
                  <th className="px-4 py-2 font-medium">When</th>
                  <th className="px-4 py-2 font-medium">File</th>
                  <th className="px-4 py-2 font-medium">Labels</th>
                  <th className="px-4 py-2 font-medium">Groups</th>
                  <th className="px-4 py-2 font-medium">Unidentified</th>
                  <th className="px-4 py-2 font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {state.history.map((entry) => (
                  <tr key={entry.id} className="border-t border-line">
                    <td className="px-4 py-3 whitespace-nowrap">{formatWhen(entry.createdAt)}</td>
                    <td className="px-4 py-3">{entry.fileName}</td>
                    <td className="px-4 py-3 font-mono">{entry.pageCount}</td>
                    <td className="px-4 py-3 font-mono">{entry.groupCount}</td>
                    <td className="px-4 py-3 font-mono">{entry.unidentified}</td>
                    <td className="px-4 py-3 capitalize">{entry.status}</td>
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
