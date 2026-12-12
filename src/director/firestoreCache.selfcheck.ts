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
  assert((await signOutSteps({ signOut: ok, fs: { terminate: ok, clear: ok }, waitMs: 0 })).length === 0, 'a clean sign-out reports nothing');
  assert(signOutMessage([]) === null, 'a clean sign-out shows no message');
  assert((await signOutSteps({ signOut: ok })).length === 0, 'with no saved copy, only the sign-out runs');
  let p = await signOutSteps({ signOut: log('signOut', no), fs: { terminate: log('terminate', ok), clear: log('clear', ok) }, waitMs: 0 });
  assert(p.join() === 'signOut' && ran.join() === 'signOut,terminate,clear', 'a refused sign-out still clears the saved copy, and is the only problem reported');
  const msgSignOut = signOutMessage(p)!;
  assert(/could not sign you out/.test(msgSignOut) && !/saved copy|copy is still/.test(msgSignOut), 'a refused sign-out is not reported as a kept copy');
  ran.length = 0;
  p = await signOutSteps({ signOut: ok, fs: { terminate: log('terminate', no), clear: log('clear', ok) }, waitMs: 0 });
  assert(p.join() === 'terminate' && ran.join() === 'terminate', 'a failed close skips the clear and is reported as the close');
  assert(/could not close/.test(signOutMessage(p)!) && !/could not sign you out/.test(signOutMessage(p)!), 'a failed close is worded as a close');
  p = await signOutSteps({ signOut: ok, fs: { terminate: ok, clear: no }, waitMs: 0 });
  assert(p.join() === 'clear' && /Another Hub tab/.test(signOutMessage(p)!), 'a refused clear (twice) is reported as a kept copy');
  p = await signOutSteps({ signOut: no, fs: { terminate: ok, clear: no }, waitMs: 0 });
  assert(p.join() === 'signOut,clear' && /could not sign you out[\s\S]*Another Hub tab/.test(signOutMessage(p)!), 'two failures name both causes');
  const gate = readFileSync(new URL('./components/AuthGate.tsx', import.meta.url), 'utf8');
  assert(/const fs = db, a = auth;\s*problem = signOutMessage\(await signOutSteps\(\{\s*signOut: \(\) => signOut\(a\),\s*fs: fs \? \{ terminate: \(\) => terminate\(fs\), clear: \(\) => clearIndexedDbPersistence\(fs\) \}/.test(gate),
    'AuthGate signs out through signOutSteps, with the real sign-out, close and clear');
  assert(/if \(problem\) window\.alert\(problem\)/.test(gate), 'AuthGate tells the person what did not finish');
}

console.log('firestoreCache.selfcheck: ok');
