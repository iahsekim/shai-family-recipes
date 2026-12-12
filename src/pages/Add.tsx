import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Header, Spinner } from '../components/ui';
import { api, uploadImage } from '../lib/supabase';
import { resizeImage, thumbnailBase64 } from '../lib/image';
import { createJobs } from '../lib/imports';
import { useApp } from '../lib/store';
import KeepImport from '../components/KeepImport';

type Tab = 'link' | 'text' | 'shots' | 'keep';

export default function Add() {
  const [params] = useSearchParams();
  const [tab, setTab] = useState<Tab>((params.get('tab') as Tab) ?? 'link');
  const { reloadJobs } = useApp();
  const nav = useNavigate();

  async function done() { await reloadJobs(); nav('/inbox'); }

  return (
    <div className="pb-tab">
      <Header title="Add recipes" right={<Link to="/inbox" className="text-sm text-clay font-medium">Inbox</Link>} />
      <div className="px-4 pt-4 space-y-4">
        <div className="grid grid-cols-4 gap-1 rounded-full bg-line p-1 text-sm font-medium">
          {([['link', 'Link'], ['text', 'Text'], ['shots', 'Photos'], ['keep', 'Keep']] as [Tab, string][]).map(([k, l]) => (
            <button key={k} onClick={() => setTab(k)} className={`h-9 rounded-full ${tab === k ? 'bg-paper shadow-sm' : 'text-muted'}`}>{l}</button>
          ))}
        </div>
        {tab === 'link' && <LinkTab onDone={done} />}
        {tab === 'text' && <TextTab onDone={done} initial={params.get('text') ?? ''} />}
        {tab === 'shots' && <ShotsTab onDone={done} />}
        {tab === 'keep' && <KeepImport onDone={done} />}
        <Link to="/new" className="btn-ghost w-full text-muted">Or type a recipe in by hand →</Link>
      </div>
    </div>
  );
}

function LinkTab({ onDone }: { onDone: () => void }) {
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  async function go() {
    const u = url.trim();
    if (!/^https?:\/\//i.test(u)) return alert('Paste a full link starting with https://');
    setBusy(true);
    try { await createJobs([{ input_type: 'url', input_url: u }]); onDone(); } catch (e) { alert((e as Error).message); }
    setBusy(false);
  }
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted">Paste a recipe link. If the site blocks us, you'll be asked to paste the text instead.</p>
      <input className="field" type="url" inputMode="url" placeholder="https://…" value={url} onChange={(e) => setUrl(e.target.value)} />
      <button className="btn-primary w-full" onClick={go} disabled={busy || !url}>{busy ? <Spinner /> : 'Import'}</button>
    </div>
  );
}

function TextTab({ onDone, initial }: { onDone: () => void; initial: string }) {
  const [text, setText] = useState(initial);
  const [busy, setBusy] = useState(false);
  async function go() {
    setBusy(true);
    try { await createJobs([{ input_type: 'text', input_text: text }]); onDone(); } catch (e) { alert((e as Error).message); }
    setBusy(false);
  }
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted">Paste a recipe from anywhere: notes, a text from family, a website. Messy is fine.</p>
      <textarea className="field min-h-64" placeholder="Paste the recipe here" value={text} onChange={(e) => setText(e.target.value)} />
      <button className="btn-primary w-full" onClick={go} disabled={busy || text.trim().length < 20}>{busy ? <Spinner /> : 'Import'}</button>
    </div>
  );
}

interface Shot { file: File; url: string; startsNew: boolean }

