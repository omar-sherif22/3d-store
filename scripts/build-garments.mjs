// Measures each character and generates the base layer + garments around it.  Run: npm run models, then npm run garments
import * as THREE from 'three';
import { writeFileSync, mkdirSync } from 'node:fs';
import { loadCharacter, samplePoints } from './lib-character.mjs';
import { clamp, lerp, smooth, radius, rowAt, toTube, fromTube, girth } from '../src/tubes.js';

const TAU = Math.PI * 2;
const CFG = {
  male: { raw: 'remy', crotch: 0.79, shoulder: 0.178, armpit: 1.27, skinLeg: 0.47, baseSleeve: 0.32, baseLeg: 0.43, waistTop: 1.03, legEnd: 0.425,
    vest: { hem: 0.845, neck: [1.425, -0.035, 0.42, 0.1, 0.095], hole: [0.2, 1.35, 0.072, 0.112] }, shorts: { hem: 0.6, waist: 1.0, leg: 0.012 },
    tee: { ease: 0.014, taper: 0.03, arm: 0.018, armGrow: 0.07, hem: 0.765, sleeve: 0.36, neck: [1.44, -0.035, 0.42, 0.088, 0.076] },
    hoodie: { ease: 0.026, taper: 0.02, arm: 0.02, armGrow: 0.0, hem: 0.775, sleeve: 0.675, neck: [1.44, -0.035, 0.45, 0.09, 0.08] },
    pants: { ease: 0.007, leg: 0.018, taper: 0.07, hem: 0.055 } },
  female: { raw: 'megan', crotch: 0.855, shoulder: 0.156, armpit: 1.28, skinLeg: 0, baseSleeve: 0.315, baseLeg: 0.095, waistTop: 1.075, legEnd: 0.085,
    vest: { hem: 1.125, neck: [1.435, 0.0, 0.45, 0.076, 0.076], hole: [0.18, 1.352, 0.066, 0.098] }, shorts: { hem: 0.63, waist: 1.03, leg: 0.02 },
    tee: { ease: 0.009, taper: 0.22, arm: 0.011, armGrow: 0.04, hem: 0.83, sleeve: 0.335, neck: [1.445, 0.0, 0.45, 0.07, 0.066] },
    hoodie: { ease: 0.022, taper: 0.1, arm: 0.018, armGrow: 0.0, hem: 0.86, sleeve: 0.655, neck: [1.445, 0.0, 0.5, 0.08, 0.072] },
    pants: { ease: 0.005, leg: 0.009, taper: 0.16, hem: 0.06 } },
};

// ---------- measuring ----------
function blurRows(a, n, nt, passes) {
  for (let p = 0; p < passes; p++) {
    const b = a.slice();
    for (let i = 0; i < n; i++) for (let j = 0; j < nt; j++) {
      const up = Math.max(0, i - 1), dn = Math.min(n - 1, i + 1), l = (j + nt - 1) % nt, r = (j + 1) % nt;
      a[i * nt + j] = 0.4 * b[i * nt + j] + 0.15 * (b[up * nt + j] + b[dn * nt + j] + b[i * nt + l] + b[i * nt + r]);
    }
  }
}
function measure(points, { arm = 0, s0, s1, ds = 0.01, nt, valid, axis, passes = 4 }) {
  const n = Math.round((s1 - s0) / ds) + 1, rows = Array.from({ length: n }, () => []);
  for (const [x, y, z] of points) {
    const s = arm ? x * arm : y, i = Math.round((s - s0) / ds);
    if (i >= 0 && i < n) rows[i].push(arm ? [y, z] : [x, z]);
  }
  const cu = new Array(n), cv = new Array(n), R = new Float64Array(n * nt), ok = rows.map((r, i) => r.length > 20 && valid(s0 + i * ds));
  rows.forEach((r, i) => {
    if (!ok[i]) return;
    const a = r.map((p) => p[0]), b = r.map((p) => p[1]), m = (q) => (q.reduce((x, y) => Math.min(x, y)) + q.reduce((x, y) => Math.max(x, y))) / 2;
    cu[i] = axis === 'center' ? 0 : m(a); cv[i] = m(b);
  });
  const first = ok.indexOf(true), last = ok.lastIndexOf(true);
  const gap = (arr) => { // fill unmeasured rows: hold at the ends, interpolate inside
    for (let i = 0; i < n; i++) if (!ok[i]) {
      let a = i, b = i; while (a >= 0 && !ok[a]) a--; while (b < n && !ok[b]) b++;
      arr[i] = a < 0 ? arr[first] : b >= n ? arr[last] : lerp(arr[a], arr[b], (i - a) / (b - a));
    }
  };
  gap(cu); gap(cv);
  for (let p = 0; p < 6; p++) for (const a of [cu, cv]) { const b = a.slice(); for (let i = 1; i < n - 1; i++) a[i] = (b[i - 1] + 2 * b[i] + b[i + 1]) / 4; }
  rows.forEach((r, i) => {
    if (!ok[i]) return;
    const bin = new Float64Array(nt);
    for (const [u, v] of r) { const j = Math.round((((Math.atan2(u - cu[i], v - cv[i]) / TAU) % 1 + 1) % 1) * nt) % nt; bin[j] = Math.max(bin[j], Math.hypot(u - cu[i], v - cv[i])); }
    for (let j = 0; j < nt; j++) {
      if (bin[j]) { R[i * nt + j] = bin[j]; continue; }
      let a = 1, b = 1; while (!bin[(j - a + nt) % nt] && a < nt) a++; while (!bin[(j + b) % nt] && b < nt) b++;
      R[i * nt + j] = lerp(bin[(j - a + nt) % nt], bin[(j + b) % nt], a / (a + b));
    }
  });
  for (let j = 0; j < nt; j++) { const col = Array.from({ length: n }, (_, i) => R[i * nt + j]); gap(col); col.forEach((v, i) => (R[i * nt + j] = v)); }
  blurRows(R, n, nt, passes);
  return { arm, s0, ds, n, nt, cu, cv, R: Array.from(R) };
}

