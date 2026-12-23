// Pieces used by more than one page.
import { useEffect, useRef, useState } from 'react';
import { Minus, Plus, ShoppingBag, Trash2, X } from 'lucide-react';
import { PRICES, pieceOf, price } from './data/stage.js';
import { getViewer, picture, totalOf } from './store.js';
import { Button, IconButton } from './ui.jsx';

export const Wordmark = () => <a className="wordmark" href="#/"><span aria-hidden="true" />TRY ON</a>;

const small = matchMedia('(max-width: 759px)');
export function usePhone() {
  const [phone, setPhone] = useState(small.matches);
  useEffect(() => { const on = () => setPhone(small.matches); small.addEventListener('change', on); return () => small.removeEventListener('change', on); }, []);
  return phone;
}

// The place on a page where the 3D person stands. There is one person and one picture for the whole site; the pages pass it on.
// `pose`: { walk, sway, shift, focus }, see three/viewer.js. `onViewer` gets the viewer once it is here.
export function Model({ shop, pose, label, onViewer }) {
  const box = useRef(null), { status, attempt } = shop, now = useRef(pose); now.current = pose;
  useEffect(() => {
    let off = false, viewer; const el = box.current;
    getViewer().then((v) => { if (off) return; viewer = v; v.mount(el, now.current); shop.start(); onViewer?.(v); }, () => !off && shop.fail());
    return () => { off = true; viewer?.unmount(el); };
  }, [attempt]);
  const { walk, sway } = pose, [x, y] = pose.shift ?? [0, 0];
  useEffect(() => { let off = false; if (status === 'ready') getViewer().then((v) => !off && v.pose(now.current)); return () => { off = true; }; }, [walk, sway, x, y]);
  return (
    <>
      <div ref={box} className="model" role="img" aria-label={label} />
      {(status === 'idle' || status === 'loading') && <p className="model-note" role="status"><span className="model-ring" aria-hidden="true" />Bringing the model in</p>}
      {status === 'error' && <div className="model-note" role="alert"><p>The 3D model did not load. Check your connection, then try again. The shop still works.</p><Button onClick={shop.retry}>Try again</Button></div>}
    </>
  );
}

export function Bag({ open, onClose, bag, setBag, onRemove, children }) {
  const box = useRef(null);
  useEffect(() => { if (open) box.current.showModal(); else box.current.close(); }, [open]);
  const count = (item, by) => (item.count + by < 1 ? onRemove(item) : setBag((b) => b.map((i) => (i.key === item.key ? { ...i, count: i.count + by } : i))));
  return (
    <dialog ref={box} className="bag" aria-labelledby="bag-title" onClose={onClose} onClick={(e) => e.target === box.current && onClose()}>
      <div className="bag-inside">
        <div className="bag-head"><h2 id="bag-title">Your bag</h2><IconButton label="Close bag" icon={X} onClick={onClose} /></div>
        {!bag.length ? <div className="bag-empty"><ShoppingBag aria-hidden="true" /><p>Your bag is empty.</p><Button href="#/stage" onClick={onClose}>Build an outfit</Button><Button variant="quiet" href="#/shop" onClick={onClose}>Shop all</Button></div> : (
          <>
            <ul>{bag.map((i) => {
              const p = pieceOf(i.id);
              return (
                <li key={i.key}>
                  <a className="thumb" href={`#/product/${i.id}`} onClick={onClose} aria-label={p.name}><img src={picture(i.id, 'card')} alt="" width="84" height="84" /></a>
                  <div><strong>{p.name}</strong><span>{i.sex === 'male' ? 'Men' : 'Women'}, size {i.size}</span>
                    <div className="count"><IconButton label={`One less ${p.name}`} icon={Minus} onClick={() => count(i, -1)} /><output>{i.count}</output><IconButton label={`One more ${p.name}`} icon={Plus} onClick={() => count(i, 1)} /></div>
                  </div>
                  <div className="bag-end"><span>{price(PRICES[i.id] * i.count)}</span><IconButton label={`Remove ${p.name}`} icon={Trash2} onClick={() => onRemove(i)} /></div>
                </li>
              );
            })}</ul>
            <div className="bag-total" role="status"><span>Total</span><strong>{price(totalOf(bag))}</strong></div>
            <div><Button size="lg" className="wide" disabled aria-describedby="bag-note">Check out</Button><p className="small" id="bag-note">Checkout opens when the store goes live.</p></div>
          </>
        )}
      </div>
      {children}
    </dialog>
  );
}
