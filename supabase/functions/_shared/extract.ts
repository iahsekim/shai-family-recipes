import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { claudeTool, SONNET, type ContentBlock } from './claude.ts';
import { ALL_TAGS } from './vocab.ts';
import { canonicalUnit } from './units.ts';
import { downloadBase64 } from './supa.ts';

export interface ExtractedRecipe {
  found_recipe: boolean;
  title: string;
  description?: string | null;
  source_name?: string | null;
  servings?: number | null;
  prep_min?: number | null;
  cook_min?: number | null;
  total_min?: number | null;
  ingredients: {
    raw_text: string; quantity?: number | null; quantity_max?: number | null; unit?: string | null;
    item?: string | null; prep_note?: string | null; group_label?: string | null; is_optional?: boolean;
  }[];
  steps: { text: string; section?: string | null }[];
  notes?: string | null;
  tags: string[];
  tag_notes: { tag: string; note: string }[];
  warnings: string[];
}

const SCHEMA = {
  type: 'object',
  required: ['found_recipe', 'title', 'ingredients', 'steps', 'tags', 'tag_notes', 'warnings'],
  properties: {
    found_recipe: { type: 'boolean', description: 'false if the input contains no recipe' },
    title: { type: 'string' },
    description: { type: ['string', 'null'], description: 'One or two sentences, in your own words' },
    source_name: { type: ['string', 'null'], description: 'Author, site or cookbook if visible' },
    servings: { type: ['number', 'null'] },
    prep_min: { type: ['integer', 'null'] },
    cook_min: { type: ['integer', 'null'] },
    total_min: { type: ['integer', 'null'] },
    ingredients: {
      type: 'array',
      items: {
        type: 'object',
        required: ['raw_text'],
        properties: {
          raw_text: { type: 'string', description: 'The ingredient line exactly as written' },
          quantity: { type: ['number', 'null'], description: 'Decimal. 1 1/2 → 1.5. null if none' },
          quantity_max: { type: ['number', 'null'], description: 'Upper end of a range like 2-3' },
          unit: { type: ['string', 'null'], description: 'tsp, tbsp, cup, fl_oz, ml, l, g, kg, oz, lb, clove, can, package, slice, stick, bunch, sprig, pinch, head, stalk, jar, large, medium, small, or null for plain counts' },
          item: { type: ['string', 'null'], description: 'The food itself, e.g. "yellow onion"' },
          prep_note: { type: ['string', 'null'], description: 'e.g. "diced", "divided", "15 oz can, drained"' },
          group_label: { type: ['string', 'null'], description: 'Sub-heading like "For the sauce"' },
          is_optional: { type: 'boolean' },
        },
      },
    },
    steps: {
      type: 'array',
      items: { type: 'object', required: ['text'], properties: { text: { type: 'string' }, section: { type: ['string', 'null'] } } },
    },
    notes: { type: ['string', 'null'], description: 'Useful tips from the source (storage, substitutions). Short.' },
    tags: { type: 'array', items: { type: 'string', enum: ALL_TAGS } },
    tag_notes: {
      type: 'array',
      items: { type: 'object', required: ['tag', 'note'], properties: { tag: { type: 'string' }, note: { type: 'string' } } },
      description: 'Notes for diet tags: why it qualifies, or which ingredients break it and what swaps would fix it',
    },
    warnings: { type: 'array', items: { type: 'string' }, description: 'Anything unreadable, missing or guessed' },
  },
};

const SYSTEM = `You turn recipes from screenshots, pasted text, or web pages into clean structured data for a family recipe app.
Rules:
- Copy ingredients and quantities exactly. Never invent an ingredient, a quantity, or a step. If something is unreadable, leave it null and add a warning.
- Combine multiple screenshots into one recipe, in order. Ignore ads, comments, life stories, and navigation.
- Rewrite steps only to remove filler; keep every instruction, temperature and time.
- Tags: choose only from the allowed list. Pick 1–2 meal tags (breakfast, lunch, dinner, snack, dessert, side), the main protein, cuisine if clear, method, a time tag from total time, and occasions that clearly fit.
- Diet tags (gluten-free, dairy-free, low FODMAP, vegetarian, vegan, high protein, low carb): only add the tag if the recipe qualifies AS WRITTEN. For gluten-free and low FODMAP, check every ingredient (soy sauce, flour, pasta, breadcrumbs, malt, barley; garlic, onion, wheat, honey, apples, beans, large servings of avocado, etc.).
- If a recipe is close to gluten-free or low FODMAP, do NOT add the tag; instead add a tag_note naming the problem ingredients and practical swaps.
- "high protein" means at least about 25 g protein per serving; use your best judgment from the ingredients.`;

