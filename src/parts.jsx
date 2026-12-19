// Pieces used by more than one page.
import { useEffect, useRef, useState } from 'react';
import { Button } from '@astryxdesign/core/Button';
import { colorsOf, photoName, photoOfPiece, price, productOf, productsFor, slotOf } from './data/catalog.js';
import { colorName, getViewer, newItem, photo, still } from './store.js';

export const Wordmark = () => <a className="wordmark" href="#/" aria-label="Fitting room, home"><span>Fitting</span><span>room</span></a>;

export const Sign = ({ plus }) => <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d={plus ? 'M7 2h2v5h5v2H9v5H7V9H2V7h5z' : 'M2 7h12v2H2z'} fill="currentColor" /></svg>;

// A small picture of one piece: the photo when there is one, cropped to the piece, otherwise the 3D still.
export function Shot({ item, sex, ...rest }) {
  const name = sex === 'female' && photoOfPiece(item);
  return <img src={name ? photo(name) : still(`${sex}-${item.id}`)} data-crop={name ? slotOf(productOf(item.id)) : undefined} alt="" {...rest} />;
}

export function Card({ product: p, sex }) {
  const colors = colorsOf(p, sex);
  return (
    <a className="card" href={`#/product/${p.id}`}>
      <span className="card-image"><Shot item={newItem(p.id, sex)} sex={sex} width="640" height="800" loading="lazy" /></span>
      <span className="card-name"><strong>{p.name}</strong><span>{price(p.price)}</span></span>
      <span className="card-text">{p.text}</span>
      <span className="dots" aria-label={colors.length === 1 ? '1 color' : `${colors.length} colors`}>{colors.map(([n, c]) => <i key={n} style={{ '--swatch': c }} />)}</span>
    </a>
  );
}

const pieceName = (p, color) => (p.kind === 'pants' ? color : `${color} ${p.kind}`);
const WOMEN = productsFor('female').flatMap((p) => p.photos.map(([name, hex]) => ({ slot: slotOf(p), name: pieceName(p, name), item: newItem(p.id, 'female'), id: p.id, color: hex })));
const OUTFITS = WOMEN.filter((t) => t.slot === 'top').flatMap((top) => WOMEN.filter((b) => b.slot === 'bottom').map((bottom) => ({ name: photoName({ top, bottom }), alt: `Model wearing the ${top.name.toLowerCase()} with ${bottom.name.toLowerCase()} pants` })));

// Women: all six photos lie on top of each other, so a change is a crossfade and never a wait.
export function PhotoStage({ outfit }) {
  const want = photoName(outfit), [shown, setShown] = useState(want), box = useRef(null);
  useEffect(() => { // on a slow connection the old photo stays until the new one is here
    let off = false;
    box.current.querySelector(`[data-name="${want}"]`).decode().catch(() => {}).then(() => !off && setShown(want));
    return () => { off = true; };
  }, [want]);
  return (
    <div className="studio"><div className="photo" ref={box}>
      {OUTFITS.map(({ name, alt }) => <img key={name} data-name={name} data-on={name === shown || undefined} src={photo(name)} alt={name === shown ? alt : ''} width="648" height="864" decoding="sync" fetchPriority={name === want ? 'high' : 'low'} />)}
    </div></div>
  );
}

// Women: pick a top and pants. `named` adds the name and price of the piece that is on.
export function Tray({ shop, named, onPick }) {
  const { outfit, setOutfit } = shop;
  const pick = ({ slot, id, color }) => { setOutfit((o) => ({ ...o, [slot]: { ...(o[slot].id === id ? o[slot] : newItem(id, 'female')), color } })); onPick?.(id); };
  return (
    <div className="tray">
      {[['top', 'Top'], ['bottom', 'Pants']].map(([slot, label]) => {
        const on = productOf(outfit[slot].id);
        return (
          <div key={slot} role="group" aria-label={label}>
            {named ? <p className="tray-name"><a href={`#/product/${on.id}`}>{on.name}</a><span>{price(on.price)}</span></p> : <p className="tray-label">{label}</p>}
            <div className="tray-row">{WOMEN.filter((w) => w.slot === slot).map((w) => (
              <button key={w.color} type="button" aria-pressed={outfit[slot].id === w.id && outfit[slot].color === w.color} onClick={() => pick(w)}><span><Shot item={w} sex="female" width="648" height="864" /></span>{w.name}</button>
            ))}</div>
          </div>
        );
      })}
    </div>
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
                  <span className="bag-image"><Shot item={i} sex={i.sex ?? sex} width="72" height="90" /></span>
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
