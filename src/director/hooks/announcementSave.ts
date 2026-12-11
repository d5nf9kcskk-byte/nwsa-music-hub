/**
 * Two people editing one announcement (#announcement-edits). The form
 * remembers the `updatedAt` of the copy it opened on; the save compares it
 * with the stored copy INSIDE a transaction, so a snapshot that was already
 * stale when the form opened cannot let a save write over someone else's.
 *
 * A transaction needs the server, so a device that is offline (or loses the
 * connection mid-save) falls back to the plain update, which Firestore
 * queues: a staff device keeps its offline writes (#37). Zero imports, so the
 * self-check runs it under plain Node.
 */

export const STALE_ANNOUNCEMENT =
  'Someone else changed or removed this announcement while you had it open. Reload the page to see it, then make your change.';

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
export async function saveAnnouncementEdit(steps: EditSteps, expected: number | null | undefined, online: boolean): Promise<void> {
  if (expected === undefined || !online) return steps.update();
  let wrote: boolean;
  try {
    wrote = await steps.transaction(stored => unchangedSince(stored, expected));
  } catch (e) {
    // The connection went while the transaction ran: nothing was written, so
    // queue the plain update as an offline device would.
    if ((e as { code?: string } | null)?.code === 'unavailable') return steps.update();
    throw e;
  }
  if (!wrote) throw new Error(STALE_ANNOUNCEMENT);
}
