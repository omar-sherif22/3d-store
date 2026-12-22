// Step 3 of the models: packs the raw meshes from Blender (see scripts/blender) and MakeHuman's CC0 pictures into what the site loads.
//   npm run models            everything
//   npm run models -- looks   the pictures only          npm run models -- meshes   the meshes only
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { Document, Logger, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { meshopt, quantize } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';

const RAW = path.join(homedir(), 'Downloads/glb-models/v3/raw');
const PACK = path.join(process.env.APPDATA, 'Blender Foundation/Blender/4.2/extensions/.user/user_default/mpfb/data');
const OUT = 'public', what = process.argv[2] ?? 'all', LAB = process.env.LAB;
// the face each sex got: picked by eye from the whole pack
const HEAD = { male: { hair: 'short01', brows: 'eyebrow001', lashes: 'eyelashes01' }, female: { hair: 'ponytail01', brows: 'eyebrow010', lashes: 'eyelashes02' } };

// ----- meshes -----
await MeshoptEncoder.ready; await MeshoptDecoder.ready;
const quiet = new Logger(Logger.Verbosity.ERROR);
const io = new NodeIO().setLogger(quiet).registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
const readRaw = (body, name) => { const bin = readFileSync(`${RAW}/${body}/${name}.bin`), buf = bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.length); return JSON.parse(readFileSync(`${RAW}/${body}/${name}.json`)).map((m) => ({ ...m, buf })); };
async function pack(meshes, file) {
  const doc = new Document().setLogger(quiet), buffer = doc.createBuffer(), scene = doc.createScene();
  const to16 = (a, scale) => Int16Array.from(a, (v) => Math.round(Math.max(-1, Math.min(1, v / scale)) * 32767));
  for (const m of meshes) {
    const get = (k) => { const [at, n, size] = m.arrays[k]; return { size, a: new Float32Array(m.buf, at, n * size) }; };
    const acc = (a, size, normalized = false) => doc.createAccessor().setArray(a).setType(size === 1 ? 'SCALAR' : `VEC${size}`).setNormalized(normalized).setBuffer(buffer);
    const prim = doc.createPrimitive().setIndices(acc(new Uint32Array(m.buf, m.indices[0], m.indices[1]), 1)).setAttribute('POSITION', acc(get('POSITION').a, 3)).setAttribute('TEXCOORD_0', acc(get('TEXCOORD_0').a, 2));
    for (const k of ['heavy', 'thin']) prim.addTarget(doc.createPrimitiveTarget(k).setAttribute('POSITION', acc(get(k).a, 3)));
    if (m.arrays._FAB) prim.setAttribute('_FAB', acc(to16(get('_FAB').a, 2), 4, true)).setAttribute('_WAY', acc(to16(get('_WAY').a, 1), 2, true)); // _FAB is stored at half size
    if (m.arrays._VID) prim.setAttribute('_VID', acc(Uint16Array.from(get('_VID').a), 1)).setAttribute('_SCALP', acc(Uint8Array.from(get('_SCALP').a, (v) => Math.round(v * 255)), 1, true));
    const mesh = doc.createMesh(m.name).addPrimitive(prim).setExtras({ targetNames: ['heavy', 'thin'] }).setWeights([0, 0]);
    scene.addChild(doc.createNode(m.name).setMesh(mesh).setExtras(m.extras ?? {}));
  }
  await doc.transform(quantize({ pattern: /^(POSITION|TEXCOORD_0)$/, quantizePosition: 14, quantizeTexcoord: 12 }), meshopt({ encoder: MeshoptEncoder, level: 'medium', quantizePosition: 14, quantizeTexcoord: 12 }));
  mkdirSync(path.dirname(file), { recursive: true });
  const glb = await io.writeBinary(doc); writeFileSync(file, glb); return glb.length;
}
if (what !== 'looks') {
  for (const body of readdirSync(RAW)) {
    const sex = body.split('-')[0], h = HEAD[sex], as = (name, raw) => readRaw(body, raw).map((m) => ({ ...m, name }));
    const head = LAB ? readdirSync(`${RAW}/${body}`).filter((f) => /^(short|pony|long|bob|braid|eyebrow|eyelash).*json$/.test(f)).flatMap((f) => as(f.slice(0, -5), f.slice(0, -5))) : [...as('hair', h.hair), ...as('brows', h.brows), ...as('lashes', h.lashes)];
    let size = await pack([...readRaw(body, 'body'), ...readRaw(body, 'eyes'), ...head], `${OUT}/models/${body}.glb`), clothes = [];
    for (const f of readdirSync(`${RAW}/${body}`).filter((f) => /^g-.*json$/.test(f))) { const cut = f.slice(2, -5); clothes.push([cut, await pack(readRaw(body, `g-${cut}`), `${OUT}/garments/${body}/${cut}.glb`)]); }
    console.log(body, `${Math.round(size / 1024)} KB`, clothes.map(([n, s]) => `${n} ${Math.round(s / 1024)}`).join(', '));
  }
}

