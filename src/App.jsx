import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Menu, ShoppingBag, X } from 'lucide-react';
import { measure } from './data/body-model.js';
import { IS_SAMPLE_DATA } from './data/sizes.js';
import { KINDS, kindsFor, productOf, sameKindFor } from './data/catalog.js';
import Home from './Home.jsx';
import Product from './Product.jsx';
import Shop from './Shop.jsx';
import { Bag, Wordmark } from './parts.jsx';
import { START_OUTFITS, getViewer, recall, remember } from './store.js';
import { Segmented, Toast } from './ui.jsx';

const Design = lazy(() => import('./Design.jsx')); // every component in every state, at #/design

// #/  ·  #/stage  ·  #/shop/<kind>  ·  #/product/<id>  ·  #/product/<id>/body
const readRoute = () => {
  const [page, id, step] = location.hash.replace(/^#\/?/, '').split('/');
  if (page === 'product' && productOf(id)) return { page, id, step };
  if (page === 'stage') return { page };
  return page === 'shop' ? { page, kind: KINDS[id] ? id : 'all' } : { page: page === 'design' ? 'design' : 'home' };
};

export default function App() {
  const [route, setRoute] = useState(readRoute), [saved] = useState(recall);
  const [sex, setSex] = useState(saved.sex), [bodies, setBodies] = useState(saved.bodies), [bag, setBag] = useState(saved.bag), [bagOpen, setBagOpen] = useState(false);
  const [toast, setToast] = useState(null), [menu, setMenu] = useState(false), [scrolled, setScrolled] = useState(false), say = (kind, text, action) => setToast({ id: Math.random(), kind, text, action });
  const [outfits, setOutfits] = useState(START_OUTFITS), outfit = outfits[sex]; // per model: slot -> { id, color, size, print }; size null = use the recommended one
  const [started, setStarted] = useState(false), [status, setStatus] = useState('idle'), [dressing, setDressing] = useState(false), [attempt, setAttempt] = useState(0);
  const productId = route.id && sameKindFor(route.id, sex);
  const look = bodies[sex], body = useMemo(() => measure(sex, look), [sex, look]), here = useRef(route);

  useEffect(() => {
    const go = () => {
      const next = readRoute(), was = here.current; here.current = next; setMenu(false);
      const show = () => { flushSync(() => setRoute(next)); if (next.page !== was.page || next.id !== was.id) scrollTo(0, 0); };
      const inHome = ['home', 'stage'].includes(next.page) && ['home', 'stage'].includes(was.page); // the name melts into the stage by itself
      if (next.page !== was.page && !inHome && document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches) document.startViewTransition(show); else show();
    };
    const roll = () => setScrolled(scrollY > 8);
    addEventListener('hashchange', go); addEventListener('scroll', roll, { passive: true }); roll();
    return () => { removeEventListener('hashchange', go); removeEventListener('scroll', roll); };
  }, []);
  useEffect(() => { document.title = route.page === 'product' ? `${productOf(productId).name}, Try On` : route.page === 'shop' ? 'Shop, Try On' : 'Try On'; }, [route, productId]);
  useEffect(() => { document.documentElement.dataset.page = route.page; }, [route.page]);
  const saves = useRef(true);
  useEffect(() => { const ok = remember({ sex, bodies, bag }); if (!ok && saves.current && bag.length) { saves.current = false; say('error', 'This browser will not save your bag. It is gone when you close the page.'); } }, [sex, bodies, bag]);

  // ----- the 3D model follows the choices: the type picks the file, height and weight shape it, and each piece is its own file -----
  useEffect(() => {
    if (!started) return;
    let off = false; const slow = setTimeout(() => setDressing(true), 250); // files already here take no time, so say nothing then
    getViewer().then((v) => { if (!v.has({ sex, type: look.type }) && !off) setStatus('loading'); return v.show({ ...look, sex }, outfit); }).then((m) => { if (m && !off) setStatus('ready'); }, () => !off && setStatus('error'))
      .finally(() => { if (off) return; clearTimeout(slow); setDressing(false); });
    return () => { off = true; clearTimeout(slow); setDressing(false); };
  }, [started, sex, look, outfit, attempt]);

  const addToBag = (item) => {
    const id = [item.id, item.color, item.size, item.sex, item.print?.text, item.print?.place].join('|');
    setBag((b) => (b.some((i) => i.key === id) ? b.map((i) => (i.key === id ? { ...i, count: i.count + 1 } : i)) : [...b, { ...item, key: id, count: 1 }]));
    say('success', `${productOf(item.id).name}, size ${item.size}, is in your bag.`, ['View bag', () => setBagOpen(true)]);
  };
  const removeFromBag = (item) => {
    const at = bag.findIndex((i) => i.key === item.key);
    setBag((b) => b.filter((i) => i.key !== item.key));
    say('info', `${productOf(item.id).name} removed.`, ['Undo', () => setBag((b) => (b.some((i) => i.key === item.key) ? b : b.toSpliced(at, 0, item)))]);
  };
  const shop = {
    sex, body, look, outfit, setOutfit: (next) => setOutfits((o) => ({ ...o, [sex]: next(o[sex]) })), status, dressing, attempt, addToBag,
    setLook: (patch) => setBodies((b) => ({ ...b, [sex]: { ...b[sex], ...patch, known: true } })),
    start: () => setStarted(true), fail: () => setStatus('error'), retry: () => { setStatus('loading'); setAttempt((n) => n + 1); },
  };
  const home = route.page === 'home' || route.page === 'stage';
  const items = bag.reduce((n, i) => n + i.count, 0);

  const note = <Toast toast={toast} onClose={() => setToast(null)} />;

  return (
    <>
      <header className="bar" data-scrolled={scrolled || menu || undefined} onKeyDown={(e) => e.key === 'Escape' && setMenu(false)}>
        <Wordmark />
        <nav id="menu" aria-label="Shop" data-open={menu || undefined}>
          {[['all', 'Shop all'], ...kindsFor(sex).map(([id, k]) => [id, k.name])].map(([id, name]) => <a key={id} href={id === 'all' ? '#/shop' : `#/shop/${id}`} aria-current={route.kind === id ? 'page' : undefined} onClick={() => setMenu(false)}>{name}</a>)}
        </nav>
        <Segmented label="Model" value={sex} onChange={setSex} options={[['female', 'Women'], ['male', 'Men']]} />
        <button type="button" className="icon-button bag-button" aria-label={`Bag, ${items} ${items === 1 ? 'item' : 'items'}`} onClick={() => { setToast(null); setBagOpen(true); }}><ShoppingBag aria-hidden="true" />{items > 0 && <span key={items}>{items}</span>}</button>
        <button type="button" className="icon-button menu-button" aria-label="Menu" aria-expanded={menu} aria-controls="menu" onClick={() => setMenu(!menu)}>{menu ? <X aria-hidden="true" /> : <Menu aria-hidden="true" />}</button>
      </header>
      {home && <Home open={route.page === 'stage'} sex={sex} setSex={setSex} look={look} setLook={shop.setLook} body={body} />}
      {route.page === 'shop' && <Shop kind={route.kind} shop={shop} />}
      {route.page === 'product' && <Product id={productId} step={route.step} shop={shop} />}
      {route.page === 'design' && <Suspense fallback={null}><Design say={say} /></Suspense>}
      {!home && route.page !== 'product' && <footer className="container foot"><Wordmark />{IS_SAMPLE_DATA && <p>Demo store. Names, prices and garment measurements are samples.</p>}</footer>}
      <Bag open={bagOpen} onClose={() => setBagOpen(false)} bag={bag} setBag={setBag} sex={sex} onRemove={removeFromBag}>{bagOpen && note}</Bag>
      {!bagOpen && note}
    </>
  );
}
