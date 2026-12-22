// The shop: edit names, prices, texts and colours here.  !! SAMPLE DATA !! Names and prices are placeholders.
// `kind` decides the size table and the shop section; `cut` the 3D garment (public/garments), when it is not the kind's own.
// `sexes`: who it was fitted to, both when left out. `accents`: the second colour for a colour, when the automatic one is not right.
// `looks`: shoes keep their own picture for each colour. `pattern` is optional: stripes or trim for tees, sleeves or band for hoodies, side for pants.
export const CURRENCY = 'USD';

const TEE = [['Chalk', '#e0ddd6'], ['Ink', '#1d2128'], ['Brick', '#a8432f'], ['Sage', '#7f9078'], ['Sky', '#8fb0c9']];
const HOODIE = [['Oat', '#cfc3ae'], ['Charcoal', '#34373b'], ['Forest', '#2c4a3c'], ['Cobalt', '#2a4a9b'], ['Rust', '#b4572f']];
const PANTS = [['Navy', '#232c40'], ['Black', '#1b1b1d'], ['Khaki', '#a08c69'], ['Olive', '#565a3e'], ['Stone', '#c3bcae']];
const SHIRT = [['Blue', '#5c6f9c'], ['White', '#dcdcda'], ['Olive', '#6c7050'], ['Charcoal', '#3b3e44']];
const STRIPES = [['Black', '#1d1a1c'], ['Navy', '#22304f'], ['White', '#e2e0db']], STRIPE = { '#1d1a1c': '#c4687c', '#22304f': '#c9d3e4', '#e2e0db': '#5876a3' };
const DENIM = [['Mid blue', '#4a6a92'], ['Light blue', '#86a5c6'], ['Black', '#2d2e33'], ['White', '#d6d5cf']];
// `photos` are the colours women had while they were shown in photos; only a bag saved back then still uses them.
const first = (colors, name) => [...colors].sort((a, b) => (b[0] === name) - (a[0] === name)); // same colours, another one on show

