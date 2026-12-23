// The 3D stage: one of six MakeHuman bodies (men and women: normal, slim, muscle) in a soft studio light, wearing the shop's clothes.
// Pages mount it where they need it and steer it: film() on the home page, drag to rotate on a product.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { accentOf, cutOf, productOf } from './data/catalog.js';
import { LOOKS } from './data/looks.js';
import { applyMorphs, morphWeights, readBits, subdivide, takeMorphs, uncovered, unpack } from './mesh.js';

// sex and body type (as stored, and as the size logic knows them) -> file in public/models, and the folder of its clothes in public/garments
export const MODEL_FILES = { male: { regular: 'male-normal', slim: 'male-slim', muscular: 'male-muscle' }, female: { regular: 'female-normal', slim: 'female-slim', muscular: 'female-muscle' } };
const TYPICAL_BMI = { male: { regular: 23, slim: 20, muscular: 25.5 }, female: { regular: 22, slim: 19.5, muscular: 23.5 } }; // the build each file was made at
const HAIR_END = 1.17, HAIR_IN_HOOD = 1.385; // metres on her body: past the shoulders, or inside the hood
const FACES = { male: { hair: 'short01', lashes: 'eyelashes01' }, female: { hair: 'long01', lashes: 'eyelashes01' } }; // pictures in public/looks
const HAIR = { male: '#ffe9dc', female: '#6b5d58' }, ROOTS = { male: [0.02, 0.025, 0.035], female: [0.028, 0.022, 0.022] }; // tints over the hair pictures; the scalp under them
const VIEWS = { front: 0, left: 90, back: 180, right: -90 }; // degrees around the model; left is the model's own left
const { clamp, smoothstep, lerp, degToRad: rad, euclideanModulo } = THREE.MathUtils;
const LEVEL = Math.PI / 2, BASE = import.meta.env?.BASE_URL ?? './';
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder), pictures = new THREE.TextureLoader();

