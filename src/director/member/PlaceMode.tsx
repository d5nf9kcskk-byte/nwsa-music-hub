/**
 * The Jump screen (#reader-jumps, after Newzik's): the page they jump From and the page they land on, side by side (one
 * over the other on a narrow phone), a slider under each. A tap puts the spot there, a drag moves it, the red x takes the
 * jump off. Each jump is one pair, with a button of its own at the top. Nothing is saved before the tick, so X and Delete
 * all ask nothing. Loaded only when it is opened.
 */
import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, Check, ChevronLeft, ChevronRight, HelpCircle, Plus, X } from 'lucide-react';
import type { PDFDocumentProxy } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { GrowTextarea } from '../../shared/GrowTextarea';
import { useModalA11y } from '../../shared/useModalA11y';
import { letGoUnlessHeld } from './heldPages';
import { SpotName } from './MusicSpots';
import { SPOT_W, jumpLabel, onPage, type Jump, type Place } from './spots';
import './placeMode.css';

type Side = 'from' | 'to';
/** `n`: the label just as it is typed (`named` is the label itself). */
type Pair = Partial<Record<Side, Place>> & { n?: string };
const named = (v: Pair) => jumpLabel(v.n ?? '');
export type Size = { width: number; height: number };
/** Draws the player's marks on one page of the part, in its points: `wo`, what lies under the ink. */
export type InkOf = (ctx: CanvasRenderingContext2D, p: number, wo: boolean) => void;

const WORD = { from: 'From', to: 'To' } as const;
/** How wide a picture is drawn, in pixels: sharp at the widest it is shown on an iPad. */
const PICTURE_PX = 1000;

