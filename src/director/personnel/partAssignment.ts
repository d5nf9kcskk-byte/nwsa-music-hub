import { scoreOrderRank, lastName } from '../scoreOrder.ts';
import { chairHeld, partChairs, playerSeats } from '../../shared/memberView.ts';
import { scoreMatch } from '../../shared/fuzzy.ts';
import { changesFor } from './concertRoster.ts';
import { seatLabel } from './personnelOrder.ts';
import type { DoubleSeat } from './doubling.ts';
import type { PartHolder, Personnel, RepertoirePiece } from '../types.ts';

/**
 * The Parts view's arithmetic (#part-assignment, plan
 * docs/superpowers/plans/2026-11-29-aiso-part-assignment.md): per piece, each
 * part in score order with who plays it on this concert. "Who plays it" is
 * `partsForPlayer()` run once per player, the same answer the player's own page
 * and the staff card give, so the three cannot disagree. Pure, pinned by
 * partAssignment.selfcheck.ts.
 */

type Part = NonNullable<RepertoirePiece['memberParts']>[number];

export interface PartRow {
  /** The file this chair is printed in ("Flute 1-2"). */
  part: Part;
  /** The chair (#parts-per-chair): "Flute 2". Equal to the file's label when the file is one chair. */
  chair: string;
  /** Who plays it on this concert now (a change, or else the usual match). */
  holders: Personnel[];
  /** Who would play it with no change. */
  usual: Personnel[];
  /** Who plays it differs from who usually would. A change that names the
   *  usual players again (a principal mark moved them) is not a change. */
  changed: boolean;
  /** A change is stored for this chair: its own, or one for the whole file (`book`). */
  stored: boolean;
  /** A change stored for this chair itself. */
  own: boolean;
  /** A change for the whole file (stored before chairs existed), governing this chair because it has none of its own. */
  book?: PartHolder;
  /** Ids the change names who are not on this concert: ignored, shown as a warning. */
  offConcert: string[];
}

export interface PieceParts {
  rows: PartRow[];
  /** Changes for a label this piece's card no longer has: never applied, offered for removal. */
  vanished: PartHolder[];
  /** Changes for a whole multi-chair file: still applied to each chair without its own, shown so they can be removed. */
  books: PartHolder[];
}

export const bySeat =(a: Personnel, b: Personnel) =>
  scoreOrderRank(a.section || a.instrument) - scoreOrderRank(b.section || b.instrument)
  || (a.seat ?? 999) - (b.seat ?? 999) || lastName(a.name).localeCompare(lastName(b.name));

/** `people` is who is on the concert (the contracts, `calledIds`); `doubles` its extra seats. */
export function pieceParts(
  piece: Pick<RepertoirePiece, 'id' | 'memberParts'>, people: Personnel[], doubles: DoubleSeat[], holders: PartHolder[] = [],
): PieceParts {
  const parts = (piece.memberParts ?? []).filter(p => p.role !== 'score')
    .map((part, i) => ({ part, i }))
    .sort((a, b) => scoreOrderRank(a.part.label) - scoreOrderRank(b.part.label)
      || a.part.label.localeCompare(b.part.label, undefined, { numeric: true }) || a.i - b.i)
    .map(x => x.part);
  const seatsOf = (p: Personnel) => playerSeats(p, doubles.filter(d => d.personnelId === p.id));
  const plays = (p: Personnel, file: string, chair: string, withChanges: boolean) =>
    chairHeld(file, chair, seatsOf(p), withChanges ? changesFor(holders, piece.id, p.id) : []) != null;
  const on = new Set(people.map(p => p.id));
  const mine = holders.filter(h => h.pieceId === piece.id);
  const chairsOf = parts.map(part => ({ part, chairs: partChairs(part.label) }));
  const labels = new Set(chairsOf.flatMap(x => [x.part.label, ...x.chairs]));
  const multi = new Set(chairsOf.filter(x => x.chairs.length > 1).map(x => x.part.label));
  return {
    rows: chairsOf.flatMap(({ part, chairs }) => chairs.map(chair => {
      const own = mine.find(h => h.label === chair);
      const book = own || chair === part.label ? undefined : mine.find(h => h.label === part.label);
      const entry = own ?? book;
      const now = people.filter(p => plays(p, part.label, chair, true)).sort(bySeat);
      const usual = people.filter(p => plays(p, part.label, chair, false)).sort(bySeat);
      return {
        part, chair, holders: now, usual,
        changed: now.map(p => p.id).join() !== usual.map(p => p.id).join(), stored: Boolean(entry), own: Boolean(own), book,
        offConcert: entry ? entry.personnelIds.filter(id => !on.has(id)) : [],
      };
    })),
    vanished: mine.filter(h => !labels.has(h.label)),
    books: mine.filter(h => multi.has(h.label)),
  };
}

