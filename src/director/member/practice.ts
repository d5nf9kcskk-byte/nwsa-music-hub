/**
 * The reader's practice tools (#reader-longtail, docs/reader-longtail.md):
 * the numbers behind the metronome, the tuner and automatic page turns.
 * Pure: imports nothing and runs nothing at import. Pinned by
 * practice.selfcheck.ts.
 */

export const BPM_MIN = 5;
export const BPM_MAX = 360;
export const BEATS_MAX = 16;
/** Automatic turns: seconds a page. */
export const PACE_MIN = 5;
export const PACE_MAX = 600;
export const A4_MIN = 300;
export const A4_MAX = 600;
/** Standard pitches offered as buttons; any whole number in the limits can be typed. */
export const A4_PRESETS = [415, 432, 440, 442] as const;
/** The one saved A, for everything in the reader that sounds or names a note. */
export const A4_KEY = 'hub.partReader.a4';
/** Metronome: clicks to a beat (1 none, 2 eighths, 3 triplets, 4 sixteenths) and the volume, 1 to 10. */
export const SUBS = [1, 2, 3, 4] as const;
export const VOL_MAX = 10;
/** The sounds a click can have: a pitch for the first beat of the bar, one for the rest, and the wave. */
export const SOUNDS = [
  { id: 'click', name: 'Click', hi: 1568, lo: 1047, wave: 'sine' },
  { id: 'wood', name: 'Wood block, high', hi: 1200, lo: 800, wave: 'triangle' },
  { id: 'woodlow', name: 'Wood block, low', hi: 800, lo: 540, wave: 'triangle' },
  { id: 'beep', name: 'Beep', hi: 1760, lo: 880, wave: 'square' },
  { id: 'low', name: 'Low tick', hi: 600, lo: 400, wave: 'triangle' },
  { id: 'claves', name: 'Claves', hi: 2600, lo: 2200, wave: 'sine' },
  // Two squares a little apart ring like a bell; `noise` is a hiss above the pitch.
  { id: 'cowbell', name: 'Cowbell', hi: 800, lo: 540, wave: 'square', also: 1.48 },
  { id: 'hat', name: 'Hi-hat', hi: 8000, lo: 6000, wave: 'noise' },
] as const;
export type SoundId = (typeof SOUNDS)[number]['id'];
/** How the beat is given: heard, seen (the green frame round the screen), or both. */
export const SEES = [{ id: 'audible', name: 'Audible' }, { id: 'visible', name: 'Visible' }, { id: 'both', name: 'Both' }] as const;
export type See = (typeof SEES)[number]['id'];
/** Count-in: whole bars of clicks before the music, 0 (off) to this. */
export const COUNT_IN_MAX = 4;
/** The tuner: how near counts as in tune (cents either way), and the pitch pipe's waves. */
export const ACCURACIES = [{ id: 2, name: '2 cents' }, { id: 5, name: '5 cents' }, { id: 10, name: '10 cents' }] as const;
export const TONES = [{ id: 'sine', name: 'Sine' }, { id: 'sawtooth', name: 'Sawtooth' }, { id: 'square', name: 'Square' }, { id: 'triangle', name: 'Triangle' }] as const;
/** The tuner's instrument: a transposing instrument sounds this many semitones below what it reads (B♭ clarinet 2). */
export const TRANSPOSE_MIN = -12;
export const TRANSPOSE_MAX = 12;
/** The reference tone's note, as a MIDI number: C2 to B6 (whole octaves 2 to 6), A4 (69) to start. */
export const REF_MIN = 36;
export const REF_MAX = 95;

