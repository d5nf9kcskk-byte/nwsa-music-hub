/**
 * The standalone reader's one screen (docs/fair-copy/reader-standalone.md;
 * the plan is docs/fair-copy/standalone-app-plan.md, Phase 1).
 *
 * It is the reader alone, for one person with no orchestra: their own music
 * first, opened in the same reader an orchestra's players use (PartReader),
 * with the same library, setlists and scan (member/Library.tsx). Nothing here
 * is a copy of that code. This file is only the shell around it.
 *
 * Loaded only through main.tsx's `__ORG_STANDALONE__` ternary, so the
 * school's and an orchestra's bundles never hold it.
 *
 * Whose music: a personal account's own id owns the library and the marks
 * (ReaderSignIn.tsx signs in; the reader's rules let an account reach only
 * its own). The fixture preview has a sample person and no accounts
 * (`npm run dev` with VITE_ORG=reader VITE_FIXTURES=1, the "reader-fixtures"
 * entry in .claude/launch.json); add `?signedout` to see the sign-in screen.
 */
import '../director/director.css';
import '../director/uiUpdates.css';
import '../director/dirShell.css';
import '../director/hub2Staff.css';
import '../director/member/memberScale.css';
import '../director/member/member.css';
import './reader.css';
import { lazy, Suspense, useEffect, useState } from 'react';
import { Library as LibraryIcon, LogOut } from 'lucide-react';
import { clearIndexedDbPersistence, terminate } from 'firebase/firestore';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { ORG } from '../org';
import { db, isFirebaseConfigured } from '../director/firebase';
import { auth } from '../director/firebaseAuth';
import { forgetStaffDevice, markClearPending, markStaffDevice, signOutSteps } from '../director/firestoreCache';
import { clearParts } from '../director/member/partStore';
import { FIXTURES_ON } from '../director/hooks/fixtures';
import { useSystemDark } from '../public/theme';
import { SkipToMain } from '../shared/SkipToMain';
import { DEVICE_OWNER_KEY, deviceStep, mayHaveLibrary, signOutWords } from './readerAccount';

/** The library's code loads once somebody is there to show it to. */
const Library = lazy(() => import('../director/member/Library'));
const ReaderSignIn = lazy(() => import('./ReaderSignIn'));

/** The preview's person. A fixture build has no accounts. */
const FIXTURE_PERSON = { uid: 'fixture-reader', email: 'you@fair-copy.example' };
const PREVIEW = !isFirebaseConfigured && FIXTURES_ON;

const keptOwner = (): string | null => { try { return localStorage.getItem(DEVICE_OWNER_KEY); } catch { return null; } };
const setKeptOwner = (uid: string | null) => {
  try { if (uid) localStorage.setItem(DEVICE_OWNER_KEY, uid); else localStorage.removeItem(DEVICE_OWNER_KEY); } catch { /* private mode */ }
};

/**
 * The account on this device, and what the device keeps for it. A device
 * keeps a copy of its person's lists and marks (the staff device mark,
 * firestoreCache.ts) and the PDFs they opened (partStore.ts); when the
 * account goes or changes, everything kept for the last one is deleted.
 * `undefined` while Firebase has not said yet.
 */
function useAccount(): User | null | undefined {
  const [user, setUser] = useState<User | null | undefined>(auth ? undefined : null);
  useEffect(() => {
    if (!auth) return;
    return onAuthStateChanged(auth, u => {
      const now = mayHaveLibrary(u) ? u!.uid : null;
      const step = deviceStep(keptOwner(), now);
      if (step.clear) {
        // Someone else's music, or nobody's now: the PDFs go at once, and the
        // saved lists at the next opening (rule 5, firestoreCache.ts).
        void clearParts();
        forgetStaffDevice();
        markClearPending();
      }
      if (step.keep) markStaffDevice();
      setKeptOwner(now);
      setUser(u);
    });
  }, []);
  return user;
}

async function leave() {
  if (!window.confirm('Sign out? The music kept on this device is removed. It stays in your account.')) return;
  let problem: string | null = null;
  let out = false;
  try {
    const fs = db, a = auth;
    if (!a) return;
    const problems = await signOutSteps({
      signOut: () => signOut(a),
      fs: fs ? { markPending: markClearPending, terminate: () => terminate(fs), clear: () => clearIndexedDbPersistence(fs) } : undefined,
    });
    out = !problems.includes('signOut');
    problem = signOutWords(problems);
    if (out) await clearParts();
  } finally {
    if (out) { forgetStaffDevice(); setKeptOwner(null); }
    if (problem) window.alert(problem);
    window.location.reload();
  }
}

export default function ReaderApp() {
  const dark = useSystemDark();
  const account = useAccount();
  const signedOutPreview = PREVIEW && new URLSearchParams(window.location.search).has('signedout');
  const me = PREVIEW
    ? (signedOutPreview ? null : FIXTURE_PERSON)
    : mayHaveLibrary(account ?? null) ? { uid: account!.uid, email: account!.email ?? '' } : null;
  const asking = isFirebaseConfigured ? account === undefined : false;
  return (
    // The player page's own shell and classes, so every part of the look
    // reaches this screen with no rule of its own (see member.css).
    <div className="dir-app dir-member reader-home" data-dir-theme={dark ? 'dark' : undefined} style={{ display: 'flex' }}>
      <SkipToMain />
      <header className="dir-header">
        <div className="dir-header-brand">
          <img src={`${import.meta.env.BASE_URL}${ORG.markFile}`} alt="" className="dir-header-mark" />
          <div>
            <h1 className="dir-header-title">{ORG.appName}</h1>
            <div className="dir-header-sub">{me?.email || 'Your own music'}</div>
          </div>
        </div>
        {me && !PREVIEW && (
          <button type="button" className="dir-header-icon-btn dir-member-signout" onClick={() => { void leave(); }} aria-label="Sign out">
            <LogOut size={18} aria-hidden /> <span>Sign out</span>
          </button>
        )}
      </header>
      <div className="dir-content">
        <div className="dir-member-layout">
          <main id="main" tabIndex={-1} className="dir-member-main">
            {me ? (
              <section aria-labelledby="r-library">
                <h2 id="r-library"><LibraryIcon size={16} aria-hidden /> My music</h2>
                <Suspense fallback={null}><Library owner={me.uid} uid={me.uid} /></Suspense>
              </section>
            ) : asking ? (
              <p role="status" className="reader-note">Opening…</p>
            ) : isFirebaseConfigured || signedOutPreview ? (
              <Suspense fallback={null}><ReaderSignIn auth={auth} /></Suspense>
            ) : (
              <section aria-labelledby="r-soon">
                <h2 id="r-soon">Not open yet</h2>
                <p className="reader-note">{ORG.appName} is not open for sign-in yet.</p>
              </section>
            )}
          </main>
        </div>
      </div>
    </div>
  );
}
