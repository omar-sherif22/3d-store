// The home page film: where the camera is at each point of the scroll (0 = top, 1 = end), and what each scene looks like.
// theta: degrees around the model · dist: 1 = whole person · y: height looked at, as a share of the body · x: model's place across the screen
const SHOTS = [
  { at: 0,    theta: -12, phi: 88, dist: 1.06, y: 0.52, x: 0,     up: 0.01 },
  { at: 0.05, theta: -12, phi: 88, dist: 1.06, y: 0.52, x: 0,     up: 0.01 },
  { at: 0.17, theta: 32,  phi: 87, dist: 1.02, y: 0.51, x: 0,     up: 0 },
  { at: 0.36, theta: 66,  phi: 87, dist: 1.02, y: 0.51, x: 0,     up: 0 },
  { at: 0.46, theta: 14,  phi: 84, dist: 0.6,  y: 0.74, x: -0.17, up: 0 },
  { at: 0.55, theta: -8,  phi: 84, dist: 0.57, y: 0.75, x: -0.17, up: 0 },
  { at: 0.65, theta: 172, phi: 86, dist: 0.7,  y: 0.72, x: 0,     up: 0 },
  { at: 0.7,  theta: 184, phi: 86, dist: 0.7,  y: 0.74, x: 0,     up: 0 },
  { at: 0.81, theta: 348, phi: 88, dist: 0.62, y: 0.77, x: 0,     up: 0 },
  { at: 0.92, theta: 380, phi: 89, dist: 1.08, y: 0.52, x: 0,     up: 0.02 },
  { at: 1,    theta: 392, phi: 89, dist: 1.08, y: 0.52, x: 0,     up: 0.02 },
];
// when each scene is on screen: [starts to appear, fully there, starts to leave, gone]. Its colour opens like a curtain at the first two.
export const SCENES = [[-1, -0.5, 0.06, 0.1], [0.1, 0.16, 0.36, 0.4], [0.4, 0.46, 0.56, 0.6], [0.6, 0.66, 0.81, 0.85], [0.85, 0.91, 2, 3]];
// how much of the weight scene has passed, and where the hood goes up
export const WEIGH = [0.17, 0.35], HOOD_UP = 0.73;

// What the model wears in each scene. The first one wears what the customer picks.
const wear = (top, bottom, shoes) => ({ top: { id: top[0], color: top[1] }, bottom: { id: bottom[0], color: bottom[1] }, shoes: { id: shoes[0], color: shoes[1] } });
const RUNNER = ['runner', '#d9d6d1'], TAN = ['lace-up', '#96491f'], BLACK = ['lace-up', '#26262a'];
export const LOOKBOOK = {
  male: [null, wear(['striped-tee', '#e0ddd6'], ['straight-pants', '#a08c69'], RUNNER), wear(['washed-shirt', '#5c6f9c'], ['straight-pants', '#c3bcae'], TAN), wear(['two-tone-hoodie', '#2a4a9b'], ['straight-pants', '#1b1b1d'], RUNNER), wear(['blazer', '#253050'], ['straight-pants', '#c3bcae'], TAN)],
  female: [null, wear(['striped-tee', '#e0ddd6'], ['straight-pants', '#a08c69'], RUNNER), wear(['striped-shirt', '#22304f'], ['fitted-jeans', '#86a5c6'], TAN), wear(['two-tone-hoodie', '#2a4a9b'], ['leggings', '#222326'], RUNNER), wear(['ringer-tee', '#e0ddd6'], ['mini-skirt', '#9c4a2c'], BLACK)],
};

const ease = (t) => t * t * (3 - 2 * t);
export const clamp = (x) => Math.min(1, Math.max(0, x)), part = (p, [a, b]) => clamp((p - a) / (b - a));
export function shotAt(p, narrow) {
  const i = Math.max(0, SHOTS.findLastIndex((s) => s.at <= p)), a = SHOTS[i], b = SHOTS[Math.min(i + 1, SHOTS.length - 1)], t = b === a ? 0 : ease(clamp((p - a.at) / (b.at - a.at)));
  const s = {};
  for (const k of ['theta', 'phi', 'dist', 'y', 'x', 'up']) s[k] = a[k] + (b[k] - a[k]) * t;
  if (narrow) { s.x = 0; s.dist *= 1.3; s.up += 0.075; } // phones: text sits above and below the model instead of beside it
  return s;
}
export const visibility = (p, [a, b, c, d]) => Math.min(clamp((p - a) / (b - a)), clamp((d - p) / (d - c)));
export const sceneAt = (p) => SCENES.findLastIndex(([a, b]) => p >= (a + b) / 2);
