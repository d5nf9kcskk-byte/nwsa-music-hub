/**
 * What a player sees of their own records (#member-sign-in). Run:
 *   node --experimental-strip-types src/shared/memberView.selfcheck.ts
 */
import { contractLabel, contractNotice, contractReadyLine, isSectionBook, isStringBook, memberView, withPrincipals, withConcertChairs, concertSeats, MEMBER_CHAIR_KEYS, partAllowed, pieceParts, callsUntil, orgClock, isOver, type PartCall, partChairs, partIsMine, partsForPlayer, playerSeats, MEMBER_SEAT_KEYS, MEMBER_PART_CHANGE_KEYS, MEMBER_CONTRACT_KEYS, MEMBER_LINE_ITEM_KEYS, MEMBER_PAYMENT_KEYS, MEMBER_PERSON_KEYS, MEMBER_CONTACT_KEYS, sectionWriterUntil } from './memberView.ts';
import { namesInstrument } from './instrumentName.ts';
import { MEMBER_SECTION_HOLDER_KEYS, MEMBER_SECTION_KEYS, MEMBER_SECTION_PLAYER_KEYS, chairHolders, sectionChairs, sectionChange, sectionDesks } from './sectionLead.ts';

let failures = 0;
const check = (c: unknown, m: string) => { if (!c) { failures++; console.error(`  ✗ ${m}`); } };
/** Concerts the player is called to, each with this piece on its program. */
const on = (pieceId: string, ...ids: string[]): PartCall[] => ids.map(id => ({ id, type: 'Concert', pieceIds: [pieceId] }));

// ── Internal notes never leave ──
// Their own email, phone and mailing address are theirs to see and change (#my-profile), and nothing else of that record.
check(MEMBER_CONTACT_KEYS.join() === 'email,phone,address,payMethod,payHandle', `the contact allowlist is exactly as agreed (${MEMBER_CONTACT_KEYS.join()})`);
for (const keys of [MEMBER_PERSON_KEYS, MEMBER_CONTRACT_KEYS, MEMBER_PAYMENT_KEYS] as readonly (readonly string[])[]) {
  for (const k of ['notes', 'note', 'pronunciation', 'updatedBy', 'updatedByRole', 'address', 'w9Status', 'email', 'phone', 'extra']) {
    check(!keys.includes(k), `allowlist never carries "${k}"`);
  }
}
// The contract's projection, exactly: the player's card draws its pay
// breakdown (CompensationTable) from these fields alone. Widening either list
// is a decision, made here on purpose, never to feed a screen.
check(MEMBER_CONTRACT_KEYS.join() === 'personnelId,personnelName,category,position,section,seat,ensembleIds,eventIds,startDate,endDate,season,baseRateCents,baseRateBasis,baseRateQuantity,lineItems,termsText,status,signedAt,countersignedAt',
  `the contract allowlist is exactly as agreed (${MEMBER_CONTRACT_KEYS.join()})`);
check(MEMBER_LINE_ITEM_KEYS.join() === 'id,type,label,amountCents,basis,quantity', `the line item allowlist is exactly as agreed (${MEMBER_LINE_ITEM_KEYS.join()})`);
const v = memberView('p1',
  { name: 'Ana Ruiz', section: 'Violin I', seat: 3, notes: 'late twice', pronunciation: 'AH-na' },
  { payMethod: 'zelle', payHandle: 'ana@x.test', address: '1 Main', w9Status: 'on-file', emergencyName: 'Kin Ruiz', extra: { Note: 'from the sheet' }, emailFromSheet: 'typo@x.test' },
  [
    { id: 'c1', data: { personnelId: 'p1', status: 'Signed', baseRateCents: 15000, notes: 'do not rehire', updatedBy: 'x@y' } },
    { id: 'c2', data: { personnelId: 'p1', status: 'Draft', baseRateCents: 1 } },
    { id: 'c3', data: { personnelId: 'p2', status: 'Signed', baseRateCents: 99999 } },
  ],
  [
    { id: 'y1', data: { personnelId: 'p1', contractId: 'c1', amountCents: 5000, note: 'short paid, ask', paidOn: '2026-12-01', method: 'zelle' } },
    { id: 'y2', data: { personnelId: 'p1', contractId: 'c2', amountCents: 1 } },
    { id: 'y3', data: { personnelId: 'p2', contractId: 'c3', amountCents: 2 } },
  ]);
const text = JSON.stringify(v);
for (const secret of ['late twice', 'AH-na', 'do not rehire', 'x@y', 'short paid', 'on-file', 'Kin Ruiz', 'from the sheet', 'typo@x.test', '99999']) check(!text.includes(secret), `"${secret}" is not in the view`);
check(v.contracts.length === 1 && v.contracts[0].id === 'c1', 'only the player\'s own contracts, and never a Draft');
check(v.payments.length === 1 && v.payments[0].id === 'y1', 'only payments against a contract the player can see');
check(v.person?.name === 'Ana Ruiz' && v.contact.payHandle === 'ana@x.test' && v.contact.address === '1 Main', 'name, their own pay handle and their own address come through');
check(memberView('p1', undefined, undefined, [], []).person === null, 'no roster row: person is null');
{
  const line = { id: 'l1', type: 'cartage', label: 'Harp', amountCents: 4000, basis: 'one-time', quantity: 1, note: 'charge them less', updatedBy: 'x@y' };
  const k = memberView('p1', undefined, undefined, [{ id: 'c1', data: { personnelId: 'p1', status: 'Signed', lineItems: [line, 'junk'] } }], []).contracts[0] as { lineItems?: unknown[] };
  check(JSON.stringify(k.lineItems) === JSON.stringify([{ id: 'l1', type: 'cartage', label: 'Harp', amountCents: 4000, basis: 'one-time', quantity: 1 }, {}]),
    `a contract's line items reach the player field by field, nothing else on them: ${JSON.stringify(k.lineItems)}`);
  const odd = memberView('p1', undefined, undefined, [{ id: 'c1', data: { personnelId: 'p1', status: 'Signed', lineItems: { secret: 1 } } }], []).contracts[0] as { lineItems?: unknown };
  check(JSON.stringify(odd.lineItems) === '[]', 'line items that are not a list reach the player as an empty list');
}

// ── Which part is mine ──
const me = (section: string, seat?: number, instrument?: string) => ({ section, seat, instrument });
check(partIsMine({ label: 'Violins I' }, me('Violin I', 5)), 'Violins I is a Violin I player\'s');
// Accents fold away: "Violín I" is the first violins', and never the first horn's, bassoon's or percussionist's.
check(partIsMine({ label: 'Violín I' }, me('Violin I', 5)) && partIsMine({ label: 'Violin I' }, me('Violín I', 5)), 'Violín I is a Violin I player\'s, either way round');
check(!['Horn', 'Bassoon', 'Percussion', 'Violin II'].some(s => partIsMine({ label: 'Violín I' }, me(s, 1))), 'and nobody else\'s');
check(!partIsMine({ label: 'Violins II' }, me('Violin I', 5)), 'Violins II is not');
check(partIsMine({ label: 'Violins II' }, me('Violin II', 1)), 'Violins II is a Violin II player\'s');
check(partIsMine({ label: 'Basses' }, me('Bass', 2)), 'Basses is a bassist\'s');
check(!partIsMine({ label: 'Solo Violin' }, me('Violin 1', 1)), 'Solo Violin is not a section violinist\'s');
check(partIsMine({ label: 'Solo Violin' }, me('Solo Violin', 1)), 'Solo Violin is the soloist\'s');
check(partIsMine({ label: 'Basses' }, me('Double Bass', 2)), 'Basses is a double bassist\'s');
check(partIsMine({ label: 'Cellos' }, me('Cello', 4)), 'Cellos');
check(!partIsMine({ label: 'Violas' }, me('Violin I', 1)), 'Violas is not a violinist\'s');
check(partIsMine({ label: 'Flute 2' }, me('Flute', 2)), 'Flute 2 is the second flute\'s');
check(!partIsMine({ label: 'Flute 1' }, me('Flute', 2)), 'Flute 1 is not');
check(partIsMine({ label: 'Horn 3-4' }, me('Horn', 4)), 'Horn 3-4 is the fourth horn\'s');
check(partIsMine({ label: 'Harp' }, me('Harp', 1)), 'Harp');
check(!partIsMine({ label: 'Bassoon 1' }, me('Bass', 1)), 'a bassist does not get the bassoon part');
check(!partIsMine({ label: 'Score', role: 'score' }, me('Violin I', 1)), 'the score is nobody\'s chair');
check(partIsMine({ label: 'Trumpet 1' }, me('', 1, 'Trumpet')), 'no section: the instrument decides');

// Two words, one instrument (Grant, 2026-12-08): Nessun dorma's "Bass Trombone (Tuba)" went to every
// bassist and every trombonist. It is the bass trombonist's and the tuba's, and no one else's.
const lowBrass = { label: 'Bass Trombone (Tuba)' };
check(!partIsMine(lowBrass, me('Bass', 1, 'Double Bass')), 'a bassist does not get the bass trombone book');
check(!partIsMine(lowBrass, me('Trombone', 1, 'Trombone')), 'a tenor trombonist does not get the bass trombone book');
check(partIsMine(lowBrass, me('Trombone', 3, 'Bass Trombone')), 'the bass trombonist does (Instrument: Bass Trombone)');
check(partIsMine(lowBrass, me('Bass Trombone')), 'the bass trombonist does (Section: Bass Trombone)');
check(partIsMine(lowBrass, me('Tuba', 1)), 'the tuba does');
check(!partIsMine({ label: 'Bass Trombone' }, me('Tuba', 1)), 'a Bass Trombone book with no tuba is not the tuba\'s');
check(partIsMine({ label: 'Trombone 3' }, me('Trombone', 3, 'Bass Trombone')), 'the bass trombonist keeps the trombone section\'s Trombone 3');
check(!partIsMine({ label: 'Bass' }, me('Trombone', 3, 'Bass Trombone')), 'the bass trombonist is never handed the string Bass book');
check(!partIsMine({ label: 'Bass Clarinet' }, me('Clarinet', 2)) && !partIsMine({ label: 'Bass Clarinet' }, me('Bass', 1)), 'Bass Clarinet is neither a clarinetist\'s nor a bassist\'s');
check(partIsMine({ label: 'Bass Clarinet' }, me('Bass Clarinet')), 'Bass Clarinet is the bass clarinetist\'s');
check(!partIsMine({ label: 'English Horn' }, me('Horn', 1)) && partIsMine({ label: 'English Horn' }, me('English Horn')), 'English Horn is not a horn player\'s');
check(!partIsMine({ label: 'Percussion (Bass Drum, Gong)' }, me('Bass', 1)) && partIsMine({ label: 'Percussion (Bass Drum, Gong)' }, me('Percussion', 1)), 'a bass drum book is the percussion\'s, not a bassist\'s');
check(partIsMine({ label: 'Cello-Bass' }, me('Bass', 1)) && partIsMine({ label: 'Electric Bass' }, me('Bass', 1)), 'a book where "bass" names no other instrument is still a bassist\'s');

