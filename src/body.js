// Turns the measurements from data/body-model.js into a smooth warp of T-pose space. Skin, base clothing, garments
// and bones all go through the same warp, so clothes stay outside the body whatever the customer picks.
import { REF_HEIGHT, clamp, lerp, smooth, girth, radius, rowAt, fromTube, toTube } from './tubes.js';

import { FIT_RANGES, IDEAL_LENGTH, SIZES } from './data/sizes.js';

export const TAU = Math.PI * 2;
const LEVELS = { male: { hips: 0.88, waist: 1.07, chest: 1.26 }, female: { hips: 0.89, waist: 1.1, chest: 1.26 } };
const bump = (x, c, w) => Math.exp(-(((x - c) / w) ** 2));

export function makeWarp(info, sex, m) {
  const ref = REF_HEIGHT / m.height, T = info.tubes.torso, { legL, armL } = info.tubes, lv = LEVELS[sex]; // cm -> metres on the reference model
  const want = { hips: m.hips * ref, waist: m.waist * ref, chest: m.chest * ref };
  const scales = {}; // [side to side, front to back] per level, solved so the girth is exactly what was asked for
  for (const k of ['hips', 'waist', 'chest']) {
    const d = k === 'waist' ? lerp(0.1, 0.45, m.belly) : 0.1; // a belly grows forward more than sideways
    let a = want[k] / girth(T, lv[k]);
    for (let i = 0; i < 6; i++) a *= want[k] / girth(T, lv[k], 1 + (a - 1) * (1 - d), 1 + (a - 1) * (1 + d));
    scales[k] = [1 + (a - 1) * (1 - d), 1 + (a - 1) * (1 + d)];
  }
  const sh = clamp((m.shoulder * ref) / (2 * info.shoulder + 0.1) + 0.03 * m.muscle - 0.01, 0.8, 1.25), y1 = 1.33;
  const armK = (m.arm * ref) / girth(armL, 0.33), thighK = (m.thigh * ref) / girth(legL, 0.74), calfK = (m.calf * ref) / girth(legL, 0.35), kneeK = 1 + (thighK + calfK - 2) * 0.35;
  const torsoScale = (y) => {
    const { hips: H, waist: W, chest: C } = scales;
    const pick = (i, top) => y < lv.waist ? lerp(H[i], W[i], smooth(lv.hips, lv.waist, y)) : y < lv.chest ? lerp(W[i], C[i], smooth(lv.waist, lv.chest, y)) : lerp(C[i], top, smooth(lv.chest, y1, y));
    const end = smooth(1.4, 1.47, y); // the neck and head keep their shape
    return [lerp(pick(0, sh), 1, end), lerp(pick(1, lerp(C[1], 1, 0.4)), 1, end)];
  };
  // the back stays where it is and the belly moves forward
  const ahead = radius(T, 0, lv.waist) * (scales.waist[1] - 1) * lerp(0.35, 0.9, m.belly);
  const belly = (y) => ahead * smooth(0.84, lv.waist - 0.03, y) * smooth(lv.chest + 0.03, lv.waist + 0.03, y);
  const chestMuscle = sex === 'male' ? m.muscle : 0;
  const armScale = (x) => lerp(lerp(armK, 1, 0.45 * smooth(0.4, 0.5, x)), 1, smooth(0.55, 0.67, x)) + m.muscle * (0.08 * bump(x, 0.35, 0.05) + 0.13 * bump(x, 0.23, 0.045));
  const legScale = (y) => y > 0.5 ? lerp(kneeK, thighK, smooth(0.5, 0.74, y)) : y > 0.35 ? lerp(calfK, kneeK, smooth(0.35, 0.5, y)) : lerp(1, calfK, smooth(0.1, 0.3, y));
  // the thighs grow with the hips, so there is no step where they meet
  const hipGrow = radius(T, Math.PI / 2, info.crotch) * (scales.hips[0] - 1) - radius(legL, Math.PI / 2, info.crotch - 0.05) * (thighK - 1);
  const out = [0, 0, 0];
  function warp(x, y, z) {
    const side = x < 0 ? -1 : 1, ax = Math.abs(x), x0 = info.shoulder;
    const [, , , cz] = rowAt(T, y), [sx, sz] = torsoScale(y);
    let px = ax * (sx + 0.05 * m.muscle * bump(y, 1.25, 0.07)), py = y, pz = cz + (z - cz) * sz + belly(y);
    if (chestMuscle && y > 1.1) pz += chestMuscle * smooth(0.02, 0.07, z - cz) * (0.015 * bump(ax, 0.078, 0.052) * bump(y, 1.285, 0.045) - 0.005 * bump(ax, 0, 0.02) * bump(y, 1.27, 0.07));
    if (y > 1.15 && ax > x0 * 0.8) {
      const t = side > 0 ? info.tubes.armL : info.tubes.armR, [, , cy, caz] = rowAt(t, ax), a = armScale(ax);
      const w = smooth(x0 * 0.8, x0 * 1.45, ax) * smooth(1.15, 1.28, y);
      const [, , , cza] = rowAt(T, 1.38), shz = torsoScale(1.38)[1];
      px = lerp(px, Math.min(ax, x0) * sh + Math.max(0, ax - x0), w);
      py = lerp(py, cy + (y - cy) * a, w);
      pz = lerp(pz, cza + (caz - cza) * shz + (z - caz) * a, w);
    }
    const wl = smooth(info.crotch + 0.05, info.crotch - 0.05, y);
    if (wl > 0) {
      const t = side > 0 ? info.tubes.legL : info.tubes.legR, [, , cx, cz2] = rowAt(t, y), l = legScale(y), up = smooth(0.35, info.crotch, y), shift = lerp(0.038 * (thighK - 1), hipGrow, up), lz = lerp(l, scales.hips[1], up);
      px = lerp(px, Math.max(0, Math.abs(cx) + shift + (ax - Math.abs(cx)) * l), wl);
      pz = lerp(pz, cz2 + (z - cz2) * lz, wl);
    }
    out[0] = px * side; out[1] = py; out[2] = pz;
    return out;
  }
  return { warp, want, ref, levels: lv, sex, body: m, drop: Math.max(0, scales.chest[1] - scales.waist[1]) };
}

