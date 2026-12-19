// The shop: edit names, prices, texts and colours here.  !! SAMPLE DATA !! Names and prices are placeholders.
// `kind` picks the 3D cut (tee, hoodie or pants). `pattern` is optional: stripes or trim for tees, sleeves or band for hoodies, side for pants.
export const CURRENCY = 'USD';

const TEE = [['Chalk', '#e0ddd6'], ['Ink', '#1d2128'], ['Brick', '#a8432f'], ['Sage', '#7f9078'], ['Sky', '#8fb0c9']];
const HOODIE = [['Oat', '#cfc3ae'], ['Charcoal', '#34373b'], ['Forest', '#2c4a3c'], ['Cobalt', '#2a4a9b'], ['Rust', '#b4572f']];
const PANTS = [['Navy', '#232c40'], ['Black', '#1b1b1d'], ['Khaki', '#a08c69'], ['Olive', '#565a3e'], ['Stone', '#c3bcae']];
// Women are shown in photos: name, swatch, and the word in the file name, public/photos/women/TOP-PANTS.jpg.
// A piece without `photos` is hidden for Women. To add one, add its photo with every partner, then a line here.
const first = (colors, name) => [...colors].sort((a, b) => (b[0] === name) - (a[0] === name)); // same colours, another one on show

export const PRODUCTS = [
  { id: 'everyday-tee', kind: 'tee', name: 'Everyday T-shirt', text: 'Plain, straight, and easy with anything.', price: 28, colors: first(TEE, 'Sky'), photos: [['Blue', '#a2bad1', 'blue'], ['White', '#eeeef0', 'white']] },
  { id: 'everyday-hoodie', kind: 'hoodie', name: 'Everyday Hoodie', text: 'A roomy hood and a pocket for both hands.', price: 64, colors: first(HOODIE, 'Rust'), photos: [['Olive', '#767053', 'hoodie']] },
  { id: 'straight-pants', kind: 'pants', name: 'Straight Pants', text: 'Clean front, straight from hip to shoe.', price: 58, colors: PANTS, photos: [['Navy', '#242735', 'navy'], ['Beige', '#a98d71', 'beige']] },
  { id: 'striped-tee', kind: 'tee', pattern: 'stripes', name: 'Striped T-shirt', text: 'Even stripes, all the way round.', price: 34, colors: TEE },
  { id: 'two-tone-hoodie', kind: 'hoodie', pattern: 'sleeves', name: 'Two-tone Hoodie', text: 'Sleeves and hood in a second color.', price: 72, colors: HOODIE },
  { id: 'side-stripe-pants', kind: 'pants', pattern: 'side', name: 'Side-stripe Pants', text: 'One stripe down each leg.', price: 62, colors: first(PANTS, 'Black') },
  { id: 'ringer-tee', kind: 'tee', pattern: 'trim', name: 'Ringer T-shirt', text: 'Contrast collar and cuffs.', price: 32, colors: first(TEE, 'Brick') },
  { id: 'varsity-hoodie', kind: 'hoodie', pattern: 'band', name: 'Varsity Hoodie', text: 'A broad band across chest and arms.', price: 74, colors: first(HOODIE, 'Forest') },
];
export const KINDS = { tee: { slot: 'top', name: 'T-shirts' }, hoodie: { slot: 'top', name: 'Hoodies' }, pants: { slot: 'bottom', name: 'Pants' } };
export const productOf = (id) => PRODUCTS.find((p) => p.id === id);
export const slotOf = (p) => KINDS[p.kind].slot;
export const colorsOf = (p, sex) => (sex === 'female' ? p.photos ?? [] : p.colors);
export const productsFor = (sex) => PRODUCTS.filter((p) => colorsOf(p, sex).length);
export const sameKindFor = (id, sex) => { const p = productOf(id); return colorsOf(p, sex).length ? id : productsFor(sex).find((q) => q.kind === p.kind).id; };
const photoWord = (item) => productOf(item.id).photos?.find((c) => c[1] === item.color)?.[2];
export const photoName = (outfit) => `${photoWord(outfit.top)}-${photoWord(outfit.bottom)}`;
// one piece on its own, for small pictures: worn with a plain partner
export const photoOfPiece = (item) => { const word = photoWord(item); return word && (slotOf(productOf(item.id)) === 'top' ? `${word}-navy` : `white-${word}`); };
export const price = (n) => new Intl.NumberFormat('en-US', { style: 'currency', currency: CURRENCY, maximumFractionDigits: 0 }).format(n);

// the second colour of a pattern: always readable against the first
const light = (hex) => { const n = parseInt(hex.slice(1), 16); return (0.3 * (n >> 16) + 0.59 * ((n >> 8) & 255) + 0.11 * (n & 255)) / 255 > 0.5; };
export const accentOf = (hex) => (light(hex) ? '#2b3138' : '#ece7dc');

// Where the customer's initials or name can go.
export const PRINT_PLACES = { top: [['chest', 'Small, chest'], ['center', 'Large, front'], ['back', 'Large, back']], bottom: [['thigh', 'Small, leg']] };
export const PRINT_MAX = 12;
// letters, numbers and a few signs; anything else is dropped while typing
export const cleanPrint = (text) => text.replace(/[^\p{L}\p{M}\p{N} .&'-]/gu, '').slice(0, PRINT_MAX);