const held = (n: unknown, lo: number, hi: number, or: number) => (typeof n === 'number' && Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n))) : or);
export const clampBpm = (n: unknown) => held(n, BPM_MIN, BPM_MAX, 60);
export const clampBeats = (n: unknown) => held(n, 1, BEATS_MAX, 4);
export const clampPace = (n: unknown) => held(n, PACE_MIN, PACE_MAX, 60);
export const clampA4 = (n: unknown) => held(n, A4_MIN, A4_MAX, 440);
export const clampSub = (n: unknown) => (SUBS as readonly number[]).includes(n as number) ? (n as number) : 1;
export const clampVol = (n: unknown) => held(n, 1, VOL_MAX, 7);
export const clampTranspose = (n: unknown) => held(n, TRANSPOSE_MIN, TRANSPOSE_MAX, 0);
export const clampRef = (n: unknown) => held(n, REF_MIN, REF_MAX, 69);
export const soundOf = (id: unknown) => SOUNDS.find(x => x.id === id) ?? SOUNDS[0];
export const seeOf = (id: unknown): See => SEES.find(x => x.id === id)?.id ?? 'audible';
export const clampAccuracy = (n: unknown) => ACCURACIES.find(x => x.id === n)?.id ?? 5;
export const toneOf = (id: unknown) => TONES.find(x => x.id === id)?.id ?? 'sine';
export const clampCountBars = (n: unknown) => held(n, 1, COUNT_IN_MAX, 1);
/** The A kept on this device. Call it when it is needed: nothing is read at import. */
export const keptA4 = (): number => { try { return clampA4(JSON.parse(localStorage.getItem(A4_KEY) ?? 'null')); } catch { return 440; } };
/**
 * Where the metronome's count is, on the audio clock: when the next click is
 * due, when the last one was put down, the beat, the part of the beat, and how
 * many parts the beat in hand has.
 */
export type Count = { next: number; last: number; beat: number; part: number; sub: number };
export const firstCount = (at: number): Count => ({ next: at, last: Infinity, beat: 0, part: 0, sub: 1 });
/** A faster tempo does not wait out the old one's beat. It is measured from the last click, so a change of anything else moves nothing. */
export const retime = (c: Count, bpm: number) => { c.next = Math.min(c.next, c.last + 60 / bpm / c.sub); };
/** The click that is due, and the count moved on past it. New clicks-a-beat wait for the next beat, so the beat never shifts. */
export function takeClick(c: Count, bpm: number, sub: number, now: number): { at: number; beat: number; part: number } {
  if (!c.part) c.sub = sub;
  const due = { at: Math.max(c.next, now), beat: c.beat, part: c.part };
  c.last = due.at;
  c.next = due.at + 60 / bpm / c.sub;
  c.part = (c.part + 1) % c.sub;
  if (!c.part) c.beat++;
  return due;
}
/** How long the green frame shows on a beat, ms: 140, or half a beat where that is shorter. */
export const flashMs = (bpm: number) => Math.min(140, 30000 / bpm);
/**
 * What a recording's Play asks of the metronome (#reader-count-in), which puts itself here while it is mounted. `warm` and a
 * `begin` that has not waited are called in the tap, or an iPhone keeps the clicks silent.
 */
export interface Beat {
  /** The sound must be fetched first, or starts by itself later: the clicks are made ready now. */
  warm(): void;
  /** true: it counts, and calls `then` on the beat the music starts, or `off` if that was called off. false: no count is wanted, so play now. */
  begin(then: () => void, off: () => void): boolean;
  /** The recording sounds, or no longer: told as often as anyone likes. `again`: it is back at its start, and so is the bar. */
  music(playing: boolean, again?: boolean): void;
  /** The count, or what was made ready for one, is no longer wanted. */
  end(): void;
}
export const beat: { now: Beat | null } = { now: null };
/**
 * A number being typed: `value` is it, once inside the limits (else null),
 * and `done` says no further digit could keep it inside them, so it can be
 * taken at once.
 */
