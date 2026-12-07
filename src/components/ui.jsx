import { LEVEL_META } from '../lib/constants.js';

export function Badge({ tone = 'stone', children }) {
  const tones = {
    pine: 'bg-emerald-50 text-pine',
    clay: 'bg-amber-50 text-clay',
    stamp: 'bg-red-50 text-stamp',
    stone: 'bg-stone-100 text-stone-600',
    ink: 'bg-stone-200 text-ink',
  };
  return (
    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold ${tones[tone] || tones.stone}`}>
      {children}
    </span>
  );
}

export function LevelBadge({ level }) {
  const meta = LEVEL_META[level] || LEVEL_META.single;
  return <Badge tone={meta.tone}>{meta.label}</Badge>;
}

export function Alert({ tone = 'stamp', children }) {
  const tones = {
    stamp: 'border-red-200 bg-red-50 text-red-900',
    clay: 'border-amber-200 bg-amber-50 text-amber-950',
    pine: 'border-emerald-200 bg-emerald-50 text-emerald-950',
  };
  return (
    <p role="alert" className={`rounded-xl border px-4 py-3 text-sm ${tones[tone] || tones.stamp}`}>
      {children}
    </p>
  );
}

export function Stat({ label, value, hint }) {
  return (
    <article className="panel px-4 py-3">
      <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-stone-500">{label}</p>
      <p className="mt-1 font-mono text-3xl text-ink">{value}</p>
      {hint ? <p className="mt-1 text-xs text-stone-500">{hint}</p> : null}
    </article>
  );
}
