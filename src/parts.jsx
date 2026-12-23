// Pieces used by more than one page.
import { useEffect, useRef, useState } from 'react';
import { Minus, Plus, ShoppingBag, Trash2, X } from 'lucide-react';
import { KINDS, colorsOf, price, productOf, tableOf } from './data/catalog.js';
import { checkFit, fitNote, recommend } from './fit.js';
import { colorName, getViewer, newItem, still } from './store.js';
import { Button, IconButton, SizeResult } from './ui.jsx';

export const Wordmark = () => <a className="wordmark" href="#/"><span aria-hidden="true" />TRY ON</a>;

// A small picture of one piece, taken from the 3D model.
export function Shot({ item, sex, ...rest }) {
  return <img src={still(`${sex}-${item.id}`)} alt="" {...rest} />;
}

// `selected`: the customer is trying this piece on right now.
export function Card({ product: p, sex, selected }) {
  const colors = colorsOf(p, sex), href = `#/product/${p.id}`;
  return (
    <article className="card" data-kind={p.kind} data-selected={selected || undefined} data-out={p.soldOut || undefined}>
      <span className="card-image"><Shot item={newItem(p.id, sex)} sex={sex} width="640" height="800" loading="lazy" />{p.soldOut && <span className="badge">Out of stock</span>}</span>
      <div className="card-name"><h3><a href={href}>{p.name}</a></h3><span>{price(p.price)}</span></div>
      <p className="small">{p.text}</p>
      <div className="card-end">
        <ul className="dots" aria-label="Colors">{colors.map(([n, c]) => <li key={n} style={{ '--swatch': c }}><span className="visually-hidden">{n}</span></li>)}</ul>
        {p.soldOut ? <Button size="sm" variant="secondary" disabled>Out of stock</Button> : <Button size="sm" variant="secondary" href={href} aria-label={`${selected ? 'Trying on' : 'Try on'} the ${p.name}`}>{selected ? 'Trying on' : 'Try on'}</Button>}
      </div>
    </article>
  );
}

// The recommendation for one product, with a way to the body page. Used beside the stage and on the product page.
export function YourSize({ shop, product, blank = false, action = true }) {
  const { sex, body, look } = shop, best = !blank && (look.known || !action) ? recommend(sex, tableOf(product), body) : null;
  return <SizeResult title={`Your size in ${KINDS[product.kind].name.toLowerCase().replace('t-', 'T-')}`} best={best} note={best && fitNote(checkFit(sex, tableOf(product), best.size, body))}
    action={action && <Button variant="secondary" href={`#/product/${product.id}/body`}>{best ? 'Change height and weight' : 'Find my size'}</Button>} />;
}

const KEYS = { ArrowLeft: (v) => v.turn(-1), ArrowRight: (v) => v.turn(1), '+': (v) => v.zoom(1), '=': (v) => v.zoom(1), '-': (v) => v.zoom(-1), Home: (v) => v.reset() };
// The place on the page where the 3D model is shown. The model itself is shared between pages.
export function Stage({ shop, film = false, label, onView, children }) {
  const box = useRef(null), { status, dressing, retry } = shop;
  useEffect(() => {
    let off = false, viewer; const el = box.current;
    getViewer().then((v) => { if (off) return; viewer = v; v.mount(el, { film }); v.onView = onView; shop.start(); }, () => !off && shop.fail());
    return () => { off = true; viewer?.unmount(el); };
  }, [film, shop.attempt]);
  const key = (e) => { if (KEYS[e.key] && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); getViewer().then(KEYS[e.key]); } };
  return (
    <>
      <div ref={box} className="canvas" role="img" aria-label={label} {...(!film && status === 'ready' && { tabIndex: 0, onKeyDown: key })} />
      {(status === 'idle' || status === 'loading') && <p className="notice" data-loading role="status">Bringing the model in</p>}
      {status === 'ready' && dressing && <p className="notice-small" role="status">Getting the piece ready</p>}
      {status === 'error' && <div className="notice" role="alert"><p>The 3D model did not load. Check your connection, then try again.</p><Button onClick={retry}>Try again</Button></div>}
      {children}
    </>
  );
}

export function Bag({ open, onClose, bag, setBag, sex, onRemove, children }) {
  const box = useRef(null), total = bag.reduce((n, i) => n + productOf(i.id).price * i.count, 0);
  useEffect(() => { if (open) box.current.showModal(); else box.current.close(); }, [open]);
  const count = (item, by) => (item.count + by < 1 ? onRemove(item) : setBag((b) => b.map((i) => (i.key === item.key ? { ...i, count: i.count + by } : i))));
  return (
    <dialog ref={box} className="bag" aria-labelledby="bag-title" onClose={onClose} onClick={(e) => e.target === box.current && onClose()}>
      <div className="bag-inside">
        <div className="bag-head"><h2 id="bag-title">Your bag</h2><IconButton label="Close bag" icon={X} onClick={onClose} /></div>
        {!bag.length ? <div className="bag-empty"><ShoppingBag aria-hidden="true" /><p>Your bag is empty.</p><Button href="#/shop" onClick={onClose}>Go to the shop</Button></div> : (
          <>
            <ul>{bag.map((i) => {
              const p = productOf(i.id);
              return (
                <li key={i.key}>
                  <span className="bag-image"><Shot item={i} sex={i.sex ?? sex} width="72" height="90" /></span>
                  <div><strong>{p.name}</strong><span>{colorName(i)}, size {i.size}</span>{i.print && <span>Printed: {i.print.text}</span>}
                    <div className="count"><IconButton label={`One less ${p.name}`} icon={Minus} onClick={() => count(i, -1)} /><output key={i.count}>{i.count}</output><IconButton label={`One more ${p.name}`} icon={Plus} onClick={() => count(i, 1)} /></div>
                  </div>
                  <div className="bag-end"><span>{price(p.price * i.count)}</span><IconButton label={`Remove ${p.name}`} icon={Trash2} onClick={() => onRemove(i)} /></div>
                </li>
              );
            })}</ul>
            <div className="bag-total" role="status"><span>Total</span><strong key={total}>{price(total)}</strong></div>
            <div><Button size="lg" className="wide" disabled aria-describedby="bag-note">Check out</Button><p className="small" id="bag-note">Checkout opens when the store goes live.</p></div>
          </>
        )}
      </div>
      {children}
    </dialog>
  );
}
