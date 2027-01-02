import { useEffect, useLayoutEffect, useRef, type InputHTMLAttributes } from 'react';
import { registerOverlayClose } from '../../shared/overlayBack';
import './readerAsk.css';

/**
 * The reader's own question (#reader-ask), in place of the browser's pop-up box. A native modal, so nothing under it takes a tap;
 * no key or touch in it reaches the reader, so a pedal turns nothing behind it. The second tap of a double tap answers nothing.
 */
export function ReaderAsk({ title, say, field, yes, onYes, onNo }: {
  title: string; say?: string; field?: { label: string } & InputHTMLAttributes<HTMLInputElement>;
  yes: string; onYes: (typed: string) => void; onNo: () => void;
}) {
  const box = useRef<HTMLDialogElement>(null), at = useRef(0);
  // Shown while still in the tap that asked (the caller flushes), or an iPhone raises no keyboard.
  useLayoutEffect(() => {
    const d = box.current!;
    d.showModal();
    // A phone held sideways has no room above its keyboard for the box: an optional note does not raise it. Cancel has the
    // keys, so that a pedal's Enter sends nothing.
    if (say && field && window.innerHeight < 500) d.querySelector<HTMLButtonElement>('button[type=button]')!.focus();
    return () => d.close();
  }, []);
  // Where the browser does not turn Back into the dialog's `cancel`, Back answers no and leaves the reader open.
  useEffect(() => registerOverlayClose(onNo), []);
  // The 500 ms starts again when the question is asked anew with other words (what would be cleared or sent has changed).
  useLayoutEffect(() => { at.current = performance.now(); }, [say]);
  const stop = (e: { stopPropagation: () => void }) => e.stopPropagation();
  const { label, ...input } = field ?? { label: '' };
  return (
    <dialog ref={box} className="rd-ask" aria-label={title} onCancel={e => { e.preventDefault(); onNo(); }}
      onKeyDown={stop} onPointerDown={stop} onPointerUp={stop} onClick={stop}>
      <form onSubmit={e => { e.preventDefault(); if (performance.now() - at.current >= 500) onYes(String(new FormData(e.currentTarget).get('typed') ?? '')); }}>
        <h2>{title}</h2>
        {say && <p>{say}</p>}
        {field && <label>{label}<input name="typed" autoComplete="off" {...input} /></label>}
        <div>
          <button type="button" onClick={onNo}>Cancel</button>
          <button type="submit">{yes}</button>
        </div>
      </form>
    </dialog>
  );
}