export function typedNumber(text: string, lo: number, hi: number): { value: number | null; done: boolean } {
  const n = /^\d+$/.test(text) ? Number(text) : NaN;
  const value = n >= lo && n <= hi ? n : null;
  return { value, done: value !== null && value * 10 > hi };
}
/** The pitch of a MIDI note against an A of `a4` Hz. */
export const noteHz = (midi: number, a4 = 440) => a4 * 2 ** ((midi - 69) / 12);
/** What a transposing instrument reads for a sounding pitch: the pitch raised by `semis` semitones. */
export const writtenHz = (hz: number, semis: number) => hz * 2 ** (semis / 12);

/** A gap this long between taps starts the count again: the slowest tempo's beat, and a quarter more for a late finger (#tap-slow). */
const TAP_GAP_MS = 1.25 * (60000 / BPM_MIN);
/** Taps this close are one finger touching twice. Not higher: at 360 (167 ms a beat) a rough finger lands 95 ms apart. */
const BOUNCE_MS = 60;
/** Gaps up to this are averaged however unlike they are: a finger is rough at speed. */
const ROUGH_MS = 2000;
/** Past that, one gap this many times another is a stop or a new tempo. */
const SAME = 1.4;
/**
 * Tap tempo: the tempo of the last run of taps (times in ms, oldest first),
 * from up to six gaps. null until there are two taps in one run. Where a gap
 * over 2 s and the one before it are far apart, a new tempo starts: after a
 * longer one the run starts at this tap (so the first tap after a stop changes
 * nothing), after a shorter one the gap just made is its first.
 */
export function tapTempo(all: readonly number[]): number | null {
  const times = all.filter((t, i) => i === 0 || t - all[i - 1] >= BOUNCE_MS);
  let from = 0;
  for (let i = 1; i < times.length; i++) {
    const gap = times[i] - times[i - 1];
    if (gap > TAP_GAP_MS) from = i;
    else if (i - 1 > from) {
      const was = times[i - 1] - times[i - 2], long = Math.max(gap, was);
      if (long > ROUGH_MS && long > SAME * Math.min(gap, was)) from = gap > was ? i : i - 1;
    }
  }
  const run = times.slice(Math.max(from, times.length - 7));
  if (run.length < 2) return null;
  const gap = (run[run.length - 1] - run[0]) / (run.length - 1);
  return gap > 0 ? clampBpm(60000 / gap) : null;
}

/** Quieter than this (RMS of samples in -1..1, -54 dB) is silence: no note is named. The tuner's microphone has its
 *  gain control off, so an iPad hands over very small numbers: a higher gate named nothing at all. Noise is CLEAR's job. */
const QUIET = 0.002;
/** The repeat must be at least this share as strong as the sound itself, or it is noise. */
const CLEAR = 0.5;
/** ...and the first peak this near the strongest one is the note (a later one is an octave below it). */
const NEAR_BEST = 0.9;

/** A Fourier transform in place, `re` and `im` a power of two long. */
function fourier(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { const r = re[i], m = im[i]; re[i] = re[j]; im[i] = im[j]; re[j] = r; im[j] = m; }
  }
  const cos = new Float64Array(n >> 1), sin = new Float64Array(n >> 1);
  for (let k = 0; k < n >> 1; k++) { cos[k] = Math.cos((-2 * Math.PI * k) / n); sin[k] = Math.sin((-2 * Math.PI * k) / n); }
  for (let half = 1; half < n; half *= 2) {
    const step = n / (2 * half);
    for (let i = 0; i < n; i += 2 * half) for (let k = 0; k < half; k++) {
      const a = i + k, b = a + half, c = cos[k * step], s = sin[k * step];
      const r = re[b] * c - im[b] * s, m = re[b] * s + im[b] * c;
      re[b] = re[a] - r; im[b] = im[a] - m; re[a] += r; im[a] += m;
    }
  }
}

/**
 * The pitch of a stretch of sound, in Hz, by autocorrelation; null for
 * silence, noise, or a pitch outside 25 to 4200 Hz. The lowest pitch it can
 * hear repeats once in half the buffer: 4096 samples at 48 kHz reach 25 Hz,
 * under a double bass's low string.
 * It runs many times a second on the thread the pen writes on, so the sums go
 * through a Fourier transform: the same answer as adding every pair, in about
 * a fifteenth of the time (#reader-still; practice.selfcheck.ts holds both).
 */
