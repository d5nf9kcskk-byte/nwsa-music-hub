/**
 * The half-page turn's line on the page, and the dot that moves it (#reader-half-split, AISO). Over it is the top of the next page,
 * under it the rest of this one. Drag the dot up or down for this page; then "On every page" asks for the whole part; at the very
 * bottom this page has no half turn. It lies in the page's own box and knows shares of what shows, 0 to 1, and nothing of paper
 * (`splitAt` in halfSplit.ts). The reader draws the two halves as the line moves.
 */
import { useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type Ref } from 'react';
import { SPLIT_EDGE, SPLIT_OFF } from './halfSplit';
import './splitLine.css';

/** A key moves it this far. */
const KEY = 0.02;
const held = (y: number) => (y > SPLIT_OFF ? 1 : Math.min(1 - SPLIT_EDGE, Math.max(SPLIT_EDGE, y)));

/** What the page does with a finger that began on the dot and went up or down. Every other touch there is the page's own: a
 *  Pencil's line, a tap, a swipe, a second finger (`down` in PartReader). */
export interface SplitGrip {
  /** So far from where it began, in CSS pixels. */
  drag: (dy: number, t: number) => void;
  drop: () => void;
  /** The finger was taken away: as it was. */
  back: () => void;
}

export default function SplitLine({ ref, at, onMove, onSet, onDrop, onEvery }: {
  ref?: Ref<SplitGrip>;
  at: number;
  /** As it moves, and when. 1: dropped here, this page has no half turn. */
  onMove: (y: number, t: number) => void;
  /** Let go: this page is cut here. 1: not at all. */
  onSet: (y: number) => void;
  /** The system took the finger away: as it was. */
  onDrop: () => void;
  /** And so is every page of the part. */
  onEvery: (y: number) => void;
}) {
  const [moving, setMoving] = useState<number | null>(null);
  /** Just dropped here: shall every page be cut here? */
  const [ask, setAsk] = useState<number | null>(null);
  const root = useRef<HTMLDivElement>(null);
  /** Where the finger or the key has it, until it is let go. */
  const inHand = useRef<number | null>(null);
  // It goes as the page turns: the keyboard goes back to the reader with it, and the pedal and Escape with that.
  useLayoutEffect(() => {
    const el = root.current;
    return () => {
      if (el?.contains(document.activeElement)) el.closest<HTMLElement>('.dir-part-reader')?.focus({ preventScroll: true });
      if (inHand.current !== null) { inHand.current = null; onDrop(); } // gone from under the finger (marking began): as it was
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const y = moving ?? at;
  const move = (to: number, t: number) => { if (to === inHand.current) return; inHand.current = to; setMoving(to); onMove(to, t); };
  const drop = () => { const to = inHand.current; inHand.current = null; setMoving(null); if (to !== null) { setAsk(to === 1 ? null : to); onSet(to); } };
  // "On every page" stays until they touch anything else, or turn.
  useEffect(() => {
    if (ask === null) return;
    const off = (e: PointerEvent) => { if (!(e.target as Element).closest?.('button.dir-part-reader-split-said')) setAsk(null); };
    addEventListener('pointerdown', off, true);
    return () => removeEventListener('pointerdown', off, true);
  }, [ask]);
  useImperativeHandle(ref, () => ({
    // The line keeps its place under the finger: it does not jump to the finger's middle.
    drag: (dy, t) => move(held(at + dy / root.current!.closest('.dir-part-reader-page')!.getBoundingClientRect().height), t),
    drop,
    back: () => { inHand.current = null; setMoving(null); onDrop(); },
  }));
  return (
    <div ref={root} className="dir-part-reader-split" data-moving={moving !== null || undefined} data-off={y === 1 || undefined} data-low={y > 0.85 || undefined} style={{ top: `${y * 100}%` }}>
      <span className="dir-part-reader-split-dot" role="slider" tabIndex={0} aria-orientation="vertical" aria-label="Half turn line" title="Drag to move the half turn line"
        aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round((1 - y) * 100)} aria-valuetext={y === 1 ? 'No half turn on this page' : `${Math.round(y * 100)} percent down the page`}
        onPointerDown={e => e.preventDefault()} // the reader keeps the keyboard, and with it the pedal
        // Up and Down move it, and so does a screen reader's swipe, which sends the same keys. Every other key is the reader's: a pedal turns.
        onKeyDown={e => {
          const by = e.key === 'ArrowUp' ? -KEY : e.key === 'ArrowDown' ? KEY : 0;
          if (!by) return;
          e.preventDefault();
          e.stopPropagation();
          // From the lowest place it can be, one more step is off, and one back is on again.
          const was = inHand.current ?? at, to = was === 1 ? (by < 0 ? 1 - SPLIT_EDGE : 1) : was + by > 1 - SPLIT_EDGE + 1e-9 ? 1 : held(was + by);
          move(to, e.timeStamp);
        }}
        onKeyUp={drop}
        onBlur={drop} />
      {moving !== null && <b className="dir-part-reader-split-said" aria-hidden>{moving === 1 ? 'No half turn on this page' : 'Half turn here'}</b>}
      {ask !== null && moving === null && (
        <button type="button" className="dir-part-reader-split-said" onPointerDown={e => e.stopPropagation()} onClick={() => { setAsk(null); onEvery(ask); }}>On every page</button>
      )}
    </div>
  );
}
