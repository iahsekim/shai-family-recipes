// Single Edge Function with actions. Deploy: supabase functions deploy api
import { adminClient, corsHeaders, json, requireUser } from '../_shared/supa.ts';
import { extractRecipe, fetchRecipeUrl, imagesToBlocks, saveDraft, storeRemoteImage } from '../_shared/extract.ts';
import { computeMacros } from '../_shared/macros.ts';
import { claudeTool, HAIKU } from '../_shared/claude.ts';
import { ALL_TAGS, TAG_DIMENSIONS } from '../_shared/vocab.ts';
import { searchFoods, getFood } from '../_shared/usda.ts';

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void };

function background(p: Promise<unknown>) {
  const wrapped = p.catch((e) => console.error(e));
  try { EdgeRuntime.waitUntil(wrapped); } catch { /* local dev */ }
}

// ---------- import job ----------
async function runImport(jobId: string) {
  const db = adminClient();
  const { data: job, error } = await db.from('import_jobs').select('*').eq('id', jobId).single();
  if (error || !job) throw new Error('Job not found');
  await db.from('import_jobs').update({ status: 'processing', error: null }).eq('id', jobId);
  try {
    let recipeId: string;
    if (job.input_type === 'url') {
      const page = await fetchRecipeUrl(job.input_url);
      const r = await extractRecipe([{ type: 'text', text: page.text }]);
      if (!r.found_recipe) throw new Error('No recipe found on that page. Paste the recipe text instead.');
      const hero = page.imageUrl ? await storeRemoteImage(db, page.imageUrl) : null;
      recipeId = await saveDraft(db, { ...r, source_name: r.source_name ?? page.siteName }, {
        source_type: 'url', source_url: job.input_url, source_text: page.text.slice(0, 20000), hero_photo_path: hero,
      });
    } else if (job.input_type === 'image') {
      const blocks = await imagesToBlocks(db, job.input_paths);
      const r = await extractRecipe(blocks);
      if (!r.found_recipe) throw new Error('No recipe found in these screenshots.');
      recipeId = await saveDraft(db, r, { source_type: 'image', source_text: null });
    } else {
      const r = await extractRecipe([{ type: 'text', text: job.input_text ?? '' }]);
      if (!r.found_recipe) throw new Error('No recipe found in that text.');
      recipeId = await saveDraft(db, r, { source_type: 'text', source_text: job.input_text });
    }
    await db.from('import_jobs').update({ recipe_id: recipeId }).eq('id', jobId);
    try { await computeMacros(db, recipeId); } catch (e) { console.error('macros', e); }
    await db.from('import_jobs').update({ status: 'needs_review' }).eq('id', jobId);
  } catch (e) {
    const msg = String((e as Error).message ?? e).replace(/^BLOCKED: /, '');
    await db.from('import_jobs').update({ status: 'failed', error: msg.slice(0, 500) }).eq('id', jobId);
  }
}

// ---------- tags ----------
async function suggestTags(recipeId: string) {
  const db = adminClient();
  const { data: r } = await db.from('recipes').select('title, description, servings, total_min, steps, macros_per_serving').eq('id', recipeId).single();
  const { data: ings } = await db.from('recipe_ingredients').select('raw_text').eq('recipe_id', recipeId).order('position');
  if (!r) throw new Error('Recipe not found');
  const text = `Title: ${r.title}\nServings: ${r.servings}\nTotal time: ${r.total_min ?? '?'} min\n` +
    `Macros per serving: ${JSON.stringify(r.macros_per_serving ?? {})}\nIngredients:\n${(ings ?? []).map((i) => `- ${i.raw_text}`).join('\n')}\n` +
    `Steps:\n${(r.steps ?? []).map((s: { text: string }) => s.text).join('\n')}`;
  return await claudeTool<{ tags: string[]; tag_notes: { tag: string; note: string }[] }>({
    model: HAIKU,
    system: `Tag a family recipe. Allowed tags by dimension: ${JSON.stringify(TAG_DIMENSIONS)}.
Diet tags only if the recipe qualifies as written; for gluten-free and low FODMAP check every ingredient. If it is close, leave the tag off and add a tag_note naming the problem ingredients and swaps. "high protein" = 25 g+ protein per serving.`,
    content: [{ type: 'text', text }],
    toolName: 'tags', toolDescription: 'Recipe tags',
    schema: {
      type: 'object', required: ['tags', 'tag_notes'],
      properties: {
        tags: { type: 'array', items: { type: 'string', enum: ALL_TAGS } },
        tag_notes: { type: 'array', items: { type: 'object', required: ['tag', 'note'], properties: { tag: { type: 'string' }, note: { type: 'string' } } } },
      },
    },
    maxTokens: 1500,
  });
}

