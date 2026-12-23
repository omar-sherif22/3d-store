import { useEffect, useRef, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { BODY_LIMITS } from './data/body-model.js';
import { SHOE_SIZES } from './data/sizes.js';
import { pieceOf, price } from './data/stage.js';
import { checkFit, fitNote, recommend } from './fit.js';
import { Model, usePhone } from './parts.jsx';
import { outfitItems, picture, totalOf } from './store.js';
import { Button, Segmented } from './ui.jsx';

const TYPES = [['slim', 'Slim'], ['regular', 'Normal'], ['muscular', 'Muscle']];

// The body, and nothing but the body: height, weight, build, and the size of everything that is being worn.
export default function Fit({ shop }) {
  const { sex, look, setLook, body, outfit, shoeSize, setShoeSize, add } = shop, phone = usePhone();
  const root = useRef(null), ask = useRef(null), stop = useRef(null), [asking, setAsking] = useState(false);
  const items = outfitItems(sex, outfit, body, shoeSize), open = items.find((i) => !i.size);

  // the entrance lives in its own file, so another one can take its place
  const enter = (viewer) => { viewer.view('all'); import('./home/fit-motion.js').then(({ fitEntrance }) => { if (root.current) stop.current = fitEntrance({ viewer, root: root.current }); }, () => {}); };
  useEffect(() => () => stop.current?.(), []);
  const addAll = () => {
    if (open) { setAsking(true); ask.current?.focus(); return; }
    add(items, `The whole outfit, ${items.length} ${items.length === 1 ? 'piece' : 'pieces'}, is in your bag.`);
  };

  return (
    <main className="fit-page" ref={root}>
      <Model shop={shop} pose={{ walk: false, sway: 0.22, shift: phone ? [0, 0.205] : [0, 0], back: phone ? 1.24 : 1 }} onViewer={enter} label={`${sex === 'male' ? 'Man' : 'Woman'}, ${look.height} cm and ${look.weight} kg, standing in the outfit you built. Drag to turn.`} />
      <a className="fit-back" data-enter="left" href="#/stage"><ArrowLeft aria-hidden="true" />Back to the stage</a>
      <section className="fit-body" aria-label="Your body">
        <h1 data-enter="left">Your fit</h1>
        {[['height', 'Height', 'cm'], ['weight', 'Weight', 'kg']].map(([key, name, unit]) => {
          const [min, max] = BODY_LIMITS[key], value = look[key];
          return <label key={key} data-enter="left"><span>{name}</span><output>{value}<small>{unit}</small></output><input type="range" min={min} max={max} value={value} aria-valuetext={`${value} ${unit}`} style={{ '--filled': `${((value - min) / (max - min)) * 100}%` }} onChange={(e) => setLook({ [key]: +e.target.value })} /></label>;
        })}
        <div data-enter="left"><Segmented showLabel label="Build" value={look.type} onChange={(type) => setLook({ type })} options={TYPES} /></div>
      </section>
      <section className="fit-sizes" aria-label="Your sizes">
        <h2 data-enter="right">Your sizes</h2>
        {!items.length && <p data-enter="right">Nothing is being worn yet. Go back to the stage and pick a few pieces.</p>}
        <ul>{items.map(({ id, size }) => {
          const p = pieceOf(id), best = p.table && recommend(sex, p.table, body);
          return (
            <li key={id} data-enter="right">
              <img src={picture(id, 'card')} alt="" width="56" height="56" />
              <div><strong>{p.name}</strong>{best ? <span>{best.sure ? fitNote(checkFit(sex, p.table, size, body)) : best.why}</span> : <label htmlFor="shoe-size">{asking && !size ? 'Pick your shoe size first' : 'EU size'}</label>}</div>
              {best ? <b key={size} aria-live="polite">{size}</b> : (
                <select id="shoe-size" ref={ask} value={size ?? ''} data-asking={(asking && !size) || undefined} aria-invalid={(asking && !size) || undefined} onChange={(e) => { setShoeSize(e.target.value); setAsking(false); }}>
                  <option value="" disabled>Size</option>{Object.entries(SHOE_SIZES[sex]).map(([s, cm]) => <option key={s} value={s}>{s} ({cm} cm)</option>)}
                </select>
              )}
            </li>
          );
        })}</ul>
        {items.length > 0 && <div className="fit-buy" data-enter="right"><Button size="lg" className="wide" onClick={addAll}>Add the whole outfit to the bag</Button><p className="small">{items.length} {items.length === 1 ? 'piece' : 'pieces'}, {price(totalOf(items))}</p></div>}
      </section>
    </main>
  );
}
