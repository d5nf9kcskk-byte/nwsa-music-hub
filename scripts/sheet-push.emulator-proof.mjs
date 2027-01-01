#!/usr/bin/env node
/**
 * Hub ⇄ personnel sheet, end to end (#aiso-personnel steps 3 and 4): the real
 * functions/src/sheetPush.ts against the Firestore emulator and a FAKE Google
 * Sheets server that keeps one tab in memory and applies the same batchUpdate
 * requests Google would. Asserts; a wrong answer exits 1. Everyone is invented.
 *
 *   PATH="/opt/homebrew/opt/openjdk/bin:$PATH" VITE_ORG=aiso npx firebase emulators:exec \
 *     --config firebase.emulators.json --only firestore --project demo-sheet-push \
 *     "npx tsx --import ./scripts/vite-defines-shim.mjs scripts/sheet-push.emulator-proof.mjs"
 *
 * (tsx and the shim since the engine also runs the Schedule tab, which imports
 * the app's change receipt from changePlan.ts. The Musicians and Schedule tabs
 * have their own proof: scripts/sheet-tabs.emulator-proof.mjs.)
 */
import http from 'node:http';
import { initializeApp } from '../functions/node_modules/firebase-admin/lib/esm/app/index.js';
import { getFirestore, FieldValue } from '../functions/node_modules/firebase-admin/lib/esm/firestore/index.js';

const PROJECT = process.env.GCLOUD_PROJECT || 'demo-sheet-push';
if (!PROJECT.startsWith('demo-')) { console.error('Refusing: the project id must start with demo-.'); process.exit(2); }

