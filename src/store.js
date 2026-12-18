// Small shared helpers: the one 3D stage, what the customer chose, and what is remembered between visits.
import { BODY_LIMITS, BODY_TYPES, DEFAULT_BODY } from './data/body-model.js';
import { PRODUCTS, accentOf, productOf, slotOf } from './data/catalog.js';
import { SIZE_NAMES } from './data/sizes.js';

// three.js arrives only when a page needs it, and one stage is shared by every page
let stage;
export const getViewer = () => (stage ??= import('./viewer.js').then(({ Viewer }) => new Viewer(), (e) => { stage = null; throw e; }));

export const still = (name) => `${import.meta.env.BASE_URL}stills/${name}.webp`;
export const colorName = (item) => productOf(item.id).colors.find((c) => c[1] === item.color)[0];
export const newItem = (id) => ({ id, color: productOf(id).colors[0][1], size: null, print: null }); // size null = use the recommended one
export const toWear = (item, size) => {
  const { kind, pattern } = productOf(item.id);
  return { kind, pattern, size, color: item.color, accent: accentOf(item.color), print: item.print?.text.trim() ? item.print : null };
};
export const START_OUTFIT = { top: newItem(PRODUCTS.find((p) => slotOf(p) === 'top').id), bottom: newItem(PRODUCTS.find((p) => slotOf(p) === 'bottom').id) };

const KEY = 'fitting-room';
const inside = (v, [min, max], other) => (Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : other);
export function recall() { // anything missing or odd in storage falls back to the defaults
  let s = {};
  try { s = JSON.parse(localStorage.getItem(KEY)) ?? {}; } catch { /* private mode or damaged data */ }
  const body = (sex) => { const b = s.bodies?.[sex] ?? {}, d = DEFAULT_BODY[sex]; return { height: inside(b.height, BODY_LIMITS.height, d.height), weight: inside(b.weight, BODY_LIMITS.weight, d.weight), type: BODY_TYPES.some((t) => t.id === b.type) ? b.type : d.type }; };
  const bag = Array.isArray(s.bag) ? s.bag.filter((i) => productOf(i?.id)?.colors.some((c) => c[1] === i.color) && SIZE_NAMES.includes(i.size) && i.count > 0) : [];
  return { sex: s.sex === 'male' ? 'male' : 'female', bodies: { male: body('male'), female: body('female') }, bag };
}
export const remember = (s) => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* the site works without it */ } };
