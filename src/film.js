// The home page film: where the camera, the light and the outfit are at each point of the scroll (0 = top, 1 = end).
// theta: degrees around the model · dist: 1 = whole person · y: height looked at, as a share of the body · x: model's place across the screen
const SHOTS = [
  { at: 0,    theta: -14, phi: 88, dist: 1.24, y: 0.5,  x: 0,     up: 0.06, apart: 0, mood: 'day' },
  { at: 0.06, theta: -14, phi: 88, dist: 1.24, y: 0.5,  x: 0,     up: 0.06, apart: 0, mood: 'day' },
  { at: 0.2,  theta: 38,  phi: 86, dist: 1.02, y: 0.52, x: 0.17,  up: 0,    apart: 0, mood: 'day' },
  { at: 0.29, theta: 48,  phi: 86, dist: 1.0,  y: 0.52, x: 0.17,  up: 0,    apart: 0, mood: 'day' },
  { at: 0.43, theta: 22,  phi: 82, dist: 0.6,  y: 0.75, x: -0.17, up: 0,    apart: 0, mood: 'golden' },
  { at: 0.52, theta: 10,  phi: 82, dist: 0.57, y: 0.75, x: -0.17, up: 0,    apart: 0, mood: 'golden' },
  { at: 0.67, theta: 168, phi: 84, dist: 0.74, y: 0.66, x: 0.17,  up: 0,    apart: 0, mood: 'evening' },
  { at: 0.75, theta: 182, phi: 84, dist: 0.72, y: 0.66, x: 0.17,  up: 0,    apart: 0, mood: 'evening' },
  { at: 0.9,  theta: 348, phi: 89, dist: 1.2,  y: 0.5,  x: 0,     up: 0.035, apart: 1, mood: 'studio' },
  { at: 1,    theta: 360, phi: 89, dist: 1.2,  y: 0.5,  x: 0,     up: 0.035, apart: 1, mood: 'studio' },
];
// when each text is on screen: [starts to appear, fully there, starts to leave, gone]
export const SCENES = [[-1, -0.5, 0.05, 0.1], [0.13, 0.18, 0.3, 0.35], [0.37, 0.42, 0.53, 0.58], [0.61, 0.66, 0.76, 0.81], [0.85, 0.9, 2, 3]];

const ease = (t) => t * t * (3 - 2 * t), clamp = (x) => Math.min(1, Math.max(0, x));
export function shotAt(p, narrow) {
  const i = Math.max(0, SHOTS.findLastIndex((s) => s.at <= p)), a = SHOTS[i], b = SHOTS[Math.min(i + 1, SHOTS.length - 1)], t = b === a ? 0 : ease(clamp((p - a.at) / (b.at - a.at)));
  const s = { from: a.mood, to: b.mood, mix: t };
  for (const k of ['theta', 'phi', 'dist', 'y', 'x', 'up', 'apart']) s[k] = a[k] + (b[k] - a[k]) * t;
  if (narrow) { s.up += -0.1 * clamp(Math.abs(s.x) / 0.17); s.x = 0; const top = clamp((0.2 - p) / 0.14); s.up -= 0.085 * top; s.dist *= 1 + 0.18 * top; } // phones: text sits above or below the model instead of beside it
  return s;
}
export const visibility = (p, [a, b, c, d]) => Math.min(clamp((p - a) / (b - a)), clamp((d - p) / (d - c)));
