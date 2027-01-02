import { useLayoutEffect, useRef } from 'react';
import { Check } from 'lucide-react';
import { MAX_TYPED, PALETTE, WIDTH_RANGE, clampWidth, type Color } from './markings';
import './selectMenu.css';

/**
 * Words typed on the page itself (#reader-page-text), where they will stand, at their size and colour. `px`: that size on the
 * screen; `turn`: how far the page is turned (#reader-straighten), as the words will be. Under 16px an iPhone zooms the page at the box, so the letters are 16px and the box is scaled to fit.
 * `room`: how wide a line may be on the screen, where it goes on to the next. Return begins a line too, as in Newzik.
 * Over the words (under them at the top of the page) a bar holds their size and colours and Done; `onColor` absent, this layer
 * has one colour. A touch on it must not end the typing: the box is given the keyboard back as the finger lifts.
 * The reader owns the words (`onText`) and says when they are kept: a close, a turn or a Pencil landing ends them too.
 */
export function PageText({ left, top, px, turn, room, size, color, alpha, value, recent, onText, onSize, onColor, onDone }: {
  left: string; top: string; px: number; turn?: number; room: number; size: number; color: string; alpha: number; value: string; recent: readonly Color[];
  onText: (s: string) => void; onSize: (w: number) => void; onColor?: (c: Color) => void; onDone: (keep: boolean) => void;
}) {
  const box = useRef<HTMLTextAreaElement>(null), bar = useRef<HTMLDivElement>(null), held = useRef(false), mouse = useRef(false), px16 = Math.max(16, px), k = px / px16;
  // In the touch itself, or an iPad shows no keyboard: the reader puts this up with flushSync.
  useLayoutEffect(() => {
    const b = box.current;
    b?.focus({ preventScroll: true });
    b?.setSelectionRange(b.value.length, b.value.length); // after the words that were there
  }, []);
  // Over the words; under them where the bars would cover it.
  useLayoutEffect(() => {
    const b = bar.current, words = box.current, over = b?.closest('.dir-part-reader')?.querySelector('.dir-part-reader-room');
    if (!b || !words || !over) return;
    const w = words.getBoundingClientRect(), up = w.top - b.offsetHeight - 12 >= over.getBoundingClientRect().top;
    b.style.marginTop = `${up ? -(px * 0.6 + b.offsetHeight + 12) : w.height - px * 0.6 + 12}px`;
  });
  const lift = () => { if (held.current) { held.current = false; box.current?.focus({ preventScroll: true }); } };
  return (
    <div className="dir-part-reader-typing" onPointerDown={e => e.stopPropagation()}
      // Out of the box and the bar both: the words are kept.
      onBlur={e => { if (!held.current && !e.currentTarget.contains(e.relatedTarget)) onDone(true); }}
      onKeyDown={e => {
        e.stopPropagation(); // the reader's own keys turn pages and pick tools
        if (e.nativeEvent.isComposing) return;
        if (e.key === 'Escape' || (e.key === 'Enter' && (e.metaKey || e.ctrlKey))) { e.preventDefault(); onDone(e.key === 'Enter'); }
      }}>
      <label style={{ left, top, fontSize: px16, maxWidth: room / k, color, opacity: alpha, transform: `scale(${k}) translateY(-0.6em)`, rotate: turn ? `${turn}deg` : undefined }}>
        {/* A last line with nothing on it still has its height. */}
        <span aria-hidden>{value ? `${value}\u200b` : 'Text'}</span>
        <textarea ref={box} rows={1} cols={1} value={value} maxLength={MAX_TYPED} placeholder="Text" aria-label="Text on the page" autoComplete="off" onChange={e => onText(e.target.value)} />
      </label>
      <div ref={bar} className="dir-part-reader-textbar" role="group" aria-label="Size and colour of the words" style={{ left: `clamp(min(170px, 50%), ${left}, calc(100% - min(170px, 50%)))`, top }}
        // The mouse press a tap sends after the finger is up would take the keyboard away. Only a mouse on the slider needs its own.
        onMouseDown={e => { if (!mouse.current || !(e.target instanceof HTMLInputElement)) e.preventDefault(); }}
        // Wherever it lifts: a mouse may let a slider go outside the bar.
        onPointerDown={e => { held.current = true; mouse.current = e.pointerType === 'mouse'; for (const k of ['pointerup', 'pointercancel']) window.addEventListener(k, lift, { once: true }); }}>
        <div>
          <input type="range" min={WIDTH_RANGE.tx[0]} max={WIDTH_RANGE.tx[1]} step={1} value={size} aria-label="Size of the words" aria-valuetext={`${Math.round(size)} points`} onChange={e => onSize(clampWidth('tx', Number(e.target.value)))} />
          <output aria-hidden>{Math.round(size)}</output>
          <button type="button" aria-label="Done: keep the words" title="Done" onClick={() => onDone(true)}><Check size={22} aria-hidden /></button>
        </div>
        {onColor && (
          <div role="group" aria-label="Colour of the words">
            {[...recent.map(c => ({ name: `Recent colour ${c}`, ink: c })), ...PALETTE].map(h => (
              <button key={h.name} type="button" aria-label={h.name} title={h.name} aria-pressed={h.ink === color} onClick={() => onColor(h.ink as Color)}><i style={{ background: h.ink }} /></button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
