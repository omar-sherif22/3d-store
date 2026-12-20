# 3D store, component specs

Original system for the try-on store. Palette comes from the model photos (warm studio beige, soft blue tee, navy trousers). Icons: Lucide. Font: Manrope (open). Nothing is copied from another brand.

Button
  variants  primary (accent), secondary (surface + border), ghost, danger
  sizes     sm 32px, md 44px, lg 52px (44px minimum touch target on phones)
  states    default, hover, active, focus-visible (2px accent ring, 2px offset), disabled, loading
  tokens    bg accent, text on-accent, radius pill, font sm/600
  a11y      real button, visible focus, loading keeps its label for screen readers

Product card
  parts     product photo on surface, name, price, colour dots, quick "Try on" button
  states    default, hover (shadow card), selected (2px accent border), out of stock
  tokens    bg bg, border border, radius lg, space 16

Try-on stage (model viewport)
  parts     model, rotate controls (left, right), zoom, reset
  states    loading (skeleton on surface), ready, error (retry button), rotating
  a11y      arrow keys rotate, buttons have labels, reduced-motion stops auto-rotate

Body panel (height, weight, body type)
  controls  height slider, weight slider, body type segmented (Slim, Regular, Muscular)
  states    default, focus-visible, disabled while the model reloads
  a11y      each control has a label and a live value, segmented control is a radio group

Size recommendation
  parts     headline, result chip (S, M, L, XL), "why" line, fit note
  states    empty (no data yet), result, low confidence

Outfit picker
  parts     tops row, bottoms row, colour swatches
  states    default, selected, unavailable
  tokens    swatch radius pill, selected ring accent

Cart drawer
  parts     item rows with thumbnail, size, quantity, total, checkout button
  states    empty, filled, updating

Form field
  parts     label, input, helper text, error text
  states    default, focus (ring accent), error (danger), disabled
  tokens    border-input, radius md, height 44px

Header, nav
  parts     logo placeholder, categories, cart button with count
  states    default, scrolled (border-bottom), mobile menu open

Toast
  variants  info, success, error
  a11y      role status, auto-dismiss at 5s, pausable
