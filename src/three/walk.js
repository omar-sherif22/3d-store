// The walk, worked out from the skeleton itself: the feet are planted on a floor that rolls back at a steady speed, and the legs are bent to reach them. So a foot on the ground never slides.
// Everything is in the body's own metres: y up, front to +z, the person's left to +x. Bones turn from the standing pose, in which none of them is turned.
import { Matrix4, Quaternion, Vector3 } from 'three';

export const CYCLE = 1.18, STANCE = 0.62; // seconds for two steps; the share of it a foot is on the ground
const STYLE = { male: { stride: 1.2, wide: 0.062, sway: 0.016, yaw: 0.075, roll: 0.035, arm: 0.33 }, female: { stride: 1.16, wide: 0.04, sway: 0.022, yaw: 0.1, roll: 0.06, arm: 0.3 } };
const { PI, cos, sin, min, max } = Math, TAU = PI * 2, ease = (t) => { t = min(1, max(0, t)); return t * t * (3 - 2 * t); };
const X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1);

// Where a foot is at `p` of its own cycle (0 = the heel lands): the ankle's way forward and up from standing, how far the foot tips (+ = toes down), and how far the toes bend back.
export function footAt(p, f) {
  p -= Math.floor(p);
  const planted = (q) => { // f: leg length, stride, ankle and ball heights over the ground, ball in front of the ankle, heel behind it
    const z = 0.30 * f.leg - f.stride * q, tip = q < 0.1 ? -0.3 * (1 - ease(q / 0.1)) : q < 0.34 ? 0 : 0.95 * ((q - 0.34) / (STANCE - 0.34)) ** 1.7;
    const [pz, py] = tip < 0 ? [-f.heel, 0] : [f.ball, f.ballUp], y = f.up - py, c = cos(tip), s = sin(tip); // turn about the heel, or about the ball of the foot
    return [z + pz + (y * s - pz * c), py + y * c - (-pz) * s - f.up, tip];
  };
  if (p < STANCE) { const [z, y, tip] = planted(p); return { z, y, tip, toes: max(0, tip) }; }
  const q = (p - STANCE) / (1 - STANCE), e = 1e-3, from = planted(STANCE), to = planted(0), a = planted(STANCE - e), b = planted(e), k = (1 - STANCE) / e, q2 = q * q, q3 = q2 * q;
  const [z, y, tip] = from.map((v, i) => (2 * q3 - 3 * q2 + 1) * v + (q3 - 2 * q2 + q) * (v - a[i]) * k * 0.6 + (3 * q2 - 2 * q3) * to[i] + (q3 - q2) * (b[i] - to[i]) * k * 0.6);
  return { z, y: max(y, 0) + 0.02 * f.leg * sin(PI * q) ** 2, tip, toes: max(0, from[2]) * (1 - ease(q / 0.4)) };
}

const frame = (d, pole, m = new Matrix4()) => { const y = d.clone().normalize(), x = new Vector3().crossVectors(pole, y).normalize(), z = new Vector3().crossVectors(x, y).negate(); return m.makeBasis(x, y, z.negate()); };
const between = (d0, p0, d1, p1) => new Quaternion().setFromRotationMatrix(frame(d1, p1).multiply(frame(d0, p0).transpose()));

