import { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';
import { TEXT_SIZES, keepPlace, readTextSize, saveTextSize, type TextSizeId } from './textSizeStore';
import './playerHelp.css';

/**
 * The player's text size, in words (#tech-averse). `TextSizeChoice` is the
 * three choices side by side, each drawn at its own size so the choice shows
 * itself; `TextSizeButton` is Aa in the page's header, opening the same three.
 * Both read one store, so a choice made in one shows in the other at once.
 */
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };

function choose(id: TextSizeId) {
  saveTextSize(id);
  listeners.forEach(fn => fn());
}

/** `stack`: one choice a row, for the narrow popover under Aa. */
export function TextSizeChoice({ label = 'Text size', stack = false }: { label?: string; stack?: boolean }) {
  const size = useSyncExternalStore(subscribe, readTextSize, () => 'normal' as TextSizeId);
  return (
    <div className={`dir-member-textsize${stack ? ' dir-member-textsize-stack' : ''}`} role="group" aria-label={label}>
      <span className="dir-member-textsize-label" aria-hidden>{label}</span>
      {TEXT_SIZES.map(s => (
        <button key={s.id} type="button" aria-pressed={size === s.id} onClick={e => keepPlace(e.currentTarget, () => choose(s.id))}>
          <span className={`dir-member-textsize-a dir-member-textsize-${s.id}`} aria-hidden>A</span>
          {s.label}
        </button>
      ))}
    </div>
  );
}

export function TextSizeButton() {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  // A tap anywhere else closes it; Escape closes it and gives focus back.
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => { if (!wrap.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); btn.current?.focus(); } };
    window.addEventListener('pointerdown', down);
    window.addEventListener('keydown', key, true); // before the staff Player view hears it: Escape shuts these choices, not the view
    return () => { window.removeEventListener('pointerdown', down); window.removeEventListener('keydown', key, true); };
  }, [open]);

  return (
    <div className="dir-member-textsize-wrap" ref={wrap}>
      <button ref={btn} type="button" className="dir-header-icon-btn dir-member-aa" aria-label="Text size" aria-expanded={open} aria-controls={menuId}
        onClick={() => setOpen(v => !v)}>
        Aa
      </button>
      {open && (
        <div id={menuId} className="dir-member-textsize-pop">
          <TextSizeChoice stack />
        </div>
      )}
    </div>
  );
}
