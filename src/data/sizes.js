// ============================================================================
//  SIZE TABLES  -  the only file to edit when the real measurements arrive
//
//  !! SAMPLE DATA !!  These numbers are placeholders, not a real brand's sizes.
//  Replace them, then set IS_SAMPLE_DATA to false to remove the notice on the site.
//
//  All values are centimetres, measured on the garment itself.
//  chest, waist and hips are the FULL circumference (if you measured the garment
//  laid flat, double the number).
//    length    top of the shoulder to the hem (tops) / waistband to hem (pants)
//    sleeve    shoulder seam to cuff
//    shoulder  seam to seam across the back
//    inseam    crotch to hem
// ============================================================================
export const IS_SAMPLE_DATA = true;

export const SIZE_NAMES = { male: ['S', 'M', 'L', 'XL', 'XXL'], female: ['XS', 'S', 'M', 'L', 'XL'] };

export const SIZES = {
  male: {
    tee: {
      S:   { chest: 91, waist: 89, length: 64, sleeve: 20, shoulder: 42 },
      M:   { chest: 99, waist: 97, length: 66, sleeve: 21, shoulder: 44 },
      L:   { chest: 107, waist: 105, length: 69, sleeve: 22, shoulder: 46 },
      XL:  { chest: 115, waist: 113, length: 71, sleeve: 23, shoulder: 48 },
      XXL: { chest: 124, waist: 122, length: 73, sleeve: 24, shoulder: 50 },
    },
    hoodie: {
      S:   { chest: 98, waist: 94, length: 64, sleeve: 60, shoulder: 43 },
      M:   { chest: 106, waist: 102, length: 66, sleeve: 61, shoulder: 45 },
      L:   { chest: 114, waist: 110, length: 69, sleeve: 62, shoulder: 47 },
      XL:  { chest: 122, waist: 118, length: 71, sleeve: 63, shoulder: 49 },
      XXL: { chest: 131, waist: 127, length: 73, sleeve: 64, shoulder: 51 },
    },
    pants: {
      S:   { waist: 70, hips: 88, length: 97, inseam: 71 },
      M:   { waist: 78, hips: 95, length: 100, inseam: 74 },
      L:   { waist: 85, hips: 102, length: 103, inseam: 77 },
      XL:  { waist: 93, hips: 109, length: 106, inseam: 80 },
      XXL: { waist: 103, hips: 117, length: 108, inseam: 82 },
    },
  },
  female: {
    tee: {
      XS:  { chest: 81, waist: 73, length: 52, sleeve: 18, shoulder: 34 },
      S:   { chest: 87, waist: 79, length: 54, sleeve: 19, shoulder: 36 },
      M:   { chest: 94, waist: 86, length: 56, sleeve: 20, shoulder: 38 },
      L:   { chest: 100, waist: 92, length: 58, sleeve: 21, shoulder: 40 },
      XL:  { chest: 108, waist: 100, length: 60, sleeve: 22, shoulder: 41 },
    },
    hoodie: {
      XS:  { chest: 89, waist: 83, length: 53, sleeve: 53, shoulder: 35 },
      S:   { chest: 95, waist: 89, length: 55, sleeve: 54, shoulder: 37 },
      M:   { chest: 102, waist: 96, length: 57, sleeve: 55, shoulder: 39 },
      L:   { chest: 108, waist: 102, length: 59, sleeve: 56, shoulder: 41 },
      XL:  { chest: 116, waist: 110, length: 61, sleeve: 57, shoulder: 42 },
    },
    pants: {
      XS:  { waist: 62, hips: 86, length: 94, inseam: 67 },
      S:   { waist: 69, hips: 92, length: 97, inseam: 70 },
      M:   { waist: 76, hips: 98, length: 100, inseam: 73 },
      L:   { waist: 83, hips: 105, length: 103, inseam: 76 },
      XL:  { waist: 91, hips: 112, length: 105, inseam: 78 },
    },
  },
};

