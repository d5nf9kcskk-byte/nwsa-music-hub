import { useLayoutEffect, useRef, useState, type ComponentProps, type KeyboardEvent } from 'react';
import './pick.css';

declare const __ORG_PERSONNEL__: boolean;

/** With nothing chosen yet (a menu, or "Add a section"), an arrow opens the list, as on a Mac. On Windows it would take the first
 *  choice at once: jump to it, or add it. */
const arrowOpens = (e: KeyboardEvent<HTMLSelectElement>) => {
  if (e.currentTarget.value || !/^(Arrow|Page|Home$|End$)/.test(e.key) || !('showPicker' in e.currentTarget)) return;
  e.preventDefault();
  e.currentTarget.showPicker();
};

/**
 * A <select> that shows its whole choice (#no-cut-words). A browser draws a select on one line and cuts a long
 * concert or player off. Here the words are drawn in the box, where they wrap, and the real select lies over them,
 * unseen: a tap, the keys and a screen reader all still meet it. Use it wherever the choices are names.
 */
export function Pick({ className = 'dir-select', style, children, ...props }: ComponentProps<'select'>) {
  const ref = useRef<HTMLSelectElement>(null);
  const [said, setSaid] = useState('');
  const look = () => setSaid(ref.current?.selectedOptions[0]?.text ?? '');
  useLayoutEffect(look);
  return (
    <span className={`pick ${className}`} style={style}>
      <span aria-hidden>{said || ' '}</span>
      <select {...(__ORG_PERSONNEL__ ? { onKeyDown: arrowOpens } : {})} {...props} ref={ref} onChange={e => { props.onChange?.(e); look(); }}>{children}</select>
    </span>
  );
}
