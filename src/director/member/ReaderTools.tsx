import { useEffect, useRef, useState } from 'react';
import { Minus, Pause, Play, Plus, X } from 'lucide-react';
import { A4_MAX, A4_MIN, BEATS_MAX, BPM_MAX, BPM_MIN, PACE_MAX, PACE_MIN, REF_MAX, REF_MIN, SOUNDS, SUBS, TRANSPOSE_MAX, TRANSPOSE_MIN, VOL_MAX, clampA4, clampBeats, clampBpm, clampPace, clampRef, clampSub, clampTranspose, clampVol, detectPitch, noteHz, noteOf, soundOf, tapTempo, writtenHz } from './practice';
import ReaderErased, { type ErasedMark } from './ReaderErased';
import ReaderTurns, { type TurnsWith } from './ReaderTurns';
import ReaderAudio, { type AudioWith } from './ReaderAudio';
import './readerTools.css';

/**
 * The reader's practice tools (#reader-longtail, docs/reader-longtail.md):
 * a metronome, a tuner, and the controls for automatic page turns. Loaded
 * only when a player opens Tools in the reader, and taken away whole in
 * concert mode. Nothing here is told to the Hub: the tempo, the A and the
 * pace are kept on this device.
 *
 * The metronome keeps going with its box shut (the player reads while it
 * clicks); the tuner holds the microphone only while its box is open.
 */
/** A press on the foot's strip: the metronome switch (go) or the tuning fork, counted so a repeat still lands. */
export type Cue = { n: number; what: 'metro'; go: boolean } | { n: number; what: 'tone' };
export type ReaderTool = 'metro' | 'tuner' | 'auto' | 'erased' | 'turns' | 'audio';
const TOOL_NAME: Record<ReaderTool, string> = { metro: 'Metronome', tuner: 'Tuner', auto: 'Automatic turns', erased: 'Erased marks', turns: 'Turn together', audio: 'Recording' };

const METRO_KEY = 'hub.partReader.metro';
const A4_KEY = 'hub.partReader.a4';
const TUNER_KEY = 'hub.partReader.tuner';
const keptNumber = (k: string): unknown => { try { return JSON.parse(localStorage.getItem(k) ?? 'null'); } catch { return null; } };
const keepNumber = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } };

type Ctx = AudioContext;
/** What the page tells an iPhone it is doing with sound: with its ring switch off it plays nothing from a web page that
 *  has not said it is playing music, and a page that says only that may be given a silent microphone. */
const session = (type: 'playback' | 'play-and-record') => { try { const s = (navigator as { audioSession?: { type: string } }).audioSession; if (s) s.type = type; } catch { /* older Safari */ } };
/** Call it inside the tap: an iPhone keeps a context made anywhere else silent. */
const newAudio = (type: 'playback' | 'play-and-record' = 'playback'): Ctx | null => {
  const A = window.AudioContext ?? (window as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!A) return null;
  session(type);
  try { return new A(); } catch { return null; }
};
/** How far ahead clicks are put on the audio clock, and how often more are added. */
const AHEAD_S = 0.2;
const EVERY_MS = 25;
/** One click: `level` 2 is the first beat of the bar, 1 a beat, 0 a subdivision (softer). `vol` is 1 to 10. */
function click(ctx: Ctx, at: number, level: 0 | 1 | 2, sound: string, vol: number): OscillatorNode {
  const sd = soundOf(sound), o = ctx.createOscillator(), g = ctx.createGain();
  o.type = sd.wave;
  o.frequency.value = level === 2 ? sd.hi : sd.lo;
  const peak = (level === 2 ? 0.9 : level === 1 ? 0.6 : 0.3) * (vol / VOL_MAX) * (sd.wave === 'square' ? 0.5 : 1);
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), at + 0.002);
  g.gain.exponentialRampToValueAtTime(0.0001, at + 0.05);
  o.connect(g).connect(ctx.destination);
  o.start(at);
  o.stop(at + 0.06);
  return o;
}

/** The standalone reader (docs/fair-copy/reader-standalone.md): its words name no Hub. Read bare at each use, so it folds out of an orchestra's build. */
declare const __ORG_STANDALONE__: boolean;

const NO_SOUND = __ORG_STANDALONE__ ? 'This device will not let this app make a sound.' : 'This device will not let the Hub make a sound.';

