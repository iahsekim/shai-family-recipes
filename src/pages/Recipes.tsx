import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useApp } from '../lib/store';
import { applyFilters, isEmpty, type Filters } from '../lib/filters';
import { familyMembers } from '../lib/stats';
import { api } from '../lib/supabase';
import { Empty, Header, Sheet, Spinner } from '../components/ui';
import { RecipeCard } from '../components/RecipeBits';
import { DIMENSION_LABEL, MEALS, TAG_DIMENSIONS, type TagDimension } from '../../supabase/functions/_shared/vocab';

const KEY = 'recipes.filters';
type Sort = 'recent' | 'cooked' | 'loved' | 'az';

const QUICK: { label: string; on: (f: Filters) => boolean; toggle: (f: Filters) => Filters }[] = [
  { label: 'Everyone ate it', on: (f) => !!f.everyone_liked, toggle: (f) => ({ ...f, everyone_liked: !f.everyone_liked }) },
  { label: 'Kid-approved', on: (f) => !!f.kid_approved, toggle: (f) => ({ ...f, kid_approved: !f.kid_approved }) },
  { label: 'Under 30 min', on: (f) => f.max_total_min === 30, toggle: (f) => ({ ...f, max_total_min: f.max_total_min === 30 ? null : 30 }) },
  { label: 'Gluten-free', on: (f) => !!f.tags?.includes('gluten-free'), toggle: (f) => toggleTag(f, 'gluten-free') },
  { label: 'Low FODMAP', on: (f) => !!f.tags?.includes('low FODMAP'), toggle: (f) => toggleTag(f, 'low FODMAP') },
  { label: 'High protein', on: (f) => f.min_protein_g === 25, toggle: (f) => ({ ...f, min_protein_g: f.min_protein_g === 25 ? null : 25 }) },
  { label: 'Not made in 60+ days', on: (f) => f.not_cooked_in_days === 60, toggle: (f) => ({ ...f, not_cooked_in_days: f.not_cooked_in_days === 60 ? null : 60 }) },
  { label: 'Want to try', on: (f) => !!f.want_to_try, toggle: (f) => ({ ...f, want_to_try: !f.want_to_try }) },
  { label: 'Never cooked', on: (f) => !!f.never_cooked, toggle: (f) => ({ ...f, never_cooked: !f.never_cooked }) },
];

function toggleTag(f: Filters, t: string): Filters {
  const tags = f.tags ?? [];
  return { ...f, tags: tags.includes(t) ? tags.filter((x) => x !== t) : [...tags, t] };
}

export default function Recipes() {
  const { recipes, people, stats, jobs } = useApp();
  const nav = useNavigate();
  const [f, setF] = useState<Filters>(() => { try { return JSON.parse(sessionStorage.getItem(KEY) ?? '{}'); } catch { return {}; } });
  const [sort, setSort] = useState<Sort>('recent');
  const [askMode, setAskMode] = useState(false);
  const [ask, setAsk] = useState('');
  const [asking, setAsking] = useState(false);
  const [sheet, setSheet] = useState(false);
  useEffect(() => { sessionStorage.setItem(KEY, JSON.stringify(f)); }, [f]);

  const waiting = jobs.filter((j) => j.status === 'needs_review').length;
  const active = recipes.filter((r) => r.status === 'active');
  const drafts = recipes.filter((r) => r.status === 'draft').length;

  const results = useMemo(() => {
    const list = applyFilters(active, stats, people, f);
    const fam = familyMembers(people);
    const loved = (id: string) => fam.filter((p) => stats.get(id)?.latest[p.id] === 'liked').length;
    return [...list].sort((a, b) => {
      if (sort === 'az') return a.title.localeCompare(b.title);
      if (sort === 'cooked') return (stats.get(b.id)?.lastCooked ?? '').localeCompare(stats.get(a.id)?.lastCooked ?? '');
      if (sort === 'loved') return loved(b.id) - loved(a.id) || (stats.get(b.id)?.cookCount ?? 0) - (stats.get(a.id)?.cookCount ?? 0);
      return b.created_at.localeCompare(a.created_at);
    });
  }, [active, stats, people, f, sort]);

  async function runAsk(e: React.FormEvent) {
    e.preventDefault();
    if (!ask.trim()) return;
    setAsking(true);
    try {
      const out = await api<Filters>('ask', { query: ask, people: familyMembers(people).map((p) => p.name) });
      setF(cleanFilters(out));
    } catch (err) { alert((err as Error).message); }
    setAsking(false);
  }

  function pick() {
    if (!results.length) return;
    const r = results[Math.floor(Math.random() * results.length)];
    nav(`/r/${r.id}`);
  }

  return (
    <div className="pb-tab">
      <Header title="Recipes" right={
        <Link to="/settings" aria-label="Settings" className="h-10 w-10 grid place-items-center rounded-full active:bg-line">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z" /></svg>
        </Link>
      } />

      <div className="px-4 pt-3 space-y-3">
        {(waiting > 0 || drafts > 0) && (
          <Link to="/inbox" className="card flex items-center justify-between px-4 py-3 bg-olive-light border-olive/20">
            <span className="text-sm font-medium">{waiting || drafts} imported recipe{(waiting || drafts) > 1 ? 's' : ''} waiting for review</span>
            <span className="text-olive text-sm font-semibold">Review →</span>
          </Link>
        )}

        <form onSubmit={askMode ? runAsk : (e) => e.preventDefault()} className="flex gap-2">
          <div className="relative flex-1">
            <input className="field pr-10" placeholder={askMode ? 'gluten-free dinner the kids ate…' : 'Search recipes or ingredients'}
              value={askMode ? ask : f.text ?? ''} onChange={(e) => (askMode ? setAsk(e.target.value) : setF({ ...f, text: e.target.value }))} />
            {asking && <Spinner className="absolute right-3 top-3 text-clay" />}
          </div>
          <button type="button" onClick={() => setAskMode(!askMode)} className={`chip h-11 ${askMode ? 'chip-on' : ''}`}>✨ Ask</button>
        </form>

        <div className="-mx-4 px-4 flex gap-2 overflow-x-auto no-scrollbar pb-1">
          {MEALS.map((m) => (
            <button key={m} onClick={() => setF(toggleTag(f, m))} className={`chip capitalize ${f.tags?.includes(m) ? 'chip-on' : ''}`}>{m}</button>
          ))}
        </div>
        <div className="-mx-4 px-4 flex gap-2 overflow-x-auto pb-1">
          <button onClick={() => setSheet(true)} className="chip">⚙︎ Filters</button>
          {QUICK.map((q) => (
            <button key={q.label} onClick={() => setF(q.toggle(f))} className={`chip ${q.on(f) ? 'chip-on' : ''}`}>{q.label}</button>
          ))}
        </div>

        <div className="flex items-center justify-between text-sm">
          <span className="text-muted">{results.length} recipe{results.length === 1 ? '' : 's'}{!isEmpty(f) && <> · <button className="text-clay font-medium" onClick={() => { setF({}); setAsk(''); }}>Clear</button></>}</span>
          <div className="flex items-center gap-2">
            <select className="bg-transparent text-sm font-medium" value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
              <option value="recent">Newest</option><option value="cooked">Recently cooked</option>
              <option value="loved">Most loved</option><option value="az">A–Z</option>
            </select>
            <button onClick={pick} className="chip">🎲 Pick for me</button>
          </div>
        </div>

        {results.length ? (
          <div className="grid grid-cols-2 gap-3">
            {results.map((r) => <RecipeCard key={r.id} r={r} stats={stats.get(r.id)} people={people} />)}
          </div>
        ) : active.length ? (
          <Empty title="Nothing matches">Try removing a filter.</Empty>
        ) : (
          <Empty title="No recipes yet">Tap <b>+</b> to add one from a link, screenshots, or text.</Empty>
        )}
      </div>

      <FilterSheet open={sheet} onClose={() => setSheet(false)} f={f} setF={setF} />
    </div>
  );
}

