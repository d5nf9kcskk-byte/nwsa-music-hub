/**
 * Runnable self-check:
 *   npx tsx --tsconfig tsconfig.app.json \
 *     --import ./scripts/vite-defines-shim.mjs \
 *     src/director/personnel/contractSheet.selfcheck.tsx
 *
 * Renders the REAL printed agreement (ContractPrintSheet, exported for
 * exactly this) with react-dom/server and asserts on the HTML.
 *
 * Why this exists: a contract is signed text. `termsText` is frozen verbatim
 * at issue next to a templateVersion so that editing a template never changes
 * what somebody already agreed to — and the moment the sheet began rendering
 * that prose as RICH text rather than blank-line-split paragraphs, "what the
 * page says" gained a second way to drift from "what was typed". The prose
 * self-check in src/shared pins the parser; this one pins the document.
 *
 * The promise: prose with no markup in it renders exactly the words that were
 * typed, in the same paragraphs, with every {{token}} resolved.
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { CompensationTable, ContractPrintSheet, PaymentsSection } from './ContractSheet.tsx';
import { PayTab, PlayerCard, type PlayerCardProps } from './PlayerCard.tsx';
import { markPaidQuestion, noPaymentNote, removePaymentQuestion, takesPayment } from './contractMoney.ts';
import { BLANK, STARTER_TEMPLATES, contractQuestion, dressWording, needsAgreement, resolveContractTokens, signedAtText, termText } from './contractTerms.ts';
import type { CalendarEvent, Contract, Payment, Personnel } from '../types.ts';
import { byScoreSectionSeat, byWhen, defaultService, deletedServiceIds, sectionIsInstrument, stillToCome } from './personnelOrder.ts';
// The sheet stamps the org's own name; resolve the expected text with the
// same one rather than a literal, so this check is org-agnostic.
import { ORG } from '../../org/index.ts';
import { MEMBER_CONTRACT_KEYS, MEMBER_LINE_ITEM_KEYS, memberView } from '../../shared/memberView.ts';
import { contractCalls } from './concertRoster.ts';
import { titleText } from '../../shared/printPopup.ts';

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const BASE: Contract = {
  id: 'c1',
  personnelId: 'p1',
  personnelName: 'Avery Lin',
  category: 'chair',
  position: 'Principal',
  section: 'Violin I',
  seat: 1,
  season: '2026-27',
  startDate: '2026-09-01',
  endDate: '2027-05-30',
  baseRateCents: 15000,
  baseRateBasis: 'per-service',
  baseRateQuantity: 20,
  status: 'Draft',
};

const render = (c: Contract) => renderToStaticMarkup(<ContractPrintSheet contract={c} />);
/** Visible words only — tags out, entities back to characters. */
const textOf = (html: string) =>
  html.replace(/<wbr\s*\/?>/g, '').replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;|&apos;/g, "'").replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ').trim();

// ── Every starter template must survive the round trip word for word ─────
for (const tpl of STARTER_TEMPLATES) {
  const c = { ...BASE, termsText: tpl.bodyText };
  const html = render(c);
  const shown = textOf(html);
  const expected = resolveContractTokens(tpl.bodyText, c, ORG.orgFullName);

  for (const para of expected.split(/\n{2,}/)) {
    const words = para.replace(/\s+/g, ' ').trim();
    if (!words) continue;
    assert(shown.includes(words), `"${tpl.name}": paragraph missing from the sheet:\n  ${words.slice(0, 120)}`);
  }
  // Paragraph breaks are still breaks, not a run-on wall of text.
  const paras = expected.split(/\n{2,}/).filter(p => p.trim()).length;
  assert(
    (html.match(/rt-blank/g) ?? []).length >= paras - 1,
    `"${tpl.name}": ${paras} paragraphs but only ${(html.match(/rt-blank/g) ?? []).length} breaks`,
  );
  // No leftover markup characters where prose is meant to be.
  assert(!shown.includes('{{'), `"${tpl.name}": an unresolved token reached the page`);
}

// ── Tokens resolve on the page, from the structured fields ───────────────
const tokened = render({ ...BASE, termsText: '{{name}} plays {{section}} at {{baseRate}} for {{quantity}} services.' });
assert(
  textOf(tokened).includes('Avery Lin plays Violin I at $150.00/service for 20 services.'),
  `tokens resolve on the rendered sheet, got: ${textOf(tokened).slice(0, 200)}`,
);
// A KNOWN token with no value is a ruled blank, never a silent gap, and it
// survives the rich-text renderer (two plain underscores are underline markup).
const missing = render({ ...BASE, section: undefined, termsText: 'Section: {{section}}.' });
assert(textOf(missing).includes(`Section: ${BLANK}.`), `an empty known token prints a ruled blank, got: ${textOf(missing).slice(0, 200)}`);
assert((BLANK.match(/_/g) ?? []).length === 10 && !BLANK.includes('__'), 'the blank is ten underscores, never two in a row');

// ── Formatting works, because that is the point of the change ────────────
const marked = render({ ...BASE, termsText: '**Attendance is required.**\n\n- Rehearsals\n- Concerts' });
assert(marked.includes('<strong>Attendance is required.</strong>'), 'bold renders on the sheet');
assert(marked.includes('rt-item'), 'a list renders on the sheet');

// ── A link in a contract is a link; a javascript: target is NOT ──────────
const linked = render({ ...BASE, termsText: 'See the [handbook](https://example.test/h).' });
assert(linked.includes('href="https://example.test/h"'), 'an external link renders');
assert(linked.includes('rel="noopener noreferrer"'), 'an external link is rel-guarded');

