/**
 * The "choose your password" link (#password-sign-in): how the server writes
 * it and how the page reads it. ONE definition, bundled into the
 * `passwordSetup` Cloud Function and into the sign-in screen, so the two
 * cannot disagree about the shape of a link or the length of a password.
 *
 * Zero imports on purpose: it is bundled into a function, and a function's
 * bundle must not reach React or the browser.
 */

export const MIN_PASSWORD_LENGTH = 10;
export const MAX_PASSWORD_LENGTH = 200;

export function normaliseEmail(raw: unknown): string {
  return typeof raw === 'string' ? raw.trim().toLowerCase() : '';
}

export function passwordAcceptable(password: unknown): password is string {
  return typeof password === 'string'
    && password.length >= MIN_PASSWORD_LENGTH && password.length <= MAX_PASSWORD_LENGTH;
}

/**
 * Where an invitation opens (#first-sign-in, personnel orgs): "director" in
 * the address confused musicians (Grant, 2027-01-01). A real file, and the
 * .html matters: a service worker leaves an address with a file ending to the
 * network, so a phone holding an older copy of the Hub, which has no such
 * page and would drop the code after the #, still opens the link. It is in
 * emails already sent: never rename.
 */
export const FIRST_SIGN_IN_PAGE = 'first-sign-in.html';

/**
 * The token rides in the FRAGMENT (after #), which a browser never sends to
 * a server, so it stays out of every access log between the inbox and the
 * page. `publicUrl` ends in a slash. An invitation has its own address; a
 * link a person asks for opens the sign-in page they already know.
 */
export function setupLink(publicUrl: string, token: string, email: string, invite = false): string {
  return `${publicUrl}${invite ? FIRST_SIGN_IN_PAGE : 'director'}#setup=${token}&for=${encodeURIComponent(email)}`;
}

/**
 * "What the Hub keeps about you" (#player-privacy, personnel orgs): one page
 * that opens without signing in (MembersGate lets it through). The invitation
 * email and the sign-in screen link to it. A published address: never rename.
 */
export const PRIVACY_PATH = 'privacy';
export const privacyLink = (publicUrl: string): string => `${publicUrl}${PRIVACY_PATH}`;

export function readSetupLink(hash: string): { token: string; email: string } | null {
  const params = new URLSearchParams(hash.replace(/^#/, ''));
  const token = params.get('setup') ?? '';
  if (!/^[A-Za-z0-9_-]{20,200}$/.test(token)) return null;
  return { token, email: normaliseEmail(params.get('for')) };
}

/**
 * Which browser to suggest when the link was opened inside another app's own
 * browser (a mail app, a chat app): a sign-in made there stays there, so the
 * player would sign in again in Safari and again from the Home Screen, and
 * parts saved in the app's browser are in neither. '' when nothing needs
 * saying: Safari, Chrome, the Home Screen app, or no way to tell.
 * ponytail: a user-agent guess; an app that borrows Safari's own view looks
 * like Safari and is not caught.
 */
export function inAppBrowser(userAgent: string, standalone: boolean): '' | 'Safari' | 'Chrome' {
  if (standalone) return '';
  const ios = /iPhone|iPad|iPod/.test(userAgent);
  if (/FBAN|FBAV|Instagram|LinkedInApp|Line\/|GSA\//.test(userAgent)) return ios ? 'Safari' : 'Chrome';
  if (ios) return /Safari\//.test(userAgent) ? '' : 'Safari';
  return /Android/.test(userAgent) && /; wv\)/.test(userAgent) ? 'Chrome' : '';
}
