import { formatDate, formatTime, formatTimeRange, toDateStr } from '../utils';
import { contractTotalCents, formatCents, isFlatFee, paidCents, payState } from '../personnel/contractMoney';
import { seatLabel } from '../personnel/personnelOrder';
import { contractCalls, type BookEntry } from '../personnel/concertRoster';
import type { CalendarEvent, Contract, Payment, Personnel } from '../types';
import { isOver, partChairs, partIsMine, type MemberPartChange, type PlayerSeat } from '../../shared/memberView';
import { signupIsOpen } from '../../shared/signupEligibility';
import type { SignupForm } from '../types';
import { detectPlatform } from '../../public/platform';

/**
 * The words and the order of the player page (MemberApp.tsx), kept here so
 * playerPage.selfcheck.ts can pin them.
 *
 * Calls (the player's coming services): a cancelled call STAYS on the page,
 * struck through, with the office's note, because a call that just vanishes
 * reads as "the page is broken" or, worse, "I was dropped". "Next call" is the
 * first call that is still on; any cancelled call before it (tonight's, most
 * often) is shown above it. Parts and Requests read `live` only. A call that
 * is over (isOver, on the org's clock) drops off, as the memberPart guard
 * drops it.
 */
export const isCancelled = (e: Pick<CalendarEvent, 'status'>) => e.status === 'Cancelled';


export function callPlan(all: CalendarEvent[], today = '', now = ''): {
  live: CalendarEvent[]; next?: CalendarEvent; ahead: CalendarEvent[]; after: CalendarEvent[];
} {
  const calls = all.filter(e => !isOver(e, today, now));
  const live = calls.filter(e => !isCancelled(e));
  const next = live[0];
  const at = next ? calls.indexOf(next) : calls.length;
  return { live, next, ahead: calls.slice(0, at), after: calls.slice(at + 1, at + 6) };
}

/** "Call 6:30 PM · Starts 7:30 PM" when there is a call time, so a player never
 *  has to guess which time a bare "6:30 PM" is; a plain range otherwise. */
export function callTimes(e: Pick<CalendarEvent, 'callTime' | 'startTime' | 'endTime'>): string {
  if (!e.callTime) return formatTimeRange(e.startTime, e.endTime);
  return [`Call ${formatTime(e.callTime)}`, e.startTime ? `Starts ${formatTime(e.startTime)}` : ''].filter(Boolean).join(' · ');
}

/** A call as a contract lists it (#contract-calls): its name, the day with
 *  the year, its times (labelled when there is a call time) and its room.
 *  A cancelled call says so. */
