import { formatDate, formatTime, formatTimeRange } from '../utils';
import { contractTotalCents, formatCents, paidCents, payState } from '../personnel/contractMoney';
import type { CalendarEvent, Contract, Payment } from '../types';

/**
 * The words and the order of the player page (MemberApp.tsx), kept here so
 * playerPage.selfcheck.ts can pin them.
 *
 * Calls (the player's coming services): a cancelled call STAYS on the page,
 * struck through, with the office's note, because a call that just vanishes
 * reads as "the page is broken" or, worse, "I was dropped". "Next call" is the
 * first call that is still on; any cancelled call before it (tonight's, most
 * often) is shown above it. Parts and Requests read `live` only.
 */
export const isCancelled = (e: CalendarEvent) => e.status === 'Cancelled';

/** Over already: today, and its end (or its start, with no end) is behind the
 *  clock. `now` is the device's "HH:MM". A call with no time stays all day. */
export const isOver = (e: CalendarEvent, today: string, now: string) =>
  e.date === today && !!(e.endTime || e.startTime) && (e.endTime || e.startTime)! <= now;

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

/** The contract card's pill and its one line about money. A player sees only
 *  Sent, Signed, Countersigned and Void (memberView.ts). Nothing about being
 *  paid until it is signed: the player cannot sign in the Hub, and "Paid once
 *  it is signed" read as a step they were missing. */
export function contractWords(c: Contract, payments: Pick<Payment, 'amountCents'>[]): { pill: string; line: string } {
  if (c.status === 'Void') return { pill: 'Void', line: 'Replaced; nothing is owed on this one.' };
  if (c.status !== 'Signed' && c.status !== 'Countersigned') {
    return { pill: 'Sent to you', line: 'Sent by the office. They will tell you how to sign.' };
  }
  const pill = c.status === 'Countersigned' ? 'Signed by both' : 'Signed';
  const paid = paidCents(payments);
  const total = contractTotalCents(c);
  // payState is null for a signed contract only when its total is unknown.
  const state = payState(c, payments);
  if (state === 'paid') return { pill, line: `Paid in full: ${formatCents(paid)}` };
  if (state === 'part' && total != null) return { pill, line: `Paid ${formatCents(paid)} of ${formatCents(total)}` };
  return { pill, line: paid > 0 ? `Paid ${formatCents(paid)} so far` : 'Not paid yet' };
}
