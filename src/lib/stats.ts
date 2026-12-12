import type { CookLog, Person, Rating, Recipe } from './types';

export interface RecipeStats {
  cookCount: number;
  lastCooked: string | null;
  latest: Record<string, Rating>; // person_id -> latest non-absent rating
}

export function buildStats(recipes: Recipe[], logs: CookLog[]): Map<string, RecipeStats> {
  const map = new Map<string, RecipeStats>();
  for (const r of recipes) map.set(r.id, { cookCount: 0, lastCooked: null, latest: {} });
  const sorted = [...logs].sort((a, b) => (a.cooked_on < b.cooked_on ? -1 : a.cooked_on > b.cooked_on ? 1 : a.created_at.localeCompare(b.created_at)));
  for (const l of sorted) {
    const s = map.get(l.recipe_id);
    if (!s) continue;
    s.cookCount++;
    s.lastCooked = l.cooked_on;
    for (const rx of l.reactions ?? []) if (rx.rating !== 'absent') s.latest[rx.person_id] = rx.rating;
  }
  return map;
}

export function familyMembers(people: Person[]) {
  return people.filter((p) => p.active && !p.is_guest).sort((a, b) => a.sort_order - b.sort_order);
}

export function everyoneLiked(s: RecipeStats | undefined, people: Person[]): boolean {
  if (!s || !s.cookCount) return false;
  const fam = familyMembers(people);
  return fam.length > 0 && fam.every((p) => s.latest[p.id] === 'liked');
}

export function kidApproved(s: RecipeStats | undefined, people: Person[]): boolean {
  if (!s || !s.cookCount) return false;
  const kids = familyMembers(people).filter((p) => !p.is_adult);
  return kids.length > 0 && kids.every((p) => s.latest[p.id] === 'liked');
}

export const RATING_CYCLE: Rating[] = ['liked', 'meh', 'disliked', 'absent'];
export const RATING_EMOJI: Record<Rating, string> = { liked: '👍', meh: '😐', disliked: '👎', absent: '—' };
export const RATING_LABEL: Record<Rating, string> = { liked: 'Liked it', meh: 'Meh', disliked: "Didn't eat it", absent: 'Not there' };