export function callLine(e: Pick<CalendarEvent, 'title' | 'type' | 'date' | 'callTime' | 'startTime' | 'endTime' | 'location' | 'status'>): string {
  const day = formatDate(e.date, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
  const line = [`${e.title || e.type}, ${day}`, callTimes(e), e.location].filter(Boolean).join(' · ');
  return e.status === 'Cancelled' ? `${line} (cancelled)` : line;
}

/** Time off on one call (#time-off-mark): 'approved' only when the office
 *  approved the player's own request for it; 'excused' when the roll marks
 *  them Excused from it with no approved request (memberHome's `excused`: a
 *  director's mark, on any kind of call); 'asked' while a request for it
 *  waits; '' otherwise, so a declined one can be asked again. */
export function timeOffOn(
  eventId: string, requests: readonly { kind: string; eventId?: string; status: string }[], excused: readonly string[] = [],
): 'approved' | 'excused' | 'asked' | '' {
  const mine = requests.filter(r => r.kind === 'timeOff' && r.eventId === eventId);
  if (mine.some(r => r.status === 'approved')) return 'approved';
  if (excused.includes(eventId)) return 'excused';
  return mine.some(r => r.status === 'pending') ? 'asked' : '';
}

/** The words on a call for each answer timeOffOn gives. */
export const TIME_OFF_WORDS = { approved: 'Time off approved', excused: 'Excused', asked: 'Asked for time off' } as const;

/** A request's row under Requests, so a call's chip can take the player to it. */
export const requestRowId = (requestId: string) => `m-req-${requestId}`;

/** The request a call's time-off chip stands for (#request-rows): the
 *  approved one for "Time off approved", the waiting one for "Asked for time
 *  off", the newest first as the page lists them. '' for "Excused", which is
 *  the roll's mark alone, and for no chip: that chip stays plain. */
export function timeOffRequestId(
  eventId: string, requests: readonly { id: string; kind: string; eventId?: string; status: string }[], excused: readonly string[] = [],
): string {
  const state = timeOffOn(eventId, requests, excused);
  const want = state === 'approved' ? 'approved' : state === 'asked' ? 'pending' : '';
  return (want && requests.find(r => r.kind === 'timeOff' && r.eventId === eventId && r.status === want)?.id) || '';
}

/** A contract's calls on the player page (#contract-calls). From today on it
 *  is the page's own answer, calledIds over `events` (the window the page and
 *  memberPart read, so a coming rehearsal's concert is picked from the same
 *  list); before today it reads `yearEvents`, the year back the page loads
 *  for this list alone. A contract that began before `since` says that its
 *  older calls are not listed: no more history is loaded for them. */
export function pageContractCalls<E extends CalendarEvent>(
  c: Contract, yearEvents: readonly E[], events: readonly E[], today: string, since: string,
): { calls: E[]; note: string } {
  const calls = [...contractCalls(c, yearEvents).filter(e => e.date < today), ...contractCalls(c, events).filter(e => e.date >= today)];
  const note = c.startDate && c.startDate < since
    ? `Calls before ${formatDate(since, { month: 'short', day: 'numeric', year: 'numeric' })} are not listed.`
    : '';
  return { calls, note };
}

/** A call offers "Ask for time off" (#time-off-ask): still on, and after
 *  today. On the day the card's phone line is the way (ORG.dayOfPhone). */
export const offersTimeOff = (e: Pick<CalendarEvent, 'date' | 'status'>, today: string): boolean =>
  e.status !== 'Cancelled' && e.date > today;

/** The orchestras whose office posts reach a player (#office-posts): their
 *  roster row's, their live contracts', and their calls'. A post for
 *  everyone (no orchestra) reaches every player through visibleAnnouncements. */
export function playerEnsembleIds(
  person: Pick<Personnel, 'ensembleIds'> | null | undefined,
  contracts: readonly Pick<Contract, 'status' | 'ensembleIds'>[],
  calls: readonly Pick<CalendarEvent, 'ensembleIds'>[],
): string[] {
  return [...new Set([
    ...(person?.ensembleIds ?? []),
    ...contracts.filter(c => c.status !== 'Void').flatMap(c => c.ensembleIds ?? []),
    ...calls.flatMap(e => e.ensembleIds ?? []),
  ])];
}

/** Concert night's two times for the stage card, Call then Downbeat, each as
 *  "6:30" and "PM" so the number can be set large. Only the ones the call has;
 *  the Call drops its "PM" when the Downbeat beside it says the same. */
export function stageTimes(e: Pick<CalendarEvent, 'callTime' | 'startTime'>): { label: string; time: string; ampm: string }[] {
  const out = ([['Call', e.callTime], ['Downbeat', e.startTime]] as const)
    .filter(([, t]) => !!t)
    .map(([label, t]) => { const [time, ampm = ''] = formatTime(t).split(' '); return { label, time, ampm }; });
  if (out.length === 2 && out[0].ampm === out[1].ampm) out[0].ampm = '';
  return out;
}

/** The stage card's quiet facts, each only when it is true. `contracts`: the
 *  ones calling the player tonight. `program`: tonight's pieces, each with
 *  `posted` (any part is posted for it) and `saved` (one per part of the
 *  player's on it, true when this device holds its current copy). The parts
 *  fact needs every piece the orchestra plays to have its parts posted: a
 *  piece with none could be one the player plays, so "All" would be untrue. A
 *  tacet piece asks nothing. "Signed by both" is the contract pill's own word:
 *  the office's "countersigned" is not shown to a player. */
export function readyFacts(
  contracts: Pick<Contract, 'status'>[],
  program: { tacet?: boolean; posted: boolean; saved: boolean[] }[],
): string[] {
  const facts: string[] = [];
  if (contracts.length && contracts.every(c => c.status === 'Countersigned')) facts.push('Contract signed by both');
  const played = program.filter(p => !p.tacet);
  const saved = played.flatMap(p => p.saved);
  if (saved.length && played.every(p => p.posted) && saved.every(Boolean)) facts.push(saved.length === 1 ? 'Your part is on this phone' : `All ${saved.length} parts on this phone`);
  return facts;
}

/** What a changed call used to be, only the parts that differ now: "Was Thu,
 *  Dec 10 · 6:00 PM – 8:30 PM · Fellowship Hall". '' when nothing moved.
 *  A time or room the snapshot does not hold was BLANK before the change:
 *  snapshot() in changePlan.ts leaves out what was unset, and revertPlan reads
 *  it the same way. So a call given a room says "no room set" before. */
export function wasLine(e: CalendarEvent): string {
  const f = e.changeFrom;
  if (!f) return '';
  type K = 'startTime' | 'endTime' | 'location';
  const was = (k: K) => f[k] ?? '';
  const moved = (k: K) => was(k) !== (e[k] ?? '');
  const bits: string[] = [];
  if (f.date && f.date !== e.date) bits.push(formatDate(f.date, { weekday: 'short', month: 'short', day: 'numeric' }));
  if (moved('startTime') || moved('endTime')) bits.push(formatTimeRange(was('startTime'), was('endTime')) || 'no time set');
  if (moved('location')) bits.push(was('location') || 'no room set');
  return bits.length ? `Was ${bits.join(' · ')}` : '';
}

/** A call still on that the office changed: a note, or a different day, time or place. */
export const isChanged = (e: CalendarEvent) => !isCancelled(e) && (!!e.changeNote?.trim() || !!wasLine(e));

/** The contract card's pill, its one line, and (signed, not yet by the
 *  office) when they accepted. A player sees only Sent, Signed, Countersigned
 *  and Void (memberView.ts). A Sent contract with its agreement attached is
 *  accepted on the page itself (#contract-accept); one without says so
 *  honestly. A Sent contract says nothing about pay until a payment is
 *  recorded ("Paid once it is signed" read as a step they were missing);
 *  once one is, the words follow the payments, whatever the status. */
export function contractWords(c: Contract, payments: Pick<Payment, 'amountCents' | 'paidOn'>[]): { pill: string; line: string; note?: string } {
  // Void has several causes (taken off a concert, a mistake), not only a
  // replacement: say what is certain, and where to ask.
  // What was paid on it stays on the card, as a plain fact above the
  // payments: no owed or refund words.
  if (c.status === 'Void') {
    const paid = paidCents(payments);
    return { pill: 'Cancelled', note: 'This contract was cancelled. Message the office if you have a question about it.', line: payments.length ? `Paid to you on this contract: ${money(paid)}` : '' };
  }
  if (c.status !== 'Signed' && c.status !== 'Countersigned') {
    const pay = payments.length ? { note: payWords(c, payments) } : {};
    return c.termsText?.trim()
      ? { pill: 'Sent to you', line: 'Read the agreement below, then tap “I accept” to sign it.', ...pay }
      : { pill: 'Sent to you', line: 'The office has not attached the agreement yet. They will let you know when it is ready to sign.', ...pay };
  }
  const pill = c.status === 'Countersigned' ? 'Signed by both' : 'Signed';
  const note = c.status === 'Signed'
    ? `You accepted it${c.signedAt ? ` on ${formatDate(toDateStr(new Date(c.signedAt)), { month: 'long', day: 'numeric', year: 'numeric' })}` : ''}. The office will sign it too.`
    : undefined;
  return { pill, note, line: payWords(c, payments) };
}

/** What a tap on a contract's heading (its pill and title) does
 *  (#contract-tap; Grant, 2026-12-19: it looked tappable and did nothing).
 *  `offer` (Sent with its agreement, waiting for their signature): open the
 *  agreement and go to "I accept", every time; never press it. Otherwise
 *  `open` is each fold the card has (its calls, its agreement): open them
 *  all, or close them when all are open already. A card with neither is no
 *  button at all ('none'). */
export function contractTap(offer: boolean, open: readonly boolean[]): 'accept' | 'open' | 'close' | 'none' {
  if (offer) return 'accept';
  if (!open.length) return 'none';
  return open.every(Boolean) ? 'close' : 'open';
}

/** formatCents, never "-$0.00". */
const money = (cents: number) => formatCents(cents || 0);

/** Paid in full (with the day the last payment was made, and by how much it
 *  went over), part paid, or what has been paid against an unknown total. The
 *  total test is payState's. A total of $0 or less (a volunteer, a deduction
 *  past the fee) has no pay line unless something was paid. */
function payWords(c: Contract, payments: Pick<Payment, 'amountCents' | 'paidOn'>[]): string {
  const paid = paidCents(payments);
  const total = contractTotalCents(c);
  const state = payState(c, payments);
  const last = payments.reduce((d, p) => (p.paidOn > d ? p.paidOn : d), '');
  const on = last ? ` on ${formatDate(last, { month: 'long', day: 'numeric', year: 'numeric' })}` : '';
  if (total != null && total <= 0) return paid > 0 ? `Paid ${money(paid)}` : '';
  if (state === 'paid') return `Paid in full: ${money(paid)}${on}${total != null && paid > total ? ` (${money(paid - total)} over)` : ''}`;
  if (state === 'part' && total != null) return `Part paid: ${money(paid)} of ${money(total)}`;
  return paid > 0 ? `Paid ${money(paid)} so far` : 'Not paid yet';
}

/** The contract card's money line. An agreed flat fee with no per-unit
 *  extras is a "Fee"; anything priced by the service, week or hour is an
 *  estimate, and says why. Nothing for an unknown, $0 or negative total. */
export function feeWords(c: Pick<Contract, 'baseRateCents' | 'baseRateBasis' | 'baseRateQuantity' | 'lineItems'>): { label: string; note?: string } | null {
  const total = contractTotalCents(c);
  if (total == null || total <= 0) return null;
  return isFlatFee(c)
    ? { label: `Fee ${money(total)}` }
    : { label: `Estimated total ${money(total)}`, note: 'Final pay depends on the rehearsals and concerts you play.' };
}

/** The contract card shows the compensation table (the staff sheet's own,
 *  CompensationTable) in place of the fee line when the table explains
 *  something: a rate times a count, or an extra such as doubling or
 *  cartage. A plain flat fee stays one line. */
export const feeBreakdown = (c: Pick<Contract, 'baseRateBasis' | 'lineItems'>): boolean =>
  c.baseRateBasis !== 'flat' || (c.lineItems ?? []).length > 0;

/** What My parts says on one program piece (the review: "not posted yet",
 *  "I sit this one out" and "wrong chair" all looked the same: nothing).
 *  'parts': the player's to open. 'unposted': no part is posted for anyone.
 *  'notYours': parts are posted and none is for this chair. Never "tacet": a
 *  player with no part may sit the piece out or may hold the wrong chair, and
 *  only the office knows which. `mine` = how many of its parts are theirs
 *  (pieceParts / partsForPlayer, never a second matcher). A score alone is
 *  no part. */
export function pieceState(piece: { memberParts?: readonly { role: string }[] }, mine: number): 'parts' | 'unposted' | 'notYours' {
  if (mine > 0) return 'parts';
  return piece.memberParts?.some(m => m.role === 'part') ? 'notYours' : 'unposted';
}
/** The words for each; 'notYours' goes on with a link to the office thread. */
export const PIECE_WORDS = { unposted: 'Parts not posted yet.', notYours: 'No part for your chair on this piece.' } as const;
/** A folded piece row's short mark in My parts when there is no part to open: the same two answers. */
export const PIECE_MARK = { unposted: 'Parts not posted yet', notYours: 'No part for your chair' } as const;

/** A piece's row in My parts, so another card can take the player to it. */
export const pieceRowId = (pieceId: string) => `m-piece-${pieceId}`;

/** What a row in Requests opens (#request-rows; Grant, 2026-12-19: tapping a
 *  request did nothing). Time off: its call's page, while the call is still
 *  coming and on. A part: the piece's one part, or its row in My parts when
 *  the player has several parts on it or none. A part request carries its
 *  piece's id; one without matches a piece's title only when one piece has
 *  it. Nothing when the call or the piece is no longer on the player's calls.
 *  `rows`: My parts' rows, the pieces on those calls. `staffView`: the staff
 *  Player view, which never leaves the staff screen for a call's page. */
export type RequestOpens = { to: 'call'; eventId: string } | { to: 'part' | 'piece'; pieceId: string };
export function requestOpens(
  r: { kind: string; eventId?: string; pieceId?: string; label: string },
  calls: readonly Pick<CalendarEvent, 'id' | 'status'>[],
  rows: readonly { piece: { id: string; title: string }; parts: readonly unknown[] }[],
  staffView = false,
): RequestOpens | null {
  if (r.kind === 'timeOff') {
    const call = r.eventId ? calls.find(e => e.id === r.eventId) : undefined;
    return call && !isCancelled(call) && !staffView ? { to: 'call', eventId: call.id } : null;
  }
  if (r.kind !== 'part') return null;
  const named = rows.filter(x => (r.pieceId ? x.piece.id === r.pieceId : x.piece.title === r.label));
  if (named.length !== 1) return null;
  return { to: named[0].parts.length === 1 ? 'part' : 'piece', pieceId: named[0].piece.id };
}

/** Every section a player plays in on their coming calls (#messages): the
 *  roster's, a section a concert seats them in for that concert only
 *  (#concert-chair, `chairs`), and each one they double in (#doubling,
 *  `seats`), once each, roster's first. `callIds`: their live calls. */
export function playerSections(
  person: Pick<Personnel, 'section'> | null | undefined,
  view: { chairs?: readonly { eventId: string; section?: string }[]; seats?: readonly { eventId: string; section: string }[] } | null | undefined,
  callIds: readonly string[],
): string[] {
  const on = (x: { eventId: string }) => callIds.includes(x.eventId);
  const all = [person?.section ?? '', ...(view?.chairs ?? []).filter(on).map(c => c.section ?? ''), ...(view?.seats ?? []).filter(on).map(s => s.section)];
  const seen = new Set<string>();
  return all.map(s => s.trim()).filter(s => s && !seen.has(s.toLowerCase()) && seen.add(s.toLowerCase()));
}

/** The concerts a contract names, among the events the page holds, by date. */
function contractConcerts(c: Pick<Contract, 'eventIds'>, events: Pick<CalendarEvent, 'id' | 'type' | 'title' | 'date'>[]) {
  const ids = c.eventIds ?? [];
  return events.filter(e => e.type === 'Concert' && ids.includes(e.id)).sort((a, b) => a.date.localeCompare(b.date));
}

/** A contract card's heading: the concert(s) it is for, with the date, so
 *  two contracts both for "Section" read apart, and the position under it. A
 *  season contract, or one whose concert is past, heads with its position
 *  and season. */
export function contractHeading(c: Pick<Contract, 'eventIds' | 'position' | 'season'>, events: Pick<CalendarEvent, 'id' | 'type' | 'title' | 'date'>[]): { title: string; sub: string } {
  const shows = contractConcerts(c, events);
  const role = [c.position, c.season].filter(Boolean).join(' · ');
  return shows.length
    ? { title: shows.map(e => `${e.title || 'Concert'}, ${formatDate(e.date, { weekday: 'short', month: 'short', day: 'numeric' })}`).join('; '), sub: role }
    : { title: role, sub: '' };
}

/** The cards in order: newest first (its last concert, else its start
 *  date), and a cancelled one always after every live one. */
export function contractOrder<C extends Pick<Contract, 'eventIds' | 'startDate' | 'status'>>(
  contracts: C[], events: Pick<CalendarEvent, 'id' | 'type' | 'title' | 'date'>[],
): C[] {
  const when = (c: C) => contractConcerts(c, events).at(-1)?.date ?? c.startDate ?? '';
  return [...contracts].sort((a, b) => Number(a.status === 'Void') - Number(b.status === 'Void') || when(b).localeCompare(when(a)));
}

/** The header's chair line: "Flute 2" for a wind, brass or percussion chair
 *  (as the parts are labelled), "Violin 1 · Stand 2, inside" for strings. */
export function chairLine(p: Pick<Personnel, 'section' | 'instrument' | 'seat'>): string {
  const sec = p.section || p.instrument || '';
  const seat = seatLabel(p);
  return /^Part \d+$/.test(seat) ? `${sec} ${p.seat}`.trim() : [sec, seat].filter(Boolean).join(' · ');
}

/** On a file printed for several chairs ("Horn 1-2-3-4"), the one this player
 *  plays: "Horn 3". '' for a one-chair file, or when it cannot be told (a
 *  change stored under the whole file's label). Same reading as pieceParts:
 *  a change for the chair first, then the seat that gave them the part. */
export function chairOnFile(label: string, seat: PlayerSeat | undefined, changes: Pick<MemberPartChange, 'label' | 'mine'>[] = []): string {
  const chairs = partChairs(label);
  if (chairs.length < 2) return '';
  const given = chairs.find(ch => changes.some(x => x.label === ch && x.mine));
  if (given) return given;
  if (changes.some(x => x.label === label)) return ''; // the whole file was given or taken
  return (seat && chairs.find(ch => !changes.some(x => x.label === ch) && partIsMine({ label: ch }, seat))) || '';
}

/** "ET": the org's time zone, said once on the Next call. The generic name
 *  only when it is an abbreviation ("ET", "MST"); a long one ("France Time")
 *  falls back to the short name ("GMT+1"). '' if the browser cannot name it. */
export function zoneName(timeZone: string, at = new Date()): string {
  for (const timeZoneName of ['shortGeneric', 'short'] as const) {
    try {
      const z = new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName }).formatToParts(at).find(x => x.type === 'timeZoneName')?.value;
      if (z && (timeZoneName === 'short' || z.length <= 4)) return z;
    } catch { /* an older browser without shortGeneric, or no such zone */ }
  }
  return '';
}

