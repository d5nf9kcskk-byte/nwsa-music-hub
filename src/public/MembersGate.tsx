import { useEffect, useState, type ReactNode } from 'react';
import { Navigate } from 'react-router';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { doc, getDocFromServer } from 'firebase/firestore';
// Lazy chunk, personnel builds only: the school's public bundle never loads auth.
// eslint-disable-next-line no-restricted-imports
import { auth } from '../director/firebaseAuth';
import { db } from '../director/firebase';
import { directorEmailId } from '../director/hooks/useDirectors';

/**
 * Members-only public site (#members-gate), personnel builds only: main.tsx
 * wraps the public layout in this when __ORG_PERSONNEL__. Signed out, every
 * public address goes to the ONE sign-in page, /director (MemberSignIn: who
 * the orchestra is, the players' password form, Google for staff). Until
 * 2026-12-08 the gate drew its own front page with two doors, and both doors
 * opened that same page, which asked the same question again (Grant: "Merge
 * into one page"). Signed in, the usual pages. This is the curtain; the lock
 * is the AISO rules (scripts/gate-rules.mjs), which refuse the same data to
 * anyone without an honoured sign-in.
 *
 * A signed-in account the Hub has no entry for (a Google address nobody
 * listed, or a player whose sign-in staff removed) goes to /director too,
 * which says so, instead of an empty shell. Only the server's answer decides:
 * with no signal the pages open as before.
 */
export default function MembersGate({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null | undefined>(auth ? undefined : null);
  // The uid the server said has no entry, so a later sign-in starts clean.
  const [unlistedUid, setUnlistedUid] = useState('');
  useEffect(() => (auth ? onAuthStateChanged(auth, setUser) : undefined), []);
  useEffect(() => {
    if (!user || !db) return;
    let live = true;
    getDocFromServer(doc(db, 'directors', directorEmailId(user.email ?? '')))
      .then(snap => { if (live && !snap.exists()) setUnlistedUid(user.uid); })
      .catch((err: { code?: string }) => { if (live && err.code === 'permission-denied') setUnlistedUid(user.uid); });
    return () => { live = false; };
  }, [user]);

  if (user === undefined) return null; // auth still resolving: a blink, not a redirect
  if (user && unlistedUid !== user.uid) return <>{children}</>;
  return <Navigate to="/director" replace />;
}