// > 0 outside the neck hole, in metres
const neckHole = ([cy, cz, tilt, a, b], x, y, z) => (Math.hypot(x / a, (z - cz - (y - cy) * Math.tan(tilt)) * Math.cos(tilt) / b) - 1) * b;

// the opening is tilted forward, so it must stop at the nape or it would come out through the upper back
const neckFloor = ([, cz], z, nape = 1.463) => lerp(nape, 1.36, smooth(cz - 0.02, cz + 0.05, z));

// ---------- fields ----------
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
const tubeD = (t, x, y, z) => { const [th, s, r] = toTube(t, x, y, z); return r - radius(t, th, s); };
const grad = (f, p, e = 0.003) => {
  const g = new THREE.Vector3(f(p.x + e, p.y, p.z) - f(p.x - e, p.y, p.z), f(p.x, p.y + e, p.z) - f(p.x, p.y - e, p.z), f(p.x, p.y, p.z + e) - f(p.x, p.y, p.z - e)).divideScalar(2 * e);
  return g;
};
const dist = (f, p) => f(p.x, p.y, p.z) / Math.max(0.5, grad(f, p).length());
function field(T, { arms = true, legs = true, torsoFrom = -1, split = 0 }, c) {
  return (x, y, z) => {
    let d = -smin(-tubeD(T.torso, x, y, z), y - torsoFrom, torsoFrom > 0 ? 0.05 : 0.001);
    if (arms && y > 1.1) d = smin(d, Math.max(tubeD(x > 0 ? T.armL : T.armR, x, y, z), c.shoulder - 0.05 - Math.abs(x)), 0.04);
    if (legs && y < c.crotch + 0.13) d = smin(d, Math.max(-smin(-Math.min(tubeD(T.legL, x, y, z), tubeD(T.legR, x, y, z)), c.crotch + 0.085 - y, 0.08), split * smooth(c.crotch - 0.015, c.crotch - 0.05, y) - Math.abs(x)), 0.02); // `split` keeps the two legs apart; // fades into the hips, no ledge
    return d;
  };
}

