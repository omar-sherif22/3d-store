import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Maximize, Minus, Plus, RotateCcw, RotateCw } from 'lucide-react';
import { BODY_LIMITS, BODY_TYPES } from './data/body-model.js';
import { PRINT_MAX, PRINT_PLACES, cleanPrint, colorsOf, price, productOf, slotOf } from './data/catalog.js';
import { IS_SAMPLE_DATA, SIZES, SIZE_GUIDE, SIZE_NAMES } from './data/sizes.js';
import { checkFit, recommend, span } from './fit.js';
import { OutfitPicker, PhotoStage, Stage, YourSize } from './parts.jsx';
import { MODEL_PHOTO, colorName, getViewer, newItem, still } from './store.js';
import { Button, Dial, Field, IconButton, Segmented } from './ui.jsx';

const roomText = (a) => { const n = Math.abs(a.room).toFixed(0); return a.area === 'length' ? (n < 1 ? 'Ideal length' : `${n} cm ${a.room < 0 ? 'shorter' : 'longer'} than ideal`) : (n < 1 ? 'Same as your body' : `${n} cm ${a.room < 0 ? 'smaller than you' : 'of room'}`); };
const VIEWS = [['front', 'Front'], ['back', 'Back'], ['left', 'Left side'], ['right', 'Right side']];

