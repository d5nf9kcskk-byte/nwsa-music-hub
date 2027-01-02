/**
 * The player page's call list and contract words (playerPage.ts). Run:
 *   npx tsx --import ./scripts/vite-defines-shim.mjs src/director/member/playerPage.selfcheck.ts
 *
 * Pins: a cancelled call stays on the page and never becomes the Next
 * rehearsal, which is never a concert; a cancellation before it is shown
 * above it; Coming up holds every coming call, the Next rehearsal too, concerts included; a call that
 * ended earlier today drops off; parts and requests get live calls only; a
 * moved call is marked Updated and never says what it was (a time or room
 * that was blank counts as a change); a time is labelled when there is a call time; and a contract
 * says nothing about pay until a payment is recorded, then follows the
 * payments whatever its status. A Sent contract with its agreement is
 * accepted on the page (#contract-accept); one without says so.
 * The Forms card lists only open "Any player with the link" forms.
 * The contract card's words for a cancelled contract, a fee, a $0 total and
 * an overpayment; the cards' heading and order; the header's chair; the
 * chair on a many-chair file; the time zone; and how the page is wired
 * (section order, Try again, the reader's dialog behaviour).
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import {
  PART_NO_SIGNAL, PartRefused, PartUnavailable, bookCount, bookPieces, bookStart, bookRows, bookWords, TACET_ROW, callLine, callPlan, callTimes, canPrintContract, chairLine, chairOnFile, contractHeading, contractOrder,
  contractTap, contractWords, feeWords, isChanged, partAnswerError, partRefusal, playerEnsembleIds, playerForms, rehearsalPieces, signOutQuestion,
  pageContractCalls, zoneName,
  feeBreakdown, pieceState, PIECE_WORDS, PIECE_MARK, playerSections, deviceWords,
} from './playerPage';
import { pieceRowId, requestOpens, requestRowId, partDates } from './playerPage';
import { SIDE_ZONE, bookSpans, pageRef, pieceStarts } from './markings';
import { PDFDocument } from 'pdf-lib';
import { addFrontPage } from './frontPage';
import { inTime, PICTURE_WAIT_MS } from './heldPages';
import { concertSheet, numbered } from './playerPage';
import { PLAYER_LINKS, playerHashTarget, playerLink, playerLinkFor } from '../../shared/playerLinks';
import { forSections } from '../../shared/postAudience';
import { noteAlone } from '../../shared/changeNoteEs';
import { calledIds, withPodium } from '../personnel/personnelOrder';
import { partBookEntries } from '../personnel/concertRoster';
import { pieceParts, withPrincipals } from '../../shared/memberView';
import type { CalendarEvent, Contract, SignupForm } from '../types';

let failures = 0;
const check = (c: unknown, m: string) => { if (!c) { failures++; console.error(`  ✗ ${m}`); } };

const ev = (id: string, date: string, more: Partial<CalendarEvent> = {}): CalendarEvent =>
  ({ id, type: 'Rehearsal', ensembleIds: ['orchestra'], date, startTime: '19:00', endTime: '21:30', location: 'Rehearsal Hall', status: 'Scheduled', ...more }) as CalendarEvent;

// ── Calls: cancelled ones stay, the Next rehearsal skips them and skips concerts ──
const tonightOff = ev('a', '2026-12-10', { status: 'Cancelled', changeNote: 'The hall flooded.' });
const fri = ev('b', '2026-12-11');
const satOff = ev('c', '2026-12-12', { status: 'Cancelled' });
const sun = ev('d', '2026-12-13', { type: 'Concert', callTime: '18:30', startTime: '19:30' });
const plan = callPlan([tonightOff, fri, satOff, sun]);
check(plan.rehearsal?.id === 'b', 'the next rehearsal skips a cancelled one');
check(plan.ahead.map(e => e.id).join() === 'a', 'a cancellation before it is shown above it');
check(plan.after.map(e => e.id).join() === 'b,c,d', 'Coming up starts with the Next rehearsal, then a later cancellation and the concert, in date order');
check(plan.live.map(e => e.id).join() === 'b,d', 'parts and requests get live calls only');
const allOff = callPlan([tonightOff, satOff]);
check(!allOff.rehearsal && allOff.ahead.length === 0 && allOff.after.length === 2 && allOff.live.length === 0, 'with every call cancelled, all of them still show, under Coming up');
check(callPlan([fri, sun]).ahead.length === 0, 'nothing cancelled, nothing above the next rehearsal');
check(callPlan(Array.from({ length: 9 }, (_, i) => ev(`x${i}`, `2026-12-${11 + i}`))).after.length === 9, 'every coming call is known, the next rehearsal first');
// Concerts (Grant, 2026-12-19: "We just call it a rehearsal"): never the Next rehearsal, never lost from Coming up.
const concertFirst = ev('k1', '2026-12-10', { type: 'Concert' });
const dress = ev('k2', '2026-12-11', { type: 'Sectional' });
const cp = callPlan([concertFirst, tonightOff, dress, sun]);
check(cp.rehearsal?.id === 'k2', 'a sectional is a rehearsal; a concert before it is not the Next rehearsal');
check(cp.ahead.map(e => e.id).join() === 'a' && cp.after.map(e => e.id).join() === 'k1,k2,d', 'the concert before it and the rehearsal itself are in Coming up, the cancellation above the rehearsal');
check([...cp.ahead, ...cp.after].length === 4 && cp.after.includes(cp.rehearsal!), 'every coming call shows once in the lists, the Next rehearsal in Coming up too');
const onlyConcerts = callPlan([concertFirst, sun]);
check(!onlyConcerts.rehearsal && onlyConcerts.after.map(e => e.id).join() === 'k1,d', 'only concerts coming: no rehearsal, and both under Coming up');
// Today, after the call is over: it drops, cancelled or not.
const early = ev('t1', '2026-12-10', { startTime: '10:00', endTime: '12:00' });
const earlyOff = ev('t0', '2026-12-10', { startTime: '09:00', endTime: '09:30', status: 'Cancelled' });
const evening = ev('t2', '2026-12-10', { startTime: '19:00', endTime: '21:30' });
const at13 = callPlan([earlyOff, early, evening, fri], '2026-12-10', '13:00');
check(at13.rehearsal?.id === 't2' && at13.ahead.length === 0, 'at 1 PM, the call that ended at noon and the cancelled morning one are gone');
check(callPlan([early, evening], '2026-12-10', '11:00').rehearsal?.id === 't1', 'a rehearsal under way is still next');
check(callPlan([evening, fri], '2026-12-10', '21:30').rehearsal?.id === 'b', 'at its end time, a call is over');
check(callPlan([ev('s', '2026-12-10', { startTime: '08:00', endTime: undefined })], '2026-12-10', '09:00').live.length === 0, 'with no end, the start decides');
check(callPlan([ev('u', '2026-12-10', { startTime: undefined, endTime: undefined })], '2026-12-10', '23:00').rehearsal?.id === 'u', 'a call with no time stays all day');
check(callPlan([early], '2026-12-09', '13:00').rehearsal?.id === 't1', 'only today is checked against the clock');
// What it rehearses: its own order, else the program of the concert it leads up to; never a tacet placeholder.
{
  const pc = (id: string, eventIds: string[] = [], tacet = false) => ({ id, eventIds, tacet });
  const own = ev('o', '2026-12-11', { pieceIds: ['p2', 'p1'] });
  check(rehearsalPieces(own, [own, sun], [pc('p1'), pc('p2'), pc('p3', ['d'])])?.list.map(p => p.id).join() === 'p2,p1', 'a rehearsal with its own program lists it in rehearsal order');
  const r = rehearsalPieces(fri, [fri, satOff, sun], [pc('p1', ['d']), pc('t', ['d'], true), pc('p2')]);
  check(r?.from?.id === 'd' && r.list.map(p => p.id).join() === 'p1', 'otherwise the program of the concert it leads up to, tacet left out');
  check(rehearsalPieces(fri, [fri], [pc('p1')]) === null, 'no program and no concert after it: nothing named');
}

// ── Times: labelled when there is a call time ──
check(callTimes(sun) === 'Call 6:30 PM · Starts 7:30 PM', `concert times are labelled (${callTimes(sun)})`);
check(callTimes(fri) === '7:00 PM – 9:30 PM', `a rehearsal with no call keeps its range (${callTimes(fri)})`);
check(callTimes({ callTime: '18:00' }) === 'Call 6:00 PM', 'a call time alone still says Call');
check(callTimes({ type: 'Rehearsal' }) === 'Time TBA' && callTimes({ type: 'Event' }) === '', 'a rehearsal with no time set says so, an untimed event does not');

// ── Updated: marked, never what it was (#player-no-history) ──
const moved = ev('m', '2026-12-11', { startTime: '18:00', endTime: '20:30', location: 'Fellowship Hall',
  changeNote: 'Earlier, and next door.', changeFrom: { status: 'Scheduled', startTime: '19:00', endTime: '21:30', location: 'Rehearsal Hall' } });
check(isChanged(moved), 'a moved call is marked Updated');
check(isChanged(ev('r', '2026-12-11', { location: 'Studio B', changeFrom: { status: 'Scheduled', startTime: '19:00', endTime: '21:30', location: 'Rehearsal Hall' } })), 'a room move is Updated');
check(isChanged(ev('d2', '2026-12-12', { changeFrom: { status: 'Scheduled', date: '2026-12-11', startTime: '19:00', endTime: '21:30', location: 'Rehearsal Hall' } })), 'a day move is Updated');
check(!isChanged(ev('k', '2026-12-11', { changeFrom: { status: 'Scheduled', startTime: '19:00', endTime: '21:30', location: 'Rehearsal Hall', ensembleIds: ['orchestra'], sharedBlock: false } })), 'a combine that kept the time and room is not a change');
check(isChanged(ev('ra', '2026-12-11', { location: 'Studio B', changeFrom: { status: 'Scheduled', startTime: '19:00', endTime: '21:30' } })), 'a room set where there was none is Updated');
check(isChanged(ev('ta', '2026-12-11', { location: 'Rehearsal Hall', changeFrom: { status: 'Scheduled', location: 'Rehearsal Hall' } })), 'a time set where there was none is Updated');
check(!isChanged(ev('er', '2026-12-11', { location: '', changeFrom: { status: 'Scheduled', startTime: '19:00', endTime: '21:30' } })), 'a blank room and no room read the same');
check(isChanged(ev('n', '2026-12-11', { changeNote: 'Bring the new Fledermaus parts.' })), 'a note alone marks a call Updated');
check(!isChanged(tonightOff), 'a cancelled call is Cancelled, not Updated');
check(!isChanged(fri), 'an untouched call is not marked');
{
  // The page and the public pages players read show how a call stands now:
  // "Updated", no office note, no old day, time or room. Cancelled keeps its note.
  const app = readFileSync(new URL('./MemberApp.tsx', import.meta.url), 'utf8');
  const marks = app.slice(app.indexOf('function CallMarks('), app.indexOf('\n}\n', app.indexOf('function CallMarks(')));
  check(marks.includes("const tag = off ? 'Cancelled' : 'Updated';") && /\{off && noteAlone\(e\.changeNote\)/.test(marks)
    && !/changeFrom|wasLine|Was /.test(app) && !marks.includes("'Changed'"),
    'the player page marks an updated call "Updated" and never shows its note or what it was');
  const pub = (f: string) => readFileSync(new URL(`../../public/${f}`, import.meta.url), 'utf8');
  check(pub('components/PubEventCard.tsx').includes("{__ORG_PERSONNEL__ && !cancelled ? null : noteAlone(changeNoteBesideStatus(e, formatLang()), !cancelled)")
    && pub('components/PubEventCard.tsx').includes("t(__ORG_PERSONNEL__ ? 'card.updated' : 'card.changed')")
    && pub('components/PubEventCard.tsx').includes("title={__ORG_PERSONNEL__ ? undefined : e.changeLog"),
    'a personnel event card says Updated, with no note and no change log');
  check(/\{!cancelled && event\.changeNote && \(__ORG_PERSONNEL__ \? \(\s*<div className="pub-alert-banner changed">[^\n]*\{t\('card\.updated'\)\}<\/strong><\/div>/.test(pub('PublicEvent.tsx')),
    'a personnel event page says Updated, never Schedule change and its note');
  check(pub('PublicHome.tsx').includes("__ORG_PERSONNEL__ && e.status !== 'Cancelled' ? `: ${t('card.updated')}`")
    && pub('components/EnsembleAlerts.tsx').includes("{__ORG_PERSONNEL__ && !cancelled ? '' : noteAfterWord(changeNoteBesideStatus")
    && pub('components/GlobalAlerts.tsx').includes("{__ORG_PERSONNEL__ && e.status !== 'Cancelled' ? '' : noteAfterWord(changeNoteBesideStatus")
    && pub('components/calendarText.ts').includes("__ORG_PERSONNEL__ && event.status !== 'Cancelled' ? undefined : changeNoteFor"),
    'personnel alerts and calendar notes carry no change note for an updated call');
}

// ── Contract: nothing about pay until a payment is recorded ──
const k = (status: Contract['status'], more: Partial<Contract> = {}) =>
  ({ id: 'c1', personnelId: 'p', status, position: 'Flute 2', baseRateCents: 40000, baseRateBasis: 'flat', ...more }) as unknown as Contract;
const sent = contractWords(k('Sent', { termsText: 'The agreement.' }), []);
check(sent.pill === 'Sent to you' && sent.line === 'Read the agreement below, then tap “I\u00a0accept” to sign it.', 'a Sent contract with its agreement asks them to read it and accept');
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
// A cancelled contract says only what is certain (it has several causes),
// and where to ask; never "Replaced", never the office's word "Void".
{
  const v = contractWords(k('Void'), []);
  check(v.pill === 'Cancelled' && /cancelled/.test(v.note ?? '') && /office/.test(v.note ?? '') && v.line === '' && !/replaced|void/i.test(`${v.pill} ${v.note}`), `a cancelled contract says so (${v.pill}: ${v.note})`);
  // Paid on a cancelled one: one plain total above the payment rows, no
  // owed, refund or "in full" words.
  const vp = contractWords(k('Void'), [{ amountCents: 15000, paidOn: '2026-12-01' }, { amountCents: 5000, paidOn: '2026-12-05' }]);
  check(vp.line === 'Paid to you on this contract: $200.00' && /cancelled/.test(vp.note ?? ''), `a cancelled contract with payments says what was paid (${vp.line})`);
}
// $0 or less, and overpaid: no "Paid in full: $0.00", never "-$0.00".
check(contractWords(k('Signed', { baseRateCents: 0 }), []).line === '', 'a $0 contract has no pay line');
check(contractWords(k('Signed', { baseRateCents: 0 }), [{ amountCents: 2500, paidOn: '2026-12-01' }]).line === 'Paid $25.00', 'a $0 contract with a payment says what was paid');
check(contractWords(k('Signed', { baseRateCents: -500 }), []).line === '', 'a negative total is not "paid in full"');
check(contractWords(k('Signed'), [{ amountCents: 45000, paidOn: '2026-12-01' }]).line === 'Paid in full: $450.00 on December 1, 2026 ($50.00 over)', `an overpayment says by how much (${contractWords(k('Signed'), [{ amountCents: 45000, paidOn: '2026-12-01' }]).line})`);

// ── A tap on a contract's heading (#contract-tap; Grant, 2026-12-19: it did nothing) ──
check(contractTap(true, [true, true]) === 'accept' && contractTap(true, [false]) === 'accept' && contractTap(true, []) === 'accept',
  'a contract waiting for their signature always goes to "I accept", open or folded, and never closes the agreement');
check(contractTap(false, [false, true]) === 'open' && contractTap(false, [false]) === 'open' && contractTap(false, [true, true]) === 'close' && contractTap(false, [true]) === 'close',
  'any other contract opens its calls and agreement, and a second tap folds them');
check(contractTap(false, []) === 'none', 'a contract with nothing to open is no button');
{
  const app = readFileSync(new URL('./MemberApp.tsx', import.meta.url), 'utf8');
  const card = app.slice(app.indexOf('<h2 id="m-pay"'), app.indexOf('{/* ══ This phone'));
  check(/const tap = contractTap\(offer, \[\.\.\.\(hasCalls \? \[callsOpen\] : \[\]\), \.\.\.\(terms \? \[termsOpen\] : \[\]\)\]\);/.test(card)
    && /\{tap === 'none' \? <div className="dir-member-contract-head">\{heading\}<\/div> : \(\s*<button type="button" className="dir-member-contract-head" aria-expanded=\{tap === 'accept' \? undefined : tap === 'close'\} onClick=\{e => tapContract\(c, tap, e\.currentTarget\)\}>/.test(card)
    && /<span className=\{`dir-contract-pill \$\{c\.status\}`\}>\{words\.pill\}<\/span>/.test(card),
    'the card\'s pill and title are one button that asks contractTap, and the pill keeps its own class');
  check(/<details className="dir-member-agreement" open=\{callsOpen\} onToggle=\{e => setFold\(c\.id, \{ calls: e\.currentTarget\.open \}\)\}>/.test(card)
    && /<details className="dir-member-agreement" open=\{termsOpen\} onToggle=\{e => setFold\(c\.id, \{ terms: e\.currentTarget\.open \}\)\}>/.test(card)
    && /const callsOpen = folds\[c\.id\]\?\.calls \?\? offer;/.test(card) && /const termsOpen = folds\[c\.id\]\?\.terms \?\? offer;/.test(card),
    'both folds are held in state, starting open only while the contract waits for their signature, and follow their own summaries');
  check((card.match(/id=\{`m-accept-\$\{c\.id\}`\}/g) ?? []).length === 2 && /document\.getElementById\(`m-accept-\$\{c\.id\}`\)/.test(app)
    && /yes\.focus\(\{ preventScroll: true \}\)/.test(app) && !/getElementById\(`m-accept-[^)]*\)[^;\n]*\.click\(\)/.test(app),
    'the tap goes to "I accept" (or the confirm step in its place) and focuses it, never presses it');
  check(/\{preview \|\| isCancelled\(e\) \? keepTimes\(callLine\(e\)\) : <Link to=\{`\/event\/\$\{e\.id\}`\}>\{keepTimes\(callLine\(e\)\)\}<\/Link>\}/.test(card),
    'each call on a contract opens its own page in the app; a cancelled call, and the staff Player view, stay text');
}

// ── The fee: a flat fee is a Fee; anything per service, week or hour is an
// estimate and says why; nothing for an unknown, $0 or negative total ──
check(feeWords(k('Signed'))?.label === 'Fee $400.00' && !feeWords(k('Signed'))?.note, 'a flat fee is "Fee $400.00"');
check(feeWords(k('Signed', { lineItems: [{ id: 'l', type: 'cartage', amountCents: 5000, basis: 'one-time' }] } as Partial<Contract>))?.label === 'Fee $450.00', 'a flat fee with a one-time extra is still a fee');
{
  const per = feeWords(k('Signed', { baseRateCents: 15000, baseRateBasis: 'per-service', baseRateQuantity: 4 }));
  check(per?.label === 'Estimated total $600.00' && /depends/.test(per?.note ?? ''), `a per-service contract is an estimate, and says why (${per?.label})`);
  const extra = feeWords(k('Signed', { lineItems: [{ id: 'l', type: 'doubling', amountCents: 2500, basis: 'per-service', quantity: 2 }] } as Partial<Contract>));
  check(extra?.label === 'Estimated total $450.00' && !!extra?.note, 'a flat fee with a per-service extra is an estimate');
}
check(feeWords(k('Signed', { baseRateCents: 0 })) === null && feeWords(k('Signed', { baseRateCents: -100 })) === null, 'no fee line for a $0 or negative total');
check(feeWords(k('Signed', { baseRateBasis: 'per-service', baseRateQuantity: undefined })) === null, 'no fee line when the total is unknown');
// The card shows how it adds up (the staff sheet's CompensationTable) when
// the table says more than the one line: a rate times a count, or an extra.
check(!feeBreakdown(k('Signed')), 'a plain flat fee stays one line');
check(feeBreakdown(k('Signed', { baseRateBasis: 'per-service', baseRateQuantity: 4 })), 'a per-service fee shows rate × count');
check(feeBreakdown(k('Signed', { lineItems: [{ id: 'l', type: 'Cartage', amountCents: 5000, basis: 'one-time' }] } as Partial<Contract>)), 'a fee with cartage or doubling shows each line');
{
  const app = readFileSync(new URL('./MemberApp.tsx', import.meta.url), 'utf8');
  check(/\{fee && \(feeBreakdown\(c\) \? <CompensationTable contract=\{c\} player \/> : <div style=\{\{ fontSize: 'var\(--m-15\)', marginTop: 6 \}\}>\{fee\.label\}<\/div>\)\}/.test(app)
    && /\{fee\?\.note && <div style=\{muted\}>\{fee\.note\}<\/div>\}/.test(app),
    'the contract card draws the breakdown from the projected contract it holds (memberHome), with the estimate\'s note under it');
}

// ── Contract cards: headed by their concert and date, newest first, a
// cancelled one last ──
{
  const shows = [ev('jan', '2027-01-16', { type: 'Concert', title: 'Winter Concert' }), ev('dec', '2026-12-13', { type: 'Concert', title: 'Holiday Pops' }), ev('reh', '2026-12-10')];
  const h = contractHeading(k('Signed', { eventIds: ['dec', 'reh'], season: '2026-27' }), shows);
  check(h.title === 'Holiday Pops, Sun, Dec 13' && h.sub === 'Flute 2 · 2026-27', `a card is headed by its concert and date, the position under it (${h.title} / ${h.sub})`);
  check(contractHeading(k('Signed', { eventIds: ['gone'], season: '2026-27' }), shows).title === 'Flute 2 · 2026-27', 'a card whose concert is not on the page keeps its position and season');
  const order = contractOrder([
    k('Void', { id: 'v', eventIds: ['jan'] }), k('Signed', { id: 'old', eventIds: ['dec'] }), k('Sent', { id: 'new', eventIds: ['jan'] }), k('Signed', { id: 'season', startDate: '2026-09-01' }),
  ], shows).map(c => c.id).join();
  check(order === 'new,old,season,v', `cards are newest first, a cancelled one last (${order})`);
}

// ── The header names the chair the way the parts do ──
check(chairLine({ section: 'Flute', instrument: 'Flute', seat: 2 }) === 'Flute 2', `a wind chair reads "Flute 2" (${chairLine({ section: 'Flute', instrument: 'Flute', seat: 2 })})`);
check(/^Violin 1 · Stand 1, (inside|outside)$/.test(chairLine({ section: 'Violin 1', instrument: 'Violin', seat: 2 })), `a string chair keeps its stand (${chairLine({ section: 'Violin 1', instrument: 'Violin', seat: 2 })})`);
check(chairLine({ section: 'Harp', instrument: 'Harp' }) === 'Harp', 'no seat: the section alone');

// ── A file printed for several chairs says which one is theirs ──
const horn3 = { section: 'Horn', instrument: 'Horn', seat: 3 };
check(chairOnFile('Horn 1-2-3-4', horn3) === 'Horn 3', `the 3rd horn is told "Horn 3" (${chairOnFile('Horn 1-2-3-4', horn3)})`);
check(chairOnFile('Horn 3', horn3) === '', 'a one-chair file needs no line');
check(chairOnFile('Horn 1-2-3-4', horn3, [{ label: 'Horn 1', mine: true }]) === 'Horn 1', 'a part change to another chair names that chair');
check(chairOnFile('Horn 1-2-3-4', horn3, [{ label: 'Horn 1-2-3-4', mine: true }]) === '', 'a change for the whole file names no chair');

// ── The zone, said once; the part book line; a note that repeats its tag ──
check(zoneName('America/New_York') === 'ET', `the org's zone reads "ET" (${zoneName('America/New_York')})`);
check(zoneName('Europe/Paris', new Date('2026-12-11T12:00:00Z')) === 'GMT+1', `a zone whose generic name is long ("France Time") gives its short name (${zoneName('Europe/Paris', new Date('2026-12-11T12:00:00Z'))})`);
check(zoneName('America/Phoenix') === 'MST' && zoneName('Not/AZone') === '', 'a short generic name is kept; a zone the browser cannot name says nothing');
// The concert book (#concert-book): named for what is in it, the same words everywhere it opens.
{
  const w = bookWords({});
  check(w.name === 'All my music' && w.open === 'Open all my music' && w.order === 'concert order' && /^Every piece you play on this concert, in concert order, as one book/.test(w.line),
    'a player\'s whole book is "All my music", opened by "Open all my music", every piece in concert order');
  check(w.save === 'Save all my parts as one PDF' && bookWords({ scores: true }).save === 'Save all my scores as one PDF', 'one button saves the whole concert, and says it is one PDF (#save-all)');
  check(bookWords({ scores: true }).open === 'Open all my scores' && !/rehearsal/.test(String(bookWords)),
    'a conductor\'s book is their scores, and there is no book in rehearsal order (Grant, 2026-12-19: "Don\'t put that up for the rehearsals")');
  const entries = [
    { part: { path: 'a/1', label: 'Flute 2' }, pieceTitle: 'Candide' },
    { tacet: true as const, pieceTitle: 'Adagio' },
    { part: { path: 'b/1', label: 'Flute 2' }, pieceTitle: 'Symphony 5' },
    { part: { path: 'b/2', label: 'Piccolo' }, pieceTitle: 'Symphony 5' },
  ];
  const rows = bookRows(entries, p => (p.path === 'a/1' ? 'saved' : p.path === 'b/2' ? 'updated' : 'missing'));
  check(rows.map(r => `${r.pieceTitle}:${r.label ?? ''}:${r.state}`).join() === 'Candide:Flute 2:saved,Adagio::tacet,Symphony 5:Flute 2:missing,Symphony 5:Piccolo:updated',
    'the contents list every part in book order, each with what this device keeps, and the tacet page where it falls');
  check(bookPieces(rows).map(p => `${p.pieceTitle}/${p.parts.length}`).join() === 'Candide/1,Adagio/0,Symphony 5/2' && bookCount(rows, 'concert order') === '3 pieces, in concert order',
    'a piece with two of the player\'s parts is one piece; a tacet page counts as a piece');
  check(bookPieces(rows).map(p => p.from).join() === '0,1,2',
    'each piece in the list knows the book entry it starts at (a double starts at its first part), so a tap opens the book there');
  check(bookCount(rows.slice(0, 1), 'concert order') === '1 piece, in concert order', 'one piece is "1 piece"');
  check(TACET_ROW === 'Tacet: you are not in it' && new Set(rows.map(r => r.key)).size === rows.length, 'a tacet line says what its page says, and every row has its own key');
  const books = readFileSync(new URL('./ConcertBooks.tsx', import.meta.url), 'utf8');
  check(/className=\{`dir-member-stage-book\$\{className \? ` \$\{className\}` : ''\}`\}/.test(books) && /<span>\{busy \? words\.busy : words\.open\}<\/span>/.test(books)
    && !/export function BookCard|dir-member-book-row/.test(books),
    'one button opens a whole book everywhere; the old book card with its own contents list is gone (My parts lists the pieces itself)');
  check(/starts\.push\(book\.getPageCount\(\) \+ 1\)/.test(readFileSync(new URL('./MemberApp.tsx', import.meta.url), 'utf8'))
    && /startPage: back\?\.page \?\? \(from === undefined \? undefined : starts\[from\]\)/.test(readFileSync(new URL('./MemberApp.tsx', import.meta.url), 'utf8')),
    'a book opened at a piece starts at that piece\'s first page (Grant, 2026-12-19: tapping it did nothing)');
  const page = readFileSync(new URL('./MemberApp.tsx', import.meta.url), 'utf8');
  // The Next rehearsal (Grant, 2026-12-19: "don't make any of that link to viewing the parts. Make that only in the
  // parts section"): no button or link into a part, a book or the reader, and no "On this device" tick. Its music is words.
  {
    const nr = page.slice(page.indexOf('aria-labelledby="m-next"'), page.indexOf('<PlayerTodo '));
    check(nr.length > 0 && !/openPart|openBook|openScore|BookButton|concertDownload|pieceRow|partChips|PartReader|On this device|Open my part|<button/.test(nr)
      && !/BookPreview|bookPreview|OnePieceFold|One piece at a time|cardPieces|openNext|dir-member-stage-(?!book)|dir-member-stage'|dir-member-tonight|readyFacts|stageTimes/.test(page + books)
      && /\{rehearsalMusic\.list\.map\(p => <li key=\{p\.id\}>\{p\.title\}/.test(nr),
      'the Next rehearsal opens no part, book or reader, ticks nothing, and lists its music as plain words; the Next call and stage cards are gone');
    check(/<h2 id="m-next"><CalendarClock size=\{16\} aria-hidden \/> Next rehearsal<\/h2>/.test(nr) && /\{ id: 'm-next', label: 'Next rehearsal',/.test(page)
      && !/'Next call'|>Next call<|Concert today/.test(page),
      'the section and its menu row say "Next rehearsal", never "Next call"');
    check(/const rehearsalMusic = useMemo\(\(\) => \(partsReady && rehearsal \? rehearsalPieces\(rehearsal, calls, pieces\) : null\)/.test(page),
      'its music is rehearsalPieces over the calls the page already has');
  }
  // My parts is ONE list per concert (Grant, 2026-12-19: "Just put it all under the concert order... Put that button at the top of that list").
  const parts = page.slice(page.search(/<h[23] id="m-parts">/), page.search(/<h[23] id="m-library">/)); // h3 inside the Music group (#player-groups)
  const at = (x: string) => parts.indexOf(x);
  check(at('{music.sections.map(({ concert, list, book }) => (') > 0
    && at('<BookButton words={bookWords({ scores: conducted.has(concert.id) })} rows={rowsOf(book.parts)}') > at('{music.sections.map(')
    && at('{book && concertDownload(concert, book.parts, true)}') > at('<BookButton words={bookWords({ scores: conducted.has(concert.id) })}')
    && at('{book && saves && rowsOf(book.parts).filter(r => r.state !== \'tacet\').length > 1 && (') > at('{book && concertDownload(concert, book.parts, true)}')
    && at('<ol className="dir-member-pieces"') > at('{book && saves && ')
    && /\{list\.map\(p => pieceRow\(p, partsOn\(p, \[concert\]\), studyScores\(p, \[concert\]\), music\.rowIds\.get\(`\$\{concert\.id\}\|\$\{p\.id\}`\), concert\.id, someMissing\(book\?\.parts\)\)\)\}/.test(parts)
    && /\{music\.other\.map\(\(\{ piece, parts, scores \}\) => pieceRow\(piece, parts, scores, music\.rowIds\.get\(`\|\$\{piece\.id\}`\)\)\)\}/.test(parts)
    && !/One piece at a time|Saved on this device/.test(parts) && !/<BookCard|m-program|PROGRAM_CHIP|Your part is up/.test(page)
    && !/orderButton|looseOrders|dir-member-order-book|rehearsal: true/.test(page + readFileSync(new URL('./concertBooks.css', import.meta.url), 'utf8'))
    && !/'Part book'|'Score book'|'Open in order'|'Open my parts'/.test(page),
    'My parts is one list per concert: its whole book at the top, then every program piece in concert order; no book in a rehearsal\'s own order (Grant, 2026-12-19: "Putting more than one of these is very confusing"), no second list, no Program card');
  // Music on no concert comes after, and which row carries a piece's address (a request finds the first).
  check(/const other = myParts\.filter\(x => !onProgram\.has\(x\.piece\.id\)\);/.test(page)
    && /const place = \(key: string, id: string\) => \{ if \(!seen\.has\(id\)\) \{ seen\.add\(id\); rowIds\.set\(key, pieceRowId\(id\)\); \} \};/.test(page)
    && /at\.querySelector\('details'\)\?\.setAttribute\('open', ''\);/.test(page),
    'music on no concert comes after, under Other music, and a piece\'s first row is the one a request opens');
  // The Program's pieces open the same book at the piece (Grant, 2026-12-19), matched by piece id, never by title.
  const program = [
    { id: 'cd', title: 'Candide', composer: 'Bernstein' },
    { id: 'ad', title: 'Adagio', tacet: true },
    { id: 's5', title: 'Symphony 5' },
    { id: 'np', title: 'New piece' },
    { id: 'cd2', title: 'Candide', composer: 'Voltaire' },
  ];
  const book = partBookEntries(program, new Map([['cd', ['Flute 2']], ['s5', ['Flute 2', 'Piccolo']], ['cd2', ['Flute 2']]]));
  check(bookStart(book, 'cd') === 0 && bookStart(book, 's5') === 2 && bookStart(book, 'cd2') === 4
    && bookStart(book, 'ad') === undefined && bookStart(book, 'np') === undefined && bookStart([], 'cd') === undefined,
    'a piece opens its concert\'s book at its first part (a double at the first of the two, two pieces of one title each at its own); a tacet, a piece with no part of theirs and no book open nothing');
}
// The book's first page (#concert-front): the whole concert, and what this player plays on each piece.
{
  const part = [{ role: 'part' }];
  const program = [
    { title: 'Candide', composer: 'Bernstein', memberParts: part }, { title: 'Jasmine Flower 茉莉花', memberParts: part }, { title: '~Intermission~', memberParts: part },
    { title: 'New piece', memberParts: [{ role: 'score' }] }, { title: 'Adagio', tacet: true }, { title: 'Intermission Riff', memberParts: part },
  ];
  const mine: Record<string, { label: string; chair: string }[]> = { Candide: [{ label: 'Flute 1-2', chair: 'Flute 2' }, { label: 'Piccolo', chair: '' }], 'Intermission Riff': [{ label: 'Flute 2', chair: '' }], '~Intermission~': [{ label: 'Flute', chair: '' }] };
  const ask = (conducts = false, extra = {}) => concertSheet({
    org: { orgFullName: 'The Orchestra', dayOfPhone: { name: 'Ann', phone: '555-0100' } }, conducts, program, mineOf: p => mine[p.title] ?? [],
    concert: { id: 'c', title: 'Gala', date: '2027-01-03', callTime: '14:00', startTime: '16:00', location: 'The Hall', ...extra },
    view: { person: { name: 'Vega, Marisol', section: 'Flute', seat: 1 }, seats: [{ eventId: 'c', section: 'Piccolo' }], chairs: [{ eventId: 'c', section: 'Flute', seat: 2 }] },
  });
  const s = ask();
  check(s.rows.map(r => `${r.n ?? '-'} ${r.title}: ${(r.plays ?? r.mark ?? '').replace(/\u00a0/g, ' ')}`).join(' | ')
    === '1 Candide: Flute 2, Piccolo | 2 Jasmine Flower 茉莉花: TACET | 3 ~Intermission~:  | 4 New piece: Parts not posted yet | - Adagio: TACET | 5 Intermission Riff: Flute 2',
    `every piece in order with their part, TACET, or "not posted yet"; an intermission with a filler page posted to every chair keeps its number and its title as typed, and has no part; a placeholder My parts does not list has no number (${JSON.stringify(s.rows)})`);
  const breaks = (title: string) => { const r = concertSheet({ org: { orgFullName: 'O' }, concert: { id: 'c', title: 'G', date: '2027-01-03' } as Parameters<typeof concertSheet>[0]['concert'], view: null, conducts: false, program: [{ title }], mineOf: () => [{ label: 'Flute', chair: '' }] }).rows[0]; return r.title === title && !r.plays && !r.mark; };
  check(['Intermission', '~Intermission~', '~ Intermission ~', '- INTERMISSION -', '*Intermission*', '\u2014 Intermission \u2014', 'Intermission (20 minutes)'].every(breaks) && !['Intermission Riff', 'The Intermission', 'Intermissions'].some(breaks),
    'an intermission is known with marks round the word, and a piece named after one is not');
  check(numbered([{ title: 'Candide' }, { title: 'New piece' }, { title: 'Adagio' }, { title: 'Intermission Riff' }], s.rows).map(p => p.no).join() === '1,4,0,5' && numbered([{ title: 'Candide' }])[0].no === undefined,
    'a book that leaves pieces out numbers the rest as the sheet and My parts do');
  check(s.facts.map(f => f.join(' ')).join(' | ') === 'Date Sunday, January 3, 2027 | Call time 2:00 PM | Concert 4:00 PM | Venue The Hall | On the day Call Ann, 555-0100',
    `a fact the event does not hold is left off (${JSON.stringify(s.facts)})`);
  check(s.who === 'Marisol Vega' && s.chair === 'Flute 2 · Piccolo', `the chair is this concert's, with any double (${s.chair})`);
  check(ask(true).chair === 'Conductor' && ask(true).rows[1].mark === 'Score not posted yet' && ask(true).rows[4].mark === 'TACET', 'a conductor is never TACET for a score that is not up yet');
  const posted = concertSheet({ org: { orgFullName: 'O' }, concert: { id: 'c', title: 'G', date: '2027-01-03' } as Parameters<typeof concertSheet>[0]['concert'], view: null, conducts: true, program: [{ title: 'Choral Pieces', tacet: true }], mineOf: () => [{ label: 'Score', chair: '' }] }).rows[0];
  check(posted.mark === 'TACET' && !posted.plays, 'a TACET score posted on a piece the orchestra does not play is still TACET to its conductor');
  // One page, always, whatever is on it: everything after it is counted from it.
  const long = { ...ask(false, { title: 'A very long concert title '.repeat(12), dress: 'black '.repeat(80), venueAddress: '好'.repeat(200) }), rows: Array.from({ length: 60 }, (_, i) => ({ n: i, title: 'Word '.repeat(60), by: '作曲家', plays: 'Percussion\u00a01, '.repeat(20) })) };
  for (const x of [s, { ...s, rows: [] }, long, {} as typeof s]) {
    const book = await PDFDocument.create();
    const hush = console.error; console.error = () => {};
    await addFrontPage(book, x, new Uint8Array([1, 2, 3]));
    console.error = hush;
    check(book.getPageCount() === 1, 'the front page is exactly one page, with a broken logo, no rows, far too much, or nothing at all');
  }
  const spans = bookSpans([{ pages: 1 }, { path: 'a', sha256: 's', pages: 3 }]);
  check(pageRef(spans, 1) === null && pageRef(spans, 2)?.page === 1 && pieceStarts([{ pages: 1 }, { pages: 3, piece: 'Candide' }])[0].at === 2,
    'the front page is no part\'s page, so marks stay on each part\'s own pages, and the Setlist goes to the music');
  const src = readFileSync(new URL('./MemberApp.tsx', import.meta.url), 'utf8');
  check(/if \(c\.front\) \{[\s\S]{0,600}await addFrontPage\(book, c\.front, logo\);\s*inBook\.push\(\{ pages: 1 \}\);\s*\}\s*for \(const entry of parts\)/.test(src)
    && /call: \{ id: c\.id, title: c\.title, type: c\.type, front: c\.front \}/.test(src) && /openBook\(\{ \.\.\.concert, front: frontOf\(concert\) \}, book\.parts/.test(src)
    && /mineOf: p => playing\(partsOn\(p, \[c\]\)\)/.test(src),
    'the front page comes first, from the book\'s own answer, and the note that reopens a book carries it (a note without one reopens without one, on the same page)');
}
check([noteAlone('Cancelled.'), noteAlone(' cancelled '), noteAlone()].every(s => s === '') && noteAlone('Cancelled: the hall flooded.') === 'The hall flooded.', 'the word "Cancelled" is never said twice beside its tag');

// ── The page asks the roll's own rule WITH the events, so a concert-only
// contract also calls the player to that concert's rehearsals and dress ──
const app = readFileSync(new URL('./MemberApp.tsx', import.meta.url), 'utf8');
check(/calledIds\(contracts, e, events\)/.test(app), 'MemberApp passes the events to calledIds (rehearsals of a concert-only contract)');
// ── My parts is the memberPart guard's own answer (#parts-guard): the same
// pieceParts over the same calls, in the same events window ──
check(/return pieceParts\(view, p, on\)/.test(app) && /parts: partsOn\(p, calls\)/.test(app) && !/partsForPlayer|concertSeats|playerSeats/.test(app),
  'My parts asks pieceParts (partAllowed\'s rule) over every call, and nothing of its own');
check(/partBookEntries\(program\.map\(\(p, i\) => \(rows\[i\]\.mark === 'TACET' \? \{ \.\.\.p, tacet: true \} : p\)\), new Map\(program\.map\(p => \[p\.id, playing\(partsOn\(p, \[c\]\)\)\]\)\)\)/.test(app) && /const \{ rows \} = frontOf\(c\);/.test(app) && /const program = concertPieces\(pieces, c\);/.test(app),
  'a concert\'s part book asks pieceParts for that concert alone (a part change governs its own concert), with a TACET page for every piece its front sheet calls TACET');
// #concertmaster: the books a concertmaster only bows are listed, never played from.
check(/const playing = <T extends \{ bowing: boolean \}>\(xs: T\[\]\) => xs\.filter\(x => !x\.bowing\);/.test(app)
    && /bowing: !!bowing,/.test(app)
    && /playing\(partsOn\(p, \[c\]\)\)/.test(app)
    && /\{part\.bowing && <span className="dir-line-tag">\{isStringBook\(part\) \? 'For bowing' : 'For your section'\}<\/span>\}/.test(app),
  'books to mark, not to play, are listed ("For bowing", or "For your section" for a principal) and kept out of the part book');

// ── Every program piece has a row in My parts, and says why it has no part
// (the review: "not posted yet", "I sit this one out" and "wrong chair" all
// looked the same). Never "tacet": only the office knows which it is. ──
{
  const part = (label: string, role = 'part') => ({ label, role });
  check(pieceState({ memberParts: [part('Flute 1')] }, 1) === 'parts', 'a piece with the player\'s part offers it');
  check(pieceState({}, 0) === 'unposted' && pieceState({ memberParts: [] }, 0) === 'unposted', 'a piece with nothing posted says parts are not posted yet');
  check(pieceState({ memberParts: [part('Full score', 'score')] }, 0) === 'unposted', 'a score alone is no part posted');
  check(pieceState({ memberParts: [part('Flute 1'), part('Oboe 1')] }, 0) === 'notYours', 'parts posted and none for this chair says so');
  // Through pieceParts, as the page asks it: every way the office gives a
  // player a part on a concert reads as 'parts', never "no part for your chair".
  {
    const k1 = { id: 'k1', type: 'Concert', pieceIds: ['w'] };
    const w = (...labels: string[]) => ({ id: 'w', memberParts: labels.map(label => ({ label, role: 'part', path: `members/parts/w/${label}.pdf` })) });
    const flute2 = { section: 'Flute', instrument: 'Flute', seat: 2 };
    const asked = (view: Parameters<typeof pieceParts>[0], piece: ReturnType<typeof w>, calls = [k1]) => pieceState(piece, pieceParts(view, piece, calls).length);
    check(asked({ person: flute2 }, w('Flute 1', 'Piccolo')) === 'notYours', 'control: the second flute with nothing changed holds neither Flute 1 nor Piccolo');
    check(asked({ person: flute2, seats: [{ eventId: 'k1', section: 'Piccolo' }] }, w('Flute 1', 'Piccolo')) === 'parts', 'a doubling seat on a live call gives the Piccolo part');
    check(asked({ person: flute2, seats: [{ eventId: 'k9', section: 'Piccolo' }] }, w('Flute 1', 'Piccolo')) === 'notYours', 'a doubling seat on another concert does not');
    check(asked({ person: flute2 }, w('Oboe 1')) === 'notYours' && asked({ person: flute2, chairs: [{ eventId: 'k1', section: 'Oboe', seat: 1 }] }, w('Oboe 1')) === 'parts', 'a chair on this concert only gives that chair\'s part');
    // A principal swap, seated by withPrincipals (the one answer memberHome uses).
    const { people } = withPrincipals([{ id: 'a', section: 'Flute', seat: 1 }, { id: 'me', section: 'Flute', seat: 2 }], [], [{ section: 'Flute', personnelId: 'me' }]);
    const seatOf = (id: string) => people.find(x => x.id === id)!;
    const me = seatOf('me'), usual = seatOf('a');
    check(asked({ person: flute2, chairs: [{ eventId: 'k1', seat: me.seat, ...(me.principal ? { principal: true as const } : {}) }] }, w('Flute 1')) === 'parts', 'the second flute made principal gets Flute 1');
    check(asked({ person: { ...flute2, seat: 1 }, chairs: [{ eventId: 'k1', seat: usual.seat }] }, w('Flute 2')) === 'parts', 'the usual first flute, moved over, gets Flute 2');
    check(asked({ person: flute2, partChanges: [{ eventId: 'k1', pieceId: 'w', label: 'Oboe 1', mine: true }] }, w('Flute 1', 'Oboe 1')) === 'parts', 'a part change handing them Oboe 1 gives it');
    check(asked({ person: flute2, partChanges: [{ eventId: 'k1', pieceId: 'w', label: 'Flute 2', mine: false }] }, w('Flute 1', 'Flute 2')) === 'notYours', 'a part change taking their Flute 2 away leaves no part for their chair');
  }
  const words = [...Object.values(PIECE_WORDS), ...Object.values(PIECE_MARK)].join(' ');
  check(!/tacet|sit out|don't play|do not play/i.test(words) && !/[—–]/.test(words), `no state guesses that the player sits the piece out, and no dashes (${words})`);
  check(/\.filter\(x => \(x\.piece\.tacet \? x\.parts\.some\(p => p\.role !== 'score'\) : x\.parts\.length \|\| x\.scores\.length \|\| rank\.has\(x\.piece\.id\)\)\)/.test(app),
    'My parts lists every piece on the coming calls\' programs (a tacet placeholder is not repertoire, with or without a TACET score posted on it), not only those with a part');
  check(/const mine = playing\(parts\);\s*const state = pieceState\(piece, mine\.length\);/.test(app)
    && /\{state === 'unposted' && <p className="dir-member-piece-state">\{PIECE_WORDS\.unposted\}<\/p>\}/.test(app)
    && /\{PIECE_WORDS\.notYours\} If you play it, ask the office in <a href="#m-office" onClick=\{e => jump\(e, 'm-office'\)\}>Messages<\/a>\./.test(app),
    'a piece with no part says why, and a wrong chair links to the office thread');
  check(/\{\(parts\.length > 0 \|\| scores\.length > 0\) && <ul className="dir-line-list">/.test(app), 'the parts list shows only when there are parts (or a score to study)');
  // The folded row says the same answer in a word, and whether this phone holds the part (the checked list's word only).
  check(/\{state !== 'parts' \? <span className="dir-line-tag">\{PIECE_MARK\[state\]\}<\/span>/.test(app)
    && /const kept = mine\.map\(keptState\);/.test(app) && /\{tick && kept\.every\(k => k === 'saved'\) && <span className="dir-line-tag"/.test(app)
    && /const keptByPath = new Map\(saved\.map\(p => \[p\.path, p\]\)\);/.test(app),
    'a piece\'s folded row gives the same answers in a word, and "On this device" only when every part of theirs is a checked, current copy');
  // The staff player card lists the rest of the concert's program the same way.
  const card = readFileSync(new URL('../personnel/PlayerCard.tsx', import.meta.url), 'utf8');
  const mgr = readFileSync(new URL('../personnel/PersonnelManager.tsx', import.meta.url), 'utf8');
  check(/const unheld = props\.program\.filter\(p => !props\.parts\.some\(x => x\.pieceId === p\.id && !x\.bowing\)\);/.test(card) && /pieceState\(p, 0\) === 'unposted'/.test(card)
    && /program=\{concert \? concertPieces\(pieces, concert\)\.filter\(p => !p\.tacet\) : \[\]\}/.test(mgr),
    'the staff card\'s Parts tab lists the program pieces that give them no part, and why');
  // #concertmaster: one per roster, cleared and set in ONE batch (a refused clear never leaves two).
  check(/await concertmasterBatch\(others\.map\(p => p\.id\), id, on\);/.test(mgr)
      && /for \(const other of others\) b\.update\(doc\(dbRef, 'personnel', other\), \{ concertmaster: deleteField\(\), \.\.\.stamp \}\);\s*b\.update\(doc\(dbRef, 'personnel', id\), \{ concertmaster: on \? true : deleteField\(\), \.\.\.stamp \}\);\s*return b\.commit\(\);/.test(mgr),
    'the concertmaster toggle clears anyone else and marks this player in one batch');
}

// ── An open piece holds only what a player plays from (Grant, 2026-12-19: "No one needs to know any of that stuff"):
// its parts, the score, "Also on", why there is no part, and a principal's chairs. No piece notes and no Share there. ──
{
  const row = app.slice(app.indexOf('const pieceRow = '), app.indexOf('const setlistParts = '));
  check(row.length > 0 && !/piece\.notes|dir-member-piece-notes|NotesText|ClampedText|ShareButton/.test(row)
    && !/dir-member-piece-notes/.test(readFileSync(new URL('./member.css', import.meta.url), 'utf8') + readFileSync(new URL('./concertBooks.css', import.meta.url), 'utf8')),
    'an open piece shows no piece notes and no Share button, only what the player plays from');
}
{
  const rep = readFileSync(new URL('../repertoire/RepertoireManager.tsx', import.meta.url), 'utf8');
  check(/\{__ORG_PERSONNEL__ \? 'Notes for players' : 'Director notes'\}/.test(rep) && /Anyone with the link can read these on the piece's page\. The player page does not show them\./.test(rep),
    'the Repertoire form tells a personnel org the player page does not show the notes; the school\'s words stay');
}

// ── The office's Event form and piece form (#office-guards), personnel orgs
// only: every change a ternary on an existing child, so the school's form is
// unchanged. Parts reach a player through Posted parts alone; a call a
// contract names is cancelled, not deleted; a piece on a call is not deleted;
// a changed form asks before it closes; a call put back on drops its cancel
// note and offers to take its urgent post down. ──
{
  const g = await import('../schedule/formGuards');
  const base = { id: 'e1', type: 'Rehearsal', date: '2026-12-10', status: 'Scheduled', ensembleIds: ['o'], pieceIds: ['p1'], title: '' } as unknown as CalendarEvent;
  const asOpened = { ...base, notes: '', changeNote: '', studentIds: [], sharedBlock: false, pieceIds: ['p1', 'p2'] };
  const pieces = [{ id: 'p2', eventIds: ['e1'] }, { id: 'p3', eventIds: ['other'] }];
  check(!g.formChanged(asOpened, g.formBase(base, pieces, '2026-12-01')),
    'an untouched form is unchanged: blanks match absent fields, and a piece that names the call is part of what it opened with');
  check(g.formChanged({ ...asOpened, title: 'Dress' }, g.formBase(base, pieces, '2026-12-01'))
    && g.formChanged({ ...asOpened, pieceIds: ['p1'] }, g.formBase(base, pieces, '2026-12-01')),
    'a typed title, or a piece taken off, is a change');
  const fresh = { type: 'Rehearsal', ensembleIds: [], date: '2026-12-01', title: '', status: 'Scheduled', equipment: { chairs: undefined } };
  check(!g.formChanged(fresh, g.formBase(null, [], '2026-12-01')) && g.formChanged({ ...fresh, location: 'Hall' }, g.formBase(null, [], '2026-12-01')),
    'a new form is unchanged until something is typed into it');
  const contracts = [{ eventIds: ['e1'], status: 'Void' }, { eventIds: ['e2'] }, {}] as unknown as Contract[];
  check(g.contractsNaming(contracts, 'e1').length === 1 && g.contractsNaming(contracts, 'e3').length === 0,
    'a contract naming the call counts, a voided one too (it is a record); a season contract names none');
  const calls = [base, ev('e2', '2026-12-11', { pieceIds: [] }), ev('e3', '2026-12-12')];
  check(g.callsUsingPiece({ id: 'p1' }, calls).map(e => e.id).join() === 'e1'
    && g.callsUsingPiece({ id: 'p9', eventIds: ['e3'] }, calls).map(e => e.id).join() === 'e3'
    && g.callsUsingPiece({ id: 'p9' }, calls).length === 0,
    'a piece is on a call from either side of the link');

  // Delete on a call fails closed: Confirm only after a read that succeeded
  // and found no contract.
  const allowed = [
    g.deleteCallVerdict('open', { named: 0 }), g.deleteCallVerdict('open', { named: 2 }), g.deleteCallVerdict('open', 'failed'),
    g.deleteCallVerdict('open', null), g.deleteCallVerdict('wait', null), g.deleteCallVerdict('blocked', null), g.deleteCallVerdict('blocked', { named: 0 }),
  ].map(v => v.canDelete);
  check(allowed.join() === 'true,false,false,false,false,false,false',
    `Delete is offered only after a contracts read that succeeded and found none (got ${allowed.join()})`);
  const failedRead = g.deleteCallVerdict('open', 'failed');
  check(failedRead.say === 'Could not check the contracts. Try again.' && failedRead.failed && !failedRead.waiting,
    'a failed contracts read says so and offers Try again');
  check(/^2 contracts name this call, so it cannot be deleted\. Cancel it instead/.test(g.deleteCallVerdict('open', { named: 2 }).say),
    'a refused delete counts the contracts and offers Cancel');

  // Putting a cancelled call back on: the receipt loses the cancel only.
  const was = { status: 'Scheduled', startTime: '19:00', endTime: '21:30', location: 'Hall' } as const;
  const live = { startTime: '19:00', endTime: '21:30', location: 'Hall' };
  check(g.uncancelledReceipt({ ...was }, live) === 'clear' && g.uncancelledReceipt(undefined, live) === undefined,
    'a receipt holding only the cancel is cleared; no receipt, nothing to write');
  const movedRoom = g.uncancelledReceipt({ ...was }, { ...live, location: 'Choir room' });
  const movedDay = g.uncancelledReceipt({ ...was, date: '2026-12-09' }, live);
  check(typeof movedRoom === 'object' && !('status' in movedRoom) && movedRoom.location === 'Hall' && movedRoom.startTime === '19:00'
    && typeof movedDay === 'object' && !('status' in movedDay) && movedDay.date === '2026-12-09',
    'a receipt that also holds a move keeps the move and drops only the status, so Back to normal never cancels again');

  // Only the cancel's own post comes down.
  const posts = [{ id: 'a1' }, { id: 'a2' }];
  check(g.cancelPostId({ status: 'Cancelled', changeAnnouncementId: 'a2' }, posts) === 'a2'
    && g.cancelPostId({ status: 'Cancelled' }, posts) === undefined
    && g.cancelPostId({ status: 'Cancelled', changeAnnouncementId: 'gone' }, posts) === undefined
    && g.cancelPostId({ status: 'Scheduled', changeAnnouncementId: 'a2' }, posts) === undefined,
    'the post to take down is the one the call records, only while it is up; none when the call names none');

  const form = readFileSync(new URL('../schedule/EventForm.tsx', import.meta.url), 'utf8');
  check(/\{__ORG_PERSONNEL__ \? null : <div className="dir-field">\s*<div className="dir-label-row">\s*<label className="dir-label">Part books<\/label>/.test(form),
    'no Part books (nor My book) on a personnel org\'s Event form');
  check(/\{!__ORG_PERSONNEL__ && form\.type === 'Concert' && \(\s*<div className="dir-field">\s*<label className="dir-label">Roster for this concert<\/label>/.test(form),
    'no seating-chart roster on a personnel org\'s Event form');
  check(/\{\(__ORG_PERSONNEL__ \|\| form\.type === 'Concert' \|\| form\.type === 'Event' \|\| form\.type === 'Class'\) && \(/.test(form),
    'every call has a Title on a personnel org');
  check(/\{__ORG_PERSONNEL__ \? 'Notes for players' : 'Notes'\}/.test(form) && /placeholder=\{__ORG_PERSONNEL__ \? 'Players read these notes with the call\./.test(form),
    'the Notes box says players read it');
  check(/__ORG_PERSONNEL__ \? \(\s*<DeleteCall /.test(form)
    && /getDocsFromServer\(collection\(db, 'contracts'\)\)\.then\(\s*snap => \{ if \(live\) setRead\(\{ named: contractsNaming\(/.test(form)
    && /\(\) => \{ if \(live\) setRead\('failed'\); \}/.test(form)
    && /\{v\.canDelete \? <button className="dir-btn dir-btn-danger"[^>]*>Confirm Delete<\/button> : null\}/.test(form)
    && /onClick=\{onCancelInstead\}>Cancel the call instead<\/button>/.test(form),
    'Delete on a call reads contracts from the server and offers Confirm only on the verdict; Cancel is offered instead');
  const unc = form.slice(form.indexOf("if (event && event.status === 'Cancelled' && form.status !== 'Cancelled') {"));
  check(unc.length > 0
    && /^[^]{0,500}if \(\(form\.changeNote \?\? ''\) === \(event\.changeNote \?\? ''\)\) data\.changeNote = '';/.test(unc)
    && /const kept = uncancelledReceipt\(data\.changeFrom \?\? event\.changeFrom, \{ \.\.\.event, \.\.\.data \}\);\s*if \(kept === 'clear'\) data\.changeFrom = \(asked \? null : deleteField\(\)\)/.test(unc)
    && /if \(notifyCancel\) takeDown = cancelPostId\(event, announcementApi\.announcements, liveEvents\);/.test(unc)
    && unc.indexOf('announcementApi.deleteAnnouncement(takeDown)') > unc.indexOf('await whenQueued(onSave(data));')
    && unc.indexOf('await whenQueued(onSave(data));') > 0
    && !/bannersForEvents\(/.test(form)
    && /void announceChange\([^;]*\.then\(annId => linkCancelPost\(event\.id, annId\)\)/.test(form)
    && /cancellingNow \|\| \(!!event && form\.status !== 'Cancelled' && !!cancelPostId\(event, announcementApi\.announcements, liveEvents\)\)/.test(form)
    && /'Take down the urgent post about the cancellation'/.test(form),
    'a call put back on drops its cancel note and the cancel from its receipt, and takes down only the post its cancel made');
  const back = readFileSync(new URL('../../shared/overlayBack.ts', import.meta.url), 'utf8');
  check(form.includes('useModalA11y<HTMLDivElement>(() => closeOrAsk(), true')
    && form.split('closeOrAsk}').length - 1 === 2 && form.includes('{...backdropClose(closeOrAsk)}')
    && form.includes('const changed = formChanged(form, formBase(event, pieces, defaultDate, initialDraft));') && form.includes('function closeOrAsk() { askToClose(changed, onClose); }')
    && /if \(!changed\) close\(\);\s*else void ask\('Discard changes\?', 'Discard', 'Keep editing'\)\.then\(yes => \{ if \(yes\) close\(\); \}\);/.test(back),
    'Escape, Back, × and Cancel ask "Discard changes?" on a changed form, and Back is armed again when the answer is no');
  check(!/__ORG_PERSONNEL__\s*\?\s*'[^']*—/.test(form) && !/__ORG_PERSONNEL__\s*\?\s*"[^"]*—/.test(form),
    'no long dash in the Event form\'s personnel words');

  const rep = readFileSync(new URL('../repertoire/RepertoireManager.tsx', import.meta.url), 'utf8');
  const noLinks = '{__ORG_PERSONNEL__ && !(piece?.partsSharedUrl || piece?.partsUrl || piece?.partsLinks?.length) ? null : <div className={__ORG_PERSONNEL__ ? \'dir-field dir-part-link\' : \'dir-field\'}>';
  check(rep.split(noLinks).length - 1 === 3 && !rep.includes('Add a link'),
    'a piece takes no new part link on a personnel org; one saved with a link shows the fields so it can be cleared');
  const posted = rep.slice(rep.indexOf('function PostedParts('), rep.indexOf('function proofWords('));
  check(!/window\.open/.test(posted) && /createPortal\(/.test(posted) && /<PartReader bytes=\{reading\.bytes\}/.test(posted),
    'staff open a posted part in the in-app reader, never a new tab');
  const renames = readFileSync(new URL('../personnel/ReplacePart.tsx', import.meta.url), 'utf8').match(/export function RenamePart\([\s\S]*?\n\}\n/)?.[0] ?? '';
  const app = readFileSync(new URL('./MemberApp.tsx', import.meta.url), 'utf8');
  check(/const may = writesOrchestraLayer\(useCurrentDirector\(\)\);/.test(renames) && /if \(!may\) return null;/.test(renames) && /'X-Part-Rename': encodeURIComponent\(JSON\.stringify\(\{ path, was: label, label: to \}\)\)/.test(renames)
    && /<RenamePart path=\{p\.path\} label=\{p\.label\} \/><ReplacePart /.test(posted)
    && app.split('<RenamePart').length === 2 && app.includes('{preview && staff?.seat && <Suspense fallback={null}><RenamePart path={part.path} label={part.label} /></Suspense>}'),
    'a part is renamed from Repertoire and from My parts in Player view, by those who may add one, and never from a player\'s own page (#part-rename)');
  check(/piece\.partsProof && `proof \$\{proofWords\(piece\.partsProof\)\}`/.test(rep), 'the License line carries the proof');
  check(/\{callsUsingPiece\(piece, events\)\.length \? null : <button className="dir-btn dir-btn-danger"/.test(rep),
    'a piece any call has on its program cannot be deleted');
  const hook = readFileSync(new URL('../hooks/useRepertoire.ts', import.meta.url), 'utf8');
  const del = hook.slice(hook.indexOf('async function deletePieceAndHolders('), hook.indexOf('export function useRepertoire'));
  check(/if \(__ORG_PERSONNEL__\) \{\s*if \(await deletePieceAndHolders\(db, id, gone\)\) return;\s*\} else await deleteDoc/.test(hook)
    && /if \(piece\?\.memberParts\?\.length\) throw new Error\(/.test(del)
    && /catch \{\s*throw new Error\('Could not check the part assignments/.test(del)
    && /const batch = writeBatch\(dbRef\);\s*batch\.delete\(ref\);/.test(del) && /batch\.update\(d\.ref, \{\s*partHolders: holders\.filter\(h => h\.pieceId !== pieceId\)/.test(del)
    && /await batch\.commit\(\);\s*return held > 0;/.test(del) && !/void |\.catch\(/.test(del)
    && !/firebase\/storage|deleteObject/.test(hook),
    'a piece and its part changes go in one batch, a role that cannot write them is refused a piece with posted parts, there is no Undo when part changes went, and part files are never deleted');
  check(/try \{ await onDelete\(\); \} catch \(e\) \{\s*setSaving\(false\);\s*setSaveError\(/.test(rep),
    'a refused piece delete says why under the form');
  check(rep.includes('Players can open these links. Clear them and post parts through the Hub instead.'),
    'a piece with an old part link tells the office to clear it');
}

// ── A doubler gets every section's chat link (#messages) ──
{
  const calls = ['k1', 'r1'];
  const person = { section: 'Flute' };
  const view = {
    chairs: [{ eventId: 'k1', section: 'Flute 2' }, { eventId: 'old', section: 'Oboe' }],
    seats: [{ eventId: 'k1', section: 'Piccolo' }, { eventId: 'r1', section: 'piccolo' }, { eventId: 'gone', section: 'Alto Flute' }],
  };
  const got = playerSections(person, view, calls).join();
  check(got === 'Flute,Flute 2,Piccolo', `the roster's section, a concert's own chair and a doubled seat, once each, on live calls only (got ${got})`);
  check(playerSections(null, null, []).length === 0 && playerSections({ section: ' ' }, { chairs: [{ eventId: 'k1' }] }, ['k1']).length === 0, 'no section, no chat');
  check(/sections=\{playerSections\(person, view, calls\.map\(e => e\.id\)\)\}/.test(app), 'the page hands Messages every section, over its live calls');
  const msgs = readFileSync(new URL('../office/MemberMessages.tsx', import.meta.url), 'utf8');
  check(/const chats = sections\s*\.map\(section =>/.test(msgs) && /\{chats\.map\(c => \(\s*<li key=\{c\.section\}>\s*<a [^>]*href=\{c\.link\}[^>]*>[\s\S]{0,200}?Join the \{c\.section\} chat</.test(msgs) && !/\bsection: string\b/.test(msgs.slice(0, msgs.indexOf('}) {'))),
    'Messages shows one chat link per section, each named by its section');
}
check(/const \{ today, now: nowAt \} = orgClock\(ORG\.timezone\);/.test(app) && !/todayStr|toTimeString|new Date\(\)\.get(Hours|Minutes)/.test(app)
  && /import \{ isOver,[^}]*\} from '\.\.\/\.\.\/shared\/memberView';/.test(readFileSync(new URL('./playerPage.ts', import.meta.url), 'utf8')),
  'the page keeps the org\'s clock (orgClock) and memberPart\'s isOver, as the guard does');
// A year back is loaded only for a contract's own list of calls; every call,
// part and request reads `events`, cut back to today (#contract-calls).
check(/const until = useMemo\(\(\) => callsUntil\(today\), \[today\]\);/.test(app) && /useEvents\(\{ from: since, to: until \}\)/.test(app)
  && /const events = useMemo\(\(\) => yearEvents\.filter\(e => e\.date >= today\)/.test(app)
  && (app.match(/yearEvents/g) ?? []).length === 4, 'the page reads its calls in callsUntil\'s window, as memberPart does');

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
check(/canPrintContract\(c\) && \(/.test(app) && /<ContractPrintSheet contract=\{c\} calls=\{covers\} callsNote=\{coversNote\} \/>/.test(app), 'the player page prints ContractPrintSheet behind canPrintContract');
check(/printViaPopup\(/.test(app) && /className="dir-signup-print-host"/.test(app), 'the copy prints through printViaPopup from an off-screen host');

// ── Sign out (the pre-invitation review): asked first, in plain words, and
// the page itself deletes nothing, so Cancel (here or AuthGate's own
// question) keeps every saved part ──
check(signOutQuestion(2) === 'Sign out? Parts saved on this device will be removed.', 'with parts saved, the question says they go');
check(signOutQuestion(0) === 'Sign out?', 'with none saved, it still asks');
const leaveFn = app.slice(app.indexOf('function leave()'), app.indexOf('function leave()') + 700);
check(/if \(!\(await ask\(signOutQuestion\(saved\.length, waiting\), 'Sign out'\)\)\) return;\s*signOut\(\);/.test(leaveFn), 'leave() asks before it signs out, and stops on Cancel');
// Pictures on marks not yet in the Hub (#reader-pictures) are tried once more, and any still waiting are named: signing
// out deletes this device's store, and for them that is the only copy.
check(signOutQuestion(2, 1) === 'Sign out? 1 picture on your parts has not reached the Hub yet, and signing out deletes it from this device. Cancel, and sign out once you have a signal. Saved parts will be removed.'
  && signOutQuestion(0, 3).startsWith('Sign out? 3 pictures on your parts have not reached the Hub yet, and signing out deletes them') && !signOutQuestion(0, 3).includes('Saved parts'),
  'Sign out names the pictures still waiting, and says they go');
check(/const waiting = READS \? await import\('\.\/markImages'\)\.then\(m => m\.picturesWaiting\(\)\)\.catch\(\(\) => 0\) : 0;/.test(leaveFn)
  && /if \(leaving\.current\) return;/.test(leaveFn)
  && /void listParts\(uid, MARK_IMAGES\)\.then\(l => \(l\.some\(p => p\.label\) \? import\('\.\/markImages'\)\.then\(m => m\.sendWaiting\(\)\) : undefined\)\)\.catch\(\(\) => \{\}\);\s*\};\s*go\(\);\s*window\.addEventListener\('online', go\);/.test(app)
  && !/from '\.\/markImages'/.test(app),
  'the player page sends waiting pictures when it opens and when the signal is back, and asks how many still wait before Sign out (one question however often it is tapped); the picture code loads only when one waits');
{
  const door = readFileSync(new URL('../PersonnelEntry.tsx', import.meta.url), 'utf8');
  check(/import\('\.\/member\/markImages'\)\.then\(m => m\.picturesWaiting\(\)\)/.test(door) && /await ask\(signOutQuestion\(saved\.length, waiting\), 'Sign out'\)/.test(door),
    'the public menu\'s Sign out row names waiting pictures too');
}
// The one exception is the server saying the player's place on the roster
// has ended (#roster-ended): memberHome's 403 carrying ROSTER_ENDED, never a
// 403 alone. Their music goes then.
check(!/clearParts/.test(leaveFn), 'Sign out never deletes parts itself (AuthGate does, once the session has ended)');
check((app.match(/clearParts\(/g) ?? []).length === 1 && /else if \(res\.status === 403 && data\?\.code === ROSTER_ENDED\) \{[^}]*void clearParts\(\);/.test(app),
  'the page deletes parts only when memberHome says the player\'s place on the roster has ended');
check(/className="dir-header-icon-btn dir-member-signout"[^>]*>\s*<LogOut size=\{18\} aria-hidden \/> <span>Sign out<\/span>/.test(app), 'Sign out is labelled in words beside its icon');
check(/\{!preview && \(?\s*<button className="dir-header-icon-btn dir-member-signout"/.test(app), 'Player view has one way out, its own bar\'s: no Sign out in the page\'s header');
// At 200% zoom (about 187 to 280px wide) the name ran across Sign out: below
// 280px it is its icon alone and keeps its name for a screen reader.
check(/className="dir-header-icon-btn dir-member-signout" onClick=\{leave\} aria-label="Sign out"/.test(app), 'Sign out has its own accessible name');
// The pill's width must outrank the staff header's 44px squares (uiUpdates.css,
// 0,4,0); at 0,3,0 it lost and "Sign out" spilled out of a 44px circle (2026-12-19).
check(/\n\.dir-app\.dir-member > \.dir-header \.dir-header-icon-btn\.dir-member-signout \{\s*width: auto;/.test(readFileSync(new URL("./member.css", import.meta.url), "utf8"))
  && /\n\.dir-app \.dir-header :is\(\.dir-header-actions, \.dir-header-brand ~ div\) :is\(\.dir-hamburger, \.dir-header-icon-btn\) \{ width: 44px;/.test(readFileSync(new URL("../uiUpdates.css", import.meta.url), "utf8")),
  'Sign out\'s pill outranks the staff header\'s 44px squares (0,5,0 over 0,4,0)');
// Every control on the page measured at 250 to 1600px in all three text sizes (Dec 19, 2026):
// these are what kept the page from sliding sideways or a label leaving its button.
{
  const css = readFileSync(new URL("./member.css", import.meta.url), "utf8");
  check(/\.dir-library-details \{ flex-basis: 100%; min-width: 0;/.test(css) && /\.dir-library-sendbox \{ flex-basis: 100%; min-width: 0;/.test(css)
    && /\.dir-library-scan \{ flex-basis: 100%; min-width: 0; \}/.test(css)
    && /\.dir-member-main \.dir-tool-btn \{ max-width: 100%; white-space: normal; \}/.test(css)
    && /\.dir-member :is\(a\[href\^="mailto:"\], a\[href\^="http"\]\) \{ overflow-wrap: anywhere; \}/.test(css)
    && /\.dir-study-tools \{[^}]*flex-wrap: wrap;/.test(css)
    && /\.dir-member-principal-piece \{[^}]*grid-template-columns: minmax\(0, 1fr\);/.test(css)
    && /\.dir-member-chairs-btn \{[^}]*overflow-wrap: anywhere;/.test(css),
    'full-row library blocks shrink, page buttons wrap only when they must, long addresses break, the score bar, principal picker and chairs fold fit');
}
check(/@media \(max-width: 279\.98px\) \{\s*\.dir-app\.dir-member > \.dir-header \.dir-header-icon-btn\.dir-member-signout \{ width: 44px; padding: 0; flex-shrink: 0; \}\s*\.dir-member \.dir-member-signout > span \{ display: none; \}/.test(readFileSync(new URL("./member.css", import.meta.url), "utf8"))
  && /\.dir-member h1\.dir-header-title \{ overflow-wrap: break-word; \}/.test(readFileSync(new URL("./member.css", import.meta.url), "utf8")), 'below 280px Sign out is an icon, and the name wraps instead of running under it');
// "Sign out" is one line at every width and text size (#signout-one-line): no sheet lets its
// words wrap, and the buttons take their own row when the name needs the width.
{
  const sheet = (f: string) => readFileSync(new URL(f, import.meta.url), 'utf8');
  const sheets = ['./member.css', './playerHelp.css', '../../shared/personnelLook.css', '../../shared/hub2Glass.css', '../uiUpdates.css'].map(sheet);
  check(!sheets.some(c => /dir-member-signout[^{}]*>\s*span[^{}]*\{[^}]*(min-content|white-space: normal)/.test(c))
    && /\.dir-header-icon-btn\.dir-member-signout \{[^}]*white-space: nowrap;/.test(sheet('./member.css'))
    && /\n\.dir-app\.dir-member > \.dir-header \{ flex-wrap: wrap; row-gap: 6px; \}\s*\.dir-app\.dir-member > \.dir-header > \.dir-header-brand \{ width: min-content; \}/.test(sheet('./playerHelp.css')),
    'Sign out stays on one line, and Aa and Sign out drop to their own row only when a word of the name would break');
}
// The phone's menu strip hides what scrolls under it: near solid, the page's own colour.
check(/@media \(max-width: 1023\.98px\) \{\s*:root\[data-hub2="on"\] body \.dir-member-nav \{ background: color-mix\(in srgb, var\(--dir-bg\) 92%, transparent\); \}/.test(readFileSync(new URL("./member.css", import.meta.url), "utf8")),
  'the phone\'s menu strip is near solid under the look');
// Grant, 2026-12-19: the header and the strip ran to the screen's edges. The
// header stands on the cards' gutter (--m-edge-*, built from --m-gutter), the
// layout and the strip on the same gutter, and nothing in the strip slides off it (#short-menu).
{
  const css = readFileSync(new URL('./member.css', import.meta.url), 'utf8');
  check(/:root \.dir-app\.dir-member > \.dir-header\.dir-header \{\s*margin: 12px var\(--m-edge-r\) 4px var\(--m-edge-l\);/.test(css)
    && /--m-edge-l: max\(calc\(var\(--m-gutter\) \+ env\(safe-area-inset-left\)\)/.test(css)
    && /\.dir-member-layout \{[^}]*padding: 0 var\(--m-gutter\) 40px;/.test(css)
    && /\.dir-member-nav \{[^}]*padding: 12px calc\(var\(--m-gutter\) \+ env\(safe-area-inset-right\)\)/.test(css)
    && /\.dir-member-nav \{ flex-wrap: wrap; gap: 4px; \}/.test(css) && !/\.dir-member-nav \{[^}]*overflow/.test(css),
  'the header, the cards and the menu strip share one gutter, and on a phone what does not fit takes a second line: nothing slides past the edge');
}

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
check(/if \(err instanceof PartRefused\) fail\(err\.message\);\s*else if \(kept\)/.test(app), 'a refusal is shown before any saved-copy fallback');
check(/setPartError\(\{ text: err instanceof PartUnavailable \? err\.message : BOOK_NO_SIGNAL, at \}\)/.test(app), 'the part book shows the Hub\'s words too');
check(/if \(err instanceof PartRefused\) throw new PartRefused\(`\$\{pieceTitle\}, \$\{part\.label\}: \$\{err\.message\}`\);\s*bytes = kept\?\.bytes;/.test(app), 'in the part book, only a refusal skips the kept copy');
check(/\} else fail\(err instanceof PartUnavailable \? err\.message : PART_NO_SIGNAL\);/.test(app), 'a 5xx with nothing kept shows the Hub\'s words, not the connection');
// Shown where the player tapped: under My parts, or under a part request. Parts open from nowhere else (Grant, 2026-12-19).
check(!/errorLine\('top'\)/.test(app) && /\{errorLine\('list'\)\}/.test(app) && /type Where = 'list' \| 'requests';/.test(app) && /openPart\(part, piece\.title, 'list', e\.currentTarget, undefined, setOf\(concertId, 'list'\)\)/.test(app),
  'a part that fails says so under My parts, where it was tapped');
// A kept copy to fall back on: stalled wifi gives up after 8 seconds.
check(/download\(part\.path, part\.label, pieceTitle, !!kept\)/.test(app) && /AbortSignal\.timeout\(8000\)/.test(app), 'with a saved copy, a stalled download gives up and opens it');
// A part the device could not keep says it will need internet next time.
check((app.match(/\.catch\(\(\) => \{ unkept = true; \}\)/g) ?? []).length === 2 && /note: unkept \? NOT_KEPT : undefined/.test(app), 'a part that could not be saved says so');
check(app.split('PART_NO_SIGNAL').length === 4, 'the connection wording is used only where nothing opened (no answer, no saved copy): a part, a score');

// ── "No calls" and "No parts" are answers: they wait for the calendar and
// the library, not only memberHome ──
check(/const callsReady = !!view && !previewLoading && !eventsLoading;/.test(app) && /const partsReady = callsReady && !piecesLoading;/.test(app), 'ready means memberHome AND the events (and, for parts, the library) answered');
{ // Player view: the roster and the contracts pick the player, the other lists answer before the page says "none", and what comes in later shows.
  const office = readFileSync(new URL('./MusicianView.tsx', import.meta.url), 'utf8'), concerts = readFileSync(new URL('../hooks/useConcertPersonnel.ts', import.meta.url), 'utf8');
  check(/const picking = rosterLoading \|\| contractsLoading;\s*const id = picking \? '' :/.test(office) && /previewLoading=\{concertsLoading \|\| contactsLoading \|\| paymentsLoading \|\| marksLoading\}/.test(office) && /return \{ view: preview \?\? view, /.test(app)
    && /gate !== 'blocked' && !settled/.test(concerts) && /\(\) => setSettled\(true\)\)/.test(concerts),
  'Player view never says "none" while a list it reads is loading, and a blocked or failed load ends the wait');
}
check(/\{!callsReady \? null : !rehearsal \?/.test(app) && /\{callsReady && ahead\.map/.test(app), 'the Next rehearsal says nothing until the calls are known');
check(/\{!partsReady \? null : myParts\.length === 0/.test(app), 'My parts says nothing until the parts are known');
check(/<main className="dir-member-main">\s*(?:\{\/\*[^]*?\*\/\}\s*)?\{!settled && !error && \(?\s*<div id="m-next" className="dir-member-skel"/.test(app) && /const settled = callsReady && !postsLoading;/.test(app)
  && /\{\(settled \|\| error\) && <section className="dir-member-rehearsal" aria-labelledby="m-next">/.test(app),
  'one skeleton holds the top of the page until the calls AND the posts are known, so nothing in view moves when they land');
check(/\(moreCalls \? after : after\.slice\(0, 5\)\)\.map\(/.test(app) && /\{moreCalls \? 'Show fewer' : `Show \$\{after\.length - 5\} more`\}/.test(app), 'Coming up shows five, says how many more there are, and opens them');

// ── The page's order (#player-groups, Grant 2026-12-19): Announcements first
// ("An announcement needs everyone's attention immediately. It goes at the
// top"), then the call, what needs the player, the Home Screen steps, the
// calls after it; then the groups Music, Office, Contract and pay, This
// phone; the menu in the same order ──
{
  const at = (s: string) => app.indexOf(s);
  const order = ['<main className="dir-member-main">', 'aria-labelledby="m-news"', '{settled && tour.intro}', 'aria-labelledby="m-next"', '<PlayerTodo ', '<InstallCoach onHide=', 'aria-labelledby="m-calls"', 'id="g-music">Music</h2>', 'aria-labelledby="m-parts"', 'aria-labelledby="m-library"', 'id="g-office">Office</h2>', '<MemberMessages ', '<MemberRequests ', 'aria-labelledby="m-forms"', '<h2 id="m-pay" className="dir-member-group-title">Contract and pay</h2>', '<h2 id="m-profile" className="dir-member-group-title">My profile</h2>', 'id="g-phone">This device</h2>', '<MemberAlerts ', '<PlayerHelp '].map(at);
  check(order.every((n, i) => n > 0 && (i === 0 || n > order[i - 1])), `the sections are in order: Announcements (first in the page, before the welcome), Next rehearsal, To do, Home Screen steps, Coming up; Music (My parts, My library); Office (Messages, Requests, Forms); Contract and pay; My profile; This device (Alerts); Help (${order.join()})`);
  const menu = [...app.slice(at('const sections = ['), at('].filter(s => s.on)')).matchAll(/id: '(m-[a-z]+)'/g)].map(m => m[1]).join();
  check(menu === 'm-news,m-next,m-calls,m-parts,m-library,m-office,m-requests,m-forms,m-pay,m-profile,m-alerts,m-help', `the menu follows the page, Announcements first (${menu})`);
  check(/const \[here, setHere\] = useState\(''\);/.test(app) && /const litId = here \|\| sections\[0\]\.id;/.test(app) && /aria-current=\{litId === id \? 'location' : undefined\}/.test(app),
    'until the player scrolls or taps, the menu lights its first entry (Announcements when there are any)');
  check(/\{ id: 'm-calls', label: 'Coming up', Icon: CalendarDays, on: after\.length > 0, group: '' \}/.test(app) && /\{after\.length > 0 && \(\s*<section className="dir-member-calls" aria-labelledby="m-calls">/.test(app),
    'Coming up is in the menu exactly when its section shows');
  check(/\{ id: 'm-news', label: 'Announcements', Icon: Megaphone, on: posts\.length > 0, group: '' \}/.test(app)
    && /\{posts\.length > 0 && \(\s*<section className="dir-member-news" aria-labelledby="m-news">\s*<h2 id="m-news"><Megaphone size=\{16\} aria-hidden \/> Announcements<\/h2>/.test(app),
    'Announcements is a top section (h2, no group) headed "Announcements", in the menu exactly when it shows, and nothing at all when there are no posts');
  // Each menu entry is on exactly when its section renders.
  check(/\{ id: 'm-office', label: 'Messages', Icon: MessageCircle, on: !!preview \|\| \(!view && !error\) \|\| \(!!view && !!personnelId\), group: 'Office' \}/.test(app)
    && /\) : view && personnelId && \(\s*<MemberMessages /.test(app)
    && /\{ id: 'm-requests', label: 'Requests', Icon: Inbox, on: !!view && !!personnelId, group: 'Office' \}/.test(app)
    && /\{view && personnelId && \(\s*<MemberRequests /.test(app), 'Messages and Requests are in the menu exactly when their sections show, and Messages keeps its place while the page loads: the phone\'s strip does not grow under the thumb');
  check(/<h2 id="m-pay" className="dir-member-group-title">Contract and pay<\/h2>/.test(app), 'the heading is the menu\'s word');
  // The groups (#player-groups): a heading outside the panels for each, the
  // panels in it one heading level down, and the menu grouped the same way.
  const sheetG = readFileSync(new URL('./member.css', import.meta.url), 'utf8');
  check(['g-music', 'g-office', 'g-phone'].every(id => app.includes(`<h2 className="dir-member-group-title" id="${id}">`))
    && ['m-parts', 'm-library', 'm-forms'].every(id => app.includes(`<h3 id="${id}">`))
    && /<h3 id="m-requests">/.test(readFileSync(new URL('./MemberRequests.tsx', import.meta.url), 'utf8'))
    && /<h3 id="m-alerts">/.test(readFileSync(new URL('./MemberAlerts.tsx', import.meta.url), 'utf8'))
    && /<h3 id="m-office">/.test(readFileSync(new URL('../office/MemberMessages.tsx', import.meta.url), 'utf8')),
    'each group has its heading, and the panels in a group are one level down');
  check(/const menuGroups = sections\.reduce/.test(app) && /\{name && items\.length > 1 && <span className="dir-member-nav-label" aria-hidden="true">\{name\}<\/span>\}/.test(app),
    'the menu is in the page\'s groups, each named when it holds more than one entry');
  // On a phone: four places and More (#short-menu). Every other section is in More, by the same list, and lights it.
  check(app.includes("const MENU_MAIN = ['m-next', 'm-parts', 'm-office', 'm-pay'];")
    && app.includes('{sections.filter(s => !MENU_MAIN.includes(s.id)).map(s => <option key={s.id} value={s.id}>{s.label}</option>)}')
    && app.includes("aria-current={MENU_MAIN.includes(litId) ? undefined : 'location'}")
    && app.includes("className={MENU_MAIN.includes(id) ? 'dir-member-nav-main' : undefined} href=")
    && app.includes("onChange={e => (e.target.value === '/' ? navigate('/') : goTo(e.target.value))}>")
    && app.includes('{!preview && <option value="/">Calendar and news</option>}')
    && sheetG.includes('.dir-member-nav a[aria-current], .dir-member-nav .dir-member-nav-more:has([aria-current]) { background:')
    && sheetG.includes('.dir-member-nav :is(a[aria-current], .dir-member-nav-more:has([aria-current])) { background:')
    && /\.dir-member-nav \.dir-member-nav-more \{ display: none; \}\s*@media \(max-width: 1023\.98px\) \{/.test(sheetG)
    && /\.dir-member-nav a:not\(\.dir-member-nav-main\), \.dir-member-nav a svg \{ display: none; \}/.test(sheetG),
    'a phone\'s strip is four places and More; More lists every other section and is lit for them; the laptop lists them all');
  // On Windows an arrow takes a closed list's first choice at once: More would jump, "Add a section" would add one.
  const pick = readFileSync(new URL('../../shared/Pick.tsx', import.meta.url), 'utf8');
  check(pick.includes('<select {...(__ORG_PERSONNEL__ ? { onKeyDown: arrowOpens } : {})} {...props} ref={ref}')
    && /if \(e\.currentTarget\.value \|\| !\/\^\(Arrow\|Page\|Home\$\|End\$\)\/\.test\(e\.key\) \|\| !\('showPicker' in e\.currentTarget\)\) return;\s*e\.preventDefault\(\);\s*e\.currentTarget\.showPicker\(\);/.test(pick),
    'with nothing chosen yet, an arrow opens a list and takes nothing from it');
  // Every section is a panel by structure, grouped or not; the landing motion reaches them all.
  check(/\.dir-member-main section \{\s*scroll-margin-top: calc\(var\(--m-strip, 69px\) \+ 7px\);/.test(sheetG) && /setProperty\('--m-strip', `\$\{pinned \? strip\.offsetHeight : 0\}px`\)/.test(app) && /toggleAttribute\('data-tall', strip\.offsetHeight > innerHeight \/ 4\)/.test(app) && /\.dir-member-main \{ --m-strip: 21px; \}/.test(sheetG) && /:root\[data-hub2="on"\] body \.dir-member-main section \{/.test(sheetG)
    && /querySelectorAll<HTMLElement>\('\.dir-member-main section'\)/.test(readFileSync(new URL('./liquidTap.ts', import.meta.url), 'utf8')),
    'every section in the main column is a panel, inside a group too, and lands with the rest');
  // Close inside a group, far between groups.
  check(/\.dir-member-group \{ margin-top: 44px; \}/.test(sheetG) && /\.dir-member-group > :is\(section, \.dir-member-more\) \{ margin-bottom: 12px; \}/.test(sheetG), 'panels in a group sit close; groups stand apart');
  // The Next rehearsal is one call: the calls after it, the contract reminder and the calendar link live elsewhere.
  const hero = app.slice(app.indexOf('aria-labelledby="m-next"'), app.indexOf('<PlayerTodo '));
  check(!hero.includes('aria-label="After that"') && !hero.includes('dir-member-rehearsal-sign') && hero.indexOf('className="dir-member-rehearsal-music"') < hero.indexOf('className="dir-member-rehearsal-extra"'),
    'the Next rehearsal holds one call, its music before its extra details');
}
// My profile (#my-profile; Grant, 2027-01-02): a player changes four things about themselves and nothing else.
{
  const box = readFileSync(new URL('./MemberProfile.tsx', import.meta.url), 'utf8');
  check(box.includes("export interface ProfileFields { email: string; phone: string; address: string; payMethod: PayMethod | ''; payHandle: string }")
    && [...box.matchAll(/id="m-pro-([a-z]+)"/g)].map(m => m[1]).join() === 'email,phone,address,pay,payto', 'the form holds email, phone, mailing address and how they are paid, and no other field');
  check(/payMethodChoices\(PAY_METHODS, ORG\.payMethods, was\.payMethod\)/.test(box), 'and offers only the ways the orchestra pays');
  check(/\{!preview && \(\s*<button type="button" ref=/.test(box) && /onSave=\{saveProfile\}/.test(app) && /preview=\{!!preview\}/.test(app), 'the staff Player view shows it and has no way to change it');
  check(/body: JSON\.stringify\(\{ details \}\)/.test(app) && /filter\(\(\[k, v\]\) => v !== was\[/.test(box), 'only what they changed is sent, to memberHome');
  check(/You still sign in with <EmailText>\{signInEmail\}<\/EmailText>/.test(box), 'and it says the address they sign in with stays');
}
// A failed load offers Try again, and tries again when the signal returns.
check(/onClick=\{reload\}>Try again<\/button>/.test(app) && /window\.addEventListener\('online', reload\)/.test(app), 'a failed load has Try again, and reloads when back online');
check(!/#b91c1c|#b45309/.test(app), 'the page\'s error and warning colours are tokens with a dark value (member.css)');
check(/<ClampedText lines=\{2\} moreLabel="More" lessLabel="Less"><NotesText text=\{rehearsal\.notes\} \/>/.test(app), 'the rehearsal\'s notes are written through NotesText (links, lists), two lines then More');
{
  const [part, look] = ['../../shared/ClampedText.tsx', '../../shared/clampedText.css'].map(f => readFileSync(new URL(f, import.meta.url), 'utf8'));
  check(/clamp \? `\$\{className\} clamped` : className/.test(part) && /new ResizeObserver\(measure\)/.test(part) && look.includes('.clamped .rt { line-height: 1.55em; }')
    && look.includes('.clamped .rt > * { line-height: inherit; margin-block: 0; padding-block: 0; }') && look.includes('.clamped .rt-blank { display: none; }'),
    'a shortened post or note is cut between two lines: one line height, no typed blank line, asked again when the phone turns');
}
check(/if \(!uid \|\| !\(await ask\([^)]*\)\)\) return;\s*await deletePart\(uid, p\.path\)/.test(app), 'removing a part that is no longer posted asks first');
check(/<h1 className="dir-header-title">/.test(app), 'the player\'s name is the page\'s h1');
check(!app.includes('{!view ? null') && /\{!view \|\| previewLoading \? null : contracts\.length === 0/.test(app), 'only the contract (memberHome\'s own answer) waits on memberHome alone (in Player view, on the contracts)');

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

// The Next rehearsal's links (Open in Maps, the day-of phone number) read in the text colour, light and dark.
{
  const look = JSON.parse(readFileSync(new URL('../../../config/orgs/aiso.json', import.meta.url), 'utf8')).hub2;
  check(/\.dir-member-rehearsal-facts > a,\s*\.dir-member-rehearsal-call a \{ color: var\(--dir-text\);/.test(css), 'the phone number takes the page\'s link colour, as Open in Maps does');
  for (const th of ['light', 'dark'] as const) for (const ground of ['surface', 'bg'] as const) {
    const [fg, bg] = [look[th].ink, look[th][ground]];
    check(ratio(fg, bg) >= 4.5, `link (${th}) on ${ground} reads at ${ratio(fg, bg).toFixed(2)}:1 (needs 4.5)`);
  }
}

// The parts reader opens hidden under its melt, where its own focus() cannot
// land: its close button is the one the dissolve focuses once it shows.
// The reader, with its Save and Print helpers (partHandOver.ts, shared with PartFile.tsx: #reader-addon).
const reader = readFileSync(new URL('./PartReader.tsx', import.meta.url), 'utf8') + readFileSync(new URL('./partHandOver.ts', import.meta.url), 'utf8');
check(/<button ref=\{closeRef\} data-autofocus /.test(reader),
  'the reader\'s close button carries data-autofocus (focus lands once the reader shows)');
// A dialog: Back and Escape close it, Tab stays in it, focus returns; Close
// takes focus ONCE (not on every page turn); the page behind is inert.
check(/useModalA11y<HTMLDivElement>\(concert \? [^\n]* : onClose, true, \{ closeOnBack: true \}\)/.test(reader) && /<div ref=\{panel\} tabIndex=\{-1\} role="dialog"/.test(reader),
  'the reader is a dialog through useModalA11y, with Back');
check(/useEffect\(\(\) => \{ closeRef\.current\?\.focus\(\); \}, \[\]\);/.test(reader) && (reader.match(/closeRef\.current\?\.focus\(\)/g) ?? []).length === 1,
  'Close takes focus once, not on every render');
check(/e\.target !== closeRef\.current && !e\.target\.matches\('input\[type="color"\]:not\(:focus-visible\)'\) && e\.target\.closest\('button, a, input, select, textarea, summary'\)\) return;/.test(reader),
  'Space presses a focused Save or Print, and still turns the page from Close (a pedal never shuts the part) and from a colour box a touch left with the keyboard');
check(/e\.key === 'Home'/.test(reader) && /e\.key === 'End'/.test(reader) && /className="dir-part-reader-pageno" onClick=\{goTo\}/.test(reader),
  'Home, End, and a page number typed from the counter');
check(/\(e\.metaKey \|\| e\.ctrlKey\) && e\.key\.toLowerCase\(\) === 'p'/.test(reader), 'Cmd/Ctrl+P prints the part, not the screen');
check(reader.includes(`e.key.toLowerCase() === 'z' && WRITES && marks && !(e.target instanceof Element && e.target.closest('input:not([type="range"], [type="color"], [type="checkbox"], [type="radio"]), textarea, [contenteditable]'))`), 'Cmd/Ctrl+Z in a box to type in is that box\'s own, not a pen stroke off the page');
check(reader.includes('setPenPick(at => (at === OFF_BAR ? -1 : at)); pick(t); return;'), 'a tool picked by its letter drops only a place off the bar, so a lit copy of a pen stays the one changed');
check(/aria-live="polite">\{pages \? `\$\{pc >= 0 && page === pFirst \? `\$\{pieces\[pc\]\.title\}\. ` : ''\}\$\{lastOn > page \? `Pages \$\{page - pFirst \+ 1\} and \$\{lastOn - pFirst \+ 1\}` : `Page \$\{page - pFirst \+ 1\}`\} of \$\{pCount\}/.test(reader) && /role="img" aria-label=/.test(reader), 'the page count is read as "Page 1 of 3" (in score view "Pages 1 and 2 of 3"), by the piece in a book, which is named as it begins, and the page has a name');
// pdf.js loads inside the reader, so a phone that cannot load or run it
// (iOS before 16.4) gets the reader's own message, never the crash screen.
check(!/^import \{[^}]*\} from 'pdfjs-dist\/legacy\/build\/pdf\.mjs'/m.test(reader) && /import\('pdfjs-dist\/legacy\/build\/pdf\.mjs'\)/.test(reader)
  && /\}, \(\) => \{ if \(!dead\) setFailed\('app'\); \}\)\s*\.catch\(\(\) => \{ if \(!dead\) setFailed\('part'\); \}\);\s*return \(\) => \{ dead = true;/.test(reader)
  && /loading\.promise\.then\(d => \{ if \(!dead\) setPosted\(d\); \}, \(\) => \{ if \(!dead\) setFailed\('part'\); \}\)/.test(reader),
  'pdf.js is loaded by the open reader; failing to load it, or to open the part, is caught there, and told apart');
// A failed import() stays failed for the life of the page, so Try again
// reloads the app there (and says so); a part pdf.js could not open loads again.
check(/const retry = \(\) => \{ if \(failed === 'app'\) location\.reload\(\); else \{ setFailed\(null\); setAttempt\(n => n \+ 1\); \} \};/.test(reader)
  && /\{failed === 'app' \? 'Try again reloads the app, then open the part again\.' : 'Try again\.'\}/.test(reader) && /\}, \[bytes, attempt\]\);/.test(reader),
  'Try again reloads the app when pdf.js did not load, says so, and otherwise loads the part again');
check(/\{failed \? \([^]*?onClick=\{retry\}>Try again<[^]*?\{saves && <button[^>]*onClick=\{\(\) => \{ void hand\(savePart\); \}\}>[^]*?\) : !doc/.test(reader)
  && /\{saves && ' Or save it and open it in Files or forScore\.'\}/.test(reader),
  'a part that will not open offers Try again, and Save only where Save can work');
check(/if \(!marks \|\| !postedMarks\) return plain;\s*\/\/[^\n]*\n\s*if \(!posted\) \{ setInkNote\(MARKS_LEFT_OUT\); return plain; \}/.test(reader) && !/savePart\(asFile/.test(reader),
  'saved before it has opened, or when it will not open, a part goes without its marks only with a word about it');
check(/const hand = async \([^\n]*\n\s*setInkNote\(n => \(COPY_LACKS\.includes\(n\) \? '' : n\)\);/.test(reader),
  'what was said of the last copy is not left standing over the next one');
check(/const early = !postedMarks \? '' : !posted \? MARKS_LEFT_OUT : postedMarks\.parts\.every\(\(\{ path \}\) => ordKnown\.has\(path\) && cropsKnown\.has\(path\) && store\.current\.has\(path\) && \(layers\.has\(path\) \|\| refused\.current\.has\(path\)\)\) \? '' : MARKS_LATE;/.test(reader)
    && /\[SAVING_ALL, MARKS_LATE\]\.includes\(n\) \? '' : n\)\);\n\s*if \(early\) setInkNote\(early\);\n\s*\};/.test(reader),
  'a Save pressed before the marks and the page order of every part are here says so once the copy has gone');
// Save on a phone or tablet is the share sheet and nothing else: no share
// sheet for files, no Save button, and never an <a download> on a touch
// screen (WebKit 290847). A computer downloads.
check(/async function savePart\(f: File\) \{ const did = await sharePart\(f\); if \(!did && !isTouch\(\)\) downloadPart\(f\); return did; \}/.test(reader)
  && (reader.match(/downloadPart\(/g) ?? []).length === 2
  && /const canSave = \(\) => !isTouch\(\) \|\| !!navigator\.canShare\?\.\(\{ files: \[new File\(/.test(reader)
  && /\{!concert && !draw && saves && <button type="button" className="dir-part-reader-icon" onClick=\{\(\) => \{ void hand\(savePart\); \}\}/.test(reader),
  'a touch screen never downloads a part; with no share sheet it shows no Save at all');
// pdf.js lets go of each page once it is drawn, unless it is in view (#reader-speed): at most two pages
// stay decoded, a turn lets go of the last ones, and another part lets go of all of them.
check(/\} finally \{ letGo\(p, n\); if \(q2\) letGo\(q2, n \+ 1\); \}/.test(reader) && /\} finally \{ letGo\(q, n \+ 1\); \}/.test(reader)
  && /const letGo = \(q: PDFPageProxy, n: number\) => \{ if \(!inView\(n\)\) letGoUnlessHeld\(q\); \};/.test(reader)
  && /for \(const \[n, q\] of heldPages\.current\) if \(!inView\(n\)\) \{\s*heldPages\.current\.delete\(n\);\s*if \(\[\.\.\.heldPages\.current\.values\(\)\]\.includes\(q\)\) continue;[^\n]*\n\s*HELD_PAGES\.delete\(q\);\s*q\.cleanup\(\);\s*\}/.test(reader)
  && /for \(const q of heldPages\.current\.values\(\)\) \{ HELD_PAGES\.delete\(q\); q\.cleanup\(\); \} heldPages\.current\.clear\(\); \}, \[doc\]\);/.test(reader),
  'only the pages in view stay decoded; every other page is cleaned up once drawn');
// Page pictures made at posting (#reader-page-images): a page is painted from its picture only when the picture
// is as sharp as the draw and the same shape as the page, mapped onto the page's points; else pdf.js draws it.
// The player page hands pictures only to a part it may keep (never a view-only score), and the Hub serves them
// behind the part's own guard and hire-rights refusal.
{
  const app = readFileSync(new URL('./MemberApp.tsx', import.meta.url), 'utf8');
  const fn = readFileSync(new URL('../../../functions/src/memberPart.ts', import.meta.url), 'utf8');
  check(/\(soft \|\| img\.w >= whole\.width \* k \* 0\.9\) && Math\.abs\(img\.w \/ img\.h - whole\.width \/ whole\.height\) < 0\.02/.test(reader)
    && /if \(turn\) ctx\.transform\([^\n]*\n\s*ctx\.drawImage\(bm, -\(cut\?\.x \?\? 0\) \* k, -\(cut\?\.y \?\? 0\) \* k, whole\.width \* k, whole\.height \* k\);/.test(reader)
    && /const t = q\.render\(\{ canvas: c, viewport: vp, \.\.\.\(turn && \{ transform: turn \}\), \.\.\.DRAW \}\);/.test(reader)
    && /\(uid && !reading\.viewOnly \? \{ pageImages:/.test(app)
    && /if \(!\(await getPart\(uid, path\)\.catch\(\(\) => undefined\)\)\) return null;/.test(app)
    && /export async function servePages\([\s\S]{0,600}?const a = await partAccess\(db, personnelId, path, clock\);[\s\S]{0,200}?const blocked = rightsRefusal\(a, clock\.today\);/.test(fn),
    'page pictures paint only when sharp (or the phone size when a long score has no full size, #reader-phone-memory) and the page\'s shape, only for a kept part, behind the part\'s own guard');
}
// A page never waits long for its picture when the part is already here (#reader-slow-net).
{
  const late = new Set<string>();
  const after = (ms: number, x: string | null) => new Promise<string | null>(r => setTimeout(r, ms, x));
  check(await inTime(after(5, 'pic'), 'a', late, 60) === 'pic', 'a picture in time is used');
  check(late.size === 0, 'a picture in time marks nothing late');
  const slow = after(120, 'pic');
  check(await inTime(slow, 'a', late, 40) === null, 'a late one is not waited for');
  check(late.has('a') && !late.has('b'), 'only that copy is late');
  check(await inTime(Promise.resolve('pic'), 'a', late, 40) === 'pic', 'one already here is used even after a late one');
  check(!late.has('a'), 'and the copy is no longer late');
  check(await inTime(after(200, 'pic'), 'a', late, 40) === null, 'a second late one is not waited for either');
  await slow;
  check(await inTime(Promise.reject(new Error('no signal')), 'c', late, 40) === null, 'a refusal is no picture, never a throw');
  check(PICTURE_WAIT_MS === 3000, 'a page waits three seconds for its picture');
}
// Off a phone, the score is drawn from the part itself when its pictures are slow (#reader-slow-net).
check(/PHONE \? asked\.catch\(\(\) => null\) : inTime\(asked, ref\.sha256, latePictures\.current\)/.test(reader) && (reader.match(/await pics\(/g) ?? []).length === 1,
  'no page waits for its picture without a limit, but on a phone');
// The page strip and a snippet draw pages too: they never clean up a page the reader holds.
check(/letGoUnlessHeld\(pg\);/.test(readFileSync(new URL('./pagePicture.ts', import.meta.url), 'utf8')) && /return drawPicture\(doc, n, THUMB_PX, /.test(readFileSync(new URL('./PageScrubber.tsx', import.meta.url), 'utf8')) && /drawPicture\(eyeDoc!, n, 480, \(\) => \(gone\(\) \? '' : undefined\)\)/.test(reader) && /\} finally \{ letGoUnlessHeld\(p\); \}/.test(reader),
  'the page strip and a snippet leave the pages in view decoded');
// A new size stretches the page at once and is drawn sharp once it has held SETTLE_MS; every music draw skips annotations.
check(/wait = window\.setTimeout\(\(\) => ask\(next\), SETTLE_MS\);/.test(reader) && /const SETTLE_MS = 150;/.test(reader)
  && (reader.match(/\.\.\.DRAW \}\)/g) ?? []).length === 1 && (reader.match(/await paintPage\(/g) ?? []).length === 3 && /const DRAW = \{ intent: 'display', annotationMode: 0 \} as const;/.test(reader),
  'a resize stretches at once and draws once settled; music draws skip annotations');
// Instant turns (#reader-instant): each view is drawn once into a kept bitmap and a turn paints it at once;
// the rest of the piece is drawn after, nearest first, under a pixel cap that lets go of the farthest page.
check(/const hit = views\.get\(k0\);/.test(reader) && /if \(hit && \(zoom === 1 \|\| !up\)\) paint\(hit\);/.test(reader)
  && /const VIEW_CACHE_PX = PHONE \? 10_000_000 : 40_000_000;/.test(reader) && /while \(px > VIEW_CACHE_PX && views\.size > 1\)/.test(reader)
  && /for \(const \[n, h\] of zoom > 1 \? \[\[page, halfOn\] as \[number, boolean\], \.\.\.ahead\(\)\] : ahead\(\)\)/.test(reader) && /useLayoutEffect\(\(\) => \{\n {4}const canvas = canvasRef\.current;/.test(reader),
  'a turn paints an already drawn page at once, the rest are drawn after under a cap');
// The page holds each pointer until it lifts, so a finger lifted over the
// header cannot leave a stale pointer that turns the next touch into a pinch.
check(/if \(\(e\.button !== 0 && !\(pen && e\.button === 5\)\) \|\| !doc\) return;/.test(reader)
  && /\/\/ The first finger of a new touch \(or the mouse\) starts afresh\.\n\s*if \(e\.isPrimary\) pointers\.current\.clear\(\);\s*try \{ e\.currentTarget\.setPointerCapture\(e\.pointerId\); \}/.test(reader)
  && /onPointerUp=\{end\} onPointerCancel=\{end\} onLostPointerCapture=\{end\}/.test(reader)
  && /if \(g\?\.kind !== 'one' \|\| e\.type !== 'pointerup'\) return;/.test(reader),
  'the page holds each pointer, lets it go on lift, cancel or lost hold, and a fresh touch starts afresh');
// Under that hold a tap's click may not reach the side buttons, so a tap is
// read by where it lands, and the buttons answer only a key or a screen reader.
check(/const by = zoomed \? 0 : concert \? \(p\.x < w \* BACK_ZONE \? -1 : 1\) : p\.x < w \* SIDE_ZONE \? -1 : p\.x > w \* \(1 - SIDE_ZONE\) \? 1 : 0;\s*if \(by\) \{ lastTap\.current = null; step\(by\); return; \}/.test(reader)
  && /const press = \(e: React\.MouseEvent, by: 1 \| -1\) => \{ if \(e\.timeStamp - lastUp\.current > CLICK_AFTER_UP_MS\) step\(by\); \};/.test(reader)
  && /onClick=\{e => press\(e, -1\)\} aria-label="Previous page"/.test(reader) && /onClick=\{e => press\(e, 1\)\} aria-label="Next page"/.test(reader),
  'a tap on a side turns once, read where it lands; the side buttons still turn from a key or a screen reader');
// The zones (#tap-zones; Grant, 2026-12-31): a quarter back, half in the middle, a quarter on; and a tap never flashes its
// zone, wherever the reader was opened from (the office's is outside .dir-member).
check(SIDE_ZONE === 0.25 && /width: `\$\{SIDE_ZONE \* 100\}%`, background/.test(reader) && /left: `\$\{SIDE_ZONE \* 100\}%`, width: `\$\{\(1 - 2 \* SIDE_ZONE\) \* 100\}%`/.test(reader)
  && /^\.dir-part-reader, \.dir-study-area \{ -webkit-tap-highlight-color: transparent; \}/m.test(readFileSync(new URL('./member.css', import.meta.url), 'utf8')),
  'tap zones are 25 / 50 / 25, and a tap on the page flashes nothing in any reader');
// Zoom: pinch, double tap, the two buttons; up to 3x, drawn again at that size.
check(reader.includes('const clampZoom = (z: number) => (z < 1.05 ? 1 : Math.min(z, MAX_ZOOM));') && !/const MAX_ZOOM/.test(reader)
  && reader.includes('const z = g.z0 * dist(m, n) / g.d0; g.m1 = mid(m, n); lay(Math.min(Math.max(z, 1), MAX_ZOOM), g.z0, g, g.m0, g.m1); shrink(g.far ? z : 1, g.m1);'), 'zoom stops at MAX_ZOOM, and the page is never laid out below its fitted size');
check(/const px = Math\.min\(fitScale\(full, box, fitsWidth\(box, wide\)\) \* z \*/.test(reader) && /const d = await render\(page, halfOn, zoom\);/.test(reader) && /if \(zoom === 1\) keep\(k0, d\);/.test(reader) && /\}, \[doc, order, page, pages, halfOn, halfTurns, box, zoom, marks, concert, trim, crops, lines, lineDrops, wide, spread\]\);/.test(reader) && /doc\.getPage\(n\)/.test(reader)
  && /const top = h && n < pages \? document\.createElement\('canvas'\) : null;/.test(reader) && /if \(top && !dead\) \{\s*const q = await doc\.getPage\(n \+ 1\);/.test(reader)
  && /const beside = spread && n < pages && !starts\.includes\(n \+ 1\) \? document\.createElement\('canvas'\) : null;/.test(reader) && /beside \? doc\.getPage\(n \+ 1\) : null/.test(reader)
  // The sixth asks a page's size only, for a layer copied from it or pasted onto it.
  && (reader.match(/getPage\(/g) ?? []).length === 6 && /const v = \(await posted!\.getPage\(n\)\)\.getViewport\(\{ scale: 1 \}\); return \{ width: v\.width, height: v\.height \}; \} catch \{ return undefined; \}/.test(reader) && /const takeSnippet = async \(g: Ink\) => \{[\s\S]{0,1400}?const p = await doc\.getPage\(n\);/.test(reader),
  'the page on screen, and only it (with the next one in a half turn or beside it in score view), is drawn again at the zoomed size (sharp notes); a snippet draws its one page once, when it is taken');
check(/pointers\.current\.size === 2\) \{[\s\S]{0,400}kind: 'pinch'/.test(reader) && /zoomAt\(zoomed \? 1 : 2, p\)/.test(reader), 'two fingers pinch; a double tap zooms in or back out');
// Zoomed, taps and swipes stop turning (a finger moves the page instead); the keys still turn.
check(/\{doc && !zoomed && !draw && !concert && <>\s*<button data-side/.test(reader) && /if \(!zoomed && Math\.abs\(dx\) > SWIPE_PX/.test(reader), 'the sides and the swipe turn pages only when not zoomed');
// Visible page arrows (#reader-arrows; Grant, 2026-12-19): in every view but concert mode, their pointer kept off the stage.
check(/\{doc && !concert && <>\s*<button type="button" className="dir-part-reader-arrow" data-to="back" aria-label="Previous page" title="Previous page"/.test(reader)
  && /className="dir-part-reader-arrow" data-to="on" aria-label="Next page" title="Next page"/.test(reader)
  && /onPointerDown=\{hold\} onPointerMove=\{hold\} onPointerUp=\{hold\} onPointerCancel=\{hold\}/.test(reader) && /onPointerCancel=\{hold\} onClick=\{e => arrow\(e, 1\)\}/.test(reader) && /if \(room \|\| \(by < 0 \? page > 1 \|\| halfOn : lastOn < pages\)\) step\(by\);/.test(reader) && /className="dir-part-reader-area" onScroll=\{edges\}/.test(reader)
  && /\.dir-part-reader-arrow \{ position: absolute;/.test(readFileSync(new URL('./member.css', import.meta.url), 'utf8'))
  && !/data-bars="off"\][^{]*dir-part-reader-arrow/.test(readFileSync(new URL('./member.css', import.meta.url), 'utf8')),
  'a visible previous and next arrow on every reader view but concert mode, one turn a tap, still there when the bars hide');
check(/const by = e\.key === 'Enter' \? 0 : pedalBy\(rs\.pedal, e\.key\);\s*if \(by\) \{/.test(reader) && /useAwake\(\);/.test(reader) && /useAwake\(\);/.test(readFileSync(new URL('./HomeTools.tsx', import.meta.url), 'utf8')) && /navigator\.wakeLock\.request\('screen'\)/.test(readFileSync(new URL('./useAwake.ts', import.meta.url), 'utf8')),
  'the arrow and Page keys (a pedal) still turn, and the screen still stays awake');
// Sideways on a phone the page fits the width and scrolls down; a turn moves down the page first.
check(/=> box\.w > box\.h && \(wide \|\| box\.h < SHORT_AREA\);/.test(reader) && /\(byWidth \? room\.w \/ pg\.width : Math\.min\(room\.w \/ pg\.width, room\.h \/ pg\.height\)\);/.test(reader) && /const SHORT_AREA = 450;/.test(reader),
  'a short, wide area (a phone turned sideways) fits the page\'s width, and so does any wide area when the player asks (Fit width); anything else, the whole page');
// View settings (#reader-view): margins trimmed, fit width, the zoom and the contrast, kept per player per part.
check(/const flat = await cutOf\(p, n, base\), cut = quarter\(flat, base, n\);/.test(reader) && /const size = \{ width: cut\?\.width \?\? base\.width, height: cut\?\.height \?\? base\.height \};/.test(reader)
  && /p\.getViewport\(\{ scale: px, offsetX: -\(cut\?\.x \?\? 0\) \* px, offsetY: -\(cut\?\.y \?\? 0\) \* px \}\)/.test(reader)
  && /ctx\.scale\(w \/ g\.size\.width, H \/ g\.size\.height\);\s*toPagePoints\(ctx, g\);/.test(reader)
  && /return width \* height > full\.width \* full\.height \* 0\.96 \? null : \{ x, y, width, height \};/.test(reader),
  'with the margins trimmed the printed part fills the screen, a mark stays where it was written on the paper, and a page with nothing to trim is left whole');
// Crop (#reader-crop): Edition > Crop, page by page. Each page is cut its own part's way, and a list not read yet is never saved over.
const cropMode = readFileSync(new URL('./CropMode.tsx', import.meta.url), 'utf8');
check(/word="Crop" onClick=\{\(\) => \{ closeSheet\(\); openCrop\(\); \}\}/.test(reader) && /\{cropping && eyeDoc && \(\s*<CropMode doc=\{eyeDoc\} /.test(reader) && /const \[cropping, setCropping\] = useState\(false\);/.test(reader)
  && /had = ref && cropsOf\.get\(ref\.path\), crop = had && cropFor\(had, ref\.page\);\s*if \(crop\) return cropPoints\(crop, full\);/.test(reader) && /\|\$\{trim\}\|\$\{crops\}\|/.test(reader)
  && /\}, \[doc, order, page, pages, halfOn, halfTurns, box, zoom, marks, concert, trim, crops, lines, lineDrops, wide, spread\]\);/.test(reader),
  'Edition > Crop opens Crop; each page is cut by its own part and its own number, and a changed crop draws the pages again; Trim margins stays a switch of its own');
check(/if \(cropsKnown\.has\(onPart\)\) \{ setAuto\(false\); stillPage\(\); setCropping\(true\); \}\s*else setInkNote\(/.test(reader) && /if \(!span \|\| !cropsKnown\.has\(ref\.path\)\) return null;/.test(reader) && /count: countOf\(whole\), crop: crop && turnedBox\(crop, quarterAt\(n\)\)/.test(reader) && /const countOf = \(span: PartSpan\) => Math\.min\(span\.count, \(posted\?\.numPages \?\? 0\) - span\.start \+ 1\);/.test(reader)
  && /whenKnown\(marks\.ownerId, key, 'crop', /.test(reader) && /savePrefs\(c\.path, packCrops\(prefs\.get\(c\.path\) \?\? NO_PREFS, new Map\(\[\.\.\.c\.pages\]\.map\(\(\[p, crop\]\) => \[p, asKept\(c\.path, p, crop\)\]\)\), c\.count\), \(\) => setInkNote\(/.test(reader),
  'no crop is made or saved before the crops kept are in hand; a part of no known length has the pages of its file; both fields are saved together, and a refused save is said');
check(/if \(WRITES && marks && key\) writePrefs\(marks\.ownerId, key, path, p, failed\);\s*else if \(WRITES\) return;\s*\/\/[^\n]*\s*const \{ crop, pc, turn \} = readPrefs\(\{ prefs: p \}\);\s*setPrefs\(m => new Map\(m\)\.set\(path, \{ \.\.\.\(m\.get\(path\) \?\? NO_PREFS\), \.\.\.p, \.\.\.\(p\.pc \? \{ crop, pc, turn \} : \{\}\) \}\)\);/.test(reader),
  'a saved setting shows at once: a second save made before the store answers is built on the first; crops show as the store says them back, so the pages are not drawn twice');
check(/>Cancel</.test(cropMode) && />Done</.test(cropMode) && ['Apply to all pages', 'Apply to odd pages', 'Apply to even pages', 'Reset this page', 'Reset all pages'].every(w => cropMode.includes(`row('${w}'`))
  && /aria-label="Previous page"/.test(cropMode) && /aria-label="Next page"/.test(cropMode) && /<PageScrubber doc=\{doc\}/.test(cropMode) && /onDone\(\[\.\.\.edits\.values\(\)\], page\)/.test(cropMode),
  'Crop: Cancel and Done, one crop for all, odd or even pages, Reset for a page or for all, page arrows and the page strip; only Done hands anything over');
check(/if \(keep && partHere && Math\.abs\(to - view\.zoom\) > 0\.01\) savePrefs\(partHere, \{ zoom: Math\.round\(to \* 100\) \/ 100 \}\);/.test(reader) && /if \(z > 1 && !concert\) zoomAt\(z, undefined, false\);/.test(reader) && /zoomAt\(1, undefined, false\);/.test(reader) && /data-boost=\{view\.boost \|\| undefined\}/.test(reader),
  'the zoom a player leaves a part at comes back with the part; concert mode fits the page without forgetting it; More contrast is the player\'s switch');
check(/const to = at && scrolls\(\) \? scroller\.press\(by, at, rs\.slow \? SLOW_MS : undefined\) : null;\s*if \(!a \|\| to === null\) \{ turn\(by\); return; \}/.test(reader)
  && /if \(moves\(\)\) glideOn\(\);\s*else \{ scroller\.stop\(\); a\.scrollTop = to; \}/.test(reader) && /const moves = \(\) => !concert && readSettings\(\)\.anim && !matchMedia\('\(prefers-reduced-motion: reduce\)'\)\.matches;/.test(reader)
  // The glide (#reader-scroll-first) never goes on over another page, under a pen, or against a hand, a wheel or a zoom.
  && /if \(to === page\) \{ if \(halfOn\) turning\.current = true; return; \}[^\n]*\s*scroller\.stop\(\);[^\n]*\s*setMarkOn\(null\);/.test(reader) && /if \(writes\) \{\s*scroller\.stop\(\);/.test(reader) && /if \(pointers\.current\.size > 1\) scroller\.stop\(\);/.test(reader)
  && /if \(g\.moved && !g\.tapOnly && \(scroller\.stop\(\) \|\| a\.scrollTop !== \(g\.put \?\? g\.top\)\)\) g\.top = a\.scrollTop \+ dy;/.test(reader) && /if \(put >= 0 && Math\.abs\(a\.scrollTop - put\) > 2\) scroller\.stop\(\);/.test(reader)
  && /const turn = \(by: 1 \| -1, land: 'top' \| 'bottom' = by > 0 \? 'top' : 'bottom'\) => \{/.test(reader) && /else turnTo\(turnLands\(page, pages, by, spread, starts, rs\.single\), land\);/.test(reader),
  'a tap or a key reads down the page before it turns, and back up before it turns back');
check(/\{markOn && rs\.scrollMark && <ScrollMark key=\{markOn\.n\} at=\{markOn\.at\} left=\{markOn\.left\} \/>\}/.test(reader) && /<Row word="Red mark after scrolling" sw=\{rs\.scrollMark\}/.test(reader), 'a page that scrolled has a red mark where they were, until it turns, and a switch for it');
// Half-page turns (#reader-markings): only forward, only with the whole page
// on screen, and every other way of turning clears the half.
check(/if \(halfOn\) \{ if \(by > 0\) turnTo\(page \+ 1\); else \{ turning\.current = true; setHalf\(false\); \} \}\s*else if \(by > 0 && halves && whole && page < pages\) \{ turning\.current = true; setHalf\(true\); \}/.test(reader)
  && /const halves = halfTurns && !spread && lineOf\(page\) !== 1;/.test(reader) && /const halfOn = half && !spread && lineOf\(page\) !== 1;/.test(reader)
  && /const whole = !zoomed && !!a && \(!scrolls\(\) \|\| a\.scrollHeight <= a\.clientHeight \+ 1\);/.test(reader)
  && /const to = Math\.min\(Math\.max\(1, n\), Math\.max\(1, pages\)\);\s*setHalf\(false\);/.test(reader)
  && /turn\(dx < 0 \? 1 : -1, 'top'\);/.test(reader) && /<Row word="Half-page turn" sw=\{halfTurns\} off=\{spread\}/.test(reader),
  'a half turn shows the top of the next page first, then the page; a turn back, a swipe, Home, End or a page number never leaves a half behind; never while two pages show');
// The dot lies in the middle of the music: the page hears every touch there, and only a finger that goes up or down has the line.
const splitLine = readFileSync(new URL('./SplitLine.tsx', import.meta.url), 'utf8');
check(/onPointerDown=\{e => e\.preventDefault\(\)\} \/\/ the reader keeps/.test(splitLine) && !/setPointerCapture|onPointerMove/.test(splitLine)
  && /g\.line = g\.line === false && !!splitGrip\.current && Math\.abs\(dy\) > Math\.abs\(dx\);/.test(reader) && /if \(vk !== k && v\.n === d\.n && v\.h === d\.h\) \{ v\.c\.width = v\.c\.height = 0; views\.delete\(vk\); \}/.test(reader),
  'the half turn\'s dot takes no touch from the page but a drag up or down, and a page has one half view kept, wherever its line has been');
// The half turn's line (#reader-half-split): each page its part's own, kept only over a list in hand, and drawn again when it is let go.
check(/`\$\{n\}\|\$\{h && \(keptLine\(n\) \?\? 'middle'\)\}`/.test(reader) && /splitOn\(\(ref && linesOf\.get\(ref\.path\)\) \?\? \[\], ref\?\.page \?\? 0, rows\.cut, rows\.tall, quarterAt\(n\)\) \?\? 0\.5/.test(reader)
  && /whenKnown\(marks\.ownerId, key, 'hs', /.test(reader) && /const mayLine = !!here && !__ORG_STANDALONE__ && linesKnown\.has\(here\.path\);/.test(reader)
  && /\{halfOn && line && mayLine && !draw && !concert && !placing && !arranging && \(\s*<SplitLine key=\{page\}/.test(reader) && /const lineSet = [^\n]*\n\s*setLineDrops\(n => n \+ 1\);/.test(reader) && /onDrop=\{lineBack\}/.test(reader)
  && /\{mayLine && halfTurns && here && page < pages && <Row word="Half turn on this page" sw=\{halves\}/.test(reader),
  'the half turn\'s line is the page\'s own or the part\'s, moved only when those kept are in hand, never while marking or in concert mode; a page without one can have it again in Settings');
// Score view (#reader-score-view): a switch with the view settings, kept for the part; two pages only on a wide area, each region with its own columns.
check(/const spread = view\.two && box\.w > box\.h;/.test(reader) && /<Row word="Landscape double page" sw=\{view\.two\} onClick=\{\(\) => savePrefs\(partHere, \{ two: !view\.two \}\)\} \/>/.test(reader)
  && /const g = on \?\? regionAt\(shown\.current, fx, fy\);/.test(reader) && /ctx\.translate\(x0, 0\);\s*ctx\.scale\(w \/ g\.size\.width, H \/ g\.size\.height\);/.test(reader),
  'score view is the player\'s switch for the part, only on a wide area; a pointer marks the page it is on, and each page\'s marks are drawn in its own columns');
// Marks (#reader-markings, #pen-finger): who writes is pointerRole (markings.selfcheck.ts pins Grant's four rules).
// The reader asks it with the pointer's kind, a second touch, the Pencil seen this reading, and Mark; the hand holding the Pencil is ignored.
check(/pointerRole\(e\.pointerType, touch && !e\.isPrimary \? 2 : 1, pencil \|\| inks, draw && !concert,/.test(reader)
  && /if \(role === 'none' \|\| \(touch && e\.timeStamp - lastPen\.current < PALM_MS\)\) return;/.test(reader),
  'a finger writes in draw mode until a Pencil has been on the page; a palm beside the Pencil does nothing');
// A clean tap (the research's challenge round): where a Pencil is used, a
// finger turns or zooms only if it was short, nearly still, and no Pencil
// was down just before. Decided on the lift (handTurns). Starting values, for the iPad test.
check(/const MOVED_PX = 10;/.test(reader) && /export const TAP_MS = 250;/.test(readFileSync(new URL('./markings.ts', import.meta.url), 'utf8'))
  && /export const PALM_MS = 500;/.test(readFileSync(new URL('./markings.ts', import.meta.url), 'utf8'))
  && /const held = e\.timeStamp - g\.t;\s*const hand = pencil && e\.pointerType === 'touch' \? handTurns\(e\.timeStamp - lastPen\.current, held, g\.moved\) : undefined;\s*if \(hand === null\) return;/.test(reader)
  && /if \(hand \? hand !== 'tap' : g\.moved && !concert\) return;/.test(reader),
  'where a Pencil is used a finger turns the page only on a clean tap (short, nearly still, no Pencil just before), decided when it lifts');
check(/const all = typeof native\.getCoalescedEvents === 'function' \? native\.getCoalescedEvents\(\) : \[\], last = all\.at\(-1\);/.test(reader) && /samples = ours \? all : \[\];\s*const \[fromX, fromY\] = ink\.xy\.slice\(-2\);\s*(\/\/[^\n]*\n\s*const rubbed = new Map<Spill, StrokePatch>\(\);\s*)?for \(const ev of samples\.length \? samples : \[native\]\)/.test(reader),
  'every sample between events is drawn where the browser gives them, and the event itself where it does not');
check(/if \(e\.type === 'pointerup' \|\| !ink\.touch\) \{\s*const kept = commit\(ink\);/.test(reader)
  && /const letGo = \(g: Ink, now: number\) => \{\s*clearLive\(\);\s*dropLift\(g\);[\s\S]{0,600}?const back = eraseUndo\(g\);\s*if \(back\.length && g\.touch && now - g\.t0 < TAP_MS\) for \(const w of back\) send\(w, w\.spill, w\.patch\);\s*else if \(back\.length\) remember\(back\);\s*gesture\.current = null;\s*\};/.test(reader)
  && /if \(was\?\.kind === 'ink' && \(drop \|\| writes\)\) \{ if \(was\.touch\) letGo\(was, e\.timeStamp\); else endLine\(was, e\); \}\s*if \(writes\) \{[\s\S]{0,180}if \(was\?\.kind === 'pinch'\) zoomAt\(live\.current, undefined, true, false\);/.test(reader)
  && /gesture\.current = null;[\s\S]{0,200}if \(pen && !spot\) return;[^\n]*\n\s*\}/.test(reader),
  'a stroke is kept when the pointer lifts, and a Pencil\'s when the next one lands before its lift is heard; a finger the system takes back, or joined by a second finger, draws nothing');
check(/const p = pointAt\(g, fx, fy\);\s*if \(!on && offPaper\(g, \.\.\.p\)\) return null;[^\n]*\s*const \[x, y\] = heldPt\(g, \.\.\.p\);/.test(reader) && !/clientX[^\n]*\* *zoom|\/ *zoom\b[^\n]*clientX/.test(reader),
  'a stroke\'s points are shares of the page times its size in PDF points: zoom and the fit are not in them');
check(/send\(ref, place\.spill, \{ \[id\]: s, \.\.\.Object\.fromEntries\(place\.drop\.map\(d => \[d, null\]\)\) \}, ref\.sha256, here\);/.test(reader)
  && /send\(g\.on\.ref, spill, \{ \[id\]: \{ x: stamp\(\) \} \}\);/.test(reader) && !/deleteDoc|updateDoc/.test(reader),
  'a new stroke is one merged field, an erase is a tombstone on it, and the reader never deletes a doc');
// No marking mode to leave (2026-12-13): the tools put themselves away after
// a pause, never during a stroke, and never with the eraser left picked.
// No timer (withdrawn 2026-12-13): the tools stay until Done. A finger that
// draws is an explicit mode, framed, with a large Done; a pedal press or a
// page arrow ends it. The tool in hand, Undo and Done are always on the marking bar.
check(!/DRAW_IDLE_MS|awake\(/.test(reader)
  && /const fingerMode = draw && !pencil && !concert;/.test(reader) && /data-finger=\{fingerMode \|\| undefined\}/.test(reader)
  && /\.dir-part-reader\[data-finger\] :is\(\.dir-part-reader-room, \.dir-part-reader-duo\[data-on\] \.dir-part-reader-area\) \{ box-shadow: inset 0 0 0 4px var\(--dir-primary\); \}/.test(css)
  && /<button type="button" className="dir-part-reader-done" onClick=\{\(\) => toggleMark\(\)\} aria-label="Done marking" title="Done marking">Done<\/button>/.test(reader)
  // The marking bar holds the page arrows, Undo and Redo, and Done. Reading, Undo shows once there is something to undo.
  && /<span className="dir-part-reader-nav">\s*<button type="button" onClick=\{\(\) => \{ setSheet\(null\); setTray\(false\); turn\(-1\); \}\}/.test(reader)
  && /<button type="button" onClick=\{undoLast\} disabled=\{!canUndo\} aria-label="Undo"/.test(reader) && /<button type="button" onClick=\{redoLast\} disabled=\{!canRedo\} aria-label="Redo"/.test(reader)
  && /\{!concert && !draw && WRITES && marks && ready && canUndo && <button className="dir-tool-btn" style=\{action\} onClick=\{\(\) => \{ undoLast\(\); if \(shownStep\(undo\.current\) < 0\) panel\.current\?\.focus\(/.test(reader)
  && /setDraw\(!draw\);\s*setTool\(t\);/.test(reader),
  'the tools never put themselves away; finger drawing is a framed mode with Done in plain sight; while marking the bar holds the page arrows, Undo, Redo and Done, and reading, Undo shows once there is something to undo');
check(/writeMarks\(marks\.ownerId, key, ref\.page, spill, patch, sha256, ref\.path, /.test(reader)
  && /const on = partPath \? \{ path: partPath, part: partName \} : undefined;[\s\S]*?if \(db \|\| late\) \{\s*\/\/[^\n]*\n\s*const mine = \{ \.\.\.patch \};\s*const id = pageDocId\(page, spill\), store = db;\s*const sent = track\([^\n]*\(store \? setDoc\(doc\(store, path, id\), pageWrite\(patch, deleteField\(\), sha256, on\), \{ merge: true \}\) :[\s\S]*?return sent\.then\(\(\) => \{ settled\(\); markSubs\.get\(path\)\?\.forEach\(f => f\(false, \{ id, patch: mine \}\)\); \}, e => \{ settled\(\); tell\(false\); throw e; \}\);/.test(readFileSync(new URL('./markStore.ts', import.meta.url), 'utf8')),
  'a page of marks carries the part\'s Storage path (piece id and file) in the clear, not only its hash');
// Stamps (#reader-stamps, #reader-stamp-tray): one button on the strip opens a tray of pages (the last used, the starred, and
// the musician's groups), a tap or a drag puts one down, a drag on one moves it. Stored as strokes are.
check(/\['st', 'Stamps', StampIcon\]/.test(reader)
  && /\{tool === 'st' && tray && \(\s*<div ref=\{shrinkBack\} className="dir-part-reader-tray" role="group" aria-label="Stamps">/.test(reader)
  && /\{\[\{ id: 'recent', word: 'Recent' \}, \{ id: 'fav', word: 'Starred' \}, \.\.\.STAMP_CATS\]\.map\(k => \(\s*<button key=\{k\.id\} type="button" role="tab" aria-selected=\{cat === k\.id\}/.test(reader)
  && /\(cat === 'recent' \? recent : cat === 'fav' \? favs : stampsIn\(cat\)\.map\(d => d\.id\)\)\.filter\(g => stampBox\(g, 1\)\)\.map\(g => \(\s*<button key=\{g\} type="button" aria-pressed=\{glyph === g\} aria-label=\{stampName\(g\)\} title=\{stampName\(g\)\} onClick=\{\(\) => \{ setGlyph\(g\); setTray\(false\); if \(!justPut\.current\) choose\(null\); justPut\.current = false; \}\}/.test(reader)
  && /justPut\.current = !!p;\s*if \(p\) putStamp\(p\.on, g, p\.x, p\.y, now\);/.test(reader)
  && /if \(tool === id && id !== 'st' && id !== 'sh'\) \{ openSheet\('style', e\.currentTarget\); return; \}\s*setSheet\(null\); if \(id === 'st' \|\| id === 'sh'\) \{ aimAt\(e, '--rd-sheet-aim'\); setTray\(tool !== id \|\| !tray\); \} else setTray\(false\); pick\(id\);/.test(reader)
  && /\.dir-part-reader-tray \{ position: absolute; bottom: calc\(100% \+ 6px\);[^}]*width: min\(560px, calc\(100vw - 12px\)\);/.test(css)
  && /\.dir-part-reader-tray-grid > button \{ min-width: 48px; min-height: 52px;[^}]*touch-action: none; \}/.test(css)
  && /@media \(max-height: 500px\) \{\s*\.dir-part-reader-tray \{ max-height: none;[^}]*\}\s*\.dir-part-reader-tray-grid \{ grid-template-columns: none; grid-template-rows: repeat\(2, 52px\); grid-auto-flow: column;[^}]*overflow: auto hidden; \}\s*\.dir-part-reader-tray-grid > button \{ touch-action: pan-x; \}/.test(css),
  'one Stamps button opens a large tray of stamps in pages (last used, starred, and the musician\'s groups), floating over the foot of the page so the page does not move; on a short screen two rows scroll sideways, so every stamp is reached; a mouse\'s click after a drag out keeps the new stamp chosen');
// Sizes (#reader-stamp-tray, Grant 2026-12-18: "the stamps need to be sizeable"): each stamp keeps its own size for new ones,
// and a stamp on the page is sized by its handle or the tray's slider, one field written, with its Undo.
check(/const sizeFor = \(g: Glyph\) => clampWidth\('st', stampSizes\[g\] \?\? WIDTH\.st\);/.test(reader)
  && /const newStamp = \(on: Under, g: Glyph, x: number, y: number, now: number\) => \(\{ \.\.\.makeStamp\(g, colorOn\(on, 'st'\), x, y, now, sizeFor\(g\), styles\.st\.a\), \.\.\.stands\(on\) \}\);/.test(reader)
  && /send\(ref, c\.spill, \{ \[c\.id\]: \{ w: to \} \}\);\s*remember\(\[\{ path: ref\.path, page: ref\.page, spill: c\.spill, patch: \{ \[c\.id\]: \{ w: c\.s\.w \} \}, redo: \{ \[c\.id\]: \{ w: to \} \} \}\]\);\s*setChosen/.test(reader) && !/sizeStamp\(c\.s\.g/.test(reader)
  && /const w = clampWidth\('st', \(r\.w0 \* Math\.hypot\(p\.x - xy\[0\], p\.y - xy\[1\]\)\) \/ r\.d0\);/.test(reader)
  && /<span className="dir-part-reader-handle" onPointerDown=\{e => handleDown\(e, sel\)\}/.test(reader)
  && /aria-label=\{`Size of this \$\{stampName\(sel\.s\.g\)\}, in points`\}/.test(reader)
  && /aria-label=\{`Size of a new \$\{stampName\(glyph\)\}, in points`\}/.test(reader)
  && /const undoLast = \(\) => \{ choose\(null\); stepBack\(undo\.current, redo\.current\); \};/.test(reader)
  && /\.dir-part-reader-handle::before \{ content: ''; position: absolute; inset: -10px; \}/.test(css),
  'each stamp keeps its own size for new ones; a stamp on the page is sized by a handle or a slider, kept as one field, with its Undo');
// The handle (review of #406): a palm where a Pencil is used is the page's, never a size; the size kept is the one the drag
// reached, for the stamp it began on; a stamp let go mid-drag ends the drag; the chosen stamp follows its page on screen.
check(/const handleDown = \(e: ReactPointerEvent, c: Chosen\) => \{\s*\/\/[^\n]*\n\s*if \(notMine\(e\)\) return;\s*e\.stopPropagation\(\);/.test(reader)
  && /r\.w = w;\s*setChosenW\(w\);/.test(reader)
  && /if \(e\.type === 'pointerup' && r\.sid === c\.id && r\.w !== r\.w0\) resizeChosen\(c, r\.w\);/.test(reader)
  && /const selId = sel\?\.id;\s*useEffect\(\(\) => \{\s*const r = resizing\.current;\s*if \(!r \|\| r\.sid === selId\) return;\s*resizing\.current = null;\s*\/\/[^\n]*\n\s*setChosenW\(null\);\s*if \(lifted\.current === r\.sid\) \{ lifted\.current = null; wiped\(liveRef\.current\); onInk\(\); \}\s*\}, \[selId\]\);/.test(reader)
  && /const \[x, y\] = decodePts\(h\.s\.pts\), on = inView\(was\.on, x, y\), at = shownAt\.current;\s*return !on \? null :/.test(reader)
  && /if \(!shows\(u, x, y, 0\.1\)\) continue;/.test(reader) && /&& u\.r === on\.r\b/.test(reader)
  && /shown\.current = d\.regions\.map\(\(\{ pn, \.\.\.r \}\) => \(\{ \.\.\.r, ref: refOf\(pn\) \}\)\);\s*shownAt\.current = page;/.test(reader)
  && /const trayDown = \(e: ReactPointerEvent, g: Glyph\) => \{\s*justPut\.current = false;/.test(reader),
  'a palm by the handle never sizes a stamp; the size kept is the one the drag reached; the chosen stamp follows its page or is let go');
// Select (#reader-select; Grant 2026-12-18, "Everything that is in Newzik needs to be available in this app"): a lasso or a
// tap takes marks; they move, scale, take a colour or an opacity, and are copied, cut, pasted, duplicated or deleted.
check(/aria-label="Select: draw round marks, or tap one, to move, size, colour, copy or delete them" title="Select marks"\s*onClick=\{\(\) => \{ setSheet\(null\); setTray\(false\); pick\('sel'\); \}\}><Lasso size=\{20\} aria-hidden \/><\/button>/.test(reader)
  && /const ids = tap \? \(hit \? \[hit\.id\] : \[\]\) : lassoed\(all\.map\(h => \[h\.id, h\.s\] as const\), g\.xy\);/.test(reader)
  && /if \(id === lifted\.current \|\| liftedMany\.current\.has\(id\) \|\| onPaper\(s\) !== wo\) continue;/.test(reader),
  'Select takes marks by a lasso or a tap; the marks being dragged are drawn once, in hand');
check(/const v = all && Object\.fromEntries\(Object\.entries\(all\)\.filter\(\(\[k, f\]\) => \(was\[k\] \?\? null\) !== f\)\);/.test(reader)
  && /Object\.keys\(v\)\.map\(k => \[k, was\[k\] \?\? null\]\)/.test(reader)
  && /if \(step\.length\) remember\(step\);\s*(?:\/\/[^\n]*\n\s*)+else paintInk\(\);\s*\};/.test(reader)
  && /const onInk = useEffectEvent\(paintInk\), onOwn = useEffectEvent\(\(\) => \{\s*follow\(\);\s*if \(drawn\.current \|\| owing\.current\) return;\s*owing\.current = true;\s*queueMicrotask\(\(\) => \{ owing\.current = false; onInk\(\); \}\);\s*\}\);/.test(reader)
  && (reader.match(/drawn\.current = /g) ?? []).length === 2 && /drawn\.current = onPage \|\| !!hid;\s*if \(WRITES && marks && key\) writeMarks\([^\n]*\n\s*drawn\.current = false;/.test(reader) && (reader.match(/ref\.sha256, here\);/g) ?? []).length === 1
  && /\(\) => setInkNote\(NOT_LOADED\), store\.current\.get\(space\)\)\);/.test(reader)
  && /const step: UndoStep = \[\.\.\.fwd\]\.map\(\(\[spill, patch\]\) => \(\{ path: ref\.path, page: ref\.page, spill, patch: back\.get\(spill\) \?\? \{\}, redo: patch \}\)\);\s*for \(const w of step\) send\(ref, w\.spill, w\.redo \?\? \{\}\);\s*if \(step\.length\) remember\(step\);/.test(reader)
  && /remember\(unerase\(p\.on\.ref, p\.list\.map\(h => \(\{ id: h\.id, spill: h\.spill \}\)\)\)\);/.test(reader)
  && /const place = placeStroke\(docs, strokeBytes\(id, s\), now\);/.test(reader)
  && /if \(back\.size\) remember\(\[\.\.\.back\]\.map\(/.test(reader),
  'a change to marks held writes only the fields it changes, with ONE Undo that puts back what each had; delete is a tombstone Undo brings back; new marks (paste, duplicate) are placed with room and one Undo');
check(/if \(!p\.on\.ink\) change\(p, s => \(onPaper\(s\) \? null : \{ color: keptColor\(s\.tool, s\.tool === 'hi' \? hi : ink\) \}\)\);/.test(reader)
  && /change\(p, s => \(s\.tool === 'wo' \? null : \{ a: keptAlpha\(s\.tool, a\) \?\? null \}\)\)/.test(reader),
  'a colour for marks held: the highlighter\'s own shade on a highlight, never on white-out, a picture or a shared layer; an opacity never on white-out');
check(/^let clip: \{ path: string; page: number; list: Stroke\[\]; n: number; r: number; q: number \} \| null = null;$/m.test(reader) && !/localStorage[^\n]*clip|clip[^\n]*localStorage/.test(reader)
  && /if \(draw && \(tool === 'sel' \|\| tool === 'sh' \|\| tool === 'tx'\) && WRITES && marks && !\(e\.target instanceof Element && e\.target\.closest\('input, textarea, select'\)\)\) \{/.test(reader),
  'what is copied stays in memory, never on the device; Select\'s keys work only with Select in hand (or a shape or words just put down) and never in a box to type in');
check(/if \(e\.type === 'pointerup' && r\.key === heldKeyOf\(p\) && Math\.abs\(r\.k - 1\) > 0\.01\) change\(p, s => scaled\(s, r\.k, r\.cx, r\.cy\)\);/.test(reader)
  && /const pickDown = \(e: ReactPointerEvent, p: Picked\) => \{\s*if \(notMine\(e\)\) return;/.test(reader)
  && /if \(!held \|\| g\.sel\.key !== heldKeyOf\(held\)\) \{ paintInk\(\); return; \}/.test(reader)
  && /on = list\.length \? inView\(was\.on, x, y\) : null, at = shownAt\.current;/.test(reader),
  'Select\'s handle: a palm never scales; the scale kept is the one the drag reached, for the marks it began on; held marks follow their page or are let go');
check(/const keepDelta = |function keepDelta\(list: readonly Stroke\[\], on: Region, dx: number, dy: number\)/.test(reader)
  && /\[dx, dy\] = keepDelta\(held\.list\.map\(h => h\.s\), g\.on, g\.xy\[n - 2\] - g\.xy\[0\], g\.xy\[n - 1\] - g\.xy\[1\]\);/.test(reader)
  && /const from = fromClip\(g, !!to\), keep = g\.ink \? from\.filter\(s => s\.tool !== 'im'\) : from;/.test(reader)
  && /oy: c\?\.y, paper: \{ width, height \},/.test(reader) && /own = deg \? heldTo\(parts, put, \{ l: 0, t: 0, r: width, b: height \}, undefined, false\) : put,/.test(reader) && /const seen = !to && there\.some\(/.test(reader) && /const t = b && !seen && heldOn\(g, parts, put, false\);/.test(reader)
  && /\? y0 \+ Math\.min\(Math\.abs\(toY - y0\), roomAt\(on, /.test(reader)
  && /keepMany\(g, \(t \? keep\.map\(s => twisted\(s, t\)\) : there\)\.map\(s => \(g\.ink \? \{ \.\.\.s, color: 'k' as const \} : s\)\)\)/.test(reader)
  && /shown\.current\.find\(x => x\.ref\?\.path === mine\?\.path && x\.ref\?\.page === mine\?\.page\)/.test(reader)
  && /const step = undo\.current\.at\(-1\) !== top \? undo\.current\.at\(-1\) : undefined;\s*if \(!step\) return;/.test(reader)
  && /const merged = was\?\.key === key && at - was\.t < COLOR_MERGE_MS && undo\.current\.at\(-2\) === was\.step \? mergeLastTwo\(\) : undefined;\s*lastRecolour\.current = \{ key, t: at, step: merged \?\? step \};/.test(reader)
  && /\{ \.\.\.w, patch: fields\(w\.patch, c\.patch\), redo: fields\(c\.redo, w\.redo\) \}/.test(reader)
  && /if \(!\(changes \|\| toolBox \|\| sheet \|\| tray\)\) \{ setHeld\(null\);/.test(reader)
  && /const t = list\.length \? heldOn\(on, list\.map\(partOf\), \{ dx, dy, k: 1, deg: 0, cx: 0, cy: 0 \}\) : \{ dx, dy \};/.test(reader)
  && /const ToolIcon = tool === 'sel' \? Lasso :/.test(reader)
  && /if \(!e\.repeat\) pastePicked\(\);/.test(reader) && /if \(!e\.repeat\) duplicatePicked\(h\);/.test(reader)
  && /if \(s\.tool !== 'wo'\) \{ drawMark/.test(reader),
  'Select keeps a move on its part of the page; paste lands on the reader page, in black on a shared layer; the custom colour writes once; Escape lets go before it closes');
check(/const settle = \(\) => \{\s*const at = ink\.still;\s*if \(gesture\.current !== ink \|\| ink\.straight \|\| ink\.snap \|\| !at\) return;\s*\/\/[^\n]*\n\s*const got = snapOn\(ink\.on, ink\.xy, \(3 \* MOVED_PX\) \/ ink\.pxPerPt\);\s*if \(!got\) return;\s*if \(got\.kind === 'shape'\) \{ ink\.snap = got; ink\.xy = got\.pts\.slice\(\); \}\s*else if \(Math\.hypot\(at\.x - ink\.xy\[0\], at\.y - ink\.xy\[1\]\) \* ink\.pxPerPt < 3 \* MOVED_PX\) return;\s*else \{ ink\.straight = true; ink\.xy = \[ink\.xy\[0\], ink\.xy\[1\], at\.x, at\.y\]; \}/.test(reader)
  && /if \(ink\.snap\) ink\.xy = ink\.snap\.pts\.slice\(\);\s*else if \(ink\.shape \|\| ink\.straight \|\| ink\.snip\) ink\.xy = \[ink\.xy\[0\], ink\.xy\[1\], \.\.\.ink\.xy\.slice\(-2\)\];/.test(reader)
  && /const HOLD_MS = 600;/.test(reader) && /const LATE_MS = 50;/.test(reader) && /if \(gesture\.current === ink && performance\.now\(\) - due > LATE_MS \/ 5\) late\(\); else settle\(\); \}, LATE_MS\);\s*\};\s*holdTimer\.current = window\.setTimeout\(late, HOLD_MS\);/.test(reader)
  && /const sh = shapeOn\(g\.on, g\.shape, colorOn\(g\.on, 'sh'\), g\.xy, stamp\(\), styles\.sh\.w, styles\.sh\.a\);\s*const kept = sh && keepMark\(g\.on, sh, sh\.t\);\s*(?:\/\/[^\n]*\s*)*if \(kept\) setHeld\(holdable\(g\.on, \[\{ \.\.\.kept, s: sh \}\]\)\);\s*else if \(g\.t0 - cardShut\.current > \(g\.touch \? 0 : PALM_MS\)\) setHeld\(null\);/.test(reader)
  && /\{tool === 'sh' && tray && \(\s*<ShapesCard id=\{shape\} look=\{heldOne\?\.tool === 'pen' \? \{ c: heldOne\.color, w: heldOne\.w, a: alphaOf\(heldOne\), \.\.\.lookNow\?\.v \} : styles\.sh\} colors=\{pen === 'mine'\} recent=\{recentColors\}\s*onShape=\{id => \{ setShape\(id\); keepJson\(SHAPE_KEY, id\); \}\}\s*onLook=\{\(v, done\) => \{\s*\/\/[^\n]*\s*restyle\('sh', v\);\s*if \(done && v\.c && !recentColors\.includes\(v\.c\)\) noteColor\(v\.c\);\s*(?:\/\/[^\n]*\s*)?if \(selNow\) \{ if \(done && v\.c && looking\.current\?\.c\) oneColour\(selNow, \(\) => lookHeld\(selNow, v, true\)\); else lookHeld\(selNow, v, done\); \}\s*\}\} \/>/.test(reader)
  && /const openTool = [^\n]*setSheet\(null\); setTray\(false\);/.test(reader)
  && /const shutCard = \(e: ReactPointerEvent\) => \{\s*if \(tool !== 'sh' \|\| !tray\) return;\s*cardShut\.current = e\.timeStamp;\s*setTray\(false\);\s*if \(\(e\.pointerType === 'touch' && pencil\) \|\| \(e\.target as Element\)\.closest\('\.dir-part-reader-arrow'\) \|\| !onPage\(e\)\?\.g\.ref\) \{ e\.stopPropagation\(\); hushed\.current = true; \}/.test(reader)
  && /else if \(!ink\.rub && !ink\.put && !ink\.sel && \(ink\.tool === 'pen' \|\| ink\.tool === 'hi'\)\) holdWatch\(ink\);/.test(reader)
  && (reader.match(/onClick=\{\(\) => \{ pick\(inHand, c\); closeSheet\(\); \}\}/g) ?? []).length === 2 && !/tune\('pen'/.test(reader)
  && /if \(isColor\(c\)\) pick\(inHand, c, true\); \}\}/.test(reader),
  'a pen or highlighter line held still for a moment straightens (start to where it stopped) and then follows as a straight line, or, drawn as a box, circle, triangle, hairpin, accent or slur, is made that shape clean and stays put (#reader-snap); a shape has a colour, width and opacity of its own, and no pen changes with it (#reader-shape-look) (on a shared layer, the layer\'s); one card holds the shapes, colours, size and opacity, and stays open until the page is touched');
check(/for \(let i = 2; i < g\.xy\.length; i \+= 2\) far = Math\.max\(far, Math\.hypot\(g\.xy\[i\] - g\.xy\[0\], g\.xy\[i \+ 1\] - g\.xy\[1\]\)\);\s*const tap = far < MOVED_PX \/ g\.pxPerPt;\s*const words = tool === 'tx' && tap \? strokesOn\(ref\)\.filter\(h => h\.s\.tool === 'tx' && hitsStroke\(h\.s, g\.xy\[0\], g\.xy\[1\], \(g\.touch \? ERASER_PX \/ 2 : 1\) \/ g\.pxPerPt\)\)\.pop\(\) : undefined;\s*if \(tool === 'tx'\) \{ typeAt\(g\.on, g\.xy\[0\], g\.xy\[1\], words\); return; \}/.test(reader)
  && /const now = makeText\(value, 'k', 0, 0, 0\)\?\.s;\s*if \(!now\) return old;/.test(reader) && /const next = now === s\.s && w === s\.w \? s : laidText\(on, \{ \.\.\.s, s: now, w \}\);\s*change\(\{ on, at: page, list: \[old\] \}, \(\) => \(\{ s: next\.s \?\? null, w: next\.w, color: next\.color, pts: next\.pts \}\)\);/.test(reader),
  'with Text in hand a tap on typed words changes them, their size and colour: only what differs, one Undo; blank or unchanged changes nothing');
check(/const UNDO_STEPS = 1000;/.test(reader)
  && /const runs = cutsPart\(s\) \? cutLine\(decodePts\(s\.pts\), cx, cy, r \+ s\.w \/ 2\) : rubsOut\(s, cx, cy, r\) \? \[\] : null;/.test(reader)
  && /if \(!runs \|\| \(runs\.length === 1 && sameLine\(runs\[0\], decodePts\(s\.pts\)\)\)\) continue;/.test(reader)
  && /if \(made\.has\(id\)\) \{ made\.delete\(id\); put\(spill, \{ \[id\]: null \}\); \}\s*else \{ g\.erased\.push\(\{ id, spill \}\); put\(spill, \{ \[id\]: \{ x: now \} \}\); \}/.test(reader)
  && /for \(let i = 1; i <= steps; i\+\+\) rubAt\(g, here, out, put, [^\n]*\);\s*if \(!gather\) flushRub\(g, out\);/.test(reader)
  && /if \(ink\.rub\) eraseAt\(ink, p\.x, p\.y, rubbed\);\s*\}\s*if \(rubbed\.size\) flushRub\(ink, rubbed\);/.test(reader)
  && /for \(const \[spill, patch\] of out\) send\(ref, spill, patch, pages\?\.has\(pageDocId\(ref\.page, spill\)\) \? undefined : ref\.sha256\);/.test(reader)
  && /const place = pieces\.length \? placeStroke\(docs\(\), /.test(reader)
  && /if \(cx < b\.x0 - m \|\| cx > b\.x1 \+ m \|\| cy < b\.y0 - m \|\| cy > b\.y1 \+ m\) continue;/.test(reader)
  && /const steps = Math\.min\(64, Math\.max\(1, Math\.ceil\(Math\.hypot\(x - fx, y - fy\) \/ \(r \/ 2\)\)\)\);/.test(reader)
  && /\.\.\.Object\.fromEntries\(pieces\.filter\(\(\[, p\]\) => p\.spill === spill\)\.map\(\(\[id\]\) => \[id, \{ x: now \}\]\)\),/.test(reader)
  && /\{ const back = eraseUndo\(ink\); if \(back\.length\) remember\(back\); \}/.test(reader)
  && /<Opt Icon=\{Scissors\} word="Part of a line" on=\{eraseMode === 'part'\}/.test(reader),
  'the precise eraser takes only the part of a line it rubs (the rest kept as new marks, the way between samples rubbed too), anything else whole; one write a page doc a pointer event, a new spill doc stamped with the copy, room counted with what is gathered; a piece it cuts again is deleted, a cut that changes nothing is skipped; ONE Undo brings the lines back and takes the pieces away; Undo reaches 1,000 steps');
check(/const centre = g\.at && !concert \? toScreen\(g\.on, at\[0\], at\[1\]\) : null;\s*if \(centre\) showLoupe\(centre\); else noLoupe\(\);/.test(reader)
  && /const noLoupe = \(\) => \{ if \(loupeRef\.current\) loupeRef\.current\.hidden = true; \};/.test(reader)
  && /const centre = sh && g\.at && !concert \? toScreen\(g\.on, \.\.\.placedAt\(g\.shape, decodePts\(sh\.pts\), g\.xy\[2\], g\.xy\[3\]\)\) : null;\s*if \(centre\) showLoupe\(centre, g\.at\); else noLoupe\(\);\s*return;/.test(reader)
  && /const centre = e\.pointerType !== 'mouse' && 'ends' in r\.f \? toScreen\(p\.on, r\.x, r\.y\) : null;\s*if \(centre\) showLoupe\(centre, \[e\.clientX, e\.clientY\]\);/.test(reader)
  && /const \[fx, fy\] = viewAt\(on, x, y\);\s*return \[r\.left \+ fx \* r\.width, r\.top \+ fy \* r\.height\];/.test(reader)
  && /if \('filter' in ctx\) ctx\.filter = look\.filter \|\| 'none';/.test(reader)
  && /if \(\(ink\.put \|\| ink\.shape\) && ev\.pointerType !== 'mouse'\) ink\.at = \[ev\.clientX, ev\.clientY\];/.test(reader)
  && (reader.match(/if \(e\.pointerType !== 'mouse'\) g\.at = \[e\.clientX, e\.clientY\];/g) ?? []).length === 2
  && /const clearLive = \(\) => \{ wiped\(liveRef\.current\); noLoupe\(\);/.test(reader)
  && /endPull\(\);\s*\/\/ Where the drag reached/.test(reader)
  && /const endPull = \(\) => \{\s*pulling\.current = null;\s*liftedMany\.current = new Set\(\);\s*wiped\(liveRef\.current\);\s*noLoupe\(\);\s*setPullPts\(null\);\s*\};[\s\S]{0,140}?const dropPull = \(\) => \{ endPull\(\); paintInk\(\); \};/.test(reader)
  && /const lookKept = \[heldShown, heldOne\?\.w, heldOne\?\.color, heldOne\?\.a\]\.join\(\), \[lookWas, setLookWas\] = useState\(lookKept\);\s*if \(lookKept !== lookWas\) \{ setLookWas\(lookKept\); if \(lookNow\?\.done\) setLookNow\(null\); \}/.test(reader) && /setLookNow\(\{ v: all, done \}\);\s*if \(done\)/.test(reader)
  && /const pulls = pulling\.current\?\.touch;\s*if \(pulls\) dropPull\(\);\s*\/\/[^\n]*\n\s*else if \(pen && endDrag\(e\) && tool === 'sel'\) return;\s*if \(!pen && \(pulls \|\| \(!e\.isPrimary && \(scaling\.current \|\| resizing\.current\)\)\)\) \{ hushed\.current = true; return; \}\s*const was = gesture\.current;/.test(reader)
  && /const takeHandle = \(e: ReactPointerEvent\): boolean => \{\s*if \(pulling\.current\?\.touch\) dropPull\(\);\s*if \(e\.pointerType !== 'pen'\) return true;\s*freeGrip\(\);\s*lastPen\.current = e\.timeStamp;\s*if \(!pencil\) setPencil\(true\);\s*const g = gesture\.current;\s*\/\/[^\n]*\n\s*if \(g\?\.kind === 'pinch'\) \{ twistEnd\(g, false\); zoomAt\(live\.current\); pointers\.current\.clear\(\); gesture\.current = null; \}\s*if \(g\?\.kind === 'ink' && g\.touch\) letGo\(g, e\.timeStamp\);\s*else if \(g\?\.kind === 'ink'\) \{ endLine\(g, e\); return false; \}\s*return !endDrag\(e\);/.test(reader)
  && /const endLine = \(g: Ink, e: ReactPointerEvent\) => end\(\{ \.\.\.e, type: 'lostpointercapture', clientX: g\.now\[0\], clientY: g\.now\[1\], pointerId: g\.id, pointerType: 'pen' \}\);/.test(reader)
  && /if \(own\) onOwn\(\); else onMarks\(same\);/.test(reader) && /if \(own\) \{ onOwn\(\); return; \}/.test(reader)
  && ['pickMove(e, selNow); pickUp(e, selNow);', 'pullMove(e, selNow); pullUp(e, selNow);', 'handleMove(e, sel); handleUp(e, sel);'].every(both => reader.includes(`onPointerUp={e => { ${both} }}`))
  && (reader.match(/e\.stopPropagation\(\);\s*if \(!takeHandle\(e\)\) return;/g) ?? []).length === 3
  && /ctx\.globalCompositeOperation = look\.mixBlendMode === 'multiply' \? 'multiply' : 'source-over';/.test(reader)
  && /\{marks && <canvas ref=\{loupeRef\} className="dir-part-reader-loupe" width=\{0\} height=\{0\} hidden aria-hidden \/>\}/.test(reader),
  'a finger or a Pencil putting a stamp down, drawing a shape or dragging a line\'s end sees the page under it, larger, above the fingertip and centred where the stamp or the end lands (never a mouse, never in concert mode; More contrast shown), drawn from the reader\'s own canvases as shown, gone when the hand lifts');
check(/const shapeNow = useMemo\(\(\) => heldOne && findShape\(heldOne\), \[heldOne\]\);/.test(reader)
  && /return Math\.hypot\(x1 - x0, y1 - y0\) \* px >= END_GAP_PX \? \[0, 1\] : \[\];/.test(reader)
  && /\{!grips\.length && <span className="dir-part-reader-handle" onPointerDown=\{e => pickDown\(e, selNow\)\}/.test(reader)
  && /const notMine = \(e: ReactPointerEvent\) => e\.pointerType === 'touch' && \(pencil \|\| e\.timeStamp - lastPen\.current < PALM_MS \|\| !!gesture\.current\);/.test(reader) && /const pullDown = [^\n]*\n\s*if \(notMine\(e\)\) return;/.test(reader)
  && /const hit = all\[nearest\(at, e\.clientX, e\.clientY, tool === 'sel' \? Math\.min\(22, gap \/ 3\) : 22\)\];\s*if \(!hit\) return;\s*e\.stopPropagation\(\);/.test(reader)
  && /i = Number\(hit\.dataset\.i\)/.test(reader) && /dx: x - pt\.x, dy: y - pt\.y/.test(reader) && /const \[x, y\] = heldPt\(p\.on, pt\.x \+ r\.dx, pt\.y \+ r\.dy, \[r\.x0, r\.y0\]\);/.test(reader)
  && /if \(e\.type === 'pointerup' && r\.moved && r\.key === heldKeyOf\(p\)\) change\(p, s => pulled\(s, r\.f, r\.i, r\.x, r\.y\)\);\s*else paintInk\(\);/.test(reader)
  && /if \(pulling\.current && \(pulling\.current\.key !== heldShown \|\| pulling\.current\.n !== gripsShown \|\| pulling\.current\.pts !== heldOne\?\.pts\)\) \{ pulling\.current = null; setPullPts\(null\); noLoupe\(\); \}/.test(reader)
  && /\}, \[heldShown, draw, tool, gripsShown, heldOne\?\.pts\]\);/.test(reader)
  && /\.dir-part-reader-pulls > span \{[^}]*touch-action: none;/.test(css) && /\.dir-part-reader-pulls > span::before \{ content: ''; position: absolute; inset: -19px; \}/.test(css)
  && /const pxOn = \(on: Region\) => \(laidWide \* zoom \* \(\(on\.x1 \?\? 1\) - \(on\.x0 \?\? 0\)\)\) \/ on\.size\.width;/.test(reader) && /setLaidWide\(pg\.width \* fit\);/.test(reader)
  && /if \(!r\.moved\) \{\s*if \(Math\.hypot\(e\.clientX - r\.sx, e\.clientY - r\.sy\) < MOVED_PX\) return;\s*r\.moved = true;\s*liftedMany\.current = new Set\(p\.list\.map\(h => h\.id\)\);\s*paintInk\(\);\s*\}/.test(reader)
  && /sx: e\.clientX, sy: e\.clientY, moved: false \};\s*\};\s*const pickMove/.test(reader),
  'a held shape has its own handles, two on its ends or up to eight round a box, and the round one is for the rest: pull one and the other end or side stays, one Undo; it keeps its distance from the pointer and stays on the page; a palm, a tap or a jitter pulls nothing; a drag ends if the marks held change or the handles go; an iPad never takes the pull for a scroll');
// Finger taps on the music (#reader-taps; Grant, 2026-12-30): two open and shut the marking tools, three open Crop.
{
  const taps = reader.slice(reader.indexOf('const tapped = ('), reader.indexOf('\n  };', reader.indexOf('const tapped = (')));
  check(/if \(n === 3 && onPart && !__ORG_STANDALONE__\) \{ if \(draw\) toggleMark\(\); else panel\.current\?\.focus\(\{ preventScroll: true \}\); openCrop\(\); return; \}/.test(taps), 'three fingers open the one Crop mode, only where its row in the menu is offered, and never over the marking tools');
  check(/if \(n !== 2 \|\| !\(WRITES && marks && ready\)\) return;/.test(taps) && /const toggleMark = \(byPen = false\) => \{ toggleDraw\(byPen\); panel\.current\?\.focus\(\{ preventScroll: true \}\); \};/.test(reader), 'two fingers open the marking tools only for someone who has the Mark button, and a pedal still turns pages after, opened or shut');
  check(/const twice = t0 - lastTwoTap\.current < TWO_TAP_MS;/.test(taps) && /if \(__ORG_STANDALONE__\) return;\s*if \(draw\) \{ tapTimer\.current = window\.setTimeout\(\(\) => toggleMark\(\), TWO_TAP_MS\); return; \}\s*openTap\.current = t;\s*\/\/[^\n]*\n\s*toggleMark\(pencil\);\s*passThrough\(TWO_TAP_MS\);/.test(taps), 'they open at once; shutting them waits for the second tap that means Undo');
  check(/onPointerDownCapture=\{e => \{\s*window\.clearTimeout\(tapTimer\.current\);\s*if \(e\.isPrimary\) hushed\.current = false;/.test(reader) && /onKeyDownCapture=\{\(\) => window\.clearTimeout\(tapTimer\.current\)\}/.test(reader) && /const onKey = useEffectEvent\(\(e: KeyboardEvent\) => \{\s*window\.clearTimeout\(tapTimer\.current\);/.test(reader)
    && /useEffect\(\(\) => \(\) => \{ setTray\(false\); window\.clearTimeout\(tapTimer\.current\); if \(trayDrag\.current\) \{ trayDrag\.current = null; wiped\(liveRef\.current\); \} \}, \[draw\]\);/.test(reader), 'a touch, a pinch, a key or a pedal meanwhile, or marking ended some other way, calls that off, and leaves no stamp half carried and no card or tray open unseen');
  check(/if \(sheet\) \{ setSheet\(null\);[^}]*\{ e\.stopPropagation\(\); hushed\.current = true; \} \}/.test(reader) && /if \(hushed\.current\) return;/.test(reader) && /const arrow = \(e: React\.MouseEvent, by: 1 \| -1\) => \{\s*if \(e\.detail && hushed\.current\) return;/.test(reader), 'a touch that shuts a panel does nothing else: not its other fingers, nor its click on a page arrow');
  check(/if \(placing \|\| cropping \|\| arranging\) return;/.test(reader) && /if \(cropping && eyeDoc\) return;/.test(reader) && /useModalA11y<HTMLDivElement>\(onCancel, true, \{ closeOnBack: true \}\)/.test(cropMode), 'Escape and Back leave Crop, not the part, and no key or pedal turns the page under it');
  check(/if \(draw\) lastTwoTap\.current = t;/.test(taps) && /const TWO_TAP_MS = 400;/.test(reader), 'the second tap of Undo has 400 ms to begin');
  check(/g\.n = Math\.max\(g\.n, pointers\.current\.size\);/.test(reader) && /n: 2, from: new Map\(pointers\.current\), far: was\?\.kind === 'one' \? was\.moved : was\?\.kind === 'ink' && Math\.hypot\(/.test(reader), 'every finger is counted, and a first finger that had moved makes it no tap');
  check(/if \(g\.still\) lay\(g\.z0, g\.z0, g, g\.m0, g\.m0\); else zoomAt\(live\.current\);/.test(reader) && /\[\.\.\.g\.from\.keys\(\)\]\.slice\(0, 2\)\.map\(id => pointers\.current\.get\(id\)\)/.test(reader), 'a tap leaves no zoom behind, and a pinch goes by its first two fingers');
  check(/g\?\.kind === 'ink' && g\.touch && !e\.isPrimary && e\.timeStamp - g\.t0 < TAP_MS && \(e\.target as Element\)\.closest\('\.dir-part-reader-arrow, \.dir-part-reader > :not\(\.dir-part-reader-duo\)'\)\) letGo\(g, e\.timeStamp\);/.test(reader), 'a two-finger tap with one finger on the tools or the bars leaves no dot');
  check(/const wrote = useRef<'pen' \| 'hi'>\('pen'\);/.test(reader) && (reader.match(/wrote\.current = /g) ?? []).length === 1, 'marking opens with the pen or the highlighter, whichever was last in hand, and never another tool');
  check(/if \(e\.type !== 'pointerup'\) g\.far = true;/.test(reader) && /if \(dist\(g\.from\.get\(e\.pointerId\) \?\? p, p\) > MOVED_PX\) g\.far = true;/.test(reader), 'a finger that moved, or that the system took, makes it no tap');
  check(/WRITES && marks && !__ORG_STANDALONE__ \? ' Tap with two fingers for the marking tools, and again to put them away\.' : ''\}\{WRITES && marks && !__ORG_STANDALONE__ && rs\.direct \? ' An Apple Pencil writes when it touches the music[^']*' : ''\}\{onPart && !__ORG_STANDALONE__ \? ' Tap with three fingers to crop\.' : ''\}/.test(reader), 'Help says both taps and the Pencil, each only to who has it');
  check(/<span className="dir-part-reader-at">\{pageSaid\} \/ \{pCount\}<\/span>\s*<\/span>/.test(reader), 'the page number is on the marking bar, since there is no foot');
}
// The Pencil starts marking (#reader-pencil; Grant, 2026-12-30): its first line is kept, then the tools come, and nothing moves under the hand.
{
  const part = (from: string, to = '\n  };') => reader.slice(reader.indexOf(from), reader.indexOf(to, reader.indexOf(from)));
  const taps = part('const tapped = ('), down = part('const down = (e: ReactPointerEvent, stage'), end = part('const end = (e: ReactPointerEvent)'), ink = part('const startInk = '), fit = part('const fitPage = ');
  check(/const kept = commit\(ink\);\s*dotOn\.current = [^\n]*\n\s*(\/\/[^\n]*\n\s*)+if \(kept && e\.pointerType === 'pen' && !draw && !concert && !__ORG_STANDALONE__\) \{ toggleMark\(true\); penOpened\.current = e\.timeStamp; palms\.current = new Set\(touches\.current\); \}\s*else if \(!draw\) letSettle\(\);/.test(end), 'the Pencil\'s first line is kept first, and only then do the marking tools come; never in concert mode');
  check(/return !!s && !!keepMark\(/.test(reader), 'a line that was not kept (a full page) opens nothing');
  check(/const inks = pen && !!\(WRITES && marks && ready\) && \(draw \|\| rs\.direct\);/.test(down) && /const writes = !!\(WRITES && marks && ready\) && role === 'ink' && \(!pen \|\| inks\);/.test(down) && /if \(inks && !pencil\) setPencil\(true\);/.test(down), 'switched off, a Pencil outside marking never writes, and changes nothing of what fingers do');
  check(/if \(touch && was\?\.kind === 'one' && was\.pen\) return;/.test(down), 'a hand under a Pencil that moves the page does nothing');
  check(/e\.pointerType === 'pen' && !g\.rub && !draw && !concert && !still\.current && panel\.current/.test(ink) && /const r = \(hold && laidIn\.current\) \|\| roomOf\(\)/.test(fit) && /if \(still\.current && \(still\.current\.w !== panel\.current\?\.clientWidth/.test(fit), 'the page is held where it is from the Pencil\'s first touch, until the device turns');
  check(/if \(still\.current && settle && Math\.abs\(clampZoom\(z\) - zoom\) > 0\.01\) \{ letSettle\(\); fitPage\(\); \}/.test(part('const zoomAt = (')) && /if \(was\?\.kind === 'pinch'\) zoomAt\(live\.current, undefined, true, false\);\s*pointers\.current\.clear\(\);/.test(down), 'two fingers of a resting hand never move the held page, nor does the Pencil that lands beside them');
  check(/still\.current\.score !== scorePath\)\) letSettle\(\);/.test(fit) && /if \(still\.current\) \{ letSettle\(\); fitPage\(\); \}\s*if \(halfOn\)/.test(part('const turn = (')) && /dropLift\(g\);\s*if \(!draw\) letSettle\(\);/.test(part('const letGo = (g: Ink')), 'the score closing, a half turn and a line let go unkept let the page go');
  check(['const turnTo = (', 'const toggleDraw = ('].every(f => part(f).includes('letSettle()')) && /if \(still\.current && Math\.abs\(dy\) > SWIPE_PX && Math\.abs\(dy\) > Math\.abs\(dx\)\) \{ letSettle\(\); fitPage\(\); return; \}/.test(end), 'a turn, a zoom, Done, or a finger that drags the page down lets it go');
  check(/if \(draw && t0 - openTap\.current < OPEN_TWICE_MS && lastInk\.current < openTap\.current\) return;\s*if \(draw && twice\) \{ undoLast\(\); return; \}/.test(taps) && /const OPEN_TWICE_MS = 800;/.test(reader), 'a double two-finger tap from outside marking leaves marking on and undoes nothing, but Undo is there once a line was made');
  check(/if \(gesture\.current\?\.kind === 'ink'\) passThrough\(ms\); else panel\.current\?\.removeAttribute\('data-through'\);/.test(reader) && /\.dir-part-reader\[data-through\] > :not\(\.dir-part-reader-duo\), \.dir-part-reader\[data-through\] > :not\(\.dir-part-reader-duo\) \* \{ pointer-events: none; \}/.test(readFileSync(new URL('./member.css', import.meta.url), 'utf8')), 'a finger\'s tap on its way as the bars come goes through them to the page');
  const bar = part('const onBar = (');
  check(/\(!arrow && ago > \(kit \? PALM_MS : WRITING_MS\)\)/.test(bar) && /const arrow = e\.pointerType === 'pen' && !!t\.closest\('\.dir-part-reader-arrow'\);\s*if \(!\(still\.current \|\| arrow\) \|\| !draw/.test(bar) && /const WRITING_MS = 2000;/.test(reader) && /down\(e, stage\);/.test(bar) && /if \(onBar\(e\)\) e\.stopPropagation\(\);/.test(reader), 'while the player is still writing, a Pencil\'s line where a bar just came is a line on the page, and one that begins on a page arrow always is');
  check(/const small = !!ink\.over\?\.isConnected && ink\.xy\.every\([^\n]*<= MOVED_PX\);/.test(end) && /if \(small && \(!ink\.quick \|\| again\)\) \{[\s\S]*?if \(e\.type === 'pointerup'\) \{ if \(again\) undoLast\(\); ink\.over\?\.click\(\); \}\s*return;/.test(end) && /const again = small && dotOn\.current\?\.over === ink\.over && dotOn\.current\.step === undo\.current\.at\(-1\) && dist\([^\n]*<= 2 \* MOVED_PX;/.test(end) && /g\.quick = !arrow && ago < TWO_TAP_MS && dist\(inkAt\.current, [^\n]*< NEAR_PX;/.test(bar), 'its tap there presses the button and leaves no dot, unless it is the next of quick dots');
  check(/onClickCapture=\{e => \{ if \(swallow\.current && e\.detail && e\.nativeEvent\.isTrusted\)/.test(reader) && /e\.timeStamp - penOpened\.current >= PALM_MS\) return false; palms\.current\.add\(e\.pointerId\); return true;/.test(bar) && /onPointerUpCapture=\{e => \{ noteLift\(\); touches\.current\.delete\(e\.pointerId\); swallow\.current = palms\.current\.delete\(e\.pointerId\); \}\}/.test(reader), 'one tap presses once, and a hand resting where the bars come presses nothing');
  { const css = readFileSync(new URL('./member.css', import.meta.url), 'utf8');
    check(/\[data-draw\] :is\(\.dir-part-reader-note, \.dir-part-reader-arrow, \.dir-part-reader-tools\), \.dir-part-reader\[data-draw\] :is\(\.dir-part-reader-note, \.dir-part-reader-tools\) \* \{ touch-action: none; \}/.test(css)
      && /\[data-draw\] \.dir-part-reader-tools \[data-more\], \.dir-part-reader\[data-draw\] \.dir-part-reader-tools \[data-more\] \* \{ touch-action: pan-x; \}/.test(css) && (css.match(/\.dir-part-reader-tools[^{}]*\{[^}]*pan-x/g) ?? []).length === 1 && /row\.toggleAttribute\('data-more', row\.scrollWidth > row\.clientWidth\)/.test(reader),
      'the browser never takes a line that begins on a bar for a pan, but where a row of the bar holds more than fits, a finger scrolls it'); }
  check(/:is\(\.dir-part-reader-tip, \.dir-part-reader-hint\) \{ pointer-events: none; \}\s*:is\(\.dir-part-reader-tip, \.dir-part-reader-hint\) button \{ pointer-events: auto; \}/.test(readFileSync(new URL('./member.css', import.meta.url), 'utf8')), 'the tip that offers the Pencil does not swallow its first line');
}
check(/const KEY_TOOL: Readonly<Record<string, Tool \| 'erase' \| 'sel' \| 'sh'>> = \{ p: 'pen', h: 'hi', e: 'erase', s: 'st', t: 'tx', l: 'sh', w: 'wo', v: 'sel' \};/.test(reader)
  && /if \(draw && WRITES && marks && !e\.metaKey && !e\.ctrlKey && !e\.altKey && !e\.repeat && !\(e\.target instanceof Element && e\.target\.closest\('input, textarea, select, \[contenteditable\]'\)\)\) \{\s*(\/\/[^\n]*\n\s*)+const t = KEY_TOOL\[\/\^\[a-z\]\$\/i\.test\(e\.key\) \? e\.key\.toLowerCase\(\) : \/\^\\p\{L\}\$\/u\.test\(e\.key\) && !\/\\p\{Script=Latin\}\/u\.test\(e\.key\) && e\.code\.startsWith\('Key'\) \? e\.code\.slice\(3\)\.toLowerCase\(\) : ''\];/.test(reader)
  && reader.indexOf('const t = KEY_TOOL[') > reader.indexOf('if (concert) {\n      // Every key a pedal sends turns')
  && /g\.still = !g\.far && g\.t - g\.t0 < TAP_MS && e\.timeStamp - g\.t < TAP_MS\s*&& Math\.abs\(live\.current \/ g\.z0 - 1\) < 0\.05 && e\.timeStamp - lastPen\.current >= PALM_MS;/.test(reader)
  && /if \(g\.still && !g\.far && e\.timeStamp - g\.t < TAP_MS\) tapped\(g\.n, g\.t0, e\.timeStamp\);\s*else lastTwoTap\.current = 0;/.test(reader)
  && /if \(draw && twice\) \{ undoLast\(\); return; \}/.test(reader)
  && /t0: was\?\.kind === 'one' \? was\.t : was\?\.kind === 'ink' \? was\.t0 : -Infinity \};/.test(reader)
  && /if \(back\.length && g\.touch && now - g\.t0 < TAP_MS\) for \(const w of back\) send\(w, w\.spill, w\.patch\);\s*else if \(back\.length\) remember\(back\);/.test(reader)
  && /if \(was\?\.kind === 'ink' && \(drop \|\| writes\)\) \{ if \(was\.touch\) letGo\(was, e\.timeStamp\); else endLine\(was, e\); \}/.test(reader)
  && /const say = `Clear \$\{n === 1 \? '1 mark' : `\$\{n\} marks`\}\$\{layer \? ` of “\$\{layer\.name\}”` : ''\} on \$\{every \? `every page \$\{order \? 'shown ' : ''\}of \$\{partSaid\}` : 'this page'\}\? Undo brings them back\$\{onDraft \|\| layer \? ' while you are still writing on this layer' : ''\}\.`;[\s\S]{0,200}?if \(asked !== `\$\{at\}\\n\$\{say\}`\) \{ setQuestion\([^\n]*; return; \}/.test(reader)
  && /\/\/ No copy stamp:[^\n]*\n\s*if \(Object\.keys\(patch\)\.length\) send\(ref, sp, patch\);\s*\}\s*choose\(null\);/.test(reader)
  && /all\.findIndex\(q => q\?\.path === r\.path && q\.page === r\.page\) === i\)/.test(reader)
  && /remember\(lists\.flatMap\(\(\[ref, list\]\) => unerase\(ref, list\)\)\);/.test(reader)
  && /const ref = penRef\(r\); return \[ref, strokesOn\(ref\)\] as const;/.test(reader)
  && /<Opt Icon=\{Trash2\} word="Clear page"/.test(reader) && /<Opt Icon=\{Trash2\} word="Clear part"/.test(reader),
  'while marking, one key picks a tool (never in concert mode, with a modifier or while typing); two fingers tapped twice is Undo; Clear page and Clear part erase what the pen writes on, asked first, with ONE Undo');
check(/const keptPens = \(\): SavedPen\[\] => \(kept\(PENS_KEY\) \? cleanPens\(keptJson<unknown\[\]>\(PENS_KEY, \[\]\)\) : FIRST_PENS\)/.test(reader)
  && (reader.match(/keepJson\(PENS_KEY/g) ?? []).length === 1 && (reader.match(/keepPens\(/g) ?? []).length === 5
  && /if \(on\) \{ if \(i < pens\.length\) setPenPick\(i\); openSheet\('style', e\.currentTarget\); return; \}\s*setSheet\(null\); setTray\(false\);\s*setPenPick\(i\);\s*restyle\(p\.t, \{ c: p\.c, w: p\.w, a: p\.a \}\); pick\(p\.t\);/.test(reader)
  && /p: SavedPen = penAt < 0 \? penNow : \{ \.\.\.FIRST_PENS\[0\] \};\s*flushSync\(\(\) => \{ setSheet\(null\); setTray\(false\); pick\(p\.t\); keepPens\(\[\.\.\.pens, p\]\); setPenPick\(pens\.length\); restyle\(p\.t, [^\n]*\);/.test(reader)
  && /penAt >= 0 && <div className="dir-part-reader-opts">\s*\{pens\.length > 1 && <>\s*<Opt Icon=\{ArrowLeft\} word="Move left"[^\n]*off=\{penAt === 0\}[^\n]*\n\s*<Opt Icon=\{ArrowRight\} word="Move right"[^\n]*off=\{penAt === pens\.length - 1\}[^\n]*\n\s*<\/>\}\s*<Opt Icon=\{CopyPlus\} word="Duplicate"[^\n]*off=\{pens\.length >= PENS_MAX\} onClick=\{copyPen\} \/>\s*<Opt Icon=\{Trash2\} word="Delete pen"[^\n]*onClick=\{removePen\}/.test(reader) && /const rest = pens\.filter\(\(_, i\) => i !== penAt\)/.test(reader)
  && /const penRow = pen === 'mine' \? \[\.\.\.pens, /.test(reader) && /data-new=\{i >= pens\.length \|\| undefined\}/.test(reader)
  && /if \(el\) el\.onchange = \(\) => \{ const c = el\.value\.toLowerCase\(\); if \(isColor\(c\)\) noteColor\(c\); \};/.test(reader)
  && /if \(PALETTE\.some\(h => h\.ink === c \|\| h\.hi === c\)\) return;\s*const now = performance\.now\(\);\s*if \(now - lastNoted\.current >= COLOR_MERGE_MS\) noteBase\.current = recentColors;\s*lastNoted\.current = now;\s*const next = \[c, \.\.\.noteBase\.current\.filter\(x => x !== c\)\]\.slice\(0, RECENT_COLORS_MAX\);/.test(reader)
  && /word="Recent" tip=\{`Recent colour \$\{c\}: one you picked lately`\}/.test(reader),
  'pens are on the bar (#reader-pens): one tap takes one up (tool, colour, thickness, opacity), a second opens its settings, plus puts a black one at the end, Duplicate a second one beside it, Delete pen takes it off, Move left and Move right move it (#reader-pen-order); the first five are shown and never written until one is added or removed; a shared layer shows none; a custom colour joins the recent ones once the picker closes, never on each step of a drag');
// Select's menu, two fingers, Paste at the touch, words on the page (#reader-select-menu, #reader-twist, #reader-paste-here, #reader-page-text).
{
  const menu = readFileSync(new URL('./SelectMenu.tsx', import.meta.url), 'utf8'), typing = readFileSync(new URL('./PageText.tsx', import.meta.url), 'utf8');
  check(['Copy', 'Cut', 'Color', 'Delete', 'More'].every(w => menu.includes(`btn('${w}'`)) && /aria-label=\{word\} title=\{word\}/.test(menu) && /Duplicate<\/button>/.test(menu) && /aria-label="Opacity"/.test(menu)
    && (menu.match(/\{\.\.\.own\}/g) ?? []).length === 2 && /onPointerDown=\{e => e\.stopPropagation\(\)\}/.test(typing)
    && /if \(e\.detail && !landed\.current && e\.timeStamp - since\.current < TAP_CLICK_MS\)/.test(menu),
    'the menu beside the marks held: each button says its name; no touch on it, on Paste or in the words draws on the page under it');
  check(/!sheet && !carried && !twistNow && pickK === null && pullPts === null && \(\s*<SelectMenu/.test(reader), 'the menu is away while the marks move, size or turn');
  check(/const holdable = [^\n]*store\.current\.has\(on\.ref\.path\) \? \{ on, at, list \} : null\)/.test(reader), 'a new mark is not held, so never lifted out of sight, before its part\'s marks have loaded');
  check(/const putDown = \(\) => \{\s*liftedMany\.current = new Set\(\);\s*if \(heldBox\.current\) heldBox\.current\.style\.translate = '';\s*setCarried\(false\);\s*setTwistNow\(null\);/.test(reader)
    && /if \(g\.hold\) \{ if \(g\.far && m && n\) twistMove\(g\.hold, m, n\); return; \}/.test(reader)
    && /if \(pointers\.current\.size <= 1 \|\| e\.type !== 'pointerup'\) twistEnd\(g, e\.type === 'pointerup'\);/.test(reader)
    && /onMouseDown=\{e => \{ if \(typing\.current && !\(e\.target as Element\)\.closest\('\.dir-part-reader-typing'\)\) e\.preventDefault\(\); \}\}/.test(reader)
    && /if \(e\.isPrimary && e\.pointerType === 'touch' && at\.closest\('\.dir-part-reader-selmenu'\)\) hushed\.current = true;/.test(reader)
    && /if \(v\.pts !== undefined\) Object\.assign\(v, pairOf\(h\.s, v\)\);/.test(reader)
    && /if \(gesture\.current\?\.kind === 'pinch' && \(pen \|\| e\.isPrimary\)\) twistEnd\(gesture\.current, false\);/.test(reader)
    && /if \(keep && held && heldKeyOf\(held\) === h\.key\) \{ if \(t\.deg\) setHeld\(was => was && \{ \.\.\.was, loop: undefined \}\); change\(held, s => twistOf\(s, t\)\); \} else paintInk\(\);/.test(reader),
    'two fingers on the marks held never move the page; what they did is kept once, for the marks they began on, and dropped for a palm, a cancel or the Pencil');
  check(/useEffect\(\(\) => \(\) => typeEnds\.current\(true, false\), \[page, tool, draw, concert\]\);/.test(reader) && /if \(document\.hidden\) typeEnds\.current\(true\);/.test(reader)
    && /if \(typing\.current\) \{ typeEnd\(true\); hushed\.current = true; return; \}/.test(reader) && /onBlur=\{e => \{ if \(!held\.current && !e\.currentTarget\.contains\(e\.relatedTarget\)\) onDone\(true\); \}\}/.test(typing) && /px16 = Math\.max\(16, px\)/.test(typing) && /window\.addEventListener\(k, lift, \{ once: true \}\)/.test(typing),
    'words typed are kept however the typing ends but by Escape: a turn, a tool, Done, the reader closed, the Hub put away; the letters are 16px, so an iPhone does not zoom; a touch on their size and colours ends nothing');
}
// Two rows (#reader-two-rows), by the bar's own width (a container), one on a short screen; no top bar while marking.
{
  const bar = css.slice(css.indexOf('.dir-part-reader-tools { position: fixed;'), css.indexOf("/* The part of the screen clear of the notch"));
  const at = (c: string) => reader.indexOf(`className="dir-part-reader-${c}"`);
  check(bar.length > 1000 && /container-type: inline-size;/.test(bar) && /\.dir-part-reader-bar \{ display: flex; flex-wrap: wrap;/.test(bar) && /-break \{ flex: 0 0 100%; \}/.test(bar)
    && /@media \(min-height: 501px\) \{\s*@container \(min-width: 700px\) \{/.test(bar) && /-strip \{ display: contents; \}/.test(bar)
    && /@media \(max-height: 500px\) \{\s*@container \(min-width: 500px\) \{\s*\.dir-part-reader-bar \{ flex-wrap: nowrap; \}/.test(bar)
    && /-strip \{ flex: 1 1 0; min-width: 0; overflow-x: auto;/.test(bar) && !/-(?:grip|hist|out|bin) \{[^}]*overflow/.test(bar),
    'the marking bar is two rows, one on a short screen; the pens and tools scroll sideways, the grip, Undo, Redo, the bin and Done never do');
  check([at('nav'), at('out'), at('bin'), at('hist'), at('strip'), at('pens'), at('kinds')].every((x, i, a) => x > (a[i - 1] ?? 0))
    && /\{!barOn && <header className="dir-part-reader-head"/.test(reader) && (reader.match(/<header /g) ?? []).length === 1 && /const barOn = draw && !concert && pages > 0;/.test(reader),
    'top row, then bottom row, in the order they are read; and no top bar while marking, so the page stays where it was');
  check(/if \(barOn && document\.activeElement === document\.body\) panel\.current\?\.focus\(\{ preventScroll: true \}\); \}, \[barOn, penRow\.length, panel\]\);/.test(reader)
    && /aria-label=\{draw \? 'Done marking' : 'Mark this part'\}[^\n]*\{draw \? <span>Done<\/span> :/.test(reader),
    'a pen that goes with the focus on it hands the focus to the reader, so Escape never closes the part; and until the page is there, the top bar says Done');
}
check(/const keepJson = \(k: string, v: unknown\) => \{ try \{ localStorage\.setItem\(k, JSON\.stringify\(v\)\); \}/.test(reader)
  && /const STAMP_SIZE_KEY = 'hub\.partReader\.stampSize';/.test(reader) && /const usedStamp = \(g: Glyph\) => setRecent\(was => \{ const next = \[g, \.\.\.was\.filter\(x => x !== g\)\]\.slice\(0, RECENT_MAX\);/.test(reader),
  'the stamps\' sizes, the starred and the last used are kept (#reader-setup: they follow the account)');
check(/const hit = strokesOn\(ref\)\.reverse\(\)\.find\(h => h\.s\.tool === 'st' && hitsStroke\(h\.s, p\.x, p\.y, e\.pointerType === 'touch' \? ERASER_PX \/ p\.pxPerPt : 0\)\);/.test(reader)
  && /g\.put = hit && c \? \{ grab: \{ \.\.\.hit, dx: p\.x - c\[0\], dy: p\.y - c\[1\] \} \} : \{\};/.test(reader)
  && /if \(!d\) \{ putStamp\(g\.on, glyph, x, y, now\); return; \}/.test(reader)
  && /const s = newStamp\(on, g, x, y, now\), kept = keepMark\(on, s, now\);/.test(reader)
  && /send\(ref, d\.spill, \{ \[d\.id\]: \{ pts \} \}\);\s*remember\(\[\{ path: ref\.path, page: ref\.page, spill: d\.spill, patch: \{ \[d\.id\]: \{ pts: d\.s\.pts \} \}, redo: \{ \[d\.id\]: \{ pts \} \} \}\]\);/.test(reader)
  && /step\.map\(w => \(w\.redo \? \{ \.\.\.w, patch: w\.redo, redo: w\.patch \} : \{/.test(reader),
  'with Stamps in hand a touch on the page puts one down where it lifts, a touch on a stamp moves it, and Undo and Redo cover both');
check(/if \(id === lifted\.current \|\| liftedMany\.current\.has\(id\) \|\| onPaper\(s\) !== wo\) continue;/.test(reader) && /drawMark\(ctx, gray \? grayed\(s\) : s, decodePts\(s\.pts\), gray \? GRAY_INK : undefined, pic, paper\)/.test(reader)
  && /const dropLift = \(g: Gesture \| null\) => \{\s*if \(g\?\.kind === 'ink' && g\.sel\?\.move\) \{ putDown\(\); paintInk\(\); return; \}\s*if \(g\?\.kind !== 'ink' \|\| !g\.put\?\.grab\) return;\s*lifted\.current = null;\s*paintInk\(\);/.test(reader)
  && /lifted\.current = null;\s*\/\/ A finger the system took back was a palm; a Pencil keeps what it drew\.\s*if \(e\.type === 'pointerup' \|\| !ink\.touch\) \{\s*const kept = commit\(ink\);[\s\S]{0,800}?\}\s*else if \(!draw\) letSettle\(\);\s*\}\s*else if \(ink\.put\?\.grab \|\| ink\.sel\?\.move\) \{ putDown\(\); paintInk\(\); \}/.test(reader),
  'a stamp being moved is drawn once, under the pointer, and goes back where it was if the move is dropped (a second finger, a palm)');
check(/const trayDown = \(e: ReactPointerEvent, g: Glyph\) => \{[^}]*if \(e\.pointerType === 'touch' && pencil\) return;/.test(reader)
  && /const p = inside\(a\) && !inside\(t\) && !inside\(barRef\.current\?\.getBoundingClientRect\(\)\) \? onPage\(e\) : null;/.test(reader) && /t = e\.currentTarget\.closest\('\.dir-part-reader-tray'\)\?\.getBoundingClientRect\(\);/.test(reader)
  && /const p = e\.type === 'pointerup' \? trayPoint\(e\) : null;[\s\S]{0,80}if \(p\) putStamp\(p\.on, g, p\.x, p\.y, now\);/.test(reader),
  'a stamp can be dragged out of the tray and dropped on the page; let go over the tray, the bars or the moved marking tools it places nothing; where a Pencil is used a finger cannot');
check(/if \(g\.rub\) return;\s*if \(g\.sel\) \{ finishSel\(g\); return; \}\s*window\.clearTimeout\(holdTimer\.current\);\s*if \(g\.shape\) \{[\s\S]{0,700}?return;\s*\}\s*if \(g\.snip\) \{ void takeSnippet\(g\); return; \}\s*const ref = g\.on\.ref;\s*const now = stamp\(\);\s*if \(!g\.put\) \{[\s\S]{0,1200}const s = tool !== 'erase' && tool !== 'sel' && tool !== 'sh' && tool !== 'snip' && tool !== 'st' \? makeStroke\(tool, colorOn\(g\.on, tool\), g\.xy, now, styles\[tool\]\.w, styles\[tool\]\.a, !g\.snap\) : null;\s*\/\/[^\n]*\n\s*return !!s && !!keepMark\(g\.on, g\.snap\?\.k \? \{ \.\.\.s, k: 1 \} : s, now\);\s*\}/.test(reader)
  && /if \(pts === d\.s\.pts \|\| Math\.hypot\(x - was\[0\], y - was\[1\]\) < MOVED_PX \/ 2 \/ g\.pxPerPt\) \{ paintInk\(\); choose\(\{ id: d\.id, spill: d\.spill, on: g\.on, s: d\.s, at: page \}\); return; \}/.test(reader)
  && /return heldPt\(g\.on, g\.xy\[n - 2\] - \(d\?\.dx \?\? 0\), g\.xy\[n - 1\] - \(d\?\.dy \?\? 0\)\);/.test(reader)
  && /if \(trayDrag\.current\) \{ trayDrag\.current = null; wiped\(liveRef\.current\); return; \}/.test(reader),
  'a tool picked mid-gesture changes nothing in hand; a touch that barely moves a stamp leaves it; a moved stamp stays on its part of the page; a second pointer drops a stamp carried out of the tray');
// Size, colour and opacity (#reader-width, #reader-palette, #reader-opacity): each tool keeps its own on this device; the live line
// and the kept stroke are one width, one colour and one opacity.
// The answer to a line paints nothing (#reader-pen-lag), so the line is drawn as it stays: only where its page still is, with a shared
// layer's sign, and under a layer above its own once the hand rests.
check(/const here = !pages \|\| inView\(on, xy\[0\], xy\[1\]\) === on, kind = /.test(reader) && /if \(cv && here\) inRegion\(cv, on, ctx => \{ drawMark\(ctx, s, xy, on\.ink, picOf, paperNow\(\)\); if \(kind\) drawLayerTag\(/.test(reader)
  && /if \(kind \|\| twice \|\| \(home && ownRefs\(\{ \.\.\.ref, path: home\.path \}\)\[0\]\?\.path !== ref\.path\)\) \{ inkDue\.current = true; inkRests\(\); \}/.test(reader)
  && /if \(inkDue\.current \|\| \(moved && /.test(reader) && /woLive\.current = inkDue\.current = false;/.test(reader)
  && /const onMarks = useEffectEvent\(\(same = false\) => \{ if \(!same\) paintInk\(\); if \(toolBox === 'erased'\)/.test(reader) && /setDrafts\(m => new Map\(m\)\.set\(draft, pages\)\); if \(!same\) onInk\(\);/.test(reader),
  'a line kept is not painted again by the Hub\'s answer, and it is right without that');
check(/if \(began - \(g\.came \?\? 0\) > AHEAD_MS\) g\.guess = undefined;/.test(reader) && /if \(!document\.hidden\) \{ inkDue\.current = true; back\(\); \}/.test(reader),
  'the line comes back to the pen when it rests, and marks a device let go of while the Hub was away are painted again');
// A mark on a shared layer is kept in black (the layer draws its own colour), so an older build and the batch print read it.
check(/const colorOn = \(on: Under, t: StyleId\): Color => \(on\.ink \? 'k' : styles\[t\]\.c\);/.test(reader), 'a shared layer\'s mark is kept in black');
check(/drawStroke\(ctx, g\.snap\?\.k \? \{ \.\.\.inkOf\(tool\), k: 1 \} : inkOf\(tool\), g\.snap \|\| g\.straight \? g\.xy : smooth\(g\.xy, tool\)\.concat\(g\.guess \?\? \[\]\), g\.on\.ink\)/.test(reader) && /drawStroke\(ctx, inkOf\('wo'\), g\.xy, undefined, paperNow\(\)\)/.test(reader)
  && /const inkOf = \(t: Tool\): Mark => \(\{ tool: t, color: styles\[t\]\.c, w: t === 'st' \? sizeFor\(glyph\) : styles\[t\]\.w, a: styles\[t\]\.a, \.\.\.\(t === 'st' \? \{ g: glyph \} : \{\}\) \}\);/.test(reader)
  && /const next = \{ \.\.\.was, \[t\]: \{ \.\.\.was\[t\], \.\.\.v \} \};\s*try \{ localStorage\.setItem\(STYLE_KEY, JSON\.stringify\(next\)\); \}/.test(reader)
  && /const pick = \(t: Tool \| 'erase' \| 'sel' \| 'sh' \| 'snip', c\?: Color, fresh = false\) => \{ if \(t === 'pen' \|\| t === 'hi'\) wrote\.current = t; setTool\(t\); if \(c && t !== 'erase' && t !== 'sel' && t !== 'sh' && t !== 'snip'\) tune\(t, \{ c \}, fresh\); if \(t !== 'st'\) choose\(null\); setPasteAt\(null\); if \(t !== 'sel' && !\(t === 'sh' && \(tool === 'sh' \|\| \(held\?\.list\.length === 1 && held\.list\[0\]\.s\.tool === 'pen' && findShape\(held\.list\[0\]\.s\)\)\)\)\) setHeld\(null\); \};/.test(reader)
  && /<input type="range" min=\{WIDTH_RANGE\[inHand\]\[0\]\} max=\{WIDTH_RANGE\[inHand\]\[1\]\}/.test(reader)
  && /\{faded && <>\s*<h3>Opacity<\/h3>[\s\S]{0,400}<input type="range" min=\{faintest\} max=\{1\} step=\{0\.05\}/.test(reader)
  && /const sized = tool === inHand \|\| pen !== 'mine';\s*const faded = sized && inHand !== 'wo';/.test(reader),
  'every tool keeps its own colour, size and opacity on this device, and draws with them as it is drawn and as it is kept; white-out has no opacity');
// A hand's line is cleaned once, as it is kept; one held into a clean shape, and what the precise eraser leaves of a line, are not (#reader-smooth).
check(/makeStroke\(tool, colorOn\(g\.on, tool\), g\.xy, now, styles\[tool\]\.w, styles\[tool\]\.a, !g\.snap\) : null;/.test(reader)
  && (reader.match(/\bsmooth\(/g) ?? []).length === 1 && (reader.match(/\bmakeStroke\(/g) ?? []).length === 1 && /const runs = cutsPart\(s\) \? cutLine\(decodePts\(s\.pts\)/.test(reader),
  'a line is smoothed as it is drawn and as it is kept, and never again');
// Ink is as sharp as the screen when zoomed and still, and over the whole page while it moves (#reader-ink-sharp).
check(/if \(soft && a && inkStill\.current\) \{/.test(reader) && /inkOn\.current\.set\(c, on\);/.test(reader)
  && /const on = inkOn\.current\.get\(c\) \?\? WHOLE, W = c\.width \/ on\.w, H = c\.height \/ on\.h;\s*ctx\.translate\(-on\.x \* W, -on\.y \* H\);/.test(reader)
  && /const inkMoves = \(\) => \{\s*if \(inkStill\.current\) \{ inkStill\.current = false; if \(inkRef\.current && \(inkOn\.current\.get\(inkRef\.current\) \?\? WHOLE\) !== WHOLE\) paintInk\(\); \}/.test(reader)
  && /if \(gesture\.current \|\| performance\.now\(\) - lastInk\.current < CALM_MS\) \{ inkTimer\.current = window\.setTimeout\(rest, SETTLE_MS\); return; \}/.test(reader)
  && /setEdge\([^\n]*\n\s*inkNow\.current\.moves\(\);/.test(reader) && /c\.style\.height = `\$\{n\.h\}px`;\s*inkMoves\(\);/.test(reader)
  && /window\.innerWidth \* window\.innerHeight \* dpr \* dpr/.test(reader)
  && /const back = \(\) => inkNow\.current\.moves\(\), all = \(\) => \{ back\(\); window\.clearTimeout\(inkTimer\.current\); \};/.test(reader) && /window\.addEventListener\('beforeprint', all\);/.test(reader),
  'zoomed ink lies over what is on screen at the screen\'s own sharpness, goes over the whole page the moment it moves, and never holds more than a screenful');
check(/const inHand: Tool = tool === 'erase' \|\| tool === 'sel' \|\| tool === 'sh' \|\| tool === 'snip' \? 'pen' : tool;\s*const styled = pen === 'mine' && inHand !== 'wo', faintest = inHand === 'pen' \|\| inHand === 'hi' \? PEN_ALPHA : MIN_ALPHA;/.test(reader)
  && /\{styled && <>\s*<h3>Color<\/h3>\s*<div className="dir-part-reader-opts dir-part-reader-colors">[\s\S]{0,200}\{PALETTE\.map\(h => \{\s*const c = \(inHand === 'hi' \? h\.hi : h\.ink\) as Color;/.test(reader)
  && /<input type="color" aria-label="Custom colour: any colour you like" value=\{paintOf\(inHand, style\.c\)\}/.test(reader),
  'every main colour on every tool (the highlighter\'s lighter shades), and any other from the device\'s picker; white-out and a shared layer show none, and with the eraser a colour picks the pen again');
// Score books (#score-book): the conductor's book is every score of a coming concert, in program order, built as a setlist is.
{
  const scores = readFileSync(new URL('./ScoreBooks.tsx', import.meta.url), 'utf8');
  const library = readFileSync(new URL('./Library.tsx', import.meta.url), 'utf8');
  check(/concertPieces\(pieces, c\)\.flatMap\(/.test(scores) && /\(p\.memberParts \?\? \[\]\)\.filter\(m => m\.role === 'score'\)/.test(scores)
    && /e\.status !== 'Cancelled' && e\.date >= today/.test(scores) && /await buildBook\(\{/.test(scores) && !/pdf-lib|getDocument|<canvas/.test(scores)
    && /\{__ORG_STANDALONE__ \? null : shelf\.length > 0 && <ScoreBooks /.test(library),
    'a score book is the scores of a coming concert in program order, built by the setlist\'s own buildBook, in the office\'s library only');
  check(/return posted\.length \|\| !p\.tacet \? posted : \[\{ path: '', label: 'Tacet', piece: p\.title, composer: p\.composer \}\];/.test(scores) && /const book: Book \| null = !s\.path\s*\? \{ key, bytes: await \(await import\('\.\/tacetPage'\)\)\.tacetPdf\(/.test(scores),
    'a piece the orchestra does not play keeps its place in the score book with a TACET page, posted or not (Grant, 2027-01-02)');
  // One score at a time (#reader-phone-memory; Grant, 2026-12-20): a whole concert in one book closed iPhone Safari.
  check(/hubParts: \[s\], fetchHubPart,/.test(scores) && /items: \[\{ k: 'part' as const, path: s\.path/.test(scores)
    && /setlist: b\.scores\.map\(\(x, j\) => \(\{ title: x\.piece, by: x\.label, composer: x\.composer, here: j === at, open: j === at \? undefined : ok => open\(b, opener, j, ok\) \}\)\)/.test(scores)
    && /\{\.\.\.\(reading\.setlist \? \{ setlist: reading\.setlist \} : \{\}\)\}/.test(library),
    'a score book opens one score at a time; the reader\'s Setlist opens the others');
  // My library's rows (Grant, 2026-12-19: chips that looked tappable did nothing). The title opens the piece as Open does,
  // with the same busy state; each tag is its own chip that puts the tag in the search box, and the same tag again clears it.
  check(/<button type="button" className="dir-member-row-title dir-library-title" disabled=\{opening === f\.id\} onClick=\{e => \{ void open\(f, e\.currentTarget\); \}\}>\{f\.title\}<\/button>/.test(library)
    && /disabled=\{opening === f\.id\} aria-label=\{`Open \$\{f\.title\}`\} onClick=\{e => \{ void open\(f, e\.currentTarget\); \}\}/.test(library)
    && /\{f\.tags\.map\(t => \(\s*<button key=\{t\} type="button" className="dir-library-tag" aria-pressed=\{query\.trim\(\) === t\}[^\n]*\n\s*onClick=\{\(\) => setQuery\(query\.trim\(\) === t \? '' : t\)\}>\{t\}<\/button>/.test(library)
    && !/f\.tags\.join\(/.test(library),
    'a library piece\'s title is a button that opens it as Open does, and each tag is a chip that filters the list by it (again: everything)');
  check(/\.dir-library-tags \{[^}]*flex-wrap: wrap;/.test(css) && /\.dir-library-tag \{[^}]*min-height: (2[4-9]|[3-9]\d)px;[^}]*cursor: pointer;/.test(css)
    && /\.dir-library-title \{[^}]*padding: 6px 0;[^}]*cursor: pointer;/.test(css),
    'the tag chips wrap and are at least 24px tall, and the title\'s tap area is taller than its line');
}
// The conductor's own sign-in (#conductor-scores): a call their podium contract covers is marked, on the page and in the guard alike.
{
  const ev = (id: string, type = 'Concert') => ({ id, date: '2027-01-0' + id.slice(1), type, ensembleIds: [] }) as unknown as CalendarEvent;
  const k = (id: string, category: string, eventIds: string[]) => ({ id, personnelId: 'm', category, status: 'Sent', eventIds }) as unknown as Contract;
  const got = withPodium([ev('e1'), ev('e2')], [k('a', 'podium', ['e1']), k('b', 'chair', ['e2']), { ...k('c', 'podium', ['e2']), personnelId: 'x' }], 'm');
  check(got.map(e => `${e.id}:${!!e.podium}`).join() === 'e1:true,e2:false', 'only a call this person\'s own podium contract covers is theirs to conduct');
  const part = readFileSync(new URL('../../../functions/src/memberPart.ts', import.meta.url), 'utf8');
  check(/const calls = withPodium\(evs\.filter\(e => calledIds\(visible, e, evs\)\.has\(personnelId\) && !isOver\(e, today, now\)\), visible, personnelId, evs\);/.test(part)
    && /const allCalls = useMemo\(\(\) => withPodium\(events/.test(app) && /words=\{bookWords\(\{ scores: conducted\.has\(concert\.id\) \}\)\}/.test(app),
    'the guard and the conductor\'s page mark the same calls, and a conducted concert\'s book is a score book');
}
check(/\.dir-part-reader > :not\(:has\(canvas\)\), \.dir-part-reader > :is\(\.dir-part-reader-foot, \.dir-part-reader-kit\), \.dir-part-reader button \{ display: none; \}/.test(css), 'the foot, and the marking tools with their panels (some hold a canvas), never print');
// Every sheet tile carries its width as well as its flex-basis (#iphone-bookmark-sheet): iPhone's WebKit sizes a sheet from the tiles' width, so with flex-basis alone the Add tile was clipped.
check(/\.dir-part-reader-opts > button \{(?=[^}]*[;{ ]flex: 0 0 88px;)(?=[^}]*[;{ ]width: 88px;)(?=[^}]*[;{ ]min-width: min-content;)/.test(css) && /\.dir-part-reader-colors > button, \.dir-part-reader-custom \{(?=[^}]*[;{ ]flex: 0 0 56px;)(?=[^}]*[;{ ]width: 56px;)(?=[^}]*[;{ ]min-width: min-content;)/.test(css),
  'a sheet tile has its width, not only its flex-basis: WebKit clips a sheet that is sized from content alone');
check(/setDraw\(false\);\s*aim\('mine'\);\s*setChanges\(null\);\s*(\/\/[^\n]*\n\s*)+setTool\(wrote\.current\);/.test(reader), 'concert mode puts the stamps and the eraser away: the Pencil writes with the pen or the highlighter');
check(/rub: tool === 'erase' \|\| \(e\.pointerType === 'pen' && \(e\.button === 5 \|\| \(e\.buttons & 32\) !== 0\)\)/.test(reader) && /const commit = \(g: Ink\): boolean \| void => \{\s*const \{ tool \} = g;\s*if \(g\.rub\) return;/.test(reader),
  'the eraser end or eraser button of an Android or Windows pen rubs out, whatever tool is picked; and a line is kept with the tool it began with');
check(/const dpr = window\.devicePixelRatio \|\| 1, k = Math\.min\(1, Math\.sqrt\(\(window\.innerWidth \* window\.innerHeight \* dpr \* dpr\) \/ Math\.max\(1, base\.width \* base\.height\)\)\);/.test(reader),
  'each ink canvas holds at most about a screenful of pixels, however far the page is zoomed');
// Undo and Redo: a stroke, an erase and a cleared page all go back and forth; a new mark ends Redo.
check(/const t = draw \|\| byPen \? wrote\.current : inHandLast\.current;/.test(reader) && /useEffect\(\(\) => \{ if \(draw\) inHandLast\.current = tool === 'snip' \? 'sel' : tool; \}, \[draw, tool\]\);/.test(reader),
  'Mark brings back the tool last in hand (#reader-last-tool); the Pencil that opens the tools itself opens them on what it wrote with, and done marking is always the pen or the highlighter');
check(/const undoLast = \(\) => \{ choose\(null\); stepBack\(undo\.current, redo\.current\); \};\s*const redoLast = \(\) => \{ choose\(null\); stepBack\(redo\.current, undo\.current\); \};/.test(reader)
  && /to\.push\(turnedRound\(back\)\);/.test(reader) && /redo\.current = \[\];/.test(reader)
  && /x: v && 'x' in v && v\.x === null \? stamp\(\) : null/.test(reader) && /remember\(lists\.flatMap\(\(\[on, list\]\) => unerase\(on, list\)\)\);/.test(reader)
  && /aria-label="Undo"/.test(reader) && /aria-label="Redo"/.test(reader),
  'Undo takes back a stroke, an erase or a cleared page, and Redo does it again');
check(/for \(const h of strokesOn\(at\.ref\)\) if \(held\.list\.some\(x => x\.id === h\.id\) && !onPaper\(h\.s\) && !liftedMany\.current\.has\(h\.id\)\) drawMark\(/.test(reader)
  && /setHeld\(b \? \{ on: g\.on, at: page, list, \.\.\.\(tap \? \{\} : \{ loop: \{ xy: g\.xy, b \} \}\) \} : null\);/.test(reader)
  && /if \(b && held\?\.loop && !grips\.length && inPoly\(p\.x, p\.y, loopAt\(held\.loop, b\)\)\) return true;/.test(reader),
  'the line a lasso drew stays round the marks and is where they are taken hold of; they are darker, drawn as they are now (#reader-lasso)');
check(!/flushSync\(stopDraw\)|turn\(-?1\); if \(fingerMode\)/.test(reader), 'no turn puts the marking tools away (#reader-turn-marking)');
check(/onClick=\{\(\) => \{ setSheet\(null\); setTray\(false\); turn\(1\); \}\}/.test(reader) && /if \(by\) \{ e\.preventDefault\(\); if \(draw\) \{ setSheet\(null\); setTray\(false\); \} step\(by\); \}/.test(reader)
  && /const stopDraw = \(\) => \{ letSettle\(\); aim\('mine'\); setDraw\(false\); setTool\(wrote\.current\); setHeld\(null\); \};/.test(reader),
  'the strip has a next-page arrow, so the Pencil never needs a finger to turn; the tools stay open over a turn, finger drawing too, and an open panel of theirs goes (#reader-turn-marking)');
check(/const p = onPage\(e\);\s*\/\/[^\n]*\n\s*if \(!p\?\.g\.ref\) \{ if \(p\) \{ stopFirstOff\(\);[^\n]*if \(draw && onPart\) setOtherPart\(order\?\.rows\[page\]\?\.path \? BLANK_NOTE : TACET_NOTE\);[^\n]*else setTacetTry\(page\); offAtLift\.current = false;[^\n]*\} return false; \}/.test(reader) &&/const refOf = \(n: number\) => \(marks \? pageRef\(marks\.parts, n\) : null\);/.test(reader),
  'a page of no part (a TACET page in a book) takes no marks');
check(/marks here were made on an older copy of \{\(book && marks\?\.parts\.find\(p => p\.path === ref\.path\)\?\.part\) \|\| 'this part'\}/.test(reader) && /onClick=\{\(\) => keepPage\(ref\)\}>Keep</.test(reader) && /onClick=\{\(\) => clearPage\(ref\)\}>Clear this page</.test(reader)
  && /for \(const on of ownRefs\(ref\)\) for \(const sp of SPILLS\) if \(store\.current\.get\(on\.path\)\?\.has\(pageDocId\(ref\.page, sp\)\)\) send\(on, sp, \{\}, ref\.sha256\);/.test(reader),
  'marks from a replaced copy stay on their page and say so, with Keep and Clear this page');
check(/\.dir-part-reader-page > \.dir-part-reader-ink \{[^}]*pointer-events: none;[^}]*mix-blend-mode: multiply;/.test(css) && /\{marks && <>\s*<canvas ref=\{woRef\} className="dir-part-reader-wo"[^>]*\/>\s*<canvas ref=\{inkRef\}/.test(reader),
  'the marks are canvases over the page that take no pointer, and only when the reader is told whose marks to keep');
// Concert mode (#concert-mode): page turns and the Pencil work, nothing else;
// a pedal press is one page; a lock in plain sight, then Unlock, leaves it.
check(/if \(e\.repeat \|\| \(by === lastPedal\.current\.by && e\.timeStamp - lastPedal\.current\.t < PEDAL_MS\)\) return;\s*lastPedal\.current = \{ by, t: e\.timeStamp \};\s*step\(by\);/.test(reader)
  && /const PEDAL_MS = 150;/.test(reader)
  && /const by = pedalBy\(rs\.pedal, e\.key\);/.test(reader),
  'in concert mode one pedal press is one page: a repeat and a second press the same way inside 150 ms do nothing, and the other way is never held back');
check(/if \(concert && e\.pointerType === 'touch' && !e\.isPrimary\) return;/.test(reader)
  && /pointerRole\(e\.pointerType, [^\n]*, draw && !concert,/.test(reader)
  && /concert \? \(p\.x < w \* BACK_ZONE \? -1 : 1\)/.test(reader) && /\{doc && !zoomed && !draw && !concert && <>/.test(reader)
  && /: g\.moved && !concert\) return;/.test(reader),
  'in concert mode the Pencil still writes, no finger writes or pinches, and a tap anywhere turns: a wide strip on the left goes back, the rest goes on');
check(/\{concert && unlocking && <button className="dir-tool-btn" style=\{action\} onClick=\{unlock\}>Unlock<\/button>\}/.test(reader)
  && /\{concert && <button className="dir-tool-btn" style=\{action\} onClick=\{askUnlock\}/.test(reader)
  && /unlockTimer\.current = window\.setTimeout\(\(\) => setUnlocking\(false\), UNLOCK_MS\);/.test(reader)
  && !/onPointerDown=\{e => \{ leaving/.test(reader)
  && /useModalA11y<HTMLDivElement>\(concert \? \(\) => \{ registerOverlayClose\(\(\) => \{\}\)\(\); \} : onClose, true, \{ closeOnBack: true \}\)/.test(reader)
  && /panel\.current\?\.focus\(\);/.test(reader)
  && /\{!concert && !draw && <button ref=\{closeRef\}/.test(reader) && /\{!concert && note && /.test(reader) && /\{!concert && inkNote && /.test(reader)
  && /\{!concert && older\.map/.test(reader) && /\{!concert && !draw && hint && /.test(reader),
  'concert mode shows a lock and, after a tap on it, Unlock (no hidden hold); Escape and Back do not close the part; no note, hint or question');
// Back where the player was (#reader-resume): an iPhone or iPad closes a web
// app for its memory, mid-concert too. What is open and its page are noted
// while the reader is open; closing it drops the note; a launch opens it again.
check(/const sayPage = useEffectEvent\(\(n: number\) => \(opening \? onTurned\?\.\(startPage, startPlace\) : onTurned\?\.\(rawOf\(order, n\), n\)\)\);\s*useEffect\(\(\) => \{ sayPage\(page\); \}, \[page, order, opening\]\);/.test(reader)
  && /onTurned=\{\(page, seen\) => \{\s*if \(!uid \|\| reading\.viewOnly\) return;\s*rememberOpen\(\{ uid, what: reading\.place, owner: reading\.marks\?\.ownerId \?\? '', page, place: seen \}\);/.test(app)
  && /onClose=\{\(\) => \{ if \(uid\) \{ forgetOpen\(\); setOpenedLog\(partsOpened\(uid\)\); \} setReading\(null\); \}\}/.test(app)
  && /<PartReader key=\{reading\.place\.kind === 'part' \? reading\.place\.path : `\$\{reading\.place\.kind\}:\$\{reading\.place\.call\.id\}`\}/.test(app),
  'what is open, whose marks, and each page turned to are noted on the device; closing the reader drops the note (the Musician view touches none)');
check(/const was = openPlace\(uid\);\s*if \(!was\) return;\s*forgetOpen\(\);\s*const back = \{ page: was\.page, place: was\.place, owner: was\.owner \};/.test(app)
  && /if \(was\.what\.kind === 'part'\) void openPart\(\{ path: was\.what\.path, label: was\.what\.label \}, was\.what\.pieceTitle, 'list', undefined, back\);\s*else void openBook\(was\.what\.call, was\.what\.entries, 'list', undefined, was\.what\.kind, back\);/.test(app)
  && /if \(!READS \|\| !uid \|\| preview \|\| resumed\.current\) return;\s*resumed\.current = true;\s*resume\(\);\s*\}, \[uid, preview\]\);/.test(app)
  && app.split('openPlace(').length === 2,
  'a launch that finds the note opens the same part or book at the same page, once, at once: it waits for nothing from the Hub (no internet in the hall; a call past its listed end), and a part that will not open is not tried again');
check(/const owner = marksOwner \|\| \(preview \? '' : back\?\.owner \?\? ''\);/.test(app) && app.split("const owner = marksOwner || (preview ? '' : back?.owner ?? '');").length === 3
  && /const marks = READS && owner \? \{ ownerId: owner, parts: bookSpans\(inBook\) \} : undefined;/.test(app) && /\(READS && owner \? \{ ownerId: owner, parts: wholePart\(part\.path, sha256/.test(app),
  'a part opened again before the Hub has answered still shows the player\'s marks: the note says whose they are');
check(/const show = \(gen: number, r: Reading\) => \{ if \(gen === openGen\.current\) setReading\(preview && r\.marks \? \{ \.\.\.r, note: r\.note \?\? PREVIEW_MARKS \} : r\); \};/.test(app)
  && app.split('const gen = ++openGen.current;').length === 4 && !/[^.\w]setReading\(\{/.test(app),
  'the last part asked for is the one shown: an open that finishes late, after another began, shows nothing');
// "Download for this concert" (#concert-download).
check(/const todo = missingOf\(parts, new Map\(\(await listCheckedParts\(uid\)\)\.map\(k => \[k\.path, k\]\)\)\);/.test(app)
  && /try \{ bytes = await download\(p\.path, p\.label, p\.pieceTitle, false, \(\) => \{\}\); \} catch \(err\) \{\s*throw new Error\(err instanceof PartUnavailable \? `\$\{p\.pieceTitle\}, \$\{p\.label\}: \$\{err\.message\}` : downloadStopped\(todo\.length - done\), \{ cause: err \}\);/.test(app)
  && /await putPart\(uid, \{ path: p\.path, label: p\.label, pieceTitle: p\.pieceTitle, bytes, rights: rightsByPath\.get\(p\.path\) \}\)\.catch\(\(\) => \{ throw new Error\(DOWNLOAD_NOT_KEPT\); \}\);/.test(app)
  && /const kept = await listCheckedParts\(uid\);\s*setSaved\(kept\);\s*setListed\(true\);\s*const unchecked = missingOf\(todo, new Map\(kept\.map\(k => \[k\.path, k\]\)\)\)\.length;\s*if \(unchecked\) setFetchNote\(\{ id, text: downloadUnchecked\(unchecked\) \}\);/.test(app)
  && /if \(READS && marksOwner\) void import\('\.\/markStore'\)\.then\(\(\{ primeMarks \}\) => Promise\.all\(parts\.map\(async p => primeMarks\(marksOwner, await markKey\(p\.path\)\)\)\)\)\.catch\(\(\) => \{\}\);/.test(app)
  && /finally \{\s*asked\.current = false;\s*setFetching\(null\);[^}]*setAheadRound\(n => n \+ 1\);/.test(app)
  && /if \(on\) stop = keepAhead\(marksOwner, async \(\) => \[\.\.\.myPaths\.split\('\\n'\)\.filter\(Boolean\), \.\.\.await stored\(\), \.\.\.await stored\(LIBRARY\)\]\);/.test(app)
  && /\}, \[uid, preview, listed, wantedKey, aheadRound\]\);/.test(app),
  'the download fetches what is missing now (the stored parts read again first), one at a time, says which part was refused or how many are left, and ends on the checked list; the marks are read without holding it up; the quiet run then takes up the rest');
check(/if \(!uid \|\| preview \|\| !listed\) return null;/.test(app)
  && /\{run \? <p role="status" style=\{muted\}>Downloading part \{run\.done \+ 1\} of \{run\.total\}\. Keep the Hub open and in front\.<\/p>/.test(app)
  && /disabled=\{!!fetching\} onClick=\{\(\) => \{ void downloadConcert\(c\.id, parts\); \}\}/.test(app)
  && /\{c\.type === 'Concert' \? 'Download for this concert' : 'Download these parts'\}/.test(app)
  && /\{note && <p role="alert" className="dir-member-error"/.test(app)
  && /\{missing > 0 && !run && homeFirst && \(/.test(app) && /put the Hub on your Home Screen first and download there/.test(app)
  && /\{book && concertDownload\(concert, book\.parts, true\)\}/.test(app),
  'the button sits on each concert in My parts (never on the Next rehearsal), counts while it runs, says what stopped it, and on an iPhone or iPad in a browser tab asks for the Home Screen first');
{
  const page = readFileSync(new URL('./playerPage.ts', import.meta.url), 'utf8');
  check(/export const homeScreenFirst = \(\): boolean => coachApplies\(\) && detectPlatform\(\) === 'ios';/.test(page), 'the Home Screen line is for an iPhone or iPad in a browser tab only');
}
// The phone steps (#phone-setup, a player's report 2026-12-18): no install needed, the bookmark and the
// emailed link first, the Home Screen after it and optional, each iPhone menu named by its look.
{
  const coach = readFileSync(new URL('./InstallCoach.tsx', import.meta.url), 'utf8');
  const at = (s: string) => coach.indexOf(s);
  check(/You do not need to install anything\./.test(coach) && at('Add Bookmark') > 0 && at('most of them are not sent by email') > 0
    && at('Add Bookmark') < at('Optional: an icon on your Home Screen') && at('Optional: an icon on your Home Screen') < at('Add to Home Screen')
    && /three lines<\/strong> at its left end/.test(coach) && /three dots \(•••\)<\/strong> at its right end/.test(coach)
    && /square with an arrow pointing up/.test(coach) && /Install and create shortcut/.test(coach) && /iOS 16\.4 or later/.test(coach)
    && /onPhoneSteps=\{!preview && coachHidden && coachApplies\(\) \? showCoach : undefined\}/.test(app)
    && /onClick=\{onPhoneSteps\}><Smartphone[^>]*\/> Using the Hub on your phone</.test(readFileSync(new URL('./PlayerHelp.tsx', import.meta.url), 'utf8')),
  'the phone steps say no install is needed, lead with the bookmark and the emailed link, and name every iPhone menu by its look');
  // Pictures under the steps (#phone-setup, Grant 2026-12-19): one per iPhone bookmark step, only from the
  // org's own `phonePictures`, nothing when it has none, and each file the org's alone and out of the precache.
  // The iPad has its own bookmark list (Grant 2026-12-19): its address box and menu are at the top.
  check(['ios-bookmark-menu', 'ios-bookmark-add', 'ios-bookmark-save', 'ipad-bookmark-menu', 'ipad-bookmark-add', 'ipad-bookmark-save']
    .every(id => coach.includes(`<StepPicture id="${id}"`))
    && coach.includes(`<StepPicture id={ipad ? 'ipad-bookmark-find' : 'ios-bookmark-find'}`)
    && /\{ipad \? \(\n\s*<ol style=\{list\}>\n\s*\{\/\* iPad Safari's web address box is at the top/.test(coach)
    && /const file = ORG\.phonePictures\?\.\[id\];\n {2}if \(!file\) return null;/.test(coach)
    && /Tap <strong>Add Bookmark to…<\/strong>/.test(coach),
  'each iPhone and iPad bookmark step shows the org\'s picture of it when there is one, the iPad has its own list, and the menu step names Add Bookmark to…');
  // The Home Screen steps too (Grant 2026-12-19): iPhone, iPad (its own list, Share in the top bar) and Android,
  // each step with its picture; iOS 27 hides Add to Home Screen behind View More.
  const homeIds = ['ios-home-menu', 'ios-home-share', 'ios-home-more', 'ios-home-add', 'ios-home-confirm', 'ios-home-icon',
    'ipad-home-share', 'ipad-home-more', 'ipad-home-add', 'ipad-home-confirm', 'ipad-home-icon',
    'android-home-menu', 'android-home-add', 'android-home-install', 'android-home-confirm', 'android-home-place', 'android-home-icon'];
  check(homeIds.every(id => coach.includes(`<StepPicture id="${id}"`))
    && /const ipad = ios && Math\.min\(screen\.width, screen\.height\) >= 600;/.test(coach) && /\{ipad \? \(/.test(coach)
    && (coach.match(/If you see <strong>View More<\/strong>/g) ?? []).length === 2,
  'each Home Screen step on iPhone, iPad and Android shows the org\'s picture of it, the iPad gets its own list, and both say View More');
  const orgsDir = new URL('../../../config/orgs/', import.meta.url);
  const vite = readFileSync(new URL('../../../vite.config.ts', import.meta.url), 'utf8');
  const pictureFaults = readdirSync(orgsDir).filter(f => f.endsWith('.json')).flatMap(f => {
    const org = JSON.parse(readFileSync(new URL(f, orgsDir), 'utf8')) as { phonePictures?: Record<string, string>; buildOnlyAssets?: string[] };
    return Object.values(org.phonePictures ?? {}).filter(file => !/-phone-step-[\w-]+\.png$/.test(file)
      || !existsSync(new URL(`../../../public/${file}`, import.meta.url)) || !(org.buildOnlyAssets ?? []).includes(file))
      .map(file => `${f}: ${file}`);
  });
  check(pictureFaults.length === 0 && vite.includes("'*-phone-step-*.png',"),
    `every phone picture is a *-phone-step-*.png in public/, listed in its org's buildOnlyAssets, and kept out of the precache${pictureFaults.length ? ` (${pictureFaults.join(', ')})` : ''}`);
}
// The part's name goes with its marks (#marks-part-name), and the device with a part open (#part-open-device).
check(/writeMarks\(marks\.ownerId, key, ref\.page, spill, patch, sha256, ref\.path, home\?\.part\)/.test(reader)
  && /parts: wholePart\(part\.path, sha256, partWords\(pieceTitle, part\.label\)\)/.test(app)
  && /pages: src\.getPageCount\(\), part: partWords\(pieceTitle, part\.label\), piece: pieceTitle \}\);/.test(app),
  'marks made in a single part or in a book are written with the part\'s name in words');
check(/recordActivity\('part\.open', `\$\{pieceTitle\}: \$\{part\.label\} · \$\{thisDevice\(\)\}`\);/.test(app) && /recordActivity\('part\.open', `\$\{title\} · \$\{thisDevice\(\)\}`\);/.test(app)
  && app.split("recordActivity('part.open'").length === 5,
  'every part open is logged with the device and browser, in the log entry the Hub already keeps');
{
  const IPAD = 'Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
  const IPAD_AS_MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15';
  const IPHONE_APP = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148';
  const IPHONE_CHROME = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/124.0.6367.111 Mobile/15E148 Safari/604.1';
  const PIXEL = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Mobile Safari/537.36';
  const TAB = 'Mozilla/5.0 (Linux; Android 13; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/25.0 Chrome/121.0.0.0 Safari/537.36';
  const EDGE = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36 Edg/125.0.0.0';
  const FIREFOX = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:126.0) Gecko/20100101 Firefox/126.0';
  const said = [
    [deviceWords(IPAD, 5, false), 'iPad (iPadOS 17.5), Safari 17.5'],
    [deviceWords(IPAD_AS_MAC, 5, true), 'iPad, Safari 18.2, Home Screen app'],
    [deviceWords(IPAD_AS_MAC, 0, false), 'Mac, Safari 18.2'],
    [deviceWords(IPHONE_APP, 5, true), 'iPhone (iOS 18.1), Home Screen app'],
    [deviceWords(IPHONE_CHROME, 5, false), 'iPhone (iOS 17.4), Chrome 124'],
    [deviceWords(PIXEL, 5, false), 'Android phone (Android 14), Chrome 125'],
    [deviceWords(TAB, 5, false), 'Android tablet (Android 13), Samsung Internet 25'],
    [deviceWords(EDGE, 0, false), 'Windows, Edge 125'],
    [deviceWords(FIREFOX, 0, false), 'Windows, Firefox 126'],
    [deviceWords('', 0, false), 'Other device'],
  ];
  for (const [got, want] of said) check(got === want, `the device is said as "${want}" (got "${got}")`);
  check(said.every(([got]) => got.length < 60 && !/Mozilla|AppleWebKit/.test(got)), 'the family and version only, never the whole user-agent string');
  const privacy = readFileSync(new URL('../../public/PlayerPrivacy.tsx', import.meta.url), 'utf8');
  check(/<li>Each time you open a part: which part, when, and the kind of device and browser it was opened on[^<]*<\/li>/.test(privacy)
    && /<li>Only the Hub's owner sees the list of sign-in times, the history of changes and the record of parts opened\.<\/li>/.test(privacy),
    'the privacy page says a part open is recorded with the device and browser, and who sees that');
  check(/<li>Your marks on your parts are shown only to you\. The office's screens do not show them\.<\/li>\s*<li>Only these people can send marks to a part for others to see: the office staff who can open the parts, the conductor among them, to any part; a section's principal, to the parts of their own section; and the concertmaster, to every string part\.<\/li>\s*<li>If you lead a section and send marks to one of its parts, those marks are shown, with your name and when you sent them, to everyone in the section who has that part and to the office staff who can open it\. On a string part the concertmaster sees them too\. Other players do not see them\. The office can remove them\.<\/li>/.test(privacy),
    'and who may send marks to a part, and that they are shown to everyone in the section who has that part, the concertmaster on a string part and the office staff who can open it, and to no other player (#reader-layers; Grant, 2026-12-14)');
}
// Rights class (#reader-addon): a blocked hire part is never opened, fetched ahead or kept.
check(/\.map\(m => \[m\.path, partRights\(m, p\.partsLicence\)\] as const\)/.test(app) && /\.filter\(\(\[, r\]\) => rightsBlock\(r, today\)\)/.test(app)
  && (app.match(/rights: rightsByPath\.get\(/g) ?? []).length === 5 /* the four kept copies, and what a setlist is told (#reader-library) */ && (app.match(/if \(keptBlocked\(kept\)\)/g) ?? []).length === 2
  && /const gone = uid \? saved\.filter\(k => blockedParts\.has\(k\.path\) \|\| rightsBlock\(k\.rights, today\)\) : \[\];\s*if \(gone\.length\) void Promise\.all\(gone\.map\(k => deletePart\(uid!, k\.path\)/.test(app)
  && /if \(blockedParts\.has\(part\.path\)\) \{ setPartError\(\{ text: HIRE_BLOCKED, at \}\); return; \}\s*setPartError\(null\);/.test(app)
  && /if \(blockedParts\.has\(part\.path\)\) throw new PartRefused\(/.test(app)
  && app.indexOf('if (blockedParts.has(part.path)) throw') < app.indexOf('const kept = uid ? await getPart(uid, part.path)'),
  'a hire part with no permission in date is not opened (before any kept copy is read, and a kept copy remembers its rights for a relaunch with no signal), not fetched ahead, and a kept copy is deleted');
// Parts fetched ahead (#parts-ahead), their count in My parts.
check(/const bytes = await download\(part\.path, part\.label, part\.pieceTitle, false, \(\) => \{\}\);\s*await putPart\(uid, /.test(app)
  && /say\(\{ done: i, total: wanted\.length \}\);/.test(app) && /if \(on\(\)\) \{ say\(null\); refreshSaved\(\); \}/.test(app) && /if \(!on\(\) \|\| !navigator\.onLine \|\| asked\.current\) return;/.test(app)
  && /\{storing && !fetching && <p role="status" style=\{muted\}>Storing your parts on this device: \{storing\.done\} of \{storing\.total\}\. Keep the Hub open\.<\/p>\}\s*\{errorLine\('list'\)\}/.test(app)
  && /listCheckedParts\(uid\)\.then\(p => \{ setSaved\(p\); setListed\(true\); \}\)/.test(app)
  && /if \(kept\?\.bytes && await sha256Hex\(kept\.bytes\) === p\.sha256\) out\.push\(p\);/.test(readFileSync(new URL('./partStore.ts', import.meta.url), 'utf8'))
  && /if \(!uid \|\| preview \|\| !listed \|\| !wantedKey \|\| [^\n]*saveData\) return;/.test(app) && /return \(\) => \{ on = false; setStoring\(null\); \};/.test(app)
  && /return !blockedParts\.has\(part\.path\) && \(!k \|\| isUpdated\(k, part\.sha256\)\);/.test(app) && /On this device<\/span>/.test(app)
  && !/caches\.open|cache\.put/.test(app),
  'parts the device lacks are fetched ahead, one at a time, into IndexedDB only, with the count on the page, never in the Musician view or with data saving on; a part says "On this device" only once its stored bytes hash to its sha256');
const staffParts = readFileSync(new URL('../repertoire/RepertoireManager.tsx', import.meta.url), 'utf8');
check(/const marksOwner = !READS \? '' : preview \? staff\?\.owner \?\? '' : personnelId;/.test(app) && /const openMarks = READS \? reading\?\.marks : undefined;/.test(app) && /marks=\{readerMarks\}/.test(app)
  && /parts: wholePart\(part\.path, sha256, /.test(app) && /parts: bookSpans\(inBook\)/.test(app) && /inBook\.push\(\{ pages: 1, composer: entry\.composer, piece: entry\.pieceTitle \}\)/.test(app) && /inBook\.push\(\{ composer: pieces\.find\(p => p\.id === entry\.pieceId\)\?\.composer, path/.test(app)
  && /ownerId: staffOwnerId\(uid\)/.test(staffParts) && /marks=\{reading\.marks\}/.test(staffParts),
  'a player\'s marks are kept under their own roster row, staff\'s under their own account (the Player view too, never the player\'s), and a book names each page\'s part');
// The reader add-on read-only (#reader-addon): marks and layers show, nothing is written.
const bmPanel = readFileSync(new URL('./BookmarksPanel.tsx', import.meta.url), 'utf8');
check(/const WRITES = __ORG_READER__ === 'on';/.test(reader) && /\(WRITES && path && !isLibraryPath\(path\) \? marks\?\.layerFor\?\.\(path\) \?\? marks\?\.layer : undefined\);/.test(reader)  && /if \(WRITES && marks && key\) writePrefs\(/.test(reader) && /if \(WRITES && marks && key\) writeMarks\(/.test(reader)
  && /\{!concert && WRITES && marks && ready && <button className="dir-tool-btn dir-part-reader-markbtn/.test(reader) && /<BookmarksPanel list=\{bookmarks\} page=\{page\} write=\{WRITES\} canAdd=\{!!onPart && prefs\.has\(onPart\) && bmKnown\.has\(onPart\)\}/.test(reader) && /\{write && canAdd \? <button /.test(bmPanel) && /\{write && list\.length > 0 \? <button /.test(bmPanel) && /\{write && <button [^\n]*aria-label=\{`Change /.test(bmPanel) && /: rows\.length === 0/.test(bmPanel) && /list\.length === 0 \? write && canAdd && <button /.test(bmPanel)
  && (reader.match(/writeMarks\(|writePrefs\(|sendLayers\(/g) ?? []).length === 3,
  'read-only writes no mark, setting or send, and offers no pen, Send, Keep, Clear or bookmark change');
// ── A marked copy (#reader-marked-pdf) ──
check(/for \(const \[cv, wo\] of \[\[below, true\], \[c, false\]\] as const\) if \(cv\) inRegion\(cv, g, ctx => drawMarks\(ctx, wo, m, picOf, bright, paper\)\);/.test(reader) && /bright = !draw \|\| concert \|\| onSheet\.current \? undefined : t === 'mine' \? ownIdOn\(ref\.path\) : t;/.test(reader) && (reader.match(/drawMarks\(ctx, wo, m,/g) ?? []).length === 2
  && /paint: async \(ctx, wo\) => \{[\s\S]{0,300}?drawMarks\(ctx, wo, m, id => got\.get\(id\)\);/.test(reader),
  'the marked copy is drawn by the code that draws the screen: the same marks, the same order; only the screen, only while marking and never while the browser prints, is told which layer stays bright (#reader-own-layers)');
check(/if \(onSheet\.current\) h\+\+;/.test(reader) && /onSheet\.current = on; if \(\(draw && !concert\) \|\| rs\.sepia\) paintInk\(\); \}\);[\s\S]{0,60}?const go = \(e: Event\) => \{ onPrint\(e\.type === 'beforeprint'\); \};\s*window\.addEventListener\('beforeprint', go\);\s*window\.addEventListener\('afterprint', go\);/.test(reader),
  'the browser\'s own Print gets full colour, and the gray is back once it is done');
check(/store\.current\.set\(ref\.path, new Map\(pages\)\.set\(doc, \{ \.\.\.was, sha256: ref\.sha256, strokes: applyPatch\(/.test(reader),
  'a new mark is among the kept ones at once, so no redraw takes it off the screen while the Hub\'s listener has yet to answer');
check(/if \(!ref \|\| prefs\.get\(ref\.path\)\?\.bare\) continue;/.test(reader) && /if \(!overlays\.length && !mine\) \{ if \(off\) setInkNote\(ORDER_LEFT_OUT\); return plain; \}/.test(reader)
  && /catch \{ copy\.current = \{ at, file: plain, short: MARKS_LEFT_OUT \}; setInkNote\(MARKS_LEFT_OUT\); return plain; \}/.test(reader) && /const \{ markedPdf \} = await import\('\.\/markedPdf'\);/.test(reader),
  'a part with no marks, or set to go without them, and with no crop or order of its own, is handed over as posted; one that cannot take them says so; pdf-lib loads only then');
check(/if \(\(e as \{ name\?: string \} \| null\)\?\.name === 'NotAllowedError'\) return 'again';/.test(reader) && /if \(\(await go\(await markedCopy\(\)\)\) === 'again'\) \{ setInkNote\(n => \(n\.endsWith\(TAP_AGAIN\) \? n : COPY_LACKS\.includes\(n\) \? `\$\{n\} \$\{TAP_AGAIN\}` : TAP_AGAIN\)\); return; \}\s*if \(copy\.current\?\.short\) copy\.current = null;/.test(reader)
  && /if \(copy\.current\?\.at === at\) \{\s*const \{ file, short \} = copy\.current;\s*if \(short\) setInkNote\(n => \(n\.endsWith\(TAP_AGAIN\) \? n : short\)\);[^\n]*\n\s*return file;\s*\}/.test(reader)
  && /copy\.current = at === changed\.current \? \{ at, file, short \} : null;/.test(reader)
  && (reader.match(/=> \{ changed\.current\+\+; /g) ?? []).length === 4 && (reader.match(/copy\.current = null;/g) ?? []).length === 1,
  'when making the copy outlasts the tap, the copy is kept and the next tap hands it over; any change to marks, layers or settings (and nothing else: not a repaint) makes a new one, and a copy that a change overtook is not kept; one that lacks a picture or the marks is kept for that next tap only, and says so');
// Found by a second reader of #reader-rearrange, each once wrong.
check(/onClick=\{\(\) => \(steps\.at \? onDone\(list\) : onCancel\(\)\)\}>Done/.test(readFileSync(new URL('./RearrangeMode.tsx', import.meta.url), 'utf8')), 'Done with nothing changed saves nothing: an order kept for the copy before this one is not put out by a look');
check(/b => b\.at !== card\.from && samePage\(b\.at, card\.to\)/.test(readFileSync(new URL('./BookmarksPanel.tsx', import.meta.url), 'utf8')) && /samePage=\{samePage\}/.test(reader), 'on the second copy of a page the card says which bookmark the tick replaces');
check(/const view =\(partHere \? prefs\.get\(partHere\) : undefined\) \?\? NO_PREFS;/.test(reader) && /const ownPiece = partHere && isLibraryPath\(partHere\)/.test(reader), 'a blank page is shown as its part is, two at once too, and a recording plays on over it');
check(/const now = opening\?\.at === page, to = \(now && !startPlace && order\?\.from\.get\(startPage\)\) \|\| followPage\(laidAs, page, order, now \? startPlace : 0\);/.test(reader)
  && /else if \(opening && \(opening\.at !== page \|\| \(posted && ordsNow === ords && !!postedMarks\?\.parts\.every\(p => prefs\.has\(p\.path\)\)\)\)\) setOpening\(null\);/.test(reader),
  'what is opened afresh opens on the first page of their order, or the place it was left at, whichever of the PDF and the parts\' settings come first; an order that comes later moves nobody');
check(/if \(same\) return on;\s*other \?\?= u;/.test(reader) && /if \(!dead\) boxes\.current\.set\(m, found\);/.test(reader) && /if \(kept\.doc !== doc\) boxes\.current\.clear\(\);\s*viewCache\.current = /.test(reader) && /clipSlide\(on\);/.test(reader) && /to \?\? \{ x: mx - clipSlide\(g\), y: my - clipSlide\(g\) \};/.test(reader) && /return pasted\(now, off \+ x - nx, off \+ y - ny, 0\);/.test(reader), 'what is held stays on the copy it is on; no page is trimmed by what was measured for another; words pasted on a page on its side stay beside what they stood beside');
// The copy is as the player has the pages (#reader-rearrange, arrangedPdf.ts): by the POSTED page, the marks laid on first, and never half done without a word.
check(/const own = \(path\?: string\) => \{ const p = path && prefs\.get\(path\); return p && !p\.asis \? p : undefined; \};/.test(reader)
  && /const laid = __ORG_STANDALONE__ \? null : layOrder\(postedMarks\.parts, posted\.numPages, path => own\(path\)\?\.ord\);/.test(reader) && /const mine = !__ORG_STANDALONE__ && \(!!laid \|\| seen\.some\(s => s\.crop\)\);/.test(reader)
  && /\.\.\.\(c\?\.q \? \{ q: c\.q \} : \{\}\) \}\);/.test(reader) && /u\.r === on\.r && u\.q === on\.q/.test(reader) && /splitAt\(at, line\.cut, line\.tall\), quarterAt\(page\)\)/.test(reader) && (reader.match(/, ref\.page, quarterAt\(n\)\) : undefined; \};/g) ?? []).length === 2
  && /const at = s\.pages\.filter\(n => n <= countOf\(span\)\)/.test(reader) && /\{s\.out\.length > 0 && <span>\{`Not in your page order: page/.test(reader)
  && /const off = !__ORG_STANDALONE__ && postedMarks\.parts\.some\(p => isOff\(p\.path, own\(p\.path\)\?\.ord\)\);/.test(reader) && /const orderOff = posted && onPart && isOff\(/.test(reader)
  && /catch \{ whole = false; \}/.test(reader) && /const short = \[missing && PICTURE_LEFT_OUT, !whole \? PAGES_LEFT_OUT : off && ORDER_LEFT_OUT\]\.filter\(Boolean\)\.join\(' '\);[^]{0,120}if \(short\) setInkNote\(short\);/.test(reader) && /word="Save and Print with my crop and page order" sw=\{!view\.asis\}/.test(reader),
  'Save and Print hand over the pages cropped, straightened and in the player\'s own order, unless the part is set to go as posted; a copy that could not be made so says so and is kept for the next tap only');
// "Save all my parts" (#save-all): the concert's own book, through the reader's own Save, so the marks are drawn by the one code that draws them.
check(/const \[saves\] = useState\(\(\) => READS && canSave\(\)\);/.test(app) && /openBook\(\{ \.\.\.concert, front: frontOf\(concert\), saveAll: true \}, book\.parts, 'list', e\.currentTarget\)/.test(app)
  && /saveAll=\{reading\.saveAll\}/.test(app) && !/saveAll/.test(app.slice(app.indexOf('place: { kind, call: {'), app.indexOf('startPage: back?.page'))),
  'Save all my parts is the whole book with a flag on it, offered only where a file can be saved, and a book opened again after the app was closed does not save itself again');
check(/postedMarks\.parts\.every\(\(\{ path \}\) => store\.current\.has\(path\) && \(!draftOn\(path\) \|\| store\.current\.has\(draftOn\(path\)\)\)\s*&& prefs\.has\(path\) && \(layers\.has\(path\) \|\| refused\.current\.has\(path\)\) && \(owns\.has\(path\) \|\| bmKnown\.has\(path\)\)\)/.test(reader)
  && /marksAsked\(postedMarks!\.ownerId, await markKey\(p\), draftOn\(p\) && await markKey\(draftOn\(p\)\)\)/.test(reader)
  && /void askHub\(\)\.then\(all => \{ if \(all\.every\(Boolean\)\) heard = true; else left = 1; \}, \(\) => \{ left = 1; \}\);/.test(reader) && /const at = heard \? marksIn\(\) : -1;/.test(reader)
  && /if \(again \|\| !marks\.handed\) refused\.current\.add\(path\);/.test(reader) && /else refused\.current\.add\(path\); \}, \(\) => \{ refused\.current\.add\(path\); \}\);/.test(reader)
  && /ownSpaces\.split\('\\n'\)\.every\(at => !at \|\| store\.current\.has\(at\)\)/.test(reader)
  && /if \(still < 3 && --left\) return;\s*clearInterval\(wait\);\s*if \(still < 3\) setInkNote\(MARKS_LATE\); else saveNow\(\);/.test(reader),
  'it waits for the Hub\'s own answer on every part, its marks, layers, draft and settings, and until they have stopped coming; a part with no settings and layers it may not have hold nothing up; after eight seconds, or with no signal, it says some marks may be missing, and waits for a tap');
check(/saves && \(inkNote\.endsWith\(TAP_AGAIN\) \|\| inkNote === MARKS_LATE\) && <>\{' '\}<button type="button" onClick=\{\(\) => \{ panel\.current\?\.focus\(\{ preventScroll: true \}\); if \(inkNote === MARKS_LATE\) setInkNote\(SAVING_ALL\); void hand\(savePart\); \}\}>Save or share<\/button><\/>/.test(reader)
  && /!\(failed && inkNote === SAVING_ALL\) && !liesOver\(inkNote\) && <p/.test(reader)
  && /setInkNote\(n => \(n\.endsWith\(TAP_AGAIN\) \|\| \[SAVING_ALL, MARKS_LATE\]\.includes\(n\) \? '' : n\)\);/.test(reader),
  'a copy that is ready has its button in the note that says so; pressed, it says what it is doing, keeps the keyboard in the reader, and goes once the copy is handed over; a part that will not open is not said to be saved');
const copyMaker = readFileSync(new URL('./markedPdf.ts', import.meta.url), 'utf8');
check(/await img\.embed\(\);/.test(copyMaker) && /const box = shownBox\(page\.getCropBox\(\), page\.getMediaBox\(\)\);\s*\/\/[^\n]*\n\s*if \(!box\) throw new Error\('page box'\);/.test(copyMaker)
  && /return width > 0 && height > 0 \? \{ x, y, width, height \} : null;/.test(readFileSync(new URL('./markings.ts', import.meta.url), 'utf8'))
  && !/continue;\s+(page\.drawImage|const img)/.test(copyMaker),
  'the marked copy lets go of each page\'s picture as it goes, takes the page box as a reader shows it, and fails aloud rather than leave a page\'s marks out');
// ── Snippets and pictures (#reader-pictures; Grant 2026-12-19, Newzik's page snippet and Insert picture) ──
{
  const tools = reader.slice(reader.indexOf('className="dir-part-reader-tools" role="toolbar" aria-label="Marking tools"'), reader.indexOf('</div>', reader.indexOf('<ImagePlus size={20}')));
  const foot = reader.slice(reader.indexOf('<GroupBtn Icon={Eye} word="View"'), reader.indexOf('<GroupBtn Icon={Music} word="Practice"') + 400);
  const panels = reader.slice(reader.indexOf("{sheet === 'view' && ("), reader.indexOf("{sheet === 'practice' && ("));
  check(/onClick=\{\(\) => \{ setSheet\(null\); setTray\(false\); pick\('snip'\); \}\}><SquareDashed size=\{20\} aria-hidden \/><\/button>/.test(tools)
    && /onClick=\{\(\) => \{ setSheet\(null\); setTray\(false\); if \(pictureOn\(\)\) pictureInput\.current\?\.click\(\); \}\}><ImagePlus size=\{20\} aria-hidden \/><\/button>/.test(tools)
    && /<input ref=\{pictureInput\} type="file" accept="image\/\*" hidden tabIndex=\{-1\} aria-hidden/.test(tools)
    && reader.indexOf('className="dir-part-reader-tools" role="toolbar" aria-label="Marking tools"') > 0
    && !/Snippet|Picture|SquareDashed|ImagePlus/.test(foot) && !/Snippet|SquareDashed|ImagePlus/.test(panels),
    'Snippet and Picture are in the marking tools, each named in its label, never in the foot\'s View, Turns or Practice; a picture comes from the device\'s own camera or photos');
  check(/if \(g\?\.ink\) setInkNote\(PICTURE_OWN\);\s*return g && !g\.ink \? g : null;/.test(reader) && /if \(g\.on\.ink\) \{ setInkNote\(PICTURE_OWN\); return; \}/.test(reader)
    && /const from = fromClip\([^\n]*\n?[^\n]*keep = g\.ink \? from\.filter\(s => s\.tool !== 'im'\) : from;/.test(reader),
    'a snippet or a picture goes on one\'s own copy only: never made, nor pasted, on a shared layer');
  check(/const takeSnippet = async \(g: Ink\) => \{/.test(reader) && /await p\.render\(\{ canvas: c, viewport: p\.getViewport\(\{ scale: k \}\), transform: levelTurn\(g\.on, x0, y0, k\) \}\)\.promise;/.test(reader)
    && /makePicture\(await savePicture\(marks\.ownerId, await toJpeg\(c, c\.width, c\.height\)\), x0, y0, x1, y1, stamp\(\)\);\s*if \(!up\) return;[\s\S]{0,300}?keepClip\(g\.on, \[s\]\);/.test(reader),
    'a snippet is the printed page in its box, drawn afresh from the PDF, kept as a picture and put on the clipboard, to be pasted on any page of any part');
  check(/const id = await savePicture\(marks\.ownerId, await toJpeg\(b, b\.width, b\.height\)\);/.test(reader) && /finally \{ b\?\.close\(\); \}/.test(reader),
    'a photo is made small on the device before it is kept');
  check(/useEffect\(\(\) => \{\s*if \(!marks\) return;\s*const go = \(\) => \{ void sendWaiting\(\); \};\s*go\(\);\s*\/\/[^\n]*\n\s*const again = setInterval\(go, 30_000\);\s*window\.addEventListener\('online', go\);\s*return \(\) => \{ clearInterval\(again\);/.test(reader),
    'a picture kept on the device and not yet in Storage is sent when the reader opens, whenever the signal is back, and every half minute after that');
  check(/function drawMark\(ctx: CanvasRenderingContext2D, s: Stroke, xy: readonly number\[\], ink\?: string, pic\?: PictureOf, paper\?: string\) \{/.test(reader) && /ctx\.drawImage\(/.test(reader.slice(reader.indexOf('function drawMark('), reader.indexOf('function drawMark(') + 700)),
    'a picture draws as its image (a frame while it loads), never as a live link to the page it came from');
  check(/if \(g\.erased\.some\(d => d\.id === id\) \|\| !rubsOut\(s, x, y, r\)\) continue;/.test(reader) && !/hitsStroke\(s, (x, y|cx, cy), r\)/.test(reader)
    && /const hit = under\.find\(h => h\.s\.tool !== 'im'\) \?\? under\[0\];/.test(reader),
    'the eraser takes ink on a picture without the picture, and a Select tap takes the ink before the picture under it');
  check(/useEffect\(\(\) => \{ const stop = onPictures\(\(\) => onInk\(\)\); return \(\) => \{ stop\(\); clearPictures\(\); \}; \}, \[\]\);/.test(reader),
    'the decoded pictures are let go when the reader closes');
  check(/const noteSaid = \(n: string, pencil: boolean\) => \(pencil \? n\.replace\('Tap the music where', 'Tap the music with the Pencil where'\) : n\);/.test(reader) && ['PHOTO_READY', 'SNIPPED'].every(k => new RegExp(`const ${k} = '[^']*Tap the music where you want it`).test(reader)) && /!liesOver\(inkNote\) && <p className="dir-part-reader-note" role="alert">\{noteSaid\(inkNote, pencil\)\}/.test(reader), 'once a Pencil has been on the page, a photo and a snippet ask for the Pencil: a finger there is not asked where to paste');
  check(/if \(marking\.current\) pick\('sel'\);/.test(reader) && /if \(!marking\.current\) \{ keepNow\.current\(g, \[s\]\); return; \}\s*keepClip\(g, \[s\]\);\s*setHasClip\(true\);\s*pick\('sel'\);\s*setHeld\(null\);[^\n]*\s*setInkNote\(PHOTO_READY\);/.test(reader)
    && /useEffect\(\(\) => \{ marking\.current = draw; return \(\) => \{ marking\.current = false; \}; \}, \[draw\]\);/.test(reader),
    'a snippet or picture that finishes after Done (or concert mode) leaves the pen in hand, not Select, and a photo that finishes after the reader is closed is on its page');
  check(/Math\.min\(x1 - x0, y1 - y0\) < MIN_PICTURE\) \{ setInkNote\(SNIP_SMALL\); return; \}/.test(reader) && /createImageBitmap\(file, \{ imageOrientation: 'from-image' \}\)/.test(reader),
    'a snippet too small to keep is refused before anything is made, and a photo is turned the way the camera says');
  check(/if \(wo && got\.size < ids\.length\) missing = true;/.test(reader) && /const short = \[missing && PICTURE_LEFT_OUT,/.test(reader),
    'Save and Print wait for every picture, and a copy that lacks one is never kept once it is handed over');
}

// ── Newzik's bars and menu (#reader-newzik; Grant, 2026-12-20: "Match Newzik exactly, but keep Save and Print at top").
// This replaced the groups of #reader-groups (View, Turns, Practice) and "an icon and one word on every button". ──
{
  const block = (from: string, to: string) => reader.slice(reader.indexOf(from), reader.indexOf(to, reader.indexOf(from)));
  const top = block('{/* Reading, the top right is Newzik', '</header>');
  const menu = block("{!concert && sheet === 'file' && (", '{/* Bookmarks, Newzik');
  const foot = block('<span className="dir-part-reader-footleft">', '{/* Synced turns: one tap leaves. */}');
  const order = ['aria-label={`Bookmarks', 'aria-label="Save this part"', "'Share this part' : 'Print this part'", 'title="More"'].map(k => top.indexOf(k));
  check(order.every((n, i) => n > 0 && (i === 0 || n > order[i - 1])) && !/dir-part-reader-word/.test(top) && !/GroupBtn|word="View"|word="Practice"|word="Metronome"|word="Tuner"/.test(reader)
    && reader.indexOf('dir-part-reader-markbtn') < reader.indexOf('{/* Reading, the top right is Newzik')
    && /const \[picked, setSheet\] = useState<Sheet \| null>\(null\);/.test(reader),
    'reading, the top right is Newzik\'s, icons only: pencil, bookmark, Save, Print, then "…"; no View, Turns or Practice group, no metronome or tuner door');
  const rows = ['"Performance mode"', '"Edition"', '"Interactivity"', '"Piece details"', '"Share and export"', '"Settings"'].map(w => menu.indexOf(`word=${w}`));
  check(rows.every((n, i) => n > 0 && (i === 0 || n > rows[i - 1])) && /word="Crop" onClick=\{\(\) => \{ closeSheet\(\); openCrop\(\); \}\}/.test(menu) && /word="Trim margins" sw=\{trim\}/.test(menu) && /\{onPart && WRITES && !viewOnly && !__ORG_STANDALONE__ && here && prefs\.has\(here\.path\)\s*\? <>\s*<Row Icon=\{CornerDownRight\} word="Jump" go onClick=\{\(\) => place\('jump', here\)\} \/>\s*<Row Icon=\{MousePointerClick\} word="Smart buttons" go onClick=\{\(\) => place\('smart', here\)\} \/>/.test(menu) && /word="Export to PDF"/.test(menu)
    && ['Display', 'Annotations', 'Page turn', 'Bluetooth pedal'].every(w => menu.includes(`word="${w}" go`))
    && !/Extract pages|MIDI|Share by link|MusicXML|Note Identifier|Smart Annotations/.test(menu.replace(/\{\/\*[\s\S]*?\*\/\}/g, '')),
    'the "…" menu is Newzik\'s, in its order (Performance mode, Edition, Interactivity, Piece details, Share and export, Settings), without what Grant left out');
  // Jumps on the music (#reader-jumps).
  check(/const PlaceMode = lazy\(\(\) => import\('\.\/PlaceMode'\)/.test(reader) && !/^import .*'\.\/PlaceMode'/m.test(reader) && /const onKey = useEffectEvent\(\(e: KeyboardEvent\) => \{\s*window\.clearTimeout\(tapTimer\.current\);\s*if \(placing \|\| cropping \|\| arranging\) return;/.test(reader)
    && /const busy = \[recording, draw, concert, cropping \|\| !!placing \|\| !!arranging,/.test(reader) && /const quiet = rs\.autoHide && !noFinger && !placing && !arranging/.test(reader),
    'the Jump screen is loaded when asked, and the reader under it takes no key, hides no bar and lets no part in');
  // The player's own page order (#reader-rearrange): what is kept goes by the posted page, and an order not read yet is never saved over.
  check(/const RearrangeMode = lazy\(\(\) => __ORG_STANDALONE__ \? Promise\.reject\(new Error\('not here'\)\) : import\('\.\/RearrangeMode'\)/.test(reader) && !/^import .*'\.\/RearrangeMode'/m.test(reader)
    && /\{WRITES && !viewOnly && !__ORG_STANDALONE__ && prefs\.has\(partHere\) && <Row Icon=\{LayoutGrid\} word="Rearrange" go onClick=\{openOrder\} \/>\}/.test(menu), 'Rearrange is in Edition, loaded when asked, and not in the standalone reader or a score to look at');
  check(/if \(recording\) \{ setInkNote\(STOP_FIRST\); return; \}\s*if \(!ordKnown\.has\(partHere\)\) \{ setInkNote\([^\n]*\); return; \}\s*setAuto\(false\); setLanding\(null\); stillPage\(\); setArranging\(partHere\);/.test(reader) && /whenKnown\(marks\.ownerId, key, 'ord', /.test(reader)
    && reader.match(/setArranging\(partHere\)/g)?.length === 1, 'Rearrange waits for the saved order, or its Done would write over it');
  check(/const order = useMemo<Order \| null>\(\(\) => \{\s*if \(__ORG_STANDALONE__ \|\| !posted \|\| !postedMarks \|\| ords === '\[\]'\) return null;/.test(reader) && /const calm = useEffectEvent\(\(\) => !draw && !concert && !cropping && !placing && !arranging && sheet !== 'bookmarks' && !gesture\.current\);/.test(reader)
    && /if \(calm\(\)\) setOrds\(ordsNow\); else t = window\.setTimeout\(put, CALM_MS\);/.test(reader), 'another order never comes under a hand, while marking or in concert mode');
  check(/const marks = postedMarks;[^\n]*\n\s*if \(!marks\) return;\s*let dead = false;/.test(reader) && /\}, \[postedMarks\]\);/.test(reader) && /for \(let n = 1; n <= posted\.numPages; n\+\+\) \{\s*const ref = pageRef\(postedMarks\.parts, n\);/.test(reader)
    && /turns=\{postedMarks \? \{ owner: postedMarks\.ownerId, parts: postedMarks\.parts,/.test(reader), 'the marks listened to, the copy saved with its marks and the turns sent to others go by the posted file');
  // Page turns that follow a recording (#reader-follow).
  const heardBy = readFileSync(new URL('./ReaderSounds.tsx', import.meta.url), 'utf8');
  check(/if \(draw \|\| concert \|\| cropping \|\| placing \|\| arranging \|\| question \|\| sheet === 'bookmarks' \|\| gesture\.current\) return false;\s*const to = nowAt\(path, at\);\s*if \(to && \(to < page \|\| to > lastOn\)\) turnTo\(to\);/.test(reader)
    && /known: !!partHere && turnsKnown\.has\(partHere\)/.test(reader) && /whenKnown\(marks\.ownerId, key, 'fol', /.test(reader), 'a recording turns no page under a hand or behind a screen, none for a page taken out, and its turns are never saved over ones not read yet');
  check(/onSeek\?\.\(s\); player\?\.seek\(s\);/.test(readFileSync(new URL('./PlayerBar.tsx', import.meta.url), 'utf8')) && /turns\.seek\(part\.current!\.from, false\); live\.current\?\.seek\(/.test(heardBy) && /of: path => listToBuildOn\(folSent\.current\.get\(path\),/.test(reader),
    'the turns hear of a move before the player does, or the stretch between is taken for played and its lines go');
  check(/orderOff && !concert \? n \|\| ORDER_OFF : n === ORDER_OFF \? '' : n/.test(reader), 'the note on an order of another copy gives way to one about their marks');
  check(/off \? n \|\| TURNS_OFF : n === TURNS_OFF \? '' : n/.test(reader) && /onOther: turnsOff,/.test(reader) && /has\(r\.path, r\.key, r\.of\)\[0\] \?\? \{ p: w\?\.page/.test(readFileSync(new URL('./useFollow.ts', import.meta.url), 'utf8')),
    'the note on turns of another copy never takes the place of one about their marks, and moved back before the first line it is that line\'s page, not the one on screen');
  check(/useFollow\(take && follow \? \{/.test(heardBy) && /void keepTurns\(take, next\)/.test(heardBy) && (/const VIDEO_TURNS: boolean = false;/.test(heardBy) || !/the Hub keeps only which video it is and your name for it/.test(readFileSync(new URL('../../public/PlayerPrivacy.tsx', import.meta.url), 'utf8'))),
    'a take\'s turns stay on the device with it, and a video\'s are kept only once the privacy page says so');
  // Whether they show in concert mode is Grant's answer to give. This line changes only with it.
  check(/if \(g\.spot\) \{ lastTap\.current = null; g\.spot\.click\(\); return; \}/.test(reader) && /if \(spot && g\?\.kind === 'ink' && !g\.rub\) g\.over = spot;/.test(reader) && reader.includes(`.closest('button:not([data-side]):not(.spot-on), a')`) && !/onPointer/.test(readFileSync(new URL('./MusicSpots.tsx', import.meta.url), 'utf8')),
    'a touch on a spot reaches the page: a tap presses it, and a pinch, a swipe or a line may begin there');
  check(/here && prefs\.has\(here\.path\)\s*\? <>\s*<Row Icon=\{CornerDownRight\} word="Jump"/.test(reader) && /const place = \(kind[^\n]*\n\s*if \(recording\) \{ closeSheet\(\); setInkNote\(STOP_FIRST\); return; \}\n\s*closeSheet\(\);\n\s*if \(!spotsKnown\.has\(at\.path\)\) \{ setInkNote\([^\n]*\); return; \}\n\s*setAuto\(false\); setLanding\(null\); stillPage\(\); setPlacing\(/.test(reader)
    && /whenKnown\(marks\.ownerId, key, 'btn', \(\) => setSpotsKnown\(withIt\)\)/.test(reader) && reader.match(/setPlacing\(\{/g)?.length === 1, 'Jump and Smart buttons wait for the saved list, or their tick would write over it');
  check(/const SmartMode = lazy\(\(\) => import\('\.\/SmartMode'\)/.test(reader) && !/^import .*'\.\/SmartMode'/m.test(reader), 'the Smart buttons screen is loaded when asked');
  check(/const go = !\(metroOn && bpm === s\.bpm\);\s*ask\(\{ what: 'metro', bpm: s\.bpm, \.\.\.\(s\.k === 'metro' \? \{ go \} : \{\}\) \}\);/.test(reader), 'a metronome button starts it and, pressed again, stops it; a tempo button never starts or stops it');
  check(/drop\(\);[^\n]*\n\s*count\.current = firstCount\(audio\.current\.currentTime \+ 0\.08\);/.test(readFileSync(new URL('./ReaderTools.tsx', import.meta.url), 'utf8')), 'started again while it runs, the click begins at beat one with none of the old clicks left');
  check(/\{marks && !draw && !placing && !arranging && !__ORG_STANDALONE__ && \(\s*<MusicSpots [^\n]* of=\{concert \? path => spotsOf\(path\)\.filter\(isJump\) : spotsOf\}/.test(reader), 'concert mode shows the jumps and no smart button; no spot while marking or in the standalone reader');
  check(/swapSpots\(spotsOf\(path\), kind, \[\.\.\.aside, \.\.\.spotsKept\(now, pages\)\]\)/.test(reader), 'jumps, or smart buttons, are saved over the list as it is now, so the other kind stays');
  check(/\{!__ORG_STANDALONE__ && <Row Icon=\{Piano\} word="Piano" onClick=/.test(menu) && /<Row Icon=\{CircleHelp\} word="Help"/.test(menu) && /const ReaderPiano = lazy\(\(\) => __ORG_STANDALONE__ \?/.test(reader) && /\{piano && !concert && !draw && \(/.test(reader),
    'the piano and Help are in the menu; the standalone reader has no piano, and concert mode none');
  check(['Landscape double page', 'Sepia effect', 'Show miniatures bar', 'Auto-dismiss menu bars', 'Pencil writes when it touches the page', 'Turn pages with fingers', 'Insert picture', 'Animation', 'Half-page turn', 'Next piece after last page', 'Show next piece title after last page'].every(w => menu.includes(`word="${w}"`))
    && /<h3>Close the toolbar after<\/h3>/.test(menu) && /<h3>Pedal mode<\/h3>/.test(menu) && !/shock|face|synchroni/i.test(menu.replace(/\{\/\*[\s\S]*?\*\/\}/g, ''))
    && /const \[rs, setRs\] = useState\(readSettings\);/.test(reader),
    'Settings has Newzik\'s four pages, kept on this device; Page turn has no shock detection, face gestures or synchronization');
  check(/aria-label=\{prevRow/.test(foot) && /aria-label=\{nextRow/.test(foot) && /openSheet\('pieces'/.test(foot) && !/Help/.test(foot),
    'the foot is Newzik\'s: back and forward and the setlist at the left');
  check(!/dir-part-reader-switch[^{]*::after/.test(css) && (css.match(/\.dir-part-reader-switch i \{/g) ?? []).length === 1 && (reader.match(/className="dir-part-reader-switch"[^\n]*<i( aria-hidden)? \/>/g) ?? []).length === 2
    && !/footright \.dir-part-reader-icon:first-child \{ display: none/.test(css), 'one switch, one knob; and the tuner is there at every width');
  check(/const i = piecesOn \|\| front \? pieceAt\(pieces, at\) : -1, first = i >= 0 \? pieces\[i\]\.at : 1;/.test(reader) && /const said = \(at: number\) => at - pieceOf\(at\)\.first \+ 1;/.test(bmPanel) && !/window\.prompt/.test(bmPanel), 'a bookmark\'s page is the piece\'s own, never the whole book\'s, and no browser box asks for it');
  {
    const right = reader.slice(reader.indexOf('<span className="dir-part-reader-footright"'), reader.indexOf('  );', reader.indexOf('<span className="dir-part-reader-footright"')));
    check((reader.match(/\{tools\}/g) ?? []).length === 1 && (reader.match(/\{pill\}/g) ?? []).length === 1
      && reader.includes('{pages > 0 && !concert && !draw && <div className="dir-part-reader-float" data-at="bottom">{scorePath && pill}{tools}</div>}')
      // The saved sign (#reader-saved) stands in the top one: with the bars, never while marking or in concert mode, and not in the reader on its own.
      && reader.includes('{pages > 0 && !concert && !draw && <div className="dir-part-reader-float" data-at="top">{pill}{WRITES && marks && ready && !__ORG_STANDALONE__ && <SavedSign owner={marks.ownerId} ')
      && /\.dir-part-reader-float \{ position: relative; z-index: 1; flex: none; height: 0; pointer-events: none; \}/.test(css)
      && right.indexOf(": 'Tuner'}") > 0 && /: 'Tuner'\} title="Tuner"><TuningFork \/>/.test(right) && (right.match(/openTool\('tuner'\)/g) ?? []).length === 1 && right.indexOf('beats a minute') > right.indexOf(": 'Tuner'}") && right.indexOf('role="switch"') > right.indexOf('beats a minute')
      && /openTool\('metro'\)/.test(right) && /ask\(\{ what: 'metro', go: !metroOn \}\)/.test(right)
      && /<Metronome shown=\{tool === 'metro'\} onRunning=\{onRunning\} onBpm=\{onBpm\} onCount=\{setCount\} recording=\{recording\} cue=\{cue\} \/>/.test(readFileSync(new URL('./ReaderTools.tsx', import.meta.url), 'utf8'))
      && !/^import ReaderTools|import ReaderTools from/m.test(reader) && /const ReaderTools = lazy\(/.test(reader),
      'the page number and the tools float over the page, from holders with no height (#reader-pills). The tools (#reader-foot-right) are Newzik\'s: one tuner button, drawn as a tuning fork (Grant, 2026-12-20: one button, not two), metronome with its tempo and an on/off switch, only while reading (the concert-mode foot has none, and entering it still stops the click), all through the lazy practice chunk');
  }
  check(/const sheet = picked === 'file' \|\| \(picked === 'style' \? draw && tool !== 'sh' && \(styled \|\| sized\) : picked === 'bar' \|\| picked === 'layers' \? draw : !draw && \(picked !== 'pieces' \|\| setlistOn\) && \(picked !== 'title' \|\| titled\)\) \? picked : null;/.test(reader),
    'a panel counts as open only while it can show (Color, the Move menu and the layers while marking, the groups, Bookmarks and the Setlist while reading, More either way), so a panel left picked but unseen never takes a tap');
  check(/\{icon \?\? \(Icon && <Icon size=\{22\} aria-hidden \/>\)\}<span>\{word\}<\/span>\{on && <Check className="dir-part-reader-on" size=\{14\} aria-hidden \/>\}/.test(reader)
    && /word: string; tip: string;/.test(reader) && /disabled=\{off\} aria-label=\{tip\.split\(':'\)\[0\]\} title=\{tip\} onClick=\{onClick\}/.test(reader)
    && [...reader.matchAll(/<Opt [^\n]*?word="([^"]+)"[^\n]*?tip="([^"]+)"/g)].every(([, w, t]) => t.split(':')[0].toLowerCase().includes(w.toLowerCase()))
    && /const closeSheet = \(\) => \{ setSheet\(null\); toolsBtn\.current\?\.focus\(\{ preventScroll: true \}\); \};/.test(reader),
    'every choice in a panel is an icon and a word or two, named by its full name (the tooltip up to its colon, its word in it) and tooltipped with what it does, a switch that is on is ringed and ticked, and a choice that shuts its panel gives the focus back to the button that opened it');
  check(/onPointerDownCapture=\{e => \{ stopGlide\(canvasRef\.current\?\.parentElement \?\? null\); if \(sheet\) \{ setSheet\(null\); if \(!\(draw && e\.pointerType === 'pen'\) && !auto\) \{ e\.stopPropagation\(\); hushed\.current = true; \} \} else shutCard\(e\); \}\} onPointerDown=\{down\}/.test(reader)
    && /const end = \(e: ReactPointerEvent\) => \{\s*(\/\/[^\n]*\n\s*)*if \(e\.type === 'pointerup'\) lastUp\.current = e\.timeStamp;/.test(reader)
    && /if \(picked && !sheet\) setSheet\(null\);/.test(reader),
    'a tap on the page while a panel is open shuts the panel and does nothing else (while marking a Pencil still writes; a tap still stops automatic turns), its lift keeps the side buttons from turning, and a panel hidden by its page or mode does not come back');
}
const bookName = css.match(/\.dir-part-reader-close\[data-book\] > span \{[^}]*\}/)?.[0] ?? '';
check(/overflow-wrap: anywhere;/.test(bookName) && !/nowrap|ellipsis|overflow: hidden|line-clamp/.test(bookName),
  'the way out of a book holds its whole name, on as many lines as it takes (#button-fit)');
check(!/\.dir-part-reader-word \{ display: none; \}/.test(css) && /<Lock size=\{18\} aria-hidden \/> <span>Concert mode<\/span>/.test(reader)
  && /<Undo2 size=\{18\} aria-hidden \/> <span className="dir-part-reader-word">Undo<\/span>/.test(reader)
  && /\.dir-part-reader-head:not\(\[data-concert\]\) > \.dir-part-reader-title \{ flex: 1 1 calc\(100% - 60px\); \}/.test(css),
  'the writing bar\'s buttons keep their words, and the lock says Concert mode; reading, the top right is icons (#reader-newzik)');
check(/<div className="dir-part-reader-acts">/.test(reader) && /\.dir-part-reader-head:not\(\[data-concert\]\) \{ flex-wrap: wrap; justify-content: flex-end; \}/.test(css)
  && /\.dir-part-reader-acts > \.dir-tool-btn > svg \{ flex: none; \}/.test(css) && /\.dir-part-reader-acts \{[^}]*min-height: 48px; \}/.test(css),
  'the top buttons are one group that goes below the title when it does not fit beside it; no icon is squeezed, and the bar is as tall with the large Done as without (#reader-top-room)');
{ // The bar's buttons are icons (Newzik's), so each says its name in its label and in its tooltip.
  const bar = reader.slice(reader.indexOf('className="dir-part-reader-tools" role="toolbar"'), reader.indexOf('<input ref={pictureInput}'));
  const buttons = bar.split('<button ').slice(1).map(b => b.slice(0, b.indexOf('</button>')));
  check(buttons.length >= 14 && buttons.every(b => /aria-label=/.test(b) && /title=/.test(b)), 'every button on the marking bar has a name and a tooltip');
}
// ── Which copy the pen writes on (#reader-layers; Grant, 2026-12-14: "It's very hard to tell whether you're writing on your own part or the orchestra's part") ──
// Since Jan 1, 2027 that is said on the marking bar and in its card, never in a row at the top of the page (#reader-layer-name; Grant: "Only have it show in the marking bar").
check(!/WriteOn|dir-part-reader-wh(?:ere|o)\b/.test(reader + css) && !/“Everyone with this part”/.test(reader),
  'no row about layers stands at the top of the page while marking, and no sentence sends anyone to one');
check(reader.includes(`style={pen === 'mine' ? undefined : { background: LAYER_INK[pen], color: '#fff' }} aria-label={\`\${penName}: writing here\${pen === 'mine' ? '' : ', for everyone with this part'}. Layers\`}`)
  && reader.includes(`{pen === 'mine' ? <Layers size={20} aria-hidden /> : <LayerShape kind={pen} />}<b>{penName}</b>`) && reader.includes('const penName = nameOn(onPart);')
  && !/\.dir-part-reader-layerbtn > b \{[^}]*(?:display: none|ellipsis|nowrap|line-clamp|overflow:|max-height)/.test(css) && (css.match(/\.dir-part-reader-layerbtn > b \{/g) ?? []).length === 2
  && /\.dir-part-reader-tools \.dir-part-reader-layerbtn \{ flex: 0 1 auto; min-width: min-content; position: sticky; left: 0; right: 0; z-index: 1; background: var\(--rd-mark-tint\); \}/.test(css)
  && /data-layer=\{pen !== 'mine' \? pen : undefined\}/.test(reader),
  'the bar names the layer the pen is on at every width, in whole words, and it never scrolls away; a layer others see has its shape there and fills the button with its colour, and frames the page');
check(reader.includes("sees: `Everyone with this part${seat?.kind === k ? `, once you tap “${sendWord}”` : ''}`,") && /const ONLY_YOU = 'Only you see it';/.test(readFileSync(new URL('./LayersCard.tsx', import.meta.url), 'utf8'))
  && (readFileSync(new URL('./LayersCard.tsx', import.meta.url), 'utf8').match(/<span>\{name\}<small>\{sees\}<\/small><\/span>/g) ?? []).length === 2,
  'who sees a layer is said under its name, where it is chosen');
check(/role="status">\{!barOn \? '' : onPart \? `Writing on \$\{penName\}/.test(reader) && reader.includes(`'Only you see it.' : 'Everyone with this part sees it once you send it.'}\``),
  'a screen reader hears the layer as marking opens and whenever it changes');
check(/const nowhere = draw && !onPart && tacetTry === page \? /.test(reader) && /\{!concert && \(liesOver\(inkNote\) \|\| nowhere \|\| otherPart\) && <div className="dir-part-reader-over">/.test(reader) && reader.includes('[STOP_FIRST, SAVE_FIRST, CLOSE_FIRST, SAVED_THERE, PHOTO_READY].includes(n) || ')
  && /\.dir-part-reader\[data-draw\] > \.dir-part-reader-over \{ top: var\(--rd-over, 0px\); \}/.test(css) && /none=\{onPart && anySeat && !seat \? NOT_YOURS : ''\}/.test(reader),
  'what the old row also said is said when it matters, over the page and moving nothing: a page that takes no marks, and the pen put back on their own; the card says when a part is not theirs to write on for everyone');
{ // Pinned whole: these say whose copy a mark went to.
  const at = (from: string, to: string) => reader.slice(reader.indexOf(from), reader.indexOf(to, reader.indexOf(from)));
  const say = at('const sayElsewhere = (', '\n  };');
  check(reader.includes('const nameOn = (path: string | undefined): string => { const t = penOn(path), id = ownIdOn(path); return t === \'mine\' ? liveOwn(ownOn(path)).find(l => l.id === id)!.name : `${LAYER_NAME[t]} layer`; };'),
    'the name on the bar is the layer the pen is on: a shared one by its own name');
  check(say.includes("if (!draw || !marks || !part || part === onPart || !(halfOn || lastOn > page) || pageRef(marks.parts, page + 1)?.path !== part) return;") && say.includes('if (name !== nameOn(onPart)) setOtherPart(`That page is another part: what you changed there is on “${name}”.') && /\{liesOver\(inkNote\) \? noteSaid\(inkNote, pencil\) : nowhere\} \{otherPart\}<\/p>/.test(reader) && /const stopFirstOff = \(\) => \{ setOtherPart\(''\); setTacetTry\(0\);/.test(reader)
    && at('const remember = (', '\n  };').includes('for (const w of back) sayElsewhere(w.path);') && ['keepMark', 'keepMany', 'change', 'deletePicked'].every(f => at(`const ${f} = (`, '\n  };').includes('remember(')) && reader.split('undo.current.push(back)').length === 2,
    'a mark made, pasted, changed or taken on another part than the bar names, where the pen is on another layer, is said each time');
  check(/const seatLost = draw && !!onPart && target !== 'mine' && pen === 'mine';\s*(?:\/\/[^\n]*\n\s*)?useEffect\(\(\) => \{ if \(seatLost\) onSeat\(\); \}, \[seatLost\]\);/.test(reader) && /const onSeat = useEffectEvent\(\(\) => \{ aim\('mine'\); setOtherPart\(OWN_AGAIN\); \}\);/.test(reader),
    'a seat that goes while they write on its layer takes the pen off it everywhere, and says so');
  check(/@container \(max-width: 499\.99px\) \{ \.dir-part-reader-tools \.dir-part-reader-at \{ display: none; \} \}/.test(css) && /\.dir-part-reader-layerbtn \{ flex: 0 1 auto; min-width: min-content; position: sticky;/.test(css), 'on a phone the page count goes whole, and the name wraps between its words before it covers an arrow');
  check(reader.includes("setProperty('--rd-over', head < NOTE_ROOM ? `${Math.round(head + got.size.h)}px` : '0px');"), 'a note over the page stands under the bar where the bar is at the top, never over the layer\'s name');
  check(/\.dir-part-reader\[data-layer="s"\] [^{]*\{ box-shadow: inset 0 0 0 4px #7e22ce; \}/.test(css) && /\.dir-part-reader\[data-layer="o"\] [^{]*\{ box-shadow: inset 0 0 0 4px #15803d; \}/.test(css), 'the page is framed in the colour of a layer others see');
  check(/\{none && <p>\{none\}<\/p>\}/.test(readFileSync(new URL('./LayersCard.tsx', import.meta.url), 'utf8')), 'the card says so where a part is not theirs to write on for everyone');
}
// ── A book carries layers part by part (#reader-layers; Grant, 2026-12-14: "the marking function being able to write to layers should also be available in the book") ──
check(/const seat = seatFor\(marks, onPart\);\s*const pen = penOn\(onPart\);/.test(reader)
  && /const penOn = \(path: string \| undefined\): 'mine' \| LayerKind => \(draw && target !== 'mine' && seatFor\(marks, path\)\?\.kind === target \? target : 'mine'\);/.test(reader)
  && /const under = \(g: Region & \{ ref: PageRef \}\): Under => \{ const t = penOn\(g\.ref\.path\), ref = penRef\(g\.ref\); return t === 'mine' \? \{ \.\.\.g, ref \} : \{ \.\.\.g, ref, ink: LAYER_INK\[t\] \}; \};/.test(reader)
  && /const on = under\(\{ \.\.\.p\.g, ref: p\.g\.ref \}\), ref = on\.ref;/.test(reader) && /return p\?\.g\.ref \? \{ on: under\(\{ \.\.\.p\.g, ref: p\.g\.ref \}\), x: p\.x, y: p\.y \} : null;/.test(reader)
  && !/layerInk/.test(reader),
  'the seat follows the part on the page: the pen is on a shared layer only with the tools open and on a part that gives that seat, decided by the part under the pointer as it goes down and held by the stroke');
check(/if \(target !== 'mine' && seatFor\(marks, order \? order\.rows\[to - 1\]\?\.path : marks && pageRef\(marks\.parts, to\)\?\.path\)\?\.kind !== target\) \{ aim\('mine'\); if \(draw\) setOtherPart\(OWN_AGAIN\); \}/.test(reader)
  && /const mine = seatFor\(marks, ref\.path\);/.test(reader) && /LAYER_KINDS\.filter\(kind => !hide\.includes\(kind\) \|\| penOn\(ref\.path\) === kind\)/.test(reader)
  && /const layer = seatFor\(marks, path\);\s*const draft = layer \? draftPath\(path, layer\.kind\) : '';/.test(reader),
  'turning into a part this person does not write that layer on puts the pen back on their own marks and says so; each part draws its own draft, and a layer being written on is never hidden');
check(/const unsent = onPart \? unsentOn\(onPart\)\.length : 0;/.test(reader) && /const s = seat, path = onPart;\s*if \(!marks \|\| !s \|\| !path \|\| sending\) return;/.test(reader)
  && /const sendWord = seat \? \(book \? 'Send this part' : `Send to \$\{SENT_TO\[seat\.kind\]\}`\) : '';/.test(reader)
  && /\) : waiting\.length > 0 \? \(\s*<button className="dir-tool-btn" style=\{action\} onClick=\{goWaiting\}/.test(reader) && (reader.match(/\{(?:!concert && )?sendDoor\}/g) ?? []).length === 2 && /const sendDoor = seat && unsent > 0 \? \(/.test(reader)
  && /<span className="dir-part-reader-word">\{waiting\.length\} not sent<\/span>/.test(reader) && /are not sent with it\.` : '';/.test(reader),
  'Send publishes the draft of the part on the page and no other; in a book the button says "Send this part", the question says the other parts are not sent with it, and a button counts the parts that wait and goes to the next');
{
  const lib = readFileSync(new URL('./Library.tsx', import.meta.url), 'utf8');
  check(/const ledPaths = useMemo\(\(\) => \(openMarks && openMarks\.ownerId === personnelId\s*\? openMarks\.parts\.map\(s => s\.path\)\.filter\(path => !!sectionLayer\(path\)\)\.join\('\\n'\) : ''\), \[openMarks, personnelId, sectionLayer\]\);/.test(app)
    && /\.\.\.\(led\.size \? \{ layerFor: \(path: string\) => \(led\.has\(path\) \? seat : undefined\) \} : \{\}\),/.test(app) && !/openMarks\.parts\.every\(/.test(app)
    && /const seats = new Map\(m\.parts\.map\(s => \[s\.path, layerFor\(s\.path\)\] as const\)\);\s*return \{ \.\.\.m, layerFor: path => seats\.get\(path\) \};/.test(lib)
    && /const read = \(book: Book\) => \{ refreshKept\(\); setReading\(\{ \.\.\.book, marks: seated\(book\.marks\) \}\); \};/.test(lib) && (lib.match(/onRead=\{read\}/g) ?? []).length === 2
    && /layer\?: LayerSeat; layerFor\?: \(path: string\) => LayerSeat \| undefined \}/.test(readFileSync(new URL('./partPages.ts', import.meta.url), 'utf8')),
    'a book carries layers per part: the concert book by the test a single part gets (no longer only when every part qualifies), and a setlist and a score book by the library\'s own');
}
// ── Bookmarks (#reader-bookmarks) ──
check(/placedBookmarks\(marks\.parts, pages, prefs\)/.test(reader)
  && /putBookmark\(marks\.parts, path => listToBuildOn\(bmSent\.current\.get\(path\), prefs\.get\(path\)\?\.bm \?\? \[\]\), to, name, colour, from\)/.test(reader)
  && /if \(got === 'full'\) return `This part has /.test(reader)
  && /savePrefs\(got\.path, \{ bm: got\.bm \}, \(\) => \{ bmSent\.current\.delete\(got\.path\); setSheet\(null\); setInkNote\(BOOKMARK_LOST\); panel\.current\?\.focus\(/.test(reader)
  && /if \(!bmKnown\.has\(got\.path\)\) return /.test(reader) && /bmSent\.current\.set\(got\.path, asSent\(got\.bm\)\);/.test(reader) && /\{write && waiting && <p /.test(bmPanel) && /!s\.metadata\.fromCache \|\| s\.get\(`prefs\.\$\{field\}`\) !== undefined/.test(readFileSync(new URL('./markStore.ts', import.meta.url), 'utf8'))
  && /if \(why\) \{ setBad\(why\); return; \}/.test(bmPanel)
  && /onGo=\{at => \{ setSheet\(null\); if \(rs\.autoHide && !noFinger\) setBarsOff\(true\); turnTo\(at\); panel\.current\?\.focus\(\{ preventScroll: true \}\); \}\}/.test(reader),
  'a bookmark is kept with its part, by that part\'s own page, and in a concert book it leads to where that page now is; a full list and a failed save say so; a tap goes there, the bars get out of the way and the reader has the keys back');
// ── Pieces in a book (#book-pieces, Grant 2026-12-19: "each piece should automatically get a bookmark to jump to that piece's beginning page") ──
{
  const setlists = readFileSync(new URL('./Setlists.tsx', import.meta.url), 'utf8'), library = readFileSync(new URL('./Library.tsx', import.meta.url), 'utf8');
  const panel = reader.slice(reader.indexOf("{sheet === 'pieces' && setlistOn && <div"), reader.indexOf('{/* Synced turns: one tap leaves. */}'));
  const list = reader.slice(reader.indexOf('const go = (row?: '), reader.indexOf('/** One switch a shared layer'));
  const marksPanel = reader.slice(reader.indexOf("{!concert && !draw && sheet === 'bookmarks' && ("), reader.indexOf('{/* The pen, said until it has been found'));
  // The Setlist (#reader-setlist; Grant 2026-12-19: "a setlist view that will show the entire setlist in the order of the program
  // and be able to switch between pieces very quickly"): a book's pieces, or a single part's concert program, numbered, in order.
  check(reader.includes("composer: p.composer, mark:") && reader.includes("plain(`${r.title} ${r.by ?? ''} ${r.composer ?? ''}`).includes(plain(find.trim()))") && reader.includes("normalizeText(s.replace(/[\\u2018\\u2019]/g, \"'\"))"), 'the Setlist search finds a composer, and an accented title typed without its accents');
  check(/const piecesOn = pieces\.length > 1;/.test(reader) && /const setlistOn = setRows\.length > 1;/.test(reader)
    && /\{setlistOn && <button type="button" className="dir-part-reader-icon" aria-expanded=\{sheet === 'pieces'\} onClick=\{e => \{ setFind\(''\); openSheet\('pieces', e\.currentTarget\); \}\}/.test(reader)
    && /<ListMusic size=\{22\} aria-hidden \/><\/button>\}/.test(reader)
    && /pieces\.map\(\(p, i\) => \(\{ no: p\.no, title: p\.title, composer: p\.composer, mark: postedMarks && !pageRef\(postedMarks\.parts, postedPieces\[i\]\.at\) \? 'Tacet' : undefined, here: i >= fromPiece && i <= toPiece, go: \(\) => turnTo\(p\.at\) \}\)\)/.test(reader)
    && panel.length > 100 && /\{setlistPanel\}/.test(panel) && /<b className="dir-part-reader-setno" aria-hidden>\{count && \(\(r\.no \?\? i \+ 1\) \|\| ''\)\}<\/b>/.test(list) && /aria-current=\{r\.here \|\| undefined\} disabled=\{!r\.go\} onClick=\{\(\) => go\(r\)\}/.test(list)
    && /word="Previous"/.test(list) && /word="Next"/.test(list) && /const go = \(row\?: \{ go\?: \(\) => void \}\) => \{ closeSheet\(\); row\?\.go\?\.\(\); \};/.test(list)
    && !/piecesList|<h3>Pieces<\/h3>/.test(reader) && marksPanel.length > 100 && !/setRows|setlistPanel/.test(marksPanel)
    && !/savePrefs|withBookmark|writePrefs/.test(list),
    'a book, a setlist and a concert part each have a Setlist button and panel: every piece numbered in program order, the one on the page marked, a TACET one said, Previous and Next, one tap to go; Bookmarks keeps only the player\'s own, and a piece writes nothing');
  const head = reader.slice(reader.indexOf('<header className="dir-part-reader-head"'), reader.indexOf('</header>'));
  const foot = reader.slice(reader.indexOf('<span className="dir-part-reader-footleft">'), reader.indexOf('{/* Synced turns: one tap leaves. */}'));
  check(!/prevpiece|nextpiece|setlistbtn/.test(reader) && !/Prev piece|Next piece<\/span>/.test(reader) && !/openSheet\('pieces'/.test(head)
    && foot.indexOf('Previous piece:') > 0 && foot.indexOf('Previous piece:') < foot.indexOf('aria-label={`Setlist:') && foot.indexOf('aria-label={`Setlist:') < foot.indexOf('Next piece:')
    && /disabled=\{!prevRow\?\.go\}/.test(foot) && /disabled=\{!nextRow\?\.go\}/.test(foot) && /data-at="start" role="group" aria-label="Setlist"/.test(foot),
    'the top bar has no Setlist, Prev piece or Next piece; the foot\'s left corner holds previous, Setlist, next (disabled at the ends), and the Setlist opens as a popover above it');
  check(/setlist\?: readonly SetlistRow\[\];/.test(reader) && /pieces: postedPieces = NO_PIECES, setlist = NO_SETLIST, parts = NO_SETLIST, startPage = 1/.test(reader)
    && /const setOf = \(concertId: string \| undefined, at: Where\): OnSet \| undefined => \{/.test(app) && /place, startPage, startPlace, set \}/.test(app)
    && /part && \(\(still: \(\) => boolean\) => openPart\(part, title, reading!\.set!\.at, reading!\.opener, undefined, reading!\.set, still\)\)/.test(app)
    && /here: isHere\(\{ mine, \.\.\.row \}\), open: isOpen\(mine\) \? undefined : openOf\(mine\[0\], row\.title\) \}\)\)\}/.test(app),
    'a part opened from a concert carries the concert\'s program, and a tap in its Setlist opens that piece\'s part in the same reader, the way My parts opens it, with the program again');
  check(/pieces\?: readonly BookPiece\[\];/.test(reader) && /marks: postedMarks, pieces: postedPieces = NO_PIECES, setlist = NO_SETLIST, parts = NO_SETLIST, startPage = 1/.test(reader) && /const NO_PIECES: readonly BookPiece\[\] = \[\];/.test(reader)
    && /marks=\{readerMarks\} pieces=\{reading\.pieces\}/.test(app) && /marks=\{readerMarks\} pieces=\{reading\.pieces\}/.test(library)
    && /piece: pieceTitle \}\);/.test(app) && /pieces: numbered\(pieceStarts\(inBook\), c\.front\?\.rows\),\n/.test(app) && /no: p\.tacet \? 0 : \+\+n,/.test(app) && /pieces: pieceStarts\(inBook\),\n/.test(setlists)
    && /inBook\.push\(\{ path, sha256: await sha256Hex\(bytes\), pages: src\.getPageCount\(\), part, piece, composer \}\);/.test(setlists),
    'a concert book, a next-call book, a setlist and a score book each hand the reader their pieces, worked out from the entries as the book is built and never stored; a single part has none');
}
// ── The player's page shows without waiting for the marking code (#reader-first-page) ──
check(['MemberApp', 'Library', 'MusicianView', 'Setlists'].every(f => !/^import (?!type )[^\n]*'\.\/markings'/m.test(readFileSync(new URL(`./${f}.tsx`, import.meta.url), 'utf8'))),
  'the player\'s page and library take their page helpers from partPages.ts, never from markings.ts, which would have to come first');
// ── Text and white-out (#reader-tools) ──
check(/for \(const \[cv, wo\] of \[\[below, true\], \[c, false\]\] as const\)/.test(reader)
  && /\.dir-part-reader-page > \.dir-part-reader-wo \{[^}]*pointer-events: none;[^}]*\}/.test(css) && !/\.dir-part-reader-wo \{[^}]*mix-blend-mode/.test(css)
  && reader.indexOf('<canvas ref={woRef}') < reader.indexOf('<canvas ref={inkRef}'),
  'white-out is on its own canvas under all ink, everyone\'s, and is not multiplied over the page');
check(/else if \(tool === 'wo'\) \{ if \(woRef\.current\) \{ woLive\.current = true;/.test(reader) && /const clearLive = \(\) => \{ wiped\(liveRef\.current\);[^\n]*? if \(woLive\.current\) paintInk\(\); \};/.test(reader),
  'white-out shows as it is drawn, and a dropped stroke of it comes off again');
check(/makeText\(t\.value, colorOn\(t\.on, 'tx'\), t\.x, t\.y, now, styles\.tx\.w, styles\.tx\.a\)/.test(reader) && !/window\.prompt\('(Text|Change)/.test(reader),
  'text goes where the pointer went down');
// ── Shared layers (#reader-layers, docs/reader-layers.md) ──
check(reader.indexOf('drawLayerTag(ctx, kind, ...tagAt(s, xy), 2.2, gray ? GRAY_INK : LAYER_INK[kind]);') > 0
  && reader.indexOf('drawLayerTag(ctx, kind, ...tagAt(s, xy), 2.2, gray') < reader.indexOf('for (const { id, s, own } of list) {')
  && /drawStroke\(ctx, gray \? grayed\(s\) : s, xy, gray \? GRAY_INK : LAYER_INK\[kind\], paper\);/.test(reader) && /useEffect\(\(\) => \{ onInk\(\); \}, \[draw, concert, target\]\);/.test(reader),
  'what was sent draws under the player\'s own marks, in its layer\'s colour, with the layer\'s shape by every mark');
check(/const onLayers = useEffectEvent\(\(path: string\) => \{\s+if \(!concert\) painted\.current = newest\.current;/.test(reader)
  && /else if \(!painted\.current\.has\(path\)\) painted\.current = new Map\(painted\.current\)\.set\(path, [^;]+\);\s+else return;\s+paintInk\(\);/.test(reader)
  && /if \(!concert \|\| paintedFor\.current !== turned\) painted\.current = newest\.current;/.test(reader),
  'in concert mode a send that arrives never repaints the page on screen: it shows from the next turn');
check(/path: t === 'mine' \? ownPath\(ref\.path, ownIdOn\(ref\.path\)\) : draftPath\(ref\.path, t\) \}/.test(reader)
  && /return s && d && l \? changedPages\(d, l, s\.kind, s\.by\) : \[\];/.test(reader)
  && /if \(s\.grant && !\(await s\.grant\(path\)\)\) \{ setInkNote\(SEND_REFUSED\); return; \}\s+const at = stamp\(\);/.test(reader)
  && /if \(!res\.ok && res\.status !== 404\) throw new Error\(/.test(app),
  'a writer draws a draft in their own marks; nothing is sent until both the draft and what was sent have loaded, and the Hub has checked the seat on that part before anything is written (no answer is not a refusal)');
check(/\n {4}aim\('mine'\);\s+\/\/[^\n]*\n\s+if \(!draw\) setOwnAt\([^\n]*\n\s+if \(draw\) letSettle\(\); else tipDone\(\);\s+window\.clearTimeout\(barsTimer\.current\);\s+setBarsOff\(false\);\s+\/\/[^\n]*\n\s+const t = [^\n]*\n\s+setSaid\(draw \? 'Done marking\.' : [^\n]*\n\s+setDraw\(!draw\);/.test(reader)
  && /const freshUndo = \(\) => \{ undo\.current = \[\]; redo\.current = \[\]; setCanUndo\(false\); setCanRedo\(false\); setHeld\(null\); \};/.test(reader) && /if \(t !== target\) freshUndo\(\);/.test(reader) && /if \(ownIdOn\(onPart\) !== to\) freshUndo\(\);/.test(reader), 'done marking goes back to one\'s own marks: the Pencil writes with the tools shut, and must not write on a shared layer unseen; Undo never reaches into the marks left behind');
check(/layerSends\(layers\.get\(path\) \?\? NO_DOCS, Number\.MAX_SAFE_INTEGER\)\[0\]\?\.at/.test(reader), 'what was looked at is kept by the log\'s own time, so a send stamped ahead does not come back as new');
check(/return view && personnelId && libraryOwner === personnelId && piece && sectionWriterUntil\(view, piece, calls, path\) !== null\s*\? \{ kind: 's', by: personnelId, name: layerName, grant: grantSection \} : undefined;/.test(app)
  && /name: me\?\.name && !me\.name\.includes\('@'\) \? me\.name : '' \}/.test(staffParts)
  && (app.match(/sectionWriterUntil\(/g) ?? []).length === 1 && /const seat: LayerSeat = \{ kind: 's', by: personnelId, /.test(app)
  && /body: JSON\.stringify\(\{ path, grant: true \}\)/.test(app)
  && /uid && writesOrchestraLayer\(me\) \? \{ kind: 'o' as const, by: staffOwnerId\(uid\), /.test(staffParts),
  'only a section\'s principal or the concertmaster is offered the Section layer, only an Owner, Admin or Librarian the Orchestra layer, each under their own id');
// Grant, 2026-12-14: who edits a shared layer (the office roles and the conductor through one of them, a section's principal, the concertmaster), who reads it, and whose a sign-in in use is to remove.
{
  const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');
  const roles = read('../scopedRoles.ts');
  const lib = read('./Library.tsx');
  check(/export function isHubOwner\(d: RoleDoc\): boolean/.test(roles) && /const may = writesOrchestraLayer\(me\), by = staffOwnerId\(uid\)/.test(lib)
    && /partWords\(p\.piece, p\.label\)\), layer: layerFor\?\.\(p\.path\) \}/.test(lib) && /layerFor=\{sectionLayer\} handed=\{libraryOwner === personnelId \? handedPart : undefined\}/.test(app)
    && /\{anySeat \? ' To write for everyone with this part, tap Mark, tap the layer’s name on the marking bar, then choose the Orchestra or Section layer\.' : ''\}/.test(reader)
    && /To write on it: tap Mark, tap the layer’s name on the marking bar, choose “\$\{LAYER_NAME\[k\]\} layer”, write, then tap “\$\{sendWord\}”\./.test(reader)
    && /\{layerFor \? ' To write for everyone with a part: open it, or a setlist or score book it is in, tap Mark, tap the layer’s name on the marking bar, then choose the Orchestra or Section layer\. It is a draft until you send it\.' : ''\}/.test(lib),
    'a writer is offered their layer wherever the part opens (Repertoire, My library, My parts), and the first hint, the Menu and the office shelf all say how in the control\'s own words');
  const gate = read('../../../scripts/gate-rules.mjs');
  check(/d\.kind == 'o' && request\.auth != null && d\.by == 'staff:' \+ request\.auth\.uid && layerStaff\(\)\)/.test(gate) && /allow read: if part\.matches\('\^\[0-9a-f\]\{40\}\$'\) && turnHanded\(part\);/.test(gate)
    && gate.includes("&& !resource.data.keys().hasAny(['googleSub', 'boundUid'])"),
    'the rules: Owner, Admin and Librarian write the Orchestra layer, a part\'s shared pages are read by those handed the part, and a sign-in in use is the Owner\'s to delete');
  check(/body: JSON\.stringify\(\{ path, handed: true \}\)/.test(app) && /if \(again \|\| dead \|\| !marks\.handed\) return;/.test(reader),
    'layers refused on a kept copy: the reader asks the Hub once to note the part is theirs, then listens again');
}
// The reader's own gestures: a pinch must zoom the part, not the screen.
check(/\.dir-part-reader-stage \{[^}]*touch-action: none;/.test(css) && /\.dir-part-reader-area \{[^}]*overflow: auto;[^}]*touch-action: none;/.test(css),
  'the page area scrolls, and takes no browser gestures (a pinch zooms the part)');
// The page is painted UNDER the reader's own box (z-index -1), and an iPad asks the box on top: at auto, every line was
// cancelled after two points and the page behind scrolled (#reader-ink-ipad, 2026-12-31).
check(/\n\.dir-part-reader:has\(> \.dir-part-reader-duo\) \{ pointer-events: none; \}\n:where\(\.dir-part-reader > \*\) \{ pointer-events: auto; \}/.test(css)
  && !/\.dir-part-reader \{[^}]*touch-action/.test(css) && /\nhtml:has\(\.dir-part-reader\) \{ overscroll-behavior: none; \}/.test(css),
  'the reader\'s own box takes no touch, so an iPad cancels no line, and a pinch on a bar still zooms the screen; the page behind never bounces');
// Sepia (#reader-sepia): a steady tint, never a filter on a canvas that a turn swaps. Cream paper, black ink, navy surround.
check(/\.dir-part-reader-page\[data-sepia\] \{ background: #F4EBD9; \}/.test(css) && /\.dir-part-reader-page\[data-sepia\] > canvas:first-child \{ mix-blend-mode: multiply; \}/.test(css)
  && !/data-sepia[^{]*\{ filter:/.test(css) && !/canvas:first-child \{ filter: sepia/.test(css),
  'sepia is a cream wrapper with the page canvas multiplied over it, no sepia filter on any canvas (steady across turns and zoom)');
// White-out follows it: drawn in the wrapper's own colour wherever the screen draws it, and again the moment the switch moves. Only on
// screen: the browser's Print has a white page, and the marked copy, Crop and the Jump screens give no colour, so theirs is white.
check(/const paperNow = \(\) => \(onSheet\.current \? PAPER : getComputedStyle\(canvasRef\.current!\.parentElement!\)\.backgroundColor\);/.test(reader)
  && /const paper = paperNow\(\);/.test(reader) && /drawStroke\(ctx, inkOf\('wo'\), g\.xy, undefined, paperNow\(\)\)/.test(reader) && /drawMark\(ctx, s, xy, on\.ink, picOf, paperNow\(\)\)/.test(reader)
  && /ctx\.fillStyle = paperNow\(\);\s*ctx\.fillRect\(0, 0, size, size\);/.test(reader)
  && /if \(!b\) \{ drawStroke\(ctx, s, xy, ink, paper\); return; \}/.test(reader) && /LAYER_INK\[kind\], paper\);/.test(reader) && /GRAY_INK : undefined, pic, paper\);/.test(reader)
  && /useLayoutEffect\(\(\) => \{ onInk\(\); \}, \[rs\.sepia\]\);/.test(reader)
  && /@media screen \{ \.dir-part-reader-page\[data-sepia\] \{ background/.test(css),
  'white-out is the colour of the page on screen, cream with Sepia on, as it is drawn, as it is kept and under the glass, and changes with the switch; white on paper');
check(/\.dir-part-reader-area \{[^}]*background: var\(--hub2-plum, #0e1b33\);/.test(css),
  'the page surround is the AISO navy, so a cream page stands out in landscape');
check(!/tap Save and open it in Files or forScore/.test(reader), 'the first-time hint no longer sends a player elsewhere to zoom');
check(/<header className="dir-header" inert=\{!!reading\}>/.test(app) && /className="dir-content" ref=\{scroller\} inert=\{!!reading\}/.test(app), 'the page behind an open part is inert');
// Stage check (#stage-check) went with the concert-night card (Grant, 2026-12-19): no wake lock, no guide, nothing on
// the page about Do Not Disturb. The reader keeps its own wake lock while a part is open.
check(!/wakeLock|STAGE_GUIDE_KEY|Do Not Disturb|Screen kept awake/.test(app), 'the player page holds no stage check of its own');
// A part coming in says how far it has got ("Opening… 40%"), and the count
// goes away with the button's "Opening…" when it ends, either way.
check(/if \(!res\.ok\) throw partAnswerError[^\n]*\n\s*return readPart\(res, onProgress\);/.test(app) && /onProgress: \(done\?: number\) => void = setProgress\)/.test(app),
  'the part download reads through readPart, which reports its progress');
check((app.match(/\? openingLabel\(progress\) :/g) ?? []).length === 3 && !app.includes("'Opening…'"), 'every part button shows openingLabel(progress) while it opens');
check((app.match(/setOpening\(''\);\n\s*setProgress\(undefined\);/g) ?? []).length === (app.match(/setOpening\(''\);/g) ?? []).length, 'the count clears wherever the button stops opening');
// The reader's own file failing to load (no signal, an update mid-way) shows
// the reader's plain message, never the crash screen; Try again reloads,
// since a failed load stays failed until the page does.
check(/const PartReader = lazy\(\(\) => \(READS \? import\('\.\/PartReader'\) : import\('\.\/PartFile'\)\)\.catch\(\(\) => \(\{ default: ReaderUnavailable \}\)\)\);/.test(app),
  'a failed load of the reader falls back to ReaderUnavailable');
{
  const fallback = app.slice(app.indexOf('function ReaderUnavailable('), app.indexOf('const PartReader = lazy('));
  check(fallback.includes('This part will not open here. Try again reloads the app, then open the part again.')
    && reader.includes("This part will not open here. {failed === 'app' ? 'Try again reloads the app, then open the part again.'"),
    'it says what the reader says when its own code will not load');
  check(/onClick=\{\(\) => location\.reload\(\)\}>Try again<\/button>/.test(fallback) && /<button data-autofocus onClick=\{onClose\} aria-label="Close the part"/.test(fallback)
    && /useModalA11y<HTMLDivElement>\(onClose, true, \{ closeOnBack: true \}\)/.test(fallback) && /className="dir-part-reader"/.test(fallback),
    'Try again reloads the app; it closes like the reader (X, Escape, Back) and is the reader\'s box (the dissolve melts it)');
  check(!/from '\.\/PartReader'/.test(app), 'nothing on the page imports the reader\'s file directly (only the lazy load, so its failure is caught)');
}

// ── Colours the page's words use, AA in light and dark ──
{
  const look = JSON.parse(readFileSync(new URL('../../../config/orgs/aiso.json', import.meta.url), 'utf8')).hub2;
  const tok = (theme: 'light' | 'dark', name: string) => {
    const rule = theme === 'light' ? /\.dir-member \{ (--member-[^}]*)\}/ : /\.dir-member\[data-dir-theme="dark"\] \{ (--member-[^}]*)\}/;
    return new RegExp(`--member-${name}: (#[0-9a-f]{6})`).exec(rule.exec(css)?.[1] ?? '')?.[1] ?? '';
  };
  for (const th of ['light', 'dark'] as const) {
    for (const ground of ['surface', 'bg'] as const) {
      for (const name of ['error', 'warn']) {
        const fg = tok(th, name);
        check(!!fg && ratio(fg, look[th][ground]) >= 4.5, `--member-${name} (${th}) on ${ground} reads at ${fg ? ratio(fg, look[th][ground]).toFixed(2) : '?'}:1 (needs 4.5)`);
      }
    }
    check(ratio(tok(th, 'warn'), tok(th, 'warn-ink')) >= 4.5, `the Updated chip (${th}) reads at ${ratio(tok(th, 'warn'), tok(th, 'warn-ink')).toFixed(2)}:1`);
  }
}

// ── The reader's colours (#reader-colors, docs/reader-newzik-workflow.md), AA in light and dark ──
// Each --rd-* is a hub2 palette token (its fallback AISO's own value), a layer's own colour, or a color-mix of two of
// them. Every rule in member.css or readerTools.css that writes `background: var(--rd-a); color: var(--rd-b)` is
// measured, in light and dark, on one's own copy and on each shared layer; and so is every word drawn on a ground.
{
  const look = JSON.parse(readFileSync(new URL('../../../config/orgs/aiso.json', import.meta.url), 'utf8')).hub2;
  const toolsCss = readFileSync(new URL('./readerTools.css', import.meta.url), 'utf8');
  const plain = (css + toolsCss).replace(/\/\*[^]*?\*\//g, '');
  const KEY: Record<string, string> = {
    '--hub2-surface': 'surface', '--hub2-ink': 'ink', '--hub2-muted': 'muted', '--hub2-bg': 'bg', '--hub2-line': 'line',
    '--hub2-plum-text': 'plumText', '--hub2-plum': 'plum', '--hub2-sun': 'sun', '--hub2-ink-on-sun': 'sunInk',
  };
  // The look's dark block names only what differs; the rest keep their light values (hub2Tokens.ts, one cascade).
  const palette = { light: look.light as Record<string, string>, dark: { ...look.light, ...look.dark } as Record<string, string> };
  const decls = (body: string) => Object.fromEntries([...body.matchAll(/--rd-([\w-]+): ([^;]+);/g)].map(m => [m[1], m[2].trim()]));
  const lightBody = /(?:^|\n)\.dir-part-reader \{([^}]*--rd-paper[^}]*)\}/.exec(plain)?.[1] ?? '';
  const darkBody = /\.dir-app\[data-dir-theme="dark"\] \.dir-part-reader,\s*:root\[data-pub-theme="dark"\] body > div:not\(\.dir-app\) > \.dir-part-reader \{([^}]*)\}/.exec(plain)?.[1] ?? '';
  // A layer's rule repeats each dark arm with the layer, so it outranks the dark block in both themes (#reader-colors:
  // written once with the bare selector, the dark block won and a shared layer lost its colour in dark).
  const layerBody = (k: string) => new RegExp(`\\.dir-part-reader\\[data-layer="${k}"\\], \\.dir-app\\[data-dir-theme="dark"\\] \\.dir-part-reader\\[data-layer="${k}"\\], :root\\[data-pub-theme="dark"\\] body > div:not\\(\\.dir-app\\) > \\.dir-part-reader\\[data-layer="${k}"\\] \\{([^}]*)\\}`).exec(plain)?.[1] ?? '';
  check(!!lightBody && !!darkBody && !!layerBody('o') && !!layerBody('s'), 'the reader sets its colours once, for light, dark and each shared layer');
  const toRgb = (h: string) => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const toHex = (c: number[]) => `#${c.map(v => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
  const blend = (a: string, b: string, p: number) => toHex(toRgb(a).map((v, i) => p * v + (1 - p) * toRgb(b)[i]));
  const theme = (th: 'light' | 'dark', layer: string) => {
    const set: Record<string, string> = { ...decls(lightBody), ...(th === 'dark' ? decls(darkBody) : {}), ...(layer ? decls(layerBody(layer)) : {}) };
    const out: Record<string, string> = {};
    const value = (name: string, seen: string[] = []): string => {
      if (out[name]) return out[name];
      const v = set[name] ?? '';
      check(!seen.includes(name) && !!v, `--rd-${name} is set (${th}${layer ? `, layer ${layer}` : ''})`);
      if (seen.includes(name) || !v) return '#000000';
      let m: RegExpExecArray | null;
      let got = '#000000';
      if (/^#[0-9a-f]{6}$/.test(v)) got = v;
      else if ((m = /^var\((--hub2-[\w-]+), (#[0-9a-f]{6})\)$/.exec(v))) {
        got = (palette[th][KEY[m[1]] ?? ''] ?? '').toLowerCase();
        check(!!KEY[m[1]] && got === m[2], `--rd-${name} (${th}) falls back to AISO's own ${m[1]} (${got || '?'}), not ${m[2]}`);
      } else if ((m = /^color-mix\(in srgb, var\(--rd-([\w-]+)\) (\d+)%, var\(--rd-([\w-]+)\)\)$/.exec(v))) got = blend(value(m[1], [...seen, name]), value(m[3], [...seen, name]), Number(m[2]) / 100);
      else check(false, `--rd-${name} (${th}) is a palette token, a colour or a mix of two: ${v}`);
      return (out[name] = got);
    };
    for (const name of Object.keys(set)) value(name);
    return out;
  };
  const filled = [...plain.matchAll(/background: var\(--rd-([\w-]+)\)(?: !important)?; color: var\(--rd-([\w-]+)\)(?: !important)?;/g)].map(m => [m[2], m[1]] as const);
  // Words on a ground that a rule sets apart from its colour: the title's piece line, headings, the page count, tiles, tints.
  const words = [['ink', 'paper'], ['muted', 'paper'], ['accent', 'paper'], ['ink', 'desk'], ['ink', 'tile'], ['ink', 'mark-tint'], ['accent', 'mark-tint'], ['muted', 'tile'], ['muted', 'mark-tint']] as const;
  check(filled.length >= 12, `the reader's filled states are measured (${filled.length} pairs found)`);
  check(/--rd-pill: var\(--rd-paper\);/.test(plain) && /@supports \(color: color-mix\(in srgb, red, blue\)\) \{ \.dir-part-reader \{ --rd-pill: color-mix\(in srgb, var\(--rd-paper\) 88%, transparent\); \} \}/.test(plain), 'the pills over the page are solid where a browser cannot mix colours, never bare words on the music');
  let worst = 99;
  for (const th of ['light', 'dark'] as const) for (const layer of ['', 'o', 's']) {
    const c = theme(th, layer);
    // A pill lets 12% of the page through: its words are measured over a white page and over a black note.
    c.pill = ['#ffffff', '#000000'].map(under => blend(c.paper, under, 0.88)).sort((a, b) => ratio(c.ink, a) - ratio(c.ink, b))[0];
    for (const [fg, bg] of [...filled, ...words]) {
      const r = ratio(c[fg] ?? '#000000', c[bg] ?? '#000000');
      worst = Math.min(worst, r);
      check(!!c[fg] && !!c[bg] && r >= 4.5, `reader --rd-${fg} on --rd-${bg} (${th}${layer ? `, layer ${layer}` : ''}) reads at ${r.toFixed(2)}:1 (needs 4.5)`);
    }
  }
  // The layers' own colours are the colours their marks are drawn in, and Send's white words read on them.
  const layerInk = readFileSync(new URL('./layers.ts', import.meta.url), 'utf8');
  const ink = /export const LAYER_INK: Record<LayerKind, string> = \{ o: '(#[0-9a-f]{6})', s: '(#[0-9a-f]{6})' \};/.exec(layerInk);
  check(!!ink && decls(layerBody('o')).mark === ink[1] && decls(layerBody('s')).mark === ink[2], 'a shared layer\'s marking colour is its marks\' own colour (LAYER_INK)');
  for (const c of ink ? [ink[1], ink[2]] : []) check(ratio(c, '#ffffff') >= 4.5, `Send's white words on ${c} read at ${ratio(c, '#ffffff').toFixed(2)}:1 (needs 4.5)`);
  // Chosen and running never look alike: in dark, chosen is cream and running gold.
  for (const th of ['light', 'dark'] as const) { const c = theme(th, ''); check(c.on !== c.run, `chosen and running are different colours (${th})`); }
  console.log(`  reader colours: ${new Set(filled.map(p => p.join(' on '))).size} filled pairs and ${words.length} word pairs, light and dark, each layer; worst ${worst.toFixed(2)}:1`);
  // The mode shows in colour, never in colour alone: the bar itself and its Done, and a frame round the page.
  check(/data-draw=\{draw \|\| undefined\}/.test(reader)
    && /\.dir-part-reader-tools \{[^}]*border: 2px solid var\(--rd-mark\);[^}]*background: var\(--rd-mark-tint\);/.test(css)
    && /\.dir-part-reader-done \{[^}]*background: var\(--rd-mark\); color: var\(--rd-mark-ink\);/.test(css)
    && /\.dir-part-reader\[data-draw\] :is\(\.dir-part-reader-room, \.dir-part-reader-duo\[data-on\] \.dir-part-reader-area\) \{ box-shadow: inset 0 0 0 3px var\(--rd-mark\); \}/.test(css),
    'marking shows the bar in the marking colour, with Done filled in it, and frames the page');
  check(/\{book && <small>\{nowLine\}<\/small>\}/.test(reader) && /const nowLine = onPart \? partName \|\| 'This part' : onFront \? 'Concert information' : onBlank \? 'Blank page' : 'Tacet: nothing to play here';/.test(reader)
    && /<b>\{going \? `Opening \$\{going\.title\}…` : book \? nowLine : title\}<\/b>\{piecesOn && !onFront && <small>Piece \{fromPiece \+ 1\} of \{pieces\.length\}/.test(reader),
    'in a book the title names the piece and part on the page (Newzik keeps it in the middle of the bar), and says which piece of how many it is');
  // A layer copied (#reader-layer-copy): its key first, since `send` keeps nothing without one; and never half a layer.
  check(/keys\.current\.set\(space, await markKey\(space\)\);[\s\S]{0,300}const papers = await Promise\.all\([^\n]*\n\s*copied\.forEach\(\(p, i\) => send\(\{ path: space, page: p\.page \}, p\.spill, anew\(p\.strokes, papers\[i\], p\.paper\), from !== null \? p\.sha256 : part\?\.sha256\)\);/.test(reader)
    // A part opened by itself has no count (`wholePart`): what is past the file's last page would be written and never seen.
    && /fitting\(clip, countOf\(part\)\)/.test(reader) && /keepLayer\(clip\);\s*layerCopied\(\{\}\);\s*const papers = [^\n]*\n\s*if \(keptLayer\(owner\) === clip\) keepLayer\(\{ \.\.\.clip, pages: list\.map\(\(p, i\) => \(\{ \.\.\.p, paper: papers\[i\] \}\)\) \}\);/.test(reader)
    && /if \(n === null\) setNote\('Its marks are still loading\./.test(readFileSync(new URL('./LayersCard.tsx', import.meta.url), 'utf8')), 'a copied layer is written whole, under a key it has, and only once its marks have loaded');
  check(/\{book \? <ChevronLeft size=\{22\} aria-hidden \/> : <X size=\{22\} aria-hidden \/>\}<span>\{book \? title : 'Close'\}<\/span>/.test(reader), 'the way out says Close beside its X, or in a book its name beside a back arrow');

  // ── The top bar, the writing bar, hidden bars and the page strip (#reader-top-bar, docs/reader-newzik-workflow.md) ──
  // Top bar: the way out on the left, the piece and part in the middle, Mark, Bookmarks and More on the right; nothing new in concert mode.
  {
    const head = reader.slice(reader.indexOf('<header className="dir-part-reader-head"'), reader.indexOf('</header>'));
    const at = (needle: string) => head.indexOf(needle);
    check(at('className="dir-part-reader-close"') > 0 && at('className="dir-part-reader-close"') < at('className="dir-part-reader-title"') && at('className="dir-part-reader-title"') < at('className="dir-part-reader-acts"')
      && at('dir-part-reader-markbtn') < at('<Bookmark size={22}') && at('<Bookmark size={22}') < at('<Download size={22}')
      && at('<Download size={22}') < at('<Printer size={22}') && at('<Printer size={22}') < at('<Ellipsis size={22}'),
      'the top bar is the way out, then the piece and part, then Mark, Bookmarks, Save, Print and More, in that order');
    check(/\{!concert && !draw && \(\(onPart && WRITES\) \|\| bookmarks\.length > 0\) && /.test(head) && /\{!concert && !draw && saves && <button/.test(head) && /\{!concert && !draw && !viewOnly && <button[^\n]*void hand\(printOrShare\)/.test(head) && /\{!concert && !draw && <button className="dir-part-reader-icon" ref=\{changesBtn\}/.test(head)
      && /\{titled && !concert \? \(\s*<button type="button" className="dir-part-reader-now" aria-expanded=\{sheet === 'title'\}/.test(head)
      && !/concert && draw/.test(head) && !/dir-part-reader-(?:layerbtn|nav|at|done)"/.test(head) && /\{!concert && !draw && WRITES && marks && ready && canUndo && /.test(head),
      'in concert mode the top bar holds the lock and nothing else: Close, Bookmarks, More, the pieces, the layers and the page arrows are all out of it');
    // The marking bar: the layer the pen is on opens the layers' card (LayersCard), which writes on, shows and has this page's marks.
    check(/<button type="button" className="dir-part-reader-layerbtn" aria-expanded=\{sheet === 'layers'\} onClick=\{e => openSheet\('layers', e\.currentTarget\)\}/.test(reader)
      && /<LayersCard open=\{sheet === 'layers'\} own=\{ownHere\} at=\{pen === 'mine' \? ownId : pen\} owner="You" shared=\{sharedRows\} none=\{[^}\n]*\}\s*mayAdd=\{WRITES && onPart && !__ORG_STANDALONE__ \? \{[\s\S]{0,1700}?\} : undefined\}\s*onPick=\{writeOn\} onShared=\{k => \{ if \(onPart\) toggleLayer\(onPart, k\); \}\}>\{WRITES && onPart && marksOpts\}<\/LayersCard>/.test(reader)
      && /may: seat\?\.kind === k,/.test(reader),
      'the marking bar shows the layer the pen is on and a tap opens their card (a tap on a row writes on it, its eye shows or hides it, and this page is below; a shared layer takes the pen only from who may write on it)');
    // More: whether Save and Print carry the marks (never view only), your marks, what was sent, concert mode. Save and Print
    // themselves are on the top bar (#reader-file-top; Grant, 2026-12-19), never in More.
    const more = reader.slice(reader.indexOf("{!concert && sheet === 'file' && ("), reader.indexOf("{!concert && !draw && sheet === 'bookmarks'"));
    check(/\{!viewOnly && partHere && <Row word="Save and Print with marks" sw=\{!view\.bare\}/.test(more)
      && /<h3>Your marks<\/h3>/.test(more) && /word=\{news \? `Changes sent/.test(more) && /\{doc && <Row Icon=\{Lock\} word="Performance mode" onClick=\{enterConcert\} \/>\}/.test(more)
      && (more.match(/savePart/g) ?? []).length === 1 && /word="Export to PDF"/.test(more) && !/printOrShare/.test(more),
      'the "…" menu holds Performance mode, Export to PDF (Save with marks), your marks, what was sent and With marks; Print stays on the top bar');
    // Tap on the middle hides the bars (never marking, zoomed or in concert mode) and brings them back (zoomed too); a double tap still zooms; nothing is left running.
    check(/if \(!draw && !concert && \(!zoomed \|\| barsOff\) && e\.timeStamp - openedAt\.current > CLICK_AFTER_OPEN_MS\) \{ window\.clearTimeout\(barsTimer\.current\); barsTimer\.current = window\.setTimeout\(\(\) => flipBars\(!zoomed\), DOUBLE_TAP_MS\); \}/.test(reader)
      && /lastTap\.current = null;\s*window\.clearTimeout\(barsTimer\.current\);\s*zoomAt\(zoomed \? 1 : 2, p\);/.test(reader)
      && /const flipBars = \(hide = true\) => \{\s*setBarsOff\(off => hide && !off\);\s*setHint\(false\);\s*setSheet\(null\); setChanges\(null\); setSoundCard\(''\);\s*panel\.current\?\.focus\(\{ preventScroll: true \}\);\s*\};/.test(reader)
      && /window\.clearTimeout\(unlockTimer\.current\); window\.clearTimeout\(barsTimer\.current\);/.test(reader)
      && /data-bars=\{barsOff === undefined \|\| concert \|\| draw \? undefined : barsOff \? 'off' : 'on'\}/.test(reader) && /if \(e\.key === 'Tab' && barsOff && !concert && !draw\) \{ setBarsOff\(false\); return; \}/.test(reader)
      && /aria-label=\{barsOff \? 'Show the buttons' : 'Hide the buttons'\}/.test(reader)
      && /e\.timeStamp - lastUp\.current > CLICK_AFTER_UP_MS && e\.timeStamp - openedAt\.current > CLICK_AFTER_OPEN_MS\) flipBars\(\)/.test(reader) && /openedAt\.current = performance\.now\(\);/.test(reader)
      && /\.dir-part-reader\[data-bars="off"\] > :is\(\.dir-part-reader-head, \.dir-part-reader-foot, \.dir-part-reader-scrub, \.dir-part-reader-float, \.dir-part-reader-tip, \.dir-part-reader-hint\) \{ display: none !important; \}/.test(css),
      'a tap on the middle of the page hides or shows the top bar and the foot (not while marking or in concert mode; on a zoomed page it only brings them back), a double tap still zooms, Tab and a screen reader can bring them back, and no timer outlives the reader');
    check(/window\.clearTimeout\(barsTimer\.current\);\s*setBarsOff\(false\);\s*setDraw\(false\);/.test(reader), 'concert mode takes the bars back, so its lock is in plain sight');
    check(/const turn = \(by: 1 \| -1[^\n]*\n\s*window\.clearTimeout\(barsTimer\.current\);/.test(reader) && /const step = \(by: 1 \| -1\) => \{\s*window\.clearTimeout\(barsTimer\.current\);/.test(reader)
      && /gesture\.current = \{ kind: 'pinch'[^;]*\};[\s\S]{0,1600}?lastTap\.current = null;\s*window\.clearTimeout\(barsTimer\.current\);/.test(reader),
      'a turn or a pinch that follows a middle tap takes the pending hide back, so the bars never flip after it');
    // Review of the first PR: Escape ends marking before it
    // the page and status are read out even with the bars hidden; the page number's name starts with what it shows; the score can be put away while marking.
    check(/if \(e\.key === 'Escape' && draw && !concert && !\(changes \|\| toolBox \|\| sheet \|\| tray \|\| selNow\)\) \{ e\.stopPropagation\(\); toggleDraw\(\); panel\.current\?\.focus\(\{ preventScroll: true \}\); return; \}/.test(reader),
      'Escape while marking, with nothing open, ends marking rather than closing the part');
    const footAt = reader.indexOf('<div key="kit" ref={kitRef} className="dir-part-reader-kit">');
    check(footAt > 0 && /className="dir-sr" style=\{SR\} role="status">\{said\}/.test(reader.slice(0, footAt)) && /className="dir-sr" style=\{SR\} aria-live="polite">/.test(reader.slice(0, footAt))
      && reader.indexOf('\n    </div>\n  );', footAt) > footAt && !/dir-sr/.test(reader.slice(footAt, reader.indexOf('\n    </div>\n  );', footAt))),
      'what the reader says and the page it is on are read out from outside the foot and the marking tools, so hiding the bars does not silence them');
    check(/const pageSaid = `\$\{page - pFirst \+ 1\}\$\{lastOn > page \? `–\$\{lastOn - pFirst \+ 1\}` : ''\}\$\{halfOn \? '½' : ''\}`;/.test(reader) && /aria-label=\{`\$\{pageSaid\} \/ \$\{pCount\}\. Go to a page`\}/.test(reader),
      'the page number is named by what it shows ("3 / 12") first');
    check(/<span className="dir-part-reader-out">\s*\{\/\*[^\n]*\s*\{scoreOn && scoreDoor && <button type="button" className="dir-part-reader-scorebtn"[^\n]*\s*\{sendDoor\}\s*<button type="button" className="dir-part-reader-done"/.test(reader),
      'an open score can be put away while marking, and it sits with Send before Done on the marking bar');
  }
  // The title (#reader-title): this person's other parts of the piece, then the program. Never a part that is not theirs.
  check(/const partRows = parts\.length > 1 \? /.test(reader) && /const titled = setlistOn \|\| partRows\.length > 0;/.test(reader)
    && /parts=\{reading\.set\?\.rows\.filter\(isHere\)\.flatMap\(r => r\.mine\.map\(/.test(app) && /const mine = playing\(partsOn\(p, \[c\]\)\);[^}]*PIECE_MARK\[state\], mine \};/.test(app)
    && !/shelf/.test(app.slice(app.indexOf('<PartReader key='), app.indexOf('</Suspense>', app.indexOf('<PartReader key=')))),
    'the title lists a player\'s own parts of the piece (the ones My parts lists) and the concert\'s program; the office\'s own list is the office\'s alone');
  // A card's point and its growth come from the button that opened it (#reader-cards).
  check(/aimAt\(\{ currentTarget: el \}, '--rd-sheet-aim'\); toolsBtn\.current = el;/.test(reader) && /transform-origin: calc\(100% - var\(--rd-sheet-aim, 30px\) \+ var\(--at\)\) 0;/.test(css)
    && (reader.match(/&& <Sub>/g) ?? []).length === 4 && !/className="dir-part-reader-sub">(?!<div>)/.test(reader),
    'a panel opens from its own button, and a group in the menu unrolls from one box');
  // One strip of pages (#reader-scrubber): the old sheet of pages from the counter is gone.
  check(!existsSync(new URL('./PageStrip.tsx', import.meta.url)) && !reader.includes('PageStrip'),
    'the reader has one strip of pages, never a second one behind the page number');
  // One miniatures bar (#reader-newzik): the old page strip is gone; the scrubber is the only strip of pages, and the page number asks for a page.
  check(!/PageStrip/.test(reader) && /className="dir-part-reader-pageno" onClick=\{goTo\}/.test(reader),
    'Newzik has one miniatures bar: the scrubber; the page number asks for a page to go to');
  // A library's reader, opened from <body>, wears the shell's own light or dark: its box is a .dir-app that draws nothing.
  const libBox = readFileSync(new URL('./Library.tsx', import.meta.url), 'utf8');
  check(/<div className="dir-app" data-dir-theme=\{document\.querySelector\('#root \.dir-app'\)\?\.getAttribute\('data-dir-theme'\) === 'dark' \? 'dark' : undefined\}\s*style=\{\{ display: 'contents',/.test(libBox),
    'a library\'s reader follows the shell\'s light or dark, in a box that draws nothing');
  // Every control on the bar has an edge a person can see (3:1): the muted colour, as the page number's. A plain icon's ink is its edge.
  check(/\.dir-part-reader-acts > \.dir-tool-btn:not\(\.dir-part-reader-send, \.dir-part-reader-markbtn\) \{ background: transparent !important; border-color: var\(--rd-muted\) !important;/.test(css)
    && /:is\(\.dir-part-reader-pageno, \.dir-part-reader-flash\) \{[^}]*box-shadow: inset 0 0 0 2px var\(--rd-muted\);/.test(css), 'the bar\'s buttons and the page number have a visible edge');
}

// ── The crash screen (shared with the school): personnel builds get Home and
// a mailto, as ternaries on the existing children so the school folds to
// what it had ──
const crash = readFileSync(new URL('../../shared/AppError.tsx', import.meta.url), 'utf8');
check(/\{__ORG_PERSONNEL__ \? <a href=\{`mailto:\$\{ORG\.contactEmail\}`\}[^}]*\}[^]*?: ORG\.contactEmail\}/.test(crash), 'the office address is a mailto link (personnel builds)');
check(/__ORG_PERSONNEL__ \? \([^]*?href=\{`\$\{import\.meta\.env\.BASE_URL\}director`\}[^]*?Home[^]*?\) : \(/.test(crash), 'the crash screen offers Home, the player page (personnel builds)');
check(!/\{__ORG_PERSONNEL__ &&/.test(crash), 'no {__ORG_PERSONNEL__ && …} child (it would move the school build)');
check(/function crashDark\(\): boolean \{\s*if \(!onStaffShell\(\)\) return document\.documentElement\.getAttribute\('data-pub-theme'\) === 'dark';\s*const shell = document\.querySelector\('\.dir-app'\);\s*if \(shell\) return shell\.getAttribute\('data-dir-theme'\) === 'dark';/.test(crash)
  && /localStorage\.getItem\('dir\.theme'\)/.test(crash) && /const dark = crashDark\(\);/.test(crash)
  && /const DIR_THEME_KEY = 'dir\.theme';/.test(readFileSync(new URL('../DirectorApp.tsx', import.meta.url), 'utf8')),
  'on a staff page the crash screen takes the staff theme (data-dir-theme, else the stored dir.theme), never only the public one');

// An iPhone zooms the page when a text box under 16px is tapped.
check(/\.dir-member-main :is\(input, select, textarea, \.pick\) \{ font-size: max\(16px, var\(--m-16\)\); \}/.test(css), 'player page text boxes are never under 16px (no iPhone zoom), and a picker follows the text size');
// A name's box is a LineBox, a <textarea>: a rule for `input` leaves it as the browser draws it (#no-cut-words, Dec 31: 19px tall, 13px letters).
check(/\.dir-layers textarea \{[^}]*min-height: 44px;[^}]*font-size: max\(16px/.test(readFileSync(new URL('./layersCard.css', import.meta.url), 'utf8')), "a layer's name has a box of ours");
const signIn = readFileSync(new URL('../components/MemberSignIn.tsx', import.meta.url), 'utf8');
check(/const box: React\.CSSProperties = \{ fontSize: 'max\(16px, var\(--m-16\)\)' \}/.test(signIn)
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

// ── One type scale in the phone's own text size, one set of corners
// (Larger Text and the AISO-only screens' sizes, Dec 2026) ──
{
  const bare = css.replace(/\/\*[^]*?\*\//g, '');
  // The gate and the sizes are one sheet, shared by the page and the sign-in
  // screen before it (which sits outside .dir-member).
  const scale = readFileSync(new URL('./memberScale.css', import.meta.url), 'utf8').replace(/\/\*[^]*?\*\//g, '');
  check(/:root:has\(\.dir-member, \.dir-member-auth\) \{ font-size: 100%; \}/.test(scale), 'the player page and its sign-in read the browser\'s own text size (root 100%, not base.css\'s 16px)');
  check(/@supports \(font: -apple-system-body\) and \(-webkit-touch-callout: default\) \{\s*:root:has\(\.dir-member, \.dir-member-auth\) \{ font: -apple-system-body; \}\s*\.dir-member, \.dir-member-auth \{ --m-rem: calc\(1rem \* 16 \/ 17 \* var\(--m-zoom, 1\)\); \}/.test(scale),
    'an iPhone reads Dynamic Type, scaled so its default looks as before');
  check(/^import '\.\/memberScale\.css';$/m.test(app), 'MemberApp loads the scale');
  check(/^:root \{ --m-11: 11px; --m-13: 13px; --m-15: 15px; --m-16: 16px; --m-18: 18px; --m-22: 22px; --m-32: 32px; --m-box: 12px; \}$/m.test(css),
    'outside the player page (Repertoire, the office library) the reader has every size on the scale, in plain pixels (#reader-scale)');
  check(/^import '\.\.\/member\/memberScale\.css';$/m.test(signIn) && /<div className="dir-auth dir-member-auth">/.test(signIn),
    'the sign-in screen loads the scale and carries its class');
  check(!/fontSize: \d/.test(signIn), 'MemberSignIn.tsx: no fixed pixel font size inline (use a --m- size)');
  const sizes = [...(bare + scale).matchAll(/font-size: ([^;}]+)/g)].map(m => m[1].trim());
  const odd = sizes.filter(v => !/^var\(--m-(11|13|15|16|18|22|32)\)$/.test(v) && v !== 'max(16px, var(--m-16))'
    && !/^calc\(var\(--m-rem\) \* (12|30|60) \/ 16\)$/.test(v) && v !== '100%');
  check(odd.length === 0, `every font size on the player page is on the scale, in the page's unit (off it: ${odd.join(', ')})`);
  const corners = [...bare.matchAll(/border-radius: ([^;}]+)/g)].map(m => m[1].trim());
  const oddCorner = corners.filter(v => !['999px', 'var(--m-box)', 'var(--dir-radius)', '50%'].includes(v));
  check(oddCorner.join() === '16px',
    `the player page's corners are a box, a pill or a panel; only the concert-night book keeps 16px (got ${oddCorner.join(', ')})`);
  for (const f of ['member/MemberApp.tsx', 'member/InstallCoach.tsx', 'member/MemberRequests.tsx', 'member/PartReader.tsx', 'member/MemberAlerts.tsx']) {
    const src = readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
    check(!/fontSize: \d/.test(src), `${f}: no fixed pixel font size inline (use a --m- size)`);
  }
  for (const f of ['personnel/personnel.css', 'office/office.css']) {
    const sheet = readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
    const px = [...new Set([...sheet.matchAll(/font-size: *([0-9.]+)px/g)].map(m => m[1]))].filter(v => !['11', '13', '15', '18', '22'].includes(v));
    check(px.length === 0, `${f}: font sizes are 11, 13, 15, 18 or 22 (off it: ${px.join(', ')})`);
    const r = [...new Set([...sheet.matchAll(/border-radius: *([0-9.]+px)/g)].map(m => m[1]))].filter(v => !['12px', '999px'].includes(v));
    check(r.length === 0, `${f}: corners are 12px or a pill (off it: ${r.join(', ')})`);
  }
  // The orchestra's name, small, over the player's own once it is known.
  check(/\{name \? <div className="dir-header-sub dir-member-org"><span className="dir-member-org-full">\{ORG\.brandName\}<\/span><span className="dir-member-org-short">\{ORG\.orgShortName\}<\/span><\/div> : null\}\s*<h1 className="dir-header-title">/.test(app),
    'the header names the orchestra (ORG.brandName, from config) above the player');
  check(/@media \(max-width: 519px\) \{\s*\.dir-member \.dir-member-org-full \{ display: none; \}\s*\.dir-member \.dir-member-org-short \{ display: inline; \}/.test(bare)
    && /\.dir-member \.dir-member-org-short \{ display: none; \}/.test(bare),
    'a phone shows the short name (ORG.orgShortName), where the whole one would be cut off');
}

// The light door (PersonnelEntry.tsx): a player's device opens MemberApp
// without the staff app. Its isPlayer must be pickShell's member answer, in the
// same order, or a teacher who also plays would open the player page there and
// the staff app here.
{
  const entry = readFileSync(new URL('../PersonnelEntry.tsx', import.meta.url), 'utf8');
  const shellSrc = readFileSync(new URL('../DirectorApp.tsx', import.meta.url), 'utf8');
  const body = (src: string, head: RegExp) => { const i = src.search(head); return i < 0 ? '' : src.slice(i, src.indexOf('\n}', i)); };
  const steps = (s: string) => [...s.matchAll(/isStaffMember\(me\)|hasDirectorRole\(me, '(\w+)'\)|includes\('member'\)/g)].map(m => m[1] ?? m[0]);
  const pick = steps(body(shellSrc, /^function pickShell\(/m));
  const mine = steps(body(entry, /^function isPlayer\(/m));
  check(pick.length > 2 && pick.join() === mine.join(), `isPlayer asks what pickShell asks, in order (pickShell: ${pick.join(' ')}; isPlayer: ${mine.join(' ')})`);
  check(/useState\(\(\) => !hasMemberMark\(\) && !invited\)/.test(entry) && /if \(staff \|\| invited \|\| !auth\) return;\s*return onAuthStateChanged\(auth, u => \{ if \(!u\) setStaff\(true\); \}\);/.test(entry),
    'only a device holding a player\'s mark with someone signed in, or an invitation\'s own address, skips the staff app');
  const sheets = (src: string) => [...src.matchAll(/^import '\.\/(director|uiUpdates|dirShell|hub2Staff)\.css';/gm)].map(m => m[1]).join();
  check(sheets(entry) === 'director,uiUpdates,dirShell,hub2Staff' && sheets(shellSrc) === sheets(entry),
    'the light door carries the staff app\'s four sheets in its order, or an invited player\'s sign-in form is drawn bare');
  const main = readFileSync(new URL('../../main.tsx', import.meta.url), 'utf8');
  check(/__ORG_PERSONNEL__ \? lazy\(\(\) => import\('\.\/director\/PersonnelEntry'\)\) : null/.test(main)
    && /\{__ORG_PERSONNEL__ && PersonnelEntry \? <PersonnelEntry staffApp=\{DirectorApp\} \/> : <DirectorApp \/>\}/.test(main),
    'main.tsx loads the light door on personnel builds only, as a ternary on the existing child');
  check(/^import '\.\.\/hub2Staff\.css';/m.test(app), 'MemberApp carries the look\'s staff sheet itself, since it can load without the staff app');
}

// ── A contract lists its calls (#contract-calls): name, day with the year,
// labelled times, room. The player's card and printed copy read the same
// answer as the staff sheet (contractCalls), over a year of the calendar ──
{
  const dressR = ev('dr', '2027-01-02', { title: 'Dress rehearsal', callTime: '18:30', startTime: '19:00', location: 'Concert Hall' });
  check(callLine(dressR) === 'Dress rehearsal, Sat, Jan 2, 2027 · Call 6:30 PM · Starts 7:00 PM · Concert Hall', `a call's line (${callLine(dressR)})`);
  check(callLine({ ...fri, title: undefined }) === 'Rehearsal, Fri, Dec 11, 2026 · 7:00 PM – 9:30 PM · Rehearsal Hall', `no title: the type names it (${callLine({ ...fri, title: undefined })})`);
  check(callLine(satOff).endsWith('(cancelled)'), 'a cancelled call says so');
  check(/const \{ calls: covers, note: coversNote \} = pageContractCalls\(c, yearEvents, events, today, since\);/.test(app)
    && /<ContractPrintSheet contract=\{c\} calls=\{covers\} callsNote=\{coversNote\} \/>/.test(app)
    && /covers\.map\(e => <li key=\{e\.id\}>\{preview \|\| isCancelled\(e\) \? keepTimes\(callLine\(e\)\) : <Link to=\{`\/event\/\$\{e\.id\}`\}>\{keepTimes\(callLine\(e\)\)\}<\/Link>\}<\/li>\)/.test(app)
    && /`The \$\{covers\.length\} calls on this contract`, coversNote\]\.filter\(Boolean\)\.join\('\. '\)/.test(app),
    'the contract card and its printed copy list the calls it covers, and say when older ones are not listed');

  // A coming rehearsal whose concert's previous concert is in the past: the
  // year back would find that concert and the page would not. The list takes
  // the page's own answer for every call from today on, and the year back
  // only for calls before today.
  const today = '2026-12-11';
  const k1 = ev('k1', '2026-11-01', { type: 'Concert' });
  const r0 = ev('r0', '2026-11-20');
  const r1 = ev('r1', '2026-12-20');
  const r2 = ev('r2', '2027-03-15');
  const k2 = ev('k2', '2027-03-20', { type: 'Concert' });
  const year = [k1, r0, r1, r2, k2];
  const page = year.filter(e => e.date >= today);
  const k = { id: 'c', personnelId: 'p', status: 'Signed', eventIds: ['k2'] } as unknown as Contract;
  const { calls, note } = pageContractCalls(k, year, page, today, '2025-12-11');
  const pageIds = page.filter(e => calledIds([k], e, page).has('p')).map(e => e.id).join();
  check(calls.filter(e => e.date >= today).map(e => e.id).join() === pageIds && pageIds === 'r2,k2',
    `coming calls on the contract are the page's (${calls.map(e => e.id).join()} vs page ${pageIds})`);
  check(calls[0]?.id === 'r0' && calls.length === 3, `a past call comes from the year back (${calls.map(e => e.id).join()})`);
  check(note === '', 'a contract with no start date before the year back has no note');
  check(pageContractCalls({ ...k, startDate: '2025-06-01' }, year, page, today, '2025-12-11').note === 'Calls before Dec 11, 2025 are not listed.',
    'a contract that began before the year back says its older calls are not listed');
  check(pageContractCalls({ ...k, startDate: '2026-01-05' }, year, page, today, '2025-12-11').note === '', 'one that began inside it does not');
  check(/const events = useMemo\(\(\) => yearEvents\.filter\(e => e\.date >= today\), \[yearEvents, today\]\);/.test(app),
    'the calls, parts and requests still read the calendar from today only, the memberPart guard\'s window');
}

// ── Requests: sheet music and app issues; no time off (#app-issue; Grant, 2026-12-19) ──
{
  check(/const timeOffBit = \(e: CalendarEvent\) =>\s*view\?\.excused\?\.includes\(e\.id\) \? <span className="dir-contract-pill Signed">Excused<\/span> : null;/.test(app)
    && /<p className="dir-member-rehearsal-timeoff">\{timeOffBit\(rehearsal\)\}<\/p>/.test(app) && /<\/Link>\s*\{timeOffBit\(e\)\}/.test(app),
    'a call shows Excused from the roll, and nothing else about time off');
  check(!/Ask for time off|setAskFor|ask=\{/.test(app), 'no call asks for time off any more');
  const reqSrc = readFileSync(new URL('./MemberRequests.tsx', import.meta.url), 'utf8');
  check(/\(\['sick', 'part', 'appIssue', 'other'\] as const\)/.test(reqSrc) && /\{k === 'sick' \? 'I am sick' : k === 'part' \? 'Sheet music' : k === 'appIssue' \? 'Issues with the app' : 'Something else'\}/.test(reqSrc) && !/'Time off'|kind === 'timeOff'/.test(reqSrc.slice(0, reqSrc.indexOf('// A time-off request nobody answered'))),
    'the form offers I am sick, Sheet music, Issues with the app and Something else, never time off');
  // A sick notice always emails the office, so its form promises that and draws no box (#sick-notice).
  check(/\{sick \? <p [^>]*><strong>The office will be emailed that you are sick\.<\/strong>/.test(reqSrc) && /\.\.\.\(sick \? \{\} : \{ email \}\)/.test(reqSrc) && (reqSrc.match(/<EmailTick/g) ?? []).length === 1,
    'the sick choice says the office will be emailed, and has no box to tick');
  check(/getElementById\('m-req-kind'\)[^]{0,200}value = 'sick';\s*s\.dispatchEvent\(new Event\('change', \{ bubbles: true \}\)\);/.test(readFileSync(new URL('../office/MemberMessages.tsx', import.meta.url), 'utf8')) && /<Pick id="m-req-kind"/.test(reqSrc), 'Messages opens the sick choice in Requests');
  check(/toRequests=\{\(\) => goTo\('m-requests'\)\}/.test(app) && /onPointerDown=\{byHand\}/.test(app),
    'and goes there as the chip does, with its Send in sight; any press, a mouse click too, ends the re-aim of the jump before it');
  check(/useState<'' \| 'sick' \| 'part' \| 'appIssue' \| 'other'>\(''\)/.test(reqSrc) && /\{!kind \? null :/.test(reqSrc), 'no form is open until the player says what it is about');
  check(/Is this stopping you from doing something\? \(optional\)/.test(reqSrc) && /When did this happen\? \(optional\)/.test(reqSrc)
    && /type="datetime-local"/.test(reqSrc) && /Has this happened before\? \(optional\)/.test(reqSrc) && /Anything else\? \(optional\)/.test(reqSrc)
    && /What do you need\? \(required\)/.test(reqSrc), 'the app issue\'s extra questions are optional; Something else needs its box');
  check(/const nowHere = \(\) => \{ const c = orgClock\(ORG\.timezone\);/.test(reqSrc), 'when it happened starts at now, on the orchestra\'s clock');
  const office = readFileSync(new URL('../requests/MemberRequestsView.tsx', import.meta.url), 'utf8');
  check(/\.sort\(\(a, b\) => Number\(isBlocking\(b\)\) - Number\(isBlocking\(a\)\)/.test(office) && /\{isBlocking\(r\) \? 'Stopping them\\u00a0· ' : ''\}/.test(office),
    'an app issue that stops the player is first in the office\'s list, and marked');
  check(/Which page were you on\? \(required\)/.test(reqSrc) && /What were you doing, and what do you see on the page\? \(required\)/.test(reqSrc)
    && /const ready = !!chosen && \(sick \|\| !!note\.trim\(\)\);/.test(reqSrc), 'an app issue needs the page and the words');
  check(/type="file" accept=\{SHOT_TYPES\.join\(','\)\}/.test(reqSrc) && /A screenshot of the problem \(optional\)/.test(reqSrc), 'the screenshot is optional, pictures only');
}

// ── A request opens what it is about (#request-rows; Grant, 2026-12-19:
// tapping a request did nothing) ──
{
  const calls: Pick<CalendarEvent, 'id' | 'status'>[] = [{ id: 'c1', status: 'Scheduled' }, { id: 'c2', status: 'Cancelled' }];
  const rows = [
    { piece: { id: 'p1', title: 'Candide' }, parts: [{ path: 'a' }] },
    { piece: { id: 'p2', title: 'Symphony 5' }, parts: [{ path: 'b' }, { path: 'c' }] },
    { piece: { id: 'p3', title: 'Adagio' }, parts: [] },
    { piece: { id: 'p4', title: 'Adagio' }, parts: [{ path: 'd' }] },
  ];
  const off = (eventId?: string) => ({ kind: 'timeOff', eventId, label: 'Rehearsal' });
  const part = (pieceId: string | undefined, label: string) => ({ kind: 'part', pieceId, label });
  check(JSON.stringify(requestOpens(off('c1'), calls, rows)) === '{"to":"call","eventId":"c1"}', 'time off on a coming call opens that call\'s page');
  check(requestOpens(off('c2'), calls, rows) === null && requestOpens(off('gone'), calls, rows) === null && requestOpens(off(), calls, rows) === null,
    'time off on a cancelled call, a call no longer coming, or no call stays plain');
  check(requestOpens({ kind: 'sick', eventId: 'c1', label: 'x' }, calls, rows)?.to === 'call', 'a sick notice opens its call too');
  check(requestOpens(off('c1'), calls, rows, true) === null, 'the staff Player view never leaves the staff screen for a call\'s page');
  check(JSON.stringify(requestOpens(part('p1', 'Candide'), calls, rows)) === '{"to":"part","pieceId":"p1"}'
    && JSON.stringify(requestOpens(part('p1', 'Candide'), calls, rows, true)) === '{"to":"part","pieceId":"p1"}',
    'a part request on a piece with one part opens that part, in the Player view too');
  check(requestOpens(part('p2', 'x'), calls, rows)?.to === 'piece' && requestOpens(part('p3', 'Adagio'), calls, rows)?.to === 'piece',
    'several parts, or none: the piece\'s row in My parts');
  check(requestOpens(part('gone', 'Candide'), calls, rows) === null, 'a piece no longer on the player\'s calls stays plain, its title notwithstanding');
  check(requestOpens(part(undefined, 'Candide'), calls, rows)?.to === 'part' && requestOpens(part(undefined, 'Adagio'), calls, rows) === null
    && requestOpens(part(undefined, 'Nothing'), calls, rows) === null, 'with no piece id, the title matches only when one piece has it');
  check(pieceRowId('p1') === 'm-piece-p1', 'a piece\'s row in My parts has its own address');
  const reqSrc = readFileSync(new URL('./MemberRequests.tsx', import.meta.url), 'utf8');
  check(/const to = requestOpens\(r, calls, rows, preview\);/.test(reqSrc)
    && /to\.to === 'call' \? <Link className="dir-member-req-title dir-member-req-open" to=\{`\/event\/\$\{to\.eventId\}`\}>/.test(reqSrc)
    && /<button type="button" className="dir-member-req-title dir-member-req-open" disabled=\{busy\} onClick=\{e => onOpen\(to, e\.currentTarget\)\}>/.test(reqSrc)
    && /<ChevronRight size=\{18\} aria-hidden className="dir-member-req-go" \/>/.test(reqSrc),
    'each request row asks requestOpens, and its title is a link to the call or a button to the part, with a chevron, the pill beside it');
  // Withdraw is the row's own button, below the title, never inside it.
  const head = reqSrc.slice(reqSrc.indexOf('<div className="dir-member-req-head">'), reqSrc.indexOf('{r.note && '));
  check(head.length > 0 && !head.includes('takeBack') && /\{r\.status === 'pending' && !preview && \(\s*<button className="dir-tool-btn"[^>]*onClick=\{\(\) => void takeBack\(r\)\}>Withdraw<\/button>/.test(reqSrc),
    'no button inside a button: Withdraw stays below the title line');
  check(/rows=\{myParts\} onOpen=\{openRequest\} opening=\{opening\} openingWord=\{openingLabel\(progress\)\} partError=\{errorLine\('requests'\)\}/.test(app)
    && /<li key=\{piece\.id\} id=\{id\} className="dir-member-piece">/.test(app)
    && /if \(to\.to === 'part' && row\?\.parts\.length === 1\) \{ void openPart\(row\.parts\[0\], row\.piece\.title, 'requests', el\); return; \}/.test(app)
    && /showRow\(pieceRowId\(to\.pieceId\)\);/.test(app),
    'the page opens the one part as My parts does, or scrolls to the piece\'s row, and says why a part did not open under Requests');
  const css = readFileSync(new URL('./member.css', import.meta.url), 'utf8');
  check(/\.dir-member-req-open \{[^}]*min-height: 44px;/.test(css) && /\.dir-member-req-open > span:first-child \{ text-decoration: underline;/.test(css),
    'the title looks tappable (underlined, a chevron) and is 44px tall');

  check(requestRowId('r1') === 'm-req-r1' && /<div key=\{r\.id\} id=\{requestRowId\(r\.id\)\} className="dir-member-req-row"/.test(reqSrc),
    'each request row has its own address');
  check(/\.dir-member-req-row:focus, \.dir-member-row\[id\^="m-piece-"\]:focus, \.dir-member-row\[id\^="m-ann-"\]:focus \{ outline: 2px solid/.test(css), 'the row a part request lands on is outlined');
}

// ── The office's posts (#office-posts): for everyone or the player's own
// orchestra, as the public site shows them; two, then the rest ──
{
  const ids = playerEnsembleIds({ ensembleIds: ['orch'] }, [{ status: 'Signed', ensembleIds: ['pops'] }, { status: 'Void', ensembleIds: ['gone'] }], [{ ensembleIds: ['orch', 'chamber'] }]);
  check(ids.join() === 'orch,pops,chamber', `the player's orchestras: roster row, live contracts, calls (${ids.join()})`);
  check(/visibleAnnouncements\(announcements, today, playerEnsembleIds\(person, contracts, calls\), tick\)/.test(app)
    && /\(allPosts \? posts : posts\.slice\(0, 2\)\)\.map/.test(app) && /`Show \$\{posts\.length - 2\} more`/.test(app),
    'the page shows the visible posts for those orchestras, two first');
  check(/homeAnnouncementOrder\(visibleAnnouncements\(announcements, today, playerEnsembleIds\(person, contracts, calls\), tick\)\)/.test(app),
    'in Home\'s order: urgent first, then pinned, so the two shown are the two that matter most');
  check(/className=\{a\.priority === 'urgent' \? 'dir-member-row dir-member-post-urgent' : 'dir-member-row'\}/.test(app)
    && /\.dir-member-row\.dir-member-post-urgent \{[^}]*border-left: 4px solid var\(--member-warn\);[^}]*background: color-mix\(in srgb, var\(--member-warn\) 12%, transparent\);/.test(css)
    && /<PostMark priority=\{a\.priority\} \/>/.test(app) && /<PostText text=\{a\.body\} className="dir-member-post-body" \/>/.test(app),
    'an urgent post looks urgent (the warning stripe and tint, and its Urgent mark); Important keeps its mark');
  // One announcement for every role (#phone-office): the player page, the office's Today and its Announcements.
  const post = readFileSync(new URL('../../shared/PostText.tsx', import.meta.url), 'utf8');
  check(/dir-today-tag cancelled">Urgent</.test(post) && /dir-today-tag changed">Important</.test(post) && /<ClampedText className=\{className\}><NotesText/.test(post)
    && ['../today/TodayView.tsx', '../announcements/AnnouncementManager.tsx'].every(f => {
      const s = readFileSync(new URL(f, import.meta.url), 'utf8');
      return /<PostMark priority=\{a\.priority\} \/>/.test(s) && /<PostText text=\{a\.body\} className="dir-announce-body" \/>/.test(s);
    }), 'a post has one mark and one body, wherever it is listed');
  // The Player view's reader opens from <body> (#phone-office): in the view's scrolling box an iPhone crops it.
  check(/const overPage = \(reader: ReactNode\) => preview\s*\? createPortal\([\s\S]{0,240}?, document\.body\)\s*: reader;/.test(app)
    && /\{reading && overPage\(\s*<Suspense fallback=\{null\}>\s*<PartReader key=/.test(app)
    && /body:has\(> div > \.dir-part-reader:not\(\.dir-home-tools\)\) > :not\(:has\(> \.dir-part-reader\)\) \{ display: none; \}/.test(css),
    'the Player view\'s reader is drawn from the page body, whole on an iPhone, and prints alone from there');
  // Nothing that opens from the reader's foot is under the page arrows (Grant's screenshot, 2026-12-30).
  check(/\.dir-part-reader-arrow \{ position: absolute; top: 50%; z-index: 1;/.test(css) && /\.dir-part-reader-tray \{[^}]*z-index: [1-9]/.test(css)
    && /\.dir-part-reader-sheet \{ position: absolute; z-index: 2;/.test(css), 'the page arrows are under the stamps, the docked tools and every sheet');
  // With bigger words the tour's words scroll and its close button stays on screen.
  check(/\.dir-member-tour-dock > p \{ max-height: 30vh; overflow-y: auto; \}/.test(readFileSync(new URL('./playerHelp.css', import.meta.url), 'utf8')),
    'Show me around keeps its close button on screen at the largest words');
  // The post a phone alert was about (#announce-push): its own address, opened even from under "Show N more".
  check(/<div key=\{a\.id\} id=\{`m-ann-\$\{a\.id\}`\}/.test(app) && playerHashTarget('#m-ann-Ab_1-x') === 'm-ann-Ab_1-x'
    && /if \(posts\.some\(a => `m-ann-\$\{a\.id\}` === id\)\) setAllPosts\(true\);\s*return false;/.test(app) && /\/\^m-\(piece\|ann\)-\/\.test\(id\)\) showRow\(id\)/.test(app),
    'a tapped alert lands on its post');
  check(forSections({}) === '' && forSections({ sections: ['Violin I'] }) === 'For Violin I' && forSections({ sections: ['A', 'B', 'C'] }) === 'For A, B and C'
    && forSections({ sections: 'Violin I' as unknown as string[] }) === 'For Violin I' && forSections({ sections: ['Viola', ''] }) === 'For Viola'
    && /\{forSections\(a\) && <span style=\{quietChip\}>/.test(app), 'a post for some sections says which, and is still shown to everyone');
  check(/<li>If you sync the calendar to your own: a private link made for you/.test(readFileSync(new URL('../../public/PlayerPrivacy.tsx', import.meta.url), 'utf8')), 'the privacy page names the calendar link (#member-calendar)');
  const alerts = readFileSync(new URL('./MemberAlerts.tsx', import.meta.url), 'utf8'), privacy = readFileSync(new URL('../../public/PlayerPrivacy.tsx', import.meta.url), 'utf8');
  check(/You get an alert here when the office posts an announcement for you/.test(alerts) && /so a new announcement, or a same-day change/.test(privacy), 'the alerts card and the privacy page say announcements alert too');
  const todo = readFileSync(new URL('./PlayerTodo.tsx', import.meta.url), 'utf8');
  check(!/urgent/.test(todo.slice(todo.indexOf('export function PlayerTodo'))) && !/m-news/.test(todo),
    'To do lists no post: an urgent post leads the page under Announcements, never a second copy');
  const rules = readFileSync(new URL('../../../firestore.rules', import.meta.url), 'utf8');
  check(/match \/announcements\/\{doc\}\s*\{ allow read; allow write: if isStaff\(\); \}/.test(rules), 'posts are read as anyone reads them: no rule widened');
}

// ── Announcements lead every first screen, both orgs (#announcements-first;
// Grant, 2026-12-19: "announcements should show up at the very top of the
// page for every single person in the organization"). On staff Today, the
// public Home and a student's own page, nothing but the page's title comes
// before them, and each is headed "Announcements" ──
{
  const src = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');
  /** What sits between the end of the page's title block and the announcements: nothing but comments. */
  const between = (file: string, heroEnd: string, ann: string) => {
    const a = file.indexOf(heroEnd), b = file.indexOf(ann);
    return a < 0 || b < 0 || b < a ? null : file.slice(a + heroEnd.length, b).replace(/\{\/\*[\s\S]*?\*\/\}/g, '').trim();
  };
  const today = src('../today/TodayView.tsx');
  check(/return \(\s*<div className="dir-tab-page">\s*<div className="dir-today-hero">/.test(today)
    && between(today, "{musicHolidayOn(new Date(), 'en')}</div>\n        )}\n      </div>", '{homeAnnouncements.length > 0 && (') === ''
    && /\{homeAnnouncements\.length > 0 && \(\s*<div className="dir-page-body dir-today-announce">\s*<div className="dir-section-head">\s*<span><Megaphone size=\{14\} \/> Announcements<\/span>/.test(today),
    'staff Today: the date and title, then Announcements, before anything else');
  check(/<PostMark priority=\{a\.priority\} \/>/.test(today)
    && /homeAnnouncementOrder\(visibleAnnouncements\(announcements, today, 'all', now\)\)/.test(today),
    'staff Today: urgent first, and an urgent or important post says so');
  const home = src('../../public/PublicHome.tsx');
  check(between(home, "{t('home.todayAt')}</h1>\n      </div>", '<PubAnnouncements items={homeAnnouncements}') === ''
    && home.indexOf('<PubAnnouncements ') < home.indexOf('<WelcomeHubBanner />'),
    'public Home: the date and title, then Announcements, before anything else');
  const sched = src('../../public/PublicSchedule.tsx');
  check(between(sched, '{ensembleDisplayName(e)}</Link>\n            ))}\n          </div>\n        )}\n      </div>', '<PubAnnouncements items={myAnnouncements}') === ''
    && sched.indexOf('<PubAnnouncements ') < sched.indexOf('<CheckinStrip ') && sched.indexOf('<CheckinStrip ') < sched.indexOf('<SignupAlert ')
    && /homeAnnouncementOrder\(visibleAnnouncements\(announcements, today, student\.ensembleIds \?\? \[\], now\)\)/.test(sched),
    'a student\'s page: their name, then Announcements (urgent first), then the check-in strip and forms owed');
  const list = src('../../public/components/PubAnnouncements.tsx');
  check(/title = 'Announcements'/.test(list) && /\{title === 'Announcements' \? t\('nav\.announcements'\) : title\}/.test(list)
    && /if \(items\.length === 0\) return null;/.test(list),
    'the public list is headed "Announcements" and draws nothing when there are none');
}

// ── A rehearsal carries a call time and dress on personnel orgs
// (#rehearsal-call), as a ternary on the concert's block so the school's
// form is unchanged ──
{
  const form = readFileSync(new URL('../schedule/EventForm.tsx', import.meta.url), 'utf8');
  const block = form.slice(form.indexOf("{__ORG_PERSONNEL__ && form.type === 'Rehearsal' ? ("), form.indexOf(") : form.type === 'Concert' && ("));
  check(block.length > 0 && /set\('callTime', e\.target\.value\)/.test(block) && /set\('dress', e\.target\.value\)/.test(block),
    'a rehearsal\'s form has Call time and Dress, as a ternary on the concert block');
  check(/\(rehearsal\.location \|\| rehearsal\.venueAddress\?\.trim\(\) \|\| rehearsal\.dress\)/.test(app) && /\{callTimes\(rehearsal\)\.split/.test(app),
    'the Next rehearsal shows its call time and dress');
}

// ── Search finds what a player types the night before (#player-search):
// on a personnel org an event's notes, dress, address and call time, and an
// announcement's body; an announcement hit lands on that post. Each a ternary
// on an existing expression, so the school's search is unchanged ──
{
  const so = readFileSync(new URL('../../public/components/SearchOverlay.tsx', import.meta.url), 'utf8');
  check(/rankMatches\(events, q, e => \(__ORG_PERSONNEL__\s*\? \[e\.title, e\.type, e\.location, e\.notes, e\.dress, e\.venueAddress, e\.callTime && `Call \$\{formatTimeRange\(e\.callTime\)\}`\]\s*: \[e\.title, e\.type, e\.location\]\)/.test(so),
    'events: notes, dress, address and call time on a personnel org; title, type and place on the school');
  check(/rankMatches\(publishedAnnouncements, q, a => \(__ORG_PERSONNEL__ \? \[a\.title, a\.body\] : \[a\.title\]\)\)/.test(so),
    'announcements: the body too on a personnel org');
  check(/to: __ORG_PERSONNEL__ \? `\/announcements#ann-\$\{a\.id\}` : '\/announcements',/.test(so)
    && /navigate\(item\.to\);\s*if \(__ORG_PERSONNEL__\) revealAnchor\(item\.to\);\s*onClose\(\);/.test(so),
    'an announcement hit goes to its own post, and the page is scrolled to it once drawn');
  const list = readFileSync(new URL('../../public/components/PubAnnouncements.tsx', import.meta.url), 'utf8');
  check(/<div key=\{a\.id\} \{\.\.\.\(__ORG_PERSONNEL__ \? \{ id: `ann-\$\{a\.id\}` \} : \{\}\)\} className=/.test(list),
    'each post carries the id the search lands on, on a personnel org only');
}

// ── The menu waits for memberHome, never for a listener; the Next rehearsal
// links to its own page in the app; the staff Player view's bar leaves
// the tab order under the reader ──
{
  const sheet = readFileSync(new URL('./member.css', import.meta.url), 'utf8');
  check(/const menuReady = !!view \|\| !!error;/.test(app)
    && /if \(!url \|\| !user\) \{ if \(!gone\) setError\('Your details did not load\. Try again in a moment\.'\); return; \}/.test(app)
    && !/if \(!url \|\| !user\) return;/.test(app)
    && /<nav ref=\{stripHeight\} className="dir-member-nav no-print" aria-label="On this page" aria-busy=\{!menuReady\}>/.test(app)
    && /\.dir-member-nav\[aria-busy="true"\] > \* \{ visibility: hidden; \}/.test(sheet)
    && !/from the first render,\s*\/\/ so the strip does not jump/.test(app),
    'the menu strip keeps its height with its entries hidden until memberHome answers or fails, and memberHome with nowhere to ask fails rather than waits');
  // A chip lands on its section on its first tap (Grant, 2026-12-19, in Player
  // view on an iPhone): the jump aims again while the page grows above the
  // section, until a hand scrolls; and in Player view the page fills the box
  // under the view's bar, so a jump scrolls the page and never that box.
  check(/aim\(target, \(\) => \{ if \(pinned\.current\) go\(\); \}, go\);/.test(app)
    && /const rest = \(\) => place\.closest\('section'\)\?\.getAnimations\(\)\.forEach\(a => a\.cancel\(\)\);\s*rest\(\);\s*go\(\);/.test(app)
    && /const watch = new ResizeObserver\(\(\) => \{ rest\(\); again\(\); \}\);/.test(app)
    && /aim\(at, \(\) => at\.scrollIntoView\(/.test(app)
    && /watch\.observe\(main\);/.test(app)
    && /const byHand = \(\) => \{ pinned\.current = false; [^}]*aiming\.current\?\.\(\); \};/.test(app)
    && /style=\{preview \? \{ display: 'flex', height: '100%' \} : \{ display: 'flex' \}\}/.test(app),
    'a menu chip lands on its section on the first tap, and in Player view the jump never scrolls the box under the view\'s bar');
  check(/leftAt = top === undefined \? undefined : \{ id, top \};/.test(app) && app.includes('if (!preview) noteLeftAt(id, at);')
    && /if \(settled && place\) aim\(place, /.test(app)
    && !/leftAt[^;]*(localStorage|sessionStorage)/.test(app),
    'Back from an event\'s page lands on the section the player left, kept in memory only');
  const details = app.indexOf('{!preview && <p className="dir-member-more"><Link to={`/event/${rehearsal.id}`}>Details</Link> <ShareButton url={shareUrl(`/event/${rehearsal.id}`)} title={rehearsal.title || \'Rehearsal\'} /></p>}');
  check(/import \{ Link(, [A-Za-z]+)* \} from 'react-router';/.test(app)
    && details > app.indexOf('<p className="dir-member-rehearsal-title">')
    && details < app.indexOf('aria-label="After that"')
    // No calendar download on the player page: a blob download is what a
    // Home Screen app on iPhone cannot hand back (#parts-reader).
    && !/AddToCalendar/.test(app) && !/pub-atc/.test(sheet),
    'the Next rehearsal links to its own page through the router, and the player page offers no calendar download');
  // The calendar syncs instead (#member-calendar): one button, opening on the
  // player's own calls, and never in Player view, where the link would be the
  // staff member's.
  const syncs = app.split('<CalendarSync').length - 1;
  check(syncs === 2 && (app.match(/\{!preview && (after\.length === 0 && )?<p className="dir-member-more"><CalendarSync first="calls"/g) ?? []).length === syncs,
    'the player page syncs a calendar, on the player\'s own calls first, and never in Player view');
  const musician = readFileSync(new URL('./MusicianView.tsx', import.meta.url), 'utf8');
  check(/<div className="no-print dir-musician-bar" /.test(musician) && /:root:has\(\.dir-part-reader:not\(\.dir-home-tools\)\) \.dir-musician-bar \{ visibility: hidden; \}/.test(sheet),
    'the Player view\'s bar leaves the tab order while a part is open');
}

// ── The members' pages on a personnel build: one orchestra's words, no
// school gesture jokes, one Sync to my calendar on an event page. Each is a
// ternary on an existing child or expression, so the school's build is
// unchanged ──
{
  const pub = (f: string) => readFileSync(new URL(`../../public/${f}`, import.meta.url), 'utf8');
  const look = readFileSync(new URL('../../shared/personnelLook.css', import.meta.url), 'utf8');
  check(/\{__ORG_PERSONNEL__ \? null : !cancelled && \(\s*<>\s*<div className="pub-event-actionbar-spacer/.test(pub('PublicEvent.tsx'))
    && !/pub-event-actionbar/.test(look),
    'a personnel event page has no floating bar: the day sheet holds the one Sync to my calendar and the labelled call time');
  // Nothing on a personnel build hands over one event or a file: a copy never
  // hears of a change (Grant, 2026-12-31, #member-calendar).
  for (const f of ['PublicEvent.tsx', 'PublicSignup.tsx', 'components/PubEventCard.tsx']) {
    const src = pub(f);
    const doors = src.split('<AddToCalendarButton').length - 1;
    const shut = (src.match(/\{__ORG_PERSONNEL__ \? null : s\.(event|def) && \(?\s*<AddToCalendarButton/g) ?? []).length
      + (src.match(/\(__ORG_PERSONNEL__ \? <CalendarSync className="pub-subscribe-btn" \/> : <AddToCalendarButton/g) ?? []).length
      + (/\{__ORG_PERSONNEL__ \? null : !cancelled && \(\s*<>\s*<div className="pub-event-actionbar-spacer/.test(src) ? 1 : 0)
      + (/const showAddToCal = __ORG_PERSONNEL__ \? false : /.test(src) && src.includes('{showAddToCal && <AddToCalendarButton') ? 1 : 0);
    check(doors > 0 && doors === shut, `${f}: no "Add to my calendar" on a personnel build (${shut} of ${doors} doors shut)`);
  }
  const cal = pub('PublicCalendar.tsx');
  check(/\{__ORG_PERSONNEL__ \? <CalendarSync className="pub-subscribe-btn" \/> : \(\s*<FilterMenu/.test(cal) && /\{__ORG_PERSONNEL__ \? null : \(\s*<div className="pub-subscribe-section">\s*<SubscribeButton/.test(cal),
    'the Calendar page offers Sync to my calendar on a personnel build');
  const sync = readFileSync(new URL('./CalendarSyncSheet.tsx', import.meta.url), 'utf8');
  check(!/new Blob|\bdownload\b|localStorage|console\./.test(sync) && /'Authorization'|Authorization: `Bearer/.test(sync),
    'the sync sheet downloads nothing, keeps nothing on the device and logs nothing');
  check(/\{__ORG_PERSONNEL__ && orderedEnsembles\.length === 1 \? 'Our ensemble' : t\('home\.ourEnsembles'\)\}/.test(pub('PublicHome.tsx')),
    'Home says "Our ensemble" to an orchestra with one');
  const ann = pub('PublicAnnouncements.tsx');
  // A gated spread, not allLabel={... : undefined}: the school build would
  // carry allLabel:void 0 and stop being byte-identical.
  check(/<PubEnsembleSelect ensembles=\{orderedEns\} value=\{filter\} onChange=\{setFilter\} [^>]*\{\.\.\.\(__ORG_PERSONNEL__ \? \{ allLabel: 'All posts' \} : \{\}\)\} \/>/.test(ann)
    && (ann.match(/<PubEnsembleSelect /g) ?? []).length === 1
    && /onClick=\{__ORG_PERSONNEL__ \? undefined : onMegaTap\}/.test(ann),
    'the announcements filter starts with "All posts" on a personnel build, and its title has no tap joke');
  check(/const mono = __ORG_PERSONNEL__ \? '' : ensembleMonogram\(ensemble\?\.name\);/.test(pub('components/EventChip.tsx')),
    'a personnel build\'s event chip carries no ensemble monogram');
  check(!readFileSync(new URL('../ensembles/EnsemblesView.tsx', import.meta.url), 'utf8').includes('dir-sc-intro'),
    'Ensembles on a personnel build has one intro (the page\'s own description), not two');
  check(/:is\([^)]*\.pub-ev-ens-link\) \{\s*min-height: 44px;\s*\}\s*\.pub-ev-ens-link \{ display: inline-flex; align-items: center; \}/.test(look)
    && look.indexOf('.pub-ev-ens-link') > look.indexOf('@media screen and (pointer: coarse)'),
    'an event card\'s ensemble link is 44px tall on a touch screen');
  const whimsy = readFileSync(new URL('../../shared/whimsy.ts', import.meta.url), 'utf8');
  const gags = ['tempoLine', 'emptyDayHoldLine', 'ensembleMoodLine', 'daCapoTodayLine', 'fermataHoldLine', 'codaFoundLine', 'alreadyFfLine']
    .filter(n => !new RegExp(`export function ${n}\\([^)]*\\): string \\{\\n  if \\(__ORG_PERSONNEL__\\) return '';`).test(whimsy));
  check(gags.length === 0, `the hidden gesture jokes return nothing on a personnel build (still joking: ${gags.join(', ')})`);
}

// Scores to study (#study-scores; Grant, 2026-12-19): every called player may read the score, never keep, print or hand it over.
{
  const fn = (name: string) => { const at = app.indexOf(`async function ${name}(`); return at < 0 ? '' : app.slice(at, app.indexOf('\n  }\n', at)); };
  const score = fn('openScore');
  check(!!score && !/putPart|getPart|rememberOpen/.test(score) && /viewOnly: true/.test(score),
    'a study score is asked of the Hub at each open, never kept on the device or noted for a resume, and opens view only');
  // The score beside the part (#one-destination): inside the reader, never a view of its own, fetched each time, never kept.
  const door = app.slice(app.indexOf('const scoreFor = (path: string)'), app.indexOf('\n  };\n', app.indexOf('const scoreFor = (path: string)')));
  check(!!door && /download\(s\.score\.path/.test(door) && !/putPart|getPart|rememberOpen/.test(door) && /blockedParts\.has\(s\.score\.path\)/.test(door),
    'the score beside a part is asked of the Hub each time it shows, never kept or noted for a resume, and never shown when its rights block it');
  check(!/openSideBySide|setStudying|<StudyView/.test(app) && /viewOnly: true \} : \{ scoreFor[,}]/.test(app),
    'no separate side-by-side view: every reader of a part (not a score) gets the Score button, whichever door opened it');
  check(/return pieceParts\(view, p, on\)\.filter\(x => !x\.study\)/.test(app) && /\(READS \? pieceParts\(view, p, on\)\.filter\(x => x\.study\)/.test(app),
    'study scores never join My parts (so no part book, no offline download, no setlist, no Library), and show only where the in-app reader is');
  check(/if \(!uid \|\| reading\.viewOnly\) return;\s*rememberOpen\(/.test(app), 'a view-only reading is never reopened at launch');
  check(/const \[saves\] = useState\(\(\) => !viewOnly && canSave\(\)\);/.test(reader) && /\{!concert && !draw && <button className="dir-part-reader-icon" ref=\{changesBtn\} aria-expanded=\{sheet === 'file'\}/.test(reader)
    && /\{!concert && sheet === 'file' && \(/.test(reader) && /\{!viewOnly && onPart && <>\s*<Row Icon=\{Share\}/.test(reader) && /if \(!viewOnly\) void hand\(printOrShare\)/.test(reader)
    && /\{!concert && !draw && !viewOnly && <button[^\n]*void hand\(printOrShare\)/.test(reader) && (reader.match(/void hand\(printOrShare\)/g) ?? []).length === 2
    // The Save button, Export, the screen of a part that will not open, and "Save all my parts" with the note's own button
    // (#save-all): each asks `saves` or `viewOnly` first.
    && (reader.match(/void hand\(savePart\)/g) ?? []).length === 5 && /if \(!saveAll \|\| !saves \|\| !posted\) return;/.test(reader) && /\}, \[saveAll, saves, posted\]\);/.test(reader) && /\{saves && \(inkNote\.endsWith\(TAP_AGAIN\) \|\| inkNote === MARKS_LATE\) && /.test(reader)
    && /data-view-only=\{viewOnly \|\| undefined\}\s+onContextMenu=\{viewOnly \? e => \{ if \(!\(e\.target as Element\)\.closest\('input, textarea'\)\) e\.preventDefault\(\); \} : undefined\}/.test(reader),
    'the reader in view only: no Save, no File group (Print, Share), Cmd/Ctrl+P does nothing, no right-click menu');
  check(/@media print \{[^}]*\}[^@]*\.dir-part-reader\[data-view-only\] \{ display: none; \}/.test(css) && /\.dir-part-reader\[data-view-only\] canvas \{ -webkit-touch-callout: none;/.test(css),
    'the browser\'s own Print prints a blank page for a view-only score, and a long press offers no Save Image');
  const study = readFileSync(new URL('./StudyView.tsx', import.meta.url), 'utf8');
  check(/<section className="dir-study-pane" aria-label=\{name\} onContextMenu=\{e => e\.preventDefault\(\)\}>/.test(study)
    && !/partHandOver|savePart|printOrShare|putPart|createObjectURL|window\.print|export default/.test(study),
    'the score pane is view only too, holds no way to save, print, share or keep a file, and is no view of its own');
  check(/@media print \{[^}]*\}[^@]*\.dir-part-reader-duo\[data-on\] \{ display: contents; \}\s*\.dir-study-pane \{ display: none; \}/.test(css)
    && /\.dir-part-reader-duo \{ display: contents; \}/.test(css),
    'Print from a part never puts the score beside it on paper, and the stage keeps its layout while no score shows');
  check(/<div ref=\{duoRef\} className="dir-part-reader-duo" data-on=\{\(scorePath && !concert\) \|\| undefined\}\s/.test(reader) && /const scoreDoor = !viewOnly && partHere \? scoreFor\?\.\(partHere\) : undefined;/.test(reader),
    'the reader always holds the stage in one box (no remount when the score comes and goes), and offers the score of the part on the page');
}

// Multiple doors, one destination (#one-destination; Grant, 2026-12-19): every way into a part opens the one reader with
// the same tools (marks; a principal's Section layer by one test, sectionLayer; the score beside it), the staff Player
// view included, where the marks are the office member's own. And the Player view always has a way back to the Office.
{
  const view = readFileSync(new URL('./MusicianView.tsx', import.meta.url), 'utf8');
  check(/<button className="dir-tool-btn dir-musician-exit" style=\{\{ marginLeft: 'auto' \}\} onClick=\{onExit\}>Back to the Office<\/button>/.test(view)
    && !/\{!view && <button[^>]*>Back to the Office/.test(view),
    'the Player view bar always shows Back to the Office, not only when there is no page to show');
  check(/\.dir-musician-bar > \.dir-tool-btn\.dir-musician-exit \{[^}]*background: #fff; color: #0f172a;/.test(readFileSync(new URL('./member.css', import.meta.url), 'utf8')),
    'Back to the Office sets its ground and its words together: the bar is dark in both themes, and --dir-surface is not');
  check(/const marksOwner = !READS \? '' : preview \? staff\?\.owner \?\? '' : personnelId;/.test(app)
    && /owner: staffOwnerId\(user\.uid\)/.test(view) && /staff=\{staff\}/.test(view),
    'in the Player view a part opens with the office member\'s own marks (staff:<uid>), never the player\'s');
  check((app.match(/viewOnly: true/g) ?? []).length === 2 && /async function openScore\([^]*?viewOnly: true/.test(app),
    'only a score opens view only: every door to a part opens it markable');
  const opens = [...app.matchAll(/void (openPart|openBook|openScore|openSideBySide)\(/g)].map(m => m[1]);
  check(opens.length > 0 && opens.every(f => f !== 'openSideBySide'), 'no door opens a part anywhere but the one reader');
}

// Share (#share-player): every Share on the player page names a public page
// (an event, a piece, an office post) and never a part, contract or pay; none
// in the staff Player view.
{
  const shares = [...app.matchAll(/<ShareButton url=\{shareUrl\(`([^`]*)`\)\}/g)].map(m => m[1]);
  check(shares.length === 3 && shares.every(u => /^\/(event|piece)\/\$\{[\w.]+\.id\}$|^\/announcements#ann-\$\{a\.id\}$/.test(u)),
    `the player page shares only /event, /piece and /announcements#ann- addresses (found ${JSON.stringify(shares)})`);
  check((app.match(/<ShareButton /g) ?? []).length === shares.length, 'every ShareButton on the player page goes through shareUrl');
  check(app.split('\n').filter(l => l.includes('<ShareButton ')).every(l => l.includes('!preview &&')),
    'no Share in the staff Player view');
}

// A list of things is a list (Grant, 2026-12-19: "buttons instead of lines is never a good idea, it leads to
// confusion and missing things"). A piece's parts (My parts, today's parts, the library's shelf) and the section
// chats are rows with a hairline between, the piece's title larger above them; never a pile of pill buttons.
{
  const lib = readFileSync(new URL('./Library.tsx', import.meta.url), 'utf8');
  const chatsSrc = readFileSync(new URL('../office/MemberMessages.tsx', import.meta.url), 'utf8');
  check(/<ol className="dir-member-pieces" role="list"/.test(app)
    && !/className="dir-tool-btn"[^>]*onClick=\{e => \{ void open(Part|Score|SideBySide)\(/.test(app)
    && /<ul className="dir-line-list">\s*\{p\.parts\.map\(x => \(\s*<li key=\{x\.path\}>\s*<button type="button" className="dir-line-item"/.test(lib)
    && !/className="dir-tool-btn"[^>]*openHub\(/.test(lib)
    && /<ul className="dir-line-list">\s*\{chats\.map\(c => \(\s*<li key=\{c\.section\}>\s*<a className="dir-line-item"/.test(chatsSrc)
    && /\.dir-line-list > li \{ border-bottom: 1px solid var\(--dir-border\); \}/.test(css)
    && /\.dir-line-title \{ font-size: var\(--m-18\);/.test(css) && /\.dir-line-name \{ font-weight: 600;/.test(css)
    && /\.dir-line-meta \{[^}]*font-size: var\(--m-13\);/.test(css),
    'parts, the library shelf and section chats are line lists (title large, a row each, a rule between), never pill buttons');
}

// The staff header, every shell (Grant, 2026-12-19): ONE Display menu holds
// appearance, season and colors; on a personnel build the Player view button
// says so in words. The theme, season and look buttons must not come back.
{
  const dir = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
  const view = readFileSync(new URL('./MusicianView.tsx', import.meta.url), 'utf8');
  const menu = dir('StaffDisplayMenu.tsx');
  const css = dir('uiUpdates.css');
  for (const f of ['DirectorApp.tsx', 'teacher/TeacherApp.tsx', 'assistant/AssistantApp.tsx', 'classroom/ClassroomTeacherApp.tsx']) {
    const src = dir(f);
    check(/<StaffDisplayMenu\b/.test(src), `${f} has the one Display menu`);
    check(!/<(SeasonButton|LookButton)\b/.test(src) && !/THEME_NEXT/.test(src), `${f} has no separate season, look or theme button`);
  }
  check(/aria-label="Player view"/.test(view) && /title="Player view/.test(view) && />Player view<\/span>/.test(view),
    'the Player view button says "Player view" in words, aria-label and title');
  check(/dir-header-player/.test(dir('DirectorApp.tsx')), 'the personnel header shows the Player view button');
  check(/aria-label="Display"/.test(menu) && /useModalA11y/.test(menu) && /Appearance/.test(menu) && /Colors &amp; background/.test(menu) && /setLookSeasonOn/.test(menu),
    'the Display menu holds appearance, season and colors, and joins the overlay stack');
  check(/\.dir-header \.dir-logo-chip \{[^}]*justify-content: center/.test(css) && /width: 44px; height: 44px/.test(css),
    'the header mark is centred in its 44px tile');
}

// ── A principal assigns their section's chairs on the page (#principal-assign) ──
{
  const app = readFileSync(new URL('./MemberApp.tsx', import.meta.url), 'utf8');
  // With the one chair editor it shares with the office (#one-chair-editor).
  const chairs = readFileSync(new URL('./SectionChairs.tsx', import.meta.url), 'utf8') + readFileSync(new URL('../personnel/ChairRow.tsx', import.meta.url), 'utf8');
  check(/const desksFor = useCallback\(\(piece: RepertoirePiece\) => \(preview \? \[\] : \(view\?\.sections \?\? \[\]\)/.test(app),
    'the chair control reads memberHome\'s own desks and is never in the staff Player view');
  const row = app.slice(app.indexOf('const pieceRow = '), app.indexOf('const setlistParts = '));
  check(row.indexOf('<SectionChairs piece={piece} desks={desks}') > row.indexOf('</ul>}') && /const desks = desksFor\(piece\)\.filter\(d => !concertId \|\| d\.eventId === concertId\);/.test(row)
    && row.indexOf('<SectionChairs') < row.indexOf('</details>') && row.indexOf('<SectionChairs') > row.indexOf('<details>'),
    'it sits inside each piece\'s open list, under its parts, with only that concert\'s section in a concert\'s card');
  check(/pieceRow\(p, partsOn\(p, \[concert\]\), studyScores\(p, \[concert\]\), music\.rowIds\.get\(`\$\{concert\.id\}\|\$\{p\.id\}`\), concert\.id, someMissing/.test(app),
    'a concert\'s card passes its own concert to each piece row');
  check(/body: JSON\.stringify\(\{ assign: \{ eventId, pieceId, label, ids \} \}\)/.test(app) && /endpoint\('memberPart'\)/.test(app.slice(app.indexOf('const assignChair'))),
    'a change is asked of the Hub (memberPart { assign }), which checks it; the page writes nothing itself');
  check(/className="tick"/.test(chairs) && !/[—]/.test(chairs) && /Back to the usual/.test(chairs) && /The office sees every change/.test(chairs),
    'its boxes are the one tick box, it can put a chair back, it says the office sees it, and it has no em dash');
  // Its way in is a button (Grant, 2026-12-19: "It's just text."), and every control in it reads as one.
  const mcss = readFileSync(new URL('./member.css', import.meta.url), 'utf8');
  check(/<summary className="dir-member-chairs-btn">/.test(chairs) && /Choose who plays each \{desk\.section\.toLowerCase\(\)\} part/.test(chairs)
    && /\.dir-member-chairs-btn \{[^}]*width: 100%;[^}]*min-height: 54px;[^}]*border: 2px solid var\(--dir-primary\)/.test(mcss),
    'the chairs open from a full-width outlined button, 54px tall, in the page\'s own colour, with plain words');
  check(!/dir-btn-secondary/.test(chairs) && (chairs.match(/className="dir-btn dir-btn-(ghost|primary)"/g) ?? []).length === 4
    && /\.chair-row \.dir-btn-ghost \{ border: 2px solid var\(--glass-edge/.test(readFileSync(new URL('../personnel/chairRow.css', import.meta.url), 'utf8')),
    'Change, Save, Back to the usual and Cancel are real buttons: Save filled, the others edged at 3:1');
  const privacy = readFileSync(new URL('../../public/PlayerPrivacy.tsx', import.meta.url), 'utf8');
  check(/A section's principal on a concert sees, for that concert, the names and chairs of the players in their section and who plays each of the section's parts\. They can choose who plays each part\./.test(privacy),
    'the players\' privacy page says a principal sees their section\'s names and chairs and may choose who plays each part');
}

// ── A principal's own panel in the reader (#principal-reader; Grant, 2026-12-19) ──
{
  const app = readFileSync(new URL('./MemberApp.tsx', import.meta.url), 'utf8');
  const chairs = readFileSync(new URL('./SectionChairs.tsx', import.meta.url), 'utf8');
  const reader = readFileSync(new URL('./PartReader.tsx', import.meta.url), 'utf8');
  check(reader.includes("{!viewOnly && principal && <Row Icon={Users} word=\"Principal\" go onClick={() => setSheet('principal')} />}")
    && reader.includes("{!concert && !draw && !viewOnly && sheet === 'principal' && principal && ("),
    'the reader\'s Principal row (in the "…" menu, #reader-newzik) and panel: never in concert mode, while marking or on a view-only score');
  const opts = app.slice(app.indexOf('const principalOptions = useMemo('), app.indexOf('/** The score beside the part on the page'));
  check(/if \(!reading \|\| reading\.viewOnly\) return \[\];/.test(opts)
    && /\? \(piece \? desksFor\(piece\) : \[\]\)/.test(opts)
    && /: \(preview \? \[\] : view\?\.sections \?\? \[\]\)\.filter\(d => d\.eventId === place\.call\.id\)/.test(opts)
    && /const principalPanel = principalOptions\.length \?/.test(opts),
    'only a principal of the open part\'s concert (or the open book\'s) gets it, from memberHome\'s own desks, never in the Player view');
  check(app.includes('{...(reading.viewOnly ? { viewOnly: true } : { scoreFor, principal: principalPanel })}'),
    'a view-only score is handed no Principal panel');
  // Its piece's recordings come by a door of their own (#reader-bar-start), so it never gets marks for their sake.
  check(app.includes("sounds={reading.viewOnly && marksOwner && reading.place.kind === 'part' ? { owner: marksOwner, path: reading.place.path, title: reading.place.pieceTitle, composer: reading.composer } : undefined}")
    && /const heard = marks \? \{[^}]*\}\s*: sounds && \{/.test(reader) && /\{pages > 0 && heard && !__ORG_STANDALONE__ && \(/.test(reader) && /\{ReaderYouTube && soundsUsed && heard && \(/.test(reader),
    'a score to study has its piece\'s recordings without marks, and YouTube is loaded only once recordings are used');
  check(/onSave=\{assignChair\}/.test(opts) && /<SectionChairs key=\{on\.piece\.id\} piece=\{on\.piece\} desks=\{on\.desks\} when=\{when\} onSave=\{onSave\} open \/>/.test(chairs),
    'the panel is the page\'s own SectionChairs with the page\'s own save (memberPart { assign }), no second path');
}

// ── The office's Assign panel in the reader (#office-assign; Grant, 2026-12-19) ──
{
  const app = readFileSync(new URL('./MemberApp.tsx', import.meta.url), 'utf8');
  const reader = readFileSync(new URL('./PartReader.tsx', import.meta.url), 'utf8');
  const lib = readFileSync(new URL('./Library.tsx', import.meta.url), 'utf8');
  const rep = readFileSync(new URL('../repertoire/RepertoireManager.tsx', import.meta.url), 'utf8');
  const panel = readFileSync(new URL('../personnel/OfficeParts.tsx', import.meta.url), 'utf8');
  check(reader.includes("{!viewOnly && assign && <Row Icon={UserCheck} word=\"Assign\" go onClick={() => setSheet('assign')} />}")
    && reader.includes("{!concert && !draw && !viewOnly && sheet === 'assign' && assign && ("),
    'the reader\'s Assign row (in the "…" menu, #reader-newzik) and panel: never in concert mode, while marking or on a view-only score');
  check(!/\bassign=\{|\bassign: \(/.test(app) && !/OfficeParts/.test(app),
    'the player page never hands the reader the office\'s Assign panel (a principal has their own)');
  check(rep.includes('{...(__ORG_PERSONNEL__ && OfficeParts && assignsParts(me) ? { assign: (path: string | undefined) => <Suspense fallback={null}><OfficeParts path={path} /></Suspense> } : {})} />')
    && rep.includes("const OfficeParts = __ORG_PERSONNEL__ ? lazy(() => import('../personnel/OfficeParts')) : null;"),
    'Repertoire offers Assign only on a personnel build, lazily, as a gated spread (the school\'s bundle stays byte-identical), to the levels that may write a part change');
  check(lib.includes('const assign = OfficeParts && assignsParts(me) ? (path: string | undefined) =>') && lib.includes('fetchHubPart={staffFetch} assign={assign} shelf={shelf}') && (lib.match(/assign=\{/g) ?? []).length === 2
    && lib.includes("const OfficeParts = __ORG_STANDALONE__ ? null : lazy(() => import('../personnel/OfficeParts'));"),
    'the office\'s Music Library passes Assign from LibrarySheet only, to the levels that may write a part change, never in the standalone reader');
  check(/onSave=\{change => savePartHolder\(concert\.id, change, !payroll\)\}/.test(panel) && /<PartsView/.test(panel) && !/setDoc|runTransaction|updateDoc/.test(panel),
    'the Assign panel is Personnel → Parts itself, with its one-chair save (savePartHolder): no second save path');
  // Who sees it (#office-assign): the paid-roster levels and the Librarian (the conductor's level), never a player.
  const roles = readFileSync(new URL('../scopedRoles.ts', import.meta.url), 'utf8');
  check(/export function assignsParts\(d: RoleDoc\): boolean \{\n {2}return editsPayroll\(d\) \|\| \(!!d && scopedRolesOf\(d\)\.includes\('librarian'\)\);\n\}/.test(roles),
    'Assign is for Owner, Admin, Personnel and Librarian: the levels AISO\'s rules let change a part holder');
  // A Librarian reads neither the roster nor the contracts: who a concert calls comes from the function, and the save is never queued.
  check(/const payroll = editsPayroll\(useCurrentDirector\(\)\) \|\| !db;/.test(panel) && /call<\{ players: Call\[\] \}>\('calls', \{ eventId: concertId \}\)/.test(panel)
    && /onSnapshot\(doc\(db, 'concertPersonnel', concertId\)/.test(panel),
    'a Librarian\'s panel reads who is called from memberLibrary op calls and the concert\'s one setup doc, never the pay tier');
  const hook = readFileSync(new URL('../hooks/useConcertPersonnel.ts', import.meta.url), 'utf8');
  check(hook.includes('async function savePartHolder(eventId: string, change: PartChange, fresh = false) {') && hook.includes('}, fresh || navigator.onLine !== false);'),
    'a Librarian\'s part change is the same transaction and is never queued (no list on screen to queue from)');
}

// The Rehearsal panel (#rehearsal-panel; Grant, 2027-01-02: "be able to quickly find it with a one-button push or two-button push").
{
  const src = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');
  const app = src('./MemberApp.tsx'), lib = src('./Library.tsx'), shared = src('../repertoire/RepertoireManager.tsx'), panel = src('../personnel/RehearsalPanel.tsx'), ask = src('../personnel/rehearsalPeople.ts');
  const head = reader.slice(reader.indexOf('<header className="dir-part-reader-head"'), reader.indexOf('</header>'));
  check(/\{!concert && !draw && rehearsal && <button type="button" className="dir-part-reader-icon" aria-expanded=\{sheet === 'rehearsal'\} onClick=\{e => openSheet\('rehearsal', e\.currentTarget\)\}/.test(head)
    && /\{!concert && !draw && sheet === 'rehearsal' && rehearsal && \(/.test(reader),
    'one button in the top bar opens the rehearsal panel, and there is none in concert mode, while marking, or with no panel to show');
  check(panel.includes('id="rehearsal-order"') && panel.includes('id="rehearsal-people"') && !/role="tab"|<Fold|<details/.test(panel), 'the order and the players are on the one panel: no switch and no fold between them');
  check(/const podium = useMemo\(\(\) => allCalls\.filter\(e => e\.podium && isRehearsal\(e\)\), \[allCalls\]\);/.test(app) && /: podium\.length \? \(rowOf: RowOf\)/.test(app) && /: undefined;\n {2}\/\/ The player's requests/.test(app),
    'signed in as a player, only a person who conducts a coming rehearsal has the button');
  check(lib.includes("OfficeRehearsal && owner.startsWith('staff:') ? { rehearsal:") && shared.includes('__ORG_PERSONNEL__ && OfficeRehearsal ? { rehearsal:') && lib.includes('const OfficeRehearsal = __ORG_STANDALONE__ ? null : lazy('),
    'the office has it at every door to the reader; the school and the standalone reader never load it');
  check(/<PanelGuard>\{rehearsal\(p => \{/.test(reader) && /if \(!__ORG_STANDALONE__ && rehearses\) void import\('\.\.\/personnel\/RehearsalPanel'\)/.test(reader), 'the panel\'s file is fetched as the music opens, and if it does not load the score stays up');
  check(reader.includes("const r = same.find(x => by(x) === who) ?? same.find(x => by(x).includes(who) || who.includes(by(x)));") && panel.includes('{at.repertoire && <p'), 'a piece opens by its title and composer, and an order the office typed in words is shown');
  check(panel.includes("const concerts = useMemo(() => events.filter(e => e.type === 'Concert'), [events]);"), 'the office\'s panel asks who is called with every concert, a cancelled one too, as Take Roll does');
  check(/if \(e instanceof LibraryRefused\) kept\.delete\(key\);/.test(ask), 'once the Hub refuses, the names it gave before are not shown');
  check(!/localStorage|indexedDB|sessionStorage|putPart/.test(ask + panel), 'other people\'s names are kept in memory only, never on the device');
  check(src('../../public/PlayerPrivacy.tsx').includes('The conductor of a rehearsal, and the librarian, see the names, instruments and chairs of the players for it.'), 'the privacy page says what a conductor sees');
}

// Links to the player page (#player-links; Grant, 2026-12-20): a post's link lands a player on their own section.
{
  const app = readFileSync(new URL('./MemberApp.tsx', import.meta.url), 'utf8');
  for (const l of PLAYER_LINKS) check(app.includes(`{ id: '${l.id}', label:`), `the player-page link "${l.label}" names a section MemberApp's menu has (${l.id})`);
  check(playerLink('m-parts') === '/director#m-parts', 'a player-page link is /director#<section>');
  check(playerHashTarget('#m-parts') === 'm-parts' && playerHashTarget(`#${pieceRowId('p1')}`) === 'm-piece-p1'
    && playerHashTarget('#main') === null && playerHashTarget('#m-<x>') === null, 'only an m- section id is read from the hash');
  check(playerLinkFor('/repertoire') === '/director#m-parts' && playerLinkFor('/piece/abc') === `/director#${pieceRowId('abc')}`
    && playerLinkFor('/calendar') === null && playerLinkFor('/piece/a/b') === null, 'Repertoire and a piece send a player to My parts and that piece\'s row');
  check(app.includes('const id = playerHashTarget(hash);\n    if (!id || !menuReady) return;') && app.includes("navigate({ search, hash: '' }, { replace: true });")
    && app.includes('if (/^m-(piece|ann)-/.test(id)) showRow(id); else goTo(id);'),
    'the player page goes to a linked section once drawn (a piece row opens), then drops the hash');
  const gate = readFileSync(new URL('../../public/MembersGate.tsx', import.meta.url), 'utf8');
  check(gate.includes("if (mine && (!user || playerUid === user.uid)) return <Navigate to={mine} replace />;")
    && gate.includes(`else if (JSON.stringify(snap.get('roles')) === '["member"]') setPlayerUid(user.uid);`),
    'MembersGate sends a player (and a signed-out visitor) on Repertoire or a piece to My parts; staff stay');
  const picker = readFileSync(new URL('../components/LinkPicker.tsx', import.meta.url), 'utf8');
  check(picker.includes("if (__ORG_PERSONNEL__) for (const l of PLAYER_LINKS) {") && picker.includes("group: 'Player page'")
    && picker.includes("(__ORG_PERSONNEL__ && o.group === 'Player page')"), 'the link picker offers the player page\'s sections on personnel builds only');
}

{
  // The bars hide by themselves, the foot is slim, and a page scrubber rides with the bars (#reader-bars-auto, #reader-scrubber).
  const r = readFileSync(new URL('./PartReader.tsx', import.meta.url), 'utf8');
  const css = readFileSync(new URL('./member.css', import.meta.url), 'utf8');
  const sc = readFileSync(new URL('./PageScrubber.tsx', import.meta.url), 'utf8');
check(/setPiano\(true\); if \(rs\.autoHide && !noFinger\) \{ setBarsOff\(true\); setHint\(false\); \}/.test(readFileSync(new URL('./PartReader.tsx', import.meta.url), 'utf8')), 'opening the piano puts the bars away, and a note hidden with them takes no Escape of its own (#reader-piano)');
  check(r.includes('export const BARS_IDLE_MS = 4000;')
    && r.includes('const quiet = rs.autoHide && !noFinger && !placing && !arranging && !barsOff && !draw && !concert && !remembering && !fingerMode && !picked && !changes && (!toolBox || recording) && !soundCard && !tray && !unlocking && !hint && pages > 0;')
    && r.includes('const idleMs = quiet ? BARS_IDLE_MS : draw && !concert ? rs.closeAfter * 1000 : 0;')
    && r.includes('const idle = useEffectEvent(() => { if (pressing.current || gesture.current) return; if (!quiet) stopDraw(); else { const at = document.activeElement; if (at?.closest(\'.dir-part-reader-foot-sound\') || panel.current?.querySelector(\'.dir-part-reader-scrub-peek\')) return; setBarsOff(true); if (at?.closest(\'.dir-part-reader-head, .dir-part-reader-foot, .dir-part-reader-scrub, .dir-part-reader-float, .dir-part-reader-tip\')) panel.current?.focus({ preventScroll: true }); } });') && r.includes('if (idleMs && !question && !pressing.current) t = window.setTimeout(idle, quiet && byHand.current ? BARS_TURNED_MS : idleMs);'),
    'the bars hide 4 s after the last touch, never while marking, in concert mode or with something open');
  check(r.includes('export const BARS_TURNED_MS = 1000;') && r.includes('const inSight = halfOn && !auto ? page + 0.5 : page;') && r.includes('    byHand.current = !autoTurn.current;') && r.includes("if (e ? e.type === 'pointerdown' || e.type === 'keydown' : !wasQuiet.current) byHand.current = false;")
    && r.includes('useBarsLeave(panel, draw && !concert, !!barsOff);'),
    'and 1 s after a page turned on the page itself; Mark sends the strip and the foot down');
  // The page stays put when the bars or marking come and go (#reader-still): nothing they do reaches what pages are drawn for.
  const geo = r.match(/const geo = `([^`]*)`;/)?.[1] ?? '', drawn = r.slice(r.indexOf('const drawBox = (): Box => {'), r.indexOf('const roomOf = () => {'));
  check(geo.startsWith('${box.w}x${box.h}|') && !/zoom|draw|barsOff/.test(geo) && !/barsOff|\bdraw\b|roomRef|areaRef/.test(drawn.replace(/\/\*[\s\S]*?\*\//g, ''))
      && r.includes('const next = drawBoxNow();') && r.includes('const ask = (b: Box) => { asked = b; setBox(b); };') && (r.match(/setBox\(/g) ?? []).length === 1
      && r.includes('if (next.w === asked.w && next.h === asked.h) return;'),
    'pages are drawn for the whole reader: showing or hiding the bars, marking and zoom never throw the drawn pages away');
  check(css.includes('@media screen { .dir-part-reader-duo:not([data-on]) > .dir-part-reader-stage { position: absolute; inset: 0; z-index: -1; } }')
      && r.includes('<div ref={roomRef} className="dir-part-reader-room" aria-hidden />')
      && /const barsStay = draw \|\| concert \|\| !rs\.autoHide \|\| noFinger;/.test(r) && /if \(barsStay\) \{ top = /.test(r)
      && r.includes('const box = (roomRef.current?.offsetHeight ? roomRef.current : a)?.getBoundingClientRect();') && r.includes('seen: bottom - top };')
      && r.includes('o = was.all === r.all ? r : was;') && r.includes('a.scrollTop = (top + o.top + o.h / 2 - topOf(oh, was)) * k + topOf(h, r) - r.top - r.h / 2;'),
    'the page lies under the bars across the whole reader, and clears the ones that stay: marking, concert mode, hiding switched off');
  check(r.includes('if (dead || doc.loadingTask.destroyed)') && (r.match(/if \(!pages\) return;/g) ?? []).length === 2,
    'a part opened again never shows an empty page, and a pedal pressed while it opens does not lose the page it opens on');
  check(!/const startInk[\s\S]{0,400}tipDone\(\)/.test(r) && r.includes('tipDone(); // not as the pen lands'), 'nothing moves the page as the first stroke begins');
  check(css.includes('.dir-part-reader > .dir-part-reader-head { display: none !important; }') && css.includes('.dir-part-reader-page > canvas:first-child { width: auto !important; height: auto !important; max-width: 100%; max-height: 99vh; }'), 'the browser\'s own Print puts a page on one sheet');
  check(r.includes('const g = off(v.n, v.h); if (vk !== k0 && g >= gap)') && r.includes('return views.has(k);') && r.includes('if (!worth(n, h)) return;')
      && r.includes('(n < page ? page - n + 0.5 : n - page) + (h && n !== page ? 1 : 0);') && r.includes('|| far > off(n, h);')
      && r.includes('const byHalves = (n: number) => halfTurns && !spread && !fitsWidth(box, wide) && n < pages && keptLine(n) !== 1;'),
    'drawing ahead ends when no more pages fit, and the next page is always one that does: a turn of a long part neither waits nor draws them all again');
  check(r.includes('gesture.current || performance.now() - lastInk.current < CALM_MS') && !/setTouched|setPressing/.test(r) && r.includes('liveSoon();') && r.includes('pressing.current = true; //')
      && css.includes('.dir-part-reader-scrub { position: relative; z-index: 1; flex: none; will-change: transform;'),
    'nothing is drawn ahead under the hand, a touch does not render the reader again, and a stroke is drawn once a frame');
  check(css.includes('.dir-part-reader { -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; }')
      && css.includes('.dir-part-reader :is(input, textarea) { -webkit-user-select: text; user-select: text; }'),
    'no word of the reader can be selected under the pen; a box to type in keeps its text');
  check(r.includes('{rs.minis && eyeDoc && pages > 1 && !concert && !draw && (') && r.includes('page={page} hidden={barsOff}') && !sc.includes('scrollIntoView({'),
    'the page scrubber shows with the bars only, never in concert mode or while marking');
  check(r.includes('<PageScrubber doc={eyeDoc} pages={pages} page={page} hidden={barsOff} lastOn={lastOn} marked={markedPages} starts={startPages}')
    && sc.includes("', a piece begins here'") && sc.includes("', bookmarked'") && sc.includes('onKeyDown={move}'),
    'the one strip shows every page, marks piece starts and bookmarks, and moves by arrow keys without turning the page');
  check(sc.includes('setPointerCapture') && sc.includes('dir-part-reader-scrub-peek') && sc.includes('IntersectionObserver') && sc.includes("if (go !== page) onGo(go)"),
    'the scrubber draws pictures lazily, previews the page under the finger, and goes there on lift');
  check(css.includes('.dir-part-reader-foot { padding: 2px 0 env(safe-area-inset-bottom); }'), 'the foot has no room beyond the safe area');
}

// ── When a part last changed, and when this player last opened it (#part-dates; Grant, 2026-12-30) ──
{
  const at = (d: string) => new Date(`${d}:00`).getTime();
  const now = new Date(at('2026-12-31T12:00'));
  const card = { path: 'members/parts/x/Flute.pdf', sha256: 'new', changedAt: at('2026-12-12T09:00') };
  const log = (sha256?: string, when = '2026-12-28T20:00') => ({ uid: 'u', since: at('2026-12-20T00:00'), parts: sha256 ? { [card.path]: { sha256, at: at(when) } } : {} });
  const say = (...a: Parameters<typeof partDates>) => { const d = partDates(...a); return `${d.isNew ? '! ' : ''}${d.updated ?? '-'} / ${d.opened ?? '-'}`; };
  const fetched = { sha256: 'new', savedAt: at('2026-12-30T10:00') };
  check(say(card, fetched, log('new'), now) === 'Updated Dec 12 / Opened Dec 28', 'up to date: both dates, no mark');
  check(say({ ...card, changedAt: at('2026-12-30T09:00') }, fetched, log('old'), now) === '! Updated Dec 30 / Opened Dec 28',
    'changed since they opened it: marked, though the page has already fetched the new copy by itself');
  check(say(card, fetched, log(), now) === 'Updated Dec 12 / Not opened yet', 'kept since this device began to note opens, and never opened: says so');
  check(say(card, { sha256: 'new', savedAt: at('2026-12-13T10:00') }, log(), now) === 'Updated Dec 12 / -', 'kept before that: nothing said about opening, never a guess');
  check(say(card, { sha256: 'old', savedAt: at('2026-12-13T10:00') }, log(), now) === '! Updated Dec 12 / -', 'and an older kept copy is still marked');
  check(say({ ...card, changedAt: undefined }, fetched, log('new'), now) === '- / Opened Dec 28' && say({ ...card, changedAt: undefined }, fetched, log('old'), now) === '! Updated / Opened Dec 28',
    'no known date, none shown; a change is still marked');
  check(say({ ...card, changedAt: at('2026-12-28T14:06') }, fetched, log('new'), now).replace(/\s/g, ' ') === 'Updated Dec 28, 2:06 PM / Opened Dec 28, 8:00 PM', 'changed and opened on one day: the times too');
  check(say(card, undefined, null, now) === 'Updated Dec 12 / -', 'the Player view says when it changed, never who opened it');
  check(say(card, fetched, log('new'), new Date(at('2027-01-09T12:00'))) === 'Updated Dec 12 / Opened Dec 28', 'no year on a December date in January');
  const app = readFileSync(new URL('./MemberApp.tsx', import.meta.url), 'utf8');
  check(/const at = reading\.spans && pageRef\(reading\.spans, page\);\s*if \(at\) notePartOpened\(uid, at\.path, at\.sha256\);/.test(app) && (app.match(/notePartOpened\(/g) ?? []).length === 1,
    'a part counts as opened only when a page of it is on screen, by the copy shown, and never from the Player view or a view-only score');
}

for (const file of ['PartReader.tsx', 'ReaderAudio.tsx']) check(!/window\.(confirm|prompt|alert)\(/.test(readFileSync(new URL(file, import.meta.url), 'utf8')), `${file} asks in the reader's own box, never the browser's (#reader-ask)`);
{
  const ask = readFileSync(new URL('ReaderAsk.tsx', import.meta.url), 'utf8');
  check(/useLayoutEffect\(\(\) => \{ at\.current = performance\.now\(\); \}, \[say\]\);/.test(ask), 'a question asked anew starts its 500 ms again, so a double tap never answers words unread (#reader-ask)');
  check(/if \(say && field && window\.innerHeight < 500\) d\.querySelector<HTMLButtonElement>\('button\[type=button\]'\)!\.focus\(\);/.test(ask), 'a phone held sideways raises no keyboard for the optional note, and Cancel has the keys');
}
if (failures) { console.error(`playerPage self-check: ${failures} failed`); process.exit(1); }
// The joined reader tools (#reader-ask, #reader-piano, #reader-home-tools): what no browser check can press.
{
  const app = readFileSync(new URL('./MemberApp.tsx', import.meta.url), 'utf8');
  check(/maxLength: 200, onKeyDown: noEnter \}/.test(reader) && /const noEnter = [^\n]+if \(e\.key === 'Enter'\) e\.preventDefault\(\); \};/.test(reader),
    'Enter in the note of Send sends nothing');
  check(/const noFinger = pencil && !rs\.fingers;/.test(reader) && /const quiet = rs\.autoHide && !noFinger &&/.test(reader)
    && (reader.match(/rs\.autoHide && !noFinger/g) ?? []).length === 3 && !/if \(rs\.autoHide\)[^\n]{0,10}setBarsOff\(true\)/.test(reader),
    'the bars are not put away where a finger\'s tap is dropped and could not bring them back');
  check(/data-stay=\{!rs\.autoHide \|\| noFinger \|\| undefined\}/.test(reader) && /if \(noFinger\) setBarsOff\(off => off && false\);/.test(reader),
    'bars that cannot be put away are fitted round, and come back if they were away');
  check(/title: s\.title, by: s\.by, composer: s\.composer,/.test(reader) && /by: x\.label, composer: x\.composer,/.test(readFileSync(new URL('./ScoreBooks.tsx', import.meta.url), 'utf8')),
    'the Setlist search finds a composer in a score book');
  check(/const HomeTools = lazy\(\(\) => \(READS \? import\('\.\/HomeTools'\)/.test(app), 'the home cards are behind the reader\'s switch');
}
console.log('playerPage self-check OK');

// #piece-pages (Grant, 2026-12-20): the page number and Go to page are the current piece's, not the whole book's.
check(/const pCount = pc >= 0 \? \(pieces\[pc \+ 1\]\?\.at \?\? pages \+ 1\) - pFirst : front \|\| pages;/.test(reader)
  && /turnTo\(pFirst \+ Math\.min\(n, pCount\) - 1\)/.test(reader) && /\{page - pFirst \+ 1\}/.test(reader) && /\/ \{pCount\}/.test(reader) && !/\/ \{pages\}<\/span>/.test(reader),
  'the page number and Go to page count within the current piece, clamped to its pages');
