import { useEffect, useState, type ReactNode } from 'react';
import { Navigate } from 'react-router';
import { onAuthStateChanged, type User } from 'firebase/auth';
// Lazy chunk, personnel builds only: the school's public bundle never loads auth.
// eslint-disable-next-line no-restricted-imports
import { auth } from '../director/firebaseAuth';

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
 */
export default function MembersGate({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null | undefined>(auth ? undefined : null);
  useEffect(() => (auth ? onAuthStateChanged(auth, setUser) : undefined), []);

  if (user === undefined) return null; // auth still resolving: a blink, not a redirect
  if (user) return <>{children}</>;
  return <Navigate to="/director" replace />;
}
