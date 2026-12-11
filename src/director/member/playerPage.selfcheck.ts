/**
 * The player page's call list and contract words (playerPage.ts). Run:
 *   npx tsx --import ./scripts/vite-defines-shim.mjs src/director/member/playerPage.selfcheck.ts
 *
 * Pins: a cancelled call stays on the page and never becomes "Next call"; a
 * cancellation before the next call (tonight's) is shown above it; a call that
 * ended earlier today drops off; parts and requests get live calls only; a
 * moved call says what it was, and only what changed (a time or room that was
 * blank says so); a time is labelled when there is a call time; and a contract
 * says nothing about pay until a payment is recorded, then follows the
 * payments whatever its status. A Sent contract with its agreement is
 * accepted on the page (#contract-accept); one without says so.
 * The Forms card lists only open "Any player with the link" forms.
 */
import { readFileSync } from 'node:fs';
import { PART_NO_SIGNAL, PartRefused, PartUnavailable, callPlan, callTimes, canPrintContract, contractWords, isChanged, partAnswerError, partRefusal, playerForms, readyFacts, signOutQuestion, stageTimes, wasLine } from './playerPage';
import type { CalendarEvent, Contract, SignupForm } from '../types';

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

// ── Contract: nothing about pay until a payment is recorded ──
const k = (status: Contract['status'], more: Partial<Contract> = {}) =>
  ({ id: 'c1', personnelId: 'p', status, position: 'Flute 2', baseRateCents: 40000, baseRateBasis: 'flat', ...more }) as unknown as Contract;
const sent = contractWords(k('Sent', { termsText: 'The agreement.' }), []);
check(sent.pill === 'Sent to you' && sent.line === 'Read the agreement below, then tap “I accept” to sign it.', 'a Sent contract with its agreement asks them to read it and accept');
check(!/paid/i.test(sent.line) && !/paid/i.test(sent.pill) && !sent.note, 'a Sent contract says nothing about being paid');
for (const termsText of [undefined, '', '  \n ']) {
  const bare = contractWords(k('Sent', { termsText }), []);
  check(bare.line.startsWith('The office has not attached the agreement yet.') && !/accept/i.test(bare.line), `a Sent contract with no agreement says so, and offers nothing to accept (${JSON.stringify(termsText)})`);
}
const at = new Date(2026, 11, 10, 15, 30).getTime();
const accepted = contractWords(k('Signed', { signedAt: at }), []);
check(accepted.note === 'You accepted it on December 10, 2026. The office will sign it too.', `signed, waiting on the office: when they accepted, and what comes next (${accepted.note})`);
check(contractWords(k('Signed'), []).note === 'You accepted it. The office will sign it too.', 'no date stored: no date invented');
check(!contractWords(k('Countersigned', { signedAt: at }), []).note, 'signed by both: nothing left to wait for');
check(![contractWords(k('Sent', { termsText: 'x' }), []), accepted].some(w => /countersign/i.test(`${w.line} ${w.note ?? ''}`)), 'the office word "countersign" is not shown to a player');
check(contractWords(k('Signed'), []).line === 'Not paid yet', 'signed, nothing paid');
check(contractWords(k('Signed'), [{ amountCents: 10000, paidOn: '2026-12-01' }]).line === 'Part paid: $100.00 of $400.00', `signed, part paid (${contractWords(k('Signed'), [{ amountCents: 10000, paidOn: '2026-12-01' }]).line})`);
const full = contractWords(k('Countersigned'), [{ amountCents: 10000, paidOn: '2026-12-09' }, { amountCents: 30000, paidOn: '2026-11-20' }]).line;
check(full === 'Paid in full: $400.00 on December 9, 2026', `paid in full, on the day of the last payment (${full})`);
// The words follow the payments, whatever the status: a Sent contract the
// office (or the sheet) recorded a payment on says so, and never "once it is signed".
for (const [pays, want] of [
  [[{ amountCents: 40000, paidOn: '2026-12-09' }], 'Paid in full: $400.00 on December 9, 2026'],
  [[{ amountCents: 15000, paidOn: '2026-12-09' }], 'Part paid: $150.00 of $400.00'],
] as const) {
  for (const termsText of ['The agreement.', '']) {
    const w = contractWords(k('Sent', { termsText }), [...pays]);
    check(w.note === want && w.pill === 'Sent to you', `a Sent contract with a payment says what was paid (${w.note})`);
    check(!/once it is signed/i.test(`${w.line} ${w.note}`), 'a paid player never reads "once it is signed"');
  }
}
check(contractWords(k('Countersigned'), []).pill === 'Signed by both', 'the office word is not shown to a player');
const noTotal = k('Signed', { baseRateCents: undefined });
check(contractWords(noTotal, []).line === 'Not paid yet', 'a signed contract with no total never says "once it is signed"');
check(contractWords(noTotal, [{ amountCents: 5000, paidOn: '2026-12-01' }]).line === 'Paid $50.00 so far', 'a signed contract with no total still shows what was paid');
check(contractWords(k('Void'), []).line.startsWith('Replaced'), 'a void contract is unchanged');

