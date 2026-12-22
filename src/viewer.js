// The 3D stage: one of six MakeHuman bodies (men and women: normal, slim, muscle) in a plain studio light.
// Pages mount it where they need it and steer it: film() on the home page, drag to rotate on a product.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { accentOf, productOf } from './data/catalog.js';
import { subdivide } from './hq.js';

// sex and body type (as stored, and as the size logic knows them) -> file in public/models
export const MODEL_FILES = { male: { regular: 'male-normal', slim: 'male-slim', muscular: 'male-muscle' }, female: { regular: 'female-normal', slim: 'female-slim', muscular: 'female-muscle' } };
const TYPICAL_BMI = { male: { regular: 23, slim: 20, muscular: 25.5 }, female: { regular: 22, slim: 19.5, muscular: 23.5 } }; // the build each file was made at
const MALE_HEIGHT = 1.728; // the men's body in file units: the landmarks below were measured on it
const VIEWS = { front: 0, left: 90, back: 180, right: -90 }; // degrees around the model; left is the model's own left
const SKIN = '#d9a98c';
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

// ----- clothes -----
// MakeHuman's suit is baked into the files as one shell (a tee and a pair of jeans, two separate pieces), and the body has no skin
// under it. So the shop's clothes are made from those two shells, pushed out a little along the surface and painted per vertex.
// A hoodie takes the tee shell, a little fuller, plus the body's own forearms for long sleeves.
// Landmarks are in the files' own units (the body is about 1.67 tall, arms down and out in an A-pose).
const SHOULDER = [0.2, 1.37], ARM = [0.6, -0.8]; // where the arm starts, and the way it points (x outwards, y up)
const SLEEVE_END = 0.4; // how far down the arm a hoodie sleeve goes
const HEM = { tee: 0.92, hoodie: 0.92, pants: 0.063 };
const PARTS = {
  tee:    [{ from: 'suit', piece: 'top', out: 0.011 }],
  pants:  [{ from: 'suit', piece: 'bottom', out: 0.009 }],
  hoodie: [{ from: 'suit', piece: 'top', out: 0.02, collar: 0.03 }, { from: 'body', arm: [0.0, 0.52], out: 0.022 }, { from: 'hood' }],
};
// Weight: each file carries two morphs made in Blender, "heavy" and "thin". This says how much of each a change in BMI asks for.
export const morphWeights = (extraBmi) => ({ heavy: clamp(extraBmi / 9, 0, 1.7), thin: clamp(-extraBmi / 6, 0, 1) });
// Which vertices sit at the same place (UV seams split them), so their normals can be joined again after a morph.
function weldOf(p) {
  const at = new Map(), weld = new Int32Array(p.length / 3);
  for (let i = 0; i < weld.length; i++) { const k = `${Math.round(p[i * 3] * 1e5)},${Math.round(p[i * 3 + 1] * 1e5)},${Math.round(p[i * 3 + 2] * 1e5)}`; if (!at.has(k)) at.set(k, at.size); weld[i] = at.get(k); }
  return weld;
}
function smoothNormals(geo, weld) {
  geo.computeVertexNormals();
  const n = geo.attributes.normal.array, sum = new Float32Array(n.length);
  for (let i = 0; i < weld.length; i++) for (let c = 0; c < 3; c++) sum[weld[i] * 3 + c] += n[i * 3 + c];
  for (let i = 0; i < weld.length; i++) { const j = weld[i] * 3, l = Math.hypot(sum[j], sum[j + 1], sum[j + 2]) || 1; for (let c = 0; c < 3; c++) n[i * 3 + c] = sum[j + c] / l; }
  geo.attributes.normal.needsUpdate = true;
}
// Take a mesh's morphs off the graphics card: they are applied on the processor, because the clothes are cut from the result.
export function takeMorphs(mesh) {
  const geo = mesh.geometry, names = mesh.morphTargetDictionary, targets = geo.morphAttributes.position;
  if (!names || !targets) return null;
  const read = (name) => { const a = targets[names[name]], out = new Float32Array(a.count * 3); for (let i = 0; i < a.count; i++) out.set([a.getX(i), a.getY(i), a.getZ(i)], i * 3); return out; };
  const m = { geo, base: Float32Array.from(geo.attributes.position.array), heavy: read('heavy'), thin: read('thin'), weld: weldOf(geo.attributes.position.array) };
  geo.morphAttributes = {}; mesh.updateMorphTargets(); delete mesh.morphTargetDictionary; delete mesh.morphTargetInfluences;
  return m;
}
export function applyMorphs({ geo, base, heavy, thin, weld }, w) {
  const p = geo.attributes.position;
  for (let i = 0; i < base.length; i++) p.array[i] = base[i] + heavy[i] * w.heavy + thin[i] * w.thin;
  p.needsUpdate = true; smoothNormals(geo, weld);
}

