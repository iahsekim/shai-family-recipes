// Pure unit + quantity helpers. No imports: shared by the web app and the Supabase Edge Functions.

export type UnitKind = 'volume' | 'mass' | 'count';

export const VOLUME_ML: Record<string, number> = {
  tsp: 4.92892, tbsp: 14.7868, cup: 236.588, fl_oz: 29.5735, ml: 1, l: 1000,
  pint: 473.176, quart: 946.353, gallon: 3785.41,
};
export const MASS_G: Record<string, number> = { g: 1, kg: 1000, oz: 28.3495, lb: 453.592 };

const ALIASES: Record<string, string> = {
  t: 'tsp', tsp: 'tsp', tsps: 'tsp', teaspoon: 'tsp', teaspoons: 'tsp',
  T: 'tbsp', tbsp: 'tbsp', tbsps: 'tbsp', tbs: 'tbsp', tbl: 'tbsp', tablespoon: 'tbsp', tablespoons: 'tbsp',
  c: 'cup', cup: 'cup', cups: 'cup',
  'fl oz': 'fl_oz', 'fl. oz': 'fl_oz', 'fluid ounce': 'fl_oz', 'fluid ounces': 'fl_oz', fl_oz: 'fl_oz',
  ml: 'ml', milliliter: 'ml', milliliters: 'ml', millilitre: 'ml', millilitres: 'ml',
  l: 'l', liter: 'l', liters: 'l', litre: 'l', litres: 'l',
  pt: 'pint', pint: 'pint', pints: 'pint', qt: 'quart', quart: 'quart', quarts: 'quart',
  gal: 'gallon', gallon: 'gallon', gallons: 'gallon',
  g: 'g', gram: 'g', grams: 'g', gr: 'g', kg: 'kg', kilogram: 'kg', kilograms: 'kg',
  oz: 'oz', ounce: 'oz', ounces: 'oz', lb: 'lb', lbs: 'lb', pound: 'lb', pounds: 'lb',
  clove: 'clove', cloves: 'clove', can: 'can', cans: 'can', package: 'package', packages: 'package',
  pkg: 'package', slice: 'slice', slices: 'slice', stick: 'stick', sticks: 'stick',
  bunch: 'bunch', bunches: 'bunch', sprig: 'sprig', sprigs: 'sprig', pinch: 'pinch', pinches: 'pinch',
  dash: 'dash', dashes: 'dash', head: 'head', heads: 'head', stalk: 'stalk', stalks: 'stalk',
  jar: 'jar', jars: 'jar', bag: 'bag', bags: 'bag', handful: 'handful', handfuls: 'handful',
  piece: 'each', pieces: 'each', each: 'each', whole: 'each', large: 'large', medium: 'medium', small: 'small',
  fillet: 'fillet', fillets: 'fillet', breast: 'breast', breasts: 'breast', thigh: 'thigh', thighs: 'thigh',
};

export function canonicalUnit(u?: string | null): string | null {
  if (!u) return null;
  const s = u.trim().replace(/\.$/, '');
  if (s === 'T') return 'tbsp';
  return ALIASES[s.toLowerCase()] ?? s.toLowerCase();
}

export function unitKind(u?: string | null): UnitKind {
  const c = canonicalUnit(u);
  if (c && c in VOLUME_ML) return 'volume';
  if (c && c in MASS_G) return 'mass';
  return 'count';
}

const UNICODE_FRACTIONS: Record<string, number> = {
  '½': 0.5, '¼': 0.25, '¾': 0.75, '⅓': 1 / 3, '⅔': 2 / 3, '⅛': 0.125, '⅜': 0.375, '⅝': 0.625, '⅞': 0.875,
  '⅕': 0.2, '⅖': 0.4, '⅗': 0.6, '⅘': 0.8, '⅙': 1 / 6, '⅚': 5 / 6,
};

/** "1 1/2" | "1½" | "0.5" | "3/4" → number */
export function parseNumber(s: string): number | null {
  let str = s.trim();
  if (!str) return null;
  let total = 0;
  for (const [ch, v] of Object.entries(UNICODE_FRACTIONS)) {
    if (str.includes(ch)) { total += v; str = str.replace(ch, ' ').trim(); }
  }
  if (!str) return total;
  const parts = str.split(/\s+/);
  for (const p of parts) {
    if (/^\d+\/\d+$/.test(p)) { const [a, b] = p.split('/').map(Number); if (!b) return null; total += a / b; }
    else if (/^\d*\.?\d+$/.test(p)) total += parseFloat(p);
    else return null;
  }
  return total;
}