// The launch review's list (2026-12, approved by Grant): one shared word handed a player another
// instrument's book. Each label, both ways: who must get it, and who must not.
const mine = (label: string, who: ReturnType<typeof me>) => partIsMine({ label }, who);
const pins: [string, ReturnType<typeof me>[], ReturnType<typeof me>[]][] = [
  // A key is no instrument: "in" was the shared word.
  ['Horn in F 1', [me('Horn', 1, 'Horn in F'), me('Horn', 1)], [me('Clarinet', 1, 'Clarinet in Bb'), me('Trumpet', 1, 'Trumpet in Bb'), me('Horn', 2, 'Horn in F')]],
  ['Trumpet in C 2', [me('Trumpet', 2, 'Trumpet in Bb'), me('Trumpet', 2)], [me('Clarinet', 2, 'Clarinet in A'), me('Horn', 2, 'Horn in F')]],
  ['Clarinet in A 2', [me('Clarinet', 2, 'Clarinet in Bb')], [me('Trumpet', 2, 'Trumpet in Bb'), me('Horn', 2, 'Horn in F')]],
  // A modifier is not the instrument: "alto", "bass", "piccolo", "tenor" were the shared words.
  ['Alto Flute', [me('Alto Flute')], [me('Saxophone', 1, 'Alto Saxophone'), me('Flute', 1, 'Flute')]],
  ['Alto Saxophone', [me('Saxophone', 1, 'Alto Saxophone')], [me('Alto Flute')]],
  ['Bass Flute', [me('Bass Flute')], [me('Bass', 1, 'Double Bass'), me('Double Bass', 1), me('Flute', 1, 'Flute')]],
  ['Piccolo Trumpet', [me('Piccolo Trumpet')], [me('Piccolo', 1), me('Flute', 1, 'Piccolo'), me('Trumpet', 1, 'Trumpet')]],
  ['Tenor Saxophone', [me('Saxophone', 1, 'Tenor Saxophone')], [me('Trombone', 1, 'Tenor Trombone'), me('Voice', 1, 'Tenor')]],
  ['Tenor Trombone', [me('Trombone', 1, 'Tenor Trombone'), me('Trombone', 2)], [me('Saxophone', 1, 'Tenor Saxophone')]],
  // A numbered book's bracket is what that chair doubles, not another chair (Memory, docs/aiso-part-chairs.md).
  ['Flute 2 (Clarinet)', [me('Flute', 2, 'Flute')], [me('Clarinet', 2, 'Clarinet'), me('Clarinet', 1, 'Clarinet in Bb'), me('Flute', 1, 'Flute')]],
  ['Flute 2 / Piccolo', [me('Flute', 2, 'Flute')], [me('Flute', 1, 'Flute'), me('Clarinet', 2), me('Piccolo Trumpet', 2)]],
  // Contrabassoon is its own instrument (Nessun dorma has its own book); a bassoon book that names it is the 3rd's.
  ['Contrabassoon', [me('Contrabassoon')], [me('Bassoon', 1, 'Bassoon'), me('Bass', 1, 'Double Bass')]],
  ['Bassoon 3 / Contrabassoon', [me('Bassoon', 3)], [me('Bassoon', 1), me('Bass', 3)]],
  // A double bass is a bass, whichever field says so; "Contrabass" too (it matched nobody).
  ['Contrabasses', [me('Bass', 1, 'Double Bass'), me('Double Bass', 2)], [me('Bassoon', 1), me('Contrabassoon')]],
  ['Cello and Bass', [me('Double Bass', 1), me('Cello', 1)], [me('Bassoon', 1), me('Bass Clarinet')]],
  // "(3 players)" is not chair 3.
  ['Percussion (3 players)', [me('Percussion', 1), me('Percussion', 2)], [me('Bass', 3)]],
];
// Short names on parts (round 4), AISO's reading only. A two-word instrument stays
// its own, short or not (#288): "Bass Cl" is never a bassist's or a clarinetist's.
// A letter and a full stop before a short name ("B. Cl.") is read by nobody rather
// than by the wrong player. A celesta and a piano are the keyboard player's.
pins.push(
  ['Vln 1', [me('Violin I', 3)], [me('Violin II', 1), me('Viola', 1)]],
  ['Vlns. II', [me('Violin II', 4)], [me('Violin I', 2)]],
  ['Vla', [me('Viola', 2)], [me('Violin I', 1), me('Cello', 1)]],
  ['Fl. 2', [me('Flute', 2)], [me('Flute', 1), me('Clarinet', 2)]],
  ['Vc', [me('Cello', 3)], [me('Viola', 1), me('Bass', 1)]],
  ['Cb', [me('Bass', 1), me('Double Bass', 2)], [me('Bassoon', 1), me('Cello', 1)]],
  ['Ob. 1', [me('Oboe', 1)], [me('Oboe', 2), me('Bassoon', 1)]],
  ['Cl. in A 2', [me('Clarinet', 2, 'Clarinet in Bb')], [me('Clarinet', 1), me('Bass Clarinet')]],
  ['Bsn 1', [me('Bassoon', 1)], [me('Bass', 1), me('Contrabassoon')]],
  ['Hns. 3-4', [me('Horn', 3)], [me('Horn', 2), me('English Horn')]],
  ['Tpt 2', [me('Trumpet', 2)], [me('Trombone', 2), me('Piccolo Trumpet')]],
  ['Tbn 1', [me('Trombone', 1)], [me('Bass Trombone'), me('Trumpet', 1)]],
  ['Perc. 2', [me('Percussion', 2)], [me('Timpani', 2), me('Percussion', 1)]],
  ['Celesta', [me('Piano', 1), me('Keyboard', 1), me('Celesta')], [me('Harp', 1), me('Cello', 1)]],
  ['Piano', [me('Keyboard', 1), me('Piano', 1)], [me('Harp', 1)]],
  ['Bass Cl', [me('Bass Clarinet')], [me('Bass', 1), me('Double Bass', 1), me('Clarinet', 1)]],
  ['Bass Tbn', [me('Trombone', 3, 'Bass Trombone')], [me('Bass', 1), me('Trombone', 1)]],
  ['Eng Hn', [me('English Horn')], [me('Horn', 1)]],
  ['Contra Bsn', [me('Contrabassoon')], [me('Bassoon', 1), me('Bass', 1)]],
  ['B. Cl.', [], [me('Clarinet', 1), me('Bass', 1), me('Bass Clarinet')]],
  ['A. Fl.', [], [me('Flute', 1), me('Alto Flute')]],
  ['E. Hn.', [], [me('Horn', 1), me('English Horn')]],
  ['Eng. Hn.', [me('English Horn')], [me('Horn', 1)]],
  // A piccolo is not a flute, and a piccolo trumpet is no trumpet's or piccolo's.
  ['Picc', [me('Piccolo'), me('Flute', 3, 'Piccolo')], [me('Flute', 1), me('Trumpet', 1)]],
  ['Picc Fl', [me('Piccolo')], [me('Flute', 1), me('Trumpet', 1)]],
  ['Picc. Fl.', [me('Piccolo')], [me('Flute', 1), me('Trumpet', 1)]],
  ['Piccolo Flute', [me('Piccolo')], [me('Flute', 1), me('Trumpet', 1)]],
  ['Picc Tpt', [me('Piccolo Trumpet')], [me('Flute', 1), me('Trumpet', 1), me('Piccolo')]],
  ['Picc. Tpt.', [me('Piccolo Trumpet')], [me('Flute', 1), me('Trumpet', 1), me('Piccolo')]],
  // An alto clarinet is its own instrument, as an alto flute is (PAIRED); an alto
  // sax is an alto saxophonist's, never a tenor's.
  ['Alto Cl', [me('Alto Clarinet'), me('Clarinet', 3, 'Alto Clarinet')], [me('Clarinet', 1), me('Bass Clarinet'), me('Alto Flute')]],
  ['Alto Clarinet', [me('Alto Clarinet')], [me('Clarinet', 1)]],
  ['Clarinet 1', [me('Clarinet', 1)], [me('Alto Clarinet')]],
  ['Alto Fl', [me('Alto Flute')], [me('Flute', 1)]],
  ['Alto Sax', [me('Saxophone', 1, 'Alto Saxophone'), me('Alto Saxophone', 1)], [me('Saxophone', 1, 'Tenor Saxophone'), me('Tenor Saxophone', 1), me('Clarinet', 1), me('Alto Flute')]],
  ['Alto Saxophone', [me('Saxophone', 1, 'Alto Saxophone')], [me('Saxophone', 1, 'Tenor Saxophone')]],
  ['Tenor Sax', [me('Saxophone', 2, 'Tenor Saxophone'), me('Tenor Saxophone', 1)], [me('Saxophone', 1, 'Alto Saxophone'), me('Alto Saxophone', 1)]],
  ['A. Sax.', [], [me('Saxophone', 1, 'Alto Saxophone'), me('Saxophone', 1, 'Tenor Saxophone'), me('Saxophone', 1)]],
  // A sax part that names no kind is every saxophonist's.
  ['Sax', [me('Saxophone', 1, 'Tenor Saxophone'), me('Saxophone', 1, 'Alto Saxophone'), me('Tenor Saxophone', 1), me('Saxophone', 2)], [me('Clarinet', 1)]],
  ['Saxophone', [me('Saxophone', 1, 'Tenor Saxophone'), me('Baritone Saxophone', 1), me('Saxophone', 2)], [me('Clarinet', 1)]],
  // A key is no instrument (#288): "Eb Cl" is a clarinet's, as "Clarinet in Eb" is.
  ['Eb Cl', [me('Clarinet', 1)], [me('Bass Clarinet'), me('Alto Clarinet')]],
  // A full stop parts two names, so a book for two instruments reaches both;
  // after a word that says which kind it joins them ("Bass. Cl.").
  ['Tbn. Tuba', [me('Trombone', 1), me('Tuba')], [me('Horn', 1)]],
  ['Hn. Tpt.', [me('Horn', 1), me('Trumpet', 1)], [me('Trombone', 1)]],
  ['Tpt. Hn.', [me('Trumpet', 1), me('Horn', 1)], [me('Trombone', 1)]],
  ['Fl. Ob.', [me('Flute', 1), me('Oboe', 1)], [me('Clarinet', 1)]],
  ['Cl. Bsn.', [me('Clarinet', 1), me('Bassoon', 1)], [me('Oboe', 1)]],
  ['Cb. Tuba', [me('Bass', 1), me('Tuba')], [me('Bassoon', 1)]],
  ['Bass. Cl.', [me('Bass Clarinet')], [me('Bass', 1), me('Clarinet', 1)]],
  ['Timp.', [me('Timpani'), me('Percussion', 1, 'Timpani')], [me('Percussion', 1), me('Trumpet', 1)]],
  ['Hp.', [me('Harp')], [me('Horn', 1)]],
  ['Kbd.', [me('Keyboard'), me('Piano'), me('Celesta')], [me('Harp')]],
  ['Cel.', [me('Celesta'), me('Keyboard')], [me('Cello', 1)]],
  // A lone letter names no instrument: "S.D., B.D." is a snare and a bass drum.
  ['Percussion (S.D., B.D.)', [me('Percussion', 1)], [me('Bass', 1), me('Double Bass', 1), me('Bass Clarinet')]],
  ['Perc. (S.D.)', [me('Percussion', 2)], [me('Bass', 1, 'Double Bass'), me('Cello', 1)]],
  // Three letter pairs name an instrument; no other does.
  ['E.H.', [me('English Horn'), me('Oboe', 2, 'English Horn')], [me('Horn', 1), me('Oboe', 1)]],
  ['E.H. 2', [me('Oboe', 2, 'English Horn')], [me('Oboe', 1, 'English Horn'), me('Horn', 2)]],
  ['S.D.', [me('Percussion', 1, 'Snare Drum')], [me('Bass', 1), me('Double Bass', 1)]],
  ['B.D.', [me('Percussion', 2, 'Bass Drum')], [me('Bass', 1), me('Double Bass', 1), me('Bass Clarinet')]],
  // Every kind of saxophone is its own: a "Saxophone" section is read by its instrument.
  ['Bari Sax', [me('Saxophone', 4, 'Baritone Saxophone'), me('Baritone Saxophone')], [me('Saxophone', 1, 'Alto Saxophone'), me('Saxophone', 2, 'Tenor Saxophone'), me('Saxophone', 1)]],
  ['Bari. Sax.', [me('Saxophone', 4, 'Baritone Saxophone')], [me('Saxophone', 1, 'Alto Saxophone'), me('Saxophone', 2, 'Tenor Saxophone')]],
  ['Bar. Sax', [me('Saxophone', 4, 'Bari Sax')], [me('Saxophone', 2, 'Tenor Saxophone')]],
  ['Sop. Sax', [me('Saxophone', 1, 'Soprano Saxophone')], [me('Saxophone', 1, 'Alto Saxophone'), me('Saxophone', 2, 'Tenor Saxophone')]],
  ['Bass Sax', [me('Saxophone', 5, 'Bass Saxophone')], [me('Saxophone', 1, 'Alto Saxophone'), me('Bass', 1), me('Double Bass', 1)]],
  ['C Melody Sax', [], [me('Saxophone', 1, 'Alto Saxophone'), me('Saxophone', 2, 'Tenor Saxophone'), me('Saxophone', 1)]],
  ['Alto Sax 1', [me('Saxophone', 1, 'Alto Saxophone')], [me('Saxophone', 1), me('Saxophone', 1, 'Tenor Saxophone')]],
  ['Saxes', [me('Saxophone', 1, 'Alto Saxophone'), me('Tenor Saxophone', 1)], [me('Clarinet', 1)]],
  ['Alto Saxes', [me('Saxophone', 1, 'Alto Saxophone')], [me('Saxophone', 2, 'Tenor Saxophone')]],
  // A kind after the instrument is read before it.
  ['Cl. Bass', [me('Bass Clarinet'), me('Clarinet', 3, 'Bass Clarinet')], [me('Clarinet', 1), me('Bass', 1), me('Double Bass', 1)]],
  ['Clarinet, Bass', [me('Bass Clarinet')], [me('Clarinet', 1), me('Bass', 1)]],
  ['Fl. Alto', [me('Alto Flute')], [me('Flute', 1)]],
  ['Sax Alto', [me('Saxophone', 1, 'Alto Saxophone')], [me('Saxophone', 2, 'Tenor Saxophone')]],
  ['Tbn. Bass', [me('Trombone', 3, 'Bass Trombone')], [me('Trombone', 1), me('Bass', 1)]],
  // Every short name of an instrument takes a kind after it.
  ['Trb. Bass', [me('Trombone', 3, 'Bass Trombone')], [me('Trombone', 3), me('Trombone', 1, 'Tenor Trombone'), me('Bass', 1)]],
  ['Trp Bass', [me('Bass Trumpet')], [me('Trumpet', 1), me('Bass', 1)]],
  ['Clar. Bass', [me('Bass Clarinet')], [me('Clarinet', 1), me('Bass', 1)]],
  // A double bassoon is a contrabassoon; "Db" stays a key.
  ['Dbl. Bsn.', [me('Contrabassoon'), me('Bassoon', 3, 'Contrabassoon')], [me('Bassoon', 2), me('Bass', 1)]],
  ['Dbl. Bsn. (Cbsn.)', [me('Contrabassoon')], [me('Bassoon', 2)]],
  ['Double Bassoon', [me('Contrabassoon')], [me('Bassoon', 1), me('Bass', 1)]],
  ['Trumpet in Db', [me('Trumpet', 1)], [me('Bass', 1), me('Double Bass', 1)]],
  ['Clar.', [me('Clarinet', 1)], [me('Alto Clarinet'), me('Bass Clarinet')]],
  ['Clar. 1', [me('Clarinet', 1)], [me('Clarinet', 2)]],
  ['Trbn. 3', [me('Trombone', 3)], [me('Trombone', 1)]],
  ['Tromb. 3', [me('Trombone', 3)], [me('Trumpet', 3)]],
  ['Trpt. 1', [me('Trumpet', 1)], [me('Trombone', 1)]],
  ['Hrn. 2', [me('Horn', 2)], [me('English Horn'), me('Horn', 1)]],
  ['Bsns. 1', [me('Bassoon', 1)], [me('Bass', 1)]],
  ['Cbn. 3', [me('Bassoon', 3, 'Contrabassoon')], [me('Bassoon', 3)]],
  // A short kind word joins too: no kind left bare to hand the book to the plain instrument.
  ['Pic. Fl.', [me('Piccolo'), me('Flute', 3, 'Piccolo')], [me('Flute', 1), me('Flute', 2)]],
  ['Pic. Tpt.', [me('Piccolo Trumpet')], [me('Trumpet', 1)]],
  ['Bs. Cl.', [me('Bass Clarinet')], [me('Clarinet', 1), me('Bass', 1)]],
  ['Alt. Sax', [me('Saxophone', 1, 'Alto Saxophone')], [me('Saxophone', 2, 'Tenor Saxophone'), me('Saxophone', 1)]],
  ['Alt. Fl.', [me('Alto Flute')], [me('Flute', 1)]],
  ['Alt Fl.', [me('Alto Flute')], [me('Flute', 1)]],
  ['Alt. Cl.', [me('Alto Clarinet')], [me('Clarinet', 1)]],
  ['Bass Dr.', [me('Percussion', 2, 'Bass Drum')], [me('Bass', 1), me('Double Bass', 1), me('Bass', 1, 'Bass')]],
  ['Sn. Dr.', [me('Percussion', 1, 'Snare Drum')], [me('Bass', 1)]],
  ['Cym.', [me('Percussion', 3, 'Cymbals')], [me('Violin I', 1)]],
  ['Tba.', [me('Tuba')], [me('Trombone', 1)]],
  // Kinds listed beside a saxophone are saxophones too.
  ['Alto/Tenor Sax', [me('Saxophone', 1, 'Alto Saxophone'), me('Saxophone', 2, 'Tenor Saxophone')], [me('Saxophone', 4, 'Baritone Saxophone'), me('Alto Flute')]],
  ['Alto & Tenor Sax', [me('Saxophone', 1, 'Alto Saxophone'), me('Saxophone', 2, 'Tenor Saxophone')], [me('Saxophone', 4, 'Baritone Saxophone')]],
  ['Sax Alto & Tenor', [me('Saxophone', 1, 'Alto Saxophone'), me('Saxophone', 2, 'Tenor Saxophone')], [me('Saxophone', 4, 'Baritone Saxophone')]],
  ['Alto/Tenor/Bari Sax', [me('Saxophone', 1, 'Alto Saxophone'), me('Saxophone', 2, 'Tenor Saxophone'), me('Saxophone', 4, 'Baritone Saxophone')], [me('Clarinet', 1)]],
  // An unnumbered book's bracket keeps its own number: only that chair plays the bracket.
  ['Tuba (Tbn. 3)', [me('Tuba'), me('Trombone', 3)], [me('Trombone', 1), me('Trombone', 2)]],
  ['Cbsn. (Bsn. 3)', [me('Contrabassoon'), me('Bassoon', 3)], [me('Bassoon', 2), me('Bassoon', 1)]],
  ['Timpani (Perc. 2)', [me('Timpani'), me('Percussion', 2)], [me('Percussion', 1)]],
  ['Vc. Cb.', [me('Cello', 1), me('Bass', 1)], [me('Viola', 1)]],
  ['Clarinet, Bass in Bb', [me('Bass Clarinet')], [me('Clarinet', 1), me('Bass', 1)]],
  // Only a kind that ends the name: these are two instruments each.
  ['Trumpet, Tenor Trombone', [me('Trumpet', 1), me('Trombone', 1)], [me('Horn', 1)]],
  ['Trombone, Bass Tuba', [me('Trombone', 1), me('Tuba')], [me('Bass', 1)]],
  // "Bar" is a baritone only before a sax.
  ['Bars 1-20', [], [me('Tuba', 1, 'Baritone'), me('Baritone'), me('Saxophone', 4, 'Baritone Saxophone')]],
  ['Bassoon (bars 2-4)', [me('Bassoon', 1)], [me('Tuba', 1, 'Baritone'), me('Baritone')]],
  // More short names.
  ['Celli', [me('Cello', 2)], [me('Viola', 1)]],
  ['Cbsn.', [me('Contrabassoon'), me('Bassoon', 3, 'Contrabassoon')], [me('Bassoon', 1), me('Bass', 1)]],
  ['Pno.', [me('Keyboard', 1, 'Piano'), me('Piano')], [me('Harp')]],
  ['Tymp.', [me('Percussion', 1, 'Timpani'), me('Timpani')], [me('Trumpet', 1)]],
  ['Trp. 1', [me('Trumpet', 1)], [me('Trumpet', 2), me('Trombone', 1)]],
  ['Trb. 2', [me('Trombone', 2)], [me('Trumpet', 2)]],
  ['Vcl.', [me('Cello', 1)], [me('Violin I', 1)]],
  ['Vlc.', [me('Cello', 1)], [me('Violin I', 1)]],
  ['Vl. 1', [me('Violin I', 2)], [me('Violin II', 2), me('Viola', 1)]],
  ['Vn. 2', [me('Violin II', 3)], [me('Violin I', 3)]],
  ['Glock.', [me('Percussion', 1, 'Glockenspiel')], [me('Violin I', 1)]],
  ['Xylo.', [me('Percussion', 2, 'Xylophone')], [me('Percussion', 1, 'Glockenspiel')]],
  ['Vibes', [me('Percussion', 3, 'Vibraphone')], [me('Violin I', 1)]],
);
for (const [label, yes, no] of pins) {
  for (const who of yes) check(mine(label, who), `"${label}" is the ${who.section || who.instrument} (${who.instrument ?? '-'}, seat ${who.seat ?? '-'})'s`);
  for (const who of no) check(!mine(label, who), `"${label}" is not the ${who.section || who.instrument} (${who.instrument ?? '-'}, seat ${who.seat ?? '-'})'s`);
}
// The school's rule reads no short names: they are AISO's alone.
check(!namesInstrument('vln', 'violin') && !namesInstrument('fl', 'flute') && !namesInstrument('celesta', 'piano'), 'namesInstrument (the school\'s) is unchanged');
// Per chair: a numbered "in F" book splits into horns, and no clarinet joins them.
check(partsForPlayer([{ label: 'Horn in F 1-2' }], [me('Horn', 2, 'Horn in F')]).length === 1
  && partsForPlayer([{ label: 'Horn in F 1-2' }], [me('Clarinet', 2, 'Clarinet in Bb')]).length === 0, 'Horn in F 1-2: the second horn, never the second clarinet');

