import { allWritten } from './recorder.ts';
import { clearTakes, listTakes, takesOwner } from './takeStore.ts';

/**
 * A player's own takes when they sign out (#reader-takes): said first, deleted
 * only once the session has really ended. AuthGate's `handleSignOut` is the one
 * caller, so every Sign out button asks. A sign-in that is merely lost never
 * comes here: a take cannot be fetched again.
 */
const LIMIT_MS = 4000;

/** `n` below zero: this device would not say. */
export const takesQuestion = (n: number): string => (n < 0
  ? 'Signing out deletes any recordings you made on this device. They cannot be brought back. Sign out?'
  : `Signing out deletes ${n === 1 ? 'the 1 recording' : `the ${n} recordings`} you made on this device. ${n === 1 ? 'It' : 'They'} cannot be brought back, so share ${n === 1 ? 'it' : 'any you want to keep'} first. Sign out?`);

export const TAKES_LEFT = 'You are signed out, but this device did not delete the recordings you made on it. Close every Hub tab, then sign in and sign out again to delete them.';

/** Asks when there are takes. Null: the player stays signed in. Otherwise what to run once they are signed out; false from it: some are still here. */
export async function askTakes(who: { email?: string | null }, ask: (words: string) => Promise<boolean>): Promise<(() => Promise<boolean>) | null> {
  const uid = takesOwner(who);
  // The newest take may still be on its way to the disk.
  await Promise.race([allWritten(), new Promise(r => { setTimeout(r, LIMIT_MS); })]);
  const upTo = Date.now(), n = await listTakes(uid, undefined, LIMIT_MS).then(l => l.length, () => -1);
  if (!n) return async () => true;
  if (!(await ask(takesQuestion(n)))) return null;
  // Only what the question counted: one made since, in another tab, was not in it.
  return () => clearTakes(uid, upTo, LIMIT_MS).then(() => true, () => false);
}
