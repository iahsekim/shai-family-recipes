// Macro pipeline: Claude reads ingredients and picks USDA matches; all arithmetic happens in code.
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { claudeTool, HAIKU } from './claude.ts';
import { searchFoods, getFood, round, EMPTY_NUTRIENTS, type Nutrients, type FdcCandidate } from './usda.ts';
import { gramsFor, canonicalUnit } from './units.ts';
import { SECTIONS, STORES } from './vocab.ts';

interface Ingredient {
  id: string; raw_text: string; quantity: number | null; quantity_max: number | null; unit: string | null;
  item: string | null; grams: number | null; grams_manual: boolean; grocery_item_id: string | null;
}
interface GroceryItem {
  id: string; name: string; fdc_id: number | null; fdc_description: string | null;
  nutrients_per_100g: Nutrients | null; unit_grams: Record<string, number>;
}

interface Normalized {
  index: number; grocery_name: string; usda_query: string; exclude: boolean; exclude_reason?: string | null;
  est_grams: number | null; section: string; default_store: string; is_pantry_staple: boolean;
}

const NORMALIZE_SCHEMA = {
  type: 'object', required: ['items'],
  properties: {
    items: {
      type: 'array',
      items: {
        type: 'object',
        required: ['index', 'grocery_name', 'usda_query', 'exclude', 'est_grams', 'section', 'default_store', 'is_pantry_staple'],
        properties: {
          index: { type: 'integer' },
          grocery_name: { type: 'string', description: 'Short lowercase shopping-list name, singular, no prep words: "zucchini", "boneless skinless chicken thighs", "canned chickpeas", "feta cheese"' },
          usda_query: { type: 'string', description: 'Search phrase for USDA FoodData Central in its style, e.g. "squash summer zucchini raw", "chicken thigh meat only raw", "chickpeas canned drained"' },
          exclude: { type: 'boolean', description: 'true for water, ice, "salt/pepper to taste", cooking spray, garnish with no amount, or optional serving suggestions' },
          exclude_reason: { type: ['string', 'null'] },
          est_grams: { type: ['number', 'null'], description: 'Your best estimate of the total grams for the amount on this line (edible portion), used only as a fallback' },
          section: { type: 'string', enum: [...SECTIONS] },
          default_store: { type: 'string', enum: [...STORES], description: 'Usually "any"; "costco" only for typical bulk buys' },
          is_pantry_staple: { type: 'boolean', description: 'Oils, salt, common dried spices, flour, sugar, vinegar, baking basics' },
        },
      },
    },
  },
};

const CHOOSE_SCHEMA = {
  type: 'object', required: ['choices'],
  properties: {
    choices: {
      type: 'array',
      items: {
        type: 'object', required: ['query_index', 'candidate', 'confidence'],
        properties: {
          query_index: { type: 'integer' },
          candidate: { type: 'integer', description: 'Index of the best candidate, or -1 if none is a reasonable match' },
          confidence: { type: 'number', description: '0–1. 0.9+ exact food and form; 0.7 close substitute; below 0.5 poor' },
        },
      },
    },
  },
};

async function pool<T, R>(items: T[], limit: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) { const idx = i++; out[idx] = await fn(items[idx]); }
  }));
  return out;
}

