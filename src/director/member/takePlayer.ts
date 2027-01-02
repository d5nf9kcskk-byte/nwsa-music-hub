/**
 * Playing sound slower, faster, higher and lower (#reader-takes). For a take,
 * and for any other recording handed to it as a file.
 *
 * Speed alone is the browser's own: a plain audio element, which keeps the
 * pitch by itself and goes on with the screen locked. Only a change of pitch
 * brings in Signalsmith Stretch (MIT), an audio worklet of about 110 KB, loaded
 * then and from this site. It was measured against SoundTouch on orchestral
 * sound: docs/reader-takes.md.
 *
 * With the pitch changed the element runs WITHOUT keeping its pitch, and the
 * worklet puts back what the speed took: Safari's own pitch keeping is silent
 * near 2x and rough at 0.25x once its sound passes through Web Audio.
 *
 * Nothing is ever decoded whole: an hour's take would be over a gigabyte.
 * Only one thing sounds at a time, whichever screen it is on.
 */
import { sayPlaying } from './practice.ts';

export const RATE_MIN = 0.25, RATE_MAX = 2, SEMIS_MAX = 12, CENTS_MAX = 100;
const clamp = (v: number, lo: number, hi: number, zero: number) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : zero);
/** To the nearest hundredth, so steps of 0.05 do not drift. */
export const clampRate = (v: number) => Math.round(clamp(v, RATE_MIN, RATE_MAX, 1) * 100) / 100;
export const clampSemis = (v: number) => Math.round(clamp(v, -SEMIS_MAX, SEMIS_MAX, 0)) || 0;
export const clampCents = (v: number) => Math.round(clamp(v, -CENTS_MAX, CENTS_MAX, 0)) || 0;

export interface Tune { rate: number; semis: number; cents: number }
export const AS_PLAYED: Tune = { rate: 1, semis: 0, cents: 0 };
export const isPitched = (t: Tune) => t.semis !== 0 || t.cents !== 0;
/** What the worklet must shift: the player's own choice, plus what the changed speed did to the pitch. */
export const nodeSemitones = ({ rate, semis, cents }: Tune): number => semis + cents / 100 - 12 * Math.log2(rate);
/** The worklet's window. Slowed down, a window holds that much less music, and chords turn to noise unless it grows. */
export const blockMs = (rate: number): number => 120 / Math.min(1, rate);
/** Where to be: held between the start and the end; past the end, back to the start when repeating, else null (stop). */
export function placeAt(t: number, from: number, to: number, loop: boolean): number | null {
  if (!(t < to)) return loop ? from : null;
  return Math.max(from, t);
}

interface StretchNode extends AudioNode {
  configure(c: { blockMs: number; intervalMs: number }): Promise<void>;
  schedule(c: { active: boolean; semitones: number }): Promise<void>;
}
type Stretch = ((ctx: AudioContext, o: object) => Promise<StretchNode>) & { moduleUrl?: string };

/** `from` and `to`: where the music starts and ends, in the file's own seconds; `to` is 0 until that is known. `tune`: the speed and pitch in use. */
/** `waits`: a video asked to play and not heard yet. */
export interface PlayerView { playing: boolean; waits?: boolean; at: number; from: number; to: number; tune: Tune; loop: boolean; trouble: '' | 'sound' | 'pitch' }
export const NO_VIEW: PlayerView = { playing: false, at: 0, from: 0, to: 0, tune: { rate: 1, semis: 0, cents: 0 }, loop: false, trouble: '' };
export interface Player {
  /** Call these inside the tap: an iPhone lets no other play a sound. */
  play(): void;
  /** In the tap, for a Play that comes a little later, after the metronome's count: an iPad lets it sound then, and until then it stays silent. */
  ready?(): void;
  pause(): void;
  seek(seconds: number): void;
  tune(t: Tune): void;
  repeat(on: boolean): void;
  close(): void;
}

/** For a sound that must be fetched first: call it in the tap, and give what it answers to `makePlayer`. Safari refuses a sound first played seconds after the tap; one begun in it, with nothing to play yet, it lets go on. */
export const inTap = (): HTMLAudioElement => { const a = new Audio(); a.play().catch(() => {}); return a; };

const element = (url: string, keepPitch: boolean, a = new Audio()) => {
  a.preload = 'auto';
  a.preservesPitch = keepPitch;
  (a as { webkitPreservesPitch?: boolean }).webkitPreservesPitch = keepPitch;
  a.src = url;
  return a;
};

let sounding: { pause(): void } | null = null;
/** Pause whatever is playing: the microphone is about to open. */
export const quietAll = () => { sounding?.pause(); };
/** This one sounds from now on, and what did is paused. A video's window says so too (#reader-youtube). */
export const soundsNow = (p: { pause(): void }) => { if (sounding !== p) quietAll(); sounding = p; };

