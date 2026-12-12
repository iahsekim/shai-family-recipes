import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useApp } from '../lib/store';
import { formatAmount } from '../../supabase/functions/_shared/units';

function findMinutes(text: string): number | null {
  const m = text.match(/(\d+)\s*(?:-|–|to)?\s*(\d+)?\s*(minutes?|mins?|hours?|hrs?)\b/i);
  if (!m) return null;
  const n = Number(m[2] ?? m[1]);
  return /h/i.test(m[3]) ? n * 60 : n;
}

export default function CookMode() {
  const { id } = useParams();
  const nav = useNavigate();
  const { recipes } = useApp();
  const r = recipes.find((x) => x.id === id);
  const [step, setStep] = useState(0);
  const [showIngs, setShowIngs] = useState(false);
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [timer, setTimer] = useState<{ end: number; label: string } | null>(null);
  const [now, setNow] = useState(Date.now());
  const lock = useRef<{ release: () => Promise<void> } | null>(null);

  // keep the screen awake
  useEffect(() => {
    const nav2 = navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } };
    const get = () => nav2.wakeLock?.request('screen').then((l) => { lock.current = l; }).catch(() => {});
    get();
    const onVis = () => document.visibilityState === 'visible' && get();
    document.addEventListener('visibilitychange', onVis);
    return () => { document.removeEventListener('visibilitychange', onVis); lock.current?.release().catch(() => {}); };
  }, []);

  useEffect(() => {
    if (!timer) return;
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, [timer]);
  useEffect(() => {
    if (timer && now >= timer.end) {
      navigator.vibrate?.([300, 150, 300, 150, 300]);
      try { new Audio('data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=').play(); } catch { /* ignore */ }
    }
  }, [now, timer]);

  if (!r) return null;
  const steps = r.steps.length ? r.steps : [{ text: 'No steps saved for this recipe.' }];
  const s = steps[step];
  const mins = findMinutes(s.text);
  const remaining = timer ? Math.max(0, Math.ceil((timer.end - now) / 1000)) : 0;

  return (
    <div className="min-h-full flex flex-col bg-cream pt-safe">
      <div className="flex items-center justify-between px-4 h-14">
        <button className="text-muted" onClick={() => nav(-1)}>Done</button>
        <span className="text-sm text-muted">Step {step + 1} of {steps.length}</span>
        <button className="text-clay font-medium" onClick={() => setShowIngs(!showIngs)}>{showIngs ? 'Steps' : 'Ingredients'}</button>
      </div>

      {timer && (
        <div className={`mx-4 mb-2 rounded-xl2 px-4 py-3 flex items-center justify-between ${remaining === 0 ? 'bg-clay text-white animate-pulse' : 'bg-ink text-cream'}`}>
          <span className="text-sm">{timer.label}</span>
          <span className="font-semibold tabular-nums text-lg">{remaining === 0 ? 'Done!' : `${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, '0')}`}</span>
          <button className="text-sm underline" onClick={() => setTimer(null)}>Clear</button>
        </div>
      )}

      {showIngs ? (
        <ul className="flex-1 overflow-y-auto px-4 pb-8 space-y-1">
          {(r.recipe_ingredients ?? []).map((i) => (
            <li key={i.id}>
              <button className="w-full flex gap-3 items-start text-left py-2 text-xl" onClick={() => setChecked((c) => { const n = new Set(c); if (n.has(i.id)) n.delete(i.id); else n.add(i.id); return n; })}>
                <span className={`mt-1 h-6 w-6 shrink-0 rounded-md border-2 ${checked.has(i.id) ? 'bg-olive border-olive' : 'border-line'}`} />
                <span className={checked.has(i.id) ? 'line-through text-muted' : ''}><b className="text-clay">{i.quantity != null ? formatAmount(i.quantity, i.unit) : ''}</b> {i.item ?? i.raw_text}{i.prep_note ? `, ${i.prep_note}` : ''}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <div className="flex-1 px-6 py-6 flex flex-col">
          {'section' in s && s.section && <div className="text-sm font-semibold uppercase tracking-wide text-muted mb-2">{s.section}</div>}
          <p className="font-serif text-[1.65rem] leading-snug">{s.text}</p>
          {mins ? <button className="btn-secondary self-start mt-6" onClick={() => setTimer({ end: Date.now() + mins * 60000, label: `Step ${step + 1} · ${mins} min` })}>⏱ Start {mins}-minute timer</button> : null}
        </div>
      )}

      {!showIngs && (
        <div className="grid grid-cols-2 gap-3 p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
          <button className="btn-secondary h-14 text-lg" disabled={step === 0} onClick={() => setStep(step - 1)}>Back</button>
          {step < steps.length - 1
            ? <button className="btn-primary h-14 text-lg" onClick={() => setStep(step + 1)}>Next</button>
            : <button className="btn-primary h-14 text-lg" onClick={() => nav(`/r/${r.id}`)}>Finish</button>}
        </div>
      )}
    </div>
  );
}
