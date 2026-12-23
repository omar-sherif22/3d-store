import { useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Menu, ShoppingBag, X } from 'lucide-react';
import { measure } from './data/body-model.js';
import { IS_SAMPLE_DATA } from './data/sizes.js';
import { KINDS, PRICES_ARE_SAMPLES, isFor, kindOf, pieceOf } from './data/stage.js';
import Fit from './Fit.jsx';
import Home from './Home.jsx';
import Product from './Product.jsx';
import Shop from './Shop.jsx';
import { Bag, Wordmark } from './parts.jsx';
import { addToBag, getViewer, recall, remember } from './store.js';
import { Segmented, Toast } from './ui.jsx';

// #/ the opening, #/stage trying on, #/fit the body, #/shop and #/shop/<kind>, #/product/<id>
const readRoute = () => {
  const [page, id] = location.hash.replace(/^#\/?/, '').split('/');
  if (page === 'product' && pieceOf(id)) return { page, id };
  if (page === 'stage' || page === 'fit') return { page };
  return page === 'shop' || page === 'product' ? { page: 'shop', kind: KINDS.find((k) => k.id === id)?.id ?? 'all' } : { page: 'home' };
};
const TITLES = { home: 'Try On', stage: 'The stage, Try On', fit: 'Your fit, Try On' };
const onStage = (page) => page === 'home' || page === 'stage' || page === 'fit'; // these three pass the same person on, so nothing fades between them
const other = { male: 'female', female: 'male' };

export default function App() {
  const [route, setRoute] = useState(readRoute), here = useRef(route), [saved] = useState(recall);
  const [sex, setSex] = useState(() => { const p = pieceOf(route.id); return p && !isFor(p, saved.sex) ? other[saved.sex] : saved.sex; }); // a link to a piece cut for one of the two shows it on that person
  const [who, setWho] = useState(saved.who), [bodies, setBodies] = useState(saved.bodies), [outfits, setOutfits] = useState(saved.outfits), [shoes, setShoes] = useState(saved.shoes), [bag, setBag] = useState(saved.bag);
  const [bagOpen, setBagOpen] = useState(false), [toast, setToast] = useState(null), [menu, setMenu] = useState(false), [scrolled, setScrolled] = useState(false);
  const [started, setStarted] = useState(false), [status, setStatus] = useState('idle'), [attempt, setAttempt] = useState(0);
  const say = (kind, text, action) => setToast({ id: Math.random(), kind, text, action });
  const look = bodies[sex], outfit = outfits[sex], body = useMemo(() => measure(sex, look), [sex, look]), piece = pieceOf(route.id);

  useEffect(() => {
    const go = () => {
      const next = readRoute(), was = here.current; here.current = next;
      const show = () => { flushSync(() => { setRoute(next); setMenu(false); const p = pieceOf(next.id); if (p) setSex((s) => (isFor(p, s) ? s : other[s])); }); if (next.page !== was.page || next.id !== was.id) scrollTo(0, 0); };
      if ((next.page !== was.page || next.id !== was.id) && !(onStage(next.page) && onStage(was.page)) && document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches) document.startViewTransition(show); else show();
    };
    const roll = () => setScrolled(scrollY > 8);
    addEventListener('hashchange', go); addEventListener('scroll', roll, { passive: true }); roll();
    return () => { removeEventListener('hashchange', go); removeEventListener('scroll', roll); };
  }, []);
  useEffect(() => { document.title = piece ? `${piece.name}, Try On` : TITLES[route.page] ?? `${KINDS.find((k) => k.id === route.kind)?.name ?? 'Shop all'}, Try On`; }, [route]);
  useEffect(() => { document.documentElement.dataset.page = route.page; }, [route.page]);
  const saves = useRef(true);
  useEffect(() => { const ok = remember({ sex, who, bodies, outfits, shoes, bag }); if (!ok && saves.current && bag.length) { saves.current = false; say('error', 'This browser will not save your bag. It is gone when you close the page.'); } }, [sex, who, bodies, outfits, shoes, bag]);

  // ----- the 3D person follows the choices. A product page shows its piece over the outfit without changing the outfit, and takes off what would hide it: a jacket over a top, wide trousers over shoes. -----
  const shown = useMemo(() => (piece ? { ...outfit, ...(piece.slot === 'top' && { outer: null }), ...(piece.slot === 'shoes' && { bottom: null }), [piece.slot]: piece.id } : outfit), [outfit, piece]);
  useEffect(() => {
    if (!started) return;
    let off = false;
    getViewer().then((v) => v.show({ ...look, sex, who: who[sex] }, shown)).then((done) => { if (done && !off) setStatus('ready'); }, () => !off && setStatus('error'));
    return () => { off = true; };
  }, [started, sex, who, look, shown, attempt]);

  const add = (items, text) => { setBag((b) => addToBag(b, items)); say('success', text, ['View bag', () => setBagOpen(true)]); };
  const removeFromBag = (item) => {
    const at = bag.findIndex((i) => i.key === item.key); setBag((b) => b.filter((i) => i.key !== item.key));
    say('info', `${pieceOf(item.id).name} removed.`, ['Undo', () => setBag((b) => (b.some((i) => i.key === item.key) ? b : b.toSpliced(at, 0, item)))]);
  };
  const pickSex = (s) => { setSex(s); if (piece && !isFor(piece, s)) location.hash = `#/shop/${kindOf(piece).id}`; };
  const shop = {
    sex, setSex: pickSex, who: who[sex], setWho: (id) => setWho((w) => ({ ...w, [sex]: id })), look, body, outfit, shoeSize: shoes[sex], status, attempt, add,
    wear: (p, on = true) => setOutfits((o) => ({ ...o, [sex]: { ...o[sex], [p.slot]: on ? p.id : null } })),
    setLook: (patch) => setBodies((b) => ({ ...b, [sex]: { ...b[sex], ...patch, known: true } })), setShoeSize: (size) => setShoes((s) => ({ ...s, [sex]: size })),
    start: () => setStarted(true), fail: () => setStatus('error'), retry: () => { setStatus('loading'); setAttempt((n) => n + 1); },
  };
  const items = bag.reduce((n, i) => n + i.count, 0), note = <Toast toast={toast} onClose={() => setToast(null)} />;
  const links = [['stage', '#/stage', 'The stage'], ['all', '#/shop', 'Shop all'], ...KINDS.map((k) => [k.id, `#/shop/${k.id}`, k.name])];

  return (
    <>
      {route.page !== 'home' && <header className="bar" data-scrolled={scrolled || menu || undefined} onKeyDown={(e) => e.key === 'Escape' && setMenu(false)}>
        <Wordmark />
        <nav id="menu" aria-label="Main" data-open={menu || undefined}>{links.map(([id, href, name]) => <a key={id} href={href} aria-current={(route.kind ?? route.page) === id ? 'page' : undefined} onClick={() => setMenu(false)}>{name}</a>)}</nav>
        <Segmented label="Model" value={sex} onChange={pickSex} options={[['female', 'Women'], ['male', 'Men']]} />
        <button type="button" className="icon-button bag-button" aria-label={`Bag, ${items} ${items === 1 ? 'item' : 'items'}`} onClick={() => { setToast(null); setBagOpen(true); }}><ShoppingBag aria-hidden="true" />{items > 0 && <span key={items}>{items}</span>}</button>
        <button type="button" className="icon-button menu-button" aria-label="Menu" aria-expanded={menu} aria-controls="menu" onClick={() => setMenu(!menu)}>{menu ? <X aria-hidden="true" /> : <Menu aria-hidden="true" />}</button>
      </header>}
      {(route.page === 'home' || route.page === 'stage') && <Home open={route.page === 'stage'} shop={shop} />}
      {route.page === 'fit' && <Fit shop={shop} />}
      {route.page === 'shop' && <Shop kind={route.kind} shop={shop} />}
      {route.page === 'product' && <Product key={route.id + sex} piece={piece} shop={shop} />}
      {route.page === 'shop' && <footer className="container foot"><Wordmark />{(IS_SAMPLE_DATA || PRICES_ARE_SAMPLES) && <p>Demo store. Prices and garment measurements are samples.</p>}</footer>}
      <Bag open={bagOpen} onClose={() => setBagOpen(false)} bag={bag} setBag={setBag} onRemove={removeFromBag}>{bagOpen && note}</Bag>
      {!bagOpen && note}
    </>
  );
}
