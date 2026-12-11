/**
 * Pins the Firestore cache policy (firestoreCache.ts): a public device never
 * opens IndexedDB, a staff device does, a tab that latched once stays on
 * memory, and the fallback reload can fire only once per tab. Breaking any of
 * these puts "INTERNAL ASSERTION FAILED (ID: b815)" back on a student's
 * Submit Video button.
 */
import {
  wantsPersistence, isQueueLatch, armNoPersistFallback, stuckCacheVerdict, clearCacheWithRetry,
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
  const gate = readFileSync(new URL('./components/AuthGate.tsx', import.meta.url), 'utf8');
  assert(/clearCacheWithRetry\(\(\) => clearIndexedDbPersistence\(/.test(gate), 'AuthGate signs out through clearCacheWithRetry');
  assert(/if \(cacheKept\) window\.alert\(/.test(gate), 'AuthGate tells the person when the copy was kept');
}

console.log('firestoreCache.selfcheck: ok');