/** One page, as large as its room allows. `children` lie on it once it is drawn, placed by its size in points. */
export function Picture({ doc, n, p, ink, word, onDown, onMove, onUp, children }: {
  doc: PDFDocumentProxy; n: number; p: number; ink?: InkOf; word: string;
  onDown: (e: ReactPointerEvent<HTMLElement>, size: Size) => void; onMove: (e: ReactPointerEvent<HTMLElement>, size: Size) => void; onUp: (e: ReactPointerEvent<HTMLElement>) => void;
  children: (size: Size) => ReactNode;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [drawn, setDrawn] = useState<{ n: number; size: Size } | null>(null);
  const [bad, setBad] = useState(0);
  useEffect(() => {
    let dead = false, task: { cancel: () => void } | null = null;
    void (async () => {
      const page = await doc.getPage(n), off = document.createElement('canvas');
      try {
      const size = page.getViewport({ scale: 1 }), scale = PICTURE_PX / size.width, vp = page.getViewport({ scale });
      // Off screen first: the page before stays up until this one is whole.
      const ctx = off.getContext('2d');
      off.width = Math.ceil(vp.width); off.height = Math.ceil(vp.height);
      if (dead || !ctx) return;
      const t = page.render({ canvas: off, viewport: vp, annotationMode: 0 });
      task = t;
      await t.promise;
      const c = canvas.current;
      if (dead || !c) return;
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      ink?.(ctx, p, true);
      ctx.globalCompositeOperation = 'multiply';
      ink?.(ctx, p, false);
      c.width = off.width; c.height = off.height;
      c.getContext('2d')?.drawImage(off, 0, 0);
      setDrawn({ n, size: { width: size.width, height: size.height } });
      setBad(0);
      // Drawn or called off: an iPhone keeps what is not let go by hand, and runs out.
      } finally { off.width = off.height = 0; letGoUnlessHeld(page); }
    })().catch(() => { if (!dead) setBad(n); });
    return () => { dead = true; task?.cancel(); };
    // The marks as they stand when the page is drawn: none can be made while this screen is up.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc, n, p]);
  const size = drawn?.size, ready = drawn?.n === n;
  return (
    <div className="place-room">
      <div className="place-page" role="group" aria-label={word} aria-busy={!ready} style={{ '--ratio': size ? size.width / size.height : 0.77 } as React.CSSProperties}
        onPointerDown={e => { if (ready && size) onDown(e, size); }} onPointerMove={e => { if (size) onMove(e, size); }} onPointerUp={onUp} onPointerCancel={onUp}>
        <canvas ref={canvas} aria-hidden />
        {ready && size && children(size)}
        {bad === n && <p className="place-bad">This page did not draw. Move the slider to try again.</p>}
      </div>
    </div>
  );
}

/** The page a picture shows. The bubble follows the finger; the picture changes as it lifts. */
export function PageSlider({ word, p, count, say, onGo }: { word: string; p: number; count: number; say: (p: number) => number; onGo: (p: number) => void }) {
  const [at, setAt] = useState<number | null>(null);
  const go = (n: number) => { setAt(null); if (n !== p) onGo(n); };
  const now = at ?? p;
  return (
    <div className="place-slide">
      <button type="button" aria-label={`${word}: the page before`} disabled={p <= 1} onClick={() => go(p - 1)}><ChevronLeft size={22} aria-hidden /></button>
      <span style={{ '--at': count > 1 ? (now - 1) / (count - 1) : 0 } as React.CSSProperties}>
        {at !== null && <output aria-hidden>Page {say(at)}</output>}
        {/* React's onChange is each move; the element's own change is the letting go (one a key press). */}
        <input type="range" min={1} max={count} step={1} value={now} disabled={count < 2} aria-label={`${word} page`} aria-valuetext={`Page ${say(now)}`}
          onChange={e => setAt(Number(e.target.value))} ref={el => { if (el) el.onchange = () => go(Number(el.value)); }}
          onPointerUp={e => { if (Number(e.currentTarget.value) === p) setAt(null); /* there and back again: no change to hear of */ }} onPointerCancel={() => setAt(null)} />
      </span>
      <button type="button" aria-label={`${word}: the page after`} disabled={p >= count} onClick={() => go(p + 1)}><ChevronRight size={22} aria-hidden /></button>
    </div>
  );
}

export default function PlaceMode({ doc, first, count, page, plus = 0, jumps, room, ink, onDone, onCancel }: {
  doc: PDFDocumentProxy;
  /** The part's first page in what is open (a concert book runs its parts on), and how many it has. */
  first: number; count: number;
  /** The part's page to open on. */
  page: number;
  /** Added to a page of the part to say it as the reader does: a piece may be two parts, one after the other. */
  plus?: number;
  jumps: readonly Jump[];
  /** The most jumps this part can hold now. */
  room: number;
  ink?: InkOf;
  onDone: (jumps: Jump[]) => void;
  onCancel: () => void;
}) {
  // A page that is no longer there (a shorter copy was posted) leaves its spot to be placed again.
  const has = (v: Place) => (v.p <= count ? v : undefined);
  const [list, setList] = useState<Pair[]>(() => jumps.map(({ p, x, y, to, n }) => ({ from: has({ p, x, y }), to: has(to), n })).filter(v => v.from || v.to));
  const [cur, setCur] = useState(() => { const i = list.findIndex(v => v.from?.p === page); return i < 0 ? list.length : i; });
  const [at, setAt] = useState<Record<Side, number>>(() => ({ from: page, to: list[cur]?.to?.p ?? page }));
  const [help, setHelp] = useState(false);
  const [note, setNote] = useState(() => { const n = jumps.length - list.length; return n ? `${n === 1 ? 'A jump was' : `${n} jumps were`} on pages this copy does not have.` : ''; });
  /** The finger that has hold of a spot, and how far from its middle it took it. */
  const drag = useRef<{ id: number; side: Side; i: number; dx: number; dy: number } | null>(null);
  const box = useModalA11y<HTMLDivElement>(onCancel, true, { closeOnBack: true });
  const name = useRef<HTMLTextAreaElement>(null);
  const say = (p: number) => p + plus;
  // On a phone the row shows two jumps: the one in hand is brought into it, since the label beside it is its own.
  useEffect(() => { box.current?.querySelector('.place-list > [aria-pressed="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }, [cur, list.length, box]);

  const called = (v: Pair) => (named(v) && `, ${named(v).replace(/\n/g, ' ')}`);
  const pair = list[cur], whole = (v?: Pair) => !!v?.from && !!v.to;
  /** A finished jump moves by a drag alone: a tap beside it begins another, so a stray touch never moves one.
   *  One half made is finished first. */
  const half = list.findIndex(v => !whole(v)), next = !whole(pair) ? cur : half < 0 ? list.length : half;
  const put = (side: Side, i: number, v: Place) => { setNote(''); setList(l => { const now = [...l]; now[i] = { ...now[i], [side]: v }; return now; }); };
  const choose = (i: number, but?: Side) => { setNote(''); setCur(i); setAt(a => ({ from: but === 'from' ? a.from : list[i]?.from?.p ?? a.from, to: but === 'to' ? a.to : list[i]?.to?.p ?? a.to })); };
  const remove = (i: number) => {
    drag.current = null; // a finger may still hold a spot: the numbers after this one change
    const left = list.filter((_, k) => k !== i);
    setList(left); setCur(left.length); setNote(`Jump ${i + 1} is off.`);
    box.current?.focus({ preventScroll: true });
  };
  const full = list.length >= room;
  const done = () => {
    const kept = list.map((v, i) => ({ v, i })).filter(({ v }) => v.from || v.to), open = kept.find(({ v }) => !whole(v));
    if (!open) { onDone(kept.map(({ v }) => { const n = named(v); return { k: 'jump', ...v.from!, to: v.to!, ...(n ? { n } : {}) }; })); return; }
    choose(open.i);
    setNote(`Jump ${open.i + 1} has no ${open.v.from ? 'To' : 'From'} spot. Tap the ${open.v.from ? 'To' : 'From'} page, or the red x.`);
  };

  /** The page's points under a finger. */
  const point = (e: ReactPointerEvent<HTMLElement>, size: Size) => {
    const r = e.currentTarget.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * size.width, ((e.clientY - r.top) / r.height) * size.height] as const;
  };
  const down = (side: Side) => (e: ReactPointerEvent<HTMLElement>, size: Size) => {
    const t = e.target as Element;
    if (drag.current || e.button || t.closest('.place-x')) return;
    // Done typing: a tap beside the spots only puts the keyboard away. It never begins a jump nobody meant.
    if (document.activeElement === name.current) { box.current?.focus({ preventScroll: true }); if (!t.closest('.place-spot')) return; }
    const [x, y] = point(e, size), hit = t.closest<HTMLElement>('.place-spot')?.dataset.i, i = hit ? Number(hit) : next, was = list[i]?.[side];
    if (!hit && !list[next] && full) { setNote(`This part holds no more than ${room} jumps. Take one off first.`); return; }
    if (hit && was) { if (i !== cur) choose(i, side); } else { put(side, i, onPage(at[side], x, y, size)); setCur(i); }
    drag.current = { id: e.pointerId, side, i, dx: hit && was ? was.x - x : 0, dy: hit && was ? was.y - y : 0 };
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* a pointer the page no longer holds */ }
  };
  const move = (side: Side) => (e: ReactPointerEvent<HTMLElement>, size: Size) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId || d.side !== side) return;
    const [x, y] = point(e, size);
    put(side, d.i, onPage(at[side], x + d.dx, y + d.dy, size));
  };
  const up = (e: ReactPointerEvent<HTMLElement>) => { if (drag.current?.id === e.pointerId) drag.current = null; };
  /** A spot under the keyboard: the arrows move it, Delete takes its jump off. */
  const keys = (side: Side, i: number, size: Size) => (e: ReactKeyboardEvent) => {
    const v = list[i]?.[side], by = e.shiftKey ? 20 : 4;
    const [dx, dy] = e.key === 'ArrowLeft' ? [-by, 0] : e.key === 'ArrowRight' ? [by, 0] : e.key === 'ArrowUp' ? [0, -by] : e.key === 'ArrowDown' ? [0, by] : [0, 0];
    if (!v) return;
    if (e.key === 'Delete' || e.key === 'Backspace') remove(i); else if (dx || dy) put(side, i, onPage(v.p, v.x + dx, v.y + dy, size)); else return;
    e.preventDefault();
  };

  const said = note || (!pair?.from ? 'Tap the From page, where you jump from.' : !pair.to ? 'Now tap the To page, where you land.' : full ? 'Drag a spot to move it. The red x takes the jump off.' : 'Drag a spot to move it. Tap the music to add another jump.');
  const place = (w: Place, size: Size) => ({ left: `${(w.x / size.width) * 100}%`, top: `${(w.y / size.height) * 100}%`, width: `${SPOT_W * 100}%` });
  const side = (s: Side) => (
    <section className="place-side" data-side={s} key={s}>
      <h3>{WORD[s]} page <b>{say(at[s])}</b></h3>
      <Picture doc={doc} n={first + at[s] - 1} p={at[s]} ink={ink} word={`${WORD[s]} page ${say(at[s])}`} onDown={down(s)} onMove={move(s)} onUp={up}>
        {size => <>
          {/* Every label under every spot, as in the reader, so a finger on a spot has that spot. */}
          {list.map((v, i) => { const w = v[s]; return w?.p === at[s] && named(v) && (
            <span key={`n${i}`} className="place-at" data-tag aria-hidden style={place(w, size)}><span className="place-spot" data-i={i}><SpotName n={named(v)} up={w.y > size.height * 0.9} /></span></span>
          ); })}
          {list.map((v, i) => { const w = v[s]; return w?.p === at[s] && (
            <span key={i} className="place-at" data-on={i === cur || undefined} style={place(w, size)}>
              <button type="button" className="place-spot" data-i={i} aria-pressed={i === cur} onKeyDown={keys(s, i, size)} onClick={() => { if (i !== cur) choose(i, s); }}
                aria-label={`Jump ${i + 1}${called(v)}, ${WORD[s]} spot. Arrow keys move it`}>
                {i !== cur ? <b>{i + 1}</b> : s === 'from' ? <ArrowUp aria-hidden /> : <ArrowDown aria-hidden />}
              </button>
              {i === cur && <button type="button" className="place-x" data-flip={w.x < size.width * 0.12 || undefined} data-low={w.y < size.height * 0.24 || undefined} aria-label={`Take jump ${i + 1} off`} title="Take this jump off" onClick={() => remove(i)}><X size={14} strokeWidth={3} aria-hidden /></button>}
            </span>
          ); })}
          {/* For the keyboard and a screen reader, which cannot tap a place on the music. */}
          {!pair?.[s] && !(full && !pair) && <button type="button" className="place-middle" onClick={() => {
            put(s, cur, onPage(at[s], size.width / 2, size.height / 2, size));
            requestAnimationFrame(() => box.current?.querySelector<HTMLElement>(`[data-side="${s}"] .place-at[data-on] .place-spot`)?.focus());
          }}>Put the {WORD[s]} spot in the middle</button>}
        </>}
      </Picture>
      <PageSlider word={WORD[s]} p={at[s]} count={count} say={say} onGo={p => setAt(a => ({ ...a, [s]: p }))} />
    </section>
  );

  return (
    <div ref={box} className="place-mode" role="dialog" aria-modal="true" aria-label="Jump" tabIndex={-1}>
      <header className="place-top">
        <button type="button" className="place-round" aria-label="Close without saving" title="Close without saving" onClick={onCancel}><X size={22} aria-hidden /></button>
        <button type="button" className="place-pill" disabled={!list.length} onClick={() => { drag.current = null; setList([]); setCur(0); setNote('All jumps are off. The tick keeps that; X puts them back.'); }}>Delete all</button>
        <i />
        <button type="button" className="place-round" aria-label="Help" title="Help" aria-expanded={help} onClick={() => setHelp(h => !h)}><HelpCircle size={22} aria-hidden /></button>
        <button type="button" className="place-round place-tick" aria-label="Save the jumps" title="Save" onClick={done}><Check size={24} aria-hidden /></button>
      </header>
      {help && <p className="place-help">A jump takes you from one place in this part to another with one tap: a repeat, a D.S., a coda. Choose the two pages with the sliders. Tap the music where you jump from, then where you land. Drag a spot to move it; the red x takes the jump off. Label names the blue one: “Second ending”. While you read, tap the blue spot to go. The tick saves; X leaves everything as it was.</p>}
      <div className="place-row"><div className="place-list" role="group" aria-label="Jumps">
        {list.map((v, i) => (
          <button key={i} type="button" aria-pressed={i === cur} onClick={() => choose(i)} aria-label={`Jump ${i + 1}${called(v)}: from ${v.from ? `page ${say(v.from.p)}` : 'no page yet'} to ${v.to ? `page ${say(v.to.p)}` : 'no page yet'}`}>
            <b>{i + 1}</b> {v.from ? say(v.from.p) : '?'} → {v.to ? say(v.to.p) : '?'}
          </button>
        ))}
        {/* Always here: a row that came with the first spot moved the music under the finger. */}
        <button type="button" aria-pressed={!pair} disabled={full || list.some(v => !whole(v))} onClick={() => { setNote(''); setCur(list.length); }}><Plus size={18} aria-hidden /> New jump</button>
      </div>
      {/* At the top, clear of an iPad's keyboard, and always here, so nothing moves: it grows over what is under it. Return begins a new line. */}
      <div className="place-label"><GrowTextarea ref={name} className="place-name" rows={1} disabled={!pair} placeholder="Label" aria-label={pair ? `Label of jump ${cur + 1}` : 'Label'} autoComplete="off" value={pair?.n ?? ''}
        onChange={e => { const n = e.target.value; setList(l => l.map((v, i) => (i === cur ? { ...v, n } : v))); }}
        // Tidied once the typing is over: a change under their fingers moves the caret, and ends a word half made (Chinese).
        onBlur={() => setList(l => l.map((v, i) => (i === cur ? { ...v, n: named(v) } : v)))}
        onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); box.current?.focus({ preventScroll: true }); } }} /></div>
      </div>
      <p className="place-said" role="status">{said}</p>
      <div className="place-pages">{side('from')}{side('to')}</div>
    </div>
  );
}
