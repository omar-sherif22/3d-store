import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Maximize, Minus, Plus, RotateCcw, RotateCw } from 'lucide-react';
import { BODY_LIMITS } from './data/body-model.js';
import { PRINT_MAX, PRINT_PLACES, cleanPrint, colorsOf, price, productOf, slotOf, tableOf } from './data/catalog.js';
import { IS_SAMPLE_DATA, SHOE_SIZES, SIZES, SIZE_GUIDE, SIZE_NAMES } from './data/sizes.js';
import { checkFit, recommend, span } from './fit.js';
import { Stage, YourSize } from './parts.jsx';
import { colorName, getViewer, newItem, still } from './store.js';
import { Button, Dial, Field, IconButton, Segmented } from './ui.jsx';

const roomText = (a) => { const n = Math.abs(a.room).toFixed(0); return a.area === 'length' ? (n < 1 ? 'Ideal length' : `${n} cm ${a.room < 0 ? 'shorter' : 'longer'} than ideal`) : (n < 1 ? 'Same as your body' : `${n} cm ${a.room < 0 ? 'smaller than you' : 'of room'}`); };
// the customer picks from pictures of the three 3D bodies; the ids are the size logic's body types
const TYPES = [['regular', 'Normal', 'Average build'], ['slim', 'Slim', 'Narrow and lean'], ['muscular', 'Muscle', 'Broad, athletic']];
const VIEWS = [['front', 'Front'], ['back', 'Back'], ['left', 'Left side'], ['right', 'Right side']];

export default function Product({ id, step, shop }) {
  const product = productOf(id), slot = slotOf(product), { sex, outfit, setOutfit, body, look, status } = shop;
  const item = outfit[slot]?.id === id ? outfit[slot] : null, others = Object.entries(outfit).filter(([s, i]) => s !== slot && i).map(([, i]) => i), shoe = slot === 'shoes';
  const [view, setView] = useState('front'), [touched, setTouched] = useState(false), [hood, setHood] = useState(false), viewer = useRef(null);
  const best = shoe ? null : recommend(sex, tableOf(product), body), size = item?.size ?? best?.size, fit = shoe ? [] : checkFit(sex, tableOf(product), size, body), onBody = step === 'body';

  useEffect(() => { getViewer().then((v) => { viewer.current = v; }, () => {}); }, []);
  useEffect(() => { getViewer().then((v) => v.setHood(hood), () => {}); return () => { getViewer().then((v) => v.setHood(false), () => {}); }; }, [hood]);
  useEffect(() => { if (product.kind !== 'hoodie') setHood(false); }, [id]);
  useEffect(() => { setOutfit((o) => (o[slot]?.id === id ? o : { ...o, [slot]: newItem(id, sex) })); }, [id, sex]);

  const change = (patch) => setOutfit((o) => ({ ...o, [slot]: { ...(o[slot]?.id === id ? o[slot] : newItem(id, sex)), ...patch } }));
  const seen = (name) => { setView(name); if (!name) setTouched(true); };
  const print = item?.print ?? { text: '', place: PRINT_PLACES[slot]?.[0][0] }, done = (item ?? newItem(id, sex));

  return (
    <main className="product">
      <section className="stage" data-kind={product.kind} aria-label="3D model">
        <Stage shop={shop} onView={seen} label={`${sex === 'male' ? 'Male' : 'Female'} model, ${look.height} cm tall, wearing the ${product.name}. Drag or use the arrow keys to rotate.`}>
          {status === 'ready' && !touched && <p className="hint" aria-hidden="true">Drag to rotate</p>}
        </Stage>
        <div className="controls">
          <div role="group" aria-label="Camera angle">{VIEWS.map(([v, label]) => <button key={v} type="button" aria-pressed={view === v} disabled={status !== 'ready'} onClick={() => viewer.current?.view(v)}>{label}</button>)}</div>
          {product.kind === 'hoodie' && <div className="hood"><button type="button" aria-pressed={hood} disabled={status !== 'ready'} onClick={() => setHood(!hood)}>Hood up</button></div>}
          <div role="group" aria-label="Rotate and zoom">{[['Rotate left', RotateCcw, (v) => v.turn(-1)], ['Rotate right', RotateCw, (v) => v.turn(1)], ['Zoom out', Minus, (v) => v.zoom(-1)], ['Zoom in', Plus, (v) => v.zoom(1)], ['Reset the view', Maximize, (v) => v.reset()]].map(([label, icon, run]) => <IconButton key={label} label={label} icon={icon} disabled={status !== 'ready'} onClick={() => viewer.current && run(viewer.current)} />)}</div>
        </div>
      </section>

      <aside className="panel">
        <Segmented label="Step" value={onBody ? 'body' : 'piece'} onChange={(s) => { location.hash = `#/product/${id}${s === 'body' ? '/body' : ''}`; }} options={[['piece', 'This piece'], ['body', 'Your body']]} />

        {onBody ? <YourBody shop={shop} product={product} /> : (
          <div className="sheet">
            <div className="title"><h1>{product.name}</h1><strong>{price(product.price)}</strong><p>{product.text}</p></div>

            <fieldset className="colors">
              <legend>Color: {colorName(done)}</legend>
              {colorsOf(product, sex).map(([name, hex]) => <label key={hex} style={{ '--swatch': hex }} title={name}><input type="radio" name="color" checked={done.color === hex} onChange={() => change({ color: hex })} /><span className="visually-hidden">{name}</span></label>)}
            </fieldset>

            <fieldset className="sizes" data-shoes={shoe || undefined}>
              <legend>Size</legend>
              {shoe ? Object.entries(SHOE_SIZES[sex]).map(([s, cm]) => <label key={s}><input type="radio" name="size" checked={s === size} onChange={() => change({ size: s })} /><strong>{s}</strong><small>{cm} cm</small></label>) : SIZE_NAMES[sex].map((s) => {
                const g = SIZE_GUIDE[sex][s];
                return <label key={s} data-best={(look.known && s === best.size) || undefined}><input type="radio" name="size" checked={s === size} onChange={() => change({ size: s === best.size ? null : s })} /><strong>{s}</strong><small>{span(g.height)} cm</small><small>{span(g.weight)} kg</small></label>;
              })}
            </fieldset>

            {shoe && <p className="small">EU sizes. The small number is your foot from heel to toe.</p>}
            {!shoe && <><YourSize shop={shop} product={product} />

            <table className="fit" aria-live="polite">
              <caption>How size {size} fits {look.known ? 'you' : `at ${look.height} cm and ${look.weight} kg`}</caption>
              <thead className="visually-hidden"><tr><th scope="col">Area</th><th scope="col">Room</th><th scope="col">Fit</th></tr></thead>
              <tbody>{fit.map((a) => <tr key={a.area}><th scope="row">{a.name}</th><td>{roomText(a)}</td><td data-fit={a.verdict}>{a.verdict}</td></tr>)}</tbody>
            </table>

            <div className="personal">
              <Field label="Your initials or name (optional)" helper={`Printed on the fabric, up to ${PRINT_MAX} characters. Not shown on the model.`} autoComplete="off" value={print.text} onChange={(e) => { const text = cleanPrint(e.target.value); change({ print: text ? { ...print, text } : null }); }} />
              {print.text.trim() && slot === 'top' && <Segmented label="Where to print it" value={print.place} onChange={(place) => { change({ print: { ...print, place } }); }} options={PRINT_PLACES.top} />}
            </div></>}

            <div className="buy"><Button size="lg" className="wide" disabled={product.soldOut || !size} onClick={() => shop.addToBag({ ...done, size, sex, print: done.print?.text.trim() ? { ...done.print, text: done.print.text.trim() } : null })}>{product.soldOut ? 'Out of stock' : !size ? 'Pick a size first' : `Add to bag, ${price(product.price)}`}</Button></div>

            {!shoe && <details className="fold"><summary>Size guide<ChevronDown aria-hidden="true" /></summary><SizeGuide sex={sex} product={product} size={size} /></details>}
            <p className="small">Worn with the {others.map((o, i) => <span key={o.id}>{i > 0 && ' and the '}<a href={`#/product/${o.id}`}>{productOf(o.id).name}</a></span>)}.</p>
          </div>
        )}
      </aside>
    </main>
  );
}

