/**
 * The parts reader's device store (#parts-reader): the key a part lives
 * under, the "Updated" test, and that sign-out leaves no part behind. Run:
 *   node --experimental-strip-types src/director/member/partStore.selfcheck.ts
 * IndexedDB is a ~30-line in-memory stand-in below (Node has none); it keeps
 * databases by name, so deleteDatabase really drops what put wrote.
 */
import { readFileSync } from 'node:fs';
import { PARTS_DB, partFileName, partKey, isUpdated, getPart, listParts, putPart, clearParts, sha256Hex, rememberMember, rememberedMember, forgetMember, removalConfirmed, REFUSAL_GAP_MS } from './partStore.ts';

let failures = 0;
const check = (c: unknown, m: string) => { if (!c) { failures++; console.error(`  ✗ ${m}`); } };
const throws = (fn: () => unknown, m: string) => { try { fn(); check(false, m); } catch { /* expected */ } };

// ── Minimal localStorage (Node's own warns without a file) ──
const ls = new Map<string, string>();
(globalThis as Record<string, unknown>).localStorage = {
  getItem: (k: string) => ls.get(k) ?? null, setItem: (k: string, v: string) => { ls.set(k, v); }, removeItem: (k: string) => { ls.delete(k); },
};

// ── Minimal IndexedDB ──
const dbs = new Map<string, Map<string, unknown>>();
const req = <T>(fn: () => T) => {
  const r: Record<string, unknown> = {};
  queueMicrotask(() => { r.result = fn(); (r.onsuccess as () => void)?.(); });
  return r;
};
(globalThis as Record<string, unknown>).indexedDB = {
  open(name: string) {
    const fresh = !dbs.has(name);
    const rows = dbs.get(name) ?? new Map<string, unknown>();
    dbs.set(name, rows);
    const store = {
      get: (k: string) => req(() => rows.get(k)),
      getAll: () => req(() => [...rows.values()]),
      put: (v: { key: string }) => req(() => { rows.set(v.key, v); return v.key; }),
    };
    const db = { createObjectStore: () => store, transaction: () => ({ objectStore: () => store }), close() {} };
    const r: Record<string, unknown> = {};
    queueMicrotask(() => { r.result = db; if (fresh) (r.onupgradeneeded as () => void)?.(); (r.onsuccess as () => void)(); });
    return r;
  },
  deleteDatabase(name: string) { return req(() => { dbs.delete(name); }); },
};

// ── The key ──
check(partKey('uidA', 'members/parts/p1/Flute 2.pdf') === 'uidA|members/parts/p1/Flute 2.pdf', 'key is account + members path');
check(partKey('uidA', 'members/parts/p1/x.pdf') !== partKey('uidB', 'members/parts/p1/x.pdf'), 'two accounts never share a key');
throws(() => partKey('', 'members/parts/p1/x.pdf'), 'no account, no key');
throws(() => partKey('uidA', 'documents/x.pdf'), 'a public path is refused');
throws(() => partKey('uidA', 'members/parts/../signupSignedForms/x.pdf'), 'path traversal is refused');

// ── Updated ──
check(isUpdated({ sha256: 'aa' }, 'bb'), 'different hash is updated');
check(isUpdated({ sha256: 'aa' }, 'AA') === false, 'hash compare ignores case');
check(!isUpdated(undefined, 'bb'), 'nothing stored is not updated');
check(!isUpdated({ sha256: 'aa' }, ''), 'unknown current hash is not updated');
check(!isUpdated({ sha256: 'aa' }, 'aa'), 'same hash is not updated');

// ── Save file name ──
check(partFileName('Czardas', 'Violin 1') === 'Czardas - Violin 1.pdf', 'file name is "Piece - Part.pdf"');
check(partFileName('A Fifth: of / Beethoven', 'Vln 1?') === 'A Fifth of Beethoven - Vln 1.pdf', 'no path or colon characters');
check(partFileName('', '') === 'Part.pdf', 'never an empty name');

// ── Store, then sign-out ──
const bytes = new TextEncoder().encode('%PDF-1.7 sample');
const saved = await putPart('uidA', { path: 'members/parts/p1/Flute 2.pdf', label: 'Flute 2', pieceTitle: 'Overture', bytes });
check(saved.sha256 === await sha256Hex(bytes) && saved.sha256.length === 64, 'stored hash is the bytes\' sha256');
check((await getPart('uidA', 'members/parts/p1/Flute 2.pdf'))?.label === 'Flute 2', 'stored part reads back');
check(await getPart('uidB', 'members/parts/p1/Flute 2.pdf') === undefined, 'another account cannot read it');
check((await listParts('uidB')).length === 0 && (await listParts('uidA')).length === 1, 'list is per account');
await clearParts();
check(!dbs.has(PARTS_DB), 'sign-out deletes the whole parts database');
check(await getPart('uidA', 'members/parts/p1/Flute 2.pdf') === undefined, 'after sign-out the part is gone');

