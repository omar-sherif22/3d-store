// The pieces shown on the black stage. Pictures: public/stage/<id>-front.webp, -back.webp and -card.webp.
// `height` is in metres !! ESTIMATES, put in the real garment lengths !!  `front`, `back`: width / height of the picture.
// `sleeve`: [height of the cuff in metres, how far the arms turn in, in radians] (0: they stay out). `table`: which size table it follows.
export const STAGE = [
  { id: 'jeans-wide-leg', slot: 'bottom', name: 'Wide-leg jeans', text: 'Mid blue denim that falls straight from the hip.', height: 1.04, front: 0.4444, back: 0.448, table: 'pants' },
  { id: 'jeans-baggy-wide-leg', slot: 'bottom', name: 'Baggy wide-leg jeans', text: 'Light wash, extra room all the way down.', height: 1.04, front: 0.4448, back: 0.4333, table: 'pants' },
  { id: 'jeans-baggy', slot: 'bottom', name: 'Baggy jeans', text: 'Washed black, rounded leg that stacks at the shoe.', height: 1.06, front: 0.4756, back: 0.4658, table: 'pants' },
  { id: 'melton-wide-leg', slot: 'bottom', name: 'Wide-leg fleece pants', text: 'Soft grey fleece with a drawstring waist.', height: 1.04, front: 0.437, back: 0.437, table: 'pants' },
  { id: 'hoodie', slot: 'top', name: 'Black hoodie', text: 'Heavy fleece, dropped shoulder, front pocket.', height: 0.74, front: 0.8114, back: 0.792, sleeve: [0.9, 0.15], table: 'hoodie' },
  { id: 'round-tee', slot: 'top', name: 'Round-neck tee', text: 'Off-white cotton, cut to sit on the hip.', height: 0.655, front: 0.9, back: 0.87, sleeve: [1.21, 0], table: 'tee' },
  { id: 'polo', slot: 'top', name: 'Navy polo', text: 'Pique cotton with a soft collar.', height: 0.73, front: 0.8096, back: 0.7895, sleeve: [1.21, 0], table: 'tee' },
  { id: 'crop-top', slot: 'top', name: 'Crop tee', text: 'Pink cotton, cut short above the waist.', height: 0.355, front: 1.5541, back: 1.425, sexes: ['female'], sleeve: [1.25, 0.03], table: 'tee' },
  { id: 'basic-top', slot: 'top', name: 'Basic long sleeve', text: 'Black, skin tight, worn tucked in.', height: 0.7, front: 0.7649, back: 0.7439, sexes: ['female'], tucked: true, sleeve: [0.86, 0.1], table: 'longsleeve' },
  { id: 'varsity-navy', slot: 'outer', name: 'Varsity jacket, navy', text: 'Wool body, cream sleeves, worn open.', height: 0.72, front: 0.8729, back: 0.794, sleeve: [0.9, 0.16], table: 'jacket' },
  { id: 'varsity-green', slot: 'outer', name: 'Varsity jacket, green', text: 'Wool body, white sleeves, worn open.', height: 0.7, front: 1.0835, back: 1.0638, sleeve: [0.92, 0.15], table: 'jacket' },
  { id: 'varsity-burgundy', slot: 'outer', name: 'Varsity jacket, burgundy', text: 'Wool body, black sleeves, worn open.', height: 0.72, front: 0.935, back: 0.9157, sleeve: [0.92, 0.16], table: 'jacket' },
  { id: 'shoe-white-low', slot: 'shoes', name: 'White low sneaker', text: 'Clean leather, flat sole.', height: 0.11, front: 0.9191, back: 0.892 },
  { id: 'shoe-high-top', slot: 'shoes', name: 'High-top sneaker', text: 'Black leather with a red stripe.', height: 0.15, front: 0.5709, back: 0.6639 },
  { id: 'shoe-chunky', slot: 'shoes', name: 'Chunky runner', text: 'Grey mesh on a thick sole.', height: 0.13, front: 0.8739, back: 0.7959 },
];
export const STAGE_SLOTS = ['outer', 'top', 'bottom', 'shoes'];
export const stageFor = (sex) => STAGE.filter((p) => !p.sexes || p.sexes.includes(sex)).sort((a, b) => STAGE_SLOTS.indexOf(a.slot) - STAGE_SLOTS.indexOf(b.slot));
// what is worn when the curtain opens
export const STAGE_LOOK = { male: ['varsity-navy', 'round-tee', 'jeans-baggy', 'shoe-white-low'], female: ['crop-top', 'jeans-wide-leg', 'shoe-chunky'] };
// The two people under the clothes: invented by an image generator, not real persons. Drawn at 1.80 m; the customer's height scales them; `pit`: how far the armpit is from the middle.
export const STAGE_BODY = {
  male: { id: 'male', slot: 'body', height: 1.8, front: 0.54, back: 0.54, pit: 0.172 },
  female: { id: 'female', slot: 'body', height: 1.8, front: 0.54, back: 0.54, pit: 0.145 },
};
