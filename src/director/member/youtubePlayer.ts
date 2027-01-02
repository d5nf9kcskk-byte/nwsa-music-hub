import type { Player, PlayerView } from './takePlayer';

/**
 * YouTube's player, steered from outside (#reader-youtube, AISO only;
 * docs/reader-longtail.md). No script of YouTube's runs in the Hub's page: the
 * frame and the page send each other messages, the same ones YouTube's own
 * script sends. YouTube does not describe them, so its own buttons stay on the
 * video and everything works from those too, should they ever change.
 * Where the window rests is here as well. Nothing runs at import.
 */

/** YouTube's player that saves no cookie until something plays. The page policy names this address and no other (vite.config.ts). */
export const TUBE = 'https://www.youtube-nocookie.com';
/** The only speeds YouTube plays. */
export const TUBE_SPEEDS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2] as const;
/** No answer from the frame for this long: it did not load. */
export const LOAD_MS = 15_000;

/** What the bar under the page is told of a video: a take's own shape. `closed`: the window was closed on its own. */
export type VideoView = PlayerView & { closed?: true };
export type VideoPlayer = Player;

/** offline: no internet. load: the player did not come. owner: YouTube refuses to play it here. gone: no such video. video: it broke while playing. */
export type Trouble = '' | 'offline' | 'load' | 'owner' | 'gone' | 'video';
/** `waits`: asked to play, and not heard yet. */
export interface TubeView { playing: boolean; waits: boolean; at: number; to: number; rate: number; loop: boolean; trouble: Trouble }
export interface Tube {
  /** Another video, at its start and not playing. */
  show(id: string): void;
  play(): void;
  pause(): void;
  seek(seconds: number): void;
  speed(rate: number): void;
  repeat(on: boolean): void;
  /** Load the same video afresh. */
  again(): void;
  end(): void;
}

const troubleOf = (code: unknown): Trouble => (code === 101 || code === 150 ? 'owner' : code === 2 || code === 100 ? 'gone' : code === 153 ? 'load' : 'video');
const near = (rate: number) => TUBE_SPEEDS.reduce((a, b) => (Math.abs(b - rate) < Math.abs(a - rate) ? b : a));
// The frame's own words for where it is.
const ENDED = 0, PLAYING = 1, PAUSED = 2, BUFFERING = 3, CUED = 5;