// ── The remembered player (an offline reopen before this device holds their entry) ──
check(!rememberedMember('uidA'), 'nobody is remembered on a fresh device');
rememberMember('uidA');
check(rememberedMember('uidA'), 'a granted player is remembered');
check(!rememberedMember('uidB') && !rememberedMember(''), 'only that sign-in account is remembered');
forgetMember();
check(!rememberedMember('uidA'), 'a refusal forgets the player');
rememberMember('uidA');
await clearParts();
check(!rememberedMember('uidA'), 'sign-out forgets the player with the parts');
// AuthGate: the mark is read in ONE place, the 8-second "no answer" timer
// (never in place of a refusal), set at a real grant, dropped when the Hub
// says there is no entry. All behind the personnel build switch.
const gate = readFileSync(new URL('../components/AuthGate.tsx', import.meta.url), 'utf8');
const timer = gate.slice(gate.indexOf('const failTimer = setTimeout('), gate.indexOf('}, 8000);'));
check(gate.split('rememberedMember(').length === 2 && timer.includes('__ORG_PERSONNEL__ && rememberedMember(user.uid)'),
  'AuthGate reads the remembered player only in its no-answer timer');
check(/if \(!snap\.exists\(\)\) \{ if \(__ORG_PERSONNEL__\) \{ forgetMember\(\); void clearParts\(\); \}/.test(gate),
  'AuthGate forgets the player, and clears their saved parts, when the server says there is no entry');

// A refused read clears a player's saved parts only once a fresh server read
// confirms the removal: App Check at a venue or a rules deploy landing
// mid-session refuses an active player too, right before a concert.
const refused = () => Promise.reject(Object.assign(new Error('refused'), { code: 'permission-denied' }));
const offline = () => Promise.reject(Object.assign(new Error('offline'), { code: 'unavailable' }));
const script = (...answers: Array<() => Promise<boolean>>) => { let i = 0; return () => answers[i++](); };
const waits: number[] = [];
const wait = async (ms: number) => { waits.push(ms); };
check(await removalConfirmed(script(() => Promise.resolve(false)), wait) === true, 'the server saying "no such entry" confirms a removal');
check(await removalConfirmed(script(refused, refused), wait) === true && waits.join() === String(REFUSAL_GAP_MS),
  'two refusals in a row, a few seconds apart, confirm a removal');
check(REFUSAL_GAP_MS >= 2000, 'the two refusals are seconds apart, not back to back');
check(await removalConfirmed(script(refused, () => Promise.resolve(true)), wait) === false, 'one refusal, then the entry is there: not removed');
check(await removalConfirmed(script(refused, offline), wait) === false, 'one refusal, then no signal: not removed');
check(await removalConfirmed(script(offline), wait) === false, 'no signal: not removed');
check(await removalConfirmed(script(() => Promise.resolve(true)), wait) === false, 'an entry that is there: not removed');
// The listener's refusal goes through that test; it never clears by itself.
const pwBranch = gate.slice(gate.indexOf("err.code === 'permission-denied'\n"), gate.indexOf('if (__ORG_PERSONNEL__\n          ? (err.code'));
check(/void removalConfirmed\(\(\) => getDocFromServer\(doc\(db!, 'directors', email\)\)\.then\(s => s\.exists\(\)\)\)\.then\(gone => \{\s*if \(cancelled\) return;\s*if \(!gone\) \{ fallBack\(\); return; \}\s*forgetMember\(\);\s*void clearParts\(\);/.test(pwBranch),
  'AuthGate clears a refused player\'s parts only after removalConfirmed, and otherwise shows "could not reach the Hub"');
check(pwBranch.split('clearParts(').length === 2 && pwBranch.split('forgetMember(').length === 2,
  'AuthGate\'s refusal branch clears and forgets in one place only');
check(/includes\('member'\)\) rememberMember\(user\.uid\); else forgetMember\(\);/.test(gate), 'AuthGate remembers a player only at a real member grant');

// Sign-out deletes the parts once the session has ENDED, never before the
// question: the player page asks and deletes nothing (playerPage.selfcheck.ts),
// and this listener is what clears, so a Cancel anywhere keeps them.
check(/u => \{\s*setUser\(u\);\s*if \(!u\) \{ void clearParts\(\); try \{ clearDrafts\(sessionStorage\); \}/.test(gate), 'AuthGate clears the parts, and the unsent message drafts, when the session ends');

if (failures) { console.error(`partStore self-check: ${failures} failed`); process.exit(1); }
console.log('partStore self-check OK');
