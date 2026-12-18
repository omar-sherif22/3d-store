// One dressed character: baked skin meshes, skeleton, base layer, garments, poses.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { REF_HEIGHT, lerp, smooth, clamp, radius, toTube } from './tubes.js';
import { makeWarp, garmentShape, shapeGarment } from './body.js';
import { clothMaterials } from './cloth-material.js';
import { SIZES } from './data/sizes.js';

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const V = (...a) => new THREE.Vector3(...a);
const DEG = Math.PI / 180;
const WHITE = new THREE.Color('#fff');
const plainName = (n) => n.replace(/^mixamorig\d*:?/, '');
const PATTERNS = { stripes: 1, trim: 2, sleeves: 3, band: 4, side: 5 };
// where a print sits: [x, height, half width, front or back], on the reference model
const PRINT_SPOTS = { chest: [0.07, 1.31, 0.042, 1], center: [0, 1.225, 0.12, 1], back: [0, 1.33, 0.125, -1], thigh: [0.1, 0.69, 0.05, 1] };
const isLight = (hex) => { const c = new THREE.Color(hex); return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b > 0.22; };
const easeInOut = (t) => { t = clamp(t, 0, 1); return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2; };

async function loadGarments(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  const buf = await res.arrayBuffer(), n = new DataView(buf).getUint32(0, true);
  const info = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))), types = { Float32Array, Uint16Array, Uint8Array };
  for (const p of Object.values(info.pieces)) for (const [k, [T, at, len]] of Object.entries(p.arrays)) p[k] = new types[T](buf, 4 + n + at, len);
  return info;
}

// bone -> [x, y, z] rotation away from the T-pose, in degrees. `side` values are mirrored for the right arm.
const POSES = {
  stand: {
    side: { Shoulder: [0, 0, -8], Arm: [4, -6, -66], ForeArm: [0, -15, -5], Hand: [0, -4, -4], HandThumb1: [0, 24, -8],
      HandIndex1: [0, 0, -14], HandMiddle1: [0, 0, -18], HandRing1: [0, 0, -22], HandPinky1: [0, 0, -24],
      HandIndex2: [0, 0, -16], HandMiddle2: [0, 0, -20], HandRing2: [0, 0, -22], HandPinky2: [0, 0, -22] },
    mid: { Head: [2, 0, 0] },
  },
  reach: { side: { Shoulder: [0, 0, 16], Arm: [0, -8, 62], ForeArm: [0, -6, 6] }, mid: { Head: [-3, 0, 0], Spine1: [-2, 0, 0] } },
  step: { side: { Shoulder: [0, 0, -3], Arm: [8, -26, -58], ForeArm: [0, -34, -6], Hand: [0, -6, -6] }, mid: { Spine: [5, 0, 0], Head: [10, 0, 0] } },
};

export async function loadCharacter(sex) {
  const base = `${import.meta.env.BASE_URL}models/`;
  const [gltf, info] = await Promise.all([loader.loadAsync(`${base}${sex === 'male' ? 'remy' : 'megan'}.glb`), loadGarments(`${base}${sex}-garments.bin`)]);
  return new Character(sex, gltf, info);
}

