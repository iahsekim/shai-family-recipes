import { useEffect, useState } from 'react';
import { Header } from '../components/ui';
import { useApp } from '../lib/store';
import { supabase } from '../lib/supabase';
import { SECTION_LABEL, STORE_LABEL } from '../../supabase/functions/_shared/vocab';
import type { GroceryItem, Person } from '../lib/types';

export default function Settings() {
  const { people, reload } = useApp();
  const [rows, setRows] = useState<Person[]>([]);
  const [newName, setNewName] = useState('');
  const [items, setItems] = useState<GroceryItem[]>([]);
  const [q, setQ] = useState('');
  useEffect(() => { setRows([...people].sort((a, b) => a.sort_order - b.sort_order)); }, [people]);
  useEffect(() => {
    supabase.from('grocery_items').select('id, name, section, default_store, is_pantry_staple, fdc_id, fdc_description').order('name').then(({ data }: { data: unknown[] | null }) => setItems((data ?? []) as GroceryItem[]));
  }, []);

  async function updatePerson(p: Person, patch: Partial<Person>) {
    await supabase.from('people').update(patch).eq('id', p.id);
    reload();
  }
  async function move(i: number, d: number) {
    const a = rows[i], b = rows[i + d];
    if (!a || !b) return;
    await Promise.all([supabase.from('people').update({ sort_order: b.sort_order }).eq('id', a.id), supabase.from('people').update({ sort_order: a.sort_order }).eq('id', b.id)]);
    reload();
  }
  async function addPerson() {
    if (!newName.trim()) return;
    await supabase.from('people').insert({ name: newName.trim(), sort_order: (rows[rows.length - 1]?.sort_order ?? 0) + 1 });
    setNewName(''); reload();
  }
  async function togglePantry(g: GroceryItem) {
    await supabase.from('grocery_items').update({ is_pantry_staple: !g.is_pantry_staple }).eq('id', g.id);
    setItems(items.map((x) => (x.id === g.id ? { ...x, is_pantry_staple: !x.is_pantry_staple } : x)));
  }
  async function exportAll() {
    const tables = ['recipes', 'recipe_ingredients', 'cook_logs', 'reactions', 'people', 'grocery_items', 'meal_plan_entries', 'shopping_lists', 'shopping_list_items'];
    const out: Record<string, unknown> = { exported_at: new Date().toISOString() };
    for (const t of tables) out[t] = (await supabase.from(t).select('*')).data;
    const blob = new Blob([JSON.stringify(out, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = `shai-recipes-${new Date().toISOString().slice(0, 10)}.json`; a.click();
  }

  const shown = items.filter((g) => !q || g.name.includes(q.toLowerCase())).slice(0, 80);

  return (
    <div className="pb-tab">
      <Header title="Settings" back />
      <div className="px-4 py-4 space-y-8">
        <section>
          <h2 className="font-serif text-lg font-semibold mb-2">Family</h2>
          <ul className="card divide-y divide-line">
            {rows.map((p, i) => (
              <li key={p.id} className="p-3 space-y-2">
                <div className="flex items-center gap-2">
                  <input className="field py-2" defaultValue={p.name} onBlur={(e) => e.target.value !== p.name && updatePerson(p, { name: e.target.value })} />
                  <button className="chip" onClick={() => move(i, -1)} aria-label="Move up">↑</button>
                  <button className="chip" onClick={() => move(i, 1)} aria-label="Move down">↓</button>
                </div>
                <div className="flex gap-4 text-sm">
                  <label className="flex items-center gap-1.5"><input type="checkbox" checked={p.is_adult} onChange={(e) => updatePerson(p, { is_adult: e.target.checked })} /> Adult</label>
                  <label className="flex items-center gap-1.5"><input type="checkbox" checked={p.is_guest} onChange={(e) => updatePerson(p, { is_guest: e.target.checked })} /> Guest slot</label>
                  <label className="flex items-center gap-1.5"><input type="checkbox" checked={p.active} onChange={(e) => updatePerson(p, { active: e.target.checked })} /> Show</label>
                </div>
              </li>
            ))}
          </ul>
          <div className="flex gap-2 mt-2"><input className="field" placeholder="Add a person" value={newName} onChange={(e) => setNewName(e.target.value)} /><button className="btn-secondary" onClick={addPerson}>Add</button></div>
        </section>

        <section>
          <h2 className="font-serif text-lg font-semibold mb-1">Pantry staples & grocery items</h2>
          <p className="text-sm text-muted mb-2">Pantry staples are hidden on shopping lists unless you show them. Change a store or aisle from any shopping list item.</p>
          <input className="field mb-2" placeholder="Search items" value={q} onChange={(e) => setQ(e.target.value)} />
          <ul className="card divide-y divide-line">
            {shown.map((g) => (
              <li key={g.id} className="flex items-center gap-3 px-3 py-2">
                <div className="flex-1 min-w-0"><div className="capitalize truncate">{g.name}</div><div className="text-xs text-muted">{SECTION_LABEL[g.section]} · {STORE_LABEL[g.default_store]}</div></div>
                <label className="flex items-center gap-1.5 text-sm"><input type="checkbox" checked={g.is_pantry_staple} onChange={() => togglePantry(g)} /> Pantry</label>
              </li>
            ))}
          </ul>
        </section>

        <section className="space-y-2">
          <h2 className="font-serif text-lg font-semibold">Data</h2>
          <button className="btn-secondary w-full" onClick={exportAll}>Export everything (JSON)</button>
          <button className="btn-ghost w-full text-disliked" onClick={() => supabase.auth.signOut()}>Sign out</button>
        </section>
      </div>
    </div>
  );
}
