import test from 'node:test';
import assert from 'node:assert/strict';
import { PIXELS, Pace, ratioFor } from '../src/three/pace.js';

// a screen of `hz` and a card that draws `speed` megapixels in a millisecond, on top of `fixed` ms
const run = (hz, speed, { fixed = 1, seconds = 60, pace = new Pace() } = {}) => {
  let ms = 0; const beat = 1000 / hz;
  for (let t = 0; t < seconds * 1000; t += ms) { ms = Math.ceil((fixed + PIXELS[pace.level] / 1e6 / speed) / beat - 1e-9) * beat; pace.frame(ms); }
  return { level: pace.level, fps: Math.round(1000 / ms), pace };
};
test('a strong device climbs to 2K at the full speed of its screen', () => { for (const hz of [60, 90, 120, 144]) { const r = run(hz, 2); assert.equal(r.level, 4); assert.equal(r.fps, hz); } });
test('a fair 120 Hz phone keeps 1080p and is not blurred for more frames', () => assert.ok(run(120, 0.2).level >= 2));
test('a weak device goes below 1080p only as far as 60 frames need', () => { const r = run(60, 0.08, { seconds: 30 }); assert.equal(r.level, 1); assert.equal(r.fps, 60); });
test('when fewer pixels do not help, the sharpness stays', () => assert.ok(run(60, 9, { fixed: 25 }).level >= 2));
test('a battery saver that halves the screen does not blur the picture', () => { const { pace } = run(120, 3); assert.equal(run(60, 3, { pace }).level, 4); });
test('one long stall while loading changes nothing', () => { const p = new Pace(); for (let i = 0; i < 400; i++) p.frame(i === 90 ? 180 : 1000 / 60); assert.equal(p.level > 2, true); });
test('a slow spell is forgotten', () => { const { pace } = run(60, 0.1, { seconds: 5 }); assert.ok(pace.level < 2); assert.equal(run(60, 5, { pace, seconds: 400 }).level, 4); });
test('sizes', () => {
  assert.equal(Math.round(ratioFor(4, 1366, 768, 1) * 768), 1440); assert.equal(Math.round(ratioFor(2, 1366, 768, 1) * 768), 1080);
  assert.ok(ratioFor(4, 412, 915, 3.5) > 3); assert.equal(ratioFor(4, 360, 740, 3), 3);
});
test('a very slow device comes down too', () => assert.equal(run(60, 0.004, { seconds: 40 }).level, 0));