export class Walk {
  constructor(sex) { this.style = STYLE[sex]; this.blink = 2; this.time = Math.random() * 9; this.phase = 0.1; }
  // `at`: joint name -> place in the standing pose; `floor`: height of the ground under the bare feet
  rest(at, floor) {
    this.at = at; const H = at['thigh.L'], K = at['shin.L'], A = at['foot.L'], T = at['toe.L'], leg = H.distanceTo(K) + K.distanceTo(A);
    this.foot = { leg, stride: this.style.stride * leg, up: A.y - floor, ballUp: T.y - floor, ball: T.z - A.z, heel: 0.045 };
  }
  get speed() { return this.foot.stride / CYCLE; } // metres of the body per second: how fast the floor has to roll
  // Turns the bones for this moment. `walk` 0 = stands and breathes, 1 = walks. `open`: how far the arms stay off a thick jacket.
  step(bones, dt, walk, open = 0) {
    this.time += dt; this.phase = (this.phase + dt / CYCLE) % 1;
    const { at, foot, style } = this, t = this.time, f = this.phase, W = walk, I = 1 - walk, turn = {}, q = (x = 0, y = 0, z = 0) => new Quaternion().setFromAxisAngle(Y, y).multiply(new Quaternion().setFromAxisAngle(X, x)).multiply(new Quaternion().setFromAxisAngle(Z, z));
    const breath = sin(t * TAU / 3.7), drift = sin(t * 0.61) * 0.6 + sin(t * 0.37 + 1) * 0.4;
    // the hips: lowest when both feet are down, over the standing foot, turned with the leg that goes forward
    const yaw = -style.yaw * cos(TAU * f) * W + 0.015 * drift * I, roll = style.roll * cos(TAU * (f - 0.31)) * W + 0.012 * drift * I;
    const hips = at.hips.clone().add(new Vector3((style.sway * cos(TAU * (f - 0.31))) * W + 0.008 * drift * I, (-0.021 - 0.013 * cos(2 * TAU * (f - 0.03))) * foot.leg * W - 0.004 * I, 0.006 * W * sin(2 * TAU * f)));
    turn.hips = q(0.02 * W, yaw, roll);
    turn.spine = q(0.02 * W + 0.004 * breath, yaw * 0.2 + 0.03 * cos(TAU * f) * W, -roll * 0.1);
    turn.chest = q(0.01 * W - 0.012 * breath, 0.085 * cos(TAU * f) * W + 0.01 * drift * I, -roll * 0.35);
    turn.neck = q(0.01 * W, 0.04 * cos(TAU * f) * W + 0.03 * sin(t * 0.43) * I, -roll * 0.1);
    turn.head = q(-0.015 + 0.012 * cos(2 * TAU * f) * W + 0.015 * sin(t * 0.5) * I, 0.012 * cos(TAU * f) * W + 0.07 * sin(t * 0.43 + 0.5) * I, 0.01 * drift);
    this.blink -= dt; if (this.blink < -0.17) this.blink = 1.8 + Math.random() * 3.4;
    turn.lids = q(this.blink < 0 ? 0.5 * sin(PI * min(1, -this.blink / 0.17)) ** 0.7 : 0);
    const local = { ...turn };
    // the legs
    const world = { hips: turn.hips }, ahead = new Vector3(0, 0, 1).applyQuaternion(q(0, yaw * 0.6));
    for (const [U, side, shift] of [['L', 1, 0], ['R', -1, 0.5]]) {
      const H0 = at[`thigh.${U}`], K0 = at[`shin.${U}`], A0 = at[`foot.${U}`], s = footAt(f + shift, foot), H = H0.clone().sub(at.hips).applyQuaternion(turn.hips).add(hips);
      const A = new Vector3(A0.x + (side * style.wide - A0.x) * W, A0.y + s.y * W, A0.z + s.z * W), L1 = H0.distanceTo(K0), L2 = K0.distanceTo(A0), d = A.clone().sub(H), D = min(d.length(), (L1 + L2) * 0.9985); d.normalize();
      const along = (L1 * L1 - L2 * L2 + D * D) / (2 * D), pole = ahead.clone().addScaledVector(X, side * 0.12); pole.addScaledVector(d, -pole.dot(d)).normalize();
      const K = H.clone().addScaledVector(d, along).addScaledVector(pole, Math.sqrt(max(0, L1 * L1 - along * along)));
      world.thigh = between(K0.clone().sub(H0), Z, K.clone().sub(H), pole); world.shin = between(A0.clone().sub(K0), Z, H.clone().addScaledVector(d, D).sub(K), pole); world.foot = q(s.tip * W, side * 0.06 * W);
      local[`thigh.${U}`] = turn.hips.clone().invert().multiply(world.thigh); local[`shin.${U}`] = world.thigh.clone().invert().multiply(world.shin); local[`foot.${U}`] = world.shin.clone().invert().multiply(world.foot); local[`toe.${U}`] = q(-s.toes * W);
      // the arms swing against the legs; a bend in the elbow comes with the way forward
      const g = cos(TAU * (f + shift)), late = cos(TAU * (f + shift - 0.04));
      local[`clav.${U}`] = q(0, side * -0.03 * g * W, side * 0.012 * breath);
      local[`arm.${U}`] = q(style.arm * (g * (g > 0 ? 1.05 : 0.8)) * W + 0.02 * breath * I, side * 0.05 * W, side * (open + 0.006 * breath));
      local[`fore.${U}`] = q(-(0.06 + 0.15 * (1 - late)) * W, side * -0.15, 0); local[`hand.${U}`] = q(-0.05 * late * W, side * -0.3, side * -0.05); // thumbs forward, palms to the thighs
    }
    bones.hips.position.copy(hips); for (const n in local) bones[n].quaternion.copy(local[n]);
  }
}
