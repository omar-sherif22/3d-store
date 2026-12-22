import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { PRODUCTS, colorsOf, productsFor, sameKindFor } from '../src/data/catalog.js';

test('women and men get every piece in every colour', () => {
  for (const p of PRODUCTS) { assert.deepEqual(colorsOf(p, 'female'), colorsOf(p, 'male')); assert.equal(sameKindFor(p.id, 'female'), p.id); }
  assert.equal(productsFor('female').length, PRODUCTS.length);
});
test('every small picture the pages ask for is there', () => {
  const names = ['male', 'female'].flatMap((sex) => [...PRODUCTS.map((p) => `${sex}-${p.id}`), ...['regular', 'slim', 'muscular'].map((t) => `${sex}-body-${t}`)]);
  for (const n of names) assert.ok(existsSync(new URL(`../public/stills/${n}.webp`, import.meta.url)), n);
});
