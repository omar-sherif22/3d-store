import test from 'node:test';
import assert from 'node:assert/strict';
import { SIZES, SIZE_NAMES, SIZE_GUIDE, FIT_RANGES } from '../src/data/sizes.js';
import { DEFAULT_BODY, measure } from '../src/data/body-model.js';
import { checkFit, recommend } from '../src/fit.js';

const KINDS = ['tee', 'hoodie', 'pants'], TYPES = ['slim', 'regular', 'muscular'];
const of = (sex, height, weight, type = 'regular', p = 'tee') => recommend(sex, p, measure(sex, { height, weight, type }));

test('every table has every size and every measured area', () => {
  for (const sex in SIZES) for (const p in SIZES[sex]) for (const s of SIZE_NAMES) {
    const row = SIZES[sex][p][s];
    for (const area in FIT_RANGES[sex][p]) assert.equal(typeof row[area], 'number', `${sex} ${p} ${s} ${area}`);
    assert.equal(typeof row[p === 'pants' ? 'inseam' : 'sleeve'], 'number');
  }
});
test('the formulas give believable bodies', () => {
  for (const sex in SIZES) for (const type of TYPES) {
    const { height, weight } = DEFAULT_BODY[sex], b = measure(sex, { height, weight, type }), ratio = b.waist / height, hip = b.waist / b.hips;
    assert.ok(ratio > 0.41 && ratio < 0.5, `${sex} ${type} waist/height ${ratio}`);
    assert.ok(sex === 'male' ? hip > 0.8 && hip < 0.92 : hip > 0.73 && hip < 0.83, `${sex} ${type} waist/hip ${hip}`);
    const heavy = measure(sex, { height, weight: weight + 30, type });
    assert.ok(heavy.waist - b.waist > 18 && heavy.waist - b.waist > heavy.hips - b.hips, 'weight shows on the waist first');
  }
  for (const sex in SIZES) {
    const [slim, regular, muscular] = TYPES.map((type) => measure(sex, { ...DEFAULT_BODY[sex], type }));
    for (const k of ['chest', 'waist', 'hips', 'shoulder', 'arm', 'thigh']) assert.ok(slim[k] < regular[k], `${sex} slim ${k}`);
    assert.ok(muscular.chest > regular.chest && muscular.shoulder > regular.shoulder && muscular.waist < regular.waist);
  }
});
test('the middle of every guide range gets that size, and it fits', () => {
  for (const sex in SIZES) for (const p of KINDS) for (const s of SIZE_NAMES) {
    const g = SIZE_GUIDE[sex][s], mid = ([a, b], open) => (a + (b === Infinity ? a + open : b)) / 2;
    const b = measure(sex, { height: mid(g.height, 10), weight: mid(g.weight), type: 'regular' }), r = recommend(sex, p, b);
    assert.deepEqual(r, { size: s, note: '' }, `${sex} ${p} ${s}`);
    for (const a of checkFit(sex, p, s, b)) assert.equal(a.verdict, 'Good fit', `${sex} ${p} ${s} ${a.area} ${a.room}`);
  }
});
test('weight decides the width, height the length', () => {
  assert.deepEqual(of('male', 186, 66), { size: 'M', note: 'M fits your width, it may be a bit short' });
  assert.deepEqual(of('male', 165, 90), { size: 'XL', note: 'XL fits your width, it may be a bit long' });
  assert.deepEqual(of('female', 175, 58), { size: 'M', note: 'M fits your width, it may be a bit short' });
  assert.equal(of('male', 180, 130).note, 'XXL is our largest size, it may be tight');
  assert.equal(of('male', 165, 45).note, 'S is our smallest size, it may be loose');
});
test('body type moves the size', () => {
  assert.equal(of('male', 173, 71, 'slim').size, 'M'); assert.equal(of('male', 173, 71.5).size, 'L'); // between M and L
  assert.equal(of('male', 175, 70, 'muscular').size, 'L'); assert.equal(of('male', 175, 70, 'muscular', 'pants').size, 'M');
});
test('a heavier person never gets a smaller size', () => {
  for (const sex in SIZES) for (const p of KINDS) for (const type of TYPES) for (const h of [155, 165, 175, 185, 195]) {
    let last = 0;
    for (let w = 40; w <= 140; w++) { const i = SIZE_NAMES.indexOf(of(sex, h, w, type, p).size); assert.ok(i >= last, `${sex} ${p} ${type} ${h} ${w}`); last = i; }
    assert.equal(last, 4);
  }
});
test('small sizes read tight and large sizes read loose', () => {
  const at = (s) => checkFit('male', 'tee', s, measure('male', { height: 177, weight: 76, type: 'regular' })).find((a) => a.area === 'chest').verdict;
  assert.equal(at('S'), 'Tight'); assert.equal(at('L'), 'Good fit'); assert.equal(at('XXL'), 'Loose');
});
