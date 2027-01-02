import '../director.css';
import { StaffDisplayMenu } from '../StaffDisplayMenu';
import '../uiUpdates.css';
import '../dirShell.css';
import '../hub2Staff.css';
import type { User } from 'firebase/auth';
import { useNavigate } from 'react-router';
import { ClipboardSignature, ExternalLink, GraduationCap, LogOut } from 'lucide-react';
import { WriteTray } from '../components/WriteTray';
import { StatusStrips } from '../../shared/StatusStrips';
import { MyLessonsView } from './MyLessonsView';
import { MyCalendarFeedPanel } from '../components/MyCalendarFeedPanel';
import { SignupsView } from '../signups/SignupsView';
import { AttendanceView } from '../attendance/AttendanceView';
import { useCurrentDirector } from '../currentDirector';
import { ORG } from '../../org';
import { SkipToMain } from '../../shared/SkipToMain';
import { useDissolvedState } from '../../shared/hub2Dissolve';
import { leaveOverlays, mayLeave } from '../../shared/overlayBack';

// A personnel build deploys no staffFeed, so it offers no "My calendar".
declare const __ORG_PERSONNEL__: boolean;

/**
 * The whole app, for an Applied Teacher sign-in (#roles, #applied — stored
 * role value 'teacher'). Deliberately NOT the full DirectorApp shell — a
 * private studio teacher gets exactly one screen (their own students, their
 * own lessons, and the grades on those lessons), nothing else in the Hub.
 * DirectorApp owns the single AuthGate and branches to this by role once
 * signed in, so `user`/`signOut` come in as props rather than a second
 * nested auth flow.
 *
 * When `alsoAssistant` is set (teacher + assistant, no director), roll for
 * assigned ensembles appears below the lesson screen.
 *
 * Sign-ups joined this shell on 2026-09-03 (#signups) and are the reason it
 * grew a tab bar at all. An applied teacher's year starts by asking students
 * to pick a weekly time, and "make these weekly lessons" turns what they book
 * into the standing lessons the Lesson Log tab then grades — so the two tabs
 * are the two ends of one job, not a menu. No capability to grant: every
 * applied teacher has it (see canManageSignups() in firestore.rules).
 */
export function TeacherApp({
  user,
  signOut,
  alsoAssistant = false,
}: {
  user: User;
  signOut: () => void;
  alsoAssistant?: boolean;
}) {
  const navigate = useNavigate();
  const me = useCurrentDirector();
  const allowed = me?.assignedEnsembleIds ?? [];
  // A tab is a page here, so it changes the way every page does (#hub2-motion).
  const [tab, show] = useDissolvedState<'lessons' | 'signups'>('lessons');
  // An open form with typed words asks first, as its own Back does.
  const setTab = (t: typeof tab) => { if (t === tab || mayLeave()) show(t); };

  return (
    <div className="dir-app">
      <SkipToMain />

      <header className="dir-header">
        <div className="dir-header-brand">
          <button type="button" className="dir-logo-chip" aria-label="Lesson Log" onClick={() => setTab('lessons')}>
            <img src={`${import.meta.env.BASE_URL}${ORG.markFile}`} alt={ORG.orgShortName} className="dir-header-mark" />
          </button>
          <div>
            <div className="dir-header-title">
              {tab === 'signups' ? 'Forms' : alsoAssistant ? 'Lesson Log & Roll' : 'Lesson Log'}
            </div>
            <div className="dir-header-sub">
              <span className="dir-panel-tag">Applied Teacher</span> {user.displayName ?? ORG.appName}
            </div>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <StaffDisplayMenu />
          <button className="dir-header-site-btn" onClick={() => { if (mayLeave()) navigate('/', { replace: leaveOverlays() }); }} aria-label="Public site" title="Public site">
            <ExternalLink size={14} /> <span className="dir-header-site-label">Public site</span>
          </button>
          <button className="dir-header-icon-btn" onClick={signOut} aria-label="Sign out" title="Sign out">
            <LogOut size={18} />
          </button>
        </div>
      </header>

      <nav
        className="dir-classroom-tabs no-print"
        aria-label="Applied Teacher sections"
        style={{ display: 'flex', gap: 8, padding: '8px 12px', flexWrap: 'wrap' }}
      >
        <button
          type="button"
          className={`dir-segment-btn ${tab === 'lessons' ? 'active' : ''}`}
          onClick={() => setTab('lessons')}
        >
          <GraduationCap size={14} /> {alsoAssistant ? 'Lesson Log & Roll' : 'Lesson Log'}
        </button>
        <button
          type="button"
          className={`dir-segment-btn ${tab === 'signups' ? 'active' : ''}`}
          onClick={() => setTab('signups')}
        >
          <ClipboardSignature size={14} /> Forms
        </button>
      </nav>

      <main id="main" className="dir-content" tabIndex={-1}>
        <p className="dir-scope no-print">Lesson log, grades, student initials, and your own forms{alsoAssistant ? ', plus roll for your ensembles' : ''}.</p>
        <StatusStrips />
        {tab === 'signups' && <SignupsView />}
        {tab === 'lessons' && <MyLessonsView />}
        {tab === 'lessons' && alsoAssistant && (
          allowed.length === 0 ? (
            <div className="dir-empty" style={{ marginTop: 24 }}>
              <h3>No ensembles assigned for roll</h3>
              <p>Ask a director to assign your ensembles from the Directors screen.</p>
            </div>
          ) : (
            <div style={{ marginTop: 32 }}>
              <h2 className="dir-section-title">Take Roll</h2>
              <AttendanceView allowedEnsembleIds={allowed} assistantMode />
            </div>
          )
        )}
        {/* "Just my lessons, on my phone" (#my-calendar) — the applied
            teacher's own studio plus school-wide days, nothing else. Lessons
            tab only: the Sign-ups tab ends with its own appointments-calendar
            panel, and two calendar panels stacked read as a choice nobody
            asked to make. */}
        {!__ORG_PERSONNEL__ && tab === 'lessons' && <div style={{ marginTop: 32 }}><MyCalendarFeedPanel /></div>}
      </main>

      <WriteTray />
    </div>
  );
}
