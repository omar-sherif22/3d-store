// Small shared helpers: the one 3D stage, the bag, and what is remembered between visits.
import { BODY_LIMITS, BODY_TYPES, DEFAULT_BODY } from './data/body-model.js';
import { personOf } from './data/people.js';
import { SHOE_SIZES, SIZE_NAMES } from './data/sizes.js';
import { KINDS, PRICES, STAGE_LOOK, isFor, pieceOf } from './data/stage.js';
import { recommend } from './fit.js';

// three.js arrives only when a page needs it, and one stage is shared by every page
let stage;
export const getViewer = () => (stage ??= import('./three/viewer.js').then(({ Viewer }) => new Viewer()).catch((e) => { stage = null; throw e; }));
export const picture = (id, side) => `${import.meta.env.BASE_URL}stage/${id}-${side}.webp`;

// ----- the bag: a list of { key, id, size, sex, count } -----
export const sizesOf = (piece, sex) => (piece.table ? SIZE_NAMES[sex] : Object.keys(SHOE_SIZES[sex]));
const keyOf = (i) => [i.id, i.size, i.sex].join('|');
export function addToBag(bag, items) {
  const next = bag.map((i) => ({ ...i }));
  for (const { id, size, sex } of items) {
    const key = keyOf({ id, size, sex }), there = next.find((i) => i.key === key);
    if (there) there.count++; else next.push({ key, id, size, sex, count: 1 });
  }
  return next;
}
export const totalOf = (items) => items.reduce((n, i) => n + PRICES[i.id] * (i.count ?? 1), 0);
export const wornIn = (outfit) => KINDS.map((k) => outfit[k.slot]).filter(Boolean).map(pieceOf);
// Everything the person is wearing, in the recommended sizes. A piece with no size table waits for the customer: its size is null until they pick one.
export const outfitItems = (sex, outfit, body, shoeSize) => wornIn(outfit).map((p) => ({ id: p.id, sex, size: p.table ? recommend(sex, p.table, body).size : shoeSize ?? null }));

// ----- between visits -----
const KEY = 'fitting-room';
const inside = (v, [min, max], other) => (Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : other);
export function recall() { // anything missing or odd in storage falls back to the defaults
  let s = {};
  try { s = JSON.parse(localStorage.getItem(KEY)) ?? {}; } catch { /* private mode or damaged data */ }
  const each = (read) => ({ male: read('male'), female: read('female') });
  const body = (sex) => { const b = s.bodies?.[sex] ?? {}, d = DEFAULT_BODY[sex]; return { known: b.known === true, // has the customer told us?
    height: inside(b.height, BODY_LIMITS.height, d.height), weight: inside(b.weight, BODY_LIMITS.weight, d.weight), type: BODY_TYPES.some((t) => t.id === b.type) ? b.type : d.type }; };
  const outfit = (sex) => Object.fromEntries(KINDS.map(({ slot }) => { const id = s.outfits?.[sex]?.[slot], p = pieceOf(id); return [slot, id === null ? null : p?.slot === slot && isFor(p, sex) ? id : STAGE_LOOK[sex][slot]]; }));
  const bag = Array.isArray(s.bag) ? s.bag.filter((i) => { const p = pieceOf(i?.id); return p && ['male', 'female'].includes(i.sex) && isFor(p, i.sex) && sizesOf(p, i.sex).includes(i.size) && Number.isInteger(i.count) && i.count > 0; }) : [];
  return { sex: s.sex === 'male' ? 'male' : 'female', who: each((sex) => personOf(sex, s.who?.[sex]).id), bodies: each(body), outfits: each(outfit),
    shoes: each((sex) => (SHOE_SIZES[sex][s.shoes?.[sex]] ? s.shoes[sex] : null)), bag: bag.map(({ id, size, sex, count }) => ({ key: keyOf({ id, size, sex }), id, size, sex, count })) };
}
export const remember = (s) => { try { localStorage.setItem(KEY, JSON.stringify(s)); return true; } catch { return false; } };
