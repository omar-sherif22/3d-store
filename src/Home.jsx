import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Check, ChevronLeft, ChevronRight } from 'lucide-react';
import { peopleFor } from './data/people.js';
import { KINDS, PRICES, price, stageFor } from './data/stage.js';
import { createInk } from './home/ink.js';
import { Model, usePhone } from './parts.jsx';
import { picture } from './store.js';
import { Segmented } from './ui.jsx';

const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// Two screens in one: the melting name (#/) and, behind it, the black stage (#/stage), where clothes are tried on and nothing else.
export default function Home({ open, shop }) {
  const { sex, setSex, who, setWho, outfit, wear, status } = shop, ready = status === 'ready', phone = usePhone();
  const ink = useRef(null), inkCanvas = useRef(null), ghost = useRef(null), rack = useRef(null), [viewer, setViewer] = useState(null), [going, setGoing] = useState(false), [now, setNow] = useState(null);
  const list = stageFor(sex), worn = (p) => outfit[p.slot] === p.id, piece = list.find((p) => p.id === now) ?? list.find(worn) ?? list[0];

  // ----- the opening -----
  useEffect(() => {
    if (open) { ink.current?.stop(); return; }
    setGoing(false);
    try { ink.current ??= createInk(inkCanvas.current, 'TRY ON', ghost.current); ink.current.start(); } catch { ink.current = null; } // no WebGL 2: the plain name stays
  }, [open]);
  useEffect(() => () => { ink.current?.destroy(); ink.current = null; }, []);
  const was = useRef(open);
  useEffect(() => {
    if (!viewer) return;
    if (open) { if (!was.current) viewer.enter(); was.current = true; viewer.view('all'); viewer.play(); return; }
    was.current = false; const t = setTimeout(() => viewer.pause(), 700); return () => clearTimeout(t); // let the name fade in over it first
  }, [viewer, open]);
  const enter = async (e, s) => {
    e?.preventDefault?.(); if (going || open) return;
    if (s) setSex(s); setGoing(true);
    const r = e?.currentTarget?.getBoundingClientRect?.();
    await ink.current?.flood(r ? r.left + r.width / 2 : innerWidth / 2, r ? r.top + r.height / 2 : innerHeight / 2);
    location.hash = '#/stage';
  };

  // ----- the stage: looking through the pieces changes nothing; pressing one, or Wear it, does -----
  const move = (by) => setNow(list[(list.indexOf(piece) + by + list.length) % list.length].id);
  const put = (p) => { const on = !worn(p); setNow(p.id); wear(p, on); viewer?.view(on ? p.slot : 'all'); };
  const keys = useRef(null); keys.current = (e) => {
    if (e.target.closest?.('input, dialog, nav')) return;
    if (!open && (e.key === 'ArrowDown' || e.key === 'PageDown')) enter();
    if (open && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) move(e.key === 'ArrowRight' ? 1 : -1);
  };
  const wheel = useRef(null); wheel.current = (e) => { if (!open && e.deltaY > 0) enter(); };
  useEffect(() => {
    const k = (e) => keys.current(e), w = (e) => wheel.current(e);
    addEventListener('keydown', k); addEventListener('wheel', w, { passive: true });
    return () => { removeEventListener('keydown', k); removeEventListener('wheel', w); };
  }, []);
  useEffect(() => { const el = rack.current?.querySelector('[data-now]'), row = el?.parentElement; if (el) row.scrollTo({ left: el.offsetLeft - (row.clientWidth - el.offsetWidth) / 2, behavior: calm() ? 'auto' : 'smooth' }); }, [piece.id, phone]);

  return (
    <main className="tryon">
      <Model shop={shop} pose={{ walk: true, shift: phone ? [0, 0.205] : [0, 0], back: phone ? 1.26 : 1 }} onViewer={setViewer} label={`${sex === 'male' ? 'Man' : 'Woman'} walking on the stage in ${list.filter(worn).map((p) => p.name).join(', ') || 'plain underwear'}. Drag to turn.`} />
      <section className="stage-ui" data-on={open || undefined} inert={!open} aria-label="Fitting stage">
        <div className="stage-info">
          <div key={piece.id} className="stage-piece">
            <h1>{piece.name}</h1>
            <p><strong>{price(PRICES[piece.id])}</strong>{piece.text} <a href={`#/product/${piece.id}`}>See the piece<ArrowUpRight aria-hidden="true" /></a></p>
          </div>
          <div className="stage-actions">
            <button type="button" className="main" disabled={!ready} onClick={() => put(piece)}>{worn(piece) ? 'Take it off' : 'Wear it'}</button>
            <button type="button" disabled={!ready} onClick={() => viewer?.turn()}>Turn around</button>
            <button type="button" disabled={!ready} onClick={() => viewer?.view('all')}>Full look</button>
          </div>
          <a className="stage-make" href="#/fit">Make your fit</a>
          {peopleFor(sex).length > 1 && <Segmented label="Who wears it" value={who} onChange={setWho} options={peopleFor(sex).map((p) => [p.id, p.name])} />}
        </div>
        <div className="rack" ref={rack} role="group" aria-label="Build the whole outfit">
          {KINDS.map(({ id, slot, name }) => {
            const row = list.filter((p) => p.slot === slot), here = piece.slot === slot;
            return (
              <div className="rack-row" key={id} data-here={here || undefined}>
                <button type="button" className="rack-kind" aria-pressed={here} onClick={() => setNow((row.find(worn) ?? row[0]).id)}>{name}</button>
                <div className="rack-pieces">{row.map((p) => (
                  <button key={p.id} type="button" disabled={!ready} aria-pressed={worn(p)} data-now={p === piece || undefined} aria-label={p.name} title={p.name} onClick={() => put(p)}>
                    <img src={picture(p.id, 'card')} alt="" />{worn(p) && <span aria-hidden="true"><Check /></span>}
                  </button>
                ))}</div>
              </div>
            );
          })}
          <div className="stage-step" role="group" aria-label="Look through the pieces">
            <button type="button" aria-label="Previous piece" onClick={() => move(-1)}><ChevronLeft aria-hidden="true" /></button>
            <span aria-live="polite">{list.indexOf(piece) + 1} / {list.length}</span>
            <button type="button" aria-label="Next piece" onClick={() => move(1)}><ChevronRight aria-hidden="true" /></button>
          </div>
        </div>
        <p className="stage-hint">Drag to turn. Press a piece to wear it, press it again to take it off.</p>
      </section>

      <section className="intro" data-off={open || undefined} data-going={going || undefined} inert={open}>
        <h2 className="intro-name">TRY ON</h2>
        <canvas ref={inkCanvas} aria-hidden="true" />
        <div className="intro-over">
          <div><p>Not a photo, a fit.<br />See it on a body like yours.</p><a className="pill" href="#/stage" onClick={enter}>Start fitting</a></div>
          <div className="intro-foot"><a href="#/shop">Shop all</a><nav aria-label="Stage"><a href="#/stage" onClick={(e) => enter(e, 'female')}>Women</a><a href="#/stage" onClick={(e) => enter(e, 'male')}>Men</a></nav></div>
        </div>
        <svg ref={ghost} className="ghost" viewBox="0 0 20 24" aria-hidden="true" hidden><path d="M2 1v18l5-4.4 3.4 7.6 3.2-1.4-3.3-7.4 6.7-.6z" /></svg>
      </section>
    </main>
  );
}
