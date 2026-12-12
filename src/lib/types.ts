import type { Meal, Section, Store } from '../../supabase/functions/_shared/vocab';

export type Rating = 'liked' | 'meh' | 'disliked' | 'absent';
export type MacroStatus = 'pending' | 'processing' | 'complete' | 'needs_review' | 'failed';

export interface Macros {
  calories: number; protein_g: number; carbs_g: number; fat_g: number;
  fiber_g: number; sugar_g: number; sodium_mg: number;
}

export interface Person {
  id: string; name: string; sort_order: number; is_adult: boolean; is_guest: boolean; active: boolean;
}

export interface Ingredient {
  id: string; recipe_id: string; position: number; group_label: string | null; raw_text: string;
  quantity: number | null; quantity_max: number | null; unit: string | null; item: string | null;
  prep_note: string | null; is_optional: boolean; grocery_item_id: string | null; grams: number | null;
  grams_manual: boolean; excluded_from_macros: boolean; match_confidence: number | null; match_note: string | null;
}

export interface Step { text: string; section?: string | null }

export interface Recipe {
  id: string; title: string; description: string | null; source_type: 'url' | 'text' | 'image' | 'manual';
  source_url: string | null; source_name: string | null; source_text: string | null;
  servings: number; prep_min: number | null; cook_min: number | null; total_min: number | null;
  steps: Step[]; notes: string | null; tags: string[]; tag_notes: Record<string, string>;
  want_to_try: boolean; hero_photo_path: string | null;
  macros_per_serving: Macros | null; macros_total: Macros | null; macro_status: MacroStatus; macro_notes: string | null;
  status: 'draft' | 'active' | 'archived'; parent_recipe_id: string | null; warnings: string[];
  created_at: string; updated_at: string;
  recipe_ingredients?: Ingredient[];
}

export interface Reaction { cook_log_id: string; person_id: string; rating: Rating }

export interface CookLog {
  id: string; recipe_id: string; cooked_on: string; servings_made: number | null; note: string | null;
  tweaks: string | null; photo_path: string | null; created_at: string; reactions?: Reaction[];
}

export interface GroceryItem {
  id: string; name: string; section: Section; default_store: Store; is_pantry_staple: boolean;
  fdc_id: number | null; fdc_description: string | null;
}

export interface MealPlanEntry {
  id: string; plan_date: string; meal: Meal; recipe_id: string; servings: number; note: string | null;
}

export interface ShoppingList {
  id: string; name: string; date_from: string | null; date_to: string | null; archived: boolean; created_at: string;
}

export interface ShoppingListItem {
  id: string; list_id: string; grocery_item_id: string | null; name: string; display_qty: string | null;
  section: Section; store: Store; is_pantry_staple: boolean; checked: boolean; checked_at: string | null;
  is_manual: boolean; source_recipes: { recipe_id: string; title: string; text: string; qty: number | null; unit: string | null }[]; sort_order: number;
}

export interface ImportJob {
  id: string; batch_id: string | null; status: 'queued' | 'processing' | 'needs_review' | 'done' | 'failed';
  input_type: 'url' | 'text' | 'image' | 'manual'; input_paths: string[]; input_text: string | null; input_url: string | null;
  recipe_id: string | null; error: string | null; created_at: string; updated_at: string;
}
