/**
 * The player page's call list and contract words (playerPage.ts). Run:
 *   npx tsx --import ./scripts/vite-defines-shim.mjs src/director/member/playerPage.selfcheck.ts
 *
 * Pins: a cancelled call stays on the page and never becomes "Next call"; a
 * cancellation before the next call (tonight's) is shown above it; a call that
 * ended earlier today drops off; parts and requests get live calls only; a
 * moved call says what it was, and only what changed (a time or room that was
 * blank says so); a time is labelled when there is a call time; and a contract
 * says nothing about pay until it is signed.
 */
import { readFileSync } from 'node:fs';
import { callPlan, callTimes, contractWords, isChanged, wasLine } from './playerPage';
import type { CalendarEvent, Contract } from '../types';

let failures = 0;
const check = (c: unknown, m: string) => { if (!c) { failures++; console.error(`  ✗ ${m}`); } };

const ev = (id: string, date: string, more: Partial<CalendarEvent> = {}): CalendarEvent =>
  ({ id, type: 'Rehearsal', ensembleIds: ['orchestra'], date, startTime: '19:00', endTime: '21:30', location: 'Rehearsal Hall', status: 'Scheduled', ...more }) as CalendarEvent;

// ── Calls: cancelled ones stay, "Next call" skips them ──
const tonightOff = ev('a', '2026-12-10', { status: 'Cancelled', changeNote: 'The hall flooded.' });
const fri = ev('b', '2026-12-11');
const satOff = ev('c', '2026-12-12', { status: 'Cancelled' });
const sun = ev('d', '2026-12-13', { type: 'Concert', callTime: '18:30', startTime: '19:30' });
const plan = callPlan([tonightOff, fri, satOff, sun]);
check(plan.next?.id === 'b', 'next call skips a cancelled one');
check(plan.ahead.map(e => e.id).join() === 'a', 'tonight\'s cancellation is shown above the next call');
check(plan.after.map(e => e.id).join() === 'c,d', 'a later cancellation stays in the list, in date order');
check(plan.live.map(e => e.id).join() === 'b,d', 'parts and requests get live calls only');
const allOff = callPlan([tonightOff, satOff]);
check(!allOff.next && allOff.ahead.length === 2 && allOff.live.length === 0, 'with every call cancelled, all of them still show');
check(callPlan([fri, sun]).ahead.length === 0, 'nothing cancelled, nothing above the next call');
check(callPlan(Array.from({ length: 9 }, (_, i) => ev(`x${i}`, `2026-12-${11 + i}`))).after.length === 5, 'five calls after the next one, as before');
// Today, after the call is over: it drops, cancelled or not.
const early = ev('t1', '2026-12-10', { startTime: '10:00', endTime: '12:00' });
const earlyOff = ev('t0', '2026-12-10', { startTime: '09:00', endTime: '09:30', status: 'Cancelled' });
const evening = ev('t2', '2026-12-10', { startTime: '19:00', endTime: '21:30' });
const at13 = callPlan([earlyOff, early, evening, fri], '2026-12-10', '13:00');
check(at13.next?.id === 't2' && at13.ahead.length === 0, 'at 1 PM, the call that ended at noon and the cancelled morning one are gone');
check(callPlan([early, evening], '2026-12-10', '11:00').next?.id === 't1', 'a call under way is still next');
check(callPlan([evening, fri], '2026-12-10', '21:30').next?.id === 'b', 'at its end time, a call is over');
check(callPlan([ev('s', '2026-12-10', { startTime: '08:00', endTime: undefined })], '2026-12-10', '09:00').live.length === 0, 'with no end, the start decides');
check(callPlan([ev('u', '2026-12-10', { startTime: undefined, endTime: undefined })], '2026-12-10', '23:00').next?.id === 'u', 'a call with no time stays all day');
check(callPlan([early], '2026-12-09', '13:00').next?.id === 't1', 'only today is checked against the clock');

// ── Times: labelled when there is a call time ──
check(callTimes(sun) === 'Call 6:30 PM · Starts 7:30 PM', `concert times are labelled (${callTimes(sun)})`);
check(callTimes(fri) === '7:00 PM – 9:30 PM', `a rehearsal with no call keeps its range (${callTimes(fri)})`);
check(callTimes({ callTime: '18:00' }) === 'Call 6:00 PM', 'a call time alone still says Call');

// ── Changed: only what differs ──
const moved = ev('m', '2026-12-11', { startTime: '18:00', endTime: '20:30', location: 'Fellowship Hall',
  changeNote: 'Earlier, and next door.', changeFrom: { status: 'Scheduled', startTime: '19:00', endTime: '21:30', location: 'Rehearsal Hall' } });