export async function computeMacros(db: SupabaseClient, recipeId: string): Promise<void> {
  await db.from('recipes').update({ macro_status: 'processing' }).eq('id', recipeId);
  try {
    const { data: recipe, error } = await db.from('recipes').select('id, servings').eq('id', recipeId).single();
    if (error) throw new Error(error.message);
    const { data: ingRows } = await db.from('recipe_ingredients').select('*').eq('recipe_id', recipeId).order('position');
    const ings = (ingRows ?? []) as Ingredient[];
    if (!ings.length) {
      await db.from('recipes').update({ macro_status: 'needs_review', macro_notes: 'No ingredients yet.' }).eq('id', recipeId);
      return;
    }

    // 1) Normalize every line
    const norm = await claudeTool<{ items: Normalized[] }>({
      model: HAIKU,
      system: 'You prepare recipe ingredients for nutrition lookup in the USDA FoodData Central database and for a grocery list. Respond only through the tool.',
      content: [{
        type: 'text',
        text: ings.map((g, i) => `${i}. ${g.raw_text}  [parsed: qty=${g.quantity ?? '-'}${g.quantity_max ? `-${g.quantity_max}` : ''} unit=${g.unit ?? '-'} item=${g.item ?? '-'}]`).join('\n'),
      }],
      toolName: 'normalize', toolDescription: 'Normalized ingredient list', schema: NORMALIZE_SCHEMA, maxTokens: 4000,
    });
    const byIndex = new Map(norm.items.map((n) => [n.index, n]));

    // 2) Find or create grocery items
    const names = [...new Set(norm.items.map((n) => n.grocery_name.trim().toLowerCase()))];
    const { data: existing } = await db.from('grocery_items').select('*').in('name', names);
    const grocery = new Map<string, GroceryItem>((existing ?? []).map((g: GroceryItem) => [g.name, g]));

    const missing = names.filter((n) => !grocery.has(n));
    if (missing.length) {
      const rows = missing.map((name) => {
        const n = norm.items.find((x) => x.grocery_name.trim().toLowerCase() === name)!;
        return { name, section: n.section, default_store: n.default_store, is_pantry_staple: n.is_pantry_staple };
      });
      const { data: created } = await db.from('grocery_items').upsert(rows, { onConflict: 'name' }).select('*');
      for (const g of (created ?? []) as GroceryItem[]) grocery.set(g.name, g);
    }

    // 3) USDA search for grocery items without nutrition data (skip excluded-only items)
    const needLookup = new Map<string, string>(); // grocery name -> usda query
    for (const n of norm.items) {
      const name = n.grocery_name.trim().toLowerCase();
      const g = grocery.get(name);
      if (!n.exclude && g && !g.nutrients_per_100g && !needLookup.has(name)) needLookup.set(name, n.usda_query);
    }
    const lookupNames = [...needLookup.keys()];
    const candidates = await pool(lookupNames, 4, async (name) => {
      try { return await searchFoods(needLookup.get(name)!); } catch { return [] as FdcCandidate[]; }
    });

    // 4) Let Claude choose the best candidate for each
    const confidenceByName = new Map<string, number>();
    if (lookupNames.length) {
      const prompt = lookupNames.map((name, qi) => {
        const c = candidates[qi];
        return `Query ${qi}: "${name}" (searched: ${needLookup.get(name)})\n` +
          (c.length ? c.map((x, ci) => `  ${ci}. ${x.description} [${x.dataType}]`).join('\n') : '  (no results)');
      }).join('\n\n');
      const chosen = await claudeTool<{ choices: { query_index: number; candidate: number; confidence: number }[] }>({
        model: HAIKU,
        system: 'Pick the USDA food that best matches each grocery ingredient as it would be bought and used in a home recipe (raw unless the ingredient is canned, cooked, or prepared). Prefer generic foods over specific brands or dishes.',
        content: [{ type: 'text', text: prompt }],
        toolName: 'choose', toolDescription: 'Chosen matches', schema: CHOOSE_SCHEMA, maxTokens: 2000,
      });

      const picks = chosen.choices
        .filter((c) => c.candidate >= 0 && candidates[c.query_index]?.[c.candidate])
        .map((c) => ({ name: lookupNames[c.query_index], fdc: candidates[c.query_index][c.candidate], confidence: c.confidence }));

      await pool(picks, 4, async (p) => {
        try {
          const food = await getFood(p.fdc.fdcId);
          const g = grocery.get(p.name)!;
          const unit_grams = { ...food.unitGrams, ...(g.unit_grams ?? {}) };
          const { data: upd } = await db.from('grocery_items').update({
            fdc_id: food.fdcId, fdc_description: food.description, nutrients_per_100g: food.nutrients, unit_grams,
          }).eq('id', g.id).select('*').single();
          if (upd) grocery.set(p.name, upd as GroceryItem);
          confidenceByName.set(p.name, p.confidence);
        } catch { /* leave unmatched */ }
      });
    }

    // 5) Compute grams + nutrients per line
    const total: Nutrients = { ...EMPTY_NUTRIENTS };
    let flagged = 0;
    const flaggedNames: string[] = [];
    for (const [i, ing] of ings.entries()) {
      const n = byIndex.get(i);
      const name = n?.grocery_name.trim().toLowerCase();
      const g = name ? grocery.get(name) : undefined;
      const update: Record<string, unknown> = { grocery_item_id: g?.id ?? null };

      if (n?.exclude) {
        Object.assign(update, { excluded_from_macros: true, match_note: n.exclude_reason ?? 'Not counted', match_confidence: 1 });
        if (!ing.grams_manual) update.grams = null;
        await db.from('recipe_ingredients').update(update).eq('id', ing.id);
        continue;
      }
      update.excluded_from_macros = false;

      let grams = ing.grams_manual ? ing.grams : null;
      let confidence = g?.fdc_id ? (confidenceByName.get(name!) ?? 0.9) : 0;
      let note = g?.fdc_description ? `USDA: ${g.fdc_description}` : 'No USDA match';

      if (!ing.grams_manual) {
        const qty = ing.quantity != null && ing.quantity_max != null ? (ing.quantity + ing.quantity_max) / 2 : ing.quantity ?? (ing.unit ? 1 : null);
        grams = gramsFor(qty, canonicalUnit(ing.unit), g?.unit_grams ?? {});
        if (grams == null && n?.est_grams) {
          grams = n.est_grams;
          confidence = Math.min(confidence, 0.6);
          note += ' · weight estimated';
        }
      }
      if (grams == null) { confidence = 0; note += ' · no weight'; }

      if (grams != null && g?.nutrients_per_100g) {
        const per = g.nutrients_per_100g;
        for (const k of Object.keys(total) as (keyof Nutrients)[]) total[k] += (per[k] ?? 0) * grams / 100;
      }
      if (confidence < 0.7) { flagged++; flaggedNames.push(ing.item ?? ing.raw_text); }

      Object.assign(update, { grams: grams != null ? round(grams, 1) : null, match_confidence: round(confidence, 2), match_note: note });
      await db.from('recipe_ingredients').update(update).eq('id', ing.id);
    }

    const servings = Number(recipe.servings) > 0 ? Number(recipe.servings) : 1;
    const totalR: Nutrients = {
      calories: round(total.calories, 0), protein_g: round(total.protein_g), carbs_g: round(total.carbs_g),
      fat_g: round(total.fat_g), fiber_g: round(total.fiber_g), sugar_g: round(total.sugar_g), sodium_mg: round(total.sodium_mg, 0),
    };
    const per: Nutrients = {
      calories: round(total.calories / servings, 0), protein_g: round(total.protein_g / servings), carbs_g: round(total.carbs_g / servings),
      fat_g: round(total.fat_g / servings), fiber_g: round(total.fiber_g / servings), sugar_g: round(total.sugar_g / servings),
      sodium_mg: round(total.sodium_mg / servings, 0),
    };
    await db.from('recipes').update({
      macros_total: totalR,
      macros_per_serving: per,
      macro_status: flagged ? 'needs_review' : 'complete',
      macro_notes: flagged ? `Check ${flagged} ingredient${flagged > 1 ? 's' : ''}: ${flaggedNames.slice(0, 5).join(', ')}` : null,
    }).eq('id', recipeId);
  } catch (e) {
    await db.from('recipes').update({ macro_status: 'failed', macro_notes: String((e as Error).message).slice(0, 300) }).eq('id', recipeId);
    throw e;
  }
}