class Character {
  constructor(sex, gltf, info) {
    Object.assign(this, { sex, info, worn: {}, meshes: [], hood: { t: 0, to: 0 }, tweens: new Set(), time: { value: 0 }, poseMix: { reach: 0, step: 0 }, want: {}, apart: 0 });
    this.group = new THREE.Group();
    this.#bake(gltf);
    this.skin = this.#clothMesh(info.pieces.skin, 'tee', '#fff', this.#uniforms(), 'plain');
    this.skin.mesh.geometry.setAttribute('color', new THREE.BufferAttribute(this.#skinColors(info.pieces.skin.pos), 3));
    this.skin.mesh.material.dispose(); this.skin.mesh.material = Object.assign(this.bodyMaterial.clone(), { map: null, normalMap: null, roughnessMap: null, metalnessMap: null, vertexColors: true });
    this.vest = this.#clothMesh(info.pieces.vest, 'tee', sex === 'male' ? '#ebe9e4' : '#3b4742', this.#uniforms(), 'plain');
    this.shorts = this.#clothMesh(info.pieces.shorts, 'pants', sex === 'male' ? '#3a4450' : '#3b4742', this.#uniforms(), 'plain');
  }

  #uniforms() {
    return { uDress: { value: 1 }, uRoom: this.room ??= { value: 0 }, // how far a top is held out while it slides over a belly
      uAppear: { value: 1 }, uTime: this.time, uArmL: { value: V() }, uArmR: { value: V() }, uHead: { value: V(0, 1.63, 0.02) },
      uFootL: { value: V() }, uFootR: { value: V() }, uSpan: { value: new THREE.Vector2() }, uHem: { value: new THREE.Vector4() }, uCenter: { value: new THREE.Vector4() }, uNeck: { value: new THREE.Vector4() }, uTight: { value: new THREE.Vector2() },
      uShift: { value: V() }, uPattern: { value: new THREE.Vector2() }, uAccent: { value: new THREE.Color() }, uPrint: { value: null }, uPrintBox: { value: new THREE.Vector4(0, 0, 1, 1) }, uPrintLook: { value: V(0, 1, 0) } };
  }

  // Bring every skinned vertex into one clean T-pose space, with bones that have no rest rotation.
  #bake(gltf) {
    const { names } = this.info, root = gltf.scene, src = [], boneOf = {};
    root.updateMatrixWorld(true);
    root.traverse((o) => { if (o.isSkinnedMesh) src.push(o); if (o.isBone) boneOf[plainName(o.name)] = o; });
    let lo = Infinity, hi = -Infinity;
    const world = new Map();
    for (const m of src) {
      m.skeleton.update();
      world.set(m, Array.from({ length: m.geometry.attributes.position.count }, (_, i) => {
        const p = m.getVertexPosition(i, V()).applyMatrix4(m.matrixWorld); lo = Math.min(lo, p.y); hi = Math.max(hi, p.y); return p;
      }));
    }
    const k = REF_HEIGHT / (hi - lo);
    this.bones = names.map((n) => Object.assign(new THREE.Bone(), { name: n }));
    this.restBones = names.map((n) => V().fromArray(this.info.bones[n]));
    this.parent = names.map((n) => { let p = boneOf[n]?.parent; while (p && !names.includes(plainName(p.name))) p = p.parent; return p ? names.indexOf(plainName(p.name)) : -1; });
    this.bones.forEach((b, i) => (this.parent[i] < 0 ? this.group : this.bones[this.parent[i]]).add(b));
    this.skeleton = new THREE.Skeleton(this.bones, this.bones.map(() => new THREE.Matrix4()));

    for (const m of src) {
      if (/^(Tops|Bottoms|Eyelashes|Ch22_Shirt|Ch22_Pants)$/.test(m.name)) continue; // the store's clothes replace these
      const g = m.geometry, n = g.attributes.position.count, { skinWeight, skinIndex } = g.attributes;
      const pos = new Float32Array(n * 3), nrm = new Float32Array(n * 3), si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
      const q = V(), mat = new THREE.Matrix4(), remap = m.skeleton.bones.map((b) => Math.max(0, names.indexOf(plainName(b.name)))), pts = world.get(m);
      for (let i = 0; i < n; i++) {
        pos.set([pts[i].x * k, (pts[i].y - lo) * k, pts[i].z * k], i * 3);
        let best = 0;
        for (let j = 0; j < 4; j++) {
          si[i * 4 + j] = remap[skinIndex.getComponent(i, j)]; sw[i * 4 + j] = skinWeight.getComponent(i, j);
          if (sw[i * 4 + j] > sw[i * 4 + best]) best = j;
        }
        const b = skinIndex.getComponent(i, best);
        mat.multiplyMatrices(m.skeleton.bones[b].matrixWorld, m.skeleton.boneInverses[b]).multiply(m.bindMatrix);
        q.fromBufferAttribute(g.attributes.normal, i).transformDirection(mat).toArray(nrm, i * 3);
      }
      let index = Array.from(g.index.array);
      if (/body/i.test(m.name)) { // drop the scraps that sat under the original clothes: our own skin covers those places
        const hidden = (i) => { const x = Math.abs(pos[i * 3]), y = pos[i * 3 + 1]; return x < 0.325 && y > (this.info.legEnd > 0.2 ? 0.47 : 0.14) && y < (x < 0.075 ? 1.48 : 1.5); }, keep = [];
        this.bodySkin = { pos, uv: g.attributes.uv, map: m.material.map, index: g.index.array };
        for (let t = 0; t < index.length; t += 3) if (!hidden(index[t]) && !hidden(index[t + 1]) && !hidden(index[t + 2])) keep.push(index[t], index[t + 1], index[t + 2]);
        index = keep;
      }
      const geo = new THREE.BufferGeometry(), attr = (name, a, size) => geo.setAttribute(name, new THREE.BufferAttribute(a, size));
      attr('position', pos.slice(), 3); attr('normal', nrm, 3); attr('skinIndex', si, 4); attr('skinWeight', sw, 4);
      geo.setAttribute('uv', g.attributes.uv); geo.setIndex(index);
      const material = m.material.clone();
      material.metalness = 0; material.color.set('#e8e4e2'); material.envMapIntensity = 0.8;
      if (m.material.transparent) Object.assign(material, { transparent: false, alphaTest: 0.35, depthWrite: true, side: THREE.DoubleSide, roughness: 0.9, envMapIntensity: 0.4 });
      if (/body/i.test(m.name)) this.bodyMaterial = material;
      this.meshes.push({ mesh: this.#skinned(geo, material), rest: pos, from: pos.slice(), to: pos.slice() });
    }
  }

  // the generated skin takes its colour from the real skin it meets at the neck, arms and shins
  #skinColors(at) {
    const { pos, uv, map, index } = this.bodySkin, n = 512, g = Object.assign(document.createElement('canvas'), { width: n, height: n }).getContext('2d', { willReadFrequently: true });
    g.drawImage(map.image, 0, 0, n, n);
    const px = g.getImageData(0, 0, n, n).data, frac = (x) => ((x % 1) + 1) % 1;
    const mean = (test) => { // sampled across whole triangles: the corners alone miss most of the texture
      const c = [0, 0, 0]; let k = 0;
      for (let t = 0; t < index.length; t += 3) {
        const v = [index[t], index[t + 1], index[t + 2]];
        if (!v.every((i) => test(Math.abs(pos[i * 3]), pos[i * 3 + 1], pos[i * 3 + 2]))) continue;
        for (const w of [[0.34, 0.33, 0.33], [0.7, 0.15, 0.15], [0.15, 0.7, 0.15], [0.15, 0.15, 0.7]]) {
          const at = (get) => Math.floor(frac(v.reduce((a, i, j) => a + uv[get](i) * w[j], 0)) * n), q = (at('getY') * n + at('getX')) * 4;
          for (let j = 0; j < 3; j++) c[j] += px[q + j] / 255; k++;
        }
      }
      return new THREE.Color().setRGB(...c.map((v) => v / Math.max(1, k)), THREE.SRGBColorSpace);
    };
    const { cu, cv, s0, ds } = this.info.tubes.armL, r = Math.round((0.36 - s0) / ds), turn = (y, z) => ((Math.atan2(y - cu[r], z - cv[r]) / Math.PI) * 4 + 8) % 8;
    const arm = mean((x, y) => x > 0.33 && x < 0.42 && y > 1.2), around = Array.from({ length: 8 }, (_, k) => { const c = mean((x, y, z) => x > 0.33 && x < 0.44 && y > 1.2 && Math.abs(((turn(y, z) - k + 12) % 8) - 4) < 1); return c.r ? c : arm; }); // outer arm is more tanned than the inside
    const neckF = mean((x, y, z) => x < 0.07 && y > 1.475 && y < 1.51 && z > 0.02), neckB = mean((x, y, z) => x < 0.07 && y > 1.475 && y < 1.51 && z < 0), leg = this.info.legEnd > 0.2 ? mean((x, y) => y > 0.38 && y < 0.48) : arm, neck = new THREE.Color();
    const out = new Float32Array(at.length), c = new THREE.Color();
    for (let i = 0; i < at.length; i += 3) {
      const k = turn(at[i + 1], at[i + 2]), j = Math.floor(k) % 8;
      c.copy(around[j]).lerp(around[(j + 1) % 8], k % 1).lerp(arm, smooth(0.3, 0.22, Math.abs(at[i]))).lerp(neck.copy(neckB).lerp(neckF, 0.45 + 0.55 * smooth(-0.02, 0.04, at[i + 2])), smooth(1.4, 1.47, at[i + 1]) * smooth(0.13, 0.07, Math.abs(at[i]))).lerp(leg, smooth(0.8, 0.5, at[i + 1])).toArray(out, i);
    }
    return out;
  }

  #skinned(geo, mat, depth) {
    const mesh = new THREE.SkinnedMesh(geo, mat);
    mesh.bind(this.skeleton, new THREE.Matrix4());
    mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = true;
    if (depth) mesh.customDepthMaterial = depth;
    this.group.add(mesh);
    return mesh;
  }

