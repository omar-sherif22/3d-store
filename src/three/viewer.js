// The one 3D stage of the site. Pages lend it a place (`mount`) and steer it: on the stage and the product pages the person walks, on #/fit they stand.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Person } from './person.js';
import { Pace, ratioFor } from './pace.js';
import { makeRoom } from './room.js';
import { personOf } from '../data/people.js';

const VIEWS = { all: [0.93, 4.35], outer: [1.26, 3.2], top: [1.26, 3.1], bottom: [0.7, 3.5], shoes: [0.12, 1.4], face: [1.64, 1.15] }; // the height to look at and the distance, for a person of 1.80 m
const BAND = { outer: [0.85, 1.5], top: [0.9, 1.5], bottom: [0.1, 1], shoes: [0, 0.12], body: [0, 1.75] }; // where the sparks of each piece start
const { clamp } = THREE.MathUtils, STUDIO = 0.3;

export class Viewer {
  constructor() {
    Object.assign(this, { people: {}, job: 0, focus: 'all', turned: 0, yaw: 0, spin: 0, near: 1, far: 1, back: 1, shift: [0, 0], walk: 1, sway: 0.3, pace: new Pace(), last: 0, cam: { y: 1, z: 7.5, vy: 0, vz: 0, x: 0, up: 0 }, mouse: { x: 0, y: 0, sx: 0, sy: 0 } });
    this.calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const gl = (this.gl = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' })), canvas = (this.canvas = gl.domElement); canvas.className = 'stage-canvas'; canvas.setAttribute('aria-hidden', 'true');
    gl.setClearColor(0x000000); gl.toneMapping = THREE.NeutralToneMapping; gl.shadowMap.enabled = true; gl.shadowMap.type = THREE.PCFShadowMap;
    const s = (this.scene = new THREE.Scene()), studio = new RoomEnvironment(), pmrem = new THREE.PMREMGenerator(gl); // a soft room all round, so skin and cloth keep their shape on the shaded side
    s.environment = pmrem.fromScene(studio, 0.04).texture; s.environmentIntensity = STUDIO; pmrem.dispose(); studio.dispose();
    this.room = makeRoom(); s.add(this.room.group);
    const lamp = (color, power, x, y, z) => { const l = new THREE.DirectionalLight(color, power); l.position.set(x, y, z); l.target.position.set(0, 1, 0); s.add(l, l.target); return l; };
    const key = lamp('#fff0e2', 2.5, -1.5, 3.3, 3.4); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); Object.assign(key.shadow.camera, { left: -1.1, right: 1.1, top: 1.25, bottom: -1.25, near: 0.5, far: 9 }); Object.assign(key.shadow, { bias: -0.0004, normalBias: 0.02, radius: 4 });
    this.lamps = [key, lamp('#ffd9bd', 0.5, 2.6, 1.6, 2.6), lamp('#ff7a26', 2.2, 2.8, 2.2, -2.6), lamp('#ff7a26', 1.7, -3, 1.7, -2.2)].map((l) => ({ l, power: l.intensity }));
    this.camera = new THREE.PerspectiveCamera(30, 1, 0.1, 40);
    this.comp = new EffectComposer(gl, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }));
    for (const pass of [new RenderPass(s, this.camera), new UnrealBloomPass(new THREE.Vector2(256, 256), 0.07, 0.2, 1), new OutputPass()]) this.comp.addPass(pass);
    this.resize = new ResizeObserver(() => this.#size()); this.#pointer();
    if (import.meta.env?.DEV) window.__viewer = this;
  }

  // ----- who, and what they wear -----
  // look: { sex, who, type, height, weight }; outfit: slot -> piece id. The last request wins, and nothing changes until its files are here. Resolves false when a newer one took over.
  async show(look, outfit) {
    this.pace.rest();
    const job = ++this.job, who = personOf(look.sex, look.who), key = `${who.id}-${look.type}`;
    const person = await (this.people[key] ??= Person.load(who, look.type).catch((e) => { delete this.people[key]; throw e; }));
    const slots = Object.entries(outfit).filter(([, id]) => id), [, ...got] = await Promise.all([this.#warm(person, [person.group]), ...slots.map(([, id]) => person.garment(id).then((g) => this.#warm(g, g.meshes)))]);
    if (job !== this.job) return false;
    this.pace.rest();
    const old = this.person, pieces = Object.fromEntries(slots.map(([slot], i) => [slot, got[i]]));
    person.setBody(look);
    if (person === old) { person.wear(pieces, this.calm); return true; }
    if (this.leaving) this.scene.remove(this.leaving.group);
    person.wear(pieces, true); person.group.scale.setScalar(person.scale); this.scene.add(person.group); this.person = person;
    const swap = this.calm || old?.who === person.who; // the same person in another build changes at once; a new person burns in
    this.leaving = swap ? null : old; if (swap && old) this.scene.remove(old.group);
    this.#fade(person, swap ? 0 : 1); if (!this.live && this.el) { this.step(0.016); this.render(); } // behind the opening: one whole picture now, so the stage does not halt when it is uncovered
    return true;
  }
  // The graphics card gets the programs and pictures of something new before it is shown, so nothing stutters.
  #warm(thing, parts) {
    return (thing.warm ??= this.#prepare(parts).then(() => thing));
  }
  async #prepare(parts) {
    const { gl } = this, maps = new Set();
    for (const part of parts) { gl.setRenderTarget(this.comp.renderTarget1); const done = gl.compileAsync(part, this.camera, this.scene); gl.setRenderTarget(null); part.traverse((o) => { if (o.material?.map) maps.add(o.material.map); }); await done; }
    for (const map of maps) { gl.initTexture(map); await new Promise((r) => setTimeout(r)); }
  }
  #fade(person, v) { person.gone.value = v; for (const g of person.worn) g.gone.value = v; }
  setBody(look) { this.person?.setBody(look); } // from the sliders: nothing to fetch

  // ----- where it is shown -----
  mount(el, pose) {
    if (this.el !== el) { this.el = el; el.prepend(this.canvas); this.resize.disconnect(); this.resize.observe(el); }
    this.pose(pose); this.#size(); this.play();
  }
  // shift: how far the person stands from the middle, as a share of the picture (right, up); back: 1.2 = a step further away
  pose({ walk = true, sway = 0.3, shift = [0, 0], focus = 'all', back = 1 } = {}) { Object.assign(this, { walk: walk && !this.calm ? 1 : 0, sway: this.calm ? 0 : sway, shift, focus, back, near: 1 }); }
  enter() { Object.assign(this.cam, { z: 7.5, y: 1, vy: 0, vz: 0 }); } // the camera comes in from the back of the hall
  unmount(el) { if (this.el === el) { this.pause(); this.el = null; this.canvas.remove(); this.resize.disconnect(); } }
  play() { if (this.live) return; this.live = true; this.last = performance.now(); this.gl.setAnimationLoop((t) => this.#tick(t)); }
  pause() { this.live = false; this.gl.setAnimationLoop(null); }
  #size() {
    if (!this.el) return;
    const w = (this.w = this.el.clientWidth || 1), h = (this.h = this.el.clientHeight || 1), a = w / h, ratio = ratioFor(this.pace.level, w, h, devicePixelRatio); this.pace.rest();
    for (const t of [this.comp.renderTarget1, this.comp.renderTarget2]) t.samples = this.pace.level < 2 ? 2 : 4;
    this.gl.setPixelRatio(ratio); this.gl.setSize(w, h, false); this.comp.setPixelRatio(ratio); this.comp.setSize(w, h); this.camera.aspect = a; this.room.px.value = h * ratio * 1.8;
    this.far = a < 0.75 ? Math.max(1.3, 0.72 / a) : a < 1.35 ? 1.1 : 1;
  }

  // ----- steering -----
  view(focus) { this.focus = focus; this.near = 1; }
  turn(half = 1) { this.turned = Math.round(this.turned * 4) / 4 + half; }
  face(at) { this.turned = Math.round(this.yaw / Math.PI / 2) * 2 + at; } // in half turns: 0 front, 1 back
  zoom(by) { this.near = clamp(this.near * by, 0.45, 1.25); }
  #pointer() {
    const c = this.canvas, m = this.mouse; let drag = null; c.style.touchAction = 'pan-y';
    c.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, yaw: this.yaw }; this.held = true; c.setPointerCapture(e.pointerId); });
    addEventListener('pointermove', (e) => { m.x = e.clientX / innerWidth - 0.5; m.y = e.clientY / innerHeight - 0.5; if (drag) this.yaw = drag.yaw + (e.clientX - drag.x) * 0.011; }, { passive: true });
    for (const t of ['pointerup', 'pointercancel']) c.addEventListener(t, () => { if (drag) { this.turned = this.yaw / Math.PI; this.spin = 0; this.held = false; drag = null; } });
  }

  // ----- every frame -----
  #tick(now) {
    const ms = now - this.last; this.last = now; if (this.pace.frame(ms)) this.#size(); // before drawing: a new size empties the canvas
    this.step(Math.min(0.04, ms / 1000 || 0.016)); this.render();
  }
  render() { this.comp.render(); }
  step(dt) {
    const c = this.cam, m = this.mouse, p = this.person, { room } = this, tall = p ? (p.scale * p.tall) / 1.8 : 1, [ty, tz] = VIEWS[this.focus], toZ = tz * this.near * this.far * this.back * (this.focus === 'all' ? Math.max(1, tall) : tall), toY = ty * tall, [sx, sy] = this.shift;
    if (this.calm) Object.assign(c, { y: toY, z: toZ, x: sx, up: sy });
    else {
      const k = 26, d = 2 * Math.sqrt(k) * 0.95, e = 1 - Math.exp(-dt * 5), f = Math.min(1, dt * 4);
      c.vy += ((toY - c.y) * k - c.vy * d) * dt; c.y += c.vy * dt; c.vz += ((toZ - c.z) * k - c.vz * d) * dt; c.z += c.vz * dt; c.x += (sx - c.x) * e; c.up += (sy - c.up) * e; m.sx += (m.x - m.sx) * f; m.sy += (m.y - m.sy) * f;
    }
    this.camera.setViewOffset(this.w, this.h, -c.x * this.w, c.up * this.h, this.w, this.h); this.camera.position.set(m.sx * 0.35, c.y + 0.12 - m.sy * 0.12, c.z); this.camera.lookAt(0, c.y, 0);
    room.step(dt);
    if (!this.held) { const want = this.turned * Math.PI + Math.sin(room.time.value * 0.5) * this.sway; if (this.calm) this.yaw = want; else { this.spin += ((want - this.yaw) * 30 - this.spin * 9.5) * dt; this.yaw += this.spin * dt; } }
    const fly = (slot) => { const [a, b] = BAND[slot]; for (let i = 0; i < 3; i++) if (Math.random() < dt * 45) room.spark((Math.random() - 0.5) * 0.5, (a + Math.random() * (b - a)) * tall, (Math.random() - 0.5) * 0.35); };
    const o = this.leaving; if (o) { this.#fade(o, Math.min(1, o.gone.value + dt / 0.5)); o.group.rotation.y = this.yaw; o.step(dt, { walk: this.walk }); fly('body'); if (o.gone.value === 1) { this.scene.remove(o.group); this.leaving = null; } }
    if (!p) return;
    if (!o && p.gone.value > 0) { this.#fade(p, Math.max(0, p.gone.value - dt / 0.8)); fly('body'); }
    p.group.rotation.y = this.yaw; const go = p.step(o ? 0 : dt, { walk: this.walk, spark: fly }) * dt; room.travel.value.x += Math.sin(this.yaw) * go; room.travel.value.y += Math.cos(this.yaw) * go;
    p.group.updateMatrixWorld(true); // the shadow under each foot
    ['L', 'R'].forEach((U, i) => { const a = p.bones[`foot.${U}`].getWorldPosition(new THREE.Vector3()), b = p.bones[`toe.${U}`].getWorldPosition(new THREE.Vector3()); room.feet.value[i].set((a.x + b.x) / 2, (a.z + b.z) / 2, Math.max(0, Math.min(b.y - 0.03, a.y - 0.09)), 0.13); });
  }
  set light(v) { this.room.light = v; for (const { l, power } of this.lamps) l.intensity = power * v; this.scene.environmentIntensity = STUDIO * v; }
  get light() { return this.room.light; }
}
