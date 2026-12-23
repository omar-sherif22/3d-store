import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { BODY_LIMITS } from './data/body-model.js';
import { stageFor } from './data/stage.js';
import { recommend } from './fit.js';
import { createInk } from './home/ink.js';
import './home/home.css';

const loadStage = () => import('./home/stage.js'); // three.js comes with it, so the name can show first
const KINDS = [['outer', 'Jackets'], ['top', 'Tops'], ['bottom', 'Pants'], ['shoes', 'Shoes']];
const picture = (p) => `${import.meta.env.BASE_URL}stage/${p.id}-card.webp`;

// Two screens in one: the melting name (#/) and, behind it, the black stage (#/stage).
export default function Home({ open, sex, setSex, look, setLook, body }) {
  const ink = useRef(null), inkCanvas = useRef(null), ghost = useRef(null), stage = useRef(null), stageCanvas = useRef(null), cards = useRef(null);
  const [going, setGoing] = useState(false), [failed, setFailed] = useState(false), [ready, setReady] = useState(false), [fitting, setFitting] = useState(false);
  const [show, setShow] = useState({ list: stageFor(sex), piece: stageFor(sex)[0], worn: [] }), { list, piece, worn } = show, wearing = worn.includes(piece.id);

  useEffect(() => {
    try { ink.current = createInk(inkCanvas.current, 'TRY ON', ghost.current); } catch { ink.current = null; } // no WebGL 2: the plain name stays
    let off = false;
    loadStage().then(({ createStage }) => { if (off) return; stage.current = createStage(stageCanvas.current, setShow); setReady(true); }).catch(() => !off && setFailed(true));
    return () => { off = true; ink.current?.destroy(); stage.current?.destroy(); ink.current = stage.current = null; };
  }, []);
  useEffect(() => { if (open) { ink.current?.stop(); } else { setGoing(false); ink.current?.start(); } }, [open]);
  useEffect(() => { if (ready) stage.current.people(sex); }, [ready, sex]);
  useEffect(() => { if (ready) stage.current.fit(look.height, look.weight); }, [ready, look.height, look.weight]);
  useEffect(() => {
    if (!ready) return;
    if (open) { stage.current.start(); return; }
    const t = setTimeout(() => stage.current?.pause(), 700); return () => clearTimeout(t); // let the name fade in over it first
  }, [ready, open]);

  const enter = async (e, who) => {
    e?.preventDefault?.(); if (going || open) return;
    if (who) setSex(who); setGoing(true);
    const r = e?.currentTarget?.getBoundingClientRect?.();
    await ink.current?.flood(r ? r.left + r.width / 2 : innerWidth / 2, r ? r.top + r.height / 2 : innerHeight / 2);
    location.hash = '#/stage';
  };
  const keys = useRef(null); keys.current = (e) => {
    if (e.target.closest?.('input, dialog, [role="dialog"], nav')) return;
    if (!open && (e.key === 'ArrowDown' || e.key === 'PageDown')) enter();
    if (open && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) stage.current?.move(e.key === 'ArrowRight' ? 1 : -1);
  };
  const wheel = useRef(null); wheel.current = (e) => { if (!open && e.deltaY > 0) enter(); };
  useEffect(() => {
    const k = (e) => keys.current(e), w = (e) => wheel.current(e);
    addEventListener('keydown', k); addEventListener('wheel', w, { passive: true });
    return () => { removeEventListener('keydown', k); removeEventListener('wheel', w); };
  }, []);
  useEffect(() => { const el = cards.current?.children[list.indexOf(piece)]; if (el) cards.current.scrollTo({ left: el.offsetLeft - 8, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); }, [piece, list]);

  return (
    <main className="tryon">
      <canvas className="stage-canvas" ref={stageCanvas} aria-hidden="true" />
      <section className="stage-ui" data-on={open || undefined} data-fitting={fitting || undefined} inert={!open} aria-label="Fitting stage">
        {fitting ? (
          <div className="stage-info stage-fit" key="fit">
            <h2>Make your fit</h2>
            {[['height', 'Height', 'cm'], ['weight', 'Weight', 'kg']].map(([k, name, unit]) => {
              const [min, max] = BODY_LIMITS[k];
              return <label key={k}><span>{name}<output>{look[k]} {unit}</output></span><input type="range" min={min} max={max} value={look[k]} style={{ '--filled': `${((look[k] - min) / (max - min)) * 100}%` }} onChange={(e) => setLook({ [k]: +e.target.value })} /></label>;
            })}
            <ul aria-live="polite">
              {list.filter((p) => worn.includes(p.id)).map((p) => <li key={p.id}><img src={picture(p)} alt="" /><span>{p.name}</span><strong>{p.table ? recommend(sex, p.table, body).size : 'Your usual size'}</strong></li>)}
            </ul>
            <div className="stage-actions"><button type="button" className="main" onClick={() => setFitting(false)}>Done</button><button type="button" onClick={() => stage.current.turn()}>Turn around</button></div>
          </div>
        ) : (
        <div className="stage-info" key={piece.id}>
          <h2>{piece.name}</h2>
          <p>{failed ? 'The stage could not start on this device. The shop still works.' : piece.text}</p>
          <div className="stage-actions">
            <button type="button" className="main" disabled={!ready} onClick={() => stage.current.toggle()}>{wearing ? 'Take it off' : 'Wear it'}</button>
            <button type="button" disabled={!ready} onClick={() => stage.current.turn()}>Turn around</button>
            <button type="button" disabled={!ready} onClick={() => stage.current.whole()}>Full look</button>
          </div>
          <button type="button" className="stage-make" disabled={!ready} onClick={() => { stage.current.whole(); setFitting(true); }}>Make your fit</button>
        </div>
        )}
        <div className="stage-kinds" role="group" aria-label="Kind of clothes">
          {KINDS.map(([slot, name]) => { // to the piece being worn, or the first one of that kind
            const go = list.find((p) => p.slot === slot && worn.includes(p.id)) ?? list.find((p) => p.slot === slot);
            return <button key={slot} type="button" disabled={!ready} aria-pressed={piece.slot === slot} onClick={() => stage.current.look(go)}>{name}</button>;
          })}
        </div>
        <div className="stage-step" role="group" aria-label="Look through the pieces">
          <button type="button" aria-label="Previous piece" disabled={!ready} onClick={() => stage.current.move(-1)}><ChevronLeft aria-hidden="true" /></button>
          <span aria-live="polite">{list.indexOf(piece) + 1} / {list.length}</span>
          <button type="button" aria-label="Next piece" disabled={!ready} onClick={() => stage.current.move(1)}><ChevronRight aria-hidden="true" /></button>
        </div>
        <div className="stage-cards" ref={cards}>
          {list.map((p) => (
            <button key={p.id} type="button" disabled={!ready} aria-pressed={worn.includes(p.id)} data-now={p === piece || undefined} onClick={() => stage.current.pick(p)}>
              <img src={picture(p)} alt="" loading="lazy" /><span>{p.name}</span><small>{worn.includes(p.id) ? 'Wearing' : 'Wear it'}</small>
            </button>
          ))}
        </div>
        {fitting && <div className="stage-rack" role="group" aria-label="Build the whole outfit">
          {KINDS.map(([slot, name]) => <div key={slot}><h3>{name}</h3><div>
            {list.filter((p) => p.slot === slot).map((p) => <button key={p.id} type="button" title={p.name} aria-label={p.name} aria-pressed={worn.includes(p.id)} onClick={() => stage.current.toggle(p, false)}><img src={picture(p)} alt="" /></button>)}
          </div></div>)}
        </div>}
        <p className="stage-hint">Drag to turn the outfit</p>
      </section>

      <section className="intro" data-off={open || undefined} data-going={going || undefined} inert={open}>
        <h1>TRY ON</h1>
        <canvas ref={inkCanvas} aria-hidden="true" />
        <div className="intro-over">
          <div><p>Not a photo, a fit.<br />See it on a body like yours.</p><a className="pill" href="#/stage" onClick={enter}>Start fitting <span aria-hidden="true">→</span></a></div>
          <div className="intro-foot"><a href="#/shop">Shop all</a><nav aria-label="Stage"><a href="#/stage" onClick={(e) => enter(e, 'female')}>Women</a><a href="#/stage" onClick={(e) => enter(e, 'male')}>Men</a></nav></div>
        </div>
        <svg ref={ghost} className="ghost" viewBox="0 0 20 24" aria-hidden="true" hidden><path d="M2 1v18l5-4.4 3.4 7.6 3.2-1.4-3.3-7.4 6.7-.6z" /></svg>
      </section>
    </main>
  );
}
