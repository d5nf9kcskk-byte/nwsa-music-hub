/**
 * Which local cache a page load gives Firestore — and why it is no longer
 * simply "always IndexedDB" (Sept 2026, the b815 incident).
 *
 * A student's iPhone failed one IndexedDB delete ("Failed to delete record
 * from object store" is WebKit's own message). The SDK cannot recover from a
 * request-level IndexedDB error: SimpleDbTransaction.abort() rejects with the
 * raw browser error, which is not an IndexedDbTransactionError, so the
 * retry-with-backoff path never sees it; after three transaction attempts the
 * async queue latches (AsyncQueueImpl.enqueueInternal records the failure) and
 * EVERY later Firestore call throws "INTERNAL ASSERTION FAILED: Unexpected
 * state (ID: b815)" until the page reloads. The Submit tap's addDoc was one of
 * those calls — after the 100 MB video had already landed in Storage, which is
 * where the Storage-orphan submissions came from.
 *
 * Three rules, pinned by firestoreCache.selfcheck.ts in the deploy workflow:
 *
 * 1. A public device gets the memory cache. Students and families need nothing
 *    offline, and a database the page never opens cannot fail.
 * 2. A staff device — this browser has completed an allowlisted sign-in, which
 *    AuthGate records in localStorage and sign-out forgets — keeps IndexedDB
 *    persistence, so a roll taken in a dead zone survives (#37).
 * 3. If the queue latches anyway, the page reloads ONCE into the memory cache
 *    for the rest of that tab's life (sessionStorage), so a broken IndexedDB
 *    costs a staff member one reload rather than the session. Never twice:
 *    a second latch in memory mode is not an IndexedDB problem, and a reload
 *    loop is worse than an error.
 */

/** localStorage: set on an allowlisted sign-in, removed on sign-out. */
export const STAFF_DEVICE_KEY = 'hub.staffDevice';
/** sessionStorage: this tab already latched once and fell back to memory. */
export const NO_PERSIST_KEY = 'hub.firestoreNoPersist';

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** A Web Storage area, or null where the accessor itself throws (some private
 *  modes) — which must count as "not a staff device". */
export function storageArea(kind: 'localStorage' | 'sessionStorage'): Store | null {
  try { return globalThis[kind] ?? null; } catch { return null; }
}

/** IndexedDB persistence only on a staff device, and only in a tab that can
 *  remember a fallback and has not already had to use it. Any storage error
 *  means memory. */
export function wantsPersistence(local: Store | null, session: Store | null): boolean {
  try {
    return local?.getItem(STAFF_DEVICE_KEY) === '1'
      && session !== null
      && session.getItem(NO_PERSIST_KEY) !== '1';
  } catch {
    return false;
  }
}

/** Firestore logs exactly one line at the moment its queue latches. */
export function isQueueLatch(message: string): boolean {
  return message.includes('INTERNAL UNHANDLED ERROR');
}

/** Arm the memory-cache fallback for this tab; true means "reload now".
 *  False when already armed (never reload twice) or when sessionStorage is
 *  unusable — a reload that cannot remember itself could loop. */
export function armNoPersistFallback(session: Store | null): boolean {
  try {
    if (!session || session.getItem(NO_PERSIST_KEY) === '1') return false;
    session.setItem(NO_PERSIST_KEY, '1');
    return true;
  } catch {
    return false;
  }
}

/**
 * Rule 4 (Oct 2026, the iPad incident): a persistent cache can also hang
 * WITHOUT an error. Multi-tab persistence shares one network connection
 * through IndexedDB, and iPad Safari freezes background tabs — with a pile of
 * Hub tabs open, the visible one rendered "No ensembles yet", no My Lessons,
 * and no load-error strip, until the other tabs were closed. A cache that has
 * not heard from the server after this long, in a VISIBLE tab, on a network
 * that answers, is stuck rather than offline: reload once into memory (the
 * same one-shot as rule 3). A dead zone stays on IndexedDB (#37), because
 * there the network probe fails.
 */
export const STUCK_CACHE_MS = 15_000;

export type StuckCacheVerdict = 'fine' | 'wait' | 'probe';

/** After STUCK_CACHE_MS: nothing to do, wait until the tab is visible again
 *  (a frozen timer firing on wake proves nothing), or probe the network. */
export function stuckCacheVerdict(heardFromServer: boolean, tabVisible: boolean): StuckCacheVerdict {
  if (heardFromServer) return 'fine';
  return tabVisible ? 'probe' : 'wait';
}

export function markStaffDevice(): void {
  try { storageArea('localStorage')?.setItem(STAFF_DEVICE_KEY, '1'); } catch { /* private mode */ }
}

export function forgetStaffDevice(): void {
  try { storageArea('localStorage')?.removeItem(STAFF_DEVICE_KEY); } catch { /* private mode */ }
}

/**
 * Sign-out's cache clear (audit S7). The browser can refuse it while another
 * Hub tab still holds the database, so it is tried once more after a short
 * wait, for a tab that was closing. False means the copy is still on this
 * device: the caller tells the person rather than swallowing it, because
 * after sign-out this device boots memory-only and nothing would ever clear
 * that copy on its own.
 */
export async function clearCacheWithRetry(clear: () => Promise<void>, waitMs = 1500): Promise<boolean> {
  for (let attempt = 1; ; attempt++) {
    try {
      await clear();
      return true;
    } catch {
      if (attempt === 2) return false;
      await new Promise(resolve => { setTimeout(resolve, waitMs); });
    }
  }
}

/** What went wrong at sign-out, step by step; empty when nothing did. */
export type SignOutProblem = 'signOut' | 'terminate' | 'clear';

/**
 * Sign-out's three steps, each tried even when an earlier one failed: the
 * saved copy holds grades and contacts, so a refused sign-out must not also
 * leave it on the device. The clear needs a closed database, so a failed
 * close skips it (and is reported as the close). With no saved copy (`fs`
 * absent) only the sign-out runs.
 */
export async function signOutSteps(steps: {
  signOut: () => Promise<void>;
  fs?: { terminate: () => Promise<void>; clear: () => Promise<void> };
  waitMs?: number;
}): Promise<SignOutProblem[]> {
  const problems: SignOutProblem[] = [];
  try { await steps.signOut(); } catch { problems.push('signOut'); }
  if (steps.fs) {
    let closed = true;
    try { await steps.fs.terminate(); } catch { closed = false; problems.push('terminate'); }
    if (closed && !(await clearCacheWithRetry(steps.fs.clear, steps.waitMs))) problems.push('clear');
  }
  return problems;
}

/** The words for a sign-out that did not finish, by cause; null when it did. */
export function signOutMessage(problems: SignOutProblem[]): string | null {
  const lines: string[] = [];
  if (problems.includes('signOut')) {
    lines.push('The Hub could not sign you out. Close every Hub tab, open the Hub again and tap Sign out once more.');
  }
  if (problems.includes('terminate')) {
    lines.push('The Hub could not close the copy of what you opened that it keeps on this device, so the copy is still here. Close every Hub tab, then sign in and sign out again to remove it.');
  } else if (problems.includes('clear')) {
    lines.push('This device still holds a saved copy of what you opened in the Hub. Another Hub tab or window is probably open. Close every Hub tab, then sign in and sign out again to remove it.');
  }
  return lines.length ? lines.join('\n\n') : null;
}
