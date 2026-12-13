/**
 * Two people editing one announcement (#announcement-edits). The form
 * remembers the `updatedAt` of the copy it opened on; the save compares it
 * with the stored copy INSIDE a transaction, so a snapshot that was already
 * stale when the form opened cannot let a save write over someone else's.
 *
 * A transaction needs the server. A device that says it is offline saves the
 * plain update, which Firestore queues: a staff device keeps its offline
 * writes (#37). Online, the check either answers within CHECK_MS or the save
 * is refused with CHECK_FAILED, and is never followed by the plain update,
 * because a transaction that failed or ran late may still have written.
 * Zero imports, so the self-check runs it under plain Node.
 */

export const STALE_ANNOUNCEMENT =
  'Someone else changed or removed this announcement while you had it open. Reload the page to see it, then make your change.';

export const CHECK_FAILED = 'The Hub could not check for a newer edit. Try again.';

/** How long an online save waits for the check before it is refused. */
export const CHECK_MS = 10_000;

/** What the device says about its connection: only an explicit "offline" counts. */
export const deviceOnline = (): boolean => typeof navigator === 'undefined' || navigator.onLine !== false;

/** True when an edit is checked against the server (a transaction), so the
 *  form waits for the answer instead of closing on a queued write. */
export function checksWithServer(expected: number | null | undefined, online: boolean): boolean {
  return expected !== undefined && online;
}

/** True when the stored copy is still the one the form opened on. */
export function unchangedSince(stored: { updatedAt?: number } | undefined, expected: number | null): boolean {
  return !!stored && (stored.updatedAt ?? null) === expected;
}

export interface EditSteps {
  /** The plain update: sent now, or queued until the device is back online. */
  update: () => Promise<void>;
  /** Reads the stored copy in a transaction, writes only when `decide` says
   *  yes, and resolves with what it said. */
  transaction: (decide: (stored: { updatedAt?: number } | undefined) => boolean) => Promise<boolean>;
}

/**
 * Save one edit. `expected` undefined means no check (archive, restore);
 * null means the copy the form opened had never been edited.
 */
export async function saveAnnouncementEdit(
  steps: EditSteps, expected: number | null | undefined, online: boolean, checkMs = CHECK_MS,
): Promise<void> {
  if (expected === undefined || !checksWithServer(expected, online)) return steps.update();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let wrote: boolean;
  try {
    wrote = await Promise.race([
      steps.transaction(stored => unchangedSince(stored, expected)),
      new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error(CHECK_FAILED)), checkMs); }),
    ]);
  } catch {
    // Online, the check failed or did not answer in time (a dead network
    // leaves runTransaction waiting with no limit of its own). Refuse, and
    // never follow with the plain update: the transaction may have written.
    throw new Error(CHECK_FAILED);
  } finally {
    clearTimeout(timer);
  }
  if (!wrote) throw new Error(STALE_ANNOUNCEMENT);
}
