/**
 * Pins the Firestore cache policy (firestoreCache.ts): a public device never
 * opens IndexedDB, a staff device does, a tab that latched once stays on
 * memory, and the fallback reload can fire only once per tab. Breaking any of
 * these puts "INTERNAL ASSERTION FAILED (ID: b815)" back on a student's
 * Submit Video button.
 */
import {
  wantsPersistence, isQueueLatch, armNoPersistFallback, stuckCacheVerdict,
  STAFF_DEVICE_KEY, NO_PERSIST_KEY,
} from './firestoreCache';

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
  assert(at('markClearPending();') > at('await signOut(auth);') && at('await signOut(auth);') > 0
    && at('markClearPending();') < at('clearIndexedDbPersistence(') && out.split('markClearPending();').length === 2,
    'sign-out sets the clear mark once the session is gone and before it clears, nowhere else');
  assert(/await signOut\(auth\);\s*signedOut = true;/.test(out) && /finally \{[^}]*?if \(signedOut\) forgetStaffDevice\(\);/.test(out)
    && out.split('forgetStaffDevice()').length === 2,
    'a refused sign-out keeps the staff mark: the device is forgotten only once the session is gone');
}

// 5. A silent hang is judged only in a visible tab, and only if the server
//    has never answered. (The network probe itself is in firebase.ts.)
assert(stuckCacheVerdict(true, true) === 'fine', 'a cache that heard from the server is never stuck');
assert(stuckCacheVerdict(true, false) === 'fine', 'a cache that heard from the server is never stuck');
assert(stuckCacheVerdict(false, false) === 'wait', 'a hidden tab must not be judged: its timers were frozen');
assert(stuckCacheVerdict(false, true) === 'probe', 'a visible tab with no server answer must check the network');

console.log('firestoreCache.selfcheck: ok');
