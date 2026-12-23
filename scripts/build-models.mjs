// Step 4 of the models: packs the raw meshes from Blender (see scripts/blender) and MakeHuman's CC0 pictures of eyes and hair into what the site loads.
//   npm run models            everything
//   npm run models -- looks   the pictures only          npm run models -- meshes [male-normal ...]   the meshes only
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { Document, Logger, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { meshopt, quantize } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';

const RAW = path.join(homedir(), 'Downloads/glb-models/v4/raw');
const PACK = path.join(process.env.APPDATA, 'Blender Foundation/Blender/4.2/extensions/.user/user_default/mpfb/data');
const OUT = 'public', what = process.argv[2] ?? 'all', bodies = process.argv.slice(3);

// ----- meshes -----
await MeshoptEncoder.ready; await MeshoptDecoder.ready;
const quiet = new Logger(Logger.Verbosity.ERROR);
const io = new NodeIO().setLogger(quiet).registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
const readRaw = (body, name) => { const bin = readFileSync(`${RAW}/${body}/${name}.bin`), buf = bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.length); return JSON.parse(readFileSync(`${RAW}/${body}/${name}.json`)).map((m) => ({ ...m, buf })); };
async function pack(meshes, file) {
  const doc = new Document().setLogger(quiet), buffer = doc.createBuffer(), scene = doc.createScene();
  for (const m of meshes) {
    const get = (k) => { const [at, n, size] = m.arrays[k]; return new Float32Array(m.buf, at, n * size); };
    const acc = (a, size, normalized = false) => doc.createAccessor().setArray(a).setType(size === 1 ? 'SCALAR' : `VEC${size}`).setNormalized(normalized).setBuffer(buffer);
    const weights = Uint8Array.from(get('WEIGHTS_0'), (v) => Math.round(v * 255));
    for (let i = 0; i < weights.length; i += 4) weights[i] += 255 - weights[i] - weights[i + 1] - weights[i + 2] - weights[i + 3]; // each vertex adds up to 1 again; the first bone is the strongest
    const prim = doc.createPrimitive().setIndices(acc(new Uint32Array(m.buf, m.indices[0], m.indices[1]), 1)).setAttribute('POSITION', acc(get('POSITION'), 3)).setAttribute('TEXCOORD_0', acc(get('TEXCOORD_0'), 2))
      .setAttribute('JOINTS_0', acc(Uint8Array.from(get('JOINTS_0')), 4)).setAttribute('WEIGHTS_0', acc(weights, 4, true));
    const morphs = ['heavy', 'thin', ...(m.arrays.under ? ['under'] : [])];
    for (const k of morphs) prim.addTarget(doc.createPrimitiveTarget(k).setAttribute('POSITION', acc(get(k), 3)));
    if (m.arrays._VID) prim.setAttribute('_VID', acc(Uint16Array.from(get('_VID')), 1)).setAttribute('_SCALP', acc(Uint8Array.from(get('_SCALP'), (v) => Math.round(v * 255)), 1, true)).setAttribute('_BASE', acc(Int16Array.from(get('_BASE'), (v) => Math.round(v * 20 * 32767)), 1, true));
    const mesh = doc.createMesh(m.name).addPrimitive(prim).setExtras({ targetNames: morphs }).setWeights(morphs.map(() => 0));
    scene.addChild(doc.createNode(m.name).setMesh(mesh).setExtras(m.extras ?? {}));
  }
  const fine = { pattern: /^(POSITION|TEXCOORD_0)$/, quantizePosition: 14, quantizeTexcoord: 12 };
  await doc.transform(quantize(fine), meshopt({ encoder: MeshoptEncoder, level: 'medium', ...fine }));
  mkdirSync(path.dirname(file), { recursive: true });
  const glb = await io.writeBinary(doc); writeFileSync(file, glb); return glb.length;
}
if (what !== 'looks') {
  for (const body of bodies.length ? bodies : readdirSync(RAW)) {
    const size = await pack(['body', 'eyes', 'lashes', 'hair'].flatMap((n) => readRaw(body, n)), `${OUT}/models/${body}.glb`), clothes = [];
    for (const f of readdirSync(`${RAW}/${body}`).filter((f) => /^g-.*json$/.test(f))) { const cut = f.slice(2, -5); clothes.push([cut, await pack(readRaw(body, `g-${cut}`), `${OUT}/garments/${body}/${cut}.glb`)]); }
    console.log(body, `${Math.round(size / 1024)} KB`, clothes.map(([n, s]) => `${n} ${Math.round(s / 1024)}`).join(', '));
  }
}

