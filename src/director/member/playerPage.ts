import { formatDate, formatTime, formatTimeRange, toDateStr } from '../utils';
import { contractTotalCents, formatCents, paidCents, payState } from '../personnel/contractMoney';
import type { CalendarEvent, Contract, Payment } from '../types';
import { isOver } from '../../shared/memberView';
import { signupIsOpen } from '../../shared/signupEligibility';
import type { SignupForm } from '../types';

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
export const isCancelled = (e: CalendarEvent) => e.status === 'Cancelled';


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
  if (c.status === 'Void') return { pill: 'Void', line: 'Replaced; nothing is owed on this one.' };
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

/** Paid in full (with the day the last payment was made), part paid, or what
 *  has been paid against an unknown total. The total test is payState's. */
function payWords(c: Contract, payments: Pick<Payment, 'amountCents' | 'paidOn'>[]): string {
  const paid = paidCents(payments);
  const total = contractTotalCents(c);
  const state = payState(c, payments);
  const last = payments.reduce((d, p) => (p.paidOn > d ? p.paidOn : d), '');
  const on = last ? ` on ${formatDate(last, { month: 'long', day: 'numeric', year: 'numeric' })}` : '';
  if (state === 'paid') return `Paid in full: ${formatCents(paid)}${on}`;
  if (state === 'part' && total != null) return `Part paid: ${formatCents(paid)} of ${formatCents(total)}`;
  return paid > 0 ? `Paid ${formatCents(paid)} so far` : 'Not paid yet';
}

/** Sign out asks first, and Cancel keeps everything: the parts are deleted
 *  only once the session has really ended (AuthGate's auth listener), never
 *  before the question. Saying so when there are parts to lose. */
export const signOutQuestion = (savedParts: number): string =>
  savedParts > 0 ? 'Sign out? Parts saved on this phone will be removed.' : 'Sign out?';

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
export const PART_NO_SIGNAL = 'That part did not open. Check your internet, or tell the librarian.';
export const BOOK_NO_SIGNAL = 'That part book did not build. Check your internet, or tell the librarian.';

/** memberPart refuses as `{ ok: false, message }` (not yours, not posted any
 *  more, too large, sign in again): its own words, bounded. An answer with no
 *  words (a gateway page) still never blames the player's connection. */
export function partRefusal(body: unknown): string {
  const m = (body as { message?: unknown } | null)?.message;
  return typeof m === 'string' && m.trim()
    ? m.trim().slice(0, 200)
    : 'The Hub did not send that part. Try again in a moment, or tell the librarian.';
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