// ── The fake: one spreadsheet, one tab, cells as values. ──
// Two tabs, as in the personnel manager's spreadsheet: the old "Sheet1"
// (never linked) and the live tab the registry points at by gid.
const SHEET = 'fake-spreadsheet-id-000000000', GID = 914302117, OLD_GID = 0;
const old = [['', 'Part/Seat', 'Name', 'Email'], ['Violin 1', '1/1', '', ''], ['', 1, 'Ada Whitlock', 'ada@example.org']];
const oldBefore = JSON.stringify(old);
let title = 'Live roster';
let grid = [
  ['', 'Part/Seat', 'Name', 'Email', 'Phone', 'Confirmed', 'Payment', 'Extra', 'Paid', 'Email 1', 'Category 2'],
  ['Violin 1', '2/2', '', '', '', '', '', '', '', '', ''],
  ['', 1, 'Ada Whitlock', 'ada@example.org', '', 'Y', 250, '', '', '', 'Violin 1'],
  ['', 2, 'Bram Okafor', 'Bram Okafor', '', 'Y', 250, '', '', '', 'Violin 1'],
  ['Flute', '', '', '', '', '', '', '', '', '', ''],
  ['', 1, 'Celia Brandt', 'celia@example.org', '', 'Y', 250, 'piccolo', '', '', 'Flute'],
  ['', 2, 'Someone Else', 'else@example.org', '', 'Y', 250, '', '', '', 'Flute'],
];
let columns = 11, hidden = new Set(), protectedCols = 0, batches = 0, otherTabWrites = 0;
// A third tab on the color layout (sheetPlan.ts): sections are merges in A, a
// row's status is its Name cell's color, and the key in G says which is which.
// It is a copy of another concert's tab (it carries Hub IDs).
const CGID = 7001, CTITLE = 'Copied roster';
const GREEN = { red: 0.71, green: 0.88, blue: 0.8 }, LAV = { red: 0.85, green: 0.82, blue: 0.91 }, PEACH = { red: 0.99, green: 0.8, blue: 0.65 };
const cgrid = [
  ['Instrument', 'Seat', 'Name', 'Email', 'Pay', 'Hub ID', 'Key'],
  ['Violin I', 1, 'Zoe Quinn', 'zoe@example.org', 200, 'pZoe', 'Confirmed'],
  ['', 2, 'Ian Yates', 'ian@example.org', 200, 'pIan', 'Pending'],   // Declined last concert, and in Violin I then
  ['', '', '', '', '', '', 'Declined'],
  [],
  ['', '', '', 'Kai Lund'],                                            // the said-no list: Kai said no last concert
];
const cbg = [[], [, , GREEN, , , , GREEN], [, , PEACH, , , , LAV], [, , , , , , PEACH], [], [, , PEACH]];
let cmerges = [{ sheetId: CGID, startRowIndex: 1, endRowIndex: 3, startColumnIndex: 0, endColumnIndex: 1 }];
// A person's own tab that happens to be called "Hub": the Hub's status tab must never write over it.
const OWN_HUB_GID = 55;
/** The Hub's status tab, once the Hub has made it. */
let status = null;
const valueOf = v => ('numberValue' in v ? v.numberValue : v.stringValue);
/** Applies one request; true when it touched the live roster tab. */
function apply(req) {
  const target = Number(JSON.stringify(req).match(/"sheetId":(\d+)/)?.[1]);
  if (req.addSheet) { status = { gid: target, title: req.addSheet.properties.title, grid: [], marked: '', locked: false }; return false; }
  if (status && target === status.gid) {
    if (req.createDeveloperMetadata) status.marked = req.createDeveloperMetadata.developerMetadata.metadataKey;
    else if (req.addProtectedRange) status.locked = req.addProtectedRange.protectedRange.warningOnly === false;
    else if (req.updateCells?.range) status.grid = [];
    else if (req.updateCells) status.grid = req.updateCells.rows.map(r => r.values.map(c => valueOf(c.userEnteredValue)));
    else throw new Error(`unexpected status-tab request ${Object.keys(req)}`);
    return false;
  }
  if (target === CGID) return applyColor(req);
  if (target !== GID) { otherTabWrites++; return false; }
  if (req.appendDimension) columns += req.appendDimension.length;
  else if (req.updateCells) {
    const { rowIndex, columnIndex } = req.updateCells.start;
    req.updateCells.rows.forEach((row, i) => row.values.forEach((c, j) => {
      const r = rowIndex + i, col = columnIndex + j;
      if (col >= columns) throw new Error('write past the last column');
      while (grid.length <= r) grid.push([]);
      while (grid[r].length <= col) grid[r].push('');
      grid[r][col] = valueOf(c.userEnteredValue);
    }));
  } else if (req.insertDimension) {
    const { startIndex, endIndex } = req.insertDimension.range;
    grid.splice(startIndex, 0, ...Array.from({ length: endIndex - startIndex }, () => []));
  } else if (req.deleteDimension) grid.splice(req.deleteDimension.range.startIndex, 1);
  else if (req.updateDimensionProperties) hidden.add(req.updateDimensionProperties.range.startIndex);
  else if (req.addProtectedRange) protectedCols++;
  else throw new Error(`unexpected request ${Object.keys(req)}`);
  return true;
}
/** What Google does on the color tab: values, fills, inserted rows (shifting colors and merges), merges. */
function applyColor(req) {
  const span = r => [r.startRowIndex, r.endRowIndex, r.startColumnIndex, r.endColumnIndex];
  if (req.updateCells) {
    const { rowIndex, columnIndex } = req.updateCells.start;
    req.updateCells.rows.forEach((row, i) => row.values.forEach((c, j) => { (cgrid[rowIndex + i] ??= [])[columnIndex + j] = valueOf(c.userEnteredValue); }));
  } else if (req.repeatCell) {
    const [r0, r1, c0, c1] = span(req.repeatCell.range);
    for (let r = r0; r < r1; r++) for (let c = c0; c < c1; c++) (cbg[r] ??= [])[c] = req.repeatCell.cell.userEnteredFormat.backgroundColor;
  } else if (req.insertRange) {
    const [r0, r1] = span(req.insertRange.range), n = r1 - r0;
    cgrid.splice(r0, 0, ...Array.from({ length: n }, () => []));
    cbg.splice(r0, 0, ...Array.from({ length: n }, () => []));
    cmerges = cmerges.map(m => (m.startRowIndex >= r0 ? { ...m, startRowIndex: m.startRowIndex + n, endRowIndex: m.endRowIndex + n } : m));
  } else if (req.unmergeCells) {
    const [r0, r1] = span(req.unmergeCells.range);
    cmerges = cmerges.filter(m => m.endRowIndex <= r0 || m.startRowIndex >= r1);
  } else if (req.mergeCells) cmerges.push({ ...req.mergeCells.range });
  else if (!(req.copyPaste || req.appendDimension || req.updateDimensionProperties || req.addProtectedRange)) throw new Error(`unexpected color-tab request ${Object.keys(req)}`);
  return true;
}
const server = http.createServer((req, res) => {
  let body = '';
  req.on('data', c => { body += c; });
  req.on('end', () => {
    const send = (code, o) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
    const url = decodeURIComponent(req.url);
    if (req.headers.authorization !== 'Bearer test-token') return send(401, {});
    if (url.startsWith('/switched-off')) return send(403, { error: { code: 403, status: 'PERMISSION_DENIED', details: [{ reason: 'SERVICE_DISABLED' }] } });
    if (url.startsWith('/not-shared')) return send(403, { error: { code: 403, status: 'PERMISSION_DENIED' } });
    if (!url.startsWith(`/${SHEET}`)) return send(404, {});
    if (req.method === 'POST' && url.endsWith(':batchUpdate')) { if (JSON.parse(body).requests.map(apply).some(Boolean)) batches++; return send(200, {}); }
    if (url.includes('/values/')) {
      const which = url.split('/values/')[1].split('?')[0].replace(/^'|'$/g, '');
      const g = which === title ? grid : which === 'Sheet1' ? old : which === CTITLE ? cgrid : null;
      if (!g) return send(400, {});
      return send(200, { values: g.map(r => { const t = [...r]; while (t.length && t[t.length - 1] === '') t.pop(); return t; }) });
    }
    if (url.includes(`ranges='${CTITLE}'`)) {
      return send(200, { sheets: [{ merges: cmerges, data: [{ rowData: cgrid.map((_, r) => ({ values: Array.from({ length: 8 }, (__, c) => ({ effectiveFormat: { backgroundColor: cbg[r]?.[c] ?? { red: 1, green: 1, blue: 1 } } })) })) }] }] });
    }
    return send(200, { sheets: [
      { properties: { sheetId: OLD_GID, title: 'Sheet1', gridProperties: { columnCount: 26 } } },
      { properties: { sheetId: CGID, title: CTITLE, gridProperties: { columnCount: 8 } } },
      { properties: { sheetId: GID, title, gridProperties: { columnCount: columns } } },
      { properties: { sheetId: OWN_HUB_GID, title: 'Hub', gridProperties: { columnCount: 26 } } },
      ...(status ? [{ properties: { sheetId: status.gid, title: status.title, gridProperties: { columnCount: 26 } }, developerMetadata: [{ metadataKey: status.marked }] }] : []),
    ] });
  });
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
process.env.SHEETS_API_BASE = `http://127.0.0.1:${server.address().port}`;
process.env.SHEETS_TEST_TOKEN = 'test-token';

const db = getFirestore(initializeApp({ projectId: PROJECT }));
const { pushLink, pushAll, ring, stamp, linkChanged } = await import('../functions/src/sheetPush.ts');
const { doorbell, runKick, HEARD, ringKey } = await import('../functions/src/sheetDoorbell.ts');
const KEY = ringKey(SHEET, GID);
// The doorbell as the workbook rings it, then its background pass as the
// sheetRingPass trigger runs it (no waiting: this proof does not sleep).
const drain = async () => {
  let notes = [];
  for (let i = 0; i < 4; i++) {
    const kick = (await db.doc(`sheetRingQueue/${KEY}`).get()).data();
    const held = Number((await db.doc(`sheetRings/${KEY}`).get()).data()?.leaseUntil ?? 0) > 0;
    if (!kick || !held) break;
    await runKick(db, KEY, kick, async (id, tab) => { notes = await ring(db, id, tab); }, Date.now, async () => {});
  }
  return notes;
};
const bell = async (body = {}) => ({ answer: await doorbell(db, { spreadsheetId: SHEET, sheetId: GID, ...body }), notes: await drain() });
const LINK = 'concertRoster__nyc';
const pushConcert = () => pushLink(db, LINK);

let failed = 0;
const check = (label, ok) => { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}`); };
const rowOf = id => grid.findIndex(r => r[11] === id);
const rowOf2 = id => cgrid.findIndex(r => r[5] === id);

// ── The Hub: one concert, three players called by contracts, one not. ──
await db.doc('events/nyc').set({ type: 'Concert', title: 'Sample concert', date: '2027-01-03', ensembleIds: ['orch'], status: 'Scheduled' });
const person = (id, name, section, seat) => db.doc(`personnel/${id}`).set({ name, section, ...(seat ? { seat } : {}), status: 'Contracted', ensembleIds: ['orch'] });
await person('pAda', 'Whitlock, Ada', 'Violin I', 1);
await person('pBram', 'Okafor, Bram', 'Violin I', 2);
await person('pCelia', 'Brandt, Celia', 'Flute');
await db.doc('personnelContacts/pAda').set({ email: 'ada@example.org' });
await db.doc('personnelContacts/pCelia').set({ email: 'celia@example.org', phone: '555-0101' });
const contract = (id, pid, cents) => db.doc(`contracts/${id}`).set({ personnelId: pid, personnelName: pid, category: 'chair', position: 'Section', eventIds: ['nyc'], baseRateCents: cents, baseRateBasis: 'flat', status: 'Sent', createdAt: 1 });
await contract('kAda', 'pAda', 25000);
await contract('kBram', 'pBram', 25000);
await contract('kCelia', 'pCelia', 30000);
await db.doc('concertPersonnel/nyc').set({ sections: [{ name: 'Violin I', needed: 2 }, { name: 'Flute', needed: 2 }], saidYes: ['pAda', 'pCelia'] });
await db.doc(`sheetLinks/${LINK}`).set({ spreadsheetId: SHEET, sheetId: GID, kind: 'concertRoster', concertId: 'nyc' });
await db.doc('directors/boss@example.org').set({ role: 'director' });
await db.doc('directors/player@example.org').set({ roles: ['member'], personnelId: 'pAda' });

// 1. First link: both sides meet.
let note = await pushConcert();
check(`first pass writes (${note})`, /wrote/.test(note));
check('Hub ID column added, hidden and protected', grid[0][11] === 'Hub ID' && hidden.has(11) && protectedCols === 1 && columns >= 12);
check('rows tied to their players', rowOf('pAda') === 2 && rowOf('pBram') === 3 && rowOf('pCelia') === 5);
check('first meeting: where both hold a fee, the Hub\'s wins', grid[5][6] === 300);
check('Celia\'s phone reaches the sheet; her Extra is left alone', grid[5][4] === '555-0101' && grid[5][7] === 'piccolo');
check('a name typed in Email is kept', grid[3][3] === 'Bram Okafor');
let bram = (await db.doc('personnelContacts/pBram').get()).data();
let cp = (await db.doc('concertPersonnel/nyc').get()).data();
check('the sheet filled the Hub: Bram\'s email as typed, waiting for staff (#sheet-email), and his said-yes',
  !('email' in bram) && bram.emailFromSheet === 'Bram Okafor' && bram.emailFromSheetAt > 0 && cp.saidYes.includes('pBram'));
// A row typed into the sheet is a player on this concert.
const elseId = grid[6][11];
const elsePerson = elseId && (await db.doc(`personnel/${elseId}`).get()).data();
const elseK = (await db.collection('contracts').where('personnelId', '==', elseId).get()).docs.map(d => d.data());
check('the typed-in row became a player: on the roster, a Draft contract for this concert, its fee, and its email waiting for staff',
  elsePerson?.name === 'Else, Someone' && elsePerson.section === 'Flute' && elseK.length === 1 && elseK[0].status === 'Draft'
  && elseK[0].eventIds[0] === 'nyc' && elseK[0].baseRateCents === 25000
  && (await db.doc(`personnelContacts/${elseId}`).get()).data()?.emailFromSheet === 'else@example.org'
  && !('email' in (await db.doc(`personnelContacts/${elseId}`).get()).data()));
check('Flute header counts both players: 2/2', grid[4][1] === '2/2');
let link = (await db.doc(`sheetLinks/${LINK}`).get()).data();
check('status line saved on the registry, with the tab\'s name', link.sync?.ok === true && link.sync.tab === 'Live roster');
const state = (await db.doc(`sheetState/${LINK}`).get()).data();
check('what both sides agreed is kept server-side', Object.keys(state.base.players).length === 4);
const statusRow = label => status?.grid.find(r => r[0] === label);
check('the Hub made its status tab: marked, locked, and beside (never over) the person\'s own "Hub" tab',
  status?.title === 'Hub status' && status.marked === 'aisoHubStatus' && status.locked);
check(`it lists the connected tab, its concert, its last sync and what happened (${statusRow('Live roster')})`,
  status.grid[2].join() === 'Tab,Connected to,Last sync,What happened'
  && statusRow('Live roster')?.[1] === 'Sample concert (Jan 3, 2027)' && /\d:\d\d/.test(statusRow('Live roster')[2]) && /4 players on the tab/.test(statusRow('Live roster')[3]));

// 2. Nothing changed: nothing sent either way.
const before = batches;
note = await pushConcert();
check(`second pass sends nothing (${note})`, batches === before && /^Up to date/.test(note));

// 3. The Hub's own writes come back as echoes and are skipped.
const echo = (await db.doc(`sheetState/${LINK}`).get()).data().echo;
const elseSnap = await db.doc(`personnel/${elseId}`).get();
check('an echo is recognised by its commit time', echo[`personnel/${elseId}`] === stamp(elseSnap.updateTime)
  && await pushLink(db, LINK, { path: `personnel/${elseId}`, stamp: stamp(elseSnap.updateTime) }) === 'echo');

// 4. Hub → sheet: a phone written in the Hub is one cell.
await db.doc('personnelContacts/pAda').set({ phone: '555-0199' }, { merge: true });
const snapshot = grid.map(r => [...r]);
const adaSnap = await db.doc('personnelContacts/pAda').get();
note = await pushLink(db, LINK, { path: 'personnelContacts/pAda', stamp: stamp(adaSnap.updateTime) });
const changed = grid.flatMap((r, i) => r.map((v, j) => (v !== (snapshot[i]?.[j] ?? '') ? `${i},${j}` : null))).filter(Boolean);
check(`a real Hub write is not an echo; the phone is the one cell written (${changed})`, changed.join() === '2,4' && grid[2][4] === '555-0199');

// 5. Sheet → Hub: the personnel manager edits the tab; the doorbell rings.
// The door links nothing and serves only a registered workbook (sheetDoorbell.ts).
const rangBefore = (await db.collection('sheetRings').get()).size;
const stranger = await doorbell(db, { spreadsheetId: 'someone-elses-workbook-000000', ids: ['pAda'] });
check('a ring for a workbook the Hub never registered: the usual answer, nothing written', JSON.stringify(stranger) === JSON.stringify(HEARD)
  && (await db.collection('sheetRings').get()).size === rangBefore && (await db.collection('sheetRingQueue').get()).empty
  && !(await db.collection('sheetLinks').where('spreadsheetId', '==', 'someone-elses-workbook-000000').get()).size);
const asked = await doorbell(db, { action: 'connect', spreadsheetId: SHEET, sheetId: GID, kind: 'concertRoster', concertId: 'nyc' });
check('the door links no tab; it points to the Hub', asked.status === 400 && /Personnel/.test(asked.body.message) && (await db.collection('sheetRingQueue').get()).empty);
// Only a signed contract takes a payment (takesPayment), so Celia signs before her Paid date below.
await db.doc('contracts/kCelia').update({ status: 'Signed' });
grid[2][3] = 'ada.whitlock@example.org';  // email
grid[2][1] = 3;                            // seat
grid[3][5] = '';                           // Bram: no longer confirmed
grid[3][6] = 275;                          // Bram's fee
grid[5][8] = 46346;                        // Celia paid, a Sheets date (2026-11-20)
grid[4][1] = '2/3';                        // Flute needs 3
const { answer: heard, notes } = await bell({ ids: ['pAda', 'pBram'] });
check('a registered tab gets the same answer as a stranger', JSON.stringify(heard) === JSON.stringify(HEARD));
check(`the background pass runs (${notes})`, /took 6 changes from the sheet/i.test(notes[0]));
const adaC = (await db.doc('personnelContacts/pAda').get()).data();
const adaP = (await db.doc('personnel/pAda').get()).data();
cp = (await db.doc('concertPersonnel/nyc').get()).data();
check('seat reached the Hub; the new email waits for staff and the address the Hub sends to stays',
  adaC.email === 'ada@example.org' && adaC.emailFromSheet === 'ada.whitlock@example.org' && adaP.seat === 3 && adaP.updatedBy === 'Personnel sheet');
check('said yes came off', !cp.saidYes.includes('pBram'));
check('the fee reached the Sent contract', (await db.doc('contracts/kBram').get()).data().baseRateCents === 27500);
const celiaPays = (await db.collection('payments').where('contractId', '==', 'kCelia').get()).docs.map(d => d.data());
check('Paid became a payment of the full fee on that day', celiaPays.length === 1 && celiaPays[0].amountCents === 30000 && celiaPays[0].paidOn === '2026-11-20');
{
  // #payment-log: the sheet's payment leaves its record in the same batch, like every payment write.
  const rec = (await db.doc(`paymentLog/${celiaPays[0].logId}`).get()).data();
  check('with its record: a create, the payment as written, the server\'s time, by the sheet',
    rec?.action === 'create' && rec.before === null && JSON.stringify(rec.after) === JSON.stringify(celiaPays[0]) && rec.contractId === 'kCelia'
    && typeof rec.at?.toMillis === 'function' && rec.byName === 'Personnel sheet');
}
check('Flute needs 3 now', cp.sections.find(x => x.name === 'Flute')?.needed === 3);
check('the doorbell kept the tab\'s ring time, one field, and nothing it was sent', (await db.doc(`sheetRings/${KEY}`).get()).data().editAt > 0
  && !('sheetAt' in (await db.doc(`sheetState/${LINK}`).get()).data()));
check('and then settled, both sides', /^Up to date/.test(await pushConcert()));
check('the sheet still shows what was typed, and its Hub tab lists the row as waiting',
  grid[2][3] === 'ada.whitlock@example.org' && status.grid.some(r => r[1] === 'Row 3' && /waiting for someone in the Hub to confirm/.test(r[3])));

// 5b. Staff settle it (#sheet-email). Keep: the Hub's address goes back on the sheet.
await db.doc('personnelContacts/pAda').update({ emailFromSheet: FieldValue.delete(), emailFromSheetAt: FieldValue.delete() });
note = await pushConcert();
check(`Keep puts the Hub's address back on the sheet (${note})`, grid[2][3] === 'ada@example.org' && /took 0|^Wrote/i.test(note)
  && (await db.doc('personnelContacts/pAda').get()).data().email === 'ada@example.org');
check('and settles', /^Up to date/.test(await pushConcert()) && !status.grid.some(r => r[1] === 'Row 3'));
// Typed again, then Use it: the address moves into email and nothing changes on the sheet.
grid[2][3] = 'ada.whitlock@example.org';
await pushConcert();
check('typed again, it waits again', (await db.doc('personnelContacts/pAda').get()).data().emailFromSheet === 'ada.whitlock@example.org');
await db.doc('personnelContacts/pAda').update({ email: 'ada.whitlock@example.org', emailFromSheet: FieldValue.delete(), emailFromSheetAt: FieldValue.delete() });
const usedBefore = batches;
note = await pushConcert();
check(`Use it: both sides already agree (${note})`, /^Up to date/.test(note) && batches === usedBefore && grid[2][3] === 'ada.whitlock@example.org');
// 5b2. A phone typed in the sheet as a bare number (#phone-format): formatted on both sides in one pass.
grid[3][4] = 4045550101;
await pushConcert();
check(`a bare phone number is formatted in the Hub and on the sheet (${grid[3][4]})`, grid[3][4] === '(404) 555-0101'
  && (await db.doc('personnelContacts/pBram').get()).data().phone === '(404) 555-0101');
check('and settles', /^Up to date/.test(await pushConcert()));
// Rings cannot make a document grow: forty rings, each with a long list of ids.
const shape = async p => { const d = (await db.doc(p).get()).data() ?? {}; return [Object.keys(d).sort().join(), JSON.stringify(d).length]; };
const stateBefore = JSON.stringify((await db.doc(`sheetState/${LINK}`).get()).data());
for (let i = 0; i < 40; i++) await doorbell(db, { spreadsheetId: SHEET, sheetId: GID, ids: Array.from({ length: 200 }, (_, j) => `p${i}x${j}`), sheetAt: { pAda: 9e15 } });
const [ringKeys, ringSize] = await shape(`sheetRings/${KEY}`);
check(`forty rings: one pass booked, the stamp a fixed handful of fields (${ringKeys}, ${ringSize} bytes)`,
  ringKeys === 'editAt,lease,leaseUntil,owed,ran,startAt' && ringSize < 200 && JSON.stringify((await db.doc(`sheetState/${LINK}`).get()).data()) === stateBefore
  && (await db.collection('sheetRingQueue').get()).size === 1);
check('and they drain to Up to date, one pass at a time', /^Up to date/.test((await drain())[0]) && (await db.doc(`sheetRings/${KEY}`).get()).data().leaseUntil === 0);
// A clash, both sides on one cell: the later edit wins, and the sheet's time is the tab's ring.
const seatCell = () => grid[rowOf('pAda')][1];
grid[rowOf('pAda')][1] = 4;
await db.doc('personnel/pAda').update({ seat: 5, updatedAt: Date.now() + 600_000 });
await bell();
check(`the Hub's later edit wins the clash (${seatCell()})`, (await db.doc('personnel/pAda').get()).data().seat === 5 && seatCell() === 5);
grid[rowOf('pAda')][1] = 6;
await db.doc('personnel/pAda').update({ seat: 7, updatedAt: 1 });
await bell();
check(`the sheet's later ring wins the clash (${seatCell()})`, (await db.doc('personnel/pAda').get()).data().seat === 6 && seatCell() === 6);
grid[rowOf('pAda')][1] = 3;
await bell();
check('and back to seat 3, settled', (await db.doc('personnel/pAda').get()).data().seat === 3 && /^Up to date/.test(await pushConcert()));
// 5c. A chair for this concert only (#concert-chair): the tab shows it, the
// sheet moves it, and their usual chair on the roster never moves.
const bramSeat = () => grid[rowOf('pBram')][1];
await db.doc('concertPersonnel/nyc').set({ chairs: [{ personnelId: 'pBram', section: 'Violin I', seat: 4 }], updatedAt: Date.now() }, { merge: true });
await pushConcert();
check(`the tab shows Bram's chair for this concert (${bramSeat()})`, bramSeat() === 4 && (await db.doc('personnel/pBram').get()).data().seat === 2);
grid[rowOf('pBram')][1] = 5;
await bell();
cp = (await db.doc('concertPersonnel/nyc').get()).data();
check('the sheet moving that row moves the concert chair, never the roster',
  cp.chairs?.[0]?.seat === 5 && cp.chairs[0].personnelId === 'pBram' && (await db.doc('personnel/pBram').get()).data().seat === 2);
await db.doc('concertPersonnel/nyc').update({ chairs: FieldValue.delete(), updatedAt: Date.now() });
await pushConcert();
check(`back to their usual chair, the tab shows the roster's (${bramSeat()})`, bramSeat() === 2 && /^Up to date/.test(await pushConcert()));

// 6. Refused: a tax id's shape in Phone, a fee on a signed contract. Both are put back.
await db.doc('contracts/kCelia').update({ status: 'Signed' });
await pushConcert();
grid[5][4] = '123-45-6789';
grid[5][6] = 999;
note = (await ring(db, SHEET, GID))[0];
check(`refused values put back (${note})`, /2 values the Hub cannot take/.test(note) && grid[5][4] === '555-0101' && grid[5][6] === 300);
check('and never stored', (await db.doc('personnelContacts/pCelia').get()).data().phone === '555-0101' && (await db.doc('contracts/kCelia').get()).data().baseRateCents === 30000);
const listed = status.grid.filter(r => r[1] === `Row ${rowOf('pCelia') + 1}`).map(r => r[3]);
check(`the Hub tab lists Celia's row twice, with why (${listed})`, listed.length === 2 && listed.some(w => /^Phone looks like a tax ID/.test(w)) && listed.some(w => /^Payment is fixed/.test(w))
  // Bram's and the typed-in row's emails still wait for staff (#sheet-email); those rows are listed too.
  && (await db.doc(`sheetLinks/${LINK}`).get()).data().sync.problems.filter(p => !/waiting for someone in the Hub/.test(p.why)).length === 2);
check('and never the refused value itself', !JSON.stringify(status.grid).includes('123-45-6789'));

// 6b. Paid (Grant's call, 2026-12-11): only a date up to today or a short
//     yes-list records a payment, and only on a signed contract. A word is
//     put back; a cleared cell is put back and deletes nothing, signed
//     contract or not; a season contract's Paid is the Hub's alone.
const paysOf = async k => (await db.collection('payments').where('contractId', '==', k).get()).docs.map(d => d.data());
// Ada's contract is only Sent: "yes" or a date is put back and pays nothing,
// and the Hub tab says why (UNSIGNED_PAID; pay() refuses it again).
for (const cell of ['yes', 46346]) {
  grid[rowOf('pAda')][8] = cell;
  note = (await ring(db, SHEET, GID))[0];
  const why = (await db.doc(`sheetLinks/${LINK}`).get()).data().sync.problems.map(p => p.why);
  check(`Paid ${JSON.stringify(cell)} on a Sent contract: put back, pays nothing, says why (${note})`, /1 value the Hub cannot take/.test(note)
    && grid[rowOf('pAda')][8] === '' && !(await paysOf('kAda')).length && why.some(w => /^Paid is not recorded until the contract is signed/.test(w)));
}
await db.doc('contracts/kAda').update({ status: 'Signed' });
await pushConcert();
grid[rowOf('pAda')][8] = 'pending';
note = (await ring(db, SHEET, GID))[0];
check(`a word in Paid is put back, and pays nothing (${note})`, /1 value the Hub cannot take/.test(note) && grid[rowOf('pAda')][8] === '' && !(await paysOf('kAda')).length);
grid[rowOf('pCelia')][8] = '';
note = (await ring(db, SHEET, GID))[0];
check(`Paid cleared on a signed contract: put back, the payment kept (${note})`, /1 value the Hub cannot take/.test(note) && grid[rowOf('pCelia')][8] === 'Nov 20' && (await paysOf('kCelia')).length === 1);
grid[rowOf('pAda')][8] = 'yes';
await ring(db, SHEET, GID);
const adaPays = await paysOf('kAda');
check(`"yes" in Paid is the full fee, paid today (${JSON.stringify(adaPays.map(x => [x.amountCents, x.paidOn]))})`,
  adaPays.length === 1 && adaPays[0].amountCents === 25000 && adaPays[0].paidOn === new Date().toISOString().slice(0, 10));
for (const d of (await db.collection('payments').where('contractId', '==', 'kAda').get()).docs) await d.ref.delete();
await pushConcert();
check('a payment undone in the Hub clears the cell, and settles', grid[rowOf('pAda')][8] === '' && /^Up to date/.test(await pushConcert()));
// Back to Sent (a fixture move, not a real path), so the doubling steps below edit the contract they expect.
await db.doc('contracts/kAda').update({ status: 'Sent' });
await pushConcert();
await person('pDan', 'Ruiz, Dan', 'Violin I', 3);
await db.doc('contracts/kDan').set({ personnelId: 'pDan', personnelName: 'pDan', category: 'chair', position: 'Section', ensembleIds: ['orch'], startDate: '2026-09-01', endDate: '2027-06-30', baseRateCents: 100000, baseRateBasis: 'flat', status: 'Signed', createdAt: 1 });
await pushConcert();
const danRow = rowOf('pDan');
grid[danRow][8] = 'yes';
note = (await ring(db, SHEET, GID))[0];
check(`a season player's Paid: put back, and pays nothing (${note})`, danRow > 0 && /1 value the Hub cannot take/.test(note) && grid[rowOf('pDan')][8] === '' && !(await paysOf('kDan')).length);
await db.doc('contracts/kDan').update({ status: 'Void' }); // off again, so the rest of this proof sees the tab it expects
await pushConcert();
check('and the season player is off the tab again', rowOf('pDan') === -1 && /^Up to date/.test(await pushConcert()));
// A contract on two concerts: one tab's Paid would pay both, so it is the Hub's.
// A contract on this concert and its own rehearsal is one concert: Paid works.
await db.doc('events/gala').set({ type: 'Concert', title: 'Gala', date: '2027-02-07', ensembleIds: ['orch'], status: 'Scheduled' });
await db.doc('events/nycReh').set({ type: 'Rehearsal', title: 'Rehearsal', date: '2027-01-02', ensembleIds: ['orch'], status: 'Scheduled' });
await person('pEve', 'Lund, Eve', 'Violin I', 3);
await db.doc('contracts/kEve').set({ personnelId: 'pEve', personnelName: 'pEve', category: 'chair', position: 'Section', eventIds: ['nyc', 'gala'], baseRateCents: 50000, baseRateBasis: 'flat', status: 'Signed', createdAt: 1 });
await pushConcert();
grid[rowOf('pEve')][8] = 'yes';
note = (await ring(db, SHEET, GID))[0];
check(`a two-concert contract's Paid: put back, and pays nothing (${note})`, rowOf('pEve') > 0 && /1 value the Hub cannot take/.test(note) && grid[rowOf('pEve')][8] === '' && !(await paysOf('kEve')).length);
grid[rowOf('pEve')][6] = 600;
note = (await ring(db, SHEET, GID))[0];
check(`and its Pay: put back, the contract's fee unchanged (${note})`, /1 value the Hub cannot take/.test(note) && grid[rowOf('pEve')][6] === 500
  && (await db.doc('contracts/kEve').get()).data().baseRateCents === 50000);
await db.doc('contracts/kEve').update({ eventIds: ['nycReh', 'nyc'] });
await pushConcert();
grid[rowOf('pEve')][8] = 'yes';
await ring(db, SHEET, GID);
const evePays = await paysOf('kEve');
check(`a contract on this concert and its rehearsal: "yes" pays it (${JSON.stringify(evePays.map(x => x.amountCents))})`, evePays.length === 1 && evePays[0].amountCents === 50000);
await db.doc('contracts/kEve').update({ status: 'Void' });
for (const d of (await db.collection('payments').where('contractId', '==', 'kEve').get()).docs) await d.ref.delete();
await pushConcert();
check('and that player is off the tab again', rowOf('pEve') === -1 && /^Up to date/.test(await pushConcert()));

// 7. A row deleted in the sheet takes the player off the concert: Sent → Void, Draft → deleted. They stay on the roster.
const bramRow = rowOf('pBram'), elseRow = rowOf(elseId);
grid.splice(Math.max(bramRow, elseRow), 1); grid.splice(Math.min(bramRow, elseRow), 1);
await ring(db, SHEET, GID);
check('Bram\'s contract voided, still on the roster', (await db.doc('contracts/kBram').get()).data().status === 'Void' && (await db.doc('personnel/pBram').get()).exists);
check('the typed-in player\'s draft deleted', (await db.collection('contracts').where('personnelId', '==', elseId).get()).empty);
check('Violin 1 header follows: 1/2', grid[1][1] === '1/2');

// 8. A player added in the Hub gets a row at the end of their block; one taken off in the Hub loses theirs.
await person('pNew', 'Marchetti, Felix', 'Flute', 2);
await contract('kNew', 'pNew', 25000);
await db.doc('contracts/kCelia').update({ status: 'Void' });
await pushConcert();
check('Celia\'s row removed (contract voided in the Hub)', rowOf('pCelia') === -1);
const felix = rowOf('pNew');
check('Felix added under Flute', felix > grid.findIndex(r => r[0] === 'Flute') && grid[felix][2] === 'Felix Marchetti' && grid[felix][10] === 'Flute');
check('and then settled', /^Up to date/.test(await pushConcert()));

// 8b. Doubling and cartage (#doubling). Ada (Violin I) also plays Flute on this
//     concert: her second row carries pAda#2 and its Payment is the doubling fee.
const kLines = async id => (await db.doc(`contracts/${id}`).get()).data().lineItems ?? [];
await db.doc('concertPersonnel/nyc').update({ doubles: [{ personnelId: 'pAda', n: 2, section: 'Flute', seat: 3 }] });
await db.doc('contracts/kAda').update({ lineItems: [{ id: 'double-2', type: 'Doubling', label: 'Flute', amountCents: 5000, basis: 'one-time' }] });
await pushConcert();
const ada2 = rowOf('pAda#2');
check(`the Hub's second seat is a row in Flute, Payment = the doubling fee (${JSON.stringify(grid[ada2])})`,
  ada2 > grid.findIndex(r => r[0] === 'Flute') && grid[ada2][2] === 'Ada Whitlock' && grid[ada2][1] === 3 && grid[ada2][6] === 50 && grid[rowOf('pAda')][6] === 250);
check('Flute counts her chair: 2/3', grid[grid.findIndex(r => r[0] === 'Flute')][1] === '2/3');
grid[ada2][6] = 60;
note = (await ring(db, SHEET, GID))[0];
const adaK = (await db.doc('contracts/kAda').get()).data();
check(`the sheet's doubling fee reaches only her Doubling line (${note})`, adaK.baseRateCents === 25000 && adaK.lineItems.length === 1 && adaK.lineItems[0].amountCents === 6000);
// A Cartage column: cartage leaves Pay for its own cell, both ways.
grid[0][12] = 'Cartage';
await db.doc('contracts/kNew').update({ lineItems: [{ id: 'cartage', type: 'Cartage', amountCents: 4000, basis: 'one-time' }] });
await pushConcert();
check(`Felix's cartage in its own column, his Payment the playing fee (${JSON.stringify(grid[rowOf('pNew')])})`, grid[rowOf('pNew')][12] === 40 && grid[rowOf('pNew')][6] === 250);
grid[rowOf('pNew')][12] = 45;
await ring(db, SHEET, GID);
check('the sheet\'s cartage reaches his Cartage line', JSON.stringify((await kLines('kNew')).map(l => [l.type, l.amountCents])) === '[["Cartage",4500]]'
  && (await db.doc('contracts/kNew').get()).data().baseRateCents === 25000);
// Felix typed into Violin I: a second seat for Felix, never a second Felix.
const v1end = grid.findIndex(r => r[0] === 'Flute');
grid.splice(v1end, 0, ['', 2, 'Felix Marchetti', '', '', '', 30, '', '', '', 'Violin 1']);
await ring(db, SHEET, GID);
cp = (await db.doc('concertPersonnel/nyc').get()).data();
const felixes = (await db.collection('personnel').where('name', '==', 'Marchetti, Felix').get()).size;
check(`typed into another section: his second seat, at the typed fee (${JSON.stringify(cp.doubles)})`,
  felixes === 1 && cp.doubles.some(d => d.personnelId === 'pNew' && d.section === 'Violin 1' && d.seat === 2)
  && (await kLines('kNew')).some(l => l.type === 'Doubling' && l.amountCents === 3000) && rowOf(`pNew#${cp.doubles.find(d => d.personnelId === 'pNew').n}`) > 0);
check('and settled', /^Up to date/.test(await pushConcert()));
// Someone new typed in with no Payment: no player and no contract yet (never a $0 Draft); the row is listed.
grid.splice(grid.length, 0, ['', 5, 'Wren Abbot', 'wren@example.org', '', '', '', '', '', '', 'Flute']);
await ring(db, SHEET, GID);
link = (await db.doc(`sheetLinks/${LINK}`).get()).data();
check(`a typed row with a blank Payment adds nobody, and is listed (${JSON.stringify(link.sync?.problems)})`,
  (await db.collection('personnel').where('name', '==', 'Abbot, Wren').get()).empty
  && (await db.collection('contracts').where('baseRateCents', '==', 0).get()).empty
  && JSON.stringify(link.sync?.problems ?? []).includes('Payment is blank'));
grid.splice(grid.findIndex(r => r[2] === 'Wren Abbot'), 1);
check('and once the row is gone, settled', /^Up to date/.test(await pushConcert()));
// Someone new typed into two sections at once: one player, a Draft carrying the doubling fee.
grid.splice(grid.findIndex(r => r[0] === 'Flute'), 0, ['', 3, 'Uma Vale', 'uma@example.org', '', '', 250, '', '', '', 'Violin 1']);
grid.splice(grid.length, 0, ['', 4, 'Uma Vale', 'uma@example.org', '', '', 20, '', '', '', 'Flute']);
await ring(db, SHEET, GID);
const umas = (await db.collection('personnel').where('name', '==', 'Vale, Uma').get()).docs;
const umaK = umas.length === 1 && (await db.collection('contracts').where('personnelId', '==', umas[0].id).get()).docs.map(d => d.data());
cp = (await db.doc('concertPersonnel/nyc').get()).data();
check(`typed into two sections at once: one Uma, her Flute seat, its fee on her draft (${JSON.stringify(umaK && umaK.map(k => [k.baseRateCents, k.lineItems]))})`,
  umas.length === 1 && umaK.length === 1 && umaK[0].baseRateCents === 25000 && umaK[0].lineItems?.[0]?.id === 'double-2' && umaK[0].lineItems[0].amountCents === 2000
  && cp.doubles.some(d => d.personnelId === umas[0].id && d.section === 'Flute'));
// Their extra rows deleted in the sheet: only those seats come off, and their doubling lines with them.
// (Uma's first row goes too: she comes off the concert, every seat of hers with her.)
for (const id of [`pNew#${cp.doubles.find(d => d.personnelId === 'pNew').n}`, 'pAda#2', umas[0].id]) grid.splice(rowOf(id), 1);
await ring(db, SHEET, GID);
cp = (await db.doc('concertPersonnel/nyc').get()).data();
check('extra rows deleted: the seats and their doubling lines go, the players stay', cp.doubles.length === 0
  && !(await kLines('kAda')).length && JSON.stringify((await kLines('kNew')).map(l => l.type)) === '["Cartage"]'
  && rowOf('pAda') > 0 && rowOf('pNew') > 0 && rowOf(`${umas[0].id}#2`) < 0
  && (await db.collection('contracts').where('personnelId', '==', umas[0].id).get()).empty);
check('and settled', /^Up to date/.test(await pushConcert()));

// 9. Bound by gid: renaming the tab changes nothing; Sheet1 is never touched, and a ring for it is ignored.
title = 'Cuong renamed it';
await db.doc('personnelContacts/pAda').set({ phone: '555-0177' }, { merge: true });
note = await pushConcert();
check(`a renamed tab still syncs (${note})`, grid[2][4] === '555-0177' && (await db.doc(`sheetLinks/${LINK}`).get()).data().sync.tab === 'Cuong renamed it');
check('an edit on the unregistered tab rings nothing', (await ring(db, SHEET, OLD_GID)).length === 0);
check('the unregistered tab (Sheet1) is never read into a plan or written', JSON.stringify(old) === oldBefore && otherTabWrites === 0);

// 10. Moving to a new tab is one record: point the link at a gid that is gone and the status says so.
await db.doc(`sheetLinks/${LINK}`).update({ sheetId: 123 });
note = await pushConcert();
check(`a missing tab says so (${note})`, /tab is gone/.test(note));

// 11. What Google's refusals mean, in words, on the link.
const says = async (id) => { await db.doc(`sheetLinks/${LINK}`).update({ sheetId: GID, spreadsheetId: id }); await pushConcert(); return (await db.doc(`sheetLinks/${LINK}`).get()).data().sync; };
let bad = await says('switched-off-00000000000000');
check(`Sheets API off: says so (${bad.note})`, bad.ok === false && /Google Sheets is switched off/.test(bad.note));
bad = await says('not-shared-0000000000000000');
check(`not shared: says so (${bad.note})`, /not shared with the Hub/.test(bad.note));
bad = await says('no-such-sheet-0000000000000');
check(`no such spreadsheet: says so (${bad.note})`, /no spreadsheet at that link/.test(bad.note));

// 12. The Personnel screen moves this tab to another concert: Unlink, then Link (useConcertPersonnel.linkSheet).
await says(SHEET); // back on the real tab
// Ada is paid for nyc in the Hub, so her row carries nyc's Paid date into spring.
await db.collection('payments').add({ contractId: 'kAda', personnelId: 'pAda', amountCents: 25000, paidOn: '2026-12-01', method: 'check' });
await pushConcert();
check(`Ada's nyc payment is on the tab (${grid[rowOf('pAda')][8]})`, grid[rowOf('pAda')][8] === 'Dec 1');
const yesOnTab = grid.filter(r => r[5] === 'Y' && r[11]).length;
check(`players who said yes to nyc show Y on the tab (${yesOnTab})`, yesOnTab > 0);
await db.doc('events/spring').set({ type: 'Concert', title: 'Spring <Gala> & co', date: '2099-04-01', ensembleIds: ['orch'], status: 'Scheduled' });
const nycBefore = (await db.doc(`sheetLinks/${LINK}`).get()).data();
await db.doc(`sheetLinks/${LINK}`).delete();
await db.doc('sheetLinks/concertRoster__spring').set({ spreadsheetId: SHEET, sheetId: GID, kind: 'concertRoster', concertId: 'spring', updatedAt: Date.now(), updatedBy: 'boss@example.org' });
const spring = (await db.doc('sheetLinks/concertRoster__spring').get()).data();
// What the registry trigger does with those two writes.
const playersOnTab = grid.filter(r => /^p|^[A-Za-z0-9]{20}$/.test(String(r[11] ?? '')) && r[11] !== 'Hub ID').length;
await linkChanged(db, LINK, nycBefore, undefined);
check('the old link\'s agreement is forgotten', !(await db.doc(`sheetState/${LINK}`).get()).exists);
note = await linkChanged(db, 'concertRoster__spring', undefined, spring);
const springK = (await db.collection('contracts').where('eventIds', 'array-contains', 'spring').get()).docs.map(d => d.data());
check(`the first spring pass keeps every row and joins those players to spring (${note})`,
  grid.filter(r => /^p|^[A-Za-z0-9]{20}$/.test(String(r[11] ?? '')) && r[11] !== 'Hub ID').length === playersOnTab
  && springK.length === playersOnTab && springK.every(k => k.status === 'Draft'));
const springPays = (await db.collection('payments').get()).docs.map(d => d.data().contractId).filter(id => !['kAda', 'kCelia'].includes(id));
check(`the copied tab's Paid date pays nobody on spring, and is cleared (${JSON.stringify(springPays)}, ${grid[rowOf('pAda')][8]})`,
  !springPays.length && grid[rowOf('pAda')][8] === '' && /cannot take/.test(note));
const springYes = (await db.doc('concertPersonnel/spring').get()).data()?.saidYes ?? [];
check(`the copied tab's nyc yeses book nobody on spring, and are cleared (${JSON.stringify(springYes)}, ${grid.filter(r => r[5] === 'Y').length} Y left)`,
  !springYes.length && !grid.some(r => r[5] === 'Y'));
check('the Hub tab now names spring, escaped nowhere (plain text)', status.grid.some(r => r[1] === 'Spring <Gala> & co (Apr 1, 2099)') && !status.grid.some(r => /Sample concert/.test(r[1] ?? '')));

// 13. A copied tab on the color layout, linked to a new concert. Ian was
//     Declined in Violin I on the old concert; on this one he plays Flute.
//     His Declined row is the other concert's answer: it takes him off
//     nothing, and stays his one row (the Hub asks for it to be moved),
//     never a second Ian in a new Flute block.
await db.doc('events/copy').set({ type: 'Concert', title: 'Copy concert', date: '2099-05-01', ensembleIds: ['orch'], status: 'Scheduled' });
await person('pZoe', 'Quinn, Zoe', 'Violin I', 1);
await person('pIan', 'Yates, Ian', 'Flute', 1);
await person('pKai', 'Lund, Kai', 'Violin I', 2);
for (const [k, pid] of [['kZoe', 'pZoe'], ['kIan', 'pIan'], ['kKai', 'pKai']]) {
  await db.doc(`contracts/${k}`).set({ personnelId: pid, personnelName: pid, category: 'chair', position: 'Section', eventIds: ['copy'], baseRateCents: 20000, baseRateBasis: 'flat', status: 'Sent', createdAt: 1 });
}
await db.doc('concertPersonnel/copy').set({ sections: [{ name: 'Violin I' }, { name: 'Flute' }] });
await db.doc('sheetLinks/concertRoster__copy').set({ spreadsheetId: SHEET, sheetId: CGID, kind: 'concertRoster', concertId: 'copy', updatedAt: Date.now(), updatedBy: 'boss@example.org' });
note = await pushLink(db, 'concertRoster__copy');
const ians = cgrid.filter(r => r[2] === 'Ian Yates' || r[2] === 'Yates, Ian').length;
check(`a copied Declined row in another section: one row for Ian, still on the concert (${ians} rows; ${note})`,
  ians === 1 && (await db.doc('contracts/kIan').get()).data().status === 'Sent' && /cannot take/.test(note));
const kais = cgrid.flat().filter(c => c === 'Kai Lund' || c === 'Lund, Kai').length;
check(`and Kai, on the copied said-no list: one row in Violin I, off the list, still on the concert (${kais} cells)`,
  kais === 1 && cmerges.some(m => m.startRowIndex <= rowOf2('pKai') && rowOf2('pKai') < m.endRowIndex && cgrid[m.startRowIndex][0] === 'Violin I')
  && (await db.doc('contracts/kKai').get()).data().status === 'Sent');
check('and his row and Zoe\'s take this concert\'s colors (nobody has said yes yet)', [rowOf2('pIan'), rowOf2('pZoe')].every(r => r > 0 && JSON.stringify(cbg[r][2]) === JSON.stringify(LAV)));

// 14. The after-concert cleanup (scripts/aiso-after-concert.mjs, #aiso-retention)
//     never empties a concert's tab. While anything on it is kept, the tab stays
//     linked and whole; once everything on it can go, the tab is unlinked before
//     the first delete, and no pass writes to it again.
const cleanup = await import('./aiso-after-concert.mjs');
const { contractTotalCents } = await import('../src/director/personnel/contractMoney.ts');
const SPRING = 'concertRoster__spring', THROUGH = '2026-12-06';
const plan13 = async filed => cleanup.planCleanup(await cleanup.readAll(db), THROUGH, cleanup.cutFor(THROUGH), filed);
const springKs = async () => (await db.collection('contracts').where('eventIds', 'array-contains', 'spring').get()).docs;
const fast = { waitMs: 300, pollMs: 50 };
await db.doc('events/spring').update({ date: '2026-12-05' }); // spring is over
await pushLink(db, SPRING);
const openTab = JSON.stringify(grid);
let p13 = await plan13('2025');
check('spring is over but nobody on it is paid: its tab stays linked and nothing on it is deleted',
  !p13.unlink.length && !p13.tabs.length && !p13.del.contracts.some(k => k.eventIds?.includes('spring')) && !p13.del.concertPersonnel.length);
await cleanup.applyPlan(db, p13, FieldValue, fast);
note = await pushLink(db, SPRING);
check(`after that cleanup the tab is unchanged and still syncs (${note})`, JSON.stringify(grid) === openTab && /^Up to date/.test(note));
const springCount = (await springKs()).length;
// Everyone paid in 2026, one player a cent short: part paid settles nothing.
const pay = (k, cents) => db.collection('payments').add({ contractId: k.id, personnelId: k.data().personnelId, amountCents: cents, paidOn: '2026-12-06', method: 'check' });
const springAll = await springKs();
for (const [i, k] of springAll.entries()) await pay(k, contractTotalCents(k.data()) - (i ? 0 : 1));
p13 = await plan13('2026');
check(`all paid in 2026 but one a cent short, 2026 filed: still kept, still linked (${p13.kept.notPaid} not paid in full)`,
  springAll.length > 1 && !p13.unlink.length && !p13.del.contracts.length && !p13.del.payments.length && p13.kept.notPaid === 1);
await pay(springAll[0], 1);
await pushLink(db, SPRING);
const paidTab = JSON.stringify(grid);
p13 = await plan13(null);
check('everyone paid in 2026, 2026 not filed: still kept, still linked', !p13.unlink.length && !p13.del.contracts.length && !p13.del.payments.length);
p13 = await plan13('2026');
check(`2026 filed: spring closes, its tab first in line (${p13.unlink.map(l => l.id)})`, p13.unlink.map(l => l.id).join() === SPRING
  && p13.del.contracts.filter(k => k.eventIds?.includes('spring')).length === springCount && p13.del.concertPersonnel.some(c => c.id === 'spring'));
// A pass still running on the tab when the cleanup starts: unlinked, then nothing else.
const springLink = (await db.doc(`sheetLinks/${SPRING}`).get()).data();
await db.doc(`signInLocks/sheet__${SPRING}`).set({ at: Date.now(), id: 'a-pass' });
let stopped = null;
try { await cleanup.applyPlan(db, p13, FieldValue, fast); } catch (e) { stopped = e; }
check(`a pass still running: the tab is unlinked and nothing else is deleted (${stopped?.message})`, stopped?.done === 1
  && !(await db.doc(`sheetLinks/${SPRING}`).get()).exists && (await springKs()).length === springCount && (await db.doc('concertPersonnel/spring').get()).exists);
await db.doc(`signInLocks/sheet__${SPRING}`).delete();
// Run again, as the message says.
p13 = await plan13('2026');
await cleanup.applyPlan(db, p13, FieldValue, fast);
// Every way a pass wakes, afterwards: the link's own trigger, a roster write, the doorbell.
await linkChanged(db, SPRING, springLink, undefined);
await pushAll(db);
const rung = await ring(db, SHEET, GID);
check(`no pass writes to the finished tab again: it reads exactly as before the cleanup (${rung.length} passes)`,
  JSON.stringify(grid) === paidTab && !rung.length && await pushLink(db, SPRING) === 'not linked');
check('its contracts, their payments, concertPersonnel and what the sync agreed are gone', !(await springKs()).length
  && !(await db.collection('payments').where('paidOn', '==', '2026-12-06').get()).size
  && !(await db.doc('concertPersonnel/spring').get()).exists && !(await db.doc(`sheetState/${SPRING}`).get()).exists);

server.close();
console.log(failed ? `${failed} FAILED` : 'all pass');
process.exit(failed ? 1 : 0);
