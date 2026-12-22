import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { PRODUCTS, cutOf, isFor } from '../src/data/catalog.js';
import { LOOKS } from '../src/data/looks.js';

globalThis.matchMedia ??= () => ({ matches: false }); // viewer.js is a browser module
const { MODEL_FILES } = await import('../src/viewer.js');
const there = (file) => existsSync(new URL(`../public/${file}`, import.meta.url));

test('every body, garment and picture the 3D stage can ask for is there', () => {
  for (const sex in MODEL_FILES) for (const file of Object.values(MODEL_FILES[sex])) {
    assert.ok(there(`models/${file}.glb`), file);
    for (const p of PRODUCTS.filter((q) => isFor(q, sex))) {
      const look = LOOKS[cutOf(p)]; assert.ok(look, p.id);
      assert.ok(there(`garments/${file}/${cutOf(p)}.glb`), `${file} ${p.id}`);
      for (const name of [look.dye, look.normal, ...Object.values(p.looks ?? {})].filter(Boolean)) assert.ok(there(`looks/${name.replace('*', sex)}.webp`), name);
      if (look.shoe) for (const [, hex] of p.colors) assert.ok(p.looks[hex], `${p.id} ${hex} has a picture`);
    }
  }
});
