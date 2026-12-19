import { useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl';
import { measure } from './data/body-model.js';
import { IS_SAMPLE_DATA } from './data/sizes.js';
import { PRODUCTS, productOf, sameKindFor, slotOf } from './data/catalog.js';
import { recommend } from './fit.js';
import Home from './Home.jsx';
import Product from './Product.jsx';
import Shop from './Shop.jsx';
import { Bag, Wordmark } from './parts.jsx';
import { START_OUTFITS, getViewer, recall, remember, toWear } from './store.js';

// #/  ·  #/shop  ·  #/product/<id>  ·  #/product/<id>/body
const readRoute = () => {
  const [page, id, step] = location.hash.replace(/^#\/?/, '').split('/');
  return page === 'product' && productOf(id) ? { page, id, step } : { page: page === 'shop' ? 'shop' : 'home' };
};

export default function App() {
  const [route, setRoute] = useState(readRoute), [saved] = useState(recall);
  const [sex, setSex] = useState(saved.sex), [bodies, setBodies] = useState(saved.bodies), [bag, setBag] = useState(saved.bag), [bagOpen, setBagOpen] = useState(false);
  const [outfits, setOutfits] = useState(START_OUTFITS), outfit = outfits[sex]; // per model: slot -> { id, color, size, print }; size null = use the recommended one
  const [active, setActive] = useState(PRODUCTS[0].id); // the piece the home page talks about
  const [bare, setBare] = useState(false), [hood, setHood] = useState(false), [started, setStarted] = useState(false), [status, setStatus] = useState('idle'), [attempt, setAttempt] = useState(0);
  const in3D = sex === 'male'; // women are shown in photos, so nothing 3D is loaded for them
  const productId = route.id && sameKindFor(route.id, sex);
  const look = bodies[sex], body = useMemo(() => measure(sex, look), [sex, look]), lastSex = useRef(null), here = useRef(route);

  useEffect(() => {
    const go = () => {
      const next = readRoute(), was = here.current; here.current = next;
      const show = () => { flushSync(() => setRoute(next)); if (next.page !== was.page || next.id !== was.id) scrollTo(0, 0); };
      if (next.page !== was.page && document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches) document.startViewTransition(show); else show();
    };
    addEventListener('hashchange', go);
    return () => removeEventListener('hashchange', go);
  }, []);
  useEffect(() => { document.title = route.page === 'product' ? `${productOf(productId).name}, Fitting room` : route.page === 'shop' ? 'Shop, Fitting room' : 'Fitting room'; }, [route, productId]);
  useEffect(() => remember({ sex, bodies, bag }), [sex, bodies, bag]);

  // ----- the 3D model follows the choices above -----
  useEffect(() => {
    if (!started || !in3D) return;
    let off = false; setStatus('loading');
    getViewer().then((v) => v.setSex(sex, body)).then((c) => { if (c && !off) setStatus('ready'); }, () => !off && setStatus('error'));
    return () => { off = true; };
  }, [started, sex, attempt]);

  useEffect(() => { // a moment's pause, so dragging a slider does not rebuild the clothes on every pixel
    if (status !== 'ready' || !in3D) return;
    const t = setTimeout(() => getViewer().then((v) => v.setBody(body)), 70);
    return () => clearTimeout(t);
  }, [body, status, in3D]);

  const wearing = (slot) => (outfit[slot] && !bare ? toWear(outfit[slot], outfit[slot].size ?? recommend(sex, productOf(outfit[slot].id).kind, body).size) : null);
  const onShow = slotOf(productOf(route.id ?? active)), order = onShow === 'top' ? ['bottom', 'top'] : ['top', 'bottom'], key = JSON.stringify(order.map(wearing));
  useEffect(() => {
    if (status !== 'ready' || !in3D) return;
    getViewer().then((v) => {
      const fresh = lastSex.current !== sex; lastSex.current = sex;
      // the piece you are looking at is put on properly; everything else, and everything on the home page, just fades over
      for (const slot of order) v.char.wear(slot, wearing(slot), fresh || bare || route.page !== 'product' || slot !== onShow);
    });
  }, [status, sex, key]);
  useEffect(() => setHood(false), [outfit.top?.id, sex, bare, route.page]);
  useEffect(() => { if (status === 'ready' && in3D) getViewer().then((v) => v.char.setHood(hood)); }, [hood, status]);

  const addToBag = (item) => {
    const id = [item.id, item.color, item.size, item.sex, item.print?.text, item.print?.place].join('|');
    setBag((b) => (b.some((i) => i.key === id) ? b.map((i) => (i.key === id ? { ...i, count: i.count + 1 } : i)) : [...b, { ...item, key: id, count: 1 }]));
    setBagOpen(true);
  };
  const shop = {
    sex, body, look, outfit, setOutfit: (next) => setOutfits((o) => ({ ...o, [sex]: next(o[sex]) })), hood, setHood, setBare, status, attempt, addToBag,
    setLook: (patch) => setBodies((b) => ({ ...b, [sex]: { ...b[sex], ...patch } })),
    start: () => setStarted(true), fail: () => setStatus('error'), retry: () => { setStatus('loading'); setAttempt((n) => n + 1); },
  };
  const items = bag.reduce((n, i) => n + i.count, 0);

  return (
    <>
      <header className="bar">
        <Wordmark />
        <nav aria-label="Main"><a href="#/shop" aria-current={route.page === 'shop' ? 'page' : undefined}>Shop</a></nav>
        <SegmentedControl label="Model" value={sex} onChange={setSex}><SegmentedControlItem value="female" label="Women" /><SegmentedControlItem value="male" label="Men" /></SegmentedControl>
        <button type="button" className="bag-button" onClick={() => setBagOpen(true)}>Bag{items > 0 && <span key={items}>{items}</span>}</button>
      </header>
      {route.page === 'home' && <Home shop={shop} active={sameKindFor(active, sex)} setActive={setActive} />}
      {route.page === 'shop' && <Shop sex={sex} />}
      {route.page === 'product' && <Product id={productId} step={route.step} shop={shop} />}
      {route.page !== 'product' && <footer className="container foot"><Wordmark />{IS_SAMPLE_DATA && <p>Demo store. Names, prices and garment measurements are samples.</p>}</footer>}
      <Bag open={bagOpen} onClose={() => setBagOpen(false)} bag={bag} setBag={setBag} sex={sex} />
    </>
  );
}
