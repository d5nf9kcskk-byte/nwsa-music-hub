/**
 * The Smart buttons screen (#reader-jumps, after Newzik's): one page of the part. A tap puts a button there and opens its
 * card (what it does, its label, its tempo), a drag moves it. Nothing is saved before the tick. Its page and its slider
 * are the Jump screen's. Loaded only when it is opened.
 */
import { useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { Check, Gauge, HelpCircle, Minus, Plus, Timer, Trash2, X } from 'lucide-react';
import type { PDFDocumentProxy } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { useModalA11y } from '../../shared/useModalA11y';
import { registerOverlayClose } from '../../shared/overlayBack';
import { BLANK_SPOT, PageSlider, Picture, type InkOf, type Size } from './PlaceMode';
import { MAX_LABEL, SPOT_BPM, SPOT_W, label, onPage, spotSays, type Smart } from './spots';

const KINDS = [{ k: 'metro', word: 'Start the metronome', Icon: Timer }, { k: 'tempo', word: 'Change the tempo only', Icon: Gauge }] as const;
const [LOW, HIGH] = SPOT_BPM;
const held = (n: number) => Math.min(HIGH, Math.max(LOW, Math.round(n)));

/** The tempo as it is typed: its button has it at once, or what it had before while the number is not one the metronome has. */
function Tempo({ bpm, onSet }: { bpm: number; onSet: (n: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const was = useRef(bpm);
  const ok = (s: string) => Number(s) >= LOW && Number(s) <= HIGH;
  const to = (n: number) => { setDraft(null); was.current = held(n); onSet(was.current); };
  return (
    <div className="smart-tempo" role="group" aria-label="Tempo">
      <button type="button" aria-label="Slower" disabled={bpm <= LOW} onClick={() => to(bpm - 1)}><Minus size={20} aria-hidden /></button>
      <input type="text" inputMode="numeric" autoComplete="off" aria-label="Beats a minute" value={draft ?? bpm} aria-invalid={(draft !== null && !ok(draft)) || undefined}
        onFocus={e => { was.current = bpm; e.currentTarget.select(); }} onBlur={() => setDraft(null)}
        onChange={e => { const s = e.target.value.replace(/\D/g, '').slice(0, 3); setDraft(s); onSet(ok(s) ? Number(s) : was.current); }} />
      <button type="button" aria-label="Faster" disabled={bpm >= HIGH} onClick={() => to(bpm + 1)}><Plus size={20} aria-hidden /></button>
      <input type="range" min={LOW} max={HIGH} value={bpm} aria-label="Beats a minute, slider" onChange={e => to(Number(e.target.value))} />
    </div>
  );
}

export default function SmartMode({ doc, first, count, page, plus = 0, blank, buttons, room, bpm, ink, onDone, onCancel }: {
  doc: PDFDocumentProxy;
  /** As the Jump screen's: the part's first page in what is open, how many it has, the one to open on, and what to add to say it. */
  first: number; count: number; page: number; plus?: number; blank?: (p: number) => boolean;
  buttons: readonly Smart[];
  /** The most this part can hold now. */
  room: number;
  /** The metronome's tempo now: a new button starts from it. */
  bpm: number;
  ink?: InkOf;
  onDone: (buttons: Smart[]) => void;
  onCancel: () => void;
}) {
  const [list, setList] = useState<Smart[]>(() => buttons.filter(s => s.p <= count));
  const [at, setAt] = useState(page);
  /** The button whose card is open. */
  const [cur, setCur] = useState<number | null>(null);
  const [help, setHelp] = useState(false);
  // A page that is no longer there (a shorter copy was posted) takes its buttons with it, and says so.
  const [note, setNote] = useState(() => { const n = buttons.length - list.length; return n ? `${n === 1 ? 'A button was' : `${n} buttons were`} on pages this copy does not have.` : ''; });
  /** A button is under a finger: the card steps out of its way. */
  const [moving, setMoving] = useState(false);
  /** How tall the page is, in its points: the card goes over the half its button is not in. */
  const [tall, setTall] = useState(792);
  const drag = useRef<{ id: number; i: number; dx: number; dy: number; x: number; y: number } | null>(null);
  // Not in the middle of a drag. Back has by then used up the history entry that catches it: this puts one back (overlayBack.ts).
  const box = useModalA11y<HTMLDivElement>(() => { if (drag.current) registerOverlayClose(() => {})(); else onCancel(); }, true, { closeOnBack: true });
  const say = (p: number) => p + plus;

  const change = (i: number, v: Partial<Smart>) => setList(l => l.map((s, k) => (k === i ? { ...s, ...v } : s)));
  const add = (x: number, y: number, size: Size) => {
    if (blank?.(at)) { setNote(BLANK_SPOT); return -1; }
    if (list.length >= room) { setNote(`This part holds no more than ${room} buttons. Take one off first.`); return -1; }
    setNote(''); setTall(size.height);
    setList(l => [...l, { k: 'metro', ...onPage(at, x, y, size), bpm: held(bpm), n: '' }]);
    setCur(list.length);
    return list.length;
  };
  const remove = (i: number) => {
    drag.current = null; setMoving(false);
    setList(l => l.filter((_, k) => k !== i)); setCur(null); setNote('That button is off.');
    requestAnimationFrame(() => box.current?.focus({ preventScroll: true })); // after the card gives the focus back, perhaps to the button that took its number
  };
  /** The focus goes back to the button the card was for. */
  const shut = () => {
    const spot = box.current?.querySelector<HTMLElement>('.place-at[data-on] > .place-spot') ?? box.current;
    setCur(null);
    requestAnimationFrame(() => spot?.focus({ preventScroll: true }));
  };
  // A layer of its own over the screen: Escape shuts it from wherever the focus is, and never the screen with all that is unsaved.
  const card = useModalA11y<HTMLDivElement>(shut, cur !== null && !moving);

  const point = (e: ReactPointerEvent<HTMLElement>, size: Size) => {
    const r = e.currentTarget.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * size.width, ((e.clientY - r.top) / r.height) * size.height] as const;
  };
  const down = (e: ReactPointerEvent<HTMLElement>, size: Size) => {
    if (drag.current || e.button) return;
    const [x, y] = point(e, size), hit = (e.target as Element).closest<HTMLElement>('.place-spot')?.dataset.i;
    // With a card open, a tap beside it puts the card away: it never makes a button nobody meant.
    if (!hit && cur !== null) { shut(); return; }
    const i = hit ? Number(hit) : add(x, y, size), was = hit ? list[i] : null;
    if (i < 0) return;
    setTall(size.height);
    drag.current = { id: e.pointerId, i, dx: was ? was.x - x : 0, dy: was ? was.y - y : 0, x: e.clientX, y: e.clientY };
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* a pointer the page no longer holds */ }
  };
  const move = (e: ReactPointerEvent<HTMLElement>, size: Size) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId || (!moving && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 4)) return;
    const [x, y] = point(e, size);
    setMoving(true);
    change(d.i, onPage(at, x + d.dx, y + d.dy, size));
  };
  const up = (e: ReactPointerEvent<HTMLElement>) => {
    const d = drag.current;
    if (d?.id !== e.pointerId) return;
    drag.current = null; setMoving(false); setNote('');
    // Tapped, not dragged: its card. Dragged with another's card open: that card goes, or it would seem to be this one's.
    if (!moving || cur !== d.i) setCur(moving ? null : d.i);
    if (!moving) requestAnimationFrame(() => card.current?.focus({ preventScroll: true })); // a mouse gave it to the screen as it went down
  };
  /** Under the keyboard: the arrows move it, Delete takes it off, Enter opens its card (a click). */
  const keys = (i: number, size: Size) => (e: ReactKeyboardEvent) => {
    const v = list[i], by = e.shiftKey ? 20 : 4;
    const [dx, dy] = e.key === 'ArrowLeft' ? [-by, 0] : e.key === 'ArrowRight' ? [by, 0] : e.key === 'ArrowUp' ? [0, -by] : e.key === 'ArrowDown' ? [0, by] : [0, 0];
    if (e.key === 'Delete' || e.key === 'Backspace') remove(i); else if (dx || dy) change(i, onPage(v.p, v.x + dx, v.y + dy, size)); else return;
    e.preventDefault();
  };

  const open = cur === null ? null : list[cur];
  return (
    <div ref={box} className="place-mode" role="dialog" aria-modal="true" aria-label="Smart buttons" tabIndex={-1}>
      <header className="place-top">
        <button type="button" className="place-round" aria-label="Close without saving" title="Close without saving" onClick={onCancel}><X size={22} aria-hidden /></button>
        <h2>Smart buttons</h2>
        <button type="button" className="place-round" aria-label="Help" title="Help" aria-expanded={help} onClick={() => setHelp(h => !h)}><HelpCircle size={22} aria-hidden /></button>
        <button type="button" className="place-round place-tick" aria-label="Save the buttons" title="Save" onClick={() => onDone(list.map(s => ({ ...s, n: label(s.n).trimEnd() })))}><Check size={24} aria-hidden /></button>
      </header>
      {help && <p className="place-help">A smart button lies on your music. One tap starts the metronome at the tempo you choose, or only changes its tempo. Tap the music to make a button. Tap a button to change what it does, its label or its tempo; drag it to move it. The bin takes it off. The tick saves; X leaves everything as it was.</p>}
      <p className="place-said smart-said" role="status">{note || (open ? 'Drag the button to move it.' : list.length ? 'Tap the music to add a button. Tap a button to change it.' : 'Tap the music to make a smart button and put it in place.')}</p>
      <div className="place-pages">
        <section className="place-side">
          <h3>Page <b>{say(at)}</b></h3>
          <Picture doc={doc} n={first + at - 1} p={at} ink={ink} word={`Page ${say(at)}`} onDown={down} onMove={move} onUp={up}>
            {size => <>
              {list.map((s, i) => { const { Icon } = KINDS.find(v => v.k === s.k)!; return s.p === at && (
                <span key={i} className="place-at" data-k={s.k} data-on={i === cur || undefined} style={{ left: `${(s.x / size.width) * 100}%`, top: `${(s.y / size.height) * 100}%`, width: `${SPOT_W * 100}%` }}>
                  <button type="button" className="place-spot" data-i={i} aria-expanded={i === cur} onKeyDown={keys(i, size)} onClick={e => { if (!e.detail) { setTall(size.height); setCur(i); } }}
                    aria-label={`${s.n ? `${s.n}. ` : ''}${s.k === 'metro' ? 'Metronome' : 'Tempo'} ${s.bpm}. Arrow keys move it`}><Icon aria-hidden /></button>
                  <b className="smart-label" aria-hidden>{spotSays(s)}</b>
                </span>
              ); })}
              {/* For the keyboard and a screen reader, which cannot tap a place on the music. */}
              {!open && !blank?.(at) && <button type="button" className="place-middle" onClick={() => add(size.width / 2, size.height / 2, size)}>Put a button in the middle</button>}
            </>}
          </Picture>
          <PageSlider word="Music" p={at} count={count} say={say} onGo={p => { setCur(null); setNote(''); setAt(p); }} />
        </section>
      </div>
      {open && !moving && (
        <div ref={card} className="smart-card" data-top={open.y > tall / 2 || undefined} role="group" aria-label="Settings of this button" tabIndex={-1}>
          <header>
            <button type="button" aria-label="Take this button off" title="Take this button off" onClick={() => remove(cur!)}><Trash2 size={20} aria-hidden /></button>
            <h3>Settings</h3>
            <button type="button" onClick={shut}>Done</button>
          </header>
          <fieldset>
            <legend>What it does</legend>
            {KINDS.map(({ k, word, Icon }) => <label key={k}><input type="radio" name="smart-kind" checked={open.k === k} onChange={() => change(cur!, { k })} /><Icon size={20} aria-hidden />{word}</label>)}
          </fieldset>
          <label className="smart-name">Label
            <input type="text" autoComplete="off" maxLength={MAX_LABEL} placeholder={`${open.bpm}`} value={open.n} onChange={e => change(cur!, { n: label(e.target.value) })}
              onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); shut(); } }} />
          </label>
          <Tempo key={cur} bpm={open.bpm} onSet={n => change(cur!, { bpm: n })} />
        </div>
      )}
    </div>
  );
}
