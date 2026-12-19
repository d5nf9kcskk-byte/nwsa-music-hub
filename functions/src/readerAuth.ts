/**
 * The ways into the standalone reader (docs/fair-copy/reader-standalone.md):
 * Google, and a link sent to the address. Nothing else, passwords least of
 * all. Firebase's email link needs its Email/Password setting on, and that
 * setting also lets anyone make a password account for any address: made
 * before its owner ever signs in, it would be the account the owner's link
 * then opens, and its password would open their library. The access rules
 * cannot tell the two apart (both are a "password" sign-in), so the reader's
 * blocking functions (readerIndex.ts) refuse every other way before an
 * account is made or opened. Pure: no Firebase here. Pinned by
 * readerLibrary.selfcheck.ts.
 */

/** The sign-in methods the reader takes, as Firebase names them in a blocking event. */
export const READER_SIGN_INS: readonly string[] = ['google.com', 'emailLink'];

/** The method a blocking event names: the end of its type ("...user.beforeCreate:password"). None: ''. */
export const signInMethod = (eventType: unknown): string =>
  typeof eventType === 'string' && eventType.includes(':') ? eventType.slice(eventType.lastIndexOf(':') + 1) : '';

/** May this sign-in make or open an account? Only the reader's own ways; anything unnamed is refused. */
export const signInAllowed = (eventType: unknown): boolean => READER_SIGN_INS.includes(signInMethod(eventType));

/** Said to a sign-in that is refused. */
export const NO_PASSWORDS = 'Sign in with Google, or with a link sent to your email.';
