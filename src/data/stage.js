// Everything the store sells. The stage, the shop, the product pages and the bag all read this file.
// Pictures: public/stage/<id>-front.webp, -back.webp, -card.webp. The 3D piece: public/garments/<body>/ and public/looks/<id>.webp.
// `slot`: where it is worn. `table`: which size table it follows (src/data/sizes.js); shoes have none, so the customer picks. `sexes`: who it was cut for, both when left out.
export const STAGE = [
  { id: 'varsity-navy', slot: 'outer', name: 'Varsity jacket, navy', text: 'Wool body, cream sleeves, worn open.', table: 'jacket' },
  { id: 'varsity-green', slot: 'outer', name: 'Varsity jacket, green', text: 'Wool body, white sleeves, worn open.', table: 'jacket' },
  { id: 'varsity-burgundy', slot: 'outer', name: 'Varsity jacket, burgundy', text: 'Wool body, black sleeves, worn open.', table: 'jacket' },
  { id: 'hoodie', slot: 'top', name: 'Black hoodie', text: 'Heavy fleece, dropped shoulder, front pocket.', table: 'hoodie' },
  { id: 'round-tee', slot: 'top', name: 'Round-neck tee', text: 'Off-white cotton, cut to sit on the hip.', table: 'tee' },
  { id: 'polo', slot: 'top', name: 'Navy polo', text: 'Pique cotton with a soft collar.', table: 'tee' },
  { id: 'crop-top', slot: 'top', name: 'Crop tee', text: 'Pink cotton, cut short above the waist.', table: 'tee', sexes: ['female'] },
  { id: 'basic-top', slot: 'top', name: 'Basic long sleeve', text: 'Black, skin tight, worn tucked in.', table: 'longsleeve', sexes: ['female'] },
  { id: 'jeans-wide-leg', slot: 'bottom', name: 'Wide-leg jeans', text: 'Mid blue denim that falls straight from the hip.', table: 'pants' },
  { id: 'jeans-baggy-wide-leg', slot: 'bottom', name: 'Baggy wide-leg jeans', text: 'Light wash, extra room all the way down.', table: 'pants' },
  { id: 'jeans-baggy', slot: 'bottom', name: 'Baggy jeans', text: 'Washed black, rounded leg that stacks at the shoe.', table: 'pants' },
  { id: 'melton-wide-leg', slot: 'bottom', name: 'Wide-leg fleece pants', text: 'Soft grey fleece with a drawstring waist.', table: 'pants' },
  { id: 'shoe-white-low', slot: 'shoes', name: 'White low sneaker', text: 'Clean leather, flat sole.' },
  { id: 'shoe-high-top', slot: 'shoes', name: 'High-top sneaker', text: 'Black leather with a red stripe.' },
  { id: 'shoe-chunky', slot: 'shoes', name: 'Chunky runner', text: 'Grey mesh on a thick sole.' },
];

// ============================================================================
//  !! SAMPLE PRICES !!  Placeholders, not real ones. Put the real prices here;
//  nothing else has to change. Then set PRICES_ARE_SAMPLES to false.
// ============================================================================
export const PRICES_ARE_SAMPLES = true;
export const CURRENCY = 'USD';
export const PRICES = {
  'varsity-navy': 120, 'varsity-green': 120, 'varsity-burgundy': 120,
  hoodie: 64, 'round-tee': 28, polo: 42, 'crop-top': 26, 'basic-top': 34,
  'jeans-wide-leg': 68, 'jeans-baggy-wide-leg': 72, 'jeans-baggy': 70, 'melton-wide-leg': 58,
  'shoe-white-low': 90, 'shoe-high-top': 95, 'shoe-chunky': 110,
};
export const price = (n) => new Intl.NumberFormat('en-US', { style: 'currency', currency: CURRENCY, maximumFractionDigits: 0 }).format(n);

// The four categories, in the order they are worn from the outside in. `id` is the address: #/shop/<id>
export const KINDS = [{ id: 'jackets', slot: 'outer', name: 'Jackets' }, { id: 'tops', slot: 'top', name: 'Tops' }, { id: 'pants', slot: 'bottom', name: 'Pants' }, { id: 'shoes', slot: 'shoes', name: 'Shoes' }];
export const kindOf = (piece) => KINDS.find((k) => k.slot === piece.slot);
export const pieceOf = (id) => STAGE.find((p) => p.id === id);
export const isFor = (piece, sex) => !piece.sexes || piece.sexes.includes(sex);
export const stageFor = (sex) => STAGE.filter((p) => isFor(p, sex));

// what is worn when the curtain opens
export const STAGE_LOOK = {
  male: { outer: 'varsity-navy', top: 'round-tee', bottom: 'jeans-baggy', shoes: 'shoe-white-low' },
  female: { outer: null, top: 'crop-top', bottom: 'jeans-wide-leg', shoes: 'shoe-chunky' },
};