export default function Product({ id, step, shop }) {
  const product = productOf(id), slot = slotOf(product), { sex, outfit, setOutfit, body, look, hood, setHood, status } = shop;
  const item = outfit[slot]?.id === id ? outfit[slot] : null, other = outfit[slot === 'top' ? 'bottom' : 'top'];
  const [view, setView] = useState('front'), [apart, setApart] = useState(false), [touched, setTouched] = useState(false), viewer = useRef(null);
  const best = recommend(sex, product.kind, body), size = item?.size ?? best.size, fit = checkFit(sex, product.kind, size, body), onBody = step === 'body';

  const in3D = sex === 'male'; // women are shown in photos

  useEffect(() => { if (in3D) getViewer().then((v) => { viewer.current = v; }, () => {}); }, [in3D]);
  useEffect(() => { setOutfit((o) => (o[slot]?.id === id ? o : { ...o, [slot]: newItem(id, sex) })); }, [id, sex]);
  useEffect(() => { shop.setBare(onBody); if (onBody) split(false); return () => shop.setBare(false); }, [onBody]);

  const change = (patch) => setOutfit((o) => ({ ...o, [slot]: { ...(o[slot]?.id === id ? o[slot] : newItem(id, sex)), ...patch } }));
  const split = (on) => { setApart(on); viewer.current?.setApart(on); if (on) setHood(false); };
  const seen = (name) => { setView(name); if (!name) setTouched(true); };
  const print = item?.print ?? { text: '', place: PRINT_PLACES[slot][0][0] }, done = (item ?? newItem(id, sex));
  // another top on a top's page (or pants on pants): that piece becomes the page
  const wear = (next) => { if (next !== id && slotOf(productOf(next)) === slot) location.hash = `#/product/${next}${onBody ? '/body' : ''}`; };

  return (
    <main className="product" data-photos={!in3D || undefined}>
      {!in3D ? <section className="stage" aria-label={onBody ? 'The model' : 'The outfit'} data-figure={onBody || undefined}>{onBody ? <img className="figure" {...MODEL_PHOTO} /> : <><div className="photo-room"><PhotoStage outfit={outfit} /></div><OutfitPicker shop={shop} onPick={wear} /></>}</section> : <section className="stage" aria-label="3D model">
        <Stage shop={shop} onView={seen} label={`${sex === 'male' ? 'Male' : 'Female'} model, ${look.height} cm tall${item && !onBody ? `, wearing the ${product.name} in size ${size}` : ''}. Drag or use the arrow keys to rotate.`}>
          {status === 'ready' && item && !onBody && !apart && <Callouts fit={fit} />}
          {status === 'ready' && !touched && <p className="hint" aria-hidden="true">Drag to rotate</p>}
        </Stage>
        <div className="controls">
          <div role="group" aria-label="Camera angle">{VIEWS.map(([v, label]) => <button key={v} type="button" aria-pressed={view === v} disabled={status !== 'ready'} onClick={() => viewer.current?.view(v)}>{label}</button>)}</div>
          <div role="group" aria-label="Rotate and zoom">{[['Rotate left', RotateCcw, (v) => v.turn(-1)], ['Rotate right', RotateCw, (v) => v.turn(1)], ['Zoom out', Minus, (v) => v.zoom(-1)], ['Zoom in', Plus, (v) => v.zoom(1)], ['Reset the view', Maximize, (v) => v.reset()]].map(([label, icon, run]) => <IconButton key={label} label={label} icon={icon} disabled={status !== 'ready'} onClick={() => viewer.current && run(viewer.current)} />)}</div>
        </div>
        {!onBody && status === 'ready' && (
          <div className="stage-actions">
            {outfit.top && productOf(outfit.top.id).kind === 'hoodie' && !apart && <Button aria-pressed={hood} onClick={() => setHood(!hood)}>{hood ? 'Put hood down' : 'Put hood up'}</Button>}
            <Button aria-pressed={apart} onClick={() => split(!apart)}>{apart ? 'Put back together' : 'Take apart'}</Button>
          </div>
        )}
      </section>}

      <aside className="panel">
        <Segmented label="Step" value={onBody ? 'body' : 'piece'} onChange={(s) => { location.hash = `#/product/${id}${s === 'body' ? '/body' : ''}`; }} options={[['piece', 'This piece'], ['body', 'Your body']]} />

        {onBody ? <YourBody shop={shop} product={product} /> : (
          <div className="sheet">
            <div className="title"><h1>{product.name}</h1><strong>{price(product.price)}</strong><p>{product.text}</p></div>

            <fieldset className="colors">
              <legend>Color: {colorName(done)}</legend>
              {colorsOf(product, sex).map(([name, hex]) => <label key={hex} style={{ '--swatch': hex }} title={name}><input type="radio" name="color" checked={done.color === hex} onChange={() => change({ color: hex })} /><span className="visually-hidden">{name}</span></label>)}
            </fieldset>

            <fieldset className="sizes">
              <legend>Size</legend>
              {SIZE_NAMES[sex].map((s) => {
                const g = SIZE_GUIDE[sex][s];
                return <label key={s} data-best={(look.known && s === best.size) || undefined}><input type="radio" name="size" checked={s === size} onChange={() => change({ size: s === best.size ? null : s })} /><strong>{s}</strong><small>{span(g.height)} cm</small><small>{span(g.weight)} kg</small></label>;
              })}
            </fieldset>

            <YourSize shop={shop} product={product} />

            <table className="fit" aria-live="polite">
              <caption>How size {size} fits {look.known ? 'you' : `at ${look.height} cm and ${look.weight} kg`}</caption>
              <thead className="visually-hidden"><tr><th scope="col">Area</th><th scope="col">Room</th><th scope="col">Fit</th></tr></thead>
              <tbody>{fit.map((a) => <tr key={a.area}><th scope="row">{a.name}</th><td>{roomText(a)}</td><td data-fit={a.verdict}>{a.verdict}</td></tr>)}</tbody>
            </table>

            <div className="personal">
              <Field label="Your initials or name (optional)" helper={`Printed on the fabric, up to ${PRINT_MAX} characters.${in3D ? '' : ' Not shown in the photo.'}`} autoComplete="off" value={print.text} onChange={(e) => { const text = cleanPrint(e.target.value); change({ print: text ? { ...print, text } : null }); }} />
              {print.text.trim() && slot === 'top' && <Segmented label="Where to print it" value={print.place} onChange={(place) => { change({ print: { ...print, place } }); if (in3D) viewer.current?.view(place === 'back' ? 'back' : 'front'); }} options={PRINT_PLACES.top} />}
            </div>

            <div className="buy"><Button size="lg" className="wide" disabled={product.soldOut} onClick={() => shop.addToBag({ ...done, size, sex, print: done.print?.text.trim() ? { ...done.print, text: done.print.text.trim() } : null })}>{product.soldOut ? 'Out of stock' : `Add to bag, ${price(product.price)}`}</Button></div>

            <details className="fold"><summary>Size guide<ChevronDown aria-hidden="true" /></summary><SizeGuide sex={sex} product={product} size={size} /></details>
            {in3D && (item ? <button type="button" className="text-button" onClick={() => { split(false); setHood(false); setOutfit((o) => ({ ...o, [slot]: null })); }}>Take it off</button>
              : <button type="button" className="text-button" onClick={() => change({})}>Put it on</button>)}
            {other && <p className="small">Worn with the <a href={`#/product/${other.id}`}>{productOf(other.id).name}</a>.</p>}
          </div>
        )}
      </aside>
    </main>
  );
}

