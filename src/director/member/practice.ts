/**
 * The reader's practice tools (#reader-longtail, docs/reader-longtail.md):
 * the numbers behind the metronome, the tuner and automatic page turns.
 * Pure: imports nothing and runs nothing at import. Pinned by
 * practice.selfcheck.ts.
 */

export const BPM_MIN = 30;
export const BPM_MAX = 240;
export const BEATS_MAX = 12;
/** Automatic turns: seconds a page. */
export const PACE_MIN = 5;
export const PACE_MAX = 600;
export const A4_MIN = 415;
export const A4_MAX = 466;
/** Metronome: clicks to a beat (1 none, 2 eighths, 3 triplets, 4 sixteenths) and the volume, 1 to 10. */
export const SUBS = [1, 2, 3, 4] as const;
export const VOL_MAX = 10;
/** The sounds a click can have: a pitch for the first beat of the bar, one for the rest, and the wave. */
export const SOUNDS = [
  { id: 'click', name: 'Click', hi: 1568, lo: 1047, wave: 'sine' },
  { id: 'wood', name: 'Wood block', hi: 1200, lo: 800, wave: 'triangle' },
  { id: 'beep', name: 'Beep', hi: 1760, lo: 880, wave: 'square' },
  { id: 'low', name: 'Low tick', hi: 600, lo: 400, wave: 'triangle' },
] as const;
export type SoundId = (typeof SOUNDS)[number]['id'];
/** The tuner's instrument: a transposing instrument sounds this many semitones below what it reads (B♭ clarinet 2). */
export const TRANSPOSE_MIN = -12;
export const TRANSPOSE_MAX = 12;
/** The reference tone's note, as a MIDI number: C2 to C7, A4 (69) to start. */
export const REF_MIN = 36;
export const REF_MAX = 96;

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
/** The pitch of a MIDI note against an A of `a4` Hz. */
export const noteHz = (midi: number, a4 = 440) => a4 * 2 ** ((midi - 69) / 12);
/** What a transposing instrument reads for a sounding pitch: the pitch raised by `semis` semitones. */
export const writtenHz = (hz: number, semis: number) => hz * 2 ** (semis / 12);

/** A gap this long between taps starts the count again. */
const TAP_GAP_MS = 2000;
/**
 * Tap tempo: the tempo of the last run of taps (times in ms, oldest first),
 * from up to six gaps. null until there are two taps in one run.
 */
export function tapTempo(times: readonly number[]): number | null {
  let from = times.length - 1;
  while (from > 0 && times[from] - times[from - 1] <= TAP_GAP_MS && times.length - from < 7) from--;
  const run = times.slice(from);
  if (run.length < 2) return null;
  const gap = (run[run.length - 1] - run[0]) / (run.length - 1);
  return gap > 0 ? clampBpm(60000 / gap) : null;
}

/** Quieter than this (RMS of samples in -1..1) is silence: no note is named. */
const QUIET = 0.01;
/** The repeat must be at least this share as strong as the sound itself, or it is noise. */
const CLEAR = 0.5;
/** ...and the first peak this near the strongest one is the note (a later one is an octave below it). */
const NEAR_BEST = 0.9;

/**
 * The pitch of a stretch of sound, in Hz, by autocorrelation; null for
 * silence, noise, or a pitch outside 25 to 4200 Hz. The lowest pitch it can
 * hear repeats once in half the buffer: 4096 samples at 48 kHz reach 25 Hz,
 * under a double bass's low string.
 * ponytail: a plain O(n²) sum, about eight million multiplies a reading at
 * 4096 samples; an FFT if a slow phone cannot keep up.
 */
export function detectPitch(buf: Float32Array, rate: number): number | null {
  const n = buf.length, max = n >> 1;
  if (max < 8) return null;
  let power = 0;
  for (let i = 0; i < n; i++) power += buf[i] * buf[i];
  if (Math.sqrt(power / n) < QUIET) return null;
  // Each lag's sum over the sound it was summed on (McLeod's normalised form):
  // 1 at a perfect repeat, and a low note that fits the buffer less than
  // twice is not pulled off pitch by where the buffer happens to cut it.
  const c = new Float32Array(max);
  for (let lag = 0; lag < max; lag++) {
    let s = 0, m = 0;
    for (let i = 0; i < max; i++) { const x = buf[i], y = buf[i + lag]; s += x * y; m += x * x + y * y; }
    c[lag] = m ? (2 * s) / m : 0;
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
