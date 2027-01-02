import { useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { moveLine, type At, type Line } from './follow';
import { clock } from './recorder';
import './turnsCard.css';

/** How near a line a finger must land to take it, in pixels. */
const REACH = 24;

/**
 * The page turns on the recording's timeline (#reader-follow), over its slider. They are drawn and nothing more, so the slider
 * works as ever; with the turns' card open each has a knob above the line to drag it by. The card's own buttons do the same for a keyboard.
 */
export default function TurnLines({ lines, from, to, say, onMove }: { lines: readonly Line[]; from: number; to: number; say: (at: At) => number; /** The card is open: they can be moved. */ onMove?: (next: Line[]) => void }) {
  const [drag, setDrag] = useState<{ id: number; i: number; s: number } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const length = to - from;
  if (!(length > 0) || !lines.length) return null;
  const shown = drag ? lines.map((l, i) => (i === drag.i ? { ...l, s: drag.s } : l)) : lines;
  const share = (s: number) => Math.min(1, Math.max(0, (s - from) / length));
  const second = (e: PointerEvent) => { const r = box.current!.getBoundingClientRect(); return from + Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * length; };
  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (drag || e.button) return;
    const s = second(e), i = lines.reduce((best, l, k) => (Math.abs(l.s - s) < Math.abs(lines[best].s - s) ? k : best), 0);
    if (Math.abs(lines[i].s - s) / length * box.current!.getBoundingClientRect().width > REACH) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDrag({ id: e.pointerId, i, s: lines[i].s });
  };
  const move = (e: PointerEvent) => { if (drag?.id === e.pointerId) setDrag({ ...drag, s: Math.max(from, moveLine(lines, drag.i, second(e), to)[drag.i]?.s ?? drag.s) }); };
  const end = (e: PointerEvent, keep: boolean) => {
    if (drag?.id !== e.pointerId) return;
    setDrag(null);
    if (keep && drag.s !== lines[drag.i]?.s) onMove?.(moveLine(lines, drag.i, drag.s, to));
  };
  return (
    <div ref={box} className="dir-reader-turn-lines" aria-hidden data-edit={onMove ? '' : undefined}>
      {shown.map((l, i) => <i key={i} data-on={drag?.i === i || undefined} style={{ '--at': share(l.s) } as CSSProperties} />)}
      {onMove && <div className="dir-reader-turn-knobs" onPointerDown={down} onPointerMove={move} onPointerUp={e => end(e, true)} onPointerCancel={e => end(e, false)}>{shown.map((l, i) => <b key={i} style={{ '--at': share(l.s) } as CSSProperties} />)}</div>}
      {drag && <span style={{ '--at': share(drag.s) } as CSSProperties}>Page {say(lines[drag.i])}, {clock((drag.s - from) * 1000)}</span>}
    </div>
  );
}
