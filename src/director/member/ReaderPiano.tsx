import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent } from 'react';
import { AudioLines, KeyboardMusic, Piano, Wind, Check, ChevronLeft, ChevronRight, GripHorizontal, Lock, LockOpen, Minus, Plus, Settings, X } from 'lucide-react';
import { A4_MAX, A4_MIN, clampA4, sayPlaying } from './practice';
import { FAMILIES, INSTRUMENTS, KEY_WIDTHS, OCT_MIN, TOUCH_MAX, dropGrand, hands, instrumentOf, keyAt, keyName, keysOf, loadGrand, octMax, output, readPiano, voice, whitesFor, type InstrumentId, type PianoKept, type Voice } from './piano';
import { ORG } from '../../org';
import './readerPiano.css';
import { keptWritten } from './readerSettings';
import { useKeptAgain } from './useKeptAgain';

/**
 * The reader's piano (#reader-piano): a keyboard over the music, as Newzik
 * has. It lies on the page and moves nothing. Mounted only while open and
 * never in concert mode; taking it away stops every note. Its keys never
 * reach the page, so they turn nothing and mark nothing.
 */

const KEPT_KEY = 'hub.partReader.piano';
/** The tuner's own A (its A4_KEY): one tuning, not two. */
const A4_KEY = 'hub.partReader.a4';
const kept = (k: string): unknown => { try { return JSON.parse(localStorage.getItem(k) ?? 'null'); } catch { return null; } };
const keep = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } keptWritten(); };

/** More than this at once (a locked pile of notes) and the oldest goes. */
const VOICES = 32;

const FAMILY_ICON: Record<string, typeof Piano> = { Piano, Organ: KeyboardMusic, Strings: AudioLines, Reed: Wind };

