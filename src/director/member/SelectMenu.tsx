import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight, Copy, CopyPlus, MoreHorizontal, Scissors, Trash2, X } from 'lucide-react';
import { MIN_ALPHA, PALETTE, isColor, type Color } from './markings';
import { MORE_COLOURS } from './colours';
import { clearOf, menuPlace, type Rect } from './selectPlace';
import './selectMenu.css';

/** After a touch the reader has the keyboard again, so a pedal turns the page and presses no button. */
const giveBack = (el: HTMLElement) => { if (!el.matches(':focus-visible')) el.closest<HTMLElement>('.dir-part-reader')?.focus({ preventScroll: true }); };
/** Well past the click a browser sends after a tap. */
const TAP_CLICK_MS = 500;
/**
 * Its touches are its own: none begins a line or a lasso on the page under it. Nor is the tap that brought it up a press of it:
 * an iPad sends that tap's click after the lift, when the button is already under the finger, and one tap pasted unasked.
 * `where` changes when it comes up afresh. A screen reader's press has no touch before it, so the time decides.
 */
const useOwn = (where: string) => {
  const landed = useRef(false), since = useRef(0);
  useLayoutEffect(() => { landed.current = false; since.current = performance.now(); }, [where]);
  return {
    onPointerDown: (e: { stopPropagation(): void }) => { e.stopPropagation(); landed.current = true; },
    onClickCapture: (e: MouseEvent) => { if (e.detail && !landed.current && e.timeStamp - since.current < TAP_CLICK_MS) { e.stopPropagation(); e.preventDefault(); } },
  };
};

/**
 * The small blue menu beside the marks held (#reader-select-menu, Newzik's): Copy, Cut, Color, Delete, and More for Duplicate
 * and Opacity. Color has two pages of ready colours, the `recent` ones on the first (#reader-more-colours). `at`: the box round the marks, in shares of the page. `color` null: these marks have none (a
 * picture, white-out, a shared layer). Mounted afresh when a drag ends, which is what fades it in.
 */