// ── A doubler's parts (#doubling) ──
const card = ['Score', 'Flute 1', 'Flute 2', 'Piccolo', 'Oboe 1', 'Violins I', 'Violins II', 'Violas', 'Cellos', 'Basses', 'Horn 3-4', 'Trumpet 1', 'Harp', 'Solo Violin', 'Bassoon 1']
  .map(label => ({ label, role: label === 'Score' ? 'score' : 'part' }));
const labels = (r: { part: { label: string } }[]) => r.map(x => x.part.label).join();
const flute2 = { section: 'Flute', instrument: 'Flute', seat: 2 };
const both = partsForPlayer(card, playerSeats(flute2, [{ section: 'Piccolo' }]));
check(labels(both) === 'Flute 2,Piccolo', `a doubler gets both sections' parts (got ${labels(both)})`);
check(both.find(x => x.part.label === 'Flute 2')?.seat === flute2 && both.find(x => x.part.label === 'Piccolo')?.seat?.section === 'Piccolo', 'each part names the seat it is for');
check(labels(partsForPlayer(card, playerSeats(flute2, [{ section: 'Piccolo', seat: 1 }]))) === 'Flute 2,Piccolo', 'an extra seat carries no instrument: Piccolo seat 1 does not pick up Flute 1');
check(labels(partsForPlayer(card, playerSeats(null, [{ section: 'Piccolo' }]))) === 'Piccolo', 'no roster row: only the extra seat');
// With only the roster seat it is exactly the old answer (the formula MemberApp used, kept verbatim).
const oldMine = (person: Parameters<typeof partIsMine>[1]) => card.filter(part => person && partIsMine(part, person));
for (const person of [flute2, me('Violin I', 5), me('Violin II', 1), me('Bass', 2), me('Horn', 4), me('Solo Violin', 1), me('', 1, 'Trumpet'), me('Harp', 1), me('Cello', 4)]) {
  check(labels(partsForPlayer(card, playerSeats(person, []))) === oldMine(person).map(p => p.label).join(), `a non-doubler's parts are unchanged (${person.section || person.instrument})`);
}

