import { memo } from 'react';
import { shrinkBack } from './shrinkBack';
import { MIN_ALPHA, PALETTE, WIDTH_RANGE, clampWidth, isColor, paintOf, type Color } from './markings';
import { SHAPE_LIST, shapeLine, type ShapeId } from './shapes';
import './shapesCard.css';

/** A shape as its button shows it: the same points as on the page, in the button's own colour. */
export const ShapeIcon = memo(function ShapeIcon({ id }: { id: ShapeId }) {
  const [x0, y0, x1, y1] = id === 'line' || id === 'arrow' ? [14, 52, 82, 12] : id === 'cresc' || id === 'dim' ? [10, 32, 86, 46]
    : id === 'tuplet' || id === 'slurd' ? [10, 25, 86, 25] : id === 'tupletu' || id === 'slur' ? [10, 39, 86, 39] : [16, 12, 80, 52];
  const xy = shapeLine(id, x0, y0, x1, y1, 4), fill = id === 'rectf' || id === 'ovalf';
  return (
    <svg viewBox="0 0 96 64" width={48} height={32} aria-hidden fill={fill ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth={4} strokeLinecap="round" strokeLinejoin="round">
      <polyline points={xy.join(' ')} />
    </svg>
  );
});

/** After a touch the reader has the keyboard again, or a pedal's Space would press the button and its arrows move the
 *  slider. Someone who came here by keyboard stays. */
const giveBack = (el: HTMLElement) => { if (!el.matches(':focus-visible')) el.closest<HTMLElement>('.dir-part-reader')?.focus({ preventScroll: true }); };

type Look = { c: Color; w: number; a: number };
/**
 * The one card for shapes (#reader-shapes, Newzik's): the drawings, colours, Size and Opacity. It stays open while things
 * change. It stands and grows as every panel of the marking tools does (`dir-part-reader-sheet`).
 * `onLook(v, done)`: live while a slider or the colour picker moves, then once with `done` when it is let go, which is the
 * one to keep (one drag, one Undo). `colors` is off on a shared layer, which has a colour of its own.
 */
export function ShapesCard({ id, look, colors, recent, onShape, onLook }: {
  id: ShapeId; look: Look; colors: boolean; recent: readonly Color[]; onShape: (id: ShapeId) => void; onLook: (v: Partial<Look>, done: boolean) => void;
}) {
  const ink = paintOf('pen', look.c), dots = [...PALETTE.map(h => ({ c: h.ink as Color, word: h.name })), ...recent.map(c => ({ c, word: `Recent colour ${c}` }))];
  const slider = (word: string, min: number, max: number, step: number, value: number, said: string, read: (n: number) => Partial<Look>) => (
    <label className="dir-part-reader-shape-slider">
      <span>{word}</span>
      {/* React's onChange is each move; the element's own change is the letting go (one a key press). */}
      <input type="range" min={min} max={max} step={step} value={value} aria-label={word} aria-valuetext={said} onChange={e => onLook(read(Number(e.target.value)), false)}
        // Let go where it began, a slider says no change: the keyboard goes back all the same, and so does the shape held.
        onPointerUp={e => { const el = e.currentTarget; window.setTimeout(() => { onLook({}, true); giveBack(el); }); }}
        ref={el => { if (el) el.onchange = () => { onLook(read(Number(el.value)), true); giveBack(el); }; }} />
      <output>{said}</output>
    </label>
  );
  return (
    <div ref={shrinkBack} className="dir-part-reader-sheet dir-part-reader-shapecard" role="group" aria-label="Shapes: pick one, then drag it out on the page">
      <div className="dir-part-reader-shape-grid">
        {SHAPE_LIST.map(d => (
          <button key={d.id} type="button" aria-pressed={id === d.id} aria-label={d.word} title={d.word} onClick={e => { onShape(d.id); giveBack(e.currentTarget); }}><ShapeIcon id={d.id} /></button>
        ))}
      </div>
      {colors && <div className="dir-part-reader-shape-dots" role="group" aria-label="Color">
        {dots.map(d => (
          <button key={d.word} type="button" aria-pressed={ink === d.c} aria-label={d.word} title={d.word} onClick={e => { onLook({ c: d.c }, true); giveBack(e.currentTarget); }}><i style={{ background: d.c }} /></button>
        ))}
        {/* An iPad says `change` at every colour, and closes its picker if the keyboard goes: so no giveBack here (the reader's
            onKey lets a pedal's arrows by). Its swatch must be seen: with opacity 0 a tap never opens the picker there. */}
        <input type="color" aria-label="Custom colour" title="Custom colour: any colour you like" value={ink}
          onChange={e => { const c = e.target.value.toLowerCase(); if (isColor(c)) onLook({ c }, false); }}
          ref={el => { if (el) el.onchange = () => { const c = el.value.toLowerCase(); if (isColor(c)) onLook({ c }, true); }; }} />
      </div>}
      {slider('Size', WIDTH_RANGE.pen[0], WIDTH_RANGE.pen[1], 0.1, look.w, `${look.w} pt`, n => ({ w: clampWidth('pen', n) }))}
      {slider('Opacity', MIN_ALPHA, 1, 0.05, look.a, `${Math.round(look.a * 100)} %`, n => ({ a: Math.min(1, Math.max(MIN_ALPHA, Math.round(n * 100) / 100)) }))}
    </div>
  );
}