check(wasLine(moved) === 'Was 7:00 PM – 9:30 PM · Rehearsal Hall', `a moved call says its old time and place (${wasLine(moved)})`);
check(isChanged(moved), 'a moved call is marked Changed');
const roomOnly = ev('r', '2026-12-11', { location: 'Studio B', changeFrom: { status: 'Scheduled', startTime: '19:00', endTime: '21:30', location: 'Rehearsal Hall' } });
check(wasLine(roomOnly) === 'Was Rehearsal Hall', `only the room moved, only the room is named (${wasLine(roomOnly)})`);
const dayMoved = ev('d2', '2026-12-12', { changeFrom: { status: 'Scheduled', date: '2026-12-11', startTime: '19:00', endTime: '21:30', location: 'Rehearsal Hall' } });
check(wasLine(dayMoved).startsWith('Was ') && wasLine(dayMoved).includes('11'), `a call moved to another day names the old day (${wasLine(dayMoved)})`);
const combined = ev('k', '2026-12-11', { changeFrom: { status: 'Scheduled', startTime: '19:00', endTime: '21:30', location: 'Rehearsal Hall', ensembleIds: ['orchestra'], sharedBlock: false } });
check(wasLine(combined) === '' && !isChanged(combined), 'a combine that kept the time and room is not a change');
const noEnd = ev('e', '2026-12-11', { startTime: '18:00', changeFrom: { status: 'Scheduled', startTime: '19:00', location: 'Rehearsal Hall' } });
check(wasLine(noEnd) === 'Was 7:00 PM', `an old time with no end prints the start only (${wasLine(noEnd)})`);
const roomAdded = ev('ra', '2026-12-11', { location: 'Studio B', changeFrom: { status: 'Scheduled', startTime: '19:00', endTime: '21:30' } });
check(wasLine(roomAdded) === 'Was no room set' && isChanged(roomAdded), `a room set where there was none is Changed (${wasLine(roomAdded)})`);
const timeAdded = ev('ta', '2026-12-11', { location: 'Rehearsal Hall', changeFrom: { status: 'Scheduled', location: 'Rehearsal Hall' } });
check(wasLine(timeAdded) === 'Was no time set' && isChanged(timeAdded), `a time set where there was none is Changed (${wasLine(timeAdded)})`);
const emptyRoom = ev('er', '2026-12-11', { location: '', changeFrom: { status: 'Scheduled', startTime: '19:00', endTime: '21:30' } });
check(!isChanged(emptyRoom), 'a blank room and no room read the same');
check(isChanged(ev('n', '2026-12-11', { changeNote: 'Bring the new Fledermaus parts.' })), 'a note alone marks a call Changed');
check(!isChanged(tonightOff), 'a cancelled call is Cancelled, not Changed');
check(!isChanged(fri), 'an untouched call is not marked');

// ── Contract: nothing about pay until signed ──
const k = (status: Contract['status'], more: Partial<Contract> = {}) =>
  ({ id: 'c1', personnelId: 'p', status, position: 'Flute 2', baseRateCents: 40000, baseRateBasis: 'flat', ...more }) as unknown as Contract;
const sent = contractWords(k('Sent'), []);
check(sent.pill === 'Sent to you' && sent.line === 'Sent by the office. They will tell you how to sign.', 'a Sent contract says the office will say how to sign');
check(!/paid/i.test(sent.line) && !/paid/i.test(sent.pill), 'a Sent contract says nothing about being paid');
check(contractWords(k('Signed'), []).line === 'Not paid yet', 'signed, nothing paid');
check(contractWords(k('Signed'), [{ amountCents: 10000 }]).line === 'Paid $100.00 of $400.00', `signed, part paid (${contractWords(k('Signed'), [{ amountCents: 10000 }]).line})`);
check(contractWords(k('Countersigned'), [{ amountCents: 40000 }]).line === 'Paid in full: $400.00', 'paid in full');
check(contractWords(k('Countersigned'), []).pill === 'Signed by both', 'the office word is not shown to a player');
const noTotal = k('Signed', { baseRateCents: undefined });
check(contractWords(noTotal, []).line === 'Not paid yet', 'a signed contract with no total never says "once it is signed"');
check(contractWords(noTotal, [{ amountCents: 5000 }]).line === 'Paid $50.00 so far', 'a signed contract with no total still shows what was paid');
check(contractWords(k('Void'), []).line.startsWith('Replaced'), 'a void contract is unchanged');

// ── The page asks the roll's own rule WITH the events, so a concert-only
// contract also calls the player to that concert's rehearsals and dress ──
const app = readFileSync(new URL('./MemberApp.tsx', import.meta.url), 'utf8');
check(/calledIds\(contracts, e, events\)/.test(app), 'MemberApp passes the events to calledIds (rehearsals of a concert-only contract)');

if (failures) { console.error(`playerPage self-check: ${failures} failed`); process.exit(1); }
console.log('playerPage self-check OK');
