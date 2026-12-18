// Pieces used by more than one page.
import { useEffect, useRef } from 'react';
import { Button } from '@astryxdesign/core/Button';
import { price, productOf } from './data/catalog.js';
import { colorName, getViewer, still } from './store.js';

export const Wordmark = () => <a className="wordmark" href="#/" aria-label="Fitting room, home"><span>Fitting</span><span>room</span></a>;

export const Sign = ({ plus }) => <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d={plus ? 'M7 2h2v5h5v2H9v5H7V9H2V7h5z' : 'M2 7h12v2H2z'} fill="currentColor" /></svg>;

export function Card({ product: p, sex }) {
  return (
    <a className="card" href={`#/product/${p.id}`}>
      <span className="card-image"><img src={still(`${sex}-${p.id}`)} alt="" width="640" height="800" loading="lazy" /></span>
      <span className="card-name"><strong>{p.name}</strong><span>{price(p.price)}</span></span>
      <span className="card-text">{p.text}</span>
      <span className="dots" aria-label={`${p.colors.length} colors`}>{p.colors.map(([n, c]) => <i key={n} style={{ '--swatch': c }} />)}</span>
    </a>
  );
}

// The place on the page where the 3D model is shown. The model itself is shared, so it keeps its clothes between pages.
export function Stage({ shop, film = false, label, onView, children }) {
  const box = useRef(null), { status, retry } = shop;
  useEffect(() => {
    let off = false, viewer; const el = box.current;
    getViewer().then((v) => { if (off) return; viewer = v; v.mount(el, { film }); v.onView = onView; shop.start(); }, () => !off && shop.fail());
    return () => { off = true; viewer?.unmount(el); };
  }, [film, shop.attempt]);
  return (
    <>
      <div ref={box} className="canvas" role="img" aria-label={label} />
      {(status === 'idle' || status === 'loading') && <p className="notice" role="status">Bringing the model in</p>}
      {status === 'error' && <div className="notice" role="alert"><p>The 3D model did not load. Check your connection, then try again.</p><Button label="Try again" onClick={retry} /></div>}
      {children}
    </>
  );
}

export function Bag({ open, onClose, bag, setBag, sex }) {
  const box = useRef(null), total = bag.reduce((n, i) => n + productOf(i.id).price * i.count, 0);
  useEffect(() => { if (open) box.current.showModal(); else box.current.close(); }, [open]);
  const count = (key, by) => setBag((b) => b.map((i) => (i.key === key ? { ...i, count: i.count + by } : i)).filter((i) => i.count > 0));
  return (
    <dialog ref={box} className="bag" aria-label="Your bag" onClose={onClose} onClick={(e) => e.target === box.current && onClose()}>
      <div className="bag-inside">
        <div className="bag-head"><h2>Your bag</h2><button type="button" className="text-button" onClick={onClose}>Close</button></div>
        {!bag.length ? <div className="bag-empty"><p>Nothing in here yet.</p><a className="button" href="#/shop" onClick={onClose}>Go to the shop</a></div> : (
          <>
            <ul>{bag.map((i) => {
              const p = productOf(i.id);
              return (
                <li key={i.key}>
                  <img src={still(`${i.sex ?? sex}-${i.id}`)} alt="" width="72" height="90" />
                  <div><strong>{p.name}</strong><span>{colorName(i)}, size {i.size}</span>{i.print && <span>Printed: {i.print.text}</span>}
                    <div className="count"><button type="button" aria-label={`One less ${p.name}`} onClick={() => count(i.key, -1)}><Sign /></button><output>{i.count}</output><button type="button" aria-label={`One more ${p.name}`} onClick={() => count(i.key, 1)}><Sign plus /></button></div>
                  </div>
                  <span>{price(p.price * i.count)}</span>
                </li>
              );
            })}</ul>
            <div className="bag-total"><span>Total</span><strong>{price(total)}</strong></div>
            <Button variant="primary" size="lg" width="100%" label="Check out" isDisabled />
            <p className="small">Checkout opens when the store goes live.</p>
          </>
        )}
      </div>
    </dialog>
  );
}
