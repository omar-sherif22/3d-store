import { useState } from 'react';
import { ArrowLeft, ChevronDown, RotateCcw, RotateCw, ZoomIn, ZoomOut } from 'lucide-react';
import { IS_SAMPLE_DATA, SHOE_SIZES, SIZES, SIZE_GUIDE, SIZE_NAMES } from './data/sizes.js';
import { PRICES, kindOf, price } from './data/stage.js';
import { checkFit, fitNote, recommend, span } from './fit.js';
import { Model, usePhone } from './parts.jsx';
import { picture, sizesOf } from './store.js';
import { Button, IconButton } from './ui.jsx';

const VIEWS = [['front', 'Front', 0], ['back', 'Back', 1]];

export default function Product({ piece, shop }) {
  const { sex, look, body, shoeSize, setShoeSize, status, wear, add, outfit } = shop, phone = usePhone(), kind = kindOf(piece), ready = status === 'ready';
  const [viewer, setViewer] = useState(null), [chosen, setChosen] = useState(null), [side, setSide] = useState('front');
  const best = piece.table ? recommend(sex, piece.table, body) : null, size = chosen ?? (piece.table ? (look.known ? best.size : null) : shoeSize);
  const pick = (s) => { setChosen(s); if (!piece.table) setShoeSize(s); };
  const worn = outfit[piece.slot] === piece.id;

  return (
    <main className="product">
      <section className="product-stage" aria-label="3D model">
        <Model shop={shop} pose={{ walk: true, sway: 0.18, focus: piece.slot, shift: phone ? [0, piece.slot === 'shoes' ? -0.12 : 0] : [0, 0.02] }} onViewer={(v) => { v.face(0); setViewer(v); }} label={`${sex === 'male' ? 'Man' : 'Woman'}, ${look.height} cm tall, walking in the ${piece.name}. Drag to turn.`} />
        <a className="fit-back" href={`#/shop/${kind.id}`}><ArrowLeft aria-hidden="true" />{kind.name}</a>
        <div className="controls">
          <div role="group" aria-label="Side">{VIEWS.map(([id, name, at]) => <button key={id} type="button" disabled={!ready} aria-pressed={side === id} onClick={() => { setSide(id); viewer?.face(at); }}>{name}</button>)}</div>
          <div role="group" aria-label="Turn and zoom">{[['Turn left', RotateCcw, (v) => { v.turn(-0.25); setSide(null); }], ['Turn right', RotateCw, (v) => { v.turn(0.25); setSide(null); }], ['Zoom out', ZoomOut, (v) => v.zoom(1.2)], ['Zoom in', ZoomIn, (v) => v.zoom(0.83)]].map(([label, icon, run]) => <IconButton key={label} label={label} icon={icon} disabled={!ready} onClick={() => viewer && run(viewer)} />)}</div>
        </div>
      </section>

      <section className="panel" aria-label="The piece">
        <div className="title"><h1>{piece.name}</h1><strong>{price(PRICES[piece.id])}</strong><p>{piece.text}</p></div>
        <fieldset className="sizes" data-shoes={!piece.table || undefined}>
          <legend>{piece.table ? 'Size' : 'EU size, with your foot from heel to toe'}</legend>
          {sizesOf(piece, sex).map((s) => <label key={s} data-best={(best && look.known && s === best.size) || undefined}><input type="radio" name="size" checked={s === size} onChange={() => pick(s)} /><strong>{s}</strong>{!piece.table && <small>{SHOE_SIZES[sex][s]} cm</small>}</label>)}
        </fieldset>
        {best && <div className="advice" role="status">
          {look.known ? <p><strong>{best.size}</strong> is your size at {look.height} cm and {look.weight} kg. {size && size !== best.size ? `In ${size}: ${fitNote(checkFit(sex, piece.table, size, body))}` : best.sure ? fitNote(checkFit(sex, piece.table, best.size, body)) : best.why}</p> : <p>Tell us your height and weight and we pick the size for you.</p>}
          <a href="#/fit">{look.known ? 'Change height and weight' : 'Find my size'}</a>
        </div>}
        <div className="buy">
          <Button size="lg" className="wide" disabled={!size} onClick={() => add([{ id: piece.id, size, sex }], `${piece.name}, size ${size}, is in your bag.`)}>{size ? 'Add to bag' : 'Pick a size first'}</Button>
          <Button size="lg" variant="quiet" className="wide" href="#/stage" onClick={() => wear(piece)}>{worn ? 'Back to the stage' : 'Wear it on the stage'}</Button>
        </div>
        <div className="photos">{(piece.slot === 'shoes' ? ['card', 'front', 'back'] : ['front', 'back']).map((s) => <span key={s}><img src={picture(piece.id, s)} alt={`${piece.name}, ${s === 'card' ? 'from the side' : s === 'front' ? 'from the front' : 'from behind'}`} loading="lazy" /></span>)}</div>
        {piece.table && <details className="fold"><summary>Size guide<ChevronDown aria-hidden="true" /></summary><SizeGuide sex={sex} table={piece.table} size={size} /></details>}
      </section>
    </main>
  );
}

function SizeGuide({ sex, table, size }) {
  const rows = SIZES[sex][table], areas = Object.keys(rows.M), guide = SIZE_GUIDE[sex], Row = ({ s, children }) => <tr aria-current={s === size || undefined}><th scope="row">{s}</th>{children}</tr>;
  return (
    <div className="guide">
      <table><caption>{sex === 'male' ? 'Men' : 'Women'}, by height and weight</caption>
        <thead><tr><th scope="col">Size</th><th scope="col">Height</th><th scope="col">Weight</th></tr></thead>
        <tbody>{SIZE_NAMES[sex].map((s) => <Row key={s} s={s}><td>{guide[s].height[1] === Infinity ? `${guide[s].height[0]} cm and up` : `${span(guide[s].height)} cm`}</td><td>{span(guide[s].weight)} kg</td></Row>)}</tbody></table>
      <div className="wide-table" tabIndex={0} role="region" aria-label="Garment measurements">
        <table><caption>The garment itself, in cm.{IS_SAMPLE_DATA && <span> Sample data, not final sizes.</span>}</caption>
          <thead><tr><th scope="col">Size</th>{areas.map((a) => <th key={a} scope="col">{a[0].toUpperCase() + a.slice(1)}</th>)}</tr></thead>
          <tbody>{SIZE_NAMES[sex].map((s) => <Row key={s} s={s}>{areas.map((a) => <td key={a}>{rows[s][a]}</td>)}</Row>)}</tbody></table>
      </div>
    </div>
  );
}