function Stepper({ label, value, min, max, step = 1, big, onChange }: { label: string; value: number; min: number; max: number; step?: number; big?: number; onChange: (n: number) => void }) {
  return (
    <div className="dir-reader-tool-row" role="group" aria-label={label}>
      {big && <button type="button" onClick={() => onChange(value - big)} disabled={value <= min} aria-label={`${label}: ${big} less`}>−{big}</button>}
      <button type="button" onClick={() => onChange(value - step)} disabled={value <= min} aria-label={`${label}: less`}><Minus size={20} aria-hidden /></button>
      {/* Read out: it changes only on a press, and the buttons beside it say "more" and "less", not the number. */}
      <output className="dir-reader-tool-big" aria-live="polite">{value}</output>
      <button type="button" onClick={() => onChange(value + step)} disabled={value >= max} aria-label={`${label}: more`}><Plus size={20} aria-hidden /></button>
      {big && <button type="button" onClick={() => onChange(value + big)} disabled={value >= max} aria-label={`${label}: ${big} more`}>+{big}</button>}
    </div>
  );
}

type MetroKept = { bpm: number; beats: number; sub: number; sound: string; vol: number; accent: boolean };
const keptMetro = (): MetroKept => {
  const k = keptNumber(METRO_KEY) as Partial<MetroKept> | null;
  return { bpm: clampBpm(k?.bpm), beats: clampBeats(k?.beats), sub: clampSub(k?.sub), sound: soundOf(k?.sound).id, vol: clampVol(k?.vol), accent: k?.accent !== false };
};

