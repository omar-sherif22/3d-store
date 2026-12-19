import { useEffect, useRef } from 'react';
import { PRODUCTS, price, productOf, productsFor, slotOf } from './data/catalog.js';
import { SCENES, shotAt, visibility } from './film.js';
import { getViewer, newItem, photo, still } from './store.js';
import { Card, PhotoStage, Stage, Tray } from './parts.jsx';

export default function Home(props) {
  const { sex } = props.shop, rack = sex === 'male' ? PRODUCTS.slice(3, 7) : productsFor(sex);
  return (
    <main>
      {sex === 'male' ? <Film {...props} /> : <Look {...props} />}
      <section className="container more">
        <div className="more-head"><h2>New on the rack</h2><a href="#/shop">See everything</a></div>
        <div className="cards" data-few={rack.length < 4 || undefined}>{rack.map((p) => <Card key={p.id} product={p} sex={sex} />)}</div>
      </section>
    </main>
  );
}

// Women: the photo, what she wears, and one more look that fades in on scroll.
function Look({ shop, setActive }) {
  return (
    <>
      <section className="look" aria-label="The outfit">
        <div className="look-title">
          <h1>See it on your body first.</h1>
          <p>Give your height and weight, and get your size in every piece.</p>
          <a className="button" href={`#/product/${shop.outfit.top.id}/body`}>Try it on me</a>
        </div>
        <PhotoStage outfit={shop.outfit} />
        <Tray shop={shop} named onPick={setActive} />
      </section>
      <section className="look-more container">
        <img src={photo('white-beige')} alt="Model wearing the white tee with beige pants" width="648" height="864" loading="lazy" />
        <div><h2>Height and weight. That is all.</h2><p>Pick slim, regular or muscular, and see where each size is tight, good or loose on you. No tape measure.</p><a className="button" href="#/shop">Shop the collection</a></div>
      </section>
    </>
  );
}

// Men: the 3D model, with a camera that follows the scroll.
function Film({ shop, active, setActive }) {
  const film = useRef(null), texts = useRef([]), { sex, outfit, setOutfit } = shop, product = productOf(active);

  // everything in this section hangs on the scroll position
  useEffect(() => {
    let viewer, off = false;
    const update = () => {
      const box = film.current.getBoundingClientRect(), p = Math.min(1, Math.max(0, -box.top / (box.height - innerHeight)));
      viewer?.film(shotAt(p, innerWidth < 820));
      texts.current.forEach((el, i) => { if (!el) return; const v = visibility(p, SCENES[i]); el.style.opacity = v; el.style.transform = `translateY(${(1 - v) * 24}px)`; el.inert = v < 0.4; });
    };
    getViewer().then((v) => { if (!off) { viewer = v; update(); } }, () => {});
    update(); addEventListener('scroll', update, { passive: true }); addEventListener('resize', update);
    return () => { off = true; removeEventListener('scroll', update); removeEventListener('resize', update); };
  }, []);

  const swap = (p) => { setActive(p.id); if (outfit[slotOf(p)]?.id !== p.id) setOutfit((o) => ({ ...o, [slotOf(p)]: newItem(p.id, sex) })); };
  const text = (i) => ({ ref: (el) => { texts.current[i] = el; }, className: `scene scene-${i}` });

  return (
      <section className="film" ref={film} aria-label="The collection in 3D">
        <div className="film-view">
          <Stage shop={shop} film label={`${sex === 'male' ? 'Male' : 'Female'} model wearing the ${product.name}`} />
          <div {...text(0)}>
            <div className="hero-title">
              <h1>See it on your body first.</h1>
              <p>Give your height and weight, then try every size in 3D.</p>
              <a className="button" href={`#/product/${active}/body`}>Try it on me</a>
            </div>
            <div className="hero-product" aria-live="polite" key={active}>
              <h2>{product.name}</h2><p>{price(product.price)}</p>
              <a href={`#/product/${active}`}>See the details</a>
            </div>
            <div className="thumbs" role="group" aria-label="Try another piece">
              {PRODUCTS.map((p) => <button key={p.id} type="button" aria-pressed={active === p.id} aria-label={`${p.name}, ${price(p.price)}`} onClick={() => swap(p)}><img src={still(`${sex}-${p.id}`)} alt="" width="64" height="80" /></button>)}
            </div>
          </div>
          <div {...text(1)}><h2>Height and weight. That is all.</h2><p>Pick slim, regular or muscular, and the model takes your shape. No tape measure.</p></div>
          <div {...text(2)}><h2>See how the fabric sits.</h2><p>A small size pulls and wrinkles. A large one hangs loose.</p></div>
          <div {...text(3)}><h2>Check the back before you buy.</h2><p>Turn the model any way you like, up close or head to toe.</p></div>
          <div {...text(4)}><h2>Every piece, on its own.</h2><a className="button" href="#/shop">Shop the collection</a></div>
        </div>
      </section>
  );
}