  #clothMesh(piece, kind, color, uniforms, detail) {
    const g = new THREE.BufferGeometry(), attr = (name, a, size) => g.setAttribute(name, new THREE.BufferAttribute(a, size));
    attr('position', piece.pos.slice(), 3); attr('normal', piece.nrm.slice(), 3);
    attr('aux', piece.aux, 4); attr('tube', piece.tube, 4); attr('skinIndex', piece.skinIndex, 4); g.setAttribute('skinWeight', new THREE.BufferAttribute(piece.skinWeight, 4, true));
    g.setIndex(new THREE.BufferAttribute(piece.index, 1));
    const { mat, depth } = clothMaterials(kind, color, uniforms, detail);
    return { mesh: this.#skinned(g, mat, depth), piece, from: new Float32Array(piece.pos.length), to: new Float32Array(piece.pos.length), started: false };
  }

  // ----- body and fit -----
  setBody(body, animate = true) { this.body = body; this.refit(animate ? 0.7 : 0); for (const w of Object.values(this.worn)) this.#syncHems(w); }

  // Work out where everything should be for this body and these sizes, then glide there.
  refit(seconds = 0.7) {
    this.room.value = this.body.belly;
    const W = (this.warp = makeWarp(this.info, this.sex, this.body)), { worn, info } = this, items = [];
    for (const m of this.meshes) {
      m.from.set(m.mesh.geometry.attributes.position.array);
      for (let i = 0; i < m.rest.length; i += 3) m.to.set(W.warp(m.rest[i], m.rest[i + 1], m.rest[i + 2]), i);
      items.push({ geo: m.mesh.geometry, from: m.from, to: m.to });
    }
    const fitOf = (w) => w && (w.shape = garmentShape(info, w.kind, w.cloth.piece.meta, SIZES[this.sex][w.kind][w.size], W));
    const top = fitOf(worn.top), bottom = fitOf(worn.bottom);
    const put = (c, shape, options) => {
      const geo = c.mesh.geometry, p = geo.attributes.position.array, n = geo.attributes.normal;
      c.from.set(p); shapeGarment(info, c.piece, shape, W, c.to, options);
      if (!c.started) c.from.set(c.to);
      // normals at both ends are computed once, then blended, so the morph stays cheap on every frame
      const n0 = n.array.slice(); p.set(c.to); geo.computeVertexNormals(); const n1 = n.array.slice();
      items.push({ geo, from: c.from, to: c.to, n0: c.started ? n0 : n1, n1 }); c.started = true;
    };
    const under = this.open ? {} : { topHem: top?.hem ?? null, waist: bottom ? info.waistTop : null };
    put(this.skin, null, { skin: true, ...under }); put(this.vest, null, { tuck: info.pieces.shorts.meta.waistTop }); put(this.shorts, null, { topHem: under.topHem });
    if (bottom) put(worn.bottom.cloth, bottom, { tuckAbove: top && !this.open ? top.hem : null });
    if (top) { put(worn.top.cloth, top); if (worn.top.strings) put(worn.top.strings, top); }

    const bonesFrom = (this.bonePos ?? this.restBones).map((b) => b.clone()), bonesTo = this.restBones.map((b) => V(...W.warp(b.x, b.y, b.z)));
    const h0 = this.height ?? this.body.height, h1 = this.body.height;
    const mix = (out, a, b, t) => { for (let i = 0; i < out.length; i++) out[i] = a[i] + (b[i] - a[i]) * t; };
    this.tweens.delete(this.fitTween);
    this.fitTween = this.#tween(seconds, (raw) => {
      const t = easeInOut(raw);
      for (const it of items) {
        const { position, normal } = it.geo.attributes;
        mix(position.array, it.from, it.to, t); position.needsUpdate = true;
        if (it.n1) { mix(normal.array, it.n0, it.n1, t); normal.needsUpdate = true; }
      }
      this.bonePos = bonesFrom.map((a, i) => a.clone().lerp(bonesTo[i], t));
      this.bones.forEach((b, i) => {
        const p = this.bonePos[i]; b.position.copy(p);
        if (this.parent[i] >= 0) b.position.sub(this.bonePos[this.parent[i]]);
        this.skeleton.boneInverses[i].makeTranslation(-p.x, -p.y, -p.z);
      });
      this.height = lerp(h0, h1, t); this.group.scale.setScalar(this.height / 100 / REF_HEIGHT);
      this.#poseHood();
    });
  }

  #tween(seconds, step, done) {
    const tw = { t: 0, seconds, step, done };
    if (seconds <= 0) { step(1); done?.(); } else this.tweens.add(tw);
    return tw;
  }
  #run(seconds, step) { return new Promise((done) => this.#tween(seconds, step, done)); }

  // ----- wearing -----
  #create({ kind, size, color, pattern, accent, print }) {
    const u = this.#uniforms(), piece = this.info.pieces[kind], m = piece.meta, T = this.info.tubes;
    const center = (t, s) => { const i = Math.round((s - t.s0) / t.ds); return [t.cu[i], t.cv[i]]; };
    u.uSpan.value.set(m.hem, kind === 'pants' ? this.info.waistTop : 1.47);
    u.uCenter.value.set(center(T.torso, 1.0)[1], ...center(T.armL, 0.6), 0);
    u.uFootL.value.set(T.legL.cu[8], 0, 0.035); u.uFootR.value.set(T.legR.cu[8], 0, 0.035);
    u.uPattern.value.set(PATTERNS[pattern] ?? 0, 1); u.uAccent.value.set(accent);
    const w = { kind, size, color, pattern, accent, u, cloth: this.#clothMesh(piece, kind, color, u) };
    if (kind === 'hoodie') {
      w.strings = this.#clothMesh(this.info.pieces.strings, 'hoodie', new THREE.Color(color).lerp(WHITE, 0.45), u, 'plain');
      w.hoodShift = { value: V() };
      w.hoodMesh = this.#hoodMesh(this.#hoodColor(w), { ...u, uShift: w.hoodShift });
    }
    this.#print(w, print);
    return w;
  }
  #hoodColor(w) { return w.pattern === 'sleeves' ? w.accent : w.color; }

  // initials or a name, drawn to a small texture and laid on the cloth
  #print(w, print) {
    const look = w.u.uPrintLook.value, key = print ? `${print.place}|${print.text}` : '';
    if (key === (w.printKey ?? '')) return;
    const first = !w.printKey, draw = () => {
      if (!print) return;
      const c = (w.canvas ??= Object.assign(document.createElement('canvas'), { width: 1024, height: 256 })), g = c.getContext('2d');
      const font = (px) => `700 ${px}px "Radio Canada Big Variable", sans-serif`;
      g.fillStyle = '#000'; g.fillRect(0, 0, 1024, 256); g.font = font(230); g.font = font(Math.min(230, (230 * 1000) / g.measureText(print.text).width));
      g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(print.text, 512, 136);
      if (!w.u.uPrint.value) { w.u.uPrint.value = new THREE.CanvasTexture(c); w.u.uPrint.value.anisotropy = 8; }
      w.u.uPrint.value.needsUpdate = true; this.#placePrint(w, print.place); look.z = isLight(w.color) ? 0.012 : 0.86;
    };
    w.printKey = key; w.print = print;
    const from = look.x, swap = print && !first && from > 0;
    if (!swap) draw();
    this.tweens.delete(w.printTween);
    let drawn = !swap;
    w.printTween = this.#tween(this.still ? 0 : 0.35, (t) => {
      if (!drawn && t >= 0.5) { draw(); drawn = true; }
      look.x = swap ? (t < 0.5 ? from * (1 - t * 2) : t * 2 - 1) : lerp(from, print ? 1 : 0, t);
    });
  }
  #placePrint(w, place) {
    let [x, y, half, front] = PRINT_SPOTS[place]; if (w.kind === 'hoodie' && front < 0) y = 1.13; // below the folded hood
    const [px, py] = this.warp.warp(x, y, front * 0.1);
    w.u.uPrintBox.value.set(px, py, half, half / 4); w.u.uPrintLook.value.y = front;
  }

  #syncHems({ kind, size, shape, cloth, u, print }) { // stitching, ribbing, pull lines and the print follow the chosen size
    if (print) this.#placePrint({ u, kind }, print.place);
    u.uTight.value.set(...shape.tight);
    if (kind === 'pants') return u.uHem.value.set(shape.hem, this.info.waistTop, this.info.crotch, 0);
    const { sleeve, neck } = cloth.piece.meta, t = this.info.tubes.armL, s = shape.armAnchor + (sleeve - shape.armAnchor) * shape.armStretch;
    const i = clamp(Math.round((s - t.s0) / t.ds), 0, t.n - 1);
    u.uHem.value.set(shape.hem, this.warp.warp(s, t.cu[i], t.cv[i])[0], Math.tan(neck[2]), Math.cos(neck[2]));
    const drop = (SIZES[this.sex][kind][size].shoulder - this.body.shoulder) / 2 * this.warp.ref * 1.4; // armhole seam: slides down the arm when the size is wide
    u.uCenter.value.w = this.warp.warp(this.info.shoulder + 0.035, 1.385, this.info.tubes.armL.cv[0])[0] + clamp(drop, -0.03, 0.07);
    u.uNeck.value.set(neck[0], neck[1], neck[3], neck[4]);
  }

  #dispose(w) {
    for (const c of [w.cloth, w.strings, w.hoodMesh]) if (c) { this.group.remove(c.mesh); c.mesh.geometry.dispose(); c.mesh.material.dispose(); c.mesh.customDepthMaterial.dispose(); }
    w.u.uPrint.value?.dispose();
  }

  // Put a piece on, swap it, take it off (null), or just re-fit, re-colour and print on the one already worn.
  // `quick` dissolves from one piece to the next instead of dressing. Several fast clicks end at the last one.
  wear(slot, item, quick = false) {
    this.want[slot] = item;
    const job = async () => {
      const item = this.want[slot], now = this.worn[slot];
      if (!now && !item) return;
      if (now && now.kind === item?.kind) {
        this.#recolor(now, item); this.#print(now, item.print);
        if (now.size !== item.size) { now.size = item.size; this.refit(0.8); this.#syncHems(now); }
        return;
      }
      if (slot === 'top') this.hood.t = this.hood.to = 0;
      if (now && (!quick || !item)) {
        await (quick ? this.#run(this.still ? 0 : 0.5, (t) => { now.u.uAppear.value = 1 - t; }) : this.#move(now, slot, false, 1.15));
        delete this.worn[slot]; this.#dispose(now);
        this.refit(0.25);
      }
      if (!item) return;
      const w = (this.worn[slot] = this.#create(item));
      w.u.uAppear.value = 0; if (!quick) w.u.uDress.value = 0;
      this.refit(quick ? 0 : 0.3); this.#syncHems(w);
      if (!quick) return this.#move(w, slot, true, 4);
      await this.#run(this.still ? 0 : 0.6, (t) => { w.u.uAppear.value = smooth(0, 0.65, t); if (now) now.u.uAppear.value = 1 - smooth(0.45, 1, t); });
      if (now) this.#dispose(now);
    };
    return (this.queue = (this.queue ?? Promise.resolve()).then(job));
  }

  // Exploded view: the pieces slide off to either side of the model, whichever way the camera looks.
  setApart(on, seconds = this.still ? 0 : 1.5) {
    const from = this.apart, to = Number(on), open = to > 0;
    if (Boolean(this.open) !== open) { this.open = open; if (this.body) this.refit(seconds && 0.7); } // nothing is tucked in while the pieces are apart
    this.tweens.delete(this.apartTween);
    this.apartTween = this.#tween(seconds, (t) => { this.apart = lerp(from, to, easeInOut(t)); });
  }
  view(camera) {
    const a = this.apart, { top, bottom } = this.worn, right = V().setFromMatrixColumn(camera.matrixWorld, 0).setY(0).normalize();
    const put = (shift, x, y) => shift?.value.copy(right).multiplyScalar(x * a).setY(y * a);
    put(top?.u.uShift, -0.78, 0.02); put(top?.hoodShift, -0.78, 0.02 + 0.17 * smooth(0.5, 1, a)); put(bottom?.u.uShift, 0.74, 0.16);
    const on = (w) => w && w.u.uDress.value >= 1 && w.u.uAppear.value >= 1 && a < 0.02;
    this.vest.mesh.visible = !on(top); this.shorts.mesh.visible = !on(bottom); // never two layers fighting for the same place
  }

  #move(w, slot, on, seconds) {
    const pose = slot === 'top' ? 'reach' : 'step';
    return this.#run(this.still ? 0 : seconds, (raw) => {
      const t = on ? raw : 1 - raw;
      // arms first, then the cloth, then the arms come down again
      this.poseMix[pose] = easeInOut(t / 0.2) * (1 - easeInOut((t - 0.8) / 0.2));
      w.u.uDress.value = t >= 1 ? 1 : clamp((t - 0.2) / 0.64, 0, 0.9999);
      w.u.uAppear.value = smooth(0.17, 0.3, t);
    });
  }

  #recolor(w, { color, pattern, accent }) {
    if (w.color === color && w.pattern === pattern && w.accent === accent) return;
    const parts = [[w.cloth, color], [w.hoodMesh, pattern === 'sleeves' ? accent : color]].filter(([p]) => p).map(([p, c]) => [p.mesh.material, p.mesh.material.color.clone(), new THREE.Color(c)]);
    const mix = w.u.uPattern.value, was = w.pattern, accentFrom = w.u.uAccent.value.clone(), accentTo = new THREE.Color(accent), look = w.u.uPrintLook.value, inkFrom = look.z, inkTo = isLight(color) ? 0.012 : 0.86;
    Object.assign(w, { color, pattern, accent });
    this.#tween(this.still ? 0 : 0.6, (t) => {
      const e = easeInOut(t); let c;
      for (const [m, a, b] of parts) { c = a.clone().lerp(b, e); m.color.copy(c); m.sheenColor.copy(c).lerp(WHITE, 0.4); }
      w.strings?.mesh.material.color.copy(parts[0][0].color).lerp(WHITE, 0.45);
      look.z = lerp(inkFrom, inkTo, e);
      if (was === pattern) w.u.uAccent.value.copy(accentFrom).lerp(accentTo, e);
      else { if (t >= 0.5) { w.u.uAccent.value.copy(accentTo); mix.x = PATTERNS[pattern] ?? 0; } mix.y = Math.abs(1 - 2 * t); }
    });
  }

  // ----- hood: a fan of arches hinged at the front of the neck, so it swings over the head -----
  #hoodMesh(color, u) {
    const { meta, index } = this.info.pieces.hood, n = meta.nu * meta.nv, { names } = this.info;
    const skinIndex = new Uint16Array(n * 4), skinWeight = new Uint16Array(n * 4);
    for (let i = 0; i < n; i++) {
      const k = Math.round(32767 * smooth(0, 0.35, Math.floor(i / meta.nu) / (meta.nv - 1)));
      skinIndex.set([names.indexOf('Spine2'), names.indexOf('Neck'), 0, 0], i * 4); skinWeight.set([65535 - k, k, 0, 0], i * 4);
    }
    return this.#clothMesh({ pos: new Float32Array(n * 3), nrm: new Float32Array(n * 3), aux: new Float32Array(n * 4), tube: new Float32Array(n * 4), index, skinIndex, skinWeight }, 'hoodie', color, u, 'plain');
  }
  setHood(up) {
    const from = this.hood.t, to = up ? 1 : 0;
    if (this.hood.to === to) return;
    this.hood.to = to; this.tweens.delete(this.hoodTween);
    this.hoodTween = this.#tween(this.still ? 0 : 2.4, (t) => { this.hood.t = lerp(from, to, t); this.#poseHood(); });
  }
  #poseHood() {
    const mesh = this.worn.top?.hoodMesh?.mesh;
    if (!mesh) return;
    const { meta, rows } = this.info.pieces.hood, { C, nu, nv, headR, ring } = meta, T = this.info.tubes.torso, gap = Math.max(0.006, this.worn.top.shape.gap.chest);
    const p = mesh.geometry.attributes.position.array;
    const reach = (deg) => { const f = clamp(deg / 5, 0, 71.99), i = f | 0; return lerp(headR[i], headR[i + 1], f - i); };
    for (let i = 0; i < nv; i++) {
      const r = rows[i], u = easeInOut(this.hood.t * 1.35 - 0.35 * r.v), deg = lerp(r.ddeg, r.deg, u), w = lerp(r.dw, r.w, u);
      let R = lerp(r.dr, r.r, u) + 0.02 * Math.sin(Math.PI * u) * r.v;
      if (deg < 165 && i > 1) R = Math.max(R, reach(deg) + 0.02); // never cut through the head on the way
      const sy = Math.sin(deg * DEG), cz = Math.cos(deg * DEG);
      for (let j = 0; j < nu; j++) {
        const a = (j / (nu - 1)) * Math.PI, co = Math.cos(a), si = Math.max(0, Math.sin(a)), kr = si ** 0.8, seam = ring[j];
        const pull = Math.max((1 - si) ** 2, 1 - smooth(0, 0.22, r.v)); // stay sewn to the neckline
        let x = Math.sign(co) * Math.abs(co) ** 0.8 * w, y = C.y + sy * R * kr, z = C.z + cz * R * kr;
        const fold = lerp(0.005, 0.0016, u) * Math.sin(a * 7 + r.v * 9) * si * smooth(0.05, 0.25, r.v); y += fold; z -= fold;
        if (i > 0 && z < 0 && y < 1.46) { // lie on the back, not inside it
          const [th, , d] = toTube(T, x, y, z), min = radius(T, th, y) + gap * 0.7 + 0.015 + 0.012 * smooth(0, 0.4, r.v), c = T.cv[Math.round((y - T.s0) / T.ds)];
          if (d < min) z = Math.min(z, c - Math.sqrt(Math.max(0, min * min - x * x))); // straight back, so the inner layer stays hidden behind the outer one
        }
        p.set(this.warp.warp(lerp(x, seam[0], pull), lerp(y, seam[1], pull), lerp(z, seam[2], pull)), (i * nu + j) * 3);
      }
    }
    mesh.geometry.attributes.position.needsUpdate = true; mesh.geometry.computeVertexNormals();
  }

  // ----- every frame -----
  update(dt) {
    this.time.value += dt;
    for (const tw of [...this.tweens]) { tw.t = Math.min(1, tw.t + dt / tw.seconds); tw.step(tw.t); if (tw.t >= 1) { this.tweens.delete(tw); tw.done?.(); } }
    const T = this.time.value, breathe = this.still ? 0 : Math.sin(T * 1.5), sway = this.still ? 0 : Math.sin(T * 0.55);
    const idle = { Spine1: [breathe * 0.5, 0, sway * 0.35], Spine2: [-breathe * 0.4, sway * 0.6, 0], Neck: [0, sway * 0.8, 0], Head: [breathe * 0.3, sway * 1.6, -sway * 0.5], Arm: [0, 0, breathe * 0.5] };
    // wide hips or a wide hem push the hands outward
    const hem = this.worn.top?.shape, half = this.warp.warp(radius(this.info.tubes.torso, Math.PI / 2, 0.9), 0.9, 0)[0] + Math.max(0, hem?.gap.hips ?? 0) * 1.5;
    const spread = clamp((half - this.info.shoulder - 0.045) * 115, 1.5, 15);
    this.spread = this.still || this.spread === undefined ? spread : lerp(this.spread, spread, 1 - Math.exp(-dt * 4)); idle.Arm[2] += this.spread;
    const q = new THREE.Quaternion(), e = new THREE.Euler();
    this.bones.forEach((b, i) => {
      const n = this.info.names[i], side = n.startsWith('Left') ? 1 : n.startsWith('Right') ? -1 : 0, key = side ? n.slice(side > 0 ? 4 : 5) : n, m = side || 1;
      const rot = ([x, y, z]) => q.setFromEuler(e.set(x * DEG, y * DEG * m, z * DEG * m, 'ZYX')), pose = (p) => rot(POSES[p][side ? 'side' : 'mid'][key] ?? [0, 0, 0]);
      b.quaternion.copy(pose('stand'));
      for (const p in this.poseMix) if (this.poseMix[p] > 0) b.quaternion.slerp(pose(p), this.poseMix[p]);
      if (idle[key]) b.quaternion.multiply(rot(idle[key]));
    });
    const u = this.worn.top?.u;
    if (!u || u.uDress.value >= 1) return;
    this.group.updateMatrixWorld(true);
    const at = (n) => this.group.worldToLocal(V().setFromMatrixPosition(this.bones[this.info.names.indexOf(n)].matrixWorld));
    u.uArmL.value.copy(at('LeftHand').sub(at('LeftArm')).normalize()); u.uArmR.value.copy(at('RightHand').sub(at('RightArm')).normalize());
    u.uHead.value.copy(at('Head')).add(V(0, 0.09, 0.025));
  }
}
