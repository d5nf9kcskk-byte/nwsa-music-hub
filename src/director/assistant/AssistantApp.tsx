import '../director.css';
import { StaffDisplayMenu } from '../StaffDisplayMenu';
import '../uiUpdates.css';
import '../dirShell.css';
import '../hub2Staff.css';
import type { User } from 'firebase/auth';
import { useNavigate } from 'react-router';
import {
  ExternalLink, LogOut, ClipboardList, CalendarDays, Music, ClipboardSignature, Megaphone, Mic,
} from 'lucide-react';
import { WriteTray } from '../components/WriteTray';
import { StatusStrips } from '../../shared/StatusStrips';
import { MyCalendarFeedPanel } from '../components/MyCalendarFeedPanel';
import { MyRequestsPanel } from './MyRequestsPanel';
import { AttendanceView } from '../attendance/AttendanceView';
import { ScheduleView } from '../schedule/ScheduleView';
import { RepertoireManager } from '../repertoire/RepertoireManager';
import { SignupsView } from '../signups/SignupsView';
import { AnnouncementManager } from '../announcements/AnnouncementManager';
import { ReadAloudView } from '../readAloud/ReadAloudView';
import { useCurrentDirector } from '../currentDirector';
import { assistantHasCapability } from '../directorRoles';
import type { AssistantCapability } from '../types';
import { ORG } from '../../org';
import { SkipToMain } from '../../shared/SkipToMain';
import { useDissolvedState } from '../../shared/hub2Dissolve';
import { leaveOverlays, mayLeave } from '../../shared/overlayBack';

// A personnel build deploys no staffFeed, so it offers no "My calendar".
declare const __ORG_PERSONNEL__: boolean;

type AsstTab = 'roll' | 'readAloud' | AssistantCapability;

/**
 * Student Assistant shell (#roles). Baseline is take-roll for assigned
 * ensembles. Optional extras (schedule / repertoire / sign-ups /
 * announcements) come from `assistantCapabilities` on their directors doc —
 * never contacts, notes, or grades.
 */
export function AssistantApp({ user, signOut }: { user: User; signOut: () => void }) {
  const navigate = useNavigate();
  const me = useCurrentDirector();
  const allowed = me?.assignedEnsembleIds ?? [];
  const caps = me?.assistantCapabilities ?? [];
  // A tab is a page here, so it changes the way every page does (#hub2-motion).
  const [tab, show] = useDissolvedState<AsstTab>('roll');
  // An open form with typed words asks first, as its own Back does.
  const setTab = (t: typeof tab) => { if (t === tab || mayLeave()) show(t); };

  const title =
    tab === 'roll' ? 'Take Roll'
    : tab === 'readAloud' ? 'Read-Aloud'
    : tab === 'schedule' ? 'Schedule'
      : tab === 'repertoire' ? 'Repertoire'
        : tab === 'signups' ? 'Forms'
          : 'Announcements';

  const sub =
    caps.length === 0
      ? 'Roll for your ensembles, and what to announce to them.'
      : 'Roll saves right away. Everything else goes to a director to approve.';

  return (
    <div className="dir-app">
      <SkipToMain />

      <header className="dir-header">
        <div className="dir-header-brand">
          <button type="button" className="dir-logo-chip" aria-label="Take Roll" onClick={() => setTab('roll')}>
            <img src={`${import.meta.env.BASE_URL}${ORG.markFile}`} alt={ORG.orgShortName} className="dir-header-mark" />
          </button>
          <div>
            <div className="dir-header-title">{title}</div>
            <div className="dir-header-sub">
              <span className="dir-panel-tag">Student Assistant</span> {me?.name ?? user.displayName ?? ORG.appName}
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

      {/* Roll and Read-Aloud are every assistant's baseline (#read-aloud). */}
      <nav className="dir-classroom-tabs no-print" aria-label="Assistant sections" style={{ display: 'flex', gap: 8, padding: '8px 12px', flexWrap: 'wrap' }}>
        <button type="button" className={`dir-segment-btn ${tab === 'roll' ? 'active' : ''}`} onClick={() => setTab('roll')}>
          <ClipboardList size={14} /> Take Roll
        </button>
        <button type="button" className={`dir-segment-btn ${tab === 'readAloud' ? 'active' : ''}`} onClick={() => setTab('readAloud')}>
          <Mic size={14} /> Read-Aloud
        </button>
        {assistantHasCapability(me, 'schedule') && (
          <button type="button" className={`dir-segment-btn ${tab === 'schedule' ? 'active' : ''}`} onClick={() => setTab('schedule')}>
            <CalendarDays size={14} /> Schedule
          </button>
        )}
        {assistantHasCapability(me, 'repertoire') && (
          <button type="button" className={`dir-segment-btn ${tab === 'repertoire' ? 'active' : ''}`} onClick={() => setTab('repertoire')}>
            <Music size={14} /> Repertoire
          </button>
        )}
        {assistantHasCapability(me, 'signups') && (
          <button type="button" className={`dir-segment-btn ${tab === 'signups' ? 'active' : ''}`} onClick={() => setTab('signups')}>
            <ClipboardSignature size={14} /> Forms
          </button>
        )}
        {assistantHasCapability(me, 'announcements') && (
          <button type="button" className={`dir-segment-btn ${tab === 'announcements' ? 'active' : ''}`} onClick={() => setTab('announcements')}>
            <Megaphone size={14} /> Announcements
          </button>
        )}
      </nav>

      <main id="main" className="dir-content" tabIndex={-1}>
        <p className="dir-scope no-print">{sub}</p>
        <StatusStrips />
        {allowed.length === 0 && (tab === 'roll' || tab === 'schedule' || tab === 'readAloud') ? (
          <div className="dir-empty">
            <h3>No ensembles assigned yet</h3>
            <p>
              Ask a director to assign your ensembles from the Directors screen,
              then their rehearsals show up here for roll
              {assistantHasCapability(me, 'schedule') ? ' and schedule edits' : ''}.
            </p>
          </div>
        ) : (
          <>
            {tab === 'roll' && <AttendanceView allowedEnsembleIds={allowed} assistantMode />}
            {tab === 'readAloud' && <ReadAloudView allowedEnsembleIds={allowed} />}
            {tab === 'schedule' && <ScheduleView assistantMode allowedEnsembleIds={allowed} />}
            {tab === 'repertoire' && <RepertoireManager asTab onClose={() => setTab('roll')} />}
            {tab === 'signups' && <SignupsView />}
            {tab === 'announcements' && <AnnouncementManager asTab onClose={() => setTab('roll')} />}
          </>
        )}
        {/* What went up for approval and what came back (#approvals). */}
        {/* Every assistant can send a read-aloud point now, so every one
            sees what came back. */}
        <div style={{ marginTop: 28 }}><MyRequestsPanel /></div>
        {/* "Just my rooms, on my phone" (#my-calendar). */}
        {__ORG_PERSONNEL__ ? null : <div style={{ marginTop: 32 }}><MyCalendarFeedPanel /></div>}
      </main>

      <WriteTray />
    </div>
  );
}
