import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useApp } from '../lib/store';
import { api, supabase } from '../lib/supabase';
import { Empty, Header, Photo, Sheet, Spinner, Stepper, useToast } from '../components/ui';
import { FamilyDots, MacroGrid, scaleMacros } from '../components/RecipeBits';
import CookLogSheet from '../components/CookLogSheet';
import { AddToListSheet, AddToPlanSheet } from '../components/PlanSheets';
import { formatAmount } from '../../supabase/functions/_shared/units';
import { shortDate } from '../lib/dates';
import { RATING_EMOJI } from '../lib/stats';
import type { CookLog, Ingredient } from '../lib/types';

export default function RecipeDetail() {
  const { id } = useParams();
  const nav = useNavigate();
  const { recipes, people, logs, stats, reloadRecipe } = useApp();
  const r = recipes.find((x) => x.id === id);
  const [servings, setServings] = useState<number>(Number(r?.servings) || 4);
  const [perServing, setPerServing] = useState(true);
  const [logOpen, setLogOpen] = useState(false);
  const [editLog, setEditLog] = useState<CookLog | null>(null);
  const [planOpen, setPlanOpen] = useState(false);
  const [listOpen, setListOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const { toast, toastNode } = useToast();

  useEffect(() => { if (r) setServings(Number(r.servings) || 4); }, [r?.id, r?.servings]); // eslint-disable-line react-hooks/exhaustive-deps

  // poll while macros are calculating
  const busy = r?.macro_status === 'processing';
  useEffect(() => {
    if (!busy || !id) return;
    const t = setInterval(() => reloadRecipe(id), 4000);
    return () => clearInterval(t);
  }, [busy, id, reloadRecipe]);

  const history = useMemo(() => logs.filter((l) => l.recipe_id === id).sort((a, b) => b.cooked_on.localeCompare(a.cooked_on)), [logs, id]);

  if (!r) return <div><Header title="Recipe" back="/" /><Empty title="Recipe not found" /></div>;

  const factor = servings / (Number(r.servings) || 1);
  const groups = groupIngredients(r.recipe_ingredients ?? []);
  const s = stats.get(r.id);

  async function recalc() {
    await api('recalc-macros', { recipe_id: r!.id });
    await reloadRecipe(r!.id);
  }
  async function toggleWant() {
    await supabase.from('recipes').update({ want_to_try: !r!.want_to_try }).eq('id', r!.id);
    await reloadRecipe(r!.id);
  }
  async function archive() {
    if (!confirm('Archive this recipe? It will be hidden but not deleted.')) return;
    await supabase.from('recipes').update({ status: 'archived' }).eq('id', r!.id);
    await reloadRecipe(r!.id);
    nav('/');
  }
  async function ourVersion() {
    const { id: _id, created_at: _c, updated_at: _u, recipe_ingredients, ...rest } = r!;
    const { data, error } = await supabase.from('recipes').insert({ ...rest, title: `${r!.title} (our version)`, parent_recipe_id: r!.id, status: 'active' }).select('id').single();
    if (error) return alert(error.message);
    const rows = (recipe_ingredients ?? []).map(({ id: _i, recipe_id: _r, ...ing }) => ({ ...ing, recipe_id: data.id }));
    if (rows.length) await supabase.from('recipe_ingredients').insert(rows);
    await reloadRecipe(data.id);
    nav(`/r/${data.id}/edit`);
  }

  return (
    <div className="pb-tab">
      <Header title={r.title} back right={
        <button className="h-10 w-10 grid place-items-center rounded-full active:bg-line" onClick={() => setMoreOpen(true)} aria-label="More">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="19" cy="12" r="1.8" /></svg>
        </button>
      } />

      <Photo path={r.hero_photo_path} className="w-full aspect-[4/3] max-h-[50vh]" alt={r.title} />

      <div className="px-4 py-4 space-y-5">
        {r.status === 'draft' && (
          <Link to={`/r/${r.id}/edit`} className="card block px-4 py-3 bg-clay-light border-clay/20 text-sm"><b>Draft.</b> Review and save to add it to your recipes →</Link>
        )}
        <div>
          <h2 className="font-serif text-2xl font-semibold leading-tight">{r.title}</h2>
          {r.description && <p className="text-muted mt-1">{r.description}</p>}
          <div className="text-sm text-muted mt-2 flex flex-wrap gap-x-3">
            {r.total_min ? <span>⏱ {r.total_min} min</span> : null}
            {r.prep_min ? <span>Prep {r.prep_min}</span> : null}
            {r.cook_min ? <span>Cook {r.cook_min}</span> : null}
            {r.source_url ? <a href={r.source_url} target="_blank" rel="noreferrer" className="text-clay underline">{r.source_name ?? 'Source'}</a> : r.source_name ? <span>{r.source_name}</span> : null}
          </div>
          {r.tags.length > 0 && <div className="flex flex-wrap gap-1.5 mt-3">{r.tags.map((t) => <span key={t} className="chip h-7 text-xs">{t}</span>)}</div>}
          {Object.keys(r.tag_notes ?? {}).length > 0 && (
            <details className="mt-3 text-sm">
              <summary className="text-muted cursor-pointer">Diet notes</summary>
              <ul className="mt-2 space-y-1">{Object.entries(r.tag_notes).map(([t, n]) => <li key={t}><b>{t}:</b> {n}</li>)}</ul>
            </details>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button className="btn-primary col-span-2" onClick={() => { setEditLog(null); setLogOpen(true); }}>🍽 We cooked it</button>
          <button className="btn-secondary" onClick={() => setPlanOpen(true)}>Add to plan</button>
          <button className="btn-secondary" onClick={() => setListOpen(true)}>Add to list</button>
          <Link className="btn-secondary col-span-2" to={`/r/${r.id}/cook`}>Cook mode</Link>
        </div>

        {s?.cookCount ? (
          <div className="card p-4">
            <div className="flex items-center justify-between mb-2">
              <span className="font-semibold">Last time</span>
              <span className="text-sm text-muted">{shortDate(s.lastCooked!)} · cooked {s.cookCount}×</span>
            </div>
            <FamilyDots stats={s} people={people} size="lg" />
          </div>
        ) : null}

        <section className="card p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-serif text-lg font-semibold">Macros</h3>
            <div className="flex rounded-full border border-line text-sm overflow-hidden">
              <button className={`px-3 h-8 ${perServing ? 'bg-ink text-cream' : ''}`} onClick={() => setPerServing(true)}>Per serving</button>
              <button className={`px-3 h-8 ${!perServing ? 'bg-ink text-cream' : ''}`} onClick={() => setPerServing(false)}>Total</button>
            </div>
          </div>
          {busy ? <div className="flex items-center gap-2 text-sm text-muted"><Spinner className="text-clay" /> Calculating from USDA data…</div> : (
            <MacroGrid m={perServing ? r.macros_per_serving : scaleMacros(r.macros_total, factor)}
              label={perServing ? `Per serving (recipe makes ${r.servings})` : `Whole recipe at ${servings} servings`} />
          )}
          {r.macro_status === 'needs_review' && r.macro_notes && <p className="text-sm text-meh">⚠︎ {r.macro_notes}. <Link className="underline" to={`/r/${r.id}/edit`}>Fix in edit</Link></p>}
          {r.macro_status === 'failed' && <p className="text-sm text-disliked">Macro calculation failed: {r.macro_notes}</p>}
          {!busy && <button className="text-sm text-clay font-medium" onClick={recalc}>Recalculate</button>}
        </section>

        <section>
          <div className="flex items-center justify-between mb-2">
            <h3 className="font-serif text-lg font-semibold">Ingredients</h3>
            <div className="flex items-center gap-2 text-sm"><span className="text-muted">Servings</span><Stepper value={servings} onChange={setServings} /></div>
          </div>
          {groups.map(([label, items]) => (
            <div key={label ?? '_'} className="mb-3">
              {label && <div className="text-sm font-semibold text-muted mb-1">{label}</div>}
              <ul className="divide-y divide-line card">
                {items.map((i) => (
                  <li key={i.id} className="px-4 py-2.5 flex gap-3">
                    <span className="font-medium tabular-nums min-w-16 text-clay">{amount(i, factor)}</span>
                    <span>{i.item ?? i.raw_text}{i.prep_note ? <span className="text-muted">, {i.prep_note}</span> : null}{i.is_optional ? <span className="text-muted"> (optional)</span> : null}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>

        <section>
          <h3 className="font-serif text-lg font-semibold mb-2">Steps</h3>
          <ol className="space-y-3">
            {r.steps.map((st, i) => (
              <li key={i}>
                {st.section && (i === 0 || r.steps[i - 1].section !== st.section) && <div className="text-sm font-semibold text-muted mb-1">{st.section}</div>}
                <div className="flex gap-3"><span className="font-serif text-clay font-semibold w-5 shrink-0">{i + 1}</span><p>{st.text}</p></div>
              </li>
            ))}
          </ol>
        </section>

        {r.notes && <section><h3 className="font-serif text-lg font-semibold mb-1">Notes</h3><p className="whitespace-pre-wrap">{r.notes}</p></section>}

        <section>
          <h3 className="font-serif text-lg font-semibold mb-2">Cook history</h3>
          {history.length ? (
            <ul className="space-y-3">
              {history.map((l) => (
                <li key={l.id} className="card p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="font-semibold">Cooked {shortDate(l.cooked_on)}</div>
                    <button className="text-sm text-clay" onClick={() => { setEditLog(l); setLogOpen(true); }}>Edit</button>
                  </div>
                  <div className="flex flex-wrap gap-x-3 gap-y-1 text-sm mt-1">
                    {(l.reactions ?? []).filter((x) => x.rating !== 'absent').map((x) => {
                      const p = people.find((pp) => pp.id === x.person_id);
                      return p ? <span key={x.person_id}>{RATING_EMOJI[x.rating]} {p.name}</span> : null;
                    })}
                  </div>
                  {l.note && <p className="mt-2 text-sm">{l.note}</p>}
                  {l.tweaks && <p className="mt-1 text-sm text-muted">Next time: {l.tweaks}</p>}
                  {l.photo_path && <Photo path={l.photo_path} className="mt-3 w-full aspect-video rounded-xl" />}
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-muted">Not cooked yet.</p>}
        </section>
      </div>

      <CookLogSheet open={logOpen} onClose={() => setLogOpen(false)} recipe={r} existing={editLog} />
      <AddToPlanSheet open={planOpen} onClose={() => setPlanOpen(false)} recipe={r} onDone={toast} />
      <AddToListSheet open={listOpen} onClose={() => setListOpen(false)} recipe={r} onDone={toast} />
      <Sheet open={moreOpen} onClose={() => setMoreOpen(false)} title="More">
        <div className="flex flex-col gap-2 pb-2">
          <Link className="btn-secondary" to={`/r/${r.id}/edit`}>Edit recipe</Link>
          <button className="btn-secondary" onClick={() => { setMoreOpen(false); toggleWant(); }}>{r.want_to_try ? 'Remove from Want to try' : 'Mark as Want to try'}</button>
          <button className="btn-secondary" onClick={ourVersion}>Make "our version"</button>
          <button className="btn-ghost text-disliked" onClick={archive}>Archive</button>
        </div>
      </Sheet>
      {toastNode}
    </div>
  );
}

function amount(i: Ingredient, f: number) {
  if (i.quantity == null) return '';
  const lo = formatAmount(i.quantity * f, i.unit);
  if (i.quantity_max != null) return `${formatAmount(i.quantity * f, null)}–${formatAmount(i.quantity_max * f, i.unit)}`;
  return lo;
}

function groupIngredients(ings: Ingredient[]): [string | null, Ingredient[]][] {
  const out: [string | null, Ingredient[]][] = [];
  for (const i of ings) {
    const last = out[out.length - 1];
    if (last && last[0] === (i.group_label ?? null)) last[1].push(i);
    else out.push([i.group_label ?? null, [i]]);
  }
  return out;
}
