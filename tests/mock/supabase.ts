/* Dev-only in-memory stand-in for Supabase, used for visual QA (vite --config vite.mock.config.ts). */
type Row = Record<string, any>;
const uid = () => crypto.randomUUID();
const today = new Date(); const iso = (d: Date) => d.toISOString().slice(0, 10);
const daysAgo = (n: number) => { const d = new Date(today); d.setDate(d.getDate() - n); return iso(d); };

const people = ['Mike', 'Katherine', 'Eli', 'Isla', 'Olive', 'Guest'].map((name, i) => ({ id: `p${i}`, name, sort_order: i + 1, is_adult: i < 2 || i === 5, is_guest: i === 5, active: true }));
const g = (name: string, section: string, store = 'any', pantry = false) => ({ id: `g-${name}`, name, section, default_store: store, is_pantry_staple: pantry, fdc_id: 1, fdc_description: name });
const grocery = [g('chicken thighs', 'meat_seafood', 'costco'), g('zucchini', 'produce'), g('lemon', 'produce'), g('olive oil', 'pantry', 'any', true), g('feta cheese', 'dairy_eggs'), g('garlic', 'produce'), g('salt', 'spices', 'any', true), g('orzo', 'pantry')];
const m = (c: number, p: number) => ({ calories: c, protein_g: p, carbs_g: 30, fat_g: 14, fiber_g: 4, sugar_g: 5, sodium_mg: 620 });
const recipe = (id: string, title: string, tags: string[], extra: Row = {}) => ({
  id, title, description: 'A bright, easy weeknight dinner with lemon and herbs.', source_type: 'url', source_url: 'https://example.com', source_name: 'example.com',
  source_text: null, servings: 4, prep_min: 15, cook_min: 25, total_min: 40, steps: [{ text: 'Heat oven to 425°F and line a sheet pan.', section: null }, { text: 'Toss chicken and zucchini with oil, lemon, garlic and salt. Roast 25 minutes.', section: null }, { text: 'Crumble feta over the top and serve with orzo.', section: null }],
  notes: null, tags, tag_notes: { 'low FODMAP': 'Contains garlic — use garlic-infused oil instead.' }, want_to_try: false, hero_photo_path: `photo-${id}`,
  macros_per_serving: m(520, 38), macros_total: m(2080, 152), macro_status: 'complete', macro_notes: null, status: 'active', parent_recipe_id: null, warnings: [],
  created_at: new Date(Date.now() - Number(id.slice(1)) * 86400000).toISOString(), updated_at: new Date().toISOString(), ...extra,
});
const recipes = [
  recipe('r1', 'Sheet Pan Lemon Chicken with Zucchini & Feta', ['dinner', 'Mediterranean', 'chicken', 'sheet pan', 'gluten-free', 'high protein', 'weeknight']),
  recipe('r2', 'Greek Orzo Salad', ['lunch', 'side', 'Greek', 'vegetarian', 'no meat'], { hero_photo_path: null }),
  recipe('r3', 'Shakshuka', ['breakfast', 'Israeli / Middle Eastern', 'eggs', 'one pot', 'under 30 min'], { total_min: 25 }),
  recipe('r4', 'Olive Oil Chocolate Cake', ['dessert'], { macros_per_serving: m(310, 5) }),
  recipe('r5', 'Turkey Taco Bowls', ['dinner', 'Mexican', 'turkey', 'kid-friendly'], { status: 'draft', macro_status: 'needs_review', macro_notes: 'Check 1 ingredient: taco seasoning' }),
];
const ing = (rid: string, pos: number, raw: string, q: number | null, unit: string | null, item: string, gid: string | null, conf = 0.95) => ({ id: uid(), recipe_id: rid, position: pos, group_label: null, raw_text: raw, quantity: q, quantity_max: null, unit, item, prep_note: null, is_optional: false, grocery_item_id: gid, grams: 200, grams_manual: false, excluded_from_macros: false, match_confidence: conf, match_note: `USDA: ${item}, raw` });
const recipe_ingredients = recipes.flatMap((r) => [
  ing(r.id, 0, '1 1/2 lb boneless skinless chicken thighs', 1.5, 'lb', 'boneless skinless chicken thighs', 'g-chicken thighs'),
  ing(r.id, 1, '2 medium zucchini, sliced', 2, null, 'zucchini', 'g-zucchini'),
  ing(r.id, 2, '3 tbsp olive oil', 3, 'tbsp', 'olive oil', 'g-olive oil'),
  ing(r.id, 3, '1 lemon, zested and juiced', 1, null, 'lemon', 'g-lemon', 0.5),
  ing(r.id, 4, '1/2 cup crumbled feta', 0.5, 'cup', 'feta cheese', 'g-feta cheese'),
]);
const cook_logs = [
  { id: 'c1', recipe_id: 'r1', cooked_on: daysAgo(2), servings_made: 4, note: 'Adults loved it, Eli asked for seconds.', tweaks: 'More lemon', photo_path: null, created_at: new Date().toISOString() },
  { id: 'c2', recipe_id: 'r3', cooked_on: daysAgo(80), servings_made: 4, note: null, tweaks: null, photo_path: null, created_at: new Date().toISOString() },
];
const R = (c: string, p: string, rating: string) => ({ cook_log_id: c, person_id: p, rating });
const reactions = [R('c1', 'p0', 'liked'), R('c1', 'p1', 'liked'), R('c1', 'p2', 'liked'), R('c1', 'p3', 'disliked'), R('c1', 'p4', 'meh'), R('c1', 'p5', 'absent'),
  ...['p0', 'p1', 'p2', 'p3', 'p4'].map((p) => R('c2', p, 'liked'))];
