import { scoreOrderRank, lastName } from '../scoreOrder.ts';
import { partsForPlayer, playerSeats } from '../../shared/memberView.ts';
import { changesFor } from './concertRoster.ts';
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
  part: Part;
  /** Who plays it on this concert now (a change, or else the usual match). */
  holders: Personnel[];
  /** Who would play it with no change. */
  usual: Personnel[];
  /** A change is stored for this part. */
  changed: boolean;
  /** Ids the change names who are not on this concert: ignored, shown as a warning. */
  offConcert: string[];
}

export interface PieceParts {
  rows: PartRow[];
  /** Changes for a label this piece's card no longer has: never applied, offered for removal. */
  vanished: PartHolder[];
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
  const plays = (p: Personnel, part: Part, withChanges: boolean) =>
    partsForPlayer([part], seatsOf(p), withChanges ? changesFor(holders, piece.id, p.id) : []).length > 0;
  const on = new Set(people.map(p => p.id));
  const labels = new Set(parts.map(p => p.label));
  return {
    rows: parts.map(part => {
      const entry = holders.find(h => h.pieceId === piece.id && h.label === part.label);
      return {
        part,
        holders: people.filter(p => plays(p, part, true)).sort(bySeat),
        usual: people.filter(p => plays(p, part, false)).sort(bySeat),
        changed: Boolean(entry),
        offConcert: entry ? entry.personnelIds.filter(id => !on.has(id)) : [],
      };
    }),
    vanished: holders.filter(h => h.pieceId === piece.id && !labels.has(h.label)),
  };
}

/**
 * The concert's changes with one part set to these players. `null`, or the
 * same set as the usual holders, removes the change ("Back to the usual"), so
 * a change is only ever stored where it differs.
 */
export function withPartHolders(
  holders: PartHolder[] | undefined, pieceId: string, label: string, ids: string[] | null, usualIds: string[] = [],
): PartHolder[] {
  const rest = (holders ?? []).filter(h => !(h.pieceId === pieceId && h.label === label));
  const same = ids != null && ids.length === usualIds.length && ids.every(id => usualIds.includes(id));
  return ids == null || same ? rest : [...rest, { pieceId, label, personnelIds: [...new Set(ids)] }];
}
