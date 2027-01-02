import { Suspense, createContext, lazy, useContext, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent, type ReactNode, type RefObject } from 'react';
import { ChevronLeft, Minus, Pause, Play, Plus, Square, X } from 'lucide-react';
import { keptWritten } from './readerSettings';
import { useKeptAgain } from './useKeptAgain';
import { A4_KEY, A4_MAX, A4_MIN, A4_PRESETS, ACCURACIES, BEATS_MAX, BPM_MAX, BPM_MIN, COUNT_IN_MAX, PACE_MAX, PACE_MIN, REF_MAX, REF_MIN, SEES, SOUNDS, SUBS, TONES, VOL_MAX, beat as beatDoor, clampA4, clampAccuracy, clampBeats, clampBpm, clampCountBars, clampPace, clampRef, clampSub, clampTranspose, clampVol, detectPitch, firstCount, flashMs, keptA4, noteHz, noteOf, retime, sayPlaying, seeOf, soundOf, takeClick, tapTempo, toneOf, typedNumber, writtenHz, type See } from './practice';
import { INSTRUMENT_KEYS, OTHER_KEYS } from './tunerKeys.ts';
import { Pick } from '../../shared/Pick';
import ReaderErased, { type ErasedMark } from './ReaderErased';
import ReaderTurns, { type TurnsWith } from './ReaderTurns';
import ReaderAudio, { type AudioWith } from './ReaderAudio';
import { onMicTaken, sayMicTaken } from './recorder';
import { takesOf } from './audioStore';
import './readerTools.css';

/**
 * The reader's practice tools (#reader-longtail, docs/reader-longtail.md):
 * a metronome, a tuner, and the controls for automatic page turns. Loaded
 * only when a player first uses one, and taken away whole in
 * concert mode. Nothing here is told to the Hub: the tempo, the A and the
 * pace are kept on this device.
 *
 * The metronome keeps going with its card shut (the player reads while it
 * clicks); the tuner holds the microphone only while its tab is showing. The
 * pitch pipe's tone goes on with the card shut, until its own button stops it.
 */
/** What the reader asks of the metronome, counted so a repeat still lands: start or stop (`go`), a tempo (`bpm`; with no
 *  `go` the click is left as it is), or both. Nothing sends `tone` today; the reader's `ask` still names it. */
export type Cue = { n: number; what: 'metro'; go?: boolean; bpm?: number } | { n: number; what: 'tone' };
export type ReaderTool = 'metro' | 'tuner' | 'auto' | 'erased' | 'turns' | 'audio' | 'takes';
const TOOL_NAME: Record<ReaderTool, string> = { metro: 'Metronome', tuner: 'Tuner', auto: 'Automatic turns', erased: 'Erased marks', turns: 'Turn together', audio: 'Recording', takes: 'Record' };

const METRO_KEY = 'hub.partReader.metro';
const TUNER_KEY = 'hub.partReader.tuner';
const keptNumber = (k: string): unknown => { try { return JSON.parse(localStorage.getItem(k) ?? 'null'); } catch { return null; } };
const keepNumber = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } keptWritten(); };
/** Only what was chosen is kept over what is there: a setting nobody touched takes no time in the account's copy (readerSetup.ts). */
const keepChosen = (k: string, p: object) => keepNumber(k, { ...(keptNumber(k) as object | null), ...p });

type Ctx = AudioContext;
/** What the page tells an iPhone it is doing with sound: with its ring switch off it plays nothing from a web page that
 *  has not said it is playing music, and a page that says only that may be given a silent microphone. */
const session = (type: 'playback' | 'play-and-record') => { try { const s = (navigator as { audioSession?: { type: string } }).audioSession; if (s) s.type = type; } catch { /* older Safari */ } };
/** Call it inside the tap: an iPhone keeps a context made anywhere else silent. */
const newAudio = (type?: 'play-and-record'): Ctx | null => {
  const A = window.AudioContext ?? (window as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!A) return null;
  if (type) session(type); else sayPlaying();
  try { return new A(); } catch { return null; }
};
/** How far ahead clicks are put on the audio clock, and how often more are added. */
const AHEAD_S = 0.2;
const EVERY_MS = 25;
/** A new tempo is told to the reader's foot once it has held this long. */
const FOOT_MS = 150;
/** One click: `level` 2 is the first beat of the bar, 1 a beat, 0 a subdivision (softer). `vol` is 1 to 10. */
function click(ctx: Ctx, at: number, level: 0 | 1 | 2, sound: string, vol: number): AudioScheduledSourceNode[] {
  const sd = soundOf(sound), hz = level === 2 ? sd.hi : sd.lo, g = ctx.createGain();
  const peak = (level === 2 ? 0.9 : level === 1 ? 0.6 : 0.3) * (vol / VOL_MAX) * (sd.wave === 'square' ? 0.5 : 1);
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), at + 0.002);
  g.gain.exponentialRampToValueAtTime(0.0001, at + 0.05);
  g.connect(ctx.destination);
  let made: AudioScheduledSourceNode[];
  if (sd.wave === 'noise') {
    const hiss = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 0.06), ctx.sampleRate), data = hiss.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource(), high = ctx.createBiquadFilter();
    src.buffer = hiss;
    high.type = 'highpass';
    high.frequency.value = hz;
    src.connect(high).connect(g);
    made = [src];
  } else {
    made = ('also' in sd ? [hz, hz * sd.also] : [hz]).map(f => {
      const o = ctx.createOscillator();
      o.type = sd.wave;
      o.frequency.value = f;
      o.connect(g);
      return o;
    });
  }
  for (const o of made) { o.start(at); o.stop(at + 0.06); }
  return made;
}

/** The standalone reader (docs/fair-copy/reader-standalone.md): its words name no Hub. Read bare at each use, so it folds out of an orchestra's build. */
declare const __ORG_STANDALONE__: boolean;

/** What a page-turn pedal can send. */
const PEDAL_KEYS = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'PageUp', 'PageDown', ' ', 'Enter'];
/** A card's way out takes this long (readerTools.css, rd-tool-shrink). */
const CLOSE_MS = 180;

const NO_SOUND = __ORG_STANDALONE__ ? 'This device will not let this app make a sound.' : 'This device will not let the Hub make a sound.';

/** A number to type as well as step. Taken at once when no further digit could follow, else on Return or on leaving. */
/** Puts the keys on the card a control is in: a box or button about to go would drop them on the page, where Escape shuts the part. */
const toCard = (el: Element | null) => el?.closest<HTMLElement>('.dir-part-reader-changes')?.focus({ preventScroll: true });

