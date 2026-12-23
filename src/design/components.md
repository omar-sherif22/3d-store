# TRY ON, the design

One look on every page: a black hall, orange rings of light, Outfit, white pills, dark rounded cards. Tokens are in `tokens.css`; nothing else holds a colour. The only light screen is the opening, where the name melts.

Button
  variants  primary (white pill, turns ember on hover), quiet (outline)
  sizes     sm 44px, md 48px, lg 56px
  states    hover, active, focus-visible (3px ember ring, 3px offset), disabled

Chosen things
  ember border and a lighter card for a piece that is worn; white fill for a chosen category, size or side

Card (shop)
  parts     front picture on a dark card with a glow under it, name, price, one line, "Wear it on the stage"
  states    hover shows the back, focus-visible

Stage, `#/stage`
  left      name and price of the piece being looked at, Wear it, Turn around, Full look, Make your fit
  right     one row of pieces per category; on phones only the category being looked at
  rule      arrows and categories browse, they never change what is worn

Fit, `#/fit`
  left      height, weight, build
  right     the size of every piece worn, and Add the whole outfit to the bag
  motion    `src/home/fit-motion.js`, one file, easy to replace

Bag, toast, menu, filters: dark cards with the same line colour. Toasts leave after 5 seconds and wait while the pointer or the focus is on them.

Reduced motion: no walking, no sway, no entrance, no transitions.
