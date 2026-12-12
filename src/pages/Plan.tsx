import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Header, Photo, Sheet, Spinner, Stepper } from '../components/ui';
import { useApp } from '../lib/store';
import { supabase } from '../lib/supabase';
import { addDays, dayLabel, todayISO, weekStart } from '../lib/dates';
import { addToList, createList } from '../lib/listOps';
import { haystack } from '../lib/filters';
import { MEALS, type Meal } from '../../supabase/functions/_shared/vocab';
import type { MealPlanEntry } from '../lib/types';

export default function Plan() {
  const { recipes, grocery } = useApp();
  const nav = useNavigate();
  const [start, setStart] = useState(weekStart(todayISO()));
  const [entries, setEntries] = useState<MealPlanEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState<string | null>(null); // date
  const [editing, setEditing] = useState<MealPlanEntry | null>(null);
  const [making, setMaking] = useState(false);
  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(start, i)), [start]);
  const end = days[6];

  const load = useCallback(async () => {
    setLoading(true);
    const { data } = await supabase.from('meal_plan_entries').select('*').gte('plan_date', start).lte('plan_date', end).order('created_at');
    setEntries((data ?? []) as MealPlanEntry[]);
    setLoading(false);
  }, [start, end]);
  useEffect(() => { load(); }, [load]);

  const byId = useMemo(() => new Map(recipes.map((r) => [r.id, r])), [recipes]);

  async function copyLastWeek() {
    const { data } = await supabase.from('meal_plan_entries').select('*').gte('plan_date', addDays(start, -7)).lte('plan_date', addDays(end, -7));
    const rows = ((data ?? []) as MealPlanEntry[]).map((e) => ({ plan_date: addDays(e.plan_date, 7), meal: e.meal, recipe_id: e.recipe_id, servings: e.servings }));
    if (!rows.length) return alert('Nothing planned last week.');
    await supabase.from('meal_plan_entries').insert(rows);
    load();
  }

  async function makeList() {
    if (!entries.length) return alert('Plan some meals first.');
    setMaking(true);
    try {
      const name = `Week of ${dayLabel(start)}`;
      const id = await createList(name, start, end);
      const planned = entries.map((e) => ({ recipe: byId.get(e.recipe_id)!, servings: Number(e.servings) })).filter((p) => p.recipe);
      await addToList(id, planned, grocery);
      nav(`/lists/${id}`);
    } catch (e) { alert((e as Error).message); }
    setMaking(false);
  }

  return (
    <div className="pb-tab">
      <Header title="Meal plan" sub={
        <div className="flex items-center justify-between px-4 pb-2">
          <button className="chip" onClick={() => setStart(addDays(start, -7))}>‹ Prev</button>
          <button className="text-sm font-medium" onClick={() => setStart(weekStart(todayISO()))}>{dayLabel(start)} – {dayLabel(end)}</button>
          <button className="chip" onClick={() => setStart(addDays(start, 7))}>Next ›</button>
        </div>
      } />
      <div className="px-4 py-3 space-y-3">
        <div className="flex gap-2">
          <button className="btn-primary flex-1" onClick={makeList} disabled={making}>{making ? <Spinner /> : '🛒 Shopping list'}</button>
          <button className="btn-secondary" onClick={copyLastWeek}>Copy last week</button>
        </div>
        {loading ? <div className="py-10 text-center text-clay"><Spinner /></div> : days.map((d) => {
          const list = entries.filter((e) => e.plan_date === d).sort((a, b) => MEALS.indexOf(a.meal) - MEALS.indexOf(b.meal));
          const isToday = d === todayISO();
          return (
            <section key={d} className={`card p-3 ${isToday ? 'border-clay' : ''}`}>
              <div className="flex items-center justify-between mb-1">
                <h3 className={`font-semibold ${isToday ? 'text-clay' : ''}`}>{dayLabel(d)}{isToday ? ' · Today' : ''}</h3>
                <button className="text-sm text-clay font-medium" onClick={() => setAdding(d)}>+ Add</button>
              </div>
              {list.length ? (
                <ul className="divide-y divide-line">
                  {list.map((e) => {
                    const r = byId.get(e.recipe_id);
                    return (
                      <li key={e.id}>
                        <button className="w-full flex items-center gap-3 py-2 text-left" onClick={() => setEditing(e)}>
                          <Photo path={r?.hero_photo_path} className="h-11 w-11 rounded-lg shrink-0" />
                          <div className="flex-1 min-w-0">
                            <div className="text-[11px] uppercase tracking-wide text-muted">{e.meal}</div>
                            <div className="font-medium truncate">{r?.title ?? 'Removed recipe'}</div>
                          </div>
                          <span className="text-xs text-muted">{e.servings} serv</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              ) : <p className="text-sm text-muted py-1">Nothing planned.</p>}
            </section>
          );
        })}
      </div>

      <RecipePicker date={adding} onClose={() => setAdding(null)} onAdded={load} />
      <EntrySheet entry={editing} onClose={() => setEditing(null)} onChanged={load} />
    </div>
  );
}

function RecipePicker({ date, onClose, onAdded }: { date: string | null; onClose: () => void; onAdded: () => void }) {
  const { recipes } = useApp();
  const [q, setQ] = useState('');
  const [meal, setMeal] = useState<Meal>('dinner');
  const [servings, setServings] = useState(4);
  useEffect(() => { if (date) setQ(''); }, [date]);
  const active = recipes.filter((r) => r.status === 'active');
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const list = active.filter((r) => (words.length ? words.every((w) => haystack(r).includes(w)) : r.tags.includes(meal)) ).slice(0, 50);
  const shown = list.length || words.length ? list : active.slice(0, 50);

  async function add(recipeId: string) {
    await supabase.from('meal_plan_entries').insert({ plan_date: date, meal, recipe_id: recipeId, servings });
    onAdded(); onClose();
  }

  return (
    <Sheet open={!!date} onClose={onClose} title={date ? `Add to ${dayLabel(date)}` : ''}>
      <div className="space-y-3 pb-2">
        <div className="flex flex-wrap gap-2">{MEALS.map((m) => <button key={m} className={`chip capitalize ${meal === m ? 'chip-on' : ''}`} onClick={() => setMeal(m)}>{m}</button>)}</div>
        <div className="flex items-center justify-between"><span className="label mb-0">Servings</span><Stepper value={servings} onChange={setServings} /></div>
        <input className="field" placeholder="Search recipes" value={q} onChange={(e) => setQ(e.target.value)} />
        <ul className="divide-y divide-line card">
          {shown.map((r) => (
            <li key={r.id}>
              <button className="w-full flex items-center gap-3 p-2 text-left" onClick={() => add(r.id)}>
                <Photo path={r.hero_photo_path} className="h-11 w-11 rounded-lg shrink-0" />
                <span className="flex-1 font-medium truncate">{r.title}</span>
                <span className="text-clay text-lg px-2">+</span>
              </button>
            </li>
          ))}
          {!shown.length && <li className="p-4 text-sm text-muted">No recipes found.</li>}
        </ul>
      </div>
    </Sheet>
  );
}

function EntrySheet({ entry, onClose, onChanged }: { entry: MealPlanEntry | null; onClose: () => void; onChanged: () => void }) {
  const { recipes } = useApp();
  const [servings, setServings] = useState(4);
  const [date, setDate] = useState('');
  const [meal, setMeal] = useState<Meal>('dinner');
  useEffect(() => { if (entry) { setServings(Number(entry.servings)); setDate(entry.plan_date); setMeal(entry.meal); } }, [entry]);
  const r = entry ? recipes.find((x) => x.id === entry.recipe_id) : undefined;

  async function save() {
    await supabase.from('meal_plan_entries').update({ servings, plan_date: date, meal }).eq('id', entry!.id);
    onChanged(); onClose();
  }
  async function remove() {
    await supabase.from('meal_plan_entries').delete().eq('id', entry!.id);
    onChanged(); onClose();
  }
  return (
    <Sheet open={!!entry} onClose={onClose} title={r?.title ?? 'Planned meal'}>
      <div className="space-y-4 pb-2">
        <div><label className="label">Day</label><input type="date" className="field" value={date} onChange={(e) => setDate(e.target.value)} /></div>
        <div className="flex flex-wrap gap-2">{MEALS.map((m) => <button key={m} className={`chip capitalize ${meal === m ? 'chip-on' : ''}`} onClick={() => setMeal(m)}>{m}</button>)}</div>
        <div className="flex items-center justify-between"><span className="label mb-0">Servings</span><Stepper value={servings} onChange={setServings} /></div>
        <div className="flex gap-2">
          {r && <Link className="btn-secondary flex-1" to={`/r/${r.id}`}>Open recipe</Link>}
          <button className="btn-primary flex-1" onClick={save}>Save</button>
        </div>
        <button className="btn-ghost w-full text-disliked" onClick={remove}>Remove from plan</button>
      </div>
    </Sheet>
  );
}
