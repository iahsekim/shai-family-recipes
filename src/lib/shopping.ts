import { combineAmounts, formatAmount } from '../../supabase/functions/_shared/units';
import type { Section, Store } from '../../supabase/functions/_shared/vocab';
import type { GroceryItem, Recipe } from './types';

export interface PlannedRecipe { recipe: Recipe; servings: number }

export interface BuiltItem {
  grocery_item_id: string | null;
  name: string;
  display_qty: string;
  section: Section;
  store: Store;
  is_pantry_staple: boolean;
  source_recipes: SourceLine[];
}

export interface SourceLine { recipe_id: string; title: string; text: string; qty: number | null; unit: string | null }

export function scaleFactor(recipe: Recipe, servings: number): number {
  const base = Number(recipe.servings) > 0 ? Number(recipe.servings) : 1;
  return servings / base;
}

/** Scale, merge and group ingredients from many recipes into one shopping list. */
export function buildShoppingList(planned: PlannedRecipe[], grocery: Map<string, GroceryItem>): BuiltItem[] {
  const groups = new Map<string, { name: string; gid: string | null; lines: { qty: number | null; unit: string | null }[]; sources: BuiltItem['source_recipes'] }>();
  for (const { recipe, servings } of planned) {
    const f = scaleFactor(recipe, servings);
    for (const ing of recipe.recipe_ingredients ?? []) {
      const g = ing.grocery_item_id ? grocery.get(ing.grocery_item_id) : undefined;
      const name = (g?.name ?? ing.item ?? ing.raw_text).trim().toLowerCase();
      const key = g?.id ?? `t:${name}`;
      const qty = ing.quantity != null ? (ing.quantity_max != null ? ing.quantity_max : ing.quantity) * f : null;
      if (!groups.has(key)) groups.set(key, { name, gid: g?.id ?? null, lines: [], sources: [] });
      const grp = groups.get(key)!;
      grp.lines.push({ qty, unit: ing.unit });
      grp.sources.push({ recipe_id: recipe.id, title: recipe.title, text: qty != null ? `${formatAmount(qty, ing.unit)} ${ing.item ?? ''}`.trim() : ing.raw_text, qty, unit: ing.unit });
    }
  }
  const out: BuiltItem[] = [];
  for (const grp of groups.values()) {
    const g = grp.gid ? grocery.get(grp.gid) : undefined;
    out.push({
      grocery_item_id: grp.gid,
      name: grp.name,
      display_qty: combineAmounts(grp.lines),
      section: g?.section ?? 'other',
      store: g?.default_store ?? 'any',
      is_pantry_staple: g?.is_pantry_staple ?? false,
      source_recipes: grp.sources,
    });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}