const QTY_RE = /^((?:\d+\s+\d+\/\d+)|(?:\d+\/\d+)|(?:\d*\.?\d+\s*[½¼¾⅓⅔⅛⅜⅝⅞⅕⅖⅗⅘⅙⅚]?)|(?:[½¼¾⅓⅔⅛⅜⅝⅞⅕⅖⅗⅘⅙⅚]))/;

export interface ParsedIngredient {
  quantity: number | null;
  quantity_max: number | null;
  unit: string | null;
  item: string;
  prep_note: string | null;
  is_optional: boolean;
}

/** Best-effort parse of "2 1/2 cups chopped zucchini, divided (optional)". */
export function parseIngredientLine(raw: string): ParsedIngredient {
  let s = raw.trim().replace(/^[-•*▢□☐]\s*/, '');
  let is_optional = false;
  if (/\(optional\)|,?\s*optional$/i.test(s)) { is_optional = true; s = s.replace(/\(optional\)|,?\s*optional$/i, '').trim(); }

  let quantity: number | null = null;
  let quantity_max: number | null = null;
  const m = s.match(QTY_RE);
  if (m) {
    quantity = parseNumber(m[1]);
    s = s.slice(m[0].length).trim();
    const range = s.match(/^(?:-|–|to)\s*((?:\d+\s+\d+\/\d+)|(?:\d+\/\d+)|(?:\d*\.?\d+)|[½¼¾⅓⅔⅛])/);
    if (range) { quantity_max = parseNumber(range[1]); s = s.slice(range[0].length).trim(); }
  }

  let unit: string | null = null;
  // parenthetical size like "(15 oz) can"
  const sizeParen = s.match(/^\(([^)]+)\)\s*/);
  let sizeNote = '';
  if (sizeParen) { sizeNote = sizeParen[1]; s = s.slice(sizeParen[0].length); }
  const fl = s.match(/^(fl\.?\s*oz|fluid ounces?)\b\.?\s*/i);
  if (fl) { unit = 'fl_oz'; s = s.slice(fl[0].length); }
  else {
    const w = s.match(/^([A-Za-z]+)\.?(?:\s+of)?\s+/);
    if (w && (w[1] in ALIASES || w[1].toLowerCase() in ALIASES) && !['large', 'medium', 'small', 'whole'].includes(w[1].toLowerCase())) {
      unit = canonicalUnit(w[1]);
      s = s.slice(w[0].length);
    }
  }

  let prep_note: string | null = null;
  const comma = s.indexOf(',');
  if (comma > 0) { prep_note = s.slice(comma + 1).trim() || null; s = s.slice(0, comma).trim(); }
  if (sizeNote) prep_note = prep_note ? `${sizeNote}; ${prep_note}` : sizeNote;

  return { quantity, quantity_max, unit, item: s.trim(), prep_note, is_optional };
}

const NICE_FRACTIONS: [number, string][] = [
  [0, ''], [1 / 8, '⅛'], [1 / 4, '¼'], [1 / 3, '⅓'], [3 / 8, '⅜'], [1 / 2, '½'], [5 / 8, '⅝'], [2 / 3, '⅔'], [3 / 4, '¾'], [7 / 8, '⅞'], [1, ''],
];

/** 1.5 → "1 ½", 0.333 → "⅓", 2.17 → "2.2" */
export function formatQuantity(n: number | null | undefined): string {
  if (n == null || !isFinite(n)) return '';
  if (n >= 10) return String(Math.round(n * 10) / 10).replace(/\.0$/, '');
  const whole = Math.floor(n);
  const frac = n - whole;
  let best: [number, string] = NICE_FRACTIONS[0];
  let bestDiff = Infinity;
  for (const f of NICE_FRACTIONS) { const d = Math.abs(frac - f[0]); if (d < bestDiff) { bestDiff = d; best = f; } }
  if (bestDiff > 0.04) return String(Math.round(n * 100) / 100);
  const w = best[0] === 1 ? whole + 1 : whole;
  if (!best[1]) return String(w);
  return w ? `${w} ${best[1]}` : best[1];
}

