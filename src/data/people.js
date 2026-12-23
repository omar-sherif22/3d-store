// The people who wear the clothes. They are invented by an image generator, not real persons.
// To add one: run the portrait through scripts/blender/face.py (its own landmarks), then build_store.py and `npm run models`, and add a line here.
// With two or more of the same sex, the stage shows a switch to choose between them.
//   bodies: size-logic body type -> file in public/models     skin, hair: pictures in public/looks
//   tint: a colour laid over the hair picture     roots: the colour of the scalp under the hair, as light (0 to 1)
export const PEOPLE = [
  { id: 'female', sex: 'female', name: 'Woman 1', bodies: { slim: 'female-slim', regular: 'female-normal', muscular: 'female-muscle' }, skin: 'skin-female', hair: 'long01', tint: '#453b38', roots: [0.028, 0.022, 0.022] },
  { id: 'male', sex: 'male', name: 'Man 1', bodies: { slim: 'male-slim', regular: 'male-normal', muscular: 'male-muscle' }, skin: 'skin-male', hair: 'curls', tint: '#ffffff', roots: [0.03, 0.025, 0.022] },
];
// The clothes are cut per body, not per face, so every person of one sex shares them: folders in public/garments.
export const WARDROBES = { male: { slim: 'male-slim', regular: 'male-normal', muscular: 'male-muscle' }, female: { slim: 'female-slim', regular: 'female-normal', muscular: 'female-muscle' } };
export const cutOf = (id) => (id.startsWith('varsity') ? 'varsity' : id); // the three jackets are one cut in three pictures

export const peopleFor = (sex) => PEOPLE.filter((p) => p.sex === sex);
export const personOf = (sex, id) => peopleFor(sex).find((p) => p.id === id) ?? peopleFor(sex)[0];