function Metronome({ shown, onRunning, onBpm, cue }: { shown: boolean; onRunning: (on: boolean) => void; onBpm: (n: number) => void; cue: Cue | null }) {
  const [m, setM] = useState<MetroKept>(keptMetro);
  const { bpm, beats, sub, sound, vol, accent } = m;
  const [on, setOn] = useState(false);
  const [beat, setBeat] = useState(0);
  const [note, setNote] = useState('');
  const audio = useRef<Ctx | null>(null);
  const taps = useRef<number[]>([]);
  // Where the count is: the audio-clock time of the next click and which step (a beat is `sub` steps) it is. Kept across a change
  // of tempo, so the new tempo carries on from the next step (no second click beside one already on its way, no jump back to beat one).
  const count = useRef({ next: 0, n: 0 });
  /** The clicks already on the audio clock, so Stop is silent at once. */
  const due = useRef<OscillatorNode[]>([]);
  const set = (p: Partial<MetroKept>) => { const v: MetroKept = { ...m, ...p }; v.bpm = clampBpm(v.bpm); onBpm(v.bpm); v.beats = clampBeats(v.beats); v.sub = clampSub(v.sub); v.vol = clampVol(v.vol); v.sound = soundOf(v.sound).id; setM(v); keepNumber(METRO_KEY, v); };
  const hush = () => { for (const o of due.current) { try { o.stop(); } catch { /* over already */ } } due.current = []; };
  const run = (go: boolean) => {
    if (go) {
      audio.current ??= newAudio();
      if (!audio.current) { setNote(NO_SOUND); return; }
      session('playback');
      void audio.current.resume().catch(() => {});
      count.current = { next: audio.current.currentTime + 0.08, n: 0 };
    } else hush();
    setNote('');
    setOn(go);
    onRunning(go);
  };
  // The foot's switch (a cue from the reader): start or stop, as asked.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (cue?.what === 'metro') run(cue.go); }, [cue?.n]);
  useEffect(() => {
    const ctx = audio.current;
    if (!on || !ctx) return;
    const dots: number[] = [];
    const more = () => {
      const c = count.current;
      while (c.next < ctx.currentTime + AHEAD_S) {
        const k = Math.floor(c.n / sub) % beats, inBeat = c.n % sub, at = Math.max(c.next, ctx.currentTime);
        const o = click(ctx, at, inBeat ? 0 : k === 0 && accent ? 2 : 1, sound, vol);
        due.current.push(o);
        o.onended = () => { due.current = due.current.filter(x => x !== o); };
        if (!inBeat) dots.push(window.setTimeout(() => setBeat(k), Math.max(0, (at - ctx.currentTime) * 1000)));
        c.next = at + 60 / bpm / sub;
        c.n++;
      }
    };
    more();
    const id = window.setInterval(more, EVERY_MS);
    return () => { window.clearInterval(id); for (const d of dots) window.clearTimeout(d); };
  }, [on, bpm, beats, sub, sound, vol, accent]);
  // In the background it stops: a metronome nobody can see must not keep clicking.
  useEffect(() => {
    const hide = () => { if (document.hidden) { hush(); setOn(false); onRunning(false); } };
    document.addEventListener('visibilitychange', hide);
    return () => { document.removeEventListener('visibilitychange', hide); void audio.current?.close().catch(() => {}); };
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
      <Stepper label="Beats a minute" value={bpm} min={BPM_MIN} max={BPM_MAX} big={10} onChange={n => set({ bpm: n })} />
      <input type="range" className="dir-reader-slider" min={BPM_MIN} max={BPM_MAX} value={bpm} aria-label="Beats a minute, slider" onChange={e => set({ bpm: Number(e.target.value) })} />
      <div className="dir-reader-tool-row" aria-hidden>
        {Array.from({ length: beats }, (_, k) => <span key={k} className="dir-reader-beat" data-first={(k === 0 && accent) || undefined} data-on={(on && beat === k) || undefined} />)}
      </div>
      <div className="dir-reader-tool-row">
        <button type="button" className="dir-reader-tool-go" onClick={() => run(!on)} aria-pressed={on}>
          {on ? <Pause size={20} aria-hidden /> : <Play size={20} aria-hidden />} {on ? 'Stop' : 'Start'}
        </button>
        <button type="button" className="dir-reader-tool-word" onClick={tap}>Tap tempo</button>
      </div>
      <div className="dir-reader-opts">
        <label>Beats in a bar
          <select value={beats} onChange={e => set({ beats: Number(e.target.value) })}>
            {Array.from({ length: BEATS_MAX }, (_, k) => <option key={k + 1} value={k + 1}>{k + 1}</option>)}
          </select>
        </label>
        <label>Clicks a beat
          <select value={sub} onChange={e => set({ sub: Number(e.target.value) })}>
            {SUBS.map(n => <option key={n} value={n}>{n === 1 ? '1 (none)' : n === 2 ? '2 (eighths)' : n === 3 ? '3 (triplets)' : '4 (sixteenths)'}</option>)}
          </select>
        </label>
        <label>Sound
          <select value={sound} onChange={e => set({ sound: e.target.value })}>
            {SOUNDS.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
        </label>
        <label>Volume
          <input type="range" min={1} max={VOL_MAX} value={vol} onChange={e => set({ vol: Number(e.target.value) })} />
        </label>
        <label className="dir-reader-opts-check"><input type="checkbox" className="tick" checked={accent} onChange={e => set({ accent: e.target.checked })} /> Accent the first beat</label>
      </div>
      {note && <p role="alert">{note}</p>}
      {on && <p>It keeps going with this box closed. Tools, then Metronome, to stop it.</p>}
    </div>
  );
}

/** How often the tuner listens, and how long a note stays up after the sound stops. */
const LISTEN_MS = 90;
const HOLD_MS = 1500;
const IN_TUNE = 5;
type Mic = { ctx: Ctx; stream: MediaStream; node: AnalyserNode };
const MIC_WORDS = 'The tuner listens through this device\'s microphone while this box is open. The sound stays on this device: it is not recorded, kept or sent.';
const MIC_REFUSED = __ORG_STANDALONE__
  ? 'The microphone is off for this app. Allow it in this device\'s settings for this site, then tap Listen again. The A below still sounds.'
  : 'The microphone is off for the Hub. Allow it in this device\'s settings for this site, then tap Listen again. The A below still sounds.';
const MIC_NONE = __ORG_STANDALONE__ ? 'This device gives this app no microphone. The A below still sounds.' : 'This device gives the Hub no microphone. The A below still sounds.';

function Tuner({ cue }: { cue: Cue | null }) {
  const [a4, setA4] = useState(() => clampA4(keptNumber(A4_KEY)));
  const [state, setState] = useState<'off' | 'asking' | 'on' | 'refused' | 'none'>('off');
  const [heard, setHeard] = useState<{ hz: number; at: number } | null>(null);
  const [tone, setTone] = useState(false);
  const [kept] = useState(() => keptNumber(TUNER_KEY) as { shift?: unknown; ref?: unknown } | null);
  const [shift, setShift] = useState(() => clampTranspose(kept?.shift));
  const [ref, setRef] = useState(() => clampRef(kept?.ref));
  const mic = useRef<Mic | null>(null);
  const out = useRef<{ ctx: Ctx; osc: OscillatorNode } | null>(null);
  const dead = useRef(false);
  const letGo = () => {
    for (const t of mic.current?.stream.getTracks() ?? []) t.stop();
    void mic.current?.ctx.close().catch(() => {});
    if (mic.current) session('playback');
    mic.current = null;
  };
  const hush = () => { try { out.current?.osc.stop(); } catch { /* not started */ } void out.current?.ctx.close().catch(() => {}); out.current = null; };
  // The box closes: the microphone is let go and the A stops.
  // The Hub goes to the background: the same, so no microphone is held by a page nobody is looking at.
  useEffect(() => {
    dead.current = false;
    const hide = () => { if (document.hidden) { letGo(); setState(s => (s === 'on' ? 'off' : s)); setHeard(null); } };
    document.addEventListener('visibilitychange', hide);
    return () => { dead.current = true; document.removeEventListener('visibilitychange', hide); letGo(); hush(); };
  }, []);
  const listen = async () => {
    if (state === 'on') { letGo(); setState('off'); setHeard(null); return; }
    if (!navigator.mediaDevices?.getUserMedia) { setState('none'); return; }
    setState('asking');
    // Made and woken here, inside the tap and before the question: after it, an iPhone may leave it asleep and the tuner would hear nothing.
    const ctx = newAudio('play-and-record');
    void ctx?.resume().catch(() => {});
    try {
      // The device's own clean-up filters bend a held note: off.
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
      if (dead.current || !ctx) { for (const t of stream.getTracks()) t.stop(); void ctx?.close().catch(() => {}); if (!dead.current) setState('none'); return; }
      const node = ctx.createAnalyser();
      node.fftSize = 4096;
      ctx.createMediaStreamSource(stream).connect(node);
      mic.current = { ctx, stream, node };
      setState('on');
    } catch { void ctx?.close().catch(() => {}); session('playback'); if (!dead.current) setState('refused'); }
  };
  useEffect(() => {
    if (state !== 'on') return;
    const buf = new Float32Array(4096);
    const id = window.setInterval(() => {
      const m = mic.current;
      if (!m) return;
      m.node.getFloatTimeDomainData(buf);
      const hz = detectPitch(buf, m.ctx.sampleRate), now = performance.now();
      setHeard(was => (hz ? { hz, at: now } : was && now - was.at > HOLD_MS ? null : was));
    }, LISTEN_MS);
    return () => window.clearInterval(id);
  }, [state]);
  const sound = () => {
    if (tone) { hush(); setTone(false); return; }
    const ctx = newAudio();
    if (!ctx) return;
    void ctx.resume().catch(() => {});
    const osc = ctx.createOscillator(), g = ctx.createGain();
    osc.frequency.value = noteHz(ref, a4);
    g.gain.value = 0.2;
    osc.connect(g).connect(ctx.destination);
    osc.start();
    out.current = { ctx, osc };
    setTone(true);
  };
  // The foot's tuning fork: sound the reference note (a second press stops it).
  // eslint-disable-next-line react-hooks/set-state-in-effect, react-hooks/exhaustive-deps
  useEffect(() => { if (cue?.what === 'tone') sound(); }, [cue?.n]);
  const tune = (n: number) => { const v = clampA4(n); setA4(v); keepNumber(A4_KEY, v); if (out.current) out.current.osc.frequency.value = noteHz(ref, v); };
  const keepTuner = (sh: number, rf: number) => keepNumber(TUNER_KEY, { shift: sh, ref: rf });
  const pickShift = (n: number) => { const v = clampTranspose(n); setShift(v); keepTuner(v, ref); };
  const pickRef = (n: number) => { const v = clampRef(n); setRef(v); keepTuner(shift, v); if (out.current) out.current.osc.frequency.value = noteHz(v, a4); };
  const n = heard ? noteOf(writtenHz(heard.hz, shift), a4) : null;
  const refName = (() => { const r = noteOf(noteHz(ref, a4), a4); return `${r.name}${r.octave}`; })();
  const ok = !!n && Math.abs(n.cents) <= IN_TUNE;
  return (
    <div className="dir-reader-tool dir-reader-tuner">
      {/* Not a live region: it changes many times a second while someone plays. The line read out is the note's name and "in tune", which change far less often. */}
      <span className="dir-reader-sr" aria-live="polite">{n ? `${n.name}${ok ? ', in tune' : ''}` : ''}</span>
      <div className="dir-reader-tool-row">
        <span className="dir-reader-tool-big">{n ? <>{n.name}<small>{n.octave}</small></> : '–'}</span>
      </div>
      <div className="dir-reader-meter" data-ok={ok || undefined} aria-hidden>
        {n && <i style={{ left: `${50 + Math.max(-50, Math.min(50, n.cents))}%` }} />}
      </div>
      <p className="dir-reader-tool-said">{!n ? (state === 'on' ? 'Play a note.' : ' ') : ok ? 'In tune' : `${Math.abs(n.cents)} cents ${n.cents < 0 ? 'flat' : 'sharp'}`}</p>
      <div className="dir-reader-tool-row">
        <button type="button" className="dir-reader-tool-go" onClick={() => { void listen(); }} aria-pressed={state === 'on'} disabled={state === 'asking'}>{state === 'on' ? 'Stop listening' : 'Listen'}</button>
      </div>
      <p>{state === 'refused' ? MIC_REFUSED : state === 'none' ? MIC_NONE : MIC_WORDS}</p>
      <Stepper label="A, in hertz" value={a4} min={A4_MIN} max={A4_MAX} onChange={tune} />
      <div className="dir-reader-tool-row">
        <button type="button" className="dir-reader-tool-word" onClick={sound} aria-pressed={tone}>{tone ? `Stop ${refName}` : `Sound ${refName}`}</button>
      </div>
      <div className="dir-reader-opts">
        <label>Reference note
          <select value={ref} onChange={e => pickRef(Number(e.target.value))}>
            {Array.from({ length: REF_MAX - REF_MIN + 1 }, (_, k) => { const m = REF_MIN + k, r = noteOf(noteHz(m, 440), 440); return <option key={m} value={m}>{r.name}{r.octave}</option>; })}
          </select>
        </label>
        <label>Instrument
          <select value={shift} onChange={e => pickShift(Number(e.target.value))}>
            {Array.from({ length: TRANSPOSE_MAX - TRANSPOSE_MIN + 1 }, (_, k) => { const t = TRANSPOSE_MIN + k; return <option key={t} value={t}>{t === 0 ? 'Concert pitch (C)' : t === 2 ? 'B♭ (+2)' : t === 9 ? 'E♭ alto sax (+9)' : t === 7 ? 'F horn (+7)' : t > 0 ? `+${t} semitones` : `${t} semitones`}</option>; })}
          </select>
        </label>
      </div>
    </div>
  );
}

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

export default function ReaderTools({ tool, auto, erased, onBring, concert, turns, audio, onRunning, onBpm, cue, onClose }: {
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
  /** The metronome started or stopped. */
  onRunning: (on: boolean) => void;
  /** The metronome's tempo changed (the foot shows it). */
  onBpm: (n: number) => void;
  cue: Cue | null;
  onClose: () => void;
}) {
  // A box that opens takes the focus (the button that opened it has just gone); the reader gives it back to Tools on close.
  const shut = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (tool) shut.current?.focus({ preventScroll: true }); }, [tool]);
  return (
    <div className="dir-part-reader-changes-at" hidden={!tool || concert} data-tool={tool ?? undefined}>
      <div className="dir-part-reader-changes" role="region" aria-label={tool ? TOOL_NAME[tool] : undefined}>
        {/* Concert mode: nothing of the box is there, only the shared turns going on (ReaderTurns keeps its place, so it is not started afresh). */}
        {!concert && <div className="dir-reader-tool-head">
          <b>{tool ? TOOL_NAME[tool] : ''}</b>
          <button ref={shut} type="button" onClick={onClose} aria-label={`Close ${tool ? TOOL_NAME[tool] : 'tools'}`} title="Close"><X size={20} aria-hidden /></button>
        </div>}
        {!concert && <Metronome shown={tool === 'metro'} onRunning={onRunning} onBpm={onBpm} cue={cue} />}
        {tool === 'tuner' && <Tuner cue={cue} />}
        {tool === 'auto' && <Auto auto={auto} />}
        {!concert && tool === 'erased' && <ReaderErased list={erased} onBring={onBring} />}
        {turns && <ReaderTurns shown={tool === 'turns'} w={turns} />}
        {!concert && audio && <ReaderAudio key={audio.fileId} shown={tool === 'audio'} w={audio} />}
      </div>
    </div>
  );
}
