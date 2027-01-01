import type { PieceAudio, Recording, RecordingShare, SharedRecording } from '../../shared/libraryAudio';
import { INSTRUMENT_FAMILIES, instrumentFamily } from '../../shared/instrumentFamily.ts';
import { partsInScoreOrder } from '../scoreOrder.ts';
import type { PlayerView } from './takePlayer';
import { takeName, type Take } from './takeStore.ts';

/**
 * The rows of the reader's recordings list (#reader-recordings-list): what the
 * Hub keeps (files, YouTube videos), the player's own takes on this device, and
 * the one recording an older version hung on a library piece. Pure, so it runs
 * under plain Node (soundRows.selfcheck.ts).
 */
export interface Row {
  key: string;
  /** What the list calls it. A video with no name of the person's own has YouTube's title here, and only here: never in what is stored. */
  name: string;
  /** A video YouTube no longer has, or keeps from us. */
  gone?: true;
  piece: string;
  title: string;
  at: number;
  /** Exactly one of these. */
  file?: Recording;
  take?: Take;
  old?: PieceAudio;
  /** One the orchestra shared with this player's part (#reader-share): to play, and nothing else. */
  shared?: SharedRecording;
}

/** YouTube's titles by the video's id (videoTitles.ts): '' for one that is gone, nothing for one not known. */
export type Titles = ReadonlyMap<string, string>;
export const NO_TITLE = 'YouTube video';
/** One's own name for a video first, or else YouTube's, or else what it is. */
const called = (r: Pick<Recording, 'kind' | 'name' | 'video'>, titles: Titles): Pick<Row, 'name' | 'gone'> => {
  if (r.kind !== 'youtube') return { name: r.name };
  const title = titles.get(r.video ?? '');
  return { name: r.name || title || NO_TITLE, ...(title === '' ? { gone: true } : {}) };
};

const newest = (a: Row, b: Row) => b.at - a.at;

/** This piece's rows, and every other piece's apart: a person whose space is full must find them all from here. */
export function rowsOf(piece: string, saved: readonly Recording[], takes: readonly Take[], old: PieceAudio | null, titled: Titles = new Map()): { here: Row[]; elsewhere: Row[] } {
  // A take keeps no title, so it borrows one from a saved recording of the same piece.
  const titles = new Map(saved.map(r => [r.piece, r.title]));
  const all: Row[] = [
    ...saved.map(r => ({ key: `r:${r.id}`, ...called(r, titled), piece: r.piece, title: r.title || 'Another piece', at: r.at, file: r })),
    ...takes.map(t => ({ key: `t:${t.piece}|${t.at}`, name: takeName(t), piece: t.piece, title: titles.get(t.piece) || 'Another piece', at: t.at, take: t })),
    ...(old && piece ? [{ key: `o:${piece}`, name: 'Recording', piece, title: '', at: old.at, old }] : []),
  ].sort(newest);
  return { here: all.filter(r => piece && r.piece === piece), elsewhere: all.filter(r => !piece || r.piece !== piece) };
}

/** What the orchestra shared with this player's part of this piece, newest first. Apart from their own rows, so an answer that comes late moves none of those. */
export const sharedRows = (piece: string, title: string, shared: readonly SharedRecording[], titled: Titles = new Map()): Row[] =>
  shared.map(r => ({ key: `s:${r.id}`, ...called(r, titled), piece, title, at: r.at, shared: r })).sort(newest);

/** A shared recording whose sound this device keeps, and the piece it came with. */
export type KeptShare = SharedRecording & { piece: string };

/**
 * What the orchestra shares with this player on this piece now, asked each
 * time Recordings opens. The Hub's answer is the list. With `tidy` (each opening, not each page turn with the
 * list open) it is asked about every other piece a copy is kept for too, one at
 * a time behind this one, so a whole orchestra opening at once does not crowd
 * out its own answers; whichever page is open (`piece` is '' on one
 * the orchestra shares nothing with), and a copy it does not name is dropped:
 * so whatever ended the share, the copy is gone the next time Recordings is
 * opened with internet. With no answer in `ms`: the copies kept here (none
 * if the Hub refused), and `reached` false, so the list can say so and offer to look again (rows that
 * came late by themselves would move the others under a finger). Never
 * dropped because an answer failed.
 */
