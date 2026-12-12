import { useEffect, useState } from 'react';
import { Sheet, Spinner } from './ui';
import { useApp } from '../lib/store';
import { supabase, uploadImage } from '../lib/supabase';
import { resizeImage } from '../lib/image';
import { todayISO } from '../lib/dates';
import { RATING_CYCLE, RATING_EMOJI, RATING_LABEL } from '../lib/stats';
import type { CookLog, Rating, Recipe } from '../lib/types';

const RATING_STYLE: Record<Rating, string> = {
  liked: 'bg-liked text-white border-liked', meh: 'bg-meh text-white border-meh',
  disliked: 'bg-disliked text-white border-disliked', absent: 'bg-paper text-muted border-line',
};

export default function CookLogSheet({ open, onClose, recipe, existing }: { open: boolean; onClose: () => void; recipe: Recipe; existing?: CookLog | null }) {
  const { people, reloadRecipe } = useApp();
  const active = people.filter((p) => p.active).sort((a, b) => a.sort_order - b.sort_order);
  const [date, setDate] = useState(todayISO());
  const [servings, setServings] = useState<string>('');
  const [note, setNote] = useState('');
  const [tweaks, setTweaks] = useState('');
  const [ratings, setRatings] = useState<Record<string, Rating>>({});
  const [photo, setPhoto] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setDate(existing?.cooked_on ?? todayISO());
    setServings(existing?.servings_made ? String(existing.servings_made) : String(recipe.servings ?? ''));
    setNote(existing?.note ?? ''); setTweaks(existing?.tweaks ?? ''); setPhoto(null);
    const r: Record<string, Rating> = {};
    for (const p of active) r[p.id] = p.is_guest ? 'absent' : 'liked';
    for (const x of existing?.reactions ?? []) r[x.person_id] = x.rating;
    setRatings(r);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, existing?.id]);

  const setGroup = (filter: (adult: boolean) => boolean, rating: Rating) =>
    setRatings((r) => { const n = { ...r }; for (const p of active) if (!p.is_guest && filter(p.is_adult)) n[p.id] = rating; return n; });

  async function save() {
    setSaving(true);
    try {
      let photo_path = existing?.photo_path ?? null;
      if (photo) photo_path = await uploadImage(await resizeImage(photo, 1800), 'recipe-photos', 'cooks');
      const row = { recipe_id: recipe.id, cooked_on: date, servings_made: servings ? Number(servings) : null, note: note || null, tweaks: tweaks || null, photo_path };
      let id = existing?.id;
      if (id) await supabase.from('cook_logs').update(row).eq('id', id);
      else { const { data, error } = await supabase.from('cook_logs').insert(row).select('id').single(); if (error) throw error; id = data.id; }
      await supabase.from('reactions').delete().eq('cook_log_id', id!);
      const rx = Object.entries(ratings).map(([person_id, rating]) => ({ cook_log_id: id!, person_id, rating }));
      if (rx.length) await supabase.from('reactions').insert(rx);
      // first cook photo becomes the recipe photo
      if (photo_path && !recipe.hero_photo_path) await supabase.from('recipes').update({ hero_photo_path: photo_path }).eq('id', recipe.id);
      if (recipe.want_to_try) await supabase.from('recipes').update({ want_to_try: false }).eq('id', recipe.id);
      await reloadRecipe(recipe.id);
      onClose();
    } catch (e) {
      alert((e as Error).message);
    } finally { setSaving(false); }
  }

  return (
    <Sheet open={open} onClose={onClose} title={existing ? 'Edit cook' : 'We cooked it'}>
      <div className="space-y-5 pb-2">
        <div className="grid grid-cols-2 gap-3">
          <div><label className="label">Date</label><input type="date" className="field" value={date} onChange={(e) => setDate(e.target.value)} /></div>
          <div><label className="label">Servings made</label><input inputMode="decimal" className="field" value={servings} onChange={(e) => setServings(e.target.value)} /></div>
        </div>

        <div>
          <div className="flex items-center justify-between mb-2">
            <span className="label mb-0">Who liked it?</span>
            
          </div>
          <div className="flex flex-wrap gap-2 mb-3">
            <button className="chip" onClick={() => setGroup(() => true, 'liked')}>Everyone 👍</button>
            <button className="chip" onClick={() => setGroup((a) => a, 'liked')}>Adults 👍</button>
            <button className="chip" onClick={() => setGroup((a) => !a, 'liked')}>Kids 👍</button>
            <button className="chip" onClick={() => setGroup((a) => !a, 'disliked')}>Kids 👎</button>
          </div>
          <div className="space-y-2">
            {active.map((p) => {
              const r = ratings[p.id] ?? 'liked';
              return (
                <div key={p.id} className="flex items-center justify-between gap-3">
                  <span className="font-medium">{p.name}</span>
                  <div className="flex gap-1.5">
                    {RATING_CYCLE.map((opt) => (
                      <button key={opt} aria-label={RATING_LABEL[opt]} onClick={() => setRatings((x) => ({ ...x, [p.id]: opt }))}
                        className={`h-10 min-w-10 px-2 rounded-full border text-lg ${r === opt ? RATING_STYLE[opt] : 'bg-paper border-line opacity-60'}`}>
                        {opt === 'absent' ? <span className="text-xs font-medium">Away</span> : RATING_EMOJI[opt]}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div><label className="label">Notes</label><textarea className="field min-h-20" placeholder="Adults loved it. Eli asked for seconds." value={note} onChange={(e) => setNote(e.target.value)} /></div>
        <div><label className="label">Tweaks for next time</label><textarea className="field min-h-16" placeholder="Double the lemon, less salt" value={tweaks} onChange={(e) => setTweaks(e.target.value)} /></div>
        <div>
          <label className="label">Photo</label>
          <input type="file" accept="image/*" onChange={(e) => setPhoto(e.target.files?.[0] ?? null)} className="text-sm" />
        </div>
        <button className="btn-primary w-full" disabled={saving} onClick={save}>{saving ? <Spinner /> : 'Save'}</button>
      </div>
    </Sheet>
  );
}