/**
 * The concert book (#concert-book; Grant, 2026-12-19: "If I didn't know what
 * it was I wouldn't know to use that to see every piece"). ONE set of words
 * for it wherever it opens: the Next call card, the stage card on concert
 * night, My parts, and the reader's title. "Part book" told a player nothing;
 * "All my music" says what is in it. A conductor's book is their scores.
 */
export function bookWords(o: { scores?: boolean; rehearsal?: boolean }): { name: string; open: string; busy: string; line: string; order: string } {
  const what = o.scores ? 'scores' : 'music';
  const order = o.rehearsal ? 'rehearsal order' : 'concert order';
  return {
    name: `All my ${what}`,
    open: `Open all my ${what}`,
    busy: `Getting your ${what} ready…`,
    line: o.rehearsal
      ? 'Every piece on this rehearsal, in the order you rehearse them, as one book: turn the page to reach the next piece.'
      : `Every piece you play on this concert, in ${order}, as one book: turn the page to reach the next piece.`,
    order,
  };
}

/** One line of a book's contents, in its order: a part (and whether this device holds it), or a TACET page. */
export type BookRow = { key: string; pieceTitle: string; label?: string; state: 'saved' | 'updated' | 'missing' | 'tacet' };

/** What is in a book before it opens (#concert-book). `stateOf` answers for the copy this device keeps. */
export function bookRows<P extends { path: string; label: string }>(
  entries: readonly BookEntry<P>[],
  stateOf: (part: P) => 'saved' | 'updated' | 'missing',
): BookRow[] {
  return entries.map((e, i) => ('part' in e
    ? { key: e.part.path, pieceTitle: e.pieceTitle, label: e.part.label, state: stateOf(e.part) }
    : { key: `tacet:${i}:${e.pieceTitle}`, pieceTitle: e.pieceTitle, state: 'tacet' as const }));
}