// Height, weight and body type. They shape the 3D model (men) and decide the size (everyone).
function YourBody({ shop, product }) {
  const { sex, look, setLook, status } = shop, in3D = sex === 'male', [gaps, setGaps] = useState({});
  return (
    <div className="sheet">
      <div><h1>Your body</h1><p className="muted">No measuring. We work out the rest from typical body proportions.</p></div>
      <fieldset className="body-controls" disabled={in3D && (status === 'idle' || status === 'loading')}>
        <legend className="visually-hidden">Height, weight and body type</legend>
        {[['height', 'Height', 'cm'], ['weight', 'Weight', 'kg']].map(([key, label, unit]) => (
          <Dial key={sex + key} label={label} unit={unit} limits={BODY_LIMITS[key]} value={look[key]} onChange={(n) => setLook({ [key]: n })} onGap={(on) => setGaps((g) => ({ ...g, [key]: on }))} />
        ))}
        {in3D ? (
          <fieldset className="bodies" role="radiogroup">
            <legend>Body type</legend>
            {BODY_TYPES.map((t) => <label key={t.id}><input type="radio" name="body" checked={look.type === t.id} onChange={() => setLook({ type: t.id })} /><img src={still(`male-body-${t.id}`)} alt="" width="400" height="400" /><strong>{t.name}</strong><small>{t.note}</small></label>)}
          </fieldset>
        ) : <Segmented label="Body type" showLabel value={look.type} onChange={(type) => setLook({ type })} options={BODY_TYPES.map((t) => [t.id, t.name])} />}
        <p className="small">{in3D ? 'The model is a close approximation, not a scan of you.' : 'Your size updates live. The model photo stays the same.'}</p>
      </fieldset>
      <div className="dock"><YourSize shop={shop} product={product} blank={Object.values(gaps).some(Boolean)} action={false} /></div>
      <Button size="lg" className="wide" href={`#/product/${product.id}`} onClick={() => setLook({})}>Try on the {product.name}</Button>
    </div>
  );
}

function SizeGuide({ sex, product, size }) {
  const rows = SIZES[sex][product.kind], areas = Object.keys(rows.M), guide = SIZE_GUIDE[sex], Row = ({ s, children }) => <tr aria-current={s === size || undefined}><th scope="row">{s}</th>{children}</tr>;
  return (
    <div className="guide">
      <table><caption>{sex === 'male' ? 'Men' : 'Women'}, by height and weight</caption>
        <thead><tr><th scope="col">Size</th><th scope="col">Height</th><th scope="col">Weight</th></tr></thead>
        <tbody>{SIZE_NAMES[sex].map((s) => <Row key={s} s={s}><td>{guide[s].height[1] === Infinity ? `${guide[s].height[0]} cm and up` : `${span(guide[s].height)} cm`}</td><td>{span(guide[s].weight)} kg</td></Row>)}</tbody></table>
      <div className="wide-table" tabIndex={0} role="region" aria-label="Garment measurements">
        <table><caption>The garment itself, in cm.{IS_SAMPLE_DATA && <strong> Sample data, not final sizes.</strong>}</caption>
          <thead><tr><th scope="col">Size</th>{areas.map((a) => <th key={a} scope="col">{a[0].toUpperCase() + a.slice(1)}</th>)}</tr></thead>
          <tbody>{SIZE_NAMES[sex].map((s) => <Row key={s} s={s}>{areas.map((a) => <td key={a}>{rows[s][a]}</td>)}</Row>)}</tbody></table>
      </div>
    </div>
  );
}

// Fit verdicts pinned beside the model at the height they describe. The same facts are in the panel table.
function Callouts({ fit }) {
  const box = useRef(null);
  useEffect(() => {
    let v, off = false;
    getViewer().then((x) => {
      if (off) return; v = x;
      v.onFrame = () => {
        if (!v.char?.warp) return;
        let last = -Infinity; const spots = v.fitSpots(fit.map((a) => a.area));
        fit.map((a, i) => [i, spots[i]]).sort((a, b) => a[1].y - b[1].y).forEach(([i, s]) => {
          const el = box.current?.children[i]; if (!el) return;
          const y = Math.max(s.y, last + 46); last = y;
          el.style.transform = `translate(${s.x}px, ${y}px)`; el.style.opacity = s.y < 70 || y > s.h - 110 ? 0 : 1;
        });
      };
    }, () => {});
    return () => { off = true; if (v) v.onFrame = null; };
  }, [fit]);
  return <div className="callouts" ref={box} aria-hidden="true">{fit.map((a) => <div key={a.area} data-fit={a.verdict}><span>{a.name}</span><strong>{a.verdict}</strong></div>)}</div>;
}
