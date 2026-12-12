// Server-side data + photo access for Netlify functions.
// Data: Neon Data API (PostgREST-compatible), called with the signed-in user's token,
// so the database's own access rules apply. Photos: Neon Object Storage (S3-compatible).
import { NeonPostgrestClient } from '@neon/postgrest-js';
import { S3Client, PutObjectCommand, GetObjectCommand } from '@aws-sdk/client-s3';

let s3: S3Client | null = null;
function storage(): S3Client {
  if (!s3) {
    s3 = new S3Client({
      region: process.env.NEON_S3_REGION || 'us-east-2',
      endpoint: process.env.NEON_S3_ENDPOINT,
      credentials: { accessKeyId: process.env.NEON_S3_KEY_ID!, secretAccessKey: process.env.NEON_S3_SECRET! },
      forcePathStyle: true,
      requestChecksumCalculation: 'WHEN_REQUIRED',
    });
  }
  return s3;
}

export const PHOTO_BUCKET = 'recipe-photos';
/** The app keeps two logical buckets; both live in one public Neon bucket. */
export function objectKey(bucket: string, path: string): string {
  return bucket === 'import-uploads' ? `imports/${path}` : path;
}

export async function putObject(bucket: string, path: string, body: Uint8Array, contentType: string) {
  await storage().send(new PutObjectCommand({ Bucket: PHOTO_BUCKET, Key: objectKey(bucket, path), Body: body, ContentType: contentType }));
}

export async function getObject(bucket: string, path: string): Promise<{ bytes: Uint8Array; type: string }> {
  const r = await storage().send(new GetObjectCommand({ Bucket: PHOTO_BUCKET, Key: objectKey(bucket, path) }));
  return { bytes: await r.Body!.transformToByteArray(), type: r.ContentType || 'image/jpeg' };
}

export function makeDb(token: string) {
  const rest = new NeonPostgrestClient({
    dataApiUrl: process.env.NEON_DATA_API_URL!,
    options: { global: { fetch, headers: { Authorization: `Bearer ${token}` } } },
  });
  return {
    from: (t: string) => rest.from(t),
    storage: {
      from: (bucket: string) => ({
        async upload(path: string, blob: Blob, opts: { contentType?: string } = {}) {
          try { await putObject(bucket, path, new Uint8Array(await blob.arrayBuffer()), opts.contentType || blob.type || 'image/jpeg'); return { error: null }; }
          catch (e) { return { error: { message: String((e as Error).message ?? e) } }; }
        },
      }),
    },
  };
}
export type Db = ReturnType<typeof makeDb>;

export function bearer(req: Request): string | null {
  const m = /^Bearer\s+(.+)$/i.exec(req.headers.get('authorization') || '');
  return m ? m[1] : null;
}

/** A token is valid if the Data API accepts it as a signed-in user. */
export async function requireUser(req: Request): Promise<string | null> {
  const token = bearer(req);
  if (!token) return null;
  const res = await fetch(`${process.env.NEON_DATA_API_URL}/people?select=id&limit=1`, { headers: { Authorization: `Bearer ${token}` } });
  return res.ok ? token : null;
}

export function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

export async function downloadBase64(_db: Db, bucket: string, path: string): Promise<{ data: string; media_type: string }> {
  const { bytes, type } = await getObject(bucket, path);
  return { data: Buffer.from(bytes).toString('base64'), media_type: type.startsWith('image/') ? type : 'image/jpeg' };
}
