# Women: photos instead of the 3D model

**Goal:** Women use six real photos (TOP-PANTS.jpg) in the home hero and the fitting room. Men keep the 3D model unchanged.

**Architecture:** `catalog.js` says which colors have a photo. `parts.jsx` gets a photo stage (all six stacked, crossfade 0.45 s) and an outfit tray. `Home`, `Product` and `Shop` pick photo or 3D by the Women/Men switch. Nothing 3D is downloaded for Women.

## Constraints
- Tops: Blue tee `blue`, White tee `white`, Olive hoodie `hoodie`. Pants: Navy `navy`, Beige `beige`.
- Photos keep 3:4 and are never stretched. `prefers-reduced-motion` gets no fade.
- Only options with a photo are shown for Women; no dead 3D buttons.

## Review focus
- Switching to Women on a product that has no photo: show the matching piece that has one.
- A slow connection: keep the old photo until the new one has loaded.
- Women and Men keep separate outfits, so a color never leaks to a side that lacks it.
- An older saved bag with colors that are now hidden still opens.

## Tasks
- [x] 1. Copy photos to `public/photos/women/`; `colorsOf`, `productsFor`, `sameKindFor`, `photoName` in `catalog.js`; `test/photos.test.js` proves every combination has a file.
- [x] 2. `PhotoStage`, `Tray`, `Shot` in `parts.jsx`; women hero in `Home.jsx`; photo view in `Product.jsx`; styles.
- [x] 3. Separate outfits and 3D guards in `App.jsx`; Shop, cards and bag pictures.
- [x] 4. Build, tests, desktop and 390 px in the browser, finish review, publish, check the live link.
