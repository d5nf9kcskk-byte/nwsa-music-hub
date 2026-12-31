import { putSound, takeBlob, takeKey, type Take } from './takeStore.ts';

/**
 * Recording a take (#reader-takes) through this device's microphone, into
 * takeStore.ts and nowhere else. No screen here: RecorderCard.tsx draws it.
 *
 * Two steps, because of an iPhone and iPad fault (WebKit 325916): a recorder
 * started anywhere but directly inside a tap may record nothing. So the
 * microphone is opened first (`openMic`), and `record` is called by the Record
 * tap itself, with nothing awaited before it. The 3-2-1 runs OVER the recording,
 * and where the music starts is kept as `offsetMs`.
 *
 * Each take opens the microphone afresh and lets it go at the end: after a
 * take has been played back, a stream kept from before records an empty file
 * (WebKit 305827), and headphones stay in their telephone sound while it is open.
 */

export const COUNT_MS = 3000;
/** How often the recorder hands over what it has: the most a crash can lose. */
export const EVERY_MS = 2000;
/** The start is told a moment after the first sound, and a player breathes in before the first note: playback begins this much sooner.
 *  ponytail: one number for every device; measure it on the iPad test page if first notes sound clipped. */
export const LEAD_MS = 120;
/** No sound handed over for this long: the recorder has died without saying so. */
const DEAD_MS = 7000;
/** Writes failing for this long, for any reason but a full device: stop and say so. Shorter, and they catch up. */
const STUCK_MS = 8000;
/** How long to wait for the recorder's own goodbye before keeping what there is. Counted in ticks, not by the clock: a page put
 *  to sleep on the way out must hear the last sound when it wakes, before it gives up waiting. */
const BYE_TICKS = 6;
const TICK_MS = 500;

/**
 * AAC in MP4 first: the one file Safari and Chrome both make and both play, and
 * it opens in Files, Voice Memos and Mail. Never bare "audio/mp4" before it:
 * Chrome's then holds Opus, which Apple's players refuse. WebM is Firefox's.
 * '' = let the browser choose.
 */
export function pickTakeType(can: ((type: string) => boolean) | undefined): string {
  return can ? ['audio/mp4;codecs=mp4a.40.2', 'audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'].find(t => can(t)) ?? '' : '';
}

/** Where playback starts: the count really measured, less the lead. */
export const offsetOf = (startedAt: number, countEndedAt: number): number => Math.max(0, Math.round(countEndedAt - startedAt - LEAD_MS));

/** The number to show: 3, 2, 1, then 0 (playing). */
export const countAt = (sinceStart: number, countMs = COUNT_MS): number => Math.max(0, Math.ceil((countMs - sinceStart) / 1000));