/** The contents by piece: a piece with two of my parts (a double) is one line, its parts side by side.
 *  `from`: the book entry the piece starts at (rows and entries are one to one), so a tap opens the book there. */
export function bookPieces(rows: readonly BookRow[]): { key: string; from: number; pieceTitle: string; tacet: boolean; parts: BookRow[] }[] {
  const out: { key: string; from: number; pieceTitle: string; tacet: boolean; parts: BookRow[] }[] = [];
  rows.forEach((r, i) => {
    const last = out[out.length - 1];
    if (last && !last.tacet && r.state !== 'tacet' && last.pieceTitle === r.pieceTitle) last.parts.push(r);
    else out.push({ key: r.key, from: i, pieceTitle: r.pieceTitle, tacet: r.state === 'tacet', parts: r.state === 'tacet' ? [] : [r] });
  });
  return out;
}

/** Where a program piece starts in its concert's book: the entry of the player's
 *  first part of it (a double starts at its first part), or undefined when the
 *  book holds no part of it (a tacet, no part for their chair, nothing posted). */
export function bookStart(entries: readonly BookEntry<unknown>[], pieceId: string): number | undefined {
  const i = entries.findIndex(e => 'part' in e && e.pieceId === pieceId);
  return i < 0 ? undefined : i;
}

