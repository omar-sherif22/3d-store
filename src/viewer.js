// One 3D stage for the whole site. Pages mount it where they need it and steer it: film() on the home page, drag to rotate on a product.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { loadCharacter } from './character.js';
import { Room, studioLight } from './scene.js';

const VIEWS = { front: 0, left: 90, back: 180, right: -90 }; // degrees around the model; left is the model's own left
const { clamp, smoothstep, lerp, degToRad: rad, euclideanModulo } = THREE.MathUtils;
const LEVEL = Math.PI / 2, ONE = 1.02, APART = 2.5; // how many metres must fit across the screen

export class Viewer {
  constructor() {
    this.cache = {}; this.tall = 1.75; this.angle = 0; this.slow = 0; this.shift = { x: 0, y: 0 }; this.snug = 1;
    this.still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const r = (this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })), canvas = r.domElement;
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap;
    r.toneMapping = THREE.NeutralToneMapping; r.toneMappingExposure = 0.86;
    r.setPixelRatio((this.ratio = Math.min(devicePixelRatio, 2)));

    const s = (this.scene = new THREE.Scene()); s.environment = studioLight(r);
    const key = (this.key = new THREE.DirectionalLight('#fff', 2.4));
    key.target.position.set(0, 0.9, 0); key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048); Object.assign(key.shadow.camera, { left: -1.4, right: 1.4, top: 1.5, bottom: -1.2, near: 1, far: 8 });
    Object.assign(key.shadow, { bias: -0.0004, normalBias: 0.012, radius: 6 });
    this.rim = new THREE.DirectionalLight('#fff', 1.5);
    this.room = new Room(r); s.background = this.room.texture;
    this.floor = new THREE.Mesh(new THREE.CircleGeometry(3, 64), new THREE.ShadowMaterial({ opacity: 0.25 }));
    this.floor.rotation.x = -LEVEL; this.floor.position.y = 0.004; this.floor.receiveShadow = true;
    this.rug = this.#rug();
    s.add(key, key.target, this.rim, this.floor, this.rug);

    this.camera = new THREE.PerspectiveCamera(26, 1, 0.1, 30); this.camera.position.set(0, 0.9, 4.6);
    const c = (this.controls = new OrbitControls(this.camera, canvas));
    Object.assign(c, { enableDamping: true, dampingFactor: 0.07, enablePan: false, minPolarAngle: 0.9, maxPolarAngle: 1.62, minDistance: 1.5, rotateSpeed: 0.8 });
    c.addEventListener('start', () => { this.goal = null; this.onView?.(null); this.angle = null; });
    canvas.addEventListener('wheel', () => { if (c.enabled) this.zoomed = true; }, { passive: true });
    this.resize = new ResizeObserver(() => this.#size());
    this.clock = new THREE.Timer(); this.mood = { from: 'day', to: 'day', t: 1 };
  }

  #rug() {
    const c = Object.assign(document.createElement('canvas'), { width: 512, height: 512 }), g = c.getContext('2d');
    g.fillStyle = '#d9d0bd'; g.fillRect(0, 0, 512, 512);
    for (const [r, color] of [[254, '#d9d0bd'], [236, '#a9b09b'], [226, '#e4dccb'], [120, '#d6ccb7'], [112, '#e4dccb']]) { g.fillStyle = color; g.beginPath(); g.arc(256, 256, r, 0, 7); g.fill(); }
    for (let i = 0; i < 24000; i++) { const a = Math.random() * 7, r = Math.sqrt(Math.random()) * 253; g.fillStyle = i % 2 ? 'rgba(80,66,48,.09)' : 'rgba(255,255,255,.12)'; g.fillRect(256 + Math.cos(a) * r, 256 + Math.sin(a) * r, 2, 2); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    const m = new THREE.Mesh(new THREE.CircleGeometry(0.98, 96), new THREE.MeshStandardMaterial({ map: t, roughness: 1, envMapIntensity: 0.8 }));
    m.rotation.x = -LEVEL; m.position.y = 0.001;
    return m;
  }

  // ----- where it is shown -----
  mount(el, { film = false } = {}) {
    const canvas = this.renderer.domElement;
    this.el = el; el.append(canvas); this.resize.disconnect(); this.resize.observe(el);
    this.controls.enabled = !film; canvas.style.touchAction = film ? 'pan-y' : 'none'; canvas.style.cursor = film ? 'default' : '';
    this.zoomed = false; this.goal = this.filming = this.pose = null; this.angle = 0; this.setApart(false, 0);
    if (!film) { this.shift = { x: 0, y: 0 }; this.mood = { from: this.mood.to, to: 'day', t: 0 }; }
    this.#size();
    this.renderer.setAnimationLoop(() => this.#tick());
  }
  unmount(el) {
    if (this.el !== el) return; // another page has already taken it over
    this.renderer.setAnimationLoop(null); this.renderer.domElement.remove(); this.resize.disconnect();
    this.el = this.onFrame = this.onView = null;
  }

  #size() {
    if (!this.el) return;
    const w = (this.w = this.el.clientWidth || 1), h = (this.h = this.el.clientHeight || 1);
    this.snug = this.controls.enabled && w < 560 ? 1.16 : 1; if (this.controls.enabled) this.shift = { x: 0, y: this.snug > 1 ? 0.055 : 0 }; // phones: keep the feet above the buttons
    this.renderer.setSize(w, h); this.camera.aspect = w / h; this.#aim(); this.room.resize(w, h);
    if (this.controls.enabled) { if (!this.zoomed) this.#frame(this.angle, true); } else this.pose = null;
  }
  // `shift` moves the model right and up on the screen, to leave room for text
  #aim() {
    const { w, h, shift: { x, y } } = this;
    if (x || y) this.camera.setViewOffset(w, h, -x * w, y * h, w, h); else this.camera.clearViewOffset();
    this.camera.updateProjectionMatrix();
  }
  // far enough to see the whole person, or the whole outfit when it is taken apart
  #fitDistance(wide = this.spread ? APART : ONE) { const t = Math.tan(rad(this.camera.fov / 2)); return Math.max((this.tall * 1.17 * this.snug) / 2 / t, wide / 2 / t / this.camera.aspect); }
  #spherical() { return new THREE.Spherical().setFromVector3(this.camera.position.clone().sub(this.controls.target)); }
  #frame(angle, now) { // angle null = stay on the side the customer has turned to
    this.angle = angle; this.controls.maxDistance = this.#fitDistance(APART) * 1.15;
    const keep = this.zoomed, g = { theta: angle === null ? this.#spherical().theta : rad(angle), phi: LEVEL, dist: keep ? this.goal?.dist ?? this.#spherical().radius : this.#fitDistance(), y: keep ? this.goal?.y ?? this.controls.target.y : this.tall * 0.51 };
    if (!now && !this.still) { this.goal = g; return; }
    this.goal = null; this.#place(g);
  }
  #place(g) {
    this.controls.target.set(0, g.y, 0);
    this.camera.position.setFromSphericalCoords(g.dist, g.phi, g.theta).add(this.controls.target); this.camera.lookAt(this.controls.target);
  }
  view(name) { this.#frame(VIEWS[name]); this.onView?.(name); }
  zoom(dir) {
    const sph = this.#spherical(), far = this.#fitDistance(), near = this.controls.minDistance, dist = clamp((this.goal?.dist ?? sph.radius) * (dir > 0 ? 0.74 : 1.35), near, far);
    this.zoomed = dist < far * 0.97;
    this.goal = { theta: this.goal?.theta ?? sph.theta, phi: this.goal?.phi ?? sph.phi, dist, y: this.tall * lerp(0.51, 0.68, 1 - smoothstep(dist, near, far)) };
  }

  turn(dir) { // an eighth of a turn, from the buttons or the arrow keys
    const sph = this.#spherical(), g = this.goal;
    this.goal = { theta: (g?.theta ?? sph.theta) + dir * rad(45), phi: g?.phi ?? sph.phi, dist: g?.dist ?? sph.radius, y: g?.y ?? this.controls.target.y };
    if (this.still) { this.#place(this.goal); this.goal = null; }
    this.angle = null; this.onView?.(null);
  }
  reset() { this.zoomed = false; this.view('front'); }

  // ----- light -----
  #light(dt) {
    const { mood } = this, m = this.room.mood;
    if (mood.t < 1 && !this.filming) mood.t = this.still ? 1 : Math.min(1, mood.t + dt / 1.4);
    if (this.room.setMood(mood.from, mood.to, smoothstep(mood.t, 0, 1))) {
      this.key.color.copy(m.key); this.key.intensity = m.keyPower; this.rim.color.copy(m.rim); this.rim.intensity = m.rimPower;
      this.scene.environmentIntensity = m.env; this.floor.material.opacity = m.shadow; this.rug.material.color.copy(m.key).multiplyScalar(lerp(0.45, 1, m.room));
    }
    // the lights travel with the camera, so the model is lit like a photo from every side
    const theta = Math.atan2(this.camera.position.x, this.camera.position.z), a = theta + m.side, b = theta + Math.PI - m.side * 0.75;
    this.key.position.set(Math.sin(a) * 3.3, 3.6, Math.cos(a) * 3.3); this.rim.position.set(Math.sin(b) * 3.4, 2.5, Math.cos(b) * 3.4);
  }

  // ----- take apart -----
  setApart(on, seconds) {
    this.spread = Boolean(on); this.char?.setApart(on, seconds);
    if (seconds !== 0) { this.zoomed = false; this.#frame(this.angle); }
  }

  // ----- scroll film: shot = { theta, phi, dist (1 = whole person), y (share of height), x, up, apart, from, to, mix } -----
  film(shot) { this.filming = shot; }
  #roll(dt) {
    const f = this.filming, near = this.#fitDistance(ONE), k = this.still ? 1 : 1 - Math.exp(-dt * 7);
    const want = { theta: f.theta, phi: f.phi, dist: f.dist * lerp(near, this.#fitDistance(APART), f.apart), y: f.y, x: f.x, up: f.up, apart: f.apart }, p = (this.pose ??= want);
    for (const q in want) p[q] += (want[q] - p[q]) * k;
    if (Math.abs(this.shift.x - p.x) + Math.abs(this.shift.y - p.up) > 1e-4) { this.shift = { x: p.x, y: p.up }; this.#aim(); }
    this.#place({ theta: rad(p.theta), phi: rad(p.phi), dist: p.dist, y: p.y * this.tall });
    this.mood = { from: f.from, to: f.to, t: f.mix };
    this.char?.setApart(p.apart > 0.004 ? p.apart : 0, 0);
  }

  #tick() {
    this.clock.update();
    const real = this.clock.getDelta(), dt = Math.min(real, 0.05), c = this.controls, g = this.goal;
    this.char?.update(dt);
    if (this.filming) this.#roll(dt);
    else if (g) {
      const sph = this.#spherical(), k = 1 - Math.exp(-dt * 4.6), turn = euclideanModulo(g.theta - sph.theta + Math.PI, 2 * Math.PI) - Math.PI;
      const left = Math.abs(turn) + Math.abs(g.phi - sph.phi) + Math.abs(g.dist - sph.radius) * 0.4 + Math.abs(g.y - c.target.y);
      if (left < 0.002) { this.goal = null; this.#place(g); } // land exactly on the angle that was asked for
      else this.#place({ theta: sph.theta + turn * k, phi: sph.phi + (g.phi - sph.phi) * k, dist: sph.radius + (g.dist - sph.radius) * k, y: c.target.y + (g.y - c.target.y) * k });
    } else if (c.enabled) c.update();
    this.#light(dt); this.camera.updateMatrixWorld(); this.char?.view(this.camera);
    this.room.render(this.camera); this.renderer.render(this.scene, this.camera); this.onFrame?.();
    // weak graphics: step the resolution down rather than drop frames
    if (real < 0.5) this.slow = real > 0.028 ? this.slow + 1 : Math.max(0, this.slow - 2);
    if (this.slow > 45 && this.ratio > 0.9) { this.ratio = Math.max(0.9, this.ratio * 0.8); this.renderer.setPixelRatio(this.ratio); this.slow = 0; }
  }

  // where each fit area sits on screen, for the labels beside the model
  fitSpots(areas) {
    const ch = this.char, k = ch.group.scale.x, lv = ch.warp.levels, pants = areas.includes('hips'), hem = ch.worn[pants ? 'bottom' : 'top']?.shape?.hem ?? 0.8;
    const level = { shoulder: 1.4, chest: lv.chest, waist: lv.waist, hips: lv.hips, length: hem + (pants ? 0.33 : 0.02) }, side = new THREE.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 0);
    return areas.map((a) => {
      const p = side.clone().multiplyScalar((a === 'shoulder' ? 0.27 : 0.46) * k).setY(level[a] * k).project(this.camera);
      return { x: ((p.x + 1) / 2) * this.w, y: ((1 - p.y) / 2) * this.h, h: this.h };
    });
  }

  async setSex(sex, body) {
    const request = (this.request = sex);
    const ch = await (this.cache[sex] ??= loadCharacter(sex).catch((e) => { delete this.cache[sex]; throw e; }));
    if (this.request !== request) return null; // a newer choice came in while this one was loading
    if (this.char && this.char !== ch) this.scene.remove(this.char.group);
    this.char = ch; ch.still = this.still; ch.setApart(this.spread, 0); this.scene.add(ch.group); ch.setBody(body, false); this.#tallness(body);
    return ch;
  }
  setBody(body) { this.char?.setBody(body); this.#tallness(body); }
  #tallness(b) { this.tall = b.height / 100; if (!this.zoomed && this.controls.enabled) this.#frame(this.angle); }
  dispose() { this.renderer.setAnimationLoop(null); this.resize.disconnect(); this.controls.dispose(); this.room.dispose(); this.renderer.dispose(); this.renderer.domElement.remove(); }
}
