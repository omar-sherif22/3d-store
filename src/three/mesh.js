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
  for (const [name, attr] of Object.entries(geo.attributes)) if (!/^skin/.test(name)) next.setAttribute(name, make(attr, name === 'position'));
  if (geo.attributes.skinIndex) bonesBetween(geo, next, n, pairs);
  for (const [name, list] of Object.entries(geo.morphAttributes)) if (name === 'position') next.morphAttributes[name] = list.map((a) => make(a, true));
  next.morphTargetsRelative = geo.morphTargetsRelative;
  next.setIndex(tris);
  next.computeVertexNormals();
  return next;
}

// Bone numbers can't be averaged: a new vertex takes the bones of both its ends, each at half its share, and keeps the four strongest.
function bonesBetween(geo, next, n, pairs) {
  const { skinIndex: J, skinWeight: W } = geo.attributes, count = n + pairs.length, bones = new Uint8Array(count * 4), shares = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    const sum = new Map();
    for (const v of i < n ? [i] : [pairs[i - n].a, pairs[i - n].b]) for (let c = 0; c < 4; c++) { const w = W.getComponent(v, c), b = J.getComponent(v, c); if (w > 0) sum.set(b, (sum.get(b) ?? 0) + w); }
    const best = [...sum].sort((a, b) => b[1] - a[1]).slice(0, 4), all = best.reduce((t, b) => t + b[1], 0) || 1;
    best.forEach(([b, w], c) => { bones[i * 4 + c] = b; shares[i * 4 + c] = w / all; });
  }
  next.setAttribute('skinIndex', new THREE.BufferAttribute(bones, 4)); next.setAttribute('skinWeight', new THREE.BufferAttribute(shares, 4));
}

const placeOf = (p, i) => `${Math.round(p[i * 3] * 1e5)},${Math.round(p[i * 3 + 1] * 1e5)},${Math.round(p[i * 3 + 2] * 1e5)}`;
// Which vertices sit at the same place (UV seams split them), so their normals can be joined again after a morph.
function weldOf(p) {
  const at = new Map(), weld = new Int32Array(p.length / 3);
  for (let i = 0; i < weld.length; i++) { const k = placeOf(p, i); if (!at.has(k)) at.set(k, at.size); weld[i] = at.get(k); }
  return weld;
}
// The normals of one shape, joined across the seams.
function normalsOf(p, index, weld) {
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(p, 3)); geo.setIndex(index); geo.computeVertexNormals();
  const n = geo.attributes.normal.array, sum = new Float32Array(n.length);
  for (let i = 0; i < weld.length; i++) for (let c = 0; c < 3; c++) sum[weld[i] * 3 + c] += n[i * 3 + c];
  for (let i = 0; i < weld.length; i++) { const j = weld[i] * 3, l = Math.hypot(sum[j], sum[j + 1], sum[j + 2]) || 1; for (let c = 0; c < 3; c++) n[i * 3 + c] = sum[j + c] / l; }
  return n;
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
// Each file carries other shapes made in Blender: "heavy" and "thin", and for a top "under", drawn in to sit below a jacket.
// They are mixed on the processor, normals included, and only when something changes, so a frame costs nothing extra.
export function takeMorphs(geo, names) {
  const base = Float32Array.from(geo.attributes.position.array), weld = weldOf(base), normal = normalsOf(base, geo.index, weld), shapes = {};
  for (const name in names) {
    const move = geo.morphAttributes.position[names[name]].array, bend = normalsOf(base.map((v, i) => v + move[i]), geo.index, weld);
    shapes[name] = { move, bend: bend.map((v, i) => v - normal[i]) };
  }
  geo.morphAttributes = {}; geo.setAttribute('normal', new THREE.BufferAttribute(Float32Array.from(normal), 3));
  return { geo, base, normal, shapes };
}
// `w`: shape name -> how much of it
export function applyMorphs({ geo, base, normal, shapes }, w) {
  const { position: p, normal: n } = geo.attributes, on = Object.keys(shapes).filter((k) => w[k]).map((k) => [shapes[k], w[k]]);
  p.array.set(base); n.array.set(normal);
  for (const [{ move, bend }, k] of on) for (let i = 0; i < base.length; i++) { p.array[i] += move[i] * k; n.array[i] += bend[i] * k; }
  p.needsUpdate = n.needsUpdate = true;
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
