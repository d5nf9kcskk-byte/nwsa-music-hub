import { announcementPreview as preview } from '../../shared/announcementPreview';
import { useMemo, useState } from 'react';
import { ClipboardList, ClipboardCheck, Users, Calendar, Music, Megaphone, Clock, MapPin, UserCog, Armchair, FolderOpen, UserPlus, AlertTriangle, ChevronRight, Mail } from 'lucide-react';
import { SeatingManager } from '../seating/SeatingManager';
import { EnsembleRosterEditor } from './EnsembleRosterEditor';
import { EventTypeIcon } from '../schedule/EventTypeIcon';
import { noteAfterWord } from '../../shared/changeNoteEs';
import { GroupStaffPanel } from '../components/GroupStaffPanel';
import { useEnsembles } from '../hooks/useEnsembles';
import { useEvents } from '../hooks/useEvents';
import { useStudents } from '../hooks/useStudents';
import { useAnnouncements, visibleAnnouncements, useMinuteTick } from '../hooks/useAnnouncements';
import { useAssignments } from '../hooks/useAssignments';
import { useDocuments } from '../hooks/useDocuments';
import { todayStr, parseDate, formatTimeRange, keepTimes, ensembleColor, EVENT_TYPE_ICON, isClassGroup, isCollegeGroup, isPublished, isAssignmentOpen, byDueDateOpenFirst, assignmentEmoji, groupKindLabel, WEEKDAY_LABELS } from '../utils';
import { staffForGroupPage } from '../groupStaff';
import { groupScheduleAlerts, groupUrgentAnnouncements } from '../../shared/groupAlerts';
import { AlertGroupSections } from '../../shared/AlertGroupSections';
import type { DirNavigate } from '../types-nav';
import { forSections } from '../../shared/postAudience';
import { isOver, orgClock } from '../../shared/memberView';
import { ORG } from '../../org';

// Build-time literal (vite.config.ts `define`), as in DirectorApp.tsx. An
// adult orchestra's hub keeps the calendar, the music and the paperwork; the
// rows built on a student roster (roll, roster, assignments, moving a student,
// seating by student) are not offered there (#adult-cleanup). Its people are
// on the Personnel tab.
declare const __ORG_PERSONNEL__: boolean;

