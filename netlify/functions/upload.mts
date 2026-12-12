// Photo upload: the phone resizes, then posts the image here; it is stored in Neon Object Storage.
import type { Config } from '@netlify/functions';
import { json, putObject, requireUser } from '../lib/db.mts';

export default async (req: Request) => {
  if (!(await requireUser(req))) return json({ error: 'Not signed in' }, 401);
  const u = new URL(req.url);
  const bucket = u.searchParams.get('bucket') === 'import-uploads' ? 'import-uploads' : 'recipe-photos';
  const folder = (u.searchParams.get('folder') || 'misc').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 60) || 'misc';
  const type = req.headers.get('content-type') || 'image/jpeg';
  if (!type.startsWith('image/')) return json({ error: 'Images only' }, 400);
  const bytes = new Uint8Array(await req.arrayBuffer());
  if (bytes.byteLength > 6_000_000) return json({ error: 'Photo is too large' }, 413);
  const path = `${folder}/${crypto.randomUUID()}.${type.includes('png') ? 'png' : 'jpg'}`;
  await putObject(bucket, path, bytes, type);
  return json({ path });
};

export const config: Config = { path: '/api/upload', method: ['POST'] };