// ---------- meshing (surface nets, then projection + relaxation) ----------
function surface(f, lo, hi, h) {
  const n = lo.map((a, i) => Math.ceil((hi[i] - a) / h) + 1), V = new Float32Array(n[0] * n[1] * n[2]), id = (i, j, k) => i + n[0] * (j + n[1] * k);
  for (let k = 0; k < n[2]; k++) for (let j = 0; j < n[1]; j++) for (let i = 0; i < n[0]; i++) V[id(i, j, k)] = f(lo[0] + i * h, lo[1] + j * h, lo[2] + k * h);
  const cell = new Map(), P = [], I = [];
  for (let k = 0; k < n[2] - 1; k++) for (let j = 0; j < n[1] - 1; j++) for (let i = 0; i < n[0] - 1; i++) {
    const c = new THREE.Vector3(); let m = 0;
    const v = (a) => V[id(i + (a & 1), j + ((a >> 1) & 1), k + (a >> 2))];
    for (let a = 0; a < 8; a++) for (const b of [1, 2, 4]) if (!(a & b)) {
      const p = v(a), q = v(a | b); if (p < 0 === q < 0) continue;
      const t = p / (p - q); m++;
      c.x += (a & 1) + (b === 1 ? t : 0); c.y += ((a >> 1) & 1) + (b === 2 ? t : 0); c.z += (a >> 2) + (b === 4 ? t : 0);
    }
    if (m) { cell.set(id(i, j, k), P.length); P.push(new THREE.Vector3(lo[0] + (i + c.x / m) * h, lo[1] + (j + c.y / m) * h, lo[2] + (k + c.z / m) * h)); }
  }
  const quad = (a, b, c, d, flip) => { const q = [a, b, c, d].map((x) => cell.get(x)); if (q.some((x) => x === undefined)) return; flip ? I.push(q[0], q[2], q[1], q[0], q[3], q[2]) : I.push(q[0], q[1], q[2], q[0], q[2], q[3]); };
  for (let k = 1; k < n[2] - 1; k++) for (let j = 1; j < n[1] - 1; j++) for (let i = 1; i < n[0] - 1; i++) {
    const a = V[id(i, j, k)] < 0;
    if (a !== V[id(i + 1, j, k)] < 0) quad(id(i, j - 1, k - 1), id(i, j, k - 1), id(i, j, k), id(i, j - 1, k), !a);
    if (a !== V[id(i, j + 1, k)] < 0) quad(id(i - 1, j, k - 1), id(i - 1, j, k), id(i, j, k), id(i, j, k - 1), !a);
    if (a !== V[id(i, j, k + 1)] < 0) quad(id(i - 1, j - 1, k), id(i, j - 1, k), id(i, j, k), id(i - 1, j, k), !a);
  }
  const nb = neighbours(P.length, I);
  for (let it = 0; it < 6; it++) {
    const Q = P.map((p, i) => { const m = new THREE.Vector3(); nb[i].forEach((j) => m.add(P[j])); return p.clone().lerp(m.divideScalar(nb[i].length || 1), 0.5); });
    Q.forEach((q, i) => { const g = grad(f, q), l = Math.max(0.5, g.length()); P[i] = q.addScaledVector(g, -f(q.x, q.y, q.z) / (l * l)); });
  }
  return { P, I };
}
function neighbours(n, I) { const s = Array.from({ length: n }, () => new Set()); for (let t = 0; t < I.length; t += 3) for (let e = 0; e < 3; e++) { const a = I[t + e], b = I[t + (e + 1) % 3]; s[a].add(b); s[b].add(a); } return s.map((x) => [...x]); }
// keep the part where g > 0, splitting triangles so every hem is a clean line
function cut({ P, I }, g) {
  const val = P.map((p) => { const v = g(p); return Math.abs(v) < 1e-5 ? 1e-5 : v; }), out = [], made = new Map(), Q = P.slice();
  const mid = (a, b) => { const k = a < b ? a + '_' + b : b + '_' + a; if (!made.has(k)) { made.set(k, Q.length); Q.push(P[a].clone().lerp(P[b], val[a] / (val[a] - val[b]))); } return made.get(k); };
  for (let t = 0; t < I.length; t += 3) {
    const poly = [];
    for (let e = 0; e < 3; e++) { const a = I[t + e], b = I[t + (e + 1) % 3]; if (val[a] > 0) poly.push(a); if (val[a] > 0 !== val[b] > 0) poly.push(mid(a, b)); }
    for (let k = 1; k + 1 < poly.length; k++) out.push(poly[0], poly[k], poly[k + 1]);
  }
  const map = new Map(), R = [], J = out.map((i) => { if (!map.has(i)) { map.set(i, R.length); R.push(Q[i]); } return map.get(i); });
  return { P: R, I: J };
}
function largest({ P, I }) { // drop loose scraps, such as the throat inside a neck hole
  const root = P.map((_, i) => i), find = (i) => { while (root[i] !== i) i = root[i] = root[root[i]]; return i; }, size = new Map();
  for (let t = 0; t < I.length; t += 3) { root[find(I[t + 1])] = find(I[t]); root[find(I[t + 2])] = find(I[t]); }
  for (const i of I) size.set(find(i), (size.get(find(i)) ?? 0) + 1);
  const main = [...size].sort((a, b) => b[1] - a[1])[0][0], keep = [];
  for (let t = 0; t < I.length; t += 3) if (find(I[t]) === main) keep.push(I[t], I[t + 1], I[t + 2]);
  return cut({ P, I: keep }, () => 1);
}
// turn raw borders into folded hems so the cloth has visible thickness
function hems({ P, I }, f, depth = 0.016, thick = 0.0035) {
  const edges = new Map();
  for (let t = 0; t < I.length; t += 3) for (let e = 0; e < 3; e++) { const a = I[t + e], b = I[t + (e + 1) % 3]; if (edges.has(b + '_' + a)) edges.delete(b + '_' + a); else edges.set(a + '_' + b, [a, b]); }
  const inward = new Map(), nb = neighbours(P.length, I), rim = new Set([...edges.values()].flat());
  for (let pass = 0; pass < 2; pass++) for (const i of rim) { // even out the sliver spacing along the edge
    const r = nb[i].filter((j) => rim.has(j) && (edges.has(i + '_' + j) || edges.has(j + '_' + i)));
    if (r.length === 2) P[i] = P[i].clone().multiplyScalar(0.5).addScaledVector(P[r[0]], 0.25).addScaledVector(P[r[1]], 0.25);
  }
  for (const i of rim) { const m = new THREE.Vector3(); let n = 0; for (const j of nb[i]) if (!rim.has(j)) { m.add(P[j]); n++; } inward.set(i, n ? m.divideScalar(n).sub(P[i]).normalize() : new THREE.Vector3()); }
  const a1 = new Map(), a2 = new Map();
  for (const i of rim) { const g = grad(f, P[i]).normalize(); a1.set(i, P.push(Object.assign(P[i].clone().addScaledVector(g, -thick), { inset: thick })) - 1); a2.set(i, P.push(Object.assign(P[i].clone().addScaledVector(g, -thick).addScaledVector(inward.get(i), depth), { inset: thick })) - 1); }
  for (const [a, b] of edges.values()) for (const [x, y] of [[(i) => i, (i) => a1.get(i)], [(i) => a1.get(i), (i) => a2.get(i)]]) I.push(b, a, 0, 0, 0, 0), I.splice(-6, 6, x(b), x(a), y(a), x(b), y(a), y(b));
  return { P, I };
}

// ---------- skin weights borrowed from the character ----------
function weightLookup(ch, names) {
  const cellSize = 0.03, grid = new Map(), key = (x, y, z) => `${Math.floor(x / cellSize)},${Math.floor(y / cellSize)},${Math.floor(z / cellSize)}`;
  for (const m of ch.meshes) if (!/hair|eye|lash|shoe|sneaker/i.test(m.name)) m.weights.forEach((w, i) => {
    if (w.some(([b]) => /Hand.+\d/.test(b))) return;
    const p = m.pos.slice(i * 3, i * 3 + 3), k = key(...p); (grid.get(k) ?? grid.set(k, []).get(k)).push([p, w]);
  });
  return (p, c) => {
    let best = [];
    for (let ring = 2; ring < 9 && best.length < 6; ring += 2) {
      best = [];
      const a = [p.x, p.y, p.z].map((v) => Math.floor(v / cellSize));
      for (let i = -ring; i <= ring; i++) for (let j = -ring; j <= ring; j++) for (let k = -ring; k <= ring; k++) for (const [q, w] of grid.get(`${a[0] + i},${a[1] + j},${a[2] + k}`) ?? []) {
        if (p.y < c.crotch && Math.abs(p.x) > 0.004 && q[0] * p.x < 0) continue;
        best.push([Math.hypot(q[0] - p.x, q[1] - p.y, q[2] - p.z), w]);
      }
    }
    best.sort((x, y) => x[0] - y[0]);
    const acc = new Float64Array(names.length);
    for (const [d, w] of best.slice(0, 8)) for (const [b, v] of w) acc[names.indexOf(b)] += v / (d + 0.004);
    const tot = acc.reduce((x, y) => x + y, 0) || 1;
    return acc.map((x) => x / tot);
  };
}

