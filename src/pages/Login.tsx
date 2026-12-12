import { useState } from 'react';
import { supabase } from '../lib/supabase';
import { Spinner } from '../components/ui';

type Mode = 'password' | 'magic' | 'forgot';

export default function Login() {
  const [mode, setMode] = useState<Mode>('password');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const redirectTo = window.location.origin;

  function switchTo(m: Mode) { setMode(m); setErr(null); setSent(null); }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!email.trim()) return setErr('Enter your email.');
    setBusy(true); setErr(null); setSent(null);
    if (mode === 'password') {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) setErr(error.message);
    } else if (mode === 'magic') {
      // shouldCreateUser: false — the link only works for the existing family login
      const { error } = await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: redirectTo, shouldCreateUser: false } });
      if (error) setErr(error.message);
      else setSent('Check your email for a sign-in link. Open it on this device.');
    } else {
      const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo });
      if (error) setErr(error.message);
      else setSent('Check your email for a link to set a new password.');
    }
    setBusy(false);
  }

  const button = mode === 'password' ? 'Sign in' : mode === 'magic' ? 'Email me a sign-in link' : 'Email me a reset link';

  return (
    <div className="min-h-full flex flex-col justify-center px-6 py-12 max-w-sm mx-auto">
      <img src="/icon.svg" alt="" className="h-16 w-16 mb-6" />
      <h1 className="font-serif text-3xl font-semibold mb-1">Shai Family Recipes</h1>
      <p className="text-muted mb-8">
        {mode === 'password' && 'What we cook, who ate it, and what to buy.'}
        {mode === 'magic' && 'We will email you a link that signs you in. No password needed.'}
        {mode === 'forgot' && 'We will email you a link to choose a new password.'}
      </p>
      <form onSubmit={submit} className="space-y-3">
        <input className="field" type="email" autoComplete="username" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} />
        {mode === 'password' && (
          <input className="field" type="password" autoComplete="current-password" placeholder="Password" value={password} onChange={(e) => setPassword(e.target.value)} />
        )}
        {err && <p className="text-sm text-disliked">{err}</p>}
        {sent && <p className="text-sm text-olive">{sent}</p>}
        <button className="btn-primary w-full" disabled={busy}>{busy ? <Spinner /> : button}</button>
      </form>

      <div className="mt-6 flex flex-col items-center gap-3 text-sm">
        {mode === 'password' ? (
          <>
            <button className="text-clay font-medium" onClick={() => switchTo('magic')}>Email me a sign-in link instead</button>
            <button className="text-muted" onClick={() => switchTo('forgot')}>Forgot password?</button>
          </>
        ) : (
          <button className="text-clay font-medium" onClick={() => switchTo('password')}>Back to password sign-in</button>
        )}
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
