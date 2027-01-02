/**
 * Crop (#reader-crop, after Newzik's): the frame stays still and the music moves in it. Two fingers size it and move it, one
 * finger moves it. What is in the frame is what the reader shows of that page. The arrows and the page strip go to other
 * pages, and each page keeps what was done to it. The slider turns the page about the middle of the frame, to straighten a
 * crooked scan, with a grid to hold it against. The "..." menu puts one page's crop on all pages, the odd ones or the even
 * ones of its part, and takes crops off. Nothing is saved before Done, so Cancel puts everything back.
 *
 * A crop changes only what is drawn: marks stay where they were written. It is kept by the part file's own page (layers.ts),
 * so in a concert book each page has its own part's. It is never larger than the page.
 */
import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { ChevronLeft, ChevronRight, Copy, Ellipsis, Minus, Plus, RotateCcw } from 'lucide-react';
import type { PDFDocumentProxy } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { useModalA11y } from '../../shared/useModalA11y';
import { MAX_TURN, type PartCrop } from './layers';
import { PageScrubber } from './PageScrubber';
import { usePagePicture } from './usePagePicture';
import { recut } from './pagePoints';
import { curlPage, curls, endCurl } from './pageCurl';
import { shrinkBack } from './shrinkBack';
import { readSettings } from './readerSettings';
import './pageCurl.css';
import './CropMode.css';

/** The slider's places, from straight to `MAX_TURN`, close together where a scan is a little crooked: a finger cannot pick out
 *  a quarter of a degree among ninety. */
const TURNS = [...steps(0, 5, 0.25), ...steps(5, 10, 0.5), ...steps(10, 20, 1), ...steps(20, MAX_TURN, 2.5), MAX_TURN];
function steps(from: number, to: number, by: number) { return Array.from({ length: (to - from) / by }, (_, i) => from + i * by); }
const turnAt = (i: number) => Math.sign(i) * TURNS[Math.abs(i)];
/** ...and the place nearest a turn. */
const placeOf = (r: number) => Math.sign(r) * TURNS.reduce((best, t, i) => (Math.abs(t - Math.abs(r)) < Math.abs(TURNS[best] - Math.abs(r)) ? i : best), 0);
const WHOLE: PartCrop = { x: 0, y: 0, w: 1, h: 1 };
/** How wide the page is drawn, in pixels: still sharp when it is made larger. */
const PICTURE_PX = 1600;
/** The smallest part of a page that fills the frame: the music five times as large. */
const LEAST = 0.2;
/** A finger has moved past this, in pixels: until then it is at rest, and nothing is cropped by it. */
const MOVED = 4;
const MID = [0.5, 0.5] as const;
/** No page is marked on the strip here. */
const NONE: ReadonlySet<number> = new Set();

/** A page of what is open: its part, its own page of `count`, its crop as saved, and whether the part's margins are trimmed. */
/** `no`: the page's number as posted, which says whether it is an odd one: a scan is crooked by the side of the sheet, in any order (#reader-rearrange). */
export interface CropPage { path: string; p: number; no: number; count: number; crop: PartCrop | null; trim: boolean }
/** What Done hands over for one part: the pages that were touched (null: no crop). */
export interface CropChange { path: string; count: number; pages: ReadonlyMap<number, PartCrop | null> }

const NO_CROPS = 'There is now no crop on any page of this part.';
type Pt = readonly [number, number];
type Which = 'all' | 'odd' | 'even';

