import { SIZES, SIZE_NAMES, SIZE_GUIDE, FIT_RANGES, IDEAL_LENGTH } from './data/sizes.js';

export const AREA_NAMES = { chest: 'Chest', waist: 'Waist', hips: 'Hips', length: 'Length', shoulder: 'Shoulders' };
export const span = ([a, b]) => (b === Infinity ? `${a}+` : `${a}–${b}`);

export function checkFit(sex, product, size, body) {
  const g = SIZES[sex][product][size];
  return Object.entries(FIT_RANGES[sex][product]).map(([area, [min, max]]) => {
    const room = area === 'length'
      ? (product === 'pants' ? g.inseam : g.length) - body.height * IDEAL_LENGTH[sex][product]
      : g[area] - body[area];
    return { area, name: AREA_NAMES[area], room, min, max, verdict: room < min ? 'Tight' : room > max ? 'Loose' : 'Good fit' };
  });
}
// The same facts as one short line.
export function fitNote(fit) {
  const off = (verdict) => fit.filter((a) => a.verdict === verdict).map((a) => a.name.toLowerCase()).join(' and '), parts = [['Tight', off('Tight')], ['Loose', off('Loose')]].filter((p) => p[1]);
  return parts.length ? `${parts.map(([v, areas], i) => `${i ? v.toLowerCase() : v} at the ${areas}`).join(', ')}.` : 'A good fit all over.';
}

// Which sizes a height or weight belongs to. The ranges overlap, so it can be two.
const sizesFor = (sex, key, v) => {
  const names = SIZE_NAMES[sex], guide = SIZE_GUIDE[sex], hit = names.map((_, i) => i).filter((i) => v >= guide[names[i]][key][0] && v <= guide[names[i]][key][1]);
  return hit.length ? hit : [v < guide[names[0]][key][0] ? 0 : names.length - 1];
};
// The size for a height, weight and body type, and why. Weight decides the width, height the length.
// `sure` is false when no size really matches the numbers.
export function recommend(sex, product, body) {
  const names = SIZE_NAMES[sex], g = SIZE_GUIDE[sex], last = names.length - 1, fits = (n) => checkFit(sex, product, names[n], body);
  const W = sizesFor(sex, 'weight', body.weight), H = sizesFor(sex, 'height', body.height), both = W.filter((i) => H.includes(i));
  let i = both[0] ?? (H[0] > W.at(-1) ? W.at(-1) : W[0]), why = '', sure = true;
  if (both.length > 1) { // between two sizes: nearest one, by weight
    const lo = g[names[both[1]]].weight[0], hi = g[names[both[0]]].weight[1]; i = body.weight > (lo + hi) / 2 ? both[1] : both[0];
  }
  if (body.type === 'slim' && W.length > 1) i = W[0];
  if (body.type === 'muscular' && product !== 'pants' && i < last && fits(i).find((a) => a.area === 'shoulder').verdict === 'Tight') { i++; why = 'One size up, for your shoulders.'; }
  if (i < H[0] || (i > H.at(-1) && !why)) { why = `${names[i]} fits your width, it may be a bit ${i < H[0] ? 'short' : 'long'}.`; sure = false; }
  // women: a slim body that leaves this size loose takes the one below, if that one fits everywhere
  if (sex === 'female' && body.type === 'slim' && sure && i > 0 && fits(i).some((a) => a.verdict === 'Loose') && fits(i - 1).every((a) => a.verdict === 'Good fit')) { i--; why = 'One size down, because you are slim.'; }
  if (body.weight > g[names[last]].weight[1]) { why = `${names[last]} is our largest size, it may be tight.`; sure = false; }
  else if (body.weight < g[names[0]].weight[0]) { why = `${names[0]} is our smallest size, it may be loose.`; sure = false; }
  return { size: names[i], why: why || `${names[i]} is made for ${span(g[names[i]].height)} cm and ${span(g[names[i]].weight)} kg.`, sure };
}
