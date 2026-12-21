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
