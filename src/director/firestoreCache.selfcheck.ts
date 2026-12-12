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
  const local = pending();
  assert(fc.retryClearAtBoot(local, idb, 'nwsa-hub') && asked.join() === 'firestore/[DEFAULT]/nwsa-hub/main', 'the boot deletes the SDK\'s own database for this project');
  req.onblocked?.();
  req.onerror?.();
  assert(local.getItem(CLEAR_PENDING_KEY) === '1', 'a blocked or failed delete keeps the mark for the next boot');
  req.onsuccess?.();
  assert(local.getItem(CLEAR_PENDING_KEY) === null, 'a delete the browser confirms lifts the mark');
  asked.length = 0;
  assert(!fc.retryClearAtBoot(pending({ [STAFF_DEVICE_KEY]: '1' }), idb, 'nwsa-hub') && !fc.retryClearAtBoot(local, idb, 'nwsa-hub')
    && !fc.retryClearAtBoot(pending(), null, 'nwsa-hub') && !fc.retryClearAtBoot(pending(), idb, undefined) && asked.length === 0,
    'a staff device, no mark, no IndexedDB or no project: nothing is asked for');
  const throwing = { deleteDatabase: () => { throw new Error('SecurityError'); } };
  assert(!fc.retryClearAtBoot(pending(), throwing, 'nwsa-hub'), 'an IndexedDB that throws keeps the mark and the page boots');

  // The name is the SDK's: prefix "firestore/<key>/<project>/", key "[DEFAULT]", database "main".
  const { readdirSync, readFileSync } = await import('node:fs');
  const dist = new URL('../../node_modules/@firebase/firestore/dist/', import.meta.url);
  const sdk = readdirSync(dist).filter(f => /^common-.*\.esm\.js$/.test(f)).map(f => readFileSync(new URL(f, dist), 'utf8')).join('\n');
  assert(/"firestore\/"\s*\+\s*\w+\s*\+\s*"\/"\s*\+\s*\w+\s*\+\s*"\/"/.test(sdk) && /\w+\s*=\s*"main"/.test(sdk)
    && /_persistenceKey\s*=\s*\w+\?\.name\s*\|\|\s*"\[DEFAULT\]"/.test(sdk),
  'the installed Firestore SDK still names its saved copy firestore/[DEFAULT]/<project>/main');

  const boot = readFileSync(new URL('./firebase.ts', import.meta.url), 'utf8');
  assert(/if \(db\) retryClearAtBoot\(storageArea\('localStorage'\), typeof indexedDB === 'undefined' \? null : indexedDB, app\?\.options\.projectId\);/.test(boot)
    && !/clearIndexedDbPersistence/.test(boot),
  'the boot retries the delete through indexedDB, never the SDK queue');
  const gate = readFileSync(new URL('./components/AuthGate.tsx', import.meta.url), 'utf8');
  const out = gate.slice(gate.indexOf('async function handleSignOut()'));
  assert(out.indexOf('markClearPending();') > 0 && out.indexOf('markClearPending();') < out.indexOf('clearIndexedDbPersistence('),
    'sign-out sets the mark before it clears');
}

// 5. A silent hang is judged only in a visible tab, and only if the server
//    has never answered. (The network probe itself is in firebase.ts.)
assert(stuckCacheVerdict(true, true) === 'fine', 'a cache that heard from the server is never stuck');
assert(stuckCacheVerdict(true, false) === 'fine', 'a cache that heard from the server is never stuck');
assert(stuckCacheVerdict(false, false) === 'wait', 'a hidden tab must not be judged: its timers were frozen');
assert(stuckCacheVerdict(false, true) === 'probe', 'a visible tab with no server answer must check the network');

console.log('firestoreCache.selfcheck: ok');