/** `fromS` and `toS`: the part of the file that is music (a take's count-in is not); `toS` Infinity, to its end: that is told, never stopped at, since the length a browser gives an MP3 is a guess until it has been played. Times told and asked are the file's own. */
export function makePlayer(sound: Blob, fromS: number, toS: number, tell: (v: PlayerView) => void, begun?: HTMLAudioElement): Player {
  const url = URL.createObjectURL(sound);
  const plain = element(url, true, begun);
  let bent: HTMLAudioElement | null = null, ctx: AudioContext | null = null, node: StretchNode | null = null;
  let now = plain, t: Tune = AS_PLAYED, want = false, loop = false, closed = false, at = fromS, block = 0;
  let trouble: PlayerView['trouble'] = '', long = 0;
  const say = () => { if (!closed) tell({ playing: want, at, from: fromS, to: Number.isFinite(toS) ? toS : long, tune: t, loop, trouble }); };

  /** The element may not have read its file yet: then it is put in place once it has. */
  const put = (a: HTMLAudioElement, s: number) => { if (a.readyState) a.currentTime = s; };
  const start = (a: HTMLAudioElement) => {
    void ctx?.resume().catch(() => {});
    a.playbackRate = t.rate;
    if (Math.abs(a.currentTime - at) > 0.05) put(a, at);
    a.play().catch((e: unknown) => {
      // Stopped by us, or by the other element taking over: no trouble.
      if (closed || a !== now || (e as { name?: string }).name === 'AbortError') return;
      want = false;
      if ((e as { name?: string }).name !== 'NotAllowedError') trouble = 'sound';
      say();
    });
  };
  const listen = (a: HTMLAudioElement) => {
    a.onloadedmetadata = () => { a.playbackRate = t.rate; if (at > 0) a.currentTime = at; };
    a.ondurationchange = () => { if (Number.isFinite(a.duration) && a.duration !== long) { long = a.duration; say(); } };
    const move = () => {
      if (a !== now || closed) return;
      const s = placeAt(a.ended ? Infinity : a.currentTime, fromS, toS, loop);
      if (s === null) { a.pause(); want = false; at = fromS; put(a, at); }
      else { at = s; if (want && (a.ended || a.currentTime >= toS)) { put(a, at); start(a); } }
      say();
    };
    a.ontimeupdate = a.onended = move;
    // The system stops it too: a call, headphones pulled out, another app's music. `paused`: this is told late, and by then a repeat may have started it again.
    a.onpause = () => { if (a === now && want && a.paused && !a.ended && !closed) { want = false; say(); } };
    // And starts it: the lock screen's own Play. `!a.paused`: this too is told late.
    a.onplay = () => { if (a === now && !want && !a.paused && !closed) { soundsNow(me); want = true; say(); } };
    a.onerror = () => { if (a === now && !closed) { want = false; trouble = 'sound'; say(); } };
  };
  listen(plain);

  const shape = () => {
    if (!node) return;
    const b = blockMs(t.rate);
    // Setting the window empties it, a small gap in the sound: only when it differs.
    if (b !== block) { block = b; void node.configure({ blockMs: b, intervalMs: b / 4 }); }
    void node.schedule({ active: true, semitones: nodeSemitones(t) });
  };
  /** Hand over between the two elements, at the same place, playing or not. */
  const turnTo = (a: HTMLAudioElement) => {
    if (now === a) return;
    const old = now;
    if (!old.ended && old.readyState) at = placeAt(old.currentTime, fromS, toS, true) ?? fromS;
    now = a;
    old.pause();
    put(a, at);
    if (want) start(a); else a.pause();
  };
  const bend = async () => {
    // Made and first played in the tap that asked, joined to nothing yet, so it makes no sound: later than that an iPhone refuses it.
    if (bent) return;
    try {
      ctx = new AudioContext();
      void ctx.resume().catch(() => {});
      bent = element(url, false);
      listen(bent);
      const src = ctx.createMediaElementSource(bent);
      if (want) bent.play().catch(() => {});
      const lib = new URL('../../../node_modules/signalsmith-stretch/SignalsmithStretch.mjs', import.meta.url).href;
      const make = ((await import(/* @vite-ignore */ lib)) as { default: Stretch }).default;
      // Its own way is a blob: script, which this site's policy refuses.
      make.moduleUrl = lib;
      const made = await make(ctx, { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2] });
      if (closed) return;
      src.connect(made).connect(ctx.destination);
      node = made;
      shape();
      if (isPitched(t)) turnTo(bent); else bent.pause();
    } catch {
      bent?.pause();
      void ctx?.close().catch(() => {});
      bent = null; ctx = null; node = null;
      if (closed) return;
      trouble = 'pitch';
      say();
    }
  };

  const me: Player = {
    play() {
      soundsNow(me);
      // With its ring switch off, an iPhone plays nothing from a page that has not said it plays music.
      sayPlaying();
      want = true;
      trouble = trouble === 'sound' ? '' : trouble;
      start(now);
      say();
    },
    // Paused again at once: one begun with nothing to play (`inTap`) would go on by itself as soon as it has its file.
    ready() { now.play().catch(() => {}); now.pause(); },
    pause() { want = false; now.pause(); say(); },
    seek(s) { at = placeAt(s, fromS, toS, true) ?? fromS; put(now, at); say(); },
    tune(next) {
      t = { rate: clampRate(next.rate), semis: clampSemis(next.semis), cents: clampCents(next.cents) };
      now.playbackRate = t.rate;
      if (!isPitched(t)) { trouble = trouble === 'pitch' ? '' : trouble; turnTo(plain); } else if (node && bent) { shape(); turnTo(bent); } else void bend();
      say();
    },
    repeat(on) { loop = on; say(); },
    close() {
      closed = true;
      if (sounding === me) sounding = null;
      for (const a of [plain, bent]) { if (!a) continue; a.pause(); a.removeAttribute('src'); a.load(); }
      void ctx?.close().catch(() => {});
      URL.revokeObjectURL(url);
    },
  };
  return me;
}