export function detectPitch(buf: Float32Array, rate: number): number | null {
  const n = buf.length, max = n >> 1;
  if (max < 8) return null;
  let power = 0;
  for (let i = 0; i < n; i++) power += buf[i] * buf[i];
  if (Math.sqrt(power / n) < QUIET) return null;
  // The first half against the whole, at every lag at once: both go through one transform (one real, one imaginary),
  // and the product of the two comes back as the sums. A lag never runs past the end, so nothing wraps round.
  let size = 16;
  while (size < n) size *= 2;
  const re = new Float64Array(size), im = new Float64Array(size), pr = new Float64Array(size), pi = new Float64Array(size);
  for (let i = 0; i < n; i++) { if (i < max) re[i] = buf[i]; im[i] = buf[i]; }
  fourier(re, im);
  for (let k = 0; k < size; k++) {
    const j = (size - k) % size, p = re[k], q = im[k], u = re[j], v = im[j];
    pr[k] = ((p + u) * (q + v) - (q - v) * (p - u)) / 4;
    pi[k] = ((p + u) * (p - u) + (q - v) * (q + v)) / 4;
  }
  fourier(pr, pi);
  // Each lag's sum over the sound it was summed on (McLeod's normalised form):
  // 1 at a perfect repeat, and a low note that fits the buffer less than
  // twice is not pulled off pitch by where the buffer happens to cut it.
  const c = new Float32Array(max);
  let first = 0;
  for (let i = 0; i < max; i++) first += buf[i] * buf[i];
  // Silence, then sound (a microphone waking up): only the transform's own rounding is left to compare.
  if (first < power * 1e-10) return null;
  for (let lag = 0, m = 2 * first; lag < max; lag++) {
    c[lag] = m > 0 ? (2 * pr[lag]) / size / m : 0;
    m += buf[lag + max] * buf[lag + max] - buf[lag] * buf[lag];
  }
  // Past the first dip, the strongest repeat; then the first peak nearly as strong.
  let d = 0;
  while (d < max - 1 && c[d] > c[d + 1]) d++;
  let best = 0;
  for (let i = d; i < max; i++) if (c[i] > best) best = c[i];
  if (best < c[0] * CLEAR) return null;
  let at = -1;
  for (let i = Math.max(d, 1); i < max - 1; i++) if (c[i] >= best * NEAR_BEST && c[i] >= c[i - 1] && c[i] >= c[i + 1]) { at = i; break; }
  if (at < 1) return null;
  // Between samples: the top of the curve through the peak and its neighbours.
  const a = c[at - 1], b = c[at], e = c[at + 1];
  const bend = a - 2 * b + e;
  const hz = rate / (at + (bend ? (0.5 * (a - e)) / bend : 0));
  return hz >= 25 && hz <= 4200 ? hz : null;
}

const NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'] as const;
/** The nearest note to a pitch against an A of `a4` Hz, and how far off it is: cents, minus for flat. */
export function noteOf(hz: number, a4 = 440): { name: string; octave: number; cents: number } {
  const midi = 69 + 12 * Math.log2(hz / a4);
  const near = Math.round(midi);
  return { name: NAMES[((near % 12) + 12) % 12], octave: Math.floor(near / 12) - 1, cents: Math.round((midi - near) * 100) };
}

/**
 * Tells an iPhone this page plays music, so it sounds with the ring switch off. Not while a microphone is open
 * ('play-and-record'): 'playback' would take it away. Whoever opened the microphone says 'playback' when it lets go.
 */
export const sayPlaying = () => { try { const s = (navigator as { audioSession?: { type: string } }).audioSession; if (s && s.type !== 'play-and-record') s.type = 'playback'; } catch { /* older Safari */ } };
