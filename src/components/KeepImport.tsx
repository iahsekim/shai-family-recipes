import { useMemo, useState } from 'react';
import { Spinner } from './ui';
import { uploadImage } from '../lib/supabase';
import { resizeImage } from '../lib/image';
import { createJobs } from '../lib/imports';
import { isLinkOnly, readKeepExport, type KeepNote } from '../lib/keep';
import type { ImportJob } from '../lib/types';

export default function KeepImport({ onDone }: { onDone: () => void }) {
  const [notes, setNotes] = useState<KeepNote[] | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [label, setLabel] = useState<string>('all');
  const [q, setQ] = useState('');
  const [onlyLikely, setOnlyLikely] = useState(false);
  const [status, setStatus] = useState<string | null>(null);

  async function open(file?: File | null) {
    if (!file) return;
    setStatus('Opening export…');
    try {
      const n = await readKeepExport(file, setStatus);
      setNotes(n);
      setPicked(new Set(n.filter((x) => x.looksLikeRecipe).map((x) => x.id)));

    } catch (e) { alert((e as Error).message); }
    setStatus(null);
  }

  const labels = useMemo(() => [...new Set((notes ?? []).flatMap((n) => n.labels))].sort(), [notes]);
  const shown = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    return (notes ?? []).filter((n) =>
      (label === 'all' || (label === 'none' ? !n.labels.length : n.labels.includes(label))) &&
      (!onlyLikely || n.looksLikeRecipe) &&
      words.every((w) => `${n.title} ${n.text}`.toLowerCase().includes(w)));
  }, [notes, label, q, onlyLikely]);

  const toggle = (id: string) => setPicked((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const allShownPicked = shown.length > 0 && shown.every((n) => picked.has(n.id));
  const hiddenPicked = picked.size - shown.filter((n) => picked.has(n.id)).length;

  async function importPicked() {
    const chosen = (notes ?? []).filter((n) => picked.has(n.id));
    if (!chosen.length) return;
    const batch_id = crypto.randomUUID();
    try {
      const rows: Partial<ImportJob>[] = [];
      for (const [i, n] of chosen.entries()) {
        setStatus(`Preparing ${i + 1} of ${chosen.length}…`);
        if (isLinkOnly(n)) {
          rows.push({ batch_id, input_type: 'url', input_url: n.urls[0] });
        } else if (n.text.length >= 20) {
          // The note's photo is usually the finished dish: store it now, the Inbox sets it as the recipe photo.
          const photo = n.images[0] ? [await uploadImage(await resizeImage(n.images[0].blob, 1800), 'recipe-photos', 'keep')] : [];
          const hint = n.labels.length ? `\n\n(Google Keep labels: ${n.labels.join(', ')})` : '';
          rows.push({ batch_id, input_type: 'text', input_text: `${n.title}\n\n${n.text}${hint}`, input_paths: photo });
        } else if (n.images.length) {
          const paths: string[] = [];
          for (const img of n.images) paths.push(await uploadImage(await resizeImage(img.blob, 2000), 'import-uploads', batch_id));
          rows.push({ batch_id, input_type: 'image', input_paths: paths });
        }
      }
      for (let i = 0; i < rows.length; i += 100) await createJobs(rows.slice(i, i + 100));
      onDone();
    } catch (e) { alert((e as Error).message); }
    setStatus(null);
  }

  if (!notes) {
    return (
      <div className="space-y-4">
        <div className="card p-4 text-sm space-y-2">
          <p className="font-semibold">Get your Keep export</p>
          <ol className="list-decimal ml-5 space-y-1 text-muted">
            <li>Go to <span className="text-ink">takeout.google.com</span></li>
            <li>Tap <b>Deselect all</b>, then tick only <b>Keep</b></li>
            <li>Create the export. Google emails you a .zip file.</li>
            <li>Choose that .zip below. Nothing is uploaded until you pick notes.</li>
          </ol>
        </div>
        <label className="btn-primary w-full cursor-pointer">
          {status ? <><Spinner /> {status}</> : 'Choose Keep export (.zip)'}
          <input type="file" accept=".zip,application/zip" className="hidden" disabled={!!status} onChange={(e) => { open(e.target.files?.[0]); e.target.value = ''; }} />
        </label>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted">{notes.length} notes found. Recipe-looking notes are ticked for you. Notes that are just a link will be read from the website.</p>
      <input className="field" placeholder="Search notes" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="-mx-4 px-4 flex gap-2 overflow-x-auto pb-1">
        <button className={`chip ${label === 'all' ? 'chip-on' : ''}`} onClick={() => setLabel('all')}>All labels</button>
        {labels.map((l) => <button key={l} className={`chip ${label === l ? 'chip-on' : ''}`} onClick={() => setLabel(l)}>{l}</button>)}
        <button className={`chip ${label === 'none' ? 'chip-on' : ''}`} onClick={() => setLabel('none')}>No label</button>
      </div>
      <div className="flex items-center justify-between text-sm">
        <label className="flex items-center gap-2"><input type="checkbox" checked={onlyLikely} onChange={(e) => setOnlyLikely(e.target.checked)} /> Only recipe-looking</label>
        <button className="text-clay font-medium" onClick={() => setPicked((s) => {
          const n = new Set(s); for (const x of shown) { if (allShownPicked) n.delete(x.id); else n.add(x.id); } return n;
        })}>{allShownPicked ? 'Untick shown' : 'Tick all shown'}</button>
      </div>

      <ul className="card divide-y divide-line">
        {shown.slice(0, 300).map((n) => (
          <li key={n.id}>
            <label className="flex gap-3 p-3 cursor-pointer">
              <input type="checkbox" className="mt-1 h-5 w-5 shrink-0" checked={picked.has(n.id)} onChange={() => toggle(n.id)} />
              <div className="min-w-0 flex-1">
                <div className="font-medium truncate">{n.title}</div>
                <div className="text-xs text-muted line-clamp-2">{isLinkOnly(n) ? `🔗 ${n.urls[0]}` : n.text || (n.images.length ? `📷 ${n.images.length} photo${n.images.length > 1 ? 's' : ''}` : '')}</div>
                {n.labels.length > 0 && <div className="text-[11px] text-olive mt-0.5">{n.labels.join(' · ')}</div>}
              </div>
            </label>
          </li>
        ))}
        {!shown.length && <li className="p-4 text-sm text-muted">No notes match.</li>}
      </ul>
      {shown.length > 300 && <p className="text-xs text-muted">Showing the first 300. Search or pick a label to narrow it down.</p>}
      {hiddenPicked > 0 && <p className="text-xs text-muted">{hiddenPicked} more ticked note{hiddenPicked > 1 ? 's are' : ' is'} hidden by the current filter and will be imported too. Tap <b>All labels</b> to see {hiddenPicked > 1 ? 'them' : 'it'}.</p>}

      <div className="sticky bottom-[calc(5rem+env(safe-area-inset-bottom))] flex gap-2">
        <button className="btn-secondary" onClick={() => { setNotes(null); setPicked(new Set()); }}>Start over</button>
        <button className="btn-primary flex-1 shadow-lg" disabled={!picked.size || !!status} onClick={importPicked}>
          {status ? <><Spinner /> {status}</> : `Import ${picked.size} note${picked.size === 1 ? '' : 's'}`}
        </button>
      </div>
    </div>
  );
}
