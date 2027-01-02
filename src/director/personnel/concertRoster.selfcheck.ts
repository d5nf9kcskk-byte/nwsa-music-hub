/**
 * Runnable self-check:
 *   npx tsx --tsconfig tsconfig.app.json src/director/personnel/concertRoster.selfcheck.ts
 *
 * Pins the Personnel screen's arithmetic (docs/aiso-personnel-screen.md):
 * the concert's own section order wins, chairs are counted and never stored,
 * a seatless section stays seatless, a voided contract takes a player off the
 * concert, a name in the Email column is not an address, the importer's
 * taxpayer-id guard refuses a typed value, and parts follow section and seat.
 * Everyone here is invented.
 */
import { sectionCards, seatRows, fillLabel, isOpen, comesOff, nextSeat, rosterSeat, contractFor, rowStatus, rowNeeds, SHOW_EVERYONE, inView, viewCount, viewLine, countPeople, orchestraPart, showChoices, pickerYear, playerIs, shownSections, sheetSays, type PlayerFacts, type SectionCard, type SeatRow, type PersonnelView, type ShowOnly, usualFeeCents, usableEmail, invitable, inviteList, partsFor, partBookEntries, contractReachNote, contractCalls, serviceReachNote, hasSetup, lastSetup, copiedSetup, dayOfCalls, deleteLabel, undoContact, partRequestConcert, joinSeat, chairTakenLine, type BookEntry, ARRANGE, nameFound, CONTRACT_ORDER, PAY_ORDER, arranged } from './concertRoster.ts';
import { tickState, withTicks, selectedWords } from './ticks.ts';
import { QUIET_LEAD, QUIET_MS, quietWords } from '../../shared/sheetQuiet.ts';
import { refusedCell, joinName, nameRefusal } from './importPlan.ts';
import { parseName } from '../../shared/personName.ts';
import { INSTRUMENTS, instrumentChoices, newInstrument } from './instruments.ts';
import { scoreOrderRank } from '../scoreOrder.ts';
import { instrumentFamily } from '../../shared/instrumentFamily.ts';
import { partIsMine } from '../../shared/memberView.ts';
import { playingFeeCents, withCartage, withDoubling, cartageCents, cartageIsOneAmount, nextDoubleN, seatRowId, ownerOf, seatN, isExtraSeat, sectionDoublers } from './doubling.ts';
import { isRehearsal, nextConcert, peopleAt, rehearsalNow, seatedAt } from './personnelOrder.ts';
import type { CalendarEvent, Contract, Personnel } from '../types.ts';
import { readFileSync } from 'node:fs';

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const p = (id: string, section?: string, seat?: number): Personnel => ({ id, name: `Player, ${id}`, section, seat, status: 'Contracted' });
const people = [p('a', 'Violin 1', 2), p('b', 'Violin 1', 1), p('c', 'Flute', 1), p('d', 'Percussion'), p('e')];

// 1. Stored order wins; unlisted sections follow in score order; the seatless close the list.
const cards = sectionCards(people, [{ name: 'Violin 1', needed: 12 }, { name: 'Viola', needed: 6 }]);
assert(cards.map(c => c.name).join('|') === 'Violin 1|Viola|Flute|Percussion|', `order: ${cards.map(c => c.name).join('|')}`);
assert(cards[0].people.map(x => x.id).join() === 'b,a', 'seats sort inside a section');
assert(fillLabel(cards[0]) === '2/12' && isOpen(cards[0]), 'counted, open');
assert(fillLabel(cards[2]) === '1 seated · chairs needed not set' && !isOpen(cards[2]), 'no count is not open');
assert(fillLabel({ name: 'Tuba', needed: 1, people: [p('x'), p('y')] }) === '2/1 · 1 over', 'over');
assert(!isOpen(cards[4]), 'the unsectioned card has no chairs');