// ---------- garments ----------
// smallest gap between cloth and body: cloth that is too small lies on the skin
const atLeast = (v, min) => { const k = 0.004, h = Math.max(k - Math.abs(v - min), 0) / k; return Math.max(v, min) + h * h * k * 0.25; };
const tubeKeys = ['torso', 'armL', 'armR', 'legL', 'legR'];

// What the chosen size means on this body, in reference metres.
export function garmentShape(info, kind, meta, row, W) {
  const r = W.ref, gap = (k) => (row[k] * r - W.want[k]) / TAU, top = kind !== 'pants';
  const s = { kind, top };
  // One size is only about 1 cm of radius, which the eye misses, so the distance from a neutral fit is drawn larger
  // than life: up to 2.5x when tight, a little when loose. The numbers shown to the customer stay exact.
  const range = FIT_RANGES[W.sex][kind], mid = (k) => ((range[k][0] + range[k][1]) / 2) * r / TAU;
  const show = (k) => { const m = mid(k), d = gap(k) - m; return m + d * (d < 0 ? 1 + Math.min(1.5, -d / 0.006) : 1.15); };
  s.gap = top
    ? { chest: show('chest'), waist: show('waist'), hips: show('waist') * 0.5 + show('chest') * 0.5 + (W.want.waist + W.want.chest - 2 * W.want.hips) / TAU / 2 }
    : { waist: gap('waist'), hips: show('hips') };
  s.off = show(top ? 'chest' : 'hips') - mid(top ? 'chest' : 'hips'); // how far from neutral, in metres of radius
  const tightness = (g) => clamp((0.007 - g) / 0.014, 0, 1);
  s.tight = top ? [tightness(s.gap.chest - (kind === 'hoodie' ? 0.008 : 0)), tightness(s.gap.waist - (kind === 'hoodie' ? 0.008 : 0))] : [tightness(s.gap.hips), tightness(s.gap.hips)];
  const ideal = (W.body.height * IDEAL_LENGTH[W.sex][kind]) / 100, long = (cm) => (ideal + (cm / 100 - ideal) * 1.7) * W.ref * 100;
  s.anchor = top ? info.armpit - 0.03 : info.crotch - 0.03;
  const hem = top ? 1.465 - long(row.length) + 0.014 * s.tight[0] : Math.max(0.022, info.crotch - long(row.inseam));
  s.bunch = top ? 0 : Math.max(0, 0.022 - (info.crotch - long(row.inseam))); // extra length piles up at the shoe
  s.stretch = (s.anchor - hem) / (s.anchor - meta.hem);
  s.hem = hem;
  if (top) {
    const M = SIZES[W.sex][kind].M.sleeve, sleeve = M + (row.sleeve - M) * (kind === 'tee' ? 2.2 : 1.5);
    const a0 = info.shoulder + 0.06, cuff = Math.max(info.baseSleeve + 0.012, (kind === 'tee' ? 0.163 : 0.15) + sleeve * r * 0.89); // 0.89: these models have slightly short arms
    s.armAnchor = a0; s.armStretch = (cuff - a0) / (meta.sleeve - a0);
  }
  return s;
}

