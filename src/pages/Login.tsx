import { useState } from 'react';
import { supabase } from '../lib/supabase';
import { Spinner } from '../components/ui';

type Mode = 'password' | 'create';

// The family's two logins. Account creation is limited to these and switched off on the server once both exist.
const FAMILY = ['mikeshai3@gmail.com', 'katherineshai3@gmail.com'];

export default function Login() {
  const [mode, setMode] = useState<Mode>('password');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function switchTo(m: Mode) { setMode(m); setErr(null); }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const addr = email.trim().toLowerCase();
    if (!addr) return setErr('Enter your email.');
    if (mode === 'create') {
      if (!FAMILY.includes(addr)) return setErr('This app is only for the Shai family logins.');
      if (password.length < 8) return setErr('Use at least 8 characters.');
    }
    setBusy(true); setErr(null);
    try {
      const { error } = mode === 'password'
        ? await supabase.auth.signInWithPassword({ email: addr, password })
        : await supabase.auth.signUp({ email: addr, password });
      if (error) setErr(error.message);
    } catch (x) {
      setErr((x as Error).message || 'Something went wrong. Try again.');
    }
    setBusy(false);
  }

  return (
    <div className="min-h-full flex flex-col justify-center px-6 py-12 max-w-sm mx-auto">
      <img src="/icon.svg" alt="" className="h-16 w-16 mb-6" />
      <h1 className="font-serif text-3xl font-semibold mb-1">Shai Family Recipes</h1>
      <p className="text-muted mb-8">
        {mode === 'password' ? 'What we cook, who ate it, and what to buy.' : 'First time on the new version: set your password.'}
      </p>
      <form onSubmit={submit} className="space-y-3">
        <input className="field" type="email" autoComplete="username" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} />
        <input className="field" type="password" autoComplete={mode === 'password' ? 'current-password' : 'new-password'} placeholder="Password" value={password} onChange={(e) => setPassword(e.target.value)} />
        {err && <p className="text-sm text-disliked">{err}</p>}
        <button className="btn-primary w-full" disabled={busy}>{busy ? <Spinner /> : mode === 'password' ? 'Sign in' : 'Set password and sign in'}</button>
      </form>

      <div className="mt-6 flex flex-col items-center gap-3 text-sm">
        {mode === 'password'
          ? <button className="text-clay font-medium" onClick={() => switchTo('create')}>First time on the new version?</button>
          : <button className="text-clay font-medium" onClick={() => switchTo('password')}>Back to sign in</button>}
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
