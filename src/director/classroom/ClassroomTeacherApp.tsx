import '../director.css';
import { StaffDisplayMenu } from '../StaffDisplayMenu';
import '../uiUpdates.css';
import '../dirShell.css';
import '../hub2Staff.css';
import type { User } from 'firebase/auth';
import { useNavigate } from 'react-router';
import { ExternalLink, LogOut, ClipboardList, ClipboardCheck, FileText } from 'lucide-react';
import { WriteTray } from '../components/WriteTray';
import { StatusStrips } from '../../shared/StatusStrips';
import { MyCalendarFeedPanel } from '../components/MyCalendarFeedPanel';
import { AttendanceView } from '../attendance/AttendanceView';
import { AssignmentsView } from '../assignments/AssignmentsView';
import { DocumentsView } from '../documents/DocumentsView';
import { useCurrentDirector } from '../currentDirector';
import { ORG } from '../../org';
import { SkipToMain } from '../../shared/SkipToMain';
import { useDissolvedState } from '../../shared/hub2Dissolve';
import { leaveOverlays, mayLeave } from '../../shared/overlayBack';

// A personnel build deploys no staffFeed, so it offers no "My calendar".
declare const __ORG_PERSONNEL__: boolean;

type ClassTab = 'roll' | 'assignments' | 'documents';

/**
 * The whole app for a Classroom Teacher sign-in (#roles): theory sections,
 * music appreciation, and other class groups. Scoped to `assignedEnsembleIds`
 * — roll, assignments, and documents for those classes only.
 */
export function ClassroomTeacherApp({ user, signOut }: { user: User; signOut: () => void }) {
  const navigate = useNavigate();
  const me = useCurrentDirector();
  const allowed = me?.assignedEnsembleIds ?? [];
  // A tab is a page here, so it changes the way every page does (#hub2-motion).
  const [tab, show] = useDissolvedState<ClassTab>('roll');
  // An open form with typed words asks first, as its own Back does.
  const setTab = (t: typeof tab) => { if (t === tab || mayLeave()) show(t); };

  return (
    <div className="dir-app">
      <SkipToMain />

      <header className="dir-header">
        <div className="dir-header-brand">
          <button type="button" className="dir-logo-chip" aria-label="Take Roll" onClick={() => setTab('roll')}>
            <img src={`${import.meta.env.BASE_URL}${ORG.markFile}`} alt={ORG.orgShortName} className="dir-header-mark" />
          </button>
          <div>
            <div className="dir-header-title">
              {tab === 'roll' ? 'Take Roll' : tab === 'assignments' ? 'Assignments' : 'Documents'}
            </div>
            <div className="dir-header-sub">
              <span className="dir-panel-tag">Classroom Teacher</span> {me?.name ?? user.displayName ?? ORG.appName}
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

      <nav className="dir-classroom-tabs no-print" aria-label="Classroom sections" style={{ display: 'flex', gap: 8, padding: '8px 12px', flexWrap: 'wrap' }}>
        <button type="button" className={`dir-segment-btn ${tab === 'roll' ? 'active' : ''}`} onClick={() => setTab('roll')}>
          <ClipboardList size={14} /> Take Roll
        </button>
        <button type="button" className={`dir-segment-btn ${tab === 'assignments' ? 'active' : ''}`} onClick={() => setTab('assignments')}>
          <ClipboardCheck size={14} /> Assignments
        </button>
        <button type="button" className={`dir-segment-btn ${tab === 'documents' ? 'active' : ''}`} onClick={() => setTab('documents')}>
          <FileText size={14} /> Documents
        </button>
      </nav>

      <main id="main" className="dir-content" tabIndex={-1}>
        <p className="dir-scope no-print">Your class sections only.</p>
        <StatusStrips />
        {allowed.length === 0 ? (
          <div className="dir-empty">
            <h3>No classes assigned yet</h3>
            <p>Ask a director to assign your class sections from the Directors screen, then roll, assignments, and documents show up here.</p>
          </div>
        ) : (
          <>
            {tab === 'roll' && <AttendanceView allowedEnsembleIds={allowed} assistantMode />}
            {tab === 'assignments' && <AssignmentsView allowedEnsembleIds={allowed} />}
            {tab === 'documents' && <DocumentsView allowedEnsembleIds={allowed} />}
          </>
        )}
        {/* "Just my classes, on my phone" (#my-calendar) — bottom of the page,
            the same place every other put-this-in-my-calendar link lives. */}
        {__ORG_PERSONNEL__ ? null : <div style={{ marginTop: 32 }}><MyCalendarFeedPanel /></div>}
      </main>

      <WriteTray />
    </div>
  );
}