function NumberField({ label, value, min, max, className, onCommit }: { label: string; value: number; min: number; max: number; className: string; onCommit: (n: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const end = () => {
    if (draft === null) return;
    const t = typedNumber(draft, min, max);
    if (t.value !== null) onCommit(t.value);
    setDraft(null);
  };
  return (
    <input type="text" inputMode="numeric" pattern="[0-9]*" autoComplete="off" className={className} aria-label={label}
      aria-invalid={(draft !== null && typedNumber(draft, min, max).value === null) || undefined} value={draft ?? value}
      onFocus={e => e.currentTarget.select()} onBlur={end}
      onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); toCard(e.currentTarget); } }}
      onChange={e => {
        const text = e.target.value.replace(/\D/g, '').slice(0, 3), t = typedNumber(text, min, max);
        if (t.done && t.value !== null) { onCommit(t.value); setDraft(null); } else setDraft(text);
      }} />
  );
}

function Stepper({ label, value, min, max, step = 1, big, field, onChange }: { label: string; value: number; min: number; max: number; step?: number; big?: number; field?: ReactNode; onChange: (n: number) => void }) {
  return (
    <div className="dir-reader-tool-row" role="group" aria-label={label}>
      {big && <button type="button" onClick={() => onChange(value - big)} disabled={value <= min} aria-label={`${label}: ${big} less`}>−{big}</button>}
      <button type="button" onClick={() => onChange(value - step)} disabled={value <= min} aria-label={`${label}: less`}><Minus size={20} aria-hidden /></button>
      {/* Read out: it changes only on a press, and the buttons beside it say "more" and "less", not the number. */}
      {field ?? <output className="dir-reader-tool-big" aria-live="polite">{value}</output>}
      <button type="button" onClick={() => onChange(value + step)} disabled={value >= max} aria-label={`${label}: more`}><Plus size={20} aria-hidden /></button>
      {big && <button type="button" onClick={() => onChange(value + big)} disabled={value >= max} aria-label={`${label}: ${big} more`}>+{big}</button>}
    </div>
  );
}

/** One choice of a few, drawn as one bar with a thumb that slides to it: real radio buttons under it. */
function Seg<T extends string | number>({ label, value, options, onPick }: { label: string; value: T; options: readonly { id: T; name: string }[]; onPick: (v: T) => void }) {
  const name = useId();
  return (
    <div className="dir-reader-seg" role="radiogroup" aria-label={label} style={{ '--n': options.length, '--i': options.findIndex(o => o.id === value) } as CSSProperties}>
      {options.map(o => <label key={o.id}><input type="radio" name={name} checked={o.id === value} onChange={() => onPick(o.id)} /><span>{o.name}</span></label>)}
    </div>
  );
}

/** `lead`: count in before a recording plays, `bars` bars of it. The number is kept while it is off. `along`: click while a recording plays. */
type MetroKept = { bpm: number; beats: number; sub: number; sound: string; vol: number; accent: boolean; see: See; lead: boolean; bars: number; along: boolean };
const BARS = Array.from({ length: COUNT_IN_MAX }, (_, i) => ({ id: i + 1, name: String(i + 1) }));
const keptMetro = (): MetroKept => {
  const k = keptNumber(METRO_KEY) as Partial<MetroKept> | null;
  return { bpm: clampBpm(k?.bpm), beats: clampBeats(k?.beats), sub: clampSub(k?.sub), sound: soundOf(k?.sound).id, vol: clampVol(k?.vol), accent: k?.accent !== false, see: seeOf(k?.see), lead: k?.lead === true, bars: clampCountBars(k?.bars), along: k?.along === true };
};

/** The green frame round the screen. It lives beside the tools' box, which is hidden with its card shut; the metronome lights it. */
const Lamp = createContext<RefObject<HTMLDivElement | null> | null>(null);
/** A press already acted on: the reader keeps its last one, and the metronome mounts afresh after concert mode, which must not start the click again. */
const spent = new WeakSet<Cue>();

/** The count before a recording (#reader-count-in): so many bars of so many beats, `done` of them counted. */
type Counting = { bars: number; beats: number; done: number };
/** One count: its length in beats, what it calls, whether the click was going already (`stays`: it goes on whatever becomes of the count), whether it goes on into the music, and `due`, its end is on the clock. */
type Lead = { bars: number; beats: number; then: () => void; off: () => void; stays: boolean; into: boolean; due?: true };
/** An audio clock that does not run by now never will: the music starts without its count. */
const NO_CLOCK_MS = 1000;

