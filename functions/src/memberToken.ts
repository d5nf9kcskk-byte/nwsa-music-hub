/**
 * Is this sign-in token a MEMBER's? (#member-sign-in, personnel orgs only)
 *
 * A member is a player on the paid roster with a Directors entry of exactly
 * `{ roles: ['member'], personnelId }` (the chaperone pattern: a closed,
 * narrow signed-in role that isKnownRole() does not include). The same test
 * as honouredSignIn() in firestore.rules and storage.rules, for the member
 * functions in personnelIndex.ts:
 *
 *   • a Google sign-in: exactly staffToken.ts's test (bound account, tied
 *     Google identity);
 *   • an email-and-password sign-in: honoured only on a MEMBER entry, on the
 *     account the server bound (`boundUid`), with `passwordSet` true (only
 *     passwordSetup.ts writes it). When the entry also names a Google
 *     identity, the account must still have it.
 *
 * staffToken.ts is deliberately NOT changed: the school's functions never
 * see a member, and a password token reaching a staff function is refused
 * there as before. That keeps the school's functions bundle byte-identical.
 */
import { signInHonoured, type DirectorData, type StaffClaims } from './staffToken.ts';

/** `roles` is exactly ['member']: a member entry can carry no other role. */
export function isMemberEntry(d: DirectorData | undefined): d is DirectorData {
  const roles = d?.roles;
  return Array.isArray(roles) && roles.length === 1 && roles[0] === 'member';
}

/** isBoundMemberPassword() from the rules files. */
function boundMemberPassword(claims: StaffClaims, d: DirectorData): boolean {
  const boundUid = d.boundUid;
  if (typeof boundUid !== 'string' || boundUid === '' || boundUid !== (claims.uid ?? claims.sub)) return false;
  if (d.passwordSet !== true) return false;
  const googleSub = d.googleSub ?? '';
  if (googleSub === '') return true;
  const ids = claims.firebase?.identities?.['google.com'];
  return typeof googleSub === 'string' && Array.isArray(ids) && ids.includes(googleSub);
}

export function memberSignInHonoured(claims: StaffClaims, d: DirectorData | undefined): boolean {
  if (!isMemberEntry(d)) return false;
  const provider = claims.firebase?.sign_in_provider;
  if (provider === 'google.com') return signInHonoured(claims, d);
  if (provider === 'password') return boundMemberPassword(claims, d);
  return false;
}

/**
 * An archived player gets nothing (#roster-ended; owner's call, Dec 2026): a
 * roster row marked Inactive, or no row at all, ends their page, their parts
 * and their contracts the moment staff archive them, not at the
 * after-concert cleanup. Every member function asks this of the entry's own
 * row before it reads or writes anything else, and the AISO rules ask the
 * same of every read (rosterActive() in scripts/gate-rules.mjs).
 */
export function playerEnded(row: Record<string, unknown> | undefined): boolean {
  return !row || row.status === 'Inactive';
}

/** What the player page says instead (403 from memberHome). */
export const PLAYER_ENDED = 'Your place on the roster has ended, so your calls, music and contracts are no longer here.';

/** The member's email and entry behind a decoded token, or null. */
export async function memberFromToken(
  claims: StaffClaims,
  loadDirector: (email: string) => Promise<DirectorData | undefined>,
): Promise<{ email: string; director: DirectorData } | null> {
  if (claims.email_verified !== true || !claims.email) return null;
  const director = await loadDirector(claims.email);
  if (!director || !memberSignInHonoured(claims, director)) return null;
  return { email: claims.email, director };
}

/**
 * A player's sign-in receipt (#login-history), in the shape the Owner's
 * Sign-in history reads (`loginEvents`): who and when, nothing else (the
 * name is the one already on their entry, display only). The member
 * functions write it, never the player's browser, so a sign-in that is only
 * ever used from a script still leaves one, with a time the server read from
 * the token. One per real sign-in: the id is the account and the moment the
 * password (or Google) was last entered (`auth_time`), so every page load of
 * the same sign-in finds its receipt already there. Null when the token
 * lacks either, which a verified Firebase token never does.
 */
export function memberLoginReceipt(
  claims: StaffClaims & { auth_time?: unknown },
  member: { email: string; director: DirectorData },
): { id: string; data: { email: string; name?: string; role: 'member'; at: number } } | null {
  const uid = claims.uid ?? claims.sub;
  const authTime = claims.auth_time;
  if (typeof uid !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(uid)) return null;
  if (typeof authTime !== 'number' || !Number.isInteger(authTime) || authTime <= 0) return null;
  const name = typeof member.director.name === 'string' ? member.director.name.trim().slice(0, 120) : '';
  return { id: `member_${uid}_${authTime}`, data: { email: member.email, ...(name ? { name } : {}), role: 'member', at: authTime * 1000 } };
}
