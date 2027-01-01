/**
 * Rearrange (#reader-rearrange, after Newzik's): the pages of one part as small pictures, in the player's own order. A tap
 * picks a page; the buttons at the foot move what is picked, turn it, copy it or take it out, and put a blank page in. A
 * page held (or dragged with a mouse) goes where it is let go. Undo and Redo, and "Put back as posted" always in sight.
 *
 * It changes only the list (pageOrder.ts). The posted file and the marks on it are never touched, so a page taken out has
 * its marks when it comes back. Nothing is saved before Done. Loaded only when it is opened.
 */
import { useEffect, useEffectEvent, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { Check, Copy, FilePlus, Grid2x2, MoveHorizontal, Redo2, RotateCw, Trash2, Undo2 } from 'lucide-react';
import { useModalA11y } from '../../shared/useModalA11y';
import { MAX_ORDER, asPosted, broughtBack, copied, fittedOrder, movedTo, orderFor, takenOut, turnedPages, withBlank, without, type Item, type Ord, type OrderPage } from './pageOrder';
import './RearrangeMode.css';

/** A page held this long is taken up; one that moves first scrolls. The pens' own times (penDrag.ts). */
const HOLD_MS = 300, SLOP = 8;
/** This near the top or the foot of the list, a page held there scrolls it: the nearer, the faster, to so many points a frame. */
const EDGE = 48, STEP = 10;
/** How wide a page is, at the least, for each size of the grid. */
const SIZES = [104, 150, 220];
/** Each page on the screen has an id of its own: two copies of one are not the same. */
let ids = 0;
const newId = () => ++ids;
const keyed = (l: readonly OrderPage[]): Item[] => l.map(e => ({ ...e, id: newId() }));
const pagesSaid = (n: number) => (n === 1 ? '1 page' : `${n} pages`);

/** A page's picture, drawn once it comes near the screen. */
function Thumb({ p, q, picture }: { p: number; q?: number; picture: (p: number) => Promise<string | null> }) {
  const [url, setUrl] = useState(''), at = useRef<HTMLSpanElement>(null);
  const draw = useEffectEvent(() => picture(p));
  useEffect(() => {
    let live = true;
    const io = new IntersectionObserver(seen => {
      if (!seen.some(s => s.isIntersecting)) return;
      io.disconnect();
      void draw().then(u => { if (live && u) setUrl(u); }, () => {});
    }, { rootMargin: '300px' });
    if (at.current) io.observe(at.current);
    return () => { live = false; io.disconnect(); };
  }, [p]);
  return <span ref={at} className="rearr-pic">{url ? <img src={url} alt="" draggable={false} style={q ? { rotate: `${q}deg` } : undefined} /> : <i />}</span>;
}

export default function RearrangeMode({ name, count, page, ord, picture, onDone, onCancel }: {
  /** The part, in words, where more than one is open. */
  name?: string;
  /** How many pages the posted file has, and the one to open on. */
  count: number; page: number;
  ord: Ord;
  /** A small picture of the posted file's page `p`, as posted. */
  picture: (p: number) => Promise<string | null>;
  onDone: (list: OrderPage[]) => void;
  onCancel: () => void;
}) {
  const [steps, setSteps] = useState<{ all: readonly Item[][]; at: number }>(() => ({ all: [keyed(orderFor(ord, count) ?? asPosted(count))], at: 0 }));
  const list = steps.all[steps.at];
  const [picked, setPicked] = useState<ReadonlySet<number>>(new Set());
  /** Move was pressed: the next page tapped is the one they go before. */
  const [moving, setMoving] = useState(false);
  const [note, setNote] = useState('');
  const [size, setSize] = useState(1);
  const fitted = fittedOrder(ord, count);
  const leave = () => { if (!steps.at || window.confirm('Leave without saving your page order?')) onCancel(); };
  const grid = useRef<HTMLDivElement>(null);
  // Opened on the page the reader was at.
  const first = useEffectEvent(() => { const i = list.findIndex(e => e.p === page); if (i > 0) grid.current?.querySelector<HTMLElement>(`[data-i="${i}"]`)?.scrollIntoView({ block: 'center' }); });
  useEffect(() => { first(); }, []);

  const put = (now: Item[], said: string) => {
    setMoving(false);
    if (now.length > MAX_ORDER) { setNote(`A part holds no more than ${MAX_ORDER} pages.`); return; }
    setSteps(s => ({ all: [...s.all.slice(0, s.at + 1), now], at: s.at + 1 }));
    setNote(said);
  };
  const step = (by: -1 | 1) => { setMoving(false); setSteps(s => ({ ...s, at: s.at + by })); setPicked(new Set()); setNote(by < 0 ? 'Undone' : 'Done again'); };
  /** What is picked and still there: a step back may have taken a copy away. */
  const on = new Set(list.filter(e => picked.has(e.id)).map(e => e.id)), n = on.size, some = list.some(e => on.has(e.id) && e.p > 0);
  const posted = list.length === count && list.every((e, i) => e.p === i + 1 && !e.q), out = takenOut(list, count);
  const goTo = (to: number | null, who: ReadonlySet<number> = on) => {
    const now = movedTo(list, who, to);
    setMoving(false);
    if (now.every((e, i) => e.id === list[i].id)) return;
    put(now, `Moved to ${now.findIndex(e => who.has(e.id)) + 1}.`);
  };
  const tap = (e: Item) => {
    if (moving) { goTo(e.id); return; }
    setNote('');
    setPicked(new Set(on.has(e.id) ? [...on].filter(i => i !== e.id) : [...on, e.id]));
  };
  const take = () => {
    const now = without(list, on);
    if (!now) { setNote('A part keeps one page at least.'); return; }
    put(now, `${pagesSaid(n)} taken out. Marks on a page are kept for when it comes back.`);
    setPicked(new Set());
  };

  // ── A page in the hand ──
  const press = useRef<{ id: number; el: HTMLElement; item: number; x0: number; y0: number; x: number; y: number } | null>(null);
  const held = useRef<{ who: ReadonlySet<number>; to: number | null | undefined; top: number } | null>(null);
  const timer = useRef(0), frame = useRef(0), hushed = useRef(false);
  const cells = () => [...(grid.current?.querySelectorAll<HTMLElement>('.rearr-page') ?? [])];
  /** Put down where it was. True if one was in the hand. */
  const dropIt = () => {
    const had = !!held.current;
    window.clearTimeout(timer.current);
    cancelAnimationFrame(frame.current);
    press.current?.el.style.removeProperty('translate');
    grid.current?.removeAttribute('data-held');
    for (const c of cells()) { c.removeAttribute('data-held'); c.removeAttribute('data-gap'); }
    press.current = held.current = null;
    return had;
  };
  const box = useModalA11y<HTMLDivElement>(() => { if (dropIt()) return; if (moving) setMoving(false); else leave(); }, true, { closeOnBack: true });
  const follow = () => {
    const at = press.current, h = held.current, el = grid.current;
    if (!at || !h || !el) return;
    const r = el.getBoundingClientRect();
    const deep = Math.max(-EDGE, Math.min(EDGE, at.y > r.bottom - EDGE ? at.y - r.bottom + EDGE : at.y < r.top + EDGE ? at.y - r.top - EDGE : 0));
    el.scrollTop += Math.trunc((deep / EDGE) * STEP);
    at.el.style.translate = `${at.x - at.x0}px ${at.y - at.y0 + el.scrollTop - h.top}px`;
    // The place nearest the finger: before the page there, or after it on its right half.
    let best = -1, far = Infinity, after = false;
    const all = cells();
    all.forEach((c, i) => {
      if (c === at.el) return;
      const b = c.getBoundingClientRect(), dx = at.x - (b.left + b.width / 2), dy = at.y - (b.top + b.height / 2), d = Math.hypot(dx, dy * 2);
      if (d < far) { far = d; best = i; after = dx > 0; }
    });
    const next = all.slice(best + (after ? 1 : 0)).find(c => c !== at.el), last = !next;
    for (const c of all) c.removeAttribute('data-gap');
    if (best >= 0) { (last ? all.findLast(c => c !== at.el) : next)?.setAttribute('data-gap', last ? 'after' : 'before'); h.to = last ? null : Number(next!.dataset.id); }
    frame.current = requestAnimationFrame(follow);
  };
  const lift = () => {
    const at = press.current, el = grid.current;
    if (!at || !el) return;
    try { at.el.setPointerCapture(at.id); } catch { press.current = null; return; }
    held.current = { who: on.has(at.item) ? on : new Set([at.item]), to: undefined, top: el.scrollTop };
    el.setAttribute('data-held', '');
    for (const c of cells()) if (held.current.who.has(Number(c.dataset.id))) c.setAttribute('data-held', '');
    follow();
  };
  const down = (e: PointerEvent) => {
    hushed.current = false;
    const el = (e.target as Element).closest<HTMLElement>('.rearr-page');
    if (held.current || e.button || !el || moving) return;
    window.clearTimeout(timer.current);
    press.current = { id: e.pointerId, el, item: Number(el.dataset.id), x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY };
    if (e.pointerType !== 'mouse') timer.current = window.setTimeout(lift, HOLD_MS);
  };
  const move = (e: PointerEvent) => {
    const at = press.current;
    if (at?.id !== e.pointerId) return;
    at.x = e.clientX; at.y = e.clientY;
    if (held.current || Math.hypot(at.x - at.x0, at.y - at.y0) <= SLOP) return;
    if (e.pointerType === 'mouse' && e.buttons) lift(); else dropIt();
  };
  const up = (e: PointerEvent) => {
    const at = press.current, h = held.current;
    // Safari says the pointer is lost as the page takes it over from the picture inside it.
    if (at?.id !== e.pointerId || (e.type === 'lostpointercapture' && at.el.hasPointerCapture(e.pointerId))) return;
    const gone = Math.hypot(at.x - at.x0, at.y - at.y0) > SLOP;
    hushed.current = !!h && gone;
    dropIt();
    if (h && gone && e.type === 'pointerup' && h.to !== undefined) { if (e.pointerType !== 'mouse') hushed.current = true; goTo(h.to, h.who); }
  };
  const hands = useEffectEvent((e: Event) => {
    if (e.type === 'pointerdown') down(e as PointerEvent); else if (e.type === 'pointermove') move(e as PointerEvent);
    // Once a page is held the finger moves it and does not scroll the list: an iPad asks this of touchmove, not of touch-action.
    else if (e.type === 'touchmove') { if (held.current && e.cancelable) e.preventDefault(); }
    else if (e.type === 'contextmenu') { if (press.current) e.preventDefault(); }
    else if (e.type === 'click') { if (hushed.current && (e as MouseEvent).detail) { e.preventDefault(); e.stopPropagation(); } hushed.current = false; }
    else up(e as PointerEvent);
  });
  const stop = useEffectEvent(() => { dropIt(); });
  useEffect(() => {
    const el = grid.current;
    if (!el) return;
    const done = new AbortController(), { signal } = done, hear = (e: Event) => hands(e);
    for (const t of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'lostpointercapture', 'contextmenu']) el.addEventListener(t, hear, { signal });
    el.addEventListener('touchmove', hear, { passive: false, signal });
    el.addEventListener('click', hear, { capture: true, signal });
    return () => { done.abort(); stop(); };
  }, []);

  /** Arrows, Home and End go from page to page. */
  const keys = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const all = cells(), i = all.indexOf((e.target as HTMLElement).closest<HTMLElement>('.rearr-page')!);
    if (i < 0) return;
    const wide = all.findIndex(c => c.offsetTop > all[0].offsetTop), row = wide < 0 ? all.length : wide;
    const to = { ArrowLeft: i - 1, ArrowRight: i + 1, ArrowUp: i - row, ArrowDown: i + row, Home: 0, End: all.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    all[to]?.focus();
  };
  const act = (word: string, Icon: typeof Copy, go: () => void, can: boolean, lit = false) => (
    <button type="button" disabled={!can} aria-pressed={lit || undefined} onClick={go}><Icon size={22} aria-hidden /><span>{word}</span></button>
  );
  const said = moving ? `Tap the page ${n === 1 ? 'it goes' : 'they go'} before, or “To the end”.` : note || (n ? `${pagesSaid(n)} picked` : 'Tap a page to pick it, or hold it and drag. Only you see this order, and your marks stay on their pages.');
  return (
    <div ref={box} className="rearr" role="dialog" aria-modal="true" aria-label="Rearrange pages" tabIndex={-1}>
      <header className="rearr-top">
        <button type="button" className="rearr-text" onClick={leave}>Cancel</button>
        <h2>Rearrange{name && <small>{name}</small>}</h2>
        <button type="button" className="rearr-text rearr-done" onClick={() => onDone(list)}>Done</button>
      </header>
      <div className="rearr-tools">
        <button type="button" className="rearr-round" aria-label="Undo" title="Undo" disabled={!steps.at} onClick={() => step(-1)}><Undo2 size={22} aria-hidden /></button>
        <button type="button" className="rearr-round" aria-label="Redo" title="Redo" disabled={steps.at >= steps.all.length - 1} onClick={() => step(1)}><Redo2 size={22} aria-hidden /></button>
        <button type="button" className="rearr-text" disabled={posted} onClick={() => { put(keyed(asPosted(count)), 'Every page is back as posted.'); setPicked(new Set()); }}>Put back as posted</button>
        <button type="button" className="rearr-round" aria-label={`Page size: ${['small', 'middle', 'large'][size]}`} title="Page size" onClick={() => setSize((size + 1) % SIZES.length)}><Grid2x2 size={22} aria-hidden /></button>
      </div>
      {fitted && steps.at === 0 && <div className="rearr-note"><p>This part was replaced by a copy with {pagesSaid(count)}, so it shows as posted. Look at it first: its pages may not be the ones you knew.</p>
        <button type="button" className="rearr-text" onClick={() => put(keyed(fitted), 'Your order, on the new copy. Look through it before Done.')}>Use my old order</button></div>}
      <div ref={grid} className="rearr-grid" data-moving={moving || undefined} style={{ '--least': `${SIZES[size]}px` } as React.CSSProperties} onKeyDown={keys}>
        <div className="rearr-pages" role="group" aria-label="Pages, in your order">
          {list.map((e, i) => (
            <button key={e.id} type="button" className="rearr-page" data-id={e.id} data-i={i} aria-pressed={moving ? undefined : on.has(e.id)} data-on={on.has(e.id) || undefined} onClick={() => tap(e)}
              aria-label={`${moving ? 'Put before ' : ''}${e.p ? `Page ${i + 1}${e.p !== i + 1 ? `, page ${e.p} as posted` : ''}${e.q ? `, turned ${e.q} degrees` : ''}` : `Page ${i + 1}, blank`}`}>
              {e.p ? <Thumb p={e.p} q={e.q} picture={picture} /> : <span className="rearr-pic"><i data-blank>Blank</i></span>}
              <span className="rearr-num"><b>{i + 1}</b>{e.p > 0 && e.p !== i + 1 && <small>was {e.p}</small>}</span>
              {on.has(e.id) && <Check className="rearr-tick" size={16} strokeWidth={3} aria-hidden />}
            </button>
          ))}
          {moving && <button type="button" className="rearr-end" onClick={() => goTo(null)}>To the end</button>}
        </div>
        {out.length > 0 && !moving && <section className="rearr-out" aria-label="Taken out">
          <h3>Taken out</h3>
          <p>Tap one to put it back.</p>
          <div className="rearr-pages">{out.map(p => (
            <button key={p} type="button" className="rearr-gone" aria-label={`Put page ${p} back`} onClick={() => put(broughtBack(list, p, newId()), `Page ${p} is back.`)}>
              <Thumb p={p} picture={picture} /><span className="rearr-num"><b>{p}</b></span>
            </button>
          ))}</div>
        </section>}
      </div>
      <p className="rearr-said" role="status">{said}</p>
      <div className="rearr-foot" role="group" aria-label="The pages picked">
        {act('Move', MoveHorizontal, () => { setNote(''); setMoving(!moving); }, n > 0 && n < list.length, moving)}
        {act('Turn', RotateCw, () => put(turnedPages(list, on), 'Turned to the right.'), some)}
        {act('Copy', Copy, () => put(copied(list, on, newId), `${pagesSaid(n)} copied. A copy shows the same marks.`), n > 0)}
        {act('Blank page', FilePlus, () => put(withBlank(list, on, newId()), 'A blank page is in.'), true)}
        {act('Take out', Trash2, take, n > 0)}
      </div>
    </div>
  );
}
