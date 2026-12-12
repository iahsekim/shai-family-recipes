import { test, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { readKeepExport, isLinkOnly } from '../src/lib/keep';
test('keep', async () => {
  const b = readFileSync(new URL('./fixtures/keep.zip', import.meta.url));
  const f = new File([b], 'k.zip');
  const notes = await readKeepExport(f);
  const by = Object.fromEntries(notes.map(n => [n.title, n]));
  expect(notes.length).toBe(3);
  expect(by['Lemon chicken'].looksLikeRecipe).toBe(true);
  expect(by['Lemon chicken'].images.length).toBe(1);
  expect(by['Lemon chicken'].labels).toEqual(['Recipes']);
  expect(by['Groceries'].looksLikeRecipe).toBe(false);
  const link = notes.find(n => n.urls.length)!;
  expect(isLinkOnly(link)).toBe(true);
});