const hostile = render({ ...BASE, termsText: 'Click [here](javascript:alert(1)) now.' });
assert(!/<a[^>]*javascript:/i.test(hostile), 'no javascript: href reaches a signed contract');
assert(
  textOf(hostile).includes('Click [here](javascript:alert(1)) now.'),
  `a rejected target stays literal, got: ${textOf(hostile).slice(0, 160)}`,
);

// ── Prose with no markup at all is untouched, apostrophes and all ────────
const plain = 'The Musician\'s fee is 2 * 3 dollars per service (see below).';
assert(textOf(render({ ...BASE, termsText: plain })).includes(plain), 'plain prose round-trips verbatim');

// ── A contract the player accepted in the Hub says so, without the address ──
{
  const signed = { ...BASE, status: 'Signed' as const, signature: 'Avery Lin', signedAt: 1_800_000_000_000 };
  const hub = textOf(render({ ...signed, acceptedBy: 'avery@orchestra.test' }));
  assert(hub.includes('Accepted by the player in the Hub ·') && !hub.includes('avery@orchestra.test'), 'an accepted contract prints "Accepted by the player in the Hub" and no address');
  assert(textOf(render(signed)).includes('Signature recorded by the office ·'), 'one the office recorded says so, not "typed"');
}

// ── The printed sheet: name, marks, dates and blanks (#contract-print) ────
{
  const comma = { ...BASE, personnelName: 'Zhou, Kai' };
  const shown = textOf(render(comma));
  assert(shown.includes('Musician Kai Zhou') && !shown.includes('Zhou, Kai'), `the Musician line reads first name first, got: ${shown.slice(0, 200)}`);
  assert(shown.includes('Agreement of Engagement (DRAFT)'), 'a Draft prints marked (DRAFT)');
  const voided = textOf(render({ ...comma, status: 'Void' }));
  assert(voided.includes('Agreement of Engagement (VOID)') && voided.includes('VOID. This contract was cancelled.'), 'a Void contract prints (VOID) and a banner');
  assert(!/(DRAFT|VOID)/.test(textOf(render({ ...comma, status: 'Sent' }))), 'a Sent contract carries no mark');
  assert(shown.includes('Term September 1, 2026 through May 30, 2027'), `the Term is written out, got: ${shown.slice(0, 300)}`);
  assert(termText({ startDate: '2026-12-12', endDate: '2026-12-12' }) === 'December 12, 2026', 'a one-day contract prints one date');
  assert(termText({ endDate: '2026-12-12' }) === 'December 12, 2026', 'an end date alone prints alone');
  // Unsigned: a Date blank beside each line, the printed name under the player's.
  assert((shown.match(/ Date /g) ?? []).length >= 2 && shown.includes('Printed name: Kai Zhou'), 'an unsigned copy has Date blanks and the printed name');
  assert(/Printed [A-Z][a-z]+ \d{1,2}, \d{4}/.test(shown), 'the page says the day it was printed');
  // Signing times: long month, minutes, and the orchestra's zone, never seconds.
  const t = signedAtText(Date.UTC(2026, 11, 9, 20, 4, 5), 'America/New_York');
  assert(t === 'December 9, 2026 at 3:04 PM EST' || t === 'December 9, 2026, 3:04 PM EST', `a signing time reads like "December 9, 2026, 3:04 PM EST", got: ${t}`);
  const signedOn = textOf(render({ ...comma, status: 'Signed', signature: 'Kai Zhou', signedAt: Date.UTC(2026, 11, 9, 20, 4, 5) }));
  assert(signedOn.includes(`Signature recorded by the office · ${signedAtText(Date.UTC(2026, 11, 9, 20, 4, 5), ORG.timezone)}`), `the printed signature carries the zoned time, got: ${signedOn.slice(-300)}`);
  // The window behind the print dialog is white paper.
  const sheetSrc = readFileSync(new URL('./ContractSheet.tsx', import.meta.url), 'utf8');
  assert(sheetSrc.includes('<style>body{background:#fff;color:#111}</style>${printRef.current.outerHTML}'), 'the print window is given a white page');
}

// ── Every one-way step on the contract sheet asks first, in words ─────────
{
  const sentQ = contractQuestion('sent', 'Kai Zhou', 0, 'O');
  assert(sentQ.text.includes('the Hub emails them that it is ready, with no terms or amounts') && sentQ.yes === 'Mark as sent' && !sentQ.danger, 'Mark as sent says what the email carries, and only to a player who signs in');
  const voidQ = contractQuestion('void', 'Kai Zhou', 0, 'O');
  assert(voidQ.text.includes('cannot be undone') && voidQ.text.includes('Kai Zhou') && voidQ.danger && !voidQ.text.includes('already paid'), `the void question says what it does, got: ${voidQ.text}`);
  assert(contractQuestion('void', 'Kai Zhou', 44000, 'O').text.endsWith('The $440.00 already paid on it stays on record.'), 'voiding a paid contract says the payment stays');
  assert(contractQuestion('delete', 'Kai Zhou', 0, 'O').text.startsWith('Delete this draft?'), 'delete names a draft');
  assert(contractQuestion('countersign', 'Kai Zhou', 0, 'Org').text.includes('for Org?'), 'countersign names the org');
  const sheetSrc = readFileSync(new URL('./ContractSheet.tsx', import.meta.url), 'utf8');
  for (const step of ['sent', 'countersign', 'void', 'delete']) {
    assert(sheetSrc.includes(`onClick={() => setAsking('${step}')}`), `the ${step} button only opens its question`);
  }
  assert(!/onClick=\{onMarkSent\}|run\(onCountersign\)\}|run\(onVoid\)\.then/.test(sheetSrc), 'no lifecycle step is written in one tap');
  // A signed copy is recorded only on a Sent contract.
  assert(/\) : edits && c\.status === 'Sent' \? \(/.test(sheetSrc) && sheetSrc.includes('Record a signed copy'), 'the signature row is for a Sent contract only');
}

