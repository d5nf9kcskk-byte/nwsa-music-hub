/**
 * The standalone reader's personal account, its pure half
 * (docs/fair-copy/reader-standalone.md): who may have a library, what a
 * device keeps for whom, and the words a person reads. The screens are
 * ReaderSignIn.tsx and ReaderApp.tsx. Imports only the cache's key names
 * (firestoreCache.ts, which imports nothing); runs nothing at import.
 * Pinned by readerAccount.selfcheck.ts.
 */
import { CLEAR_PENDING_KEY, STAFF_DEVICE_KEY } from '../director/firestoreCache.ts';

/** localStorage: the address a sign-in link went to, so the link signs in on this device with no typing. */
export const LINK_EMAIL_KEY = 'reader.linkEmail';
/** localStorage: whose music this device keeps (an account id). */
export const DEVICE_OWNER_KEY = 'reader.owner';
/** localStorage: the kept PDFs of a person who left are not confirmed deleted yet; try again. */
export const PARTS_CLEAR_KEY = 'reader.partsClear';

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/**
 * Keep a copy of the lists and marks from the next opening (the staff
 * device mark, firestoreCache.ts), but never while the last person's copy is
 * still waiting to be deleted. The Hub's own markStaffDevice() lifts that
 * wait, which suits staff who share one cache; here it would hand the last
 * person's saved lists to the next. Only a delete the browser confirms at
 * the next opening lifts it, and the next sign-in event marks the device.
 * True when the device keeps a copy now.
 */
export function keepCopy(local: Store | null): boolean {
  try {
    if (!local || local.getItem(CLEAR_PENDING_KEY) === '1') return false;
    local.setItem(STAFF_DEVICE_KEY, '1');
    return true;
  } catch {
    return false;
  }
}

/**
 * A person has a library once the account's address is proven. Google says
 * so for its accounts, and a sign-in link proves it by arriving. The
 * reader's rules ask the same (`email_verified`), so an account this says no
 * to could read and write nothing anyway.
 */
export const mayHaveLibrary = (u: { uid: string; emailVerified: boolean } | null): boolean => !!u && !!u.uid && u.emailVerified === true;

/** An address a link can go to: no spaces, one @, a dot after it. Google checks it again. */
export const looksLikeEmail = (s: string): boolean => {
  const t = s.trim();
  return t.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(t);
};

/**
 * What this device does when the account on it changes. `clear`: the music
 * and lists it keeps belong to someone else now (or to nobody), so delete
 * them. `keep`: from the next opening, keep a copy of the lists and marks,
 * so they open with no signal.
 */
export function deviceStep(kept: string | null, now: string | null): { clear: boolean; keep: boolean } {
  return { clear: !!kept && kept !== now, keep: !!now };
}

/** Said to an account whose address is not proven: it can keep nothing here, and the rules would refuse it every read. */
export const NOT_PROVEN = 'This account\'s email address is not confirmed, so it cannot keep music here. Sign out, then sign in with Google or with a link sent to your email.';

/** The words for a sign-in that did not work, by Firebase's code. null: the person closed it, say nothing. */
export function signInWords(code: string): string | null {
  switch (code) {
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return null;
    case 'auth/popup-blocked':
      return 'Your browser blocked the Google window. Allow pop-ups for this site and try again.';
    case 'auth/invalid-email':
    case 'auth/missing-email':
      return 'That email address does not look right. Check it and try again.';
    case 'auth/invalid-action-code':
    case 'auth/expired-action-code':
      return 'That sign-in link has run out or was used already. Ask for a new one below.';
    case 'auth/too-many-requests':
    case 'auth/quota-exceeded':
      return 'Too many tries just now. Wait a while, then try again.';
    case 'auth/network-request-failed':
      return 'There is no internet connection. Connect, then try again.';
    case 'auth/user-disabled':
      return 'This account is switched off.';
    case 'auth/account-exists-with-different-credential':
      return 'This email address already signs in another way. Sign in that way.';
    default:
      return 'Sign-in did not work. Try again.';
  }
}

/** What went wrong at sign-out, step by step (firestoreCache.ts signOutSteps). */
export type SignOutProblem = 'signOut' | 'terminate' | 'clear';

/**
 * The words for a sign-out that did not finish; null when it did. The
 * reader's own (firestoreCache.ts's name a Hub). A copy left by a sign-out
 * that worked goes at the next opening (rule 5 there); one left while still
 * signed in is kept on purpose, so only the first line is said then.
 */
export function signOutWords(problems: readonly SignOutProblem[]): string | null {
  const lines: string[] = [];
  if (problems.includes('signOut')) lines.push('You could not be signed out. Close every tab of this app, open it again and tap Sign out once more.');
  else if (problems.includes('terminate') || problems.includes('clear')) {
    lines.push('This device still holds a copy of your lists. Close every tab of this app: the copy is removed the next time it opens.');
  }
  return lines.length ? lines.join('\n\n') : null;
}
