import { useEffect, useMemo, useRef, useState } from 'react';
import { useJob } from '../context/JobContext.jsx';
import { formatPercent, plural } from '../lib/format.js';
import { ProgressPanel } from './ProgressPanel.jsx';
import { Alert, LevelBadge } from './ui.jsx';
import { VirtualList } from './VirtualList.jsx';

function pageLabel(members) {
  const numbers = members.map((member) => member.pageIndex + 1).sort((a, b) => a - b);
  if (!numbers.length) return 'Empty group';
  if (numbers.length <= 4) return `Pages ${numbers.join(', ')}`;
  return `Pages ${numbers[0]}–${numbers[numbers.length - 1]} · ${numbers.length}`;
}

function spellingLabel(members) {
  const names = [...new Set(members.map((member) => member.sku).filter(Boolean))];
  if (names.length <= 1) return '';
  const shown = names.slice(0, 2).join(' · ');
  return names.length > 2 ? `${shown} +${names.length - 2} more` : shown;
}

export function ReviewView() {
  const job = useJob();
  const { state } = job;
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [selectedId, setSelectedId] = useState(null);
  const [draftName, setDraftName] = useState('');
  const [newGroup, setNewGroup] = useState('');
  const [movePage, setMovePage] = useState('');
  const [moveTarget, setMoveTarget] = useState('unidentified');
  const [skuDraft, setSkuDraft] = useState('');
  const [activePage, setActivePage] = useState(null);
  const rereadOnce = useRef(false);

  const rows = useMemo(() => {
    const groups = state.groups
      .filter((group) => group.members.length > 0 || group.level === 'manual')
      .filter((group) => {
        if (filter === 'review' && (group.approved || group.members.length === 0)) return false;
        if (filter === 'approved' && !group.approved) return false;
        if (!query.trim()) return true;
        const haystack = [
          group.masterName,
          ...group.members.map((member) => member.sku),
          ...group.members.map((member) => String(member.pageIndex + 1)),
        ].join(' ').toLowerCase();
        return haystack.includes(query.trim().toLowerCase());
      })
      .sort((a, b) => Number(a.approved) - Number(b.approved) || b.members.length - a.members.length);
    const unidentified = {
      id: 'unidentified',
      masterName: 'Unidentified',
      members: state.unidentified.map((item) => ({ pageIndex: item.pageIndex, sku: item.sku || 'No SKU' })),
      unidentified: true,
    };
    const showUnidentified = state.unidentified.length > 0 && filter !== 'approved' && (
      !query.trim()
      || 'unidentified'.includes(query.trim().toLowerCase())
      || state.unidentified.some((item) => String(item.pageIndex + 1).includes(query.trim()) || (item.sku || '').toLowerCase().includes(query.trim().toLowerCase()))
    );
    return showUnidentified ? [unidentified, ...groups] : groups;
  }, [state.groups, state.unidentified, query, filter]);

  useEffect(() => {
    if (rereadOnce.current) return;
    rereadOnce.current = true;
    job.rereadSkus();
  }, [job]);

  useEffect(() => {
    const current = rows.find((row) => row.id === selectedId);
    const emptyUnidentified = current?.unidentified && state.unidentified.length === 0;
    if (current && !emptyUnidentified) return;
    const product = rows.find((row) => !row.unidentified && row.members.length);
    const next = product?.id || rows[0]?.id || null;
    if (next !== selectedId) setSelectedId(next);
  }, [rows, selectedId, state.unidentified.length]);

  const selected = rows.find((row) => row.id === selectedId) || rows[0];
  const group = state.groups.find((item) => item.id === selected?.id);

  useEffect(() => {
    setDraftName(group?.masterName || '');
    setMovePage('');
    setActivePage(group?.members[0]?.pageIndex ?? state.unidentified[0]?.pageIndex ?? null);
  }, [group?.id, group?.masterName, state.unidentified]);

  const pageText = state.pages.find((page) => page.pageIndex === activePage);

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="font-mono text-xs uppercase tracking-[0.16em] text-stone-500">Review</p>
          <h2 className="text-3xl font-semibold tracking-tight">Check groups before export</h2>
          <p className="mt-1 text-sm text-stone-600">
            {plural(state.groups.filter((item) => item.members.length).length, 'product group')}
            {' · '}
            {plural(state.unidentified.length, 'unidentified label')}
            {job.stats.needsDecision ? ` · ${plural(job.stats.needsDecision, 'group')} need a decision` : ''}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn btn-ghost" onClick={job.approveAllGroups}>Approve all suggestions</button>
          <button type="button" className="btn btn-ghost" onClick={job.regroup}>Regroup</button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={state.phase === 'generating' || !job.readiness.ok}
            onClick={job.generate}
          >
            Build print PDF
          </button>
        </div>
      </header>

      {state.phase === 'generating' ? <ProgressPanel progress={state.progress} cancellable={false} /> : null}
      {state.error ? <Alert>{state.error}</Alert> : null}
      {state.warning ? <Alert tone="clay">{state.warning}</Alert> : null}
      {state.actionError ? <Alert>{state.actionError}</Alert> : null}
      {!job.readiness.ok && state.phase !== 'generating' ? <Alert tone="clay">{job.readiness.message}</Alert> : null}

      <div className="flex flex-wrap items-center gap-3">
        <input className="field max-w-xs" placeholder="Search SKU or page" value={query} onChange={(event) => setQuery(event.target.value)} />
        {['all', 'review', 'approved'].map((item) => (
          <button key={item} type="button" className={`btn ${filter === item ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setFilter(item)}>
            {item === 'all' ? 'All' : item === 'review' ? 'Needs decision' : 'Approved'}
          </button>
        ))}
        <label className="ml-auto flex items-center gap-2 text-sm">
          <input type="checkbox" checked={state.preserveOrder} onChange={(event) => job.setPreserveOrder(event.target.checked)} />
          Keep original page order
        </label>
      </div>

      <form
        className="flex flex-wrap gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          if (!newGroup.trim()) return;
          job.createProduct(newGroup);
          setNewGroup('');
        }}
      >
        <input className="field max-w-xs" placeholder="New product name" value={newGroup} onChange={(event) => setNewGroup(event.target.value)} />
        <button type="submit" className="btn btn-ghost">Create group</button>
      </form>

      <div className="grid gap-4 lg:grid-cols-[320px_minmax(0,1fr)]">
        <div className="panel order-2 overflow-hidden lg:order-1">
          {rows.length === 0 ? (
            <p className="p-4 text-sm text-stone-500">No groups match this filter.</p>
          ) : (
            <VirtualList
              items={rows}
              rowHeight={78}
              height={Math.min(520, rows.length * 78)}
              render={(row) => {
                const spellings = row.unidentified ? '' : spellingLabel(row.members);
                return (
                  <button
                    type="button"
                    onClick={() => setSelectedId(row.id)}
                    className={`flex h-full w-full flex-col justify-center border-b border-line px-3 text-left ${selected?.id === row.id ? 'bg-amber-50' : 'bg-card'}`}
                  >
                    <span className="truncate font-semibold">{row.masterName}</span>
                    <span className="mt-1 truncate text-xs text-stone-500">
                      {row.unidentified ? plural(state.unidentified.length, 'label') : `${plural(row.members.length, 'label')} · ${pageLabel(row.members)}`}
                    </span>
                    {spellings ? <span className="truncate text-xs text-stone-400">{spellings}</span> : null}
                  </button>
                );
              }}
            />
          )}
        </div>

        <section className="panel order-1 p-5 lg:order-2">
          {selected?.unidentified ? (
            <Unidentified
              items={state.unidentified}
              pages={state.pages}
              activePage={activePage}
              skuDraft={skuDraft}
              onPick={(pageIndex) => {
                setActivePage(pageIndex);
                const item = state.unidentified.find((entry) => entry.pageIndex === pageIndex);
                setSkuDraft(item?.sku || '');
              }}
              onDraft={setSkuDraft}
              onSave={() => {
                if (activePage == null) return;
                job.savePageSku(activePage, skuDraft);
              }}
            />
          ) : group ? (
            <div className="flex flex-col gap-4">
              <div>
                <h3 className="text-xl font-semibold">{group.masterName}</h3>
                <p className="mt-1 text-sm text-stone-600">
                  {plural(group.members.length, 'label')}
                  {spellingLabel(group.members) ? ` · spellings ${spellingLabel(group.members)}` : ''}
                </p>
              </div>
              <ul className="max-h-96 divide-y divide-line overflow-auto rounded-xl border border-line">
                {[...group.members].sort((a, b) => a.pageIndex - b.pageIndex).map((member) => (
                  <li key={member.pageIndex} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                    <button type="button" className="min-w-0 text-left" onClick={() => setActivePage(member.pageIndex)}>
                      <span className="block truncate font-medium">{member.sku}</span>
                      <span className="font-mono text-xs text-stone-500">
                        Page {member.pageIndex + 1}
                        {member.via === 'learned' ? ' · saved mapping' : ''}
                        {member.via === 'manual' ? ' · moved' : ''}
                      </span>
                    </button>
                    <button type="button" className="btn btn-ghost px-2 py-1 text-xs" onClick={() => job.move(member.pageIndex, 'unidentified')}>
                      Unidentified
                    </button>
                  </li>
                ))}
              </ul>
              <div className="flex flex-wrap items-center gap-2">
                <LevelBadge level={group.level} />
                <span className="font-mono text-sm text-stone-500">{formatPercent(group.confidence)} confidence</span>
                {group.approved ? <span className="text-sm text-pine">Approved</span> : <span className="text-sm text-clay">Waiting for a decision</span>}
              </div>
              <form
                className="flex flex-wrap gap-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  job.rename(group.id, draftName);
                }}
              >
                <label className="min-w-0 flex-1 text-sm">
                  Master product
                  <input className="field mt-1 font-semibold" value={draftName} onChange={(event) => setDraftName(event.target.value)} />
                </label>
                <button type="submit" className="btn btn-ghost self-end">Rename</button>
              </form>
              {group.note ? <p className="text-sm text-stone-600">{group.note}</p> : null}
              <div className="flex flex-wrap gap-2">
                {!group.approved ? (
                  <button type="button" className="btn btn-pine" onClick={() => job.approve(group.id)}>Approve grouping</button>
                ) : null}
                {group.members.length > 1 ? (
                  <button type="button" className="btn btn-ghost" onClick={() => job.reject(group.id)}>Split apart</button>
                ) : null}
              </div>
              <form
                className="flex flex-wrap items-end gap-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  const pageIndex = Number(movePage) - 1;
                  if (!group.members.some((member) => member.pageIndex === pageIndex)) {
                    return;
                  }
                  job.move(pageIndex, moveTarget);
                }}
              >
                <label className="text-sm">
                  Move page
                  <input className="field mt-1 w-24" type="number" min="1" value={movePage} onChange={(event) => setMovePage(event.target.value)} />
                </label>
                <label className="min-w-40 flex-1 text-sm">
                  Into
                  <select className="field mt-1" value={moveTarget} onChange={(event) => setMoveTarget(event.target.value)}>
                    <option value="unidentified">Unidentified</option>
                    {state.groups.filter((item) => item.id !== group.id).map((item) => (
                      <option key={item.id} value={item.id}>{item.masterName}</option>
                    ))}
                  </select>
                </label>
                <button type="submit" className="btn btn-ghost">Move</button>
              </form>
              {pageText ? <TextPreview page={pageText} /> : null}
            </div>
          ) : (
            <p className="text-sm text-stone-500">No groups to review yet.</p>
          )}
        </section>
      </div>
    </div>
  );
}

function Unidentified({ items, pages, activePage, skuDraft, onPick, onDraft, onSave }) {
  const page = pages.find((item) => item.pageIndex === activePage);
  return (
    <div className="flex flex-col gap-4">
      <div>
        <h3 className="text-xl font-semibold">Unidentified</h3>
        <p className="mt-1 text-sm text-stone-600">These labels had no reliable SKU. Type one to place the page into a product group, or leave them for Unidentified.pdf.</p>
      </div>
      {items.length === 0 ? <p className="text-sm text-stone-500">Every label has a SKU. Open a product group to see its labels.</p> : null}
      <ul className="flex max-h-48 flex-col gap-1 overflow-auto">
        {items.map((item) => (
          <li key={item.pageIndex}>
            <button type="button" className={`w-full rounded-lg px-3 py-2 text-left text-sm ${activePage === item.pageIndex ? 'bg-amber-50' : ''}`} onClick={() => onPick(item.pageIndex)}>
              <span className="font-mono">Page {item.pageIndex + 1}</span>
              <span className="mt-0.5 block text-stone-600">{item.reason}{item.sku ? ` · ${item.sku}` : ''}</span>
            </button>
          </li>
        ))}
      </ul>
      {activePage != null && items.some((item) => item.pageIndex === activePage) ? (
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            onSave();
          }}
        >
          <label className="min-w-0 flex-1 text-sm">
            SKU for page {activePage + 1}
            <input className="field mt-1" value={skuDraft} onChange={(event) => onDraft(event.target.value)} />
          </label>
          <button type="submit" className="btn btn-pine">Save SKU</button>
        </form>
      ) : null}
      {page ? <TextPreview page={page} /> : null}
    </div>
  );
}

function TextPreview({ page }) {
  return (
    <details open className="rounded-xl border border-line bg-white">
      <summary className="cursor-pointer px-3 py-2 text-sm font-medium">Extracted text from page {page.pageIndex + 1}</summary>
      <pre className="max-h-48 overflow-auto px-3 pb-3 font-mono text-xs leading-5 whitespace-pre-wrap text-stone-700">{page.text || 'No text layer on this page.'}</pre>
    </details>
  );
}