// ── The contract form refuses a per-unit amount with no count ─────────────
// ContractForm loads the calendar listener, which a plain Node run cannot,
// so this reads the rule from its source: a per-unit line with no count
// stops the save, and a saved per-unit line always carries its count.
{
  const formSrc = readFileSync(new URL('./ContractForm.tsx', import.meta.url), 'utf8');
  assert(/const perUnit = li\.basis !== 'one-time' && li\.basis !== 'flat';/.test(formSrc), 'the form knows which lines are per unit');
  assert(/if \(perUnit && !q\) return `[^`]*How many/.test(formSrc), 'a per-unit line with no count is refused, naming How many');
  assert(formSrc.includes('...(perUnit ? { quantity: Number(q) } : {}),'), 'a saved per-unit line keeps its count');
  assert(formSrc.includes('aria-label="How many"') && !formSrc.includes('placeholder="×"'), 'the count box is labelled How many');
  assert(!formSrc.includes('window.confirm'), 'the form asks in the page, never with a browser box');
  // A service whose event is gone can be unticked, but only once the
  // calendar has loaded: an empty or failed list calls nothing deleted, and
  // the save keeps every id the form holds.
  const ev = [{ id: 'a' }, { id: 'b' }];
  assert(deletedServiceIds(['a', 'x'], ev, false).join() === 'x', 'an id with no event is offered for unticking');
  assert(deletedServiceIds(['a', 'x'], ev, true).length === 0, 'nothing is called deleted while the calendar loads');
  assert(deletedServiceIds(['a', 'x'], [], false).length === 0, 'an empty or failed calendar calls nothing deleted');
  assert(formSrc.includes('const deleted = deletedServiceIds(form.eventIds, events, eventsLoading);'), 'the form asks deletedServiceIds');
  assert(formSrc.includes('    eventIds: form.eventIds,\n'), 'the save keeps every service id the form holds');
}

