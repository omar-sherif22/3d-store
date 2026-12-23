// The entrance of #/fit. To use another motion, replace this file and keep the one function it exports:
//   fitEntrance({ viewer, root }) starts it and returns a function that ends it at once and leaves everything as it should be.
//   viewer: the 3D stage (src/three/viewer.js): viewer.scene, viewer.person, viewer.light (0 to 1), viewer.room.spark(x, y, z)
//   root: the page. Whatever should come in carries data-enter="left" or "right". Without this file the page simply stands there, complete.
//
// This one: the hall goes dark, a ring of light measures the person from the floor up, and the light comes back behind it.
import * as THREE from 'three';

const LENGTH = 2.1, clamp = (x) => Math.min(1, Math.max(0, x)), smooth = (x) => { const t = clamp(x); return t * t * (3 - 2 * t); }, out = (x) => 1 - (1 - clamp(x)) ** 3;

export function fitEntrance({ viewer, root }) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return () => {};
  root.querySelectorAll('[data-enter]').forEach((el, i) => {
    const from = el.dataset.enter === 'left' ? -46 : 46;
    el.animate([{ opacity: 0, transform: `translateX(${from}px)` }, { opacity: 1, transform: 'none' }], { duration: 760, delay: 420 + i * 75, easing: 'cubic-bezier(.16,1,.3,1)', fill: 'backwards' });
  });

  const group = new THREE.Group(), shape = new THREE.TorusGeometry(1, 0.0065, 8, 120).rotateX(Math.PI / 2);
  // the first ring goes all the way up; the others stop where a tape measure would: hips, waist, chest
  const rings = [[1.04, 0], [0.53, 0.1], [0.62, 0.2], [0.75, 0.3]].map(([stop, late]) => {
    const m = new THREE.Mesh(shape, new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); m.userData = { stop, late }; group.add(m); return m;
  });
  viewer.scene.add(group);

  let t = 0, last = performance.now(), frame = 0;
  const light = (v) => { viewer.light = v; viewer.lamps.forEach(({ l, power }, i) => { if (i > 1) l.intensity = power * (0.35 + 0.65 * v + 1.5 * (1 - v)); }); }; // in the dark the edges still glow
  const end = () => { cancelAnimationFrame(frame); viewer.light = 1; viewer.scene.remove(group); shape.dispose(); rings.forEach((m) => m.material.dispose()); };
  const tick = (now) => {
    t += Math.min(0.05, (now - last) / 1000); last = now; if (t >= LENGTH) { end(); return; }
    const tall = viewer.person ? viewer.person.tall * viewer.person.scale : 1.7;
    light(t < 0.3 ? 1 - 0.94 * smooth(t / 0.3) : 0.06 + 0.94 * smooth((t - 0.75) / 1.1));
    for (const m of rings) {
      const { stop, late } = m.userData, k = smooth((t - 0.22 - late) / (0.55 + stop * 0.75)), y = tall * stop * k, fade = clamp((t - 0.2 - late) / 0.15) * (1 - smooth((t - (stop > 1 ? 1.35 : 1.55)) / 0.42));
      const wide = 0.52 - 0.16 * out((t - 0.3) / 1.2) * (stop < 1 ? 1 : 0.4); m.position.y = y; m.scale.set(wide, 1, wide * 0.86); m.material.color.setRGB(3 * fade, 0.95 * fade, 0.18 * fade);
      if (stop > 1 && fade > 0.3) for (let i = 0; i < 2; i++) { const a = Math.random() * 6.28; viewer.room.spark(Math.cos(a) * wide, y, Math.sin(a) * wide * 0.86); }
    }
    frame = requestAnimationFrame(tick);
  };
  frame = requestAnimationFrame(tick);
  return end;
}