/** Per-ensemble dashboard: next rehearsal, upcoming concerts, quick links. */
export function EnsembleHubView({ ensembleId, onNavigate }: { ensembleId: string; onNavigate: DirNavigate }) {
  const { ensembles } = useEnsembles();
  const { events } = useEvents();
  const { students } = useStudents();
  const { announcements } = useAnnouncements();
  const { assignments } = useAssignments();
  const { documents } = useDocuments();
  const now = useMinuteTick();

  const ensemble = ensembles.find(e => e.id === ensembleId);
  const today = todayStr();
  const [showSeating, setShowSeating] = useState(false);
  const [addingStudents, setAddingStudents] = useState(false);

  const mine = useMemo(
    () => (__ORG_PERSONNEL__ ? events.filter(e => !isOver(e, today, orgClock(ORG.timezone).now)) : events)
      .filter(e => e.ensembleIds.includes(ensembleId) && e.status !== 'Cancelled' && e.date >= today)
      .sort((a, b) => a.date.localeCompare(b.date) || (a.startTime ?? '99').localeCompare(b.startTime ?? '99')),
    [events, ensembleId, today],
  );
  const isClass = isClassGroup(ensemble ?? { kind: 'ensemble' });
  const ahead = mine.filter(e => !isOver(e, today, orgClock(ORG.timezone).now));
  const nextMeeting = isClass
    ? ahead.find(e => e.type === 'Class' || e.type === 'Rehearsal')
    : ahead.find(e => e.type === 'Rehearsal');
  const upcomingConcerts = mine.filter(e => isClass ? e.type !== 'Class' && e.type !== 'Rehearsal' : e.type !== 'Rehearsal').slice(0, 5);
  const rosterCount = students.filter(s => s.status === 'Active' && s.ensembleIds?.includes(ensembleId)).length;
  const myAnnouncements = announcements.filter(a => a.ensembleId === null || a.ensembleId === ensembleId).length;

  // The same three things the group's PUBLIC page lists (#one-nav): what is
  // due, the handouts, the notices. This screen showed three buttons and a
  // count, so a director could not see what a student sees without leaving it.
  const groupAssignments = useMemo(
    () => assignments
      .filter(a => a.ensembleIds.includes(ensembleId) && isAssignmentOpen(a, today, now))
      .sort(byDueDateOpenFirst(today))
      .slice(0, 5),
    [assignments, ensembleId, today, now],
  );
  const groupDocs = useMemo(
    () => documents.filter(d => d.ensembleIds.includes(ensembleId) && isPublished(d, now)).slice(0, 5),
    [documents, ensembleId, now],
  );

  const scheduleAlerts = useMemo(() =>
    events
      .filter(e => {
        if (e.date < today) return false;
        if (e.status !== 'Cancelled' && !e.changeNote) return false;
        return e.ensembleIds.includes(ensembleId) || e.ensembleIds.length === 0;
      })
      .sort((a, b) => a.date.localeCompare(b.date) || (a.startTime ?? '99').localeCompare(b.startTime ?? '99')),
    [events, ensembleId, today],
  );
  const urgentAlerts = useMemo(
    () => visibleAnnouncements(announcements, today, [ensembleId], now).filter(a => a.priority === 'urgent'),
    [announcements, today, ensembleId, now],
  );
  const urgentGroups = useMemo(() => groupUrgentAnnouncements(urgentAlerts, ensembles), [urgentAlerts, ensembles]);
  const scheduleGroups = useMemo(() => groupScheduleAlerts(scheduleAlerts, ensembles), [scheduleAlerts, ensembles]);

  if (!ensemble) return <div className="dir-loading">Loading…</div>;
  const color = ensembleColor(ensemble);
  const staff = staffForGroupPage(ensemble, null, ensembles);
  const staffHeading = isClass ? 'Teacher' : __ORG_PERSONNEL__ ? 'Conductor' : 'Director';

  const fmtDay = (d: string) => parseDate(d).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });

  return (
    <div className="dir-tab-page">
      <div className="dir-hub-hero" style={{ borderColor: color }}>
        <span className="dir-ens-swatch" style={{ background: color, height: 44 }} />
        <div>
          <div className="dir-today-title">{ensemble.name}</div>
          <div className="dir-ens-sub">
            {[
              __ORG_PERSONNEL__ ? '' : `${rosterCount} active student${rosterCount === 1 ? '' : 's'}`,
              groupKindLabel(ensemble),
              // Course number and semester read the same here as on the public
              // page, which is where a director goes to check them.
              (isClass || isCollegeGroup(ensemble)) ? ensemble.courseCode : '',
              (isClass || isCollegeGroup(ensemble)) ? ensemble.term : '',
              ensemble.defaultLocation,
              (ensemble.meetingDays ?? []).map(d => WEEKDAY_LABELS[d]).join(' '),
              keepTimes(formatTimeRange(ensemble.defaultStartTime, ensemble.defaultEndTime)),
            ].filter(Boolean).join('\u00a0· ')}
          </div>
        </div>
        {!__ORG_PERSONNEL__ && (
        <div style={{ marginLeft: 'auto', display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {/* Contacting people lives on the roster, where the addresses are —
              this arrives there with the whole group already ticked, which is
              the only difference between "two taps" and "go find them". */}
          {rosterCount > 0 && (
            <button
              className="dir-btn dir-btn-ghost dir-sc-small"
              onClick={() => onNavigate('roster', { ensembleId, selectAll: true })}
            >
              <Mail size={14} style={{ verticalAlign: '-2px' }} /> Email / text
            </button>
          )}
          <button className="dir-btn dir-btn-primary dir-sc-small" onClick={() => setAddingStudents(true)}>
            <UserPlus size={14} style={{ verticalAlign: '-2px' }} /> Add students
          </button>
        </div>
        )}
      </div>

      {!__ORG_PERSONNEL__ && rosterCount === 0 && (
        <div className="dir-field-hint" style={{ padding: '0 16px' }}>
          {isClass
            ? <>This class has no students yet. Tap <strong>Add students</strong> above to build its roster.</>
            : <>This ensemble has no students yet. Tap <strong>Add students</strong> above to build its roster.</>}
        </div>
      )}

      {staff.length > 0 && (
        <div className="dir-page-body" style={{ paddingTop: 0 }}>
          <GroupStaffPanel staff={staff} heading={staff.length === 1 ? staffHeading : `${staffHeading}s`} />
        </div>
      )}

      <div className="dir-page-body">
        {(scheduleAlerts.length > 0 || urgentAlerts.length > 0) && (
          <>
            <div className="dir-form-section-label">
              <AlertTriangle size={13} style={{ verticalAlign: '-1px', marginRight: 4 }} />
              Alerts
            </div>
            <p className="dir-field-hint" style={{ marginTop: -6 }}>
              Schedule changes for {ensemble.name}, plus notices for everyone.
            </p>
            <AlertGroupSections
              groups={urgentGroups}
              headingClassName="dir-alert-group-title"
              sectionClassName="dir-alert-group"
              moreClassName="dir-alert-group-more"
              renderItem={a => (
                <button
                  key={a.id}
                  type="button"
                  className="dir-today-alert"
                  onClick={() => onNavigate('announcements', { announcementId: a.id })}
                >
                  {/* The heading over the rows says whose they are; on a personnel build only sections are left to say. */}
                  {__ORG_PERSONNEL__
                    ? forSections(a) && <span className="dir-alert-scope">{forSections(a)}</span>
                    : <span className="dir-alert-scope">{a.ensembleId == null ? 'Everyone' : ensemble.name}</span>}
                  {' '}{a.title}{a.body ? `\u00a0· ${preview(a.body, 80)}` : ''}
                </button>
              )}
            />
            <AlertGroupSections
              groups={scheduleGroups}
              headingClassName="dir-alert-group-title"
              sectionClassName="dir-alert-group"
              moreClassName="dir-alert-group-more"
              renderItem={e => (
                <button
                  key={e.id}
                  type="button"
                  className={e.status !== 'Cancelled' ? 'dir-today-alert changed' : 'dir-today-alert'}
                  onClick={() => onNavigate('schedule', { date: e.date, eventId: e.id })}
                >
                  {__ORG_PERSONNEL__ ? null : <span className="dir-alert-scope">
                    {e.ensembleIds.includes(ensembleId) ? ensemble.name : 'Everyone'}
                  </span>}
                  {' '}
                  {e.status === 'Cancelled' ? 'Cancelled' : 'Changed'}: {e.title || e.type}
                  {'\u00a0· '}{fmtDay(e.date)}
                  {noteAfterWord(e.changeNote, e.status !== 'Cancelled')}
                </button>
              )}
            />
          </>
        )}

        <div className="dir-form-section-label">{isClass ? 'Next meeting' : 'Next rehearsal'}</div>
        {nextMeeting ? (
          <div className="dir-today-card">
            <div className="dir-today-stripe" style={{ background: color }} />
            <div className="dir-today-body">
              <button
                type="button"
                className="dir-today-open"
                onClick={() => onNavigate('schedule', { date: nextMeeting.date, eventId: nextMeeting.id })}
              >
                <span className="dir-today-name">
                  {fmtDay(nextMeeting.date)}{nextMeeting.date === today ? '\u00a0· today' : ''}
                  <ChevronRight size={15} className="dir-today-open-chev" />
                </span>
              </button>
              <div className="dir-today-meta">
                {nextMeeting.startTime && <span><Clock size={13} /> {keepTimes(formatTimeRange(nextMeeting.startTime, nextMeeting.endTime))}</span>}
                {nextMeeting.location && <span><MapPin size={13} /> {nextMeeting.location}</span>}
              </div>
              {nextMeeting.changeNote && <div className="dir-today-change">⚠ {nextMeeting.changeNote}</div>}
              <div className="dir-today-actions">
                {!__ORG_PERSONNEL__ && nextMeeting.date === today && (
                  <button className="dir-btn dir-btn-primary dir-today-action" onClick={() => onNavigate('roll', { ensembleId })}>
                    <ClipboardList size={15} /> Take Roll
                  </button>
                )}
                <button className="dir-btn dir-btn-ghost dir-today-action" onClick={() => onNavigate('schedule', { date: nextMeeting.date, eventId: nextMeeting.id })}>
                  {isClass ? 'Details' : 'Details / repertoire'}
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="dir-empty-inline">{isClass ? 'No upcoming meetings on the calendar.' : 'No upcoming rehearsals on the calendar.'}</div>
        )}

        <div className="dir-form-section-label">{isClass ? 'Upcoming events' : 'Upcoming concerts & events'}</div>
        {upcomingConcerts.length === 0 ? (
          <div className="dir-empty-inline">No concerts or events scheduled yet.</div>
        ) : (
          upcomingConcerts.map(c => (
            <button key={c.id} className="dir-ens-row dir-sc-pick" onClick={() => onNavigate('schedule', { date: c.date, eventId: c.id })}>
              <span className="dir-today-icon">{__ORG_PERSONNEL__ ? <EventTypeIcon type={c.type} size={16} /> : EVENT_TYPE_ICON[c.type]}</span>
              <div className="dir-ens-info">
                <div className="dir-ens-name">{c.title || c.type}</div>
                <div className="dir-ens-sub">{fmtDay(c.date)}{c.startTime ? `\u00a0· ${keepTimes(formatTimeRange(c.startTime, c.endTime))}` : ''}{c.location ? `\u00a0· ${c.location}` : ''}</div>
              </div>
            </button>
          ))
        )}

        {!__ORG_PERSONNEL__ && <div className="dir-form-section-label">Assignments &amp; exams</div>}
        {__ORG_PERSONNEL__ ? null : groupAssignments.length === 0 ? (
          <div className="dir-empty-inline">Nothing assigned right now.</div>
        ) : (
          groupAssignments.map(a => (
            <button key={a.id} className="dir-ens-row dir-sc-pick" onClick={() => onNavigate('assignments', { assignmentId: a.id })}>
              <span className="dir-today-icon">{assignmentEmoji(a.type)}</span>
              <div className="dir-ens-info">
                <div className="dir-ens-name">{a.title}</div>
                <div className="dir-ens-sub">{a.type}&nbsp;· due {fmtDay(a.dueDate)}</div>
              </div>
            </button>
          ))
        )}

        <div className="dir-form-section-label">Documents</div>
        {groupDocs.length === 0 ? (
          <div className="dir-empty-inline">No documents for this group yet.</div>
        ) : (
          groupDocs.map(d => (
            <button key={d.id} className="dir-ens-row dir-sc-pick" onClick={() => onNavigate('documents', { ensembleId })}>
              <span className="dir-today-icon"><FolderOpen size={16} /></span>
              <div className="dir-ens-info">
                <div className="dir-ens-name">{d.title}</div>
                <div className="dir-ens-sub">{d.category}</div>
              </div>
            </button>
          ))
        )}

        <div className="dir-form-section-label">Everything for {ensemble.name}</div>
        <div className="dir-hub-grid">
          {!__ORG_PERSONNEL__ && (
            <button className="dir-hub-btn" onClick={() => onNavigate('roll', { ensembleId })}>
              <ClipboardList size={20} /> Take Roll
            </button>
          )}
          {!__ORG_PERSONNEL__ && (
            <button className="dir-hub-btn" onClick={() => onNavigate('roster', { ensembleId })}>
              <Users size={20} /> Roster
            </button>
          )}
          {!__ORG_PERSONNEL__ && (
            <button className="dir-hub-btn" onClick={() => setAddingStudents(true)}>
              <UserPlus size={20} /> Add / Remove Students
            </button>
          )}
          <button className="dir-hub-btn" onClick={() => onNavigate('schedule', { ensembleId })}>
            <Calendar size={20} /> Schedule
          </button>
          {/* A class has no shared repertoire library and no seating chart
              (#classes). A master class's music is picked per meeting, on the
              meeting itself — see the event form's "Pieces being played". */}
          {!isClass && (
            <button className="dir-hub-btn" onClick={() => onNavigate('repertoire', { ensembleId })}>
              <Music size={20} /> Repertoire
            </button>
          )}
          {!__ORG_PERSONNEL__ && (
            <button className="dir-hub-btn" onClick={() => onNavigate('assignments', { ensembleId })}>
              <ClipboardCheck size={20} /> Assignments
            </button>
          )}
          <button className="dir-hub-btn" onClick={() => onNavigate('documents', { ensembleId })}>
            <FolderOpen size={20} /> Documents
          </button>
          <button className="dir-hub-btn" onClick={() => onNavigate('announcements', { ensembleId })}>
            <Megaphone size={20} /> Announcements{myAnnouncements > 0 ? ` (${myAnnouncements})` : ''}
          </button>
          {!__ORG_PERSONNEL__ && (
            <button className="dir-hub-btn" onClick={() => onNavigate('scheduleChanges', { ensembleId })}>
              <UserCog size={20} /> Move a Student
            </button>
          )}
          {!__ORG_PERSONNEL__ && !isClass && (
            <button className="dir-hub-btn" onClick={() => setShowSeating(true)}>
              <Armchair size={20} /> Seating
            </button>
          )}
        </div>
      </div>

      {showSeating && (
        <SeatingManager ensembleId={ensembleId} ensembleName={ensemble.name} onClose={() => setShowSeating(false)} />
      )}

      {addingStudents && (
        <EnsembleRosterEditor
          ensembleId={ensembleId}
          ensembleName={ensemble.name}
          onNavigate={onNavigate}
          onClose={() => setAddingStudents(false)}
        />
      )}
    </div>
  );
}