/** 01:05, or 1:02:03. */
export const clock = (ms: number): string => {
  const s = Math.max(0, Math.floor(ms / 1000)), h = Math.floor(s / 3600);
  return `${h ? `${h}:` : ''}${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};

type Session = EventTarget & { type: string; state?: string };
const audioSession = () => (navigator as { audioSession?: Session }).audioSession;
/** An iPhone gives a silent microphone to a page that says it only plays; and plays through the earpiece one that says it records. */
export const soundFor = (type: 'playback' | 'play-and-record') => { try { const s = audioSession(); if (s) s.type = type; } catch { /* older Safari */ } };

/** Lets it go. The sound settings go back to playing only for the newest one: a late goodbye to an older one would silence the recording now being made. */
export const closeMic = (stream: MediaStream) => { for (const t of stream.getTracks()) t.stop(); if (asked.get(stream) === mine) soundFor('playback'); };

/** One microphone, one user: whoever opens it says so first, and the other (the tuner, a recording) lets go at once, before the
 *  sound settings change under it. Told in the same breath, so no order of closing and opening can go wrong. */
const TAKEN = 'hub:mic-taken';
/** Which of the recorder's requests has it; 0: the tuner, or nobody. Only that one may put the sound settings back. */
let mine = 0, asks = 0;
const asked = new WeakMap<MediaStream, number>();
export const sayMicTaken = () => { mine = 0; dispatchEvent(new Event(TAKEN)); };
export const onMicTaken = (letGo: () => void) => { addEventListener(TAKEN, letGo); return () => removeEventListener(TAKEN, letGo); };

/** The newest recording's end: sign-out waits for it, so a take still being written is counted, and deleted with the rest. */
let last: Promise<unknown> = Promise.resolve();
export const allWritten = () => last;

/** `taken`: the tuner, or a newer request, took it while this one waited. */
export type MicTrouble = 'refused' | 'none' | 'taken';
/** The microphone with the device's own clean-up off: it bends held notes and swallows quiet ones. */
export async function openMic(): Promise<MediaStream | MicTrouble> {
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') return 'none';
  sayMicTaken();
  const me = mine = ++asks;
  soundFor('play-and-record');
  try {
    const got = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    asked.set(got, me);
    if (mine === me) return got;
    closeMic(got);
    return 'taken';
  } catch (e) {
    if (mine === me) soundFor('playback');
    return (e as { name?: string } | null)?.name === 'NotAllowedError' ? 'refused' : 'none';
  }
}

/** Why it ended. `hidden`: the app went out of sight. `cut`: a call, another app or the system took the microphone.
 *  `full`: the device has no room. `stuck`: it would not write, for another reason. `gone`: the take was deleted meanwhile.
 *  `dead`: the recorder handed nothing over. */
export type Ended = 'you' | 'hidden' | 'cut' | 'full' | 'stuck' | 'gone' | 'dead';
/** `silent`: the microphone sent nothing at all when the take began. null: this device could not tell. */
export interface Kept { take: Take | null; why: Ended; silent: boolean | null }
/** A take this long or shorter may be read whole to look for sound, when its beginning alone cannot be. Longer, it would fill the memory. */
const WHOLE_MS = 180_000;
export interface Recording {
  /** Milliseconds since the recorder began, count-in included; -1 before it has. */
  elapsed: () => number;
  /** It has stopped, by itself or not, and is writing the last of it. */
  ended: () => boolean;
  /** Stop and keep. During the count nothing has been played, so nothing is kept. */
  stop: () => void;
  /** Settles once everything that can be written is written. Never rejects. */
  done: Promise<Kept>;
}

/**
 * Did nothing at all come from the microphone? A room is never this quiet, a microphone the system has muted is.
 * Read away from the loudspeaker's clock, so it cannot disturb the recording. null: it cannot tell.
 * The line is three steps of a 16-bit sound, which no room is under.
 */
async function isDead(sound: Blob): Promise<boolean | null> {
  try {
    const d = await new OfflineAudioContext(1, 1, 48_000).decodeAudioData(await sound.arrayBuffer());
    return d.duration > 1 ? d.getChannelData(0).every(v => Math.abs(v) < 1e-4) : null;
  } catch { return null; }
}

/**
 * Call it directly inside the tap, with a microphone already open. Throws if the
 * recorder will not start. From here the stream is this recording's: it is let go at the end.
 */
export function record(stream: MediaStream, to: Pick<Take, 'uid' | 'piece'>, { countMs = COUNT_MS, onSilent }: { countMs?: number; /** The microphone is sending nothing. It goes on recording: only the player can tell. */ onSilent?: () => void } = {}): Recording {
  const type = pickTakeType(MediaRecorder.isTypeSupported?.bind(MediaRecorder));
  const track = stream.getAudioTracks()[0];
  if (!track || track.readyState !== 'live') throw new Error('the microphone is closed');
  const rec = new MediaRecorder(stream, { ...(type ? { mimeType: type } : {}), audioBitsPerSecond: 128_000 });
  const take: Take = { uid: to.uid, piece: to.piece, at: Date.now(), type: '', offsetMs: 0, ms: 0 };
  takeKey(take);
  rec.start(EVERY_MS);

  let pieces = 0, opening = new Blob(), quiet: Promise<boolean | null> | undefined, stoppedAt = Infinity, began = 0, playing = false, ending = false, over = false, why: Ended = 'you';
  let heard = performance.now(), n = 0;
  let count: ReturnType<typeof setTimeout> | undefined, bye: ReturnType<typeof setInterval> | undefined;
  /** Sound not yet on the disk, oldest first, with how long the take is by its end. A piece leaves only once written. */
  const waiting: { sound: Blob; ms: number }[] = [];
  let settle!: (k: Kept) => void;
  const done = last = new Promise<Kept>(resolve => { settle = resolve; });

  /** Write what waits, in order, trying again when refused. Anything but true: why it gave up, and what waits is still here. */
  const drain = async (): Promise<true | Ended> => {
    for (let w = waiting[0], from = 0; w; w = waiting[0]) {
      const again = !!from;
      from ||= performance.now();
      try {
        if (!(await putSound({ ...take, ms: w.ms }, n, await w.sound.arrayBuffer()))) return 'gone';
        take.ms = w.ms;
        n++;
        waiting.shift();
        from = 0;
      } catch (e) {
        if (again && (e as { name?: string } | null)?.name === 'QuotaExceededError') return 'full';
        // Given up on once already: this was the last try.
        if (why === 'stuck' || performance.now() - from > STUCK_MS) return 'stuck';
        await new Promise(resolve => { setTimeout(resolve, 250); });
      }
    }
    return true;
  };
  let busy: Promise<true | Ended> | null = null;
  /** One drain at a time: it takes what is added meanwhile. A queue of them would each try a dead disk again. */
  const write = () => (busy ??= drain().finally(() => { busy = null; }));

  const end = (reason: Ended) => {
    if (ending) return;
    ending = true;
    why = reason;
    stoppedAt = performance.now();
    clearTimeout(count);
    let ticks = 0;
    bye = setInterval(() => { if (++ticks > BYE_TICKS) void finish(); }, TICK_MS);
    if (rec.state === 'inactive') return; // its own 'stop' is on the way
    try { rec.stop(); } catch { void finish(); }
  };
  const finish = async () => {
    if (over) return;
    over = true;
    ending = true;
    clearTimeout(count); clearInterval(bye); clearInterval(watch);
    document.removeEventListener('visibilitychange', hide);
    removeEventListener('pagehide', gone);
    unheard();
    audioSession()?.removeEventListener?.('statechange', session);
    closeMic(stream);
    const wrote = playing ? await write() : true;
    if (wrote !== true) why = wrote;
    // A short take ends before its first two pieces were looked at. Where a beginning alone cannot be read, the whole take may be, unless the disk has just failed.
    const look = async () => await (quiet ?? isDead(opening)) ?? (n && wrote === true && take.ms <= WHOLE_MS ? await isDead(await takeBlob(take)) : null);
    const silent = await Promise.race([look().catch(() => null), new Promise<null>(resolve => { setTimeout(resolve, 3000, null); })]);
    settle({ take: n && why !== 'gone' ? { ...take } : null, why, silent });
  };

  rec.onstart = () => {
    if (began || ending) return;
    began = heard = performance.now();
    count = setTimeout(() => {
      if (ending) return;
      take.offsetMs = offsetOf(began, performance.now());
      playing = true;
      void write();
    }, countMs);
  };
  rec.ondataavailable = e => {
    if (over || !e.data?.size) return;
    heard = performance.now();
    take.type ||= e.data.type || rec.mimeType || type;
    // The first two pieces: in an MP4 the first is only its heading.
    if (pieces++ < 2) opening = new Blob([opening, e.data]);
    if (pieces === 2) { quiet = isDead(opening); void quiet.then(yes => { if (yes && !ending) onSilent?.(); }); }
    // The last piece may come long after the stop, when a page put to sleep wakes: that time was not played.
    waiting.push({ sound: e.data, ms: Math.round(began ? Math.min(heard, stoppedAt) - began : 0) });
    if (playing) void write().then(ok => { if (ok !== true) end(ok); });
  };
  rec.onstop = () => { if (!ending) why = 'cut'; void finish(); };
  rec.onerror = () => end('cut');
  track.addEventListener('mute', () => end('cut'));
  track.addEventListener('ended', () => end('cut'));
  // Out of sight, an iPad takes the microphone away and may close the app: stop while it can still be kept.
  const hide = () => { if (document.hidden) end('hidden'); };
  const gone = () => end('hidden');
  const session = () => { if (audioSession()?.state === 'interrupted') end('cut'); };
  document.addEventListener('visibilitychange', hide);
  addEventListener('pagehide', gone);
  const unheard = onMicTaken(() => end('cut'));
  audioSession()?.addEventListener?.('statechange', session);
  const watch = setInterval(() => { if (performance.now() - heard > DEAD_MS) end('dead'); }, 1000);
  // Ask the browser not to clear them when the device runs short; a refusal is fine.
  void navigator.storage?.persist?.().catch(() => {});

  return { elapsed: () => (began ? performance.now() - began : -1), ended: () => ending, stop: () => end('you'), done };
}
