/**
 * Pins the workbook's doorbell (#aiso-personnel step 4, sheetDoorbell.ts):
 * it re-reads only tabs the Hub already registered, links nothing, carries no
 * sign-in and no data, answers every ring alike, keeps one pass at a time per
 * tab, and stops at a daily ceiling per workbook. Run:
 *   node --experimental-strip-types functions/src/sheetDoorbell.selfcheck.ts
 */
import { readFileSync } from 'node:fs';
import type { Firestore } from 'firebase-admin/firestore';
import { DAILY_PASSES, HEARD, LEASE_MS, RING_GAP_MS, doorbell, ringKey, runKick } from './sheetDoorbell.ts';

function assert(cond: unknown, msg: string): void { if (!cond) throw new Error(msg); }

/* ── a fake database: just what the doorbell touches ── */
const store = new Map<string, Record<string, unknown>>();
const written: string[] = [];
const snap = (path: string) => ({ id: path.split('/').pop()!, exists: store.has(path), data: () => store.get(path), get: (k: string) => store.get(path)?.[k] });
const put = (path: string, d: Record<string, unknown>, o?: { merge?: boolean }) => { written.push(path); store.set(path, o?.merge ? { ...store.get(path), ...d } : { ...d }); };
const ref = (path: string) => ({ path, get: async () => snap(path), set: async (d: Record<string, unknown>, o?: { merge?: boolean }) => put(path, d, o) });
const db = {
  doc: ref,
  collection: (name: string) => {
    const filters: [string, unknown][] = [];
    const q = {
      where: (f: string, _op: string, v: unknown) => { filters.push([f, v]); return q; },
      get: async () => ({
        docs: [...store.keys()].filter(p => p.startsWith(`${name}/`) && filters.every(([f, v]) => store.get(p)?.[f] === v)).map(snap),
      }),
    };
    return q;
  },
  runTransaction: async <T>(fn: (tx: unknown) => Promise<T>) => fn({
    get: async (r: { path: string }) => snap(r.path),
    set: (r: { path: string }, d: Record<string, unknown>, o?: { merge?: boolean }) => put(r.path, d, o),
  }),
} as unknown as Firestore;

const BOOK = 'A'.repeat(44), OTHER = 'B'.repeat(44);
store.set('sheetLinks/concertRoster__nyc', { spreadsheetId: BOOK, sheetId: 7, kind: 'concertRoster', concertId: 'nyc' });
store.set('sheetLinks/musicians__roster', { spreadsheetId: BOOK, sheetId: 9, kind: 'musicians' });
const linksBefore = JSON.stringify([...store]);

let t = Date.UTC(2026, 11, 10, 15);
let n = 0;
const lease = () => `L${++n}`;
const ringIt = (body: unknown) => doorbell(db, body, () => t, lease);
const passes: [string, number | null][] = [];
const slept: number[] = [];
const runQueued = (key: string) => runKick(db, key, store.get(`sheetRingQueue/${key}`), async (id, tab) => { passes.push([id, tab]); },
  () => t, async ms => { slept.push(ms); t += ms; }, lease);
const same = (a: unknown) => JSON.stringify(a) === JSON.stringify(HEARD);
const TAB = ringKey(BOOK, 7);

/* ── nothing for a workbook the Hub never registered, and the same answer ── */
let a = await ringIt({ spreadsheetId: OTHER, sheetId: 7 });
assert(same(a) && written.length === 0, 'an unregistered workbook: the usual answer, no write');
a = await ringIt({ spreadsheetId: BOOK, sheetId: 12345 });
assert(same(a) && written.length === 0, 'an unregistered tab of a registered workbook: the usual answer, no write');

/* ── it links nothing ── */
for (const action of ['connect', 'choices', 'anything']) {
  a = await ringIt({ action, spreadsheetId: BOOK, sheetId: 7, kind: 'schedule', season: '2026-27' });
  assert(a.status === 400 && /Personnel/.test(a.body.message ?? ''), `"${action}" is refused and points to the Hub`);
}
assert(written.length === 0 && JSON.stringify([...store]) === linksBefore, 'and writes no link');
assert((await ringIt({ spreadsheetId: 'short' })).status === 400 && (await ringIt({ spreadsheetId: BOOK, sheetId: -1 })).status === 400 && (await ringIt(null)).status === 400, 'a malformed ring is refused');

/* ── a registered tab: the same answer, the pass in the background ── */
a = await ringIt({ spreadsheetId: BOOK, sheetId: 7, ids: ['pAda0000000000'], sheetAt: { pAda0000000000: 9e15 } });
assert(same(a) && passes.length === 0, 'a registered tab gets the same answer, and no pass runs inside the ring');
const kick1 = store.get(`sheetRingQueue/${TAB}`);
assert(kick1?.at === t && kick1?.lease === 'L1', 'it claims the tab and kicks the runner to start now');
assert(store.get(`sheetRings/${TAB}`)?.editAt === t && store.get(`sheetRings/${TAB}`)?.leaseUntil === t + LEASE_MS, 'it notes the server time for the tab, and holds the tab');
assert(!written.some(p => p.startsWith('sheetState/')), 'nothing a ring sends is stored: no ids, no times');

