import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { DEFAULT_BODY, measure } from '../src/data/body-model.js';
import { PRICES, STAGE_LOOK } from '../src/data/stage.js';
import { recommend } from '../src/fit.js';
import { addToBag, outfitItems, recall, remember, totalOf } from '../src/store.js';

let box = {};
globalThis.localStorage = { getItem: (k) => box[k] ?? null, setItem: (k, v) => { box[k] = String(v); } };
beforeEach(() => { box = {}; });
const him = measure('male', DEFAULT_BODY.male), full = { outer: 'varsity-navy', top: 'round-tee', bottom: 'jeans-baggy', shoes: 'shoe-white-low' };

test('the whole outfit goes into the bag in the recommended sizes', () => {
  const items = outfitItems('male', full, him, '43'), bag = addToBag([], items);
  assert.deepEqual(bag.map((i) => i.id), ['varsity-navy', 'round-tee', 'jeans-baggy', 'shoe-white-low']);
  assert.deepEqual(bag.map((i) => i.size), [recommend('male', 'jacket', him).size, recommend('male', 'tee', him).size, recommend('male', 'pants', him).size, '43']);
  assert.ok(bag.every((i) => i.count === 1 && i.sex === 'male'));
  assert.equal(totalOf(bag), PRICES['varsity-navy'] + PRICES['round-tee'] + PRICES['jeans-baggy'] + PRICES['shoe-white-low']);
});
test('shoes have no size until the customer picks one, and nothing else waits', () => {
  assert.deepEqual(outfitItems('male', full, him, null).filter((i) => !i.size).map((i) => i.id), ['shoe-white-low']);
  assert.ok(outfitItems('male', { ...full, shoes: null }, him, null).every((i) => i.size));
  assert.deepEqual(outfitItems('male', { outer: null, top: null, bottom: null, shoes: null }, him, null), []);
});
test('a bigger body gets bigger sizes in the same outfit', () => {
  const big = outfitItems('male', full, measure('male', { height: 195, weight: 120, type: 'regular' }), '45');
  assert.deepEqual(big.slice(0, 3).map((i) => i.size), ['XXL', 'XXL', 'XXL']);
});
test('adding the same outfit twice counts to two and leaves the first bag alone', () => {
  const items = outfitItems('male', full, him, '43'), one = addToBag([], items), two = addToBag(one, items);
  assert.equal(two.length, 4); assert.ok(two.every((i) => i.count === 2)); assert.ok(one.every((i) => i.count === 1));
  assert.equal(addToBag(two, [{ id: 'round-tee', size: 'S', sex: 'female' }]).length, 5);
});
test('outfit, numbers and bag come back after a refresh', () => {
  const s = recall(); s.sex = 'male'; s.outfits.male = { ...full, outer: null }; s.bodies.male = { known: true, height: 190, weight: 95, type: 'muscular' }; s.shoes.male = '44'; s.bag = addToBag([], outfitItems('male', full, him, '43'));
  assert.ok(remember(s)); assert.deepEqual(recall(), s);
});
test('anything odd in storage falls back to the defaults', () => {
  for (const bad of ['nonsense', 'null', '[]', '{"bag":5,"outfits":7,"shoes":"x"}']) { box['fitting-room'] = bad; const s = recall(); assert.deepEqual(s.outfits, STAGE_LOOK); assert.deepEqual(s.bag, []); assert.equal(s.shoes.male, null); }
  box['fitting-room'] = JSON.stringify({ outfits: { male: { outer: 'round-tee', top: 'crop-top', bottom: 'blazer', shoes: null } }, bodies: { male: { height: 900, weight: 'x', type: 'giant' } },
    bag: [{ id: 'everyday-tee', size: 'M', sex: 'male', count: 1 }, { id: 'crop-top', size: 'M', sex: 'male', count: 1 }, { id: 'polo', size: '9', sex: 'male', count: 1 }, { id: 'polo', size: 'M', sex: 'male', count: 0.5 }, { id: 'polo', size: 'M', sex: 'male', count: 2 }] });
  const s = recall(); assert.deepEqual(s.outfits.male, { ...STAGE_LOOK.male, shoes: null }); assert.deepEqual([s.bodies.male.height, s.bodies.male.weight, s.bodies.male.type], [205, 70, 'regular']);
  assert.deepEqual(s.bag, [{ key: 'polo|M|male', id: 'polo', size: 'M', sex: 'male', count: 2 }]); // the old shop's things are gone, and so is what never existed
});
