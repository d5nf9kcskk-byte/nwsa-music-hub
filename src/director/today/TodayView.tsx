import { lazy, Suspense, useMemo, useState } from 'react';
import { ClipboardList, MapPin, Clock, Music, GraduationCap, CalendarPlus, Users, Megaphone, ChevronRight, ChevronDown, ChevronUp, Plus, MessageSquarePlus, UserCog, Pencil, Inbox, Pin, QrCode } from 'lucide-react';
import { useEnsembles } from '../hooks/useEnsembles';
import { useEvents } from '../hooks/useEvents';
import { useStudents } from '../hooks/useStudents';
import { useRepertoire } from '../hooks/useRepertoire';
import { useRosterOverrides } from '../hooks/useRosterOverrides';
import { useAnnouncements, visibleAnnouncements, useMinuteTick, homeAnnouncementOrder } from '../hooks/useAnnouncements';
import { useStaffNotices, activeNotices } from '../hooks/useStaffNotices';
import { useAllAttendance } from '../hooks/useAttendance';
import { doc, updateDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { SeasonChecklist } from './SeasonChecklist';
import { NewYear } from './NewYear';
import { QrKitView } from '../qr/QrKitView';
import { useAssignments } from '../hooks/useAssignments';
import { resolveRoster } from '../rosterResolver';
import { isSharedBlock, sharedBlockLabel } from '../../shared/sharedBlock';
import { todayStr, parseDate, formatTimeRange, ensembleColor, addDays, assignmentEmoji, rollTarget, CONCERT_COLOR, ASSIGN_COLOR } from '../utils';
import { eventIcon } from '../groupIcon';
import { EventTypeIcon } from '../schedule/EventTypeIcon';
import { noteAfterWord, noteAlone } from '../../shared/changeNoteEs';
import type { Announcement, CalendarEvent, Ensemble } from '../types';
import type { DirNavigate } from '../types-nav';
import { Linkify } from '../components/Linkify';
import { EnsembleFilter } from '../components/EnsembleFilter';
import { PostMark, PostText } from '../../shared/PostText';
import { AnnouncementPreview } from '../announcements/AnnouncementPreview';
import { composerBirthdaysOn, birthdayLine, musicHolidayOn } from '../../shared/whimsy';
import { DIRECTOR_FEEDBACK_FORM_URL } from '../feedbackForm';
import { groupScheduleAlerts } from '../../shared/groupAlerts';
import { AlertGroupSections } from '../../shared/AlertGroupSections';
import { ORG } from '../../org';
import { forSections } from '../../shared/postAudience';
import { backdropClose } from '../../shared/backdropClose';

// Build-time literal (vite.config.ts `define`), as in DirectorApp.tsx. An
// adult orchestra's Today has no student roll, requests, lessons or
// assignments on it (#adult-cleanup): those screens are not in its shell.
declare const __ORG_PERSONNEL__: boolean;
// Players' requests and unread messages (personnel orgs): its own chunk, so
// the school's bundle never loads the office hooks.
const TodayWaiting = __ORG_PERSONNEL__ ? lazy(() => import('./TodayWaiting')) : null;

const ENS_PREF_KEY = 'dir.today.ensemble';
/** AISO's stand-in for a list it does not have. One array, so nothing below is worked out again. */
const NO_ROWS: never[] = [];

/** Director landing page: same shape as the public home, plus editing jumps.
 *  `requestCount` is the nav badge's number (#requests), handed down so the
 *  two can never disagree; on a phone the badge is behind the ☰. */
export function TodayView({ onNavigate, requestCount = 0 }: { onNavigate: DirNavigate; requestCount?: number }) {
  const { ensembles } = useEnsembles();
  // Kept whole: AISO reads `loading` from it, and one more name in the braces would change the school's build.
  const calendar = useEvents();
  const { events } = calendar;
  // No screen of AISO's writes the five NO_ROWS lists, so it opens no live query for them. The condition is a build-time
  // literal: the hook order is fixed for any one build, and a school build folds it away.
  /* eslint-disable react-hooks/rules-of-hooks */
  const { students } = __ORG_PERSONNEL__ ? { students: NO_ROWS } : useStudents();
  const { pieces } = useRepertoire();
  const { overrides } = __ORG_PERSONNEL__ ? { overrides: NO_ROWS } : useRosterOverrides();
  const { announcements } = useAnnouncements();
  const { notices, dismissNotice } = __ORG_PERSONNEL__ ? { notices: NO_ROWS, dismissNotice: () => {} } : useStaffNotices();
  const now = useMinuteTick(); // scheduled posts appear the minute they go live
  const { assignments } = __ORG_PERSONNEL__ ? { assignments: NO_ROWS } : useAssignments();
  const { records: allAttendance } = __ORG_PERSONNEL__ ? { records: NO_ROWS } : useAllAttendance();
  /* eslint-enable react-hooks/rules-of-hooks */
  const [showChecklist, setShowChecklist] = useState(false);
  const [showQrKit, setShowQrKit] = useState(false);
  const [previewingAnn, setPreviewingAnn] = useState<Announcement | null>(null);
  const [showAllAnn, setShowAllAnn] = useState(false);
  const [ensembleId, setEnsembleId] = useState(() => {
    try { return localStorage.getItem(ENS_PREF_KEY) ?? ''; } catch { return ''; }
  });

  const today = todayStr();
  const eventsById = useMemo(() => Object.fromEntries(events.map(e => [e.id, e])), [events]);
  const piecesById = useMemo(() => Object.fromEntries(pieces.map(p => [p.id, p])), [pieces]);
  const ensembleMap = useMemo(() => Object.fromEntries(ensembles.map(e => [e.id, e])), [ensembles]);
  const studentsById = useMemo(() => Object.fromEntries(students.map(s => [s.id, s])), [students]);

  function pickEnsemble(id: string) {
    setEnsembleId(id);
    try { localStorage.setItem(ENS_PREF_KEY, id); } catch { /* private mode */ }
  }

  const matchesEns = (e: CalendarEvent) => !ensembleId || e.ensembleIds.length === 0 || e.ensembleIds.includes(ensembleId);

  const todays = useMemo(() =>
    events.filter(e => e.date === today).filter(matchesEns)
      .sort((a, b) => (a.startTime ?? '99').localeCompare(b.startTime ?? '99')),
    [events, today, ensembleId]);

  const future = useMemo(() =>
    events.filter(e => e.date > today && e.status !== 'Cancelled').filter(matchesEns)
      .sort((a, b) => a.date.localeCompare(b.date) || (a.startTime ?? '99').localeCompare(b.startTime ?? '99')),
    [events, today, ensembleId]);

  const upRehearsals = future.filter(e => e.type === 'Rehearsal' || e.type === 'Sectional').slice(0, 6);
  const upClasses = future.filter(e => e.type === 'Class').slice(0, 5);
  const upConcerts = future.filter(e => e.type === 'Concert').slice(0, 4);
  const upEvents = future.filter(e => e.type === 'Event').slice(0, 5);
  const upAssignments = useMemo(() =>
    assignments
      .filter(a => a.dueDate >= today)
      .filter(a => !ensembleId || a.ensembleIds.includes(ensembleId) || (a.studentIds?.length ?? 0) > 0)
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate)).slice(0, 5),
    [assignments, today, ensembleId]);

  // Roll reminders (§5.1): nudge while a rehearsal or concert is live and
  // un-rolled (#concert-roll), and again after it ends (through yesterday) if
  // roll was never taken. Receipt absence is the trigger — stampReceipt()
  // writes `rollTaken` when the roll summary is opened, so no receipt means
  // roll was never finished.
  const nowD = new Date(now);
  const nowHM = `${String(nowD.getHours()).padStart(2, '0')}:${String(nowD.getMinutes()).padStart(2, '0')}`;
  const yesterday = addDays(today, -1);
  const rollNudges = useMemo(() => {
    const needsRoll = (e: CalendarEvent) =>
      (e.type === 'Rehearsal' || e.type === 'Sectional' || e.type === 'Concert') && e.ensembleIds.length > 0 &&
      e.status !== 'Cancelled' && !!e.startTime &&
      Object.keys(e.rollTaken ?? {}).length === 0;
    const candidates = __ORG_PERSONNEL__ ? [] : events.filter(needsRoll).filter(matchesEns);
    return {
      live: candidates.filter(e => e.date === today && e.startTime! <= nowHM && nowHM <= (e.endTime ?? '23:59')),
      missed: candidates.filter(e => e.date === yesterday || (e.date === today && (e.endTime ?? '23:59') < nowHM)),
    };
  }, [events, today, yesterday, nowHM, ensembleId]);

  const alerts = useMemo(() =>
    events.filter(e => e.date === today).filter(matchesEns)
      .filter(e => e.status === 'Cancelled' || e.changeNote),
    [events, today, ensembleId]);
  const alertGroups = useMemo(() => groupScheduleAlerts(alerts, ensembles), [alerts, ensembles]);

  // Every ensemble's announcements, whatever the picker above says: a director
  // sees the same posts the student site shows (the picker narrows the day's
  // schedule, not what was announced). Two at a time, the rest one tap away,
  // and they sit at the very top of Today.
  const allAnnouncements = useMemo(
    () => homeAnnouncementOrder(visibleAnnouncements(announcements, today, 'all', now)),
    [announcements, today, now]);
  const homeAnnouncements = showAllAnn ? allAnnouncements : allAnnouncements.slice(0, 2);

  const lessonsToday = useMemo(() =>
    overrides
      .filter(o => o.kind === 'lesson' && o.startDate && o.endDate && o.startDate <= today && today <= o.endDate)
      .filter(o => !ensembleId || o.ensembleId === ensembleId)
      .sort((a, b) => (a.startTime ?? '99').localeCompare(b.startTime ?? '99')),
    [overrides, today, ensembleId]);

  const orderedEns = useMemo(() => [...ensembles].sort((a, b) => a.order - b.order), [ensembles]);

  // Follow-up queue (#26): recent unexcused absences nobody has triaged.
  const followUps = useMemo(() => {
    const cutoff = addDays(today, -7);
    return allAttendance
      .filter(r => r.status === 'Absent' && !r.followUp && r.date < today && r.date >= cutoff)
      .filter(r => !ensembleId || r.ensembleId === ensembleId)
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [allAttendance, today, ensembleId]);
  const [showFollowUps, setShowFollowUps] = useState(false);
  const dateLabel = parseDate(today).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });

  // One label for an event's ensembles, so a combined block reads the same on
  // every row here as it does on the calendar and in a subscribed feed.
  const eventLabel = (e: CalendarEvent) => {
    if (e.title) return e.title;
    const names = e.ensembleIds.map(id => ensembleMap[id]?.name ?? '').filter(Boolean);
    if (isSharedBlock(e)) return sharedBlockLabel(names, { total: ensembles.length });
    return names.join(' + ') || e.type;
  };

  const upRow = (e: CalendarEvent) => (
    <button key={e.id} className="dir-up-row" data-event-type={e.type} onClick={() => onNavigate('schedule', { date: e.date, eventId: e.id })}>
      <span className="dir-up-date">{parseDate(e.date).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}</span>
      <span className="dir-up-dot" style={{ background: e.type === 'Concert' ? CONCERT_COLOR : ensembleColor(ensembleMap[e.ensembleIds[0]]) }} />
      <span className="dir-up-label">
        {eventLabel(e)}
        {e.startTime ? <span className="dir-up-time">{formatTimeRange(e.startTime, e.endTime)}</span> : __ORG_PERSONNEL__ && (e.type === 'Concert' || e.type === 'Rehearsal') ? <span className="dir-up-time">Time TBA</span> : null}
      </span>
      <ChevronRight size={15} className="dir-up-chev" />
    </button>
  );

  return (
    <div className="dir-tab-page">
      <div className="dir-today-hero">
        <NewYear />
        <div className="dir-today-date">{dateLabel}</div>
        {__ORG_PERSONNEL__ ? (
          <h1 className="dir-today-title" style={{ margin: 0 }}><Music size={20} aria-hidden="true" style={{ verticalAlign: '-2px' }} /> Today at {ORG.orgShortName}</h1>
        ) : <div className="dir-today-title">🎶 Today at {ORG.appName}</div>}
        {composerBirthdaysOn(new Date()).map(b => (
          <div key={b.name} className="dir-today-birthday">{birthdayLine(b, 'en', new Date())}</div>
        ))}
        {musicHolidayOn(new Date(), 'en') && (
          <div className="dir-today-birthday">{musicHolidayOn(new Date(), 'en')}</div>
        )}
      </div>

      {/* Announcements: first thing on Today, two at a time. */}
      {homeAnnouncements.length > 0 && (
        <div className="dir-page-body dir-today-announce">
          <div className="dir-section-head">
            <span><Megaphone size={14} /> Announcements</span>
            <button className="dir-link-btn" onClick={() => onNavigate('announcements')}>Manage</button>
          </div>
          {/* A row opens its preview on a tap anywhere; its title is a button,
              so Enter or Space opens it too (the click bubbles to the row). */}
          {homeAnnouncements.map(a => (
            <div key={a.id} className="dir-ens-row dir-announce-full" onClick={() => setPreviewingAnn(a)}>
              <span className="dir-ens-swatch" style={{ background: a.ensembleId ? ensembleColor(ensembleMap[a.ensembleId]) : '#64748b' }} />
              <div className="dir-ens-info">
                <div className="dir-ens-name"><button type="button" className="dir-open-title">{a.pinned ? (__ORG_PERSONNEL__ ? <><Pin size={13} aria-label="Pinned" style={{ verticalAlign: '-2px' }} /> </> : '📌 ') : ''}{a.title}</button>
                  {/* Urgent reads red and Important amber, as a cancelled and a changed block do. */}
                  <PostMark priority={a.priority} /></div>
                <PostText text={a.body} className="dir-announce-body" />
                <div className="dir-ens-sub">
                  {(__ORG_PERSONNEL__ ? forSections(a) : '') || (a.ensembleId ? ensembleMap[a.ensembleId]?.name : __ORG_PERSONNEL__ ? 'Everyone' : 'School-wide')}
                </div>
              </div>
              <button
                className="dir-icon-btn"
                onClick={e => { e.stopPropagation(); onNavigate('announcements', { announcementId: a.id }); }}
                aria-label="Edit announcement"
              >
                <Pencil size={16} />
              </button>
            </div>
          ))}
          {allAnnouncements.length > 2 && (
            <button className="dir-link-btn" onClick={() => setShowAllAnn(s => !s)}>
              {showAllAnn ? <><ChevronUp size={14} /> Show fewer</> : <><ChevronDown size={14} /> Show {allAnnouncements.length - 2} more</>}
            </button>
          )}
        </div>
      )}

      {/* Student-move notices (#two-doors §5.1): shown until each staff
          member dismisses their copy, and hidden once the move is past. */}
      {activeNotices(notices, today).map(n => (
        <div key={n.id} className="dir-staff-notice">
          <UserCog size={16} />
          <div className="dir-staff-notice-text">
            {n.text}
            {n.createdBy && <span className="dir-staff-notice-by"> — {n.createdBy}</span>}
          </div>
          <button className="dir-icon-btn" onClick={() => dismissNotice(n.id)} aria-label="Dismiss notice">×</button>
        </div>
      ))}

      {ensembles.length > 0 && (
        <EnsembleFilter ensembles={ensembles} value={ensembleId} onChange={pickEnsemble} />
      )}

      {/* The form is the school's own, so only a school build links to it. */}
      {!__ORG_PERSONNEL__ && (
        <a
          className="dir-feedback-banner"
          href={DIRECTOR_FEEDBACK_FORM_URL}
          target="_blank"
          rel="noreferrer"
        >
          <MessageSquarePlus size={18} />
          <span>
            <strong>See something wrong, or have an idea?</strong>
            {' '}Use the feedback form so it stays in one place (instead of texts or email).
          </span>
          <ChevronRight size={16} className="dir-up-chev" />
        </a>
      )}

      <div className="dir-page-body">
        {__ORG_PERSONNEL__ ? (TodayWaiting && <Suspense fallback={null}><TodayWaiting onNavigate={onNavigate} /></Suspense>) : requestCount > 0 && (
          <button className="dir-roll-nudge" onClick={() => onNavigate('requests')}>
            <Inbox size={15} style={{ verticalAlign: '-3px' }} /> {requestCount} student request{requestCount === 1 ? '' : 's'} waiting for your answer
          </button>
        )}
        {/* Roll reminders (§5.1) */}
        {rollNudges.live.map(e => (
          <button key={`live-${e.id}`} className="dir-roll-nudge" onClick={() => onNavigate('roll', rollTarget(e))}>
            <ClipboardList size={15} style={{ verticalAlign: '-3px' }} /> {eventLabel(e)} is underway — take roll
          </button>
        ))}
        {rollNudges.missed.map(e => (
          <button key={`missed-${e.id}`} className="dir-roll-nudge missed" onClick={() => onNavigate('roll', rollTarget(e))}>
            ⚠ Roll was never taken for {eventLabel(e)}{e.date === yesterday ? ' yesterday' : ''}
            {e.startTime ? ` (${formatTimeRange(e.startTime, e.endTime)})` : ''} — take it now
          </button>
        ))}

        {/* Alerts: today's cancellations / changes */}
        {alerts.length > 0 && (
          <AlertGroupSections
            groups={alertGroups}
            headingClassName="dir-alert-group-title"
            sectionClassName="dir-alert-group"
            moreClassName="dir-alert-group-more"
            renderItem={e => (
              <button key={e.id} className={__ORG_PERSONNEL__ && e.status !== 'Cancelled' ? 'dir-today-alert changed' : 'dir-today-alert'} onClick={() => onNavigate('schedule', { date: e.date, eventId: e.id })}>
                ⚠ {e.status === 'Cancelled' ? 'Cancelled' : 'Changed'}: {eventLabel(e)}
                {__ORG_PERSONNEL__ ? noteAfterWord(e.changeNote) : e.changeNote ? ` — ${e.changeNote}` : ''}
              </button>
            )}
          />
        )}

        {/* Today's rehearsals */}
        <div className="dir-section-head"><span>Today's schedule</span></div>
        {__ORG_PERSONNEL__ && calendar.loading ? <p className="dir-loading" role="status">Loading…</p> : todays.length === 0 ? (
          <div className="dir-empty-inline">
            Nothing scheduled today{ensembleId ? ' for this ensemble' : ''}.
            <button className="dir-btn dir-btn-ghost dir-sc-small" style={{ marginLeft: 8 }} onClick={() => onNavigate('schedule', { date: today })}>
              <CalendarPlus size={14} /> Open schedule
            </button>
          </div>
        ) : (
          todays.map(ev => (
            <TodayCard
              key={ev.id}
              event={ev}
              ensembleMap={ensembleMap}
              piecesById={piecesById}
              expected={ev.ensembleIds.length > 0
                ? ev.ensembleIds.reduce((n, id) => n + resolveRoster(students, overrides, { ensembleId: id, eventId: ev.id, eventsById }).length, 0)
                : null}
              markedCount={allAttendance.filter(r => r.date === ev.date && ev.ensembleIds.includes(r.ensembleId)).length}
              onNavigate={onNavigate}
            />
          ))
        )}

        {!__ORG_PERSONNEL__ && lessonsToday.length > 0 && (
          <>
            <div className="dir-form-section-label"><GraduationCap size={13} style={{ verticalAlign: '-2px' }} /> Lessons today</div>
            {lessonsToday.map(o => (
              <button
                key={o.id}
                type="button"
                className="dir-sc-ov lesson dir-sc-ov-tappable"
                onClick={() => onNavigate('scheduleChanges', { ensembleId: o.ensembleId, studentId: o.studentId })}
              >
                <div className="dir-sc-ov-body">
                  <div className="dir-sc-ov-title">{studentsById[o.studentId]?.name ?? 'Student'}</div>
                  <div className="dir-sc-ov-meta">
                    Out of {ensembleMap[o.ensembleId]?.name ?? 'rehearsal'}
                    {o.startTime && o.endTime ? ` · ${formatTimeRange(o.startTime, o.endTime)}` : ''}
                    {o.reason ? ` · ${o.reason}` : ''}
                  </div>
                </div>
                <ChevronRight size={15} className="dir-up-chev" />
              </button>
            ))}
          </>
        )}

        {/* Follow-up queue tile (#26) */}
        {followUps.length > 0 && (
          <button className="dir-followup-tile" onClick={() => setShowFollowUps(true)}>
            🔔 {followUps.length} unexcused absence{followUps.length !== 1 ? 's' : ''} this week — review
          </button>
        )}

        {/* Quick actions */}
        <div className="dir-today-quick">
          <button className="dir-quick-btn" onClick={() => onNavigate('schedule', __ORG_PERSONNEL__ ? { date: today, create: true } : { date: today })}><CalendarPlus size={18} /> New event</button>
          <button className="dir-quick-btn" onClick={__ORG_PERSONNEL__ ? () => onNavigate('announcements', { create: true }) : () => onNavigate('announcements')}><Megaphone size={18} /> Post announcement</button>
          {!__ORG_PERSONNEL__ && <button className="dir-quick-btn" onClick={() => onNavigate('scheduleSwap', { date: today })}><Clock size={18} /> Change today’s schedule</button>}
          {/* #close-a-day: Change a Day asks which school is closed, takes the
              high school's private lessons with it, and Back to normal undoes
              it. The old one-tap sweep here closed both campuses.
              This and the term checklist are about a SCHOOL (a campus to
              close, seniors to graduate), so an adult orchestra gets neither. */}
          {!__ORG_PERSONNEL__ && <button className="dir-quick-btn" onClick={() => onNavigate('scheduleSwap', { date: today, closing: true })}>🌀 Close a day</button>}
          {!__ORG_PERSONNEL__ && <button className="dir-quick-btn" onClick={() => setShowChecklist(true)}>🍂 Term checklist</button>}
          <button className="dir-quick-btn" onClick={() => setShowQrKit(true)}>{__ORG_PERSONNEL__ ? <><QrCode size={18} /> QR kit</> : '📱 QR kit'}</button>
        </div>

        {/* Coming up */}
        {upRehearsals.length > 0 && (<><div className="dir-section-head"><span>{__ORG_PERSONNEL__ ? 'Coming up: rehearsals' : 'Coming up — rehearsals'}</span></div>{upRehearsals.map(upRow)}</>)}
        {upClasses.length > 0 && (<><div className="dir-section-head"><span>{__ORG_PERSONNEL__ ? 'Coming up: classes' : 'Coming up — classes'}</span></div>{upClasses.map(upRow)}</>)}
        {upConcerts.length > 0 && (<><div className="dir-section-head"><span>{__ORG_PERSONNEL__ ? 'Coming up: concerts' : 'Coming up — concerts'}</span></div>{upConcerts.map(upRow)}</>)}
        {upEvents.length > 0 && (<><div className="dir-section-head"><span>{__ORG_PERSONNEL__ ? 'Coming up: events' : 'Coming up — events'}</span></div>{upEvents.map(upRow)}</>)}
        {!__ORG_PERSONNEL__ && upAssignments.length > 0 && (
          <>
            <div className="dir-section-head"><span>Coming up — assignments</span><button className="dir-link-btn" onClick={() => onNavigate('assignments')}>Manage</button></div>
            {upAssignments.map(a => (
              <button key={a.id} className="dir-up-row" onClick={() => onNavigate('assignments', { assignmentId: a.id })}>
                <span className="dir-up-date">{parseDate(a.dueDate).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}</span>
                <span className="dir-up-dot" style={{ background: ASSIGN_COLOR }} />
                <span className="dir-up-label">{assignmentEmoji(a.type)} {a.title}</span>
                <ChevronRight size={15} className="dir-up-chev" />
              </button>
            ))}
          </>
        )}

        {/* Ensembles grid. AISO draws it from the second ensemble on, as the chips on the cards. */}
        {orderedEns.length > (__ORG_PERSONNEL__ ? 1 : 0) && (
          <>
            <div className="dir-section-head"><span>Ensembles</span></div>
            <div className="dir-ens-grid">
              {orderedEns.map(e => (
                <button key={e.id} className="dir-ens-grid-btn" style={{ '--ens-color': ensembleColor(e) } as React.CSSProperties} onClick={() => onNavigate('ensembleHub', { ensembleId: e.id })}>
                  {e.name}
                  <ChevronRight size={15} style={{ opacity: 0.4 }} />
                </button>
              ))}
            </div>
          </>
        )}
      </div>

      {showQrKit && <QrKitView onClose={() => setShowQrKit(false)} />}

      {showChecklist && (
        <SeasonChecklist onNavigate={onNavigate} onClose={() => setShowChecklist(false)} />
      )}

      {showFollowUps && (
        <FollowUpSheet records={followUps} students={studentsById} ensembleMap={ensembleMap} onClose={() => setShowFollowUps(false)} />
      )}

      {previewingAnn && (
        <AnnouncementPreview announcement={previewingAnn} ensembleMap={ensembleMap} onClose={() => setPreviewingAnn(null)} />
      )}
    </div>
  );
}

