import {
  collection, deleteDoc, doc, documentId, getDoc, getDocs, query, setDoc, where,
  type DocumentData, type Firestore,
} from 'firebase/firestore';

/**
 * Staff's Invite for a player (#member-sign-in, personnel orgs), kept apart
 * from the `useMemberEntries` hook so `scripts/member-sign-in.emulator-proof.mjs`
 * runs this exact code against the real rules. Plain Node loads it, so it
 * imports nothing but firebase/firestore: everything that is the app's own
 * (the signed-in user, the save tray, the call to passwordSetup) comes in
 * through `Inviter`.
 */
export interface MemberEntry {
  email: string;
  personnelId: string;
  name?: string;
  invitedAt?: number;
  /** The player has chosen their password (the server set it). */
  passwordSet?: boolean;
  /** The player's Google sign-in is tied to this entry (the server set it). */
  googleSub?: string;
}

/** What Invite says when the inviter's own Google sign-in is not confirmed:
 *  the server refuses every invitation until it is (functions staffToken). */
export const CONFIRM_FIRST = 'Confirm your Google sign-in first (the note at the top of the page), then invite again.';
/** The server's answer to a sign-in it does not honour (personnelIndex.ts). */
const SERVER_SIGN_IN_AGAIN = 'Sign in again, then try.';

export interface Inviter {
  db: Firestore;
  /** The signed-in staff member, as Firebase Auth has them. */
  user: { uid: string; providerData: readonly { providerId: string; uid: string }[] };
  /** Their own Directors entry id (directorEmailId of their address). */
  self: string;
  /** Written as invitedBy. */
  name?: string;
  /** Asks the passwordSetup function to email the link. */
  send: (email: string) => Promise<{ ok: boolean; message?: string }>;
  /** The save tray (trackWrite): undefined when the write failed. */
  track: (label: string, write: () => Promise<boolean>) => Promise<boolean | undefined>;
}

/**
 * Add the player and email their invitation. Answers what to tell staff.
 * `email` is already an entry id (directorEmailId). Writes nothing the
 * server would refuse to follow with a link: the inviter's own sign-in must
 * be the Google account the server tied to their entry, and a staff member's
 * address is never turned into a player's (firestore.rules refuses that
 * too). Once the invitation is sent, any other sign-in for the same roster
 * row is removed, so a corrected address leaves no old one working (one
 * that is IN USE only when the Owner is the inviter: the rules let nobody
 * else remove it, and the server lets the new address set no password
 * while it stands). Not
 * before: a refused or failed send leaves the old sign-in working, and
 * Invite again finds this entry on the same row and sends again.
 */
