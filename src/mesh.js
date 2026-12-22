// One step of Loop subdivision for an indexed mesh: four triangles for every one, on a smoothed surface.
// Vertices split by UV seams are smoothed as one, so the seams don't open. Morph targets get the same weights.
import * as THREE from 'three';

export function subdivide(geo) {
  const pos = geo.attributes.position, idx = geo.index.array, n = pos.count;
  const at = new Map(), weld = new Int32Array(n), rep = [];
  for (let i = 0; i < n; i++) {
    const k = `${Math.round(pos.getX(i) * 1e5)},${Math.round(pos.getY(i) * 1e5)},${Math.round(pos.getZ(i) * 1e5)}`;
    if (!at.has(k)) { at.set(k, rep.length); rep.push(i); }
    weld[i] = at.get(k);
  }
  const edges = new Map(), pairs = [], tris = [];
  const edgeOf = (a, b, opposite) => {
    const x = weld[a], y = weld[b], k = x < y ? `${x},${y}` : `${y},${x}`;
    if (!edges.has(k)) edges.set(k, { x, y, opposite: [] });
    edges.get(k).opposite.push(weld[opposite]);
    const own = a < b ? `${a},${b}` : `${b},${a}`; // a seam gets two new vertices, each with its own UV
    let v = pairs.index.get(own);
    if (v === undefined) { v = n + pairs.length; pairs.index.set(own, v); pairs.push({ a, b, k }); }
    return v;
  };
  pairs.index = new Map();
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t], b = idx[t + 1], c = idx[t + 2], ab = edgeOf(a, b, c), bc = edgeOf(b, c, a), ca = edgeOf(c, a, b);
    tris.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca);
  }
  const near = rep.map(() => new Set()), rim = rep.map(() => []);
  for (const { x, y, opposite } of edges.values()) {
    near[x].add(y); near[y].add(x);
    if (opposite.length === 1) { rim[x].push(y); rim[y].push(x); }
  }
  // [[welded vertex, weight], ...] for every new position
  const old = rep.map((_, v) => {
    if (rim[v].length) return rim[v].length === 2 ? [[v, 0.75], [rim[v][0], 0.125], [rim[v][1], 0.125]] : [[v, 1]];
    const k = near[v].size;
    if (!k) return [[v, 1]];
    const beta = k === 3 ? 3 / 16 : 3 / (8 * k);
    return [[v, 1 - k * beta], ...[...near[v]].map((u) => [u, beta])];
  });
  const mid = new Map([...edges].map(([k, { x, y, opposite }]) => [k, opposite.length === 2
    ? [[x, 0.375], [y, 0.375], [opposite[0], 0.125], [opposite[1], 0.125]] : [[x, 0.5], [y, 0.5]]]));

  const make = (attr, smooth) => {
    const size = attr.itemSize, out = new Float32Array((n + pairs.length) * size);
    for (let i = 0; i < n + pairs.length; i++) {
      const pair = i >= n ? pairs[i - n] : null;
      for (let c = 0; c < size; c++) {
        let v = 0;
        if (smooth) for (const [u, w] of pair ? mid.get(pair.k) : old[weld[i]]) v += w * attr.getComponent(rep[u], c);
        else v = pair ? (attr.getComponent(pair.a, c) + attr.getComponent(pair.b, c)) / 2 : attr.getComponent(i, c);
        out[i * size + c] = v;
      }
    }
    return new THREE.BufferAttribute(out, size);
  };
  const next = new THREE.BufferGeometry();
  for (const [name, attr] of Object.entries(geo.attributes)) next.setAttribute(name, make(attr, name === 'position'));
  for (const [name, list] of Object.entries(geo.morphAttributes)) if (name === 'position') next.morphAttributes[name] = list.map((a) => make(a, true));
  next.morphTargetsRelative = geo.morphTargetsRelative;
  next.setIndex(tris);
  next.computeVertexNormals();
  return next;
}

