// Small shared helpers: the one 3D stage, what the customer chose, and what is remembered between visits.
import { BODY_LIMITS, BODY_TYPES, DEFAULT_BODY } from './data/body-model.js';
import { accentOf, colorsOf, productOf, productsFor, slotOf } from './data/catalog.js';
import { SIZE_NAMES } from './data/sizes.js';

// three.js arrives only when a page needs it, and one stage is shared by every page
let stage;
export const getViewer = () => (stage ??= import('./viewer.js').then(({ Viewer }) => new Viewer(), (e) => { stage = null; throw e; }));

export const still = (name) => `${import.meta.env.BASE_URL}stills/${name}.webp`;
export const MODEL_PHOTO = { src: `${import.meta.env.BASE_URL}model/model-apose-front.jpg`, width: 864, height: 1152, loading: 'lazy', alt: 'The model facing the camera, arms slightly open, in a light blue T-shirt, navy pants and white sneakers' };
export const photo = (name) => `${import.meta.env.BASE_URL}photos/women/${name}.jpg`;
const everyColor = (p) => [...p.colors, ...(p.photos ?? [])]; // a saved bag can hold a color that is hidden now
export const colorName = (item) => everyColor(productOf(item.id)).find((c) => c[1] === item.color)[0];
export const newItem = (id, sex) => ({ id, color: colorsOf(productOf(id), sex)[0][1], size: null, print: null }); // size null = use the recommended one
export const toWear = (item, size) => {
  const { kind, pattern } = productOf(item.id);
  return { kind, pattern, size, color: item.color, accent: accentOf(item.color), print: item.print?.text.trim() ? item.print : null };
};
const startItem = (p, sex) => ({ ...newItem(p.id, sex), color: colorsOf(p, sex).at(sex === 'female' ? -1 : 0)[1] });
// women start in white and beige, because the photo at the top of the home page already shows blue and navy
const startOutfit = (sex) => Object.fromEntries(['top', 'bottom'].map((slot) => [slot, startItem(productsFor(sex).find((p) => slotOf(p) === slot), sex)]));
export const START_OUTFITS = { female: startOutfit('female'), male: startOutfit('male') };

const EVERY_SIZE = [...SIZE_NAMES.female, 'XXL']; // a saved bag can hold a size that is gone now
const KEY = 'fitting-room';
const inside = (v, [min, max], other) => (Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : other);
export function recall() { // anything missing or odd in storage falls back to the defaults
  let s = {};
  try { s = JSON.parse(localStorage.getItem(KEY)) ?? {}; } catch { /* private mode or damaged data */ }
  const body = (sex) => { const b = s.bodies?.[sex] ?? {}, d = DEFAULT_BODY[sex]; return { known: b.known ?? ['height', 'weight', 'type'].some((k) => b[k] !== undefined && b[k] !== d[k]), // has the customer told us?
    height: inside(b.height, BODY_LIMITS.height, d.height), weight: inside(b.weight, BODY_LIMITS.weight, d.weight), type: BODY_TYPES.some((t) => t.id === b.type) ? b.type : d.type }; };
  const bag = Array.isArray(s.bag) ? s.bag.filter((i) => productOf(i?.id) && everyColor(productOf(i.id)).some((c) => c[1] === i.color) && EVERY_SIZE.includes(i.size) && i.count > 0) : [];
  return { sex: s.sex === 'male' ? 'male' : 'female', bodies: { male: body('male'), female: body('female') }, bag };
}
export const remember = (s) => { try { localStorage.setItem(KEY, JSON.stringify(s)); return true; } catch { return false; } };
// true once the customer has picked this piece themself; the outfit we start with does not count
export const isTrying = (outfit, sex, id) => { const slot = slotOf(productOf(id)); return outfit[slot]?.id === id && outfit[slot] !== START_OUTFITS[sex][slot]; };
