import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useApp } from '../lib/store';
import { api, supabase, uploadImage } from '../lib/supabase';
import { resizeImage } from '../lib/image';
import { Header, Photo, Sheet, Spinner } from '../components/ui';
import { parseIngredientLine, formatAmount } from '../../supabase/functions/_shared/units';
import { DIMENSION_LABEL, TAG_DIMENSIONS, type TagDimension } from '../../supabase/functions/_shared/vocab';
import type { Ingredient, Recipe, Step } from '../lib/types';

interface Row { id?: string; raw_text: string; group_label: string; orig?: Ingredient }

function stepsToText(steps: Step[]): string {
  const out: string[] = [];
  let sec: string | null = null;
  for (const s of steps) {
    if ((s.section ?? null) !== sec) { sec = s.section ?? null; if (sec) out.push(`## ${sec}`); }
    out.push(s.text);
  }
  return out.join('\n\n');
}
function textToSteps(t: string): Step[] {
  const steps: Step[] = [];
  let sec: string | null = null;
  for (const raw of t.split(/\n+/)) {
    const line = raw.trim().replace(/^\d+[.)]\s*/, '');
    if (!line) continue;
    if (line.startsWith('## ')) { sec = line.slice(3).trim() || null; continue; }
    steps.push({ text: line, section: sec });
  }
  return steps;
}

