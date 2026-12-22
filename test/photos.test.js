import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { KINDS, NEW, PRODUCTS, QUICK, isFor, kindsFor, productOf, productsFor, sameKindFor, slotOf, tableOf } from '../src/data/catalog.js';
import { FIT_RANGES, SIZES } from '../src/data/sizes.js';
import { START_OUTFITS } from '../src/store.js';

const SEXES = ['male', 'female'];
test('every product is complete', () => {
  assert.equal(new Set(PRODUCTS.map((p) => p.id)).size, PRODUCTS.length);
  for (const p of PRODUCTS) {
    assert.ok(p.name && p.text && p.price > 0 && p.colors.length && KINDS[p.kind], p.id);
    if (p.kind !== 'shoes') for (const sex of SEXES.filter((s) => isFor(p, s))) assert.ok(SIZES[sex][tableOf(p)] && FIT_RANGES[sex][tableOf(p)], `${sex} ${p.id}`);
  }
});
test('switching between women and men always lands on a piece made for that body', () => {
  for (const sex of SEXES) {
    for (const p of PRODUCTS) { const q = productOf(sameKindFor(p.id, sex)); assert.ok(isFor(q, sex)); assert.equal(slotOf(q), slotOf(p)); }
    for (const id of [...NEW[sex], ...QUICK[sex]]) assert.ok(isFor(productOf(id), sex), `${sex} ${id}`);
    assert.deepEqual(Object.keys(START_OUTFITS[sex]), ['top', 'bottom', 'shoes']);
    for (const [kind] of kindsFor(sex)) assert.ok(productsFor(sex).some((p) => p.kind === kind));
  }
});
test('every small picture the pages ask for is there', () => {
  const names = SEXES.flatMap((sex) => [...productsFor(sex).map((p) => `${sex}-${p.id}`), ...['regular', 'slim', 'muscular'].map((t) => `${sex}-body-${t}`)]);
  for (const n of names) assert.ok(existsSync(new URL(`../public/stills/${n}.webp`, import.meta.url)), n);
});
