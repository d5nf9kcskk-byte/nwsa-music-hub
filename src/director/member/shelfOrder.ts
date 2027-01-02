/**
 * The office's "The orchestra's parts" in concert order (#library-shelf;
 * Grant, 2026-12-31: "It should be in concert order, or at least give me an
 * option to see it either way"). The order inside a concert is `concertPieces`,
 * the one a player's page follows; nothing here sorts a program.
 */
import { concertPieces } from '../personnel/concertRoster';
import type { CalendarEvent, RepertoirePiece } from '../types';

/** `n`: the piece's number, counted as a player's page counts it. A tacet piece keeps its place and has none. */
export interface ShelfProgram { id: string; title: string; date: string; pieces: { id: string; n?: number }[] }

/** Each coming concert's program in date order; with none coming, the most recent concert's. */
export function shelfPrograms(events: CalendarEvent[], pieces: RepertoirePiece[], today: string): ShelfProgram[] {
  const all = events.filter(e => e.type === 'Concert' && e.status !== 'Cancelled')
    .sort((a, b) => a.date.localeCompare(b.date) || (a.startTime ?? '').localeCompare(b.startTime ?? ''));
  const coming = all.filter(e => e.date >= today);
  return (coming.length ? coming : all.slice(-1))
    .map(c => {
      let n = 0;
      return { id: c.id, title: c.title || 'Concert', date: c.date, pieces: concertPieces(pieces, c).map(p => (p.tacet ? { id: p.id } : { id: p.id, n: ++n })) };
    })
    .filter(c => c.pieces.length);
}

/** The shelf (already searched, A to Z) by concert, then the rest. `n` is the piece's number on the program,
 *  counted over the whole program, so a search or an unposted piece moves none.
 *  `program` is absent on the last group, "Other music". */
export function shelfGroups<P extends { id: string }>(shelf: readonly P[], programs: readonly ShelfProgram[]): { program?: ShelfProgram; rows: { piece: P; n?: number }[] }[] {
  const by = new Map(shelf.map(p => [p.id, p]));
  const placed = new Set(programs.flatMap(c => c.pieces.map(p => p.id)));
  return [
    ...programs.map(c => ({ program: c, rows: c.pieces.flatMap(({ id, n }) => { const piece = by.get(id); return piece ? [{ piece, n }] : []; }) })),
    { rows: shelf.filter(p => !placed.has(p.id)).map(piece => ({ piece })) },
  ].filter(g => g.rows.length);
}