/** "4 pieces, in concert order": pieces, not parts; a TACET page is a piece too. */
export function bookCount(rows: readonly BookRow[], order: string): string {
  const n = bookPieces(rows).length;
  return `${n === 1 ? '1 piece' : `${n} pieces`}, in ${order}`;
}

/** The pieces in a book, named in a row under its button where there is no room for the list.
 *  `from`: the book entry each starts at, so a tapped name opens the book there (as My parts' list does). */
export const bookPreview = (rows: readonly BookRow[]): { key: string; from: number; name: string }[] =>
  bookPieces(rows).map(p => ({ key: p.key, from: p.from, name: p.tacet ? `${p.pieceTitle} (tacet)` : p.pieceTitle }));

/** A TACET page's line in the contents: the page the book shows there. */
export const TACET_ROW = 'Tacet: the orchestra does not play it';

/** A note that only repeats the Cancelled tag beside it adds nothing. */
export const noteRepeatsTag = (note: string | undefined, tag: string): boolean =>
  (note ?? '').trim().replace(/[.!]+$/, '').toLowerCase() === tag.toLowerCase();

/** Sign out asks first, and Cancel keeps everything: the parts are deleted
 *  only once the session has really ended (AuthGate's auth listener), never
 *  before the question. Saying so when there are parts to lose. */
