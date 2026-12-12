// One-time move of the existing photos from the old Supabase storage into Neon Object Storage.
// Started with GET /.netlify/functions/migrate-photos-background?key=<MIGRATE_KEY>. Delete after use.
import list from '../lib/photo-list.json';
import { putObject } from '../lib/db.mts';

const BASE = 'https://sponevvxhluslbdukjsc.supabase.co/storage/v1/object/public';

export default async (req: Request) => {
  const key = process.env.MIGRATE_KEY;
  if (!key || new URL(req.url).searchParams.get('key') !== key) return;
  const items = [
    ...list['import-uploads'].map((p) => ({ bucket: 'import-uploads', path: p })),
    ...list['recipe-photos'].map((id) => ({ bucket: 'recipe-photos', path: `keep/${id}.jpg` })),
  ];
  let done = 0;
  for (const it of items) {
    try {
      const r = await fetch(`${BASE}/${it.bucket}/${it.path}`);
      if (!r.ok) { console.error('skip', it.bucket, it.path, r.status); continue; }
      await putObject(it.bucket, it.path, new Uint8Array(await r.arrayBuffer()), r.headers.get('content-type') || 'image/jpeg');
      done++;
    } catch (e) { console.error('fail', it.path, e); }
  }
  console.log(`migrated ${done}/${items.length}`);
};
