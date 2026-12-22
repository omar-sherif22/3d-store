// How each cut looks in 3D. `dye`: a picture the shop colours, `normal`: its folds and seams (both in public/looks).
// `depth`: how deep the folds read. A cut without a picture is plain cloth in the product's colour.
export const LOOKS = {
  tee: {}, longsleeve: {}, hoodie: {},
  pants: { normal: 'trousers-n', depth: 0.8 },
  jeans: { dye: 'jeans', normal: 'jeans-n' },
  shorts: { dye: 'shorts', normal: 'shorts-n' },
  leggings: { smooth: true, line: 0.006 },
  skirt: {},
  shirt: { dye: 'shirt', normal: 'shirt-n' },
  'striped-shirt': { dye: 'striped-shirt-*', normal: 'striped-shirt-*-n' },
  jacket: { dye: 'jacket', normal: 'jacket-n' },
  blazer: { dye: 'blazer' },
  shoes01: { normal: 'lace-up-n', shoe: true }, shoes03: { shoe: true }, shoes05: { shoe: true },
};
