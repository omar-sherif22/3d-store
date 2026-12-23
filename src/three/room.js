// The black stage itself: a dark floor under glowing rings, curved rails, a curtain with lamps behind it, and sparks.
import * as THREE from 'three';

export const NOISE = `float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}`;
const SPARKS = 420;

export function makeRoom() {
  const room = new THREE.Group(), time = { value: 0 }, travel = { value: new THREE.Vector2() }, feet = { value: [new THREE.Vector4(), new THREE.Vector4()] }, dim = { value: 1 };
  const lit = (fs, more = {}) => new THREE.ShaderMaterial({ uniforms: { time, travel, feet, dim }, ...more,
    vertexShader: 'varying vec2 vUv; varying vec3 w; void main() { vUv = uv; w = (modelMatrix * vec4(position, 1.)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.); }',
    fragmentShader: `varying vec2 vUv; varying vec3 w; uniform float time, dim; uniform vec2 travel; uniform vec4 feet[2]; ${NOISE} ${fs}` });
  // The rings are light and stay where they are; the stone under them rolls back as the person walks (travel). feet: x, z, height, size.
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), lit(`void main() {
    float r = length(w.xz); vec2 p = w.xz + travel;
    float g = exp(-abs(r - 1.25) * 7.) * .26 + exp(-abs(r - 2.35) * 8.) * .11 + exp(-abs(r - 3.9) * 6.) * .06;
    float a = .72 + .28 * noise(vec2(atan(w.z, w.x) * 3., time * .25));
    float fine = 1. / (1. + 60. * (abs(dFdx(p.x)) + abs(dFdy(p.y)))), grain = noise(p * 55.) * .5 + noise(p * 17.) * .3 + noise(p * 4.) * .5;
    float stone = mix(1., .55 + .7 * grain, fine); vec2 seam = abs(fract(p / 1.2 + .5) - .5) * 1.2; float line = smoothstep(.004, .010 + r * .003, min(seam.x, seam.y));
    vec3 c = (vec3(1., .30, .045) * g * a + vec3(.040, .019, .010) * exp(-r * r * .75)) * stone * mix(.35, 1., line);
    for (int k = 0; k < 2; k++) { vec4 f = feet[k]; vec2 d = w.xz - f.xy; c *= 1. - .85 * exp(-dot(d, d) / (f.w * f.w * (1. + f.z * 14.))) / (1. + f.z * 9.); }
    c += vec3(.5, .13, .02) * pow(max(0., noise(vec2(w.x * 1.4, 3.))) * .9, 4.) * exp(-pow(w.z + 4.6, 2.) * .18) * .3;
    gl_FragColor = vec4(c * smoothstep(15., 5., r) * dim, 1.);
  }`)); floor.rotation.x = -Math.PI / 2;
  const wall = new THREE.Mesh(new THREE.CylinderGeometry(9, 9, 7, 96, 1, true), lit(`void main() {
    float a = vUv.x * 150., f = pow(.5 + .5 * sin(a * 2. + sin(a * .37) * 2.), 3.), on = smoothstep(.45, .7, noise(vec2(a * .12, 7.)));
    vec3 c = vec3(.11, .010, .004) * f * on * smoothstep(4.8, .8, w.y) * smoothstep(-.4, 1., w.y);
    for (int k = 0; k < 2; k++) {
      float s = k == 0 ? 1. : 1.7; vec2 p = vec2(vUv.x * 110., w.y * 2.) * s + float(k) * 7.3, i = floor(p), q = fract(p) - .5 - (vec2(hash(i), hash(i + 9.)) - .5) * .5;
      float on2 = step(.62, hash(i + 3.)) * exp(-pow(w.y - 1.95, 2.) * 3.2), R = .13 + .17 * hash(i + 5.), d = smoothstep(R, R - .09, length(q * vec2(1., .9)));
      c += d * on2 * mix(vec3(1., .26, .04), vec3(1., .55, .2), hash(i + 1.)) * (.55 + .25 * sin(time * (.5 + hash(i)) + hash(i) * 20.)) * (k == 0 ? .6 : .3);
    }
    gl_FragColor = vec4(c * dim, 1.);
  }`, { side: THREE.BackSide })); wall.position.y = 2.6;
  room.add(floor, wall);
  const rails = [], glow = (r, t, y, arc = Math.PI * 2, k = 1) => {
    const m = new THREE.Mesh(new THREE.TorusGeometry(r, t, 8, 160, arc), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.3 * k, 0.72 * k, 0.13 * k) }));
    m.rotation.x = Math.PI / 2; m.rotation.z = arc < 6 ? Math.PI + (Math.PI - arc) / 2 : 0; m.position.y = y; m.userData.color = m.material.color.clone(); rails.push(m); room.add(m); return m;
  };
  glow(1.25, 0.012, 0.012); glow(2.35, 0.01, 0.01, undefined, 0.6); glow(4.3, 0.016, 0.42, 2.9); glow(4.3, 0.012, 0.62, 2.9, 0.7); glow(5.6, 0.016, 0.9, 2.7, 0.7); glow(2.7, 0.028, 3.35); glow(3.3, 0.014, 3.5, undefined, 0.6);

  // ----- sparks that fly off while a piece burns away or appears -----
  const pos = new Float32Array(SPARKS * 3), life = new Float32Array(SPARKS), speed = new Float32Array(SPARKS * 3), geo = new THREE.BufferGeometry(), px = { value: 1 }; let at = 0;
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('life', new THREE.BufferAttribute(life, 1));
  const sparks = new THREE.Points(geo, new THREE.ShaderMaterial({ uniforms: { px }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: 'attribute float life; varying float l; uniform float px; void main() { l = life; vec4 p = modelViewMatrix * vec4(position, 1.); gl_PointSize = px * (.010 + .010 * fract(position.x * 77.)) * step(.001, life) / -p.z; gl_Position = projectionMatrix * p; }',
    fragmentShader: 'varying float l; void main() { float d = length(gl_PointCoord - .5); if (d > .5) discard; gl_FragColor = vec4(vec3(3.2, 1.1, .2) * l, l * (1. - d * 2.)); }' }));
  sparks.frustumCulled = false; sparks.renderOrder = 40; room.add(sparks);

  return { group: room, time, travel, feet, px,
    set light(v) { dim.value = v; for (const m of rails) m.material.color.copy(m.userData.color).multiplyScalar(v); }, get light() { return dim.value; },
    spark(x, y, z) { const i = at++ % SPARKS; pos.set([x, y, z], i * 3); speed.set([(Math.random() - 0.5) * 0.35, 0.25 + Math.random() * 0.7, (Math.random() - 0.5) * 0.35], i * 3); life[i] = 0.6 + Math.random() * 0.4; },
    step(dt) {
      time.value += dt;
      for (let i = 0; i < SPARKS; i++) if (life[i] > 0) { life[i] = Math.max(0, life[i] - dt * 1.1); for (let c = 0; c < 3; c++) pos[i * 3 + c] += speed[i * 3 + c] * dt; speed[i * 3] += Math.sin(time.value * 7 + i) * dt * 0.8; }
      geo.attributes.position.needsUpdate = geo.attributes.life.needsUpdate = true;
    } };
}
