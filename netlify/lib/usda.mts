// USDA FoodData Central helpers.
const BASE = 'https://api.nal.usda.gov/fdc/v1';

export interface Nutrients {
  calories: number; protein_g: number; carbs_g: number; fat_g: number;
  fiber_g: number; sugar_g: number; sodium_mg: number;
}
export const EMPTY_NUTRIENTS: Nutrients = { calories: 0, protein_g: 0, carbs_g: 0, fat_g: 0, fiber_g: 0, sugar_g: 0, sodium_mg: 0 };

export interface FdcCandidate { fdcId: number; description: string; dataType: string }

function key() {
  // USDA's shared DEMO_KEY works without signing up but allows only a few dozen lookups an hour.
  return encodeURIComponent((process.env['USDA_FDC_API_KEY'] || '').trim().replace(/^["']|["']$/g, '') || 'DEMO_KEY');
}

export async function searchFoods(query: string, pageSize = 8): Promise<FdcCandidate[]> {
  const url = `${BASE}/foods/search?api_key=${key()}&query=${encodeURIComponent(query)}` +
    `&dataType=${encodeURIComponent('Foundation,SR Legacy,Survey (FNDDS)')}&pageSize=${pageSize}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`USDA search failed: ${res.status}`);
  const data = await res.json();
  return (data.foods ?? []).map((f: { fdcId: number; description: string; dataType: string }) => ({
    fdcId: f.fdcId, description: f.description, dataType: f.dataType,
  }));
}

interface FdcNutrient { nutrient?: { id?: number; number?: string; unitName?: string }; amount?: number }
interface FdcPortion {
  gramWeight?: number; amount?: number; modifier?: string; portionDescription?: string;
  measureUnit?: { name?: string; abbreviation?: string };
}

export interface FoodDetail {
  fdcId: number;
  description: string;
  nutrients: Nutrients;
  unitGrams: Record<string, number>;
}

const PORTION_KEYS: [RegExp, string][] = [
  [/\bfl\.? ?oz\b|fluid ounce/, 'fl_oz'],
  [/\bcups?\b/, 'cup'],
  [/\btbsp\b|tablespoon/, 'tbsp'],
  [/\btsp\b|teaspoon/, 'tsp'],
  [/\bcloves?\b/, 'clove'],
  [/\bslices?\b/, 'slice'],
  [/\bsticks?\b/, 'stick'],
  [/\bstalks?\b/, 'stalk'],
  [/\bheads?\b/, 'head'],
  [/\bbreasts?\b/, 'breast'],
  [/\bthighs?\b/, 'thigh'],
  [/\bfillets?\b/, 'fillet'],
  [/\bcans?\b/, 'can'],
  [/\blarge\b/, 'large'],
  [/\bmedium\b/, 'medium'],
  [/\bsmall\b/, 'small'],
  [/\bpieces?\b|\beach\b|\bwhole\b|\bitem\b|\bfruit\b|\begg\b/, 'each'],
];

export async function getFood(fdcId: number): Promise<FoodDetail> {
  const res = await fetch(`${BASE}/food/${fdcId}?api_key=${key()}`);
  if (!res.ok) throw new Error(`USDA food ${fdcId} failed: ${res.status}`);
  const d = await res.json();

  const byId = new Map<number, number>();
  for (const n of (d.foodNutrients ?? []) as FdcNutrient[]) {
    const id = n.nutrient?.id;
    if (id != null && typeof n.amount === 'number') byId.set(id, n.amount);
  }
  const protein = byId.get(1003) ?? 0;
  const fat = byId.get(1004) ?? 0;
  const carbs = byId.get(1005) ?? 0;
  let kcal = byId.get(1008) ?? byId.get(2047) ?? byId.get(2048);
  if (kcal == null) kcal = protein * 4 + carbs * 4 + fat * 9;
  const nutrients: Nutrients = {
    calories: kcal, protein_g: protein, carbs_g: carbs, fat_g: fat,
    fiber_g: byId.get(1079) ?? 0, sugar_g: byId.get(2000) ?? byId.get(1063) ?? 0, sodium_mg: byId.get(1093) ?? 0,
  };

  const unitGrams: Record<string, number> = {};
  for (const p of (d.foodPortions ?? []) as FdcPortion[]) {
    if (!p.gramWeight) continue;
    const text = `${p.measureUnit?.name ?? ''} ${p.modifier ?? ''} ${p.portionDescription ?? ''}`.toLowerCase();
    const amount = p.amount && p.amount > 0 ? p.amount : 1;
    // portionDescription like "1 cup, chopped" or "0.5 cup"
    const lead = (p.portionDescription ?? '').match(/^(\d*\.?\d+)\s/);
    const amt = lead ? parseFloat(lead[1]) || amount : amount;
    for (const [re, k] of PORTION_KEYS) {
      if (re.test(text)) {
        if (!(k in unitGrams)) unitGrams[k] = round(p.gramWeight / amt, 2);
        break;
      }
    }
  }
  if (!unitGrams.each) unitGrams.each = unitGrams.medium ?? unitGrams.large ?? unitGrams.small ?? 0;
  if (!unitGrams.each) delete unitGrams.each;

  return { fdcId, description: d.description, nutrients, unitGrams };
}

export function round(n: number, dp = 1) { const f = 10 ** dp; return Math.round(n * f) / f; }
