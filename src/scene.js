// The fitting room around the model, and its lighting moods. The room is drawn small, blurred, and used as the background,
// which looks like a camera focused on the model and costs far less than real depth of field.
import * as THREE from 'three';

const WALL = 3.3, TOP = 7;
const { lerp } = THREE.MathUtils;

// Every mood is a full set of numbers, so any two can be blended. Colours are sRGB hex. `side` is the angle of the main light.
const toMood = (m) => Object.fromEntries(Object.entries(m).map(([k, v]) => [k, typeof v === 'string' ? new THREE.Color(v) : v]));
const MOODS = {
  day:     toMood({ wall: '#b9c2b4', floor: '#bb9f80', lamp: '#fff4e2', room: 1,    key: '#fff6ea', keyPower: 2.5, rim: '#dfe9ff', rimPower: 1.5, env: 0.5,  shadow: 0.3,  side: -0.62 }),
  golden:  toMood({ wall: '#d3c3ab', floor: '#ae9274', lamp: '#ffe0b8', room: 0.9,  key: '#ffd7a6', keyPower: 2.9, rim: '#ffc489', rimPower: 2.4, env: 0.4,  shadow: 0.36, side: 0.95 }),
  evening: toMood({ wall: '#6a8088', floor: '#7b6a5d', lamp: '#ffdcae', room: 0.55, key: '#ffe6c8', keyPower: 2.1, rim: '#9fc3ff', rimPower: 3.6, env: 0.26, shadow: 0.42, side: -1.0 }),
  studio:  toMood({ wall: '#66706b', floor: '#6d655c', lamp: '#f4f1ea', room: 0.46, key: '#ffffff', keyPower: 2.7, rim: '#ffffff', rimPower: 3.4, env: 0.34, shadow: 0.45, side: -0.8 }),
};

// soft boxes around the model: what a photo studio reflects in shoes, eyes and fabric
export function studioLight(renderer) {
  const s = new THREE.Scene(), pm = new THREE.PMREMGenerator(renderer), box = (color, power, w, h, x, y, z) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide }));
    m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m);
  };
  s.background = new THREE.Color('#8b8983');
  box('#fffaf2', 9, 3.2, 4.5, -4, 1.5, 3); box('#f2f6ff', 5, 1.6, 5, 4.4, 1, 0.5); box('#ffffff', 7, 5, 3, 0, 5, 0.01); box('#eef3ff', 6, 1.4, 4.5, 2.6, 1.5, -4.2); box('#7d6a55', 1, 12, 12, 0, -3, 0.01);
  const t = pm.fromScene(s, 0.03).texture; pm.dispose();
  return t;
}

const canvasTexture = (w, h, draw, repeat) => {
  const c = Object.assign(document.createElement('canvas'), { width: w, height: h }); draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); }
  return t;
};
const planks = () => canvasTexture(512, 512, (g, w, h) => {
  for (let r = 0; r < 8; r++) for (let c = -1; c < 2; c++) {
    const x = (c + (r % 2) * 0.5) * w, y = (r * h) / 8, v = 214 + ((r * 37 + (c & 1) * 53) % 40);
    g.fillStyle = `rgb(${v},${v - 6},${v - 14})`; g.fillRect(x, y, w, h / 8);
    g.fillStyle = 'rgba(70,45,25,.5)'; g.fillRect(x, y, 2, h / 8); g.fillRect(x, y, w, 1.5);
    for (let i = 0; i < 9; i++) { g.fillStyle = `rgba(90,60,35,${0.04 + ((i * 7) % 5) * 0.012})`; g.fillRect(x, y + ((i * 29 + r * 11) % 62), w, 1 + (i % 3)); }
  }
}, [8, 8]);

