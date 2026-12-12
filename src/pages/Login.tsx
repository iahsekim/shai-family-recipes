import { useState } from 'react';
import { supabase } from '../lib/supabase';
import { Spinner } from '../components/ui';

type Mode = 'code' | 'setup';

// One shared family login, unlocked with a 4-digit code. The code is the only secret;
// creating new logins is switched off on the server once the family code is set.
const FAMILY_EMAIL = 'family@shaifamrecipes.netlify.app';
const toPassword = (code: string) => `shai-family-recipes-${code}`;

export default function Login() {
  const [mode, setMode] = useState<Mode>('code');
  const [code, setCode] = useState('');
  const [first, setFirst] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function switchTo(m: Mode) { setMode(m); setErr(null); setCode(''); setFirst(null); }

  async function go(value: string) {
    if (mode === 'setup' && first === null) { setFirst(value); setCode(''); return; }
    if (mode === 'setup' && first !== value) { setErr('The codes did not match. Start again.'); setFirst(null); setCode(''); return; }
    setBusy(true); setErr(null);
    try {
      const creds = { email: FAMILY_EMAIL, password: toPassword(value) };
      const { error } = mode === 'code'
        ? await supabase.auth.signInWithPassword(creds)
        : await supabase.auth.signUp(creds);
      if (error) {
        setErr(mode === 'code' ? 'Wrong code.' : error.message);
        setCode(''); setFirst(null);
      } else {
        // Neon's client doesn't always announce the new sign-in to the app, so reload to pick it up.
        window.location.reload();
        return;
      }
    } catch (x) {
      setErr((x as Error).message || 'Something went wrong. Try again.');
      setCode('');
    }
    setBusy(false);
  }

  function onChange(v: string) {
    const digits = v.replace(/\D/g, '').slice(0, 4);
    setCode(digits);
    if (digits.length === 4 && !busy) go(digits);
  }

  const prompt = mode === 'code' ? 'Enter the family code' : first === null ? 'Choose a 4-digit family code' : 'Enter it again to confirm';

  return (
    <div className="min-h-full flex flex-col justify-center px-6 py-12 max-w-sm mx-auto">
      <img src="/icon.svg" alt="" className="h-16 w-16 mb-6" />
      <h1 className="font-serif text-3xl font-semibold mb-1">Shai Family Recipes</h1>
      <p className="text-muted mb-8">{prompt}</p>
      <label className="relative block">
        <input
          className="absolute inset-0 opacity-0"
          inputMode="numeric" pattern="[0-9]*" autoComplete="one-time-code" autoFocus
          aria-label={prompt} value={code} disabled={busy}
          onChange={(e) => onChange(e.target.value)}
        />
        <div className="flex justify-center gap-3" aria-hidden>
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="field w-14 h-16 flex items-center justify-center text-3xl font-semibold">
              {code[i] ? '•' : ''}
            </div>
          ))}
        </div>
      </label>
      <div className="h-8 mt-4 flex justify-center">{busy ? <Spinner /> : err && <p className="text-sm text-disliked">{err}</p>}</div>

      <div className="mt-6 flex flex-col items-center gap-3 text-sm">
        {mode === 'code'
          ? <button className="text-muted" onClick={() => switchTo('setup')}>First time? Set the family code</button>
          : <button className="text-clay font-medium" onClick={() => switchTo('code')}>Back</button>}
      </div>
    </div>
  );
}

export function SetNewPassword({ onDone }: { onDone: () => void }) {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (password.length < 8) return setErr('Use at least 8 characters.');
    if (password !== confirm) return setErr('The passwords do not match.');
    setBusy(true); setErr(null);
    const { error } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (error) return setErr(error.message);
    onDone();
  }

  return (
    <div className="min-h-full flex flex-col justify-center px-6 py-12 max-w-sm mx-auto">
      <img src="/icon.svg" alt="" className="h-16 w-16 mb-6" />
      <h1 className="font-serif text-3xl font-semibold mb-1">Choose a new password</h1>
      <p className="text-muted mb-8">This changes the password for the shared family login.</p>
      <form onSubmit={submit} className="space-y-3">
        <input className="field" type="password" autoComplete="new-password" placeholder="New password" value={password} onChange={(e) => setPassword(e.target.value)} />
        <input className="field" type="password" autoComplete="new-password" placeholder="Confirm new password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        {err && <p className="text-sm text-disliked">{err}</p>}
        <button className="btn-primary w-full" disabled={busy}>{busy ? <Spinner /> : 'Save password'}</button>
      </form>
    </div>
  );
}
