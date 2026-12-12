import { useEffect, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { signedUrl } from '../lib/supabase';

export function Spinner({ className = '' }: { className?: string }) {
  return <span className={`inline-block h-5 w-5 animate-spin rounded-full border-2 border-current border-r-transparent ${className}`} />;
}

export function Header({ title, back, right, sub }: { title: ReactNode; back?: boolean | string; right?: ReactNode; sub?: ReactNode }) {
  const nav = useNavigate();
  return (
    <header className="pt-safe sticky top-0 z-20 bg-cream/95 backdrop-blur border-b border-line">
      <div className="flex items-center gap-2 px-4 h-14">
        {back && (
          <button aria-label="Back" className="-ml-2 h-10 w-10 grid place-items-center rounded-full active:bg-line"
            onClick={() => (typeof back === 'string' ? nav(back) : nav(-1))}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M15 18l-6-6 6-6" /></svg>
          </button>
        )}
        <h1 className="font-serif text-xl font-semibold truncate flex-1">{title}</h1>
        {right}
      </div>
      {sub}
    </header>
  );
}

export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title?: string; children: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, [open]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50">
      <div className="absolute inset-0 bg-ink/40" onClick={onClose} />
      <div className="absolute inset-x-0 bottom-0 max-h-[92vh] overflow-y-auto rounded-t-3xl bg-cream pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
        <div className="sticky top-0 z-10 bg-cream px-5 pt-3 pb-2">
          <div className="mx-auto mb-2 h-1.5 w-10 rounded-full bg-line" />
          <div className="flex items-center justify-between">
            <h2 className="font-serif text-lg font-semibold">{title}</h2>
            <button className="text-muted text-sm px-2 h-9" onClick={onClose}>Close</button>
          </div>
        </div>
        <div className="px-5">{children}</div>
      </div>
    </div>
  );
}

export function Photo({ path, className = '', alt = '', bucket }: { path: string | null | undefined; className?: string; alt?: string; bucket?: string }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    setUrl(null);
    if (path) signedUrl(path, bucket).then((u) => { if (live) setUrl(u); });
    return () => { live = false; };
  }, [path, bucket]);
  if (!path) {
    return (
      <div className={`grid place-items-center bg-clay-light text-clay ${className}`}>
        <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M4 13h16a8 8 0 01-16 0zM3 12h18M9 9c-1-1 1-2 0-3M12 9c-1-1 1-2 0-3M15 9c-1-1 1-2 0-3" strokeLinecap="round" /></svg>
      </div>
    );
  }
  return url ? <img src={url} alt={alt} className={`object-cover ${className}`} loading="lazy" /> : <div className={`bg-line animate-pulse ${className}`} />;
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="text-center py-16 px-8">
      <h3 className="font-serif text-lg font-semibold mb-1">{title}</h3>
      <div className="text-muted text-sm">{children}</div>
    </div>
  );
}

export function Stepper({ value, onChange, min = 1, step = 1 }: { value: number; onChange: (n: number) => void; min?: number; step?: number }) {
  return (
    <div className="inline-flex items-center rounded-full border border-line bg-paper">
      <button className="h-9 w-9 text-lg" onClick={() => onChange(Math.max(min, +(value - step).toFixed(2)))}>−</button>
      <span className="min-w-8 text-center font-medium tabular-nums">{value}</span>
      <button className="h-9 w-9 text-lg" onClick={() => onChange(+(value + step).toFixed(2))}>+</button>
    </div>
  );
}

export function useToast() {
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => { if (!msg) return; const t = setTimeout(() => setMsg(null), 2800); return () => clearTimeout(t); }, [msg]);
  const node = msg ? (
    <div className="fixed left-1/2 -translate-x-1/2 bottom-[calc(6rem+env(safe-area-inset-bottom))] z-[60] rounded-full bg-ink text-cream px-4 py-2 text-sm shadow-lg">{msg}</div>
  ) : null;
  return { toast: setMsg, toastNode: node };
}