function Metronome({ shown, onRunning, onBpm, onCount, recording, cue }: { shown: boolean; onRunning: (on: boolean) => void; onBpm: (n: number) => void; onCount: (c: Counting | null) => void; recording: boolean; cue: Cue | null }) {
  const [m, setM] = useState<MetroKept>(keptMetro);
  const { bpm, beats, sub, sound, vol, accent, see, lead, bars, along } = m;
  useKeptAgain(() => setM(keptMetro()));
  const [on, setOn] = useState(false);
  const [beat, setBeat] = useState(0);
  const [note, setNote] = useState('');
  const audio = useRef<Ctx | null>(null);
  const taps = useRef<number[]>([]);
  const lamp = useContext(Lamp);
  // Where the count is (practice.ts). Kept across a change of tempo or sound, so it carries on from the next click.
  const count = useRef(firstCount(0));
  /** The clicks already on the audio clock, so Stop is silent at once. */
  const due = useRef<AudioScheduledSourceNode[]>([]);
  /** The dots and flashes waiting for their beat. Kept like the clicks, so a change of tempo does not lose the ones already due. */
  const waiting = useRef(new Set<number>());
  const after = (ms: number, f: () => void) => { const id = window.setTimeout(() => { waiting.current.delete(id); f(); }, ms); waiting.current.add(id); };
  const dark = () => { for (const id of waiting.current) window.clearTimeout(id); waiting.current.clear(); lamp?.current?.removeAttribute('data-on'); };
  const set = (p: Partial<MetroKept>) => { const v: MetroKept = { ...m, ...p }; v.bpm = clampBpm(v.bpm); v.beats = clampBeats(v.beats); v.sub = clampSub(v.sub); v.vol = clampVol(v.vol); v.sound = soundOf(v.sound).id; if (p.see === 'audible') dark(); setM(v); keepChosen(METRO_KEY, Object.fromEntries((Object.keys(p) as (keyof MetroKept)[]).map(k => [k, v[k]]))); };
  // The foot shows the tempo, and telling it draws the whole reader: once the slider rests, not at each step under a finger (#reader-still).
  useEffect(() => { const id = window.setTimeout(() => onBpm(bpm), FOOT_MS); return () => window.clearTimeout(id); }, [bpm, onBpm]);
  // The sound goes with the click: left open, it keeps the device's audio running for as long as the part is.
  const drop = () => { for (const o of due.current) { try { o.stop(); } catch { /* over already */ } } due.current = []; dark(); };
  /** Silent, and still unlocked: an iPhone lets no sound begin that a tap did not open, and a recording goes on again without one (a headphone's button, a video's own). */
  const rest = () => { drop(); void audio.current?.suspend().catch(() => {}); };
  const hush = () => { drop(); void audio.current?.close().catch(() => {}); audio.current = null; };
  const counting = useRef<Lead | null>(null);
  /** The click goes (`on`, for what is asked before the next draw); the music started it, so it ends with it; a recording sounds; and the count has just run on into it. */
  const going = useRef(false), mine = useRef(false), heard = useRef(false), flows = useRef(false);
  /** The count is over: it ran out, or it was called off. */
  const counted = (l: Lead, played: boolean) => {
    counting.current = null;
    onCount(null);
    flows.current = played && l.into;
    if (played) l.then(); else l.off();
    if (!l.stays && !(played && l.into)) run(false, true);
  };
  const callOff = () => { const l = counting.current; if (l) counted(l, false); };
  const wake = () => { audio.current ??= newAudio(); void audio.current?.resume().catch(() => {}); return audio.current; };
  /** `quiet`: a count's own clicks. The reader is not told: its switch is for the click that goes on, and telling it draws the page's frame twice as the music starts. */
  const run = (go: boolean, quiet = false) => {
    if (!quiet) callOff();
    mine.current = false;
    if (go) {
      if (!wake() || !audio.current) { setNote(NO_SOUND); return; }
      drop(); // asked to start while it runs (a smart button): from the first beat, with none of the old clicks
      count.current = firstCount(audio.current.currentTime + 0.08);
    } else if (along) rest(); else hush();
    setNote('');
    going.current = go;
    setOn(go);
    if (!quiet) onRunning(go);
  };
  /** The click with the music: from the bar's first beat as it starts, unless the count has just brought it there, and over when it stops. One that was going by hand goes on. */
  const follow = (go: boolean) => {
    const was = going.current && !mine.current, counted = flows.current;
    flows.current = false;
    if (!go) { if (mine.current) run(false); return; }
    if (counted) { if (!was) onRunning(true); return; }
    run(true);
    mine.current = !was;
    // Opened by no tap (made afresh after the background): it stays silent, and the switch must not say on.
    after(NO_CLOCK_MS, () => { if (going.current && audio.current?.state !== 'running') run(false); });
  };
  // Today's settings each time it draws.
  useEffect(() => {
    // Not during a take: the count would be in it, and lie over its Stop.
    const wanted = lead && !recording;
    beatDoor.now = {
      warm: () => { if (wanted || along) wake(); },
      begin: (then, off) => {
        // Fetched while the page is out of sight: it plays, with no count nobody can see.
        if (document.hidden) return false;
        if (wanted || along) wake();
        if (!wanted || !audio.current) return false;
        const l: Lead = { bars, beats, then, off, stays: going.current && !mine.current, into: along };
        counting.current = l;
        onCount({ bars, beats, done: 0 });
        run(true, true);
        mine.current = !l.stays;
        // A call or Siri stops the clock: called off, or the sheet stays over the page and the music starts by itself after the call.
        const ctx = audio.current;
        ctx.onstatechange = () => { if (counting.current === l && String(ctx.state) === 'interrupted') callOff(); };
        window.setTimeout(() => { if (counting.current === l && audio.current?.state !== 'running') { callOff(); then(); } }, NO_CLOCK_MS);
        return true;
      },
      music: (playing, again) => {
        // Switched off by hand meanwhile, a repeat does not bring it back.
        if (playing === heard.current && !(playing && again && going.current)) return;
        heard.current = playing;
        follow(playing && along && !document.hidden);
      },
      end: () => { if (counting.current) callOff(); else if (!going.current) hush(); },
    };
  });
  // The reader's cue: the foot's switch (start or stop) or a tempo asked for.
  useEffect(() => {
    if (cue?.what !== 'metro' || spent.has(cue)) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (cue.bpm !== undefined) set({ bpm: cue.bpm });
    if (cue.go !== undefined) run(cue.go);
    // Marked after React's second run in development, and never cancelled.
    window.setTimeout(() => spent.add(cue), 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cue?.n]);
  useEffect(() => {
    const ctx = audio.current;
    if (!on || !ctx) return;
    // A faster tempo does not wait out the old one's beat (12 seconds at the slowest).
    retime(count.current, bpm);
    const more = () => {
      const c = count.current, l = counting.current;
      while (!(l?.due && !l.stays && !l.into) && c.next < ctx.currentTime + AHEAD_S) {
        // The beat after the count is the music's own.
        if (l && !l.due && !c.part && c.beat === l.bars * l.beats) {
          l.due = true;
          after(Math.max(0, (c.next - ctx.currentTime) * 1000), () => { if (counting.current === l) counted(l, true); });
          continue;
        }
        const { at, beat, part: inBeat } = takeClick(c, bpm, sub, ctx.currentTime), k = beat % beats;
        // Visible only: the same clock, no sound.
        if (see !== 'visible') {
          for (const o of click(ctx, at, inBeat ? 0 : k === 0 && accent ? 2 : 1, sound, vol)) {
            due.current.push(o);
            o.onended = () => { due.current = due.current.filter(x => x !== o); };
          }
        }
        if (!inBeat) {
          after(Math.max(0, (at - ctx.currentTime) * 1000), () => {
            setBeat(k);
            if (l && counting.current === l) onCount({ bars: l.bars, beats: l.beats, done: beat + 1 });
            // The frame: on and off with no fade, set on the element (a one-beat bar gives React nothing new to draw).
            if (see === 'audible') return;
            lamp?.current?.setAttribute('data-on', '');
            after(flashMs(bpm), () => lamp?.current?.removeAttribute('data-on'));
          });
        }
      }
    };
    more();
    const id = window.setInterval(more, EVERY_MS);
    return () => window.clearInterval(id);
    // `after` and `lamp` are the same things each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on, bpm, beats, sub, sound, vol, accent, see]);
  // In the background it stops: a metronome nobody can see must not keep clicking.
  useEffect(() => {
    const hide = () => { if (document.hidden) { callOff(); hush(); going.current = mine.current = false; setOn(false); onRunning(false); } };
    document.addEventListener('visibilitychange', hide);
    // Closed, or taken away by concert mode: no click, and no frame left lit.
    return () => { document.removeEventListener('visibilitychange', hide); counting.current?.off(); counting.current = null; onCount(null); beatDoor.now = null; hush(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (!shown) return null;
  const tap = () => {
    taps.current = [...taps.current.slice(-7), performance.now()];
    const t = tapTempo(taps.current);
    if (t) set({ bpm: t });
  };
  return (
    <div className="dir-reader-tool dir-reader-metro">
      <div className="dir-reader-group dir-reader-tempo">
        <Stepper label="Beats a minute" value={bpm} min={BPM_MIN} max={BPM_MAX} big={10} onChange={n => set({ bpm: n })}
          field={<span className="dir-reader-bpm"><NumberField label="Beats a minute, type a number" className="dir-reader-tool-big" value={bpm} min={BPM_MIN} max={BPM_MAX} onCommit={n => set({ bpm: n })} /><small aria-hidden>BPM</small></span>} />
        <div className="dir-reader-range">
          <span aria-hidden>{BPM_MIN}</span>
          <input type="range" className="dir-reader-slider" min={BPM_MIN} max={BPM_MAX} value={bpm} aria-label="Beats a minute, slider" onChange={e => set({ bpm: Number(e.target.value) })} />
          <span aria-hidden>{BPM_MAX}</span>
        </div>
        <button type="button" className="dir-reader-tap" onClick={tap}>Tap tempo</button>
      </div>
      <div className="dir-reader-group">
        <div className="dir-reader-line">
          <b>Metronome</b>
          <button type="button" role="switch" aria-checked={on} aria-label="Metronome" className="dir-reader-switch" onClick={() => run(!on)}><i aria-hidden /></button>
        </div>
        <div className="dir-reader-beats" aria-hidden>
          {Array.from({ length: beats }, (_, k) => <span key={k} className="dir-reader-beat" data-first={(k === 0 && accent) || undefined} data-on={(on && beat === k) || undefined} />)}
        </div>
        <label className="dir-reader-line">Sound
          <select value={sound} onChange={e => set({ sound: e.target.value })}>
            {SOUNDS.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
        </label>
        <div className="dir-reader-line">
          <span aria-hidden>Beats in a bar</span>
          <Stepper label="Beats in a bar" value={beats} min={1} max={BEATS_MAX} onChange={n => set({ beats: n })} />
        </div>
        <label className="dir-reader-line">Clicks a beat
          <select value={sub} onChange={e => set({ sub: Number(e.target.value) })}>
            {SUBS.map(n => <option key={n} value={n}>{n === 1 ? '1 (none)' : n === 2 ? '2 (eighths)' : n === 3 ? '3 (triplets)' : '4 (sixteenths)'}</option>)}
          </select>
        </label>
        <label className="dir-reader-line">Accent the first beat
          <input type="checkbox" className="tick" checked={accent} onChange={e => set({ accent: e.target.checked })} />
        </label>
        <label className="dir-reader-line">Volume
          <input type="range" min={1} max={VOL_MAX} value={vol} onChange={e => set({ vol: Number(e.target.value) })} />
        </label>
        <Seg label="How the beat is given" value={see} options={SEES} onPick={v => set({ see: v })} />
      </div>
      {!__ORG_STANDALONE__ && <div className="dir-reader-group">
        <div className="dir-reader-line">
          <b>Count in</b>
          <button type="button" role="switch" aria-checked={lead} aria-label="Count in" className="dir-reader-switch" onClick={() => set({ lead: !lead })}><i aria-hidden /></button>
        </div>
        <div className="dir-reader-line">
          <span aria-hidden>Bars</span>
          <Seg label="Bars to count in" value={bars} options={BARS} onPick={v => set({ bars: v })} />
        </div>
        <p>Counted before a recording plays. Tap the page to stop it. A YouTube video starts at once.</p>
        <div className="dir-reader-line">
          <b>Metronome during playback</b>
          <button type="button" role="switch" aria-checked={along} aria-label="Metronome during playback" className="dir-reader-switch" onClick={() => { set({ along: !along }); if (heard.current) follow(!along); }}><i aria-hidden /></button>
        </div>
        <p>Clicks at your tempo from the moment a recording plays. It does not know the recording’s own tempo.</p>
      </div>}
      {note && <p role="alert">{note}</p>}
      {on && <p>It keeps going with this card closed. The switch beside the tempo stops it.</p>}
    </div>
  );
}

/** How often the tuner listens, and how long a note stays up after the sound stops. */
const LISTEN_MS = 90;
const HOLD_MS = 1500;
/** Readings of nothing but zeros before the tuner gives up on its audio. A live microphone is never exactly silent. */
const DEAF_READINGS = 15;
type Mic = { ctx: Ctx; stream: MediaStream; node: AnalyserNode };
const MIC_WORDS = 'The tuner listens through this device\'s microphone only while this tab is showing. The sound stays on this device: it is not recorded, kept or sent.';
const MIC_REFUSED = __ORG_STANDALONE__
  ? 'The microphone is off for this app. Allow it in this device\'s settings for this site, then tap Listen again. Pitch Pipe still sounds.'
  : 'The microphone is off for the Hub. Allow it in this device\'s settings for this site, then tap Listen again. Pitch Pipe still sounds.';
const MIC_NONE = __ORG_STANDALONE__ ? 'This device gives this app no microphone. Pitch Pipe still sounds.' : 'This device gives the Hub no microphone. Pitch Pipe still sounds.';
const TABS = [{ id: 'tuner', name: 'Tuner' }, { id: 'pipe', name: 'Pitch Pipe' }] as const;
/** The twelve notes of an octave, as the tuner names them. */
const NOTES = Array.from({ length: 12 }, (_, k) => noteOf(noteHz(60 + k)).name);
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** The row of notes: the one in the middle is chosen. A drag or a tap scrolls it, and it snaps to a note. It does not wrap round. */
function Wheel({ at, onPick }: { at: number; onPick: (k: number) => void }) {
  const row = useRef<HTMLDivElement>(null);
  const step = () => row.current?.querySelector('button')?.offsetWidth || 64;
  // Braces, not an arrow's value: a newer browser's scrollTo answers with a promise, which an effect must not return.
  const go = (k: number, how: ScrollBehavior) => { void row.current?.scrollTo({ left: Math.max(0, Math.min(11, k)) * step(), behavior: how }); };
  // Where it stands when it opens; after that the scroll itself says which note is chosen. One chosen elsewhere (another device)
  // moves it there, also on the draw that shows a shut card again, or a nudge would write the old note back.
  useLayoutEffect(() => { const r = row.current; if (r?.offsetWidth && Math.round(r.scrollLeft / step()) !== at) go(at, 'auto'); });
  return (
    <div ref={row} className="dir-reader-wheel" role="slider" tabIndex={0} aria-label="Note" aria-valuemin={0} aria-valuemax={11} aria-valuenow={at} aria-valuetext={NOTES[at]}
      onScroll={e => { const k = Math.max(0, Math.min(11, Math.round(e.currentTarget.scrollLeft / step()))); if (k !== at) onPick(k); }}
      onKeyDown={e => {
        const by = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -1 : 0;
        if (!by) return;
        // Its own arrows: the page must not turn with them.
        e.preventDefault(); e.stopPropagation();
        go(at + by, reduced() ? 'auto' : 'smooth');
      }}>
      {NOTES.map((name, k) => <button key={name} type="button" tabIndex={-1} aria-hidden data-on={k === at || undefined} onClick={() => go(k, reduced() ? 'auto' : 'smooth')}>{name}</button>)}
    </div>
  );
}

function Tuner({ shown, open, close, onTone, recording }: { shown: boolean; open: boolean; close: ReactNode; /** The pitch pipe sounds, or no longer. */ onTone: (on: boolean) => void; recording: boolean }) {
  const [kept] = useState(() => keptNumber(TUNER_KEY) as { shift?: unknown; ref?: unknown; acc?: unknown; tone?: unknown } | null);
  const [a4, setA4] = useState(keptA4);
  const [shift, setShift] = useState(() => clampTranspose(kept?.shift));
  const [ref, setRef] = useState(() => clampRef(kept?.ref));
  const [acc, setAcc] = useState<number>(() => clampAccuracy(kept?.acc));
  const [wave, setWave] = useState<OscillatorType>(() => toneOf(kept?.tone));
  const [tab, setTab] = useState<'tuner' | 'pipe'>('tuner');
  useKeptAgain(() => {
    const k = keptNumber(TUNER_KEY) as typeof kept, v = keptA4(), r = clampRef(k?.ref), w = toneOf(k?.tone);
    setA4(v); setShift(clampTranspose(k?.shift)); setRef(r); setAcc(clampAccuracy(k?.acc)); setWave(w);
  });
  const [settings, setSettings] = useState(false);
  const [state, setState] = useState<'off' | 'asking' | 'on' | 'refused' | 'none'>('off');
  /** The device left the sound asleep (no tap woke it): it hears nothing until Listen is tapped. */
  const [asleep, setAsleep] = useState(false);
  /** Only zeros arrive, after the audio was made afresh too. */
  const [deaf, setDeaf] = useState(false);
  const [heard, setHeard] = useState<{ hz: number; at: number } | null>(null);
  const [tone, setTone] = useState(false);
  const mic = useRef<Mic | null>(null);
  const out = useRef<{ ctx: Ctx; osc: OscillatorNode; gain: GainNode } | null>(null);
  // Shut and opened again, it is on the tab it was on, never left in Settings.
  const [was, setWas] = useState(open);
  // The A too: the piano may have changed it since (one saved A, `keptA4`).
  if (was !== open) { setWas(open); if (open) { setSettings(false); setA4(keptA4()); } }
  /** Counts each letting go: an answer to the microphone question that comes after one is let go too. */
  const turn = useRef(0);
  /** The microphone is the tuner's, or being asked for. Only then may it change the sound settings back: the recorder may have it by now (#reader-takes). */
  const holds = useRef(false);
  const letGo = () => {
    // Here too while the question is still up, when there is no microphone to show for it.
    if (holds.current) session('playback');
    holds.current = false;
    turn.current++;
    for (const t of mic.current?.stream.getTracks() ?? []) t.stop();
    void mic.current?.ctx.close().catch(() => {});
    mic.current = null;
  };
  const hush = () => { try { out.current?.osc.stop(); } catch { /* not started */ } void out.current?.ctx.close().catch(() => {}); out.current = null; };
  const listen = async () => {
    letGo();
    sayMicTaken();
    holds.current = true;
    const mine = turn.current;
    if (!navigator.mediaDevices?.getUserMedia) { setState('none'); return; }
    setState('asking');
    // Made and woken here, before the question: inside a tap where there was one. After it, an iPhone may leave it asleep.
    const ctx = newAudio('play-and-record');
    void ctx?.resume().catch(() => {});
    let stream: MediaStream | undefined;
    try {
      // The device's own clean-up filters bend a held note: off.
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
      if (turn.current !== mine || !ctx) { for (const t of stream.getTracks()) t.stop(); void ctx?.close().catch(() => {}); if (turn.current === mine) setState('none'); return; }
      const node = ctx.createAnalyser();
      node.fftSize = 4096;
      ctx.createMediaStreamSource(stream).connect(node);
      mic.current = { ctx, stream, node };
      setState('on');
    } catch { for (const t of stream?.getTracks() ?? []) t.stop(); void ctx?.close().catch(() => {}); if (turn.current === mine) { letGo(); setState('refused'); } }
  };
  // Listening starts with the tab, and the microphone is let go with it: another tab, Settings, or the card shut.
  const listening = open && tab === 'tuner' && !settings;
  useEffect(() => {
    if (!listening) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void listen();
    return () => { letGo(); setState(s => (s === 'on' || s === 'asking' ? 'off' : s)); setHeard(null); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listening]);
  // The tone goes on with the card shut. It goes with the tools themselves: the reader closing, or concert mode.
  useEffect(() => { onTone(tone); }, [tone, onTone]);
  useEffect(() => { if (out.current) out.current.osc.frequency.value = noteHz(ref, a4); }, [ref, a4]);
  // A take would pick the tone up, and nothing opens over its Stop to turn it off (#reader-takes).
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { if (recording) { hush(); setTone(false); } }, [recording]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => () => { hush(); onTone(false); }, []);
  // The recorder takes the microphone: let go before it does, in the same breath.
  useEffect(() => onMicTaken(() => { letGo(); setState(s => (s === 'on' || s === 'asking' ? 'off' : s)); setHeard(null); }), []);
  // The Hub goes to the background: the same, so no microphone is held by a page nobody is looking at.
  useEffect(() => {
    const hide = () => { if (document.hidden) { letGo(); hush(); setTone(false); setState(s => (s === 'on' || s === 'asking' ? 'off' : s)); setHeard(null); } };
    document.addEventListener('visibilitychange', hide);
    return () => document.removeEventListener('visibilitychange', hide);
  }, []);
  useEffect(() => {
    if (state !== 'on') return;
    const buf = new Float32Array(4096);
    let zeros = 0, remade = false, before: number | null = null;
    const id = window.setInterval(() => {
      const m = mic.current;
      if (!m) return;
      setAsleep(m.ctx.state !== 'running');
      m.node.getFloatTimeDomainData(buf);
      zeros = m.ctx.state === 'running' && buf.every(x => x === 0) ? zeros + 1 : 0;
      setDeaf(remade && zeros >= DEAF_READINGS);
      // An iPad can leave audio made before the microphone opened deaf to it: once, make it afresh now that it is open.
      if (zeros === DEAF_READINGS && !remade) {
        remade = true;
        zeros = 0;
        const ctx = newAudio('play-and-record');
        if (!ctx) return;
        const node = ctx.createAnalyser();
        node.fftSize = 4096;
        ctx.createMediaStreamSource(m.stream).connect(node);
        void ctx.resume().catch(() => {});
        void m.ctx.close().catch(() => {});
        mic.current = { ctx, stream: m.stream, node };
        return;
      }
      const got = detectPitch(buf, m.ctx.sampleRate), now = performance.now();
      // Two readings within a semitone of each other: a fan's rumble wanders, and named a new note at every one.
      const hz = got && before && Math.abs(Math.log2(got / before)) < 1 / 12 ? got : null;
      before = got;
      setHeard(was => (hz ? { hz, at: now } : was && now - was.at > HOLD_MS ? null : was));
    }, LISTEN_MS);
    return () => window.clearInterval(id);
  }, [state]);
  /** Stop, or wake a sleeping microphone, or start again. */
  const press = () => {
    if (state !== 'on') void listen();
    else if (asleep) void mic.current?.ctx.resume().catch(() => {});
    else { letGo(); setState('off'); setHeard(null); }
  };
  const loud = (w: OscillatorType) => (w === 'square' || w === 'sawtooth' ? 0.08 : 0.2);
  // A pitch that is sounding takes a change of note, A or tone, made here or on another device.
  useEffect(() => {
    const o = out.current;
    if (!o) return;
    o.osc.frequency.value = noteHz(ref, a4);
    o.osc.type = wave;
    o.gain.gain.value = loud(wave);
  }, [ref, a4, wave]);
  const sound = () => {
    if (tone) { hush(); setTone(false); return; }
    const ctx = newAudio();
    if (!ctx) return;
    void ctx.resume().catch(() => {});
    const osc = ctx.createOscillator(), gain = ctx.createGain();
    osc.type = wave;
    osc.frequency.value = noteHz(ref, a4);
    gain.gain.value = loud(wave);
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    out.current = { ctx, osc, gain };
    // A call or Siri stops an iPhone's sound with the page still showing: then nothing says it sounds.
    ctx.onstatechange = () => { if (out.current?.ctx === ctx && String(ctx.state) === 'interrupted') { hush(); setTone(false); } };
    setTone(true);
  };
  const keep = (p: { shift?: number; ref?: number; acc?: number; tone?: string }) => keepChosen(TUNER_KEY, p);
  const tune = (n: number) => { const v = clampA4(n); setA4(v); keepNumber(A4_KEY, v); };
  const pickRef = (n: number) => { const v = clampRef(n); setRef(v); keep({ ref: v }); };
  const pickWave = (id: string) => { const v = toneOf(id); setWave(v); keep({ tone: v }); };
  const n = heard ? noteOf(writtenHz(heard.hz, shift), a4) : null;
  const ok = !!n && Math.abs(n.cents) <= acc;
  const good = n ? (ok ? 'in' : 'out') : undefined;
  const octave = Math.floor(ref / 12) - 1, inOctave = ref % 12;
  const refName = `${NOTES[inOctave]}${octave}`;
  const hearing = state === 'on' && !asleep;
  if (!shown) return null;
  return (
    <>
      <div className="dir-reader-head">
        {settings ? <button type="button" className="dir-reader-pill" onClick={e => { toCard(e.currentTarget); setSettings(false); }} aria-label="Back to the tuner"><ChevronLeft size={20} aria-hidden /></button> : close}
        <b>{settings ? 'Settings' : 'Tuner'}</b>
        {!settings && <button type="button" className="dir-reader-pill" onClick={e => { toCard(e.currentTarget); setSettings(true); }}>Settings</button>}
      </div>
      {!settings && <Seg label="Tuner or pitch pipe" value={tab} options={TABS} onPick={v => { if (v === 'tuner') { hush(); setTone(false); } setTab(v); }} />}
      {settings ? (
        <div key="settings" className="dir-reader-tool dir-reader-page">
          <div className="dir-reader-group">
            <label className="dir-reader-line">Standard pitch, Hz
              <NumberField label="Standard pitch in hertz, 300 to 600" className="dir-reader-pitch" value={a4} min={A4_MIN} max={A4_MAX} onCommit={tune} />
            </label>
            <div className="dir-reader-tool-row">
              {A4_PRESETS.map(v => <button key={v} type="button" aria-pressed={a4 === v} onClick={() => tune(v)}>{v}</button>)}
            </div>
            <p>A whole number from {A4_MIN} to {A4_MAX}.</p>
            <label className="dir-reader-line">Transposition
              <Pick className="dir-reader-pick" value={shift} onChange={e => { const v = clampTranspose(Number(e.target.value)); setShift(v); keep({ shift: v }); }}>
                <optgroup label="Instruments">{INSTRUMENT_KEYS.map(k => <option key={k.shift} value={k.shift}>{k.name}</option>)}</optgroup>
                <optgroup label="Other keys">{OTHER_KEYS.map(k => <option key={k.shift} value={k.shift}>{k.name}</option>)}</optgroup>
              </Pick>
            </label>
          </div>
          <div className="dir-reader-group">
            <span aria-hidden>Accuracy: how near counts as in tune</span>
            <Seg label="Accuracy" value={acc} options={ACCURACIES} onPick={v => { setAcc(v); keep({ acc: v }); }} />
          </div>
          <div className="dir-reader-group">
            <label className="dir-reader-line">Pitch pipe tone
              <select value={wave} onChange={e => pickWave(e.target.value)}>
                {TONES.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </label>
          </div>
        </div>
      ) : tab === 'tuner' ? (
        <div key="tuner" className="dir-reader-tool dir-reader-tuner">
          {/* Not a live region: it changes many times a second while someone plays. The line read out is the note's name and "in tune", which change far less often. */}
          <span className="dir-reader-sr" aria-live="polite">{n ? `${n.name}${ok ? ', in tune' : ''}` : ''}</span>
          <div className="dir-reader-note" data-tune={good}>
            <span className="dir-reader-tool-big">{n ? <>{n.name}<small>{n.octave}</small></> : '–'}</span>
            <span className="dir-reader-hz">{heard ? `${heard.hz.toFixed(1)} Hz` : ' '}</span>
          </div>
          <div className="dir-reader-ruler" data-tune={good} aria-hidden>
            {[-30, -20, -10, 0, 10, 20, 30].map(c => <span key={c} style={{ left: `${50 + c}%` }}>{Math.abs(c)}</span>)}
            {n && <i style={{ left: `${50 + Math.max(-50, Math.min(50, n.cents))}%` }} />}
          </div>
          <p className="dir-reader-tool-said" data-tune={good}>{n ? (ok ? 'In tune' : `${Math.abs(n.cents)} cents ${n.cents < 0 ? 'flat' : 'sharp'}`) : hearing ? (deaf ? 'The microphone is sending no sound.' : 'Play a note.') : state === 'on' ? 'Tap Listen to start hearing.' : ' '}</p>
          <div className="dir-reader-tool-row">
            <button type="button" className="dir-reader-tool-go" onClick={press} aria-pressed={hearing} disabled={state === 'asking'}>{hearing ? 'Stop listening' : 'Listen'}</button>
          </div>
          <p>{state === 'refused' ? MIC_REFUSED : state === 'none' ? MIC_NONE : MIC_WORDS}</p>
        </div>
      ) : (
        <div key="pipe" className="dir-reader-tool dir-reader-pipe">
          <Wheel at={inOctave} onPick={k => pickRef((octave + 1) * 12 + k)} />
          <div className="dir-reader-tool-row" role="group" aria-label="Octave">
            <span className="dir-reader-8v" aria-hidden>8vb</span>
            <button type="button" onClick={() => pickRef(ref - 12)} disabled={ref - 12 < REF_MIN} aria-label="Octave down"><Minus size={20} aria-hidden /></button>
            <output className="dir-reader-octave" aria-live="polite" aria-label={`Octave ${octave}`}>{octave}</output>
            <button type="button" onClick={() => pickRef(ref + 12)} disabled={ref + 12 > REF_MAX} aria-label="Octave up"><Plus size={20} aria-hidden /></button>
            <span className="dir-reader-8v" aria-hidden>8va</span>
          </div>
          <p className="dir-reader-tool-said">{refName} · {Math.round(noteHz(ref, a4))} Hz</p>
          <div className="dir-reader-tool-row">
            <button type="button" className="dir-reader-play" onClick={sound} aria-pressed={tone} aria-label={tone ? `Stop ${refName}` : `Play ${refName}`}>
              {tone ? <Square size={24} aria-hidden fill="currentColor" /> : <Play size={28} aria-hidden fill="currentColor" />}
            </button>
          </div>
        </div>
      )}
    </>
  );
}

/** The player's own takes (#reader-takes). Not in the standalone reader: folded out of its build. */
const RecorderCard = __ORG_STANDALONE__ ? null : lazy(() => import('./RecorderCard'));

/** Automatic turns: the engine is the reader's own (it turns the page); this is its box. */
export interface AutoTurns { pace: number; on: boolean; setPace: (n: number) => void; start: () => void; stop: () => void }
function Auto({ auto }: { auto: AutoTurns }) {
  return (
    <div className="dir-reader-tool">
      <Stepper label="Seconds a page" value={auto.pace} min={PACE_MIN} max={PACE_MAX} step={5} big={30} onChange={n => auto.setPace(clampPace(n))} />
      <p className="dir-reader-tool-said">seconds a page</p>
      <div className="dir-reader-tool-row">
        <button type="button" className="dir-reader-tool-go" onClick={auto.on ? auto.stop : auto.start} aria-pressed={auto.on}>
          {auto.on ? <Pause size={20} aria-hidden /> : <Play size={20} aria-hidden />} {auto.on ? 'Stop' : 'Start'}
        </button>
      </div>
      <p>The page turns by itself when its time is up. A page you read by scrolling moves down evenly first. Touch the page, or turn it yourself, and it stops.</p>
    </div>
  );
}

export default function ReaderTools({ tool: asked, auto, erased, onBring, concert, turns, audio, takes, onRunning, onBpm, onTone, recording, cue, onClose }: {
  /** The box that is open; none, and the metronome still runs. */
  tool: ReaderTool | null;
  auto: AutoTurns;
  /** The marks erased on the page in view that can still be brought back, and the way to bring one. */
  erased: readonly ErasedMark[];
  onBring: (m: ErasedMark) => void;
  /** Concert mode: only shared turns go on, unseen. */
  concert: boolean;
  /** Synced page turns, on a part that keeps marks (the reader then knows whose it is). */
  turns?: TurnsWith;
  /** The piece of the player's own library on screen, if it is one: its recording. */
  audio?: AudioWith;
  /** The recorder. The piece on the page: `pieceKeyOf` of its file, '' for a TACET page. `onSaved`: Save was tapped on a take of this piece; the list of recordings can show the new one.
   *  `onRunning`: a recording goes on, or no longer. `listed`: the list of recordings is open, so a finished take's card gives way to it. */
  takes?: { piece: string; onSaved?: (piece: string) => void; onRunning?: (on: boolean) => void; listed?: boolean };
  /** The metronome started or stopped. */
  onRunning: (on: boolean) => void;
  /** The metronome's tempo changed (the pill over the page shows it). */
  onBpm: (n: number) => void;
  /** The pitch pipe sounds, or no longer (the reader marks its tuner button, and shows one when the bars are away). */
  onTone: (on: boolean) => void;
  /** A take is going on: the pipe's tone stops for it. */
  recording: boolean;
  cue: Cue | null;
  onClose: () => void;
}) {
  /** The metronome and the tuner are cards with their own head, grown from their button and shrunk back into it. */
  const isCard = (t: ReaderTool | null) => t === 'metro' || t === 'tuner' || t === 'takes';
  const [last, setLast] = useState(asked);
  if (asked && asked !== last) setLast(asked);
  /** A recording was begun and its card not closed since. The reader shuts its box when marking starts, and other tools open over it:
   *  neither ends the take. Its clock and Stop stay up. Concert mode ends it, and what was played is kept. */
  const [taking, setTaking] = useState(false);
  if ((concert || takes?.listed) && taking) setTaking(false);
  const card = isCard(asked);
  const closing = !asked && !concert && !taking && isCard(last);
  useEffect(() => {
    if (!closing) return;
    const id = window.setTimeout(() => setLast(null), CLOSE_MS);
    return () => window.clearTimeout(id);
  }, [closing]);
  /** The box on screen: the one asked for, or the card still shrinking away. */
  const tool = asked ?? (taking ? 'takes' : closing ? last : null);
  const lamp = useRef<HTMLDivElement>(null);
  const [count, setCount] = useState<Counting | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const shut = useRef<HTMLButtonElement>(null);
  /** What had the keys before a card opened, and whether a card was open. */
  const from = useRef<{ el: Element | null; card: boolean }>({ el: null, card: false });
  // A box that opens takes the focus. A card takes it itself, not its Close: a page-turn pedal that sends Space must still turn.
  // Shut, a card gives it back to the button that opened it, or else to the reader; what gave the reader the keys as it shut it (the piano) keeps them there.
  useEffect(() => {
    const was = from.current;
    if (card) {
      if (!box.current?.contains(document.activeElement)) was.el = document.activeElement;
      was.card = true;
      box.current?.focus({ preventScroll: true });
      return;
    }
    if (asked) shut.current?.focus({ preventScroll: true });
    else if (was.card && !concert && !document.activeElement?.matches('.dir-part-reader')) {
      const back = was.el?.isConnected && was.el !== document.body ? was.el : box.current?.closest('.dir-part-reader');
      (back as HTMLElement | null | undefined)?.focus({ preventScroll: true });
    }
    was.card = false;
  }, [asked, card, concert]);
  // Pedals keep working after a touch: a tapped slider or button would keep the keys, so the card takes them back. A box to
  // type in keeps them until it is left, and a list until it is chosen from. A keyboard's own presses move nothing.
  const byTouch = useRef(false);
  const calm = (list = false) => window.setTimeout(() => {
    const c = box.current, a = document.activeElement;
    if (c && a && a !== c && c.contains(a) && !a.matches(list ? 'input[type="text"], textarea' : 'select, input[type="text"], textarea, [data-keys]')) c.focus({ preventScroll: true });
  });
  const touch = card ? {
    onPointerDown: () => { byTouch.current = true; },
    onKeyDown: (e: ReactKeyboardEvent) => {
      // A list a finger opened keeps the keys, and the reader leaves a list its own: a pedal's press goes on as the card's.
      if (byTouch.current && e.target instanceof HTMLSelectElement && PEDAL_KEYS.includes(e.key)) {
        e.preventDefault();
        e.stopPropagation();
        box.current?.focus({ preventScroll: true });
        box.current?.dispatchEvent(new KeyboardEvent('keydown', { key: e.key, code: e.code, bubbles: true, cancelable: true }));
        return;
      }
      byTouch.current = false;
    },
    onPointerUp: () => { calm(); },
    onClick: (e: ReactMouseEvent) => { if (e.detail > 0) calm(); },
    onChange: () => { if (byTouch.current) calm(true); },
  } : {};
  const shutIt = () => { if (tool === 'takes') { setTaking(false); setLast('takes'); } onClose(); };
  const close = <button type="button" className="dir-reader-pill" onClick={shutIt} aria-label={`Close ${tool ? TOOL_NAME[tool] : 'tools'}`}>Close</button>;
  return (
    <Lamp.Provider value={lamp}>
      {/* The beat you can see: beside the box, so it shows with the card shut. Nothing of it in concert mode. */}
      {!concert && <div ref={lamp} className="dir-reader-flash" aria-hidden />}
      {/* The count before a recording: over everything but a video, so a tap anywhere stops it and turns nothing. The keys stay where they were, so a pedal still turns. */}
      {count && !concert && <button type="button" tabIndex={-1} className="dir-reader-count" aria-label="Counting in. Tap to stop" onMouseDown={e => e.preventDefault()} onClick={() => beatDoor.now?.end()}>
        <span aria-hidden style={{ '--n': count.beats } as CSSProperties}>{Array.from({ length: count.bars * count.beats }, (_, i) => <i key={i} data-on={i < count.done || undefined} data-first={i % count.beats === 0 || undefined} />)}</span>
      </button>}
      <div className="dir-part-reader-changes-at" hidden={!tool || concert} data-tool={tool ?? undefined} data-closing={closing || undefined} inert={closing || undefined}>
        <div ref={box} tabIndex={-1} className="dir-part-reader-changes" role="region" aria-label={tool ? TOOL_NAME[tool] : undefined} {...touch}>
          {/* Concert mode: nothing of the box is there, only the shared turns going on (ReaderTurns keeps its place, so it is not started afresh). */}
          {!concert && (tool === 'metro' || tool === 'takes') && <div className="dir-reader-head">{close}<b>{TOOL_NAME[tool]}</b></div>}
          {!concert && !isCard(tool) && <div className="dir-reader-tool-head">
            <b>{tool ? TOOL_NAME[tool] : ''}</b>
            <button ref={shut} type="button" onClick={onClose} aria-label={`Close ${tool ? TOOL_NAME[tool] : 'tools'}`} title="Close"><X size={20} aria-hidden /></button>
          </div>}
          {!concert && <Metronome shown={tool === 'metro'} onRunning={onRunning} onBpm={onBpm} onCount={setCount} recording={recording} cue={cue} />}
          {!concert && <Tuner shown={tool === 'tuner'} open={asked === 'tuner'} close={close} onTone={onTone} recording={recording} />}
          {tool === 'auto' && <Auto auto={auto} />}
          {!concert && tool === 'erased' && <ReaderErased list={erased} onBring={onBring} />}
          {turns && <ReaderTurns shown={tool === 'turns'} w={turns} />}
          {!concert && takes && RecorderCard && (tool === 'takes' || taking) && <Suspense fallback={null}>
            <RecorderCard uid={takesOf()} piece={takes.piece} shown={tool === 'takes'} onBegun={() => setTaking(true)} onClose={shutIt} onSaved={takes.onSaved} onRunning={takes.onRunning} />
          </Suspense>}
          {!concert && audio && <ReaderAudio key={audio.fileId} shown={tool === 'audio'} w={audio} />}
        </div>
      </div>
    </Lamp.Provider>
  );
}
