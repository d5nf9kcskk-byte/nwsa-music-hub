/**
 * Runnable: node --experimental-strip-types functions/src/sheetPlan.selfcheck.ts
 *
 * Pins the Hub ⇄ sheet rules (sheetPlan.ts) on an invented sheet shaped like
 * the personnel manager's: header row, section blocks with "seated/needed",
 * a name typed in an Email cell, a seatless percussion section. Everyone is
 * invented. The core promise, checked after every step: apply the sheet
 * edits AND the Hub changes, plan again, and nothing is left to change on
 * either side.
 */
import { readFileSync } from 'node:fs';
import { planSheetSync, applyEdits, rowOps, sectionKey, nameKey, moneyText, nearHeading, fieldOf, MAX_SHEET_OFFS, PAID_YES, SEASON_PAID, UNSIGNED_PAID, NEW_ROW_PAID, COPIED_TAB, EMAIL_WAITS, UNKNOWN_ID, SAME_NAME, NEW_PLAYER, NO_FEE, SORTED_WHY, MAX_SHEET_MOVES, type Cell, type HubChange, type Layout, type RGB, type SheetBase, type SheetEdits, type SheetModel, type SheetPlayer } from './sheetPlan.ts';
import { sheetsError, statusNote, tableNote, quietNote, QUIET_MS } from './sheetNotes.ts';
import { sheetEmail, sheetEmailPatch, staffContactPatch, emailToConfirm, type EmailFields } from '../../src/director/personnel/emailFromSheet.ts';

function assert(cond: unknown, msg: string): asserts cond { if (!cond) throw new Error(`sheetPlan self-check: ${msg}`); }

const TODAY = '2026-11-26';
const DAY = (iso: string) => new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(new Date(`${iso}T00:00:00Z`));
let seq = 0;
const newId = () => `hubNewId${String(++seq).padStart(4, '0')}`;

/** The Hub after it takes the sheet's changes: the self-check's stand-in for writeHub. */
function hubTakes(m: SheetModel, changes: HubChange[]): SheetModel {
  let players = m.players.map(p => ({ ...p }));
  let sections = m.sections.map(s => ({ ...s }));
  const roster = [...(m.roster ?? [])];
  for (const c of changes) {
    // Off: a player goes with every seat of theirs; an extra seat goes alone.
    if (c.kind === 'off') { const p = players.find(x => x.id === c.id); if (p && !c.id.includes('#')) roster.push({ id: p.id, name: p.name }); players = players.filter(x => x.id !== c.id && x.id.split('#')[0] !== (c.id.includes('#') ? '' : c.id)); }
    else if (c.kind === 'section') {
      const i = sections.findIndex(s => sectionKey(s.name) === sectionKey(c.name));
      const one = { name: i >= 0 ? sections[i].name : c.name, ...(c.needed ? { needed: Number(c.needed) } : {}) };
      sections = i >= 0 ? sections.map((s, j) => (j === i ? one : s)) : [...sections, one];
    } else if (c.kind === 'new') {
      const v = c.vals;
      const fee = v.fee ? Number(v.fee) : undefined;
      if (c.join) roster.splice(roster.findIndex(x => x.id === c.id), 1);
      const owner = c.id.includes('#') ? players.find(x => x.id === c.id.split('#')[0]) : undefined;
      if (owner) { players.push({ ...owner, id: c.id, section: v.section, seat: v.seat ? Number(v.seat) : undefined, fee, cartage: undefined, offLocked: false }); continue; }
      players.push({ id: c.id, section: v.section, seat: v.seat ? Number(v.seat) : undefined, name: v.name, email: v.email, phone: v.phone, saidYes: !!v.confirmed, fee, paid: '' });
    } else {
      const p = players.find(x => x.id === c.id)!;
      const v = c.value;
      if (c.field === 'seat') p.seat = v ? Number(v) : undefined;
      else if (c.field === 'fee') p.fee = v ? Number(v) : undefined;
      else if (c.field === 'cartage') p.cartage = v ? Number(v) : undefined;
      else if (c.field === 'confirmed') p.saidYes = !!v;
      else if (c.field === 'paid') p.paid = v ? DAY(v) : '';
      else (p as unknown as Record<string, string>)[c.field] = v;
    }
  }
  // An extra seat's person details are always its first seat's (the real Hub builds them that way).
  for (const p of players) {
    const o = p.id.includes('#') && players.find(x => x.id === p.id.split('#')[0]);
    if (o) Object.assign(p, { name: o.name, email: o.email, phone: o.phone, saidYes: o.saidYes, paid: o.paid, hubAt: o.hubAt });
  }
  return { sections, players, roster };
}

/** One pass, landed on both sides. */
function pass(grid: Cell[][], model: SheetModel, base?: SheetBase, sheetAt: Record<string, number> = {}): { e: SheetEdits; grid: Cell[][]; model: SheetModel; base: SheetBase } {
  const e = planSheetSync(grid, model, { base, sheetAt, newId, today: TODAY });
  return { e, grid: applyEdits(grid, e), model: hubTakes(model, e.hub), base: e.base };
}
const quiet = (e: SheetEdits) => e.cells.length === 0 && e.deletes.length === 0 && e.inserts.length === 0 && e.hub.length === 0 && !e.paints?.length;
function settles(s: { grid: Cell[][]; model: SheetModel; base: SheetBase }, label: string) {
  const again = planSheetSync(s.grid, s.model, { base: s.base, newId, today: TODAY });
  assert(quiet(again), `${label}: a second pass is not empty: ${JSON.stringify({ cells: again.cells, del: again.deletes, ins: again.inserts, hub: again.hub })}`);
}

const H = ['', 'Part/Seat', 'Name', 'Email', 'Phone', 'Confirmed', 'Payment', 'Extra', 'Paid', 'Email 1', 'Category 2'];
const row = (seat: Cell, name: string, email: string, fee: Cell, cat: string, confirmed = 'Y'): Cell[] => ['', seat, name, email, '', confirmed, fee, '', '', '', cat];
const sheet: Cell[][] = [
  H,
  ['Violin 1', '2/3', '', '', '', '', '', '', '', '', ''],
  row(1, 'Ada Whitlock', 'ada@example.org', 250, 'Violin 1'),
  row(2, 'Bram Okafor', 'Bram Okafor', 250, 'Violin 1'),          // a name in Email
  ['Flute', '', '', '', '', '', '', '', '', '', ''],
  row(1, 'Celia Brandt', 'celia@example.org', 250, 'Flute'),
  row(2, 'Stranger Danger', 'nobody@example.org', 250, 'Flute'), // not on this concert
  ['Percussion', '1/1', '', '', '', '', '', '', '', '', ''],
  row('', 'Dario Castellanos', 'dario@example.org', 250, 'Percussion'),
];
const P = (id: string, section: string, name: string, extra: Partial<SheetPlayer> = {}): SheetPlayer =>
  ({ id, section, name, email: '', phone: '', saidYes: false, fee: 250, paid: '', ...extra });
const model: SheetModel = {
  sections: [{ name: 'Violin I', needed: 3 }, { name: 'Flute' }, { name: 'Percussion', needed: 1 }, { name: 'Harp', needed: 1 }],
  players: [
    P('hubAda', 'Violin I', 'Whitlock, Ada', { seat: 1, email: 'ada@example.org', saidYes: true }),
    P('hubBram', 'Violin I', 'Okafor, Bram', { seat: 2 }),                           // Hub has no email yet
    P('hubNew', 'Violin I', 'Felix Marchetti', { seat: 3, email: 'felix@example.org' }), // added in the Hub
    P('hubCelia', 'Flute', 'Celia Brandt', { seat: 1, email: 'celia@example.org', saidYes: true, fee: 300 }),
    P('hubDario', 'Percussion', 'Dario Castellanos', { email: 'dario@example.org', saidYes: true }),
    P('hubHarp', 'Harp', 'Greta Novak', { email: 'greta@example.org', saidYes: true }), // no Harp block yet
  ],
  roster: [{ id: 'hubRosterOnly', name: 'Novak, Ilse' }],
};

assert(sectionKey('Violin I') === sectionKey('Violin 1') && sectionKey('Violins 1') === sectionKey('violin 1'), 'section keys');
assert(nameKey('Whitlock, Ada') === nameKey('Ada Whitlock'), 'name forms');

// 1. First meeting, with no way to make ids: the old one-way promises hold.
const e0 = planSheetSync(sheet, model, { today: TODAY });
assert(e0.newIdCol === 11, 'the Hub ID column goes after the last heading (L)');
assert(e0.counts.matched === 4 && e0.counts.unknown === 1 && e0.counts.added === 2, `counts ${JSON.stringify(e0.counts)}`);
assert(e0.hub.some(c => c.kind === 'set' && c.id === 'hubBram' && c.field === 'email' && c.value === 'Bram Okafor'), 'the sheet fills the Hub: email as typed');
assert(e0.hub.some(c => c.kind === 'set' && c.id === 'hubBram' && c.field === 'confirmed' && c.value === 'Y'), 'and said yes');
assert(!e0.cells.some(c => c.r === 3 && c.c === 3), 'first meeting does not overwrite a name typed in Email');
assert(!e0.cells.some(c => c.r === 2 && c.c === 2), 'Whitlock, Ada and Ada Whitlock are the same name: no write');
assert(e0.cells.some(c => c.r === 5 && c.c === 6 && c.v === 300), 'first meeting: where both hold a value, the Hub fee wins');
assert(!e0.cells.some(c => c.r === 6), 'a row the Hub cannot match (and cannot make) is never touched');
assert(e0.cells.some(c => c.r === 1 && c.c === 1 && c.v === '3/3'), 'Violin 1 header becomes 3/3');
assert(!e0.cells.some(c => c.r === 4 && c.c === 1), 'Flute has no count in the Hub: its header is left alone');
assert(e0.cells.some(c => c.r === 2 && c.c === 11 && c.v === 'hubAda'), 'Hub IDs written');
assert(e0.problems.length === 1 && e0.problems[0].row === 8 && /* row 7 now, row 8 once Felix is inserted above it */ /does not know/.test(e0.problems[0].why), `the unmatched row is listed: ${JSON.stringify(e0.problems)}`);

// 2. The real thing: ids can be made. A row typed into the sheet becomes a player.
const s = pass(sheet, model);
const stranger = s.e.hub.find(c => c.kind === 'new');
assert(stranger?.kind === 'new' && !stranger.join && stranger.vals.name === 'Stranger Danger' && stranger.vals.section === 'Flute' && stranger.vals.fee === '250', 'a typed-in row is a new player, with its section and fee');
const felix = s.grid.findIndex(r => r[2] === 'Felix Marchetti');
assert(felix === 4 && s.grid[felix][10] === 'Violin 1' && s.grid[felix][1] === 3, 'a Hub player gets a row at the end of their block, Category 2 filled');
const harp = s.grid.findIndex(r => r[0] === 'Harp');
assert(harp > 0 && s.grid[harp][1] === '1/1' && s.grid[harp + 1][2] === 'Greta Novak', 'a section with no block gets one at the end');
settles(s, 'after first link');
const rowId = (g: Cell[][], id: string) => g.findIndex(r => r[11] === id);

// 3. The Hub changes a phone and un-confirms Ada: two cells on the sheet, nothing back.
const m2 = { ...s.model, players: s.model.players.map(p => p.id === 'hubAda' ? { ...p, phone: '555-0100', saidYes: false } : p) };
let t = pass(s.grid, m2, s.base);
const ada = rowId(t.grid, 'hubAda');
assert(t.e.hub.length === 0 && t.e.cells.length === 2 && t.grid[ada][4] === '555-0100' && t.grid[ada][5] === '', `Hub edit → sheet: ${JSON.stringify(t.e.cells)}`);
settles(t, 'hub edit');

// 4. The sheet changes Ada's email, seat, fee, said yes and paid (a real Sheets date): all reach the Hub.
let g = t.grid.map(r => [...r]);
g[ada][3] = 'ada.w@example.org'; g[ada][1] = 4; g[ada][6] = '$275'; g[ada][5] = 'y'; g[ada][8] = 46346; // 46346 = 2026-11-20
t = pass(g, t.model, t.base);
const got = Object.fromEntries(t.e.hub.filter(c => c.kind === 'set' && c.id === 'hubAda').map(c => [c.kind === 'set' ? c.field : '', c.kind === 'set' ? c.value : '']));
assert(got.email === 'ada.w@example.org' && got.seat === '4' && got.fee === '275' && got.confirmed === 'Y' && got.paid === '2026-11-20', `sheet edits → Hub: ${JSON.stringify(got)}`);
assert(t.e.cells.filter(c => c.r === ada).length === 0, 'and nothing is written back over them');
settles(t, 'sheet edits');