/* ── one pass at a time: rings while it is booked or running only say one more is owed ── */
t += 1000;
for (let i = 0; i < 200; i++) await ringIt({ spreadsheetId: BOOK, sheetId: 7, ids: Array.from({ length: 500 }, (_, j) => `p${i}x${j}`.padEnd(14, '0')) });
assert(store.get(`sheetRingQueue/${TAB}`)?.lease === 'L1' && store.get(`sheetRings/${TAB}`)?.owed === true, 'rings during a pass start no second pass; one more is owed');
assert(store.get(`sheetRings/${TAB}`)?.editAt === t, 'the tab\'s time is one field, overwritten');
const keys = Object.keys(store.get(`sheetRings/${TAB}`)!).sort().join();
assert(keys === 'editAt,lease,leaseUntil,owed,startAt' && JSON.stringify(store.get(`sheetRings/${TAB}`)).length < 200, 'the stamp has a fixed set of small fields, however many rings');
assert(!written.some(p => p.startsWith('sheetState/')) && store.get(`sheetRingDays/${BOOK}`)?.passes === 1, 'two hundred rings: still nothing stored from them, one pass counted');

/* ── the runner: the pass, then the one owed, after the gap ── */
await runQueued(TAB);
assert(passes.length === 1 && passes[0][0] === BOOK && passes[0][1] === 7, 'the runner runs the pass for that tab');
const kick2 = store.get(`sheetRingQueue/${TAB}`);
assert(kick2?.lease === 'L2' && kick2?.at === (kick1!.at as number) + RING_GAP_MS && store.get(`sheetRings/${TAB}`)?.owed === false, 'then claims the owed pass, no sooner than the gap');
assert(store.get(`sheetRingDays/${BOOK}`)?.passes === 2, 'and counts it');
await runKick(db, TAB, kick1, async () => { passes.push(['stale', null]); }, () => t, async () => undefined, lease);
assert(passes.length === 1, 'a retried or stale kick runs nothing');
await runQueued(TAB);
assert(passes.length === 2 && slept.join() === String(RING_GAP_MS - 1000), 'the owed pass waits out the gap, then runs');
assert(store.get(`sheetRings/${TAB}`)?.leaseUntil === 0 && store.get(`sheetRingQueue/${TAB}`)?.lease === 'L2', 'nothing more owed: the runner lets go of the tab');

/* ── a runner that died: its hold runs out ── */
await ringIt({ spreadsheetId: BOOK, sheetId: 7 });
const held = store.get(`sheetRingQueue/${TAB}`)?.lease;
t += 1000;
await ringIt({ spreadsheetId: BOOK, sheetId: 7 });
assert(store.get(`sheetRingQueue/${TAB}`)?.lease === held, 'while held, no new claim');
t += LEASE_MS + RING_GAP_MS; // the hold runs from the booked start
await ringIt({ spreadsheetId: BOOK, sheetId: 7 });
assert(store.get(`sheetRingQueue/${TAB}`)?.lease !== held, 'once the hold runs out, the next ring claims again');
store.set(`sheetRings/${TAB}`, { ...store.get(`sheetRings/${TAB}`), leaseUntil: 0 });

/* ── the day's ceiling, per workbook ── */
store.set(`sheetRingDays/${BOOK}`, { day: new Date(t).toISOString().slice(0, 10), passes: DAILY_PASSES });
const before = store.get(`sheetRingQueue/${TAB}`)?.lease;
a = await ringIt({ spreadsheetId: BOOK, sheetId: 7 });
assert(same(a) && store.get(`sheetRingQueue/${TAB}`)?.lease === before, 'past the day\'s passes: the same answer, no pass');
await ringIt({ spreadsheetId: BOOK });
assert(!store.has(`sheetRingQueue/${ringKey(BOOK, null)}`), 'the ceiling covers the whole-workbook ring too');
t += 86_400_000;
await ringIt({ spreadsheetId: BOOK });
assert(store.get(`sheetRingQueue/${ringKey(BOOK, null)}`)?.at === t && store.get(`sheetRingDays/${BOOK}`)?.passes === 1, 'a new day starts the count again; the whole workbook has its own stamp');
assert(store.get(`sheetRings/${ringKey(BOOK, null)}`)?.editAt === undefined, 'a whole-workbook ring notes no edit time');

/* ── the door itself: no sign-in, no linking, no pass inside the request ── */
const index = readFileSync(new URL('./personnelIndex.ts', import.meta.url), 'utf8');
const door = index.slice(index.indexOf('export const sheetEdited'), index.indexOf('type Req ='));
const code = door.replace(/\/\*\*[\s\S]*?\*\//g, '');
assert(/doorbell\(getFirestore\(\), req\.body\)/.test(code) && !/bearer|Authorization|choices|connect|Access-Control/i.test(code), 'sheetEdited hands the body to doorbell(), reads no token and offers no linking');
assert(/firestore\.document\('sheetRingQueue\/\{key\}'\)/.test(code) && /runKick\(/.test(code), 'the pass runs from the queue trigger');
const push = readFileSync(new URL('./sheetPush.ts', import.meta.url), 'utf8');
assert(!/export (async )?function (connectTab|connectChoices|doorbellCaller)\b|tokeninfo/i.test(push), 'nothing in sheetPush.ts links a tab or checks a Google token');
assert(/export async function ring\(db: Firestore, spreadsheetId: string, sheetId: number \| null\)/.test(push) && !/set\(\{ sheetAt/.test(push), 'the pass takes no ids and writes no per-row times');
const script = readFileSync(new URL('../../docs/aiso-sheet-sync.gs', import.meta.url), 'utf8');
assert(script.startsWith('/** @OnlyCurrentDoc */') && !/getOAuthToken|Authorization|openByUrl|ids:/.test(script), 'the workbook script reaches only its own workbook and sends no token and no ids');

console.log('sheetDoorbell self-check: all pass');