export async function extractRecipe(content: ContentBlock[]): Promise<ExtractedRecipe> {
  const r = await claudeTool<ExtractedRecipe>({
    model: SONNET,
    system: SYSTEM,
    content: [...content, { type: 'text', text: 'Extract the recipe and call save_recipe.' }],
    toolName: 'save_recipe',
    toolDescription: 'Save the structured recipe',
    schema: SCHEMA,
    maxTokens: 8000,
  });
  r.tags = (r.tags ?? []).filter((t) => ALL_TAGS.includes(t));
  return r;
}

// ---------------- URL handling ----------------

interface LdRecipe {
  name?: string; description?: string; recipeIngredient?: string[]; recipeInstructions?: unknown;
  recipeYield?: unknown; prepTime?: string; cookTime?: string; totalTime?: string; image?: unknown;
  author?: unknown;
}

function findLdRecipe(node: unknown): LdRecipe | null {
  if (!node || typeof node !== 'object') return null;
  if (Array.isArray(node)) { for (const n of node) { const r = findLdRecipe(n); if (r) return r; } return null; }
  const o = node as Record<string, unknown>;
  const t = o['@type'];
  if (t === 'Recipe' || (Array.isArray(t) && t.includes('Recipe'))) return o as LdRecipe;
  if (o['@graph']) return findLdRecipe(o['@graph']);
  return null;
}

function instructionsToText(ins: unknown, out: string[] = []): string[] {
  if (!ins) return out;
  if (typeof ins === 'string') { out.push(ins); return out; }
  if (Array.isArray(ins)) { ins.forEach((i) => instructionsToText(i, out)); return out; }
  const o = ins as Record<string, unknown>;
  if (o['@type'] === 'HowToSection') {
    out.push(`## ${o.name ?? ''}`);
    instructionsToText(o.itemListElement, out);
  } else if (o.text) out.push(String(o.text));
  else if (o.name) out.push(String(o.name));
  return out;
}

function isoMinutes(s?: string): string {
  if (!s) return '';
  const m = s.match(/P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?/);
  if (!m) return '';
  const min = (+(m[1] ?? 0)) * 1440 + (+(m[2] ?? 0)) * 60 + (+(m[3] ?? 0));
  return min ? `${min} minutes` : '';
}

function imageUrl(img: unknown): string | null {
  if (!img) return null;
  if (typeof img === 'string') return img;
  if (Array.isArray(img)) return imageUrl(img[0]);
  const o = img as Record<string, unknown>;
  return typeof o.url === 'string' ? o.url : null;
}

function decodeEntities(s: string) {
  return s.replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&#039;|&rsquo;|&lsquo;/g, "'")
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&frac12;/g, '½').replace(/&frac14;/g, '¼').replace(/&frac34;/g, '¾')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n));
}

export interface UrlResult { text: string; imageUrl: string | null; siteName: string }

