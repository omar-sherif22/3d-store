// The building blocks from design/components.md. Everything on the site is made of these.
import { useEffect, useId, useRef, useState } from 'react';
import { CircleAlert, CircleCheck, Info, LoaderCircle, X } from 'lucide-react';

// With `href` it is a link that looks like a button. While loading it keeps its label and ignores clicks.
export function Button({ variant = 'primary', size = 'md', href, loading = false, icon: Icon, className = '', children, onClick, ...rest }) {
  const look = { className: `button ${className}`, 'data-variant': variant, 'data-size': size }, inside = <>{loading ? <LoaderCircle className="spin" aria-hidden="true" /> : Icon && <Icon aria-hidden="true" />}{children}</>;
  if (href) return <a {...look} href={href} onClick={onClick} {...rest}>{inside}</a>;
  return <button type="button" {...look} aria-busy={loading || undefined} aria-disabled={loading || undefined} onClick={loading ? undefined : onClick} {...rest}>{inside}</button>;
}
export const IconButton = ({ label, icon: Icon, ...rest }) => <button type="button" className="icon-button" aria-label={label} {...rest}><Icon aria-hidden="true" /></button>;

// One choice out of a few: real radio buttons, so the arrow keys work.
export function Segmented({ label, showLabel = false, options, value, onChange, ...rest }) {
  const name = useId(), row = useRef(null);
  // on a phone the row scrolls: keep the chosen one in sight
  useEffect(() => { document.fonts.ready.then(() => { const box = row.current, on = box?.querySelector('label:has(:checked)'); if (on && box.scrollWidth > box.clientWidth) box.scrollLeft += on.getBoundingClientRect().left - box.getBoundingClientRect().left - (box.clientWidth - on.offsetWidth) / 2; }); }, [value]);
  return (
    <fieldset ref={row} className="segmented" role="radiogroup" {...rest}>
      <legend className={showLabel ? undefined : 'visually-hidden'}>{label}</legend>
      <div>{options.map(([id, text]) => <label key={id}><input type="radio" name={name} checked={value === id} onChange={() => onChange(id)} /><span>{text}</span></label>)}</div>
    </fieldset>
  );
}

export function Field({ label, unit, helper, error, children, ...input }) {
  const id = useId(), about = error ? `${id}-error` : helper ? `${id}-helper` : undefined;
  return (
    <div className="field" data-error={Boolean(error) || undefined}>
      <label htmlFor={id}>{label}</label>
      <div className="field-box"><input id={id} aria-invalid={Boolean(error) || undefined} aria-describedby={about} {...input} />{unit && <span aria-hidden="true">{unit}</span>}</div>
      <p id={`${id}-error`} className="field-error" role="alert">{error && <><CircleAlert aria-hidden="true" />{error}</>}</p>
      {helper && !error && <p id={`${id}-helper`} className="small">{helper}</p>}
      {children}
    </div>
  );
}

// A number you can type or slide. A number that cannot be used is never passed on; `onGap(true)` says there is none right now.
export function Dial({ label, unit, limits: [min, max], value, onChange, onGap }) {
  const [draft, setDraft] = useState(null), [left, setLeft] = useState(false), low = label.toLowerCase();
  const take = (n) => { setDraft(null); setLeft(false); onGap?.(false); onChange(n); };
  const type = (text) => { const n = Number(text); if (text.trim() && n >= min && n <= max) { take(n); if (text !== String(n)) setDraft(text); } else { setDraft(text); setLeft(false); } };
  const bad = draft !== null && !(draft.trim() && Number(draft) >= min && Number(draft) <= max);
  return (
    <div className="dial">
      <Field label={label} unit={unit} inputMode="decimal" autoComplete="off" value={draft ?? value} onChange={(e) => type(e.target.value)} onBlur={() => { if (bad) { setLeft(true); onGap?.(true); } else setDraft(null); }}
        error={bad && left && `Enter a ${low} from ${min} to ${max} ${unit}.`} />
      <input type="range" aria-label={`${label} slider`} aria-valuetext={`${value} ${unit}`} min={min} max={max} value={value} onChange={(e) => take(Number(e.target.value))} style={{ '--filled': `${((value - min) / (max - min)) * 100}%` }} />
    </div>
  );
}

// The result chip, why, and how it fits. `best` null = nothing to go on yet.
export function SizeResult({ title, best, note, action }) {
  return (
    <section className="size-result" data-state={!best ? 'empty' : best.sure ? 'result' : 'unsure'} aria-label={title}>
      <h2>{title}</h2>
      <div role="status">
        <strong className="chip" key={best?.size}>{best ? best.size : <span aria-hidden="true">?</span>}</strong>
        {best ? <div><p>{best.why}</p><p className="small">{best.sure ? note : `Not an exact match. ${note}`}</p></div> : <p>Enter your height and weight to see your size.</p>}
      </div>
      {action}
    </section>
  );
}

const TOASTS = { info: Info, success: CircleCheck, error: CircleAlert };
// toast = { id, kind, text, action: [label, run] }. Leaves after 5 seconds, waits while the pointer or the focus is on it.
export function Toast({ toast, onClose }) {
  const [held, setHeld] = useState(false), Icon = TOASTS[toast?.kind], close = useRef(onClose); close.current = onClose;
  useEffect(() => { setHeld(false); }, [toast?.id]);
  useEffect(() => { if (!toast || held) return; const t = setTimeout(() => close.current(), 5000); return () => clearTimeout(t); }, [toast?.id, held]);
  return (
    <div className="toasts" role="status">
      {toast && (
        <div className="toast" key={toast.id} data-kind={toast.kind} onPointerEnter={() => setHeld(true)} onPointerLeave={() => setHeld(false)} onFocus={() => setHeld(true)} onBlur={() => setHeld(false)}>
          <Icon aria-hidden="true" /><p>{toast.text}</p>
          {toast.action && <button type="button" className="text-button" onClick={() => { toast.action[1](); close.current(); }}>{toast.action[0]}</button>}
          <IconButton label="Dismiss" icon={X} onClick={() => close.current()} />
        </div>
      )}
    </div>
  );
}