// ---------- plain-English search ----------
async function askSearch(query: string, people: string[]) {
  const today = new Date().toISOString().slice(0, 10);
  return await claudeTool<Record<string, unknown>>({
    model: HAIKU,
    system: `Convert a family's recipe search into filters. Today is ${today}. Family members: ${people.join(', ')}. Kids are everyone except the adults Mike and Katherine. Allowed tags: ${ALL_TAGS.join(', ')}. Only set filters the query asks for.`,
    content: [{ type: 'text', text: query }],
    toolName: 'filters', toolDescription: 'Search filters',
    schema: {
      type: 'object',
      properties: {
        text: { type: ['string', 'null'], description: 'Free-text words to match in title/ingredients/notes (ingredients like "chicken zucchini")' },
        tags: { type: 'array', items: { type: 'string', enum: ALL_TAGS }, description: 'All must match' },
        max_total_min: { type: ['integer', 'null'] },
        min_protein_g: { type: ['number', 'null'] },
        max_calories: { type: ['number', 'null'] },
        liked_by: { type: 'array', items: { type: 'string', enum: people } },
        everyone_liked: { type: 'boolean' },
        kid_approved: { type: 'boolean' },
        not_cooked_in_days: { type: ['integer', 'null'] },
        never_cooked: { type: 'boolean' },
        want_to_try: { type: 'boolean' },
      },
    },
    maxTokens: 600,
  });
}

// ---------- screenshot grouping ----------
async function groupScreenshots(images: string[]) {
  const content = images.flatMap((b64, i) => [
    { type: 'text' as const, text: `Image ${i}:` },
    { type: 'image' as const, source: { type: 'base64' as const, media_type: 'image/jpeg', data: b64 } },
  ]);
  const r = await claudeTool<{ groups: number[][] }>({
    model: HAIKU,
    system: 'These are screenshots of recipes in upload order. Group consecutive images that belong to the same recipe (a recipe continues until a new recipe title appears). Every image index must appear exactly once.',
    content,
    toolName: 'group', toolDescription: 'Image groups',
    schema: { type: 'object', required: ['groups'], properties: { groups: { type: 'array', items: { type: 'array', items: { type: 'integer' } } } } },
    maxTokens: 1000,
  });
  // sanitize: every index once, in order
  const seen = new Set<number>();
  const groups = r.groups.map((g) => g.filter((i) => i >= 0 && i < images.length && !seen.has(i) && (seen.add(i), true))).filter((g) => g.length);
  for (let i = 0; i < images.length; i++) if (!seen.has(i)) groups.push([i]);
  return groups.sort((a, b) => a[0] - b[0]);
}

// ---------- USDA manual match ----------
async function linkFood(groceryItemId: string, fdcId: number) {
  const db = adminClient();
  const food = await getFood(fdcId);
  const { data: g } = await db.from('grocery_items').select('unit_grams').eq('id', groceryItemId).single();
  await db.from('grocery_items').update({
    fdc_id: food.fdcId, fdc_description: food.description, nutrients_per_100g: food.nutrients,
    unit_grams: { ...food.unitGrams, ...(g?.unit_grams ?? {}) },
  }).eq('id', groceryItemId);
  return food;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (!(await requireUser(req))) return json({ error: 'Not signed in' }, 401);
  try {
    const body = await req.json();
    switch (body.action) {
      case 'process-import':
        background(runImport(body.job_id));
        return json({ ok: true }, 202);
      case 'recalc-macros': {
        const db = adminClient();
        await db.from('recipes').update({ macro_status: 'processing' }).eq('id', body.recipe_id);
        background(computeMacros(db, body.recipe_id));
        return json({ ok: true }, 202);
      }
      case 'suggest-tags':
        return json(await suggestTags(body.recipe_id));
      case 'ask':
        return json(await askSearch(String(body.query ?? ''), body.people ?? []));
      case 'group-screenshots':
        return json({ groups: await groupScreenshots(body.images ?? []) });
      case 'usda-search':
        return json({ results: await searchFoods(String(body.query ?? ''), 12) });
      case 'usda-link':
        return json(await linkFood(body.grocery_item_id, Number(body.fdc_id)));
      default:
        return json({ error: 'Unknown action' }, 400);
    }
  } catch (e) {
    return json({ error: String((e as Error).message ?? e) }, 500);
  }
});