export class Room {
  constructor(renderer) {
    this.renderer = renderer; this.scene = new THREE.Scene(); this.props = [];
    this.mood = Object.fromEntries(Object.entries(MOODS.day).map(([k, v]) => [k, v.isColor ? v.clone() : v]));
    const target = (more) => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, generateMipmaps: false, ...more });
    this.sharp = target({ samples: 4 }); this.a = target({ depthBuffer: false }); this.b = target({ depthBuffer: false });
    this.texture = this.b.texture; this.seen = new THREE.Matrix4(); this.seenLens = new THREE.Matrix4();
    const triangle = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    this.blur = new THREE.ShaderMaterial({
      uniforms: { map: { value: null }, stride: { value: new THREE.Vector2() } }, depthTest: false, depthWrite: false, toneMapped: false,
      vertexShader: 'varying vec2 vUv; void main(){ vUv = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }',
      fragmentShader: 'varying vec2 vUv; uniform sampler2D map; uniform vec2 stride; void main(){ vec4 c = vec4(0.); float t = 0.; for (float i = -6.; i <= 6.; i++) { float w = exp(-i * i / 14.); c += texture2D(map, vUv + stride * i) * w; t += w; } gl_FragColor = c / t; }',
    });
    const quad = new THREE.Mesh(triangle, this.blur); quad.frustumCulled = false;
    this.flat = new THREE.Scene().add(quad); this.flatCam = new THREE.Camera();
    this.#build();
  }

  #build() {
    const s = this.scene, mat = (color, more) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...more });
    const trim = mat('#efece4'), wood = mat('#8a6443', { roughness: 0.6 }), dark = mat('#2a2b2a', { roughness: 0.45 }), brass = mat('#b08d57', { roughness: 0.35 }), leaf = mat('#4d6b45', { side: THREE.DoubleSide }), cream = mat('#e5ddcc'), clay = mat('#b5785e');
    const add = (geo, m, x = 0, y = 0, z = 0, parent = s) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); parent.add(o); return o; };
    const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
    const bar = (m, a, b, r, parent) => {
      const p = new THREE.Vector3(...a), q = new THREE.Vector3(...b), o = add(new THREE.CylinderGeometry(r, r, p.distanceTo(q), 12), m, 0, 0, 0, parent);
      o.position.copy(p).lerp(q, 0.5); o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), q.sub(p).normalize());
    };
    const prop = (x, z, turn = 0) => { const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = turn; s.add(g); this.props.push(g); return g; };
    const smudge = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, map: canvasTexture(128, 128, (g) => { const r = g.createRadialGradient(64, 64, 0, 64, 64, 64); r.addColorStop(0, 'rgba(0,0,0,.55)'); r.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = r; g.fillRect(0, 0, 128, 128); }) });
    const ground = (w, d, parent) => { add(new THREE.PlaneGeometry(w, d), smudge, 0, 0.012, 0, parent).rotation.x = -Math.PI / 2; }; // soft contact shadow

    this.wallMat = mat('#fff'); this.floorMat = mat('#fff', { map: planks(), roughness: 0.55 });
    add(new THREE.PlaneGeometry((WALL * 2 + 8) * 2, (WALL * 2 + 8) * 2), this.floorMat).rotation.x = -Math.PI / 2;
    const groove = mat('#fff', { transparent: true, opacity: 0.35 });
    for (let i = 0; i < 4; i++) { // four walls facing inward: the one between the camera and the model is never drawn
      const g = new THREE.Group(); g.rotation.y = (i * Math.PI) / 2; s.add(g);
      add(new THREE.PlaneGeometry(WALL * 2, TOP), this.wallMat, 0, TOP / 2, -WALL, g);
      for (let k = -3; k <= 3; k++) add(new THREE.PlaneGeometry(0.025, 1.02), groove, k * 0.94, 0.62, -WALL + 0.012, g);
      add(new THREE.PlaneGeometry(WALL * 2, 0.05), trim, 0, 1.15, -WALL + 0.02, g); add(new THREE.PlaneGeometry(WALL * 2, 0.14), trim, 0, 0.07, -WALL + 0.02, g);
    }

    // seen from the front: clothes rack, mirror, plant
    const rack = prop(-1.45, -2.35, 0.14); ground(1.8, 0.9, rack);
    for (const x of [-0.68, 0.68]) { bar(dark, [x, 0.05, 0], [x, 1.66, 0], 0.016, rack); bar(dark, [x, 0.05, -0.22], [x, 0.05, 0.22], 0.016, rack); }
    bar(dark, [-0.7, 1.65, 0], [0.7, 1.65, 0], 0.016, rack); bar(dark, [-0.68, 0.2, 0], [0.68, 0.2, 0], 0.012, rack);
    [['#e9e4d8', 0.74], ['#6f8aa0', 0.7], ['#34473d', 0.78], ['#b4674e', 0.7], ['#cdbb9d', 0.82], ['#23304a', 0.76], ['#8b9a80', 0.7]].forEach(([color, long], i) => {
      const shape = new THREE.Shape(), x = -0.52 + i * 0.17;
      [[-0.05, 0], [0.05, 0], [0.21, -0.07], [0.25, -0.34], [0.17, -0.36], [0.18, -long], [-0.18, -long], [-0.17, -0.36], [-0.25, -0.34], [-0.21, -0.07]].forEach(([a, b], n) => (n ? shape.lineTo(a, b) : shape.moveTo(a, b)));
      add(new THREE.ExtrudeGeometry(shape, { depth: 0.045, bevelSize: 0.015, bevelThickness: 0.015, bevelSegments: 2 }), mat(color), x, 1.55, 0, rack).rotation.y = 1.25;
      bar(brass, [x, 1.55, 0], [x, 1.64, 0], 0.006, rack);
    });
    const mirror = prop(1.35, -2.75, -0.3); ground(1.1, 0.7, mirror);
    const glass = canvasTexture(64, 256, (g) => { const l = g.createLinearGradient(0, 0, 64, 256); [[0, '#dfe6e2'], [0.45, '#b9c4bb'], [0.5, '#e8ece8'], [0.7, '#a9b3a6'], [1, '#8d7f6b']].forEach((c) => l.addColorStop(...c)); g.fillStyle = l; g.fillRect(0, 0, 64, 256); });
    const frame = add(box(0.82, 1.95, 0.05), wood, 0, 1.0, 0, mirror); frame.rotation.x = -0.07;
    add(new THREE.PlaneGeometry(0.7, 1.83), mat('#fff', { map: glass, roughness: 0.25 }), 0, 0, 0.03, frame);
    const blade = new THREE.PlaneGeometry(0.15, 0.52, 2, 6), q = blade.attributes.position;
    for (let i = 0; i < q.count; i++) { const t = (q.getY(i) + 0.26) / 0.52; q.setXYZ(i, q.getX(i) * Math.sin(Math.PI * Math.min(1, t * 0.92 + 0.06)), t * 0.52, -0.2 * t * t); }
    blade.computeVertexNormals();
    for (const [x, z, size] of [[2.35, -2.3, 1.1], [-2.55, 0.9, 0.95]]) {
      const g = prop(x, z); g.scale.setScalar(size); ground(0.8, 0.8, g); add(new THREE.CylinderGeometry(0.2, 0.15, 0.36, 24), clay, 0, 0.18, 0, g);
      for (let i = 0; i < 15; i++) {
        const a = i * 2.4, h = 0.5 + i * 0.05, o = add(blade, leaf, Math.sin(a) * 0.07, h, Math.cos(a) * 0.07, g);
        o.rotation.y = a; o.rotateX(0.95 - i * 0.045); bar(leaf, [0, 0.34, 0], [Math.sin(a) * 0.07, h, Math.cos(a) * 0.07], 0.007, g);
      }
    }

    // seen from the sides: an armchair with a lamp, shelves with folded clothes
    const chair = prop(-2.4, -0.35, 1.45), fabric = mat('#a9664f', { roughness: 0.95 }); ground(1.3, 1.2, chair);
    const soft = (w, h, d, x, y, z) => {
      const r = Math.min(w, h, d) * 0.32, a = w / 2 - r, b = h / 2 - r, o = new THREE.Shape();
      [[a, b], [-a, b], [-a, -b], [a, -b]].forEach(([cx, cy], i) => o.absarc(cx, cy, r, (i * Math.PI) / 2, ((i + 1) * Math.PI) / 2));
      add(new THREE.ExtrudeGeometry(o, { depth: d - 0.06, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 3, curveSegments: 6 }), fabric, x, y, z - d / 2 + 0.03, chair);
    };
    soft(0.62, 0.2, 0.62, 0, 0.4, 0.04); soft(0.8, 0.62, 0.18, 0, 0.66, -0.3); soft(0.15, 0.36, 0.66, -0.38, 0.45, 0); soft(0.15, 0.36, 0.66, 0.38, 0.45, 0);
    for (const x of [-0.34, 0.34]) for (const z of [-0.3, 0.28]) bar(wood, [x, 0.3, z], [x * 1.1, 0, z * 1.1], 0.02, chair);
    const lamp = prop(-2.65, -1.35); ground(0.6, 0.6, lamp); bar(brass, [0, 0, 0], [0, 1.55, 0], 0.012, lamp); add(new THREE.CylinderGeometry(0.15, 0.15, 0.025, 24), brass, 0, 0.012, 0, lamp);
    this.shade = add(new THREE.CylinderGeometry(0.14, 0.22, 0.28, 24, 1, true), mat('#f3e6cf', { emissive: '#ffd9a0', side: THREE.DoubleSide }), 0, 1.62, 0, lamp).material;
    const shelf = prop(2.85, 0, -Math.PI / 2); ground(2.2, 0.8, shelf);
    for (const y of [0.42, 0.98, 1.54]) add(box(2, 0.04, 0.4), wood, 0, y, 0, shelf);
    for (const x of [-0.98, 0.98]) add(box(0.04, 1.9, 0.4), wood, x, 0.95, 0, shelf);
    ['#e6dfd0', '#7d8f76', '#31465c', '#b4674e', '#d2c3a6', '#3d4a44'].forEach((c, i) => { for (let k = 0; k < 2 + (i % 3); k++) add(box(0.42, 0.055, 0.3), mat(c), -0.6 + (i % 3) * 0.6, 0.47 + Math.floor(i / 3) * 0.56 + k * 0.062, 0, shelf); });
    add(new THREE.SphereGeometry(0.13, 24, 16), cream, 0.55, 1.69, 0, shelf); add(box(0.28, 0.36, 0.03), clay, -0.5, 1.75, 0, shelf);

    // seen from the back: the changing cabin with its curtain, and a bench
    const cabin = prop(0.95, 2.95, Math.PI), cloth = new THREE.PlaneGeometry(1.5, 2.15, 90, 1), k = cloth.attributes.position; ground(1.8, 0.6, cabin);
    for (let i = 0; i < k.count; i++) k.setZ(i, Math.sin(k.getX(i) * 34) * 0.045);
    cloth.computeVertexNormals(); this.curtain = mat('#7b8f7d', { side: THREE.DoubleSide, roughness: 0.95 });
    add(cloth, this.curtain, 0, 1.12, 0.1, cabin); bar(brass, [-0.85, 2.22, 0.1], [0.85, 2.22, 0.1], 0.018, cabin);
    const bench = prop(-1.15, 2.6, Math.PI); ground(1.5, 0.8, bench); add(box(1.2, 0.07, 0.4), wood, 0, 0.45, 0, bench); add(box(1.12, 0.07, 0.36), cream, 0, 0.51, 0, bench);
    for (const x of [-0.5, 0.5]) add(box(0.05, 0.44, 0.34), dark, x, 0.22, 0, bench);
    add(box(0.3, 0.34, 0.14), clay, -0.3, 0.72, 0, bench); add(box(0.42, 0.06, 0.3), mat('#31465c'), 0.25, 0.575, 0, bench); add(box(0.42, 0.06, 0.3), mat('#e6dfd0'), 0.25, 0.64, 0, bench);

    this.sky = new THREE.HemisphereLight('#fff', '#a8998a', 1.5); this.sun = new THREE.DirectionalLight('#fff', 1.6); this.sun.position.set(-2, 4, 3);
    this.bulb = new THREE.PointLight('#ffd9a0', 2, 4.5, 1.6); this.bulb.position.set(-2.5, 1.7, -1.3);
    s.add(this.sky, this.sun, this.bulb);
  }

  resize(w, h) {
    const k = Math.min(1, 640 / Math.max(w, h));
    for (const t of [this.sharp, this.a, this.b]) t.setSize(Math.max(4, Math.round(w * k)), Math.max(4, Math.round(h * k)));
    this.dirty = true;
  }

  // Blend of two moods, t from 0 to 1. Returns false when nothing changed.
  setMood(from, to, t) {
    const name = from === to ? to : `${from} ${to} ${t.toFixed(3)}`;
    if (name === this.moodName) return false;
    this.moodName = name;
    const a = MOODS[from], b = MOODS[to], m = this.mood;
    for (const k in m) if (m[k].isColor) m[k].copy(a[k]).lerp(b[k], t); else m[k] = lerp(a[k], b[k], t);
    this.wallMat.color.copy(m.wall); this.floorMat.color.copy(m.floor); this.curtain.color.copy(m.wall).multiplyScalar(0.72);
    this.sky.intensity = 3 * m.room; this.sky.color.copy(m.lamp); this.sun.intensity = 1.5 * m.room; this.sun.color.copy(m.key); this.sun.position.x = m.side * 3;
    this.bulb.intensity = 1.5 + 5 * (1 - m.room); this.shade.emissiveIntensity = 0.7 + 1.1 * (1 - m.room);
    return (this.dirty = true);
  }

  // redrawn only when the camera or the light has changed
  render(camera) {
    if (!this.dirty && this.seen.equals(camera.matrixWorld) && this.seenLens.equals(camera.projectionMatrix)) return;
    this.seen.copy(camera.matrixWorld); this.seenLens.copy(camera.projectionMatrix); this.dirty = false;
    const { x, z } = camera.position, far = Math.hypot(x, z) || 1, r = this.renderer;
    for (const p of this.props) p.visible = (p.position.x * x + p.position.z * z) / far < 0.95; // nothing between the camera and the model
    const pass = (from, to, dx, dy) => { this.blur.uniforms.map.value = from.texture; this.blur.uniforms.stride.value.set(dx / from.width, dy / from.height); r.setRenderTarget(to); r.render(this.flat, this.flatCam); };
    r.setRenderTarget(this.sharp); r.render(this.scene, camera);
    pass(this.sharp, this.a, 0.62, 0); pass(this.a, this.b, 0, 0.62);
    r.setRenderTarget(null);
  }

  dispose() {
    for (const t of [this.sharp, this.a, this.b]) t.dispose();
    this.scene.traverse((o) => { o.geometry?.dispose(); o.material?.map?.dispose(); o.material?.dispose(); }); this.blur.dispose();
  }
}