// Where each vertex sits: height, how far along the arm it is (s, 0 at the shoulder) and how far off the arm's line (q).
function survey(geo, k) {
  const p = geo.attributes.position.array, n = p.length / 3, y = new Float32Array(n), s = new Float32Array(n), q = new Float32Array(n), arm = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const x = Math.abs(p[i * 3]) * k - SHOULDER[0], h = p[i * 3 + 1] * k - SHOULDER[1];
    y[i] = p[i * 3 + 1] * k; s[i] = x * ARM[0] + h * ARM[1]; q[i] = Math.abs(x * -ARM[1] + h * ARM[0]);
    arm[i] = Math.abs(p[i * 3]) * k > 0.19 && s[i] > 0.02 && q[i] < 0.15 && y[i] > 0.7 ? 1 : 0;
  }
  return { y, s, q, arm };
}
// The suit's triangles, split into its two loose pieces: the tee (the higher one) and the jeans.
function splitSuit(geo) {
  const p = geo.attributes.position.array, idx = geo.index.array, n = p.length / 3, at = new Map(), weld = new Int32Array(n);
  for (let i = 0; i < n; i++) { const k = `${Math.round(p[i * 3] * 1e5)},${Math.round(p[i * 3 + 1] * 1e5)},${Math.round(p[i * 3 + 2] * 1e5)}`; if (!at.has(k)) at.set(k, at.size); weld[i] = at.get(k); }
  const up = Int32Array.from({ length: at.size }, (_, i) => i), root = (x) => { while (up[x] !== x) x = up[x] = up[up[x]]; return x; };
  for (let t = 0; t < idx.length; t += 3) { const a = root(weld[idx[t]]); up[root(weld[idx[t + 1]])] = a; up[root(weld[idx[t + 2]])] = a; }
  const pieces = new Map();
  for (let t = 0; t < idx.length; t += 3) { const r = root(weld[idx[t]]), c = pieces.get(r) ?? pieces.set(r, { tris: [], top: 0 }).get(r); c.tris.push(idx[t], idx[t + 1], idx[t + 2]); c.top = Math.max(c.top, p[idx[t] * 3 + 1]); }
  const two = [...pieces.values()].sort((a, b) => b.top - a.top);
  return { top: two[0].tris, bottom: two[1]?.tris ?? [] };
}
// Fabric: one colour, plus a second where the pattern says. The pattern is worked out per pixel from the height (y), the distance along the
// arm (s, -1 off the arm) and which way the surface faces (x), so its edges stay sharp however coarse the shell is.
const PATTERNS = { stripes: 1, sleeves: 2, band: 3, trim: 4, side: 5 };
function fabric(kind, scale) {
  const u = { uBase: { value: new THREE.Color() }, uAccent: { value: new THREE.Color() }, uPat: { value: 0 }, uScale: { value: scale }, uHem: { value: HEM[kind] }, uCuff: { value: kind === 'tee' ? 0.12 : 0.3 }, uEnd: { value: kind === 'hoodie' ? SLEEVE_END : 9 } };
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.92, metalness: 0, side: THREE.DoubleSide });
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader.replace('void main() {', 'uniform float uScale; attribute float aArm; attribute float aNx; varying float vY; varying float vS; varying float vNx;\nvoid main() {')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvY = transformed.y * uScale; vS = aArm; vNx = aNx * sign(transformed.x);');
    sh.fragmentShader = sh.fragmentShader.replace('void main() {', 'uniform vec3 uBase; uniform vec3 uAccent; uniform int uPat; uniform float uHem; uniform float uCuff; uniform float uEnd; varying float vY; varying float vS; varying float vNx;\nvoid main() {')
      .replace('#include <color_fragment>', `#include <color_fragment>
      if (vS > uEnd) discard; // a straight cuff, whatever the triangles do
      float on = 0.0;
      if (uPat == 1) on = 1.0 - mod(floor(vY / 0.045), 2.0);
      else if (uPat == 2) on = max(step(1.4, vY), step(0.0, vS));
      else if (uPat == 3) on = max(step(1.2, vY) * step(vY, 1.33), step(0.1, vS) * step(vS, 0.3));
      else if (uPat == 4) on = max(max(step(1.44, vY), step(uCuff, vS)), step(vY, uHem + 0.035));
      else if (uPat == 5) on = step(0.965, vNx) * step(0.12, vY);
      diffuseColor.rgb *= mix(uBase, uAccent, on);`);
  };
  mat.customProgramCacheKey = () => 'fabric';
  mat.userData.u = u;
  return mat;
}

