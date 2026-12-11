/**
 * Runnable self-check:
 *   npx tsx --tsconfig tsconfig.app.json src/director/personnel/partAssignment.selfcheck.ts
 *
 * Pins the Parts view (#part-assignment): parts in score order with no score,
 * "usual" vs "changed", a change that names someone off the concert or a part
 * the card no longer has is ignored and reported, a change equal to the usual
 * is never stored, and the view agrees with the staff card's partsFor().
 * Everyone here is invented.
 */
import { bySeat, partChangesFor, pieceParts, withPartHolders } from './partAssignment.ts';
import { partsFor } from './concertRoster.ts';
import { playerSeats } from '../../shared/memberView.ts';
import type { PartHolder, Personnel } from '../types.ts';

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}
const p = (id: string, section: string, seat?: number): Personnel => ({ id, name: `Example, ${id}`, section, seat, status: 'Contracted' });
const people = [p('ca', 'Clarinet', 1), p('cb', 'Clarinet', 2), p('t1', 'Trumpet', 1), p('t3', 'Trumpet', 3), p('f2', 'Flute', 2), p('v1', 'Violin I', 1)];
const part = (label: string, role: 'part' | 'score' = 'part') => ({ label, role, path: `members/parts/mozart/${label}.pdf`, sha256: '' });
const piece = { id: 'mozart', title: 'Mozart', memberParts: [part('Violins I'), part('Score', 'score'), part('Trumpet 3'), part('Clarinet 2'), part('Trumpet 1'), part('Clarinet 1'), part('Piccolo'), part('Flute 2')] };
const ids = (xs: Personnel[]) => xs.map(x => x.id).join();
const row = (v: ReturnType<typeof pieceParts>, label: string) => v.rows.find(r => r.part.label === label)!;

// 1. Score order, no score, usual holders.
const plain = pieceParts(piece, people, []);
assert(plain.rows.map(r => r.part.label).join() === 'Piccolo,Flute 2,Clarinet 1,Clarinet 2,Trumpet 1,Trumpet 3,Violins I', `order: ${plain.rows.map(r => r.part.label).join()}`);
assert(ids(row(plain, 'Clarinet 1').holders) === 'ca' && !row(plain, 'Clarinet 1').changed, 'usual holder, no change');
assert(row(plain, 'Piccolo').holders.length === 0, 'nobody matches Piccolo');

// 2. A doubler's second seat counts.
assert(ids(pieceParts(piece, people, [{ personnelId: 'f2', n: 2, section: 'Piccolo' }]).rows[0].holders) === 'f2', 'the flute doubling Piccolo holds it');

// 3. Changes: swap, cover, nobody, off-concert, vanished label.
const changes: PartHolder[] = [
  { pieceId: 'mozart', label: 'Clarinet 1', personnelIds: ['cb'] },
  { pieceId: 'mozart', label: 'Clarinet 2', personnelIds: ['ca'] },
  { pieceId: 'mozart', label: 'Trumpet 1', personnelIds: ['t3', 'gone'] },
  { pieceId: 'mozart', label: 'Violins I', personnelIds: [] },
  { pieceId: 'mozart', label: 'Oboe 1', personnelIds: ['ca'] },
  { pieceId: 'haydn', label: 'Clarinet 1', personnelIds: ['t1'] },
];
const v = pieceParts(piece, people, [], changes);
assert(ids(row(v, 'Clarinet 1').holders) === 'cb' && ids(row(v, 'Clarinet 1').usual) === 'ca' && row(v, 'Clarinet 1').changed, 'switched: Clarinet 1 to the second');
assert(ids(row(v, 'Clarinet 2').holders) === 'ca', 'switched: Clarinet 2 to the first');
assert(ids(row(v, 'Trumpet 1').holders) === 't3' && ids(row(v, 'Trumpet 3').holders) === 't3', '3rd covers 1st and keeps 3rd');
assert(row(v, 'Trumpet 1').offConcert.join() === 'gone', 'someone not on the concert is reported, never seated');
assert(row(v, 'Violins I').holders.length === 0 && row(v, 'Violins I').changed, '[] = nobody');
assert(v.vanished.map(h => h.label).join() === 'Oboe 1', 'a change for a part the card no longer has is reported (and another piece\'s change is not)');
assert(ids(row(v, 'Flute 2').holders) === 'f2' && !row(v, 'Flute 2').changed, 'untouched parts as usual');
{
  // A change that names the usual player again is stored but is not a change.
  const same = pieceParts(piece, people, [], [{ pieceId: 'mozart', label: 'Flute 2', personnelIds: ['f2'] }]);
  assert(row(same, 'Flute 2').stored && !row(same, 'Flute 2').changed, 'stored, back to the usual: not changed');
  assert(row(v, 'Clarinet 1').stored && !row(plain, 'Clarinet 1').stored, 'stored says whether a change entry exists');
  // The card's count of part changes counts real changes only.
  assert(partChangesFor([piece], people, [], [{ pieceId: 'mozart', label: 'Flute 2', personnelIds: ['f2'] }], 'f2') === 0, 'a chair saved with its usual player is no part change');
  const n = { cb: partChangesFor([piece], people, [], changes, 'cb'), t3: partChangesFor([piece], people, [], changes, 't3'), f2: partChangesFor([piece], people, [], changes, 'f2') };
  assert(n.cb === 1 && n.t3 === 1 && n.f2 === 0, `part changes per player: ${JSON.stringify(n)}`);
}

