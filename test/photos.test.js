import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { PRODUCTS, colorsOf, photoName, productsFor, sameKindFor, slotOf } from '../src/data/catalog.js';

test('every outfit a woman can pick has a photo', () => {
  const picks = (slot) => productsFor('female').filter((p) => slotOf(p) === slot).flatMap((p) => colorsOf(p, 'female').map((c) => ({ id: p.id, color: c[1] })));
  const names = picks('top').flatMap((top) => picks('bottom').map((bottom) => photoName({ top, bottom })));
  assert.deepEqual(names.sort(), ['blue-beige', 'blue-navy', 'hoodie-beige', 'hoodie-navy', 'white-beige', 'white-navy']);
  for (const n of names) assert.ok(existsSync(new URL(`../public/photos/women/${n}.jpg`, import.meta.url)), n);
});
test('a piece without a photo leads to the same kind of piece with one; men keep everything', () => {
  assert.equal(sameKindFor('striped-tee', 'female'), 'everyday-tee');
  assert.equal(sameKindFor('varsity-hoodie', 'female'), 'everyday-hoodie');
  assert.equal(sameKindFor('side-stripe-pants', 'female'), 'straight-pants');
  assert.equal(productsFor('male').length, PRODUCTS.length);
  for (const p of PRODUCTS) assert.equal(sameKindFor(p.id, 'male'), p.id);
});