// Height, weight and body type. They pick and scale the 3D model (men) and decide the size (everyone).
function YourBody({ shop, product }) {
  const { sex, look, setLook, status } = shop, [gaps, setGaps] = useState({});
  return (
    <div className="sheet">
      <div><h1>Your body</h1><p className="muted">No measuring. We work out the rest from typical body proportions.</p></div>
      <fieldset className="body-controls" disabled={status === 'idle' || status === 'loading'}>
        <legend className="visually-hidden">Height, weight and body type</legend>
        {[['height', 'Height', 'cm'], ['weight', 'Weight', 'kg']].map(([key, label, unit]) => (
          <Dial key={sex + key} label={label} unit={unit} limits={BODY_LIMITS[key]} value={look[key]} onChange={(n) => setLook({ [key]: n })} onGap={(on) => setGaps((g) => ({ ...g, [key]: on }))} />
        ))}
        <fieldset className="bodies" role="radiogroup">
          <legend>Body type</legend>
          {TYPES.map(([id, name, note]) => <label key={id}><input type="radio" name="body" checked={look.type === id} onChange={() => setLook({ type: id })} /><img src={still(`${sex}-body-${id}`)} alt="" width="400" height="400" /><strong>{name}</strong><small>{note}</small></label>)}
        </fieldset>
        <p className="small">The model is a close approximation, not a scan of you.</p>
      </fieldset>
      {slotOf(product) !== 'shoes' && <div className="dock"><YourSize shop={shop} product={product} blank={Object.values(gaps).some(Boolean)} action={false} /></div>}
      <Button size="lg" className="wide" href={`#/product/${product.id}`} onClick={() => setLook({})}>Try on the {product.name}</Button>
    </div>
  );
}

function SizeGuide({ sex, product, size }) {
  const rows = SIZES[sex][tableOf(product)], areas = Object.keys(rows.M), guide = SIZE_GUIDE[sex], Row = ({ s, children }) => <tr aria-current={s === size || undefined}><th scope="row">{s}</th>{children}</tr>;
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