// ── The page asks the roll's own rule WITH the events, so a concert-only
// contract also calls the player to that concert's rehearsals and dress ──
const app = readFileSync(new URL('./MemberApp.tsx', import.meta.url), 'utf8');
check(/calledIds\(contracts, e, events\)/.test(app), 'MemberApp passes the events to calledIds (rehearsals of a concert-only contract)');
// ── My parts is the memberPart guard's own answer (#parts-guard): the same
// pieceParts over the same calls, in the same events window ──
check(/return pieceParts\(view, p, on\)/.test(app) && /parts: partsOn\(p, calls\)/.test(app) && !/partsForPlayer|concertSeats|playerSeats/.test(app),
  'My parts asks pieceParts (partAllowed\'s rule) over every call, and nothing of its own');
check(/partBookEntries\(program, new Map\(program\.map\(p => \[p\.id, partsOn\(p, \[c\]\)\]\)\)\)/.test(app) && /const program = concertPieces\(pieces, c\);/.test(app),
  'a concert\'s part book asks pieceParts for that concert alone (a part change governs its own concert)');
check(/const \{ today, now: nowAt \} = orgClock\(ORG\.timezone\);/.test(app) && !/todayStr|toTimeString|new Date\(\)\.get(Hours|Minutes)/.test(app)
  && /import \{ isOver \} from '\.\.\/\.\.\/shared\/memberView';/.test(readFileSync(new URL('./playerPage.ts', import.meta.url), 'utf8')),
  'the page keeps the org\'s clock (orgClock) and memberPart\'s isOver, as the guard does');
check(/const until = useMemo\(\(\) => callsUntil\(today\), \[today\]\);/.test(app) && /useEvents\(\{ from: today, to: until \}\)/.test(app), 'the page reads its calls in callsUntil\'s window, as memberPart does');

