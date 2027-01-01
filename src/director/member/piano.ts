/**
 * The reader's piano keyboard (#reader-piano): where the keys are, which
 * note each finger holds, and the sounds. Runs nothing at import. Every sound
 * is made in code on the context it is handed, so it renders offline too, but
 * the grand piano once its recording has come (`loadGrand`).
 * Pinned by piano.selfcheck.ts.
 */
import { clampA4, noteHz } from './practice';

/* ── Keys ────────────────────────────────────────────────────────────── */

const STEPS = [0, 2, 4, 5, 7, 9, 11];
/** The i-th white key counted up from C of `octave` (C4 is MIDI 60). */
export const whiteMidi = (octave: number, i: number) => 12 * (octave + 1) + 12 * Math.floor(i / 7) + STEPS[i % 7];
/** A black key's size against the keyboard's height, and against a white key's width. */
export const BLACK_H = 0.62;
export const BLACK_W = 0.62;
export type Key = { midi: number; black: boolean; /** Left edge and width, as shares of the keyboard's width. */ x: number; w: number };
export function keysOf(octave: number, whites: number): Key[] {
  const w = 1 / whites, keys: Key[] = [];
  for (let i = 0; i < whites; i++) {
    const midi = whiteMidi(octave, i);
    keys.push({ midi, black: false, x: i * w, w });
    // C, D, F, G and A have a black key after them; the last white shown has none.
    if (i < whites - 1 && whiteMidi(octave, i + 1) - midi === 2) keys.push({ midi: midi + 1, black: true, x: (i + 1 - BLACK_W / 2) * w, w: BLACK_W * w });
  }
  return keys;
}
/** The key under a point given as shares of the keyboard's width and height; null off the keyboard. */
export function keyAt(keys: readonly Key[], fx: number, fy: number): number | null {
  if (!(fx >= 0 && fx < 1 && fy >= 0 && fy <= 1)) return null;
  const over = (k: Key) => fx >= k.x && fx < k.x + k.w;
  return ((fy < BLACK_H ? keys.find(k => k.black && over(k)) : undefined) ?? keys.find(k => !k.black && over(k)))?.midi ?? null;
}

/** Key sizes, as the width in points a white key aims for. */
export const KEY_WIDTHS = [36, 42, 48, 54, 62, 72, 86] as const;
/** As many white keys as fit at about `keyW` each, and never fewer than an octave from C to C. */
export const whitesFor = (width: number, keyW: number) => Math.max(8, Math.min(29, Math.round(width / keyW)));
export const OCT_MIN = 1;
/** The highest note a key may be: G8, so 19 keys stop at the sixth octave as Newzik's do. */
const TOP_MIDI = 115;
export function octMax(whites: number): number {
  let o = 7;
  while (o > OCT_MIN && whiteMidi(o, whites - 1) > TOP_MIDI) o--;
  return o;
}
const NAMES = ['C', 'C sharp', 'D', 'E flat', 'E', 'F', 'F sharp', 'G', 'A flat', 'A', 'B flat', 'B'];
/** A key's name for VoiceOver. */
export const keyName = (midi: number) => `${NAMES[midi % 12]} ${Math.floor(midi / 12) - 1}`;

/* ── Fingers ─────────────────────────────────────────────────────────── */

/**
 * Which finger is on which key, and which notes are sounding. Several fingers
 * at once and sliding from key to key; two fingers on one key are one note;
 * the lock holds notes after the finger lifts, like a sustain pedal.
 */