const monday = (() => { const d = new Date(today); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d; })();
const plus = (n: number) => { const d = new Date(monday); d.setDate(d.getDate() + n); return iso(d); };
const meal_plan_entries = [
  { id: uid(), plan_date: plus(0), meal: 'dinner', recipe_id: 'r1', servings: 6, note: null, created_at: '' },
  { id: uid(), plan_date: plus(1), meal: 'breakfast', recipe_id: 'r3', servings: 4, note: null, created_at: '' },
  { id: uid(), plan_date: plus(1), meal: 'dinner', recipe_id: 'r2', servings: 4, note: null, created_at: '' },
];
const shopping_lists = [{ id: 'l1', name: 'Week of groceries', date_from: null, date_to: null, archived: false, created_at: new Date().toISOString() }];
const si = (name: string, qty: string, section: string, store: string, checked = false, pantry = false) => ({ id: uid(), list_id: 'l1', grocery_item_id: null, name, display_qty: qty, section, store, is_pantry_staple: pantry, checked, checked_at: null, is_manual: false, source_recipes: [{ recipe_id: 'r1', title: 'Sheet Pan Lemon Chicken', text: qty, qty: null, unit: null }], sort_order: 0 });
const shopping_list_items = [si('chicken thighs', '3 lb', 'meat_seafood', 'costco'), si('zucchini', '4', 'produce', 'any'), si('lemon', '2', 'produce', 'any', true), si('feta cheese', '1 cup', 'dairy_eggs', 'king_soopers'), si('olive oil', '6 tbsp', 'pantry', 'any', false, true), si('orzo', '1 lb', 'pantry', 'sprouts')];
const import_jobs = [{ id: 'j1', batch_id: null, status: 'needs_review', input_type: 'image', input_paths: ['a', 'b'], input_text: null, input_url: null, recipe_id: 'r5', error: null, created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
  { id: 'j2', batch_id: null, status: 'processing', input_type: 'url', input_paths: [], input_text: null, input_url: 'https://www.seriouseats.com/some-recipe', recipe_id: null, error: null, created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
  { id: 'j3', batch_id: null, status: 'failed', input_type: 'url', input_paths: [], input_text: null, input_url: 'https://www.nytimes.com/recipe', recipe_id: null, error: 'The site answered 403. Paste the recipe text instead.', created_at: new Date().toISOString(), updated_at: new Date().toISOString() }];

const db: Record<string, Row[]> = { people, grocery_items: grocery, recipes, recipe_ingredients, cook_logs, reactions, meal_plan_entries, shopping_lists, shopping_list_items, import_jobs };
const FK: Record<string, string> = { recipe_ingredients: 'recipe_id', reactions: 'cook_log_id', shopping_list_items: 'list_id' };

class Q {
  private filters: ((r: Row) => boolean)[] = [];
  private op: 'select' | 'insert' | 'update' | 'delete' | 'upsert' = 'select';
  private payload: any; private embeds: string[] = []; private one = false; private maybe = false; private ord?: [string, boolean]; private lim?: number;
  constructor(private t: string) { db[t] ??= []; }
  select(s = '*') { this.embeds = [...s.matchAll(/(\w+)\(/g)].map((x) => x[1]); return this; }
  insert(p: any) { this.op = 'insert'; this.payload = p; return this; }
  upsert(p: any) { this.op = 'upsert'; this.payload = p; return this; }
  update(p: any) { this.op = 'update'; this.payload = p; return this; }
  delete() { this.op = 'delete'; return this; }
  eq(k: string, v: any) { this.filters.push((r) => r[k] === v); return this; }
  neq(k: string, v: any) { this.filters.push((r) => r[k] !== v); return this; }
  gte(k: string, v: any) { this.filters.push((r) => r[k] >= v); return this; }
  lte(k: string, v: any) { this.filters.push((r) => r[k] <= v); return this; }
  in(k: string, v: any[]) { this.filters.push((r) => v.includes(r[k])); return this; }
  order(k: string, o?: { ascending?: boolean }) { this.ord = [k, o?.ascending !== false]; return this; }
  limit(n: number) { this.lim = n; return this; }
  single() { this.one = true; return this; }
  maybeSingle() { this.one = true; this.maybe = true; return this; }
  private run() {
    const tbl = db[this.t];
    const match = (r: Row) => this.filters.every((f) => f(r));
    let rows: Row[] = [];
    if (this.op === 'insert' || this.op === 'upsert') {
      const arr = Array.isArray(this.payload) ? this.payload : [this.payload];
      rows = arr.map((p: Row) => { const r = { id: uid(), created_at: new Date().toISOString(), ...p }; tbl.push(r); return r; });
    } else if (this.op === 'update') { rows = tbl.filter(match); rows.forEach((r) => Object.assign(r, this.payload)); }
    else if (this.op === 'delete') { rows = tbl.filter(match); db[this.t] = tbl.filter((r) => !match(r)); }
    else rows = tbl.filter(match);
    if (this.ord) { const [k, asc] = this.ord; rows = [...rows].sort((a, b) => (a[k] > b[k] ? 1 : a[k] < b[k] ? -1 : 0) * (asc ? 1 : -1)); }
    if (this.lim) rows = rows.slice(0, this.lim);
    rows = rows.map((r) => { const o = { ...r }; for (const e of this.embeds) o[e] = (db[e] ?? []).filter((x) => x[FK[e]] === r.id); return o; });
    return { data: this.one ? rows[0] ?? null : rows, error: null };
  }
  then(res: any, rej: any) { return Promise.resolve(this.run()).then(res, rej); }
}

const colors = ['#C2552F', '#6B7A3A', '#D9A23B', '#7A6F66'];
export const configured = true;
export const supabase: any = {
  from: (t: string) => new Q(t),
  auth: {
    getSession: async () => ({ data: { session: { user: { id: 'u' } } } }),
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
    signInWithPassword: async () => ({ error: null }), signOut: async () => ({}),
  },
  channel: () => { const c: any = { on: () => c, subscribe: () => c }; return c; },
  removeChannel: () => {},
  storage: { from: () => ({ upload: async () => ({ error: null }), createSignedUrl: async () => ({ data: null }) }) },
  functions: { invoke: async () => ({ data: {}, error: null }) },
};
export async function api<T>(): Promise<T> { return {} as T; }
export async function signedUrl(path: string): Promise<string | null> {
  const c = colors[path.length % colors.length];
  return `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c}"/><stop offset="1" stop-color="#F6E3DA"/></linearGradient></defs><rect width="400" height="300" fill="url(#g)"/><circle cx="200" cy="160" r="90" fill="#fff" opacity=".85"/><circle cx="200" cy="160" r="60" fill="${c}" opacity=".5"/></svg>`)}`;
}
export async function uploadImage(): Promise<string> { return 'x'; }