export const PRODUCTS = [
  { id: 'everyday-tee', kind: 'tee', name: 'Everyday T-shirt', text: 'Plain, straight, and easy with anything.', price: 28, colors: first(TEE, 'Sky'), photos: [['Blue', '#a2bad1', 'blue'], ['White', '#eeeef0', 'white']] },
  { id: 'everyday-hoodie', kind: 'hoodie', name: 'Everyday Hoodie', text: 'A roomy hood and a pocket for both hands.', price: 64, colors: first(HOODIE, 'Rust'), photos: [['Olive', '#767053', 'hoodie']] },
  { id: 'straight-pants', kind: 'pants', name: 'Straight Pants', text: 'Clean front, straight from hip to shoe.', price: 58, colors: PANTS, photos: [['Navy', '#242735', 'navy'], ['Beige', '#a98d71', 'beige']] },
  { id: 'striped-tee', kind: 'tee', pattern: 'stripes', name: 'Striped T-shirt', text: 'Even stripes, all the way round.', price: 34, colors: TEE },
  { id: 'two-tone-hoodie', kind: 'hoodie', pattern: 'sleeves', name: 'Two-tone Hoodie', text: 'Sleeves and hood in a second color.', price: 72, colors: HOODIE },
  { id: 'side-stripe-pants', kind: 'pants', pattern: 'side', name: 'Side-stripe Pants', text: 'One stripe down each leg.', price: 62, colors: first(PANTS, 'Black') },
  { id: 'fitted-jeans', kind: 'pants', cut: 'jeans', sexes: ['female'], name: 'Fitted Jeans', text: 'Close at the hip, washed at the knee.', price: 66, colors: DENIM },
  { id: 'striped-shirt', kind: 'shirt', cut: 'striped-shirt', name: 'Striped Shirt', text: 'Thin stripes, a small collar, long sleeves.', price: 48, colors: STRIPES, accents: STRIPE },
  { id: 'long-sleeve-tee', kind: 'tee', cut: 'longsleeve', table: 'longsleeve', sexes: ['male'], name: 'Long-sleeve T-shirt', text: 'The everyday tee, down to the wrist.', price: 36, colors: first(TEE, 'Sage') },
  { id: 'washed-shirt', kind: 'shirt', cut: 'shirt', sexes: ['male'], name: 'Washed Shirt', text: 'Soft and creased, with an open collar.', price: 52, colors: SHIRT },
  { id: 'utility-jacket', kind: 'jacket', cut: 'jacket', sexes: ['male'], name: 'Utility Jacket', text: 'Four pockets, worn open over a striped shirt.', price: 98, colors: [['Olive', '#5a6150'], ['Navy', '#2c3850'], ['Sand', '#a8977a'], ['Black', '#26272a']] },
  { id: 'blazer', kind: 'jacket', cut: 'blazer', sexes: ['male'], name: 'Two-button Blazer', text: 'A sharp shoulder, shown with a shirt and tie.', price: 140, colors: [['Charcoal', '#33353a'], ['Navy', '#253050'], ['Brown', '#57463a']] },
  { id: 'leggings', kind: 'pants', cut: 'leggings', pattern: 'side', sexes: ['female'], name: 'Side-line Leggings', text: 'High waist, one fine line down each side.', price: 42, colors: [['Black', '#222326'], ['Plum', '#54304a'], ['Forest', '#2c4a3c'], ['Navy', '#232c40']] },
  { id: 'denim-shorts', kind: 'shorts', cut: 'shorts', table: 'shorts', sexes: ['female'], name: 'Denim Shorts', text: 'Raw hem, patch pockets, a mid rise.', price: 44, colors: DENIM },
  { id: 'mini-skirt', kind: 'shorts', cut: 'skirt', table: 'skirt', sexes: ['female'], name: 'Mini Skirt', text: 'A clean A-line, above the knee.', price: 46, colors: [['Moss', '#5a6150'], ['Black', '#1f2023'], ['Oat', '#cfc3ae'], ['Rust', '#9c4a2c']] },
  { id: 'runner', kind: 'shoes', cut: 'shoes05', name: 'Runner', text: 'Light mesh upper on a cushioned sole.', price: 88, colors: [['White', '#d9d6d1'], ['Blue', '#24427f']], looks: { '#d9d6d1': 'shoes-runner-white', '#24427f': 'shoes-runner-blue' } },
  { id: 'lace-up', kind: 'shoes', cut: 'shoes01', name: 'Leather Lace-up', text: 'Stitched toe, low heel, goes with everything.', price: 110, colors: [['Tan', '#96491f'], ['Black', '#26262a']], looks: { '#96491f': 'shoes-lace-up-brown', '#26262a': 'shoes-lace-up-black' } },
  { id: 'camo-trainer', kind: 'shoes', cut: 'shoes05', name: 'Camo Trainer', text: 'A camouflage upper on a grippy sole.', price: 96, colors: [['Camo', '#4c4033']], looks: { '#4c4033': 'shoes-camo' } },
  { id: 'slip-on', kind: 'shoes', cut: 'shoes03', name: 'Leather Slip-on', text: 'Plain black leather on a solid sole.', price: 128, colors: [['Black', '#1b1a1e']], looks: { '#1b1a1e': 'shoes-slip-on' } },
  { id: 'ringer-tee', kind: 'tee', pattern: 'trim', name: 'Ringer T-shirt', text: 'Contrast collar and cuffs.', price: 32, colors: first(TEE, 'Brick') },
  { id: 'varsity-hoodie', kind: 'hoodie', pattern: 'band', name: 'Varsity Hoodie', text: 'A broad band across chest and arms.', price: 74, colors: first(HOODIE, 'Forest') },
];
export const KINDS = { tee: { slot: 'top', name: 'T-shirts' }, shirt: { slot: 'top', name: 'Shirts' }, hoodie: { slot: 'top', name: 'Hoodies' }, jacket: { slot: 'top', name: 'Jackets' }, pants: { slot: 'bottom', name: 'Pants' }, shorts: { slot: 'bottom', name: 'Shorts and skirts' }, shoes: { slot: 'shoes', name: 'Shoes' } };
export const SLOTS = ['top', 'bottom', 'shoes'];
export const kindsFor = (sex) => Object.entries(KINDS).filter(([id]) => productsFor(sex).some((p) => p.kind === id));
// The home page shows these; the shop has everything.
export const NEW = { female: ['striped-shirt', 'fitted-jeans', 'denim-shorts', 'mini-skirt'], male: ['utility-jacket', 'striped-shirt', 'blazer', 'washed-shirt'] };
export const QUICK = { female: ['everyday-tee', 'varsity-hoodie', 'striped-shirt', 'straight-pants', 'fitted-jeans', 'mini-skirt', 'runner', 'lace-up'], male: ['everyday-tee', 'varsity-hoodie', 'utility-jacket', 'washed-shirt', 'blazer', 'straight-pants', 'runner', 'lace-up'] };
export const cutOf = (p) => p.cut ?? p.kind;
export const tableOf = (p) => p.table ?? p.kind; // its size table in sizes.js
export const productOf = (id) => PRODUCTS.find((p) => p.id === id);
export const slotOf = (p) => KINDS[p.kind].slot;
export const colorsOf = (p) => p.colors; // women and men wear the same colours, both in 3D
export const isFor = (p, sex) => !p.sexes || p.sexes.includes(sex);
export const productsFor = (sex) => PRODUCTS.filter((p) => isFor(p, sex));
export const sameKindFor = (id, sex) => { const p = productOf(id); return isFor(p, sex) ? id : (productsFor(sex).find((q) => q.kind === p.kind) ?? productsFor(sex).find((q) => slotOf(q) === slotOf(p))).id; }; // or the nearest thing
export const price = (n) => new Intl.NumberFormat('en-US', { style: 'currency', currency: CURRENCY, maximumFractionDigits: 0 }).format(n);

// the second colour of a pattern: always readable against the first
const light = (hex) => { const n = parseInt(hex.slice(1), 16); return (0.3 * (n >> 16) + 0.59 * ((n >> 8) & 255) + 0.11 * (n & 255)) / 255 > 0.5; };
export const accentOf = (hex) => (light(hex) ? '#2b3138' : '#cbc3b2');

// Where the customer's initials or name can go.
export const PRINT_PLACES = { top: [['chest', 'Small, chest'], ['center', 'Large, front'], ['back', 'Large, back']], bottom: [['thigh', 'Small, leg']] }; // shoes are not printed on
export const PRINT_MAX = 12;
// letters, numbers and a few signs; anything else is dropped while typing
export const cleanPrint = (text) => text.replace(/[^\p{L}\p{M}\p{N} .&'-]/gu, '').slice(0, PRINT_MAX);
