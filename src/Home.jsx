import { useEffect, useRef } from 'react';
import { PRODUCTS, price, productOf, slotOf } from './data/catalog.js';
import { SCENES, shotAt, visibility } from './film.js';
import { getViewer, newItem, still } from './store.js';
import { Card, Stage } from './parts.jsx';

export default function Home({ shop, active, setActive }) {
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

  const swap = (p) => { setActive(p.id); if (outfit[slotOf(p)]?.id !== p.id) setOutfit((o) => ({ ...o, [slotOf(p)]: newItem(p.id) })); };
  const text = (i) => ({ ref: (el) => { texts.current[i] = el; }, className: `scene scene-${i}` });

  return (
    <main>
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

      <section className="container more">
        <div className="more-head"><h2>New on the rack</h2><a href="#/shop">See everything</a></div>
        <div className="cards">{PRODUCTS.slice(3, 7).map((p) => <Card key={p.id} product={p} sex={sex} />)}</div>
      </section>
    </main>
  );
}
