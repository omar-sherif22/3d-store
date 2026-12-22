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
    const size = attr.itemSize, out = new (smooth ? Float32Array : attr.array.constructor)((n + pairs.length) * size);
    for (let i = 0; i < n + pairs.length; i++) {
      const pair = i >= n ? pairs[i - n] : null;
      for (let c = 0; c < size; c++) {
        let v = 0;
        if (smooth) for (const [u, w] of pair ? mid.get(pair.k) : old[weld[i]]) v += w * attr.getComponent(rep[u], c);
        else v = pair ? (attr.getComponent(pair.a, c) + attr.getComponent(pair.b, c)) / 2 : attr.getComponent(i, c);
        out[i * size + c] = v;
      }
    }
    return new THREE.BufferAttribute(out, size, smooth ? false : attr.normalized);
  };
  // Joints and their weights are copied from one end of the edge: joint numbers can't be averaged.
  const copy = (attr) => {
    const size = attr.itemSize, out = new attr.array.constructor((n + pairs.length) * size);
    for (let i = 0; i < n + pairs.length; i++) for (let c = 0; c < size; c++) out[i * size + c] = attr.array[(i < n ? i : pairs[i - n].a) * size + c];
    return new THREE.BufferAttribute(out, size, attr.normalized);
  };
  const next = new THREE.BufferGeometry();
  for (const [name, attr] of Object.entries(geo.attributes)) next.setAttribute(name, name.startsWith('skin') ? copy(attr) : make(attr, name === 'position'));
  for (const [name, list] of Object.entries(geo.morphAttributes)) if (name === 'position') next.morphAttributes[name] = list.map((a) => make(a, true));
  next.morphTargetsRelative = geo.morphTargetsRelative;
  next.setIndex(tris);
  next.computeVertexNormals();
  return next;
}