export const signOutQuestion = (savedParts: number, waitingPictures = 0): string =>
  (waitingPictures > 0
    ? `Sign out? ${waitingPictures === 1 ? '1 picture on your parts has' : `${waitingPictures} pictures on your parts have`} not reached the Hub yet, and signing out deletes ${waitingPictures === 1 ? 'it' : 'them'} from this device. Cancel, and sign out once you have a signal.`
    : 'Sign out?') + (savedParts > 0 ? `${waitingPictures > 0 ? ' Saved parts' : ' Parts saved on this device'} will be removed.` : '');

/** A non-OK memberPart answer, carrying the Hub's words. A 5xx is the Hub
 *  failing: a part kept on this device still opens (CLAUDE.md #parts-reader),
 *  and with none the player reads the Hub's words. A 4xx is the Hub saying no
 *  (PartRefused: not yours, not posted any more, too large, sign in again):
 *  its words, and no saved-copy fallback. "Check your internet" is only for a
 *  request that never got an answer (PART_NO_SIGNAL). */
export class PartUnavailable extends Error {}
export class PartRefused extends PartUnavailable {}
export const partAnswerError = (status: number, body: unknown): PartUnavailable =>
  status >= 400 && status < 500 ? new PartRefused(partRefusal(body)) : new PartUnavailable(partRefusal(body));
