import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string;
const anon = import.meta.env.VITE_SUPABASE_ANON_KEY as string;

export const configured = Boolean(url && anon);

export const supabase = createClient(url || 'http://localhost', anon || 'missing', {
  auth: { persistSession: true, autoRefreshToken: true, storageKey: 'shai-recipes-auth' },
});

/** Call the single `api` Edge Function. */
export async function api<T = unknown>(action: string, body: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await supabase.functions.invoke('api', { body: { action, ...body } });
  if (error) {
    let msg = error.message;
    try {
      const ctx = (error as { context?: Response }).context;
      if (ctx) { const j = await ctx.json(); if (j?.error) msg = j.error; }
    } catch { /* ignore */ }
    throw new Error(msg);
  }
  return data as T;
}

// ---------- photos ----------
const urlCache = new Map<string, { url: string; exp: number }>();

export async function signedUrl(path: string, bucket = 'recipe-photos'): Promise<string | null> {
  const key = `${bucket}/${path}`;
  const hit = urlCache.get(key);
  if (hit && hit.exp > Date.now()) return hit.url;
  const { data } = await supabase.storage.from(bucket).createSignedUrl(path, 60 * 60 * 6);
  if (!data?.signedUrl) return null;
  urlCache.set(key, { url: data.signedUrl, exp: Date.now() + 1000 * 60 * 60 * 5 });
  return data.signedUrl;
}

export async function uploadImage(file: Blob, bucket: 'recipe-photos' | 'import-uploads', folder: string): Promise<string> {
  const ext = file.type.includes('png') ? 'png' : 'jpg';
  const path = `${folder}/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage.from(bucket).upload(path, file, { contentType: file.type || 'image/jpeg' });
  if (error) throw new Error(error.message);
  return path;
}