// ----- cloth -----
// One colour, plus a second where the pattern or the picture says. Patterns are worked out per pixel from numbers stored with the garment
// (vFab: across the armhole, height, along the sleeve, off the side seam), so their edges are straight however coarse the mesh is.
const PATTERNS = { stripes: 1, sleeves: 2, band: 3, trim: 4, side: 5 };
function fabric(look) {
  const u = { uBase: { value: new THREE.Color() }, uAccent: { value: new THREE.Color() }, uPat: { value: 0 }, uDye: { value: null }, uCuff: { value: 9 }, uRib: { value: -9 }, uHem: { value: -9 }, uTop: { value: 9 }, uTrim: { value: 9 }, uSide: { value: look.line ?? 0.017 }, uFold: { value: look.normal || look.smooth ? 0 : 1 } };
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.88, metalness: 0, side: THREE.DoubleSide, envMapIntensity: 0.8 });
  mat.defines = { ...mat.defines, ...(look.dye && { DYED: 1 }), USE_UV: 1 };
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader.replace('void main() {', 'attribute vec4 _fab; attribute vec2 _way; varying vec4 vFab; varying vec2 vWay; varying vec3 vAt;\nvoid main() {')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFab = _fab * 2.0; vWay = _way; vAt = position;');
    sh.fragmentShader = sh.fragmentShader.replace('void main() {', `uniform vec3 uBase; uniform vec3 uAccent; uniform int uPat; uniform sampler2D uDye; uniform float uCuff; uniform float uRib; uniform float uHem; uniform float uTop; uniform float uTrim; uniform float uSide; uniform float uFold;
      varying vec4 vFab; varying vec2 vWay; varying vec3 vAt;
      float edge(float at, float v) { float w = max(fwidth(v), 1e-5); return clamp((v - at) / w + 0.5, 0.0, 1.0); } // a step, softened by one pixel
      float stripes(float v) { float h = v / 0.045; return clamp((abs(fract(h) - 0.5) - 0.25) / max(fwidth(h), 1e-4) + 0.5, 0.0, 1.0); }
      float within(float a, float b, float v) { return edge(a, v) * (1.0 - edge(b, v)); }
      // soft folds: a few slanted waves that bend each other, strongest at the elbows and just above the hem
      float folds(vec3 p) {
        float arm = smoothstep(-0.01, 0.05, vFab.x), slant = p.y * 26.0 + p.x * 11.0 + sin(p.x * 17.0 + p.z * 9.0) * 1.6 + sin(p.y * 13.0 - p.z * 15.0) * 1.3;
        float where = mix(smoothstep(0.34, 0.0, vFab.y - uHem), smoothstep(0.17, 0.0, abs(vFab.z - 0.27)) + 0.25, arm);
        return (sin(slant) * 0.6 + sin(slant * 1.9 + p.z * 21.0) * 0.25) * where;
      }
      void main() {
        float ribs = max(edge(uCuff, vFab.z), 1.0 - edge(uRib, vFab.y)), turn = atan(vWay.y, vWay.x), count = vFab.z > uCuff ? 44.0 : 130.0;
        ribs *= 1.0 - smoothstep(0.35, 1.2, fwidth(vWay.x) * count + fwidth(vWay.y) * count);`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float on = 0.0, arm = edge(0.0, vFab.x);
        if (uPat == 1) on = mix(stripes(vFab.y), stripes(vFab.z), arm);
        else if (uPat == 2) on = arm;
        else if (uPat == 3) on = max(within(uTop - 0.29, uTop - 0.17, vFab.y) * (1.0 - arm), within(0.06, 0.18, vFab.z) * arm);
        else if (uPat == 4) on = max(edge(uTrim, vFab.z), 1.0 - edge(0.02, vFab.w));
        else if (uPat == 5) on = within(-uSide, uSide, vFab.w) * step(fwidth(vFab.w), 8.0 * (length(dFdx(vAt)) + length(dFdy(vAt)))); // the second half: not where the numbers jump, on the inside of the leg
        vec3 cloth = uBase;
        #ifdef DYED
          vec4 dye = texture2D(uDye, vUv);
          // where dyed cloth meets the picture's own colours a sample is a mix of the two codes: take it apart, or a red rim shows
          float dyed = clamp(dye.a * 2.0 - 1.0, 0.0, 1.0), pure = smoothstep(0.9, 1.0, dyed);
          cloth = mix(uBase, uAccent, max(on, dye.g * pure)) * mix(1.0, dye.r * 2.0, pure);
          cloth = mix(pow(max(dye.rgb - vec3(0.5 * dyed, 0.0, 0.0), 0.0) / max(1.0 - dyed, 0.2), vec3(2.2)), cloth, dyed);
        #else
          cloth = mix(uBase, uAccent, on);
        #endif
        diffuseColor.rgb *= cloth * (1.0 - ribs * (0.16 - 0.16 * cos(turn * count)));`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        if (uFold > 0.0) { // bend the light by the slope of the folds
          float h = folds(vAt) * 0.008 * uFold * smoothstep(0.1, 0.4, abs(dot(normal, normalize(vViewPosition)))); // none where the cloth turns away: the slope is noise there
          vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1);
          normal = normalize(abs(det) * normal - sign(det) * (dFdx(h) * r1 + dFdy(h) * r2));
        }`);
  };
  mat.customProgramCacheKey = () => `cloth${look.dye ? '-dyed' : ''}`;
  mat.userData.u = u;
  return mat;
}