/** The chairs on this concert a player holds through a real change: rows that
 *  differ from the usual and name them. A change that names the usual players
 *  again is no change, so it is not counted. */
export function partChangesFor(
  pieces: Pick<RepertoirePiece, 'id' | 'memberParts'>[], people: Personnel[], doubles: DoubleSeat[],
  holders: PartHolder[] | undefined, personnelId: string,
): number {
  if (!holders?.length) return 0;
  return pieces.reduce((n, piece) => n + pieceParts(piece, people, doubles, holders).rows
    .filter(r => r.changed && r.holders.some(h => h.id === personnelId)).length, 0);
}

/**
 * The concert's changes with one chair (or part) set to these players. `null`,
 * or the same set as the usual holders, removes the change ("Back to the
 * usual"), so a change is only ever stored where it differs. `usualIds: null`
 * stores even the usual set: a chair a whole-file change governs would
 * otherwise fall back to that change, not to the usual.
 */
export function withPartHolders(
  holders: PartHolder[] | undefined, pieceId: string, label: string, ids: string[] | null, usualIds: string[] | null = [],
): PartHolder[] {
  const rest = (holders ?? []).filter(h => !(h.pieceId === pieceId && h.label === label));
  const same = ids != null && usualIds != null && ids.length === usualIds.length && ids.every(id => usualIds.includes(id));
  return ids == null || same ? rest : [...rest, { pieceId, label, personnelIds: [...new Set(ids)] }];
}

/** One chair's edit on the Parts screen: `withPartHolders`' arguments. The
 *  save applies it to the concert's list as STORED when it writes (a
 *  transaction, useConcertPersonnel), never to the list on screen, so two
 *  people editing Parts at once each keep their own change. */
export interface PartChange { pieceId: string; label: string; ids: string[] | null; usualIds?: string[] | null }

export const applyPartChange = (holders: PartHolder[] | undefined, c: PartChange): PartHolder[] =>
  withPartHolders(holders, c.pieceId, c.label, c.ids, c.usualIds);

export const PART_NOT_SAVED = 'Not saved: the Hub could not be reached. Try again.';

/** How long an online part change waits for its transaction before it is refused. */
export const PART_SAVE_MS = 10_000;

/** No answer within the limit. The transaction may still land after it, so
 *  this never says "not saved". */
export const SAVE_UNCONFIRMED = 'Could not confirm the save. Check it before trying again.';

/**
 * Run one transaction, waiting at most `ms` (a dead network leaves
 * runTransaction waiting with no limit of its own). A failure throws
 * `refused`; no answer in time throws SAVE_UNCONFIRMED.
 */
export async function confirmedSave(transaction: () => Promise<unknown>, ms = PART_SAVE_MS, refused = PART_NOT_SAVED): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Error(SAVE_UNCONFIRMED);
  try {
    await Promise.race([transaction(), new Promise<never>((_, reject) => { timer = setTimeout(() => reject(late), ms); })]);
  } catch (e) {
    throw e === late ? late : new Error(refused);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Save one part change. A device that says it is offline queues the plain
 * write (`queued`, the list on screen with this change), which Firestore
 * sends when the signal is back. Online the change goes ONLY through the
 * transaction (confirmedSave) and is never followed by the queued write,
 * which would write the whole list from the screen over another editor's
 * change.
 */
export async function savePartChange(
  steps: { queued: () => Promise<void>; transaction: () => Promise<void> }, online: boolean, ms = PART_SAVE_MS,
): Promise<void> {
  if (!online) return steps.queued();
  return confirmedSave(steps.transaction, ms);
}

/** A player's line on the Parts sheet: section, then seat ("Horn, Part 3"),
 *  so two horns can be told apart by chair. */
export const sheetSeat = (p: Pick<Personnel, 'section' | 'instrument' | 'seat'>): string =>
  [p.section || p.instrument || 'no section', seatLabel(p)].filter(Boolean).join(', ');

/** The Parts sheet's filter: a name, an instrument or section, a seat, or a
 *  chair the player holds on this piece ("Flute 2"). Accents and case do not
 *  matter, and every word typed must match (the app's one matcher). */
export function sheetMatches(p: Personnel, chairs: string[], query: string): boolean {
  return !query.trim() || scoreMatch(query, [p.name, p.preferredName, p.instrument, sheetSeat(p), ...chairs].filter(Boolean).join(' · ')) > 0;
}