function ShotsTab({ onDone }: { onDone: () => void }) {
  const [shots, setShots] = useState<Shot[]>([]);
  const [grouping, setGrouping] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);

  useEffect(() => () => shots.forEach((s) => URL.revokeObjectURL(s.url)), []); // eslint-disable-line react-hooks/exhaustive-deps

  function addFiles(files: FileList | null) {
    if (!files) return;
    const next = [...files].map((file, i) => ({ file, url: URL.createObjectURL(file), startsNew: shots.length === 0 && i === 0 ? true : false }));
    setShots([...shots, ...next]);
  }

  const groups: Shot[][] = [];
  for (const s of shots) { if (s.startsNew || !groups.length) groups.push([s]); else groups[groups.length - 1].push(s); }

  async function autoGroup() {
    if (shots.length < 2) return;
    setGrouping(true);
    try {
      const out: number[][] = [];
      for (let i = 0; i < shots.length; i += 20) { // keep each call small
        const images = await Promise.all(shots.slice(i, i + 20).map((s) => thumbnailBase64(s.file)));
        const { groups: g } = await api<{ groups: number[][] }>('group-screenshots', { images });
        out.push(...g.map((grp) => grp.map((x) => x + i)));
      }
      const starts = new Set(out.map((g) => Math.min(...g)));
      setShots(shots.map((s, i) => ({ ...s, startsNew: i === 0 || starts.has(i) })));
    } catch (e) { alert(`Auto-group failed: ${(e as Error).message}`); }
    setGrouping(false);
  }

  async function go() {
    const batch_id = crypto.randomUUID();
    try {
      const rows = [];
      let n = 0;
      for (const g of groups) {
        const paths: string[] = [];
        for (const s of g) {
          setProgress(`Uploading ${++n} of ${shots.length}…`);
          paths.push(await uploadImage(await resizeImage(s.file, 2000), 'import-uploads', batch_id));
        }
        rows.push({ batch_id, input_type: 'image' as const, input_paths: paths });
      }
      await createJobs(rows);
      onDone();
    } catch (e) { alert((e as Error).message); }
    setProgress(null);
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted">Add screenshots in order. Several screenshots of one recipe become one recipe. You can add a big pile at once.</p>
      <label className="btn-secondary w-full cursor-pointer">
        + Choose screenshots
        <input type="file" accept="image/*" multiple className="hidden" onChange={(e) => { addFiles(e.target.files); e.target.value = ''; }} />
      </label>

      {shots.length > 0 && (
        <>
          <div className="flex items-center justify-between text-sm">
            <span className="text-muted">{shots.length} image{shots.length > 1 ? 's' : ''} → <b className="text-ink">{groups.length} recipe{groups.length > 1 ? 's' : ''}</b></span>
            <div className="flex gap-2">
              <button className="chip" onClick={() => setShots(shots.map((s, i) => ({ ...s, startsNew: i === 0 })))}>All one recipe</button>
              <button className="chip" onClick={() => setShots(shots.map((s) => ({ ...s, startsNew: true })))}>Each separate</button>
            </div>
          </div>
          {shots.length > 1 && <button className="btn-secondary btn-sm w-full" onClick={autoGroup} disabled={grouping}>{grouping ? <><Spinner /> Grouping…</> : '✨ Auto-group by recipe'}</button>}
          <p className="text-xs text-muted">Tap an image to start a new recipe there.</p>
          <div className="space-y-3">
            {groups.map((g, gi) => (
              <div key={gi} className="card p-2">
                <div className="text-xs font-semibold text-muted px-1 pb-1.5">Recipe {gi + 1}</div>
                <div className="grid grid-cols-4 gap-2">
                  {g.map((s) => {
                    const idx = shots.indexOf(s);
                    return (
                      <div key={s.url} className="relative">
                        <button onClick={() => idx > 0 && setShots(shots.map((x, j) => (j === idx ? { ...x, startsNew: !x.startsNew } : x)))}
                          className={`block w-full aspect-[9/16] overflow-hidden rounded-lg border-2 ${s.startsNew ? 'border-clay' : 'border-transparent'}`}>
                          <img src={s.url} className="h-full w-full object-cover" alt="" />
                        </button>
                        <button className="absolute -top-1.5 -right-1.5 h-6 w-6 rounded-full bg-ink text-cream text-xs" aria-label="Remove"
                          onClick={() => setShots(shots.filter((_, j) => j !== idx).map((x, j) => (j === 0 ? { ...x, startsNew: true } : x)))}>✕</button>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
          <button className="btn-primary w-full" onClick={go} disabled={!!progress}>{progress ? <><Spinner /> {progress}</> : `Import ${groups.length} recipe${groups.length > 1 ? 's' : ''}`}</button>
        </>
      )}
    </div>
  );
}
