import { useEffect, useRef } from 'react';
import { PRODUCTS, price, productOf, productsFor, slotOf } from './data/catalog.js';
import { SCENES, shotAt, visibility } from './film.js';
import { MODEL_PHOTO, getViewer, isTrying, newItem, still } from './store.js';
import { Card, OutfitPicker, PhotoStage, Stage, YourSize } from './parts.jsx';
import { Button } from './ui.jsx';

export default function Home(props) {
  const { sex, outfit } = props.shop, rack = sex === 'male' ? PRODUCTS.slice(3, 7) : productsFor(sex);
  return (
    <main>
      {sex === 'male' ? <Film {...props} /> : <Look {...props} />}
      <section className="container more">
        <div className="more-head"><h2>New on the rack</h2><Button variant="ghost" href="#/shop">See everything</Button></div>
        <div className="cards" data-few={rack.length < 4 || undefined}>{rack.map((p) => <Card key={p.id} product={p} sex={sex} selected={isTrying(outfit, sex, p.id)} />)}</div>
      </section>
    </main>
  );
}

// Women: the model, then the outfit to play with.
function Look({ shop, active, setActive }) {
  const product = productOf(active);
  return (
    <>
      <section className="hero" aria-label="Welcome">
        <div className="hero-text">
          <h1>See it on your body first.</h1>
          <p>Give your height and weight, and get your size in every piece.</p>
          <div className="actions"><Button size="lg" href={`#/product/${shop.outfit.top.id}/body`}>Try it on</Button><Button size="lg" variant="ghost" href="#/shop">Shop all</Button></div>
        </div>
        <img {...MODEL_PHOTO} fetchPriority="high" />
      </section>
      <section className="try container" aria-labelledby="try-title">
        <PhotoStage outfit={shop.outfit} />
        <div className="try-side">
          <div><h2 id="try-title">Put an outfit together.</h2><p className="muted">Pick a top and pants, and see them on the model.</p></div>
          <OutfitPicker shop={shop} onPick={setActive} />
          <YourSize shop={shop} product={product} />
          <Button size="lg" href={`#/product/${product.id}`}>See the {product.name}</Button>
        </div>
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
              <Button size="lg" href={`#/product/${active}/body`}>Try it on</Button>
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
          <div {...text(4)}><h2>Every piece, on its own.</h2><Button size="lg" variant="secondary" href="#/shop">Shop the collection</Button></div>
        </div>
      </section>
  );
}