// The models have no skin under their clothes, and measuring those clothes gives a lumpy, arched body. So the torso and
// the legs are drawn here instead: rows of [height, half width, front, back, centre z] in metres on the 1.75 m model.
// The site then scales them to the exact girths from src/data/body-model.js.
const BODY = {
  male: {
    torso: [[0.55, 0.15, 0.085, 0.095, 0.004], [0.79, 0.162, 0.092, 0.106, 0.004], [0.86, 0.170, 0.098, 0.118, 0.002], [0.92, 0.168, 0.101, 0.114, 0], [1.0, 0.156, 0.100, 0.098, -0.004], [1.06, 0.149, 0.098, 0.092, -0.008], [1.12, 0.149, 0.098, 0.094, -0.013],
      [1.2, 0.159, 0.104, 0.102, -0.019], [1.27, 0.169, 0.111, 0.107, -0.024], [1.33, 0.170, 0.103, 0.108, -0.029], [1.38, 0.163, 0.082, 0.100, -0.033], [1.42, 0.140, 0.062, 0.085, -0.034]],
    leg: [[0.43, 0.049, 0.056, 0.058, 0.0965, -0.026], [0.47, 0.048, 0.057, 0.057, 0.095, -0.018], [0.52, 0.054, 0.061, 0.060, 0.093, -0.010], [0.6, 0.065, 0.071, 0.070, 0.090, -0.003], [0.7, 0.078, 0.083, 0.083, 0.087, 0.001], [0.78, 0.085, 0.091, 0.092, 0.085, 0.003], [0.91, 0.087, 0.094, 0.096, 0.085, 0.003]], legFrom: 0.44 },
  female: {
    torso: [[0.55, 0.16, 0.085, 0.095, -0.002], [0.79, 0.170, 0.086, 0.100, -0.002], [0.86, 0.176, 0.091, 0.114, -0.003], [0.92, 0.174, 0.093, 0.115, -0.003], [0.98, 0.161, 0.092, 0.101, -0.002], [1.04, 0.143, 0.088, 0.087, 0], [1.1, 0.130, 0.083, 0.080, 0.001], [1.16, 0.131, 0.084, 0.080, 0.001],
      [1.22, 0.139, 0.094, 0.083, 0], [1.27, 0.145, 0.101, 0.086, -0.001], [1.32, 0.148, 0.093, 0.088, -0.002], [1.37, 0.146, 0.075, 0.083, -0.003], [1.41, 0.134, 0.058, 0.072, 0]],
    leg: [[0.07, 0.027, 0.037, 0.037, 0.151, -0.037], [0.12, 0.027, 0.036, 0.038, 0.149, -0.037], [0.17, 0.033, 0.037, 0.043, 0.146, -0.034], [0.24, 0.046, 0.046, 0.057, 0.141, -0.028], [0.32, 0.053, 0.052, 0.064, 0.135, -0.021], [0.4, 0.050, 0.053, 0.057, 0.128, -0.013], [0.47, 0.049, 0.057, 0.052, 0.122, -0.006], [0.52, 0.052, 0.059, 0.054, 0.118, -0.004],
      [0.6, 0.063, 0.067, 0.066, 0.111, -0.002], [0.7, 0.076, 0.080, 0.081, 0.102, 0], [0.8, 0.084, 0.090, 0.093, 0.094, 0], [0.97, 0.086, 0.093, 0.098, 0.090, 0]], legFrom: 0 },
};
const oval = (a, f, b, th, n) => { const c = Math.cos(th), s = Math.abs(Math.sin(th)); return (((s / a) ** n + (Math.abs(c) / (c > 0 ? f : b)) ** n) ** (-1 / n)); };
function drawn(t, rows, side = 0) { // fill a tube from drawn rows; side 0 = torso, 1 or -1 = a leg
  const { n, nt, s0, ds } = t, at = (y, k) => { let i = 0; while (i < rows.length - 2 && rows[i + 1][0] < y) i++; const [a, b] = [rows[i], rows[i + 1]]; return lerp(a[k], b[k], clamp((y - a[0]) / (b[0] - a[0]), 0, 1)); };
  const soft = (y, k) => { let a = 0, w = 0; for (let d = -4; d <= 4; d++) { const g = Math.exp(-d * d / 5); a += g * at(y + d * 0.01, k); w += g; } return a / w; };
  const R = [], cu = [], cv = [];
  for (let i = 0; i < n; i++) { const y = s0 + i * ds, [a, f, b] = [1, 2, 3].map((k) => soft(y, k)); cu.push(side ? soft(y, 4) * side : 0); cv.push(soft(y, side ? 5 : 4)); for (let j = 0; j < nt; j++) R.push(oval(a, f, b, (j / nt) * TAU, side ? 2.1 : 2.35)); }
  return { ...t, R, cu, cv };
}
const over = (a, b, k) => { const mix = (x, y, per) => x.map((v, q) => lerp(v, y[q], k(a.s0 + Math.floor(q / per) * a.ds))); return { ...a, R: mix(a.R, b.R, a.nt), cu: mix(a.cu, b.cu, 1), cv: mix(a.cv, b.cv, 1) }; };
// Under the sleeve: carry the bare upper arm up to a rounded shoulder cap instead of measuring the loose sleeve.
function smoothArm(t, c) {
  const i0 = Math.round((c.baseSleeve + 0.035 - t.s0) / t.ds), ref = Array.from({ length: t.nt }, (_, j) => [0, 1, 2].reduce((a, d) => a + t.R[(i0 + d) * t.nt + j], 0) / 3), mean = ref.reduce((a, b) => a + b) / t.nt;
  const R = t.R.map((r, q) => { const s = t.s0 + Math.floor(q / t.nt) * t.ds, k = smooth(c.baseSleeve + 0.035, c.baseSleeve + 0.01, s); return lerp(r, lerp(ref[q % t.nt], mean, 0.5) * (1 + 0.12 * smooth(c.baseSleeve + 0.03, c.shoulder + 0.035, s)), k); });
  return { ...t, R };
}

