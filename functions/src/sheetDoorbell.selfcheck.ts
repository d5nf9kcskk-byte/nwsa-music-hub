/**
 * Pins the workbook's doorbell (#aiso-personnel step 4, sheetDoorbell.ts):
 * it re-reads only tabs the Hub already registered, links nothing, carries no
 * sign-in, and runs at most one pass per tab per gap. Run:
 *   node --experimental-strip-types functions/src/sheetDoorbell.selfcheck.ts
 */
import { readFileSync } from 'node:fs';
import type { Firestore } from 'firebase-admin/firestore';
import { RING_GAP_MS, doorbell, passSlot } from './sheetDoorbell.ts';

function assert(cond: unknown, msg: string): void { if (!cond) throw new Error(msg); }

/* ── a fake database: just what the doorbell touches ── */
const store = new Map<string, Record<string, unknown>>();
let writes = 0;
const snap = (path: string) => ({ id: path.split('/').pop()!, exists: store.has(path), get: (k: string) => store.get(path)?.[k] });
const merge = (a: Record<string, unknown> = {}, b: Record<string, unknown>) => {
  const out = { ...a };
  for (const [k, v] of Object.entries(b)) out[k] = v && typeof v === 'object' && !Array.isArray(v) ? { ...(a[k] as object ?? {}), ...v } : v;
  return out;
};
const ref = (path: string) => ({ path, set: async (d: Record<string, unknown>, o?: { merge?: boolean }) => { writes++; store.set(path, o?.merge ? merge(store.get(path), d) : d); } });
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
    set: (r: { path: string }, d: Record<string, unknown>) => { writes++; store.set(r.path, d); },
  }),
} as unknown as Firestore;

const BOOK = 'A'.repeat(44), OTHER = 'B'.repeat(44);
store.set('sheetLinks/concertRoster__nyc', { spreadsheetId: BOOK, sheetId: 7, kind: 'concertRoster', concertId: 'nyc' });
store.set('sheetLinks/musicians__roster', { spreadsheetId: BOOK, sheetId: 9, kind: 'musicians' });
const linksBefore = JSON.stringify([...store]);

let t = 1_000_000;
const slept: number[] = [];
const passes: [string, number | null, string[]][] = [];
const ringIt = (body: unknown) => doorbell(db, body, async (id, tab, ids) => { passes.push([id, tab, ids]); },
  () => t, async ms => { slept.push(ms); t += ms; });

/* ── the gap arithmetic ── */
assert(passSlot(0, 1e12) === 1e12, 'no pass yet: now');
assert(passSlot(100, 100 + RING_GAP_MS) === 100 + RING_GAP_MS, 'a gap since the last pass: now');
assert(passSlot(100, 102) === 100 + RING_GAP_MS, 'inside the gap: at its end');
assert(passSlot(100 + RING_GAP_MS, 102) === null, 'a pass already booked for later covers this ring');

/* ── nothing for a workbook the Hub never registered ── */
let a = await ringIt({ spreadsheetId: OTHER, ids: ['pAda0000000000'] });
assert(a.status === 200 && a.body.linked === false && passes.length === 0 && writes === 0, 'an unregistered workbook: no pass, no write');
a = await ringIt({ spreadsheetId: BOOK, sheetId: 12345 });
assert(a.body.linked === false && passes.length === 0 && writes === 0, 'an unregistered tab of a registered workbook: no pass, no write');

/* ── it links nothing ── */
for (const action of ['connect', 'choices', 'anything']) {
  a = await ringIt({ action, spreadsheetId: BOOK, sheetId: 7, kind: 'schedule', season: '2026-27' });
  assert(a.status === 400 && /Personnel/.test(a.body.message ?? ''), `"${action}" is refused and points to the Hub`);
}
assert(passes.length === 0 && writes === 0 && JSON.stringify([...store]) === linksBefore, 'and writes no link');
assert((await ringIt({ spreadsheetId: 'short' })).status === 400 && (await ringIt({ spreadsheetId: BOOK, sheetId: -1 })).status === 400 && (await ringIt(null)).status === 400, 'a malformed ring is refused');

/* ── a registered tab: one pass, then the gap ── */
a = await ringIt({ spreadsheetId: BOOK, sheetId: 7, ids: ['pAda0000000000', 'x/y', 7] });
assert(a.body.linked === true && passes.length === 1 && passes[0][1] === 7 && passes[0][2].join() === 'pAda0000000000' && slept.length === 0, 'the first ring runs its pass now, with only well-formed Hub ids');
t += 1000;
a = await ringIt({ spreadsheetId: BOOK, sheetId: 7, ids: [] });
assert(passes.length === 2 && slept.at(-1) === RING_GAP_MS - 1000, 'a ring inside the gap waits for its end, then runs');
const before = passes.length, at = t;
t -= 3000; // a ring that arrived while that pass was still booked
a = await ringIt({ spreadsheetId: BOOK, sheetId: 7, ids: ['pBram000000000'] });
assert(passes.length === before && a.body.linked === true, 'a ring while a later pass is booked runs nothing more');
assert((store.get('sheetState/concertRoster__nyc')?.sheetAt as Record<string, number>)?.pBram000000000 === t, 'but notes the edited rows\' time, for a clash');
t = at;
a = await ringIt({ spreadsheetId: BOOK, ids: [] });
assert(passes.length === before + 1 && passes.at(-1)![1] === null, 'a whole-workbook ring has its own gap');

/* ── the door itself: no sign-in, no linking ── */
const index = readFileSync(new URL('./personnelIndex.ts', import.meta.url), 'utf8');
const door = index.slice(index.indexOf('export const sheetEdited'), index.indexOf('type Req ='));
assert(door.includes('doorbell(db, req.body') && !/bearer|Authorization|choices|connect|Access-Control/i.test(door.replace(/\/\*\*[\s\S]*?\*\//, '')), 'sheetEdited hands the body to doorbell(), reads no token and offers no linking');
const push = readFileSync(new URL('./sheetPush.ts', import.meta.url), 'utf8');
assert(!/export (async )?function (connectTab|connectChoices|doorbellCaller)\b|tokeninfo/i.test(push), 'nothing in sheetPush.ts links a tab or checks a Google token');
const script = readFileSync(new URL('../../docs/aiso-sheet-sync.gs', import.meta.url), 'utf8');
assert(script.startsWith('/** @OnlyCurrentDoc */') && !/getOAuthToken|Authorization|openByUrl/.test(script), 'the workbook script reaches only its own workbook and sends no Google token');

console.log('sheetDoorbell self-check: all pass');