export default function RecipeEditor() {
  const { id } = useParams();
  const nav = useNavigate();
  const { recipes, jobs, reloadRecipe, reloadJobs } = useApp();
  const existing = id ? recipes.find((r) => r.id === id) : undefined;
  const isDraft = existing?.status === 'draft';

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [servings, setServings] = useState('4');
  const [prep, setPrep] = useState(''); const [cook, setCook] = useState(''); const [total, setTotal] = useState('');
  const [sourceUrl, setSourceUrl] = useState(''); const [sourceName, setSourceName] = useState('');
  const [rows, setRows] = useState<Row[]>([{ raw_text: '', group_label: '' }]);
  const [stepsText, setStepsText] = useState('');
  const [notes, setNotes] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [tagNotes, setTagNotes] = useState<Record<string, string>>({});
  const [photoPath, setPhotoPath] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [suggesting, setSuggesting] = useState(false);
  const [fix, setFix] = useState<Ingredient | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (loaded) return;
    if (id && !existing) return;
    if (existing) {
      setTitle(existing.title); setDescription(existing.description ?? ''); setServings(String(existing.servings ?? 4));
      setPrep(existing.prep_min?.toString() ?? ''); setCook(existing.cook_min?.toString() ?? ''); setTotal(existing.total_min?.toString() ?? '');
      setSourceUrl(existing.source_url ?? ''); setSourceName(existing.source_name ?? '');
      const ings = existing.recipe_ingredients ?? [];
      setRows(ings.length ? ings.map((i) => ({ id: i.id, raw_text: i.raw_text, group_label: i.group_label ?? '', orig: i })) : [{ raw_text: '', group_label: '' }]);
      setStepsText(stepsToText(existing.steps ?? [])); setNotes(existing.notes ?? '');
      setTags(existing.tags ?? []); setTagNotes(existing.tag_notes ?? {}); setPhotoPath(existing.hero_photo_path);
    }
    setLoaded(true);
  }, [existing, id, loaded]);

  // keep match info fresh while macros recalc
  const ingById = useMemo(() => new Map((existing?.recipe_ingredients ?? []).map((i) => [i.id, i])), [existing]);
  const busy = existing?.macro_status === 'processing';
  useEffect(() => {
    if (!busy || !id) return;
    const t = setInterval(() => reloadRecipe(id), 4000);
    return () => clearInterval(t);
  }, [busy, id, reloadRecipe]);

  async function onPhoto(file?: File | null) {
    if (!file) return;
    const p = await uploadImage(await resizeImage(file, 1800), 'recipe-photos', 'heroes');
    setPhotoPath(p);
  }

  async function suggest() {
    if (!existing) return alert('Save the recipe first, then suggest tags.');
    setSuggesting(true);
    try {
      const out = await api<{ tags: string[]; tag_notes: { tag: string; note: string }[] }>('suggest-tags', { recipe_id: existing.id });
      setTags([...new Set([...tags, ...out.tags])]);
      const n = { ...tagNotes }; for (const x of out.tag_notes) n[x.tag] = x.note; setTagNotes(n);
    } catch (e) { alert((e as Error).message); }
    setSuggesting(false);
  }

  async function save(activate: boolean) {
    if (!title.trim()) return alert('Add a title');
    setSaving(true);
    try {
      const num = (s: string) => (s.trim() ? Number(s) : null);
      const base: Partial<Recipe> = {
        title: title.trim(), description: description || null, servings: Number(servings) || 4,
        prep_min: num(prep), cook_min: num(cook), total_min: num(total) ?? ((num(prep) ?? 0) + (num(cook) ?? 0) || null),
        source_url: sourceUrl || null, source_name: sourceName || null,
        steps: textToSteps(stepsText), notes: notes || null, tags, tag_notes: tagNotes, hero_photo_path: photoPath,
      };
      if (activate) base.status = 'active';
      let rid = existing?.id;
      if (rid) {
        const { error } = await supabase.from('recipes').update(base).eq('id', rid);
        if (error) throw error;
      } else {
        const { data, error } = await supabase.from('recipes').insert({ ...base, source_type: 'manual', status: 'active' }).select('id').single();
        if (error) throw error;
        rid = data.id;
      }

      // ingredients
      const clean = rows.filter((r) => r.raw_text.trim());
      const keepIds = new Set(clean.map((r) => r.id).filter(Boolean));
      const removed = (existing?.recipe_ingredients ?? []).filter((i) => !keepIds.has(i.id)).map((i) => i.id);
      let changed = removed.length > 0 || Number(servings) !== Number(existing?.servings);
      if (removed.length) await supabase.from('recipe_ingredients').delete().in('id', removed);
      for (const [pos, r] of clean.entries()) {
        const textChanged = !r.orig || r.orig.raw_text !== r.raw_text.trim();
        const row: Record<string, unknown> = { recipe_id: rid, position: pos, group_label: r.group_label.trim() || null, raw_text: r.raw_text.trim() };
        if (textChanged) {
          changed = true;
          const p = parseIngredientLine(r.raw_text);
          Object.assign(row, { quantity: p.quantity, quantity_max: p.quantity_max, unit: p.unit, item: p.item, prep_note: p.prep_note, is_optional: p.is_optional,
            grocery_item_id: null, grams: null, grams_manual: false, match_confidence: null, match_note: null });
        }
        if (r.id) await supabase.from('recipe_ingredients').update(row).eq('id', r.id);
        else await supabase.from('recipe_ingredients').insert(row);
      }

      if (activate && isDraft) {
        const job = jobs.find((j) => j.recipe_id === rid);
        if (job) await supabase.from('import_jobs').update({ status: 'done' }).eq('id', job.id);
        await reloadJobs();
      }
      if (changed || !existing || existing.macro_status === 'pending') await api('recalc-macros', { recipe_id: rid });
      await reloadRecipe(rid!);
      nav(`/r/${rid}`, { replace: true });
    } catch (e) { alert((e as Error).message); }
    setSaving(false);
  }

  async function discard() {
    if (!existing || !confirm('Discard this draft?')) return;
    await supabase.from('recipes').update({ status: 'archived' }).eq('id', existing.id);
    const job = jobs.find((j) => j.recipe_id === existing.id);
    if (job) await supabase.from('import_jobs').update({ status: 'done' }).eq('id', job.id);
    await reloadJobs(); await reloadRecipe(existing.id);
    nav('/inbox', { replace: true });
  }

  const setRow = (i: number, patch: Partial<Row>) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  if (id && !existing) return <div><Header title="Edit" back /><div className="p-8 text-center text-muted">Loading…</div></div>;

  return (
    <div className="pb-tab">
      <Header title={isDraft ? 'Review import' : existing ? 'Edit recipe' : 'New recipe'} back />
      <div className="px-4 py-4 space-y-5">
        {isDraft && existing?.warnings?.length ? (
          <div className="card p-3 bg-meh/10 border-meh/30 text-sm"><b>Check these:</b><ul className="list-disc ml-5">{existing.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul></div>
        ) : null}

        <div className="flex gap-3 items-start">
          <label className="shrink-0 cursor-pointer">
            <Photo path={photoPath} className="h-24 w-24 rounded-xl" />
            <input type="file" accept="image/*" className="hidden" onChange={(e) => onPhoto(e.target.files?.[0])} />
            <span className="block text-xs text-center text-clay mt-1">{photoPath ? 'Change' : 'Add photo'}</span>
          </label>
          <div className="flex-1 space-y-2">
            <input className="field font-serif text-lg font-semibold" placeholder="Recipe title" value={title} onChange={(e) => setTitle(e.target.value)} />
            <textarea className="field min-h-16 text-sm" placeholder="Short description" value={description} onChange={(e) => setDescription(e.target.value)} />
          </div>
        </div>

        <div className="grid grid-cols-4 gap-2">
          <div><label className="label">Serves</label><input inputMode="decimal" className="field" value={servings} onChange={(e) => setServings(e.target.value)} /></div>
          <div><label className="label">Prep</label><input inputMode="numeric" className="field" value={prep} onChange={(e) => setPrep(e.target.value)} /></div>
          <div><label className="label">Cook</label><input inputMode="numeric" className="field" value={cook} onChange={(e) => setCook(e.target.value)} /></div>
          <div><label className="label">Total</label><input inputMode="numeric" className="field" value={total} onChange={(e) => setTotal(e.target.value)} /></div>
        </div>

        <section>
          <div className="flex items-center justify-between mb-2">
            <h3 className="font-serif text-lg font-semibold">Ingredients</h3>
            {busy && <span className="text-xs text-muted flex items-center gap-1"><Spinner className="h-3 w-3" /> matching…</span>}
          </div>
          <div className="space-y-2">
            {rows.map((r, i) => {
              const live = r.id ? ingById.get(r.id) : undefined;
              const low = live && !live.excluded_from_macros && (live.match_confidence ?? 0) < 0.7;
              return (
                <div key={r.id ?? `n${i}`} className={`card p-2 ${low ? 'border-meh bg-meh/5' : ''}`}>
                  <div className="flex gap-2">
                    <input className="field py-2" placeholder="1 cup chopped onion" value={r.raw_text} onChange={(e) => setRow(i, { raw_text: e.target.value })} />
                    <button className="px-2 text-muted" aria-label="Remove" onClick={() => setRows(rows.filter((_, j) => j !== i))}>✕</button>
                  </div>
                  {live && live.raw_text === r.raw_text && (
                    <div className="flex items-center justify-between gap-2 px-1 pt-1.5 text-xs text-muted">
                      <span className="truncate">
                        {live.excluded_from_macros ? `Not counted · ${live.match_note ?? ''}` :
                          `${live.grams != null ? `${Math.round(live.grams)} g` : 'no weight'} · ${live.match_note ?? 'not matched yet'}`}
                      </span>
                      <button className={`shrink-0 font-medium ${low ? 'text-meh' : 'text-clay'}`} onClick={() => setFix(live)}>{low ? 'Fix' : 'Adjust'}</button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          <div className="flex gap-2 mt-2">
            <button className="btn-secondary btn-sm" onClick={() => setRows([...rows, { raw_text: '', group_label: rows[rows.length - 1]?.group_label ?? '' }])}>+ Ingredient</button>
            <BulkPaste onAdd={(lines) => setRows([...rows.filter((r) => r.raw_text.trim()), ...lines.map((l) => ({ raw_text: l, group_label: '' }))])} />
          </div>
        </section>

        <section>
          <h3 className="font-serif text-lg font-semibold mb-1">Steps</h3>
          <p className="text-xs text-muted mb-2">One step per paragraph. Start a line with "## " for a section heading.</p>
          <textarea className="field min-h-48" value={stepsText} onChange={(e) => setStepsText(e.target.value)} />
        </section>

        <section>
          <div className="flex items-center justify-between mb-2">
            <h3 className="font-serif text-lg font-semibold">Tags</h3>
            <button className="text-sm text-clay font-medium" onClick={suggest} disabled={suggesting}>{suggesting ? 'Thinking…' : '✨ Suggest'}</button>
          </div>
          <div className="space-y-3">
            {(Object.keys(TAG_DIMENSIONS) as TagDimension[]).map((dim) => (
              <div key={dim}>
                <div className="text-xs text-muted mb-1">{DIMENSION_LABEL[dim]}</div>
                <div className="flex flex-wrap gap-1.5">
                  {TAG_DIMENSIONS[dim].map((t) => (
                    <button key={t} className={`chip h-7 text-xs ${tags.includes(t) ? 'chip-on' : ''}`}
                      onClick={() => setTags(tags.includes(t) ? tags.filter((x) => x !== t) : [...tags, t])}>{t}</button>
                  ))}
                </div>
              </div>
            ))}
          </div>
          {Object.keys(tagNotes).length > 0 && (
            <div className="mt-3 card p-3 text-sm space-y-1">
              {Object.entries(tagNotes).map(([t, n]) => (
                <div key={t} className="flex gap-2"><span className="flex-1"><b>{t}:</b> {n}</span>
                  <button className="text-muted" onClick={() => { const x = { ...tagNotes }; delete x[t]; setTagNotes(x); }}>✕</button></div>
              ))}
            </div>
          )}
        </section>

        <section className="space-y-2">
          <h3 className="font-serif text-lg font-semibold">Source & notes</h3>
          <input className="field" placeholder="Source link" value={sourceUrl} onChange={(e) => setSourceUrl(e.target.value)} />
          <input className="field" placeholder="Source name (site, cookbook, Grandma)" value={sourceName} onChange={(e) => setSourceName(e.target.value)} />
          <textarea className="field min-h-20" placeholder="Notes" value={notes} onChange={(e) => setNotes(e.target.value)} />
        </section>

        <div className="flex gap-2">
          {isDraft && <button className="btn-secondary" onClick={discard}>Discard</button>}
          <button className="btn-primary flex-1" disabled={saving} onClick={() => save(true)}>{saving ? <Spinner /> : isDraft ? 'Save to recipes' : 'Save'}</button>
        </div>
      </div>

      <FixMatchSheet ing={fix} onClose={() => setFix(null)} onDone={async () => { setFix(null); if (existing) { await api('recalc-macros', { recipe_id: existing.id }); await reloadRecipe(existing.id); } }} />
    </div>
  );
}

function BulkPaste({ onAdd }: { onAdd: (lines: string[]) => void }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  return (
    <>
      <button className="btn-secondary btn-sm" onClick={() => setOpen(true)}>Paste list</button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Paste ingredients">
        <textarea className="field min-h-48" placeholder="One ingredient per line" value={text} onChange={(e) => setText(e.target.value)} />
        <button className="btn-primary w-full mt-3" onClick={() => { onAdd(text.split('\n').map((l) => l.trim()).filter(Boolean)); setText(''); setOpen(false); }}>Add</button>
      </Sheet>
    </>
  );
}

function FixMatchSheet({ ing, onClose, onDone }: { ing: Ingredient | null; onClose: () => void; onDone: () => void }) {
  const { grocery } = useApp();
  const [q, setQ] = useState('');
  const [results, setResults] = useState<{ fdcId: number; description: string; dataType: string }[]>([]);
  const [grams, setGrams] = useState('');
  const [busy, setBusy] = useState(false);
  const g = ing?.grocery_item_id ? grocery.get(ing.grocery_item_id) : undefined;
  useEffect(() => { if (ing) { setQ(g?.name ?? ing.item ?? ''); setResults([]); setGrams(ing.grams ? String(Math.round(ing.grams)) : ''); } }, [ing]); // eslint-disable-line react-hooks/exhaustive-deps

  async function search() {
    setBusy(true);
    try { setResults((await api<{ results: typeof results }>('usda-search', { query: q })).results); } catch (e) { alert((e as Error).message); }
    setBusy(false);
  }
  async function link(fdcId: number) {
    if (!ing) return;
    setBusy(true);
    try {
      let gid = ing.grocery_item_id;
      if (!gid) {
        const name = (ing.item ?? ing.raw_text).toLowerCase();
        const { data } = await supabase.from('grocery_items').upsert({ name }, { onConflict: 'name' }).select('id').single();
        gid = data!.id;
        await supabase.from('recipe_ingredients').update({ grocery_item_id: gid }).eq('id', ing.id);
      }
      await api('usda-link', { grocery_item_id: gid, fdc_id: fdcId });
      onDone();
    } catch (e) { alert((e as Error).message); }
    setBusy(false);
  }
  async function saveGrams(exclude = false) {
    if (!ing) return;
    await supabase.from('recipe_ingredients').update(exclude
      ? { excluded_from_macros: true, grams: null, grams_manual: false }
      : { grams: Number(grams), grams_manual: true, excluded_from_macros: false }).eq('id', ing.id);
    onDone();
  }

  return (
    <Sheet open={!!ing} onClose={onClose} title="Fix ingredient match">
      {ing && (
        <div className="space-y-4 pb-2">
          <div className="text-sm"><b>{ing.raw_text}</b><div className="text-muted">{ing.match_note ?? 'Not matched'}{ing.quantity != null ? ` · ${formatAmount(ing.quantity, ing.unit)}` : ''}</div></div>
          <div>
            <span className="label">Weight for this line (grams)</span>
            <div className="flex gap-2">
              <input inputMode="decimal" className="field" value={grams} onChange={(e) => setGrams(e.target.value)} />
              <button className="btn-secondary" disabled={!grams} onClick={() => saveGrams()}>Set</button>
            </div>
            <button className="text-sm text-muted mt-2 underline" onClick={() => saveGrams(true)}>Don't count this ingredient</button>
          </div>
          <div>
            <span className="label">Pick a different USDA food</span>
            <div className="flex gap-2">
              <input className="field" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && search()} />
              <button className="btn-secondary" onClick={search} disabled={busy}>{busy ? <Spinner /> : 'Search'}</button>
            </div>
            <ul className="mt-2 divide-y divide-line card">
              {results.map((r) => (
                <li key={r.fdcId}><button className="w-full text-left px-3 py-2.5 text-sm" onClick={() => link(r.fdcId)}>{r.description} <span className="text-muted text-xs">· {r.dataType}</span></button></li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </Sheet>
  );
}
