// Fabric material plus the vertex motion used while a garment is being put on.
import * as THREE from 'three';

function weave(kind) { // small tiling height map drawn once
  const n = 128, T = Math.PI * 2, c = document.createElement('canvas'); c.width = c.height = n;
  const g = c.getContext('2d'), d = g.createImageData(n, n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    let v;
    if (kind === 'pants') v = 0.5 + 0.35 * Math.sin(((x + y) / n) * T * 16) + 0.15 * Math.sin((y / n) * T * 32);
    else { const col = Math.abs(Math.sin((x / n) * T * 8)); v = 0.35 + 0.45 * col + 0.2 * Math.sin((y / n) * T * 16 + col * 3); }
    if (kind === 'hoodie') v = v * 0.75 + Math.random() * 0.25;
    d.data.set([v * 255, v * 255, v * 255, 255], (y * n + x) * 4);
  }
  g.putImageData(d, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
  return t;
}
const weaves = {};

const DRESS_PARS = /* glsl */`
  attribute vec4 aux; attribute vec4 tube;
  uniform float uDress, uTime, uRoom; uniform vec3 uArmL, uArmR, uHead, uFootL, uFootR; uniform vec2 uSpan; uniform vec3 uShift;
  varying vec3 vObj; varying vec4 vAux; varying vec2 vRound;
  float ease(float t){ t = clamp(t,0.,1.); return t*t*t*(t*(t*6.-15.)+10.); }`;

// trousers start gathered around the shoes, then the waistband leads the cloth up
const dressPants = /* glsl */`
  if (uDress < 1.) {
    float hgt = clamp((transformed.y - uSpan.x) / (uSpan.y - uSpan.x), 0., 1.);
    float e = ease(uDress * 1.45 - .45 * (1. - hgt));
    float y = mix(.035 + .13 * hgt + .006 * sin(hgt * 60.), transformed.y, e);
    vec3 foot = transformed.x > 0. ? uFootL : uFootR;
    vec2 size = vec2(.085, .185), d = (transformed.xz - foot.xz) / size;
    float l = length(d), near = (1. - smoothstep(.1, .24, y)) * (1. - smoothstep(.55, 1., e));
    transformed.xz = mix(transformed.xz, foot.xz + d / max(l, .001) * max(l, 1.) * size, near);
    transformed.xz += objectNormal.xz * .02 * sin(e * 3.1416) * (1. + sin(y * 40. + uTime * 4.));
    transformed.y = y;
  }`;
// tops slide down along the raised arms and over the head
const dressTop = /* glsl */`
  if (uDress < 1.) {
    float hgt = clamp((position.y - uSpan.x) / (uSpan.y - uSpan.x), 0., 1.);
    float e = ease(uDress * 1.16 - .16 * hgt), k = 1. - e;
    vec3 along = normalize(mix(vec3(0., 1., 0.), aux.y > 0. ? uArmL : uArmR, abs(aux.y)));
    transformed += along * k * .98;
    transformed += normalize(objectNormal) * ((.02 + .085 * uRoom * (1. - abs(aux.y))) * smoothstep(0., .2, k) + .010 * sin(position.y * 26. + tube.y * 3. - uTime * 5.) * sin(e * 3.1416));
    vec3 r = vec3(.112, .165, .135), h = (transformed - uHead) / r; float l = length(h);
    if (l < 1. && abs(aux.y) < .5) transformed = uHead + h / max(l, .001) * r;
  }`;

// Ribbing and stitch lines, placed from the live hem positions so they follow the chosen size.
const MARKS = {
  tee: /* glsl */`float hemD = vObj.y - uHem.x, cuffD = uHem.y - abs(vObj.x), neckD = (length(vec2(vObj.x / uNeck.z, (vObj.z - uNeck.y - (vObj.y - uNeck.x) * uHem.z) * uHem.w / uNeck.w)) - 1.) * uNeck.w, napeD = mix(1.463, 1.36, smoothstep(uNeck.y - .02, uNeck.y + .05, vObj.z)) - vObj.y, nk = max(.03 - abs(neckD - napeD), 0.) / .03, arm = step(.5, abs(vAux.y));
    neckD = max(neckD, napeD) + nk * nk * .0075; // the same shape the neckline was cut with
    float top = step(1.36, vObj.y) * (1. - arm);
    rib = (1. - step(.019, neckD)) * top;
    seam = max(max(LINE(hemD - .02, .0007), LINE(cuffD - .02, .0007) * arm), LINE(neckD - .0195, .0012) * top);
    seam = max(seam, ARMHOLE); pull = pullTop(vObj, arm);`,
  hoodie: /* glsl */`float hemD = vObj.y - uHem.x, cuffD = uHem.y - abs(vObj.x), arm = step(.5, abs(vAux.y)), pocket = step(.5, vAux.w);
    rib = max((1. - step(.06, hemD)) * (1. - pocket), (1. - step(.06, cuffD)) * arm);
    seam = max(LINE(hemD - .061, .0012) * (1. - pocket), LINE(cuffD - .061, .0012) * arm);
    seam = max(seam, pocket * LINE(vAux.w - 1.5, .03));
    seam = max(seam, ARMHOLE); pull = pullTop(vObj, arm) * (1. - .6 * pocket);`,
  pants: /* glsl */`float waistD = uHem.y - vObj.y, hemD = vObj.y - uHem.x, fx = vObj.x - .034 * smoothstep(uHem.z + .055, uHem.z + .1, vObj.y);
    float front = step(uCenter.x + .02, vObj.z) * step(.038, waistD);
    seam = max(LINE(waistD - .038, .001), LINE(hemD - .022, .0007));
    seam = max(seam, front * step(uHem.z + .055, vObj.y) * max(LINE(fx, .0007), LINE(vObj.x, .0008)));
    seam = max(seam, front * LINE(abs(vObj.x) - .085 - waistD * .42, .0009) * step(waistD, .19));
    pull = pullPants(vObj);`,
  plain: '',
};

// Second colour (uPattern = kind, strength) and the customer's print, both laid on before the weave so they look dyed in.
const PRINT = /* glsl */`
    diffuseColor.rgb = mix(diffuseColor.rgb, uAccent, pat * uPattern.y);
    { vec2 q = (vObj.xy - uPrintBox.xy) / uPrintBox.zw; float front = uPrintLook.y; q.x *= front;
      if (uPrintLook.x > 0. && abs(q.x) < 1. && abs(q.y) < 1. && (vObj.z - uCenter.x) * front > 0. && abs(vAux.y) < .5 && gl_FrontFacing) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(uPrintLook.z), texture2D(uPrint, q * .5 + .5).r * uPrintLook.x * .94); }`;
const DECOR = {
  tee: /* glsl */`float pat = 0., onArm = step(.5, abs(vAux.y));
    if (uPattern.x == 1.) { float c = mix(vObj.y, abs(vObj.x) + .01, onArm), f = abs(fract(c * 21.) - .5); pat = smoothstep(.5 - .17 - fwidth(c) * 21., .5 - .17 + .01, f) * (1. - rib); }
    if (uPattern.x == 2.) pat = max(rib, onArm * step(uHem.y - abs(vObj.x), .02));
    ${PRINT}`,
  hoodie: /* glsl */`float pat = 0., onArm = step(.5, abs(vAux.y));
    if (uPattern.x == 3.) pat = step(uCenter.w, abs(vObj.x)) * step(1.2, vObj.y);
    if (uPattern.x == 4.) { float d = mix(vObj.y - 1.255, abs(vObj.x) - .405, onArm); pat = max(BAND(d, .026), BAND(abs(d) - .04, .0035)); }
    ${PRINT}`,
  pants: /* glsl */`float pat = 0., d5 = vRound.y * .078; // measured around the leg, so the stripe follows its outer side
    if (uPattern.x == 5.) pat = max(BAND(d5, .009), BAND(abs(d5) - .018, .003)) * step(0., vRound.x * vObj.x) * step(vObj.y, uHem.y - .038);
    ${PRINT}`,
  plain: '',
};

// `detail` is null for the shadow pass, which needs the motion but not the fabric
function patch(shader, kind, uniforms, detail) {
  Object.assign(shader.uniforms, uniforms);
  const swap = (stage, chunk, code) => {
    if (!shader[stage].includes(chunk)) throw new Error(`three.js shader changed: ${chunk} is missing`);
    shader[stage] = shader[stage].replace(chunk, code);
  };
  swap('vertexShader', '#include <common>', '#include <common>\n' + DRESS_PARS);
  swap('vertexShader', '#include <begin_vertex>', '#include <begin_vertex>\nvObj = position; vAux = aux; vRound = vec2(sin(tube.y), cos(tube.y));');
  const move = `{ ${detail ? '' : 'vec3 objectNormal = normal;'} ${kind === 'pants' ? dressPants : dressTop} }`;
  swap('vertexShader', '#include <skinning_vertex>', `${kind === 'pants' ? `${move}\n#include <skinning_vertex>` : `#include <skinning_vertex>\n${move}`}\ntransformed += uShift;`);
  swap('fragmentShader', '#include <common>', /* glsl */`#include <common>
    varying vec3 vObj; varying vec4 vAux; varying vec2 vRound; uniform float uAppear; uniform vec4 uHem, uCenter, uNeck; uniform vec2 uTight; uniform sampler2D uWeave, uPrint; uniform vec4 uPrintBox; uniform vec3 uAccent, uPrintLook; uniform vec2 uPattern;
    #define BAND(d, w) (1. - smoothstep(w, w + fwidth(d) + .0002, abs(d)))
    #define ARMHOLE (LINE(abs(vObj.x) - uCenter.w, .0009) * step(1.27, vObj.y))
    float ridge(float t){ return pow(1. - abs(sin(t)), 2.5); }
    // stretched cloth: lines fan out from where it is held and run across where it is fullest
    float fan(vec2 q, float n, float r){ float d = length(q), a = atan(q.y, q.x); return ridge(a * n + 1.1 * sin(a * 3. + d * 26.)) * smoothstep(.015, .05, d) * (1. - smoothstep(r * .45, r, d)); }
    float pullTop(vec3 p, float arm){
      float back = step(p.z, uCenter.x), across = ridge(p.y * 46. + 2.6 * sin(p.x * 12. + back * 2.) + 1.1 * sin(p.x * 31. + p.y * 20.)) * (1. * smoothstep(-.3, .7, sin(p.x * 13. + p.y * 17. + back)));
      float body = fan(vec2(.155 - abs(p.x), p.y - 1.28), 6., .17) * uTight.x + across * (uTight.x * exp(-pow((p.y - 1.17) / .06, 2.)) * .3 + uTight.y * exp(-pow((p.y - 1.) / .1, 2.)));
      float sleeve = ridge(abs(p.x) * 44. + 2.2 * sin(p.y * 38. + abs(p.x) * 15.) + p.z * 34.) * smoothstep(-.2, .9, sin(abs(p.x) * 37. + p.z * 45. + p.y * 30.)) * .7 * uTight.x;
      return mix(body, sleeve, arm); }
    float pullPants(vec3 p){
      float hip = fan(vec2(abs(p.x) - .01, p.y - uHem.z), 5., .17), leg = ridge(p.y * 40. + 1.5 * sin(p.x * 30.) + 1.2 * sin(p.z * 26.)) * (.3 * step(p.y, uHem.z) * smoothstep(.35, .6, p.y) + exp(-pow((p.y - .48) / .06, 2.)));
      return (hip + .7 * leg) * uTight.x; }
    float hash3(vec3 p){ return fract(sin(dot(floor(p), vec3(12.9898,78.233,37.719))) * 43758.5453); }
    #define LINE(d, w) (1. - smoothstep(w, w + fwidth(d) * 1.2 + .0002, abs(d)))`);
  swap('fragmentShader', 'void main() {', 'void main() {\n if (uAppear < 1. && hash3(vObj * 260.) > uAppear) discard;');
  if (!detail) return;
  swap('fragmentShader', '#include <color_fragment>', /* glsl */`#include <color_fragment>
    float rib = 0., seam = 0., pull = 0.; { ${MARKS[detail]} }
    vec3 bw = pow(abs(normalize(cross(dFdx(vObj), dFdy(vObj)))), vec3(4.)); bw /= bw.x + bw.y + bw.z;
    float ws = ${detail === 'hoodie' ? '36.' : '44.'}, fade = 1. - smoothstep(.0005, .0013, length(fwidth(vObj)));
    float cloth = (texture2D(uWeave, vObj.zy * ws).r * bw.x + texture2D(uWeave, vObj.xz * ws).r * bw.y + texture2D(uWeave, vObj.xy * ws).r * bw.z - .5) * fade;
    float ra = abs(vAux.y) > .5 ? atan(vObj.y - uCenter.y, vObj.z - uCenter.z) * 34. : atan(vObj.x, vObj.z - uCenter.x) * 130.;
    float ribs = sin(ra) * rib * (1. - smoothstep(.5, 2.2, fwidth(ra)));
    diffuseColor.rgb *= (1. + .22 * cloth) * (1. + .10 * ribs) * (1. - .38 * seam) * (1. - .04 * rib) * (1. + .05 * pull);
    if (!gl_FrontFacing) diffuseColor.rgb *= .62;`.replace('diffuseColor.rgb *= (1.', `${DECOR[detail]}\n    diffuseColor.rgb *= (1.`));
  swap('fragmentShader', '#include <normal_fragment_maps>', /* glsl */`#include <normal_fragment_maps>
    { float bump = cloth * .0007 + ribs * .0011 - seam * .0012 + pull * .0042;
      vec3 dpx = dFdx(-vViewPosition), dpy = dFdy(-vViewPosition), r1 = cross(dpy, normal), r2 = cross(normal, dpx);
      float det = dot(dpx, r1) * faceDirection;
      normal = normalize(abs(det) * normal - sign(det) * (dFdx(bump) * r1 + dFdy(bump) * r2)); }`);
}

export function clothMaterials(kind, color, uniforms, detail = kind) {
  uniforms.uWeave = { value: (weaves[kind] ??= weave(kind)) };
  const mat = new THREE.MeshPhysicalMaterial({
    color, roughness: kind === 'pants' ? 0.86 : 0.92, side: THREE.DoubleSide, envMapIntensity: 0.9,
    sheen: 0.22, sheenRoughness: 0.75, sheenColor: new THREE.Color(color).lerp(new THREE.Color('#fff'), 0.4),
  });
  mat.onBeforeCompile = (s) => patch(s, kind, uniforms, detail);
  mat.customProgramCacheKey = () => `cloth-${kind}-${detail}`;
  const depth = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
  depth.onBeforeCompile = (s) => patch(s, kind, uniforms, null);
  depth.customProgramCacheKey = () => `cloth-depth-${kind}`;
  return { mat, depth };
}
