import { deleteUser, getAdditionalUserInfo, unlink } from 'firebase/auth';
import type { User, UserCredential } from 'firebase/auth';
import type { Director } from './hooks/useDirectors';

/**
 * "Connect Google Drive" for someone who signs in by password
 * (#password-sign-in). useGoogleDrive.ts opens the pop-up; this file says when
 * it runs on a throwaway sign-in, and puts the accounts back afterwards.
 */

/** The account the Hub knows by password alone, when that is the signed-in person's. */
let passwordOnly: string | undefined;

/** AuthGate hands over the signed-in person's own entry each time it changes. */
export function noteEntryForDrive(entry: Pick<Director, 'googleSub' | 'passwordSet' | 'boundUid'>): void {
  passwordOnly = entry.passwordSet === true && !entry.googleSub ? entry.boundUid : undefined;
}

/**
 * On a sign-in of its own, or on the Hub's? The entry comes first: one that
 * names no Google identity means the Hub knows this person by password alone,
 * whatever their account carries at the moment.
 */
export function drivePopupApart(user: User | null): boolean {
  return user?.uid === passwordOnly || !user?.providerData.some(p => p.providerId === 'google.com');
}

/**
 * Leave the sign-in accounts as they were before the throwaway sign-in: the
 * Hub account keeps the ways in it had, and an account the pop-up itself made
 * is deleted. One that was there already is left alone.
 */
export async function putBackSignIns(popup: UserCredential, hubUid: string): Promise<void> {
  if (popup.user.uid === hubUid) await unlink(popup.user, 'google.com');
  else if (getAdditionalUserInfo(popup)?.isNewUser) await deleteUser(popup.user);
}