// The hood lies folded on the upper back. It is not part of any body file: a small grid, laid on the back again after each weight change.
const HOOD = { across: 20, down: 14, top: 1.47, drop: 0.26, half: 0.14 };
export function shapeHood(geo, body, k) {
  const p = body.attributes.position.array, { across, down, top, drop, half } = HOOD, to = geo.attributes.position;
  const back = (y) => { let z = Infinity; for (let i = 0; i < p.length; i += 3) if (Math.abs(p[i]) * k < 0.06 && Math.abs(p[i + 1] * k - y) < 0.025) z = Math.min(z, p[i + 2] * k); return Number.isFinite(z) ? z : -0.1; };
  let lo = Infinity, hi = -Infinity; // the neck's depth, to wrap the hood's top edge round it
  for (let i = 0; i < p.length; i += 3) if (Math.abs(p[i]) * k < 0.07 && Math.abs(p[i + 1] * k - top) < 0.015) { lo = Math.min(lo, p[i + 2] * k); hi = Math.max(hi, p[i + 2] * k); }
  const neck = Number.isFinite(lo) ? (lo + hi) / 2 : 0;
  for (let r = 0, i = 0; r <= down; r++) {
    const v = r / down, y = top - v * drop, z = back(y) - 0.028;
    for (let c = 0; c <= across; c++, i++) {
      const u = (c / across) * 2 - 1, wrap = u ** 4 * (1 - v) ** 2, pouch = 0.05 * Math.sin(Math.PI * Math.min(1, v * 0.85 + 0.12)) * (1 - u * u);
      to.setXYZ(i, (u * half * (1 - 0.6 * v * v)) / k, (y - 0.03 * (1 - u * u) * (1 - v)) / k, (z + (neck - z) * wrap - pouch) / k);
    }
  }
  to.needsUpdate = true; geo.computeVertexNormals();
}
function hoodGeometry() {
  const { across, down } = HOOD, n = (across + 1) * (down + 1), geo = new THREE.BufferGeometry(), index = [];
  for (let r = 0; r < down; r++) for (let c = 0; c < across; c++) { const a = r * (across + 1) + c, b = a + across + 1; index.push(a, b, a + 1, a + 1, b, b + 1); }
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  geo.setAttribute('aArm', new THREE.BufferAttribute(new Float32Array(n), 1)); // 0 = dyed like the sleeves in two-tone pieces
  geo.setAttribute('aNx', new THREE.BufferAttribute(new Float32Array(n), 1));
  geo.setIndex(index);
  return geo;
}

// Trial look, on only when the address has ?hq: a skin picture, a finer mesh and softer hair edges.
const HQ = typeof location !== 'undefined' && new URLSearchParams(location.search).has('hq');