function TodayCard({
  event, ensembleMap, piecesById, expected, markedCount = 0, onNavigate,
}: {
  event: CalendarEvent;
  // `kind` is load-bearing, not decoration: eventIcon() reads it to give a
  // string master class its instrument instead of the class book (#masterclass-icons).
  // It is optional on Ensemble, so leaving it out of this shape would still
  // typecheck and quietly render the wrong icon forever.
  ensembleMap: Record<string, { id: string; name: string; order: number; color?: string; kind?: Ensemble['kind'] }>;
  piecesById: Record<string, { id: string; title: string }>;
  expected: number | null;
  markedCount?: number;
  onNavigate: DirNavigate;
}) {
  const firstEns = event.ensembleIds.map(id => ensembleMap[id]).find(Boolean);
  const name = event.title
    || event.ensembleIds.map(id => ensembleMap[id]?.name).filter(Boolean).join(' + ')
    || (__ORG_PERSONNEL__ ? 'Everyone' : 'School');
  const linkedPieces = (event.pieceIds ?? []).map(id => piecesById[id]?.title).filter(Boolean);
  // A rehearsal, a sectional or a concert (#concert-roll): the events with a
  // roll to take. A concert with no group on it (a faculty recital) has none.
  const rolls = (event.type === 'Rehearsal' || event.type === 'Sectional' || event.type === 'Concert') && event.ensembleIds.length > 0;
  const cancelled = event.status === 'Cancelled';

  const openEvent = () => onNavigate('schedule', { date: event.date, eventId: event.id });

  return (
    <div className={`dir-today-card ${cancelled ? 'cancelled' : ''}`} data-event-type={event.type}>
      <div className="dir-today-stripe" style={{ background: firstEns ? ensembleColor(firstEns) : '#94a3b8' }} />
      <div className="dir-today-body">
        {/* The card itself opens the event for editing — a director tapping a
            rehearsal on Today means "let me at it", not "show me a button
            that opens it". On a personnel build it opens the players' page,
            with Edit on it (#view-first). The row buttons below stopPropagation so they
            still do their own jobs. */}
        <button type="button" className="dir-today-open" onClick={openEvent}>
          <span className="dir-today-name">
            <span className="dir-today-icon">{__ORG_PERSONNEL__ ? <EventTypeIcon type={event.type} size={16} /> : eventIcon(event.type, event.ensembleIds.map(id => ensembleMap[id]))}</span> {name}
            {cancelled && <span className="dir-today-tag cancelled">Cancelled</span>}
            {!cancelled && event.changeNote && <span className="dir-today-tag changed">Changed</span>}
            <ChevronRight size={15} className="dir-today-open-chev" />
          </span>
        </button>
        <div className="dir-today-meta">
          {(__ORG_PERSONNEL__ ? event.startTime || event.type === 'Concert' || event.type === 'Rehearsal' : event.startTime) && <span className="dir-today-time"><Clock size={13} /> {__ORG_PERSONNEL__ ? formatTimeRange(event.startTime, event.endTime) || 'Time TBA' : formatTimeRange(event.startTime, event.endTime)}</span>}
          {event.location && <span><MapPin size={13} /> {event.location}</span>}
          {!__ORG_PERSONNEL__ && expected != null && <span><Users size={13} /> {expected} expected</span>}
        </div>
        {/* Each ensemble on this event opens its own hub. */}
        {event.ensembleIds.length > 0 && (!__ORG_PERSONNEL__ || Object.keys(ensembleMap).length > 1) && (
          <div className="dir-today-ens-row">
            {event.ensembleIds.map(id => ensembleMap[id]).filter(e => !!e).map(e => (
              <button
                key={e.id}
                type="button"
                className="dir-today-ens-chip"
                style={{ borderColor: ensembleColor(e), color: ensembleColor(e) }}
                onClick={() => onNavigate('ensembleHub', { ensembleId: e.id })}
              >
                {e.name}
              </button>
            ))}
          </div>
        )}
        {(__ORG_PERSONNEL__ ? noteAlone(event.changeNote) : event.changeNote) && <div className="dir-today-change">⚠ {__ORG_PERSONNEL__ ? noteAlone(event.changeNote) : event.changeNote}</div>}
        <div className="dir-today-rep">
          <Music size={13} />
          {linkedPieces.length > 0
            ? linkedPieces.join(__ORG_PERSONNEL__ ? '\u00a0· ' : ' · ')
            : event.repertoire
              ? <Linkify text={event.repertoire} />
              : <em>No repertoire chosen yet</em>}
        </div>
        {/* Roll receipt (#22) */}
        {!__ORG_PERSONNEL__ && rolls && !cancelled && (
          (() => {
            const receipts = event.ensembleIds.map(id => ({ id, r: event.rollTaken?.[id] }));
            const taken = receipts.filter(x => x.r);
            return taken.length > 0 ? (
              <div className="dir-roll-receipt done">
                ✓ Roll taken {new Date(taken[0].r!.at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}
                {' · '}{taken.reduce((n, x) => n + (x.r!.absent ?? 0), 0)} absent
              </div>
            ) : markedCount > 0 ? (
              <div className="dir-roll-receipt">Roll in progress — {markedCount}{expected ? `/${expected}` : ''} marked</div>
            ) : (
              <div className="dir-roll-receipt">Roll not taken yet</div>
            );
          })()
        )}
        <div className="dir-today-actions">
          {rolls && !cancelled && (__ORG_PERSONNEL__ ? (
            // Adult roll is per call, on the paid roster: Take Roll opens on this call.
            <button className="dir-btn dir-btn-primary dir-today-action" onClick={() => onNavigate('roll', { eventId: event.id, date: event.date })}>
              <ClipboardList size={15} /> Take Roll
            </button>
          ) : (
            <button className="dir-btn dir-btn-primary dir-today-action" onClick={() => onNavigate('roll', rollTarget(event))}>
              <ClipboardList size={15} /> Take Roll
            </button>
          ))}
          {!__ORG_PERSONNEL__ && rolls && !cancelled && (
            <button
              className="dir-btn dir-btn-ghost dir-today-action"
              onClick={() => onNavigate('whosOut', { date: event.date, ensembleId: event.ensembleIds[0] })}
            >
              Who’s out
            </button>
          )}
          <button className="dir-btn dir-btn-ghost dir-today-action" onClick={() => onNavigate('schedule', { date: event.date, eventId: event.id })}>
            {__ORG_PERSONNEL__ || linkedPieces.length > 0 || event.repertoire ? (__ORG_PERSONNEL__ ? 'Details' : 'Edit / details') : <><Plus size={14} /> Add repertoire</>}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Follow-up triage (#26): act on recent unexcused absences. */
function FollowUpSheet({ records, students, ensembleMap, onClose }: {
  records: { id: string; studentId: string; ensembleId: string; date: string }[];
  students: Record<string, { name: string } | undefined>;
  ensembleMap: Record<string, { name: string } | undefined>;
  onClose: () => void;
}) {
  const [busyId, setBusyId] = useState('');
  async function act(id: string, action: 'excuse' | 'contacted' | 'dismissed') {
    if (!db) return;
    setBusyId(id);
    try {
      const ref = doc(db, 'attendance', id);
      if (action === 'excuse') await updateDoc(ref, { status: 'Excused', followUp: 'contacted' });
      else await updateDoc(ref, { followUp: action });
    } finally { setBusyId(''); }
  }
  return (
    <div className="dir-drawer-overlay" {...backdropClose(onClose)}>
      <div className="dir-drawer">
        <div className="dir-drawer-handle" />
        <div className="dir-drawer-header">
          <span className="dir-drawer-title">🔔 Unexcused absences — this week</span>
          <button className="dir-drawer-close" onClick={onClose}>×</button>
        </div>
        <div className="dir-drawer-body">
          {records.length === 0 ? (
            <div className="dir-empty-inline">All caught up. 🎉</div>
          ) : records.map(r => (
            <div key={r.id} className="dir-sub-row" style={{ flexWrap: 'wrap' }}>
              <div className="dir-sub-info" style={{ minWidth: '55%' }}>
                <div className="dir-sub-name">{students[r.studentId]?.name ?? 'Student'}</div>
                <div className="dir-sub-instr">{ensembleMap[r.ensembleId]?.name ?? ''} · {parseDate(r.date).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}</div>
              </div>
              <div style={{ display: 'flex', gap: 6 }}>
                <button className="dir-pull-btn" style={{ color: 'var(--dir-excused)' }} disabled={busyId === r.id} onClick={() => act(r.id, 'excuse')}>Excuse</button>
                <button className="dir-pull-btn" style={{ color: 'var(--dir-blue-text)' }} disabled={busyId === r.id} onClick={() => act(r.id, 'contacted')}>Contacted</button>
                <button className="dir-pull-btn" disabled={busyId === r.id} onClick={() => act(r.id, 'dismissed')}>Dismiss</button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