export function hands(on: (midi: number) => void, off: (midi: number) => void) {
  const held = new Map<number | string, number>();
  const ringing = new Set<number>();
  let locked = false;
  const fingered = (midi: number) => [...held.values()].includes(midi);
  const end = (midi: number) => { if (!locked && !fingered(midi) && ringing.delete(midi)) off(midi); };
  /** The finger is now on `midi`, or on nothing (null): lifted, or slid off the keys. */
  const put = (finger: number | string, midi: number | null) => {
    const was = held.get(finger) ?? null;
    if (was === midi) return;
    held.delete(finger);
    if (was !== null) end(was);
    if (midi === null) return;
    const second = fingered(midi);
    held.set(finger, midi);
    if (second) return;
    ringing.add(midi);
    on(midi); // a note still ringing under the lock is struck again
  };
  return {
    put,
    lock(to: boolean) { locked = to; if (!to) for (const m of [...ringing]) end(m); },
    stopAll() { held.clear(); for (const m of [...ringing]) { ringing.delete(m); off(m); } },
    sounding: () => [...ringing],
  };
}

/* ── Sounds ──────────────────────────────────────────────────────────── */

/** Only the sounds there really are. */
export const INSTRUMENTS = [
  { id: 'grand', name: 'Grand Piano', family: 'Piano' },
  { id: 'honky', name: 'Honky-tonk Piano', family: 'Piano' },
  { id: 'epiano', name: 'Electric Piano', family: 'Piano' },
  { id: 'organ', name: 'Organ', family: 'Organ' },
  { id: 'strings', name: 'Strings', family: 'Strings' },
  { id: 'reed', name: 'Reed', family: 'Reed' },
] as const;
export type InstrumentId = (typeof INSTRUMENTS)[number]['id'];
export const FAMILIES: string[] = [...new Set(INSTRUMENTS.map(x => x.family))];
export const instrumentOf = (id: unknown) => INSTRUMENTS.find(x => x.id === id) ?? INSTRUMENTS[0];
export const TOUCH_MAX = 10;

/** What the keyboard remembers on this device. The tuning A is not here: it is the tuner's own. */
export type PianoKept = { oct: number; keyW: number; touch: number; sound: InstrumentId; y: number };
const whole = (n: unknown, lo: number, hi: number, or: number) => (typeof n === 'number' && Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n))) : or);
export function readPiano(raw: unknown): PianoKept {
  const k = (raw ?? {}) as Partial<Record<keyof PianoKept, unknown>>;
  return {
    oct: whole(k.oct, OCT_MIN, 7, 4),
    keyW: (KEY_WIDTHS as readonly unknown[]).includes(k.keyW) ? k.keyW as number : 54,
    touch: whole(k.touch, 1, TOUCH_MAX, 7),
    sound: instrumentOf(k.sound).id,
    y: whole(k.y, 0, 5000, 0),
  };
}

/**
 * Recorded notes go HERE: an instrument with notes in this plays them, each key
 * from the nearest one at a changed speed, in place of the sound made below.
 * `midi` is the pitch the recording really has, a fraction where it is off its
 * note, at A 440.
 */
export const RECORDED: Partial<Record<InstrumentId, { midi: number; buffer: AudioBuffer }[]>> = {};

/**
 * The recorded grand (#reader-piano-grand): Salamander, by Alexander Holm, CC
 * BY 3.0 (public/piano/CREDIT.txt). Each note's file, its MIDI note, how many
 * cents the recording is off it (a piano's stretched tuning) and the decibels
 * it is turned up by, each set so that the note sounds 2 dB under the made
 * grand's first half second. The recording is quiet, most of all at the top.
 */