// 5. A name changed in the sheet reaches the Hub; "First Last" against "Last, First" is not a change.
g = t.grid.map(r => [...r]); g[ada][2] = 'Ada Whitlock-Reyes';
t = pass(g, t.model, t.base);
assert(t.e.hub.some(c => c.kind === 'set' && c.field === 'name' && c.value === 'Ada Whitlock-Reyes'), 'a renamed player');
settles(t, 'rename');

// 6. Both sides change Ada's phone at once: the later edit wins, and it counts as a clash.
g = t.grid.map(r => [...r]); g[ada][4] = '555-0111';
const hubLater = { ...t.model, players: t.model.players.map(p => p.id === 'hubAda' ? { ...p, phone: '555-0222', hubAt: 2000 } : p) };
let c1 = pass(g, hubLater, t.base, { hubAda: 1000 });
assert(c1.e.counts.clashes === 1 && c1.grid[ada][4] === '555-0222' && !c1.e.hub.length, 'the Hub edited later: the Hub wins');
settles(c1, 'clash, Hub later');
c1 = pass(g, hubLater, t.base, { hubAda: 3000 });
assert(c1.e.counts.clashes === 1 && c1.e.hub.some(c => c.kind === 'set' && c.field === 'phone' && c.value === '555-0111'), 'the sheet edited later: the sheet wins');
settles(c1, 'clash, sheet later');

// 6b. Phone numbers look one way (#phone-format): a number typed in the sheet is formatted on both sides in one pass.
{
  const IDS = (x: { grid: Cell[][] }, id: string) => rowId(x.grid, id);
  const phoneIn = (x: { model: SheetModel }, id: string) => x.model.players.find(p => p.id === id)!.phone;
  const from = (sheet: Cell, hub: string, agreed: string) => pass(
    t.grid.map((r, i) => (i === ada ? r.map((c, j) => (j === 4 ? sheet : c)) : [...r])),
    { ...t.model, players: t.model.players.map(p => (p.id === 'hubAda' ? { ...p, phone: hub } : p)) },
    { ...t.base, players: { ...t.base.players, hubAda: { ...t.base.players.hubAda, phone: agreed } } });
  const both = (x: ReturnType<typeof from>, want: string, label: string) => {
    assert(x.grid[ada][4] === want && phoneIn(x, 'hubAda') === want && x.base.players.hubAda.phone === want && x.e.counts.clashes === 0, `${label}: sheet "${x.grid[ada][4]}", Hub "${phoneIn(x, 'hubAda')}"`);
    settles(x, label);
  };
  both(from(4045550101, '555-0100', '555-0100'), '(404) 555-0101', 'a bare number');
  both(from(14045550101, '', ''), '(404) 555-0101', 'a bare number with its 1');
  both(from('404.555.0101 x12', '555-0100', '555-0100'), '(404) 555-0101 ext. 12', 'dots and an extension');
  both(from('+44 20 7946 0958', '555-0100', '555-0100'), '+44 20 7946 0958', 'another country\'s, as typed');
  both(from('', '(404) 555-0101', '(404) 555-0101'), '', 'cleared');
  const saved = from('404-555-0101', '404-555-0101', '404-555-0101');
  assert(quiet(saved.e), 'a number both sides already hold is not reformatted on its own');
  both(from('404-555-0101', '(404) 555-0101', '404-555-0101'), '(404) 555-0101', 'formatted in the Hub, the cell follows');
  both(from('404.555.0101', '404-555-0101', '404-555-0101'), '(404) 555-0101', 'retyped another way');
  both(from('(404) 555-0101', '404-555-0101', '404-555-0101'), '(404) 555-0101', 'formatted by hand in the sheet');
  both(from('4045550102', '(404) 555-0101', '404-555-0101'), '(404) 555-0102', 'the Hub reformatted, the sheet has a new number');
  // A second seat's row follows its first row, and a typed second seat is settled in the same pass.
  const two = { ...saved, grid: [...saved.grid.map(r => [...r])] };
  two.grid.splice(IDS(two, 'hubCelia') + 1, 0, ['', 9, 'Ada Whitlock-Reyes', '', 4045550101, '', 50, '', '', '', '', '']);
  const d1 = pass(two.grid, two.model, two.base);
  const seat2 = IDS(d1, 'hubAda#2');
  assert(seat2 > 0 && d1.grid[seat2][4] === phoneIn(d1, 'hubAda'), `a typed second seat shows the first row's number: ${d1.grid[seat2]?.[4]}`);
  settles(d1, 'typed second seat, phone');
  const g2 = d1.grid.map(r => [...r]); g2[IDS(d1, 'hubAda')][4] = 4045550103;
  const d2 = pass(g2, d1.model, d1.base);
  assert(d2.grid[IDS(d2, 'hubAda#2')][4] === '(404) 555-0103' && d2.grid[IDS(d2, 'hubAda')][4] === '(404) 555-0103', 'both of their rows are formatted');
  settles(d2, 'two seats, phone');
  const g3 = d1.grid.map(r => [...r]); g3[IDS(d1, 'hubAda')][4] = '404.555.0101';
  const d3 = pass(g3, d1.model, d1.base);
  assert(d3.grid[IDS(d3, 'hubAda#2')][4] === '(404) 555-0101' && phoneIn(d3, 'hubAda') === '(404) 555-0101', 'the same number retyped reaches the second row too');
  settles(d3, 'two seats, one number two ways');
  // A new player typed in with a bare number.
  const g4 = saved.grid.map(r => [...r]); g4.splice(IDS(saved, 'hubCelia') + 1, 0, ['', 8, 'Gus Newphone', '', 4045550107, '', 100, '', '', '', '', '']);
  const d4 = pass(g4, saved.model, saved.base);
  const gus = d4.e.hub.find(c => c.kind === 'new');
  assert(gus?.kind === 'new' && gus.vals.phone === '(404) 555-0107' && d4.grid[IDS(d4, gus.id)][4] === '(404) 555-0107', 'a typed row: formatted on both sides');
  settles(d4, 'typed row, phone');
}

// 7. Refused: a tax id's shape, a word in Seat, a fee on a signed contract. Each is put back.
g = t.grid.map(r => [...r]);
const bram = rowId(g, 'hubBram');
g[ada][4] = '123-45-6789'; g[bram][1] = 'second'; g[rowId(g, 'hubCelia')][6] = 999;
const locked = { ...t.model, players: t.model.players.map(p => p.id === 'hubCelia' ? { ...p, feeLocked: true } : p) };
const r7 = pass(g, locked, t.base);
assert(r7.e.counts.refused === 3 && r7.e.hub.length === 0, `refused, nothing reaches the Hub: ${JSON.stringify(r7.e.hub)}`);
assert(r7.grid[ada][4] !== '123-45-6789' && r7.grid[bram][1] === 2 && r7.grid[rowId(r7.grid, 'hubCelia')][6] === 300, 'and the Hub values are put back');
settles(r7, 'refused');
// ...and each is listed for the Hub tab: its row, the column and why, never the value.
const listed = r7.e.problems.map(p => `${p.row} ${p.why.split(' ')[0]}`).sort().join();
assert(listed === [`${ada + 1} Phone`, `${bram + 1} Seat`, `${rowId(g, 'hubCelia') + 1} Payment`].sort().join(), `problem rows: ${listed}`);
assert(!JSON.stringify(r7.e.problems).includes('123-45-6789') && /tax ID/.test(r7.e.problems.find(p => p.why.startsWith('Phone'))!.why), 'the why names no value');
// A row the Hub takes off above a problem row moves it up: the number is where the row is AFTER the pass.
const r7b = pass(g, { ...locked, players: locked.players.filter(p => p.id !== 'hubAda') }, t.base);
assert(r7b.e.deletes.includes(ada) && ada < bram && r7b.e.problems.some(p => p.row === bram && p.why.startsWith('Seat'))
  && r7b.grid[r7b.e.problems.find(p => p.why.startsWith('Seat'))!.row - 1][11] === 'hubBram', `shifted problem row: ${JSON.stringify(r7b.e.problems)}`);