export function steer(frame: HTMLIFrameElement, tell: (v: TubeView) => void): Tube {
  let id = '', inFrame = '', up = false, loaded = false, fresh = false, state = -1, at = 0, to = 0, rate = 1, loop = false, want = false, began = false, trouble: Trouble = '';
  let knock = 0, limit = 0;
  const post = (m: object) => frame.contentWindow?.postMessage(JSON.stringify(m), TUBE);
  const send = (func: string, ...args: unknown[]) => post({ event: 'command', func, args });
  const say = () => tell({ playing: state === PLAYING || (want && state === BUFFERING), waits: !began, at, to, rate, loop, trouble });
  const still = () => { clearInterval(knock); clearTimeout(limit); };
  const fail = (t: Trouble) => { trouble = t; want = began = false; state = -1; say(); };

  /** What was asked of it before it was up, or before this video was in it. */
  const catchUp = () => {
    // Without this it tells of the first video's refusal and of no later one's.
    send('addEventListener', 'onError');
    send('setPlaybackRate', rate);
    if (want) send('loadVideoById', { videoId: id, startSeconds: at });
    else if (at || id !== inFrame) send('cueVideoById', { videoId: id, startSeconds: at });
  };
  const load = () => {
    still();
    up = loaded = fresh = began = false; state = -1; inFrame = id; trouble = '';
    if (!navigator.onLine) { fail('offline'); return; }
    frame.src = `${TUBE}/embed/${id}?${new URLSearchParams({ enablejsapi: '1', playsinline: '1', rel: '0', origin: location.origin })}`;
    // A page says hello once, to the first knock it hears. The page before this one may answer in the moment before it goes,
    // so the knocking lasts until this one has loaded.
    knock = window.setInterval(() => post({ event: 'listening', id: 1 }), 250);
    limit = window.setTimeout(() => { still(); fail(navigator.onLine ? 'load' : 'offline'); }, LOAD_MS);
    say();
  };

  frame.onload = () => { loaded = true; if (up) clearInterval(knock); };

  const hear = (e: MessageEvent) => {
    if (e.source !== frame.contentWindow || e.origin !== TUBE || typeof e.data !== 'string') return;
    let m: { event?: unknown; info?: unknown } | null;
    try { m = JSON.parse(e.data); } catch { return; }
    if (m?.event === 'onError') { clearTimeout(limit); up = true; fail(troubleOf(m.info)); return; }
    const info = m?.info && typeof m.info === 'object' ? m.info as { playerState?: unknown; currentTime?: unknown; duration?: unknown; videoData?: { video_id?: unknown } } : null;
    if (m?.event === 'initialDelivery') { clearTimeout(limit); if (loaded) clearInterval(knock); up = true; catchUp(); }
    if (!info) return;
    // Until this video is in it, what it says is about the last one.
    if (info.videoData?.video_id !== undefined) fresh = info.videoData.video_id === id;
    if (!fresh) return;
    const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null);
    // It says 0 until it plays, also where it was told to start later on.
    if ((state !== -1 && state !== CUED) || num(info.currentTime)) at = num(info.currentTime) ?? at;
    to = num(info.duration) || to;
    if (typeof info.playerState === 'number') {
      state = info.playerState;
      // An error names no video: one of the last video's, come late, ends here. A refused video says neither of these.
      if (state === PLAYING || state === CUED) trouble = '';
      // Also where its own button started it: a wait for more of it is then no pause.
      if (state === PLAYING) want = began = true;
      if (state === PAUSED) want = began = false;
      // It goes on: an end told as a stop would bring back a click that was switched off by hand.
      if (state === ENDED && loop) { at = 0; state = BUFFERING; send('seekTo', 0, true); send('playVideo'); } else if (state === ENDED) { want = began = false; at = to; }
    }
    say();
  };
  window.addEventListener('message', hear);

  return {
    show(next) {
      const first = !id || trouble === 'load' || trouble === 'offline';
      id = next; at = to = 0; want = began = false; loop = false; rate = 1; trouble = '';
      if (first) { load(); return; }
      state = -1; fresh = false;
      // One still on its way up is caught up with the new video when it is there: never loaded twice at once.
      if (up) { send('setPlaybackRate', 1); send('cueVideoById', { videoId: id }); }
      say();
    },
    play() {
      if (trouble === 'load' || trouble === 'offline') load();
      want = true;
      if (up) send('playVideo');
      say();
    },
    // Paused from this moment, not from its answer: who pauses it on hearing that it plays would hear so again, without end.
    pause() { want = began = false; if (state === PLAYING || state === BUFFERING) state = PAUSED; if (up) send('pauseVideo'); say(); },
    seek(s) {
      at = Math.max(0, to ? Math.min(s, to) : s);
      // A jump starts a video that has not started, or has ended: that one is set to begin there instead.
      if (up && (state === PLAYING || state === PAUSED || state === BUFFERING)) send('seekTo', at, true);
      else if (up) send(want ? 'loadVideoById' : 'cueVideoById', { videoId: id, startSeconds: at });
      say();
    },
    speed(r) { rate = near(r); if (up) send('setPlaybackRate', rate); say(); },
    repeat(on) { loop = on; say(); },
    again: load,
    end() { still(); frame.onload = null; window.removeEventListener('message', hear); },
  };
}

// ── How large the window is ──

/** In points: the strip above the video, the least YouTube allows a video either way, and what a small window has beside it: the edge that sizes it, and a line at each side. */
export const STRIP = 44, LEAST = 200, BESIDE = 22;
/** Widths of the whole window, as every size here is: the smallest, which is the video and its line, and the one it has until someone sizes it. */
export const SMALL = LEAST + 2, MIDDLE = 400;
/** The smallest there was before, with the edge beside it. Under it the edge narrows to nothing (readerYouTube.css) and the strip thins to this. */
const EDGED = LEAST + BESIDE, THIN = 28;
/** How tall the strip is in a small window this wide. */
export const stripOf = (wide: number) => Math.min(STRIP, Math.round(THIN + (wide - SMALL) * (STRIP - THIN) / (EDGED - SMALL)));
/** How tall the video is in a small window this wide. */
export const highOf = (wide: number) => Math.max(LEAST, Math.round((wide - BESIDE) * 9 / 16));
/** And how wide a window its height asks for. */
export const wideOf = (high: number) => Math.round(high * 16 / 9) + BESIDE;
export const heldTo = (wide: number, most: number) => Math.round(Math.max(SMALL, Math.min(wide, most)));
/** Two fingers that ask for this much more than the most a small one can be want the large one; a large one pinched under this much of itself is a small one. */
export const PAST = 1.1, UNDER = 0.9;
/** A pinch that began on a window this wide and closed to `by` of itself asks for the line (#reader-tube-line). Only one that began about the
 *  smallest: fingers that bring a larger one down go on past where it stops, and would put it away unasked. */
