/**
 * Runnable self-check:
 *   npx tsx --tsconfig tsconfig.app.json src/director/personnel/partAssignment.selfcheck.ts
 *
 * Pins the Parts view (#part-assignment): parts in score order with no score,
 * "usual" vs "changed", a change that names someone off the concert or a part
 * the card no longer has is ignored and reported, a change equal to the usual
 * is never stored, and the view agrees with the staff card's partsFor().
 * Also (#parts-sheet): a save changes ONE chair's entry in the list as stored
 * (two people editing at once both keep theirs), the sheet shows each
 * player's seat and has a filter box, and each piece is worked out in a
 * useMemo rather than on every render. Online a save goes only through the
 * transaction and is refused, never queued, when it fails or does not answer
 * in time; offline it is queued from the screen.
 * Everyone here is invented.
 */
import { readFileSync } from 'node:fs';
import { applyPartChange, bySeat, partChangesFor, pieceParts, savePartChange, sheetMatches, sheetSeat, withPartHolders, confirmedSave, PART_NOT_SAVED, PART_SAVE_MS, SAVE_UNCONFIRMED } from './partAssignment.ts';
import { partsFor } from './concertRoster.ts';
import { playerSeats } from '../../shared/memberView.ts';
import { chairHolders, sectionChange, type MemberSection } from '../../shared/sectionLead.ts';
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