// ── The seats a player is shown: their own doubles, three keys, nothing else ──
const sv = memberView('p1', { name: 'Pat Example' }, undefined, [], [], [
  { id: 'e1', data: { saidYes: ['p1', 'p2'], sections: [{ name: 'Flute', needed: 2 }], doubles: [
    { personnelId: 'p1', n: 2, section: 'Piccolo' },
    { personnelId: 'p2', n: 2, section: 'Alto Flute', seat: 1 },
    { personnelId: 'p1', n: 3, section: 'Alto Flute', seat: 2, note: 'internal' },
    { personnelId: 'p1', n: 4 }, null, 'junk',
  ] } },
  { id: 'e2', data: { doubles: 'not a list' } },
  { id: 'e3', data: { doubles: [{ personnelId: 'p2', n: 2, section: 'Piccolo' }] } },
]);
const seats = sv.seats ?? [];
check(seats.length === 2 && seats.every(x => x.eventId === 'e1'), `only this player's doubles (got ${JSON.stringify(seats)})`);
check(seats[0].section === 'Piccolo' && seats[0].seat === undefined && seats[1].seat === 2, 'section and seat come through');
check(seats.every(x => Object.keys(x).every(k => (MEMBER_SEAT_KEYS as readonly string[]).includes(k))), 'a seat carries only eventId, section, seat');
const st = JSON.stringify(sv);
for (const secret of ['p2', 'saidYes', 'needed', 'internal', '"n"']) check(!st.includes(secret), `"${secret}" is not in the view`);
check(JSON.stringify(memberView('p1', undefined, undefined, [], []).seats) === '[]', 'no concerts: no seats');
// One seat per section, as seatRows counts chairs: an extra seat in the player's own section, or a second in one, adds none.
{
  const twice = memberView('p1', { name: 'Pat Example', section: 'Flute', seat: 2 }, undefined, [], [], [
    { id: 'e1', data: { doubles: [
      { personnelId: 'p1', n: 2, section: ' flute ', seat: 3 },
      { personnelId: 'p1', n: 3, section: 'Piccolo', seat: 1 },
      { personnelId: 'p1', n: 4, section: 'PICCOLO', seat: 2 },
    ] } },
    { id: 'e2', data: { doubles: [{ personnelId: 'p1', n: 2, section: 'Piccolo' }] } },
  ]).seats ?? [];
  check(JSON.stringify(twice.map(x => [x.eventId, x.section, x.seat])) === '[["e1","Piccolo",1],["e2","Piccolo",null]]',
    `a double in the player's own section, or a repeat in one section, is no second seat; each concert on its own (got ${JSON.stringify(twice)})`);
}

// ── Part changes (#part-assignment) ──
const cl = [{ label: 'Clarinet 1', role: 'part' }, { label: 'Clarinet 2', role: 'part' }, { label: 'Trumpet 1', role: 'part' }, { label: 'Trumpet 3', role: 'part' }, { label: 'Contrabassoon', role: 'part' }, { label: 'Score', role: 'score' }];
const cla = { section: 'Clarinet', seat: 1 }, clb = { section: 'Clarinet', seat: 2 }, tp1 = { section: 'Trumpet', seat: 1 }, tp3 = { section: 'Trumpet', seat: 3 };
const ch = (holders: { label: string; ids: string[] }[], who: string) => holders.map(h => ({ label: h.label, mine: h.ids.includes(who) }));
const swap = [{ label: 'Clarinet 1', ids: ['b'] }, { label: 'Clarinet 2', ids: ['a'] }];
check(labels(partsForPlayer(cl, [cla], ch(swap, 'a'))) === 'Clarinet 2' && labels(partsForPlayer(cl, [clb], ch(swap, 'b'))) === 'Clarinet 1', 'clarinets switched: each gets the other\'s part only');
const cover = [{ label: 'Trumpet 1', ids: ['t3'] }];
check(labels(partsForPlayer(cl, [tp3], ch(cover, 't3'))) === 'Trumpet 1,Trumpet 3', '3rd covers 1st: 3rd gets both');
check(labels(partsForPlayer(cl, [tp1], ch(cover, 't1'))) === '', '3rd covers 1st: 1st gets neither');
check(partsForPlayer(cl, [tp3], ch(cover, 't3'))[0].assigned === true && !partsForPlayer(cl, [tp3], ch(cover, 't3'))[1].assigned, 'a part given by a change is marked assigned; a usual one is not');
check(labels(partsForPlayer(cl, [cla], ch([{ label: 'Clarinet 1', ids: [] }], 'a'))) === '', '[] gives nobody the part');
check(labels(partsForPlayer(cl, [{ section: 'Bassoon', seat: 3 }], ch([{ label: 'Contrabassoon', ids: ['bn3'] }], 'bn3'))) === 'Contrabassoon', 'a part nobody matches can be given by hand');
check(labels(partsForPlayer(cl, [cla], ch([{ label: 'Clarinet 9', ids: ['a'] }], 'a'))) === 'Clarinet 1', 'a change for a label the piece no longer has does nothing');
check(labels(partsForPlayer(cl, [cla], ch([{ label: 'Score', ids: ['a'] }], 'a'))).indexOf('Score') === -1, 'a change never hands anyone the score');

// What the player is told: whether each change touches them, never who else.
const pv = memberView('a', { name: 'Robin Sample', section: 'Clarinet', seat: 1 }, undefined, [], [], [
  { id: 'e1', data: { saidYes: ['a', 'b'], partHolders: [
    { pieceId: 'mozart', label: 'Clarinet 1', personnelIds: ['b'] },
    { pieceId: 'mozart', label: 'Clarinet 2', personnelIds: ['a'] },
    { pieceId: 'mozart', label: 'Trumpet 1', personnelIds: ['t3'] },
    { pieceId: 'mozart', label: 'Horn 1' }, null, { pieceId: 7, label: 'x', personnelIds: [] },
  ] } },
]);
const pc = pv.partChanges ?? [];
check(pc.length === 2 && pc.find(x => x.label === 'Clarinet 1')?.mine === false && pc.find(x => x.label === 'Clarinet 2')?.mine === true,
  `only the changes that touch this player, with mine true/false (got ${JSON.stringify(pc)})`);
check(pc.every(x => Object.keys(x).every(k => (MEMBER_PART_CHANGE_KEYS as readonly string[]).includes(k))), 'a change carries only eventId, pieceId, label, mine');
check(!/"b"|"t3"|personnelIds|saidYes/.test(JSON.stringify(pv)), 'no other player\'s id ever leaves');
check(labels(partsForPlayer(cl, [cla], pc.filter(x => x.pieceId === 'mozart'))) === 'Clarinet 2', 'the player page, from the projection alone, agrees with the staff answer');

// ── Chairs in one file (#parts-per-chair) ──
{
  const cs = (l: string) => partChairs(l).join('|');
  // Every multi-chair label on AISO's posted cards (session D's table, 2026-12-08). A hyphen is a list, never a range.
  const multi: Record<string, string> = {
    'Flute 1-2': 'Flute 1|Flute 2', 'Oboe 1-2': 'Oboe 1|Oboe 2', 'Clarinet 1-2': 'Clarinet 1|Clarinet 2', 'Bassoon 1-2': 'Bassoon 1|Bassoon 2',
    'Trumpet 1-2': 'Trumpet 1|Trumpet 2', 'Trombone 1-2': 'Trombone 1|Trombone 2', 'Horn 1-2': 'Horn 1|Horn 2', 'Horn 3-4': 'Horn 3|Horn 4',
    'Horn 1-3': 'Horn 1|Horn 3', 'Horn 2-4': 'Horn 2|Horn 4', 'Clarinet 1-3': 'Clarinet 1|Clarinet 3', 'Bassoon 1-3': 'Bassoon 1|Bassoon 3',
    'Horn 1-2-3': 'Horn 1|Horn 2|Horn 3', 'Trumpet 1-2-3': 'Trumpet 1|Trumpet 2|Trumpet 3', 'Trombone 1-2-3': 'Trombone 1|Trombone 2|Trombone 3',
    'Bassoon 1-2-3': 'Bassoon 1|Bassoon 2|Bassoon 3', 'Oboe 1 & 2': 'Oboe 1|Oboe 2',
  };
  for (const [l, want] of Object.entries(multi)) check(cs(l) === want, `${l} -> ${want} (got ${cs(l)})`);
  for (const l of ['Flute 2 (Clarinet)', 'Percussion 1 (Bells)', 'Percussion 1 (Timpani)', 'Trumpet 3 (Tromba Bassa)', 'Bass Trombone (Tuba)', 'Clarinet 1 in A',
    'Timpani and Percussion (Triangle)', 'Percussion (Snare Drum and Tambourine)', 'Piano-Vocal', 'Choir (SATB)', 'Violin 1', 'Violin 2']) check(cs(l) === l, `${l} stays one chair (got ${cs(l)})`);
  check(cs('Clarinet in Bb 1-2') === 'Clarinet in Bb 1|Clarinet in Bb 2', 'the number group is replaced in place');
  check(cs('Violins I') === 'Violins I' && cs('Flute 2') === 'Flute 2' && cs('Harp') === 'Harp', 'one chair: the label itself');
  const book = [{ label: 'Flute 1-2', role: 'part' }];
  const f1 = { section: 'Flute', seat: 1 }, f2 = { section: 'Flute', seat: 2 }, f3 = { section: 'Flute', seat: 3 };
  check(labels(partsForPlayer(book, [f1])) === 'Flute 1-2' && labels(partsForPlayer(book, [f2])) === 'Flute 1-2' && labels(partsForPlayer(book, [f3])) === '', 'each chair\'s player gets the file');
  check(labels(partsForPlayer([{ label: 'Horn 1-2-3' }], [{ section: 'Horn', seat: 2 }])) === 'Horn 1-2-3' && labels(partsForPlayer([{ label: 'Horn 1-3' }], [{ section: 'Horn', seat: 2 }])) === '',
    'the 2nd horn gets Horn 1-2-3, not Horn 1-3');
  const give = [{ label: 'Flute 2', mine: true }];
  check(labels(partsForPlayer(book, [f3], give)) === 'Flute 1-2' && partsForPlayer(book, [f3], give)[0].assigned === true, 'given one chair: the whole file, marked assigned');
  check(labels(partsForPlayer(book, [f2], [{ label: 'Flute 2', mine: false }])) === '', 'chair taken away: no file');
  check(labels(partsForPlayer(book, [f1], [{ label: 'Flute 2', mine: false }])) === 'Flute 1-2', 'the other chair is untouched');
  check(labels(partsForPlayer(book, [f1], [{ label: 'Flute 1-2', mine: false }])) === '' && labels(partsForPlayer(book, [f1], [{ label: 'Flute 1-2', mine: false }, { label: 'Flute 1', mine: true }])) === 'Flute 1-2',
    'a whole-file change still applies; a chair\'s own change beats it');
  // The projection tells the Flute 2 player about the chair change that takes Flute 2 away, and not about Flute 1.
  const yv = memberView('f2', { name: 'Sam Example', section: 'Flute', seat: 2 }, undefined, [], [], [
    { id: 'e1', data: { partHolders: [{ pieceId: 'yao', label: 'Flute 2', personnelIds: ['f3'] }, { pieceId: 'yao', label: 'Flute 1', personnelIds: ['f9'] }] } },
  ]);
  check((yv.partChanges ?? []).map(x => `${x.label}:${x.mine}`).join() === 'Flute 2:false', `chair changes reach only the chair's players (got ${JSON.stringify(yv.partChanges)})`);
  const pc2 = { label: 'Flute 1-2', path: 'members/parts/yao/Flute 1-2.pdf' };
  check(!partAllowed(yv, { id: 'yao', memberParts: [pc2] }, on('yao', 'e1'), pc2.path) && partAllowed({ ...yv, partChanges: [] }, { id: 'yao', memberParts: [pc2] }, on('yao', 'e1'), pc2.path),
    'the function serves the file exactly when the page lists it');
}