export const PART_NO_SIGNAL = 'That part did not open. Check your internet, or tell the office.';
export const BOOK_NO_SIGNAL = 'All your music for this call did not open. Check your internet, or tell the office.';

/** memberPart refuses as `{ ok: false, message }` (not yours, not posted any
 *  more, too large, sign in again): its own words, bounded. An answer with no
 *  words (a gateway page) still never blames the player's connection. */
export function partRefusal(body: unknown): string {
  const m = (body as { message?: unknown } | null)?.message;
  return typeof m === 'string' && m.trim()
    ? m.trim().slice(0, 200)
    : 'The Hub did not send that part. Try again in a moment, or tell the office.';
}

/** "Print or save a copy" (the agreement, section 12: either party may print
 *  a copy from the Hub). Sent, Signed and Countersigned only: a Draft never
 *  reaches a player, and a Void one was replaced. */
export const canPrintContract = (c: Pick<Contract, 'status'>) =>
  c.status === 'Sent' || c.status === 'Signed' || c.status === 'Countersigned';

/** The forms a player can fill in now, for the player page's Forms card.
 *  Only "Any player with the link": a player has no roster record to pick
 *  their name from, so no other kind of form reaches them. Published, not
 *  closed, not past its deadline (signupIsOpen, the public list's own test).
 *  Soonest deadline first; a form with no deadline last. */
export function playerForms<F extends Pick<SignupForm, 'audienceMode' | 'publishAt' | 'closed' | 'deadline'>>(
  forms: F[], today: string, now: number,
): F[] {
  return forms
    .filter(f => f.audienceMode === 'open' && signupIsOpen(f, today, now))
    .sort((a, b) => (a.deadline ?? '9999-12-31').localeCompare(b.deadline ?? '9999-12-31'));
}