// 4. The view and the staff card's Parts tab give the same answer for every player.
const concert = { id: 'c1', pieceIds: ['mozart'] };
for (const who of people) {
  const card = partsFor([piece], concert, playerSeats(who, []), { holders: changes, personnelId: who.id }).map(x => x.label).sort().join();
  const view = v.rows.filter(r => r.holders.some(h => h.id === who.id)).map(r => r.part.label).sort().join();
  assert(card === view, `${who.id}: card ${card} vs view ${view}`);
}
{
  // The card says which parts were handed over for this concert.
  const t3 = partsFor([piece], concert, playerSeats(people[3], []), { holders: changes, personnelId: 't3' });
  assert(t3.find(x => x.label === 'Trumpet 1')?.assigned === true && !t3.find(x => x.label === 'Trumpet 3')?.assigned, 'Trumpet 1 is assigned to the 3rd; Trumpet 3 is their own');
}

// 5. Storing: back to the usual removes; ticking exactly the usual stores nothing; others untouched.
const once = withPartHolders(changes, 'mozart', 'Clarinet 1', null);
assert(!once.some(h => h.pieceId === 'mozart' && h.label === 'Clarinet 1') && once.length === changes.length - 1, 'back to the usual removes only that change');
assert(withPartHolders([], 'mozart', 'Clarinet 1', ['ca'], ['ca']).length === 0, 'the usual holders ticked again: nothing stored');
const set = withPartHolders([], 'mozart', 'Horn 1', ['h1', 'h1', 'h2'], ['h1']);
assert(set.length === 1 && set[0].personnelIds.join() === 'h1,h2', 'a change is stored once, ids deduplicated');
assert(withPartHolders([], 'mozart', 'Horn 1', [], ['h1']).length === 1, 'nobody (an empty list) is a real change');

// 6. A combined book is one row per chair (#parts-per-chair); strings stay one row.
{
  const fl = [p('fa', 'Flute', 1), p('fb', 'Flute', 2), p('fc', 'Flute', 3), p('va', 'Violin I', 1), p('vb', 'Violin I', 2)];
  const yao = { id: 'yao', memberParts: [part('Flute 1-2'), part('Violins I')] };
  const plain6 = pieceParts(yao, fl, []);
  const chairs = (x: ReturnType<typeof pieceParts>) => x.rows.map(r => `${r.chair}:${ids(r.holders)}`).join(' ');
  assert(chairs(plain6) === 'Flute 1:fa Flute 2:fb Violins I:va,vb', `chairs: ${chairs(plain6)}`);
  assert(plain6.rows[0].part.label === 'Flute 1-2' && plain6.rows[1].part.label === 'Flute 1-2', 'both chairs name the file they are printed in');
  // Give Flute 2 to the third flute: Flute 1 stays as usual.
  const set6 = withPartHolders([], 'yao', 'Flute 2', ['fc'], ['fb']);
  const v6 = pieceParts(yao, fl, [], set6);
  assert(chairs(v6) === 'Flute 1:fa Flute 2:fc Violins I:va,vb' && v6.rows[1].own && !v6.rows[0].changed, `per chair: ${chairs(v6)}`);
  // Both holders still get the FILE, on the staff card (and so on their page).
  const concert6 = { id: 'c1', pieceIds: ['yao'] };
  const card6 = (who: Personnel) => partsFor([{ ...yao, title: 'Yao' }], concert6, playerSeats(who, []), { holders: set6, personnelId: who.id }).map(x => x.label).join();
  assert(card6(fl[0]) === 'Flute 1-2' && card6(fl[2]) === 'Flute 1-2' && card6(fl[1]) === '', 'Flute 1 and the new Flute 2 get "Flute 1-2"; the old Flute 2 does not');
  // A change stored for the whole file before chairs existed keeps working and is shown.
  const old6: PartHolder[] = [{ pieceId: 'yao', label: 'Flute 1-2', personnelIds: ['fc'] }];
  const b6 = pieceParts(yao, fl, [], old6);
  assert(chairs(b6).startsWith('Flute 1:fc Flute 2:fc') && b6.rows[0].book && b6.books.length === 1 && b6.vanished.length === 0, `whole-file change: ${chairs(b6)}`);
  const mixed = pieceParts(yao, fl, [], [...old6, { pieceId: 'yao', label: 'Flute 1', personnelIds: ['fa'] }]);
  assert(chairs(mixed).startsWith('Flute 1:fa Flute 2:fc') && mixed.rows[0].own && !mixed.rows[0].book, 'a chair\'s own change beats the whole-file one');
  // Under a whole-file change, storing the usual set keeps it (usualIds null).
  assert(withPartHolders(old6, 'yao', 'Flute 2', ['fb'], null).length === 2, 'the usual set is stored when a whole-file change would otherwise govern');
}

// 7. The picker lists everyone in score order (bySeat): woodwinds, brass, strings; seat within a section.
assert(ids([...people].reverse().sort(bySeat)) === 'f2,ca,cb,t1,t3,v1', `picker order: ${ids([...people].reverse().sort(bySeat))}`);

console.log('partAssignment self-check: all pass');