// ── partAllowed: the memberPart function's test (#parts-guard) ──
{
  const P = (label: string, role = 'part') => ({ label, role, path: `members/parts/pc/${label}.pdf`, sha256: '' });
  const piece = { id: 'pc', memberParts: [P('Score', 'score'), P('Flute 1'), P('Flute 2'), P('Piccolo'), P('Oboe 1')] };
  const fl2 = { person: { section: 'Flute', instrument: 'Flute', seat: 2 }, seats: [], partChanges: [] };
  const ok = (v: Parameters<typeof partAllowed>[0], label: string, ev: string[] = ['e1']) => partAllowed(v, piece, on('pc', ...ev), `members/parts/pc/${label}.pdf`);
  check(ok(fl2, 'Flute 2'), 'a player gets their own chair\'s part');
  check(!ok(fl2, 'Flute 2', []), 'called to nothing: not even their own chair (no roster-seat fallback)');
  check(!ok(fl2, 'Flute 1') && !ok(fl2, 'Oboe 1'), 'never another chair\'s part');
  // A score to study (#study-scores; Grant, 2026-12-19): every player called to the piece may open its score, marked `study`.
  check(ok(fl2, 'Score'), 'a player called to the piece may open its score');
  check(!ok(fl2, 'Score', []) && !partAllowed(fl2, piece, on('other', 'e1'), 'members/parts/pc/Score.pdf'), 'called to nothing, or only to another piece\'s call: no score');
  check(!partAllowed(fl2, piece, [{ id: 'e1', type: 'Concert', status: 'Cancelled', pieceIds: ['pc'] }], 'members/parts/pc/Score.pdf'), 'a cancelled call gives no score');
  check(partAllowed(fl2, piece, [{ id: 'r1', type: 'Rehearsal', pieceIds: ['pc'] }], 'members/parts/pc/Score.pdf'), 'a rehearsal of the piece they are called to does');
  const study = (v: Parameters<typeof pieceParts>[0], calls: PartCall[]) => pieceParts(v, piece, calls).map(x => `${x.part.label}${x.study ? '~' : ''}`).join();
  check(study(fl2, on('pc', 'e1')) === 'Score~,Flute 2', `the score is marked study, their own part is not (got ${study(fl2, on('pc', 'e1'))})`);
  // The conductor (#conductor-scores): a call their podium contract covers gives them its scores, and only those.
  const maestro = { person: { name: 'Conductor' }, seats: [], partChanges: [] };
  const conducted = (ids: string[], podium: string[]) => on('pc', ...ids).map(e => (podium.includes(e.id) ? { ...e, podium: true } : e));
  check(partAllowed(maestro, piece, conducted(['e1'], ['e1']), 'members/parts/pc/Score.pdf'), 'the conductor gets the score of a piece on a call they conduct');
  check(study(maestro, conducted(['e1'], ['e1'])) === 'Score', 'the conductor\'s score is theirs to keep and book, not a study score');
  check(study(maestro, conducted(['e1'], [])) === 'Score~' && study(maestro, conducted(['e1'], ['e2'])) === 'Score~',
    'on a call they do not conduct, the score is a study score, as for any player called to it');
  check(!partAllowed(maestro, piece, on('other', 'e1'), 'members/parts/pc/Score.pdf'), 'nor any score for a piece only on another call');
  check(pieceParts(maestro, piece, conducted(['e1'], ['e1'])).map(x => x.part.label).join() === 'Score', 'a conductor gets the scores and no chair\'s part');
  check(pieceParts(fl2, piece, conducted(['e1'], ['e1'])).map(x => x.part.label).join() === 'Score,Flute 2', 'a player who also conducts the call gets their chair and the score');
  check(!ok({ ...fl2, person: null }, 'Flute 2'), 'no roster row, no part');
  check(!partAllowed(fl2, piece, on('pc', 'e1'), 'members/parts/pc/Not posted.pdf'), 'only a posted part of this piece');
  check(!partAllowed(fl2, { id: 'pc', memberParts: [{ label: 'Flute 2', path: 'signupSignedForms/x.pdf' }] }, on('pc', 'e1'), 'signupSignedForms/x.pdf'),
    'a posted path outside members/parts/<piece>/ is refused');
  check(!partAllowed(fl2, { id: 'pc', memberParts: [{ label: 'Flute 2', path: 'members/parts/pc/../other/x.pdf' }] }, on('pc', 'e1'), 'members/parts/pc/../other/x.pdf'), 'no ..');
  check(!partAllowed(fl2, { id: 'other', memberParts: piece.memberParts }, on('pc', 'e1'), 'members/parts/pc/Flute 2.pdf'), 'the path must be under the piece it names');
  const dbl = { ...fl2, seats: [{ eventId: 'e2', section: 'Piccolo', seat: 1 }] };
  check(ok(dbl, 'Piccolo', ['e1', 'e2']) && !ok(dbl, 'Piccolo', ['e1']), 'a doubled seat counts only on a concert the piece is on');
  const away = { ...fl2, partChanges: [{ eventId: 'e1', pieceId: 'pc', label: 'Flute 2', mine: false }] };
  check(!ok(away, 'Flute 2', ['e1']) && ok(away, 'Flute 2', ['e1', 'e3']), 'a part taken away on its only concert is refused; kept where it is still theirs');
  // A part change governs ONE concert: taken on A only, it is still listed (the page) and served (the guard) for B.
  const listed = (calls: PartCall[]) => pieceParts(away, piece, calls).filter(x => !x.study).map(x => x.part.label).join();
  check(listed(on('pc', 'e1', 'e3')) === 'Flute 2' && ok(away, 'Flute 2', ['e3', 'e1']) && listed(on('pc', 'e1')) === '',
    'taken on concert A only: still listed and served for concert B, and not for A alone (A\'s book)');
  const given = { ...fl2, partChanges: [{ eventId: 'e1', pieceId: 'pc', label: 'Oboe 1', mine: true }] };
  check(ok(given, 'Oboe 1', ['e1']), 'a part given to them by a part change is theirs');
  // The guard asks the same matcher as the page: the review's books are refused to the wrong player.
  const rv = { id: 'rv', memberParts: ['Horn in F 1', 'Alto Flute', 'Bass Flute'].map(l => ({ label: l, role: 'part', path: `members/parts/rv/${l}.pdf` })) };
  const as = (person: ReturnType<typeof me>) => ({ person, seats: [], partChanges: [] });
  const serves = (person: ReturnType<typeof me>, l: string) => partAllowed(as(person), rv, on('rv', 'e1'), `members/parts/rv/${l}.pdf`);
  check(!serves(me('Clarinet', 1, 'Clarinet in Bb'), 'Horn in F 1') && serves(me('Horn', 1, 'Horn'), 'Horn in F 1'), 'memberPart: Horn in F 1 to the first horn, never the first clarinet');
  check(!serves(me('Saxophone', 1, 'Alto Saxophone'), 'Alto Flute') && serves(me('Alto Flute'), 'Alto Flute'), 'memberPart: Alto Flute never to the alto sax');
  check(!serves(me('Bass', 1, 'Double Bass'), 'Bass Flute') && serves(me('Bass Flute'), 'Bass Flute'), 'memberPart: Bass Flute never to the double bass');
}

