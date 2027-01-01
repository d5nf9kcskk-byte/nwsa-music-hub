import { useLayoutEffect, useRef, useState, type ComponentProps } from 'react';
import './pick.css';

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
      <select {...props} ref={ref} onChange={e => { props.onChange?.(e); look(); }}>{children}</select>
    </span>
  );
}