// Cuts that share a body with one above and differ in a length or two.
const like = (sex, table, change) => Object.fromEntries(Object.entries(SIZES[sex][table]).map(([size, row], i) => [size, change(row, size, i)]));
for (const sex in SIZES) {
  const { hoodie } = SIZES[sex];
  SIZES[sex].longsleeve = like(sex, 'tee', (row, size) => ({ ...row, sleeve: hoodie[size].sleeve }));
  SIZES[sex].shirt = SIZES[sex].longsleeve;
  SIZES[sex].jacket = like(sex, 'hoodie', (row) => ({ ...row, length: row.length + 4 }));
}
SIZES.female.shorts = like('female', 'pants', ({ waist, hips }, _, i) => ({ waist, hips, length: 28 + i }));
SIZES.female.skirt = like('female', 'pants', ({ waist, hips }, _, i) => ({ waist, hips, length: 40 + i }));

// Shoes: EU size -> the foot it is made for, in cm from heel to toe. Height and weight say nothing about feet, so the customer picks.
export const SHOE_SIZES = {
  male: { 40: 25.3, 41: 26, 42: 26.7, 43: 27.3, 44: 28, 45: 28.6 },
  female: { 36: 22.7, 37: 23.3, 38: 24, 39: 24.7, 40: 25.3, 41: 26 },
};

// The size guide customers see: who each size is made for. Ranges overlap on purpose; UP means "and up".
// The recommended size comes straight from these numbers.
const UP = Infinity;
export const SIZE_GUIDE = {
  male: {
    S:   { height: [160, 168], weight: [50, 62] },
    M:   { height: [166, 175], weight: [60, 72] },
    L:   { height: [172, 182], weight: [70, 82] },
    XL:  { height: [178, 188], weight: [80, 95] },
    XXL: { height: [183, UP],  weight: [93, 110] },
  },
  female: {
    XS:  { height: [145, 153], weight: [40, 47] },
    S:   { height: [150, 160], weight: [45, 55] },
    M:   { height: [157, 167], weight: [53, 63] },
    L:   { height: [163, 172], weight: [61, 72] },
    XL:  { height: [167, UP],  weight: [70, 82] },
  },
};

// How much room counts as a good fit: garment minus body, in cm, as [least, most].
// Less than `least` is Tight, more than `most` is Loose.
export const FIT_RANGES = {
  male: {
    tee:    { chest: [2, 15],  waist: [4, 30], shoulder: [-2.5, 3.5], length: [-3.5, 3.5] },
    hoodie: { chest: [9, 22],  waist: [8, 36], shoulder: [-1.5, 4.5], length: [-3.5, 3.5] },
    pants:  { waist: [-4, 7],  hips: [0, 12],  length: [-4, 4] },
  },
  female: {
    tee:    { chest: [1, 13],  waist: [4, 22], shoulder: [-2.5, 3.5], length: [-3.5, 3.5] },
    hoodie: { chest: [9, 21],  waist: [10, 32], shoulder: [-1.5, 4.5], length: [-3.5, 3.5] },
    pants:  { waist: [-4, 7],  hips: [-2, 10], length: [-4, 4] },
  },
};

for (const sex in FIT_RANGES) {
  const r = FIT_RANGES[sex], { length, ...jacket } = r.hoodie; // a jacket's length is a matter of taste, not of fit
  r.longsleeve = r.shirt = r.tee; r.jacket = jacket;
}
{ const { waist, hips } = FIT_RANGES.female.pants; FIT_RANGES.female.shorts = FIT_RANGES.female.skirt = { waist, hips }; }

// The length that suits a body, as a share of height (tops: length, pants: inseam).
export const IDEAL_LENGTH = {
  male:   { tee: 0.39,  hoodie: 0.39, pants: 0.435 },
  female: { tee: 0.348, hoodie: 0.354, pants: 0.452 },
};
for (const sex in IDEAL_LENGTH) IDEAL_LENGTH[sex].longsleeve = IDEAL_LENGTH[sex].shirt = IDEAL_LENGTH[sex].tee;