/* The Home Screen steps (InstallCoach.tsx), here so that file exports only
   its component. */
const DISMISSED_KEY = 'hub.installCoach.dismissed';

/** The player hid the steps on this device (cleared by "Using the Hub on your phone"). */
export function coachDismissed(): boolean {
  try { return localStorage.getItem(DISMISSED_KEY) === '1'; } catch { return false; }
}
export function setCoachDismissed(on: boolean): void {
  try { if (on) localStorage.setItem(DISMISSED_KEY, '1'); else localStorage.removeItem(DISMISSED_KEY); } catch { /* private mode */ }
}

/**
 * The device and browser a part was opened on, for the office's activity log
 * (#part-open-device): "iPad (iPadOS 18.2), Safari 18.2, Home Screen app".
 * The family and version only, never the whole user-agent string. An iPad
 * that says it is a Mac is told by its touch screen (platform.ts); there the
 * system's version is not given, and Safari's stands in for it.
 */
export function deviceWords(ua: string, touchPoints: number, installed: boolean): string {
  const v = (re: RegExp) => ua.match(re)?.[1]?.replace(/_/g, '.') ?? '';
  const ipad = /iPad/.test(ua) || (/Macintosh/.test(ua) && touchPoints > 1);
  const iphone = !ipad && /iPhone|iPod/.test(ua);
  const android = /Android/.test(ua);
  const device = ipad ? 'iPad' : iphone ? 'iPhone' : android ? (/Mobile/.test(ua) ? 'Android phone' : 'Android tablet')
    : /Macintosh/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : /CrOS/.test(ua) ? 'Chromebook' : /Linux/.test(ua) ? 'Linux' : 'Other device';
  const os = ipad || iphone ? v(/ OS (\d+_\d+)/) : android ? v(/Android (\d+(?:\.\d+)?)/) : '';
  const named = (name: string, re: RegExp) => `${name} ${v(re)}`.trim();
  const browser = /CriOS\//.test(ua) ? named('Chrome', /CriOS\/(\d+)/) : /FxiOS\//.test(ua) ? named('Firefox', /FxiOS\/(\d+)/)
    : /Edg(?:iOS|A)?\//.test(ua) ? named('Edge', /Edg(?:iOS|A)?\/(\d+)/) : /SamsungBrowser\//.test(ua) ? named('Samsung Internet', /SamsungBrowser\/(\d+)/)
      : /Firefox\//.test(ua) ? named('Firefox', /Firefox\/(\d+)/) : /Chrome\//.test(ua) ? named('Chrome', /Chrome\/(\d+)/)
        : /Safari\//.test(ua) ? named('Safari', /Version\/(\d+(?:\.\d+)?)/) : '';
  return [`${device}${os ? ` (${ipad ? 'iPadOS' : iphone ? 'iOS' : 'Android'} ${os})` : ''}`, browser, installed ? 'Home Screen app' : ''].filter(Boolean).join(', ');
}
export const thisDevice = (): string => deviceWords(navigator.userAgent, navigator.maxTouchPoints,
  window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true);

/** An iPhone or iPad in a browser tab: a tab and the Home Screen app each keep their own stored parts, so the download belongs in the app. */
export const homeScreenFirst = (): boolean => coachApplies() && detectPlatform() === 'ios';

/** What stopped "Download for this concert", in the player's words. `left`: parts still to come. */
export const DOWNLOAD_NOT_KEPT = 'This device could not store the part (private browsing, or it is full).';
export const downloadStopped = (left: number): string =>
  `The download stopped with ${left === 1 ? '1 part' : `${left} parts`} to go. Check your internet and tap it again: it carries on from here.`;
export const downloadUnchecked = (n: number): string =>
  `${n === 1 ? '1 part' : `${n} parts`} on this device ${n === 1 ? 'does' : 'do'} not match the posted copy. Tap it again; if it says this again, tell the office.`;

/** The steps apply only to a phone in a browser tab, not the Home Screen app or a computer. */
export function coachApplies(): boolean {
  const installed = window.matchMedia('(display-mode: standalone)').matches
    || (navigator as { standalone?: boolean }).standalone === true;
  return !installed && detectPlatform() !== 'desktop';
}