// ----- pictures -----
const src = (f) => path.join(PACK, f), put = (name, img, opt = {}) => { mkdirSync(`${OUT}/looks`, { recursive: true }); return img.webp({ quality: 82, smartSubsample: true, ...opt }).toFile(`${OUT}/looks/${name}.webp`).then((i) => console.log('look', name, `${Math.round(i.size / 1024)} KB`)); };
const lum = (r, g, b) => (0.3 * r + 0.59 * g + 0.11 * b) / 255;
// Which part of a picture a garment really uses, a little wider than its edges. The rest (other garments, MakeHuman's logo and address) is painted out.
async function used(cuts, size) {
  const paths = cuts.map(([body, cut]) => readRaw(body, `g-${cut}`).slice(0, 1).map((m) => { const [at, n] = m.arrays.TEXCOORD_0, uv = new Float32Array(m.buf, at, n * 2), ix = new Uint32Array(m.buf, m.indices[0], m.indices[1]); let d = ''; for (let i = 0; i < ix.length; i++) d += `${i % 3 ? 'L' : 'M'}${(uv[ix[i] * 2] * size).toFixed(1)} ${(uv[ix[i] * 2 + 1] * size).toFixed(1)}${i % 3 === 2 ? 'Z' : ''}`; return d; }).join('')).join('');
  return sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><rect width="100%" height="100%"/><path d="${paths}" fill="#fff" stroke="#fff" stroke-width="${size / 40}" stroke-linejoin="round"/></svg>`), { unlimited: true }).extractChannel(0).raw().toBuffer();
}
// A picture the shop can dye. Alpha 255 = dyed: red is the shading (half = plain), green is where the second colour goes. Alpha 128 = the picture's own colours.
async function dye(name, file, cuts, { size = 1024, shade = () => 1, accent = () => 0, keep = () => false, crisp = false }) {
  const { data, info } = await sharp(src(file)).flatten({ background: '#808080' }).resize(size, size).raw().toBuffer({ resolveWithObject: true }), n = info.width, out = Buffer.alloc(n * n * 4), mask = await used(cuts, n);
  for (let i = 0; i < n * n; i++) {
    const r = data[i * 3], g = data[i * 3 + 1], b = data[i * 3 + 2], u = (i % n) / n, v = Math.floor(i / n) / n, L = lum(r, g, b);
    if (mask[i] < 128) out.set([127, 0, 0, 255], i * 4);
    else if (keep(u, v, r, g, b, L)) out.set([r, g, b, 128], i * 4);
    else out.set([Math.max(0, Math.min(255, shade(L, u, v) * 127.5)), Math.max(0, Math.min(255, accent(L, r, g, b, u, v) * 255)), 0, 255], i * 4);
  }
  await put(name, sharp(out, { raw: { width: n, height: n, channels: 4 } }), { alphaQuality: 100, quality: 86, /* lossy colour smears across the edge of the kept parts */ nearLossless: crisp });
}
const normal = (name, file, size = 1024) => put(name, sharp(src(file)).flatten({ background: '#8080ff' }).resize(size, size), { quality: 84 });
const suit = (s, k) => `clothes/${s}/${s}_${k}.png`;
if (what !== 'meshes') {
  // skin: warmer than the pack's, with MakeHuman's lettering at the edge painted out
  const warm = { male: [[0.96, 0.955, 0.95], 'skins/young_caucasian_male/young_lightskinned_male_diffuse.png'], female: [[0.98, 0.93, 0.88], 'skins/young_asian_female/young_lightskinned_female_diffuse3.png'] };
  for (const [sex, [tint, file]] of Object.entries(warm)) {
    const { data, info } = await sharp(src(file)).flatten({ background: '#d2a684' }).resize(2048, 2048).linear(tint, [0, 0, 0]).raw().toBuffer({ resolveWithObject: true }), n = info.width, bare = (1520 * n + 2010) * 3; // plain skin colour just above the lettering
    for (let y = 1524; y < n; y++) for (let x = 1984; x < n; x++) data.copyWithin((y * n + x) * 3, bare, bare + 3);
    await put(`skin-${sex}`, sharp(data, { raw: info }), { quality: 84 });
  }
  // eyes: the light brown iris, darkened to a natural brown; the white of the eye stays
  { const { data, info } = await sharp(src('eyes/materials/brownlight_eye.png')).flatten({ background: '#cfc8c2' }).resize(512, 512).raw().toBuffer({ resolveWithObject: true });
    for (let i = 0; i < data.length; i += 3) {
      const u = (i / 3) % info.width / info.width, v = Math.floor(i / 3 / info.width) / info.height, d = Math.min(Math.hypot(u - 0.7075, v - 0.2475), Math.hypot(u - 0.2925, v - 0.66)), iris = Math.max(0, Math.min(1, (0.123 - d) / 0.012));
      const L = lum(data[i], data[i + 1], data[i + 2]), want = [L * 190, L * 98, L * 46]; for (let c = 0; c < 3; c++) data[i + c] = data[i + c] * (1 - iris) + want[c] * iris;
    }
    await put('eyes', sharp(data, { raw: info })); }
  const cards = LAB ? [['hair', ['short01', 'short02', 'short03', 'short04', 'ponytail01', 'long01', 'bob01', 'bob02', 'braid01']], ['eyebrows', Array.from({ length: 12 }, (_, i) => `eyebrow0${String(i + 1).padStart(2, '0')}`)], ['eyelashes', ['eyelashes01', 'eyelashes02', 'eyelashes03', 'eyelashes04']]]
    : [['hair', Object.values(HEAD).map((h) => h.hair)], ['eyebrows', [...new Set(Object.values(HEAD).map((h) => h.brows))]], ['eyelashes', Object.values(HEAD).map((h) => h.lashes)]];
  // hair: the rim fades out over a few pixels, where the pack's pictures stop dead
  const fade = async (n) => {
    const S = 1024, { data } = await sharp(src(`hair/${n}/${n}_diffuse.png`)).ensureAlpha().resize(S, S).raw().toBuffer({ resolveWithObject: true }), a = Buffer.alloc(S * S); for (let i = 0; i < S * S; i++) a[i] = data[i * 4 + 3];
    const wide = await sharp(a, { raw: { width: S, height: S, channels: 1 } }).blur(9).extractChannel(0).raw().toBuffer();
    for (let i = 0; i < S * S; i++) { const t = Math.max(0, Math.min(1, (wide[i] / 255 - 0.42) / 0.5)), strand = 0.75 + 0.5 * lum(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]) * 3; data[i * 4 + 3] = a[i] * Math.min(1, t * t * (3 - 2 * t) * strand); }
    return sharp(data, { raw: { width: S, height: S, channels: 4 } });
  };
  for (const [kind, names] of cards) for (const n of names) await put(n, kind === 'hair' ? await fade(n) : sharp(src(`${kind}/${n}/${n}.png`)).resize(512, 512), { alphaQuality: 90, exact: true });

  await normal('trousers-n', suit('male_casualsuit04', 'normal')); await normal('jeans-n', suit('female_casualsuit01', 'normal')); await normal('shirt-n', suit('male_casualsuit01', 'normal'));
  await normal('striped-shirt-male-n', suit('male_casualsuit03', 'normal')); await normal('striped-shirt-female-n', suit('female_elegantsuit01', 'normal')); await normal('jacket-n', suit('male_casualsuit05', 'normal')); await normal('shorts-n', suit('female_casualsuit02', 'normal')); await normal('lace-up-n', 'clothes/shoes01/shoes01_normal.png', 512);
  await dye('jeans', suit('female_casualsuit01', 'diffuse'), [['female-normal', 'jeans']], { shade: (L) => L / 0.4 });
  await dye('shorts', suit('female_casualsuit02', 'diffuse'), [['female-normal', 'shorts']], { shade: (L) => L / 0.45 });
  await dye('shirt', suit('male_casualsuit01', 'diffuse'), [['male-normal', 'shirt']], { shade: (L) => 1 + (L / 0.29 - 1) * 0.8 });
  const stripes = { accent: (L, r) => Math.max(0, Math.min(1, (r / 255 - 0.3) / 0.35)) };
  await dye('striped-shirt-male', suit('male_casualsuit03', 'diffuse'), [['male-normal', 'striped-shirt']], stripes); await dye('striped-shirt-female', suit('female_elegantsuit01', 'diffuse'), [['female-normal', 'striped-shirt']], stripes);
  await dye('jacket', suit('male_casualsuit05', 'diffuse'), [['male-normal', 'jacket']], { shade: (L) => 1 + (L / 0.27 - 1) * 1.2, keep: (u, v) => (u < 0.165 && v > 0.1 && v < 0.17) || (u < 0.21 && v > 0.175 && v < 0.225) || (u > 0.575 && u < 0.7 && v < 0.305) || (u > 0.83 && v > 0.245 && v < 0.56) || (u > 0.605 && u < 0.81 && v > 0.55 && v < 0.635) });
  await dye('blazer', suit('male_elegantsuit01', 'diffuse'), [['male-normal', 'blazer']], { crisp: true, shade: (L) => Math.min(1.1, 1 + (L / 0.155 - 1) * 1.2), keep: (u, v, r, g, b, L) => L > 0.24 || (u > 0.33 && u < 0.5 && v < 0.2 && b > r + 8) });

  // shoes keep their own colours; other brands' marks are painted out
  for (const [name, n, size] of [['lace-up-brown', 1, 1024], ['lace-up-black', 4, 1024], ['camo', 2, 1024], ['slip-on', 3, 1024], ['runner-white', 5, 1024], ['runner-blue', 6, 1024]]) {
    const { data, info } = await sharp(src(`clothes/shoes0${n}/shoes0${n}_diffuse.png`)).flatten({ background: '#101010' }).raw().toBuffer({ resolveWithObject: true }), w = info.width;
    const copy = (x0, y0, x1, y1, dx, dy) => { const old = Buffer.from(data); for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const f = Math.min(1, Math.min(x - x0, x1 - 1 - x, y - y0, y1 - 1 - y) / 5); for (let c = 0; c < 3; c++) { const i = (y * w + x) * 3 + c; data[i] = old[i] * (1 - f) + old[((y + dy) * w + x + dx) * 3 + c] * f; } } };
    if (n === 6) { copy(465, 790, 540, 838, -6, 46); copy(455, 385, 585, 475, 110, -40); }
    if (n === 5) {
      copy(262, 150, 325, 222, 0, -64);
      // the bars on each side: covered with the dotted mesh from the toe
      copy(215, 530, 385, 636, 190, 208); copy(215, 622, 385, 730, 190, 113); copy(580, 535, 800, 636, -185, 203); copy(580, 622, 800, 716, -185, 118);
    }
    await put(`shoes-${name}`, sharp(data, { raw: info }).resize(size, size));
  }
}
