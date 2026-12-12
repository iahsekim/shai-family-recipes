import { describe, it, expect } from 'vitest';
import { buildShoppingList } from '../src/lib/shopping';
import type { GroceryItem, Recipe } from '../src/lib/types';

const gi = (id: string, name: string, section = 'produce'): GroceryItem => ({ id, name, section: section as any, default_store: 'any', is_pantry_staple: false, fdc_id: null, fdc_description: null });
const ing = (gid: string | null, quantity: number | null, unit: string | null, item: string) => ({ id: Math.random().toString(), recipe_id: '', position: 0, group_label: null, raw_text: item, quantity, quantity_max: null, unit, item, prep_note: null, is_optional: false, grocery_item_id: gid, grams: null, grams_manual: false, excluded_from_macros: false, match_confidence: null, match_note: null });
const rec = (id: string, servings: number, ings: any[]) => ({ id, title: id, servings, recipe_ingredients: ings } as unknown as Recipe);

describe('shopping list', () => {
  it('scales and merges across recipes', () => {
    const grocery = new Map([['on', gi('on', 'yellow onion')], ['oil', gi('oil', 'olive oil', 'pantry')]]);
    const a = rec('A', 4, [ing('on', 1, null, 'onion'), ing('oil', 2, 'tbsp', 'olive oil')]);
    const b = rec('B', 2, [ing('on', 1, 'cup', 'chopped onion'), ing('oil', 0.25, 'cup', 'olive oil'), ing(null, 2, 'clove', 'garlic')]);
    const out = buildShoppingList([{ recipe: a, servings: 8 }, { recipe: b, servings: 2 }], grocery);
    const by = Object.fromEntries(out.map((o) => [o.name, o]));
    expect(by['yellow onion'].display_qty).toBe('2 + 1 cup');
    expect(by['olive oil'].display_qty).toBe('½ cup');   // 4 tbsp + 1/4 cup
    expect(by['olive oil'].section).toBe('pantry');
    expect(by['garlic'].display_qty).toBe('2 cloves');
    expect(by['yellow onion'].source_recipes).toHaveLength(2);
  });
});
