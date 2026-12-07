export function ProgressPanel({ progress, onCancel, cancellable = true }) {
  const total = progress.total || 0;
  const current = progress.current || 0;
  const percent = total > 0 ? Math.max(4, Math.min(100, Math.round((current / total) * 100))) : 8;
  return (
    <section className="panel p-5" aria-live="polite">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-sm font-semibold">Working through the file</p>
          <p className="mt-1 text-sm text-stone-600">{progress.message || 'Starting…'}</p>
        </div>
        {cancellable ? (
          <button type="button" className="btn btn-ghost" onClick={onCancel}>Cancel</button>
        ) : null}
      </div>
      <div className="meter mt-4" aria-hidden="true">
        <span style={{ width: `${percent}%` }} />
      </div>
      <p className="mt-2 font-mono text-xs text-stone-500">
        {total > 0 ? `${Math.min(current, total)} / ${total}` : 'Please wait'}
      </p>
    </section>
  );
}
