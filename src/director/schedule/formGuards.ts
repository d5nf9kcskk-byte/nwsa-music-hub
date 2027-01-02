/**
 * The questions the Event form and the piece form ask before work is lost or
 * a record is left pointing at nothing (#office-guards). Pure and zero-import
 * (types only), so the self-checks run it under plain tsx and Node. The
 * contract and piece guards are personnel orgs only (their callers sit behind
 * `__ORG_PERSONNEL__`); "has the form changed" and putting a cancelled event
 * back on (#uncancel) are both orgs' since Dec 2026, pinned for the school in
 * scripts/schedule-day-plan.selfcheck.mjs and src/shared/backdropClose.selfcheck.ts.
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

/** A piece records the concerts it is on. A rehearsal's program lives on the
 *  rehearsal alone. */
const onPieceToo = (type: CalendarEvent['type']) => type === 'Concert' || type === 'Event';

/** What the piece form opens with under "Programmed for": the piece's own
 *  links and every concert that lists it. Never a rehearsal that lists it: the
 *  form saves this list onto the piece (#piece-unlink). */
export const programmedFor = (
  piece: Pick<RepertoirePiece, 'id' | 'eventIds'>,
  events: Pick<CalendarEvent, 'id' | 'type' | 'pieceIds'>[],
): string[] => [...new Set([
  ...(piece.eventIds ?? []),
  ...events.filter(e => onPieceToo(e.type) && (e.pieceIds ?? []).includes(piece.id)).map(e => e.id),
])];

/** The piece side of saving an event (#piece-unlink). Every reader takes the
 *  union of `event.pieceIds` and `piece.eventIds`, so a piece taken off ANY
 *  event must lose its own link too, or it comes straight back. Only a concert
 *  is ever added. */
export function pieceLinkWrites(
  data: Pick<CalendarEvent, 'type' | 'pieceIds'>,
  eventId: string,
  pieces: Pick<RepertoirePiece, 'id' | 'eventIds'>[],
): { id: string; eventIds: string[] }[] {
  const wanted = new Set(data.pieceIds ?? []);
  return pieces.flatMap(p => {
    const own = p.eventIds ?? [];
    if (wanted.has(p.id)) return onPieceToo(data.type) && !own.includes(eventId) ? [{ id: p.id, eventIds: [...own, eventId] }] : [];
    return own.includes(eventId) ? [{ id: p.id, eventIds: own.filter(id => id !== eventId) }] : [];
  });
}

/** Every contract that names this call, Void ones included: a contract is a
 *  record, and its printed list of calls must not lose one. */
export const contractsNaming = (contracts: Pick<Contract, 'eventIds'>[], eventId: string) =>
  contracts.filter(c => (c.eventIds ?? []).includes(eventId));

/** Every call this piece is on, from either side of the link (the call's
 *  `pieceIds` or the piece's own `eventIds`), past calls included. */
export const callsUsingPiece = (piece: Pick<RepertoirePiece, 'id' | 'eventIds'>, events: CalendarEvent[]) =>
  events.filter(e => (e.pieceIds ?? []).includes(piece.id) || (piece.eventIds ?? []).includes(e.id));

/** What the contracts read behind Delete came back with: still reading, a
 *  count of the contracts that name the call, or a failed read. */
export type ContractsRead = null | 'failed' | { named: number };

/** Whether Delete may go ahead on a call, and what the form says. Only a read
 *  that succeeded and found no contract allows it: a failed read, a role that
 *  cannot read contracts, or a read still running never offers Confirm. */
export function deleteCallVerdict(gate: 'blocked' | 'wait' | 'open', read: ContractsRead): {
  say: string; canDelete: boolean; waiting: boolean; failed: boolean;
} {
  const cancelInstead = 'Cancel it instead: a cancelled call stays on the contract, and players see that it is off.';
  if (gate === 'wait' || (gate === 'open' && read === null)) return { say: 'Checking contracts…', canDelete: false, waiting: true, failed: false };
  if (gate === 'blocked') return { say: `Only someone who can see contracts can delete a call. ${cancelInstead}`, canDelete: false, waiting: false, failed: false };
  if (read === 'failed' || read === null) return { say: 'Could not check the contracts. Try again.', canDelete: false, waiting: false, failed: true };
  if (read.named > 0) {
    return { say: `${read.named} contract${read.named === 1 ? ' names' : 's name'} this call, so it cannot be deleted. ${cancelInstead}`, canDelete: false, waiting: false, failed: false };
  }
  return { say: 'No contract names this call.', canDelete: true, waiting: false, failed: false };
}

type Receipt = NonNullable<CalendarEvent['changeFrom']>;

/** What a call put back on (Cancelled to live) keeps of its receipt
 *  (`changeFrom`). The cancel is no longer a change to undo, so its `status`
 *  goes, and Back to normal can never cancel the call again. A date, time or
 *  room the call was moved from stays, so Back to normal still puts the move
 *  back. 'clear' when nothing else is left; undefined when there is no
 *  receipt to touch. */
export function uncancelledReceipt(
  cf: Receipt | undefined,
  live: Pick<CalendarEvent, 'startTime' | 'endTime' | 'location'>,
): Receipt | 'clear' | undefined {
  if (!cf) return undefined;
  const rest: Receipt = { ...cf };
  delete rest.status;
  const differs = (k: 'startTime' | 'endTime' | 'location') => k in rest && (rest[k] ?? '') !== (live[k] ?? '');
  const moved = !!rest.date || !!rest.ensembleIds || !!rest.absorbed?.length
    || differs('startTime') || differs('endTime') || differs('location');
  return moved ? rest : 'clear';
}

/** The urgent post this cancellation made, when the call records it
 *  (`changeAnnouncementId`) and the post is still up. Nothing else: another
 *  post about the same call is not this cancellation's to take down, and
 *  neither is a post another event also records (a closed day's one banner,
 *  a swap's, a combine's), since it still speaks for that event. */
export function cancelPostId(
  event: (Pick<CalendarEvent, 'status' | 'changeAnnouncementId'> & { id?: string }) | null,
  posts: { id: string }[],
  events: Pick<CalendarEvent, 'id' | 'changeAnnouncementId'>[] = [],
): string | undefined {
  const id = event?.status === 'Cancelled' ? event.changeAnnouncementId : undefined;
  if (!id || !posts.some(p => p.id === id)) return undefined;
  return events.some(e => e.id !== event?.id && e.changeAnnouncementId === id) ? undefined : id;
}