export const asksLine = (from: number, by: number) => from <= EDGED && by < 0.7;
/** The widest up to `want` that `fits`: a smaller window has a free corner where a larger one has none. 0 with none at all. */
export function widest(want: number, fits: (wide: number) => boolean): number {
  for (let w = want; ; w = Math.max(SMALL, w - 20)) { if (fits(w)) return w; if (w <= SMALL) return 0; }
}
/** What someone made of it, as the device keeps it: how wide, whether it was the large one, and how tall that was (0: never set). */
export interface Kept { wide: number; big: boolean; tall: number }
export function keptSize(text: string | null): Kept {
  let k: Partial<Record<keyof Kept, unknown>> | null = null;
  try { k = JSON.parse(text ?? 'null'); } catch { /* not ours */ }
  const num = (v: unknown, or: number) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : or);
  const wide = num(k?.wide, MIDDLE);
  // Left at what was the smallest, it is the smallest still.
  return { wide: wide === EDGED ? SMALL : Math.max(SMALL, wide), big: k?.big === true, tall: num(k?.tall, 0) };
}

// ── Where the window rests ──

export type Corner = 'tl' | 'tr' | 'bl' | 'br';
export const CORNERS: Corner[] = ['br', 'bl', 'tl', 'tr'];
export const CORNER_WORDS: Record<Corner, string> = { tl: 'top left', tr: 'top right', bl: 'bottom left', br: 'bottom right' };
export interface Box { x: number; y: number; w: number; h: number }
/** How much of the window past the side of the page means "put it away". */
export const PUSHED = 0.3;
/** A throw carries this many seconds of its speed on. */
const CARRY_S = 0.2;

/**
 * Where a window let go at `box` goes: off the side it was pushed past, or to
 * a corner, the one it was thrown at. Put away by where it was let go, never
 * by its speed: a hard throw at a corner lands in the corner.
 */
export function landing(box: Box, speed: { x: number; y: number }, page: { w: number; h: number }): { corner: Corner; away: '' | 'left' | 'right' } {
  const cx = box.x + box.w / 2 + speed.x * CARRY_S, cy = box.y + box.h / 2 + speed.y * CARRY_S;
  const away = box.x < -box.w * PUSHED ? 'left' : box.x + box.w > page.w + box.w * PUSHED ? 'right' : '';
  const side = away ? away === 'left' : cx < page.w / 2;
  return { corner: `${cy < page.h / 2 ? 't' : 'b'}${side ? 'l' : 'r'}`, away };
}

/** A card or a bar over the page. `gives`: a tool's card, which scrolls, so it can be made shorter under a window at the top. */
export interface Over extends Box { gives?: boolean }
/** The shortest a tool's card is made, and the space left between it and the window. */
export const CARD_LEAST = 200, CARD_GAP = 8;
/** What is left for a card that gives, under a window at the top. */
export const cardRoom = (window: Box, card: Box) => Math.floor(card.y + card.h - window.y - window.h - CARD_GAP);
const beside = (a: Box, b: Box) => a.x + a.w <= b.x || b.x + b.w <= a.x;
const inTheWay = (window: Box, o: Over, top: boolean) => !beside(window, o) && (o.gives && top ? cardRoom(window, o) < CARD_LEAST : o.y < window.y + window.h && window.y < o.y + o.h);
/** Is a large window, across the top, clear of all this? */
export const clearAtTop = (window: Box, over: Over[]) => !over.some(o => inTheWay(window, o, true));
/**
 * The corner a small window stands in: the one it was put in, or the nearest
 * that hides nothing open. '' when there is none: YouTube allows nothing over
 * the video, so then the window steps aside.
 */
export function standsAt(want: Corner, at: (c: Corner) => Box, over: Over[]): Corner | '' {
  const v = want[0] === 't' ? 'b' : 't', h = want[1] === 'l' ? 'r' : 'l';
  const all = [want, `${v}${want[1]}`, `${want[0]}${h}`, `${v}${h}`] as Corner[];
  return all.find(c => !over.some(o => inTheWay(at(c), o, c[0] === 't'))) ?? '';
}
