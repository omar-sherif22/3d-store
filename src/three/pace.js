// How sharp the picture is drawn, chosen by how the device keeps up. It starts at 1080p, climbs to 2K while every frame of the screen (60, 90, 120, 144 Hz...) is met,
// and steps back when it is not. Below 1080p it only goes to hold 60 frames, never for more than that.
export const PIXELS = [0.5e6, 1e6, 1920 * 1080, 2.9e6, 2560 * 1440];
const FULL_HD = 2, BEST = PIXELS.length - 1, FRAMES = 60, SPELL = 1600; // it judges after 60 frames, or after 1.6 s when they are slow

// device pixels per CSS pixel; a plain screen (1) is drawn up to twice as fine and scaled down, which smooths edges and cloth
export const ratioFor = (level, w, h, dpr = 1) => Math.min(Math.sqrt(PIXELS[level] / (w * h)), Math.max(dpr, 2));

const mean = (a) => a.reduce((s, v) => s + v) / a.length;

export class Pace {
  constructor() { Object.assign(this, { level: FULL_HD, top: BEST, period: 1000 / 60, times: [], calm: 0, wait: 20, lowered: null }); this.rest(); }
  rest() { this.skip = 600; this.times = []; this.spent = 0; } // 0.6 s: loading and resizing say nothing about drawing
  // One frame took `ms`. True when the level changed.
  frame(ms) {
    const gap = ms > 250 && !this.slow; this.slow = ms > 250; if (gap) return false; // one long gap: the tab was away, or something loaded
    if (this.skip > 0) { this.skip -= ms; return false; }
    this.spent += ms; if (this.times.push(ms) < FRAMES && (this.spent < SPELL || this.times.length < 6)) return false;
    const t = this.times.sort((a, b) => a - b), cost = mean(t.slice(t.length * 0.1 | 0, Math.ceil(t.length * 0.9))), beat = t[t.length >> 2]; this.times = []; this.spent = 0;
    this.period = Math.min(this.period, Math.max(4, beat)); // the screen's own beat
    if (cost > 1.2 * (this.level > FULL_HD ? this.period : Math.max(this.period, 1000 / 60))) {
      const was = this.lowered; this.calm = 0;
      if (was && cost > was.cost * 0.93) { this.period = cost; this.lowered = null; return this.#to((this.top = was.level)); } // fewer pixels did not help: a battery saver or the processor sets this pace, so the sharpness comes back
      if (!this.level) return false;
      this.lowered = { level: this.level, cost }; this.wait *= 3; return this.#to((this.top = this.level - 1));
    }
    this.lowered = null;
    if (++this.calm >= this.wait) this.top = Math.min(BEST, this.top + 1); // a slow moment is not held against the device for ever
    if (this.calm < 3 || this.level >= this.top) return false;
    this.calm = 0; return this.#to(this.level + 1);
  }
  #to(level) { this.level = level; this.rest(); return true; }
}