export class Viewer {
  constructor() {
    this.bodies = {}; this.garments = {}; this.looks = {}; this.ready = {}; this.job = 0; this.tall = 1.75; this.wide = 1; this.angle = 0; this.slow = 0; this.shift = { x: 0, y: 0 }; this.snug = 1; this.hoodUp = false;
    this.still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const r = (this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })), canvas = r.domElement; // see-through: the page colour shows behind the model
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap;
    r.toneMapping = THREE.NeutralToneMapping;
    r.setPixelRatio((this.ratio = Math.min(devicePixelRatio, 2)));

    const s = (this.scene = new THREE.Scene());
    const room = new RoomEnvironment(), pmrem = new THREE.PMREMGenerator(r); // a soft room all round, so skin and cloth get shape on the shaded side too
    s.environment = pmrem.fromScene(room, 0.04).texture; s.environmentIntensity = 0.42; pmrem.dispose(); room.dispose();
    this.sky = new THREE.HemisphereLight('#f4f1ec', '#8a7e70', 0.25);
    const key = (this.key = new THREE.DirectionalLight('#fff6ec', 2.3));
    key.target.position.set(0, 0.9, 0); key.castShadow = true; key.shadow.mapSize.set(4096, 4096);
    Object.assign(key.shadow.camera, { left: -1.2, right: 1.2, top: 2.2, bottom: -0.4, near: 0.5, far: 9 });
    Object.assign(key.shadow, { bias: -0.0005, normalBias: 0.04, radius: 4 });
    this.fill = new THREE.DirectionalLight('#eef2ff', 0.45);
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
  // Show this body in this outfit. The last request wins, and nothing changes on the stage until every file it needs is there.
  // Resolves null when a newer request took over.
  async show(body, outfit) {
    const job = ++this.job, file = MODEL_FILES[body.sex][body.type], h = body.height / 100;
    const { items, files: [model, ...got] } = await this.prepare(body, outfit);
    if (job !== this.job) return null;
    this.#dress(model, items, got);
    this.body = body; this.#shape(model, body.weight);
    if (this.model !== model) { if (this.model) this.scene.remove(this.model.group); this.model = model; this.scene.add(model.group); }
    const grown = this.tall !== h || this.wide !== model.width * h * 1.06;
    model.group.scale.setScalar(h); this.tall = h; this.wide = model.width * h * 1.06; this.ready[file] = true;
    if (grown && !this.zoomed && this.controls.enabled) this.#frame(this.angle);
    return model;
  }

  // Fetch everything an outfit needs, without showing it.
  async prepare({ sex, type }, outfit) {
    const file = MODEL_FILES[sex][type], items = Object.entries(outfit ?? {}).filter(([, item]) => item).map(([slot, item]) => ({ slot, item, product: productOf(item.id) }));
    return { items, files: await Promise.all([this.bodies[file] ??= this.#load(file, sex).catch((e) => { delete this.bodies[file]; throw e; }),
      ...items.map(({ item, product }) => Promise.all([this.#garment(file, sex, cutOf(product)), product.looks?.[item.color] && this.look(product.looks[item.color])]))]) };
  }
  #shape(model, weight) {
    const { sex, type, height } = this.body, w = morphWeights(weight / (height / 100) ** 2 - TYPICAL_BMI[sex][type]);
    for (const m of [...model.morphs, ...Object.values(model.worn).flatMap((g) => g.morphs)]) if (m.at?.heavy !== w.heavy || m.at.thin !== w.thin) { applyMorphs(m, w); m.at = w; }
  }
  // The home page film: another weight for the person on the stage, for now only.
  weigh(kilo) { if (this.model && this.body.sex === this.model.sex) this.#shape(this.model, kilo); }
  // The model turns in from the side the first time it is seen.
  entrance() { if (this.pose && !this.still) this.pose = { ...this.pose, theta: this.pose.theta - 230, dist: this.pose.dist * 1.5 }; }

  async #glb(url) { const list = []; (await loader.loadAsync(BASE + url)).scene.traverse((o) => { if (o.isMesh) list.push(o); }); return list; }
  // A picture from public/looks, loaded once. Dye and normal pictures hold numbers, not colours.
  look(name, plain = false) {
    return (this.looks[name] ??= pictures.loadAsync(`${BASE}looks/${name}.webp`).then((t) => Object.assign(t, { flipY: false, colorSpace: plain ? THREE.NoColorSpace : THREE.SRGBColorSpace, anisotropy: 16 }), (e) => { delete this.looks[name]; throw e; }));
  }

  async #load(file, sex) {
    const face = FACES[sex], [list, skin, eyes, hair, lashes] = await Promise.all([this.#glb(`models/${file}.glb`), ...[`skin-${sex}`, 'eyes', face.hair, face.lashes].map((n) => this.look(n))]);
    const inner = new THREE.Group(), group = new THREE.Group(), model = { file, sex, group, inner, morphs: [], worn: {} };
    const card = (map, soft) => new THREE.MeshStandardMaterial({ map, side: THREE.DoubleSide, roughness: 0.62, metalness: 0, ...(soft ? { transparent: true, depthWrite: false, alphaTest: 0.02 } : { alphaTest: 0.8 }) });
    const add = (geo, material, order = 0) => { const mesh = new THREE.Mesh(geo, material); mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.renderOrder = order; inner.add(mesh); return mesh; };
    for (const o of list) {
      const names = o.morphTargetDictionary; let geo = unpack(o);
      if (o.name === 'body') {
        const id = geo.attributes._vid; model.triangles = Uint16Array.from(geo.index.array, (i) => id.getX(i)); geo.deleteAttribute('_vid');
        geo = subdivide(geo); model.skinIndex = geo.index.array;
        const under = geo.attributes._scalp.array, tone = ROOTS[sex], tint = new Float32Array(under.length * 3); // skin under and just in front of the hair takes its colour
        for (let i = 0; i < tint.length; i++) { const k = under[Math.floor(i / 3)]; tint[i] = lerp(1, tone[i % 3], k ** 1.6); }
        geo.setAttribute('color', new THREE.BufferAttribute(tint, 3)); geo.deleteAttribute('_scalp');
      }
      model.morphs.push(takeMorphs(geo, names));
      if (o.name === 'body') model.skin = add(geo, new THREE.MeshPhysicalMaterial({ map: skin, bumpMap: skin, bumpScale: 0.9, vertexColors: true, roughness: 0.58, metalness: 0, sheen: 0.25, sheenRoughness: 0.5, sheenColor: new THREE.Color('#ffb59a') }));
      else if (o.name === 'eyes') add(geo, new THREE.MeshStandardMaterial({ map: eyes, roughness: 0.5 })).castShadow = false;
      else if (o.name === 'cornea') add(geo, new THREE.MeshPhysicalMaterial({ color: '#000', transparent: true, blending: THREE.AdditiveBlending, roughness: 0.03, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 0.5, depthWrite: false }), 1).castShadow = false; // clear, but it catches the light
      else if (/^(hair|short|pony|long|bob|braid)/.test(o.name)) { // drawn twice: the solid part, then the thin ends over it, so the hairline fades out instead of stopping
        const solid = card(hair), soft = card(hair, true), cut = { value: 0 }; // cut: the height her hair ends at, uneven like real ends
        for (const m of [solid, soft]) { m.color.set(HAIR[sex]); if (sex === 'female') m.onBeforeCompile = (s) => {
          s.uniforms.uCut = cut; s.vertexShader = s.vertexShader.replace('void main() {', 'varying vec3 vAt; void main() { vAt = position;');
          s.fragmentShader = s.fragmentShader.replace('void main() {', 'varying vec3 vAt; uniform float uCut; void main() {').replace('#include <map_fragment>', '#include <map_fragment>\n float strand = fract(sin(floor(vAt.x * 900.) * 12.9898) * 43758.5453); diffuseColor.a *= smoothstep(uCut, uCut + .035, vAt.y - strand * .022 - abs(vAt.x) * .12);');
        }; }
        model.hair = { morph: model.morphs.at(-1), tucked: false, cut }; add(geo, solid).castShadow = sex === 'male'; const ends = add(geo, soft, 2); ends.castShadow = false;
      } else add(geo, card(lashes, true), 1).castShadow = false;
    }
    group.add(inner);
    const box = new THREE.Box3().setFromBufferAttribute(new THREE.BufferAttribute(model.morphs[0].base, 3)), size = box.getSize(new THREE.Vector3()), k = 1 / size.y;
    inner.scale.setScalar(k); inner.position.set(0, -box.min.y * k, -((box.min.z + box.max.z) / 2) * k); // 1 m tall, feet on the floor, centred
    model.width = size.x * k;
    return model;
  }

  // One garment of one body, from its own file, fetched the first time somebody picks it.
  #garment(file, sex, cut) {
    const key = `${file}/${cut}`, look = LOOKS[cut], name = (n) => n.replace('*', sex);
    return (this.garments[key] ??= Promise.all([this.#glb(`garments/${key}.glb`), look.dye && this.look(name(look.dye), true), look.normal && this.look(name(look.normal), true)]).then(([list, dye, normalMap]) => {
      const mat = look.shoe ? new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0, side: THREE.DoubleSide }) : fabric(look), extras = list[0].userData, u = mat.userData.u;
      if (normalMap) { mat.normalMap = normalMap; mat.normalScale.setScalar(look.depth ?? 1); }
      if (u) { u.uDye.value = dye ?? null; if (extras.cuff !== undefined) { u.uCuff.value = extras.cuff; u.uRib.value = extras.rib; } else if (extras.end !== undefined) u.uTrim.value = extras.end - 0.02; u.uHem.value = extras.hem ?? 0; u.uTop.value = extras.top ?? 9; }
      const morphs = [], meshes = list.map((o) => { const names = o.morphTargetDictionary, geo = unpack(o); morphs.push(takeMorphs(geo, names)); const mesh = new THREE.Mesh(geo, mat); mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.name = o.name; return mesh; });
      return { cut, tuck: extras.tuck, meshes, morphs, mat, covers: readBits(extras.hide) };
    }).catch((e) => { delete this.garments[key]; throw e; }));
  }
  #dress(model, items, got) {
    let changed = false;
    const off = (slot) => { for (const m of model.worn[slot]?.meshes ?? []) m.removeFromParent(); delete model.worn[slot]; changed = true; };
    for (const slot of Object.keys(model.worn)) if (!items.some((i) => i.slot === slot)) off(slot);
    items.forEach(({ slot, item, product }, i) => {
      const [g, picture] = got[i], { mat } = g;
      if (model.worn[slot] !== g) { off(slot); model.inner.add(...g.meshes); model.worn[slot] = g; }
      if (picture) { if (mat.map !== picture) { mat.map = picture; mat.needsUpdate = true; } return; }
      const u = mat.userData.u; u.uBase.value.set(item.color); u.uAccent.value.set(product.accents?.[item.color] ?? accentOf(item.color)); u.uPat.value = PATTERNS[product.pattern] ?? 0;
    });
    this.#hood(model);
    if (changed) model.skin.geometry.setIndex(new THREE.BufferAttribute(uncovered(model.skinIndex, model.triangles, 4, Object.values(model.worn).map((g) => g.covers)), 1));
  }

  // The hood: on the back, or up over the head. Hair behind the ears would stick through a raised hood, so it is tucked in.
  setHood(up) { this.hoodUp = up; if (this.model) this.#hood(this.model); }
  #hood(model) {
    const g = model.worn.top, up = this.hoodUp && g?.tuck !== undefined;
    for (const m of g?.meshes ?? []) if (m.name === 'hood' || m.name === 'hood-up') m.visible = (m.name === 'hood') !== up;
    const h = model.hair; if (!h) return; h.cut.value = g?.tuck === undefined ? HAIR_END : HAIR_IN_HOOD; if (h.tucked === up) return; h.tucked = up;
    const { geo, index, base } = h.morph, out = (v) => base[v * 3 + 2] < -g.tuck || Math.abs(base[v * 3]) > 0.068, a = index.array;
    if (!up) { geo.setIndex(index); return; }
    const keep = []; for (let t = 0; t < a.length; t += 3) if (!out(a[t]) && !out(a[t + 1]) && !out(a[t + 2])) keep.push(a[t], a[t + 1], a[t + 2]);
    geo.setIndex(keep);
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
    this.scene.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } }); this.scene.environment.dispose();
    for (const p of Object.values(this.looks)) p.then((t) => t.dispose(), () => {});
    this.renderer.dispose(); this.renderer.domElement.remove();
  }
}
