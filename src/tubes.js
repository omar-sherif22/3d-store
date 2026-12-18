// The body as five measured tubes (torso, 2 arms, 2 legs). Shared by the build script and the site.
// All coordinates are metres in T-pose, on a model normalised to REF_HEIGHT.
export const REF_HEIGHT = 1.75;
const TAU = Math.PI * 2;
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// tube = { arm: 0|1|-1, s0, ds, n, nt, cu[], cv[], R[] }   arm tubes run along |x|, the others along y
export function rowAt(t, s) {
  const f = clamp((s - t.s0) / t.ds, 0, t.n - 1.0001), i = f | 0, k = f - i;
  return [i, k, lerp(t.cu[i], t.cu[i + 1], k), lerp(t.cv[i], t.cv[i + 1], k)];
}
export function radius(t, th, s, R = t.R) {
  const f = clamp((s - t.s0) / t.ds, 0, t.n - 1.0001), i = f | 0, k = f - i;
  const a = ((th / TAU) % 1 + 1) % 1 * t.nt, j = Math.floor(a) % t.nt, m = a - Math.floor(a), j2 = (j + 1) % t.nt;
  const r0 = lerp(R[i * t.nt + j], R[i * t.nt + j2], m), r1 = lerp(R[(i + 1) * t.nt + j], R[(i + 1) * t.nt + j2], m);
  return lerp(r0, r1, k);
}
export function toTube(t, x, y, z) {
  const s = t.arm ? x * t.arm : y, u = t.arm ? y : x, [, , cu, cv] = rowAt(t, s);
  return [Math.atan2(u - cu, z - cv), s, Math.hypot(u - cu, z - cv)];
}
export function fromTube(t, th, s, r, out) {
  const [, , cu, cv] = rowAt(t, s), u = cu + Math.sin(th) * r;
  if (t.arm) { out[0] = s * t.arm; out[1] = u; } else { out[0] = u; out[1] = s; }
  out[2] = cv + Math.cos(th) * r;
  return out;
}
// perimeter of one cross-section, optionally stretched by (su, sv) and grown by `gap`
export function girth(t, s, su = 1, sv = 1, gap = 0, R = t.R) {
  let L = 0, pu, pv;
  for (let j = 0; j <= t.nt; j++) {
    const th = (j / t.nt) * TAU, r = radius(t, th, s, R) + gap, u = Math.sin(th) * r * su, v = Math.cos(th) * r * sv;
    if (j) L += Math.hypot(u - pu, v - pv);
    pu = u; pv = v;
  }
  return L;
}
