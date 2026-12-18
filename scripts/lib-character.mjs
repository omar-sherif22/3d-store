// Reads a raw GLB and returns welded T-pose geometry in metres (REF_HEIGHT tall) plus bones and weights.
import { NodeIO } from '@gltf-transform/core';
import * as THREE from 'three';
import { REF_HEIGHT } from '../src/tubes.js';
export const boneName = (n) => n.replace(/^mixamorig\d*:?/, '');
export async function loadCharacter(file) {
  const doc = await new NodeIO().read(file), root = doc.getRoot();
  const M = (n) => new THREE.Matrix4().fromArray(n.getWorldMatrix());
  const skinNodes = root.listNodes().filter((n) => n.getMesh() && n.getSkin());
  const bones = {}, meshes = [];
  for (const n of root.listNodes()) if (/mixamorig/.test(n.getName())) bones[boneName(n.getName())] = new THREE.Vector3().setFromMatrixPosition(M(n));
  let min = 1e9, max = -1e9;
  for (const n of skinNodes) {
    const joints = n.getSkin().listJoints(), ib = n.getSkin().getInverseBindMatrices();
    const mats = joints.map((j, i) => M(j).multiply(new THREE.Matrix4().fromArray(ib.getElement(i, []))));
    const p = n.getMesh().listPrimitives()[0], P = p.getAttribute('POSITION'), J = p.getAttribute('JOINTS_0'), W = p.getAttribute('WEIGHTS_0');
    const pos = [], weights = [], v = new THREE.Vector3(), o = new THREE.Vector3();
    for (let i = 0; i < P.getCount(); i++) {
      v.fromArray(P.getElement(i, [])); o.set(0, 0, 0);
      const j = J.getElement(i, []), w = W.getElement(i, []), ws = [];
      let tot = 0;
      for (let k = 0; k < 4; k++) if (w[k] > 0) { o.addScaledVector(v.clone().applyMatrix4(mats[j[k]]), w[k]); tot += w[k]; ws.push([boneName(joints[j[k]].getName()), w[k]]); }
      o.divideScalar(tot || 1);
      pos.push(o.x, o.y, o.z); weights.push(ws);
      min = Math.min(min, o.y); max = Math.max(max, o.y);
    }
    meshes.push({ name: n.getMesh().getName(), pos, weights, index: Array.from(p.getIndices().getArray()) });
  }
  const k = REF_HEIGHT / (max - min);
  for (const m of meshes) for (let i = 0; i < m.pos.length; i++) m.pos[i] = (m.pos[i] - (i % 3 === 1 ? min : 0)) * k;
  for (const b of Object.values(bones)) { b.y -= min; b.multiplyScalar(k); }
  return { meshes, bones };
}
export function samplePoints(mesh, step = 0.004) { // points spread over every triangle
  const out = [], p = mesh.pos, a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let t = 0; t < mesh.index.length; t += 3) {
    a.fromArray(p, mesh.index[t] * 3); b.fromArray(p, mesh.index[t + 1] * 3); c.fromArray(p, mesh.index[t + 2] * 3);
    const n = Math.min(40, Math.ceil(Math.max(a.distanceTo(b), b.distanceTo(c), a.distanceTo(c)) / step));
    for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) {
      const u = i / n, v = j / n, w = 1 - u - v;
      out.push([a.x * w + b.x * u + c.x * v, a.y * w + b.y * u + c.y * v, a.z * w + b.z * u + c.z * v]);
    }
  }
  return out;
}