const placeOf = (p, i) => `${Math.round(p[i * 3] * 1e5)},${Math.round(p[i * 3 + 1] * 1e5)},${Math.round(p[i * 3 + 2] * 1e5)}`;
// Which vertices sit at the same place (UV seams split them), so their normals can be joined again after a morph.
function weldOf(p) {
  const at = new Map(), weld = new Int32Array(p.length / 3);
  for (let i = 0; i < weld.length; i++) { const k = placeOf(p, i); if (!at.has(k)) at.set(k, at.size); weld[i] = at.get(k); }
  return weld;
}
function smoothNormals(geo, weld) {
  geo.computeVertexNormals();
  const n = geo.attributes.normal.array, sum = new Float32Array(n.length);
  for (let i = 0; i < weld.length; i++) for (let c = 0; c < 3; c++) sum[weld[i] * 3 + c] += n[i * 3 + c];
  for (let i = 0; i < weld.length; i++) { const j = weld[i] * 3, l = Math.hypot(sum[j], sum[j + 1], sum[j + 2]) || 1; for (let c = 0; c < 3; c++) n[i * 3 + c] = sum[j + c] / l; }
  geo.attributes.normal.needsUpdate = true;
}
// The files store positions as small whole numbers with a scale on the node. Turn them into plain metres, morphs included.
export function unpack(mesh) {
  mesh.updateMatrix();
  const geo = mesh.geometry, e = mesh.matrix.elements, scale = [e[0], e[5], e[10]], move = [e[12], e[13], e[14]];
  const plain = (a, by, plus) => { const out = new Float32Array(a.count * 3); for (let i = 0; i < a.count; i++) for (let c = 0; c < 3; c++) out[i * 3 + c] = a.getComponent(i, c) * by[c] + plus[c]; return new THREE.BufferAttribute(out, 3); };
  geo.setAttribute('position', plain(geo.attributes.position, scale, move));
  geo.morphAttributes.position = (geo.morphAttributes.position ?? []).map((a) => plain(a, scale, [0, 0, 0]));
  mesh.position.set(0, 0, 0); mesh.scale.set(1, 1, 1); mesh.updateMatrix();
  return geo;
}
// Weight: each file carries two morphs made in Blender, "heavy" and "thin". They are applied on the processor, so the normals can follow.
export function takeMorphs(geo, names) {
  const read = (name) => geo.morphAttributes.position[names[name]].array;
  const m = { geo, index: geo.index, base: Float32Array.from(geo.attributes.position.array), heavy: read('heavy'), thin: read('thin'), weld: weldOf(geo.attributes.position.array) };
  geo.morphAttributes = {};
  return m;
}
export function applyMorphs({ geo, index, base, heavy, thin, weld }, w) {
  const p = geo.attributes.position, drawn = geo.index;
  for (let i = 0; i < base.length; i++) p.array[i] = base[i] + heavy[i] * w.heavy + thin[i] * w.thin;
  p.needsUpdate = true;
  geo.setIndex(index); smoothNormals(geo, weld); geo.setIndex(drawn); // normals for all of it, also what clothes hide now: the next outfit may show it
}
// How much of each morph a change in BMI asks for.
export const morphWeights = (extraBmi) => ({ heavy: Math.min(1.7, Math.max(0, extraBmi / 9)), thin: Math.min(1, Math.max(0, -extraBmi / 6)) });

// Skin under clothes is not drawn, so it can never show through. Each garment lists the body vertices it covers, one bit each.
export const readBits = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
// `triangles`: the body's triangles as the garments know them, three vertex numbers each; `index`: the finer mesh, `per` triangles for each of those.
export function uncovered(index, triangles, per, covers) {
  const hidden = (v) => covers.some((bits) => (bits[v >> 3] >> (v & 7)) & 1), out = new Uint32Array(index.length);
  let n = 0;
  for (let t = 0; t < triangles.length; t += 3) {
    if (hidden(triangles[t]) && hidden(triangles[t + 1]) && hidden(triangles[t + 2])) continue;
    out.set(index.subarray(t * per, (t + 3) * per), n); n += 3 * per;
  }
  return out.slice(0, n);
}