// ── A section's principal on one concert takes chair 1 (#section-principal) ──
{
  const people = [
    { id: 'a', section: 'Flute', seat: 1 }, { id: 'b', section: 'Flute', seat: 2 }, { id: 'c', section: 'Flute', seat: 3 },
    { id: 'o', section: 'Oboe', seat: 1 },
  ];
  const seatOf = (r: { people: { id: string; seat?: number }[] }, id: string) => r.people.find(p => p.id === id)?.seat;
  const none = withPrincipals(people, []);
  check(JSON.stringify(none.people) === JSON.stringify(people), 'no principals: every seat as on the roster');
  const r = withPrincipals(people, [], [{ section: 'flute', personnelId: 'c' }]);
  check(seatOf(r, 'c') === 1 && seatOf(r, 'a') === 3 && seatOf(r, 'b') === 2, 'the principal takes chair 1; chair 1 takes the principal\'s seat; the rest stay');
  check(r.people.find(p => p.id === 'c')?.principal === true && !r.people.some(p => p.id !== 'c' && p.principal), 'only the principal is marked');
  check(seatOf(r, 'o') === 1, 'another section is untouched');
  check(people[0].seat === 1 && people[2].seat === 3, 'the roster rows passed in are never changed');
  const already = withPrincipals(people, [], [{ section: 'Flute', personnelId: 'a' }]);
  check(seatOf(already, 'a') === 1 && seatOf(already, 'b') === 2 && already.people[0].principal === true, 'a principal already in chair 1 moves nobody');
  const gone = withPrincipals(people, [], [{ section: 'Flute', personnelId: 'o' }]);
  check(JSON.stringify(gone.people) === JSON.stringify(people), 'a principal with no seat in the section changes nothing');
  // A principal by an extra seat (#doubling): Oboe 1 doubling Flute, seat 4, leads the flutes.
  const d = withPrincipals(people, [{ personnelId: 'o', n: 2, section: 'Flute', seat: 4 }], [{ section: 'Flute', personnelId: 'o' }]);
  check(d.doubles[0].seat === 1 && d.doubles[0].principal === true && seatOf(d, 'a') === 4 && seatOf(d, 'o') === 1 && !d.people.find(p => p.id === 'o')?.principal,
    'a principal by an extra seat takes chair 1 there; their own section is untouched');

  // The player's own view: per concert, and never anyone else's seat.
  const concerts = [
    { id: 'e1', data: { principals: [{ section: 'Flute', personnelId: 'c' }], saidYes: ['a', 'c'] } },
    { id: 'e2', data: {} },
  ];
  const roster = [{ id: 'c', data: { section: 'Flute', seat: 3, notes: 'secret note', name: 'Cee' } }];
  const va = memberView('a', { section: 'Flute', instrument: 'Flute', seat: 1 }, undefined, [], [], concerts, roster);
  check(JSON.stringify(va.chairs) === JSON.stringify([{ eventId: 'e1', seat: 3 }]), 'chair 1 moved out sees the principal\'s seat on that concert only');
  check(!JSON.stringify(va).includes('secret note') && !JSON.stringify(va).includes('Cee') && !JSON.stringify(va).includes('"c"'), 'the principal\'s row and id never reach another player');
  const vc = memberView('c', { section: 'Flute', instrument: 'Flute', seat: 3 }, undefined, [], [], concerts, []);
  check(JSON.stringify(vc.chairs) === JSON.stringify([{ eventId: 'e1', seat: 1, principal: true }]), 'the principal sees chair 1 and the mark');
  for (const c of [...(va.chairs ?? []), ...(vc.chairs ?? [])]) check(Object.keys(c).every(k => (MEMBER_CHAIR_KEYS as readonly string[]).includes(k)), 'a chair carries only its allowlisted keys');
  const meA = { section: 'Flute', instrument: 'Flute', seat: 1 };
  const fl = [{ label: 'Flute 1' }, { label: 'Flute 3' }];
  check(partsForPlayer(fl, concertSeats(meA, va, 'e1')).map(x => x.part.label).join() === 'Flute 3', 'on e1 the usual chair 1 gets the Flute 3 part');
  check(partsForPlayer(fl, concertSeats(meA, va, 'e2')).map(x => x.part.label).join() === 'Flute 1', 'on e2 (no principal) Flute 1 as usual');
  check(partsForPlayer(fl, concertSeats({ section: 'Flute', instrument: 'Flute', seat: 3 }, vc, 'e1')).map(x => x.part.label).join() === 'Flute 1', 'the principal gets the Flute 1 part');
  const pc = { id: 'pc', memberParts: [{ label: 'Flute 1', path: 'members/parts/pc/Flute 1.pdf' }, { label: 'Flute 3', path: 'members/parts/pc/Flute 3.pdf' }] };
  // #reader-layers (Grant, 2026-12-14): the principal has every part of the section they lead; the others are to mark, not to play (`bowing`).
  check(partAllowed(vc, pc, on('pc', 'e1'), 'members/parts/pc/Flute 1.pdf') && partAllowed(vc, pc, on('pc', 'e1'), 'members/parts/pc/Flute 3.pdf'), 'the server hands the principal Flute 1, and Flute 3 as the section\'s other part');
  {
    const got = pieceParts(vc, { ...pc, eventIds: ['e1'] }, on('pc', 'e1'));
    check(got.map(x => `${x.part.label}${x.bowing ? '*' : ''}`).join() === 'Flute 1,Flute 3*', 'the part they play is theirs by the seat; the section\'s other part is marked as one to mark');
    check(pieceParts(va, { ...pc, eventIds: ['e1'] }, on('pc', 'e1')).map(x => `${x.part.label}${x.bowing ? '*' : ''}`).join() === 'Flute 3', 'a section player gets their own part and no other');
    const sec = { section: 'Flute', instrument: 'Flute', seat: 1 };
    check(isSectionBook({ label: 'Flute 2' }, sec) && isSectionBook({ label: 'Flute 1 & 2' }, sec) && isSectionBook({ label: 'Flutes' }, sec), 'a section\'s book: any chair of that section');
    check(!isSectionBook({ label: 'Piccolo' }, sec) && !isSectionBook({ label: 'Oboe 1' }, sec) && !isSectionBook({ label: 'Score', role: 'score' }, sec) && !isSectionBook({ label: 'Flute 2' }, {}), '...never another section\'s, the score, or anything for a seat with no section');
    check(isSectionBook({ label: 'Violins II' }, { section: 'Violin II', instrument: 'Violin' }) && !isSectionBook({ label: 'Violins I' }, { section: 'Violin II', instrument: 'Violin' }), 'the seconds\' principal leads the seconds\' book, never the firsts\'');
    // The section alone where there is one (security review, 2026-12-14): a violinist who leads the violas for a concert leads no violin book.
    const guest = { section: 'Viola', instrument: 'Violin' };
    check(isSectionBook({ label: 'Viola' }, guest) && !isSectionBook({ label: 'Violins I' }, guest) && !isSectionBook({ label: 'Violins II' }, guest) && !isSectionBook({ label: 'Violin 2' }, guest), 'a row\'s instrument adds nothing to the section it leads');
    check(!isSectionBook({ label: 'Oboe 2' }, { section: 'English Horn', instrument: 'Oboe' }) && !isSectionBook({ label: 'Trumpet 3' }, { section: 'Horn', instrument: 'Trumpet' }), '...for winds and brass alike');
    check(isSectionBook({ label: 'Harp' }, { instrument: 'Harp' }) && isSectionBook({ label: 'Harp' }, { section: ' ', instrument: 'Harp' }), 'a row with no section is led by its instrument');
  }
  check(!partAllowed(va, pc, on('pc', 'e1'), 'members/parts/pc/Flute 1.pdf') && partAllowed(va, pc, on('pc', 'e1', 'e2'), 'members/parts/pc/Flute 1.pdf'), 'chair 1 moved out loses Flute 1 on that concert only');
  // A rehearsal of that concert carries no mark: it never hands chair 1 back.
  const withReh = [...on('pc', 'e1'), { id: 'r1', type: 'Rehearsal', pieceIds: ['pc'] }];
  check(!partAllowed(va, pc, withReh, 'members/parts/pc/Flute 1.pdf') && partAllowed(va, pc, withReh, 'members/parts/pc/Flute 3.pdf'),
    'the rehearsal before a concert with a principal does not give chair 1 back');
  const vb = memberView('b', { section: 'Flute', seat: 2 }, undefined, [], [], concerts, roster);
  check(!vb.chairs?.length, 'a player the mark does not move gets no chair entry');
}

// ── A chair for one concert only (#concert-chair) ──
// A Violin II player seated in Violins I, chair 3, for one concert: that
// concert's cards, page and part guard read Violins I; every other concert,
// and the roster row itself, still read Violin II, chair 5.
{
  const people = [{ id: 'v', section: 'Violin II', seat: 5 }, { id: 'w', section: 'Violin I', seat: 1 }];
  const moved = withConcertChairs(people, [{ personnelId: 'v', section: 'Violin I', seat: 3 }]);
  check(moved[0].section === 'Violin I' && moved[0].seat === 3 && moved[1] === people[1], 'a concert chair replaces section and seat; everyone else is the same row');
  check(people[0].section === 'Violin II' && people[0].seat === 5, 'the roster row passed in is never changed');
  check(!('seat' in withConcertChairs(people, [{ personnelId: 'v', section: 'Percussion' }])[0]), 'a concert chair with no seat seats nobody by number');
  // Before the principal: the moved player can lead the section they were moved into.
  const led = withPrincipals(withConcertChairs(people, [{ personnelId: 'v', section: 'Violin I', seat: 3 }]), [], [{ section: 'Violin I', personnelId: 'v' }]);
  check(led.people[0].seat === 1 && led.people[0].principal === true && led.people[1].seat === 3, 'a principal mark reads the concert chair, not the roster one');

  const concerts = [{ id: 'e1', data: { chairs: [{ personnelId: 'v', section: 'Violin I', seat: 3 }, { personnelId: 'x', section: 'Viola', seat: 9 }] } }, { id: 'e2', data: {} }];
  const vv = memberView('v', { section: 'Violin II', instrument: 'Violin', seat: 5 }, undefined, [], [], concerts);
  check(JSON.stringify(vv.chairs) === JSON.stringify([{ eventId: 'e1', section: 'Violin I', seat: 3 }]), 'the player sees their chair on that concert only');
  check(!JSON.stringify(vv).includes('Viola') && !JSON.stringify(vv).includes('"x"'), 'another player\'s concert chair never reaches them');
  const vw = memberView('w', { section: 'Violin I', instrument: 'Violin', seat: 1 }, undefined, [], [], concerts);
  check(!vw.chairs?.length, 'a player with no concert chair gets no chair entry');
  const meV = { section: 'Violin II', instrument: 'Violin', seat: 5 };
  const vl = [{ label: 'Violins I' }, { label: 'Violins II' }];
  check(partsForPlayer(vl, concertSeats(meV, vv, 'e1')).map(x => x.part.label).join() === 'Violins I', 'on that concert they get the Violins I part');
  check(partsForPlayer(vl, concertSeats(meV, vv, 'e2')).map(x => x.part.label).join() === 'Violins II', 'on another concert, their usual Violins II');
  const pv = { id: 'pv', memberParts: [{ label: 'Violins I', path: 'members/parts/pv/Violins I.pdf' }, { label: 'Violins II', path: 'members/parts/pv/Violins II.pdf' }] };
  check(partAllowed(vv, pv, on('pv', 'e1'), 'members/parts/pv/Violins I.pdf') && !partAllowed(vv, pv, on('pv', 'e1'), 'members/parts/pv/Violins II.pdf'),
    'the server hands them the concert chair\'s part, not their usual one');
  // The player page tells its own row from an "also plays" row by the
  // `instrument` key (MemberApp's own()): the player's row carries it, even
  // with no instrument on file and moved by a concert chair; an extra seat never.
  const pp = { id: 'pv', memberParts: [...pv.memberParts, { label: 'Piccolo', path: 'members/parts/pv/Piccolo.pdf' }] };
  for (const person of [{ section: 'Violin II', instrument: 'Violin', seat: 5 }, { section: 'Violin II', seat: 5 }]) {
    const withExtra = { ...memberView('v', person, undefined, [], [], concerts), seats: [{ eventId: 'e1', section: 'Piccolo', seat: 1 }] };
    const got = pieceParts(withExtra, pp, on('pv', 'e1'));
    const row = (l: string) => got.find(x => x.part.label === l)?.seat;
    check(!!row('Violins I') && 'instrument' in row('Violins I')! && !!row('Piccolo') && !('instrument' in row('Piccolo')!),
      `the player's own row carries instrument and an extra seat never does (${JSON.stringify(got.map(x => [x.part.label, x.seat]))})`);
  }
}

// ── Only the calls a player is called to give parts (#parts-guard) ──
// partAllowed is pieceParts, the page's own "My parts", over the calls the
// player is CALLED to (calledIds). A piece on someone else's concert is not theirs.
{
  const P = (label: string) => ({ label, role: 'part', path: `members/parts/pc/${label}.pdf` });
  const piece = { id: 'pc', memberParts: [P('Flute 1'), P('Flute 2')] };
  const fl2 = { person: { section: 'Flute', instrument: 'Flute', seat: 2 }, seats: [], partChanges: [] };
  const may = (calls: PartCall[], extra: { eventIds?: string[] } = {}) => partAllowed(fl2, { ...piece, ...extra }, calls, 'members/parts/pc/Flute 2.pdf');
  check(may(on('pc', 'e1')), 'their chair, on a concert they are called to');
  check(!may(on('other', 'e1')), 'their chair, on a piece only on a concert they are not called to: refused');
  check(!may([]), 'called to nothing: refused');
  check(!may([{ id: 'e1', type: 'Concert', status: 'Cancelled', pieceIds: ['pc'] }]), 'a cancelled call gives nothing');
  check(may([{ id: 'r1', type: 'Rehearsal', pieceIds: ['pc'] }]), 'a called rehearsal of the piece (a concert\'s lead-up) gives the roster seat\'s part');
  // A piece is on a concert when EITHER side links them, as the Program section reads it.
  const linkedOnly = { id: 'e1', type: 'Concert', pieceIds: ['other'] };
  check(may([linkedOnly], { eventIds: ['e1'] }) && pieceParts(fl2, { ...piece, eventIds: ['e1'] }, [linkedOnly]).length === 1,
    'linked from the piece\'s side only (its eventIds): served and listed');
  check(may(on('pc', 'e1'), { eventIds: [] }) && pieceParts(fl2, piece, on('pc', 'e1')).length === 1, 'linked from the program side only (pieceIds): served and listed');
  check(!may([linkedOnly], { eventIds: ['e9'] }) && pieceParts(fl2, { ...piece, eventIds: ['e9'] }, [linkedOnly]).length === 0,
    'linked to a concert they are not called to: refused and not listed');
  check(may(on('other', 'e1').concat(on('pc', 'e2'))), 'one called concert with it is enough');
  check(pieceParts(null, piece, on('pc', 'e1')).length === 0, 'no view yet: no parts');
  check(callsUntil('2026-12-11') === '2027-06-09' && callsUntil('2027-03-01') === '2027-08-28', 'the window is today plus 180 days');
  // One clock: the org's zone, never the device's or the server's.
  const c1 = orgClock('America/New_York', new Date('2026-12-12T03:30:00Z'));
  check(c1.today === '2026-12-11' && c1.now === '22:30', `10:30 pm in New York is still the 11th there (got ${JSON.stringify(c1)})`);
  const c2 = orgClock('America/New_York', new Date('2026-12-12T05:05:00Z'));
  check(c2.today === '2026-12-12' && c2.now === '00:05', `just past midnight reads 00:05, never 24:05 (got ${JSON.stringify(c2)})`);
  const show = { date: '2026-12-11', startTime: '19:30', endTime: '21:00' };
  check(!isOver(show, '2026-12-11', '20:59') && isOver(show, '2026-12-11', '21:00') && !isOver(show, '2026-12-10', '23:59'), 'a call is over from its end, on its own day');
  check(!isOver({ date: '2026-12-11' }, '2026-12-11', '23:59') && isOver({ date: '2026-12-11', startTime: '19:30' }, '2026-12-11', '19:30'), 'no time: all day; no end: from its start');
}

