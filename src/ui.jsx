// The building blocks from design/components.md. Everything outside the 3D stage is made of these.
import { useEffect, useId, useRef, useState } from 'react';
import { CircleAlert, CircleCheck, Info, X } from 'lucide-react';

// With `href` it is a link that looks like a button.
export function Button({ variant = 'primary', size = 'md', href, className = '', children, ...rest }) {
  const look = { className: `button ${className}`, 'data-variant': variant, 'data-size': size };
  return href ? <a {...look} href={href} {...rest}>{children}</a> : <button type="button" {...look} {...rest}>{children}</button>;
}
export const IconButton = ({ label, icon: Icon, ...rest }) => <button type="button" className="icon-button" aria-label={label} {...rest}><Icon aria-hidden="true" /></button>;

// One choice out of a few: real radio buttons, so the arrow keys work.
export function Segmented({ label, options, value, onChange, showLabel = false }) {
  const name = useId();
  return (
    <fieldset className="segmented" role="radiogroup">
      <legend className={showLabel ? undefined : 'visually-hidden'}>{label}</legend>
      <div>{options.map(([id, text]) => <label key={id}><input type="radio" name={name} checked={value === id} onChange={() => onChange(id)} /><span>{text}</span></label>)}</div>
    </fieldset>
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
