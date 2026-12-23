import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from 'node:test';
import { PEOPLE, WARDROBES, cutOf, personOf } from '../src/data/people.js';
import { FIT_RANGES, SHOE_SIZES, SIZES } from '../src/data/sizes.js';
import { KINDS, PRICES, STAGE, STAGE_LOOK, isFor, kindOf, pieceOf, stageFor } from '../src/data/stage.js';

const SEXES = ['male', 'female'], there = (file) => existsSync(new URL(`../public/${file}`, import.meta.url));

test('the shop sells the 15 pieces, each one complete', () => {
  assert.equal(STAGE.length, 15); assert.equal(new Set(STAGE.map((p) => p.id)).size, 15);
  assert.deepEqual(Object.keys(PRICES).sort(), STAGE.map((p) => p.id).sort());
  for (const p of STAGE) {
    assert.ok(p.name && p.text && kindOf(p) && PRICES[p.id] > 0, p.id);
    for (const sex of SEXES.filter((s) => isFor(p, s))) assert.ok(p.slot === 'shoes' ? !p.table && Object.keys(SHOE_SIZES[sex]).length : SIZES[sex][p.table] && FIT_RANGES[sex][p.table], `${sex} ${p.id}`);
  }
});
test('every category has something for women and for men', () => {
  assert.deepEqual(KINDS.map((k) => k.name), ['Jackets', 'Tops', 'Pants', 'Shoes']);
  for (const sex of SEXES) for (const k of KINDS) assert.ok(stageFor(sex).some((p) => p.slot === k.slot), `${sex} ${k.name}`);
});
test('the opening look is made of pieces that person can wear, each in its place', () => {
  for (const sex of SEXES) for (const { slot } of KINDS) { const id = STAGE_LOOK[sex][slot]; if (id !== null) { assert.equal(pieceOf(id).slot, slot); assert.ok(isFor(pieceOf(id), sex)); } }
});
test('every picture, person and 3D piece the site can ask for is there', () => {
  for (const p of STAGE) { for (const side of ['front', 'back', 'card']) assert.ok(there(`stage/${p.id}-${side}.webp`), `${p.id}-${side}`); assert.ok(there(`looks/${p.id}.webp`), p.id); }
  for (const who of PEOPLE) {
    assert.deepEqual(Object.keys(who.bodies).sort(), ['muscular', 'regular', 'slim']);
    for (const file of Object.values(who.bodies)) assert.ok(there(`models/${file}.glb`), file);
    for (const look of [who.skin, who.hair]) assert.ok(there(`looks/${look}.webp`), look);
  }
  for (const sex of SEXES) for (const folder of Object.values(WARDROBES[sex])) for (const p of stageFor(sex)) assert.ok(there(`garments/${folder}/${cutOf(p.id)}.glb`), `${folder} ${p.id}`);
});
test('a person who is gone falls back to one who is there', () => { for (const sex of SEXES) assert.equal(personOf(sex, 'nobody').sex, sex); });
