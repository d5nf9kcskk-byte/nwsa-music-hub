/**
 * Personnel orgs only (#office-guards): the three questions the Event form and
 * the piece form ask before work is lost or a record is left pointing at
 * nothing. Pure and zero-import (types only), so playerPage.selfcheck.ts runs
 * it under plain tsx. The school's build never reaches it: every caller sits
 * behind `__ORG_PERSONNEL__`.
 */
import type { CalendarEvent, Contract, RepertoirePiece } from '../types';

/** One value as the form's "has anything changed" sees it: blank, false, an
 *  empty list and an empty object are all "nothing". */
const norm = (v: unknown): string => {
  const s = v === false ? '' : JSON.stringify(v) ?? '';
  return s === 'null' || s === '""' || s === '[]' || s === '{}' ? '' : s;
};

/** True when `form` says something `base` (what the form opened with) does
 *  not. `id` is never compared: the form holds every field but the id. */
export function formChanged(form: object, base: object): boolean {
  const a = form as Record<string, unknown>;
  const b = base as Record<string, unknown>;
  return [...new Set([...Object.keys(a), ...Object.keys(b)])]
    .some(k => k !== 'id' && norm(a[k]) !== norm(b[k]));
}

/** What the Event form opens with: the saved event, its program widened by any
 *  piece that names it (the form adds those on load), or, for a new event, the
 *  blank form's few non-blank fields. */
export function formBase(
  event: CalendarEvent | null,
  pieces: Pick<RepertoirePiece, 'id' | 'eventIds'>[],
  defaultDate: string,
  draft?: Partial<CalendarEvent>,
): object {
  if (!event) return { type: 'Rehearsal', date: defaultDate, status: 'Scheduled', ...draft };
  const viaPieces = pieces.filter(p => (p.eventIds ?? []).includes(event.id)).map(p => p.id);
  return { ...event, pieceIds: [...new Set([...(event.pieceIds ?? []), ...viaPieces])] };
}

/** Every contract that names this call, Void ones included: a contract is a
 *  record, and its printed list of calls must not lose one. */
export const contractsNaming = (contracts: Pick<Contract, 'eventIds'>[], eventId: string) =>
  contracts.filter(c => (c.eventIds ?? []).includes(eventId));

/** Every call this piece is on, from either side of the link (the call's
 *  `pieceIds` or the piece's own `eventIds`), past calls included. */
export const callsUsingPiece = (piece: Pick<RepertoirePiece, 'id' | 'eventIds'>, events: CalendarEvent[]) =>
  events.filter(e => (e.pieceIds ?? []).includes(piece.id) || (piece.eventIds ?? []).includes(e.id));
