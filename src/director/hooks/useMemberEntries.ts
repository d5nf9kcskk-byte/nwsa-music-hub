import { useEffect, useState } from 'react';
import { collection, deleteDoc, doc, query, where, onSnapshot } from 'firebase/firestore';
import { db } from '../firebase';
import { auth } from '../firebaseAuth';
import { trackWrite } from '../writeStatus';
import { currentDirectorName, useCurrentDirector } from '../currentDirector';
import { isHubOwner, runsTheOffice } from '../scopedRoles';
import { directorEmailId } from './useDirectors';
import { usePersonnelGate } from './personnelGate';
import { FIXTURES_ON } from './fixtures';
import { FIXTURE_MEMBER_ENTRIES } from './fixturesAdult';
import { staffSendPasswordLink } from '../passwordSetupClient';
import { CONFIRM_FIRST, entriesFor, inviteMember, type MemberEntry } from './memberInvite';

export { CONFIRM_FIRST, type MemberEntry };

/**
 * Players invited to sign in (#member-sign-in, personnel orgs). A player is a
 * Directors entry `{ roles: ['member'], personnelId }`; staff create it from
 * Personnel and the passwordSetup function emails the invitation. The query
 * asks for member entries only, which is exactly what the rule lets an Owner
 * or Director list (query and rule agree).
 */
export function useMemberEntries() {
  const [members, setMembers] = useState<MemberEntry[]>(FIXTURES_ON ? FIXTURE_MEMBER_ENTRIES : []);
  // Owner and Admin only: the rules let no one else list player entries, and
  // a Personnel entry's refused list would read as "nobody invited yet".
  const gate = usePersonnelGate();
  const me = useCurrentDirector();
  const office = runsTheOffice(me);
  const owner = isHubOwner(me);
  const open = gate === 'open' && office;

  useEffect(() => {
    if (!db || !open) return;
    return onSnapshot(query(collection(db, 'directors'), where('roles', '==', ['member'])),
      snap => setMembers(snap.docs.map(d => ({ email: d.id, ...d.data() } as MemberEntry))),
      () => setMembers([]));
  }, [open]);

  /** Add the player and email their invitation (`inviteMember`). Answers what to tell staff. */
  async function invite(personnelId: string, name: string, rawEmail: string): Promise<string> {
    const user = auth?.currentUser;
    if (!db || !user) return 'Invitations are sent from the live Hub, not this preview.';
    return inviteMember({
      db, user, self: directorEmailId(user.email ?? ''), name: currentDirectorName(),
      send: async email => staffSendPasswordLink(await user.getIdToken(), email),
      track: (label, write) => trackWrite(label, write),
    }, personnelId, name, directorEmailId(rawEmail));
  }

  /** Take away a player's sign-in, every one on that roster row. Their row
   *  and contracts stay. Answers what to tell staff. */
  async function remove(personnelId: string): Promise<string> {
    if (!db) return 'Sign-ins are removed from the live Hub, not this preview.';
    const dbRef = db;
    const theirs = await entriesFor(dbRef, personnelId);
    if (theirs === null) return 'Could not read their sign-ins. Nothing was removed. Try again.';
    if (!theirs.length) return 'They have no sign-in to remove.';
    // A sign-in in use is the Owner's alone to remove (the rules refuse anyone else).
    const kept = owner ? [] : theirs.filter(m => m.passwordSet || m.googleSub);
    if (kept.length) return `${kept.map(m => m.email).join(' and ')} is in use. Only the Owner can remove a sign-in that is in use. Nothing was removed.`;
    let removed = 0;
    for (const m of theirs) {
      if (await trackWrite('Sign-in removed', () => deleteDoc(doc(dbRef, 'directors', m.email)).then(() => true))) removed++;
    }
    const who = theirs.map(m => m.email).join(' and ');
    return removed === theirs.length ? `Sign-in removed. ${who} can no longer get in.` : 'The sign-in was not removed. Try again.';
  }

  return { members, invite, remove };
}
