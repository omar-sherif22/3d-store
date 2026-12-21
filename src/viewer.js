// The men's 3D stage: one of three MakeHuman bodies (normal, slim, muscle) in a plain studio light.
// Pages mount it where they need it and steer it: film() on the home page, drag to rotate on a product.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

// body type (as stored, and as the size logic knows it) -> file in public/models
export const MODEL_FILES = { regular: 'male-normal', slim: 'male-slim', muscular: 'male-muscle' };
const TYPICAL_BMI = { regular: 23, slim: 20, muscular: 25.5 }; // the build each file was made at
const VIEWS = { front: 0, left: 90, back: 180, right: -90 }; // degrees around the model; left is the model's own left
const TEXTURES = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'alphaMap', 'aoMap', 'emissiveMap'];
const { clamp, smoothstep, lerp, degToRad: rad, euclideanModulo } = THREE.MathUtils;
const LEVEL = Math.PI / 2;
const loader = new GLTFLoader();

// The files still carry MakeHuman's hidden helper shapes inside the body mesh (a skirt, tights, a hair shell, joint cubes).
// Each is its own loose piece, so keep the largest piece, which is the body itself.
export function keepLargestPiece(geo) {
  const p = geo.attributes.position.array, idx = geo.index.array, n = p.length / 3, at = new Map(), weld = new Int32Array(n);
  for (let i = 0; i < n; i++) { const k = `${Math.round(p[i * 3] * 1e5)},${Math.round(p[i * 3 + 1] * 1e5)},${Math.round(p[i * 3 + 2] * 1e5)}`; if (!at.has(k)) at.set(k, at.size); weld[i] = at.get(k); } // UV seams split vertices: join them back
  const up = Int32Array.from({ length: at.size }, (_, i) => i), root = (x) => { while (up[x] !== x) x = up[x] = up[up[x]]; return x; };
  for (let t = 0; t < idx.length; t += 3) { const a = root(weld[idx[t]]); up[root(weld[idx[t + 1]])] = a; up[root(weld[idx[t + 2]])] = a; }
  const size = new Map(); for (let t = 0; t < idx.length; t += 3) { const r = root(weld[idx[t]]); size.set(r, (size.get(r) ?? 0) + 1); }
  const big = [...size].reduce((a, b) => (b[1] > a[1] ? b : a))[0], keep = [];
  for (let t = 0; t < idx.length; t += 3) if (root(weld[idx[t]]) === big) keep.push(idx[t], idx[t + 1], idx[t + 2]);
  geo.setIndex(keep);
  return idx.length / 3 - keep.length / 3; // triangles dropped
}

// shortcut: the export lost MakeHuman's mask that hides the skin under the clothes, so skin pokes through the jeans on the
// heavier bodies. Hide the legs and hips the jeans cover, as shares of the body's height; drop this once the files are re-exported with the mask.
function hideUnderJeans(geo) {
  const p = geo.attributes.position.array, idx = geo.index.array;
  let lo = Infinity, hi = -Infinity; for (const i of idx) { lo = Math.min(lo, p[i * 3 + 1]); hi = Math.max(hi, p[i * 3 + 1]); }
  const covered = (i) => { const y = (p[i * 3 + 1] - lo) / (hi - lo), x = Math.abs(p[i * 3]) / (hi - lo); return y > 0.07 && y < 0.56 && x < 0.13; };
  geo.setIndex(Array.from(idx).filter((_, k, a) => { const t = k - (k % 3); return !(covered(a[t]) && covered(a[t + 1]) && covered(a[t + 2])); }));
}