export const GRAND: readonly (readonly [file: string, midi: number, cents: number, db: number])[] = [
  ['A0', 21, -24, 15.3], ['C1', 24, -23, 15.8], ['Ds1', 27, -17, 15.5], ['Fs1', 30, -11, 14.4], ['A1', 33, -7, 16.8],
  ['C2', 36, -11, 17.8], ['Ds2', 39, -11, 16], ['Fs2', 42, -5, 15.2], ['A2', 45, -6, 17.2], ['C3', 48, -4, 17.6],
  ['Ds3', 51, -2, 16], ['Fs3', 54, -5, 21.5], ['A3', 57, 1, 24.4], ['C4', 60, 0, 16.5], ['Ds4', 63, 2, 19.5],
  ['Fs4', 66, -3, 17.9], ['A4', 69, 0, 21.1], ['C5', 72, 5, 25.1], ['Ds5', 75, 3, 22.1], ['Fs5', 78, 5, 20.1],
  ['A5', 81, 8, 22.5], ['C6', 84, 9, 27.6], ['Ds6', 87, 9, 21.7], ['Fs6', 90, 14, 25], ['A6', 93, 15, 29.9],
  ['C7', 96, 24, 29.7], ['Ds7', 99, 19, 36.4], ['Fs7', 102, 24, 34.8], ['A7', 105, 41, 36.4], ['C8', 108, 89, 33.2],
];
/** What is kept of each note in memory: one channel, this many samples a second, and no more than ten seconds. */
const RATE = 32000, KEPT_SECONDS = 10, FADE_SECONDS = 0.5;
/** Where the files stay for a hall with no signal. A new set of files takes a new name. */
const GRAND_CACHE = 'piano-grand-v1';

/** One recorded note made ready: the silence before it cut off, its loudness set, its end faded. */
export function ready(channels: readonly Float32Array[], rate: number, db: number): Float32Array {
  const n = channels[0].length, loud = 10 ** (db / 20) / channels.length;
  const mono = new Float32Array(n);
  let peak = 0;
  for (const c of channels) for (let i = 0; i < n; i++) mono[i] += c[i] * loud;
  for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(mono[i]));
  let from = 0;
  while (from < n && Math.abs(mono[from]) < peak * 0.02) from++;
  from = Math.max(0, from - Math.round(rate * 0.002));
  const out = mono.slice(from, from + rate * KEPT_SECONDS);
  const fade = Math.min(out.length, Math.round(rate * FADE_SECONDS));
  for (let i = 0; i < fade; i++) out[out.length - 1 - i] *= i / fade;
  return out;
}

let opening = 0;
/**
 * Fill RECORDED.grand, from the device if it has the files and from the site if
 * not. Any file that does not come leaves the sound made here, and the next
 * opening asks for what is missing. One that will not decode is thrown out.
 */
export async function loadGrand(base: string): Promise<void> {
  const mine = ++opening;
  try {
    const kept = typeof caches === 'undefined' ? null : await caches.open(GRAND_CACHE).catch(() => null);
    const got = await Promise.all(GRAND.map(async ([file]) => {
      const url = `${base}piano/${file}.mp3`;
      const hit = await kept?.match(url);
      const res = hit ?? await fetch(url);
      // A sign-in page in a hall's wifi answers 200 too.
      if (!res.ok || !res.headers.get('content-type')?.startsWith('audio/')) throw new Error(`${res.status} ${url}`);
      // Kept as each one comes: a piano shut, or a signal lost, part way keeps what it has.
      if (!hit) await kept?.put(url, res.clone()).catch(() => {});
      return { url, bytes: await res.arrayBuffer() };
    }));
    // One at a time: thirty notes decoded at once are a great deal of memory on a phone.
    const decoder = new OfflineAudioContext(1, 1, RATE), notes: NonNullable<(typeof RECORDED)['grand']> = [];
    for (const [i, [, midi, cents, db]] of GRAND.entries()) {
      if (mine !== opening) return;
      const { url, bytes } = got[i];
      const sound = await decoder.decodeAudioData(bytes).catch(async e => { await kept?.delete(url); throw e; });
      const data = ready(Array.from({ length: sound.numberOfChannels }, (_, c) => sound.getChannelData(c)), sound.sampleRate, db);
      const buffer = decoder.createBuffer(1, data.length, sound.sampleRate);
      buffer.getChannelData(0).set(data);
      notes.push({ midi: midi + cents / 100, buffer });
    }
    if (mine === opening) RECORDED.grand = notes;
  } catch (e) {
    console.warn('The recorded piano did not load', e);
  }
}
/** The piano is shut: its notes leave memory (the files stay on the device), and a load on the way is dropped. */
export function dropGrand(): void {
  opening++;
  delete RECORDED.grand;
}