// thin irregular ridges: real creases are sharp, angled and patchy, never evenly spaced rings
const crease = (a, b) => ((1 - Math.abs(Math.sin(a))) ** 2 - 0.32) * (0.5 + 0.5 * Math.sin(b));
const A = [0, 0, 0], B = [0, 0, 0];
// Fills `out` with the garment's T-pose positions for this body and size. Skin and base clothing have no shape: they only
// sink under whatever is worn over them (topHem = hem of the top, waist = waistband of the pants).
export function shapeGarment(info, piece, shape, W, out, { tuckAbove = null, skin = false, topHem = null, waist = null, tuck = null } = {}) {
  const { pos, nrm, tube, aux } = piece, avg = piece.meta.avg, lv = W.levels, n = pos.length / 3;
  const at = (t, arr, s) => { const f = clamp((s - t.s0) / t.ds, 0, t.n - 1.001), i = f | 0; return lerp(arr[i], arr[i + 1], f - i); };
  for (let i = 0; i < n; i++) {
    let x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2], push = 0;
    const key = tubeKeys[tube[i * 4]], t = info.tubes[key], th = tube[i * 4 + 1], s = tube[i * 4 + 2], gap0 = tube[i * 4 + 3];
    const arm = Math.abs(aux[i * 4 + 1]), leg = Math.abs(aux[i * 4 + 2]);
    if (!shape) {
      const under = topHem === null ? 0 : smooth(topHem, topHem + 0.05, y) * smooth(1.45, 1.42, y) * smooth(info.baseSleeve, info.baseSleeve - 0.03, Math.abs(x));
      if (tuck) push = -0.007 * smooth(tuck + 0.004, tuck - 0.012, y); // undershirt goes inside the shorts
      if (skin) push = -0.0035 * Math.max(under * (1 + 2.5 * smooth(0.1, 0.14, Math.abs(x)) * smooth(1.2, 1.25, y) * smooth(1.4, 1.36, y)), // deepest behind the armpit, where a tight back pulls in
        waist === null ? 0 : smooth(waist, waist - 0.05, y) * smooth(0.47, 0.52, y));
    }
    else {
      let s2 = s, target, fold = 0, seamK = 0;
      if (key === 'torso') {
        if (shape.top && y < shape.anchor) s2 = shape.anchor - (shape.anchor - s) * shape.stretch;
        const g = shape.gap, yy = s2;
        const hang = shape.top ? lerp(1, 0.6, smooth(1.02, 1.26, yy)) : 1; // spare cloth falls away from the chest, it does not stand off it
        target = shape.top
          ? (yy > lv.waist ? lerp(g.waist, g.chest, smooth(lv.waist, lv.chest, yy)) : lerp(g.hips, g.waist, smooth(lv.hips, lv.waist, yy)))
          : lerp(g.hips, g.waist, smooth(lv.hips, info.waistTop - 0.02, yy));
        target = Math.min(target, 0.013 + (target - 0.013) * hang);
        if (shape.top) seamK = smooth(lv.chest - 0.12, 1.33, yy); // slowly, or a tight shirt gets a ledge across the back
        const loose = Math.max(0, target - 0.01), ramp = shape.top ? smooth(info.armpit, info.armpit - 0.28, yy) : 0.4 * smooth(info.waistTop - 0.04, info.crotch, yy);
        // loose cloth falls in soft vertical folds; the pull lines of tight cloth are drawn by the material
        fold = Math.min(0.013, loose * 0.42) * ramp * (Math.sin(5 * th + 1.7 + yy * 3) + 0.55 * Math.sin(9 * th - 1 - yy * 5)) * 0.75;
        if (shape.top) fold -= 0.5 * Math.max(0, target - 0.012) * Math.cos(2 * th) * smooth(1.32, 1.2, yy); // spare width hangs at the sides, not over the chest
        fold += 0.0042 * crease(yy * 17 + 2.4 * Math.sin(th * 2 + 0.8) + 1.3 * Math.sin(5 * th), yy * 11 + 3 * th) * smooth(1.3, 1.16, yy) * (shape.top ? 1 : 0.5);
      } else if (arm) {
        const a = shape.armAnchor, at0 = at(t, avg[key], s);
        if (s > a) s2 = a + (s - a) * shape.armStretch;
        target = at0 + clamp(shape.off, -0.03, 0.035) * (shape.off > 0 ? 0.85 * smooth(info.shoulder + 0.02, 0.36, s) : 0.85) * lerp(1, 0.25, shape.kind === 'hoodie' ? smooth(0.56, 0.62, s) : 0);
        seamK = 1 - arm;
        const near = (c, w) => Math.exp(-(((s - c) / w) ** 2));
        if (shape.kind === 'hoodie') fold = 0.0075 * crease(s * 34 + 2.2 * Math.sin(th + 0.5) + 1.4 * Math.sin(3 * th), s * 19 + 2 * th) * (0.3 + near(0.44, 0.07) + 0.9 * near(0.58, 0.04)) * smooth(0.64, 0.6, s) * arm;
        else fold = 0.003 * crease(s * 26 + 2 * Math.sin(th), 2 * th + s * 12) * arm;
      } else {
        const a = shape.anchor;
        if (s < a) s2 = a - (a - s) * shape.stretch;
        const g = shape.gap, at0 = at(t, avg[key], s);
        target = at0 + clamp(shape.off, -0.025, 0.035) * lerp(0.72, 0.9, smooth(0.1, info.crotch, s));
        const near = (c, w) => Math.exp(-(((s2 - c) / w) ** 2));
        fold = 0.0065 * crease(s2 * 21 + 2.6 * Math.sin(th + (x > 0 ? 1 : 2)) + 1.2 * Math.sin(3 * th), s2 * 13 + 2 * th) * (0.3 + 0.7 * near(0.5, 0.09) + 0.5 * near(0.74, 0.07) + (1 + Math.min(3, shape.bunch * 45)) * near(0.1, 0.08)) * leg;
        fold += Math.min(0.006, Math.max(0, target - 0.02) * 0.4) * Math.sin(4 * th + 2) * leg;
      }
      if (s2 !== s) {
        // slide along the body surface instead of straight up or down
        const f = key === 'torso' ? 1 : arm || leg; s2 = lerp(s, s2, f);
        fromTube(t, th, s, radius(t, th, s), A); fromTube(t, th, s2, radius(t, th, s2), B);
        x += B[0] - A[0]; y += B[1] - A[1]; z += B[2] - A[2];
      }
      const rowS = shape.kind === 'hoodie' && key === 'torso' ? Math.max(s, piece.meta.hem + 0.11) : s; // the ribbed hem keeps its grip
      const grip = shape.kind === 'hoodie' && key === 'torso' ? lerp(0.55, 1, smooth(piece.meta.hem + 0.05, piece.meta.hem + 0.1, s)) : 1;
      // shoulders barely move with size, and sleeve and chest must agree where they meet
      const onShoulder = shape.top && clamp(shape.off, -0.01, 0.01) * 0.3;
      const mean = at(t, avg[key], rowS), tight = key === 'torso' ? lerp(shape.tight[1], shape.tight[0], smooth(lv.waist - 0.02, lv.chest, s2)) : shape.tight[0];
      // tight cloth gives up its own cut and takes the shape of the body
      const cling = (gap0 - mean) * 0.85 * smooth(0.008, -0.004, target) * (1 - seamK);
      let total = gap0 + lerp((target - mean) * grip, onShoulder, seamK) - cling + fold;
      if (shape.top && key === 'torso') total += Math.min(0.009, W.drop * 0.035) * bump(y, 1.16, 0.035); // cloth spans the hollow under a broad chest
      if (tuckAbove !== null) total = lerp(total, Math.min(total, 0.0015), smooth(tuckAbove - 0.05 - clamp(shape.off, 0, 0.03) * 4, tuckAbove - 0.005, y)); // wide pants widen slowly below the shirt
      push = atLeast(total, (tuckAbove !== null ? 0.001 : shape.top ? lerp(0.0055, 0.0036, tight) + 0.006 * smooth(info.crotch + 0.16, info.crotch + 0.04, y) : 0.004) - aux[i * 4] * 0.8) - gap0;
    }
    x += nrm[i * 3] * push; y += nrm[i * 3 + 1] * push; z += nrm[i * 3 + 2] * push;
    // around the hips every layer is held to the same measured surface: shirt outside it, tucked trousers inside, base layer below both
    const T = info.tubes.torso, over = shape?.top && key === 'torso' && y < 1.3, below = shape ? tuckAbove : topHem, under = !!below && y > below - 0.05 && y < 1.2, sunk = skin ? -0.003 : 0.0012;
    if (over || under) {
      const [tt, ts, d] = toTube(T, x, y, z), R = radius(T, tt, ts), [, , , cz] = rowAt(T, ts);
      const want = over ? lerp(d, atLeast(d, R + lerp(0.0055, 0.0036, shape.tight[1]) - aux[i * 4] * 0.8), smooth(1.3, 1.18, y)) : lerp(d, Math.min(d, R + sunk - aux[i * 4] * 0.8), smooth(below - 0.05, below - 0.012, y));
      x *= want / d; z = cz + (z - cz) * (want / d);
    }
    const q = W.warp(x, y, z);
    out[i * 3] = q[0]; out[i * 3 + 1] = q[1]; out[i * 3 + 2] = q[2];
  }
  return out;
}
