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
 * Whose music: a personal account's own id is the owner of the library and
 * of the marks. Until the personal sign-in lands, only the fixture preview
 * has a person (`npm run dev` with VITE_ORG=reader VITE_FIXTURES=1, the
 * "reader-fixtures" entry in .claude/launch.json).
 */
import '../director/director.css';
import '../director/uiUpdates.css';
import '../director/dirShell.css';
import '../director/hub2Staff.css';
import '../director/member/memberScale.css';
import '../director/member/member.css';
import './reader.css';
import { lazy, Suspense } from 'react';
import { Library as LibraryIcon } from 'lucide-react';
import { ORG } from '../org';
import { isFirebaseConfigured } from '../director/firebase';
import { FIXTURES_ON } from '../director/hooks/fixtures';
import { useSystemDark } from '../public/theme';
import { SkipToMain } from '../shared/SkipToMain';

/** The library's code loads once somebody is there to show it to. */
const Library = lazy(() => import('../director/member/Library'));

/** The preview's person. A fixture build has no accounts. */
const FIXTURE_PERSON = { uid: 'fixture-reader' };

export default function ReaderApp() {
  const dark = useSystemDark();
  const me = !isFirebaseConfigured && FIXTURES_ON ? FIXTURE_PERSON : null;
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
            <div className="dir-header-sub">Your own music</div>
          </div>
        </div>
      </header>
      <div className="dir-content">
        <div className="dir-member-layout">
          <main id="main" tabIndex={-1} className="dir-member-main">
            {me ? (
              <section aria-labelledby="r-library">
                <h2 id="r-library"><LibraryIcon size={16} aria-hidden /> My music</h2>
                <Suspense fallback={null}><Library owner={me.uid} uid={me.uid} /></Suspense>
              </section>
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
