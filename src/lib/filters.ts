import type { Person, Recipe } from './types';
import { everyoneLiked, kidApproved, type RecipeStats } from './stats';
import { daysBetween, todayISO } from './dates';

export interface Filters {
  text?: string | null;
  tags?: string[];
  max_total_min?: number | null;
  min_protein_g?: number | null;
  max_calories?: number | null;
  liked_by?: string[];        // person names
  everyone_liked?: boolean;
  kid_approved?: boolean;
  not_cooked_in_days?: number | null;
  never_cooked?: boolean;
  want_to_try?: boolean;
}

export function isEmpty(f: Filters): boolean {
  return !f.text && !f.tags?.length && !f.max_total_min && !f.min_protein_g && !f.max_calories && !f.liked_by?.length &&
    !f.everyone_liked && !f.kid_approved && !f.not_cooked_in_days && !f.never_cooked && !f.want_to_try;
}

export function haystack(r: Recipe): string {
  return [r.title, r.description, r.notes, r.source_name, ...(r.tags ?? []),
    ...(r.recipe_ingredients ?? []).map((i) => `${i.item ?? ''} ${i.raw_text}`)].join(' ').toLowerCase();
}

export function applyFilters(recipes: Recipe[], stats: Map<string, RecipeStats>, people: Person[], f: Filters): Recipe[] {
  const words = (f.text ?? '').toLowerCase().split(/[\s,]+/).filter(Boolean);
  const likedIds = (f.liked_by ?? []).map((n) => people.find((p) => p.name.toLowerCase() === n.toLowerCase())?.id).filter(Boolean) as string[];
  const today = todayISO();
  return recipes.filter((r) => {
    const s = stats.get(r.id);
    if (words.length) { const h = haystack(r); if (!words.every((w) => h.includes(w))) return false; }
    if (f.tags?.length && !f.tags.every((t) => r.tags.includes(t))) return false;
    if (f.max_total_min && !(r.total_min && r.total_min <= f.max_total_min)) return false;
    if (f.min_protein_g && !((r.macros_per_serving?.protein_g ?? 0) >= f.min_protein_g)) return false;
    if (f.max_calories && !(r.macros_per_serving && r.macros_per_serving.calories <= f.max_calories)) return false;
    if (likedIds.length && !likedIds.every((id) => s?.latest[id] === 'liked')) return false;
    if (f.everyone_liked && !everyoneLiked(s, people)) return false;
    if (f.kid_approved && !kidApproved(s, people)) return false;
    if (f.never_cooked && s?.cookCount) return false;
    if (f.want_to_try && !r.want_to_try) return false;
    if (f.not_cooked_in_days) {
      if (!s?.lastCooked) return false;
      if (daysBetween(s.lastCooked, today) < f.not_cooked_in_days) return false;
    }
    return true;
  });
}