// 8. Two people editing Parts at once (#parts-sheet). Each save is one chair's
// change applied to the list as STORED, so the second editor, whose screen
// still shows the list before the first one's save, keeps both changes.
{
  const first = applyPartChange([], { pieceId: 'mozart', label: 'Clarinet 1', ids: ['cb'], usualIds: ['ca'] });
  const both = applyPartChange(first, { pieceId: 'mozart', label: 'Trumpet 1', ids: ['t3'], usualIds: ['t1'] });
  assert(both.map(h => h.label).sort().join() === 'Clarinet 1,Trumpet 1', `both editors' changes are kept: ${both.map(h => h.label).join()}`);
  const back = applyPartChange(both, { pieceId: 'mozart', label: 'Clarinet 1', ids: ['ca'], usualIds: ['ca'] });
  assert(back.length === 1 && back[0].label === 'Trumpet 1', 'back to the usual removes that chair\'s entry and nothing else');
  const other = applyPartChange([{ pieceId: 'haydn', label: 'Clarinet 1', personnelIds: ['ca'] }], { pieceId: 'mozart', label: 'Clarinet 1', ids: null });
  assert(other.length === 1 && other[0].pieceId === 'haydn', 'a removal on one piece leaves the same label on another piece alone');

  const hook = readFileSync(new URL('../hooks/useConcertPersonnel.ts', import.meta.url), 'utf8');
  const save = hook.slice(hook.indexOf('async function savePartHolder('), hook.indexOf('async function setPrincipal('));
  assert(save.length > 0 && !/savePartHolders/.test(hook), 'the hook saves one change (savePartHolder), never a whole list');
  assert(/runTransaction\(dbRef, async tx => \{\s*const stored = \(await tx\.get\(ref\)\)\.data\(\)/.test(save)
    && /tx\.set\(ref, \{ partHolders: next\(stored\?\.partHolders\), \.\.\.stamps\(\) \}, \{ merge: true \}\)/.test(save),
  'online, the change is applied to the doc read inside a transaction');
  assert(/await savePartChange\(\{\s*queued: \(\) => setDoc\(ref, \{ partHolders: next\(onScreen\), \.\.\.stamps\(\) \}, \{ merge: true \}\),\s*transaction: \(\) => runTransaction\(/.test(save)
    && /\}, fresh \|\| navigator\.onLine !== false\);/.test(save),
  'the save goes through savePartChange: queued from the screen only when the device says it is offline, never for a fresh (Librarian) save');
  assert(!/unavailable|trackWrite|\.catch\(/.test(save), 'the hook never falls back to the queued write on its own');
  const view = readFileSync(new URL('./PartsView.tsx', import.meta.url), 'utf8');
  assert(!/withPartHolders\(/.test(view) && (view.match(/\{ pieceId: piece\.id, label: /g) ?? []).length === 4, 'the Parts view sends one chair\'s change, never a list built from its snapshot');
  const editor = readFileSync(new URL('./ChairRow.tsx', import.meta.url), 'utf8');
  assert(/if \(await whenQueued\(save, PART_SAVE_MS \+ 2500\) === 'queued'\) void save\.catch\(refused\);\s*\}\)\} \/>/.test(view)
    && /await onSave\(ids\);\s*close\(\);\s*\} catch \(e\) \{\s*setMsg\(/.test(editor) && /\{msg && <p className="chair-note chair-err" role="alert">\{msg\}<\/p>\}/.test(editor),
  'a refused save keeps the editor open with the reason; only an offline save closes it at once');
  assert((view.match(/\.catch\(refused\)/g) ?? []).length === 3, 'a refused Remove, and a queued save refused later, go to the save tray');
  assert(/\{busy \? 'Saving…' : 'Save'\}/.test(editor), 'the Save button says Saving while it waits');
}

// 8b. The save policy itself (savePartChange), on a fake store.
{
  const run = async (online: boolean, tx: 'ok' | 'unavailable' | 'denied' | 'slow', ms = 150) => {
    const writes: string[] = [];
    let thrown: unknown;
    const started = Date.now();
    try {
      await savePartChange({
        queued: async () => { writes.push('queued'); },
        transaction: async () => {
          if (tx === 'slow') await new Promise(r => setTimeout(r, ms + 200));
          if (tx === 'unavailable') throw Object.assign(new Error('offline'), { code: 'unavailable' });
          if (tx === 'denied') throw Object.assign(new Error('no'), { code: 'permission-denied' });
          writes.push('transaction');
        },
      }, online, ms);
    } catch (e) { thrown = e; }
    const took = Date.now() - started;
    if (tx === 'slow') await new Promise(r => setTimeout(r, ms + 250)); // let the late transaction finish
    return { writes: writes.join(), refused: thrown instanceof Error && thrown.message === PART_NOT_SAVED,
      unconfirmed: thrown instanceof Error && thrown.message === SAVE_UNCONFIRMED, took };
  };
  let r = await run(true, 'ok');
  assert(r.writes === 'transaction' && !r.refused, 'online, the change is saved in the transaction');
  r = await run(false, 'ok');
  assert(r.writes === 'queued' && !r.refused, 'offline, the change is queued from the screen');
  r = await run(true, 'unavailable');
  assert(r.writes === '' && r.refused, 'online, a lost connection is refused and never queued');
  r = await run(true, 'denied');
  assert(r.writes === '' && r.refused, 'online, any other failure is refused the same way');
  r = await run(true, 'slow');
  assert(r.unconfirmed && !r.refused && r.took < 150 + 120 && !r.writes.includes('queued'),
    `online, no answer in time stops at the limit (took ${r.took} ms) saying it could not confirm, never "not saved", never queued`);
  assert(SAVE_UNCONFIRMED === 'Could not confirm the save. Check it before trying again.', 'a late save may still land: check before trying again');
  let other: unknown;
  try { await confirmedSave(async () => { throw new Error('no'); }, 150, 'Chair not saved.'); } catch (e) { other = e; }
  assert(other instanceof Error && other.message === 'Chair not saved.', 'confirmedSave refuses with the caller\'s own words');
  assert(PART_SAVE_MS >= 8000 && PART_SAVE_MS <= 10_000, 'the limit is 8 to 10 seconds, so Saving always clears');
  assert(PART_NOT_SAVED === 'Not saved: the Hub could not be reached. Try again.', 'the refusal says what happened and what to do');
}

// 9. The sheet that picks a chair's players (#parts-sheet): a seat on every
// line, a filter by name, instrument, seat or a chair held on this piece.
{
  const horn = { id: 'h3', name: 'Ráman, Kavya', section: 'Horn', seat: 3, status: 'Contracted' } as Personnel;
  assert(sheetSeat(horn) === 'Horn, Part 3', `a horn shows its part: ${sheetSeat(horn)}`);
  assert(sheetSeat({ section: 'Violin I', seat: 3 }) === 'Violin I, Stand 2, outside', 'a violin shows its stand');
  assert(sheetSeat({ instrument: 'Harp' }) === 'Harp' && sheetSeat({}) === 'no section', 'no seat, no seat words');
  assert(sheetMatches(horn, [], '') && sheetMatches(horn, [], '  '), 'an empty box shows everyone');
  assert(sheetMatches(horn, [], 'kavya raman') && sheetMatches(horn, [], 'RAMAN'), 'by name, either order, accents and case aside');
  assert(sheetMatches(horn, [], 'horn') && sheetMatches(horn, [], 'part 3'), 'by section and by seat');
  assert(sheetMatches(horn, ['Horn 4'], 'horn 4') && !sheetMatches(horn, [], 'horn 4'), 'by a chair they hold on this piece');
  assert(!sheetMatches(horn, ['Horn 4'], 'flute'), 'a word that is nowhere does not match');

  const view = readFileSync(new URL('./PartsView.tsx', import.meta.url), 'utf8');
  assert(/note: \[sheetSeat\(p\), /.test(view), 'every player line in the editor shows the seat');
  assert(/const list = useMemo\(\(\) => \[\.\.\.people\]\.sort\(bySeat\), \[people\]\);/.test(view) && /match: \(q: string\) => sheetMatches\(p, plays, q\)/.test(view)
    && (readFileSync(new URL('./ChairRow.tsx', import.meta.url), 'utf8').match(/type="search"/g) ?? []).length === 1, 'the editor has one filter box, on the office\'s own matcher');
  // Each piece is worked out once per change to its inputs, not on every render.
  assert((view.match(/pieceParts\(/g) ?? []).length === 1
    && /const views = useMemo\(\(\) => new Map\(withParts\.map\(piece => \{\s*const v = pieceParts\(piece, people, doubles, holders\);/.test(view)
    && /\}\)\), \[withParts, people, doubles, holders\]\);/.test(view), 'pieceParts runs only inside a useMemo keyed on its inputs');
  const mgr = readFileSync(new URL('./PersonnelManager.tsx', import.meta.url), 'utf8');
  assert(/const led = useMemo\(/.test(mgr) && /const pool = useMemo\(/.test(mgr)
    && /pieces=\{programPieces\}\s*people=\{led\.people\}\s*doubles=\{led\.doubles\}\s*holders=\{partHolders\}/.test(mgr),
  'the screen hands the Parts view memoized inputs, so the memo holds across its renders');
}

// 9b. A ticked player the search hides is still saved, so the editor counts
// everyone ticked and says how many the search hides.
{
  const editor = readFileSync(new URL('./ChairRow.tsx', import.meta.url), 'utf8');
  assert(/const hidden = ticked \? ticked\.filter\(id => !shown\.some\(p => p\.id === id\)\)\.length : 0;/.test(editor)
    && editor.includes("{ticked.length} selected{hidden ? `, ${hidden} hidden by the search` : ''}"),
  'the editor says how many are selected, and how many of them the search hides');
}

// 9c. ONE chair editor for a principal and the office (#one-chair-editor), and it opens in its row. The office's was a
// full-screen drawer: opened inside the reader's Assign panel (a small box that scrolls and stacks), an iPhone cropped
// it to that box, with Save out of reach. Chrome drew it whole, so only this can catch it coming back.
{
  const file = (f: string) => readFileSync(new URL(f, import.meta.url), 'utf8').replace(/\/\*[^]*?\*\/|\/\/.*$/gm, '');
  for (const f of ['./PartsView.tsx', '../member/SectionChairs.tsx']) {
    assert((file(f).match(/<ChairRow /g) ?? []).length === 1 && !/type="checkbox"/.test(file(f)), `${f}: its chairs are the shared ChairRow, with no tick list of its own`);
  }
  for (const f of ['./ChairRow.tsx', './PartsView.tsx', './OfficeParts.tsx', '../member/SectionChairs.tsx']) {
    assert(!/drawer|useModalA11y|createPortal|role="dialog"|aria-modal/.test(file(f)), `${f}: shown inside a panel of the reader, so it opens no drawer or dialog there`);
  }
  assert(!/position:\s*(?:fixed|sticky)/.test(file('./chairRow.css')), 'chairRow.css: nothing fixed or sticky inside the reader\'s panel');
  const css = file('../member/member.css'), z = (sel: string) => Number([...css.matchAll(new RegExp(`(?:^|\\n)\\${sel} \\{[^}]*?z-index: (\\d+)`, 'g'))].pop()?.[1]);
  assert(z('.dir-part-reader-changes-at') > z('.dir-part-reader-arrow'), 'every panel from the reader\'s top bar lies over the page arrows');
}

// #principal-assign: a principal's chair change and the office's Parts view agree. The principal's
// "usual" for a chair is the office's usual (so a change that names the usual players again is never
// stored, from either door), and a change saved from the player page shows on the office's sheet as
// that chair's holders, every other chair untouched.
{
  const fl3 = [p('fa', 'Flute', 1), p('fb', 'Flute', 2), p('fc', 'Flute', 3), p('oa', 'Oboe', 1)];
  const flPiece = { id: 'haydn', memberParts: [part('Flute 1-2'), part('Flute 3'), part('Oboe 1'), part('Score', 'score')] };
  const desk: MemberSection = { eventId: 'e1', section: 'Flute', players: fl3.filter(x => x.section === 'Flute').map(x => ({ id: x.id, name: x.name, seat: x.seat })), holders: [] };
  const office = pieceParts(flPiece, fl3, []);
  for (const chair of ['Flute 1', 'Flute 2', 'Flute 3']) {
    const file = chair === 'Flute 3' ? 'Flute 3' : 'Flute 1-2';
    const r = sectionChange(desk, { ...flPiece, eventIds: ['e1'] }, { id: 'e1' }, chair, ['fc']);
    assert('change' in r && r.change.usualIds.join() === ids(office.rows.find(x => x.chair === chair)!.usual), `${chair}: the principal's usual is the office's usual`);
    assert(chairHolders(desk, 'haydn', file, chair).ids.join() === ids(office.rows.find(x => x.chair === chair)!.holders), `${chair}: the principal sees the office's holders`);
  }
  const r = sectionChange(desk, { ...flPiece, eventIds: ['e1'] }, { id: 'e1' }, 'Flute 2', ['fc']);
  assert('change' in r, 'Flute 2 to the third flute is a change the principal may make');
  const saved = applyPartChange([{ pieceId: 'haydn', label: 'Oboe 1', personnelIds: ['oa'] }], r.change);
  const after = pieceParts(flPiece, fl3, [], saved);
  assert(ids(after.rows.find(x => x.chair === 'Flute 2')!.holders) === 'fc' && after.rows.find(x => x.chair === 'Flute 2')!.changed
    && ids(after.rows.find(x => x.chair === 'Flute 1')!.holders) === 'fa' && saved.some(h => h.label === 'Oboe 1'),
    'saved through the office\'s one-chair save, the office sheet shows it on that chair alone');
  const same = sectionChange(desk, { ...flPiece, eventIds: ['e1'] }, { id: 'e1' }, 'Flute 2', ['fb']);
  assert('change' in same && applyPartChange([], same.change).length === 0, 'naming the usual player stores nothing');
}

console.log('partAssignment self-check: all pass');
