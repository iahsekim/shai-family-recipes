// Data + sign-in: Neon (Managed Better Auth + Data API). Neon's SDK offers a client shaped like the one
// this app was first written for, which is why the import path below is '@neon/neon-js/supabase';
// it is Neon's own package and talks only to Neon.
// Server work (AI import, macros, USDA) runs in Netlify functions under /api.
import { createClient } from '@neon/neon-js/supabase';

const authUrl = import.meta.env.VITE_NEON_AUTH_URL as string;
const dataUrl = import.meta.env.VITE_NEON_DATA_API_URL as string;
const photoBase = (import.meta.env.VITE_PHOTO_BASE_URL as string | undefined)?.replace(/\/$/, '') ?? '';

export const configured = Boolean(authUrl && dataUrl);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const db: any = createClient({
  auth: { url: authUrl || 'http://localhost/auth' },
  dataApi: { url: dataUrl || 'http://localhost/rest' },
});

async function token(): Promise<string> {
  const { data } = await db.auth.getSession();
  const t = data?.session?.access_token;
  if (!t) throw new Error('Not signed in');
  return t;
}

/** Call the server actions (Netlify function at /api). */
export async function api<T = unknown>(action: string, body: Record<string, unknown> = {}): Promise<T> {
  const res = await fetch('/api', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${await token()}` },
    body: JSON.stringify({ action, ...body }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error || `Request failed (${res.status})`);
  return data as T;
}

// ---------- photos (public bucket in Neon Object Storage) ----------
export function photoUrl(path: string, bucket = 'recipe-photos'): string {
  return `${photoBase}/${bucket === 'import-uploads' ? 'imports/' : ''}${path.split('/').map(encodeURIComponent).join('/')}`;
}

/** Kept for existing callers; photos no longer need signed links. */
export async function signedUrl(path: string, bucket = 'recipe-photos'): Promise<string | null> {
  return path ? photoUrl(path, bucket) : null;
}

export async function uploadImage(file: Blob, bucket: 'recipe-photos' | 'import-uploads', folder: string): Promise<string> {
  const res = await fetch(`/api/upload?bucket=${bucket}&folder=${encodeURIComponent(folder)}`, {
    method: 'POST',
    headers: { 'content-type': file.type || 'image/jpeg', authorization: `Bearer ${await token()}` },
    body: file,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error || 'Upload failed');
  return data.path as string;
}

/** Simple stand-in for live updates: call `fn` every few seconds while the page is visible. */
export function poll(fn: () => void, ms = 4000): () => void {
  const tick = () => { if (document.visibilityState === 'visible') fn(); };
  const id = window.setInterval(tick, ms);
  document.addEventListener('visibilitychange', tick);
  return () => { window.clearInterval(id); document.removeEventListener('visibilitychange', tick); };
}