/** Release is the time constant of the fall after the key lets go: the piano's is about 20 dB in 0.2 s, as measured in Newzik. */
const SHAPE: Record<InstrumentId, { attack: number; release: number; level: number }> = {
  grand: { attack: 0.004, release: 0.065, level: 0.5 },
  honky: { attack: 0.004, release: 0.065, level: 0.36 },
  epiano: { attack: 0.004, release: 0.09, level: 0.5 },
  organ: { attack: 0.015, release: 0.04, level: 0.28 },
  strings: { attack: 0.14, release: 0.12, level: 0.24 },
  reed: { attack: 0.035, release: 0.05, level: 0.32 },
};
/** Loudness of each harmonic, the first first. */
const HARMONICS = {
  organ: [1, 0.8, 0.5, 0.45, 0, 0.3, 0, 0.25],
  strings: Array.from({ length: 16 }, (_, k) => 1 / (k + 1)),
  reed: [1, 0.06, 0.55, 0.05, 0.32, 0.04, 0.18, 0.03, 0.1, 0, 0.06],
};
/** Stiffness of a piano string: each partial sits a little sharp of a true harmonic. */
const STIFF = 0.0004;

/** The one output every voice goes through: a compressor, so a chord of ten keys does not crack. */
export function output(ctx: BaseAudioContext): AudioNode {
  const c = ctx.createDynamicsCompressor();
  c.threshold.value = -16;
  c.knee.value = 12;
  c.ratio.value = 8;
  c.attack.value = 0.003;
  c.release.value = 0.25;
  const g = ctx.createGain();
  g.gain.value = 0.55;
  // The compressor adds make-up gain of its own: trimmed after it, so ten keys struck hard stay under full scale.
  const trim = ctx.createGain();
  trim.gain.value = 0.85;
  g.connect(c).connect(trim).connect(ctx.destination);
  return g;
}

let noise: WeakMap<BaseAudioContext, AudioBuffer> | undefined;
/** 30 ms of noise, the same every time, for the hammer. */
function thump(ctx: BaseAudioContext): AudioBuffer {
  noise ??= new WeakMap();
  let b = noise.get(ctx);
  if (!b) {
    b = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 0.03), ctx.sampleRate);
    const d = b.getChannelData(0);
    let seed = 1;
    for (let i = 0; i < d.length; i++) { seed = (seed * 48271) % 2147483647; d[i] = (seed / 1073741823.5 - 1) * (1 - i / d.length); }
    noise.set(ctx, b);
  }
  return b;
}

export type Voice = {
  /** Let the note go at `at` (now, if not given): it falls away and frees itself. */
  stop: (at?: number, release?: number) => void;
};