function cleanFilters(o: Filters): Filters {
  const out: Filters = {};
  for (const [k, v] of Object.entries(o)) {
    if (v == null || v === false || (Array.isArray(v) && !v.length) || v === '') continue;
    (out as Record<string, unknown>)[k] = v;
  }
  return out;
}

function FilterSheet({ open, onClose, f, setF }: { open: boolean; onClose: () => void; f: Filters; setF: (f: Filters) => void }) {
  const { people } = useApp();
  const fam = familyMembers(people);
  const num = (v: string) => (v ? Number(v) : null);
  return (
    <Sheet open={open} onClose={onClose} title="Filters">
      <div className="space-y-5 pb-4">
        <div>
          <span className="label">Who liked it last time</span>
          <div className="flex flex-wrap gap-2">
            {fam.map((p) => {
              const on = f.liked_by?.includes(p.name);
              return <button key={p.id} className={`chip ${on ? 'chip-on' : ''}`}
                onClick={() => setF({ ...f, liked_by: on ? f.liked_by!.filter((n) => n !== p.name) : [...(f.liked_by ?? []), p.name] })}>{p.name}</button>;
            })}
          </div>
        </div>
        <div className="grid grid-cols-3 gap-3">
          <div><label className="label">Max min</label><input inputMode="numeric" className="field" value={f.max_total_min ?? ''} onChange={(e) => setF({ ...f, max_total_min: num(e.target.value) })} /></div>
          <div><label className="label">Min protein</label><input inputMode="numeric" className="field" value={f.min_protein_g ?? ''} onChange={(e) => setF({ ...f, min_protein_g: num(e.target.value) })} /></div>
          <div><label className="label">Max cal</label><input inputMode="numeric" className="field" value={f.max_calories ?? ''} onChange={(e) => setF({ ...f, max_calories: num(e.target.value) })} /></div>
        </div>
        {(Object.keys(TAG_DIMENSIONS) as TagDimension[]).map((dim) => (
          <div key={dim}>
            <span className="label">{DIMENSION_LABEL[dim]}</span>
            <div className="flex flex-wrap gap-2">
              {TAG_DIMENSIONS[dim].map((t) => (
                <button key={t} className={`chip ${f.tags?.includes(t) ? 'chip-on' : ''}`} onClick={() => setF(toggleTag(f, t))}>{t}</button>
              ))}
            </div>
          </div>
        ))}
        <div className="flex gap-2">
          <button className="btn-secondary flex-1" onClick={() => setF({})}>Clear all</button>
          <button className="btn-primary flex-1" onClick={onClose}>Show recipes</button>
        </div>
      </div>
    </Sheet>
  );
}
