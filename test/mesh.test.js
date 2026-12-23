import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { applyMorphs, morphWeights, readBits, subdivide, takeMorphs, uncovered, unpack } from '../src/three/mesh.js';

test('subdividing makes four triangles for one, keeps morphs and does not open the mesh', () => {
  const geo = new THREE.BoxGeometry(1, 1, 1); // split at every edge, like a UV seam
  geo.morphAttributes.position = [new THREE.BufferAttribute(Float32Array.from(geo.attributes.position.array), 3)];
  const out = subdivide(geo), p = out.attributes.position;
  assert.equal(out.index.count, geo.index.count * 4);
  assert.equal(out.morphAttributes.position[0].count, p.count);
  const places = new Set();
  for (let i = 0; i < p.count; i++) places.add([p.getX(i), p.getY(i), p.getZ(i)].map((v) => v.toFixed(5)).join());
  assert.equal(places.size, 26); // 8 corners + 18 edges of the welded cube: the seams stayed closed
});
test('a heavier BMI asks for the heavy morph, a lighter one for the thin morph, both capped', () => {
  assert.deepEqual(morphWeights(0), { heavy: 0, thin: 0 });
  assert.deepEqual(morphWeights(9), { heavy: 1, thin: 0 });
  assert.deepEqual(morphWeights(-6), { heavy: 0, thin: 1 });
  assert.deepEqual([morphWeights(40).heavy, morphWeights(-20).thin], [1.7, 1]);
});
const triangles = () => { // two loose triangles, each with morphs one step along x (heavy) and nothing (thin)
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0, 5, 0, 0, 6, 0, 0, 5, 1, 0], 3)); geo.setIndex([0, 1, 2, 3, 4, 5]);
  geo.morphAttributes.position = [1, 0].map((x) => new THREE.Float32BufferAttribute(Array.from({ length: 18 }, (_, i) => (i % 3 ? 0 : x)), 3));
  return geo;
};
test('a morph always starts from the base shape, so moving the slider back restores it', () => {
  const geo = triangles(), m = takeMorphs(geo, { heavy: 0, thin: 1 });
  applyMorphs(m, { heavy: 1, thin: 0 }); assert.equal(geo.attributes.position.array[0], 1);
  applyMorphs(m, { heavy: 0, thin: 0 }); assert.deepEqual(Array.from(geo.attributes.position.array), Array.from(m.base));
});
test('skin that is hidden now still gets normals, so the next outfit can show it', () => {
  const geo = triangles(), m = takeMorphs(geo, { heavy: 0, thin: 1 });
  geo.setIndex([0, 1, 2]); applyMorphs(m, { heavy: 0, thin: 0 });
  assert.equal(geo.index.count, 3); assert.deepEqual(Array.from(geo.attributes.normal.array.slice(9, 12)), [0, 0, 1]);
});
test('a triangle is dropped only when clothes cover all three of its corners', () => {
  const index = Uint32Array.from({ length: 24 }, (_, i) => i), tri = Uint16Array.from([0, 1, 2, 2, 3, 9]); // two triangles, four fine ones each
  const bits = readBits(btoa(String.fromCharCode(0b00001111, 0))); // covers 0 to 3
  assert.deepEqual(Array.from(uncovered(index, tri, 4, [bits])), Array.from(index.slice(12)));
  assert.equal(uncovered(index, tri, 4, [bits, readBits(btoa(String.fromCharCode(0, 0b10)))]).length, 0); // the second garment covers 9
});
test('packed positions come back in metres, morphs without the offset', () => {
  const geo = triangles(), mesh = new THREE.Mesh(geo); mesh.scale.set(2, 2, 2); mesh.position.set(1, 0, 0); unpack(mesh);
  assert.deepEqual(Array.from(geo.attributes.position.array.slice(3, 6)), [3, 0, 0]);
  assert.equal(geo.morphAttributes.position[0].getX(0), 2);
});
