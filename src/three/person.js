// One person: a MakeHuman body on a small skeleton, with skin, eyes, hair and the clothes that were cut for that body in Blender.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { NOISE } from './room.js';
import { applyMorphs, morphWeights, readBits, subdivide, takeMorphs, uncovered, unpack } from './mesh.js';
import { Walk } from './walk.js';
import { WARDROBES, cutOf } from '../data/people.js';
import { pieceOf } from '../data/stage.js';

const TYPICAL_BMI = { male: { regular: 23, slim: 20, muscular: 25.5 }, female: { regular: 22, slim: 19.5, muscular: 23.5 } }; // the build each file was made at
const { lerp } = THREE.MathUtils, BASE = import.meta.env?.BASE_URL ?? './';
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder), pictures = new THREE.TextureLoader(), looks = {};

const glb = async (url) => { const list = []; (await loader.loadAsync(BASE + url)).scene.traverse((o) => { if (o.isMesh) list.push(o); }); return list; };
const look = (name) => (looks[name] ??= pictures.loadAsync(`${BASE}looks/${name}.webp`).then((t) => Object.assign(t, { flipY: false, colorSpace: THREE.SRGBColorSpace, anisotropy: 16 }), (e) => { delete looks[name]; throw e; }));

// Anything on the person can burn away. gone: 0 = whole, 1 = not there.
function burning(mat, gone, key, { vertex = '', begin = '', fragment = '', color = '', light = '', pull = '', uniforms } = {}) {
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { gone }, uniforms);
    sh.vertexShader = sh.vertexShader.replace('void main() {', `varying vec3 vBind; ${vertex}\nvoid main() {`).replace('#include <begin_vertex>', `#include <begin_vertex>\nvBind = position; ${begin}`);
    if (pull) sh.vertexShader = sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>\nvec4 closer = projectionMatrix * (mvPosition + vec4(0., 0., ${pull}, 0.)); gl_Position.z = closer.z / closer.w * gl_Position.w;`);
    sh.fragmentShader = sh.fragmentShader.replace('void main() {', `varying vec3 vBind; uniform float gone; ${NOISE} ${fragment}\nvoid main() { float burn = -1.;
      if (gone > 0.) { vec2 q = vec2(atan(vBind.x, vBind.z + .05) * .16, vBind.y); burn = gone * 1.36 - (noise(q * 34.) * .6 + noise(q * 92.) * .22 + fract(vBind.y * .55) * .3); if (burn > 0.) discard; }`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${color}`)
      .replace('#include <opaque_fragment>', light + 'if (gone > 0.) { float h = smoothstep(-.10, 0., burn); outgoingLight = mix(outgoingLight * (1. - .75 * smoothstep(-.24, -.10, burn)), vec3(3.4, 1.05, .18), h * h); }\n#include <opaque_fragment>');
  };
  mat.customProgramCacheKey = () => `person-${key}`;
  return mat;
}
// `pull`: a jacket is compared as if it were a little nearer, and the back of the trousers under it a little further away, so what moves under a jacket cannot come through.
// Cloth: the piece's own picture, with its lining, or its darker inside, where you look into it.
// `under`: 1 for a top with a jacket over it. Its hem at the sides and the back is out of sight then, and is left out.
// All of it is one program for the graphics card, which takes about a second to prepare each.
function cloth(id, map, gone, under, waist) {
  const { slot } = pieceOf(id), shoe = slot === 'shoes', uniforms = { uUnder: under, uWaist: { value: new THREE.Vector2(waist[1], waist[2]) }, uKind: { value: new THREE.Vector3(+(slot === 'outer'), +(slot === 'top'), +(slot === 'bottom')) } };
  const known = 'uniform float uUnder; uniform vec2 uWaist; uniform vec3 uKind;';
  return burning(new THREE.MeshStandardMaterial({ map, roughness: shoe ? 0.55 : 0.92, metalness: 0, side: THREE.DoubleSide, envMapIntensity: shoe ? 1 : 0.8 }), gone, 'cloth', { uniforms, vertex: known, fragment: known,
    pull: '.016 * uKind.x - .05 * uKind.z * uUnder * max(step(position.z, uWaist.y + .02), step(.13, abs(position.x))) * step(uWaist.x - .3, position.y)',
    color: 'if (uKind.y * uUnder > .6 && vBind.y < uWaist.x + .10 && (vBind.z < uWaist.y + .02 || abs(vBind.x) > .15)) discard; if (!gl_FrontFacing) diffuseColor.rgb = uKind.x > .5 ? vec3(.012) : diffuseColor.rgb * .45;' });
}

