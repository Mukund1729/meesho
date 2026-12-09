import { useJob } from '../context/JobContext.jsx';
import { formatBytes, plural } from '../lib/format.js';
import { Alert } from './ui.jsx';

export function ResultsView() {
  const { state, stats } = useJob();
  const verified = state.outputs.filter((file) => file.verified).length;
  const failed = state.outputs.filter((file) => file.error);
  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="font-mono text-xs uppercase tracking-[0.16em] text-stone-500">Downloads</p>
          <h2 className="text-3xl font-semibold tracking-tight">Print PDF</h2>
          <p className="mt-1 text-sm text-stone-600">
            One file · {plural(stats.total, 'original page')} copied in product order
            {state.elapsedMs ? ` · ${(state.elapsedMs / 1000).toFixed(1)}s` : ''}
          </p>
        </div>
        {state.outputs[0]?.url ? (
          <a className="btn btn-primary" href={state.outputs[0].url} download={state.outputs[0].name}>
            Download print PDF
          </a>
        ) : (
          <p className="text-sm text-stone-500">Build the print PDF from the review screen.</p>
        )}
      </header>
      {state.error ? <Alert>{state.error}</Alert> : null}
      {failed.length ? <Alert>{failed.length} file{failed.length === 1 ? '' : 's'} could not be copied. The others are ready.</Alert> : null}
      <section className="panel overflow-hidden">
        <div className="border-b border-line px-4 py-3 text-sm text-stone-600">
          {verified ? 'Page count verified.' : 'Check the file before printing.'} Groups stay together: one product, then its colours, then the next product. Pages were copied, not redrawn.
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] text-left text-sm">
            <thead className="text-xs uppercase tracking-wide text-stone-500">
              <tr>
                <th className="px-4 py-2 font-medium">Product</th>
                <th className="px-4 py-2 font-medium">Place in the PDF</th>
                <th className="px-4 py-2 font-medium">Labels</th>
                <th className="px-4 py-2 font-medium">Pages</th>
                <th className="px-4 py-2 font-medium">Check</th>
                <th className="px-4 py-2 font-medium"></th>
              </tr>
            </thead>
            <tbody>
              {(state.outputs[0]?.sections?.length ? state.outputs[0].sections : state.outputs).map((file) => (
                <tr key={`${file.masterName}-${file.startPage || file.name}`} className="border-t border-line">
                  <td className="px-4 py-3 font-medium">{file.masterName}</td>
                  <td className="px-4 py-3 font-mono text-xs">{file.startPage ? `Pages ${file.startPage}–${file.endPage}` : file.name}</td>
                  <td className="px-4 py-3 font-mono">{file.labels}</td>
                  <td className="px-4 py-3 font-mono">{file.endPage ? file.endPage - file.startPage + 1 : file.pages}</td>
                  <td className="px-4 py-3">{state.outputs[0]?.verified ? 'In order' : file.error || 'Check failed'}</td>
                  <td className="px-4 py-3 text-right"></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      {state.info ? (
        <p className="text-xs text-stone-500">
          Source {state.info.name} ({formatBytes(state.info.size)}). {plural(stats.matched, 'label')} placed in the print PDF
          {stats.unidentified ? `, ${plural(stats.unidentified, 'unidentified label')} at the end` : ''}.
        </p>
      ) : null}
    </div>
  );
}
