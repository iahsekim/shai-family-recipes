import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Sheet, Spinner, Stepper } from './ui';
import { supabase } from '../lib/supabase';
import { useApp } from '../lib/store';
import { addToList, createList } from '../lib/listOps';
import { todayISO } from '../lib/dates';
import { MEALS, type Meal } from '../../supabase/functions/_shared/vocab';
import type { Recipe, ShoppingList } from '../lib/types';

function defaultMeal(r: Recipe): Meal {
  return (MEALS.find((m) => r.tags.includes(m)) ?? 'dinner') as Meal;
}

export function AddToPlanSheet({ open, onClose, recipe, onDone }: { open: boolean; onClose: () => void; recipe: Recipe; onDone?: (msg: string) => void }) {
  const [date, setDate] = useState(todayISO());
  const [meal, setMeal] = useState<Meal>(defaultMeal(recipe));
  const [servings, setServings] = useState<number>(Number(recipe.servings) || 4);
  const [saving, setSaving] = useState(false);
  useEffect(() => { if (open) { setMeal(defaultMeal(recipe)); setServings(Number(recipe.servings) || 4); } }, [open, recipe]);

  async function save() {
    setSaving(true);
    const { error } = await supabase.from('meal_plan_entries').insert({ plan_date: date, meal, recipe_id: recipe.id, servings });
    setSaving(false);
    if (error) return alert(error.message);
    onDone?.('Added to the plan');
    onClose();
  }
  return (
    <Sheet open={open} onClose={onClose} title="Add to plan">
      <div className="space-y-4 pb-2">
        <div><label className="label">Day</label><input type="date" className="field" value={date} onChange={(e) => setDate(e.target.value)} /></div>
        <div>
          <span className="label">Meal</span>
          <div className="flex flex-wrap gap-2">
            {MEALS.map((m) => <button key={m} onClick={() => setMeal(m)} className={`chip capitalize ${meal === m ? 'chip-on' : ''}`}>{m}</button>)}
          </div>
        </div>
        <div className="flex items-center justify-between"><span className="label mb-0">Servings</span><Stepper value={servings} onChange={setServings} /></div>
        <button className="btn-primary w-full" disabled={saving} onClick={save}>{saving ? <Spinner /> : 'Add to plan'}</button>
      </div>
    </Sheet>
  );
}

export function AddToListSheet({ open, onClose, recipe, onDone }: { open: boolean; onClose: () => void; recipe: Recipe; onDone?: (msg: string) => void }) {
  const { grocery } = useApp();
  const nav = useNavigate();
  const [lists, setLists] = useState<ShoppingList[]>([]);
  const [target, setTarget] = useState<string>('new');
  const [servings, setServings] = useState<number>(Number(recipe.servings) || 4);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (!open) return;
    setServings(Number(recipe.servings) || 4);
    supabase.from('shopping_lists').select('*').eq('archived', false).order('created_at', { ascending: false }).then(({ data }: { data: unknown[] | null }) => {
      const l = (data ?? []) as ShoppingList[];
      setLists(l); setTarget(l[0]?.id ?? 'new');
    });
  }, [open, recipe]);

  async function save() {
    setSaving(true);
    try {
      const id = target === 'new' ? await createList(`List ${new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`) : target;
      await addToList(id, [{ recipe, servings }], grocery);
      onDone?.('Added to the list');
      onClose();
      nav(`/lists/${id}`);
    } catch (e) { alert((e as Error).message); }
    setSaving(false);
  }

  return (
    <Sheet open={open} onClose={onClose} title="Add to shopping list">
      <div className="space-y-4 pb-2">
        <div>
          <span className="label">List</span>
          <div className="flex flex-wrap gap-2">
            {lists.map((l) => <button key={l.id} onClick={() => setTarget(l.id)} className={`chip ${target === l.id ? 'chip-on' : ''}`}>{l.name}</button>)}
            <button onClick={() => setTarget('new')} className={`chip ${target === 'new' ? 'chip-on' : ''}`}>+ New list</button>
          </div>
        </div>
        <div className="flex items-center justify-between"><span className="label mb-0">Servings</span><Stepper value={servings} onChange={setServings} /></div>
        <button className="btn-primary w-full" disabled={saving} onClick={save}>{saving ? <Spinner /> : 'Add ingredients'}</button>
      </div>
    </Sheet>
  );
}
