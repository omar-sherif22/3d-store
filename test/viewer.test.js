import test from 'node:test';
import assert from 'node:assert/strict';
import { BufferGeometry, Float32BufferAttribute } from 'three';

globalThis.matchMedia ??= () => ({ matches: false }); // viewer.js is a browser module; only the pure helper is tested here
const { keepLargestPiece } = await import('../src/viewer.js');

test('keepLargestPiece keeps the body and drops loose helper pieces, even across split seams', () => {
  // body: a quad as two triangles whose shared edge is split into duplicate vertices (as a UV seam does); helper: one far triangle
  const pos = [0, 0, 0, 1, 0, 0, 1, 1, 0, /* seam copies */ 0, 0, 0, 1, 1, 0, 0, 1, 0, /* helper */ 5, 5, 5, 6, 5, 5, 5, 6, 5];
  const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(pos, 3)); g.setIndex([0, 1, 2, 3, 4, 5, 6, 7, 8]);
  assert.equal(keepLargestPiece(g), 1);
  assert.deepEqual(Array.from(g.index.array), [0, 1, 2, 3, 4, 5]);
});

const { morphWeights, applyMorphs } = await import('../src/viewer.js');

test('a heavier BMI asks for the heavy morph, a lighter one for the thin morph, both capped', () => {
  assert.deepEqual(morphWeights(0), { heavy: 0, thin: 0 });
  assert.deepEqual(morphWeights(9), { heavy: 1, thin: 0 });
  assert.deepEqual(morphWeights(-6), { heavy: 0, thin: 1 });
  assert.deepEqual([morphWeights(40).heavy, morphWeights(-20).thin], [1.7, 1]);
});

test('applyMorphs always starts from the base shape, so moving the slider back restores it', () => {
  const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3));
  const m = { geo: g, base: Float32Array.from(g.attributes.position.array), heavy: new Float32Array(9).fill(1), thin: new Float32Array(9), weld: Int32Array.from([0, 1, 2]) };
  applyMorphs(m, { heavy: 1, thin: 0 }); assert.equal(g.attributes.position.array[0], 1);
  applyMorphs(m, { heavy: 0, thin: 0 }); assert.deepEqual(Array.from(g.attributes.position.array), Array.from(m.base));
});