export class Person {
  // `who`: a line of src/data/people.js; `type`: a body type of the size logic
  static async load(who, type) {
    const [list, skin, eyes, hair, lashes] = await Promise.all([glb(`models/${who.bodies[type]}.glb`), look(who.skin), look('eyes'), look(who.hair), look('eyelashes01')]);
    return new Person(who, type, list, { skin, eyes, hair, lashes });
  }
  constructor(who, type, list, maps) {
    const { sex } = who; Object.assign(this, { who, sex, type, file: WARDROBES[sex][type], garments: {}, cuts: {}, worn: [], morphs: [], gone: { value: 0 }, mixTo: { heavy: 0, thin: 0 }, under: 0, hidden: { value: 0 }, lift: 0, walking: 1, scale: 1 });
    const info = (this.info = list.find((o) => o.name === 'body').userData);
    this.group = new THREE.Group(); this.inner = new THREE.Group(); this.group.add(this.inner);
    this.bones = {}; const bones = info.bones.map((n) => { const b = new THREE.Bone(); b.name = n; return (this.bones[n] = b); });
    info.parents.forEach((p, i) => (p < 0 ? this.inner : bones[p]).add(bones[i])); this.skeleton = new THREE.Skeleton(bones, bones.map(() => new THREE.Matrix4()));
    this.walk = new Walk(sex); this.#build(list, maps);
    const { base } = this.morphs[0]; let top = 0; for (let i = 1; i < base.length; i += 3) top = Math.max(top, base[i]); this.tall = top - info.floor.base;
    this.#shape({ heavy: 0, thin: 0 });
  }
  #mesh(geo, material, { order = 0, shadow = true, name = '' } = {}) {
    const m = new THREE.SkinnedMesh(geo, material); m.bind(this.skeleton, new THREE.Matrix4()); m.frustumCulled = false; m.renderOrder = order; m.castShadow = shadow; m.receiveShadow = true; m.name = name; return m;
  }
  #build(list, maps) {
    const { sex, gone, inner } = this, hair = (soft) => new THREE.MeshStandardMaterial({ map: maps.hair, color: this.who.tint, side: THREE.DoubleSide, roughness: sex === 'male' ? 0.55 : 0.68, envMapIntensity: sex === 'male' ? 1 : 0.55, metalness: 0, ...(soft ? { transparent: true, depthWrite: false, alphaTest: 0.02 } : { alphaTest: 0.6 }) });
    this.cut = { value: new THREE.Vector2(sex === 'male' ? 0 : this.#hairEnd()[0], sex === 'male' ? 0 : this.#hairEnd()[1]) }; // where her hair ends: at the back, in front. Uneven, like real ends.
    const neck = this.info.joints.base[this.info.bones.indexOf('neck')]; this.tuck = { value: this.#tucked() };
    const ends = { uniforms: { uCut: this.cut, uTuck: this.tuck, uNeck: { value: new THREE.Vector2(neck[1], neck[2]) } }, vertex: 'uniform float uTuck; uniform vec2 uNeck;', begin: 'float tuck = uTuck * (1. - smoothstep(uNeck.x - .01, uNeck.x + .10, position.y)); transformed.xz = mix(transformed.xz, vec2(0., uNeck.y) + normalize(transformed.xz - vec2(0., uNeck.y)) * min(length(transformed.xz - vec2(0., uNeck.y)), .062), tuck);', fragment: 'uniform vec2 uCut;', light: sex === 'female' ? 'outgoingLight = mix(outgoingLight, dot(outgoingLight, vec3(.4, .5, .1)) * vec3(1.12, .92, .8), .8);' : '', color: 'diffuseColor.a *= smoothstep(0., .035, vBind.y - mix(uCut.x, uCut.y, smoothstep(-.03, .03, vBind.z)) - .022 * hash(vec2(floor(vBind.x * 900.), 3.)));' };
    for (const o of list) {
      const names = o.morphTargetDictionary; let geo = unpack(o);
      if (o.name === 'body') {
        const id = geo.attributes._vid; this.triangles = Uint16Array.from(geo.index.array, (i) => id.getX(i)); geo.deleteAttribute('_vid');
        geo = subdivide(geo); this.skinIndex = geo.index.array;
        const under = geo.attributes._scalp.array, tone = this.who.roots, tint = new Float32Array(under.length * 3); // skin under and just in front of the hair takes its colour
        for (let i = 0; i < tint.length; i++) tint[i] = lerp(1, tone[i % 3], under[Math.floor(i / 3)] ** 1.6);
        geo.setAttribute('color', new THREE.BufferAttribute(tint, 3)); geo.deleteAttribute('_scalp');
      }
      this.morphs.push(takeMorphs(geo, names));
      if (o.name === 'body') { // plain underwear is painted on the skin, so nobody is ever bare
        const mat = new THREE.MeshPhysicalMaterial({ map: maps.skin, bumpMap: maps.skin, bumpScale: 0.9, vertexColors: true, roughness: 0.58, metalness: 0, sheen: 0.25, sheenRoughness: 0.5, sheenColor: new THREE.Color('#ffb59a') });
        this.skin = this.#mesh(geo, burning(mat, gone, 'skin', { vertex: 'attribute float _base; varying float vWear;', begin: 'vWear = _base;', fragment: 'varying float vWear;', color: 'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.018, .017, .019), smoothstep(-.02, .02, vWear));' })); inner.add(this.skin);
      } else if (o.name === 'eyes') inner.add(this.#mesh(geo, burning(new THREE.MeshStandardMaterial({ map: maps.eyes, roughness: 0.5 }), gone, 'eyes'), { shadow: false }));
      else if (o.name === 'cornea') inner.add(this.#mesh(geo, burning(new THREE.MeshPhysicalMaterial({ color: '#000', transparent: true, blending: THREE.AdditiveBlending, roughness: 0.03, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 0.5, depthWrite: false }), gone, 'cornea'), { order: 1, shadow: false })); // clear, but it catches the light
      else if (o.name === 'hair') inner.add(this.#mesh(geo, burning(hair(false), gone, 'hair', ends), { shadow: sex === 'male' }), this.#mesh(geo, burning(hair(true), gone, 'hair-soft', ends), { order: 2, shadow: false })); // drawn twice: the solid part, then the thin ends over it, so the hairline fades out instead of stopping
      else inner.add(this.#mesh(geo, burning(new THREE.MeshStandardMaterial({ map: maps.lashes, side: THREE.DoubleSide, transparent: true, depthWrite: false, alphaTest: 0.02 }), gone, 'lashes'), { order: 1, shadow: false }));
    }
  }

  // On the shoulders at the back, so the clothes show, and longer in front; inside a hood or a collar when there is one.
  #tucked() { return this.sex === 'female' && (this.has('outer') || this.has('top')?.id === 'hoodie') ? 1 : 0; }
  #hairEnd() { const y = this.info.joints.base[this.info.bones.indexOf('arm.L')][1], top = this.has('top')?.id; return this.has('outer') || top === 'hoodie' ? [y + 0.05, y + 0.03] : [y - 0.03, y - 0.13]; }

  // ----- height and weight -----
  setBody({ height, weight }) { this.scale = height / 100 / this.tall; this.mixTo = morphWeights(weight / (height / 100) ** 2 - TYPICAL_BMI[this.sex][this.type]); }
  #shape(w) {
    this.mix = w; const { joints, floor, bones, parents } = this.info, mix = (b, h, t) => b + (h - b) * w.heavy + (t - b) * w.thin;
    for (const m of this.morphs) applyMorphs(m, w);
    for (const g of this.worn) this.#fitTo(g);
    const at = bones.map((_, i) => new THREE.Vector3(...[0, 1, 2].map((c) => mix(joints.base[i][c], joints.heavy[i][c], joints.thin[i][c])))); this.floor = mix(floor.base, floor.heavy, floor.thin);
    at.forEach((p, i) => { this.skeleton.boneInverses[i].makeTranslation(-p.x, -p.y, -p.z); this.bones[bones[i]].position.copy(p); if (parents[i] >= 0) this.bones[bones[i]].position.sub(at[parents[i]]); });
    this.walk.rest(Object.fromEntries(bones.map((n, i) => [n, at[i]])), this.floor);
  }
  #fitTo(g) { for (const m of g.morphs) applyMorphs(m, { ...this.mix, under: g.slot === 'top' ? this.under * Math.max(0, 1 - this.mix.heavy) : 0 }); }

  // ----- clothes -----
  // Fetches a piece for this body; nothing is shown yet.
  garment(id) {
    return (this.garments[id] ??= Promise.all([this.#cut(cutOf(id)), look(id)]).then(([{ list, morphs, extras, covers }, map]) => {
      const gone = { value: 1 }, mat = cloth(id, map, gone, this.hidden, this.info.joints.base[this.info.bones.indexOf('spine')]);
      return { id, gone, morphs, covers, lift: extras.lift ?? 0, meshes: list.map((o) => this.#mesh(o.geo, mat, { name: o.name })) };
    }).catch((e) => { delete this.garments[id]; throw e; }));
  }
  #cut(cut) {
    return (this.cuts[cut] ??= glb(`garments/${this.file}/${cut}.glb`).then((found) => {
      const morphs = [], list = found.map((o) => { const names = o.morphTargetDictionary, geo = unpack(o); morphs.push(takeMorphs(geo, names)); return { name: o.name, geo }; }), extras = found.find((o) => o.userData.hide).userData;
      return { list, morphs, extras, covers: readBits(extras.hide) };
    }).catch((e) => { delete this.cuts[cut]; throw e; }));
  }
  // `pieces`: slot -> garment. What changes burns away or burns in; `now` skips that.
  wear(pieces, now) {
    for (const g of this.worn) if (pieces[g.slot] !== g) g.to = 1;
    for (const slot in pieces) {
      const g = pieces[slot]; if (!this.worn.includes(g)) { Object.assign(g, { slot, wait: 0.16 }); g.gone.value = 1; this.worn.push(g); this.inner.add(...g.meshes); this.#fitTo(g); }
      g.to = 0;
    }
    if (now) for (const g of this.worn) { g.gone.value = g.to; g.wait = 0; }
    this.#cover();
  }
  #cover() { // skin under whole clothes is not drawn, so it can never show through
    const whole = this.worn.filter((g) => g.to === 0 && g.gone.value === 0), key = whole.map((g) => g.id).join();
    if (key === this.covered) return; this.covered = key;
    this.skin.geometry.setIndex(new THREE.BufferAttribute(uncovered(this.skinIndex, this.triangles, 4, whole.map((g) => g.covers)), 1));
  }
  has(slot) { return this.worn.find((g) => g.slot === slot && g.to === 0); }

  // Returns how fast the floor has to roll, in metres per second.
  step(dt, { walk = 1, spark } = {}) {
    const { mix, mixTo } = this, k = 1 - Math.exp(-dt * 9), near = (a, b) => (Math.abs(a - b) < 0.002 ? b : a + (b - a) * k);
    if (mix.heavy !== mixTo.heavy || mix.thin !== mixTo.thin) this.#shape({ heavy: near(mix.heavy, mixTo.heavy), thin: near(mix.thin, mixTo.thin) });
    const under = this.has('outer') ? 1 : 0; if (under !== this.under) { this.hidden.value = this.under = near(this.under, under); for (const g of this.worn) if (g.slot === 'top') this.#fitTo(g); }
    for (const g of [...this.worn]) {
      if (g.to === 0 && g.wait > 0) { g.wait -= dt; continue; }
      const v = g.gone.value; if (v !== g.to) g.gone.value = v + Math.sign(g.to - v) * Math.min(Math.abs(g.to - v), dt / 0.62);
      if (v > 0.05 && v < 0.95) spark?.(g.slot);
      if (g.to === 1 && g.gone.value === 1) { for (const m of g.meshes) m.removeFromParent(); this.worn.splice(this.worn.indexOf(g), 1); }
      for (const m of g.meshes) m.castShadow = g.gone.value < 0.5;
    }
    this.#cover();
    if (this.sex === 'female') { const [a, b] = this.#hairEnd(), c = this.cut.value; c.x += (a - c.x) * k; c.y += (b - c.y) * k; this.tuck.value += (this.#tucked() - this.tuck.value) * k; }
    this.lift += ((this.has('shoes')?.lift ?? 0) - this.lift) * k; this.walking += (walk - this.walking) * (1 - Math.exp(-dt * 4)); if (Math.abs(this.walking - walk) < 0.001) this.walking = walk;
    const size = this.group.scale.x + (this.scale - this.group.scale.x) * k; this.group.scale.setScalar(size); this.inner.position.y = this.lift - this.floor;
    this.walk.step(this.bones, dt, this.walking, (this.sex === 'female' ? 0.07 : 0) + (this.has('outer') ? 0.03 : this.has('top')?.id === 'hoodie' ? -0.01 : -0.05)); // thick sleeves keep the arms off the body
    return this.walk.speed * this.walking * size;
  }
}