// ── Take Roll opens on the service that is on now ─────────────────────────
{
  const ev = (id: string, date: string, startTime?: string, endTime?: string) => ({ id, date, startTime, endTime });
  // Fetched by date only: the concert can arrive before the dress.
  const day = [ev('concert', '2026-12-12', '19:30', '21:00'), ev('dress', '2026-12-12', '14:00', '17:00'), ev('next', '2026-12-13', '10:00'), ev('past', '2026-12-10', '19:00')].sort(byWhen);
  assert(day.map(e => e.id).join('|') === 'past|dress|concert|next', `services sort by date then time, got: ${day.map(e => e.id).join('|')}`);
  const at = (now: string, today = '2026-12-12', list = day) => defaultService(list, today, now)?.id;
  assert(at('13:00') === 'dress', 'before the dress, the dress');
  assert(at('16:59') === 'dress', 'during the dress, the dress');
  assert(at('17:30') === 'concert', 'after the dress, the concert');
  assert(at('21:30') === 'next', 'after the concert, the next day\'s service');
  assert(at('12:00', '2026-12-20') === 'next', 'after every service, the most recent one');
  const open = [ev('a', '2026-12-12', '14:00'), ev('b', '2026-12-12', '19:30')];
  assert(at('15:00', '2026-12-12', open) === 'a' && at('19:45', '2026-12-12', open) === 'b', 'with no end time, a service lasts until the next one starts');
  assert(at('23:00', '2026-12-12', [ev('x', '2026-12-12', '19:30')]) === 'x', 'the day\'s last service with no end time lasts the day');
  // The roll itself: in that order, opened on that service, and an Excused
  // mark (often an approved request) is never taken away in one tap.
  const rollSrc = readFileSync(new URL('./ServiceAttendanceSheet.tsx', import.meta.url), 'utf8');
  assert(rollSrc.includes('.sort(byWhen)') && rollSrc.includes('defaultService(services, today, openedAt)'), 'Take Roll sorts by time and opens on the service on now');
  assert(rollSrc.includes("if (current === 'Excused' || (current !== status && stillToCome(service, orgClock(ORG.timezone)))) setWaiting("), 'a tap on an Excused row, or on a call still to come, asks before it changes the mark');
  assert((rollSrc.match(/setStatus\(service/g) ?? []).length === 2 && rollSrc.includes('else if (current !== ask.status) void setStatus('), 'marks are written by the tap and the yes alone, and a yes never toggles one off');
  // "No contract covers it" may be said only of lists that have arrived.
  assert(/rosterLoading \|\| concertsLoading \? \(\s*\/\/[^\n]*\s*<p className="dir-loading"/.test(rollSrc), 'the roll waits for the players, their contracts and the concerts before it says who is called');
  assert(rollSrc.includes('<Fold title="Other dates" open={!eventsLoading && services.length === 0}>'), 'the dates are put away while there is a call to choose, and open when there is none');
  // Dec 30, 2026: a stray tap on the next rehearsal told a player they were excused (#roll-ahead).
  const clock = { today: '2026-12-12', now: '13:00' };
  assert(stillToCome({ date: '2026-12-13', startTime: '10:00' }, clock) && stillToCome({ date: '2026-12-13' }, clock), 'another day is still to come, timed or not');
  assert(stillToCome({ date: '2026-12-12', startTime: '14:00' }, clock), 'later today is still to come');
  assert(!stillToCome({ date: '2026-12-12', startTime: '13:00' }, clock) && !stillToCome({ date: '2026-12-12' }, clock) && !stillToCome({ date: '2026-12-11', startTime: '19:00' }, clock), 'started, untimed today, and past calls are marked in one tap');
  // "Clear it" removes the mark doc; it does not lean on setStatus's toggle,
  // which would write Excused again if the mark had changed meanwhile.
  assert(rollSrc.includes("if (ask.clears && ask.status === 'Excused') void clearMark("), 'Clear it calls clearMark');
  const hookSrc = readFileSync(new URL('../hooks/useServiceAttendance.ts', import.meta.url), 'utf8');
  const clearBody = hookSrc.slice(hookSrc.indexOf('async function clearMark('), hookSrc.indexOf('async function setStatus('));
  assert(clearBody.includes("fxPatch('serviceAttendance', id, null)") && clearBody.includes('deleteDoc(ref)') && !clearBody.includes('setDoc(') && !clearBody.includes('setStatus('), 'clearMark deletes the mark and writes no status');
}

// ── The player's own printed copy: only what memberHome sends them ───────
// MEMBER_CONTRACT_KEYS carries no signature, acceptedBy, countersignedBy or
// notes, so the sheet must say signed / countersigned from the times alone,
// and nothing the player was not sent can reach the page.
{
  const office = {
    ...BASE, status: 'Countersigned' as const, termsText: '{{name}} plays {{section}}.',
    signature: 'Avery Lin', signedAt: 1_800_000_000_000, acceptedBy: 'avery@orchestra.test',
    countersignedBy: 'Office Person', countersignedAt: 1_800_100_000_000,
    notes: 'INTERNAL NOTE never for the player',
  };
  const projected = Object.fromEntries(
    Object.entries(office).filter(([k]) => k === 'id' || (MEMBER_CONTRACT_KEYS as readonly string[]).includes(k)),
  ) as unknown as Contract;
  const shown = textOf(render(projected));
  assert(shown.includes('Avery Lin plays Violin I.'), 'the player copy fills the agreement\'s tokens');
  assert(shown.includes('$150.00/service') && shown.includes('$3,000.00'), `the player copy prints the fee lines, got: ${shown.slice(0, 300)}`);
  assert(shown.includes(`Signed · ${signedAtText(office.signedAt, ORG.timezone)}`), 'the player copy says when they signed');
  assert(shown.includes(`Countersigned for ${ORG.orgFullName} · ${signedAtText(office.countersignedAt, ORG.timezone)}`), 'the player copy says when the office countersigned');
  for (const hidden of ['INTERNAL NOTE', 'avery@orchestra.test', 'Office Person']) {
    assert(!shown.includes(hidden), `the player copy never prints "${hidden}"`);
  }
  // The signed line reads first name first: "I accept" stores the raw
  // personnelName, and the live roster stores "Last, First". It carries the
  // signature face's class (personnel.css: the self-hosted script font).
  const sigLine = (html: string) => textOf((html.match(/<span class="signup-sheet-sig dir-contract-sig">([^<]*)<\/span>/) ?? [])[1] ?? '');
  const commaSig = sigLine(render({ ...projected, personnelName: 'Lin, Avery' }));
  assert(commaSig === 'Avery Lin', `the signed line prints "Avery Lin", never "Lin, Avery", got "${commaSig}"`);
  assert(sigLine(render({ ...office, signature: 'Avery Lin' })) === 'Avery Lin', 'a typed office signature prints as typed');
  const sent = textOf(render({ ...projected, status: 'Sent', signedAt: undefined, countersignedAt: undefined }));
  assert(sent.includes('Signature Date') && !sent.includes('Signed ·'), 'a Sent copy leaves the signature line and a Date blank open');
}

// ── The printed agreement's money table never changes words (it is the
// signed document): byte for byte what the sheet prints. The staff sheet
// renders the same table. Its punctuation changed ONCE, on purpose, before
// any player had signed (Dec 2026): "Base — Principal" became "Base:
// Principal" and "Doubling — Piccolo" "Doubling: Piccolo", the player
// card's own words; a blank position prints "Base". The "—" in an empty
// total is a blank cell, not punctuation, and stays. ──
{
  const printed = (c: Contract) => render(c).match(/<table class="contract-comp">[\s\S]*?<\/table>/)?.[0];
  const signed = { ...BASE, status: 'Signed' } as Contract;
  const want: [Contract, string][] = [
    [{ ...signed, lineItems: [{ id: 'd', type: 'Doubling', label: 'Piccolo', amountCents: 2000, basis: 'per-service', quantity: 4 }] },
      '<table class="contract-comp"><tbody><tr><td>Base: Principal</td><td>$150.00<wbr/>/service</td><td>× 20</td><td>$3,000.00</td></tr><tr><td>Doubling: Piccolo</td><td>$20.00<wbr/>/service</td><td>× 4</td><td>$80.00</td></tr></tbody><tfoot><tr><td colSpan="3">Estimated total</td><td>$3,080.00</td></tr></tfoot></table>'],
    [{ ...signed, baseRateBasis: 'flat', baseRateCents: 250000, baseRateQuantity: undefined, lineItems: [{ id: 'c', type: 'Cartage', label: 'Harp', amountCents: 7500, basis: 'one-time' }, { id: 'x', type: 'Extra', amountCents: 1000, basis: 'hourly' }] },
      '<table class="contract-comp"><tbody><tr><td>Base: Principal</td><td>$2,500.00<wbr/></td><td></td><td>$2,500.00</td></tr><tr><td>Cartage: Harp</td><td>$75.00<wbr/></td><td></td><td>$75.00</td></tr><tr><td>Extra</td><td>$10.00<wbr/>/hour</td><td></td><td>—</td></tr></tbody><tfoot><tr><td colSpan="3">Estimated total</td><td>—</td></tr></tfoot></table>'],
    [{ ...signed, position: undefined, baseRateQuantity: undefined } as unknown as Contract,
      '<table class="contract-comp"><tbody><tr><td>Base</td><td>$150.00<wbr/>/service</td><td></td><td>—</td></tr></tbody><tfoot><tr><td colSpan="3">Estimated total</td><td>—</td></tr></tfoot></table>'],
  ];
  for (const [c, html] of want) assert(printed(c) === html, `the printed money table is unchanged, got: ${printed(c)}`);
  const words = textOf(render({ ...signed, section: 'Violin 1' } as Contract));
  assert(words.includes('Principal, Violin 1') && !/[\u2014\u2013]/.test(words), `the printed agreement carries no long dash: ${words}`);
  const sheetSrc = readFileSync(new URL('./ContractSheet.tsx', import.meta.url), 'utf8');
  assert((sheetSrc.match(/<CompensationTable contract=\{c\} \/>/g) ?? []).length === 2 && !/<CompensationTable[^>]*player/.test(sheetSrc),
    'the printed sheet and the staff sheet both use the table without the player\'s words');
}

// ── The player's contract card shows how the money adds up (CONTRACT-11):
// the staff sheet's own CompensationTable with `player`, drawn from what
// memberHome sends (memberView), never from a wider read. An agreed flat sum
// is a "Total"; anything per service an "Estimated total". No dashes. ──
{
  const asPlayer = (c: Contract) => memberView(c.personnelId, undefined, undefined, [{ id: c.id, data: { ...c, notes: 'INTERNAL NOTE' } as unknown as Record<string, unknown> }], [])
    .contracts[0] as unknown as Contract;
  const table = (c: Contract) => textOf(renderToStaticMarkup(<CompensationTable contract={asPlayer(c)} player />));
  const per = table({ ...BASE, status: 'Signed', position: 'Section', baseRateCents: 11000, baseRateQuantity: 4,
    lineItems: [{ id: 'd', type: 'Doubling', label: 'Piccolo', amountCents: 2000, basis: 'per-service', quantity: 4 }] });
  assert(per.includes('Base: Section $110.00/service × 4 $440.00') && per.includes('Doubling: Piccolo $20.00/service × 4 $80.00') && per.includes('Estimated total $520.00'),
    `rate × count and each extra, from the projected contract, got: ${per}`);
  const flat = table({ ...BASE, status: 'Signed', position: 'Section', baseRateCents: 250000, baseRateBasis: 'flat', baseRateQuantity: undefined,
    lineItems: [{ id: 'c', type: 'Cartage', label: 'Harp', amountCents: 7500, basis: 'one-time' }] });
  assert(flat.includes('Cartage: Harp $75.00') && /Total \$2,575\.00$/.test(flat) && !flat.includes('Estimated'), `an agreed flat sum is a Total, got: ${flat}`);
  const unknown = table({ ...BASE, status: 'Signed', baseRateQuantity: undefined });
  assert(unknown.includes('Not set') && unknown.endsWith('Estimated total Not set'), `a count not set yet says so, got: ${unknown}`);
  for (const t of [per, flat, unknown]) {
    assert(!/[—–]/.test(t) && !t.includes('INTERNAL NOTE'), `the table has no dashes and nothing the projection drops, got: ${t}`);
  }
  // Every field the table reads is one the projection carries.
  const sheetSrc = readFileSync(new URL('./ContractSheet.tsx', import.meta.url), 'utf8');
  const body = sheetSrc.slice(sheetSrc.indexOf('export function CompensationTable('), sheetSrc.indexOf('\n}\n', sheetSrc.indexOf('export function CompensationTable(')));
  const read = [...new Set([...body.matchAll(/\bc\.(\w+)/g)].map(m => m[1]))];
  const lineRead = [...new Set([...body.matchAll(/\bli\.(\w+)/g)].map(m => m[1]))];
  assert(read.length > 3 && read.every(k => (MEMBER_CONTRACT_KEYS as readonly string[]).includes(k)), `the table reads only projected contract fields (${read.join()})`);
  assert(lineRead.length > 3 && lineRead.every(k => (MEMBER_LINE_ITEM_KEYS as readonly string[]).includes(k)), `the table reads only projected line fields (${lineRead.join()})`);
}

// ── The attendance sheet's order and person line (personnelOrder.ts) ─────
{
  const p = (name: string, instrument: string, section: string, seat?: number) =>
    ({ id: name, name, instrument, section, seat, status: 'Contracted' }) as Personnel;
  const sorted = [
    p('B Two', 'Violin', 'Violin II', 1), p('A One', 'Violin', 'Violin I', 2),
    p('C Cello', 'Cello', 'Cello', 1), p('D One', 'Violin', 'Violin I', 1),
    p('E Two', 'Violin', 'Violin II', 2), p('F Flute', 'Flute', 'Flute', 1),
  ].sort(byScoreSectionSeat).map(x => x.name);
  assert(
    sorted.join('|') === 'F Flute|D One|A One|B Two|E Two|C Cello',
    `Violin I stays ahead of Violin II, seats inside, got: ${sorted.join('|')}`,
  );
  assert(sectionIsInstrument({ instrument: 'Flute', section: ' flute ' }), 'Flute / flute is one word');
  assert(!sectionIsInstrument({ instrument: 'Violin', section: 'Violin I' }), 'Violin / Violin I are both shown');
  assert(!sectionIsInstrument({ instrument: undefined, section: undefined }), 'no section is not a repeat');
}

// ── {{name}} reads first name first, however the roster stored it ────────
for (const stored of ['Lin, Avery', 'Avery Lin']) {
  const got = resolveContractTokens('engages {{name}}', { ...BASE, personnelName: stored }, 'O');
  assert(got === 'engages Avery Lin', `{{name}} from "${stored}" read "${got}"`);
}

// ── "Attach" fills only unsigned contracts that have no agreement ─────────
assert(needsAgreement({ status: 'Draft' }), 'a Draft with no text needs one');
assert(needsAgreement({ status: 'Sent', termsText: '  ' }), 'a Sent contract with blank text needs one');
assert(!needsAgreement({ status: 'Draft', termsText: 'Terms' }), 'text already attached is kept');
for (const status of ['Signed', 'Countersigned', 'Void'] as const) {
  assert(!needsAgreement({ status }), `${status} terms are frozen, never attached to`);
}

// ── Edit Event's Dress offer: the contract's concert-dress sentences only ──
{
  const men = 'Concert dress for men is a tuxedo, a white wing-tip collar shirt and black socks.';
  const women = 'Concert dress for women is all black: black trousers or a long skirt, black shoes.';
  const body = '**Musician Agreement**\n\n'
    + 'This agreement covers the rehearsals and dress rehearsal for each concert.\n\n'
    + `**6. Dress and conduct.** ${men} ${women} The Musician will treat colleagues with respect.\n\n`
    + '**7. Recording.** The Orchestra may record Services.';
  const got = dressWording(body);
  assert(got === `${men} ${women}`, `dress wording is the two concert-dress sentences, got: "${got}"`);
  for (const t of STARTER_TEMPLATES) {
    assert(dressWording(t.bodyText) === '', `"${t.name}" says nothing about dress, so nothing is offered`);
  }
}

// ── A print window's title is text: a name never becomes markup there ────
{
  const t = titleText('AISO contract, </title><form action="x"><input name="pw"></form>');
  assert(!t.includes('<') && !t.includes('>') && !t.includes('"'), `the title stays text, got: ${t}`);
  assert(titleText('Grace Chen & Co') === 'Grace Chen &#38; Co', 'an ampersand is written as text');
}

// ── "Mark paid": only an agreed contract takes a payment, and it asks first;
// removing a payment asks first too ──
// Rendered for real, on the contract sheet's Payments and the card's Pay tab.
{
  const flat = (status: Contract['status']): Contract => ({ ...BASE, status, baseRateBasis: 'flat', baseRateCents: 35000, personnelName: 'Chen, Grace' });
  const noop = async () => {};
  const sheet = (status: Contract['status']) => textOf(renderToStaticMarkup(
    <PaymentsSection contract={flat(status)} payments={[]} onMarkPaid={noop} onDeletePayment={noop} />));
  const card = (status: Contract['status']) => textOf(renderToStaticMarkup(
    <PayTab {...({ person: { id: 'p1', name: 'Chen, Grace' }, contact: null, concert: null, contract: flat(status),
      contracts: [], payments: [], extraSeats: [], reachNote: () => null } as unknown as PlayerCardProps)} total={35000} paid={0} />));
  for (const status of ['Draft', 'Sent', 'Void'] as const) {
    assert(!takesPayment({ status }), `a ${status} contract takes no payment`);
    for (const [where, text] of [['sheet', sheet(status)], ['card', card(status)]]) {
      assert(!text.includes('Mark paid $') && !/Mark paid(?! appears)/.test(text), `${where}: no Mark paid on a ${status} contract, got: ${text}`);
      assert(text.includes(noPaymentNote({ status })!), `${where}: a ${status} contract says why it takes no payment`);
    }
  }
  for (const status of ['Signed', 'Countersigned'] as const) {
    assert(takesPayment({ status }) && noPaymentNote({ status }) === null, `a ${status} contract takes a payment`);
    for (const [where, text] of [['sheet', sheet(status)], ['card', card(status)]]) {
      assert(/Mark paid/.test(text), `${where}: Mark paid is offered on a ${status} contract`);
      assert(!/Record it/.test(text), `${where}: Mark paid asks first; nothing is recorded in one tap`);
    }
  }
  assert(markPaidQuestion(35000, 'Grace Chen', 'Zelle', 'today') === 'Record $350.00 paid to Grace Chen by Zelle today?',
    `the question names the amount, the player, how and when, got: ${markPaidQuestion(35000, 'Grace Chen', 'Zelle', 'today')}`);
  // Both buttons open the question; only "Record it" writes.
  const cardSrc = readFileSync(new URL('./PlayerCard.tsx', import.meta.url), 'utf8');
  const sheetSrc = readFileSync(new URL('./ContractSheet.tsx', import.meta.url), 'utf8');
  assert(/onClick=\{\(\) => setConfirmPaid\(true\)\}>Mark paid</.test(cardSrc), 'the card\'s Mark paid only opens the question');
  assert(/onClick=\{\(\) => setConfirming\(true\)\}>\s*Mark paid/.test(sheetSrc), 'the sheet\'s Mark paid only opens the question');
  assert(cardSrc.includes('markPaidQuestion(') && sheetSrc.includes('markPaidQuestion('), 'card and sheet ask the same question');
  // Removing a payment asks too: the trash icon only opens the question.
  const withPay = renderToStaticMarkup(
    <PaymentsSection contract={flat('Signed')} onMarkPaid={noop} onDeletePayment={noop}
      payments={[{ id: 'pay1', contractId: 'c1', personnelId: 'p1', amountCents: 37000, paidOn: '2026-12-09', method: 'paypal' } as Payment]} />);
  assert(withPay.includes('aria-label="Delete this payment"') && !/Remove it/.test(withPay), 'a payment shows its trash icon and no question until it is tapped');
  assert(removePaymentQuestion(37000, 'December 9', 'Celeste Vanterpool') === 'Remove the $370.00 payment of December 9 to Celeste Vanterpool?',
    `the remove question names the amount, the day and the player, got: ${removePaymentQuestion(37000, 'December 9', 'Celeste Vanterpool')}`);
  assert(/aria-label="Delete this payment" onClick=\{\(\) => setRemoving\(p\.id\)\}/.test(sheetSrc), 'one tap on the trash icon only opens the question');
  assert((sheetSrc.match(/onDeletePayment\(/g) ?? []).length === 1 && /await onDeletePayment\(p\.id\);[^\n]*>Remove it</.test(sheetSrc), 'only "Remove it" removes a payment');
  assert(sheetSrc.includes('removePaymentQuestion('), 'the sheet asks the remove question');
  // The card's Remove beside a payment: same question, same one-tap rule.
  const cardWithPay = textOf(renderToStaticMarkup(
    <PayTab {...({ person: { id: 'p1', name: 'Chen, Grace' }, contact: null, concert: null, contract: flat('Signed'), contracts: [], extraSeats: [], reachNote: () => null,
      payments: [{ id: 'pay1', contractId: 'c1', personnelId: 'p1', amountCents: 37000, paidOn: '2026-12-09', method: 'paypal' }] } as unknown as PlayerCardProps)} total={35000} paid={37000} />));
  assert(/\bRemove\b/.test(cardWithPay) && !/Remove it/.test(cardWithPay), `card: a payment shows Remove and no question until it is tapped, got: ${cardWithPay}`);
  assert(/onClick=\{\(\) => setRemovingPay\(p\.id\)\}>Remove</.test(cardSrc), 'card: one tap on Remove only opens the question');
  assert((cardSrc.match(/onDeletePayment\(/g) ?? []).length === 1 && /props\.onDeletePayment\(p\.id\); \}\}>Remove it</.test(cardSrc), 'card: only "Remove it" removes a payment');
  assert(cardSrc.includes('removePaymentQuestion('), 'card: asks the remove question');
  const mgr = readFileSync(new URL('./PersonnelManager.tsx', import.meta.url), 'utf8');
  assert((mgr.match(/takesPayment\(open(CC|Contract)\)/g) ?? []).length === 2, 'the manager refuses a payment on a contract that takes none, behind both buttons');
}

// ── The Executive Director sees pay and is offered nothing that changes it (#executive-view) ──
{
  const noop = async () => {};
  for (const status of ['Draft', 'Sent', 'Signed', 'Countersigned', 'Void'] as const) {
    const contract: Contract = { ...BASE, status, baseRateBasis: 'flat', baseRateCents: 35000, personnelName: 'Chen, Grace' };
    const payments = [{ id: 'pay1', contractId: contract.id, personnelId: 'p1', amountCents: 10000, paidOn: '2026-12-09', method: 'check' } as Payment];
    const sheet = renderToStaticMarkup(<PaymentsSection contract={contract} payments={payments} edits={false} onMarkPaid={noop} onDeletePayment={noop} />);
    const card = renderToStaticMarkup(<PayTab {...({ person: { id: 'p1', name: 'Chen, Grace' }, contact: null, concert: { id: 'e1', title: 'Concert', date: '2027-01-04' }, contract,
      contracts: [contract], payments, extraSeats: [], sections: [], edits: false, reachNote: () => null, eventTitle: () => 'Concert' } as unknown as PlayerCardProps)} total={35000} paid={10000} />);
    for (const [where, html] of [['sheet', sheet], ['card', card]]) {
      assert(html.includes('$100.00'), `view only, ${where}: a ${status} contract's pay is readable`);
      assert(!/<(input|select|textarea)/.test(html) && !/Mark paid(?! appears)|Delete this|Remove|Edit|Void this|Draft a|Add/.test(html), `view only, ${where}: a ${status} contract offers no change, got: ${textOf(html)}`);
    }
  }
  const src = (f: string) => readFileSync(new URL(f, import.meta.url), 'utf8');
  const mgr = src('./PersonnelManager.tsx');
  assert(mgr.includes('const edits = editsPayroll(me);') && (mgr.match(/\bedits=\{edits\}/g) ?? []).length === 4, 'Personnel hands "may change" to the cards, the player, the contract and the words box');
  const [, more = '', looker = ''] = mgr.match(/\{edits \? \(\s*<PersonnelMenu [^\n]*label="More">([\s\S]*?)<\/PersonnelMenu>\s*\) : \(([\s\S]*?)<\/button>\s*\)\}/) ?? [];
  for (const word of ['label="Take Roll"', 'label="Add a person"', 'label="Contract templates"', 'label="Import a spreadsheet"'])
    assert(more.includes(word) && mgr.split(word).length === 2, `${word} is offered only to someone who may change the roster`);
  assert(looker.includes('What the words mean') && (looker.match(/\bset\w+\(/g) ?? []).join() === 'setBox(', 'someone who only looks is offered what the words mean, and nothing else of More');
  assert(mgr.includes('onSave={edits ? change => savePartHolder(concert.id, change) : undefined}'), 'Parts is a list, not an editor, for someone who only looks');
  const rep = src('../repertoire/RepertoireManager.tsx');
  assert(rep.includes('marks: uid && !views ?') && rep.includes('viewOnly={views}') && rep.includes('const views = looksOnly(me);') && rep.includes('onEdit={views ? undefined :'),
    'Repertoire opens a part view only, with no marks, and offers no Edit, for someone who only looks');
}

// ── The calls a contract covers print under its term, never inside the
// agreement's own text (#contract-calls) ──
{
  const evs = [
    { id: 'r1', type: 'Rehearsal', title: 'Dress rehearsal', date: '2027-01-02', startTime: '19:00', endTime: '22:00', callTime: '18:30', location: 'Concert Hall', ensembleIds: ['orch'], status: 'Scheduled' },
    { id: 'k1', type: 'Concert', title: "New Year's Concert", date: '2027-01-03', startTime: '19:30', location: 'Concert Hall', ensembleIds: ['orch'], status: 'Scheduled' },
    { id: 'x1', type: 'Concert', title: 'Spring Concert', date: '2027-04-10', startTime: '19:30', ensembleIds: ['orch'], status: 'Scheduled' },
  ] as unknown as CalendarEvent[];
  const c: Contract = { ...BASE, eventIds: ['k1'], startDate: '2027-01-03', endDate: '2027-01-03', status: 'Sent', termsText: STARTER_TEMPLATES[0].bodyText };
  const withCalls = textOf(renderToStaticMarkup(<ContractPrintSheet contract={c} calls={contractCalls(c, evs)} />));
  assert(/Calls Dress rehearsal, Sat, Jan 2, 2027 · Call 6:30 PM · Starts 7:00 PM · Concert Hall New Year's Concert, Sun, Jan 3, 2027 · 7:30 PM · Concert Hall/.test(withCalls),
    `the printed contract lists its calls, the concert's dress included, with day, time and place: ${withCalls.slice(0, 400)}`);
  assert(!withCalls.includes('Spring Concert'), 'a concert the contract does not cover is not listed');
  assert(withCalls.indexOf('Calls ') < withCalls.indexOf(resolveContractTokens(STARTER_TEMPLATES[0].bodyText, c, ORG.orgFullName).split(/\n/)[0].trim()),
    'the calls sit above the agreement, outside its text');
  assert(!textOf(render(c)).includes('Calls '), 'with no calendar to read, no Calls line');
  // A contract older than the player page's year back says its older calls are not listed.
  const older = textOf(renderToStaticMarkup(<ContractPrintSheet contract={c} calls={contractCalls(c, evs)} callsNote="Calls before Dec 11, 2025 are not listed." />));
  assert(/Concert Hall Calls before Dec 11, 2025 are not listed\./.test(older), `the note prints after the calls: ${older.slice(0, 400)}`);
  const sheet = readFileSync(new URL('./ContractSheet.tsx', import.meta.url), 'utf8');
  assert(/<ContractPrintSheet contract=\{c\} calls=\{events && contractCalls\(c, events\)\} \/>/.test(sheet) && /contractCalls\(c, events\)\.map\(e => <div key=\{e\.id\} className="dir-contract-call">\{keepTimes\(callLine\(e\)\)\}<\/div>\)/.test(sheet),
    'the staff sheet shows the same calls and prints them');
  const mgr = readFileSync(new URL('./PersonnelManager.tsx', import.meta.url), 'utf8');
  assert(/events=\{eventsLoading \? undefined : events\}/.test(mgr), 'the staff sheet gets the calendar once it has loaded');
}

// ── A chair for this concert only (#concert-chair): with one set, the card's
// Section and Chair show and change THAT chair, and say so; the roster's own
// section and chair are named, not edited ──
{
  const noop = () => {};
  const card = (concertChair?: { section: string; seat?: number }, more: object = {}) => textOf(renderToStaticMarkup(
    <PlayerCard {...({ person: { id: 'p1', name: 'Chen, Grace', section: 'Flute', seat: 1, status: 'Contracted' }, contact: null, paperCalls: [], signIns: [], office: true,
      concert: { id: 'e1', date: '2027-01-03', title: 'Winter' }, contract: null, contracts: [], payments: [], extraSeats: [], parts: [], program: [], principalOf: [], sections: ['Flute', 'Piccolo'],
      partChanges: 0, eventTitle: () => undefined, reachNote: () => null, concertChair, onUsualChair: noop, onConcertChair: noop, onClose: noop, ...more } as unknown as PlayerCardProps)} />));
  const here = card({ section: 'Piccolo', seat: 2 });
  assert(/Section on this concert/.test(here) && /Chair on this concert/.test(here) && /These two change this concert only\. Their usual chair stays Flute, chair 1 ?\./.test(here),
    `with a concert chair the fields say they change this concert, and name the usual chair: ${here.slice(0, 300)}`);
  const usual = card();
  assert(!/on this concert|change this concert only/.test(usual) && /Section/.test(usual), 'without one they are the roster\'s Section and Chair');
  // Principal of a section they only double in: the list seats them in chair 1, and the card's own number is another.
  const doubling = (seat: number) => card(undefined, { edits: false, contract: { ...BASE, status: 'Signed' }, extraSeats: [{ personnelId: 'p1', n: 2, section: 'Oboe', seat: 2 }], movedSeats: [{ personnelId: 'p1', n: 2, section: 'Oboe', seat }] });
  assert(/In Oboe on this concert they sit in chair 1, because a principal takes chair 1\./.test(doubling(1)), `an extra chair a principal moves says so: ${doubling(1).slice(0, 400)}`);
  assert(!/they sit in chair/.test(doubling(2)), 'and says nothing when it is the same chair');
  const src = readFileSync(new URL('./PlayerCard.tsx', import.meta.url), 'utf8');
  assert(/onChange=\{e => \(here \? props\.onConcertChair\(\{ section: e\.target\.value \}\) : props\.onSection\(e\.target\.value\)\)\}/.test(src)
    && /onSave=\{v => \(here \? props\.onConcertChair\(\{ seat: v \? Number\(v\) : undefined \}\) : props\.onPerson\(\{ seat: v \? Number\(v\) : undefined \}\)\)\}/.test(src),
    'a change to Section or Chair goes to the concert chair when one is set, and to the roster only when none is');
}

console.log('contractSheet.selfcheck: ok');
