/**
 * Pins the Firestore cache policy (firestoreCache.ts): a public device never
 * opens IndexedDB, a staff device does, a tab that latched once stays on
 * memory, and the fallback reload can fire only once per tab. Breaking any of
 * these puts "INTERNAL ASSERTION FAILED (ID: b815)" back on a student's
 * Submit Video button.
 */
import {
  wantsPersistence, isQueueLatch, armNoPersistFallback, stuckCacheVerdict, clearCacheWithRetry, signOutSteps, signOutMessage,
  STAFF_DEVICE_KEY, NO_PERSIST_KEY,
} from './firestoreCache';
import { readFileSync } from 'node:fs';

function assert(cond: unknown, msg: string): void {
  if (!cond) throw new Error(msg);
}

/** An in-memory Web Storage area. */
function store(init: Record<string, string> = {}) {
  const m = new Map(Object.entries(init));
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => { m.set(k, v); },
    removeItem: (k: string) => { m.delete(k); },
  };
}
/** Storage whose accessors throw (some private modes). */
const broken = {
  getItem: (): string | null => { throw new Error('SecurityError'); },
  setItem: (): void => { throw new Error('SecurityError'); },
  removeItem: (): void => { throw new Error('SecurityError'); },
};
const staff = () => store({ [STAFF_DEVICE_KEY]: '1' });

// 1. Public devices: memory, whatever the storage situation.
assert(!wantsPersistence(store(), store()), 'a fresh browser must not open IndexedDB');
assert(!wantsPersistence(null, null), 'no storage at all must mean memory');
assert(!wantsPersistence(broken, broken), 'throwing storage must mean memory');

// 2. Staff devices: IndexedDB — unless this tab cannot remember a fallback,
//    or already had to use one.
assert(wantsPersistence(staff(), store()), 'a staff device must persist');
assert(!wantsPersistence(staff(), store({ [NO_PERSIST_KEY]: '1' })), 'a tab that latched must stay on memory');
assert(!wantsPersistence(staff(), null), 'staff without sessionStorage must mean memory (no fallback possible)');
assert(!wantsPersistence(staff(), broken), 'staff with throwing sessionStorage must mean memory');

// 3. The latch signal is the SDK's one log line, not any error.
assert(isQueueLatch('Firestore (12.15.0): INTERNAL UNHANDLED ERROR:  Failed to delete record from object store'),
  'the latch line must be recognised');
assert(!isQueueLatch('Firestore (12.15.0): Error enabling indexeddb persistence. Falling back to memory persistence.'),
  'an ordinary error must not reload the page');

// 4. The fallback reload fires once per tab, and never without storage to remember it.
const session = store();
assert(armNoPersistFallback(session), 'first latch must arm the fallback');
assert(session.getItem(NO_PERSIST_KEY) === '1', 'arming must mark the tab');
assert(!armNoPersistFallback(session), 'second latch must not reload again');
assert(!armNoPersistFallback(null), 'no sessionStorage must mean no reload (it could loop)');
assert(!armNoPersistFallback(broken), 'throwing sessionStorage must mean no reload');