export function SelectMenu({ n, at, color, alpha, recent, onCopy, onCut, onDelete, onDuplicate, onColor, onCustom, onAlpha }: {
  n: number; at: Rect; color: string | null; alpha: number | null; recent: readonly Color[];
  onCopy: () => void; onCut: () => void; onDelete: () => void; onDuplicate: () => void;
  onColor: (ink: Color, hi: Color) => void; onCustom: (c: Color) => void; onAlpha: (a: number, done: boolean) => void;
}) {
  const own = useOwn(`${at.l} ${at.t}`), el = useRef<HTMLDivElement>(null), [open, setOpen] = useState<'color' | 'more' | null>(null), [more, setMore] = useState(false), place = useRef(() => {});
  useLayoutEffect(() => {
    // Written on the element, never through state: it follows a page that is scrolled or zoomed under it.
    place.current = () => {
      const m = el.current, reader = m?.closest('.dir-part-reader'), page = reader?.querySelector('.dir-part-reader-page > canvas')?.getBoundingClientRect();
      const r = reader?.querySelector('.dir-part-reader-room')?.getBoundingClientRect(), bar = reader?.querySelector('.dir-part-reader-bar')?.getBoundingClientRect();
      if (!m || !page || !r) return;
      const box = { l: page.left + at.l * page.width, t: page.top + at.t * page.height, r: page.left + at.r * page.width, b: page.top + at.b * page.height };
      const p = menuPlace(box, m.offsetWidth, m.offsetHeight, clearOf({ l: r.left, t: r.top, r: r.right, b: r.bottom }, bar && { l: bar.left, t: bar.top, r: bar.right, b: bar.bottom }, box));
      m.style.left = `${p.left}px`;
      m.style.top = `${p.top}px`;
    };
    place.current();
  });
  useEffect(() => {
    const reader = el.current?.closest('.dir-part-reader'), go = () => place.current(), sizes = new ResizeObserver(go);
    for (const c of reader?.querySelectorAll('.dir-part-reader-page > canvas, .dir-part-reader-room') ?? []) sizes.observe(c);
    // A page pinched small springs back with neither a scroll nor a new size (#reader-pinch-small).
    const moves = ['scroll', 'transitionend', 'transitioncancel'];
    for (const k of moves) reader?.addEventListener(k, go, true);
    return () => { sizes.disconnect(); for (const k of moves) reader?.removeEventListener(k, go, true); };
  }, []);
  const btn = (word: string, icon: ReactNode, go: () => void, on?: boolean) => (
    <button type="button" aria-label={word} title={word} aria-expanded={on} onClick={e => { giveBack(e.currentTarget); go(); }}>{icon}</button>
  );
  const swatch = (word: string, ink: string, go: () => void) => (
    <button key={word} type="button" aria-label={word} title={word} onClick={e => { giveBack(e.currentTarget); go(); setOpen(null); }}><i style={{ background: ink }} /></button>
  );
  const flip = (w: 'color' | 'more') => () => setOpen(open === w ? null : w);
  const said = alpha === null ? '' : `${Math.round(alpha * 100)} percent`;
  return (
    <div ref={el} className="dir-part-reader-selmenu" role="group" aria-label={n === 1 ? '1 mark selected' : `${n} marks selected`} {...own}>
      <div>
        {btn('Copy', <Copy size={22} aria-hidden />, onCopy)}
        {btn('Cut', <Scissors size={22} aria-hidden />, onCut)}
        {color && btn('Color', <i style={{ background: color }} />, flip('color'), open === 'color')}
        {btn('Delete', <Trash2 size={22} aria-hidden />, onDelete)}
        {btn('More', <MoreHorizontal size={22} aria-hidden />, flip('more'), open === 'more')}
      </div>
      {open === 'color' && color && (
        <div className="dir-part-reader-selcolors" role="group" aria-label="Color">
          {more ? MORE_COLOURS.map(h => swatch(h.name, h.ink, () => onCustom(h.ink))) : <>
            {PALETTE.map(h => swatch(h.name, h.ink, () => onColor(h.ink as Color, h.hi as Color)))}
            {recent.map(c => swatch(`Recent colour ${c}`, c, () => onCustom(c)))}
          </>}
          {/* Kept on the native change. An iPad says it at each colour and closes its picker if the keyboard goes: no giveBack here. */}
          <input type="color" aria-label="Custom colour" title="Custom colour: any colour you like" defaultValue={/^#[0-9a-f]{6}$/i.test(color) ? color : '#111111'}
            ref={i => { if (i) i.onchange = () => { const c = i.value.toLowerCase(); if (isColor(c)) onCustom(c); }; }} />
          {btn(more ? 'The first colors' : 'More colors', more ? <ChevronLeft size={22} aria-hidden /> : <ChevronRight size={22} aria-hidden />, () => setMore(!more))}
        </div>
      )}
      {open === 'more' && (
        <div className="dir-part-reader-selmore">
          <button type="button" onClick={e => { giveBack(e.currentTarget); onDuplicate(); }}><CopyPlus size={20} aria-hidden /> Duplicate</button>
          {alpha !== null && <label>Opacity
            <input type="range" min={MIN_ALPHA} max={1} step={0.05} value={alpha} aria-label="Opacity" aria-valuetext={said}
              onChange={e => onAlpha(Number(e.target.value), false)}
              // The element's own change is the letting go: one drag, one Undo.
              ref={i => { if (i) i.onchange = () => { onAlpha(Number(i.value), true); giveBack(i); }; }} />
          </label>}
        </div>
      )}
    </div>
  );
}

/** "Paste | X" where the page was touched (#reader-paste-here). `left` and `top` are on the page, so it stays there through a zoom. */
export function PasteHere({ left, top, onPaste, onClose }: { left: string; top: string; onPaste: () => void; onClose: () => void }) {
  const own = useOwn(`${left} ${top}`), el = useRef<HTMLDivElement>(null);
  // Over the touch; under it where the marking tools, or the top of the page's room, would cover it. Never past a side (the css).
  useLayoutEffect(() => {
    const m = el.current, reader = m?.closest('.dir-part-reader');
    if (!m) return;
    delete m.dataset.under;
    const r = m.getBoundingClientRect(), bar = reader?.querySelector('.dir-part-reader-bar')?.getBoundingClientRect(), room = reader?.querySelector('.dir-part-reader-room')?.getBoundingClientRect();
    if ((room && r.top < room.top) || (bar && r.top < bar.bottom && r.bottom > bar.top)) m.dataset.under = '';
  }, [left, top]);
  return (
    <div ref={el} className="dir-part-reader-pastehere" role="group" aria-label="Paste here" style={{ left: `clamp(110px, ${left}, calc(100% - 110px))`, top }} {...own}>
      <button type="button" onClick={e => { giveBack(e.currentTarget); onPaste(); }}>Paste</button>
      <button type="button" aria-label="Close" title="Close" onClick={e => { giveBack(e.currentTarget); onClose(); }}><X size={20} aria-hidden /></button>
    </div>
  );
}
