// Reads a Google Takeout export (zip) and returns the Google Keep notes in it.
// Uses the browser's built-in DecompressionStream, so there are no extra libraries.

export interface KeepNote {
  id: string;            // file path inside the zip
  title: string;
  text: string;          // body text, with checklist items as lines
  labels: string[];
  urls: string[];        // links found in the note
  images: { name: string; blob: Blob }[];
  edited: number;        // ms timestamp
  looksLikeRecipe: boolean;
  recipeLabel: boolean;  // has a label like "recipes", "entrees", "desserts"
}

interface ZipEntry { name: string; method: number; compSize: number; offset: number }

function readEntries(buf: Uint8Array): ZipEntry[] {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  // find end of central directory (scan back up to 64 KB + 22)
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('That file is not a zip.');
  let count = dv.getUint16(eocd + 10, true);
  let cdOffset = dv.getUint32(eocd + 16, true);
  // Zip64 (exports over 4 GB or 65k files)
  if (cdOffset === 0xffffffff || count === 0xffff) {
    const loc = eocd - 20;
    if (dv.getUint32(loc, true) === 0x07064b50) {
      const z64 = Number(dv.getBigUint64(loc + 8, true));
      count = Number(dv.getBigUint64(z64 + 32, true));
      cdOffset = Number(dv.getBigUint64(z64 + 48, true));
    }
  }
  const dec = new TextDecoder();
  const out: ZipEntry[] = [];
  let p = cdOffset;
  for (let i = 0; i < count; i++) {
    if (dv.getUint32(p, true) !== 0x02014b50) break;
    const method = dv.getUint16(p + 10, true);
    let compSize = dv.getUint32(p + 20, true);
    const nameLen = dv.getUint16(p + 28, true);
    const extraLen = dv.getUint16(p + 30, true);
    const commentLen = dv.getUint16(p + 32, true);
    let offset = dv.getUint32(p + 42, true);
    const name = dec.decode(buf.subarray(p + 46, p + 46 + nameLen));
    // zip64 extra field
    if (compSize === 0xffffffff || offset === 0xffffffff) {
      let e = p + 46 + nameLen;
      const end = e + extraLen;
      while (e < end) {
        const id = dv.getUint16(e, true), size = dv.getUint16(e + 2, true);
        if (id === 1) {
          let q = e + 4;
          if (dv.getUint32(p + 24, true) === 0xffffffff) q += 8; // uncompressed size
          if (compSize === 0xffffffff) { compSize = Number(dv.getBigUint64(q, true)); q += 8; }
          if (offset === 0xffffffff) { offset = Number(dv.getBigUint64(q, true)); }
        }
        e += 4 + size;
      }
    }
    out.push({ name, method, compSize, offset });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return out;
}

async function entryData(buf: Uint8Array, e: ZipEntry): Promise<Uint8Array> {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const nameLen = dv.getUint16(e.offset + 26, true);
  const extraLen = dv.getUint16(e.offset + 28, true);
  const start = e.offset + 30 + nameLen + extraLen;
  const raw = buf.subarray(start, start + e.compSize);
  if (e.method === 0) return raw;
  if (e.method !== 8) throw new Error(`Unsupported compression in ${e.name}`);
  const stream = new Blob([raw as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

const MEASURE = /(\d+\s*\/\s*\d+|\d+(\.\d+)?|[½¼¾⅓⅔⅛])\s*(cups?|tbsps?\.?|tablespoons?|tsps?\.?|teaspoons?|oz\.?|ounces?|lbs?\.?|pounds?|grams?|g|cloves?|cans?)\b/gi;
const COOK_WORDS = /\b(ingredients|preheat|bake|simmer|whisk|stir|saut[eé]|roast|serves|servings)\b/i;
const RECIPE_LABEL = /recipe|entree|entrée|dinner|lunch|breakfast|dessert|side|salad|soup|drink|cocktail|baking|food|meal|snack/i;
const URL_RE = /https?:\/\/[^\s)]+/g;

interface KeepJson {
  title?: string; textContent?: string; listContent?: { text?: string; isChecked?: boolean }[];
  labels?: { name: string }[]; isTrashed?: boolean; annotations?: { url?: string }[];
  attachments?: { filePath?: string; mimetype?: string }[]; userEditedTimestampUsec?: number;
}

export function noteFromJson(id: string, j: KeepJson, images: { name: string; blob: Blob }[] = []): KeepNote | null {
  if (j.isTrashed) return null;
  const lines: string[] = [];
  if (j.textContent) lines.push(j.textContent);
  for (const li of j.listContent ?? []) if (li.text) lines.push(`- ${li.text}`);
  const text = lines.join('\n').trim();
  const urls = [...new Set([...(text.match(URL_RE) ?? []), ...(j.annotations ?? []).map((a) => a.url).filter(Boolean) as string[]])];
  const labels = (j.labels ?? []).map((l) => l.name);
  if (!text && !j.title && !images.length && !urls.length) return null;
  const all = `${j.title ?? ''}\n${text}`;
  const recipeLabel = labels.some((l) => RECIPE_LABEL.test(l));
  // Unlabeled notes need a strong signal: several measurements plus cooking words, and not a huge document
  const measures = (all.match(MEASURE) ?? []).length;
  const strong = measures >= 3 && COOK_WORDS.test(all) && all.length < 8000;
  return {
    id,
    title: (j.title ?? '').trim() || text.split('\n')[0].slice(0, 80) || 'Untitled note',
    text,
    labels,
    urls,
    images,
    edited: j.userEditedTimestampUsec ? Math.round(j.userEditedTimestampUsec / 1000) : 0,
    looksLikeRecipe: recipeLabel || (!labels.length && strong),
    recipeLabel,
  };
}

/** A note whose text is basically just a link (plus maybe a few words). */
export function isLinkOnly(n: KeepNote): boolean {
  if (!n.urls.length) return false;
  const rest = n.text.replace(URL_RE, '').replace(/[-\s]+/g, ' ').trim();
  return rest.length < 60;
}

export async function readKeepExport(file: File, onProgress?: (msg: string) => void): Promise<KeepNote[]> {
  const buf = new Uint8Array(await file.arrayBuffer());
  const entries = readEntries(buf);
  const byName = new Map(entries.map((e) => [e.name, e]));
  const jsons = entries.filter((e) => /(^|\/)Keep\/[^/]+\.json$/i.test(e.name));
  if (!jsons.length) throw new Error('No Google Keep notes found in that zip. In Google Takeout, make sure Keep is ticked.');
  const dec = new TextDecoder();
  const notes: KeepNote[] = [];
  const seen = new Set<string>();
  for (const [i, e] of jsons.entries()) {
    if (i % 25 === 0) onProgress?.(`Reading note ${i + 1} of ${jsons.length}…`);
    try {
      const j = JSON.parse(dec.decode(await entryData(buf, e))) as KeepJson;
      const dir = e.name.slice(0, e.name.lastIndexOf('/') + 1);
      const images: { name: string; blob: Blob }[] = [];
      for (const a of j.attachments ?? []) {
        if (!a.filePath || !a.mimetype?.startsWith('image/')) continue;
        const ent = byName.get(dir + a.filePath) ?? entries.find((x) => x.name.endsWith('/' + a.filePath));
        if (ent) images.push({ name: a.filePath, blob: new Blob([(await entryData(buf, ent)) as BlobPart], { type: a.mimetype }) });
      }
      const n = noteFromJson(e.name, j, images);
      const key = n ? `${n.title}\n${n.text}` : '';
      if (n && !seen.has(key)) { seen.add(key); notes.push(n); } // skip exact duplicates
    } catch { /* skip unreadable note */ }
  }
  return notes.sort((a, b) => b.edited - a.edited);
}