// The contract email (#contract-mail): when it goes, and what it may name.
{
  const sent = { status: 'Sent', personnelId: 'p', baseRateCents: 45000, termsText: 'T', eventIds: ['g'] };
  check(contractNotice(undefined, sent) === 'ready' && contractNotice({ ...sent, status: 'Draft' }, sent) === 'ready', 'made Sent, or moved to Sent: ready');
  check(contractNotice(sent, { ...sent, baseRateCents: 50000 }) === 'updated' && contractNotice(sent, { ...sent, termsText: 'T2' }) === 'updated', 'a Sent contract changed where the player sees it: updated');
  check(contractNotice(sent, { ...sent, notes: 'staff only', updatedAt: 9, updatedBy: 'x' }) === null, 'a staff note or a stamp is no notice');
  check(contractNotice(sent, { ...sent, status: 'Signed' }) === null && contractNotice(undefined, { ...sent, status: 'Draft' }) === null && contractNotice(sent, undefined) === null,
    'signing, a draft, and a delete are no notice');
  const voided = { ...sent, status: 'Void', updatedAt: 20 };
  check(contractNotice(sent, voided) === 'withdrawn' && contractNotice({ ...sent, status: 'Signed' }, voided) === 'withdrawn'
    && contractNotice({ ...sent, status: 'Countersigned' }, voided) === 'withdrawn', 'a contract the player was sent, voided in the Hub: withdrawn');
  check(contractNotice({ ...sent, status: 'Draft' }, voided) === null && contractNotice(voided, { ...voided, notes: 'n', updatedAt: 21 }) === null,
    'a draft nobody saw, or a note on a void contract, is no notice');
  // The sheet and the Hub's automatic writes stamp mailQuietAt with their own updatedAt: never a notice.
  const quiet = (d: Record<string, unknown>) => ({ ...d, updatedAt: 30, mailQuietAt: 30 });
  check(contractNotice({ ...sent, status: 'Draft' }, quiet(sent)) === null && contractNotice(sent, quiet({ ...sent, baseRateCents: 1 })) === null
    && contractNotice(sent, quiet(voided)) === null, 'a sheet pass or an automatic write never mails: not ready, not updated, not withdrawn');
  check(contractNotice(quiet(sent), { ...sent, mailQuietAt: 30, updatedAt: 31, baseRateCents: 1 }) === 'updated'
    && contractNotice(quiet(sent), { ...voided, mailQuietAt: 30, updatedAt: 31 }) === 'withdrawn',
    'a person\'s next change moves updatedAt, so an old stamp silences nothing');
  const evs = [{ id: 'g', type: 'Concert', title: 'Gala', date: '2027-01-09' }, { id: 'h', type: 'Concert', title: 'Pops', date: '2027-02-06' }, { id: 'r', type: 'Rehearsal', date: '2027-01-07' }];
  check(contractLabel(sent, evs) === 'Gala, Sat, Jan 9', `one concert by name and day (got ${contractLabel(sent, evs)})`);
  check(contractLabel({ eventIds: ['h', 'r', 'g'] }, evs) === 'Gala, Sat, Jan 9 and 1 more', 'the first concert, and how many more; a rehearsal is not counted beside concerts');
  check(contractLabel({ eventIds: ['r'] }, evs) === 'Rehearsal, Thu, Jan 7' && contractLabel({ eventIds: ['gone'] }, evs) === 'your calls', 'a rehearsal-only contract, and one whose calls are gone');
  check(contractLabel({ season: '2026-27' }, []) === 'the 2026-27 season' && contractLabel({}, []) === 'the season', 'a season contract');
  check(!/\d{3}|\$/.test(contractLabel(sent, evs) + contractReadyLine(contractLabel(sent, evs))), 'never an amount');
}

// ── The calls a player is excused from (#time-off-mark): their own Excused
// marks only, as event ids, and nothing else of the roll ──
{
  const roll = [
    { id: 'e1__p1', data: { personnelId: 'p1', eventId: 'e1', status: 'Excused', updatedBy: 'Camille', updatedByRole: 'director', updatedAt: 1 } },
    { id: 'e2__p1', data: { personnelId: 'p1', eventId: 'e2', status: 'Absent', updatedBy: 'Camille' } },
    { id: 'e3__p1', data: { personnelId: 'p1', eventId: 'e3', status: 'Late' } },
    { id: 'e4__p2', data: { personnelId: 'p2', eventId: 'e4', status: 'Excused' } },
  ];
  const ex = memberView('p1', undefined, undefined, [], [], [], [], roll).excused;
  check(JSON.stringify(ex) === '["e1"]', `only the player's own Excused marks, as event ids (got ${JSON.stringify(ex)})`);
  check(!JSON.stringify(memberView('p1', undefined, undefined, [], [], [], [], roll)).includes('Camille'), 'never who marked it');
  check(JSON.stringify(memberView('p1', undefined, undefined, [], []).excused) === '[]', 'no marks: excused from nothing');
}

// ── The concertmaster gets every string book on their calls (#concertmaster) ──
// A standing mark on the roster row (`personnel.concertmaster`), carried to the
// player by the person allowlist, so memberHome's page and the memberPart guard
// read the same flag. pieceParts / partAllowed are the one answer for both.
{
  check(MEMBER_PERSON_KEYS.includes('concertmaster'), 'the person allowlist carries the concertmaster mark (page and guard both read it)');
  check(memberView('p1', { name: 'B', concertmaster: true, notes: 'x' }, undefined, [], []).person?.concertmaster === true, 'memberView hands the mark through');
  const strings = ['Violins I', 'Violin II', 'Violin 2', 'Viola', 'Violas', 'Violoncello', 'Cello', 'Celli', 'Basses', 'Double Bass', 'Contrabass', 'Cello and Bass', 'Vla.', 'Vc.', 'Cb.', 'Violin 1-2'];
  for (const l of strings) check(isStringBook({ label: l }), `"${l}" is a string book`);
  const notStrings = ['Score', 'Solo Violin', 'Violin I (Solo)', 'Harp', 'Bass Trombone', 'Bass Trombone (Tuba)', 'Bass Clarinet', 'Contrabassoon', 'Bass Drum', 'Flute 1', 'Horn 3-4', 'Timpani', 'Piano'];
  for (const l of notStrings) check(!isStringBook({ label: l }), `"${l}" is no string book`);
  check(!isStringBook({ label: 'Violins I', role: 'score' }), 'a score is nobody\'s, string label or not');

  const P = (label: string, role = 'part') => ({ label, role, path: `members/parts/nyc/${label}.pdf` });
  const piece = { id: 'nyc', memberParts: [P('Score', 'score'), P('Violins I'), P('Violins II'), P('Viola'), P('Cello'), P('Bass'), P('Flute 1'), P('Solo Violin'), P('Bass Trombone')] };
  type View = Parameters<typeof partAllowed>[0];
  const cm: View = { person: { section: 'Violin I', instrument: 'Violin', seat: 1, concertmaster: true }, seats: [], partChanges: [], chairs: [] };
  const vln1: View = { ...cm, person: { section: 'Violin I', instrument: 'Violin', seat: 1 } };
  const may = (v: View, label: string, calls = on('nyc', 'e1')) => partAllowed(v, piece, calls, `members/parts/nyc/${label}.pdf`);
  for (const l of ['Violins I', 'Violins II', 'Viola', 'Cello', 'Bass']) check(may(cm, l), `the concertmaster's memberPart serves ${l}`);
  for (const l of ['Flute 1', 'Solo Violin', 'Bass Trombone']) check(!may(cm, l), `but never ${l}`);
  check(may(cm, 'Score') && pieceParts(cm, piece, on('nyc', 'e1')).find(x => x.part.label === 'Score')?.study === true, 'the score only to study, as for every player called to it');
  check(may(vln1, 'Violins I') && !['Violins II', 'Viola', 'Cello', 'Bass'].some(l => may(vln1, l)), 'a plain Violin 1 player gets Violins I and is refused every other string book');
  check(!may(cm, 'Viola', on('other', 'e1')) && !may(cm, 'Viola', []), 'only pieces on a call they are called to: no call, no string books');
  check(!may(cm, 'Viola', [{ id: 'e1', type: 'Concert', status: 'Cancelled', pieceIds: ['nyc'] }]), 'a cancelled call gives the concertmaster nothing either');
  check(may(cm, 'Cello', [{ id: 'r1', type: 'Rehearsal', pieceIds: ['nyc'] }]), 'a piece only on a rehearsal they are called to: string books too');
  const got = pieceParts(cm, piece, on('nyc', 'e1')).filter(x => !x.study);
  check(got.map(x => `${x.part.label}${x.bowing ? '*' : ''}`).join() === 'Violins I,Violins II*,Viola*,Cello*,Bass*',
    `their own book plain, every other string book marked bowing (got ${got.map(x => `${x.part.label}${x.bowing ? '*' : ''}`).join()})`);
  // A part change says who PLAYS a part; bowing is not playing. Their own book given away stays theirs to bow.
  const away: View = { ...cm, partChanges: [{ eventId: 'e1', pieceId: 'nyc', label: 'Violins I', mine: false }] };
  check(may(away, 'Violins I') && pieceParts(away, piece, on('nyc', 'e1')).find(x => x.part.label === 'Violins I')?.bowing === true,
    'a part change that gives their Violins I to someone else leaves it theirs to bow');
  // A seat beats bowing when two concerts answer differently: on e2 they play the Viola book.
  const twoShows: View = { ...cm, chairs: [{ eventId: 'e2', section: 'Viola', seat: 1 }] };
  const viola = pieceParts(twoShows, piece, on('nyc', 'e1', 'e2')).find(x => x.part.label === 'Viola');
  check(!!viola?.seat && !viola.bowing, 'a book they play on one concert and bow on another is theirs to play');
  check(partsForPlayer(piece.memberParts, playerSeats({ section: 'Violin I', instrument: 'Violin', seat: 1 }, [])).length === 1,
    'partsForPlayer with no concertmaster flag is unchanged: one book');
}