// ---------- garments ----------
const withR = (t, fn) => { const R = new Array(t.R.length); for (let i = 0; i < t.n; i++) for (let j = 0; j < t.nt; j++) R[i * t.nt + j] = fn(t.R[i * t.nt + j], t.s0 + i * t.ds, (j / t.nt) * TAU); return { ...t, R }; };
// cloth hangs: walking down, the radius may shrink only by `taper` per metre
function hang(t, from, to, taper, dir = -1) {
  const i0 = Math.round((from - t.s0) / t.ds), i1 = Math.round((to - t.s0) / t.ds);
  for (let i = i0; dir < 0 ? i >= i1 : i <= i1; i += dir) for (let j = 0; j < t.nt; j++) t.R[i * t.nt + j] = Math.max(t.R[i * t.nt + j], t.R[(i - dir) * t.nt + j] - taper * t.ds);
  blurRows(t.R, t.n, t.nt, 3);
  return t;
}

function build(sex, ch) {
  const c = CFG[sex], names = Object.keys(ch.bones);
  const cloth = ch.meshes.filter((m) => !/hair|eye|lash|shoe|sneaker/i.test(m.name)).flatMap((m) => samplePoints(m).map((p) => [...p, m.name]));
  const skin = cloth.filter((p) => /body/i.test(p[3]));
  const arm = (d) => measure(cloth.filter((p) => p[0] * d > c.shoulder && p[1] > 1.28), { arm: d, s0: 0.1, s1: 0.72, nt: 32, valid: (s) => s > c.shoulder + 0.085 && s < 0.69 });
  const leg = (d) => {
    const pts = cloth.filter((p) => p[0] * d > 0.001 && p[1] < c.crotch + 0.02 && (p[1] > c.skinLeg + 0.2 || !c.skinLeg || /body/i.test(p[3])) && !(p[1] > 0.5 && /body/i.test(p[3])));
    return measure(pts, { s0: 0.02, s1: c.crotch + 0.12, nt: 48, valid: (s) => s > 0.1 && s < c.crotch - 0.02 && (!c.skinLeg || s < c.skinLeg || s > c.crotch - 0.06), passes: 6 });
  };
  const T = {
    torso: measure(cloth.filter((p) => !(p[1] > c.armpit - 0.07 && Math.abs(p[0]) > c.shoulder - 0.01)), { s0: 0.55, s1: 1.53, nt: 64, axis: 'center', valid: () => true, passes: 6 }),
    armL: arm(1), armR: arm(-1), legL: leg(1), legR: leg(-1),
  };
  for (const k of ['armL', 'armR']) T[k] = smoothArm(T[k], c);
  for (const [k, d] of [['legL', 1], ['legR', -1]]) { // both legs alike; real shins stay where the model has them
    const own = measure(skin.filter((p) => p[0] * d > 0.001 && p[1] < 0.47), { s0: 0.02, s1: c.crotch + 0.12, nt: 48, valid: (s) => s > 0.1 && s < 0.46, passes: 8 });
    const art = drawn(T[k], BODY[sex].leg, d); T[k] = c.skinLeg ? over(own, art, (y) => smooth(0.4, 0.47, y)) : art;
  }
  // the neck is real skin above 1.47 m: start from its own cross-section and flow down into the drawn shoulders
  const ring = measure(skin.filter((p) => p[1] > 1.46 && p[1] < 1.512 && Math.abs(p[0]) < 0.078 && p[2] < 0.06), { s0: 0.55, s1: 1.53, nt: 64, axis: 'center', valid: (s) => s > 1.463 && s < 1.507, passes: 3 });
  const low = (t) => ({ ...t, R: t.R.map((_, q) => { const i = Math.floor(q / t.nt), j = q % t.nt; let r = 0; for (let k = 0; k <= 4; k++) { let a = 0; for (let m = 0; m < t.nt; m++) a += t.R[i * t.nt + m] * Math.cos((k * m * TAU) / t.nt); r += (a / t.nt) * (k ? 2 : 1) * Math.cos((k * j * TAU) / t.nt); } return r; }) });
  T.torso = over(drawn(T.torso, BODY[sex].torso), low(ring), (y) => smooth(1.405, 1.468, y));
  blurRows(T.torso.R, T.torso.n, T.torso.nt, 2);
  T.torso.R = T.torso.R.map((r, q) => r - 0.0025 * smooth(1.478, 1.488, T.torso.s0 + Math.floor(q / T.torso.nt) * T.torso.ds)); // tuck just inside the real neck
  const body = field(T, { torsoFrom: c.crotch + 0.01, split: 0.008 }, c);
  const lookup = weightLookup(ch, names);
  const neckCut = (n, nape) => (p) => Math.min(-smin(-neckHole(n, p.x, p.y, p.z), p.y - neckFloor(n, p.z, nape), 0.03), 1.515 - p.y);
  const pieces = {};

  function finish(name, mesh, f, { tubes = T, pocketOf = () => 0, extra = {} }) {
    const { P, I } = mesh, n = P.length, col = { pos: [], nrm: [], tube: [], aux: [] };
    const avg = {}; // mean gap between this garment and the body, per tube row
    for (const k of Object.keys(T)) avg[k] = Array.from({ length: T[k].n }, (_, i) => { const s = T[k].s0 + i * T[k].ds; return (girth(tubes[k], s) - girth(T[k], s)) / TAU; });
    let W = P.map((p) => lookup(p, c));
    const nb = neighbours(n, I);
    for (let it = 0; it < 10; it++) W = W.map((w, i) => { const m = new Float64Array(names.length); for (const j of nb[i]) for (let b = 0; b < m.length; b++) m[b] += W[j][b] / nb[i].length; return nb[i].length ? w.map((x, b) => 0.5 * x + 0.5 * m[b]) : w; });
    const si = [], sw = [];
    P.forEach((p, i) => {
      const N = grad(f, p).normalize(), gap = Math.max(0, dist(body, p));
      const wArm = p.y > 1.15 ? smooth(c.shoulder + 0.005, c.shoulder + 0.07, Math.abs(p.x)) : 0, wLeg = ['skin', 'shorts', 'pants'].includes(name) ? smooth(c.crotch + 0.02, c.crotch - 0.05, p.y) : 0;
      const k = wArm > 0 ? (p.x > 0 ? 'armL' : 'armR') : wLeg > 0 ? (p.x > 0 ? 'legL' : 'legR') : 'torso';
      const [th, s] = toTube(T[k], p.x, p.y, p.z);
      col.pos.push(p.x, p.y, p.z); col.nrm.push(N.x, N.y, N.z);
      col.tube.push(Object.keys(T).indexOf(k), th, s, gap);
      col.aux.push(p.inset ?? 0, wArm * Math.sign(p.x), wLeg * Math.sign(p.x), pocketOf(p));
      const top = [...W[i]].map((v, b) => [v, b]).sort((a, b) => b[0] - a[0]).slice(0, 4), tot = top.reduce((a, b) => a + b[0], 0);
      const q = top.map(([v]) => Math.round((v / tot) * 65535)); q[0] += 65535 - q.reduce((a, b) => a + b, 0); // must add up exactly, or the cloth shifts
      top.forEach(([, b], j) => { si.push(b); sw.push(q[j]); });
    });
    pieces[name] = { ...col, index: I, skinIndex: si, skinWeight: sw, meta: { avg, ...extra } };
    console.log(sex, name, n, 'verts', I.length / 3, 'tris');
  }
  const box = (x, y0, y1, z0 = -0.24, z1 = 0.28) => [[-x, y0, z0], [x, y1, z1]];

  { // skin, drawn only where the model has none of its own
    const sl = c.baseSleeve + 0.05, f = (x, y, z) => body(x, y, z) + 0.002 * Math.max(smooth(c.baseSleeve + 0.022, c.baseSleeve + 0.038, Math.abs(x)), smooth(c.legEnd + 0.025, c.legEnd + 0.012, y));
    let m = surface(f, ...box(sl + 0.03, c.legEnd - 0.03, 1.52), 0.0115);
    m = cut(m, (p) => Math.min(1.502 - p.y, sl - Math.abs(p.x), p.y - c.legEnd));
    finish('skin', largest(m), f, {});
  }
  { // undershirt (men) or sports top (women)
    const g = c.vest, t = { ...T, torso: hang(withR(T.torso, () => 0), 1.2, 0.8, 1) }; t.torso = withR(T.torso, (r, y) => r + lerp(0.005, 0.003, smooth(1.2, 1.35, y)));
    const f = field(t, { legs: false }, c), nk = neckCut(g.neck), [hx, hy, rx, ry] = g.hole;
    let m = surface(f, ...box(0.23, g.hem - 0.03, 1.53), 0.009);
    m = cut(m, nk); m = cut(m, (p) => Math.min((Math.hypot((Math.abs(p.x) - hx) / rx, (p.y - hy) / ry) - 1) * rx, hx - Math.abs(p.x) + 0.004)); m = largest(cut(m, (p) => p.y - g.hem));
    finish('vest', hems(m, f, 0.01, 0.0015), f, { tubes: t, extra: { hem: g.hem } });
  }
  { // boxers (men) or athletic shorts (women): loose at the leg
    const g = c.shorts, t = { ...T, torso: withR(T.torso, (r) => r + 0.0055) };
    for (const k of ['legL', 'legR']) t[k] = hang(withR(T[k], (r, y) => r + lerp(0.0055, g.leg, smooth(c.crotch, c.crotch - 0.12, y))), c.crotch - 0.06, g.hem - 0.04, 0.09);
    const f = field(t, { arms: false, torsoFrom: c.crotch + 0.01, split: 0.0055 }, c);
    let m = surface(f, ...box(0.3, g.hem - 0.03, g.waist + 0.03), 0.0095);
    m = cut(m, (p) => Math.min(p.y - g.hem, g.waist - p.y));
    finish('shorts', hems(m, f, 0.01, 0.0015), f, { tubes: t, extra: { hem: g.hem, waistTop: g.waist } });
  }
  { // T-shirt
    const g = c.tee, t = { ...T, torso: hang(withR(T.torso, (r, y) => r + lerp(g.ease, 0.005, smooth(1.3, 1.39, y))), 1.24, 0.6, g.taper) }; // close on the shoulders, easier below
    for (const k of ['armL', 'armR']) t[k] = withR(T[k], (r, s) => r + lerp(0.005, g.arm, smooth(c.shoulder + 0.02, c.shoulder + 0.14, s)) + g.armGrow * Math.max(0, s - c.shoulder - 0.04));
    const f = field(t, { legs: false }, c), nk = neckCut(g.neck);
    let m = surface(f, ...box(g.sleeve + 0.03, g.hem - 0.03, 1.53), 0.009);
    m = largest(cut(m, nk)); m = cut(m, (p) => g.sleeve - Math.abs(p.x)); m = cut(m, (p) => p.y - g.hem);
    finish('tee', hems(m, f), f, { tubes: t, extra: { hem: g.hem, sleeve: g.sleeve, neck: g.neck } });
  }
  { // hoodie
    const g = c.hoodie, band = 0.06, t = { ...T, torso: hang(withR(T.torso, (r, y) => r + lerp(g.ease, 0.009, smooth(1.3, 1.4, y))), 1.24, 0.6, g.taper) };
    const hemRow = t.torso; // ribbed hem pulls in, cloth blouses just above it
    t.torso = withR(hemRow, (r, y, th) => { const b = radius(T.torso, th, y) + 0.016, k = smooth(g.hem + band + 0.035, g.hem + band - 0.005, y); return lerp(r + 0.006 * smooth(g.hem + 0.2, g.hem + 0.1, y), Math.max(b, lerp(r, b, 0.55)), k); });
    for (const k of ['armL', 'armR']) t[k] = withR(T[k], (r, s) => r + lerp(lerp(0.009, g.arm, smooth(c.shoulder + 0.02, c.shoulder + 0.16, s)), 0.009, smooth(g.sleeve - band - 0.03, g.sleeve - band + 0.005, s)) + 0.008 * Math.exp(-(((s - g.sleeve + band + 0.05) / 0.03) ** 2)));
    const f = field(t, { legs: false }, c), nk = neckCut(g.neck);
    let m = surface(f, ...box(g.sleeve + 0.03, g.hem - 0.03, 1.54), 0.0105);
    m = largest(cut(m, nk)); m = cut(m, (p) => g.sleeve - Math.abs(p.x)); m = cut(m, (p) => p.y - g.hem);
    const pk = [g.hem + band + 0.028, g.hem + band + 0.195]; // kangaroo pocket
    const pocket = cut({ P: m.P.map((p) => p.clone()), I: m.I.slice() }, (p) => p.z < 0.02 ? -1 : Math.min(p.y - pk[0], pk[1] - p.y, 0.15 - Math.abs(p.x), (0.235 - Math.abs(p.x) - (p.y - pk[0]) * 0.85) * 0.76));
    pocket.P.forEach((p) => p.addScaledVector(grad(f, p).normalize(), 0.009));
    const shell = hems(m, f), pouch = hems(pocket, f, 0.003, 0.0055), off = shell.P.length;
    const mesh = { P: [...shell.P, ...pouch.P], I: [...shell.I, ...pouch.I.map((i) => i + off)] };
    const inPocket = new Set(mesh.P.slice(off));
    finish('hoodie', mesh, f, { tubes: t, pocketOf: (p) => { // 1..2 inside the pocket, crossing 1.5 where it is stitched
      if (!inPocket.has(p)) return 0;
      const e = Math.min(p.y - pk[0], pk[1] - p.y, (0.235 - Math.abs(p.x) - (p.y - pk[0]) * 0.85) * 0.76, 0.15 - Math.abs(p.x));
      return 1 + clamp(e / 0.02, 0, 1); },
      extra: { hem: g.hem, sleeve: g.sleeve, neck: g.neck } });

    // hood: a fan of arches hinged at the front of the neck, so it can swing over the head
    const head = ch.meshes.filter((m) => /hair|body/i.test(m.name)).flatMap((m) => samplePoints(m, 0.01)).filter((p) => p[1] > 1.45 && Math.abs(p[0]) < 0.13);
    const C = { y: 1.43, z: g.neck[1] + 0.05 }; // hinge at the front of the neck
    const headR = Array.from({ length: 73 }, (_, i) => { // reach of the head at every angle: 0 = forward, 90 = up, 180 = back
      const a = (i * 5 * Math.PI) / 180, d = [Math.sin(a), Math.cos(a)]; let r = 0;
      for (const p of head) { const u = p[1] - C.y, v = p[2] - C.z, pr = u * d[0] + v * d[1]; if (pr > 0 && Math.abs(u * d[1] - v * d[0]) < 0.018) r = Math.max(r, pr); }
      return r;
    });
    const halfW = head.reduce((a, p) => (p[1] > 1.55 ? Math.max(a, Math.abs(p[0])) : a), 0);
    const nu = 49, nv = 34, up = [], back = fBack(f, 1.455);
    function fBack(fn, y) { let z = -0.03; while (fn(0, y, z) < 0 && z > -0.3) z -= 0.002; return z; }
    const arch = (t) => { const n = 2 / 2.5, co = Math.cos(t), si = Math.max(0, Math.sin(t)); return [Math.sign(co) * Math.abs(co) ** n, si ** n]; };
    const hr = (deg) => { const i = clamp(deg / 5, 0, 71.99), k = i | 0; return lerp(headR[k], headR[k + 1], i - k); };
    const ring = Array.from({ length: nu }, (_, j) => { // the neckline seam, found on the garment surface
      const psi = lerp(0.7, TAU - 0.7, j / (nu - 1)), [cy, cz, tilt, a, b] = g.neck, q = [Math.sin(psi) * a * 0.97, 0, 0], v = Math.cos(psi) * b * 0.97;
      for (let y = 1.52; y > 1.28; y -= 0.001) { q[1] = y; q[2] = cz + (y - cy) * Math.tan(tilt) + v / Math.cos(tilt); if (f(...q) < 0.004) break; if (y < neckFloor(g.neck, q[2])) { while (f(...q) > 0.004 && q[2] < cz) q[2] += 0.001; break; } }
      return q.map((x) => +x.toFixed(5));
    });
    const nape = ring[(nu - 1) / 2], seamDeg = ((Math.atan2(nape[1] - C.y, nape[2] - C.z) * 180) / Math.PI + 360) % 360, seamR = Math.hypot(nape[1] - C.y, nape[2] - C.z);
    const bz = (y) => fBack(f, y);
    // folded shape on the back, as a path (y, z): down against the back, round, and up again to the opening
    const path = [[C.y + Math.sin((seamDeg * Math.PI) / 180) * seamR, back], [1.42, bz(1.42) - 0.012], [1.36, bz(1.36) - 0.014], [1.315, bz(1.31) - 0.03], [1.325, bz(1.33) - 0.058], [1.38, bz(1.38) - 0.075], [1.435, bz(1.43) - 0.072], [1.468, bz(1.45) - 0.045]];
    const curve = new THREE.CatmullRomCurve3(path.map(([y, z]) => new THREE.Vector3(0, y, z)));
    const rows = Array.from({ length: nv }, (_, i) => {
      const v = i / (nv - 1), deg = lerp(seamDeg, 72, v), grow = smooth(0, 0.22, v);
      const q = curve.getPoint(v), qd = (((Math.atan2(q.y - C.y, q.z - C.z) * 180) / Math.PI) + 360) % 360;
      return { v, deg, r: lerp(seamR, Math.max(hr(deg), hr(deg - 10), hr(deg + 10)) + 0.026, grow), w: lerp(0.088, halfW + 0.026, smooth(0, 0.3, v)), ddeg: qd, dr: Math.hypot(q.y - C.y, q.z - C.z), dw: lerp(0.088, 0.135, Math.sin(Math.PI * Math.min(1, v * 1.15)) ** 0.8) };
    });
    for (let p = 0; p < 4; p++) { const r = rows.map((x) => x.r); for (let i = 1; i < nv - 1; i++) rows[i].r = (r[i - 1] + 2 * r[i] + r[i + 1]) / 4; }
    const I = []; for (let i = 0; i < nv - 1; i++) for (let j = 0; j < nu - 1; j++) { const a = i * nu + j; I.push(a, a + 1, a + nu, a + 1, a + nu + 1, a + nu); }
    pieces.hood = { index: I, rows, meta: { C, nu, nv, headR, ring } };
    // strings hang from the neckline
    const start = [-1, 1].map((d) => { const q = ring.reduce((a, r) => (Math.abs(r[0] - d * 0.038) + (r[2] < 0.02 ? 9 : 0) < Math.abs(a[0] - d * 0.038) + (a[2] < 0.02 ? 9 : 0) ? r : a)); return new THREE.Vector3(q[0], q[1] - 0.004, 0); });
    const P = [], J = [];
    for (const s of start) {
      const b0 = P.length, len = s.x > 0 ? 0.15 : 0.165, k = 14;
      for (let i = 0; i <= k; i++) {
        const y = s.y - (i / k) * len; let z = 0; const x = s.x + Math.sin(i * 0.5) * 0.0025; while (f(x, y, z) < 0.007) z += 0.001;
        const r = i > k - 2 ? 0.0038 : 0.0029;
        for (let j = 0; j < 6; j++) P.push(new THREE.Vector3(x + Math.cos((j / 6) * TAU) * r, y, z + Math.sin((j / 6) * TAU) * r));
        if (i) for (let j = 0; j < 6; j++) { const a = b0 + (i - 1) * 6 + j, b = b0 + (i - 1) * 6 + (j + 1) % 6; J.push(a, b, a + 6, b, b + 6, a + 6); }
      }
    }
    finish('strings', { P, I: J }, f, { tubes: t, extra: { hem: g.hem, sleeve: g.sleeve } });
  }
  { // trousers
    const g = c.pants, t = { ...T, torso: withR(T.torso, (r) => r + g.ease) };
    for (const k of ['legL', 'legR']) t[k] = hang(withR(T[k], (r, y) => r + lerp(g.ease, g.leg, smooth(c.crotch, c.crotch - 0.2, y))), c.crotch - 0.06, 0.03, g.taper);
    const f = field(t, { arms: false, torsoFrom: c.crotch + 0.01, split: 0.0055 }, c);
    let m = surface(f, ...box(0.3, g.hem - 0.03, c.waistTop + 0.03), 0.0095);
    m = cut(m, (p) => p.y - g.hem); m = cut(m, (p) => c.waistTop - p.y);
    finish('pants', hems(m, f), f, { tubes: t, extra: { hem: g.hem, waistTop: c.waistTop } });
  }
  for (const s of [0.82, 0.9, 1.0, 1.06, 1.12, 1.18, 1.25, 1.32]) console.log(sex, 'torso girth', s, girth(T.torso, s).toFixed(3));
  for (const s of [0.3, 0.5, 0.7]) console.log(sex, 'leg girth', s, girth(T.legL, s).toFixed(3));
  const { crotch, shoulder, armpit, waistTop, baseSleeve, legEnd } = c;
  return { info: { crotch, shoulder, armpit, waistTop, baseSleeve, legEnd, names, bones: Object.fromEntries(names.map((b) => [b, ch.bones[b].toArray()])), tubes: Object.fromEntries(Object.entries(T).map(([k, t]) => [k, { ...t, R: t.R.map((v) => +v.toFixed(5)), cu: t.cu.map((v) => +v.toFixed(5)), cv: t.cv.map((v) => +v.toFixed(5)) }])) }, pieces };
}

