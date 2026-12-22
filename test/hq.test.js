import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { subdivide } from '../src/hq.js';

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