// ── Who writes a part's Section layer (#reader-layers) ──
{
  const P = (label: string, role = 'part') => ({ label, role, path: `members/parts/nyc/${label}.pdf` });
  const piece = { id: 'nyc', memberParts: [P('Score', 'score'), P('Violins I'), P('Violins II'), P('Viola'), P('Flute 1')] };
  type View = Parameters<typeof sectionWriterUntil>[0];
  const show = (id: string, date: string, more: object = {}) => ({ id, type: 'Concert', pieceIds: ['nyc'], date, ...more });
  const reh = { id: 'r1', type: 'Rehearsal', pieceIds: ['nyc'], date: '2026-12-28' };
  const calls = [reh, show('e1', '2027-01-03'), show('e2', '2027-03-14')];
  const until = (v: View, label: string, c: Parameters<typeof sectionWriterUntil>[2] = calls) => sectionWriterUntil(v, piece, c, `members/parts/nyc/${label}.pdf`);
  const vln2: NonNullable<View> = { person: { section: 'Violin II', instrument: 'Violin', seat: 1 }, seats: [], partChanges: [], chairs: [] };
  check(until(vln2, 'Violins II') === null, 'a section player who leads nothing writes no Section layer');
  const lead: View = { ...vln2, chairs: [{ eventId: 'e1', principal: true }] };
  check(until(lead, 'Violins II') === '2027-01-03', 'the principal on a concert writes their own part, until that concert');
  check(until(lead, 'Violins I') === null && until(lead, 'Viola') === null && until(lead, 'Score') === null, '...and no part they do not hold');
  check(until({ ...vln2, chairs: [{ eventId: 'e1', principal: true }, { eventId: 'e2', principal: true }] }, 'Violins II') === '2027-03-14', 'principal on two concerts: until the later one');
  check(until(lead, 'Violins II', [reh]) === null, 'a rehearsal alone carries no principal mark');
  {
    // Their own book, where the roster names it by instrument and the section by another word (security review, 2026-12-14).
    const perc = { id: 'nyc', memberParts: [P('Timpani'), P('Percussion 1'), P('Percussion 2'), P('Violins I')] };
    const u = (v: View, label: string) => sectionWriterUntil(v, perc, calls, `members/parts/nyc/${label}.pdf`);
    const timp: View = { person: { section: 'Percussion', instrument: 'Timpani', seat: 1 }, seats: [], partChanges: [], chairs: [{ eventId: 'e1', principal: true }] };
    check(u(timp, 'Timpani') === '2027-01-03' && u(timp, 'Percussion 1') === '2027-01-03' && u(timp, 'Percussion 2') === '2027-01-03' && u(timp, 'Violins I') === null,
      'a principal percussion on the timpani chair writes the timpani book and the percussion books');
    check(u({ ...timp, chairs: [] }, 'Timpani') === null, '...and nothing without the principal mark');
  }
  check(until(lead, 'Violins II', [show('e1', '2027-01-03', { status: 'Cancelled' })]) === null, 'a cancelled concert leads to nothing');
  check(until({ ...vln2, chairs: [{ eventId: 'e9', principal: true }] }, 'Violins II') === null, 'principal on a concert that does not play the piece: nothing');
  // A part change on that concert: the principal who was given the Viola book leads it there; one whose book went to someone else does not.
  // Grant, 2026-12-14: "the parts of that section alone". A part change says who PLAYS a part; it makes nobody the leader of another section's part.
  check(until({ ...lead, partChanges: [{ eventId: 'e1', pieceId: 'nyc', label: 'Viola', mine: true }] }, 'Viola') === null, 'another section\'s part given to the principal by a part change is theirs to play, not to lead');
  // A part change says who PLAYS a part. The section's book stays the principal's to mark (Grant, 2026-12-14: "the parts of that section").
  check(until({ ...lead, partChanges: [{ eventId: 'e1', pieceId: 'nyc', label: 'Violins II', mine: false }] }, 'Violins II', [show('e1', '2027-01-03')]) === '2027-01-03', 'a section\'s part played by someone else on that concert is still the principal\'s to mark');
  // A principal who also fills another seat leads only the seat that carries the mark (security review 2, 2026-12-13).
  const winds = { id: 'nyc', memberParts: [P('Oboe 1'), P('English Horn')] };
  const oboe: NonNullable<View> = { person: { section: 'Oboe', instrument: 'Oboe', seat: 1 }, seats: [{ eventId: 'e1', section: 'English Horn' }], partChanges: [], chairs: [{ eventId: 'e1', principal: true, seat: 1 }] };
  const wind = (v: View, label: string) => sectionWriterUntil(v, winds, calls, `members/parts/nyc/${label}.pdf`);
  check(wind(oboe, 'Oboe 1') === '2027-01-03' && wind(oboe, 'English Horn') === null, 'the principal oboe who also covers English horn writes the oboe part only');
  check(wind({ ...oboe, chairs: [], seats: [{ eventId: 'e1', section: 'English Horn', principal: true }] }, 'English Horn') === '2027-01-03'
    && wind({ ...oboe, chairs: [], seats: [{ eventId: 'e1', section: 'English Horn', principal: true }] }, 'Oboe 1') === null, 'a mark on the extra seat leads that seat\'s part, and not the roster seat\'s');
  // The concertmaster: every string book on any call, a rehearsal included; never a wind book or the score.
  const cm: View = { person: { section: 'Violin I', instrument: 'Violin', seat: 1, concertmaster: true }, seats: [], partChanges: [], chairs: [] };
  for (const l of ['Violins I', 'Violins II', 'Viola']) check(until(cm, l) === '2027-03-14', `the concertmaster writes ${l}'s Section layer, until their last call with the piece`);
  check(until(cm, 'Flute 1') === null && until(cm, 'Score') === null, '...and no wind book, no score');
  check(until(cm, 'Viola', [reh]) === '2026-12-28', 'a piece only on a rehearsal: the concertmaster still bows it');
  check(until(cm, 'Viola', []) === null && until(null, 'Viola') === null, 'no call, or no view: nothing');
  check(until(cm, 'Viola', [{ id: 'e1', type: 'Concert', pieceIds: ['nyc'] }]) === null && until(cm, 'Viola', [show('e1', 'soon')]) === null, 'a call with no real date names no day, so no writer');
  check(sectionWriterUntil(cm, piece, calls, 'members/parts/other/Viola.pdf') === null && sectionWriterUntil(cm, piece, calls, 'members/parts/nyc/../nyc/Viola.pdf') === null, 'only a posted part of this piece');
}

// ── A principal's section desk (#principal-assign, sectionLead.ts) ──
// What memberHome adds for a principal, and only for the section they lead on
// that concert: section mates' first-name-first names and chairs, and the
// concert's changes on the section's books. A change naming someone from
// another section carries a count, never their id.
{
  const roster = [
    { id: 'a', data: { name: 'Khoury, Rania', section: 'Flute', seat: 1, notes: 'secret', instrument: 'Flute' } },
    { id: 'b', data: { name: 'Kowalczyk, Dominik', section: 'Flute', seat: 2 } },
    { id: 'p', data: { name: 'Ruiz, Ana', section: 'Oboe', seat: 1 } },
    { id: 'q', data: { name: 'Novak, Ida', section: 'Clarinet', seat: 1 } },
  ];
  const concert = {
    principals: [{ section: 'Flute', personnelId: 'b' }, { section: 'Oboe', personnelId: 'p' }],
    // The clarinetist doubles in the flute section on this concert: a section player there too.
    doubles: [{ personnelId: 'q', section: 'Flute', seat: 3 }],
    partHolders: [
      { pieceId: 'pc', label: 'Flute 2', personnelIds: ['a', 'p'] },
      { pieceId: 'pc', label: 'Oboe 1', personnelIds: ['p'] },
    ],
    saidYes: ['a', 'b'],
  };
  const called = new Set(['a', 'b', 'p', 'q']);
  const desks = sectionDesks('b', [{ id: 'e1', data: concert }], roster, () => called);
  const [d] = desks;
  check(desks.length === 1 && d.eventId === 'e1' && d.section === 'Flute', 'the flute principal gets the flute desk and no other');
  check(d.players.map(x => `${x.id}:${x.name}:${x.seat}`).join() === 'b:Dominik Kowalczyk:1,a:Rania Khoury:2,q:Ida Novak:3',
    `section players by chair, first name first, a doubler there included (${JSON.stringify(d.players)})`);
  check(d.holders.length === 1 && d.holders[0].label === 'Flute 2' && d.holders[0].personnelIds.join() === 'a' && d.holders[0].others === 1,
    'a change on a flute book names the flutists; the oboist on it is a count, never an id');
  check(Object.keys(d).every(k => (MEMBER_SECTION_KEYS as readonly string[]).includes(k))
    && d.players.every(x => Object.keys(x).every(k => (MEMBER_SECTION_PLAYER_KEYS as readonly string[]).includes(k)))
    && d.holders.every(x => Object.keys(x).every(k => (MEMBER_SECTION_HOLDER_KEYS as readonly string[]).includes(k))),
    'every key of the desk is allowlisted');
  check(MEMBER_SECTION_PLAYER_KEYS.join() === 'id,name,seat' && !JSON.stringify(desks).includes('secret') && !JSON.stringify(desks).includes('saidYes'),
    'a section mate is an id, a name and a chair: never notes, contact or anything else of the concert\'s record');
  check(sectionDesks('a', [{ id: 'e1', data: concert }], roster, () => called).length === 0, 'a player who leads nothing gets no desk');
  check(sectionDesks('b', [{ id: 'e1', data: concert }], roster, () => new Set(['a'])).length === 0, 'a principal not called to the concert gets no desk');
  check(sectionDesks('b', [{ id: 'e1', data: concert }], roster, () => new Set(['b', 'q'])).flatMap(x => x.players.map(y => y.id)).join() === 'b,q',
    'a player the concert does not call is no section player');
  check(memberView('b', roster[1].data, {}, [], [], [{ id: 'e1', data: concert }], roster).sections === undefined,
    'memberView itself never adds a desk, so the staff Player view has none');
  // Chairs of the section, by file: "Flute 1-2" is two chairs; never a score, never another section's book.
  check(sectionChairs('Flute', [{ label: 'Score', role: 'score' }, { label: 'Flute 1-2' }, { label: 'Piccolo' }, { label: 'Oboe 1' }]).map(x => `${x.file}>${x.chair}`).join() === 'Flute 1-2>Flute 1,Flute 1-2>Flute 2',
    'the section\'s chairs are each chair of its own books only');
  check(chairHolders(d, 'pc', 'Flute 1', 'Flute 1').ids.join() === 'b' && !chairHolders(d, 'pc', 'Flute 1', 'Flute 1').changed,
    'with no change the chair goes to its usual player, the principal in chair 1');
  check(chairHolders(d, 'pc', 'Flute 2', 'Flute 2').ids.join() === 'a' && chairHolders(d, 'pc', 'Flute 2', 'Flute 2').changed, 'a stored change shows as changed');
  check(!chairHolders({ ...d, holders: [{ pieceId: 'pc', label: 'Flute 1', personnelIds: ['b'] }] }, 'pc', 'Flute 1', 'Flute 1').changed,
    'a stored change that names the usual player again is no change, as on the office\'s sheet');
  const piece = { id: 'pc', eventIds: ['e1'], memberParts: [{ label: 'Flute 1-2' }, { label: 'Oboe 1' }] };
  const ok = sectionChange(d, piece, { id: 'e1' }, 'Flute 2', ['q', 'q']);
  check('change' in ok && ok.change.ids?.join() === 'q' && ok.change.usualIds.join() === 'a' && ok.change.file === 'Flute 1-2',
    'a change names each player once, with the section\'s usual players for the office\'s one-chair save');
  for (const [why, r] of [
    ['another section\'s chair', sectionChange(d, piece, { id: 'e1' }, 'Oboe 1', ['b'])],
    ['a player not in the section', sectionChange(d, piece, { id: 'e1' }, 'Flute 2', ['p'])],
    ['another concert', sectionChange(d, piece, { id: 'e2' }, 'Flute 2', ['b'])],
    ['a piece not on the concert', sectionChange(d, { ...piece, eventIds: [] }, { id: 'e1' }, 'Flute 2', ['b'])],
    ['no desk', sectionChange(undefined, piece, { id: 'e1' }, 'Flute 2', ['b'])],
    ['ids not a list', sectionChange(d, piece, { id: 'e1' }, 'Flute 2', 'b')],
  ] as const) check('refused' in r, `refused: ${why}`);
}

if (failures) { console.error(`member view self-check: ${failures} failure(s)`); process.exit(1); }
console.log('member view self-check: ok');