export class Viewer {
  constructor() {
    this.cache = {}; this.ready = {}; this.textures = {}; this.tall = 1.75; this.wide = 1; this.angle = 0; this.slow = 0; this.shift = { x: 0, y: 0 }; this.snug = 1; this.suitColor = null;
    this.still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const r = (this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })), canvas = r.domElement; // see-through: the page colour shows behind the model
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap;
    r.toneMapping = THREE.NeutralToneMapping;
    r.setPixelRatio((this.ratio = Math.min(devicePixelRatio, 1.5)));

    const s = (this.scene = new THREE.Scene());
    this.sky = new THREE.HemisphereLight('#f4f1ec', '#8a7e70', 1.6);
    const key = (this.key = new THREE.DirectionalLight('#fff8f0', 2.2));
    key.target.position.set(0, 0.9, 0); key.castShadow = true; key.shadow.mapSize.set(1024, 1024);
    Object.assign(key.shadow.camera, { left: -1.2, right: 1.2, top: 2.2, bottom: -0.4, near: 0.5, far: 9 });
    Object.assign(key.shadow, { bias: -0.0005, normalBias: 0.02, radius: 4 });
    this.fill = new THREE.DirectionalLight('#eef2ff', 0.9);
    this.floor = new THREE.Mesh(new THREE.CircleGeometry(2.5, 48), new THREE.ShadowMaterial({ opacity: 0.22 }));
    this.floor.rotation.x = -LEVEL; this.floor.receiveShadow = true;
    s.add(this.sky, key, key.target, this.fill, this.floor);

    this.camera = new THREE.PerspectiveCamera(26, 1, 0.1, 30); this.camera.position.set(0, 0.9, 4.6);
    const c = (this.controls = new OrbitControls(this.camera, canvas));
    Object.assign(c, { enableDamping: true, dampingFactor: 0.07, enablePan: false, minPolarAngle: 0.9, maxPolarAngle: 1.62, minDistance: 1.2, rotateSpeed: 0.8 });
    c.addEventListener('start', () => { this.goal = null; this.onView?.(null); this.angle = null; });
    canvas.addEventListener('wheel', () => { if (c.enabled) this.zoomed = true; }, { passive: true });
    this.resize = new ResizeObserver(() => this.#size());
    this.clock = new THREE.Timer();
  }

  // ----- the model -----
  has(type) { return Boolean(this.ready[type]); }
  // Swap to the body type's model (loaded once, then kept) and scale it to the customer's height and weight.
  async setBody(body) {
    const want = (this.want = body.type);
    if (!this.cache[want]) this.cache[want] = this.#load(want).catch((e) => { delete this.cache[want]; throw e; });
    const model = await this.cache[want];
    if (this.want !== want) return null; // a newer choice came in while this one was loading
    if (this.model !== model) { if (this.model) this.scene.remove(this.model.group); this.model = model; this.scene.add(model.group); }
    const h = body.height / 100, bmi = body.weight / (h * h), across = clamp(Math.sqrt(bmi / TYPICAL_BMI[want]), 0.9, 1.15); // weight widens, gently
    model.group.scale.set(h * across, h, h * across);
    this.tall = h; this.wide = model.width * h * across * 1.06;
    if (!this.zoomed && this.controls.enabled) this.#frame(this.angle);
    return model;
  }

  async #load(type) {
    const file = MODEL_FILES[type], gltf = await loader.loadAsync(`${import.meta.env.BASE_URL}models/${file}.glb`), root = gltf.scene, names = [], suit = [];
    root.traverse((o) => {
      if (!o.isMesh) return;
      names.push(o.name); o.castShadow = true; o.frustumCulled = false; // skinned: the bind-pose bounds can be off
      if (!o.material.name) { keepLargestPiece(o.geometry); hideUnderJeans(o.geometry); o.material.color.set('#c8a089'); o.material.roughness = 0.75; } // the body: the files give its skin no material
      const m = o.material, cut = /eyebrow|eyelash|afro|short/i.test(`${o.name} ${m.name}`); // hair-like cards need their alpha; the rest is solid
      Object.assign(m, { transparent: false, depthWrite: true, alphaTest: cut ? 0.5 : 0, side: cut ? THREE.DoubleSide : THREE.FrontSide });
      for (const k of TEXTURES) { // all three files carry the same pictures: keep one copy on the graphics card
        const t = m[k]; if (!t?.name) continue;
        const kept = (this.textures[`${k}:${t.name}`] ??= t); // two different pictures can share a name
        if (kept !== t) { t.dispose(); m[k] = kept; }
      }
      if (/casualsuit/i.test(o.name)) { suit.push(o); Object.assign(m, { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 }); if (this.suitColor) m.color.set(this.suitColor); } // drawn just in front, so skin under it never pokes through
    });
    console.info(`[viewer] ${file}.glb meshes:`, names.join(', '));
    const box = new THREE.Box3().setFromObject(root, true), size = box.getSize(new THREE.Vector3()), mid = box.getCenter(new THREE.Vector3()), k = 1 / size.y;
    root.scale.setScalar(k); root.position.set(-mid.x * k, -box.min.y * k, -mid.z * k); // 1 m tall, feet on the floor, centred
    const group = new THREE.Group(); group.add(root);
    this.ready[type] = true;
    return { type, group, suit, width: size.x * k };
  }

  // The suit's meshes, for a later recolour or swap.
  get suitMeshes() { return this.model?.suit ?? []; }
  // Tint the suit only: its base colour multiplies the fabric texture. null = the file's own colour.
  async setClothingColor(color) {
    this.suitColor = color;
    for (const p of Object.values(this.cache)) for (const mesh of (await p).suit) mesh.material.color.set(color ?? '#fff');
  }

  // ----- where it is shown -----
  mount(el, { film = false } = {}) {
    const canvas = this.renderer.domElement;
    this.el = el; el.append(canvas); this.resize.disconnect(); this.resize.observe(el);
    this.controls.enabled = !film; canvas.style.touchAction = film ? 'pan-y' : 'none'; canvas.style.cursor = film ? 'default' : '';
    this.zoomed = false; this.goal = this.filming = this.pose = null; this.angle = 0;
    if (!film) this.shift = { x: 0, y: 0 };
    this.#size();
    this.renderer.setAnimationLoop(() => this.#tick());
  }
  unmount(el) {
    if (this.el !== el) return; // another page has already taken it over
    this.renderer.setAnimationLoop(null); this.renderer.domElement.remove(); this.resize.disconnect();
    this.el = this.onView = null;
  }

  #size() {
    if (!this.el) return;
    const w = (this.w = this.el.clientWidth || 1), h = (this.h = this.el.clientHeight || 1);
    this.snug = this.controls.enabled && w < 560 ? 1.16 : 1; if (this.controls.enabled) this.shift = { x: 0, y: this.snug > 1 ? 0.055 : 0 }; // phones: keep the feet above the buttons
    this.renderer.setSize(w, h); this.camera.aspect = w / h; this.#aim();
    if (this.controls.enabled) { if (!this.zoomed) this.#frame(this.angle, true); } else this.pose = null;
  }
  // `shift` moves the model right and up on the screen, to leave room for text
  #aim() {
    const { w, h, shift: { x, y } } = this;
    if (x || y) this.camera.setViewOffset(w, h, -x * w, y * h, w, h); else this.camera.clearViewOffset();
    this.camera.updateProjectionMatrix();
  }
  // far enough to see the whole person, arms included
  #fitDistance() { const t = Math.tan(rad(this.camera.fov / 2)); return Math.max((this.tall * 1.17 * this.snug) / 2 / t, this.wide / 2 / t / this.camera.aspect); }
  #spherical() { return new THREE.Spherical().setFromVector3(this.camera.position.clone().sub(this.controls.target)); }
  #frame(angle, now) { // angle null = stay on the side the customer has turned to
    this.angle = angle; this.controls.maxDistance = this.#fitDistance() * 1.3;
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

  // the key and fill lights travel with the camera, so the model is lit like a photo from every side
  #light() {
    const theta = Math.atan2(this.camera.position.x, this.camera.position.z), a = theta - 0.6, b = theta + 1.9;
    this.key.position.set(Math.sin(a) * 3.2, 3.8, Math.cos(a) * 3.2); this.fill.position.set(Math.sin(b) * 3, 1.8, Math.cos(b) * 3);
  }

  // ----- scroll film: shot = { theta, phi, dist (1 = whole person), y (share of height), x, up } -----
  film(shot) { this.filming = shot; }
  #roll(dt) {
    const f = this.filming, near = this.#fitDistance(), k = this.still ? 1 : 1 - Math.exp(-dt * 7);
    const want = { theta: f.theta, phi: f.phi, dist: f.dist * near, y: f.y, x: f.x, up: f.up }, p = (this.pose ??= want);
    for (const q in want) p[q] += (want[q] - p[q]) * k;
    if (Math.abs(this.shift.x - p.x) + Math.abs(this.shift.y - p.up) > 1e-4) { this.shift = { x: p.x, y: p.up }; this.#aim(); }
    this.#place({ theta: rad(p.theta), phi: rad(p.phi), dist: p.dist, y: p.y * this.tall });
  }

  #tick() {
    this.clock.update();
    const real = this.clock.getDelta(), dt = Math.min(real, 0.05), c = this.controls, g = this.goal;
    if (this.filming) this.#roll(dt);
    else if (g) {
      const sph = this.#spherical(), k = 1 - Math.exp(-dt * 4.6), turn = euclideanModulo(g.theta - sph.theta + Math.PI, 2 * Math.PI) - Math.PI;
      const left = Math.abs(turn) + Math.abs(g.phi - sph.phi) + Math.abs(g.dist - sph.radius) * 0.4 + Math.abs(g.y - c.target.y);
      if (left < 0.002) { this.goal = null; this.#place(g); } // land exactly on the angle that was asked for
      else this.#place({ theta: sph.theta + turn * k, phi: sph.phi + (g.phi - sph.phi) * k, dist: sph.radius + (g.dist - sph.radius) * k, y: c.target.y + (g.y - c.target.y) * k });
    } else if (c.enabled) c.update();
    this.#light(); this.renderer.render(this.scene, this.camera);
    // weak graphics: step the resolution down rather than drop frames
    if (real < 0.5) this.slow = real > 0.028 ? this.slow + 1 : Math.max(0, this.slow - 2);
    if (this.slow > 45 && this.ratio > 0.9) { this.ratio = Math.max(0.9, this.ratio * 0.8); this.renderer.setPixelRatio(this.ratio); this.slow = 0; }
  }

  dispose() {
    this.renderer.setAnimationLoop(null); this.resize.disconnect(); this.controls.dispose();
    for (const p of Object.values(this.cache)) p.then(({ group }) => group.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } }), () => {});
    for (const t of Object.values(this.textures)) t.dispose();
    this.floor.geometry.dispose(); this.floor.material.dispose(); this.renderer.dispose(); this.renderer.domElement.remove();
  }
}
