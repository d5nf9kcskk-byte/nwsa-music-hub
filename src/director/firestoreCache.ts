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
 *
 * Rules 4 (a silent hang) and 5 (a saved copy sign-out could not delete) are
 * further down, beside their code.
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

/**
 * Rule 5 (Dec 2026): a saved copy that sign-out could not delete is deleted at
 * the next boot. The browser refuses the delete while another Hub tab holds
 * the database, and after sign-out the device boots memory-only, so nothing
 * else would ever remove that copy of grades and contacts. Sign-out sets this
 * mark once the session is gone and BEFORE it clears (never on a sign-out
 * that was refused: that device is still a staff device); only a delete the
 * browser confirms, or a fresh staff sign-in, lifts it.
 */
export const CLEAR_PENDING_KEY = 'hub.cacheClearPending';

export function markClearPending(): void {
  try { storageArea('localStorage')?.setItem(CLEAR_PENDING_KEY, '1'); } catch { /* private mode */ }
}

/** The boot deletes the copy only on a device that is NOT a staff device: a
 *  staff device's cache is its offline roll (#37) and is never purged at boot,
 *  mark or no mark. Any storage error means no. */
export function clearPendingAtBoot(local: Store | null): boolean {
  try {
    return local?.getItem(CLEAR_PENDING_KEY) === '1' && local.getItem(STAFF_DEVICE_KEY) !== '1';
  } catch {
    return false;
  }
}

/** A tab that opens the saved copy holds this Web Lock for its whole life,
 *  so a boot in another tab can see the copy is open. A lock rather than a
 *  message over a BroadcastChannel: a frozen background tab (iPad Safari, the
 *  #ipad-many-tabs hang) still holds its lock but cannot answer a message. */
export const CACHE_OPEN_LOCK = 'hub.cacheOpen';

type Locks = Pick<LockManager, 'request' | 'query'>;

export function holdCacheOpen(locks: Locks | null | undefined): void {
  try {
    void locks?.request(CACHE_OPEN_LOCK, { mode: 'shared' }, () => new Promise<never>(() => {})).catch(() => {});
  } catch { /* no Web Locks: the boot below then never deletes */ }
}

/** The SDK's own name for the default app's saved copy
 *  (`indexedDbStoragePrefix` + "main"); the self-check reads it back out of
 *  the installed SDK, so an upgrade that renames it fails there. */
export const firestoreDbName = (projectId: string) => `firestore/[DEFAULT]/${projectId}/main`;

/**
 * Delete the saved copy at boot when `clearPendingAtBoot` says so. Straight
 * through `indexedDB`, never the SDK's `clearIndexedDbPersistence`: that one
 * runs on Firestore's own queue and does not answer while another tab blocks
 * it, so every read on the page would wait behind it.
 *
 * Never while another Hub tab has the copy open (`CACHE_OPEN_LOCK` held): a
 * delete there would wait in the browser's queue ahead of that tab's own
 * opens, and the SDK in that tab shuts its Firestore down when it sees one.
 * No Web Locks means no delete. A blocked delete (a tab opened it after the
 * check) leaves the mark and nothing waits on it; a failed one keeps the mark
 * for the next boot; only a delete the browser confirms lifts it. Never a
 * reload. Resolves true when a delete was asked for.
 */
export async function retryClearAtBoot(
  local: Store | null,
  idb: Pick<IDBFactory, 'deleteDatabase'> | null | undefined,
  projectId: string | undefined,
  locks: Locks | null | undefined,
): Promise<boolean> {
  // ponytail: no Web Locks (Safari before 15.4, and any other browser without
  // navigator.locks) means the copy sign-out could not delete stays on that
  // device. Upgrade: a BroadcastChannel ping that skips the delete when any
  // other Hub tab answers within a short wait, if such browsers matter.
  if (!idb || !projectId || !locks || !clearPendingAtBoot(local)) return false;
  try {
    const { held = [] } = await locks.query();
    if (held.some(l => l.name === CACHE_OPEN_LOCK)) return false;
    const req = idb.deleteDatabase(firestoreDbName(projectId));
    req.onsuccess = () => { try { local?.removeItem(CLEAR_PENDING_KEY); } catch { /* kept for the next boot */ } };
    // ponytail: a delete cannot be withdrawn, so a tab that opened the copy
    // between the check and here still meets it; the lock makes that window tiny.
    req.onblocked = () => { /* the mark stays; nothing waits on this */ };
    return true;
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
  try {
    storageArea('localStorage')?.setItem(STAFF_DEVICE_KEY, '1');
    // A staff device keeps its copy on purpose (rule 5 never purges one).
    storageArea('localStorage')?.removeItem(CLEAR_PENDING_KEY);
  } catch { /* private mode */ }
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
 * absent) only the sign-out runs. Rule 5: `markPending` runs once the
 * session is gone and before the clear, never after a refused sign-out.
 */
export async function signOutSteps(steps: {
  signOut: () => Promise<void>;
  fs?: { markPending: () => void; terminate: () => Promise<void>; clear: () => Promise<void> };
  waitMs?: number;
}): Promise<SignOutProblem[]> {
  const problems: SignOutProblem[] = [];
  try { await steps.signOut(); } catch { problems.push('signOut'); }
  if (steps.fs) {
    if (!problems.includes('signOut')) steps.fs.markPending();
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