/** The sound behind the keys: one audio context, made at the first note. */
function engine(onDeaf: () => void) {
  let ctx: AudioContext | null = null, out: AudioNode | null = null;
  const voices = new Map<number, Voice>();
  const now = { sound: 'grand' as InstrumentId, a4: 440, touch: 7 };
  /** The A as the tuner last saved it, so a change there is heard at the next note. */
  const a4 = () => clampA4(kept(A4_KEY) ?? now.a4);
  const audio = () => {
    if (ctx && ctx.state !== 'closed') return ctx;
    const A = window.AudioContext ?? (window as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    // So an iPhone plays with its ring switch off (ReaderTools says the same before its click). A recording
    // session in progress is left as it is: 'playback' would take the microphone away.
    sayPlaying();
    try { ctx = A ? new A() : null; } catch { ctx = null; }
    if (ctx) out = output(ctx);
    return ctx;
  };
  const off = (midi: number) => { voices.get(midi)?.stop(); voices.delete(midi); };
  const keys = hands(midi => {
    const c = audio();
    if (!c || !out) { onDeaf(); return; }
    voices.get(midi)?.stop(c.currentTime, 0.02); // struck again
    voices.delete(midi);
    voices.set(midi, voice(c, out, now.sound, midi, a4(), now.touch));
    if (voices.size > VOICES) { const [first] = voices.keys(); voices.get(first)?.stop(c.currentTime, 0.02); voices.delete(first); }
  }, off);
  return {
    now,
    keys,
    /** Call from a finger, a click or a key: an iPhone plays nothing until the person has asked. Also on opening
        (the tap on "Piano" counts), so the first key held down sounds before it is let go. */
    wake() { const c = audio(); if (c && c.state !== 'running') void c.resume().catch(() => {}); },
    silence() { keys.stopAll(); for (const midi of [...voices.keys()]) off(midi); },
    /** The app is out of sight: cut every note short and let the sound sleep, so no tail plays on the way back. */
    sleep() {
      for (const v of voices.values()) v.stop(ctx?.currentTime, 0.01);
      voices.clear();
      keys.stopAll();
      void ctx?.suspend().catch(() => {});
    },
    close() { this.silence(); void ctx?.close().catch(() => {}); ctx = null; out = null; },
  };
}

/** `off`: shut. It stays in the page, so that the style sheet can shrink it back into its button. */
type Card = { kind: 'list' | 'set'; below: boolean; max: number; off?: boolean };

export default function ReaderPiano({ onClose }: { onClose: () => void }) {
  const [set, setSet] = useState<PianoKept>(() => readPiano(kept(KEPT_KEY)));
  const [a4, setA4] = useState(() => clampA4(kept(A4_KEY)));
  useKeptAgain(() => setA4(clampA4(kept(A4_KEY))));
  const [lit, setLit] = useState<number[]>([]);
  const [locked, setLocked] = useState(false);
  const [card, setCard] = useState<Card | null>(null);
  const [family, setFamily] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  /** Which way the list last moved, for the slide; null as the card opens. */
  const [slid, setSlid] = useState<'next' | 'back' | null>(null);
  const [deaf, setDeaf] = useState(false);
  const [width, setWidth] = useState(() => window.innerWidth);
  const [eng] = useState(() => engine(() => setDeaf(true)));
  const root = useRef<HTMLDivElement>(null);
  const board = useRef<HTMLDivElement>(null);
  const fingers = useRef(new Set<number>());
  const touchedAt = useRef(-1e9);
  const drag = useRef<{ id: number; from: number; bottom: number; moved: boolean; grip: boolean } | null>(null);
  const cardBox = useRef<HTMLDivElement>(null);

  const whites = whitesFor(width, set.keyW);
  const oct = Math.min(set.oct, octMax(whites));
  const keys = keysOf(oct, whites);
  const instrument = instrumentOf(set.sound);
  const up = card && !card.off ? card.kind : undefined;
  const away = () => setCard(c => c && { ...c, off: true });
  // A shut card is still in the page, where it was left. To its top once shown: with no box it ignores scrollTop.
  useLayoutEffect(() => { if (up && cardBox.current) cardBox.current.scrollTop = 0; }, [up]);

  useEffect(() => { Object.assign(eng.now, { sound: set.sound, touch: set.touch, a4 }); }, [eng, set.sound, set.touch, a4]);
  useEffect(() => {
    // Silent in the background: a note nobody can see must not go on ringing.
    const hide = () => { if (document.hidden) { eng.sleep(); fingers.current.clear(); setLit([]); } };
    document.addEventListener('visibilitychange', hide);
    const size = new ResizeObserver(([e]) => { if (e.contentRect.width) setWidth(e.contentRect.width); });
    if (board.current) size.observe(board.current);
    eng.wake();
    if (ORG.features.recordedPiano) void loadGrand(import.meta.env.BASE_URL);
    return () => { document.removeEventListener('visibilitychange', hide); size.disconnect(); eng.close(); dropGrand(); };
  }, [eng]);

  const change = (p: Partial<PianoKept>) => { const v = readPiano({ ...set, ...p }); setSet(v); keep(KEPT_KEY, v); };
  const tune = (n: number) => { const v = clampA4(n); setA4(v); keep(A4_KEY, v); };
  /** A finger that moves on the key it holds draws nothing: every key is a button, and the pen writes on this same thread (#reader-still). */
  const show = () => { const now = eng.keys.sounding(); setLit(was => (was.length === now.length && was.every((m, i) => m === now[i]) ? was : now)); };
  const put = (finger: number | string, midi: number | null) => { eng.keys.put(finger, midi); show(); };
  const lock = () => { eng.keys.lock(!locked); setLocked(!locked); setLit(eng.keys.sounding()); };

  /* ── Fingers on the keys ── */
  const at = (e: PointerEvent) => {
    const r = board.current!.getBoundingClientRect();
    return keyAt(keys, (e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height);
  };
  const press = (e: PointerEvent) => {
    if (e.button !== 0) return;
    fingers.current.add(e.pointerId);
    eng.wake();
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* lifted already */ }
    put(e.pointerId, at(e));
  };
  const slide = (e: PointerEvent) => { if (fingers.current.has(e.pointerId)) put(e.pointerId, at(e)); };
  const lift = (e: PointerEvent) => {
    touchedAt.current = e.timeStamp;
    if (fingers.current.delete(e.pointerId)) put(e.pointerId, null);
  };
  // A keyboard holds a key while Space or Enter is down; the arrows stay the page's, so a pedal still turns.
  const keyDown = (e: KeyboardEvent, midi: number) => {
    if (e.key !== ' ' && e.key !== 'Enter') return;
    e.preventDefault();
    e.stopPropagation();
    if (!e.repeat) { eng.wake(); put(`key-${midi}`, midi); }
  };
  const keyUp = (e: KeyboardEvent, midi: number) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); put(`key-${midi}`, null); } };
  // A screen reader's double tap is a click with no finger on the keys: a short note.
  const click = (e: MouseEvent, midi: number) => {
    if (e.timeStamp - touchedAt.current < 700) return;
    put(`click-${midi}`, midi);
    window.setTimeout(() => put(`click-${midi}`, null), 500);
  };

  /* ── Moving it up the page, by its header ── */
  const room = () => {
    const me = root.current!.getBoundingClientRect(), page = root.current!.offsetParent?.getBoundingClientRect() ?? { top: 0, bottom: window.innerHeight };
    return { me, page, bottom: page.bottom - me.bottom, top: page.bottom - page.top - me.height };
  };
  const grab = (e: PointerEvent) => {
    const on = (e.target as Element).closest('button');
    if (e.button !== 0 || drag.current || (on && !on.hasAttribute('data-grip'))) return;
    drag.current = { id: e.pointerId, from: e.clientY, bottom: room().bottom, moved: false, grip: !!on };
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* lifted already */ }
  };
  const pull = (e: PointerEvent) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    if (!d.moved && Math.abs(e.clientY - d.from) < 6) return;
    d.moved = true;
    away();
    setSet(v => ({ ...v, y: Math.round(Math.max(0, Math.min(room().top, d.bottom + d.from - e.clientY))) }));
  };
  const drop = (e: PointerEvent) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    // The header holds the pointer, so a mouse's click lands there and never on the grip: a press on it is read here.
    if (d.moved) setSet(v => { keep(KEPT_KEY, v); return v; });
    else if (d.grip && e.type === 'pointerup') flip();
    else return;
    touchedAt.current = e.timeStamp;
  };
  /** The grip pressed, not dragged: to the top of the page and back, the keyboard's way to move it. */
  const flip = () => {
    const r = room();
    change({ y: r.bottom > r.top / 2 ? 0 : 5000 }); // the stylesheet holds it under the status bar
  };

  /* ── The two cards ── */
  const open = (kind: Card['kind']) => {
    // The card in hand goes with its focus: to the reader first, or the next Escape shuts the part.
    if (cardBox.current?.contains(document.activeElement)) root.current?.closest<HTMLElement>('.dir-part-reader')?.focus({ preventScroll: true });
    if (up === kind) { away(); return; }
    // Above the keyboard, or over its keys when it is up the page and there is more room that way.
    const r = room(), head = root.current!.querySelector<HTMLElement>('.dir-reader-piano-head')!.offsetHeight, above = r.me.top - r.page.top - 16, under = r.page.bottom - r.me.top - head - 12;
    setFamily(null);
    setSlid(null);
    setQuery('');
    if (kind === 'set') setA4(clampA4(kept(A4_KEY) ?? a4));
    setCard(above >= 300 || above >= under ? { kind, below: false, max: above } : { kind, below: true, max: under });
  };
  /** A card shuts: a keyboard goes back to the button that opened it, a finger's focus to the reader (a pedal's keys). */
  const shut = (byKeyboard: boolean) => {
    const to = byKeyboard ? root.current?.querySelector<HTMLElement>('[aria-expanded="true"]') : root.current?.closest<HTMLElement>('.dir-part-reader');
    away();
    to?.focus({ preventScroll: true });
  };
  const pick = (id: InstrumentId, e: MouseEvent) => { eng.silence(); setLit([]); change({ sound: id }); shut(e.detail === 0); };

  /** A keyboard's button that is about to go leaves focus on the card, where Escape still shuts the card. */
  const hold = (e: MouseEvent) => { if (!e.detail) cardBox.current?.focus({ preventScroll: true }); };

  const found = query.trim().toLowerCase();
  const rows = INSTRUMENTS.filter(x => (found ? `${x.name} ${x.family}`.toLowerCase().includes(found) : x.family === family));
  const step = (name: string, value: string, less: () => void, more: () => void, atMin: boolean, atMax: boolean) => (
    <div className="dir-reader-piano-step" role="group" aria-label={name}>
      <span>{name}</span>
      <output aria-live="polite">{value}</output>
      <button type="button" onClick={() => { if (!atMin) less(); }} aria-disabled={atMin} aria-label={`${name}: less`}><Minus size={20} aria-hidden /></button>
      <button type="button" onClick={() => { if (!atMax) more(); }} aria-disabled={atMax} aria-label={`${name}: more`}><Plus size={20} aria-hidden /></button>
    </div>
  );
  const sizeAt = KEY_WIDTHS.indexOf(set.keyW as (typeof KEY_WIDTHS)[number]);

  return (
    <div ref={root} className="dir-reader-piano" role="group" aria-label="Piano" style={{ '--pi-y': `${set.y}px` } as React.CSSProperties}
      // A touch here never takes the keyboard focus from the reader (pedals), but the search box must get it.
      onPointerDown={e => { e.stopPropagation(); if (!(e.target as Element).closest('input')) e.preventDefault(); }}
      onPointerUp={eng.wake} onClick={eng.wake} onContextMenu={e => e.preventDefault()}
      onKeyDown={e => { if (e.key !== 'Escape') return; e.preventDefault(); e.stopPropagation(); if (up) shut(true); else onClose(); }}>
      <div className="dir-reader-piano-head" onPointerDown={grab} onPointerMove={pull} onPointerUp={drop} onPointerCancel={drop}>
        <button type="button" onClick={() => { if (oct > OCT_MIN) change({ oct: oct - 1 }); }} aria-disabled={oct <= OCT_MIN} aria-label="Octave down"><ChevronLeft size={22} aria-hidden /></button>
        <output aria-live="polite" aria-label={`Octave ${oct}`}>{oct}</output>
        <button type="button" onClick={() => { if (oct < octMax(whites)) change({ oct: oct + 1 }); }} aria-disabled={oct >= octMax(whites)} aria-label="Octave up"><ChevronRight size={22} aria-hidden /></button>
        <button type="button" className="dir-reader-piano-lock" onClick={lock} aria-pressed={locked} aria-label="Sustain: hold the notes" title="Sustain">
          {locked ? <Lock size={18} aria-hidden /> : <LockOpen size={18} aria-hidden />}
        </button>
        <span className="dir-reader-piano-middle">
          <button type="button" className="dir-reader-piano-name" onClick={() => open('list')} aria-expanded={up === 'list'} aria-label={`Sound: ${instrument.name}. Choose another`}>{instrument.name}</button>
        </span>
        <button type="button" data-grip onClick={e => { if (e.timeStamp - touchedAt.current > 100) flip(); }} aria-label="Move the keyboard up or down" title="Drag to move"><GripHorizontal size={22} aria-hidden /></button>
        <button type="button" onClick={() => open('set')} aria-expanded={up === 'set'} aria-label="Piano settings" title="Piano settings"><Settings size={20} aria-hidden /></button>
        <button type="button" onClick={onClose} aria-label="Close the piano" title="Close"><X size={22} aria-hidden /></button>
      </div>

      {card && (
        <div key={card.kind} ref={cardBox} tabIndex={-1} className="dir-reader-piano-card" data-kind={card.kind} data-below={card.below || undefined} data-off={card.off || undefined} inert={card.off} style={{ maxHeight: card.max }} role="group" aria-label={card.kind === 'set' ? 'Piano settings' : family ? 'Instruments' : 'Categories'}>
          {card.kind === 'set' ? <>
            {step('Key size', '', () => change({ keyW: KEY_WIDTHS[sizeAt - 1] }), () => change({ keyW: KEY_WIDTHS[sizeAt + 1] }), sizeAt <= 0, sizeAt >= KEY_WIDTHS.length - 1)}
            {step('Tuning', `${a4} Hz`, () => tune(a4 - 1), () => tune(a4 + 1), a4 <= A4_MIN, a4 >= A4_MAX)}
            {step('Touch', String(set.touch), () => change({ touch: set.touch - 1 }), () => change({ touch: set.touch + 1 }), set.touch <= 1, set.touch >= TOUCH_MAX)}
          </> : <>
            <div className="dir-reader-piano-title">
              {family && !found && <button type="button" onClick={e => { hold(e); setFamily(null); setSlid('back'); }} aria-label="Back to Categories"><ChevronLeft size={20} aria-hidden /></button>}
              <h3>{family || found ? 'Instruments' : 'Categories'}</h3>
            </div>
            {!family && <input type="search" value={query} onChange={e => { setQuery(e.target.value); setSlid(null); }} placeholder="Search" aria-label="Search instruments" />}
            <ul key={found ? 'found' : family ?? 'all'} data-in={found ? undefined : slid ?? undefined}>
              {!family && !found
                ? FAMILIES.map(f => { const Icon = FAMILY_ICON[f]; return <li key={f}><button type="button" onClick={e => { hold(e); setFamily(f); setSlid('next'); }}><span><Icon size={20} aria-hidden />{f}</span><ChevronRight size={18} aria-hidden /></button></li>; })
                : rows.map(x => <li key={x.id}><button type="button" aria-pressed={x.id === set.sound} onClick={e => pick(x.id, e)}>{x.name}{x.id === set.sound && <Check size={18} aria-hidden />}</button></li>)}
            </ul>
            {found && !rows.length && <p role="status">No instrument by that name.</p>}
            {ORG.features.recordedPiano && rows.some(x => x.id === 'grand') && <p className="dir-reader-piano-credit">Grand Piano: Salamander, recorded by Alexander Holm, CC BY 3.0.</p>}
          </>}
        </div>
      )}

      <div ref={board} className="dir-reader-piano-keys" onPointerDown={press} onPointerMove={slide} onPointerUp={lift} onPointerCancel={lift} onLostPointerCapture={lift}>
        {keys.map(k => (
          <button type="button" key={k.midi} data-midi={k.midi} data-black={k.black || undefined} data-on={lit.includes(k.midi) || undefined}
            style={{ left: `${k.x * 100}%`, width: `${k.w * 100}%` }} aria-label={keyName(k.midi)}
            onKeyDown={e => keyDown(e, k.midi)} onKeyUp={e => keyUp(e, k.midi)} onBlur={() => put(`key-${k.midi}`, null)} onClick={e => click(e, k.midi)}>
            {k.midi % 12 === 0 && <span aria-hidden>C{k.midi / 12 - 1}</span>}
          </button>
        ))}
      </div>
      {deaf && <p className="dir-reader-piano-deaf" role="alert">This device will not let this app make a sound.</p>}
    </div>
  );
}