// ── "I accept" (#contract-accept): the page sends what it showed, and a
// contract the office changed meanwhile is shown again, not signed ──
check(/endpoint\('memberContractAccept'\)/.test(app) && /seen: termsSeen\(c as unknown as Record<string, unknown>\)/.test(app), 'the page sends the terms it showed (termsSeen) to memberContractAccept');
check(/if \(res\.status === 409\) reload\(\);/.test(app), 'a 409 (the office changed it) reloads the contract');
check(/resolveContractTokens\(c\.termsText, c, ORG\.orgFullName\)/.test(app), 'the agreement is the office\'s own text with its figures filled in');
check(/disabled=\{!!preview/.test(app), 'the staff Musician view cannot accept for a player');

// ── "Print or save a copy" (agreement section 12): Sent, Signed and
// Countersigned only, and the printed page is the staff sheet itself, drawn
// from the projected contract the page already holds ──
for (const s of ['Sent', 'Signed', 'Countersigned'] as const) check(canPrintContract({ status: s }), `${s} can be printed`);
for (const s of ['Draft', 'Void'] as const) check(!canPrintContract({ status: s }), `${s} is not offered for print`);
check(/canPrintContract\(c\) && \(/.test(app) && /<ContractPrintSheet contract=\{c\} \/>/.test(app), 'the player page prints ContractPrintSheet behind canPrintContract');
check(/printViaPopup\(/.test(app) && /className="dir-signup-print-host"/.test(app), 'the copy prints through printViaPopup from an off-screen host');

// ── Sign out (the pre-invitation review): asked first, in plain words, and
// the page itself deletes nothing, so Cancel (here or AuthGate's own
// question) keeps every saved part ──
check(signOutQuestion(2) === 'Sign out? Parts saved on this phone will be removed.', 'with parts saved, the question says they go');
check(signOutQuestion(0) === 'Sign out?', 'with none saved, it still asks');
const leaveFn = app.slice(app.indexOf('function leave()'), app.indexOf('function leave()') + 400);
check(/if \(!window\.confirm\(signOutQuestion\(saved\.length\)\)\) return;\s*signOut\(\);/.test(leaveFn), 'leave() asks before it signs out, and stops on Cancel');
check(!/clearParts/.test(app), 'the player page never deletes parts itself (AuthGate does, once the session has ended)');
check(/className="dir-header-icon-btn dir-member-signout"[^>]*>\s*<LogOut size=\{18\} aria-hidden \/> <span>\{preview \? 'Back' : 'Sign out'\}<\/span>/.test(app), 'Sign out is labelled in words beside its icon');

// ── A refused part says why (memberPart's own words); only a request that
// got no answer says "check your internet" ──
check(partRefusal({ ok: false, message: 'That part is not yours. Ask the librarian if it should be.' }) === 'That part is not yours. Ask the librarian if it should be.', 'a 403 shows the function\'s words');
check(partRefusal({ message: '  That part is not posted any more. ' }) === 'That part is not posted any more.', 'a 404 shows the function\'s words, trimmed');
check(partRefusal({ message: 'x'.repeat(500) }).length === 200, 'a long answer is bounded');
for (const body of [null, {}, { message: '' }, { message: 42 }, '<html>']) {
  check(!/internet|connection|signal/i.test(partRefusal(body)), `an answer with no words never blames the connection (${JSON.stringify(body)})`);
}
check(/internet/i.test(PART_NO_SIGNAL), 'no answer at all still says check your internet');
// 4xx is the Hub saying no; 5xx is the Hub failing, and a kept copy still opens.
for (const s of [400, 401, 403, 404, 413]) check(partAnswerError(s, { message: 'No.' }) instanceof PartRefused, `${s} is a refusal (no saved-copy fallback)`);
for (const s of [500, 502, 503, 504]) {
  const e = partAnswerError(s, null);
  check(!(e instanceof PartRefused) && e instanceof PartUnavailable && !/internet/i.test(e.message), `${s} is not a refusal: the kept copy opens, and with none the words do not blame the connection`);
}
check(/if \(!res\.ok\) throw partAnswerError\(res\.status, await res\.json\(\)\.catch\(\(\) => null\)\);/.test(app), 'a non-OK memberPart answer goes through partAnswerError');
check(/if \(err instanceof PartRefused\) setPartError\(err\.message\);\s*else if \(kept\)/.test(app), 'a refusal is shown before any saved-copy fallback');
check(/setPartError\(err instanceof PartUnavailable \? err\.message : BOOK_NO_SIGNAL\)/.test(app), 'the part book shows the Hub\'s words too');
check(/if \(err instanceof PartRefused\) throw new PartRefused\(`\$\{pieceTitle\}, \$\{part\.label\}: \$\{err\.message\}`\);\s*bytes = kept\?\.bytes;/.test(app), 'in the part book, only a refusal skips the kept copy');
check(/\} else setPartError\(err instanceof PartUnavailable \? err\.message : PART_NO_SIGNAL\);/.test(app), 'a 5xx with nothing kept shows the Hub\'s words, not the connection');
check(app.split('PART_NO_SIGNAL').length === 3, 'the connection wording is used in one place only (no answer, no saved copy)');

// ── "No calls" and "No parts" are answers: they wait for the calendar and
// the library, not only memberHome ──
check(/const callsReady = !!view && !eventsLoading;/.test(app) && /const partsReady = callsReady && !piecesLoading;/.test(app), 'ready means memberHome AND the events (and, for parts, the library) answered');
check(/\{!callsReady \? null : !next \?/.test(app) && /\{callsReady && ahead\.map/.test(app), 'the Next call card says nothing until the calls are known');
check(/\{!partsReady \? null : myParts\.length === 0/.test(app), 'My parts says nothing until the parts are known');
check(/\{!partsReady && !error && \(\s*<div className="dir-member-skel"/.test(app), 'the skeleton stays until then');
check(app.split('{!view ? null').length === 2 && /\{!view \? null : contracts\.length === 0/.test(app), 'only the contract (memberHome\'s own answer) waits on memberHome alone');

// ── Office messages: open at the newest message's start, links tappable
// through the app's one linkifier ──
const thread = readFileSync(new URL('../office/ThreadPanel.tsx', import.meta.url), 'utf8');
check(thread.includes('{linkify(m.text)}') && thread.includes("from '../components/Linkify'"), 'a web address in a message is a link (linkify)');
check(!/scrollTop = [^;]*scrollHeight/.test(thread), 'the thread no longer jumps to its very last line');
check(/const newest = box\?\.lastElementChild;/.test(thread) && /box\.scrollTop \+= newest\.getBoundingClientRect\(\)\.top - box\.getBoundingClientRect\(\)\.top/.test(thread), 'it scrolls to where the newest message starts');

// ── Status words that can be read (WCAG AA 4.5:1) ──
const css = readFileSync(new URL('./member.css', import.meta.url), 'utf8');
const lum = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
// Each rule may name several statuses; every selector in it gets the pair.
const pairs = [...css.replace(/\/\*[^]*?\*\//g, '').matchAll(/([^{}]*\.dir-contract-pill[^{}]*)\{ background: (#[0-9a-f]{6}); color: (#[0-9a-f]{6}); \}/g)]
  .flatMap(m => m[1].split(',').map(sel => sel.trim()).filter(Boolean).map(sel => [sel, m[2], m[3]] as const));
const seen = new Set(pairs.flatMap(([sel]) => {
  const st = /^\.dir-member(\[data-dir-theme="dark"\])? \.dir-contract-pill\.(\w+)$/.exec(sel);
  return st ? [`${st[1] ? 'dark' : 'light'}:${st[2]}`] : [];
}));
for (const theme of ['light', 'dark']) for (const st of ['Sent', 'none', 'Signed', 'Countersigned', 'Void']) {
  check(seen.has(`${theme}:${st}`), `${st} has its own ${theme} pair on the player page`);
}
for (const [sel, bg, fg] of pairs) check(ratio(bg, fg) >= 4.5, `${sel} reads at ${ratio(bg, fg).toFixed(2)}:1 (needs 4.5)`);
console.log(`  pill pairs: ${[...new Set(pairs.map(([, bg, fg]) => `${fg} on ${bg} ${ratio(bg, fg).toFixed(2)}:1`))].join('; ')}`);

// ── Concert night's stage card (Grant, 2026-12-11) ──
{
  const t = stageTimes({ callTime: '18:30', startTime: '19:30' });
  check(t.map(x => `${x.label} ${x.time}${x.ampm ? ` ${x.ampm}` : ''}`).join() === 'Call 6:30,Downbeat 7:30 PM', `Call beside Downbeat drops the shared PM (${JSON.stringify(t)})`);
  check(stageTimes({ callTime: '11:30', startTime: '12:30' })[0].ampm === 'AM', 'a Call before noon keeps its AM beside a PM Downbeat');
  check(stageTimes({ startTime: '19:30' }).map(x => x.label).join() === 'Downbeat', 'no call time: the Downbeat alone');
  check(stageTimes({}).length === 0, 'no times: nothing (the card keeps its usual line)');
  const signed = { status: 'Countersigned' as const };
  const piece = (...saved: boolean[]) => ({ posted: true, saved });
  check(readyFacts([signed], [piece(true, true), piece(true)]).join() === 'Contract signed by both,All 3 parts on this phone', 'both facts when both are true');
  check(readyFacts([signed, { status: 'Signed' }], [piece(true)]).join() === 'Your part is on this phone', 'a contract the office has not signed yet: no contract fact');
  check(readyFacts([], [piece(true, false)]).length === 0, 'no contract calling tonight and a part not saved: nothing');
  check(readyFacts([signed], []).join() === 'Contract signed by both', 'no parts on the card: no parts fact');
  check(!readyFacts([signed], [piece(true)]).some(f => /countersign/i.test(f)), 'the office word is not shown to a player');
  // Review of #300: "All" only when it is all. A piece with no parts posted
  // could be one the player plays, so it holds the fact back; a piece posted
  // with nothing for this player (a strings-only number) does not; a tacet
  // piece asks nothing, posted or not.
  check(readyFacts([], [piece(true, true), { posted: false, saved: [] }]).length === 0, 'a program piece with no parts posted: no parts fact');
  check(readyFacts([], [piece(true), piece()]).join() === 'Your part is on this phone', 'a posted piece with no part for this player does not hold the fact back');
  check(readyFacts([], [piece(true, true), { tacet: true, posted: false, saved: [] }]).join() === 'All 2 parts on this phone', 'a tacet piece asks nothing');
  check(readyFacts([], [piece(true), { tacet: true, posted: true, saved: [false] }]).join() === 'Your part is on this phone', 'a tacet piece is never counted, even with a part posted');
  check(readyFacts([], [piece(), piece()]).length === 0, 'no part of the player\'s on the program: no parts fact');
  check(/const stage = tonight\?\.type === 'Concert' \? tonight : undefined;/.test(app), 'the stage is a concert on today\'s date only (a rehearsal day keeps its card)');
  check(/readyFacts\(\s*contracts\.filter\(c => calledIds\(\[c\], stage, events\)\.has\(personnelId\)\),\s*concertPieces\(pieces, stage\)\.map\(p => \(\{\s*tacet: p\.tacet,\s*posted: !!p\.memberParts\?\.some\(m => m\.role === 'part'\),\s*saved: partsOn\(p, \[stage\]\)\.map\(x => \{ const k = keptByPath\.get\(x\.path\); return !!k && !isUpdated\(k, x\.sha256\); \}\),/.test(app),
    'the facts read the contracts calling tonight (calledIds), every piece on tonight\'s program, and the copies kept on this device (current ones only)');
  check(/dir-member-stage' : ''/.test(app) && /className="dir-member-stage-book" onClick=\{\(\) => \{ void openBook\(stageBook\.concert, stageBook\.parts\); \}\}/.test(app), 'the stage card is the Next call card, and its button opens tonight\'s part book');

  // Readability on the stage, from AISO's own Spotlight tokens: each text
  // colour on the navy and over each glow at its strongest.
  const sp = JSON.parse(readFileSync(new URL('../../../config/orgs/aiso.json', import.meta.url), 'utf8')).hub2.spotlight as Record<string, string>;
  const rgb = (hex: string) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
  const hex = (c: number[]) => `#${c.map(v => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
  const over = (rgba: string, base: string) => {
    const [r, g, b, a] = (/rgba\(([^)]+)\)/.exec(rgba)?.[1] ?? '').split(',').map(Number);
    return hex([r, g, b].map((v, i) => a * v + (1 - a) * rgb(base)[i]));
  };
  const mix = (a: string, b: string, p: number) => hex(rgb(a).map((v, i) => p * v + (1 - p) * rgb(b)[i]));
  const grounds = { navy: sp.bg, 'plum glow': over(sp.plumGlow, sp.bg), 'gold glow': over(sp.tealGlow, sp.bg) };
  const texts = { gold: sp.gold, ink: sp.ink, muted: sp.muted };
  for (const [tn, tc] of Object.entries(texts)) for (const [gn, gc] of Object.entries(grounds)) {
    check(!!tc && ratio(tc, gc) >= 4.5, `stage ${tn} on ${gn} reads at ${ratio(tc, gc).toFixed(2)}:1 (needs 4.5)`);
  }
  check(ratio(sp.bg, sp.gold) >= 4.5, `the part book button's navy on gold reads at ${ratio(sp.bg, sp.gold).toFixed(2)}:1`);
  check(ratio(mix(sp.bg, sp.gold, 0.82), sp.gold) >= 4.5, `its "N parts" line reads at ${ratio(mix(sp.bg, sp.gold, 0.82), sp.gold).toFixed(2)}:1`);
  check(/color: color-mix\(in srgb, var\(--hub2-spot-bg\) 82%, var\(--hub2-spot-gold\)\);/.test(css) && /--dir-text-muted: var\(--hub2-spot-muted,/.test(css),
    'member.css paints the pairs measured here');
  // The Next call card's links (Open in Maps, the day-of phone number) read
  // in the text colour on any other day, light and dark; on the stage, gold.
  const look = JSON.parse(readFileSync(new URL('../../../config/orgs/aiso.json', import.meta.url), 'utf8')).hub2;
  check(/\.dir-member-hero-facts > a,\s*\.dir-member-hero-call a \{ color: var\(--dir-text\);/.test(css), 'the phone number on the card takes the page\'s link colour, as Open in Maps does');
  check(/:root\[data-hub2="on"\] body \.dir-member-stage a \{ color: var\(--hub2-spot-gold\); \}/.test(css), 'on the stage, the card\'s links stay gold');
  for (const th of ['light', 'dark'] as const) for (const ground of ['surface', 'bg'] as const) {
    const [fg, bg] = [look[th].ink, look[th][ground]];
    check(ratio(fg, bg) >= 4.5, `card link (${th}) on ${ground} reads at ${ratio(fg, bg).toFixed(2)}:1 (needs 4.5)`);
  }
  console.log(`  stage pairs: worst ${Math.min(...Object.values(texts).flatMap(tc => Object.values(grounds).map(gc => ratio(tc, gc)))).toFixed(2)}:1`);
}

// The parts reader opens hidden under its melt, where its own focus() cannot
// land: its close button is the one the dissolve focuses once it shows.
check(/<button ref=\{closeRef\} data-autofocus /.test(readFileSync(new URL('./PartReader.tsx', import.meta.url), 'utf8')),
  'the reader\'s close button carries data-autofocus (focus lands once the reader shows)');

// ── The crash screen (shared with the school): personnel builds get Home and
// a mailto, as ternaries on the existing children so the school folds to
// what it had ──
const crash = readFileSync(new URL('../../shared/AppError.tsx', import.meta.url), 'utf8');
check(/\{__ORG_PERSONNEL__ \? <a href=\{`mailto:\$\{ORG\.contactEmail\}`\}[^}]*\}[^]*?: ORG\.contactEmail\}/.test(crash), 'the office address is a mailto link (personnel builds)');
check(/__ORG_PERSONNEL__ \? \([^]*?href=\{`\$\{import\.meta\.env\.BASE_URL\}director`\}[^]*?Home[^]*?\) : \(/.test(crash), 'the crash screen offers Home, the player page (personnel builds)');
check(!/\{__ORG_PERSONNEL__ &&/.test(crash), 'no {__ORG_PERSONNEL__ && …} child (it would move the school build)');

// An iPhone zooms the page when a text box under 16px is tapped.
check(/\.dir-member-main :is\(input, select, textarea\) \{ font-size: 16px; \}/.test(css), 'player page text boxes are 16px (no iPhone zoom)');
const signIn = readFileSync(new URL('../components/MemberSignIn.tsx', import.meta.url), 'utf8');
check(/const box: React\.CSSProperties = \{ fontSize: 16 \}/.test(signIn)
  && (signIn.match(/<input className="dir-input"/g) ?? []).length === (signIn.match(/<input className="dir-input" style=\{box\}/g) ?? []).length,
  'every sign-in text box is 16px (no iPhone zoom)');
// ── Forms: only what a player can fill in, soonest deadline first ──
{
  const now = Date.parse('2026-12-10T12:00:00Z');
  type F = { id: string } & Partial<Pick<SignupForm, 'audienceMode' | 'publishAt' | 'closed' | 'deadline'>>;
  const f = (id: string, more: Omit<F, 'id'>): F => ({ id, ...more });
  const list = playerForms([
    f('late', { audienceMode: 'open', deadline: '2026-12-20' }),
    f('none', { audienceMode: 'open' }),
    f('soon', { audienceMode: 'open', deadline: '2026-12-12' }),
    f('groups', { audienceMode: 'groups', deadline: '2026-12-12' }),
    f('legacy', { deadline: '2026-12-12' }),
    f('invite', { audienceMode: 'students' }),
    f('shut', { audienceMode: 'open', closed: true }),
    f('past', { audienceMode: 'open', deadline: '2026-12-09' }),
    f('today', { audienceMode: 'open', deadline: '2026-12-10' }),
    f('later', { audienceMode: 'open', publishAt: now + 60_000 }),
  ], '2026-12-10', now).map(x => x.id).join();
  check(list === 'today,soon,late,none', `forms: open "any player" forms only, soonest first (got ${list})`);
  check(/playerForms\(allForms, today, tick\)/.test(app) && /aria-labelledby="m-forms"[^]*?forms\.map\(f =>[^]*?formPath\(f\.id\)/.test(app),
    'the player page lists those forms, each linking to its form page');
}

if (failures) { console.error(`playerPage self-check: ${failures} failed`); process.exit(1); }
console.log('playerPage self-check OK');