export async function fetchRecipeUrl(url: string): Promise<UrlResult> {
  const res = await fetch(url, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
      'Accept': 'text/html,application/xhtml+xml',
      'Accept-Language': 'en-US,en;q=0.9',
    },
    redirect: 'follow',
  });
  if (!res.ok) throw new Error(`BLOCKED: The site answered ${res.status}. Paste the recipe text instead.`);
  const html = await res.text();
  const siteName = new URL(url).hostname.replace(/^www\./, '');

  // 1) schema.org Recipe JSON-LD
  const scripts = [...html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)];
  for (const s of scripts) {
    try {
      const r = findLdRecipe(JSON.parse(s[1].trim()));
      if (r && r.recipeIngredient?.length) {
        const yieldText = Array.isArray(r.recipeYield) ? r.recipeYield.join(' / ') : String(r.recipeYield ?? '');
        const lines = [
          `Title: ${decodeEntities(r.name ?? '')}`,
          r.description ? `Description: ${decodeEntities(String(r.description))}` : '',
          yieldText ? `Yield: ${yieldText}` : '',
          r.prepTime ? `Prep time: ${isoMinutes(r.prepTime)}` : '',
          r.cookTime ? `Cook time: ${isoMinutes(r.cookTime)}` : '',
          r.totalTime ? `Total time: ${isoMinutes(r.totalTime)}` : '',
          `Source: ${siteName}`,
          '', 'Ingredients:', ...r.recipeIngredient.map((i) => `- ${decodeEntities(i)}`),
          '', 'Instructions:', ...instructionsToText(r.recipeInstructions).map((t) => decodeEntities(t)),
        ];
        return { text: lines.filter((l) => l !== '').join('\n'), imageUrl: imageUrl(r.image), siteName };
      }
    } catch { /* ignore bad JSON-LD */ }
  }

  // 2) fall back to visible text
  const og = html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i);
  const body = html
    .replace(/<(script|style|noscript|svg|nav|footer|header|aside|form|iframe)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>|<\/(p|li|h\d|div|tr)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');
  const text = decodeEntities(body).replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim().slice(0, 60000);
  if (text.length < 200) throw new Error('BLOCKED: Could not read a recipe from that page. Paste the recipe text instead.');
  return { text: `Source: ${siteName}\n\n${text}`, imageUrl: og?.[1] ?? null, siteName };
}

// ---------------- Saving ----------------

export async function saveDraft(db: SupabaseClient, r: ExtractedRecipe, meta: {
  source_type: 'url' | 'text' | 'image'; source_url?: string | null; source_text?: string | null; hero_photo_path?: string | null;
}): Promise<string> {
  const tag_notes: Record<string, string> = {};
  for (const n of r.tag_notes ?? []) tag_notes[n.tag] = n.note;
  const { data, error } = await db.from('recipes').insert({
    title: r.title || 'Untitled recipe',
    description: r.description ?? null,
    source_type: meta.source_type,
    source_url: meta.source_url ?? null,
    source_name: r.source_name ?? null,
    source_text: meta.source_text ?? null,
    servings: r.servings && r.servings > 0 ? r.servings : 4,
    prep_min: r.prep_min ?? null,
    cook_min: r.cook_min ?? null,
    total_min: r.total_min ?? (r.prep_min || r.cook_min ? (r.prep_min ?? 0) + (r.cook_min ?? 0) : null),
    steps: (r.steps ?? []).map((s) => ({ text: s.text, section: s.section ?? null })),
    notes: r.notes ?? null,
    tags: r.tags ?? [],
    tag_notes,
    warnings: r.warnings ?? [],
    hero_photo_path: meta.hero_photo_path ?? null,
    status: 'draft',
    macro_status: 'pending',
  }).select('id').single();
  if (error) throw new Error(error.message);
  const rows = (r.ingredients ?? []).map((i, idx) => ({
    recipe_id: data.id, position: idx, raw_text: i.raw_text, quantity: i.quantity ?? null,
    quantity_max: i.quantity_max ?? null, unit: canonicalUnit(i.unit), item: i.item ?? i.raw_text,
    prep_note: i.prep_note ?? null, group_label: i.group_label ?? null, is_optional: !!i.is_optional,
  }));
  if (rows.length) {
    const { error: e2 } = await db.from('recipe_ingredients').insert(rows);
    if (e2) throw new Error(e2.message);
  }
  return data.id;
}

export async function storeRemoteImage(db: SupabaseClient, url: string): Promise<string | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const type = res.headers.get('content-type') ?? 'image/jpeg';
    if (!type.startsWith('image/')) return null;
    const blob = await res.blob();
    if (blob.size > 8_000_000) return null;
    const ext = type.includes('png') ? 'png' : type.includes('webp') ? 'webp' : 'jpg';
    const path = `imported/${crypto.randomUUID()}.${ext}`;
    const { error } = await db.storage.from('recipe-photos').upload(path, blob, { contentType: type });
    return error ? null : path;
  } catch { return null; }
}

export async function imagesToBlocks(db: SupabaseClient, paths: string[]): Promise<ContentBlock[]> {
  const blocks: ContentBlock[] = [];
  for (const [i, p] of paths.entries()) {
    const img = await downloadBase64(db, 'import-uploads', p);
    blocks.push({ type: 'text', text: `Screenshot ${i + 1} of ${paths.length}:` });
    blocks.push({ type: 'image', source: { type: 'base64', media_type: img.media_type, data: img.data } });
  }
  return blocks;
}