// 7b. Paid (Grant's call, 2026-12-11): a date in the last 12 months, up to
//     today, or a short yes-list, records a payment. Anything else is refused
//     and put back, and so is a cleared cell: the sheet never deletes a
//     payment. A season contract's Paid is fixed. TODAY is Nov 26, 2026.
{
  const bramAt = (gr: Cell[][]) => rowId(gr, 'hubBram');
  const tryPaid = (cell: Cell, from: { grid: Cell[][]; model: SheetModel; base: SheetBase } = t) => {
    const gp = from.grid.map(r => [...r]); gp[bramAt(gp)][8] = cell;
    return pass(gp, from.model, from.base);
  };
  const paidSet = (x: ReturnType<typeof pass>) => x.e.hub.find(c => c.kind === 'set' && c.id === 'hubBram' && c.field === 'paid');
  const refusedBack = (x: ReturnType<typeof pass>, shown: Cell, why: RegExp, label: string) => {
    assert(!x.e.hub.length && x.e.counts.refused === 1, `${label}: refused, nothing reaches the Hub: ${JSON.stringify(x.e.hub)}`);
    assert(x.grid[bramAt(x.grid)][8] === shown, `${label}: the Hub's value is put back (${x.grid[bramAt(x.grid)][8]})`);
    assert(x.e.problems.some(p => p.row === bramAt(x.grid) + 1 && p.why.startsWith('Paid') && why.test(p.why)), `${label}: listed with why: ${JSON.stringify(x.e.problems)}`);
    settles(x, label);
  };
  // Words: refused, never "paid today". A near-miss date ("Novx 20", "2/30", a day-first date) is a word too.
  for (const w of ['no', 'No', 'TBD', 'pending', '?', 'n/a', 'yes please', 'paid in full', 'Novx 20', '2/30', '20.11.2026', 'TRUE', true, 250, 0])
    refusedBack(tryPaid(w), '', /last 12 months/, `Paid ${JSON.stringify(w)}`);
  // The yes-list: paid today. The Hub's date then replaces the word.
  for (const w of [...PAID_YES, 'Yes', 'Y', 'PAID', 'X', ' yes ', '✔\uFE0F' /* as an emoji keyboard types it */]) {
    const x = tryPaid(w);
    assert(paidSet(x)?.kind === 'set' && (paidSet(x) as { value: string }).value === TODAY && !x.e.counts.refused, `Paid ${JSON.stringify(w)} is paid today: ${JSON.stringify(x.e.hub)}`);
    const y = pass(x.grid, x.model, x.base);
    assert(!y.e.hub.length && y.grid[bramAt(y.grid)][8] === 'Nov 26', `Paid ${JSON.stringify(w)}: the Hub's date replaces the word`);
    settles(y, `Paid ${JSON.stringify(w)}`);
  }
  // Dates up to today, inside the last 12 months: that day. With no year, this year's.
  const dates: [Cell, string][] = [[46346, '2026-11-20'], [46352.9, TODAY], ['11/20', '2026-11-20'], ['Nov 20', '2026-11-20'], ['nov. 20', '2026-11-20'],
    ['Sept 3', '2026-09-03'], ['November 20, 2026', '2026-11-20'], ['2026-11-26', TODAY], ['12/30/25', '2025-12-30'], ['2025-11-27', '2025-11-27']];
  for (const [cell, want] of dates) {
    const x = tryPaid(cell);
    assert((paidSet(x) as { value: string } | undefined)?.value === want && !x.e.counts.refused, `Paid ${JSON.stringify(cell)} is ${want}: ${JSON.stringify(x.e.hub)}`);
    settles(x, `Paid ${JSON.stringify(cell)}`);
  }
  // After today, or more than a year back: refused. A date with no year is never moved to last year.
  for (const cell of ['Nov 27', 'Dec 30', '12/30', 46386, '2026-11-27', '2027-01-02', '2025-11-26', 'Nov 20, 2024', 30000])
    refusedBack(tryPaid(cell), '', /last 12 months/, `Paid ${JSON.stringify(cell)}`);
  // Paid is read only from a row both sides already agreed on. A typed-in
  // player starts unpaid, whatever their Paid cell says; a date is cleared too.
  const typed = (cell: Cell) => { const gp = t.grid.map(r => [...r]); gp.splice(gp.findIndex(r => r[0] === 'Flute') + 1, 0, ['', 3, 'Juno Park', 'juno@example.org', '', '', 200, '', cell, '', '']); return pass(gp, t.model, t.base); };
  for (const cell of ['pending', 'y', 46346] as Cell[]) {
    const x = typed(cell), n = x.e.hub.find(c => c.kind === 'new');
    assert(n?.kind === 'new' && n.vals.paid === '' && !('paidOn' in n) && x.e.counts.refused === 1 && x.grid.find(r => r[2] === 'Juno Park')?.[8] === ''
      && x.e.problems.some(p => p.why === `Paid ${NEW_ROW_PAID}, so the Hub cleared it.`), `a typed-in row's Paid ${JSON.stringify(cell)} is cleared, no payment: ${JSON.stringify([n, x.e.problems])}`);
    settles(x, `typed-in Paid ${JSON.stringify(cell)}`);
  }
  // A row typed by hand on a linked tab keeps its yes (a sub who said yes).
  const yesRow = t.grid.map(r => [...r]); yesRow.splice(yesRow.findIndex(r => r[0] === 'Flute') + 1, 0, ['', 3, 'Juno Park', 'juno@example.org', '', 'Y', 200, '', '', '', '']);
  const yr = pass(yesRow, t.model, t.base), yn = yr.e.hub.find(c => c.kind === 'new');
  assert(yn?.kind === 'new' && yn.vals.confirmed === 'Y' && !yr.e.counts.refused, `a typed-in row on a linked tab keeps its yes: ${JSON.stringify(yn)}`);
  settles(yr, 'typed-in yes');
  // A tab linked for the first time with Paid dates on it (copied from last
  // concert's): nobody is paid, the players already on this concert included.
  // (46340 is Nov 14; Ada's own payment in the Hub, Nov 20, goes back over hers.)
  const dated = t.grid.map((r, i) => (i > 0 && String(r[11] ?? '').startsWith('hub') ? Object.assign([...r], { 8: 46340 }) : [...r]));
  const unpaid = t.model.players.filter(p => !p.paid).length;
  const first = planSheetSync(dated, t.model, { newId, today: TODAY });
  assert(dated.filter(r => r[8] === 46340).length === t.model.players.length && unpaid === t.model.players.length - 1
    && !first.hub.some(c => c.kind === 'set' && c.field === 'paid') && first.counts.refused === unpaid
    && applyEdits(dated, first).every(r => r[8] !== 46340), `first link: no Paid read, every date put back: ${JSON.stringify(first.hub)}`);
  // A row matched afresh inside a link (its Hub ID cleared): the same.
  const untied = t.grid.map(r => [...r]); untied[bramAt(untied)][8] = 46346; untied[bramAt(untied)][11] = '';
  const ut = pass(untied, t.model, t.base);
  assert(!paidSet(ut) && ut.e.counts.refused === 1 && ut.grid[bramAt(ut.grid)][8] === '', `a row matched afresh: Paid not read: ${JSON.stringify(ut.e.hub)}`);
  settles(ut, 'row matched afresh');
  // Cleared: refused and put back. Only the Hub undoes a payment, signed contract or not.
  const paidM = { ...t.model, players: t.model.players.map(p => p.id === 'hubBram' ? { ...p, paid: 'Nov 20' } : p) };
  const shown = pass(t.grid, paidM, t.base);
  assert(!shown.e.hub.length && shown.grid[bramAt(shown.grid)][8] === 'Nov 20', 'the Hub\'s payment reaches the sheet');
  refusedBack(tryPaid('', shown), 'Nov 20', /cannot be cleared/, 'a cleared Paid');
  refusedBack(tryPaid('', { ...shown, model: { ...shown.model, players: shown.model.players.map(p => p.id === 'hubBram' ? { ...p, feeLocked: true } : p) } }), 'Nov 20', /cannot be cleared/, 'a cleared Paid on a signed contract');
  // ...while the Hub undoing it clears the cell.
  const undone = pass(shown.grid, t.model, shown.base);
  assert(!undone.e.hub.length && undone.grid[bramAt(undone.grid)][8] === '', 'a payment undone in the Hub clears the cell');
  // A season contract's Paid: neither paid nor cleared from the tab.
  const season = { ...shown, model: { ...shown.model, players: shown.model.players.map(p => p.id === 'hubBram' ? { ...p, fixed: { paid: SEASON_PAID } } : p) } };
  refusedBack(tryPaid(46350, season), 'Nov 20', /season contract/, 'a season player\'s Paid date');
  refusedBack(tryPaid('', season), 'Nov 20', /season contract/, 'a season player\'s Paid cleared');
  refusedBack(tryPaid('yes', { ...season, grid: t.grid, base: t.base, model: { ...season.model, players: season.model.players.map(p => p.id === 'hubBram' ? { ...p, paid: '' } : p) } }), '', /season contract/, 'a season player\'s Paid "yes"');
  // A contract that is not signed (Draft, Sent, Void) takes no payment, the
  // Hub's own rule (takesPayment): "yes" or a date is put back and pays nothing.
  const unsigned = { ...t, model: { ...t.model, players: t.model.players.map(p => p.id === 'hubBram' ? { ...p, fixed: { paid: UNSIGNED_PAID } } : p) } };
  for (const cell of ['yes', 46346] as Cell[]) refusedBack(tryPaid(cell, unsigned), '', /until the contract is signed/, `an unsigned contract's Paid ${JSON.stringify(cell)}`);
  // The model sets that lock from takesPayment, and pay() asks it again before it writes.
  const push = readFileSync(new URL('./sheetPush.ts', import.meta.url), 'utf8');
  assert(/k && !takesPayment\(k\) \? \{ paid: UNSIGNED_PAID \}/.test(push), 'the model locks Paid on a contract that takes no payment');
  assert(/const pay = [^\n]*\n[^\n]*\n\s*if \(!takesPayment\(k\) \|\|/.test(push), 'pay() refuses a contract that takes no payment, as a second guard');
}

// 8. A row deleted in the sheet takes that player off the concert; the Hub then has them gone.
g = t.grid.filter((_, i) => i !== rowId(t.grid, 'hubDario'));
let r8 = pass(g, t.model, t.base);
assert(r8.e.hub.some(c => c.kind === 'off' && c.id === 'hubDario') && !r8.grid.some(r => r[2] === 'Dario Castellanos'), 'deleted row → off the concert, not put back');
assert(r8.grid[r8.grid.findIndex(r => r[0] === 'Percussion')][1] === '0/1', 'and the section count follows');
settles(r8, 'row deleted');
// ...unless a season contract calls them: the row comes back.
r8 = pass(g, { ...t.model, players: t.model.players.map(p => p.id === 'hubDario' ? { ...p, offLocked: true } : p) }, t.base);
assert(!r8.e.hub.length && r8.e.counts.refused === 1 && r8.grid.some(r => r[2] === 'Dario Castellanos'), 'a season player\'s row is put back');
// ...and a whole block vanishing at once is an accident: the rows come back.
const many: SheetModel = { ...t.model, players: [...t.model.players, ...Array.from({ length: MAX_SHEET_OFFS }, (_, i) => P(`hubExtra${i}`, 'Violin I', `Extra Player${i}`, { seat: 10 + i }))] };
const withMany = pass(t.grid, many, t.base);
const wiped = withMany.grid.filter(r => !/^hub(Extra|Ada)/.test(String(r[11])));
const r8b = pass(wiped, withMany.model, withMany.base);
assert(!r8b.e.hub.some(c => c.kind === 'off') && r8b.e.counts.restored === MAX_SHEET_OFFS + 1 && r8b.grid.filter(r => /^hubExtra/.test(String(r[11]))).length === MAX_SHEET_OFFS, 'mass deletion restored');

// 9. A row typed in with the exact name of someone on the roster: that person joins the concert.
g = t.grid.map(r => [...r]);
const fl = g.findIndex(r => r[0] === 'Flute');
g.splice(fl + 1, 0, row(3, 'Ilse Novak', 'ilse@example.org', 200, ''));
const r9 = pass(g, t.model, t.base);
const join = r9.e.hub.find(c => c.kind === 'new');
assert(join?.kind === 'new' && join.join && join.id === 'hubRosterOnly' && join.vals.email === 'ilse@example.org', 'a roster name joins rather than making a twin');
assert(r9.grid[rowId(r9.grid, 'hubRosterOnly')]?.[2] === 'Ilse Novak', 'and the row gets her Hub ID');
settles(r9, 'joined');

// 10. A row moved into another section's block changes their section; a sort does not.
g = t.grid.map(r => [...r]);
const moved = g.splice(rowId(g, 'hubBram'), 1)[0];
g.splice(g.findIndex(r => r[0] === 'Flute') + 1, 0, moved);
const r10 = pass(g, t.model, t.base);
assert(r10.e.hub.some(c => c.kind === 'set' && c.id === 'hubBram' && c.field === 'section' && c.value === 'Flute'), 'moved into Flute');
settles(r10, 'moved');
const sortedGrid = [t.grid[0], ...t.grid.slice(1).sort((a, b) => String(a[2]).localeCompare(String(b[2])))];
const r10b = pass(sortedGrid, t.model, t.base);
assert(!r10b.e.hub.some(c => c.kind === 'set' && c.field === 'section'), 'a sort changes nobody\'s section');

// 11. Chairs needed typed in a block header, and a new block typed in, reach the Hub.
g = t.grid.map(r => [...r]);
g[g.findIndex(r => r[0] === 'Violin 1')][1] = '3/5';
g.push(['Oboe', '/2', '', '', '', '', '', '', '', '', '']);
const r11 = pass(g, t.model, t.base);
assert(r11.e.hub.some(c => c.kind === 'section' && sectionKey(c.name) === sectionKey('Violin I') && c.needed === '5'), 'needed 5');
assert(r11.e.hub.some(c => c.kind === 'section' && c.name === 'Oboe' && c.needed === '2'), 'a new section with its count');
settles(r11, 'needed');

// 12. A copied row (same Hub ID twice) is a new row, never a second copy of the same player.
g = t.grid.map(r => [...r]);
const copy = [...g[ada]]; copy[2] = 'Hana Iwasaki'; copy[3] = 'hana@example.org';
g.splice(ada + 1, 0, copy);
const r12 = pass(g, t.model, t.base);
const hana = r12.e.hub.find(c => c.kind === 'new');
assert(hana?.kind === 'new' && hana.vals.name === 'Hana Iwasaki' && r12.grid[ada + 1][11] === hana.id && r12.grid[ada][11] === 'hubAda', 'copy gets its own id');
settles(r12, 'copied row');

// 12b. A tab copied from another concert, linked for the first time (no
//      agreement yet): its rows carry Hub IDs of roster players who are not on
//      this concert. They join it; nothing is deleted from the sheet.
const nextConcert: SheetModel = { sections: t.model.sections, players: [], roster: t.model.players.map(p => ({ id: p.id, name: p.name })) };
const copied = planSheetSync(t.grid, nextConcert, { newId, today: TODAY });
assert(copied.deletes.length === 0 && copied.hub.filter(c => c.kind === 'new' && c.join).length === t.model.players.length,
  `a copied tab joins its players: ${JSON.stringify({ del: copied.deletes, hub: copied.hub.map(c => c.kind) })}`);
// ...and last concert's Paid dates and yeses carry to nobody on this one: each is cleared.
const copiedPaid = t.grid.map((r, i) => (i > 0 && String(r[11] ?? '').startsWith('hub') ? Object.assign([...r], { 5: 'Y', 8: 46346 }) : [...r]));
const cp = planSheetSync(copiedPaid, nextConcert, { newId, today: TODAY }), cpGrid = applyEdits(copiedPaid, cp);
const cpNew = cp.hub.filter(c => c.kind === 'new').map(c => (c.kind === 'new' ? c.vals.paid + c.vals.confirmed : '?'));
assert(cpNew.length === t.model.players.length && cpNew.every(v => v === '') && cp.counts.refused === 2 * t.model.players.length
  && cpGrid.every(r => r[8] !== 46346 && r[5] !== 'Y') && cp.problems.some(p => p.why === `Confirmed ${COPIED_TAB}, so the Hub cleared it.`),
  `a copied tab's Paid dates and yeses pay and book nobody: ${JSON.stringify(cpNew)}`);
// A copied tab linked to a concert those players are ALREADY on (the Hub has
// not heard their yes): the copied Y is put back, not taken.
const yesCopied = t.grid.map((r, i) => (i > 0 && String(r[11] ?? '').startsWith('hub') ? Object.assign([...r], { 5: 'Y' }) : [...r]));
const notYet: SheetModel = { ...t.model, players: t.model.players.map(p => ({ ...p, saidYes: false })) };
const yc = planSheetSync(yesCopied, notYet, { newId, today: TODAY });
assert(!yc.hub.some(c => c.kind === 'set' && c.field === 'confirmed') && yc.counts.refused === notYet.players.length && applyEdits(yesCopied, yc).every(r => r[5] !== 'Y'),
  `a copied Y on a first link books nobody already on the concert: ${JSON.stringify(yc.hub)}`);
// The same tab by hand, with no Hub IDs (a first link of the office's own
// sheet): its yeses are read, as before.
const byHand = yesCopied.map((r, i) => (i > 0 ? Object.assign([...r], { 11: '' }) : r));
const bh = planSheetSync(byHand, notYet, { newId, today: TODAY });
assert(bh.hub.filter(c => c.kind === 'set' && c.field === 'confirmed' && c.value === 'Y').length === notYet.players.length && !bh.counts.refused,
  `a hand-made tab's yeses are read on its first link: ${JSON.stringify([bh.hub, bh.counts])}`);

// 13. A flat table, laid out another way: Name first, a Section column, other
//     heading words, a column the Hub does not know. Same promises.
const flatGrid: Cell[][] = [
  ['Name', 'E-mail', 'Section', 'Chair', 'Cell', 'Said yes', 'Fee', 'Notes'],
  ['Ada Whitlock', 'ada@example.org', 'Violin 1', 1, '', 'Y', 250, 'stand partner wanted'],
  ['Celia Brandt', 'celia@example.org', 'Flute', 1, '', '', 250, ''],
];
const flatModel: SheetModel = { sections: [], players: [
  P('hubAda', 'Violin I', 'Whitlock, Ada', { seat: 1, email: 'ada@example.org', saidYes: true }),
  P('hubCelia', 'Flute', 'Celia Brandt', { seat: 1, email: 'celia@example.org', saidYes: true }),
  P('hubNew', 'Violin I', 'Felix Marchetti', { seat: 2, email: 'felix@example.org' }),
] };
const f1 = pass(flatGrid, flatModel);
assert(f1.e.newIdCol === 8 && f1.e.counts.matched === 2, `flat counts ${JSON.stringify(f1.e.counts)}`);
assert(!f1.e.cells.some(c => c.c === 7), 'a column the Hub does not know is never written');
assert(f1.e.inserts.length === 1 && f1.e.inserts[0].after === 1 && f1.e.inserts[0].rows[0][0] === 'Felix Marchetti' && f1.e.inserts[0].rows[0][2] === 'Violin I', 'new player after the last row of their section');
settles(f1, 'flat');
const fg = f1.grid.map(r => [...r]); fg[fg.findIndex(r => r[0] === 'Celia Brandt')][2] = 'Violin 1';
const f2 = pass(fg, f1.model, f1.base);
assert(f2.e.hub.some(c => c.kind === 'set' && c.field === 'section' && c.value === 'Violin 1') && !f2.e.deletes.length, 'flat: a section typed in the Section cell');
settles(f2, 'flat section');
let threw = false;
try { planSheetSync([['Name', 'Email'], ['Ada Whitlock', 'ada@example.org']], flatModel); } catch { threw = true; }
assert(threw, 'a tab with neither section blocks nor a Section column is refused, not guessed');
assert(planSheetSync([['Name', 'Email', 'Section'], ['Ada Whitlock', 'ada@example.org', 'Violin 1', 'a note past the headings']], flatModel).newIdCol === 4,
  'the Hub ID column never lands on a column that holds something');

// 14. AISO's own layout (#aiso-merged-layout): the section is a merged
//     "Instrument" column, status is the row's color against the tab's own
//     key, a table of chairs needed and the key sit beside the roster, and a
//     "said no" list sits below it. Everyone and every number is invented.
{
  const GREEN: RGB = { red: 0.71, green: 0.88, blue: 0.8 }, LAV: RGB = { red: 0.85, green: 0.82, blue: 0.91 }, PEACH: RGB = { red: 0.99, green: 0.8, blue: 0.65 };
  const WHITE: RGB = { red: 1, green: 1, blue: 1 };
  const colorOf: Record<string, RGB> = { g: GREEN, l: LAV, p: PEACH, w: WHITE };
  // [instrument, seat, name, email, pay, (F empty), side G, side H]; status letter per row colors the Name cell.
  type Row = [Cell[], string];
  const rows: Row[] = [
    [['Instrument', 'Seat', 'Name', 'Email', 'Pay', '', '', 'AISO'], 'w'],
    [['Violin I', 1, 'Ada Whitlock', 'ada@example.org', 300, '', 'Vn1', 8], 'g'],
    [['', 2, 'Bram Okafor', '', 300, '', 'Va', 5], 'l'],
    [['', 3, 'Cora Lind', 'cora@example.org', 300, '', 'Hp', 1], 'p'],   // declined in the roster
    [['Viola', 1, 'Dev Arora', 'dev@example.org', 200, '', '', 14], 'g'],
    [['', 2, 'Eli Brook', 'eli@example.org', 200, '', 'Confirmed', ''], 'g'],
    [['Harp', 1, 'Fay Moss', 'fay@example.org', 412, '', 'Pending', ''], 'g'],
    [['', 'Piano', 1, 'TBD', '', '', 'Declined', ''], 'w'],                 // not a player
    [[], 'w'],
    [['', '', '', 'Gus Hale'], 'p'],                                          // the "said no" list
  ];
  const keyColors: Record<number, RGB> = { 5: GREEN, 6: LAV, 7: PEACH };   // the key, column G
  const bgOf = (g: Cell[][], status: string[]) => g.map((r, i) => r.map((_, c) => (c === 6 && keyColors[i] ? keyColors[i] : c === 2 ? colorOf[status[i]] : WHITE)));
  type M = { startRowIndex: number; endRowIndex: number; startColumnIndex: number; endColumnIndex: number };
  const span = (a: number, b: number): M => ({ startRowIndex: a, endRowIndex: b + 1, startColumnIndex: 0, endColumnIndex: 1 });
  // The sheet as Google holds it: values (a merge shows only its first cell), merges, colors.
  type Tab = { grid: Cell[][]; merges: M[]; bg: (RGB | undefined)[][] };
  let tab: Tab = { grid: rows.map(r => r[0]), merges: [span(1, 3), span(4, 5)], bg: bgOf(rows.map(r => r[0]), rows.map(r => r[1])) };
  const layout = (t: Tab): Layout => ({ merges: t.merges, backgrounds: t.bg });
  /** What Google does with a plan: values, colors (as a parallel grid), merges. */
  const land = (t: Tab, e: SheetEdits): Tab => {
    const [p0, p1] = e.paintCols!;
    const grid = applyEdits(t.grid, e);
    const bgCells = (e.paints ?? []).flatMap(p => Array.from({ length: p1 - p0 }, (_, i) => ({ r: p.r, c: p0 + i, v: p.color })));
    const bg = applyEdits<RGB | undefined>(t.bg, { cells: bgCells, deletes: e.deletes, rangeCols: e.rangeCols,
      inserts: e.inserts.map(i => ({ after: i.after, rows: i.rows.map((_, j) => Array.from({ length: e.rangeCols! }, (__, c) => (c >= p0 && c < p1 ? i.colors![j] : WHITE))) })) });
    let merges = t.merges.map(m => ({ ...m }));
    for (const op of rowOps(e)) {
      if (op.kind !== 'insert') throw new Error('the merged layout never deletes rows');
      const n = op.rows.length;
      merges = merges.map(m => (m.startRowIndex > op.after ? { ...m, startRowIndex: m.startRowIndex + n, endRowIndex: m.endRowIndex + n } : m));
      for (const [a, b] of op.mergeSpans ?? []) {
        if (b <= a) continue;
        merges = merges.filter(m => m.endRowIndex <= a || m.startRowIndex > b);
        merges.push(span(a, b));
      }
    }
    for (const m of merges) for (let r = m.startRowIndex + 1; r < m.endRowIndex; r++) grid[r][0] = ''; // MERGE_ALL keeps the first value
    return { grid, merges, bg };
  };
  const name = (t: Tab, who: string) => t.grid.findIndex(r => r[2] === who);
  const aiso: SheetModel = {
    sections: [{ name: 'Violin I' }, { name: 'Viola' }, { name: 'Harp' }, { name: 'Cello' }],
    players: [
      P('hubAda', 'Violin I', 'Whitlock, Ada', { seat: 1, email: 'ada@example.org', saidYes: true, fee: 300 }),
      P('hubBram', 'Violin I', 'Okafor, Bram', { seat: 2, fee: 300 }),
      P('hubCora', 'Violin I', 'Lind, Cora', { seat: 3, email: 'cora@example.org', fee: 300 }),
      P('hubDev', 'Viola', 'Arora, Dev', { seat: 1, email: 'dev@example.org', saidYes: true, fee: 200 }),
      P('hubEli', 'Viola', 'Brook, Eli', { seat: 2, email: 'eli@example.org', saidYes: true, fee: 200 }),
      P('hubGus', 'Viola', 'Hale, Gus', { seat: 3, email: 'gus@example.org', fee: 200 }),          // on the "said no" list
      P('hubHal', 'Viola', 'Ito, Hal', { seat: 4, email: 'hal@example.org', saidYes: true, fee: 200 }), // the Hub's, not on the sheet
      P('hubFay', 'Harp', 'Moss, Fay', { seat: 1, email: 'fay@example.org', saidYes: true, fee: 412 }),
      P('hubIvy', 'Cello', 'Quist, Ivy', { seat: 1, email: 'ivy@example.org', fee: 300 }),          // a section the tab lacks
    ],
    roster: [],
  };
  let model = aiso, base: SheetBase | undefined;
  const step = (label: string, m = model) => {
    const e = planSheetSync(tab.grid, m, { base, newId, today: TODAY, layout: layout(tab) });
    tab = land(tab, e); model = hubTakes(m, e.hub); base = e.base;
    const again = planSheetSync(tab.grid, model, { base, newId, today: TODAY, layout: layout(tab) });
    assert(quiet(again), `aiso ${label}: a second pass is not empty: ${JSON.stringify({ cells: again.cells, ins: again.inserts, hub: again.hub, paints: again.paints })}`);
    return e;
  };
  const side = (t: Tab) => t.grid.map(r => [r[6] ?? '', r[7] ?? '']).filter(r => r[0] !== '' || r[1] !== '');
  const side0 = side(tab);

  let e = step('first link');
  assert(e.newIdCol === 5 && e.rangeCols === 6 && e.paintCols?.join() === '1,5', `ID in F, edits shift A:F only, colors B:E: ${JSON.stringify([e.newIdCol, e.rangeCols, e.paintCols])}`);
  assert(e.deletes.length === 0, 'the merged layout never deletes a row');
  const offs = e.hub.filter(c => c.kind === 'off').map(c => c.kind === 'off' ? c.id : '').sort().join();
  assert(offs === 'hubCora,hubGus', `declined in the roster and on the said-no list come off: ${offs}`);
  assert(!e.hub.some(c => c.kind === 'new'), 'neither the Piano row nor the said-no list is a new player');
  assert(name(tab, 'Cora Lind') === 3 && tab.bg[3][2] === PEACH && name(tab, 'Gus Hale') < 0 && tab.grid.some(r => r[3] === 'Gus Hale'), 'declined rows stay where they were');
  const hal = name(tab, 'Hal Ito');
  assert(hal === 6 && tab.bg[hal][2] === GREEN && tab.merges.some(m => m.startRowIndex === 4 && m.endRowIndex === 7), `Hal joins the Viola merge, green: ${hal} ${JSON.stringify(tab.merges)}`);
  const ivy = name(tab, 'Ivy Quist');
  assert(ivy === name(tab, 'Fay Moss') + 1 && tab.grid[ivy][0] === 'Cello' && tab.bg[ivy][2] === LAV, 'a new section goes after the last roster row, before the Piano row');
  assert(JSON.stringify(side(tab)) === JSON.stringify(side0), 'the table beside the roster never moves');
  assert(tab.grid[name(tab, 'Bram Okafor')][5] === 'hubBram', 'Hub IDs in F');
  // This tab copied and linked to a concert where nobody has said yes yet:
  // the green rows are another concert's yes. Nobody is booked; they go lavender.
  {
    const fresh: SheetModel = { ...model, players: model.players.map(p => ({ ...p, saidYes: false })) };
    const x = planSheetSync(tab.grid, fresh, { newId, today: TODAY, layout: layout(tab) });
    const greens = ['Ada Whitlock', 'Dev Arora', 'Eli Brook', 'Fay Moss', 'Hal Ito'].map(w => name(tab, w));
    assert(!x.hub.some(c => (c.kind === 'set' && c.field === 'confirmed') || (c.kind === 'new' && c.vals.confirmed)) && x.counts.refused === greens.length
      && greens.every(r => x.paints?.some(p => p.r === r && JSON.stringify(p.color) === JSON.stringify(LAV))), `a copied tab's green rows book nobody: ${JSON.stringify([x.hub, x.paints, x.counts])}`);
    // ...linked to a concert Cora and Gus ARE on: their Declined (Cora's row in
    // the roster, Gus on the said-no list) takes nobody off. Cora's row goes
    // lavender; Gus gets a row in his section and comes off the said-no list,
    // so the tab names him once.
    const onIt: SheetModel = { ...aiso, players: aiso.players.map(p => ({ ...p, saidYes: false })) };
    const y = planSheetSync(tab.grid, onIt, { newId, today: TODAY, layout: layout(tab) });
    const cora = name(tab, 'Cora Lind'), gusAt = tab.grid.findIndex(r => r[3] === 'Gus Hale');
    const declinedWhy = `Declined ${COPIED_TAB}, so the Hub put the color back.`;
    const offListWhy = `Declined ${COPIED_TAB}, so the Hub took the name off the said-no list and gave the player a row in their section.`;
    const shifted = (r: number) => r + 1 + y.inserts.filter(i => i.after < r).reduce((n, i) => n + i.rows.length, 0);
    assert(tab.grid[cora][5] === 'hubCora' && !y.hub.some(c => c.kind === 'off')
      && y.paints?.some(p => p.r === cora && JSON.stringify(p.color) === JSON.stringify(LAV))
      && y.problems.some(p => p.why === declinedWhy && p.row === shifted(cora)) && y.problems.some(p => p.why === offListWhy && p.row === shifted(gusAt))
      && y.inserts.some(i => i.rows.some(row => row.includes('Hale, Gus') || row.includes('Gus Hale')))
      && y.cells.filter(c => c.r === gusAt).map(c => `${c.c}=${c.v}`).join() === '3=', `a copied tab's Declined takes nobody off: ${JSON.stringify([y.hub, y.problems, y.inserts, y.cells])}`);
    const yGrid = land(tab, y);
    const gusCells = yGrid.grid.flat().filter(c => c === 'Gus Hale' || c === 'Hale, Gus').length;
    assert(gusCells === 1, `and Gus is on the tab once, in his section: ${gusCells} cells`);
    const again = planSheetSync(yGrid.grid, hubTakes(onIt, y.hub), { base: y.base, newId, today: TODAY, layout: layout(yGrid) });
    assert(!again.hub.some(c => c.kind === 'off') && quiet(again), `and the next pass takes nobody off either: ${JSON.stringify([again.hub, again.cells, again.paints])}`);
    // Cora now plays Viola on the new concert, but her copied row is a
    // Declined one in Violin I: it stays her one row (the Hub asks for it to
    // be moved), never a second Cora in Viola.
    const moved: SheetModel = { ...onIt, players: onIt.players.map(p => (p.id === 'hubCora' ? { ...p, section: 'Viola' } : p)) };
    const z = planSheetSync(tab.grid, moved, { newId, today: TODAY, layout: layout(tab) });
    const zt = land(tab, z), coras = zt.grid.filter(r => r[2] === 'Cora Lind' || r[2] === 'Lind, Cora').length;
    assert(coras === 1 && !z.hub.some(c => c.kind === 'off') && z.problems.some(p => /Move the row/.test(p.why)) && zt.grid[cora][5] === 'hubCora',
      `a copied Declined row in another section stays the player's one row: ${coras} rows, ${JSON.stringify([z.hub, z.problems, z.inserts])}`);
  }

  // The Hub says yes for Bram: his row turns green, no cell written.
  e = step('hub said yes', { ...model, players: model.players.map(p => p.id === 'hubBram' ? { ...p, saidYes: true } : p) });
  assert(e.cells.length === 0 && e.paints?.length === 1 && tab.bg[name(tab, 'Bram Okafor')][2] === GREEN, 'Hub yes → green');
  // The sheet paints Fay lavender: the Hub hears "not yet".
  tab.bg[name(tab, 'Fay Moss')] = tab.bg[name(tab, 'Fay Moss')].map((c, i) => (i >= 1 && i < 5 ? LAV : c));
  e = step('sheet pending');
  assert(e.hub.length === 1 && e.hub[0].kind === 'set' && e.hub[0].field === 'confirmed' && e.hub[0].value === '', 'lavender → not confirmed');
  // The Hub takes Dev off: his row is painted Declined and stays.
  const devRow = name(tab, 'Dev Arora');
  e = step('hub off', { ...model, players: model.players.filter(p => p.id !== 'hubDev'), roster: [...model.roster!, { id: 'hubDev', name: 'Arora, Dev' }] });
  assert(e.deletes.length === 0 && name(tab, 'Dev Arora') === devRow && tab.bg[devRow][2] === PEACH, 'off in the Hub → Declined on the sheet, row kept');
  // The sheet paints Dev green again: he rejoins.
  tab.bg[devRow] = tab.bg[devRow].map((c, i) => (i >= 1 && i < 5 ? GREEN : c));
  e = step('sheet rejoin');
  assert(e.hub.some(c => c.kind === 'new' && c.join && c.id === 'hubDev' && c.vals.confirmed === 'Y'), 'green again → back on, said yes');
  // A season player marked Declined: refused, the color goes back.
  const eliRow = name(tab, 'Eli Brook');
  tab.bg[eliRow] = tab.bg[eliRow].map((c, i) => (i >= 1 && i < 5 ? PEACH : c));
  e = step('season declined', { ...model, players: model.players.map(p => p.id === 'hubEli' ? { ...p, offLocked: true } : p) });
  assert(!e.hub.length && e.counts.refused === 1 && tab.bg[eliRow][2] === GREEN, 'a season player cannot be declined from the sheet');
  // The Hub moves Eli to Harp: the row is not moved, the Hub asks, and nothing flaps.
  e = step('hub section', { ...model, players: model.players.map(p => p.id === 'hubEli' ? { ...p, section: 'Harp' } : p) });
  assert(!e.cells.length && !e.hub.length && e.problems.some(p => /Move the row/.test(p.why)), 'a Hub section change is asked for, not done');
  assert(JSON.stringify(side(tab)) === JSON.stringify(side0), 'and the side table still has not moved');

  // 15. Doubling and cartage (#doubling), on the same layout with a Cartage
  //     column. Mia sits on Piccolo and also on Flute (her row there carries
  //     hubMia#2 and its Pay is the doubling fee); Ray is typed into Bass
  //     Clarinet, which makes a second seat, never a second Ray; harp and
  //     percussion carry cartage. Every name and number is invented.
  {
    const H15: Cell[] = ['Instrument', 'Seat', 'Name', 'Email', 'Pay', 'Cartage', '', '', ''];
    const r15 = (cells: Cell[], key = ''): Cell[] => [...cells, ...Array(8 - cells.length).fill(''), key];
    const rows15: [Cell[], string][] = [
      [H15, 'w'],
      [r15(['Piccolo', 1, 'Mia Doe', 'mia@example.org', 250]), 'g'],
      [r15(['Flute', 1, 'Ann Roe', 'ann@example.org', 250], 'Confirmed'), 'g'],
      [r15(['', 2, 'Bea Poe', 'bea@example.org', 250], 'Pending'), 'g'],
      [r15(['Clarinet', 1, 'Ray Ito', 'ray@example.org', 250], 'Declined'), 'g'],
      [r15(['Bass Clarinet', 1, 'Ray Ito', '', 40]), 'g'],                // typed in: Ray doubles
      [r15(['Harp', 1, 'Hal Moe', 'hal@example.org', 300]), 'g'],         // the Hub has his cartage
      [r15(['Percussion', 1, 'Pat Loe', 'pat@example.org', 250, 40]), 'g'], // the sheet has Pat's
    ];
    const key15: Record<number, RGB> = { 2: GREEN, 3: LAV, 4: PEACH };
    const bg15 = (g: Cell[][], st: string[]) => g.map((r, i) => r.map((_, c) => (c === 8 && key15[i] ? key15[i] : c === 2 ? colorOf[st[i]] : WHITE)));
    let t: Tab = { grid: rows15.map(r => r[0]), merges: [span(2, 3)], bg: bg15(rows15.map(r => r[0]), rows15.map(r => r[1])) };
    let m: SheetModel = {
      sections: ['Piccolo', 'Flute', 'Clarinet', 'Bass Clarinet', 'Harp', 'Percussion'].map(name => ({ name })),
      players: [
        P('hubMia', 'Piccolo', 'Doe, Mia', { seat: 1, email: 'mia@example.org', saidYes: true, fee: 250 }),
        P('hubMia#2', 'Flute', 'Doe, Mia', { seat: 3, email: 'mia@example.org', saidYes: true, fee: 50 }),
        P('hubAnn', 'Flute', 'Roe, Ann', { seat: 1, email: 'ann@example.org', saidYes: true, fee: 250 }),
        P('hubBea', 'Flute', 'Poe, Bea', { seat: 2, email: 'bea@example.org', saidYes: true, fee: 250 }),
        P('hubRay', 'Clarinet', 'Ito, Ray', { seat: 1, email: 'ray@example.org', saidYes: true, fee: 250 }),
        P('hubHal', 'Harp', 'Moe, Hal', { seat: 1, email: 'hal@example.org', saidYes: true, fee: 300, cartage: 75 }),
        P('hubPat', 'Percussion', 'Loe, Pat', { seat: 1, email: 'pat@example.org', saidYes: true, fee: 250 }),
      ],
      roster: [{ id: 'hubZed', name: 'Ito, Rayna' }],
    };
    let b: SheetBase | undefined;
    const go = (label: string, mm = m) => {
      const e = planSheetSync(t.grid, mm, { base: b, newId, today: TODAY, layout: layout(t) });
      t = land(t, e); m = hubTakes(mm, e.hub); b = e.base;
      const again = planSheetSync(t.grid, m, { base: b, newId, today: TODAY, layout: layout(t) });
      assert(quiet(again), `doubling ${label}: a second pass is not empty: ${JSON.stringify({ cells: again.cells, ins: again.inserts, hub: again.hub, paints: again.paints })}`);
      return e;
    };
    const at = (who: string, sec: string) => {
      let s = '';
      return t.grid.findIndex((r, i) => { if (i > 0 && r[0]) s = String(r[0]); return r[2] === who && s === sec; });
    };
    const ID = 6, PAY = 4, CART = 5;

    let e = go('first link');
    assert(e.newIdCol === ID && e.rangeCols === ID + 1, `Hub ID past Cartage: ${e.newIdCol} ${e.rangeCols}`);
    const ray2 = e.hub.find(c => c.kind === 'new');
    assert(ray2?.kind === 'new' && ray2.id === 'hubRay#2' && !ray2.join && ray2.vals.section === 'Bass Clarinet' && ray2.vals.fee === '40',
      `Ray typed into Bass Clarinet is his second seat, at his doubling fee: ${JSON.stringify(ray2)}`);
    assert(e.hub.filter(c => c.kind === 'new').length === 1, 'and never a second Ray');
    assert(t.grid[at('Ray Ito', 'Bass Clarinet')][3] === 'ray@example.org' && t.grid[at('Ray Ito', 'Bass Clarinet')][ID] === 'hubRay#2', 'his second row gets his email and its own Hub ID');
    const mia2 = at('Mia Doe', 'Flute');
    assert(mia2 === at('Bea Poe', 'Flute') + 1 && t.grid[mia2][ID] === 'hubMia#2' && t.grid[mia2][PAY] === 50 && t.grid[mia2][1] === 3 && t.bg[mia2][2] === GREEN,
      `the Hub's second seat for Mia is a Flute row: seat 3, Pay = the doubling fee, green: ${JSON.stringify(t.grid[mia2])}`);
    assert(t.merges.some(x => x.startRowIndex === 2 && x.endRowIndex === mia2 + 1), 'and the Flute merge grows over it');
    assert(t.grid[at('Hal Moe', 'Harp')][CART] === 75, 'the Hub fills a blank Cartage cell');
    assert(e.hub.some(c => c.kind === 'set' && c.id === 'hubPat' && c.field === 'cartage' && c.value === '40'), 'the sheet fills a cartage the Hub lacks');
    assert(m.players.filter(p => p.id.split('#')[0] === 'hubMia').length === 2, 'Mia: one person, two seats');

    // The sheet changes the doubling fee on Mia's Flute row: only her doubling fee moves.
    t.grid[at('Mia Doe', 'Flute')][PAY] = 60;
    e = go('doubling fee');
    assert(e.hub.length === 1 && e.hub[0].kind === 'set' && e.hub[0].id === 'hubMia#2' && e.hub[0].field === 'fee' && e.hub[0].value === '60', `doubling fee from the sheet: ${JSON.stringify(e.hub)}`);
    // The sheet changes her email on her FIRST row: it reaches the Hub, and her Flute row in the same pass.
    t.grid[at('Mia Doe', 'Piccolo')][3] = 'mia.doe@example.org';
    e = go('first-row email');
    assert(e.hub.length === 1 && e.hub[0].kind === 'set' && e.hub[0].id === 'hubMia' && e.hub[0].field === 'email', 'the email is the person\'s');
    assert(t.grid[at('Mia Doe', 'Flute')][3] === 'mia.doe@example.org', 'and her other row follows at once');
    // Her name typed differently on the Flute row, and cartage there: put back, nothing reaches the Hub.
    t.grid[at('Mia Doe', 'Flute')][2] = 'Mia Doe-Smith';
    t.grid[at('Mia Doe-Smith', 'Flute')][CART] = 20;
    e = go('extra row is not the person');
    assert(!e.hub.length && e.counts.refused === 2 && at('Mia Doe', 'Flute') > 0 && t.grid[at('Mia Doe', 'Flute')][CART] === '', `put back: ${JSON.stringify(e.hub)} ${e.counts.refused}`);
    assert(e.problems.some(p => /first row/.test(p.why)), 'and says where it belongs');
    // Cartage: the sheet changes Hal's, the Hub changes Pat's; a locked contract refuses a typed one.
    t.grid[at('Hal Moe', 'Harp')][CART] = 80;
    e = go('cartage both ways', { ...m, players: m.players.map(p => p.id === 'hubPat' ? { ...p, cartage: 45 } : p) });
    assert(e.hub.length === 1 && e.hub[0].kind === 'set' && e.hub[0].id === 'hubHal' && e.hub[0].value === '80' && t.grid[at('Pat Loe', 'Percussion')][CART] === 45, 'cartage, both ways');
    t.grid[at('Hal Moe', 'Harp')][CART] = 99;
    e = go('cartage locked', { ...m, players: m.players.map(p => p.id === 'hubHal' ? { ...p, feeLocked: true } : p) });
    assert(!e.hub.length && t.grid[at('Hal Moe', 'Harp')][CART] === 80, 'a signed contract\'s cartage is put back');

    // Declined on her Flute row: only that seat comes off; the row stays, peach.
    const fl = at('Mia Doe', 'Flute');
    t.bg[fl] = t.bg[fl].map((c, i) => (i >= 1 && i < 6 ? PEACH : c));
    e = go('decline the extra seat');
    assert(e.hub.length === 1 && e.hub[0].kind === 'off' && e.hub[0].id === 'hubMia#2' && m.players.some(p => p.id === 'hubMia'), 'one seat off, Mia stays');
    // The Hub gives her the Flute seat again (the same n): the peach row is repainted, not taken off again.
    e = go('hub re-adds the seat', { ...m, players: [...m.players, { ...m.players.find(p => p.id === 'hubMia')!, id: 'hubMia#2', section: 'Flute', seat: 3, fee: 60, cartage: undefined }] });
    assert(!e.hub.length && t.bg[fl][2] === GREEN && at('Mia Doe', 'Flute') === fl, `a Hub re-add repaints the declined row: ${JSON.stringify(e.hub)}`);
    // The Hub puts her on Oboe with that same n: the peach Flute row lets go of the ID and stays; she gets an Oboe row.
    t.bg[fl] = t.bg[fl].map((c, i) => (i >= 1 && i < 6 ? PEACH : c));
    go('decline again');
    e = go('same n, other section', { ...m, sections: [...m.sections, { name: 'Oboe' }], players: [...m.players, { ...m.players.find(p => p.id === 'hubMia')!, id: 'hubMia#2', section: 'Oboe', seat: 1, fee: 60, cartage: undefined }] });
    assert(!e.hub.length && t.grid[fl][ID] === '' && t.bg[fl][2] === PEACH && t.grid[at('Mia Doe', 'Oboe')]?.[ID] === 'hubMia#2', `a reused n in another section: ${JSON.stringify(t.grid)}`);
    // Declined on her FIRST row: she is off the concert, and her Flute row turns peach in the same pass.
    const pc = at('Mia Doe', 'Piccolo');
    t.bg[pc] = t.bg[pc].map((c, i) => (i >= 1 && i < 6 ? PEACH : c));
    e = go('decline the person');
    assert(e.hub.length === 1 && e.hub[0].kind === 'off' && e.hub[0].id === 'hubMia', 'one change: Mia off');
    assert(t.bg[at('Mia Doe', 'Oboe')][2] === PEACH && !m.players.some(p => p.id.startsWith('hubMia')), 'every seat of hers goes');
    assert(e.deletes.length === 0, 'and no row is deleted');
    // Sam, given two seats in the Hub and not on the tab yet, is on the "said no" list: Sam comes off, once, and gets no rows.
    t.grid.push(r15(['', '', '', 'Sam Fox']));
    t.bg.push(Array.from({ length: 9 }, (_, c) => (c === 2 ? PEACH : WHITE)));
    const sam = P('hubSam', 'Clarinet', 'Fox, Sam', { seat: 2, email: 'sam@example.org', fee: 250 });
    e = go('said-no list, two seats', { ...m, players: [...m.players, sam, { ...sam, id: 'hubSam#2', section: 'Bass Clarinet', seat: 2, fee: 30 }] });
    assert(e.hub.length === 1 && e.hub[0].kind === 'off' && e.hub[0].id === 'hubSam', `the person comes off once: ${JSON.stringify(e.hub)}`);
    assert(!e.inserts.length && !t.grid.some(r => r[2] === 'Sam Fox'), 'and gets no rows');

    // A Cartage column the personnel manager put AFTER the Hub ID: a new row still gets its cartage.
    const g: Cell[][] = [
      ['Instrument', 'Seat', 'Name', 'Email', 'Pay', 'Hub ID', 'Cartage', '', ''],
      r15(['Harp', 1, 'Hal Moe', 'hal@example.org', 300, 'hubHal'], 'Confirmed'),
      r15(['', 2, 'Ivo Lee', 'ivo@example.org', 300, 'hubIvo'], 'Pending'),
      r15([], 'Declined'),
    ];
    const keyRow: Record<number, RGB> = { 1: GREEN, 2: LAV, 3: PEACH };
    const tt: Tab = { grid: g, merges: [span(1, 2)], bg: g.map((r, i) => r.map((_, c) => (c === 8 && keyRow[i] ? keyRow[i] : c === 2 && i && i < 3 ? GREEN : WHITE))) };
    const harp = (id: string, name: string, seat: number, cartage: number) => P(id, 'Harp', name, { seat, saidYes: true, fee: 300, cartage, email: `${name.split(', ')[1].toLowerCase()}@example.org` });
    const mh: SheetModel = { sections: [{ name: 'Harp' }], players: [harp('hubHal', 'Moe, Hal', 1, 75), harp('hubIvo', 'Lee, Ivo', 2, 0), harp('hubPia', 'Ng, Pia', 3, 30)] };
    const eh = planSheetSync(tt.grid, mh, { newId, today: TODAY, layout: layout(tt) });
    const lh = land(tt, eh);
    const pia = lh.grid.findIndex(r => r[2] === 'Pia Ng');
    assert(eh.rangeCols === 7 && lh.grid[1][6] === 75 && lh.grid[pia]?.[5] === 'hubPia' && lh.grid[pia]?.[6] === 30, `Cartage past the Hub ID: ${JSON.stringify(lh.grid)}`);
  }

  // 15b. The same on a block layout: deleting a player's first row takes every
  //      seat of theirs off; deleting only the extra row takes only that seat.
  {
    const g: Cell[][] = [
      ['', 'Seat', 'Name', 'Email', 'Pay'],
      ['Piccolo', '', '', '', ''], ['', 1, 'Mia Doe', 'mia@example.org', 250],
      ['Flute', '', '', '', ''], ['', 1, 'Ann Roe', 'ann@example.org', 250], ['', 2, 'Mia Doe', 'mia@example.org', 50],
      ['Oboe', '', '', '', ''], ['', 1, 'Oli Fry', 'oli@example.org', 250], ['', 2, 'Oli Fry', 'oli@example.org', 30],
    ];
    const mm: SheetModel = {
      sections: [{ name: 'Piccolo' }, { name: 'Flute' }, { name: 'Oboe' }, { name: 'English Horn' }],
      players: [
        P('hubMia', 'Piccolo', 'Doe, Mia', { seat: 1, email: 'mia@example.org', fee: 250 }),
        P('hubMia#2', 'Flute', 'Doe, Mia', { seat: 2, email: 'mia@example.org', fee: 50 }),
        P('hubAnn', 'Flute', 'Roe, Ann', { seat: 1, email: 'ann@example.org', fee: 250 }),
        P('hubOli', 'Oboe', 'Fry, Oli', { seat: 1, email: 'oli@example.org', fee: 250 }),
      ],
    };
    let s = pass(g, mm);
    assert(s.e.hub.length === 0 && s.e.counts.unknown === 1, `Oli twice in one section is neither a second seat nor a second Oli: ${JSON.stringify(s.e.hub)}`);
    settles(s, 'blocks first link');
    const del = (grid: Cell[][], who: string, sec: string) => { let at = ''; return grid.filter(r => { if (r[0]) at = String(r[0]); return !(r[2] === who && at === sec); }); };
    s = pass(del(s.grid, 'Mia Doe', 'Flute'), s.model, s.base);
    assert(s.e.hub.length === 1 && s.e.hub[0].kind === 'off' && s.e.hub[0].id === 'hubMia#2' && s.model.players.some(p => p.id === 'hubMia'), 'the extra row deleted: that seat only');
    settles(s, 'blocks extra row deleted');
    s = pass(s.grid, { ...s.model, players: [...s.model.players, { ...s.model.players.find(p => p.id === 'hubMia')!, id: 'hubMia#3', section: 'Flute', seat: 2, fee: 50 }] }, s.base);
    assert(s.grid.filter(r => r[2] === 'Mia Doe').length === 2, 'the Hub gives her a Flute seat again: a second row');
    s = pass(del(s.grid, 'Mia Doe', 'Piccolo'), s.model, s.base);
    assert(s.e.hub.length === 1 && s.e.hub[0].kind === 'off' && s.e.hub[0].id === 'hubMia', `her first row deleted: one change: ${JSON.stringify(s.e.hub)}`);
    assert(!s.grid.some(r => r[2] === 'Mia Doe') && !s.model.players.some(p => p.id.startsWith('hubMia')), 'and her Flute row goes in the same pass');
    settles(s, 'blocks first row deleted');
    // Someone new, typed into two sections at once: one new player and their second seat.
    const g2 = s.grid.map(r => [...r]);
    g2.splice(g2.findIndex(r => r[0] === 'Flute') + 1, 0, ['', 3, 'Zoe Kim', 'zoe@example.org', 30]);
    g2.splice(g2.findIndex(r => r[0] === 'Oboe') + 1, 0, ['', 3, 'Zoe Kim', 'zoe@example.org', 250]);
    s = pass(g2, s.model, s.base);
    const zoe = s.e.hub.filter(c => c.kind === 'new');
    assert(zoe.length === 2 && zoe[0].kind === 'new' && zoe[1].kind === 'new' && zoe[1].id === `${zoe[0].id}#2` && zoe[1].vals.fee === '250',
      `one new Zoe, and her Oboe row is her second seat: ${JSON.stringify(zoe)}`);
    settles(s, 'blocks typed twice');
  }

  // Merged sections with no color key are refused, not guessed.
  let refused = false;
  try { planSheetSync(rows.map(r => r[0]), aiso, { layout: { merges: [span(1, 3)] } }); } catch { refused = true; }
  assert(refused, 'merged sections need a color key');
}

// 15. An email from the sheet waits for staff (#sheet-email, Grant 2026-12-11).
//     sheetPush.ts writes it as `emailFromSheet` through sheetEmailPatch(); the
//     Hub's view of the player is sheetEmail(), so the sheet keeps what was
//     typed and nothing loops. Nothing that sends reads it.
{
  const DEL = Symbol('delete');
  const put = (c: EmailFields | undefined, patch: Record<string, unknown>): EmailFields => {
    const n: Record<string, unknown> = { ...c };
    for (const [k, v] of Object.entries(patch)) { if (v === DEL) delete n[k]; else n[k] = v; }
    return n as EmailFields;
  };
  // The writes, one by one.
  const had: EmailFields = { email: 'ada@example.org' };
  const typo = put(had, sheetEmailPatch(had, 'ada@exmaple.org', 5, DEL));
  assert(typo.email === 'ada@example.org' && typo.emailFromSheet === 'ada@exmaple.org' && typo.emailFromSheetAt === 5, 'a changed Email waits; the address the Hub sends to stays');
  assert(emailToConfirm(typo) === 'ada@exmaple.org' && sheetEmail(typo) === 'ada@exmaple.org', 'it is to confirm, and it is what the sheet shows');
  assert(emailToConfirm(had) === '' && sheetEmail(had) === 'ada@example.org', 'an address already in the Hub is not flagged');
  const back = put(typo, sheetEmailPatch(typo, ' ADA@example.org ', 6, DEL));
  assert(back.email === 'ada@example.org' && !('emailFromSheet' in back) && !('emailFromSheetAt' in back), "the Hub's own address typed back settles it");
  const cleared = put(typo, sheetEmailPatch(typo, '', 6, DEL));
  assert(cleared.email === 'ada@example.org' && !('emailFromSheet' in cleared), 'a cleared cell withdraws what was waiting, and keeps the address');
  assert(!('email' in put(had, sheetEmailPatch(had, '', 6, DEL))), 'a cleared cell with nothing waiting clears the address, as before');
  const first = put(undefined, sheetEmailPatch(undefined, 'new@example.org', 7, DEL));
  assert(!('email' in first) && first.emailFromSheet === 'new@example.org', "a new row's first email waits too");
  for (const v of ['a@b.co', 'ada@example.org', 'ada@exmaple.org', '', 'Name Only']) {
    for (const c of [undefined, had, typo]) {
      const w = sheetEmailPatch(c, v, 1, DEL);
      assert(!('email' in w) || w.email === DEL, `the sheet never sets the address the Hub sends to (${JSON.stringify(v)})`);
    }
  }
  const usedIt = put(typo, staffContactPatch(typo, { email: 'ada@exmaple.org' }, DEL));
  assert(usedIt.email === 'ada@exmaple.org' && emailToConfirm(usedIt) === '' && !('emailFromSheetAt' in usedIt), 'Use it: the address moves into email');
  const keptIt = put(typo, staffContactPatch(typo, { emailFromSheet: 'anything@else.org' }, DEL));
  assert(keptIt.email === 'ada@example.org' && !('emailFromSheet' in keptIt), 'Keep: staff can only remove it, whatever they send');
  assert(put(typo, staffContactPatch(typo, { phone: '555', email: 'ada@example.org' }, DEL)).emailFromSheet === 'ada@exmaple.org', 'saving another field leaves it waiting');
  assert(!('emailFromSheet' in put(typo, staffContactPatch(typo, { email: 'third@example.org' }, DEL))), 'typing an email in the Hub settles it');

  // The sync, end to end: the Hub side holds contacts the way Firestore does.
  const contacts = new Map<string, EmailFields>([['hubAda', had], ['hubBo', {}]]);
  const people = [{ id: 'hubAda', name: 'Whitlock, Ada', seat: 1 }, { id: 'hubBo', name: 'Lindgren, Bo', seat: 2 }];
  const hubModel = (): SheetModel => ({
    sections: [{ name: 'Violin I' }],
    players: people.map(x => P(x.id, 'Violin I', x.name, { seat: x.seat, email: sheetEmail(contacts.get(x.id)), emailWaiting: !!emailToConfirm(contacts.get(x.id)) })),
    roster: [],
  });
  const takes = (e: SheetEdits) => e.hub.forEach(ch => {
    const v = ch.kind === 'set' && ch.field === 'email' ? ch.value : ch.kind === 'new' ? ch.vals.email : null;
    if (ch.kind === 'new') people.push({ id: ch.id, name: ch.vals.name, seat: Number(ch.vals.seat) || 0 });
    if (v != null && (ch.kind !== 'new' || v)) contacts.set(ch.id, put(contacts.get(ch.id), sheetEmailPatch(contacts.get(ch.id), v, 9, DEL)));
  });
  const run = (grid: Cell[][], base?: SheetBase) => { const e = planSheetSync(grid, hubModel(), { base, newId, today: TODAY }); takes(e); return { e, grid: applyEdits(grid, e), base: e.base }; };
  const waits = (e: SheetEdits) => e.problems.filter(x => x.why === EMAIL_WAITS).map(x => x.row);
  let r = run([H, ['Violin 1', '', '', '', '', '', '', '', '', '', ''],
    row(1, 'Ada Whitlock', 'ada@example.org', 250, 'Violin 1', ''), row(2, 'Bo Lindgren', '', 250, 'Violin 1', '')]);
  assert(r.e.hub.length === 0, `first link: nothing to take ${JSON.stringify(r.e.hub)}`);
  const adaRow = r.grid.findIndex(x => x[11] === 'hubAda');
  // The sheet types a typo over Ada's address: it waits, the sheet keeps it, the row is listed.
  let g15 = r.grid.map(x => [...x]); g15[adaRow][3] = 'ada@exmaple.org';
  r = run(g15, r.base);
  assert(contacts.get('hubAda')!.email === 'ada@example.org' && emailToConfirm(contacts.get('hubAda')) === 'ada@exmaple.org', 'the typo waits');
  let again = run(r.grid, r.base);
  assert(quiet(again.e) && again.grid[adaRow][3] === 'ada@exmaple.org', `while it waits, both sides agree: ${JSON.stringify(again.e.cells)}`);
  assert(waits(again.e).join() === String(adaRow + 1), `the waiting row is listed for the Hub tab: ${JSON.stringify(again.e.problems)}`);
  // Keep the old one: the Hub's address goes back on the sheet, then all is quiet.
  contacts.set('hubAda', put(contacts.get('hubAda'), staffContactPatch(contacts.get('hubAda'), { emailFromSheet: '' }, DEL)));
  r = run(again.grid, again.base);
  assert(r.e.hub.length === 0 && r.grid[adaRow][3] === 'ada@example.org', `Keep puts the Hub's address back on the sheet: ${JSON.stringify(r.e.cells)}`);
  again = run(r.grid, r.base);
  assert(quiet(again.e) && waits(again.e).length === 0, 'and then it settles, with nothing listed');
  // Typed again, then Use it: nothing changes on either side.
  g15 = again.grid.map(x => [...x]); g15[adaRow][3] = 'ada.w@example.org';
  r = run(g15, again.base);
  contacts.set('hubAda', put(contacts.get('hubAda'), staffContactPatch(contacts.get('hubAda'), { email: 'ada.w@example.org' }, DEL)));
  again = run(r.grid, r.base);
  assert(quiet(again.e) && waits(again.e).length === 0 && contacts.get('hubAda')!.email === 'ada.w@example.org', 'Use it: both sides already agree');
  // A first email typed for someone the Hub had none for, and a new row typed in: both wait.
  g15 = again.grid.map(x => [...x]);
  g15[rowId(g15, 'hubBo')][3] = 'bo@example.org';
  g15.push(row(3, 'Cy Moreau', 'cy@example.org', 250, 'Violin 1', ''));
  r = run(g15, again.base);
  const cy = r.e.hub.find(ch => ch.kind === 'new');
  assert(cy?.kind === 'new' && !cy.join && cy.vals.name === 'Cy Moreau', 'the typed-in row is a new player');
  assert(!contacts.get('hubBo')!.email && !contacts.get(cy.id)!.email && emailToConfirm(contacts.get(cy.id)) === 'cy@example.org', 'their emails wait; neither has an address the Hub sends to');
  again = run(r.grid, r.base);
  assert(quiet(again.e) && waits(again.e).length === 2, `both rows listed, and quiet: ${JSON.stringify(again.e.problems)}`);
  // A row typed with the name of someone on the roster joins by NAME, whatever its email says.
  const joined = planSheetSync([...again.grid, row(4, 'Ilse Novak', 'ilse@exmaple.org', 250, 'Violin 1', '')],
    { ...hubModel(), roster: [{ id: 'hubIlse', name: 'Novak, Ilse' }] }, { base: again.base, newId, today: TODAY });
  assert(joined.hub.some(ch => ch.kind === 'new' && ch.join && ch.id === 'hubIlse' && ch.vals.email === 'ilse@exmaple.org'), 'the join still matches by name');

  // Nothing that sends reads it: invitations, broadcasts and office nudges read `email` only.
  const root = new URL('../../', import.meta.url);
  for (const f of ['functions/src/memberMessages.ts', 'functions/src/memberMail.ts', 'functions/src/passwordSetup.ts', 'src/director/hooks/useMemberEntries.ts']) {
    assert(!/emailFromSheet|sheetEmail\b/.test(readFileSync(new URL(f, root), 'utf8')), `${f} must never read an address waiting from the sheet`);
  }
}


// 16. Mistakes a person makes in the sheet, and what the Hub does about each.
{
  // Amounts: both ways of writing twelve hundred; one that reads two ways is refused, never guessed.
  const reads: [string, string | null][] = [['1,200.00', '1200'], ['1.200,00', '1200'], ['$1,200', '1200'], ['1200', '1200'], ['12.50', '12.5'], ['1.200.000', '1200000'],
    ['', ''], ['1,5', null], ['1.200', null], ['1200,00', null], ['1,200,50', null], ['12a', null], ['-5', null]];
  for (const [v, want] of reads) assert(moneyText(v) === want, `money ${JSON.stringify(v)} → ${moneyText(v)}, wanted ${want}`);
  let g16 = t.grid.map(r => [...r]);
  g16[ada][6] = '1.200,00';
  let r16 = pass(g16, t.model, t.base);
  assert(r16.e.hub.some(c => c.kind === 'set' && c.id === 'hubAda' && c.field === 'fee' && c.value === '1200'), `"1.200,00" is $1,200: ${JSON.stringify(r16.e.hub)}`);
  settles(r16, 'fee 1.200,00');
  g16 = t.grid.map(r => [...r]); g16[ada][6] = '1,5';
  r16 = pass(g16, t.model, t.base);
  assert(!r16.e.hub.length && r16.e.counts.refused === 1 && r16.grid[ada][6] === 275 && /Payment takes an amount/.test(r16.e.problems[0]?.why ?? ''), '"1,5" is refused and put back');
  // A blank Payment is put back, never a $0 fee.
  g16 = t.grid.map(r => [...r]); g16[ada][6] = '';
  r16 = pass(g16, t.model, t.base);
  assert(!r16.e.hub.length && r16.e.counts.refused === 1 && r16.grid[ada][6] === 275 && /Payment cannot be blank/.test(r16.e.problems[0]?.why ?? ''), `a cleared Payment is put back: ${JSON.stringify(r16.e.hub)}`);
  settles(r16, 'blank fee');
  // A whole Payment column cleared: every cell back, nobody's fee changes.
  g16 = t.grid.map((r, i) => (i > 0 && String(r[11] ?? '').startsWith('hub') ? Object.assign([...r], { 6: '' }) : [...r]));
  r16 = pass(g16, t.model, t.base);
  assert(!r16.e.hub.some(c => c.kind === 'set' && c.field === 'fee'), 'a cleared Payment column changes no fee');

  // Text in the Hub ID cell the Hub never agreed on: the row is read by its name, and nobody comes off.
  g16 = t.grid.map(r => [...r]);
  const bramRow = rowId(g16, 'hubBram');
  g16[bramRow][11] = 'hubBramm';
  r16 = pass(g16, t.model, t.base);
  assert(!r16.e.hub.some(c => c.kind === 'off') && !r16.e.deletes.length && r16.grid[bramRow][11] === 'hubBram'
    && r16.e.problems.some(p => p.row === bramRow + 1 && p.why === UNKNOWN_ID), `an unknown Hub ID is a listed row, never "taken off": ${JSON.stringify({ hub: r16.e.hub, p: r16.e.problems })}`);
  settles(r16, 'unknown Hub ID');

  // A name typed with an accent the roster lacks still finds the person.
  const fl16 = (gr: Cell[][]) => gr.findIndex(r => r[0] === 'Flute');
  g16 = t.grid.map(r => [...r]);
  g16.splice(fl16(g16) + 1, 0, row(3, 'Ilse Nóvak', 'ilse@example.org', 200, ''));
  r16 = pass(g16, t.model, t.base);
  assert(r16.e.hub.some(c => c.kind === 'new' && c.join && c.id === 'hubRosterOnly'), 'Nóvak finds Novak');
  // Two people in the Hub with that name: the row is listed and left alone, never a new person.
  const twice: SheetModel = { ...t.model, roster: [{ id: 'hubIlse1', name: 'Novak, Ilse' }, { id: 'hubIlse2', name: 'Ilse Novak' }] };
  r16 = pass(g16, twice, t.base);
  assert(!r16.e.hub.some(c => c.kind === 'new') && r16.e.counts.unknown === 1 && r16.e.problems.some(p => p.why === SAME_NAME), `a name on the roster twice: ${JSON.stringify(r16.e.hub)}`);
  // Nobody by that name: a new player, and the row says so.
  g16 = t.grid.map(r => [...r]);
  g16.splice(fl16(g16) + 1, 0, row(3, 'Juno Park', 'juno@example.org', 200, ''));
  r16 = pass(g16, t.model, t.base);
  const juno = r16.e.hub.find(c => c.kind === 'new');
  assert(juno?.kind === 'new' && !juno.join && r16.e.problems.some(p => p.why === NEW_PLAYER && r16.grid[p.row - 1][11] === juno.id), 'a new player is listed on their row');
  // An email with no name: listed, left alone.
  g16 = t.grid.map(r => [...r]);
  g16.splice(fl16(g16) + 1, 0, row(3, '', 'who@example.org', 200, ''));
  r16 = pass(g16, t.model, t.base);
  assert(!r16.e.hub.length && r16.e.counts.unknown === 1 && r16.e.problems.some(p => /email but no name/.test(p.why)), 'an email with no name is listed');

  // A roster player typed into another section's block joins in their OWN
  // section and chair: the row moves there, says why, and the roster is untouched.
  const standing: SheetModel = { ...t.model, roster: [{ id: 'hubIlse', name: 'Novak, Ilse', section: 'Violin I', seat: 4 }] };
  g16 = t.grid.map(r => [...r]);
  g16.splice(fl16(g16) + 1, 0, row(3, 'Ilse Novak', 'ilse@example.org', 200, 'Flute'));
  r16 = pass(g16, standing, t.base);
  const ilse = r16.e.hub.find(c => c.kind === 'new');
  const ilseRow = rowId(r16.grid, 'hubIlse');
  assert(ilse?.kind === 'new' && ilse.join && ilse.vals.section === 'Violin I' && ilse.vals.seat === '4', `the join keeps the roster's section and chair: ${JSON.stringify(ilse)}`);
  assert(ilseRow > 0 && ilseRow < fl16(r16.grid) && r16.grid[ilseRow][1] === 4 && r16.grid[ilseRow][10] === 'Violin 1'
    && r16.e.problems.some(p => p.row === ilseRow + 1 && /On the roster this player is in Violin I, chair 4/.test(p.why)), `the row moved to Violin 1, and is listed there: ${JSON.stringify(r16.e.problems)}`);
  settles(r16, 'join in the standing section');
  // A flat tab: the Section and Seat cells are written back instead.
  const flatJoin = planSheetSync([...f1.grid, ['Ilse Novak', 'ilse@example.org', 'Flute', 7, '', '', 200, '', '']], { ...f1.model, roster: standing.roster }, { base: f1.base, newId, today: TODAY });
  const fjRow = f1.grid.length;
  assert(flatJoin.hub.some(c => c.kind === 'new' && c.join && c.vals.section === 'Violin I' && c.vals.seat === '4')
    && flatJoin.cells.some(c => c.r === fjRow && c.c === 2 && c.v === 'Violin I') && flatJoin.cells.some(c => c.r === fjRow && c.c === 3 && c.v === 4)
    && flatJoin.problems.some(p => p.row === fjRow + 1 && /so the Hub wrote it here/.test(p.why)), `flat: the roster's section and chair are written back: ${JSON.stringify(flatJoin.cells)}`);

  // A typed row with no Payment is never a $0 Draft: it waits, listed, until a fee is typed.
  g16 = t.grid.map(r => [...r]);
  g16.splice(fl16(g16) + 1, 0, row(3, 'Juno Park', 'juno@example.org', '', ''));
  r16 = pass(g16, t.model, t.base);
  assert(!r16.e.hub.length && r16.e.problems.some(p => p.why === NO_FEE && r16.grid[p.row - 1][2] === 'Juno Park') && !r16.e.problems.some(p => p.why === NEW_PLAYER),
    `a new row with a blank Payment adds nobody: ${JSON.stringify(r16.e.hub)}`);
  settles(r16, 'new row, no fee');
  // Their second seat, typed into another section with a fee, waits with them.
  const g2 = t.grid.map(r => [...r]);
  g2.splice(fl16(g2), 0, row(9, 'Juno Park', 'juno@example.org', '', 'Violin 1'));
  g2.splice(fl16(g2) + 1, 0, row(3, 'Juno Park', '', 20, 'Flute'));
  const seat2 = pass(g2, t.model, t.base);
  assert(!seat2.e.hub.length && seat2.e.problems.some(p => /other row is not added yet/.test(p.why)), `a held player's second seat is held too: ${JSON.stringify(seat2.e.hub)}`);
  const junoRow = r16.grid.findIndex(r => r[2] === 'Juno Park');
  g16 = r16.grid.map(r => [...r]); g16[junoRow][6] = 0;
  r16 = pass(g16, r16.model, r16.base);
  assert(r16.e.hub.some(c => c.kind === 'new' && !c.join && c.vals.fee === '0'), 'a typed 0 is a fee of nothing, on purpose: the player is added');
  // The same for a roster player joining, and for a Payment the Hub cannot read.
  g16 = t.grid.map(r => [...r]);
  g16.splice(fl16(g16) + 1, 0, row(3, 'Ilse Novak', 'ilse@example.org', 'twelve', ''));
  r16 = pass(g16, t.model, t.base);
  assert(!r16.e.hub.some(c => c.kind === 'new') && r16.e.problems.some(p => p.why === NO_FEE), 'a join with no usable Payment waits too');

  // Roster players typed into the wrong block count toward the sort brake:
  // past MAX_SHEET_MOVES nobody joins and no row moves; up to it, they join and move.
  const many = (k: number): SheetModel => ({ ...t.model, roster: Array.from({ length: k }, (_, i) => ({ id: `hubV${i}`, name: `Viol${i}, Vera`, section: 'Violin I', seat: 5 + i })) });
  const typedInto = (k: number) => {
    const gg = t.grid.map(r => [...r]);
    for (let i = 0; i < k; i++) gg.splice(fl16(gg) + 1, 0, row(3 + i, `Vera Viol${i}`, '', 200, 'Flute'));
    return gg;
  };
  r16 = pass(typedInto(MAX_SHEET_MOVES + 1), many(MAX_SHEET_MOVES + 1), t.base);
  assert(!r16.e.hub.some(c => c.kind === 'new') && !r16.e.deletes.length && !r16.e.inserts.length
    && r16.e.problems.filter(p => p.why.endsWith(SORTED_WHY)).length === MAX_SHEET_MOVES + 1, `a sort's worth of joins moves nobody: ${JSON.stringify(r16.e.hub)}`);
  settles(r16, 'sorted joins');
  r16 = pass(typedInto(MAX_SHEET_MOVES), many(MAX_SHEET_MOVES), t.base);
  assert(r16.e.hub.filter(c => c.kind === 'new' && c.join && c.vals.section === 'Violin I').length === MAX_SHEET_MOVES
    && Array.from({ length: MAX_SHEET_MOVES }, (_, i) => rowId(r16.grid, `hubV${i}`)).every(x => x > 0 && x < fl16(r16.grid)), `${MAX_SHEET_MOVES} joins move to their section`);
  settles(r16, 'joins that move');

  // A heading a few characters off one the Hub reads is listed, never silently dropped.
  assert(nearHeading('Paid?', fieldOf) === 'Paid' && nearHeading('Fee ($)', fieldOf) === 'Fee' && nearHeading('Seats', fieldOf) === 'Seat'
    && nearHeading('Paid', fieldOf) === null && nearHeading('Her notes', fieldOf) === null, 'near headings');
  const renamed = [H.map(x => (x === 'Paid' ? 'Paid?' : x)), ...t.grid.slice(1)];
  const rn = planSheetSync(renamed, t.model, { base: t.base, newId, today: TODAY });
  assert(rn.problems.some(p => p.row === 1 && p.why === 'Column I\'s heading is not one the Hub reads, so the Hub leaves that column alone. To sync it, rename the heading Paid.'), `a renamed Paid column is listed: ${JSON.stringify(rn.problems)}`);

  // Exactly MAX_SHEET_OFFS rows deleted at once go through; one more and every one comes back (8, above).
  const gone5 = withMany.grid.filter(r => !/^hubExtra/.test(String(r[11])));
  const r16b = pass(gone5, withMany.model, withMany.base);
  assert(r16b.e.hub.filter(c => c.kind === 'off').length === MAX_SHEET_OFFS && !r16b.e.counts.restored, `exactly ${MAX_SHEET_OFFS} deletions are taken`);

  // The words on the status line.
  const note = statusNote(r8b.e, 1, ['Ada Whitlock']);
  assert(/voided the signed contract of Ada Whitlock\./.test(note) && /To take that many players off, do it in the Hub\./.test(note) && !/a few at a time/.test(note), `status line: ${note}`);
  assert(/Ada Whitlock and Bram Okafor\./.test(statusNote(r8b.e, 0, ['Ada Whitlock', 'Bram Okafor'])), 'two names');
  // The name comes from the contract, else the roster (a contract may carry none).
  assert(readFileSync(new URL('./sheetPush.ts', import.meta.url), 'utf8').includes("voided.push(displayName(c.personnelName || ctx.names.get(ch.id) || '') || 'a player');"), 'a voided contract is named from the roster when it carries no name');
  assert(/so the Hub put them back and changed nothing\. To change that many at once, do it in the Hub\./.test(tableNote({ cells: [], deletes: [], inserts: [], hub: [], base: { rows: {} }, problems: [],
    counts: { matched: 0, added: 0, removed: 0, unknown: 0, fromSheet: 0, refused: 0, clashes: 0, restored: 9, held: 0 } }, 0, { noun: ['event', 'events'], goneWhy: 'x' })), 'flat tab mass delete');
  assert(/not shared with the Hub/.test(sheetsError(403, null, 'hub@x')) && /can read the sheet but may not change it/.test(sheetsError(403, null, 'hub@x', true)), 'a Viewer share has its own words');
  for (const [st, body] of [[503, null], [500, null], [400, null], [403, { error: { details: [{ reason: 'SERVICE_DISABLED' }] } }], [403, { error: { details: [{ reason: 'ACCESS_TOKEN_SCOPE_INSUFFICIENT' }] } }]] as [number, unknown][]) {
    const w = sheetsError(st, body, 'hub@x');
    assert(!/\d{3}|console|https?:|\.com|builder/i.test(w), `plain words for ${st}: ${w}`);
  }
  const now = Date.UTC(2026, 11, 11, 20);
  assert(quietNote(now - 60_000, now) === '' && /never checked in/.test(quietNote(0, now)) && /not checked in since Dec 11/.test(quietNote(now - QUIET_MS - 1, now)), 'a silent sheet script is said');
}

// The flat tabs (Musicians, Schedule) run here too, so CI runs their self-check.
await import('./sheetTable.selfcheck.ts');

console.log('sheetPlan self-check: all pass');