// ----- pictures: the clothes' come from scripts/blender/pictures.py, the skins from face.py -----
const src = (f) => path.join(PACK, f), put = (name, img, opt = {}) => { mkdirSync(`${OUT}/looks`, { recursive: true }); return img.webp({ quality: 92, smartSubsample: true, ...opt }).toFile(`${OUT}/looks/${name}.webp`).then((i) => console.log('look', name, `${Math.round(i.size / 1024)} KB`)); };
const lum = (r, g, b) => (0.3 * r + 0.59 * g + 0.11 * b) / 255;
if (what !== 'meshes') {
  // eyes: the light brown iris, a little bigger and darkened to the models' brown
  const { data, info } = await sharp(src('eyes/materials/brownlight_eye.png')).flatten({ background: '#cfc8c2' }).resize(1024, 1024).raw().toBuffer({ resolveWithObject: true }), old = Buffer.from(data), n = info.width, R = 118, grow = 1.4;
  for (const [cx, cy] of [[722, 304], [300, 718]]) for (let y = cy - 260; y < cy + 260; y++) for (let x = cx - 260; x < cx + 260; x++) {
    const d = Math.hypot(x - cx, y - cy), near = Math.max(0, Math.min(1, (260 - d) / (260 - R * grow))), k = 1 / (1 + (grow - 1) * near); // the white around it moves out with it
    const at = (Math.round(cy + (y - cy) * k) * n + Math.round(cx + (x - cx) * k)) * 3, to = (y * n + x) * 3, iris = Math.max(0, Math.min(1, (R * grow - d) / 9)), L = Math.min(0.62, lum(old[at], old[at + 1], old[at + 2])), want = [L * 165, L * 92, L * 46];
    for (let c = 0; c < 3; c++) data[to + c] = old[at + c] * (1 - iris) + want[c] * iris;
  }
  await put('eyes', sharp(data, { raw: info }));
  // her hair: the rim fades out over a few pixels, where the pack's picture stops dead
  const S = 2048, h = await sharp(src('hair/long01/long01_diffuse.png')).ensureAlpha().resize(S, S).raw().toBuffer(), a = Buffer.alloc(S * S); for (let i = 0; i < S * S; i++) a[i] = h[i * 4 + 3];
  const wide = await sharp(a, { raw: { width: S, height: S, channels: 1 } }).blur(18).extractChannel(0).raw().toBuffer();
  for (let i = 0; i < S * S; i++) { const t = Math.max(0, Math.min(1, (wide[i] / 255 - 0.42) / 0.5)), strand = 0.75 + 0.5 * lum(h[i * 4], h[i * 4 + 1], h[i * 4 + 2]) * 3; h[i * 4 + 3] = a[i] * Math.min(1, t * t * (3 - 2 * t) * strand); }
  await put('long01', sharp(h, { raw: { width: S, height: S, channels: 4 } }), { alphaQuality: 90, exact: true });
  // his curls: three locks and one patch of cropped hair, each a bundle of drawn strands
  let seed = 5; const rnd = (a, b) => { seed = (seed * 16807) % 2147483647; return a + (seed / 2147483647) * (b - a); }, strands = [];
  for (let k = 0; k < 4; k++) for (let i = 0; i < (k < 3 ? 120 : 64); i++) {
    const x = (k + 0.5) * 128 + rnd(-1, 1) * (k < 3 ? 44 : 54), lum = rnd(0, 1) ** 1.8, long = k < 3 ? 512 - rnd(0, 150) : rnd(200, 420), from = k < 3 ? rnd(-20, 30) : rnd(-10, 140), c = [20 + lum * 38, 16 + lum * 29, 14 + lum * 24].map(Math.round), bend = rnd(-14, 14), end = (k + 0.5) * 128 + (x - (k + 0.5) * 128) * (k < 3 ? 0.55 : 1);
    strands.push(`<path d="M${x} ${from} C${x + bend} ${from + long * 0.3} ${end - bend} ${from + long * 0.65} ${end + rnd(-8, 8)} ${from + long}" stroke="rgb(${c})" stroke-width="${k < 3 ? rnd(1.4, 4.2) : rnd(1.2, 3)}" fill="none" stroke-linecap="round" opacity="${rnd(0.75, 1)}"/>`);
  }
  const drawn = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512">${strands.join('')}</svg>`)).ensureAlpha().raw().toBuffer();
  for (let i = 0; i < drawn.length; i += 4) if (drawn[i + 3] < 24) { drawn[i] = 30; drawn[i + 1] = 22; drawn[i + 2] = 18; } // no light rim around the strands
  await put('curls', sharp(drawn, { raw: { width: 512, height: 512, channels: 4 } }), { alphaQuality: 95, exact: true });
  await put('eyelashes01', sharp(src('eyelashes/eyelashes01/eyelashes01.png')).resize(512, 512), { alphaQuality: 90, exact: true });
}
