import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from 'node:test';
import { STAGE, STAGE_LOOK, STAGE_SLOTS, stageFor } from '../src/data/stage.js';

test('every stage piece has its pictures and a known slot', () => {
  for (const p of STAGE) {
    assert.ok(STAGE_SLOTS.includes(p.slot), p.id);
    for (const side of ['front', 'back', 'card']) assert.ok(existsSync(new URL(`../public/stage/${p.id}-${side}.webp`, import.meta.url)), `${p.id}-${side}`);
  }
});
test('the opening look is made of pieces that sex can wear, one per slot', () => {
  for (const sex of ['male', 'female']) {
    const look = STAGE_LOOK[sex].map((id) => stageFor(sex).find((p) => p.id === id));
    assert.ok(look.every(Boolean), sex); assert.equal(new Set(look.map((p) => p.slot)).size, look.length);
  }
});
