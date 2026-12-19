/**
 * Delete my account (docs/fair-copy/reader-standalone.md): everything the
 * standalone reader keeps for one person, then their sign-in itself. Called
 * by the reader's own function (readerIndex.ts, step `deleteAccount`) for
 * the account that asks, and for no other.
 *
 * In the order that leaves nothing behind: first a marker (`deleted/{uid}`,
 * the account id and the time, nothing else) that the reader's rules read,
 * and the account's sign-ins revoked, so neither another device still
 * signed in nor an offline queue puts anything back, and no new ticket is
 * given; then each piece's record (it is
 * an upload's ticket: while it stands, bytes can still land), its bytes and
 * the marks on it (memberLibrary.ts `gone`, as a single delete does); then
 * everything left under the person's folders and lists, whatever it is; the
 * sign-in last. A failure part way leaves the sign-in, so the person can ask
 * again and the rest is finished then.
 *
 * Asked for with a sign-in no older than RECENT_SIGN_IN_MS, as Firebase asks
 * before an account is deleted: a phone left signed in on a music stand
 * cannot delete a library by a stranger's tap.
 */
import type { Firestore } from 'firebase-admin/firestore';
import { gone, type LibraryBucket } from './memberLibrary.ts';
import { libraryPath } from '../../src/shared/library.ts';
import { audioPath } from '../../src/shared/libraryAudio.ts';
import { markImagePath } from '../../src/director/member/markings.ts';

export const RECENT_SIGN_IN_MS = 10 * 60 * 1000;
export const SIGN_IN_AGAIN = 'To delete your account, sign out and sign in again, then delete it within ten minutes.';

/** The bucket's own folder delete, beside the one-file calls memberLibrary needs. */
export type FolderBucket = LibraryBucket & { deleteFiles(query: { prefix: string }): Promise<unknown> };
/** The two calls to the sign-in service. */
export type Accounts = { revokeRefreshTokens(uid: string): Promise<unknown>; deleteUser(uid: string): Promise<unknown> };

/** Was this sign-in recent enough to delete an account? `authTime` is the token's auth_time, in seconds. */
export const recentSignIn = (authTime: unknown, now = Date.now()): boolean =>
  typeof authTime === 'number' && Number.isFinite(authTime) && now - authTime * 1000 <= RECENT_SIGN_IN_MS && authTime * 1000 <= now + 60_000;

/** Every folder that holds one person's bytes: their pieces, recordings and pictures. */
export const personFolders = (uid: string): string[] => [libraryPath(uid, ''), audioPath(uid, ''), markImagePath(uid, '')];

export async function deleteAccount(db: Firestore, bucket: FolderBucket, accounts: Accounts, uid: string): Promise<void> {
  if (!/^[A-Za-z0-9]{1,128}$/.test(uid)) throw new Error('not an account id');
  await db.doc(`deleted/${uid}`).set({ at: Date.now() });
  await accounts.revokeRefreshTokens(uid);
  for (const f of await db.collection(`library/${uid}/files`).listDocuments()) await gone(db, bucket, uid, f.id);
  for (const prefix of personFolders(uid)) await bucket.deleteFiles({ prefix });
  await db.recursiveDelete(db.doc(`library/${uid}`));
  await db.recursiveDelete(db.doc(`markings/${uid}`));
  await accounts.deleteUser(uid);
}
