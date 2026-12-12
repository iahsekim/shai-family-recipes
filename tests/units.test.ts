import { describe, it, expect } from 'vitest';
import { parseIngredientLine, formatQuantity, combineAmounts, gramsFor, parseNumber } from '../supabase/functions/_shared/units';

describe('parse', () => {
  it('numbers', () => {
    expect(parseNumber('1 1/2')).toBe(1.5);
    expect(parseNumber('1½')).toBe(1.5);
    expect(parseNumber('¾')).toBe(0.75);
  });
  it('lines', () => {
    expect(parseIngredientLine('2 1/2 cups chopped zucchini, divided')).toMatchObject({ quantity: 2.5, unit: 'cup', item: 'chopped zucchini', prep_note: 'divided' });
    expect(parseIngredientLine('3 cloves garlic, minced')).toMatchObject({ quantity: 3, unit: 'clove', item: 'garlic', prep_note: 'minced' });
    expect(parseIngredientLine('1 (15 oz) can chickpeas, drained')).toMatchObject({ quantity: 1, unit: 'can', item: 'chickpeas' });
    expect(parseIngredientLine('2-3 Tbsp olive oil')).toMatchObject({ quantity: 2, quantity_max: 3, unit: 'tbsp', item: 'olive oil' });
    expect(parseIngredientLine('Salt to taste')).toMatchObject({ quantity: null, unit: null, item: 'Salt to taste' });
    expect(parseIngredientLine('1 large onion, diced')).toMatchObject({ quantity: 1, unit: null, item: 'large onion' });
    expect(parseIngredientLine('½ tsp cumin (optional)')).toMatchObject({ quantity: 0.5, unit: 'tsp', is_optional: true, item: 'cumin' });
    expect(parseIngredientLine('1 lb ground beef')).toMatchObject({ quantity: 1, unit: 'lb', item: 'ground beef' });
  });
});
describe('format', () => {
  it('qty', () => {
    expect(formatQuantity(1.5)).toBe('1 ½');
    expect(formatQuantity(0.333)).toBe('⅓');
    expect(formatQuantity(2)).toBe('2');
    expect(formatQuantity(0.98)).toBe('1');
  });
  it('combine', () => {
    expect(combineAmounts([{ qty: 3, unit: 'tbsp' }, { qty: 0.5, unit: 'cup' }])).toBe('¾ cup');
    expect(combineAmounts([{ qty: 1, unit: null }, { qty: 2, unit: null }])).toBe('3');
    expect(combineAmounts([{ qty: 1, unit: 'lb' }, { qty: 8, unit: 'oz' }])).toBe('1 ½ lb');
    expect(combineAmounts([{ qty: 2, unit: null }, { qty: 1, unit: 'cup' }])).toBe('2 + 1 cup');
    expect(combineAmounts([{ qty: 1, unit: 'tsp' }])).toBe('1 tsp');
  });
  it('grams', () => {
    expect(gramsFor(2, 'cup', { cup: 124 })).toBe(248);
    expect(gramsFor(1, 'tbsp', { cup: 236.588 })).toBeCloseTo(14.79, 1);
    expect(gramsFor(1, 'lb', {})).toBeCloseTo(453.6, 0);
    expect(gramsFor(2, null, { medium: 110 })).toBe(220);
    expect(gramsFor(2, 'cup', {})).toBeNull();
  });
});