export async function inviteMember(io: Inviter, personnelId: string, name: string, email: string): Promise<string> {
  const { db: dbRef, user } = io;
  const mine = await getDoc(doc(dbRef, 'directors', io.self)).then(s => s.data(), () => undefined);
  const tied = !!mine?.googleSub && mine.boundUid === user.uid
    && user.providerData.some(p => p.providerId === 'google.com' && p.uid === mine.googleSub);
  if (!tied) return CONFIRM_FIRST;
  const there = await entryAt(dbRef, email);
  if (there === null) return 'Could not check that address. Nothing was changed. Try again.';
  if (there && JSON.stringify(there.roles) !== '["member"]') {
    return 'That address signs in as staff, so it cannot be a player\'s too. Give the player their own email.';
  }
  if (there && there.personnelId !== personnelId) {
    return 'That address is already another player\'s sign-in. Give each player their own email.';
  }
  // A sign-in in use on this row is the Owner's alone to replace (the rules' delete, AISO). Anyone else stops
  // here, before an entry is written or a link sent that could never work while the old sign-in stands.
  const roles: unknown[] = Array.isArray(mine?.roles) ? mine.roles : [mine?.role ?? 'director'];
  if (!there && !roles.includes('owner')) {
    // A row that has had a sign-in takes another entry from the Owner alone (Grant, 2026-12-14: "Owner only";
    // the rules' create, AISO). The school's rules refuse the read, which counts as no mark: it has no players.
    const marked = await getDoc(doc(dbRef, 'memberRows', personnelId)).then(s => s.exists(), (e: { code?: string }) => e?.code === 'permission-denied' ? false : null);
    if (marked === null) return 'Could not check for an older sign-in for this player. Nothing was changed. Try again.';
    if (marked) return `${name} has signed in to the Hub before. Only the Owner can invite them at another address. Nothing was changed.`;
    const row = await entriesFor(dbRef, personnelId);
    if (row === null) return 'Could not check for an older sign-in for this player. Nothing was changed. Try again.';
    const inUse = row.filter(m => m.email !== email && (m.passwordSet || m.googleSub || (m as { boundUid?: unknown }).boundUid));
    if (inUse.length) return `${name} signs in as ${inUse.map(m => m.email).join(' and ')}. Only the Owner can replace a sign-in that is in use. Nothing was changed.`;
  }
  // Created only after a read that answered "no such entry". The rules let
  // no one but the Owner write over an entry, and the Owner's read is the
  // entry itself, so this never replaces a player's sign-in record.
  if (!there) {
    const saved = await io.track('Invitation', () => setDoc(doc(dbRef, 'directors', email), {
      roles: ['member'], personnelId, name, invitedAt: Date.now(), invitedBy: io.name,
    }).then(() => true));
    if (!saved) return 'Could not save the invitation. Try again.';
  }
  const answer = await io.send(email);
  if (!answer.ok) return answer.message === SERVER_SIGN_IN_AGAIN ? CONFIRM_FIRST : answer.message ?? 'The invitation did not send.';
  // Read fresh, not from the list on screen, which may not have loaded.
  const theirs = await entriesFor(dbRef, personnelId);
  const left: string[] = [];
  for (const m of theirs ?? []) {
    if (m.email === email) continue;
    const gone = await deleteDoc(doc(dbRef, 'directors', m.email)).then(() => true, () => false);
    if (!gone) left.push(m.email);
  }
  const oldNote = theirs === null ? ' Could not check for an older sign-in for this player: open their card to see.'
    : left.length ? ` The old sign-in for ${left.join(' and ')} is still there. If it is in use, only the Owner can remove it, and ${email} cannot choose a password until then.` : '';
  return `Invitation sent to ${email}. The link works for 14 days.${oldNote}`;
}

/** Every member entry on one roster row, read now; null when the read failed. */
export async function entriesFor(dbRef: Firestore, personnelId: string): Promise<MemberEntry[] | null> {
  return getDocs(query(collection(dbRef, 'directors'), where('roles', '==', ['member']), where('personnelId', '==', personnelId)))
    .then(s => s.docs.map(d => ({ email: d.id, ...d.data() } as MemberEntry)), () => null);
}

/**
 * The entry at an address: its data, undefined when there is none, null when
 * the read failed. The Owner reads the entry itself. Anyone else may list
 * member entries only, so for them a staff entry reads as none; the rules
 * then refuse their write over it, since only the Owner edits an entry.
 * The rules answer that one-address lookup with a refusal, not an empty
 * list, when the address holds no member entry (none at all, or a staff
 * one), so a refusal there also reads as none. A member entry is never
 * refused to them, so another player's sign-in is still found.
 */
async function entryAt(dbRef: Firestore, email: string): Promise<DocumentData | undefined | null> {
  const denied = (e: unknown) => (e as { code?: string }).code === 'permission-denied';
  try {
    const s = await getDoc(doc(dbRef, 'directors', email));
    return s.exists() ? s.data() : undefined;
  } catch (e) {
    if (!denied(e)) return null;
  }
  return getDocs(query(collection(dbRef, 'directors'), where('roles', '==', ['member']), where(documentId(), '==', email)))
    .then(s => s.docs[0]?.data(), e => (denied(e) ? undefined : null));
}