// 4b. Rule 5: a saved copy sign-out could not delete is deleted at the next
//     boot of a device that is not a staff device, outside the SDK, and the
//     mark goes only when the browser confirms the delete.
{
  const fc = await import('./firestoreCache');
  const { CLEAR_PENDING_KEY } = fc;
  const pending = (more: Record<string, string> = {}) => store({ [CLEAR_PENDING_KEY]: '1', ...more });
  assert(fc.clearPendingAtBoot(pending()), 'a signed-out device with the mark deletes the copy at boot');
  assert(!fc.clearPendingAtBoot(pending({ [STAFF_DEVICE_KEY]: '1' })), 'a staff device is never purged at boot, mark or no mark');
  assert(!fc.clearPendingAtBoot(store()) && !fc.clearPendingAtBoot(null) && !fc.clearPendingAtBoot(broken), 'no mark, or no storage: nothing is deleted');

  type Req = { onsuccess: null | (() => void); onerror: null | (() => void); onblocked: null | (() => void) };
  const asked: string[] = [];
  let req: Req = { onsuccess: null, onerror: null, onblocked: null };
  const idb = { deleteDatabase: (name: string) => { asked.push(name); req = { onsuccess: null, onerror: null, onblocked: null }; return req as unknown as IDBOpenDBRequest; } };
  // Web Locks as the boot sees them: `open` lists the locks other tabs hold.
  const locksWith = (...open: string[]) => ({
    request: (() => Promise.resolve()) as unknown as LockManager['request'],
    query: async () => ({ held: open.map(name => ({ name, mode: 'shared' as LockMode })), pending: [] }),
  });
  const noTab = locksWith();
  const local = pending();
  assert(await fc.retryClearAtBoot(local, idb, 'nwsa-hub', noTab) && asked.join() === 'firestore/[DEFAULT]/nwsa-hub/main', 'the boot deletes the SDK\'s own database for this project');
  assert(typeof req.onblocked === 'function', 'a blocked delete is answered, so nothing waits on it');
  req.onblocked?.();
  req.onerror?.();
  assert(local.getItem(CLEAR_PENDING_KEY) === '1', 'a blocked or failed delete keeps the mark for the next boot');
  req.onsuccess?.();
  assert(local.getItem(CLEAR_PENDING_KEY) === null, 'a delete the browser confirms lifts the mark');
  asked.length = 0;
  const open = pending();
  assert(!(await fc.retryClearAtBoot(open, idb, 'nwsa-hub', locksWith(fc.CACHE_OPEN_LOCK))) && asked.length === 0 && open.getItem(CLEAR_PENDING_KEY) === '1',
    'another Hub tab with the saved copy open: no delete is asked for, and the mark stays');
  assert(!(await fc.retryClearAtBoot(pending(), idb, 'nwsa-hub', null)) && asked.length === 0, 'no Web Locks: no delete');
  const queryFails = { request: noTab.request, query: () => Promise.reject(new Error('SecurityError')) };
  assert(!(await fc.retryClearAtBoot(pending(), idb, 'nwsa-hub', queryFails)) && asked.length === 0, 'a lock query that fails: no delete');
  assert(!(await fc.retryClearAtBoot(pending({ [STAFF_DEVICE_KEY]: '1' }), idb, 'nwsa-hub', noTab)) && !(await fc.retryClearAtBoot(local, idb, 'nwsa-hub', noTab))
    && !(await fc.retryClearAtBoot(pending(), null, 'nwsa-hub', noTab)) && !(await fc.retryClearAtBoot(pending(), idb, undefined, noTab)) && asked.length === 0,
    'a staff device, no mark, no IndexedDB or no project: nothing is asked for');
  const throwing = { deleteDatabase: () => { throw new Error('SecurityError'); } };
  assert(!(await fc.retryClearAtBoot(pending(), throwing, 'nwsa-hub', noTab)), 'an IndexedDB that throws keeps the mark and the page boots');

  // A tab that keeps the copy holds the lock for its whole life, shared.
  const taken: { name: string; mode?: string; held?: Promise<unknown> }[] = [];
  fc.holdCacheOpen({
    request: ((name: string, opts: LockOptions, cb: () => Promise<unknown>) => { taken.push({ name, mode: opts.mode, held: cb() }); return new Promise(() => {}); }) as unknown as LockManager['request'],
    query: noTab.query,
  });
  let released = false;
  void taken[0]?.held?.then(() => { released = true; });
  await new Promise(r => { setTimeout(r, 0); });
  assert(taken.length === 1 && taken[0].name === fc.CACHE_OPEN_LOCK && taken[0].mode === 'shared' && !released, 'a tab that keeps the copy holds the open lock until it closes');
  fc.holdCacheOpen(null);
  fc.holdCacheOpen({ request: (() => { throw new Error('no'); }) as unknown as LockManager['request'], query: noTab.query });

  // A fresh staff sign-in lifts the mark: a staff device keeps its copy.
  const prevLocal = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const ls = pending();
  Object.defineProperty(globalThis, 'localStorage', { value: ls, configurable: true });
  try {
    fc.markStaffDevice();
    assert(ls.getItem(STAFF_DEVICE_KEY) === '1' && ls.getItem(CLEAR_PENDING_KEY) === null, 'marking a staff device lifts the clear mark');
  } finally {
    if (prevLocal) Object.defineProperty(globalThis, 'localStorage', prevLocal);
    else delete (globalThis as { localStorage?: unknown }).localStorage;
  }

  // The name is the SDK's: the prefix builder "firestore/<key>/<project>/",
  // which clearPersistence joins to the constant "main"; key "[DEFAULT]".
  const { readdirSync, readFileSync } = await import('node:fs');
  const dist = new URL('../../node_modules/@firebase/firestore/dist/', import.meta.url);
  const sdk = readdirSync(dist).filter(f => /^common-.*\.esm\.js$/.test(f)).map(f => readFileSync(new URL(f, dist), 'utf8')).join('\n');
  const mainName = /function __PRIVATE_indexedDbClearPersistence\(\w+\)\s*\{[^}]*?const \w+ = \w+ \+ (\w+);[^]*?\}\(__PRIVATE_indexedDbStoragePrefix\(\w+\._databaseId, \w+\._persistenceKey\)\)/.exec(sdk)?.[1];
  assert(/"firestore\/"\s*\+\s*\w+\s*\+\s*"\/"\s*\+\s*\w+\s*\+\s*"\/"/.test(sdk)
    && !!mainName && new RegExp(`\\b${mainName} = "main"`).test(sdk)
    && /_persistenceKey\s*=\s*\w+\?\.name\s*\|\|\s*"\[DEFAULT\]"/.test(sdk),
  'the installed Firestore SDK still names its saved copy firestore/[DEFAULT]/<project>/main');

  const boot = readFileSync(new URL('./firebase.ts', import.meta.url), 'utf8');
  assert(/if \(db && persisting\) holdCacheOpen\(webLocks\);\s*if \(db\) void retryClearAtBoot\(storageArea\('localStorage'\), typeof indexedDB === 'undefined' \? null : indexedDB, app\?\.options\.projectId, webLocks\);/.test(boot)
    && /const webLocks = typeof navigator === 'undefined' \? undefined : navigator\.locks;/.test(boot)
    && !/clearIndexedDbPersistence/.test(boot),
  'the boot holds the lock where it keeps the copy, and retries the delete through indexedDB, never the SDK queue');
  const fcSrc = readFileSync(new URL('./firestoreCache.ts', import.meta.url), 'utf8');
  const retry = fcSrc.slice(fcSrc.indexOf('export async function retryClearAtBoot('), fcSrc.indexOf('/** Firestore logs exactly one line'));
  assert(retry.length > 0 && !/reload/.test(retry.replace(/\/\/.*|\/\*[^]*?\*\//g, '')), 'the boot delete never reloads the page');
  const gate = readFileSync(new URL('./components/AuthGate.tsx', import.meta.url), 'utf8');
  const out = gate.slice(gate.indexOf('async function handleSignOut()'));
  const at = (t: string) => out.indexOf(t);
  assert(at('markPending: markClearPending,') > at('signOut: () => signOut(a),') && at('signOut: () => signOut(a),') > 0
    && at('markPending: markClearPending,') < at('clearIndexedDbPersistence(') && out.split('markClearPending').length === 2,
    'sign-out hands the clear mark to signOutSteps beside the clear, nowhere else');
  assert(/signedOut = !problems\.includes\('signOut'\);/.test(out) && /finally \{[^}]*?if \(signedOut\) forgetStaffDevice\(\);/.test(out)
    && out.split('forgetStaffDevice()').length === 2,
    'a refused sign-out keeps the staff mark: the device is forgotten only once the session is gone');
}

// 5. A silent hang is judged only in a visible tab, and only if the server
//    has never answered. (The network probe itself is in firebase.ts.)
assert(stuckCacheVerdict(true, true) === 'fine', 'a cache that heard from the server is never stuck');
assert(stuckCacheVerdict(true, false) === 'fine', 'a cache that heard from the server is never stuck');
assert(stuckCacheVerdict(false, false) === 'wait', 'a hidden tab must not be judged: its timers were frozen');
assert(stuckCacheVerdict(false, true) === 'probe', 'a visible tab with no server answer must check the network');

// 6. Sign-out's cache clear is tried twice, then reported, never swallowed.
{
  let calls = 0;
  const failing = () => { calls++; return Promise.reject(new Error('failed-precondition')); };
  assert(!(await clearCacheWithRetry(failing, 0)) && calls === 2, 'a refused clear is tried once more, then reported as kept');
  let second = 0;
  assert(await clearCacheWithRetry(() => (++second === 1 ? Promise.reject(new Error('busy')) : Promise.resolve()), 0) && second === 2,
    'a clear that works on the second try counts as cleared');
  let once = 0;
  assert(await clearCacheWithRetry(() => { once++; return Promise.resolve(); }, 0) && once === 1, 'a clear that works is not repeated');

  // Every step is tried, each failure is reported by its cause, and the copy
  // is called kept only after a clear was tried and refused.
  const ok = () => Promise.resolve();
  const no = () => Promise.reject(new Error('refused'));
  const ran: string[] = [];
  const log = (name: string, f: () => Promise<void>) => () => { ran.push(name); return f(); };
  const mark = () => { ran.push('mark'); };
  assert((await signOutSteps({ signOut: log('signOut', ok), fs: { markPending: mark, terminate: log('terminate', ok), clear: log('clear', ok) }, waitMs: 0 })).length === 0
    && ran.join() === 'signOut,mark,terminate,clear', 'a clean sign-out reports nothing, and sets the clear mark after the sign-out and before the clear');
  ran.length = 0;
  assert(signOutMessage([]) === null, 'a clean sign-out shows no message');
  assert((await signOutSteps({ signOut: ok })).length === 0, 'with no saved copy, only the sign-out runs');
  let p = await signOutSteps({ signOut: log('signOut', no), fs: { markPending: mark, terminate: log('terminate', ok), clear: log('clear', ok) }, waitMs: 0 });
  assert(p.join() === 'signOut' && ran.join() === 'signOut,terminate,clear', 'a refused sign-out still clears the saved copy, sets no clear mark, and is the only problem reported');
  const msgSignOut = signOutMessage(p)!;
  assert(/could not sign you out/.test(msgSignOut) && !/saved copy|copy is still/.test(msgSignOut), 'a refused sign-out is not reported as a kept copy');
  ran.length = 0;
  p = await signOutSteps({ signOut: ok, fs: { markPending: mark, terminate: log('terminate', no), clear: log('clear', ok) }, waitMs: 0 });
  assert(p.join() === 'terminate' && ran.join() === 'mark,terminate', 'a failed close skips the clear and is reported as the close');
  assert(/could not close/.test(signOutMessage(p)!) && !/could not sign you out/.test(signOutMessage(p)!), 'a failed close is worded as a close');
  p = await signOutSteps({ signOut: ok, fs: { markPending: () => {}, terminate: ok, clear: no }, waitMs: 0 });
  assert(p.join() === 'clear' && /Another Hub tab/.test(signOutMessage(p)!), 'a refused clear (twice) is reported as a kept copy');
  p = await signOutSteps({ signOut: no, fs: { markPending: () => {}, terminate: ok, clear: no }, waitMs: 0 });
  assert(p.join() === 'signOut,clear' && /could not sign you out[\s\S]*Another Hub tab/.test(signOutMessage(p)!), 'two failures name both causes');
  const gate = readFileSync(new URL('./components/AuthGate.tsx', import.meta.url), 'utf8');
  assert(/const fs = db, a = auth;\s*const problems = await signOutSteps\(\{\s*signOut: \(\) => signOut\(a\),\s*fs: fs \? \{ markPending: markClearPending, terminate: \(\) => terminate\(fs\), clear: \(\) => clearIndexedDbPersistence\(fs\) \}/.test(gate)
    && /problem = signOutMessage\(problems\);/.test(gate),
    'AuthGate signs out through signOutSteps, with the real sign-out, clear mark, close and clear');
  assert(/if \(problem\) await tell\(problem\);\s*window\.location\.reload\(\);/.test(gate), 'AuthGate tells the person what did not finish');
}

console.log('firestoreCache.selfcheck: ok');
