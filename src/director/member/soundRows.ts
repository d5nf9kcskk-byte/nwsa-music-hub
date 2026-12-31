import type { PieceAudio, Recording } from '../../shared/libraryAudio';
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
  name: string;
  piece: string;
  title: string;
  at: number;
  /** Exactly one of these. */
  file?: Recording;
  take?: Take;
  old?: PieceAudio;
}

const newest = (a: Row, b: Row) => b.at - a.at;

/** This piece's rows, and every other piece's apart: a person whose space is full must find them all from here. */
export function rowsOf(piece: string, saved: readonly Recording[], takes: readonly Take[], old: PieceAudio | null): { here: Row[]; elsewhere: Row[] } {
  // A take keeps no title, so it borrows one from a saved recording of the same piece.
  const titles = new Map(saved.map(r => [r.piece, r.title]));
  const all: Row[] = [
    ...saved.map(r => ({ key: `r:${r.id}`, name: r.name, piece: r.piece, title: r.title || 'Another piece', at: r.at, file: r })),
    ...takes.map(t => ({ key: `t:${t.piece}|${t.at}`, name: takeName(t), piece: t.piece, title: titles.get(t.piece) || 'Another piece', at: t.at, take: t })),
    ...(old && piece ? [{ key: `o:${piece}`, name: 'Recording', piece, title: '', at: old.at, old }] : []),
  ].sort(newest);
  return { here: all.filter(r => piece && r.piece === piece), elsewhere: all.filter(r => !piece || r.piece !== piece) };
}

/** Seconds into the music. Rounded: 16.013 - 3.013 is 12.999..., and a clock that floors it stands still under the arrow keys. */
export const into = (v: PlayerView): number => Math.max(0, Math.round((v.at - v.from) * 1000) / 1000);

/** What a player says four times a second, kept only when something on screen would differ: the clock shows whole seconds, and drawing more often slows the pen (#reader-still). */
export function viewKept(was: PlayerView, now: PlayerView): PlayerView {
  return was.playing === now.playing && was.loop === now.loop && was.tune === now.tune && was.trouble === now.trouble && was.from === now.from && was.to === now.to
    && Math.floor(into(was)) === Math.floor(into(now)) ? was : now;
}