// ---------- output: one small binary per character ----------
const TYPES = { pos: Float32Array, nrm: Float32Array, tube: Float32Array, aux: Float32Array, index: Uint16Array, skinIndex: Uint8Array, skinWeight: Uint16Array };
mkdirSync('public/models', { recursive: true });
for (const sex of process.argv[2] ? [process.argv[2]] : Object.keys(CFG)) {
  const { info, pieces } = build(sex, await loadCharacter(`.tmp/${CFG[sex].raw}.glb`)), chunks = [], head = { ...info, pieces: {} };
  let at = 0;
  for (const [name, p] of Object.entries(pieces)) {
    head.pieces[name] = { meta: p.meta, rows: p.rows, arrays: {} };
    for (const [k, T] of Object.entries(TYPES)) if (p[k]) { const b = Buffer.from(new T(p[k]).buffer), pad = Buffer.alloc((4 - (b.length % 4)) % 4); head.pieces[name].arrays[k] = [T.name, at, p[k].length]; chunks.push(b, pad); at += b.length + pad.length; }
  }
  let json = Buffer.from(JSON.stringify(head)); json = Buffer.concat([json, Buffer.alloc((4 - (json.length % 4)) % 4, 32)]);
  const len = Buffer.alloc(4); len.writeUInt32LE(json.length);
  const out = Buffer.concat([len, json, ...chunks]);
  if (Object.values(pieces).some((p) => p.pos?.some(Number.isNaN))) throw new Error('NaN in ' + sex);
  writeFileSync(`public/models/${sex}-garments.bin`, out); console.log(sex, (out.length / 1048576).toFixed(2), 'MB');
}
