import { useEffect, useState } from 'react';
import {
  collection, deleteDoc, doc, documentId, getDoc, getDocs, query, setDoc, where, onSnapshot,
  type DocumentData, type Firestore,
} from 'firebase/firestore';
import { db } from '../firebase';
import { auth } from '../firebaseAuth';
import { trackWrite } from '../writeStatus';
import { currentDirectorName, useCurrentDirector } from '../currentDirector';
import { runsTheOffice } from '../scopedRoles';
import { directorEmailId } from './useDirectors';
import { usePersonnelGate } from './personnelGate';
import { FIXTURES_ON } from './fixtures';
import { FIXTURE_MEMBER_ENTRIES } from './fixturesAdult';
import { staffSendPasswordLink } from '../passwordSetupClient';

/**
 * Players invited to sign in (#member-sign-in, personnel orgs). A player is a
 * Directors entry `{ roles: ['member'], personnelId }`; staff create it from
 * Personnel and the passwordSetup function emails the invitation. The query
 * asks for member entries only, which is exactly what the rule lets an Owner
 * or Director list (query and rule agree).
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

export function useMemberEntries() {
  const [members, setMembers] = useState<MemberEntry[]>(FIXTURES_ON ? FIXTURE_MEMBER_ENTRIES : []);
  // Owner and Admin only: the rules let no one else list player entries, and
  // a Personnel entry's refused list would read as "nobody invited yet".
  const gate = usePersonnelGate();
  const office = runsTheOffice(useCurrentDirector());
  const open = gate === 'open' && office;

  useEffect(() => {
    if (!db || !open) return;
    return onSnapshot(query(collection(db, 'directors'), where('roles', '==', ['member'])),
      snap => setMembers(snap.docs.map(d => ({ email: d.id, ...d.data() } as MemberEntry))),
      () => setMembers([]));
  }, [open]);

  /**
   * Add the player and email their invitation. Answers what to tell staff.
   * Writes nothing the server would refuse to follow with a link: the
   * inviter's own sign-in must be the Google account the server tied to
   * their entry, and a staff member's address is never turned into a
   * player's (firestore.rules refuses that too). Once the invitation is
   * sent, any other sign-in for the same roster row is removed, so a
   * corrected address leaves no old one working. Not before: a refused or
   * failed send leaves the old sign-in working, and Invite again finds this
   * entry on the same row and sends again.
   */
  async function invite(personnelId: string, name: string, rawEmail: string): Promise<string> {
    const email = directorEmailId(rawEmail);
    const user = auth?.currentUser;
    if (!db || !user) return 'Invitations are sent from the live Hub, not this preview.';
    const dbRef = db;
    const mine = await getDoc(doc(dbRef, 'directors', directorEmailId(user.email ?? ''))).then(s => s.data(), () => undefined);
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
    // Created only after a read that answered "no such entry". The rules let
    // no one but the Owner write over an entry, and the Owner's read is the
    // entry itself, so this never replaces a player's sign-in record.
    if (!there) {
      const saved = await trackWrite('Invitation', () => setDoc(doc(dbRef, 'directors', email), {
        roles: ['member'], personnelId, name, invitedAt: Date.now(), invitedBy: currentDirectorName(),
      }).then(() => true));
      if (!saved) return 'Could not save the invitation. Try again.';
    }
    const answer = await staffSendPasswordLink(await user.getIdToken(), email);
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
      : left.length ? ` The old sign-in for ${left.join(' and ')} is still there: press Remove sign-in, then invite again.` : '';
    return `Invitation sent to ${email}. The link works for 14 days.${oldNote}`;
  }

  /** Take away a player's sign-in, every one on that roster row. Their row
   *  and contracts stay. Answers what to tell staff. */
  async function remove(personnelId: string): Promise<string> {
    if (!db) return 'Sign-ins are removed from the live Hub, not this preview.';
    const dbRef = db;
    const theirs = await entriesFor(dbRef, personnelId);
    if (theirs === null) return 'Could not read their sign-ins. Nothing was removed. Try again.';
    if (!theirs.length) return 'They have no sign-in to remove.';
    let removed = 0;
    for (const m of theirs) {
      if (await trackWrite('Sign-in removed', () => deleteDoc(doc(dbRef, 'directors', m.email)).then(() => true))) removed++;
    }
    const who = theirs.map(m => m.email).join(' and ');
    return removed === theirs.length ? `Sign-in removed. ${who} can no longer get in.` : 'The sign-in was not removed. Try again.';
  }

  return { members, invite, remove };
}

/** Every member entry on one roster row, read now; null when the read failed. */
async function entriesFor(dbRef: Firestore, personnelId: string): Promise<MemberEntry[] | null> {
  return getDocs(query(collection(dbRef, 'directors'), where('roles', '==', ['member']), where('personnelId', '==', personnelId)))
    .then(s => s.docs.map(d => ({ email: d.id, ...d.data() } as MemberEntry)), () => null);
}

/**
 * The entry at an address: its data, undefined when there is none, null when
 * the read failed. The Owner reads the entry itself. Anyone else may list
 * member entries only, so for them a staff entry reads as none; the rules
 * then refuse their write over it, since only the Owner edits an entry.
 */
async function entryAt(dbRef: Firestore, email: string): Promise<DocumentData | undefined | null> {
  try {
    const s = await getDoc(doc(dbRef, 'directors', email));
    return s.exists() ? s.data() : undefined;
  } catch (e) {
    if ((e as { code?: string }).code !== 'permission-denied') return null;
  }
  return getDocs(query(collection(dbRef, 'directors'), where('roles', '==', ['member']), where(documentId(), '==', email)))
    .then(s => s.docs[0]?.data(), () => null);
}
