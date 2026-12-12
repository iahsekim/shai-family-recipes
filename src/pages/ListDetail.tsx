import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Header, Sheet } from '../components/ui';
import { supabase } from '../lib/supabase';
import { useApp } from '../lib/store';
import { SECTIONS, SECTION_LABEL, STORES, STORE_LABEL, type Section, type Store } from '../../supabase/functions/_shared/vocab';
import type { ShoppingList, ShoppingListItem } from '../lib/types';

type View = 'store' | 'section';

export default function ListDetail() {
  const { id } = useParams();
  const nav = useNavigate();
  const { reload } = useApp();
  const [list, setList] = useState<ShoppingList | null>(null);
  const [items, setItems] = useState<ShoppingListItem[]>([]);
  const [view, setView] = useState<View>(() => (localStorage.getItem('list.view') as View) ?? 'store');
  const [showPantry, setShowPantry] = useState(false);
  const [store, setStore] = useState<Store | 'all'>('all');
  const [newItem, setNewItem] = useState('');
  const [edit, setEdit] = useState<ShoppingListItem | null>(null);
  const [renaming, setRenaming] = useState(false);

  const load = useCallback(async () => {
    const [{ data: l }, { data: i }] = await Promise.all([
      supabase.from('shopping_lists').select('*').eq('id', id).single(),
      supabase.from('shopping_list_items').select('*').eq('list_id', id),
    ]);
    setList(l as ShoppingList); setItems((i ?? []) as ShoppingListItem[]);
  }, [id]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { localStorage.setItem('list.view', view); }, [view]);

  // live sync between phones
  useEffect(() => {
    const ch = supabase.channel(`list-${id}`)
      // no server-side filter: Supabase can't filter DELETE events, so we filter here
      .on('postgres_changes', { event: '*', schema: 'public', table: 'shopping_list_items' }, (p) => {
        setItems((prev) => {
          if (p.eventType === 'DELETE') return prev.filter((x) => x.id !== (p.old as ShoppingListItem).id);
          const row = p.new as ShoppingListItem;
          if (row.list_id !== id) return prev;
          const i = prev.findIndex((x) => x.id === row.id);
          if (i === -1) return [...prev, row];
          const n = [...prev]; n[i] = row; return n;
        });
      }).subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [id]);

  async function toggle(it: ShoppingListItem) {
    const checked = !it.checked;
    setItems((p) => p.map((x) => (x.id === it.id ? { ...x, checked } : x)));
    await supabase.from('shopping_list_items').update({ checked, checked_at: checked ? new Date().toISOString() : null }).eq('id', it.id);
  }
  async function addManual(e: React.FormEvent) {
    e.preventDefault();
    if (!newItem.trim()) return;
    const { data } = await supabase.from('shopping_list_items').insert({ list_id: id, name: newItem.trim(), is_manual: true }).select('*').single();
    if (data) setItems((p) => (p.some((x) => x.id === data.id) ? p : [...p, data as ShoppingListItem]));
    setNewItem('');
  }
  async function clearChecked() {
    const ids = items.filter((i) => i.checked).map((i) => i.id);
    if (!ids.length) return;
    await supabase.from('shopping_list_items').delete().in('id', ids);
    setItems((p) => p.filter((x) => !x.checked));
  }
  async function archive() {
    await supabase.from('shopping_lists').update({ archived: !list?.archived }).eq('id', id);
    nav('/lists');
  }

  const visible = items.filter((i) => (showPantry || !i.is_pantry_staple) && (store === 'all' || i.store === store || i.store === 'any'));
  const hiddenPantry = items.filter((i) => i.is_pantry_staple && !i.checked).length;

  const grouped = useMemo(() => {
    const groups: { key: string; title: string; sub?: string; items: ShoppingListItem[] }[] = [];
    const bySection = (arr: ShoppingListItem[]) => SECTIONS.map((s) => ({ s, items: arr.filter((i) => i.section === s) })).filter((x) => x.items.length);
    if (view === 'store') {
      for (const st of STORES) {
        const arr = visible.filter((i) => i.store === st);
        for (const { s, items: its } of bySection(arr)) groups.push({ key: `${st}-${s}`, title: STORE_LABEL[st], sub: SECTION_LABEL[s], items: its });
      }
    } else {
      for (const { s, items: its } of bySection(visible)) groups.push({ key: s, title: SECTION_LABEL[s], items: its });
    }
    for (const g of groups) g.items.sort((a, b) => Number(a.checked) - Number(b.checked) || a.name.localeCompare(b.name));
    return groups;
  }, [visible, view]);

  const left = items.filter((i) => !i.checked && (showPantry || !i.is_pantry_staple)).length;

  return (
    <div className="pb-tab">
      <Header title={list?.name ?? 'List'} back="/lists" right={<button className="text-sm text-clay" onClick={() => setRenaming(true)}>Rename</button>} sub={
        <div className="px-4 pb-2 space-y-2">
          <div className="flex gap-2 overflow-x-auto">
            {(['all', ...STORES.filter((s) => s !== 'any')] as (Store | 'all')[]).map((s) => (
              <button key={s} onClick={() => setStore(s)} className={`chip ${store === s ? 'chip-on' : ''}`}>{s === 'all' ? 'All stores' : STORE_LABEL[s]}</button>
            ))}
          </div>
          <div className="flex items-center justify-between text-sm">
            <span className="text-muted">{left} left</span>
            <div className="flex gap-3">
              <button className="text-clay font-medium" onClick={() => setView(view === 'store' ? 'section' : 'store')}>{view === 'store' ? 'By aisle' : 'By store'}</button>
              <button className="text-clay font-medium" onClick={() => setShowPantry(!showPantry)}>{showPantry ? 'Hide pantry' : `Pantry (${hiddenPantry})`}</button>
            </div>
          </div>
        </div>
      } />

      <div className="px-4 py-3 space-y-4">
        <form onSubmit={addManual} className="flex gap-2">
          <input className="field" placeholder="Add an item (paper towels, bananas…)" value={newItem} onChange={(e) => setNewItem(e.target.value)} />
          <button className="btn-secondary">Add</button>
        </form>

        {grouped.map((g) => (
          <section key={g.key}>
            <h3 className="label">{g.title}{g.sub ? <span className="font-normal normal-case tracking-normal"> · {g.sub}</span> : null}</h3>
            <ul className="card divide-y divide-line">
              {g.items.map((it) => (
                <li key={it.id} className="flex items-center gap-3 px-3">
                  <button onClick={() => toggle(it)} aria-label={it.checked ? 'Uncheck' : 'Check'}
                    className={`h-6 w-6 shrink-0 rounded-md border-2 grid place-items-center ${it.checked ? 'bg-olive border-olive text-white' : 'border-line'}`}>
                    {it.checked && <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3"><path d="M5 12l5 5L20 7" /></svg>}
                  </button>
                  <button className="flex-1 text-left py-3 min-w-0" onClick={() => setEdit(it)}>
                    <span className={`block ${it.checked ? 'line-through text-muted' : ''}`}>
                      <span className="capitalize">{it.name}</span>
                      {it.display_qty ? <span className="text-muted"> · {it.display_qty}</span> : null}
                    </span>
                    {it.source_recipes?.length > 0 && !it.checked && (
                      <span className="block text-xs text-muted truncate">{[...new Set(it.source_recipes.map((s) => s.title))].join(', ')}</span>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
        {!grouped.length && <p className="text-center text-muted py-10">This list is empty.</p>}

        <div className="flex gap-2 pt-2">
          <button className="btn-secondary flex-1" onClick={clearChecked}>Clear checked</button>
          <button className="btn-secondary flex-1" onClick={archive}>{list?.archived ? 'Unarchive' : 'Archive list'}</button>
        </div>
      </div>

      <ItemSheet item={edit} onClose={() => setEdit(null)} onSaved={(row) => { setItems((p) => p.map((x) => (x.id === row.id ? row : x))); reload(); }}
        onDeleted={(rid) => setItems((p) => p.filter((x) => x.id !== rid))} />
      <RenameSheet open={renaming} list={list} onClose={() => setRenaming(false)} onSaved={(name) => setList(list ? { ...list, name } : list)} />
    </div>
  );
}

function ItemSheet({ item, onClose, onSaved, onDeleted }: { item: ShoppingListItem | null; onClose: () => void; onSaved: (r: ShoppingListItem) => void; onDeleted: (id: string) => void }) {
  const [section, setSection] = useState<Section>('other');
  const [store, setStore] = useState<Store>('any');
  const [pantry, setPantry] = useState(false);
  const [qty, setQty] = useState('');
  const [remember, setRemember] = useState(true);
  useEffect(() => { if (item) { setSection(item.section); setStore(item.store); setPantry(item.is_pantry_staple); setQty(item.display_qty ?? ''); } }, [item]);
  if (!item) return null;

  async function save() {
    const patch = { section, store, is_pantry_staple: pantry, display_qty: qty || null };
    const { data } = await supabase.from('shopping_list_items').update(patch).eq('id', item!.id).select('*').single();
    if (remember && item!.grocery_item_id) {
      await supabase.from('grocery_items').update({ section, default_store: store, is_pantry_staple: pantry }).eq('id', item!.grocery_item_id);
    }
    if (data) onSaved(data as ShoppingListItem);
    onClose();
  }
  async function del() {
    await supabase.from('shopping_list_items').delete().eq('id', item!.id);
    onDeleted(item!.id); onClose();
  }

  return (
    <Sheet open={!!item} onClose={onClose} title={item.name}>
      <div className="space-y-4 pb-2">
        {item.source_recipes?.length > 0 && (
          <div><span className="label">Needed for</span>
            <ul className="text-sm space-y-0.5">{item.source_recipes.map((s, i) => <li key={i}><b>{s.title}:</b> {s.text}</li>)}</ul>
          </div>
        )}
        <div><label className="label">Amount</label><input className="field" value={qty} onChange={(e) => setQty(e.target.value)} /></div>
        <div><span className="label">Store</span><div className="flex flex-wrap gap-2">{STORES.map((s) => <button key={s} className={`chip ${store === s ? 'chip-on' : ''}`} onClick={() => setStore(s)}>{STORE_LABEL[s]}</button>)}</div></div>
        <div><span className="label">Aisle</span><div className="flex flex-wrap gap-2">{SECTIONS.map((s) => <button key={s} className={`chip ${section === s ? 'chip-on' : ''}`} onClick={() => setSection(s)}>{SECTION_LABEL[s]}</button>)}</div></div>
        <label className="flex items-center gap-2"><input type="checkbox" checked={pantry} onChange={(e) => setPantry(e.target.checked)} /> Pantry staple (hidden by default)</label>
        {item.grocery_item_id && <label className="flex items-center gap-2 text-sm text-muted"><input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} /> Remember for next time</label>}
        <button className="btn-primary w-full" onClick={save}>Save</button>
        <button className="btn-ghost w-full text-disliked" onClick={del}>Remove from list</button>
      </div>
    </Sheet>
  );
}

function RenameSheet({ open, list, onClose, onSaved }: { open: boolean; list: ShoppingList | null; onClose: () => void; onSaved: (n: string) => void }) {
  const [name, setName] = useState('');
  useEffect(() => { if (open) setName(list?.name ?? ''); }, [open, list]);
  return (
    <Sheet open={open} onClose={onClose} title="Rename list">
      <input className="field" value={name} onChange={(e) => setName(e.target.value)} />
      <button className="btn-primary w-full mt-3" onClick={async () => { await supabase.from('shopping_lists').update({ name }).eq('id', list!.id); onSaved(name); onClose(); }}>Save</button>
    </Sheet>
  );
}