/** Start one note. `a4` is the tuning, `touch` 1 to TOUCH_MAX how hard the key is struck. */
export function voice(ctx: BaseAudioContext, out: AudioNode, id: InstrumentId, midi: number, a4: number, touch: number, at = ctx.currentTime): Voice {
  const hz = noteHz(midi, clampA4(a4)), shape = SHAPE[id], hard = touch / TOUCH_MAX;
  const env = ctx.createGain();
  env.gain.setValueAtTime(0, at);
  env.gain.linearRampToValueAtTime(shape.level * hard ** 1.3, at + shape.attack);
  env.connect(out);
  const sources: AudioScheduledSourceNode[] = [];
  const play = (s: AudioScheduledSourceNode) => { s.start(at); sources.push(s); };
  const gainTo = (to: AudioNode, value: number) => { const g = ctx.createGain(); g.gain.value = value; g.connect(to); return g; };
  const sine = (f: number, to: AudioNode, wave?: PeriodicWave, detune = 0) => {
    const o = ctx.createOscillator();
    if (wave) o.setPeriodicWave(wave);
    o.frequency.value = f;
    o.detune.value = detune;
    o.connect(to);
    play(o);
    return o;
  };
  const lowpass = (cut: number) => { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = Math.min(cut, ctx.sampleRate * 0.45); f.Q.value = 0.5; f.connect(env); return f; };
  // How long the note rings on by itself: longer low down, shorter high up.
  const ring = 2.6 * 2 ** ((60 - midi) / 30);

  const recorded = RECORDED[id];
  if (recorded?.length) {
    const near = recorded.reduce((a, b) => (Math.abs(b.midi - midi) < Math.abs(a.midi - midi) ? b : a));
    const s = ctx.createBufferSource();
    s.buffer = near.buffer;
    s.playbackRate.value = hz / noteHz(near.midi);
    s.connect(env);
    play(s);
  } else if (id === 'grand' || id === 'honky') {
    for (let n = 1; n <= 10; n++) {
      const f = hz * n * Math.sqrt((1 + STIFF * n * n) / (1 + STIFF));
      if (f > Math.min(11000, ctx.sampleRate * 0.45)) break;
      const g = ctx.createGain();
      // Upper partials come out more when the key is struck harder, and die first.
      const loud = (n === 1 ? 1 : (0.3 + 0.7 * hard) * 0.9) / n ** 1.45;
      g.gain.setValueAtTime(loud, at);
      g.gain.setTargetAtTime(loud * 0.35, at + shape.attack, 0.12 / Math.sqrt(n)); // the quick first fall
      g.gain.setTargetAtTime(0, at + 0.25, ring / (1 + 0.45 * (n - 1))); // then the long one
      g.connect(env);
      // The low partials have a second string beside the first; honky-tonk's two are well apart, one each side of the note.
      sine(f, g, undefined, id === 'honky' && n <= 3 ? -8 : 0);
      if (n <= 3) sine(f, g, undefined, id === 'honky' ? 8 : 1.4);
    }
    // The hammer: a soft knock, duller for a soft touch.
    const knock = ctx.createBufferSource();
    knock.buffer = thump(ctx);
    const soft = ctx.createBiquadFilter();
    soft.type = 'lowpass';
    soft.frequency.value = Math.min(6000, hz * 2 + 400 + 1800 * hard);
    knock.connect(soft).connect(gainTo(env, 0.25));
    play(knock);
  } else if (id === 'epiano') {
    // A tine: one wave bent by another of the same pitch, bright at the strike and mellow after.
    const body = ctx.createGain();
    body.gain.setValueAtTime(1, at);
    body.gain.setTargetAtTime(0, at + 0.05, ring * 0.9);
    body.connect(env);
    const carrier = sine(hz, body);
    const depth = ctx.createGain();
    depth.gain.setValueAtTime(hz * (0.4 + 1.6 * hard), at);
    depth.gain.setTargetAtTime(hz * 0.15, at, 0.25);
    depth.connect(carrier.frequency);
    sine(hz, depth);
    const ping = ctx.createGain();
    ping.gain.setValueAtTime(0.12 * hard, at);
    ping.gain.setTargetAtTime(0, at, 0.06);
    ping.connect(env);
    if (hz * 7 < ctx.sampleRate * 0.45) sine(hz * 7, ping);
  } else {
    const h = HARMONICS[id];
    const imag = new Float32Array(h.length + 1);
    imag.set(h, 1);
    const wave = ctx.createPeriodicWave(new Float32Array(h.length + 1), imag);
    if (id === 'strings') {
      const to = lowpass(hz * 5 + 900);
      for (const cents of [-7, 0, 7]) sine(hz, to, wave, cents);
    } else if (id === 'reed') sine(hz, lowpass(hz * 7 + 600), wave);
    else sine(hz, env, wave);
  }

  let done = false;
  return {
    stop(when = ctx.currentTime, release = shape.release) {
      if (done) return;
      done = true;
      const t = Math.max(when, at + shape.attack);
      env.gain.setTargetAtTime(0, t, release);
      for (const s of sources) s.stop(t + release * 9);
      sources[0].onended = () => env.disconnect();
    },
  };
}
