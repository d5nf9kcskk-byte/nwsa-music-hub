/**
 * /director on a personnel build: a player's own page without the staff app.
 *
 * The staff app (DirectorApp) is the Hub's biggest download, and a player
 * used it only to be handed on to MemberApp. On a device that holds a
 * player's mark (rememberMember in member/partStore.ts, set when the Hub last
 * answered with a player's entry), this door checks the session with the same
 * AuthGate and opens MemberApp straight away. Everything else is the staff
 * app exactly as before:
 *
 * - a device with no player's mark (a staff device, a new phone, any device
 *   after Sign out, which drops the mark), so every sign-in, the Google tie
 *   included, happens in the staff app's own gate as it always has;
 * - a session that is not a player's after all (the mark was stale), handed
 *   over once the gate has answered, from a check that made no sign-in of
 *   its own;
 * - nobody signed in here: a sign-in is the staff app's.
 *
 * `isPlayer` is pickShell's member answer in DirectorApp.tsx, word for word;
 * playerPage.selfcheck.ts pins that the two agree. Loaded only through
 * main.tsx's personnel ternary, so the school's bundle never holds it.
 */
import { lazy, Suspense, useEffect, useState } from 'react';
import type { ComponentType } from 'react';
import type { User } from 'firebase/auth';
import { onAuthStateChanged } from 'firebase/auth';
import { AuthGate } from './components/AuthGate';
import { auth } from './firebaseAuth';
import { useCurrentDirector, type CurrentDirector } from './currentDirector';
import { hasDirectorRole, isStaffMember } from './directorRoles';
import { hasMemberMark } from './member/partStore';

const MemberApp = lazy(() => import('./member/MemberApp'));

function isPlayer(me: CurrentDirector | null): boolean {
  if (!me) return false;
  if (isStaffMember(me)) return false;
  if (hasDirectorRole(me, 'teacher')) return false;
  if (hasDirectorRole(me, 'classroom')) return false;
  if (hasDirectorRole(me, 'assistant')) return false;
  if (hasDirectorRole(me, 'chaperone')) return false;
  return (me.roles as string[]).includes('member');
}

export default function PersonnelEntry({ staffApp: StaffApp }: { staffApp: ComponentType }) {
  const [staff, setStaff] = useState(() => !hasMemberMark());
  useEffect(() => {
    if (staff || !auth) return;
    return onAuthStateChanged(auth, u => { if (!u) setStaff(true); });
  }, [staff]);
  if (staff) return <StaffApp />;
  return (
    <AuthGate>
      {(user, signOut) => <PlayerOrHandOff user={user} signOut={signOut} onStaff={() => setStaff(true)} />}
    </AuthGate>
  );
}

function PlayerOrHandOff({ user, signOut, onStaff }: { user: User; signOut: () => void; onStaff: () => void }) {
  const me = useCurrentDirector();
  const player = isPlayer(me);
  useEffect(() => { if (me && !player) onStaff(); }, [me, player, onStaff]);
  return player ? <Suspense fallback={<div role="status" style={{ padding: 32, textAlign: 'center', color: 'var(--pub-muted)' }}>Loading…</div>}><MemberApp user={user} signOut={signOut} /></Suspense> : null;
}