export class Viewer {
  constructor() {
    this.cache = {}; this.ready = {}; this.textures = {}; this.tall = 1.75; this.wide = 1; this.angle = 0; this.slow = 0; this.shift = { x: 0, y: 0 }; this.snug = 1; this.suitColor = null;
    this.still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const r = (this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })), canvas = r.domElement; // see-through: the page colour shows behind the model
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap;
    r.toneMapping = THREE.NeutralToneMapping;
    r.setPixelRatio((this.ratio = Math.min(devicePixelRatio, HQ ? 2 : 1.5)));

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
    if (import.meta.env.DEV) window.__viewer = this;
  }

  // ----- the model -----
  has({ sex, type }) { return Boolean(this.ready[MODEL_FILES[sex][type]]); }
  // Swap to the body type's model (loaded once, then kept) and scale it to the customer's height and weight.
  async setBody(body) {
    const want = (this.want = MODEL_FILES[body.sex][body.type]);
    if (!this.cache[want]) this.cache[want] = this.#load(want).catch((e) => { delete this.cache[want]; throw e; });
    const model = await this.cache[want];
    if (this.want !== want) return null; // a newer choice came in while this one was loading
    if (this.model !== model) { if (this.model) this.scene.remove(this.model.group); this.model = model; this.scene.add(model.group); }
    const h = body.height / 100;
    model.group.scale.setScalar(h);
    this.#shape(model, body.weight / (h * h) - TYPICAL_BMI[body.sex][body.type]); this.#dress();
    this.tall = h; this.wide = model.width * h * 1.06;
    if (!this.zoomed && this.controls.enabled) this.#frame(this.angle);
    return model;
  }

  async #load(file) {
    const gltf = await loader.loadAsync(`${import.meta.env.BASE_URL}models/${file}.glb`), root = gltf.scene, names = [], suit = [], morphs = []; let body;
    root.traverse((o) => {
      if (!o.isMesh) return;
      if (HQ && (!o.material.name || /casualsuit|shoes/i.test(o.name))) {
        if (!o.material.name) keepLargestPiece(o.geometry);
        o.geometry = subdivide(o.geometry);
      }
      const morph = takeMorphs(o); if (morph) morphs.push(morph);
      names.push(o.name); o.castShadow = true; o.frustumCulled = false; // skinned: the bind-pose bounds can be off
      if (!o.material.name) { keepLargestPiece(o.geometry); body = o; Object.assign(o.material, { metalness: 0, roughness: 0.7 }); o.material.color.set(SKIN); } // the body: the files give its skin no material, and glTF's default is bare metal
      if (/afro/i.test(o.name)) o.visible = false; // a second, curly hair the character carries by mistake
      const m = o.material, cut = /eyebrow|eyelash|afro|short|ponytail/i.test(`${o.name} ${m.name}`); // hair-like cards need their alpha; the rest is solid
      Object.assign(m, { transparent: false, depthWrite: true, alphaTest: cut ? 0.5 : 0, side: cut ? THREE.DoubleSide : THREE.FrontSide });
      if (HQ && /eyebrow|eyelash/i.test(o.name)) Object.assign(m, { transparent: true, depthWrite: false, alphaTest: 0.05 }); // soft edges instead of a hard cut
      else if (HQ && cut) { m.alphaTest = 0.3; m.alphaToCoverage = true; }
      for (const k of TEXTURES) { // all three files carry the same pictures: keep one copy on the graphics card
        const t = m[k]; if (!t?.name) continue;
        const kept = (this.textures[`${k}:${t.name}`] ??= t); // two different pictures can share a name
        if (kept !== t) { t.dispose(); m[k] = kept; }
      }
      if (/casualsuit/i.test(o.name)) { suit.push(o); o.visible = false; } // replaced by the shop's own clothes // drawn just in front, so skin under it never pokes through
    });
    if (HQ) {
      const skin = await new THREE.TextureLoader().loadAsync(`${import.meta.env.BASE_URL}hq/skin-${file.split('-')[0]}.jpg`);
      Object.assign(skin, { flipY: false, colorSpace: THREE.SRGBColorSpace, anisotropy: 8 });
      body.material.map = skin; body.material.color.set('#fff'); body.material.roughness = 0.6;
    }
    console.info(`[viewer] ${file}.glb meshes:`, names.join(', '));
    const box = new THREE.Box3().setFromObject(root, true), size = box.getSize(new THREE.Vector3()), mid = box.getCenter(new THREE.Vector3()), k = 1 / size.y;
    root.scale.setScalar(k); root.position.set(-mid.x * k, -box.min.y * k, -mid.z * k); // 1 m tall, feet on the floor, centred
    const group = new THREE.Group(); group.add(root);
    this.ready[file] = true;
    body.geometry.computeBoundingBox();
    const scale = MALE_HEIGHT / body.geometry.boundingBox.max.y;
    const shellOf = (mesh) => { const g = mesh.geometry; return { mesh, index: g.index.array, sv: survey(g, scale), nx: Float32Array.from(g.attributes.normal.array) }; };
    return { scale, group, suit, width: size.x * k, body, morphs, bodyShell: shellOf(body), suitShell: shellOf(suit[0]), pieces: splitSuit(suit[0].geometry), garments: {} };
  }


  #shape(model, extraBmi) {
    const w = morphWeights(extraBmi);
    for (const m of model.morphs) applyMorphs(m, w);
    for (const slot in model.garments) for (const part of model.garments[slot].parts) this.#follow(part);
  }
  #follow({ spec, mesh, shell, scale }) {
    if (spec.from === 'hood') { shapeHood(mesh.geometry, shell.mesh.geometry, scale); return; }
    const to = mesh.geometry.attributes.position, { position: from, normal: nor } = shell.mesh.geometry.attributes, { sv } = shell;
    for (let i = 0; i < to.count; i++) {
      const t = spec.out + (spec.collar && sv.y[i] > 1.42 ? spec.collar * Math.min(1, (sv.y[i] - 1.42) / 0.05) : 0);
      for (let k = 0; k < 3; k++) to.array[i * 3 + k] = from.array[i * 3 + k] + nor.array[i * 3 + k] * t;
    }
    to.needsUpdate = true;
    mesh.geometry.attributes.normal.copy(nor).needsUpdate = true;
  }
  // What the model wears: one garment per slot, cut for the piece's kind and painted in its colour and pattern.
  setOutfit(outfit) { this.outfit = outfit; this.#dress(); }
  #dress() {
    const model = this.model; if (!model || !this.outfit) return;
    for (const slot of ['top', 'bottom']) {
      const item = this.outfit[slot], product = item && productOf(item.id); if (!product) continue;
      let g = model.garments[slot];
      if (!g || g.kind !== product.kind) {
        for (const part of g?.parts ?? []) { part.mesh.removeFromParent(); part.mesh.geometry.dispose(); }
        g = model.garments[slot] = { kind: product.kind, parts: PARTS[product.kind].map((spec) => this.#cut(model, spec, product.kind)) };
        for (const part of g.parts) this.#follow(part);
      }
      for (const { mesh } of g.parts) { const u = mesh.material.userData.u; u.uBase.value.set(item.color); u.uAccent.value.set(accentOf(item.color)); u.uPat.value = PATTERNS[product.pattern] ?? 0; }
    }
  }
  #cut(model, spec, kind) {
    if (spec.from === 'hood') {
      const host = model.bodyShell.mesh, mesh = new THREE.Mesh(hoodGeometry(), fabric(kind, model.scale));
      mesh.position.copy(host.position); mesh.quaternion.copy(host.quaternion); mesh.scale.copy(host.scale); // the body stands in its bind pose, so a plain mesh lines up with it
      host.parent.add(mesh); mesh.castShadow = true;
      return { spec, mesh, shell: model.bodyShell, scale: model.scale };
    }
    const shell = spec.from === 'suit' ? model.suitShell : model.bodyShell, src = shell.mesh.geometry, idx = shell.index, keep = [];
    if (spec.piece) keep.push(...model.pieces[spec.piece]);
    else for (let t = 0; t < idx.length; t += 3) if ([0, 1, 2].every((k) => { const i = idx[t + k], a = shell.sv.arm[i], s = shell.sv.s[i]; return a && s >= spec.arm[0] && s <= spec.arm[1]; })) keep.push(idx[t], idx[t + 1], idx[t + 2]);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(src.attributes.position.array), 3));
    geo.setAttribute('normal', src.attributes.normal.clone());
    for (const a of ['uv', 'skinIndex', 'skinWeight']) geo.setAttribute(a, src.attributes[a]);
    geo.setIndex(keep);
    const n = shell.sv.y.length, arm = new Float32Array(n), nx = new Float32Array(n);
    for (let i = 0; i < n; i++) { arm[i] = shell.sv.arm[i] ? shell.sv.s[i] : -1; nx[i] = shell.nx[i * 3]; }
    geo.setAttribute('aArm', new THREE.BufferAttribute(arm, 1)); geo.setAttribute('aNx', new THREE.BufferAttribute(nx, 1));
    const mesh = new THREE.SkinnedMesh(geo, fabric(kind, model.scale)), host = shell.mesh;
    mesh.position.copy(host.position); mesh.quaternion.copy(host.quaternion); mesh.scale.copy(host.scale);
    host.parent.add(mesh); mesh.bind(host.skeleton, host.bindMatrix); mesh.castShadow = true; mesh.frustumCulled = false;
    return { spec, mesh, shell };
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