export async function sharedNow(piece: string, kept: readonly KeptShare[], tidy: boolean, hub: {
  ask: (piece: string) => Promise<SharedRecording[]>; drop: (id: string) => Promise<void>; refused: (e: unknown) => boolean;
}, ms = 8000): Promise<{ rows: SharedRecording[]; reached: boolean }> {
  const ask = async (of: string) => {
    const now = await hub.ask(of);
    for (const k of kept) if (k.piece === of && !now.some(r => r.id === k.id)) await hub.drop(k.id).catch(() => {});
    return now;
  };
  const here = piece ? ask(piece) : Promise.resolve([]);
  // One that fails keeps no other from being asked.
  if (tidy) void (async () => {
    await here.catch(() => {});
    for (const of of new Set(kept.map(k => k.piece))) if (of !== piece) await ask(of).catch(() => {});
  })();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return { reached: true, rows: await Promise.race([here, new Promise<never>((_, no) => { timer = setTimeout(() => no(new Error('no answer')), ms); })]) };
  } catch (e) {
    return { reached: false, rows: hub.refused(e) ? [] : kept.filter(k => k.piece === piece) };
  } finally { clearTimeout(timer); }
}

/** A sound given out in pieces of `slice`: all of them, or an error. Never half a sound. */
export async function inSlices(size: number, slice: number, get: (from: number) => Promise<Uint8Array>): Promise<Uint8Array[]> {
  const got = await Promise.all(Array.from({ length: Math.ceil(size / slice) }, (_, i) => get(i * slice)));
  if (got.reduce((n, b) => n + b.length, 0) !== size) throw new Error('not all of it came');
  return got;
}

/** A piece's posted parts as the share card lists them: the score, then the families in score order. A family no table knows comes last, so no part is ever missing. */
export interface PartGroup { name: string; parts: string[] }
export function shareGroups(posted: readonly { label: string; role?: string }[]): PartGroup[] {
  const names = ['Score', ...INSTRUMENT_FAMILIES.map(f => f.label), 'Other parts'], groups = new Map<string, string[]>(names.map(n => [n, []]));
  for (const p of partsInScoreOrder(posted)) {
    // The table knows a bass, not "Basses".
    const family = p.role === 'score' ? 'Score' : INSTRUMENT_FAMILIES.find(f => f.id === instrumentFamily(p.label.replace(/^(contra|double |string )?basses$/i, 'Double Bass')))?.label ?? 'Other parts';
    const list = groups.get(family)!;
    if (!list.includes(p.label)) list.push(p.label);
  }
  return [...groups].map(([name, parts]) => ({ name, parts })).filter(g => g.parts.length);
}

/** Who has it, on its row. */
export const sharedWith = (share: RecordingShare): string =>
  'all' in share ? 'all parts' : share.parts.length > 3 ? `${share.parts.length} parts` : share.parts.join(', ');

/** Seconds into the music. Rounded: 16.013 - 3.013 is 12.999..., and a clock that floors it stands still under the arrow keys. */
export const into = (v: PlayerView): number => Math.max(0, Math.round((v.at - v.from) * 1000) / 1000);

/** A part of a recording to repeat (#reader-passage), in the same seconds as `at`. */
export interface Passage { from: number; to: number }
/** The shortest one: less is a stutter. */
export const PASSAGE_LEAST = 1;
/** One end of it put at `s`. The other stays where it was, or goes to the end of the recording where that would leave nothing between them. */
export function marked(v: PlayerView, p: Passage | null, end: 'from' | 'to', s: number): Passage {
  const { from, to } = p ?? v, hold = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
  if (end === 'from') { const a = hold(s, v.from, v.to - PASSAGE_LEAST); return { from: a, to: to < a + PASSAGE_LEAST ? v.to : to }; }
  const b = hold(s, v.from + PASSAGE_LEAST, v.to);
  return { from: from > b - PASSAGE_LEAST ? v.from : from, to: b };
}
/** An end moved by `by` seconds: it stops short of the other one, which a small step must not throw away. */
export function stepped(v: PlayerView, p: Passage | null, end: 'from' | 'to', by: number): number {
  const { from, to } = p ?? v;
  return end === 'from' ? Math.max(v.from, Math.min(from + by, to - PASSAGE_LEAST)) : Math.min(v.to, Math.max(to + by, from + PASSAGE_LEAST));
}
/** How soon the sound must go back to the passage's start, in ms: 0 is now, null not before it speaks again. A second of room before the start: a video lands a little early. */
export function backIn(v: PlayerView, p: Passage | null): number | null {
  if (!p || !v.playing || !v.loop) return null;
  if (v.at < p.from - 1 || v.at >= p.to) return 0;
  const ms = ((p.to - v.at) / v.tune.rate) * 1000;
  return ms < 600 ? ms : null;
}

/** What a player says four times a second, kept only when something on screen would differ: the clock shows whole seconds, and drawing more often slows the pen (#reader-still). */
export function viewKept(was: PlayerView, now: PlayerView): PlayerView {
  return was.playing === now.playing && was.loop === now.loop && was.tune === now.tune && was.trouble === now.trouble && was.from === now.from && was.to === now.to
    && Math.floor(into(was)) === Math.floor(into(now)) ? was : now;
}
