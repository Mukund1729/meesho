import { useJob } from '../context/JobContext.jsx';
import { plural } from '../lib/format.js';
import { Dashboard } from './Dashboard.jsx';
import { MappingsView } from './MappingsView.jsx';
import { ReviewView } from './ReviewView.jsx';
import { ResultsView } from './ResultsView.jsx';
import { SettingsView } from './SettingsView.jsx';
import { CouriersView } from './CouriersView.jsx';

const NAV = [
  { id: 'dashboard', label: 'Desk' },
  { id: 'couriers', label: 'Couriers' },
  { id: 'review', label: 'Review' },
  { id: 'results', label: 'Downloads' },
  { id: 'mappings', label: 'Mappings' },
  { id: 'settings', label: 'Settings' },
];

export function Shell() {
  const job = useJob();
  const { state, stats } = job;
  const canReview = state.groups.length > 0 || state.unidentified.length > 0;
  const canDownload = state.outputs.length > 0;
  const busy = ['extracting', 'ocr', 'matching', 'generating', 'validating'].includes(state.phase);

  return (
    <div className="min-h-full md:grid md:grid-cols-[232px_minmax(0,1fr)]">
      <aside className="sidebar flex flex-col px-3 py-5 md:sticky md:top-0 md:min-h-screen">
        <div className="px-2">
          <p className="font-mono text-[11px] uppercase tracking-[0.22em] text-stone-400">Meesho</p>
          <h1 className="mt-1 text-xl font-semibold tracking-tight">Label Sorter</h1>
        </div>
        <nav className="mt-8 flex flex-col gap-1" aria-label="Primary">
          {NAV.map((item) => {
            const disabled = (item.id === 'review' && !canReview) || (item.id === 'results' && !canDownload);
            return (
              <button
                key={item.id}
                type="button"
                className="nav-btn"
                aria-current={state.view === item.id ? 'page' : undefined}
                disabled={disabled}
                onClick={() => job.setView(item.id)}
              >
                <span>{item.label}</span>
                {item.id === 'review' && stats.needsDecision > 0 ? (
                  <span className="font-mono text-xs text-amber-200">{stats.needsDecision}</span>
                ) : null}
              </button>
            );
          })}
        </nav>
        <div className="mt-6 px-2 text-xs leading-5 text-stone-400 md:mt-auto md:pt-8">
          <p>{plural(state.mappings.length, 'saved mapping')}</p>
          <p className="mt-2">PDFs stay in this browser. Nothing is uploaded.</p>
          {state.phase !== 'idle' ? (
            <button type="button" className="btn btn-ghost mt-4 w-full !border-stone-600 !text-stone-100" onClick={job.resetJob} disabled={busy}>
              Start over
            </button>
          ) : null}
        </div>
      </aside>
      <main className="min-w-0 px-4 py-6 md:px-8 md:py-8">
        {state.view === 'dashboard' ? <Dashboard /> : null}
        {state.view === 'couriers' ? <CouriersView /> : null}
        {state.view === 'review' ? <ReviewView /> : null}
        {state.view === 'results' ? <ResultsView /> : null}
        {state.view === 'mappings' ? <MappingsView /> : null}
        {state.view === 'settings' ? <SettingsView /> : null}
      </main>
    </div>
  );
}