// 2. Nothing stored: the roster's sections join, empty, in score order (Flute before Violin).
const fresh = sectionCards([], undefined, ['Violin 1', 'Flute', 'violin 1 ']);
assert(fresh.map(c => c.name.toLowerCase()).join('|') === 'flute|violin 1', `fresh: ${fresh.map(c => c.name).join('|')}`);
assert(sectionCards([], [{ name: 'Harp' }], ['Flute']).length === 1, 'stored sections replace the roster default');
// 2b. Only an empty section with no chair count comes off a concert, and never the last one (#empty-section).
{
  const list = sectionCards([p('a', 'Flute', 1)], [{ name: 'Flute' }, { name: 'Viola', needed: 6 }, { name: 'Orchestra' }], []);
  assert(list.filter(c => comesOff(c, list)).map(c => c.name).join() === 'Orchestra', 'a seated section and a typed chair count stay');
  const last = sectionCards([], [{ name: 'Orchestra' }], ['Flute']);
  assert(!comesOff(last[0], last), 'the last section stays: an empty list brings the roster sections back');
  const mgr = readFileSync(new URL('./PersonnelManager.tsx', import.meta.url), 'utf8');
  const off = mgr.slice(mgr.indexOf('function takeSectionOff('), mgr.indexOf('async function saveContract('));
  assert(/!loading && !setupLoading && !copyFrom && comesOff\(card, cards\)/.test(mgr) && off.split('saveSections(').length === 3
    && mgr.includes('? () => takeSectionOff(card) : undefined}') && off.includes('cards.filter(c => c.name && c !== card)') && off.includes('[...now.slice(0, gone.at), { name: gone.name }, ...now.slice(gone.at)]') && !/setPrincipal|setConcertChair|saveDoubles|savePartHolder|Contract\(/.test(off),
    'offered only once everything has loaded; taking it off and putting it back write the section list alone');
}

// 3. Seats.
assert(nextSeat([]) === 1 && nextSeat([p('a', 'V', 3), p('b', 'V', 1)]) === 4, 'next seat');
assert(nextSeat([p('d', 'Percussion')]) === undefined, 'percussion stays seatless');
// An empty chair up to the chairs needed is taken first: a sub replacing Oboe 1 is Oboe 1.
assert(nextSeat([p('o2', 'Oboe', 2)], 2) === 1, `a sub replacing Oboe 1 takes chair 1: ${nextSeat([p('o2', 'Oboe', 2)], 2)}`);
assert(nextSeat([p('a', 'V', 1), p('b', 'V', 3)], 4) === 2 && nextSeat([p('a', 'V', 1), p('b', 'V', 2)], 2) === 3, 'the lowest empty chair, else past the last');
// On a concert only its own seats count: a regular who is off it holds no
// chair there, so the sub for the absent Oboe 2 is Oboe 2, not chair 3.
const oboes = [p('o1', 'Oboe', 1), p('o2', 'Oboe', 2)];
assert(nextSeat([oboes[0]], 2, oboes) === 2, `a sub for the absent Oboe 2 takes chair 2: ${nextSeat([oboes[0]], 2, oboes)}`);
assert(nextSeat([], 2, [p('o1', 'Oboe', 1)]) === 1, `a sub for the absent Oboe 1 takes chair 1: ${nextSeat([], 2, [p('o1', 'Oboe', 1)])}`);
assert(nextSeat([p('a', 'Bassoon', 1)], undefined, [p('a', 'Bassoon', 1), p('off', 'Bassoon', 2)]) === 2, 'past the last seat on this concert, not on the roster');
assert(nextSeat([], undefined, [p('d', 'Percussion')]) === undefined, 'a seatless section on the roster stays seatless');
// The roster seat of a player new to the section counts every roster seat
// there, on-concert players' too: a newcomer who takes chair 2 on a concert
// where the usual Flute 2 sits elsewhere does not also take roster seat 2.
const flutes = [p('f1', 'Flute', 1), p('f2', 'Flute', 2)];
assert(rosterSeat(flutes, 2) === 3, `roster seat 2 is held, so the newcomer's usual seat is 3: ${rosterSeat(flutes, 2)}`);
assert(rosterSeat(oboes, 2) === 3, 'the absent Oboe 2 keeps roster seat 2');
assert(rosterSeat([p('f1', 'Flute', 1)], 2) === 2, 'a free seat is the same on the roster and the concert');
assert(rosterSeat([p('d', 'Percussion')], undefined) === undefined && rosterSeat([], 1) === 1, 'seatless stays seatless; an empty section starts at 1');

// 4. This concert's contract: live, calling them, newest.
const concert = { id: 'nyc', date: '2027-01-03', ensembleIds: ['orch'], pieceIds: ['w', 'm'] };
const k = (id: string, extra: Partial<Contract>): Contract => ({
  id, personnelId: 'a', personnelName: 'Player, a', category: 'chair', position: 'Section',
  baseRateCents: 25000, baseRateBasis: 'flat', status: 'Draft', ...extra,
});
const contracts = [
  k('old', { eventIds: ['nyc'], status: 'Void', createdAt: 3 }),
  k('season', { ensembleIds: ['orch'], startDate: '2026-09-01', endDate: '2027-05-31', createdAt: 1 }),
  k('other', { eventIds: ['spring'], createdAt: 4 }),
];
assert(contractFor(contracts, concert, 'a')?.id === 'season', 'a season contract covers the concert; void and other concerts do not');
assert(contractFor(contracts.slice(0, 1), concert, 'a') === undefined, 'voided = off the concert');

// 4a. A concert row's status (#row-status): a newer Draft never hides a signed
// contract, and the three words come from that one contract.
const signed = k('signed', { eventIds: ['nyc'], status: 'Signed', createdAt: 5 });
const later = k('later', { eventIds: ['nyc'], status: 'Draft', createdAt: 9 });
assert(contractFor([later, signed], concert, 'a')?.id === 'signed', 'a signed contract outranks a newer Draft');
assert(contractFor([later, k('sent', { eventIds: ['nyc'], status: 'Sent', createdAt: 2 })], concert, 'a')?.id === 'sent', 'Sent outranks a newer Draft');
assert(contractFor([later, k('d2', { eventIds: ['nyc'], createdAt: 1 })], concert, 'a')?.id === 'later', 'among Drafts, the newest');
const words = (c: Contract | undefined, cents: number[], yes = false) => { const r = rowStatus(c, cents.map(amountCents => ({ amountCents })), yes); return [r.contract, r.paid, r.yes].join('|'); };
assert(words(undefined, []) === 'No contract|Not due|Has not said yes', 'no contract');
assert(words(later, []) === 'Not sent|Not due|Has not said yes', 'a Draft reads Not sent, and owes nothing yet');
assert(words(k('s', { status: 'Sent' }), [], true) === 'Sent|Not due|Said yes', 'Sent is not due; said yes');
assert(words(signed, []) === 'Signed|Unpaid|Has not said yes', 'signed and nothing paid');
assert(words(signed, [10000]) === 'Signed|Part paid|Has not said yes', 'part paid');
assert(words(k('c', { status: 'Countersigned' }), [25000]) === 'Signed by both|Paid|Has not said yes', 'paid in full');
assert(words(k('q', { status: 'Signed', baseRateBasis: 'per-service' }), []) === 'Signed|No total|Has not said yes', 'no total is said, never read as paid');
assert(['No contract', 'Not sent', 'Sent', 'Void', 'Unpaid', 'Part paid', 'No total', 'Has not said yes'].every(rowNeeds)
  && !['Signed', 'Signed by both', 'Paid', 'Not due', 'Said yes'].some(rowNeeds), 'only a word with something to do about it is bold and in color');
{
  // Grant's choice, 2026-12-31: one line of words, in place of the three labelled boxes of 2026-12-20.
  const src = readFileSync(new URL('./PersonnelManager.tsx', import.meta.url), 'utf8');
  const css = readFileSync(new URL('./personnel.css', import.meta.url), 'utf8');
  const row = src.slice(src.indexOf('className="pm-status"'), src.indexOf('</li>', src.indexOf('className="pm-status"')));
  assert(src.includes('rowStatus(') && /label="What the words mean"/.test(src) && src.includes('<WordsBox '), 'the rows read rowStatus and More says what the words mean');
  assert(!/DollarSign|<Check\b|AtSign/.test(src), 'no unlabelled check, dollar or @ on a row');
  assert(/onOpen\(p\.id, 'history'\)\} aria-label=\{`Contract: \$\{st\.contract\}/.test(row) && /onOpen\(p\.id, 'pay'\)\} aria-label=\{`Pay: \$\{st\.paid\}/.test(row)
    && /onOpen\(p\.id, 'info'\)\} aria-label=\{`\$\{st\.yes\}/.test(row), 'contract opens History, pay opens Pay, yes opens Info, each a named button of its own');
  assert(!/<small>/.test(row), 'no column titles: the words stand on their own');
  assert(/\.pm-status \{[^}]*flex-wrap: wrap;/.test(css) && /\.pm-status button \{[^}]*white-space: nowrap;/.test(css), 'the line wraps between two statuses, never inside one');
  assert(/\(pointer: coarse\) \{[^@]*\.pm-status button \{ min-height: 44px; \}/.test(css), 'each status is a 44px tap on a touch screen');
  assert(/email to confirm<\/small>/.test(src) && /no email<\/small>/.test(src), 'an email to see to is words after the name');
}

// 4b. The View menu (#personnel-view): any of the ticks in a group, every group that has one, people counted once.
{
  const v = (o: Partial<PersonnelView>): PersonnelView => ({ ...SHOW_EVERYONE, ...o });
  const is = (...on: ShowOnly[]) => (f: ShowOnly) => on.includes(f);
  assert(inView(SHOW_EVERYONE, 'brass', is()), 'nothing ticked shows everyone');
  assert(inView(v({ show: ['unsigned', 'noemail'] }), 'brass', is('noemail')) && !inView(v({ show: ['unsigned', 'noemail'] }), 'brass', is('unpaid')), 'any of the ticks in a group');
  assert(inView(v({ show: ['unsigned'], parts: ['strings', 'brass'] }), 'brass', is('unsigned'))
    && !inView(v({ show: ['unsigned'], parts: ['strings'] }), 'brass', is('unsigned')) && !inView(v({ show: ['unsigned'], parts: ['brass'] }), 'brass', is()), 'and every group that has one');
  assert(countPeople([{ id: 'a' }, { id: 'b' }, { id: 'a' }]) === 2, 'a player who doubles is one person');
  assert(orchestraPart({ section: 'Violin II', instrument: 'Violin' }) === 'strings' && orchestraPart({ section: 'Piccolo' }) === 'woodwind' && orchestraPart({ section: 'Horn' }) === 'brass'
    && orchestraPart({ section: 'Timpani' }) === 'percussion' && orchestraPart({ section: 'Piano' }) === 'other' && orchestraPart({ section: '' }) === 'other' && orchestraPart({ instrument: 'Harp' }) === 'strings', 'the parts of the orchestra');
  assert(viewLine(SHOW_EVERYONE, 27, 27, 'smith') === '', 'no line while nothing is set');
  assert(viewLine(v({ show: ['noemail', 'unsigned'] }), 5, 27) === 'Showing 5 of 27: contract not signed or no email we can use', viewLine(v({ show: ['noemail', 'unsigned'] }), 5, 27));
  assert(viewLine(v({ show: ['unpaid'], parts: ['brass', 'strings'], list: 'subs' }), 2, 80, 'Lee') === 'Showing 2 of 80: signed and still to pay, on the sub list, in strings or brass, named “Lee”', 'every group is said');
  assert(viewCount(v({ show: ['unpaid', 'open'], parts: ['brass'], list: 'archived' })) === 4, 'the number on the View button');
  const ids = (c: boolean, o: boolean) => showChoices(c, o).map(f => f.id).join();
  assert(ids(true, true) === 'unsigned,unpaid,unconf,noemail,confirm,open,notinvited,invited' && ids(false, true) === 'noemail,confirm,notinvited,invited', 'the choices on a concert and on the whole roster');
  assert(ids(true, false) === 'unsigned,unpaid,unconf,noemail,confirm,open' && ids(false, false) === 'noemail,confirm', 'the sign-in choices are the Owner\'s and Admin\'s only, and nobody else sees an empty group');
  assert(!pickerYear('2027-01-03', '2026-12-31') && pickerYear('2026-05-01', '2026-12-31') && pickerYear('2027-08-01', '2026-12-31'), 'the picker says the year only for another season');

  const src = readFileSync(new URL('./PersonnelManager.tsx', import.meta.url), 'utf8');
  const page = src.slice(src.indexOf('<div className="pm">'), src.indexOf('{open && (\n        <PlayerCard'));
  const menus = page.match(/<PersonnelMenu [\s\S]*?<\/PersonnelMenu>/g) ?? [];
  const outside = menus.reduce((s, m) => s.replace(m, ''), page);
  assert(menus.length === 2, 'two menus: View and More');
  assert(/showChoices\(Boolean\(concert\), office\)\.map/.test(menus[0]) && !/canInvite/.test(outside) && /f\.id === 'notinvited' \? `\$\{canInvite\}/.test(menus[0]), 'the menu asks showChoices with the role, and the invite number is only on a gated choice');
  assert(/concert && office && <MenuAction [^\n]*label="Google Sheet"/.test(menus[1]), 'the Google Sheet is the Owner\'s and Admin\'s');
  assert(['Take Roll', 'Add a person', 'Contract templates', 'Google Sheet', 'Import a spreadsheet', 'What the words mean'].every(w => menus[1].includes(`label="${w}"`)) && !src.includes('dir-fab'), 'every tool is in More, and the round + no longer covers a row');
  assert(/<SheetLink/.test(outside) && /emailsToConfirm > 0/.test(outside) && /to confirm\. <button/.test(outside) && /shownLine && \(/.test(outside) && /Show everyone<\/button>/.test(outside)
    && /Loading the players…/.test(outside) && /Back to the players/.test(outside), 'a sheet problem, emails to confirm, what is hidden, loading and Parts are said on the page, outside the menus');
  const menuSrc = readFileSync(new URL('./PersonnelMenu.tsx', import.meta.url), 'utf8');
  assert(/<div className="dir-fm pm-menuwrap" tabIndex=\{-1\} ref=\{root\}/.test(menuSrc), 'on an iPhone a tapped choice focuses the menu, not the page behind: without that the menu closed and the tick was lost');
  assert(/onKeyDown=\{onArrows\}/.test(menuSrc) && /if \(e\.key !== 'Escape'\) return;[\s\S]*?setRoom\(null\);\s*button\.current\?\.focus/.test(menuSrc) && /addEventListener\('keydown', onKey, true\)/.test(menuSrc), 'arrows move in the menu, and Escape closes it and gives the focus back');
  assert(/bottom < 284\) b\.scrollIntoView/.test(menuSrc), 'on a short screen the button goes up first, so the last line can be reached');
  assert(/scroll-margin-top: 8px/.test(readFileSync(new URL('./personnel.css', import.meta.url), 'utf8')), 'and stops just under the header: the page scrolls in a box that starts below it, so nothing is left for the header here');
  assert(/label=\{set && !onParts \? `View \(\$\{set\}\)` : 'View'\}/.test(page), 'the View button says how many things are set');
  assert(/if \(viewOf !== viewKey\) \{ setViewOf\(viewKey\); setView\(SHOW_EVERYONE\); setSelected\(new Set\(\)\); \}/.test(src), 'another concert starts with everyone shown and nobody ticked');
  assert(/shownSections\(cards, view, has, q \? nameMatches : undefined\)/.test(src) && /viewLine\(view, countPeople\(shownCards\.flatMap\(x => x\.rows\)\)/.test(src), 'the screen shows what the rules say, and counts people');
  assert(/return playerIs\(f, \{ contract: c, payments: c \? paymentsByContract\[c\.id\] \?\? \[\] : \[\], saidYes: saidYes\.has\(p\.id\), contact: contacts\[p\.id\], signIns: /.test(src), 'and asks them about this concert\'s contract');
  assert(/const says = sheetSays\(status, quiet\);\s*return says \? <p className=/.test(src), 'with its box shut the sheet says what sheetSays says');
  assert(/waiting\.every\(/.test(src) && /emailsToConfirm > 0 && !waitingShown && \(/.test(outside) && /setView\(\{ \.\.\.SHOW_EVERYONE, show: \['confirm'\] \}\)/.test(outside), 'emails to confirm stay said until every one of those players is what is shown');
  assert((src.match(/focusOn\('View'\)/g) ?? []).length === 5 && (src.match(/focusOn\('More'\)/g) ?? []).length === 1 && (src.match(/onClose=\{shutBox\}/g) ?? []).length === 2, 'a button that goes away when pressed hands the focus to View or More');
}

// 4e. First name and Last name boxes, and the search (#two-names).
{
  const join = (f: string, l: string, want: string) => {
    const got = joinName(f, l);
    assert(got === want, `"${f}" + "${l}" is stored "${want}", got "${got}"`);
    const back = parseName(got);
    assert(joinName(back.first, back.last) === got, `and "${got}" comes back from the boxes unchanged`);
  };
  join('Ana', 'Ochoa Rojas', 'Ochoa Rojas, Ana');
  join('  Ana  Maria ', ' Ochoa   Rojas ', 'Ochoa Rojas, Ana Maria');
  join('', 'Zola', 'Zola'); join('Zola', '', 'Zola');
  join('Ana,', 'Ochoa,', 'Ochoa, Ana'); join('Sam', 'King, Jr.', 'King Jr., Sam'); join('Jr., Sam', 'King', 'King, Jr., Sam');
  join('Kay Zeller', '', 'Zeller, Kay'); join('', 'Zeller, Kay', 'Zeller, Kay');
  join(' ', ' , ', '');
  assert(nameRefusal(' ', ',') !== '' && nameRefusal('', 'Ochoa Rojas') !== '', 'no name, or a last name the Hub would read back wrong, is refused');
  assert([['', 'Zola'], ['Zola', ''], ['Ana', 'Ochoa Rojas'], ['', 'Zeller, Kay']].every(([f, l]) => !nameRefusal(f, l)), 'and every other name is taken');
  const dvo = { name: 'Dvořák, Zoë Ann', preferredName: 'Zee' };
  for (const q of ['zoe', 'DVORAK', 'Dvořák', 'zoe dvorak', 'dvorak zoe', 'Dvorak, Zoe', 'ann dvorak', 'zee', ' dvo  zo ']) assert(nameFound(dvo, q), `"${q}" finds them`);
  assert(nameFound({ name: 'Zoë Dvořák' }, 'dvorak zoe') && !nameFound(dvo, 'zoe smith'), 'either way it is stored, and every word counts');
}

// 4f. Instruments are picked from a list (#instrument-list).
{
  // Every built-in name ranks as itself and is handed its own parts and no one else's.
  // The pairs are the two partIsMine leaves together on purpose: a key is no
  // instrument (#288), and the keyboard player plays both.
  const shared = new Set(['Clarinet|E-flat Clarinet', 'E-flat Clarinet|Clarinet', 'Piano|Celesta', 'Celesta|Piano']);
  const fam: [string, string][] = [['Piccolo', 'woodwind'], ['Horn', 'brass'], ['Timpani', 'percussion'], ['Harp', 'strings'], ['Harpsichord', 'rhythm'], ['Violin', 'strings']];
  let family = '';
  for (const a of INSTRUMENTS) {
    assert(scoreOrderRank(a) < 500, `${a} has a place in score order`);
    family = fam.find(f => f[0] === a)?.[1] ?? family;
    assert(instrumentFamily(a) === family, `${a} is ${family}, got ${instrumentFamily(a)}`);
    assert(partIsMine({ label: a }, { instrument: a }), `${a} is handed its own part`);
    for (const b of INSTRUMENTS) if (a !== b && !shared.has(`${a}|${b}`)) assert(!partIsMine({ label: a }, { instrument: b }), `a ${b} player is not handed the ${a} part`);
  }
  const base = instrumentChoices([]);
  assert(JSON.stringify([...base].sort()) === JSON.stringify([...INSTRUMENTS].sort()) && base.every((x, i) => !i || scoreOrderRank(base[i - 1]) <= scoreOrderRank(x)), 'every built-in name once, in score order');

  const list = instrumentChoices(['Violins', ' oboe ', 'Heckelphone', 'heckelphones', 'Flugelhorn', '', ' ']);
  assert(list.length === base.length + 2 && list.includes('Heckelphone') && list.includes('Flugelhorn'), 'what the roster holds joins the list, once, and never a repeat');
  assert(list.indexOf('Flugelhorn') < list.indexOf('Trombone') && list[list.length - 1] === 'Heckelphone', 'in score order, an unknown one last');
  const own = instrumentChoices(['violin '], ['violin ', 'Clarinet, Bass', '']);
  assert(own.includes('violin ') && own.includes('Clarinet, Bass') && own.includes('Violin') && !own.includes(''), 'what this person holds is there exactly as stored');

  const had = (t: string, want: string) => { const r = newInstrument(t, list); assert('had' in r && r.had && r.name === want, `"${t}" is ${want} already: ${JSON.stringify(r)}`); };
  had('violins', 'Violin'); had('  DOUBLE   basses', 'Double Bass'); had('Píccolo', 'Piccolo'); had('bassclarinet', 'Bass Clarinet'); had('E♭ Clarinet', 'E-flat Clarinet'); had('HECKELPHONES', 'Heckelphone');
  const near = (t: string, want: string) => { const r = newInstrument(t, list); assert('near' in r && r.near.includes(want), `"${t}" asks about ${want}: ${JSON.stringify(r)}`); };
  near('Clarinett', 'Clarinet'); near('Basoon', 'Bassoon'); near('Contrabasson', 'Contrabassoon'); near('French Horn', 'Horn'); near('Violoncello', 'Cello'); near('Contrabass', 'Double Bass'); near('Eb Clarinet', 'E-flat Clarinet'); near('Violin II', 'Violin');
  assert(JSON.stringify(newInstrument(' theremin ', list)) === '{"name":"Theremin","had":false}', 'a new one is trimmed and added');
  for (const bad of ['123-45-6789', '12-3456789', '', ' . ', 'Flute, Piccolo', 'Violin 1']) assert('refused' in newInstrument(bad, list), `"${bad}" is refused`);

  const form = readFileSync(new URL('./PersonnelForm.tsx', import.meta.url), 'utf8');
  assert(/<InstrumentFields/.test(form) && /instrument: form\.instrument,\n\s*doubles: form\.doubles,/.test(form) && /if \(adding\?\.text\.trim\(\)\) return NOT_ADDED;/.test(form),
    'the form picks from the list, saves what was picked as it is, and Save waits for a typed new one');
}

// 4d. Select all and the ways to arrange people (#select-all).
{
  const row = (id: string, name: string, section: string, seat?: number, more: Partial<SeatRow> = {}): SeatRow => ({ id, name, section, seat, status: 'Contracted', ...more });
  // Kay plays Flute 1 and doubles on Piccolo: two rows, one person.
  const cards: SectionCard[] = [
    { name: 'Flute', needed: 2, people: [row('kay', 'Kay Zeller', 'Flute', 1, { principal: true }), row('abe', 'Abe Young', 'Flute', 2)] },
    { name: 'Piccolo', people: [row('kay', 'Kay Zeller', 'Piccolo', undefined, { extraSeat: 2 })] },
    { name: '', people: [row('bea', 'Bea Adler', '')] },
  ];
  const before = JSON.stringify(cards);
  const all = cards.map(card => ({ card, rows: card.people }));
  const st: Record<string, { contract: string; paid: string }> = { kay: { contract: 'Signed', paid: 'Paid' }, abe: { contract: 'Not sent', paid: 'Not due' }, bea: { contract: 'Signed', paid: 'Unpaid' } };
  const status = (id: string) => ({ ...st[id], yes: 'Said yes' }) as ReturnType<typeof rowStatus>;
  const show = (how: Parameters<typeof arranged>[0], from = all) => arranged(how, from, cards, status).map(c => `${c.title}: ${c.rows.map(r => r.id).join()}`).join(' | ');
  assert(ARRANGE.map(a => a.label).join() === 'By section,A to Z, last name,A to Z, first name,By contract,By pay' && ARRANGE.filter(a => !a.on).map(a => a.id).join() === 'section,az,first', 'five ways on a concert, three on the whole roster');
  assert(show('section') === 'Flute: kay,abe | Piccolo: kay | Podium, staff & unsectioned: bea', `by section nothing moves: ${show('section')}`);
  assert(show('az') === 'Everyone, A to Z: bea,abe,kay', `A to Z is by last name, a doubler once: ${show('az')}`);
  assert(show('first') === 'Everyone, A to Z by first name: abe,bea,kay', `and by first name: ${show('first')}`);
  assert(show('contract') === 'Not sent: abe | Signed: bea,kay', `by contract, in the order things happen, no empty card: ${show('contract')}`);
  assert(show('pay') === 'Unpaid: bea | Not due: abe | Paid: kay', `by pay: ${show('pay')}`);
  const az = arranged('az', all.slice(1, 2), cards, status);
  assert(az[0].rows[0].where === 'Flute 1 · Principal, Piccolo' && az[0].rows.length === 1, `every section and chair is said, one hidden by View included: ${az[0].rows[0].where}`);
  assert(arranged('pay', [], cards, status).length === 0, 'nobody shown, no card');
  assert(JSON.stringify(cards) === before, 'arranging people writes no chair');
  // Every word rowStatus() can say has a card, or a person would be on the screen in one arrangement and not in another.
  const said = new Set<string>();
  for (const s of [undefined, 'Draft', 'Sent', 'Signed', 'Countersigned', 'Void'] as const) for (const basis of ['flat', 'per-service'] as const) for (const paid of [0, 100, 5000]) {
    const c = s && { id: 'k', personnelId: 'x', personnelName: 'x', category: 'chair', position: 'x', status: s, baseRateCents: 5000, baseRateBasis: basis } as Contract;
    const r = rowStatus(c, paid ? [{ id: 'pay', contractId: 'k', amountCents: paid } as never] : [], false);
    assert(CONTRACT_ORDER.includes(r.contract) && PAY_ORDER.includes(r.paid), `no card for ${r.contract} or ${r.paid}`);
    said.add(r.contract).add(r.paid);
  }
  assert(said.size === CONTRACT_ORDER.length + PAY_ORDER.length, `every card can be reached: ${[...said].join()}`);

  // Ticks are by id: a doubler's two rows tick together and count once.
  const ids = [...new Set(all.flatMap(x => x.rows.map(r => r.id)))];
  const ticked = withTicks(new Set(), ids, true);
  assert(ticked.size === 3 && tickState(ids, ticked) === 'all', 'Select all ticks each person once');
  const less = withTicks(ticked, ['abe'], false);
  assert(tickState(ids, less) === 'some' && tickState(['kay'], less) === 'all' && tickState(ids, new Set()) === 'none' && ticked.size === 3, 'one left out is a dash, not a tick');
  assert([...withTicks(new Set(['gone']), ['abe'], false)].join() === 'gone', 'clearing what is shown leaves a tick that is not shown');
  assert(selectedWords(['kay', 'abe', 'bea'], new Set(['kay'])) === '3 selected (2 not on screen)' && selectedWords(['kay'], new Set(['kay'])) === '1 selected', 'a ticked person who is not on the screen is counted');

  const src = readFileSync(new URL('./PersonnelManager.tsx', import.meta.url), 'utf8');
  const tickAll = readFileSync(new URL('./TickAll.tsx', import.meta.url), 'utf8');
  const form = readFileSync(new URL('./ContractForm.tsx', import.meta.url), 'utf8');
  assert(/indeterminate = /.test(tickAll) && /tickState\(/.test(tickAll), 'part ticked is the box\'s own dash, which VoiceOver reads');
  assert(/const shownIds = \[\.\.\.new Set\(/.test(src) && /<TickAll id="pm-all" ids=\{shownIds\}/.test(src), 'Select all is the people on the screen, once each');
  assert(/const chosen = personnel\.filter\(p => selected\.has\(p\.id\)\)/.test(src) && /people=\{chosen\}/.test(src), 'the bar acts on people, never on rows');
  assert(/checked=\{form\.eventIds\.length === 0\} onChange=\{everyCall\}/.test(form) && /const everyCall = \(\) => setForm\(f => \(\{ \.\.\.f, eventIds: \[\],/.test(form), 'every call in the dates stores no list, so a call added later counts');
  assert(/await latest\.current\.inviteOne\(now\)/.test(src) && /if \(inviteRunning\) \{/.test(src), 'an invitation is judged when its turn comes, and one run goes out at a time');
  assert(/inviteList\(invitees\.filter\(p => !draftWaits\(p\)\)/.test(src), 'one who waits on a Draft does not hold an address someone else could be invited at');
  assert(/chosen=\{new Set\(chosen\.map\(p => p\.id\)\)\}/.test(src), 'Lists and export is about people who are still there');
}

// 4c. Who the ticks find, which cards stay, and what the page says of the sheet (#personnel-view).
{
  const base = { payments: [], saidYes: false, signIns: [] };
  const c = (status: Contract['status']) => k('c', { status, eventIds: ['nyc'] });
  const is = (f: ShowOnly, o: Partial<PlayerFacts>) => playerIs(f, { ...base, ...o });
  assert(is('unsigned', {}) && is('unsigned', { contract: c('Sent') }) && !is('unsigned', { contract: c('Signed') }), 'not signed: none, Draft, Sent');
  assert(is('unpaid', { contract: c('Signed') }) && is('unpaid', { contract: c('Signed'), payments: [{ amountCents: 100 }] }) && !is('unpaid', { contract: c('Signed'), payments: [{ amountCents: 25000 }] }) && !is('unpaid', { contract: c('Sent') }) && !is('unpaid', {}), 'still to pay: signed, and not paid in full');
  assert(is('unconf', {}) && !is('unconf', { saidYes: true }), 'has not said yes');
  assert(is('noemail', {}) && !is('noemail', { contact: { id: 'a', email: 'a@example.org' } }), 'no email');
  assert(is('confirm', { contact: { id: 'a', email: 'a@example.org', emailFromSheet: 'b@example.org' } }) && !is('confirm', { contact: { id: 'a', email: 'a@example.org' } }), 'email to confirm');
  assert(is('notinvited', {}) && !is('notinvited', { signIns: [{}] }) && is('invited', { signIns: [{}] }) && !is('invited', { signIns: [{ passwordSet: true }] }) && !is('invited', {}), 'not invited; invited and not signed in');

  const seat = (id: string, section: string, status: Personnel['status'] = 'Contracted') => ({ id, name: id, section, status, ensembleIds: [] }) as SeatRow;
  const cards: SectionCard[] = [
    { name: 'Violin I', needed: 2, people: [seat('a', 'Violin I'), seat('b', 'Violin I', 'SubList')] },
    { name: 'Horn', needed: 2, people: [seat('h', 'Horn')] }, { name: 'Harp', needed: 1, people: [] }, { name: 'Tuba', people: [] },
  ];
  const see = (o: Partial<PersonnelView>, has: (p: SeatRow, f: ShowOnly) => boolean = () => false, m?: (p: SeatRow) => boolean) =>
    shownSections(cards, { ...SHOW_EVERYONE, ...o }, has, m).map(x => `${x.card.name}:${x.rows.map(r => r.id).join('')}`).join(' ');
  assert(see({}) === 'Violin I:ab Horn:h Harp: Tuba:', see({}));
  assert(see({ parts: ['strings'] }) === 'Violin I:ab Harp:', `an empty string section stays with Strings ticked: ${see({ parts: ['strings'] })}`);
  assert(see({ show: ['unconf'] }, p => p.id === 'h') === 'Horn:h', 'a "Show only" tick leaves no empty card');
  assert(see({ show: ['open'] }) === 'Horn:h Harp:', `open chairs: ${see({ show: ['open'] })}`);
  assert(see({ show: ['open'], parts: ['brass'] }) === 'Horn:h' && see({ list: 'subs' }) === 'Violin I:b' && see({}, undefined, p => p.id === 'a') === 'Violin I:a', 'parts, the sub list and the search narrow it too');

  const says = (note: string, o: { ok?: boolean; problems?: number; quiet?: string } = {}) =>
    sheetSays({ at: 0, ok: o.ok ?? true, note, problems: Array.from({ length: o.problems ?? 0 }, () => ({ row: 2, why: 'x' })) }, o.quiet ?? '');
  assert(says('Up to date. 27 players on the tab.') === '' && says('Took 2 changes from the sheet. 27 players on the tab.') === '' && sheetSays(undefined, '') === '', 'a plain good pass says nothing');
  assert(says('Up to date. 27 players on the tab. A deleted row voided the signed contract of Ann Example.') === 'A deleted row voided the signed contract of Ann Example.', 'a voided contract is on the page');
  assert(says('Up to date. 27 players on the tab. 2 values the Hub cannot take were put back (a tax ID\'s shape, a word in Seat).') === '2 values the Hub cannot take were put back.', 'a refusal is on the page, in short');
  assert(says('The sheet is not shared with the Hub.', { ok: false }) === 'The Google Sheet has a problem: The sheet is not shared with the Hub.', 'a problem');
  const quiet = quietWords(1, QUIET_MS * 2, () => '3:05 PM');
  assert(says('Up to date. 27 players on the tab.', { quiet }) === `${QUIET_LEAD} not checked in since 3:05 PM.` && says(`Up to date. 27 players on the tab.${quiet}`) === `${QUIET_LEAD} not checked in since 3:05 PM.`, 'gone quiet, from the pass or between passes');
  assert(says('Up to date. 27 players on the tab.', { problems: 1 }) === 'The Google Sheet has 1 note to read.' && says('Up to date. 27 players on the tab.', { problems: 2 }).includes('2 notes'), 'notes on its rows: some are only news, so never "left alone"');
  // The real words end their counts the way sheetSays() reads them.
  const notes = readFileSync(new URL('../../../functions/src/sheetNotes.ts', import.meta.url), 'utf8');
  assert((notes.match(/ on the tab\.`;/g) ?? []).length === 2, 'both status lines end their counts with "on the tab."');
}
assert(usualFeeCents([k('1', {}), k('2', {}), k('3', { baseRateCents: 32000 })]) === 25000, 'usual fee');
assert(usualFeeCents([k('1', {}), k('2', { baseRateBasis: 'per-service' }), k('3', { baseRateBasis: 'per-service' })]) === undefined, 'one flat fee among per-service contracts pre-fills nothing');
assert(usualFeeCents([k('1', {}), k('2', { baseRateBasis: 'per-service' })]) === undefined, 'half is not most');

// 4b. A call that reaches nobody says so (#reach), through calledIds alone:
//     the season contract the contract form makes (no service ticked, no
//     ensemble), a season with no service in its dates, and a service saved
//     for no ensemble ("None, for everyone"). Never said of a void contract or
//     a cancelled service, and never when a concert-only contract reaches the
//     rehearsal before it. A cancelled service calls nobody on either side, so
//     a contract whose every service is cancelled says that.
const cal = [
  { id: 'reh', date: '2026-12-30', ensembleIds: ['orch'], type: 'Rehearsal' as const },
  { id: 'nyc', date: '2027-01-03', ensembleIds: ['orch'], type: 'Concert' as const },
  { id: 'party', date: '2027-01-03', ensembleIds: [] as string[], type: 'Event' as const },
];
const bare = k('bare', { startDate: '2026-12-01', endDate: '2027-06-30' });
assert(contractReachNote(bare, cal)?.includes('names no call,'), 'a form-made season contract calls them to nothing, and says so');
assert(contractReachNote(k('summer', { ensembleIds: ['orch'], startDate: '2027-07-01', endDate: '2027-08-31' }), cal)?.includes('to nothing on the calendar'), 'a season with nothing in its dates says so');
assert(contractReachNote(k('gone', { eventIds: ['deleted'] }), cal)?.includes('to nothing on the calendar'), 'a contract naming only a service that is gone says so');
assert(contractReachNote(contracts[1], cal) === null, 'a season contract with services in its dates is quiet');
assert(contractReachNote(k('nyc-only', { eventIds: ['nyc'] }), cal) === null, 'a concert contract is quiet');
assert(contractReachNote({ ...bare, status: 'Void' }, cal) === null, 'a void contract is quiet');
{
  const off = cal.map(e => (e.id === 'party' ? e : { ...e, status: 'Cancelled' as const }));
  assert(contractReachNote(k('nyc-off', { eventIds: ['nyc'] }), off) === 'Every call on this contract is cancelled.', 'a contract whose every service is cancelled says so');
  assert(contractReachNote(k('nyc-half', { eventIds: ['nyc'] }), [{ ...cal[0], status: 'Cancelled' as const }, cal[1]]) === null, 'one live service on it is enough');
}
// 4c. A contract's own calls (#contract-calls): calledIds given the events, in
//     the order they happen, a concert contract's rehearsal included, a
//     cancelled call kept, a Void contract none.
{
  const cal2 = [cal[1], { ...cal[0], startTime: '19:00' }, cal[2], { id: 'reh2', date: '2026-12-30', ensembleIds: ['orch'], type: 'Rehearsal' as const, startTime: '10:00', status: 'Cancelled' as const }];
  const ids = (c: Contract) => contractCalls(c, cal2).map(e => e.id).join();
  assert(ids(k('nyc-only', { eventIds: ['nyc'] })) === 'reh2,reh,nyc', `a concert contract lists its rehearsals (a cancelled one too) and the concert, by time: ${ids(k('nyc-only', { eventIds: ['nyc'] }))}`);
  assert(ids(k('party', { eventIds: ['party'] })) === 'party', 'a named service alone');
  assert(ids(k('void', { eventIds: ['nyc'], status: 'Void' })) === '', 'a void contract lists none');
  assert(ids(bare) === '', 'a contract naming nothing lists nothing');
}
assert(serviceReachNote(contracts, cal[2], cal)?.includes('no orchestra picked'), 'a service for no ensemble reaches no player, and says so');
assert(serviceReachNote([k('p', { eventIds: ['party'] })], cal[2], cal) === null, 'unless a contract names it');
assert(serviceReachNote([bare], cal[1], cal)?.includes('no contract covers it'), 'a concert nobody is contracted for says so');
assert(serviceReachNote([k('nyc-only', { eventIds: ['nyc'] })], cal[0], cal) === null, 'the rehearsal before a contracted concert is called (calledIds given the events)');
assert(serviceReachNote([], { ...cal[1], status: 'Cancelled' }, cal) === null, 'a cancelled service is quiet');

// 5. A name in the Email column, and the guard.
assert(usableEmail('ada.whitlock@example.org') && !usableEmail('Ada Whitlock') && !usableEmail(''), 'usable email');
assert(refusedCell('123-45-6789') && refusedCell('12-3456789') && !refusedCell('555-0100') && !refusedCell('@ada'), 'tax-id guard');

// 6. Parts follow section and seat, in program order.
const pieces = [
  { id: 'm', title: 'March', memberParts: [{ label: 'Violins I', role: 'part' as const, path: '', sha256: '' }, { label: 'Flute 2', role: 'part' as const, path: '', sha256: '' }] },
  { id: 'w', title: 'Waltz', memberParts: [{ label: 'Score', role: 'score' as const, path: '', sha256: '' }, { label: 'Violins I', role: 'part' as const, path: '', sha256: '' }] },
  { id: 'z', title: 'Not on it', memberParts: [{ label: 'Violins I', role: 'part' as const, path: '', sha256: '' }] },
];
assert(partsFor(pieces, concert, [{ section: 'Violin 1', seat: 3 }]).map(x => x.piece).join() === 'Waltz,March', 'violin parts, program order');
assert(partsFor(pieces, concert, [{ section: 'Flute', seat: 2 }]).map(x => x.label).join() === 'Flute 2', 'flute 2 by seat');
assert(partsFor(pieces, concert, [{ section: 'Flute', seat: 1 }]).length === 0, 'flute 1 gets no flute 2 part');

// 7. Doubling (#doubling): Mia sits on Piccolo and also on Flute. She is one
//    person and fills a chair in each section; her pay is her fee plus one
//    Doubling line, and cartage is its own line.
const mia = p('mia', 'Piccolo', 1);
const rows = seatRows([mia, p('ann', 'Flute', 1)], [{ personnelId: 'mia', n: 2, section: 'Flute', seat: 2 }, { personnelId: 'gone', n: 2, section: 'Flute' }]);
const dc = sectionCards(rows, [{ name: 'Piccolo', needed: 1 }, { name: 'Flute', needed: 2 }]);
assert(fillLabel(dc[0]) === '1/1' && fillLabel(dc[1]) === '2/2', `a doubler fills a chair in each section: ${dc.map(fillLabel)}`);
assert(dc[1].people.map(x => `${x.id}${x.extraSeat ?? ''}`).join() === 'ann,mia2', 'her Flute row is marked as her second seat, in seat order');
assert(rows.length === 3, 'an extra seat for someone not on the concert shows nowhere');
// A double counts in the section the player sits in on this concert, once:
// an extra seat in their own section, or a second one in a section they
// already double in (any case), adds no second chair there (#doubling).
const twice = seatRows([mia, p('ann', 'Flute', 1)], [
  { personnelId: 'mia', n: 2, section: ' piccolo ', seat: 2 }, { personnelId: 'mia', n: 3, section: 'Flute', seat: 2 }, { personnelId: 'mia', n: 4, section: 'FLUTE', seat: 3 },
]);
const tc = sectionCards(twice, [{ name: 'Piccolo', needed: 1 }, { name: 'Flute', needed: 2 }]);
assert(twice.length === 3 && fillLabel(tc[0]) === '1/1' && fillLabel(tc[1]) === '2/2' && tc[1].people.map(x => `${x.id}${x.extraSeat ?? ''}`).join() === 'ann,mia3',
  `a doubler is one chair per section she sits in, never two in one: ${tc.map(fillLabel)}`);
assert(sectionDoublers([{ personnelId: 'mia', section: ' flute ' }, { personnelId: 'zed', section: 'Oboe' }], 'Flute').has('mia') && sectionDoublers([{ personnelId: 'mia', section: 'Flute' }], ' ').size === 0
  && sectionDoublers(undefined, 'Flute').size === 0, 'a section message reaches who doubles in it, any case');
const nextCal = [
  { id: 'r', date: '2027-01-08', ensembleIds: [], type: 'Rehearsal' as const }, { id: 'x', date: '2027-01-09', ensembleIds: [], type: 'Concert' as const, status: 'Cancelled' as const },
  { id: 'late', date: '2027-01-10', ensembleIds: [], type: 'Concert' as const, startTime: '19:30' }, { id: 'early', date: '2027-01-10', ensembleIds: [], type: 'Concert' as const, startTime: '15:00' },
  { id: 'past', date: '2027-01-01', ensembleIds: [], type: 'Concert' as const },
];
assert(nextConcert(nextCal, '2027-01-05')?.id === 'early' && nextConcert(nextCal, '2027-01-11') === undefined, 'the next concert: not cancelled, from today, earliest first');
// The roll says the chair a player has at that call: the concert's own, and at a rehearsal the next concert's (Jan 2027, #hub-check).
{
  const at = (call: Parameters<typeof seatedAt>[1]) => seatedAt([{ id: 'a', section: 'Flute', seat: 1 }, { id: 'b', section: 'Flute', seat: 2 }], call,
    [{ id: 'c', type: 'Concert', date: '2027-01-09', ensembleIds: ['o'] }], [{ id: 'c', principals: [{ section: 'Flute', personnelId: 'b' }] }]).map(p => p.seat).join();
  assert(at({ id: 'c', type: 'Concert', date: '2027-01-09', ensembleIds: ['o'] }) === '2,1' && at({ id: 'r', type: 'Rehearsal', date: '2027-01-08', ensembleIds: ['o'] }) === '2,1'
    && at({ id: 'r', type: 'Rehearsal', date: '2027-01-10', ensembleIds: ['o'] }) === '1,2' && at({ id: 'r', type: 'Rehearsal', date: '2027-01-08', ensembleIds: ['other'] }) === '1,2',
  'a call seats its players as its concert does, and as the roster does when no concert follows');
}
// The reader's Rehearsal panel (#rehearsal-panel): the rehearsal going on, which may run over, else the next one.
{
  const day = (id: string, date: string, startTime?: string, endTime?: string) => ({ id, date, startTime, endTime });
  const list = [day('b', '2027-01-09', '14:00', '16:00'), day('a', '2027-01-09', '10:00', '12:30'), day('d', '2027-01-10', '19:00', '21:30'), day('old', '2027-01-08', '19:00', '21:30')];
  const on = (now: string, today = '2027-01-09', from = list) => rehearsalNow(from, today, now)?.id;
  assert(on('08:00') === 'a' && on('10:30') === 'a' && on('13:29') === 'a' && on('13:30') === 'b', 'the first rehearsal stays an hour past its end, then the next one comes');
  assert(on('16:59') === 'b' && on('17:00') === 'd' && on('22:30', '2027-01-10') === undefined, 'the last of the day gives way to the next day, and after the last there is none');
  assert(on('12:10', '2027-01-09', [day('a', '2027-01-09', '10:00', '12:00'), day('b', '2027-01-09', '12:10', '14:00')]) === 'b', 'one that has started takes over from one running over');
  const both = [day('full', '2027-01-09', '10:00', '13:00'), day('sec', '2027-01-09', '11:00', '11:30'), day('tom', '2027-01-10', '10:00', '13:00')];
  assert(['10:30', '12:30', '12:59', '13:30'].every(t => on(t, '2027-01-09', both) === 'full') && on('14:00', '2027-01-09', both) === 'tom', 'a shorter one inside a longer one does not end the longer');
  const lap = [day('sec', '2027-01-09', '18:00', '20:00'), day('full', '2027-01-09', '19:45', '22:00')];
  assert(on('19:50', '2027-01-09', lap) === 'sec' && on('20:00', '2027-01-09', lap) === 'full' && on('22:30', '2027-01-09', lap) === 'full', 'one that began before another ended takes over when that one ends');
  // Any day of up to four calls, at any time: while one is going on, the answer is one that is going on.
  const hm = (n: number) => `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`;
  for (let seed = 1, n = 0; n < 4000; n++) {
    const r = (k: number) => (seed = (seed * 48271) % 2147483647) % k;
    const calls = Array.from({ length: 1 + r(4) }, (_, i) => { const s = 480 + 15 * r(40); return day(`c${i}`, '2027-01-09', hm(s), hm(s + 15 * (1 + r(16)))); });
    const t = hm(480 + 5 * r(190)), live = calls.filter(c => c.startTime! <= t && t < c.endTime!).map(c => c.id);
    assert(!live.length || live.includes(on(t, '2027-01-09', calls) ?? ''), `at ${t} the answer is going on: ${JSON.stringify(calls)}`);
  }
  const photo = [day('photo', '2027-01-09'), day('dress', '2027-01-09', '19:00', '22:00')];
  assert(on('09:00', '2027-01-09', photo) === 'dress' && on('18:45', '2027-01-09', photo) === 'dress' && on('09:00', '2027-01-08', photo) === 'dress', 'one with no time gives way to the one that has a time, that day and the day before');
  assert(on('23:30', '2027-01-09', [day('late', '2027-01-09', '21:00', '00:30')]) === 'late', 'one that ends past midnight is still on');
  assert(isRehearsal({ type: 'Sectional', status: 'Scheduled' }) && !isRehearsal({ type: 'Event', status: 'Scheduled' }) && !isRehearsal({ type: 'Concert', status: 'Scheduled' }) && !isRehearsal({ type: 'Rehearsal', status: 'Cancelled' }), 'rehearsals and sectionals only, and none that is cancelled');
  assert(on('20:00', '2027-01-09', [day('x', '2027-01-09')]) === 'x' && on('23:59', '2027-01-09', [day('x', '2027-01-09', '21:00', '23:30')]) === 'x', 'no end time lasts the day, and a late one does not wrap past midnight');
  // Who is there, as the roll lists them: called by contract, archived left out, in score order, at the concert's chair.
  const P = (id: string, section: string, seat: number, more = {}) => ({ id, name: id, section, instrument: section, seat, status: 'Contracted', ensembleIds: ['o'], ...more }) as Parameters<typeof peopleAt>[2][number];
  const people = [P('vln', 'Violin I', 1), P('fl2', 'Flute', 2), P('fl1', 'Flute', 1), P('gone', 'Oboe', 1, { status: 'Inactive' })];
  const call = { id: 'r', type: 'Rehearsal' as const, date: '2027-01-08', ensembleIds: ['o'] }, show = { id: 'c', type: 'Concert' as const, date: '2027-01-09', ensembleIds: ['o'] };
  const paper = (...ids: string[]) => ids.map(id => ({ id: `k-${id}`, personnelId: id, status: 'Signed', scope: 'per-service', eventIds: ['c'], category: 'chair' })) as unknown as Parameters<typeof peopleAt>[3];
  const ids = (contracts: Parameters<typeof peopleAt>[3], everyone = false) => peopleAt(call, [show], people, contracts, [{ id: 'c', principals: [{ section: 'Flute', personnelId: 'fl2' }] }], everyone).map(p => p.id).join();
  assert(ids(paper('vln', 'fl1', 'fl2', 'gone')) === 'fl2,fl1,vln' && ids(paper('vln')) === 'vln', `a rehearsal has the people its concert's contracts call: ${ids(paper('vln', 'fl1', 'fl2', 'gone'))}`);
  const off = { ...show, id: 'c2', date: '2027-01-16', status: 'Cancelled' as const }, twice = [{ ...paper('vln')[0], eventIds: ['c', 'c2'] }] as Parameters<typeof peopleAt>[3];
  assert(peopleAt(call, [show, off], people, twice, []).map(p => p.id).join() === 'vln', 'a contract that also names a cancelled concert still calls its player to this rehearsal');
  assert(ids([]) === 'fl2,fl1,vln' && ids(paper('vln'), true) === 'fl2,fl1,vln', 'with no contracts on it, or everyone asked for, the orchestra');
}
assert(nextSeat(dc[1].people) === 3, 'the next Flute chair counts her');
assert(nextDoubleN([{ personnelId: 'mia', n: 2, section: 'Flute' }, { personnelId: 'x', n: 7, section: 'Oboe' }], 'mia') === 3 && nextDoubleN([], 'mia') === 2, 'n counts per person, from 2');
assert(seatRowId('mia', 2) === 'mia#2' && ownerOf('mia#2') === 'mia' && ownerOf('mia') === 'mia' && seatN('mia#2') === 2 && isExtraSeat('mia#2') && !isExtraSeat('mia'), 'row ids');
let lines = withDoubling(undefined, 2, 'Flute', 5000);
lines = withCartage(lines, 4000);
const mk = { baseRateCents: 25000, baseRateBasis: 'flat' as const, lineItems: [...lines, { id: 'mi', type: 'Mileage', amountCents: 1000, basis: 'one-time' as const }] };
assert(playingFeeCents(mk, [2], true) === 26000, `first row Pay = fee + mileage, without doubling or cartage: ${playingFeeCents(mk, [2], true)}`);
assert(playingFeeCents(mk, [2], false) === 30000, 'no Cartage column: cartage stays in Pay');
assert(playingFeeCents(mk, [], true) === 31000, 'a doubling line with no seat stays in Pay, never lost');
assert(cartageCents(withCartage(lines, 4500)) === 4500 && withCartage(lines, 4500).length === 2, 'cartage changes in place');
assert(!withCartage(lines, 0).some(l => l.type === 'Cartage') && !withDoubling(lines, 2, '', 0).some(l => l.type === 'Doubling'), '0 removes the line');
assert(!cartageIsOneAmount([...lines, { id: 'c2', type: 'Cartage', amountCents: 100, basis: 'one-time' }]), 'two cartage lines are not one amount');

// Part book (#part-books): my parts in program order, a TACET page where a tacet
// piece falls; a piece with nothing for me is skipped; TACET pages alone are no book.
const prog = [
  { id: 'ov', title: 'Overture' }, { id: 'ch', title: 'Choral Pieces', composer: 'Various', tacet: true },
  { id: 'wz', title: 'Waltz' }, { id: 'mr', title: 'March' }, { id: 'gs', title: 'Gospel', tacet: true },
];
const shown = (book: BookEntry<string>[]) => book.map(e => ('part' in e ? `${e.pieceTitle}:${e.part}` : `TACET ${e.pieceTitle}`)).join('|');
const mine = new Map([['wz', ['Flute 1']], ['ov', ['Flute 1', 'Flute 2']]]);
assert(shown(partBookEntries(prog, mine)) === 'Overture:Flute 1|Overture:Flute 2|TACET Choral Pieces|Waltz:Flute 1|TACET Gospel', `book: ${shown(partBookEntries(prog, mine))}`);
assert(partBookEntries(prog, new Map()).length === 0, 'TACET pages alone are no book');
assert(shown(partBookEntries([prog[1], prog[2]], new Map([['ch', ['Flute 1']], ['wz', ['Flute 1']]]))) === 'TACET Choral Pieces|Waltz:Flute 1', 'tacet wins over a stray part');

// An email from the sheet that nobody has confirmed (#sheet-email) is never
// invited, and neither is the Hub's old address while one waits beside it.
{
  const contacts = {
    ok: { email: 'ok@example.org' },
    onlySheet: { emailFromSheet: 'typo@exmaple.org' },
    both: { email: 'old@example.org', emailFromSheet: 'new@example.org' },
    settled: { email: 'same@example.org', emailFromSheet: 'SAME@example.org' },
    invited: { email: 'in@example.org' },
    name: { email: 'Just A Name' },
    waiting: { email: 'wait@example.org' },
    google: { email: 'g@example.org' },
    twin: { email: 'in@example.org' },
    moved: { email: 'new@example.org' },
  };
  const ticked = Object.keys(contacts).map(id => ({ id }));
  const signIns = [
    { email: 'in@example.org', personnelId: 'invited', passwordSet: true },
    { email: 'wait@example.org', personnelId: 'waiting' },
    { email: 'g@example.org', personnelId: 'google', googleSub: '123' },
    { email: 'old@example.net', personnelId: 'moved', passwordSet: true },
  ];
  const { invite, toConfirm, noEmail, signedIn, shared } = inviteList(ticked, contacts, signIns);
  assert(invite.map(x => x.id).join() === 'ok,settled,waiting', `invited (an invitation never taken up is sent again): ${invite.map(x => x.id).join()}`);
  assert(toConfirm.length === 2 && toConfirm.every(x => contacts[x.id as keyof typeof contacts] && !invitable(contacts[x.id as keyof typeof contacts])), `held back to confirm, by name: ${toConfirm.map(x => x.id).join()}`);
  const signed = signedIn.map(x => `${x.person.id}:${x.email}`).join();
  assert(signed === 'invited:in@example.org,google:g@example.org,moved:old@example.net', `a password or a tied Google account signs in, on any address (a new one would remove it): ${signed}`);
  assert(shared.map(x => x.id).join() === 'twin' && noEmail.map(x => x.id).join() === 'name', 'another player\'s address and a name in the Email column are named, not sent');
  assert(!invitable(contacts.onlySheet) && !invitable(contacts.both) && invitable(contacts.ok), 'invitable() says the same on the card');
}

// Two ticked people with one address: one invitation, and the second is named (#select-all).
{
  const same = inviteList([{ id: 'x' }, { id: 'y' }], { x: { email: 'home@example.org' }, y: { email: 'Home@example.org' } }, []);
  assert(same.invite.map(x => x.id).join() === 'x' && same.sameAddress.map(x => x.id).join() === 'y', 'one inbox is never sent two invitations');
}

// ── The day-of call list (#day-of-list) ──
{
  const ev = (id: string, date: string, extra: Partial<CalendarEvent> = {}) => ({ id, date, ensembleIds: ['orch'], type: 'Rehearsal', title: id, ...extra } as CalendarEvent);
  const events = [
    ev('show', '2027-02-06', { type: 'Concert', startTime: '19:30', callTime: '18:30' }),
    ev('dress', '2027-02-06', { startTime: '14:00' }),
    ev('gone', '2027-02-06', { startTime: '10:00', status: 'Cancelled' }),
    ev('other', '2027-02-05', { startTime: '19:00' }),
  ];
  const k = (pid: string, eventIds: string[], status: Contract['status'] = 'Signed') => ({ id: `k${pid}`, personnelId: pid, personnelName: pid, category: 'chair', position: 'Section', eventIds, status } as Contract);
  const calls = dayOfCalls(['a', 'b', 'c'], [k('a', ['show', 'dress', 'gone', 'other']), k('b', ['show']), k('c', ['show'], 'Void')], events, '2027-02-06');
  assert(calls.get('a')!.map(x => `${x.id}@${x.time}`).join() === 'dress@14:00,show@18:30', `that day only, earliest first, the call time before the start, a cancelled call left out: ${JSON.stringify(calls.get('a'))}`);
  assert(calls.get('b')!.map(x => x.id).join() === 'dress,show' && calls.get('c')!.length === 0, 'a contract naming only the concert calls them to its dress too; a Void one calls nobody');
}

// ── Copy from last concert (#copy-concert) ──
{
  const concerts = [{ id: 'fall', date: '2026-10-01' }, { id: 'winter', date: '2026-12-01' }, { id: 'bare', date: '2026-12-05' }, { id: 'spring', date: '2027-03-01' }, { id: 'later', date: '2027-05-01' }];
  const winter = {
    id: 'winter', sections: [{ name: 'Flute', needed: 2 }], principals: [{ section: 'Flute', personnelId: 'a' }],
    chairs: [{ personnelId: 'b', section: 'Flute', seat: 2 }], saidYes: ['a', 'b'],
    doubles: [{ personnelId: 'a', n: 2, section: 'Piccolo' }],
    partHolders: [{ pieceId: 'kept', label: 'Flute 1', personnelIds: ['b'] }, { pieceId: 'gone', label: 'Flute 2', personnelIds: ['a'] }],
  };
  const docs = [{ id: 'fall', sections: [{ name: 'Oboe' }] }, winter, { id: 'bare', saidYes: ['a'] }, { id: 'later', sections: [{ name: 'Horn' }] }];
  const spring = { id: 'spring', date: '2027-03-01' };
  assert(lastSetup(docs, concerts, spring)?.concert.id === 'winter', 'the latest earlier concert with a setup; one with only said-yes is skipped, a later one never');
  assert(lastSetup(docs, concerts, { id: 'fall', date: '2026-10-01' }) === undefined, 'the first concert has nothing to copy');
  assert(!hasSetup(docs[2]) && hasSetup(docs[0]), 'said-yes alone is no setup');
  const patch = copiedSetup(winter, ['kept']);
  assert(JSON.stringify(Object.keys(patch).sort()) === JSON.stringify(['chairs', 'copiedFrom', 'partHolders', 'principals', 'sections']),
    'copies sections, principals, concert chairs and part changes, and nothing else: never said-yes, extra seats, contracts or payments');
  assert(patch.copiedFrom === 'winter' && JSON.stringify(patch.principals) === JSON.stringify(winter.principals) && JSON.stringify(patch.chairs) === JSON.stringify(winter.chairs),
    'names the concert it came from, with its principals and chairs unchanged: the rules take them in one write only because that concert holds them');
  assert(patch.sections[0].needed === 2 && patch.principals[0].personnelId === 'a' && patch.chairs[0].seat === 2, 'chairs needed, principals and concert chairs come across as they were');
  assert(patch.partHolders.length === 1 && patch.partHolders[0].pieceId === 'kept', 'a part change comes across only for a piece the new concert plays');
}

// "Link the personnel sheet" (#sheet-link-help): the address to share the
// sheet with is org config, shown with a Copy button, the same address the
// setup guide gives; the help is short numbered steps with no em dash.
{
  const aiso = JSON.parse(readFileSync(new URL('../../../config/orgs/aiso.json', import.meta.url), 'utf8'));
  const guide = readFileSync(new URL('../../../docs/aiso-setup.md', import.meta.url), 'utf8');
  assert(/^[a-z0-9-]+@[a-z0-9-]+\.gserviceaccount\.com$/.test(aiso.sheetShareWith ?? '') && guide.includes(`\`${aiso.sheetShareWith}\``),
    `AISO's sheetShareWith is a service account and the one docs/aiso-setup.md gives: ${aiso.sheetShareWith}`);
  const mgr = readFileSync(new URL('./PersonnelManager.tsx', import.meta.url), 'utf8');
  const form = mgr.slice(mgr.indexOf('<form className="pm-sheet pm-sheet-form"'), mgr.indexOf('</form>', mgr.indexOf('<form className="pm-sheet pm-sheet-form"')));
  const steps = form.slice(form.indexOf('<ol className="pc-note pm-sheet-steps">'), form.indexOf('</ol>'));
  const items = (steps.match(/<li>/g) ?? []).length;
  assert(steps.length > 0 && items >= 3 && items <= 4, `the help is 3 or 4 numbered steps, got ${items}`);
  assert(/const shareWith = ORG\.sheetShareWith;/.test(mgr) && /<code className="pm-sheet-addr"><EmailText>\{shareWith\}<\/EmailText><\/code>/.test(steps)
    && /navigator\.clipboard\?\.writeText\(shareWith\)/.test(mgr) && /onClick=\{copyShareWith\}>\{copied \? 'Copied' : 'Copy'\}<\/button>/.test(steps),
  'step 1 shows the address from org config with a Copy button');
  assert(/useEffect\(\(\) => \(\) => clearTimeout\(copiedTimer\.current\), \[\]\);/.test(mgr)
    && /copiedTimer\.current = setTimeout\(\(\) => setCopied\(false\), 1500\);/.test(mgr) && !/setTimeout\(\(\) => setCopied\(false\), 1500\); \}/.test(mgr),
  'the Copied reset timer is kept in a ref and cleared when the form goes away');
  assert(!/\u2014/.test(form), 'no em dash in the sheet link form');
  assert(form.indexOf('pm-sheet-err') < form.indexOf('pm-sheet-steps'), 'a wrong address is said under the box, above the steps');
  // Open sheet (Grant, 2026-12-12): beside Change tab and Unlink, the linked
  // tab opens in a new browser tab, built from the link doc and nothing typed.
  assert(mgr.includes("const sheetHref = link ? `https://docs.google.com/spreadsheets/d/${encodeURIComponent(link.spreadsheetId)}/edit${Number.isInteger(link.sheetId) ? `#gid=${link.sheetId}` : ''}` : '';"),
    'Open sheet is built from the link doc: its workbook id and, when there is one, its tab gid');
  const linked = mgr.slice(mgr.indexOf('if (link && !open) return ('), mgr.indexOf('<form className="pm-sheet pm-sheet-form"'));
  const opener = /<a className="dir-tool-btn" href=\{sheetHref\} target="_blank" rel="noopener noreferrer"[^>]*>Open sheet<\/a>/.exec(linked);
  assert(opener && linked.indexOf('Change tab') > opener.index && linked.indexOf('>Unlink</button>', opener.index) > opener.index,
    'Open sheet sits beside Change tab and Unlink and opens in a new tab with rel="noopener noreferrer"');
}

// Delete Person (Dec 2026): the office's only. Refused while any contract
// names them (asked of the server at delete time, and refused when it cannot
// be asked); then the person and their contact card in ONE batch, and only
// after that the sign-in (Retry in the tray if it fails). Undo restores
// both, unless the card held an email from the sheet waiting for staff: a
// restore cannot carry it, and the sheet sync would then write the Hub's
// email over the sheet's. The toast names them first name first, says what
// cannot come back, and carries no dash.
{
  assert(deleteLabel('Rose, William F.') === 'Deleted William F. Rose. Restore?', deleteLabel('Rose, William F.'));
  assert(deleteLabel('Ana Ruiz', true) === 'Deleted Ana Ruiz. Undo brings them back, but not their sign-in.', deleteLabel('Ana Ruiz', true));
  assert(deleteLabel('Ana Ruiz', true, false) === 'Deleted Ana Ruiz. This cannot be undone: an email from the sheet was waiting on their card.', deleteLabel('Ana Ruiz', true, false));
  assert(!/[\u2014\u2013]/.test(deleteLabel('Rose, William F.') + deleteLabel('Rose, William F.', true) + deleteLabel('Rose, William F.', false, false)), 'no dash in the undo toast');
  const back = undoContact({ id: 'x', email: 'a@example.com', phone: '', extra: { Notes: 'n' }, emailFromSheet: 'b@example.com', emailFromSheetAt: 1 });
  assert(JSON.stringify(back) === JSON.stringify({ email: 'a@example.com', phone: '', extra: { Notes: 'n' } }),
    `Undo writes back only what a client may create: ${JSON.stringify(back)}`);
  assert(undoContact({ id: 'x', emailFromSheet: 'b@example.com' }) === null, 'a card holding only a sheet address writes nothing back');
  const hook = readFileSync(new URL('../hooks/usePersonnel.ts', import.meta.url), 'utf8');
  const del = hook.slice(hook.indexOf('async function deletePersonnel'), hook.indexOf('async function archivePersonnel'));
  assert(/const batch = writeBatch\(dbRef\);/.test(del) && /batch\.delete\(doc\(dbRef, 'personnel', id\)\);/.test(del)
    && /batch\.delete\(doc\(dbRef, 'personnelContacts', id\)\);/.test(del) && /await batch\.commit\(\);/.test(del) && !/deleteDoc/.test(hook),
  'deletePersonnel deletes the person and the contact card in one batch');
  assert(/offerUndo\('personnel', id, data, deleteLabel\(gone\.name, !!removeSignIn\),\s*card \? \[\{ collection: 'personnelContacts', docId: id, data: card \}\]/.test(del),
    'Undo restores the contact card with the person');
  const asked = del.indexOf("getDocsFromServer(query(collection(dbRef, 'contracts'), where('personnelId', '==', id), limit(1)))");
  assert(asked > 0 && /\.then\(snap => !snap\.empty, \(\) => null\);\s*if \(named === null\) throw new Error\(DELETE_UNCHECKED\);\s*if \(named\) throw new Error\(DELETE_HAS_CONTRACTS\);/.test(del),
    'a contract on the server refuses the delete, and a check that cannot be made refuses too');
  const signInAt = del.indexOf('await dropSignIn();');
  assert(asked < del.indexOf('writeBatch(dbRef)') && del.indexOf('if (!done) return;') < signInAt && signInAt > 0
    && !/removeSignIn\(\)[^;]*;[\s\S]*writeBatch/.test(del)
    && /const dropSignIn = async \(\): Promise<void> => \{ if \(removeSignIn && !\(await removeSignIn\(\)\)\) reportWriteError\(SIGN_IN_LEFT, dropSignIn\); \};/.test(del),
    'the contract check comes first, the batch next, and the sign-in only once the batch went through, with Retry on failure');
  assert(/if \(contact\?\.emailFromSheet\) \{ noteQueued\(deleteLabel\(gone\.name, !!removeSignIn, false\)\); return; \}/.test(del)
    && del.indexOf('contact?.emailFromSheet') < del.indexOf('offerUndo('),
    'no Undo for a card holding an email from the sheet');
  const mgr = readFileSync(new URL('./PersonnelManager.tsx', import.meta.url), 'utf8');
  assert(/await deletePersonnel\(editing\.id, contacts\[editing\.id\],\s*signIn \? async \(\) => \/\^\(Sign-in removed\|They have no sign-in\)\/\.test\(await removeSignIn\(editing\.id\)\) : undefined\);/.test(mgr)
    && !/if \(signIn\) await removeSignIn\(editing\.id\);/.test(mgr) && !/emergencyPhone: '', unionLocal: ''/.test(mgr),
    'the screen hands the card and the sign-in over; the hook removes the sign-in only after the batch');
  assert(/editing !== 'new' && office && \(contractsByPerson\[editing\.id\] \?\? \[\]\)\.length === 0\s*\? async/.test(mgr),
    'Delete Person is offered to the office (Owner or Admin) only, who can also remove the sign-in');
  const form = readFileSync(new URL('./PersonnelForm.tsx', import.meta.url), 'utf8');
  assert(form.includes("{contact?.emailFromSheet ? 'An email from the sheet is waiting on their card, so this cannot be undone.' : 'You can restore the row for a few seconds afterwards.'}"),
    'the delete question says when it cannot be undone');
}

// Seats on joining a concert (Dec 2026). A roster player keeps their own
// chair while nobody on the concert sits in it; a sub in that chair sends them
// to the next free one, for this concert only; two players never share one.
{
  const at = (seat?: number, id = String(seat)) => ({ id, name: `Player ${id}`, seat });
  assert(joinSeat(2, [at(1)], 3) === 2, 'their own chair while it is free');
  assert(joinSeat(2, [at(1), at(2, 'sub')], 3) === 3, 'a sub in their chair: the next free chair');
  assert(joinSeat(2, [at(1), at(2, 'sub'), at(3)], 3) === 4, 'every chair taken: one past the last');
  assert(joinSeat(undefined, [at(1)], 3) === nextSeat([at(1)], 3), 'no usual seat: nextSeat');
  assert(joinSeat(undefined, [{ seat: undefined }], undefined, [{ seat: undefined }]) === undefined, 'a seatless section stays seatless');
  assert(chairTakenLine([at(1), at(2, 'sub')], 'me', 'Flute', 2) === 'Player sub has chair 2 in Flute on this concert. Move them first.',
    String(chairTakenLine([at(1), at(2, 'sub')], 'me', 'Flute', 2)));
  assert(chairTakenLine([at(2, 'me')], 'me', 'Flute', 2) === null && chairTakenLine([at(1)], 'me', 'Flute', undefined) === null
    && chairTakenLine([at(1)], 'me', 'Flute', 2) === null, 'their own chair, no chair, or a free chair: no refusal');
  const mgr = readFileSync(new URL('./PersonnelManager.tsx', import.meta.url), 'utf8');
  assert(/return joinSeat\(usual, people, card\?\.needed, sectionRoster\(section\)\);/.test(mgr), 'the screen seats through joinSeat');
  const add = mgr.slice(mgr.indexOf('async function addToConcert('), mgr.indexOf('/** Names the add row suggests'));
  assert(/onAddToConcert=\{cents => \{ void addToConcert\(open, cents\); \}\}/.test(mgr)
    && /const seat = section \? seatIn\(section, seatedIn\(section\)\.filter\(x => x\.id !== p\.id\), p\.seat\) : p\.seat;/.test(add)
    && /if \(moved && !\(await setConcertChair\(concert\.id, p\.id, \{ section, \.\.\.\(seat != null \? \{ seat \} : \{\}\) \}\)\)\) return;/.test(add)
    && add.indexOf('setConcertChair(concert.id, p.id, { section') < add.indexOf('addContract(')
    && /if \(!id && moved\) await setConcertChair\(concert\.id, p\.id, null\);/.test(add),
    'Add to this concert saves the chair first, drafts the contract only once it is saved, and takes the chair back if the contract fails');
  // Two quick adds in one section would read the same free chair: the second waits for the first.
  assert(/const adding = useRef\(new Set<string>\(\)\);/.test(mgr)
    && /if \(adding\.current\.has\(card\.name\)\) return stillAdding\(card\.name\);\s*adding\.current\.add\(card\.name\);\s*try \{ return await addPlayerNow\(card, rawName, email, cents\); \} finally \{ adding\.current\.delete\(card\.name\); \}/.test(mgr)
    && /if \(section && adding\.current\.has\(section\)\) \{ noteQueued\(stillAdding\(section\)\); return; \}/.test(add)
    && /finally \{\s*if \(section\) adding\.current\.delete\(section\);/.test(add),
    'one add at a time per section');
  assert(/&& !\(await setConcertChair\(concert\.id, id, \{ section: card\.name, seat \}\)\)\) return chairNotConfirmed\(p\.name\);/.test(mgr)
    && /if \(concert && usual !== seat && !\(await setConcertChair\(concert\.id, id, \{ section: card\.name, seat \}\)\)\) return chairNotConfirmed\(name\);/.test(mgr),
    'adding by name drafts no contract when the chair it needs did not save');
  assert(/chairTaken=\{seat => \(concertChair \? chairTakenLine\(seatedIn\(concertChair\.section\), open\.id, concertChair\.section, seat\) : null\)\}/.test(mgr)
    && /if \(patch\.section == null && chairTakenLine\(seatedIn\(concertChair\.section\), open\.id, concertChair\.section, patch\.seat\)\) return;/.test(mgr),
    'a typed concert chair someone else holds is refused');
  const card = readFileSync(new URL('./PlayerCard.tsx', import.meta.url), 'utf8');
  assert(card.includes("here && v ? props.chairTaken?.(Number(v)) ?? null : null"), 'the card shows the refusal under Chair on this concert');
  // One player's chair, in a transaction (confirmedSave); never queued, so
  // offline it is refused; the answer says whether it saved.
  const cp = readFileSync(new URL('../hooks/useConcertPersonnel.ts', import.meta.url), 'utf8');
  const set = cp.slice(cp.indexOf('async function setConcertChair'), cp.indexOf('async function copySetup'));
  assert(/if \(navigator\.onLine === false\) throw new Error\(CHAIR_NOT_SAVED\);\s*await confirmedSave\(\(\) => runTransaction\(dbRef, async tx => \{\s*const stored = \(await tx\.get\(ref\)\)\.data\(\) as ConcertPersonnel \| undefined;\s*tx\.set\(ref, \{ chairs: next\(stored\?\.chairs\), \.\.\.stamps\(\) \}, \{ merge: true \}\);\s*\}\), PART_SAVE_MS, CHAIR_NOT_SAVED\);\s*return true;/.test(set)
    && /catch \(e\) \{\s*reportWriteError\(plainError\(e, CHAIR_NOT_SAVED\)\);\s*return false;/.test(set)
    && !/trackWrite|savePartChange|setDoc|onScreen/.test(set),
    'setConcertChair changes one entry of the stored list in a transaction, is refused offline, never writes from the screen, and says whether it saved');
}

// Office screens, Dec 2026: a part request opens the Parts of the next concert
// that plays the piece; the roll's button says Take Roll; the sheet link says
// the script went quiet between passes, in the pass's own words.
{
  const ev = (id: string, date: string, extra: Partial<CalendarEvent> = {}): CalendarEvent =>
    ({ id, date, type: 'Concert', status: 'Scheduled', ensembleIds: [], ...extra } as unknown as CalendarEvent);
  const evs = [ev('past', '2026-12-01', { pieceIds: ['tico'] }), ev('off', '2026-12-20', { pieceIds: ['tico'], status: 'Cancelled' }),
    ev('reh', '2026-12-21', { pieceIds: ['tico'], type: 'Rehearsal' }), ev('jan', '2027-01-09', { pieceIds: ['tico'] }), ev('feb', '2027-02-06')];
  assert(partRequestConcert(evs, 'tico', undefined, '2026-12-11')?.id === 'jan', 'the next live concert playing the piece; not a past, cancelled or rehearsal one');
  assert(partRequestConcert(evs, 'bolero', { eventIds: ['feb'] }, '2026-12-11')?.id === 'feb', 'a piece that names the concert counts too');
  assert(partRequestConcert(evs, 'bolero', undefined, '2026-12-11') === undefined, 'no concert plays it: no link');
  const mgr = readFileSync(new URL('./PersonnelManager.tsx', import.meta.url), 'utf8');
  const view = readFileSync(new URL('../requests/MemberRequestsView.tsx', import.meta.url), 'utf8');
  assert(/navigate\(`\/director\/personnel\?event=\$\{encodeURIComponent\(partsConcert\(r\)!\.id\)\}&parts=1`\)/.test(view)
    && /const partsAsked = Boolean\(initialEventId\) && params\.get\('parts'\) === '1';/.test(mgr)
    && /useState<string \| null>\(partsAsked \? initialEventId \?\? null : null\)/.test(mgr) && /useState\(partsAsked\);/.test(mgr)
    && /useState\(edits && Boolean\(initialEventId\) && !partsAsked\)/.test(mgr),
  'a part request lands on that concert with Parts open, and not on the roll');
  assert(/label="Take Roll" onPick=\{\(\) => setAttendanceOpen\(true\)\}/.test(mgr) && !/label="Attendance"/.test(mgr), 'the roll\'s line in More says Take Roll');
  const at = (ms: number) => new Date(ms).toISOString();
  const now = Date.UTC(2026, 11, 11, 20);
  assert(quietWords(now - 60_000, now, at) === '' && quietWords(now - QUIET_MS, now, at).startsWith(` ${QUIET_LEAD} not checked in since `)
    && quietWords(0, now, at).includes('never checked in'), 'quiet after QUIET_MS, never before');
  assert(/const quiet = status && !status\.note\.includes\(QUIET_LEAD\) \? quietWords\(status\.at, now, sheetTime\) : '';/.test(mgr)
    && /\{status\.note\}\{quiet\}/.test(mgr), 'the sheet link adds the quiet words once, from the last pass\'s time, even when no pass ran since');
  const notes = readFileSync(new URL('../../../functions/src/sheetNotes.ts', import.meta.url), 'utf8');
  assert(/return quietWords\(heardAt, now, ms => WHEN\.format\(ms\)\);/.test(notes) && /export \{ QUIET_MS \};/.test(notes),
    'the sheet pass and the screen share one set of words and one number');
}

// The personnel fixtures (VITE_FIXTURES=1 VITE_ORG=aiso) show no school
// assignments, and the calls show every state a player meets: a cancelled
// call, a changed one, one with no time yet and one with an address. Each is
// a Rehearsal before the concert, so the fixture contracts call it.
{
  const adult = readFileSync(new URL('../hooks/fixturesAdult.ts', import.meta.url), 'utf8');
  const fx = readFileSync(new URL('../hooks/fixtures.ts', import.meta.url), 'utf8');
  const events = adult.slice(adult.indexOf('export const ADULT_EVENTS'), adult.indexOf('export const ADULT_ANNOUNCEMENTS'));
  const block = (id: string) => events.slice(events.indexOf(`id: '${id}'`), events.indexOf('},', events.indexOf(`id: '${id}'`)));
  assert(/type: 'Rehearsal'/.test(block('fx-sectional-cancelled')) && /status: 'Cancelled'/.test(block('fx-sectional-cancelled')) && /changeNote: '/.test(block('fx-sectional-cancelled')), 'a cancelled call');
  assert(/status: 'Scheduled'/.test(block('fx-rehearsal-2')) && /changeNote: '/.test(block('fx-rehearsal-2')), 'a changed call');
  assert(/type: 'Rehearsal'/.test(block('fx-photo-call')) && !/startTime/.test(block('fx-photo-call')), 'a call with no time');
  assert(/venueAddress: '/.test(block('fx-rehearsal-1')), 'a call with an address');
  assert(/export const FIXTURE_ASSIGNMENTS: Assignment\[\] = __ORG_PERSONNEL__ \? \[\] : \[/.test(fx), 'no school assignments in the personnel fixtures');
}

// Back closes what is on top and never the page (#back-nav), run against a
// browser's history: a contract opened from a player's card, then the card.
{
  const card = readFileSync(new URL('./PlayerCard.tsx', import.meta.url), 'utf8');
  assert(/useModalA11y<HTMLDivElement>\(\(\) => \{ [^\n]*\.blur\(\); onClose\(\); \}, props\.active \?\? true, \{ closeOnBack: true \}\)/.test(card), 'Back closes the player card, and saves the box being typed in first');
  assert(card.includes('if (window.location.pathname !== page) leaveOverlays();'), 'a link in a note leaves the card without taking the new page away');
  let at = 0;
  const pops: (() => void)[] = [];
  (globalThis as { window?: unknown }).window = {
    history: {
      get state() { return { idx: at }; },
      pushState() { at++; },
      back() { setTimeout(() => { at--; for (const f of pops) f(); }, 0); },
    },
    addEventListener: (_: string, f: () => void) => { pops.push(f); },
  };
  const { registerOverlayClose } = await import('../../shared/overlayBack.ts');
  const settle = async () => { for (let i = 0; i < 5; i++) await new Promise(r => setTimeout(r, 0)); };
  // One thing answers Back at a time: the card steps aside while a drawer is over it (`active`), and is back when that closes.
  let top = 'list';
  let drop = () => {};
  const show = (what: string) => {
    drop();
    top = what;
    drop = what === 'list' ? () => {} : registerOverlayClose(() => show(what === 'contract' ? 'card' : 'list'));
  };
  const shows = (what: string, entries: number) => top === what && at === entries;
  show('card');
  await settle();
  show('contract');
  await settle();
  assert(shows('contract', 1), 'the two share one Back entry');
  window.history.back();
  await settle();
  assert(shows('card', 1), `Back closes the contract and the card is there again (${top}, ${at})`);
  window.history.back();
  await settle();
  assert(shows('list', 0), `Back again closes the card, and Personnel is still the page (${top}, ${at})`);
}

console.log('concertRoster self-check: all pass');