const UNIT_LABEL: Record<string, [string, string]> = {
  tsp: ['tsp', 'tsp'], tbsp: ['tbsp', 'tbsp'], cup: ['cup', 'cups'], fl_oz: ['fl oz', 'fl oz'], ml: ['ml', 'ml'],
  l: ['liter', 'liters'], pint: ['pint', 'pints'], quart: ['quart', 'quarts'], gallon: ['gallon', 'gallons'],
  g: ['g', 'g'], kg: ['kg', 'kg'], oz: ['oz', 'oz'], lb: ['lb', 'lb'], each: ['', ''],
};

export function unitLabel(unit: string | null | undefined, qty: number): string {
  if (!unit) return '';
  const c = canonicalUnit(unit)!;
  const l = UNIT_LABEL[c];
  if (l) return qty > 1 ? l[1] : l[0];
  return qty > 1 && !c.endsWith('s') && !['pinch', 'dash', 'bunch'].includes(c) ? `${c}s` : (c === 'pinch' && qty > 1 ? 'pinches' : c === 'bunch' && qty > 1 ? 'bunches' : c);
}

export function formatAmount(qty: number | null | undefined, unit: string | null | undefined): string {
  if (qty == null) return unit ? unitLabel(unit, 1) : '';
  const u = unitLabel(unit, qty);
  return [formatQuantity(qty), u].filter(Boolean).join(' ');
}

/** Render a volume in ml using friendly US kitchen units. */
export function formatVolume(ml: number): string {
  if (ml < VOLUME_ML.tbsp * 0.99) return formatAmount(roundTo(ml / VOLUME_ML.tsp, 0.25), 'tsp');
  if (ml < VOLUME_ML.cup / 4 * 0.99) return formatAmount(roundTo(ml / VOLUME_ML.tbsp, 0.5), 'tbsp');
  return formatAmount(roundTo(ml / VOLUME_ML.cup, 1 / 8), 'cup');
}

export function formatMass(g: number): string {
  const oz = g / MASS_G.oz;
  if (oz < 16) return formatAmount(roundTo(oz, 0.5), 'oz');
  return formatAmount(roundTo(g / MASS_G.lb, 0.25), 'lb');
}

function roundTo(n: number, step: number) { return Math.max(step, Math.round(n / step) * step); }

/**
 * Grams for a quantity using a learned unit_grams map ({cup: 124, each: 196, ...}).
 * Returns null when there is no reliable conversion.
 */
export function gramsFor(qty: number | null, unit: string | null, unitGrams: Record<string, number> = {}): number | null {
  if (qty == null) return null;
  const c = canonicalUnit(unit) ?? 'each';
  const kind = unitKind(c);
  if (kind === 'mass') return qty * MASS_G[c];
  if (kind === 'volume') {
    const ml = qty * VOLUME_ML[c];
    if (unitGrams[c]) return qty * unitGrams[c];
    for (const v of ['cup', 'tbsp', 'tsp', 'fl_oz', 'ml']) {
      if (unitGrams[v]) return ml * (unitGrams[v] / VOLUME_ML[v]);
    }
    return null;
  }
  if (unitGrams[c]) return qty * unitGrams[c];
  if (['each', 'large', 'medium', 'small'].includes(c)) {
    const g = unitGrams[c] ?? unitGrams.medium ?? unitGrams.each ?? unitGrams.large;
    return g ? qty * g : null;
  }
  return null;
}

export interface ListLine { qty: number | null; unit: string | null }

/** Combine many amounts of one grocery item into a readable string. */
export function combineAmounts(lines: ListLine[]): string {
  let ml = 0, g = 0;
  const counts: Record<string, number> = {};
  let unspecified = 0;
  for (const l of lines) {
    if (l.qty == null) { unspecified++; continue; }
    const c = canonicalUnit(l.unit);
    const k = unitKind(c);
    if (k === 'volume') ml += l.qty * VOLUME_ML[c!];
    else if (k === 'mass') g += l.qty * MASS_G[c!];
    else { const key = c ?? 'each'; counts[key] = (counts[key] ?? 0) + l.qty; }
  }
  const parts: string[] = [];
  for (const [u, q] of Object.entries(counts)) parts.push(formatAmount(Math.ceil(q * 4) / 4, u === 'each' ? null : u));
  if (g > 0) parts.push(formatMass(g));
  if (ml > 0) parts.push(formatVolume(ml));
  if (!parts.length && unspecified) return 'as needed';
  return parts.filter(Boolean).join(' + ') + (unspecified && parts.length ? ' + some' : '');
}
