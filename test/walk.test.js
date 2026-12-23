import assert from 'node:assert/strict';
import test from 'node:test';
import { Bone, Vector3 } from 'three';
import { CYCLE, STANCE, Walk, footAt } from '../src/three/walk.js';

const PARENT = { hips: null, spine: 'hips', chest: 'spine', neck: 'chest', head: 'neck', lids: 'head', 'clav.L': 'chest', 'arm.L': 'clav.L', 'fore.L': 'arm.L', 'hand.L': 'fore.L', 'thigh.L': 'hips', 'shin.L': 'thigh.L', 'foot.L': 'shin.L', 'toe.L': 'foot.L' };
for (const n of Object.keys(PARENT)) if (n.endsWith('.L')) PARENT[n.replace('.L', '.R')] = PARENT[n].replace('.L', '.R');
const AT = { hips: [0, 0.92, 0], spine: [0, 1.01, -0.03], chest: [0, 1.14, -0.03], neck: [0, 1.48, 0.01], head: [0, 1.58, 0.05], lids: [0, 1.62, 0.11], 'clav.L': [0.02, 1.4, 0.02], 'arm.L': [0.19, 1.38, 0.02], 'fore.L': [0.25, 1.13, 0.01], 'hand.L': [0.28, 0.9, 0.06], 'thigh.L': [0.11, 0.917, -0.007], 'shin.L': [0.104, 0.503, 0.027], 'foot.L': [0.098, 0.066, 0.015], 'toe.L': [0.102, 0.012, 0.14] };
const places = () => { const out = {}; for (const [n, p] of Object.entries(AT)) { out[n] = new Vector3(...p); if (n.endsWith('.L')) out[n.replace('.L', '.R')] = new Vector3(-p[0], p[1], p[2]); } return out; };
function rig() { const at = places(), bones = {}; for (const n in at) { bones[n] = new Bone(); bones[n].position.copy(at[n]); } for (const n in at) if (PARENT[n]) { bones[n].position.sub(at[PARENT[n]]); bones[PARENT[n]].add(bones[n]); } return { at, bones }; }

for (const sex of ['male', 'female']) test(`${sex}: a foot on the ground moves exactly as fast as the floor`, () => {
  const { at, bones } = rig(), walk = new Walk(sex); walk.rest(at, 0); walk.phase = 0;
  const dt = CYCLE / 200, seen = [], ball = new Vector3();
  for (let i = 0; i < 200; i++) { walk.step(bones, dt, 1); bones.hips.updateMatrixWorld(true); ball.setFromMatrixPosition(bones['toe.L'].matrixWorld); seen.push([walk.phase, ball.z, ball.y]); }
  for (let i = 1; i < 200; i++) if (seen[i - 1][0] > 0.11 && seen[i][0] > seen[i - 1][0] && seen[i][0] < STANCE - 0.01) {
    assert.ok(Math.abs((seen[i - 1][1] - seen[i][1]) / dt - walk.speed) < 0.06 * walk.speed, `slides at ${seen[i][0].toFixed(2)}: ${((seen[i - 1][1] - seen[i][1]) / dt).toFixed(3)} against ${walk.speed.toFixed(3)}`);
    assert.ok(Math.abs(seen[i][2] - at['toe.L'].y) < 0.006, `off the ground at ${seen[i][0].toFixed(2)} by ${(seen[i][2] - at['toe.L'].y).toFixed(4)}`);
  }
});
test('the cycle closes, and the foot is off the ground on its way forward', () => {
  const f = { leg: 0.85, stride: 1.02, up: 0.066, ballUp: 0.012, ball: 0.125, heel: 0.045 }, a = footAt(0.9999, f), b = footAt(0, f);
  assert.ok(Math.abs(a.z - b.z) < 0.01 && Math.abs(a.y - b.y) < 0.01 && Math.abs(a.tip - b.tip) < 0.02);
  assert.ok(footAt(0.8, f).y > 0.015);
});
test('standing still leaves the feet where they are', () => {
  const { at, bones } = rig(), walk = new Walk('male'); walk.rest(at, 0); const p = new Vector3();
  for (let i = 0; i < 100; i++) { walk.step(bones, 0.05, 0); bones.hips.updateMatrixWorld(true); assert.ok(p.setFromMatrixPosition(bones['foot.L'].matrixWorld).distanceTo(at['foot.L']) < 0.004); }
});
