/**
 * The titles of kept YouTube videos on this device (#reader-youtube):
 *   node --experimental-strip-types src/director/member/videoTitles.selfcheck.ts
 */
import { readFileSync } from 'node:fs';
import { FRESH_MS, KEEP_MS, dropOldTitles, keptTitles, noteTitles, titlesOf, type Titled } from './videoTitles.ts';

let failed = 0;
const check = (ok: boolean, what: string) => { if (!ok) failed++; console.log(`  ${ok ? '✓' : '✗'} ${what}`); };
const ls = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => ls.get(k) ?? null, setItem: (k: string, v: string) => { ls.set(k, v); }, removeItem: (k: string) => { ls.delete(k); } };

const T = 1_800_000_000_000, KEY = 'hub.youtubeTitles', DAY = 864e5;
const A = 'aaaaaaaaaaa', B = 'bbbbbbbbbbb', ODD = 'constructor';
const asked: string[][] = [];
const ask = (all: Titled[]) => async (ids: string[]) => { asked.push(ids); return all.filter(v => ids.includes(v.id)); };
const down = async () => { throw new Error('no line'); };

check(KEEP_MS <= 7 * DAY && FRESH_MS < KEEP_MS, 'no title is kept past a week, and one is asked for again before that');
check(keptTitles(T).size === 0 && !keptTitles(T).has(ODD), 'nothing known on a fresh device');
let got = await titlesOf([A, B, ODD, A], ask([{ id: A, title: 'Largo' }, { id: ODD, title: 'Odd' }]), T);
check(got.get(A) === 'Largo' && got.get(ODD) === 'Odd' && got.get(B) === '' && asked.length === 1 && asked[0].join() === [A, B, ODD].join(), 'asked once for all of them; one YouTube no longer has is known to be gone');
await titlesOf([A, B], ask([]), T + FRESH_MS - 1);
check(asked.length === 1, 'not asked again while they are fresh');
got = await titlesOf([A], down, T + FRESH_MS);
check(got.get(A) === 'Largo', 'with no signal the one kept here still shows');
got = await titlesOf([A], ask([{ id: A, title: 'Largo, 2027' }]), T + FRESH_MS);
check(got.get(A) === 'Largo, 2027' && keptTitles(T + FRESH_MS).get(A) === 'Largo, 2027', 'and after three days YouTube\'s newest is shown');
check(keptTitles(T + KEEP_MS).get(A) === 'Largo, 2027' && !keptTitles(T + KEEP_MS).has(B) && !keptTitles(T + FRESH_MS + KEEP_MS).has(A), 'past a week a title is not shown, whatever the signal');
dropOldTitles(T + KEEP_MS);
check(!ls.get(KEY)!.includes('Odd') && ls.get(KEY)!.includes('2027'), 'a start of the Hub deletes the old ones only');
dropOldTitles(T + FRESH_MS + KEEP_MS);
check(!ls.has(KEY), 'and the last one takes the whole note with it');
noteTitles([{ id: A, title: 'Later' }], T + DAY);
check(!keptTitles(T).has(A), 'one dated ahead (a clock put right) is not trusted');
for (const bad of ['{', '{"a":1}', '[1,["x","y",1],["aaaaaaaaaaa",5,1]]', 'null']) { ls.set(KEY, bad); check(keptTitles(T).size === 0, `a damaged note is no title: ${bad}`); }
ls.clear(); asked.length = 0;
const many = Array.from({ length: 120 }, (_, i) => `v${String(i).padStart(10, '0')}`);
got = await titlesOf(many, ask(many.map(id => ({ id, title: id }))), T);
check(asked.map(a => a.length).join() === '50,50,20' && got.size === 120, 'fifty to a question');
ls.clear(); asked.length = 0;
await Promise.all([titlesOf([A], ask([{ id: A, title: 'Largo' }]), T), titlesOf([A, B], ask([{ id: B, title: 'Presto' }]), T)]);
check(asked.map(a => a.join()).join('|') === `${A}|${B}`, 'two lists at once: none is asked for twice');
await titlesOf([], down, T + KEEP_MS);
check(!ls.has(KEY) && asked.length === 2, 'a list with nothing to ask for deletes those past their week all the same');
const get = globalThis.localStorage;
(globalThis as { localStorage?: unknown }).localStorage = undefined;
check((await titlesOf([A], ask([{ id: A, title: 'Largo' }]), T)).get(A) === 'Largo', 'a device that keeps nothing is still told');
globalThis.localStorage = get;

const read = (f: string) => readFileSync(new URL(f, import.meta.url), 'utf8');
check(/__ORG_YOUTUBE__\) \{[^}]*removeItem\('hub\.youtubeTitles'\)/.test(read('./partStore.ts')), 'sign-out deletes them (partStore.ts)');
check(/if \(__ORG_YOUTUBE__ && u\) dropOldTitles\(\);/.test(read('../components/AuthGate.tsx')), 'every start of the Hub drops the old ones (AuthGate.tsx)');

console.log(failed ? `video titles self-check: ${failed} failure(s)` : 'video titles self-check: ok');
process.exit(failed ? 1 : 0);
