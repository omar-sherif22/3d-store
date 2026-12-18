import { SIZES, SIZE_NAMES, SIZE_GUIDE, FIT_RANGES, IDEAL_LENGTH } from './data/sizes.js';

export const AREA_NAMES = { chest: 'Chest', waist: 'Waist', hips: 'Hips', length: 'Length', shoulder: 'Shoulders' };

export function checkFit(sex, product, size, body) {
  const g = SIZES[sex][product][size];
  return Object.entries(FIT_RANGES[sex][product]).map(([area, [min, max]]) => {
    const room = area === 'length'
      ? (product === 'pants' ? g.inseam : g.length) - body.height * IDEAL_LENGTH[sex][product]
      : g[area] - body[area];
    return { area, name: AREA_NAMES[area], room, min, max, verdict: room < min ? 'Tight' : room > max ? 'Loose' : 'Good fit' };
  });
}

// Which sizes a height or weight belongs to. The ranges overlap, so it can be two.
const sizesFor = (sex, key, v) => {
  const hit = SIZE_NAMES.map((_, i) => i).filter((i) => v >= SIZE_GUIDE[sex][SIZE_NAMES[i]][key][0] && v <= SIZE_GUIDE[sex][SIZE_NAMES[i]][key][1]);
  return hit.length ? hit : [v < SIZE_GUIDE[sex].S[key][0] ? 0 : SIZE_NAMES.length - 1];
};
// The size for a height and weight, plus one short line when it is a compromise. Weight decides the width, height the length.
export function recommend(sex, product, body) {
  const W = sizesFor(sex, 'weight', body.weight), H = sizesFor(sex, 'height', body.height), both = W.filter((i) => H.includes(i)), last = SIZE_NAMES.length - 1, g = SIZE_GUIDE[sex];
  let i = both[0] ?? (H[0] > W.at(-1) ? W.at(-1) : W[0]);
  if (both.length > 1) { // between two sizes: nearest one, by weight
    const lo = g[SIZE_NAMES[both[1]]].weight[0], hi = g[SIZE_NAMES[both[0]]].weight[1]; i = body.weight > (lo + hi) / 2 ? both[1] : both[0];
  }
  if (body.type === 'slim' && W.length > 1) i = W[0];
  let note = '';
  if (body.type === 'muscular' && product !== 'pants') {
    const tight = (n) => SIZES[sex][product][SIZE_NAMES[n]].shoulder - body.shoulder < FIT_RANGES[sex][product].shoulder[0];
    if (i < last && tight(i)) { i++; note = 'One size up, for your shoulders'; }
  }
  const size = SIZE_NAMES[i];
  if (i < H[0]) note = `${size} fits your width, it may be a bit short`;
  else if (i > H.at(-1) && !note) note = `${size} fits your width, it may be a bit long`;
  if (body.weight > g.XXL.weight[1]) note = 'XXL is our largest size, it may be tight';
  else if (body.weight < g.S.weight[0]) note = 'S is our smallest size, it may be loose';
  return { size, note };
}
