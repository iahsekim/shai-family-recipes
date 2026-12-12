import { supabase } from './supabase';
import { buildShoppingList, type PlannedRecipe } from './shopping';
import { combineAmounts } from '../../supabase/functions/_shared/units';
import type { GroceryItem, ShoppingListItem } from './types';

/** Add scaled recipe ingredients to a list, merging with items already on it. */
export async function addToList(listId: string, planned: PlannedRecipe[], grocery: Map<string, GroceryItem>) {
  const built = buildShoppingList(planned, grocery);
  const { data: existingRows } = await supabase.from('shopping_list_items').select('*').eq('list_id', listId);
  const existing = (existingRows ?? []) as ShoppingListItem[];
  const inserts: Record<string, unknown>[] = [];
  for (const b of built) {
    const match = existing.find((e) => !e.is_manual && !e.checked &&
      ((b.grocery_item_id && e.grocery_item_id === b.grocery_item_id) || (!b.grocery_item_id && e.name === b.name)));
    if (match) {
      const sources = [...(match.source_recipes ?? []), ...b.source_recipes];
      await supabase.from('shopping_list_items').update({
        source_recipes: sources,
        display_qty: combineAmounts(sources.map((s) => ({ qty: s.qty ?? null, unit: s.unit ?? null }))),
      }).eq('id', match.id);
    } else {
      inserts.push({ list_id: listId, ...b });
    }
  }
  if (inserts.length) {
    const { error } = await supabase.from('shopping_list_items').insert(inserts);
    if (error) throw new Error(error.message);
  }
}

export async function createList(name: string, date_from?: string | null, date_to?: string | null): Promise<string> {
  const { data, error } = await supabase.from('shopping_lists').insert({ name, date_from: date_from ?? null, date_to: date_to ?? null }).select('id').single();
  if (error) throw new Error(error.message);
  return data.id;
}
