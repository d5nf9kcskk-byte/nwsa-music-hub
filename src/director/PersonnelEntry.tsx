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
 *   included, happens in the staff app's own gate as it always has. The one
 *   exception is an invitation's own address (#first-sign-in): only players
 *   are invited, so their first sign-in is this door's, and the form does not
 *   wait for the whole office to download (337 kB less on a new phone);
 * - a session that is not a player's after all (the mark was stale), handed
 *   over once the gate has answered, from a check that made no sign-in of
 *   its own;
 * - nobody signed in here, anywhere but an invitation: a sign-in is the
 *   staff app's.
 *
 * `/director?signout` is the public menu's Sign out row: it asks, then signs
 * out through AuthGate's own sign-out (writes flushed, cache and saved parts
 * cleared), for a player or staff alike.
 *
 * `isPlayer` is pickShell's member answer in DirectorApp.tsx, word for word;
 * playerPage.selfcheck.ts pins that the two agree. Loaded only through
 * main.tsx's personnel ternary, so the school's bundle never holds it.
 */
// The staff app's sheets, in its order: an invited player's sign-in form is drawn here without it.
import './director.css';
import './uiUpdates.css';
import './dirShell.css';
import './hub2Staff.css';
import { Suspense, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import type { ComponentType } from 'react';
import type { User } from 'firebase/auth';
import { onAuthStateChanged } from 'firebase/auth';
import { AuthGate } from './components/AuthGate';
import { auth } from './firebaseAuth';
import { useCurrentDirector, type CurrentDirector } from './currentDirector';
import { hasDirectorRole, isStaffMember } from './directorRoles';
import { hasMemberMark, listParts } from './member/partStore';
import { FIRST_SIGN_IN_PAGE } from '../shared/passwordSetupLink';
import { ask } from '../shared/overlayBack';
import { lazy } from '../shared/reloadOnce';

declare const __ORG_READER__: 'on' | 'read-only' | 'off';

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
  const navigate = useNavigate();
  // An invitation opens its own address (#first-sign-in). Once signed in, the
  // page is at /director like everyone's, so that is what they bookmark. The
  // # is read from the window: the router still holds the one-time code after
  // MemberSignIn has taken it out of the address.
  const invited = useLocation().pathname === `/${FIRST_SIGN_IN_PAGE}`;
  const [staff, setStaff] = useState(() => !hasMemberMark() && !invited);
  useEffect(() => {
    if (staff || invited || !auth) return;
    return onAuthStateChanged(auth, u => { if (!u) setStaff(true); });
  }, [staff, invited]);
  useEffect(() => {
    if (!invited || !auth) return;
    return onAuthStateChanged(auth, u => { if (u) navigate(`/director${window.location.hash}`, { replace: true }); });
  }, [invited, navigate]);
  const signingOut = new URLSearchParams(useLocation().search).has('signout');
  if (signingOut) return <AuthGate>{(user, signOut) => <SignOutNow user={user} signOut={signOut} />}</AuthGate>;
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

/** Asks once, as the player page does, then signs out. The question leaves
 *  the address first, so the reload after sign-out lands on /director. */
function SignOutNow({ user, signOut }: { user: User; signOut: () => void }) {
  const navigate = useNavigate();
  const asked = useRef(false);
  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    // The player page's own question, loaded as MemberApp loads it, so this light door stays light. Pictures on marks
    // not yet in the Hub (#reader-pictures) are tried once more and named, as on the player page.
    const pictures = __ORG_READER__ !== 'off' ? import('./member/markImages').then(m => m.picturesWaiting()).catch(() => 0) : Promise.resolve(0);
    void Promise.all([listParts(user.uid).catch(() => []), import('./member/playerPage'), pictures]).then(async ([saved, { signOutQuestion }, waiting]) => {
      const here = window.location.pathname;
      window.history.replaceState(window.history.state, '', here);
      if (await ask(signOutQuestion(saved.length, waiting), 'Sign out')) signOut();
      else if (window.location.pathname === here) navigate('/director', { replace: true }); // Back has already gone somewhere
    });
  }, [user, signOut, navigate]);
  return null;
}