export function CropMode({ doc, pages, page: first, of, said, starts, autoBox, ink, onDone, onCancel }: {
  doc: PDFDocumentProxy;
  pages: number;
  /** The page to open on. */
  page: number;
  /** A page's part and crop, or null where none can be kept: the concert's own page, a TACET page, settings still on their way. */
  of: (n: number) => CropPage | null;
  /** A page's number as the reader says it, and out of how many. */
  said: (n: number) => { n: number; of: number };
  /** The pages where a piece begins. */
  starts: ReadonlySet<number>;
  /** The automatic margins of a page, or null for a blank page: where a page with its margins trimmed begins. */
  autoBox: (n: number) => Promise<PartCrop | null>;
  /** Draws the marks on page `n`, in its points: `wo`, what lies under the ink. */
  ink?: (ctx: CanvasRenderingContext2D, n: number, wo: boolean) => void;
  /** Save what was touched, and read on at `page`. */
  onDone: (changes: CropChange[], page: number) => void;
  onCancel: () => void;
}) {
  const [page, setPage] = useState(first);
  /** What was done since the screen opened, by part and by the part's own page. */
  const [edits, setEdits] = useState<ReadonlyMap<string, CropChange>>(new Map());
  const [autos, setAutos] = useState<ReadonlyMap<number, PartCrop | null>>(new Map());
  const [menu, setMenu] = useState(false);
  const [note, setNote] = useState('');
  /** The slider is in hand; two fingers are on the music. Either one shows the grid, and neither ends the other's. */
  const [grid, setGrid] = useState(false), [pair, setPair] = useState(false);
  const frame = useRef<HTMLDivElement>(null), stage = useRef<HTMLDivElement>(null);
  const box = useModalA11y<HTMLDivElement>(onCancel, true, { closeOnBack: true });
  // Done or Cancelled, the screen is put back for a fifth of a second and fades to the reader under it.
  const leaves = useCallback((el: HTMLDivElement | null) => { box.current = el; return shrinkBack(el); }, [box]);
  const card = useModalA11y<HTMLDivElement>(() => setMenu(false), menu, { closeOnBack: true }); // or Back would leave Crop, and all that is not saved yet

  const on = of(page), edited = on && edits.get(on.path)?.pages, mine = on ? (edited?.has(on.p) ? edited.get(on.p)! : on.crop) : null;
  // A page with its margins trimmed and no crop of its own begins as the reader shows it.
  const wants = !!on?.trim && !mine, cut = mine ?? (wants ? autos.get(page) : null) ?? WHOLE;
  useEffect(() => {
    if (!wants || autos.has(page)) return;
    let dead = false;
    const got = (b: PartCrop | null) => { if (!dead) setAutos(m => new Map(m).set(page, b)); };
    void autoBox(page).then(got, () => got(null));
    return () => { dead = true; };
  }, [wants, page, autos, autoBox]);
  const { canvas, of: shown, ready: drawn, bad, again } = usePagePicture(doc, page, PICTURE_PX, ink && ((ctx, wo) => ink(ctx, page, wo))), paper = shown?.size;
  /** The page on screen is the one meant, as the reader shows it: until then nothing moves it. */
  const unread = wants && !autos.has(page), ready = drawn && !unread, can = ready && !!on;

  /** Another page comes up under the reader's page curl (#reader-curl), the way it was turned. Settings, Animation off: none. */
  const room = useRef<HTMLDivElement>(null), seen = useRef(0), up = shown?.n ?? 0;
  useLayoutEffect(() => {
    const was = seen.current;
    seen.current = up;
    if (was && up !== was && curls(performance.now(), !readSettings().anim)) curlPage(room.current!, frame.current!, [0, 1], up < was);
  }, [up]);
  useEffect(() => endCurl, []);

  /** Pages of this page's part, by the part's own numbers. */
  const put = (to: (p: number) => PartCrop | null | undefined) => {
    if (!on) return;
    setEdits(m => {
      const now = new Map(m.get(on.path)?.pages);
      for (let p = 1; p <= on.count; p++) { const c = to(p); if (c !== undefined) now.set(p, c); }
      return new Map(m).set(on.path, { path: on.path, count: on.count, pages: now });
    });
  };
  /** The fingers that are down; and where they were, how far apart, and the cut, when the last one came or went. */
  const hands = useRef(new Map<number, Pt>());
  const from = useRef<{ at: Pt; far: number; cut: PartCrop; on: boolean } | null>(null);
  /** This page's cut, as it is now: a finger that rests on the music has it too, and goes on from there. */
  const mend = (to: (c: PartCrop) => PartCrop) => {
    const now = to(from.current?.cut ?? cut);
    if (from.current) from.current.cut = now;
    setNote('');
    put(p => (p === on?.p ? now : undefined));
  };
  const move = (a: Pt, b: Pt, k: number) => { if (can && paper) mend(c => recut(c, paper, a, b, k, LEAST)); };
  const turn = (r: number) => mend(({ x, y, w, h }) => ({ x, y, w, h, ...(r ? { r } : {}) }));
  // Odd and even as the page numbers on screen have them: a piece may be two parts, one after the other.
  const plus = on ? on.no - on.p : 0, takes = (which: Which, p: number) => which === 'all' || (p + plus) % 2 === (which === 'odd' ? 1 : 0);
  /** A part of one page has no even one, or no odd one: no row says it was done. */
  const some = (which: Which) => !!on && (takes(which, 1) || (on.count > 1 && takes(which, 2)));
  const apply = (which: Which) => {
    if (!on) return;
    // What is in the frame, a trimmed page's too (its rows wait for those margins: none yet is not none).
    const c = mine ?? (wants ? autos.get(page) : null) ?? null;
    put(p => (takes(which, p) ? c : undefined));
    setMenu(false);
    setNote(c ? `This crop is now on ${which === 'all' ? 'all' : `the ${which}`} pages of this part.` : which === 'all' ? NO_CROPS : `There is now no crop on the ${which} pages of this part.`);
  };
  const reset = (all: boolean) => {
    put(p => (all || p === on?.p ? null : undefined));
    setMenu(false);
    setNote(all ? NO_CROPS : 'There is now no crop on this page.');
  };

  const spread = () => {
    const [a, b] = [...hands.current.values()];
    return b ? { at: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] as const, far: Math.hypot(b[0] - a[0], b[1] - a[1]) } : { at: a, far: 0 };
  };
  const begin = (moving: boolean) => { from.current = hands.current.size ? { ...spread(), cut: from.current?.cut ?? cut, on: moving } : null; };
  /** A place on the screen, in shares of the frame. */
  const share = ([x, y]: Pt): Pt => { const r = frame.current!.getBoundingClientRect(); return [(x - r.left) / r.width, (y - r.top) / r.height]; };
  const down = (e: ReactPointerEvent<HTMLElement>) => {
    if (e.button || !can || hands.current.size > 1 || (e.target as Element).closest('button')) return;
    hands.current.set(e.pointerId, [e.clientX, e.clientY]);
    begin(!!from.current?.on);
    if (hands.current.size > 1) setPair(true);
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* a pointer the page no longer holds */ }
  };
  const moved = (e: ReactPointerEvent<HTMLElement>) => {
    const f = from.current;
    if (!f || !hands.current.has(e.pointerId)) return;
    hands.current.set(e.pointerId, [e.clientX, e.clientY]);
    const now = spread();
    if (!f.on && Math.hypot(now.at[0] - f.at[0], now.at[1] - f.at[1]) <= MOVED && Math.abs(now.far - f.far) <= MOVED) return;
    move(share(f.at), share(now.at), f.far && now.far ? now.far / f.far : 1);
    // Held to the edge of the page, it starts again from here, or the way back would begin with nothing happening.
    from.current = { ...now, cut: f.cut, on: true };
  };
  const lift = (e: ReactPointerEvent<HTMLElement>) => { if (hands.current.delete(e.pointerId)) { begin(!!from.current?.on); setPair(false); } };
  /** Another page, or the menu over this one: whatever finger is down lets go of it. */
  const go = useCallback((n: number) => { hands.current.clear(); from.current = null; setPair(false); setNote(''); setPage(n); }, []);

  // A mouse wheel or a trackpad: two fingers move the music, a pinch (the wheel with Ctrl) sizes it. Listened for by hand, to
  // keep the browser from making the whole screen larger.
  const wheel = useEffectEvent((e: WheelEvent) => {
    e.preventDefault();
    const at = [e.clientX, e.clientY] as const, a = share(at);
    if (e.ctrlKey) move(a, a, Math.exp(-e.deltaY * 0.01)); else move(a, share([at[0] - e.deltaX, at[1] - e.deltaY]), 1);
  });
  useEffect(() => {
    const el = stage.current;
    el?.addEventListener('wheel', wheel, { passive: false });
    return () => el?.removeEventListener('wheel', wheel);
  }, []);
  const size = (k: number) => move(MID, MID, k);
  const keys = (e: ReactKeyboardEvent) => {
    const by = e.shiftKey ? 0.1 : 0.02, [dx, dy] = { ArrowLeft: [-by, 0], ArrowRight: [by, 0], ArrowUp: [0, -by], ArrowDown: [0, by] }[e.key] ?? [0, 0];
    if (dx || dy) move(MID, [0.5 + dx, 0.5 + dy], 1); else if (e.key === '+' || e.key === '=') size(1.05); else if (e.key === '-') size(1 / 1.05); else return;
    e.preventDefault();
  };

  // The strip has a picture of every page: not drawn again at each move of a finger.
  const strip = useMemo(() => <PageScrubber doc={doc} pages={pages} page={page} lastOn={page} marked={NONE} starts={starts} onGo={go} />, [doc, pages, page, starts, go]);
  const r = cut.r ?? 0, hold = { onPointerDown: () => setGrid(true), onPointerUp: () => setGrid(false), onPointerCancel: () => setGrid(false), onKeyDown: () => setGrid(true), onKeyUp: () => setGrid(false), onBlur: () => setGrid(false) };
  const ratio = paper ? (paper.width * cut.w) / (paper.height * cut.h) : 0.77, num = said(page), least = cut.w <= LEAST || cut.h <= LEAST, most = cut.w >= 0.999 || cut.h >= 0.999;
  const row = (word: string, Icon: typeof Copy, act: () => void, wait = false) => <button type="button" disabled={wait} onClick={act}><Icon size={20} aria-hidden />{word}</button>;
  return (
    <div ref={leaves} className="crop-mode" role="dialog" aria-modal="true" aria-label="Crop" tabIndex={-1} data-shallow={ratio > 1.5 || undefined} style={{ '--ratio': ratio } as React.CSSProperties}>
      <header className="crop-top">
        <button type="button" className="crop-text" onClick={onCancel}>Cancel</button>
        <h2>Crop</h2>
        <button type="button" className="crop-more" aria-label="More" title="More" aria-haspopup="dialog" aria-expanded={menu} disabled={!on} onClick={() => { go(page); setMenu(true); }}><Ellipsis size={24} aria-hidden /></button>
        <button type="button" className="crop-text crop-done" onClick={() => onDone([...edits.values()], page)}>Done</button>
      </header>
      {/* Shut on the click, never before: gone by then, an iPad gives that click to what is under it, and Cancel lost every crop. */}
      {menu && <div className="crop-beside" onPointerDown={e => e.preventDefault()} onClick={() => setMenu(false)} />}
      {/* Shut, it stays in the page so that it can shrink back into its button. */}
      <div ref={card} className="crop-menu" role="dialog" aria-label="More" tabIndex={-1} data-off={!menu || undefined} inert={!menu}>
        {row('Apply to all pages', Copy, () => apply('all'), unread)}
        {some('odd') && row('Apply to odd pages', Copy, () => apply('odd'), unread)}
        {some('even') && row('Apply to even pages', Copy, () => apply('even'), unread)}
        <hr />
        {row('Reset this page', RotateCcw, () => reset(false))}
        {row('Reset all pages', RotateCcw, () => reset(true))}
      </div>
      <div className="crop-turn">
        <input type="range" aria-label="Straighten" aria-valuetext={`${r} degrees`} min={1 - TURNS.length} max={TURNS.length - 1} step={1} value={placeOf(r)} disabled={!can} onChange={e => turn(turnAt(Number(e.target.value)))} {...hold} />
        <button type="button" aria-label={`Turned ${r} degrees. Back to 0`} title="Back to 0" disabled={!can || !r} onClick={() => turn(0)}>{r}°</button>
      </div>
      <div ref={stage} className="crop-stage" onPointerDown={down} onPointerMove={moved} onPointerUp={lift} onPointerCancel={lift}>
        <div ref={room} className="crop-room">
          <div ref={frame} className="crop-frame" role="group" tabIndex={0} aria-busy={!ready} data-grid={grid || pair || undefined} aria-label={`Page ${num.n} in its frame. Arrow keys move it, plus and minus size it`} onKeyDown={keys}>
            <canvas ref={canvas} aria-hidden style={{ width: `${100 / cut.w}%`, height: `${100 / cut.h}%`, left: `${(-cut.x / cut.w) * 100}%`, top: `${(-cut.y / cut.h) * 100}%`,
              ...(r ? { rotate: `${r}deg`, transformOrigin: `${(cut.x + cut.w / 2) * 100}% ${(cut.y + cut.h / 2) * 100}%` } : {}) }} />
            {bad && <div className="crop-bad"><p>This page did not draw.</p><button type="button" className="crop-text" onClick={again}>Try again</button></div>}
          </div>
        </div>
        <button type="button" className="crop-arrow" disabled={page <= 1} aria-label="Previous page" title="Previous page" onClick={() => go(page - 1)}><ChevronLeft size={26} aria-hidden /></button>
        <button type="button" className="crop-arrow crop-next" disabled={page >= pages} aria-label="Next page" title="Next page" onClick={() => go(page + 1)}><ChevronRight size={26} aria-hidden /></button>
      </div>
      <div className="crop-foot">
        <button type="button" aria-label="Smaller" title="Smaller" disabled={!can || most} onClick={() => size(1 / 1.1)}><Minus size={22} aria-hidden /></button>
        <p><b>Page {num.n} of {num.of}</b><span role="status">{note || (!on ? 'This page cannot be cropped now.' : 'Two fingers size and move the music.')}</span></p>
        <button type="button" aria-label="Larger" title="Larger" disabled={!can || least} onClick={() => size(1.1)}><Plus size={22} aria-hidden /></button>
      </div>
      {strip}
    </div>
  );
}
