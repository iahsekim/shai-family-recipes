// One-time move of existing photos from the old Supabase storage into Neon Object Storage.
// Called once after the switch; safe to call again (it re-copies the same files). Remove after use.
import { putObject, requireUser } from '../lib/db.mts';

export default async (req: Request) => {
  if (!(await requireUser(req))) return;
  const { base, items } = (await req.json()) as { base: string; items: { bucket: string; path: string }[] };
  if (!/^https:\/\/[a-z0-9]+\.supabase\.co\/storage\/v1\/object\/public$/.test(base)) return;
  let done = 0;
  for (const it of items) {
    try {
      const r = await fetch(`${base}/${it.bucket}/${it.path.split('/').map(encodeURIComponent).join('/')}`);
      if (!r.ok) { console.error('skip', it.path, r.status); continue; }
      await putObject(it.bucket, it.path, new Uint8Array(await r.arrayBuffer()), r.headers.get('content-type') || 'image/jpeg');
      done++;
    } catch (e) { console.error('fail', it.path, e); }
  }
  console.log(`migrated ${done}/${items.length}`);
};
