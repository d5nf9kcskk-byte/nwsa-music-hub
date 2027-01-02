import { useState, useMemo, useRef, useEffect } from 'react';
import { Bell, ChevronDown, ChevronLeft, ChevronRight, CalendarPlus, CalendarClock, Ellipsis, MapPin, Clock, Users, Upload, Sparkles, LayoutList, Grid3x3 } from 'lucide-react';
import { useEnsembles } from '../hooks/useEnsembles';
import { useEvents } from '../hooks/useEvents';
import { useStudents } from '../hooks/useStudents';
import { useRepertoire } from '../hooks/useRepertoire';
import { useRosterOverrides } from '../hooks/useRosterOverrides';
import { useAssignments } from '../hooks/useAssignments';
import { recordActivity } from '../hooks/useActivityLog';
import { resolveRoster, overrideSummary } from '../rosterResolver';
import { eventIcon } from '../groupIcon';
import { isSharedBlock, sharedBlockLabel } from '../../shared/sharedBlock';
import { CalendarSync } from '../../shared/CalendarSync';
import { EventForm } from './EventForm';
import { EventRoster } from './EventRoster';
import { EventTypeIcon } from './EventTypeIcon';
import { noteAlone } from '../../shared/changeNoteEs';
import { IcsImport } from './IcsImport';
import { QuickAddView } from './QuickAddView';
import { FilteredCalendarSubscribe } from '../components/FilteredCalendarSubscribe';
import { MyCalendarFeedPanel } from '../components/MyCalendarFeedPanel';
import { MenuAction, PersonnelMenu } from '../personnel/PersonnelMenu';
import { FilterMenu } from '../../shared/FilterMenu';
import { DirPageHead, MoreRow } from '../quiet/DirPageHead';
import { Fold } from '../quiet/Fold';
import type { ConcertAttendance } from '../../shared/calendarView';
import { activeCollegePreset, collegeFilterIds, type CollegeFilterPreset } from '../../shared/collegeCalendarFilter';
import { useMonthSwipe } from '../../shared/useMonthSwipe';
import {
  todayStr, toDateStr, parseDate, addDays, formatTimeRange, ensembleColor, musicEnsembles, assignmentEmoji, CONCERT_COLOR, ASSIGN_COLOR, APPT_COLOR,
} from '../utils';
import { formatClockMin } from '../../shared/signupSlotTimes';
import { useSignupAppointments } from '../hooks/useSignups';
import { useCurrentDirector } from '../currentDirector';
import { resolveAssignedEnsembleIds } from '../directorAssignments';
import { setEventOnMyCalendar } from '../hooks/useDirectors';
import type { CalendarEvent, EventType } from '../types';
import { assignmentMatchesView, eventMatchesView, normalizeView } from '../../shared/calendarView';
import { Linkify } from '../components/Linkify';
import { eventPieces, cardPieces, CARD_PIECES_SHOWN } from '../../shared/studentRepertoire';
import { dailyPun } from '../../shared/whimsy';
import { registerOverlayClose } from '../../shared/overlayBack';
import { useDissolvedState } from '../../shared/hub2Dissolve';
import { EventView } from './EventView';
import { useEventPage } from './useEventPage';
import { pieceLinkWrites } from './formGuards';

// Build-time literal (vite.config.ts `define`), as in DirectorApp.tsx. An
// adult orchestra's calendar counts no expected students and has no Who's
// Out or Move a Student screen to send anyone to (#adult-cleanup).
declare const __ORG_PERSONNEL__: boolean;

// The More menu's styles, behind the constant so the school's bundle has none.
if (__ORG_PERSONNEL__) {
  void import('../personnel/personnel.css');
  void import('./calendarMore.css');
}

const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

// Sentinel for the "school-wide events only" pick in the ensemble filter menu.
const SCHOOL = '__school__';
type SchedTypeKey = EventType | 'Assignment';
/** Concerts that count toward a student's semester obligation. */
const ATTENDANCE_OPTIONS = [
  { value: 'required', label: 'Required concerts' },
  { value: 'optional', label: 'Optional concerts' },
];

const COLLEGE_PRESETS: [CollegeFilterPreset, string][] = [
  ['ensembles', 'College ensembles'],
  ['classes', 'College classes'],
  ['all', 'All college'],
];

const SCHED_TYPE_OPTIONS: { value: SchedTypeKey; label: string; color: string }[] = [
  { value: 'Rehearsal', label: 'Rehearsals', color: '#2563eb' },
  { value: 'Class',     label: 'Classes',    color: '#0f766e' },
  { value: 'Sectional', label: 'Sectionals', color: '#0891b2' },
  { value: 'Concert',   label: 'Concerts',   color: CONCERT_COLOR },
  { value: 'Event',     label: 'Events',     color: '#64748b' },
  { value: 'Assignment', label: 'Assignments', color: ASSIGN_COLOR },
];

export function ScheduleView({ initialDate, initialEventId, initialEnsembleId = '', initialTypeFilters, initialCalView, listIncludesPast, onNavigate, assistantMode, allowedEnsembleIds }: {
  initialDate?: string;
  initialEventId?: string;
  initialEnsembleId?: string;
  /** Seed the type filter — how the Concerts tab (#concerts) is nothing but
   *  this screen pointed at one type. The filter chips stay live, so the
   *  director can widen it from there. */
  initialTypeFilters?: SchedTypeKey[];
  initialCalView?: 'month' | 'list';
  /** List view also shows what already happened, newest first, under an
   *  "Earlier" heading (#concerts). Off for the Calendar tab, whose list is
   *  a what's-coming-up view; on for Concerts, where last month's program is
   *  still something you go back and fix. */
  listIncludesPast?: boolean;
  onNavigate?: import('../types-nav').DirNavigate;
  /** Student Assistant shell: hide import/day-swap staff tools. */
  assistantMode?: boolean;
  /** When set (assistant), seed the ensemble filter to these ids. */
  allowedEnsembleIds?: string[];
  /** Open the new event form at once, one time. Personnel builds only. Not
   *  named in the list above: an unused name would stay in the school's
   *  bundle, so `editing` reads it from the props itself. */
  create?: boolean;
} = {}) {
  const { ensembles } = useEnsembles();
  // `loading` is for personnel builds only, and is kept out of the school's
  // line for the same reason as `create`.
  /* eslint-disable react-hooks/rules-of-hooks -- a build-time constant: the same one call every render */
  const live = __ORG_PERSONNEL__ ? useEvents() : null;
  const { events, addEvent, updateEvent, deleteEvent } = live ?? useEvents();
  /* eslint-enable react-hooks/rules-of-hooks */
  const { students } = useStudents();
  const { pieces, updatePiece } = useRepertoire();
  const { overrides } = useRosterOverrides();
  const { assignments } = useAssignments();
  // Booked sign-up time slots (#signup-appointments) — MY sign-ups only.
  // Deliberately a separate layer, never merged into `events`: viewSlug() and
  // the calendar-bundle slugs are frozen subscription contracts, and a
  // synthetic event in that array would change what every already-published
  // feed contains.
  const me = useCurrentDirector();
  const { appointments } = useSignupAppointments(me?.email);
  const myGroupIds = useMemo(() => new Set(resolveAssignedEnsembleIds(
    { assignedEnsembleIds: me?.assignedEnsembleIds, assignedEnsemblePatterns: me?.assignedEnsemblePatterns },
    ensembles,
  )), [me?.assignedEnsembleIds, me?.assignedEnsemblePatterns, ensembles]);

  const [cursor, setCursor] = useState(() => {
    const d = parseDate(initialDate ?? todayStr());
    d.setDate(1);
    return d;
  });
  const [selectedDate, setSelectedDate] = useState(initialDate ?? todayStr());
  // Multi-select: filter by several ensembles AND several types at once.
  // Empty === all. `initialEnsembleId` (a deep-link from an ensemble hub) seeds
  // the ensemble selection. Assistants start scoped to their assigned set.
  const [filterEnsembleIds, setFilterEnsembleIds] = useState<string[]>(
    initialEnsembleId ? [initialEnsembleId]
      : (allowedEnsembleIds?.length ? [...allowedEnsembleIds] : []),
  );
  const [typeFilters, setTypeFilters] = useState<SchedTypeKey[]>(initialTypeFilters ?? []);
  // Concert attendance (#concert-checkin). One choice, not a set — a concert
  // is required or optional, never both — so the menu keeps the last pick.
  const [attendance, setAttendance] = useState<ConcertAttendance | ''>('');
  // Personnel builds open on List (Grant, 2026-12-19). A link to a date still
  // opens that day on the month view. The school keeps Month.
  const [calView, setCalView] = useState<'month' | 'list'>(initialCalView ?? (__ORG_PERSONNEL__ && !initialDate ? 'list' : 'month'));
  // eslint-disable-next-line prefer-rest-params
  const [editing, setEditing] = useState<CalendarEvent | null | 'new'>(__ORG_PERSONNEL__ && (arguments[0] as { create?: boolean }).create ? 'new' : null);
  const [quickAddDraft, setQuickAddDraft] = useState<Partial<Omit<CalendarEvent, 'id'>> | undefined>(undefined);
  const [rosterEvent, setRosterEvent] = useState<CalendarEvent | null>(null);
  const [importingIcs, setImportingIcs] = useState(false);
  const [quickAdding, setQuickAdding] = useState(false);
  // Event cards whose piece list is opened past the first few (See more).
  // Held here: eventCard() is a plain function with no state of its own.
  const [openPieceLists, setOpenPieceLists] = useState<ReadonlySet<string>>(() => new Set());
  // "Just my things" calendar (#my-calendar) — collapsed by default; the
  // Schedule screen's job is the schedule, not a permanent settings block.
  const [myCalOpen, setMyCalOpen] = useState(false);
  // Opened on one event (a link to it): open its form once, as soon as it has
  // loaded. Adjusted during render, React's pattern for state that follows a prop.
  const [focusConsumed, setFocusConsumed] = useState(false);
  // A personnel build opens an event to READ first, as its players see it, with
  // Edit on that page (#view-first; Grant, 2026-12-31). The school still opens
  // the form.
  // eslint-disable-next-line react-hooks/rules-of-hooks -- a build-time constant: the same branch every render
  const page = __ORG_PERSONNEL__ ? useEventPage(initialEventId) : null;
  if (!__ORG_PERSONNEL__ && initialEventId && !focusConsumed && events.length > 0) {
    const ev = events.find(e => e.id === initialEventId);
    if (ev) { setFocusConsumed(true); setEditing(ev); }
  }

  useEffect(() => { recordActivity('schedule.view'); }, []);

  const ensembleMap = useMemo(() => Object.fromEntries(ensembles.map(e => [e.id, e])), [ensembles]);
  const eventsById = useMemo(() => Object.fromEntries(events.map(e => [e.id, e])), [events]);
  const piecesById = useMemo(() => Object.fromEntries(pieces.map(p => [p.id, p])), [pieces]);

  const hasSchoolEvents = useMemo(() => events.some(e => e.ensembleIds.length === 0), [events]);

  // The filters as a shareable "view" — the same object the calendar feed is
  // built from, so what you subscribe to is what you're looking at.
  const realEnsIds = useMemo(() => filterEnsembleIds.filter(x => x !== SCHOOL), [filterEnsembleIds]);
  const viewSpec = useMemo(
    () => normalizeView({
      ensembleIds: realEnsIds,
      school: filterEnsembleIds.includes(SCHOOL),
      types: typeFilters,
      ...(attendance ? { attendance } : {}),
    }),
    [realEnsIds, filterEnsembleIds, typeFilters, attendance],
  );
  const visibleEvents = useMemo(
    () => events.filter(e => eventMatchesView(e, viewSpec)),
    [events, viewSpec],
  );

  const eventsByDate = useMemo(() => {
    const map: Record<string, CalendarEvent[]> = {};
    for (const e of visibleEvents) (map[e.date] ??= []).push(e);
    return map;
  }, [visibleEvents]);

  // Assignment due dates as a parallel stream on the calendar.
  const visibleAssignments = useMemo(
    () => assignments.filter(a => assignmentMatchesView(a, viewSpec)),
    [assignments, viewSpec],
  );
  const assignByDate = useMemo(() => {
    const m: Record<string, typeof assignments> = {};
    for (const a of visibleAssignments) (m[a.dueDate] ??= []).push(a);
    return m;
  }, [visibleAssignments]);

  // Appointments ignore the ensemble/type filter on purpose: they belong to a
  // PERSON, not to an ensemble, so there is nothing sensible for "Symphony
  // Orchestra · Rehearsals" to do with them. Hiding your own 3:15 audition
  // because you narrowed the calendar to one group would be the bug.
  const apptByDate = useMemo(() => {
    const m: Record<string, typeof appointments> = {};
    for (const a of appointments) (m[a.date] ??= []).push(a);
    return m;
  }, [appointments]);

  // Build the month grid (leading blanks + days, padded to full weeks).
  const cells = useMemo(() => {
    const year = cursor.getFullYear();
    const month = cursor.getMonth();
    const firstWeekday = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const out: (string | null)[] = [];
    for (let i = 0; i < firstWeekday; i++) out.push(null);
    for (let d = 1; d <= daysInMonth; d++) out.push(toDateStr(new Date(year, month, d)));
    while (out.length % 7 !== 0) out.push(null);
    return out;
  }, [cursor]);

  const monthLabel = cursor.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  const today = todayStr();

  function shiftMonth(n: number) {
    setCursor(c => new Date(c.getFullYear(), c.getMonth() + n, 1));
  }
  const { dragX, animating: calAnimating, viewportRef: calViewportRef, handlers: swipeHandlers } = useMonthSwipe(shiftMonth);
  function goToday() {
    const d = parseDate(today);
    setCursor(new Date(d.getFullYear(), d.getMonth(), 1));
    setSelectedDate(today);
  }

  // On a phone the selected day used to render BELOW the month grid, off the
  // bottom of the screen, so tapping a date looked like it did nothing
  // (#clear-cards). Tapping a date now opens that day as its own page: below
  // 1100px dirShell.css hides the grid while `dayOpen` is set, the page starts
  // at the day, and Back (button or gesture) returns to the month. At 1100px
  // and up the two sit side by side and `dayOpen` changes nothing.
  const [dayOpen, setDayOpen] = useDissolvedState(false, () => !!window.matchMedia?.('(max-width: 1099.98px)').matches);
  const calColRef = useRef<HTMLDivElement>(null);
  const dayRef = useRef<HTMLDivElement>(null);
  function openDay(dateStr: string) {
    setSelectedDate(dateStr);
    setDayOpen(true);
  }
  function stepDay(n: number) {
    const next = addDays(selectedDate, n);
    setSelectedDate(next);
    const d = parseDate(next);
    setCursor(new Date(d.getFullYear(), d.getMonth(), 1));
  }
  useEffect(() => {
    if (!dayOpen) return;
    // Only when the grid is actually hidden (the phone layout): a laptop has
    // both panes on screen and must not get a Back entry that does nothing.
    const col = calColRef.current;
    if (!col || getComputedStyle(col).display !== 'none') return;
    dayRef.current?.scrollIntoView({ block: 'start' });
    return registerOverlayClose(() => setDayOpen(false));
  }, [dayOpen, setDayOpen]);

  const dayEvents = (eventsByDate[selectedDate] ?? [])
    .slice()
    .sort((a, b) => (a.startTime ?? '99').localeCompare(b.startTime ?? '99'));

  const upcomingEvents = useMemo(() => {
    const t = today;
    return [...visibleEvents]
      .filter(e => e.date >= t)
      .sort((a, b) => a.date.localeCompare(b.date) || (a.startTime ?? '99').localeCompare(b.startTime ?? '99'));
  }, [visibleEvents, today]);

  // Newest first: going back to a program you just gave is the common case,
  // and a season's worth of history read oldest-first buries it.
  const pastEvents = useMemo(() => {
    if (!listIncludesPast) return [];
    const t = today;
    return [...visibleEvents]
      .filter(e => e.date < t)
      .sort((a, b) => b.date.localeCompare(a.date) || (b.startTime ?? '99').localeCompare(a.startTime ?? '99'));
  }, [visibleEvents, today, listIncludesPast]);

  function expectedCount(e: CalendarEvent) {
    const set = new Set<string>();
    for (const ensId of e.ensembleIds) {
      resolveRoster(students, overrides, { ensembleId: ensId, eventId: e.id, eventsById })
        .forEach(r => set.add(r.student.id));
    }
    return set.size;
  }

  function eventColor(e: CalendarEvent) {
    if (e.type === 'Concert') return CONCERT_COLOR;
    return ensembleColor(ensembleMap[e.ensembleIds[0]]);
  }

  function eventLabel(e: CalendarEvent) {
    if (e.title) return e.title;
    const names = e.ensembleIds.map(id => ensembleMap[id]?.name ?? '').filter(Boolean);
    // A combined block collapses once it stops being readable — it can cover
    // every ensemble in the program, and 17 names is not a calendar chip.
    if (isSharedBlock(e)) return sharedBlockLabel(names, { total: ensembles.length });
    return names.join(', ') || e.type;
  }

  /** A date-sorted run of events with one date heading per day. */
  function dayGroupedList(list: CalendarEvent[]) {
    let lastDate = '';
    return list.map(e => {
      const showHeader = e.date !== lastDate;
      lastDate = e.date;
      return (
        <div key={e.id}>
          {showHeader && (
            <div className={`dir-list-date-header${e.date === today ? ' today' : ''}`}>
              {parseDate(e.date).toLocaleDateString('en-US', {
                weekday: 'short', month: 'short', day: 'numeric',
                // Last season's concerts are in this list too — a bare
                // "Sat, Jun 7" would not say which June.
                ...(e.date.slice(0, 4) === today.slice(0, 4) ? {} : { year: 'numeric' }),
              })}
              {e.date === today && <span className="dir-today-badge">Today</span>}
            </div>
          )}
          {eventCard(e)}
        </div>
      );
    });
  }

  /** One event's card. Called as a function, not mounted as a component: a
   *  component declared in here would be a new type on every render, so React
   *  would rebuild every card each time and a keyboard user's focus on one
   *  would vanish (and the form's Escape could not return to it). */
  function eventCard(e: CalendarEvent) {
    const summary = overrideSummary(overrides, e.id);
    // School-wide items collapse to a minimal note UNLESS they're a Class —
    // classes are always school-wide (no ensemble) but still meet at a real
    // time/place, so they need the full card (time, location, type icon) just
    // like the public calendar shows them. Only timeless school markers (no
    // school today, planning days, etc.) get the minimal treatment.
    const isSchoolWide = e.ensembleIds.length === 0 && e.type !== 'Class';
    // Program order first, then anything linked from the piece's side: the
    // union is the truth everywhere else (see the save below), so here too.
    const pieces = eventPieces(e, piecesById);
    const piecesOpen = openPieceLists.has(e.id);
    const shownPieces = cardPieces(pieces, piecesOpen);

    if (isSchoolWide) {
      return (
        <div key={e.id} className="dir-school-note" onClick={() => (__ORG_PERSONNEL__ ? page!.view(e.id) : setEditing(e))}>
          <span className="dir-school-note-icon">{__ORG_PERSONNEL__ ? <EventTypeIcon type={e.type} /> : '🏫'}</span>
          {/* The title is the keyboard's way in: Enter or Space clicks it and
              the click bubbles to the note's own handler. */}
          <span className="dir-school-note-title"><button type="button" className="dir-open-title">{eventLabel(e)}</button></span>
        </div>
      );
    }

    return (
      <div key={e.id} className={`dir-event-card ${e.status === 'Cancelled' ? 'cancelled' : ''}`} data-event-type={e.type}>
        <span className="dir-event-bar" style={{ background: eventColor(e) }} />
        <div className="dir-event-body">
          <div className="dir-event-tap" onClick={() => (__ORG_PERSONNEL__ ? page!.view(e.id) : setEditing(e))}>
            <div className="dir-event-title">
              <span className="dir-event-type">{__ORG_PERSONNEL__ ? <EventTypeIcon type={e.type} /> : eventIcon(e.type, e.ensembleIds.map(id => ensembleMap[id]))}</span>
              {/* The keyboard's way into the event: Enter or Space clicks the
                  title, and the click bubbles to the tap area's handler. */}
              <button type="button" className="dir-open-title">{eventLabel(e)}</button>
              {e.status !== 'Scheduled' && <span className={`dir-event-status ${e.status}`}>{e.status}</span>}
              {e.status === 'Scheduled' && e.changeNote && <span className="dir-today-tag changed">Changed</span>}
            </div>
            {(__ORG_PERSONNEL__ ? noteAlone(e.changeNote) : e.changeNote) && <div className="dir-today-change">⚠ {__ORG_PERSONNEL__ ? noteAlone(e.changeNote) : e.changeNote}</div>}
            {/* Our slot inside someone else's show — above the meta row,
                because it changes how to read the time and venue under it. */}
            {e.slot && <div className="dir-event-slot">{e.slot}</div>}
            <div className="dir-event-meta">
              {formatTimeRange(e.startTime, e.endTime)
                ? <span><Clock size={12} /> {formatTimeRange(e.startTime, e.endTime)}</span>
                /* A concert with no time is one whose time isn't settled —
                   say so, rather than leaving a blank that reads the same as
                   an untimed all-day item. */
                : (__ORG_PERSONNEL__ ? e.type === 'Concert' || e.type === 'Rehearsal' : e.type === 'Concert') && <span><Clock size={12} /> Time TBA</span>}
              {e.location && <span><MapPin size={12} /> {e.location}</span>}
              {!__ORG_PERSONNEL__ && e.ensembleIds.length > 0 && <span><Users size={12} /> {expectedCount(e)} expected</span>}
            </div>
            {e.repertoire && <div className="dir-event-rep"><Linkify text={e.repertoire} /></div>}
          </div>
          {/* The program, one piece per line, each title opening that piece's
              page. Outside the tap area so following a link never also opens
              the event editor. A long program shows its first few and a
              See more that grows the card downward. */}
          {pieces.length > 0 && (
            <div className="dir-event-pieces">
              <ul className="dir-event-piece-list">
                {shownPieces.map(p => (
                  <li key={p.id}>
                    <a
                      className="dir-event-piece-link"
                      href={`${import.meta.env.BASE_URL}piece/${p.id}`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {p.title}
                    </a>
                    {p.composer && <span className="dir-event-piece-by">{'\u00a0· '}{p.composer}</span>}
                  </li>
                ))}
              </ul>
              {pieces.length > CARD_PIECES_SHOWN + 1 && (
                <button
                  type="button"
                  className="dir-event-pieces-more"
                  aria-expanded={piecesOpen}
                  onClick={() => setOpenPieceLists(prev => {
                    const next = new Set(prev);
                    if (!next.delete(e.id)) next.add(e.id);
                    return next;
                  })}
                >
                  {piecesOpen ? 'See less' : `See ${pieces.length - CARD_PIECES_SHOWN} more`}
                  <ChevronDown size={14} className={piecesOpen ? 'open' : undefined} aria-hidden="true" />
                </button>
              )}
            </div>
          )}
          {e.type === 'Concert' && pieces.length > 0 && (
            <a
              className="dir-event-program-btn"
              href={`${import.meta.env.BASE_URL}program/${e.id}`}
              target="_blank"
              rel="noreferrer"
            >
              Program ↗
            </a>
          )}
          {!__ORG_PERSONNEL__ && (e.type === 'Rehearsal' || e.type === 'Sectional') && e.ensembleIds.length > 0 && onNavigate && (
            <button className="dir-event-roster-btn" onClick={() => onNavigate('whosOut', { date: e.date, ensembleId: e.ensembleIds[0] })} title="Who is out that day, and why">
              Who’s out
            </button>
          )}
          {!__ORG_PERSONNEL__ && e.ensembleIds.length > 0 && onNavigate && (
            <button className="dir-event-roster-btn" onClick={() => onNavigate('scheduleSwap', { date: e.date })} title={__ORG_PERSONNEL__ ? 'Swap, shift, or cancel for this day' : 'Swap, shift, cancel, or move a student for this day'}>
              Change
            </button>
          )}
          {/* One-off "I'm in this one" (#my-calendar-extras): only for a
              meeting that is NOT already on your calendar through your
              assigned groups, and saved on your own staff doc, never the event. */}
          {!__ORG_PERSONNEL__ && me?.email && !assistantMode && e.ensembleIds.length > 0
            && !e.ensembleIds.some(id => myGroupIds.has(id)) && (() => {
            const on = me.extraEventIds.includes(e.id);
            return (
              <button
                className={`dir-event-roster-btn${on ? ' active' : ''}`}
                onClick={() => void setEventOnMyCalendar(me.email, e.id, !on)}
                title={on ? 'Take this one meeting off your calendar' : 'Add just this meeting to your schedule and My calendar'}
              >
                {on ? '✓ On my calendar' : '+ My calendar'}
              </button>
            );
          })()}
          {/* The student roster (EventRoster): a personnel org's roll is on Personnel. */}
          {!__ORG_PERSONNEL__ && e.ensembleIds.length > 0 && (
            <button className="dir-event-roster-btn" onClick={() => setRosterEvent(e)}>
              Roster
              {(summary.added > 0 || summary.removed > 0) && (
                <span className="dir-event-roster-tag">
                  {summary.added > 0 && `+${summary.added}`}
                  {summary.added > 0 && summary.removed > 0 && ' '}
                  {summary.removed > 0 && `−${summary.removed}`}
                </span>
              )}
            </button>
          )}
        </div>
      </div>
    );
  }

  const toggleView = () => setCalView(v => v === 'month' ? 'list' : 'month');
  const groupFilter = (
    <FilterMenu
      prefix="dir"
      allLabel="All ensembles"
      ariaLabel="Filter by ensemble"
      options={[
        ...(assistantMode && allowedEnsembleIds?.length
          ? musicEnsembles([...ensembles].sort((a, b) => a.order - b.order))
              .filter(e => allowedEnsembleIds.includes(e.id))
          : musicEnsembles([...ensembles].sort((a, b) => a.order - b.order))
        ).map(e => ({ value: e.id, label: e.name, color: ensembleColor(e) })),
        ...(!assistantMode && hasSchoolEvents ? [{ value: SCHOOL, label: __ORG_PERSONNEL__ ? 'Events for everyone' : 'School events' }] : []),
      ]}
      selected={filterEnsembleIds}
      onChange={setFilterEnsembleIds}
    />
  );
  const typeFilter = (
    <FilterMenu
      prefix="dir"
      allLabel="All types"
      ariaLabel="Filter by type"
      options={__ORG_PERSONNEL__ ? SCHED_TYPE_OPTIONS.filter(o => o.value !== 'Class' && o.value !== 'Assignment') : SCHED_TYPE_OPTIONS}
      selected={typeFilters}
      onChange={next => setTypeFilters(next as SchedTypeKey[])}
    />
  );
  // Presets set ensemble ids only (not the school sentinel).
  const collegePreset = activeCollegePreset(filterEnsembleIds.filter(x => x !== SCHOOL), ensembles);
  // What the closed Filter row says is set, so a filter is never on unseen.
  const filterSays = [
    ...SCHED_TYPE_OPTIONS.filter(o => typeFilters.includes(o.value as SchedTypeKey)).map(o => o.label),
    ...ATTENDANCE_OPTIONS.filter(o => o.value === attendance).map(o => o.label),
    ...COLLEGE_PRESETS.filter(([p]) => p === collegePreset).map(([, label]) => label),
  ].join(', ');

  return (
    <div>
      {/* View toggle and the page's other actions (month nav lives with the
          grid). The school's are under More (#quiet-pages). */}
      {__ORG_PERSONNEL__ ? (page!.id ? (
        <EventView
          id={page!.id}
          from={listIncludesPast ? 'Concerts' : 'Calendar'}
          address={`${window.location.pathname}?${calView === 'month' ? `date=${selectedDate}&` : ''}event=${page!.id}`}
          onBack={page!.close}
          onEdit={() => setEditing(eventsById[page!.id] ?? null)}
        />
      ) : (
        <div className="dir-cal-toolbar">
          {/* It names the other view, so it is never drawn as the one chosen. */}
          <button
            className="dir-tool-btn"
            onClick={toggleView}
            title={calView === 'month' ? 'Switch to list view' : 'Switch to month view'}
          >
            {calView === 'month'
              ? <><LayoutList size={15} /> List view</>
              : <><Grid3x3 size={15} /> Calendar view</>}
          </button>
          {/* No Subscribe, Changes only or My calendar here: a personnel org
              builds no feed files and deploys no staffFeed (deploy-aiso.yml,
              #members-gate), so each would end on a calendar that never
              arrives. Its one calendar is the private link (#member-calendar). */}
          <CalendarSync className="dir-tool-btn" />
          <PersonnelMenu icon={<Ellipsis size={15} />} label="More">
            <MenuAction icon={<Sparkles size={17} />} label="Quick Add" small="Describe an event in plain English" onPick={() => setQuickAdding(true)} />
            {!assistantMode && <MenuAction icon={<Upload size={17} />} label="Import" small="Events from a calendar file" onPick={() => setImportingIcs(true)} />}
          </PersonnelMenu>
        </div>
      )) : (
        <div className="dir-quiet-top">
          <DirPageHead
            title={listIncludesPast ? 'Concerts' : 'Calendar'}
            lead={groupFilter}
            more={<>
              {calView === 'month'
                ? <MoreRow label="List view" note="Every event in order, as a list" Icon={LayoutList} onClick={toggleView} />
                : <MoreRow label="Month view" note="Back to the month" Icon={Grid3x3} onClick={toggleView} />}
              <MoreRow label="Quick Add" note="Describe an event in plain English" Icon={Sparkles} onClick={() => setQuickAdding(true)} />
              <FilteredCalendarSubscribe
                events={visibleEvents}
                assignments={visibleAssignments}
                ensembles={ensembles}
                piecesById={piecesById}
                view={viewSpec}
              />
              {!assistantMode && onNavigate && (
                <MoreRow label="Import a calendar file" note="On Setup and tools" Icon={Upload} onClick={() => onNavigate('setup')} />
              )}
              {/* One calendar with only YOUR ensembles, classes and lessons
                  (#my-calendar). Separate from Subscribe above, which follows
                  the filters on screen: this one follows your assignments, so
                  its address never changes when they do. */}
              <MoreRow label={myCalOpen ? 'Hide My calendar' : 'My calendar'} note="Only your own ensembles, classes and lessons" Icon={Bell} onClick={() => setMyCalOpen(v => !v)} />
              {myCalOpen && <div className="dir-more-wide"><MyCalendarFeedPanel /></div>}
            </>}
          />
          <Fold title="Filter" says={filterSays}>
            <div className="dir-multi-filter">
              {typeFilter}
              <FilterMenu
                prefix="dir"
                allLabel="Required & optional"
                ariaLabel="Filter by concert attendance"
                options={ATTENDANCE_OPTIONS}
                selected={attendance ? [attendance] : []}
                // Keep only the newest pick: the two are mutually exclusive, and a
                // view matching both would be every tracked concert, which is not a
                // filter anyone asked for.
                onChange={next => setAttendance((next[next.length - 1] as ConcertAttendance) ?? '')}
              />
            </div>
            {collegeFilterIds(ensembles, 'all').length > 0 && (
              <div className="dir-filter-presets" role="group" aria-label="College calendar filters">
                {COLLEGE_PRESETS.map(([preset, label]) => {
                  const active = collegePreset === preset;
                  return (
                    <button
                      key={preset}
                      type="button"
                      className={`dir-filter-preset${active ? ' active' : ''}`}
                      aria-pressed={active}
                      onClick={() => setFilterEnsembleIds(active ? [] : collegeFilterIds(ensembles, preset))}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            )}
          </Fold>
        </div>
      )}

      {/* The filters are multi-select: several ensembles AND several types at
          once. A personnel org has no required-audience model and no college. */}
      {__ORG_PERSONNEL__ && !page!.id && (
        <div className="dir-multi-filter">
          <span className="dir-multi-filter-label">Show:</span>
          {/* An orchestra with one ensemble has nothing to filter by ensemble. */}
          {musicEnsembles(ensembles).length < 2 ? null : groupFilter}
          {typeFilter}
        </div>
      )}

      {__ORG_PERSONNEL__ && page!.id ? null : calView === 'month' ? (
        <div className={`dir-sched-split${dayOpen ? ' day-open' : ''}`}>
          <div className="dir-sched-cal-col" ref={calColRef}>
          {/* Month navigation — directly above the grid it controls */}
          <div className="dir-cal-nav">
            <button className="dir-date-nav-btn" onClick={() => shiftMonth(-1)} aria-label="Previous month">
              <ChevronLeft size={18} />
            </button>
            <button className="dir-cal-month" onClick={goToday} title="Jump back to today">{monthLabel}</button>
            <button className="dir-date-nav-btn" onClick={() => shiftMonth(1)} aria-label="Next month">
              <ChevronRight size={18} />
            </button>
          </div>

          {/* Calendar grid */}
          <div className="dir-cal" {...swipeHandlers}>
            <div className="dir-cal-weekdays">
              {WEEKDAYS.map((d, i) => <div key={i} className="dir-cal-weekday">{d}</div>)}
            </div>
            <div className="dir-cal-viewport" ref={calViewportRef}>
              <div
                className="dir-cal-grid"
                style={{
                  transform: `translateX(${dragX}px)`,
                  transition: calAnimating ? 'transform 0.2s ease-out' : 'none',
                }}
              >
                {cells.map((dateStr, i) => {
                  if (!dateStr) return <div key={i} className="dir-cal-cell empty" />;
                  const evs = eventsByDate[dateStr] ?? [];
                  const isToday = dateStr === today;
                  const isSel = dateStr === selectedDate;
                  return (
                    <button
                      key={i}
                      className={`dir-cal-cell ${isSel ? 'selected' : ''} ${isToday ? 'today' : ''}`}
                      onClick={() => openDay(dateStr)}
                    >
                      <span className="dir-cal-day">{parseDate(dateStr).getDate()}</span>
                      <span className="dir-cal-dots">
                        {evs.slice(0, 4).map(e => (
                          <span key={e.id} className="dir-cal-dot" style={{ background: eventColor(e) }} />
                        ))}
                        {(assignByDate[dateStr] ?? []).slice(0, 2).map(a => (
                          <span key={a.id} className="dir-cal-dot" style={{ background: ASSIGN_COLOR }} />
                        ))}
                        {/* One dot for the whole day, however many people
                            booked: an audition day is twenty slots, and twenty
                            dots would swamp every other mark in the cell. */}
                        {(apptByDate[dateStr] ?? []).length > 0 && (
                          <span
                            className="dir-cal-dot"
                            style={{ background: APPT_COLOR }}
                            title={`${(apptByDate[dateStr] ?? []).length} booked`}
                          />
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
          </div>

          {/* Selected-day detail */}
          <div className="dir-day-detail" ref={dayRef}>
            <div className="dir-day-back-row">
              <button type="button" className="dir-day-back" onClick={() => setDayOpen(false)}>
                <ChevronLeft size={18} /> {monthLabel}
              </button>
              <span className="dir-day-step">
                <button type="button" className="dir-date-nav-btn" onClick={() => stepDay(-1)} aria-label="Previous day"><ChevronLeft size={18} /></button>
                <button type="button" className="dir-date-nav-btn" onClick={() => stepDay(1)} aria-label="Next day"><ChevronRight size={18} /></button>
              </span>
            </div>
            <div className="dir-day-detail-header">
              {parseDate(selectedDate).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}
              {selectedDate === today && <span className="dir-today-badge">Today</span>}
              {!__ORG_PERSONNEL__ && onNavigate && !assistantMode && (eventsByDate[selectedDate] ?? []).some(e => e.ensembleIds.length > 0) && (
                <button
                  className="dir-tool-btn"
                  style={{ marginLeft: 'auto' }}
                  onClick={() => onNavigate('scheduleSwap', { date: selectedDate })}
                  title={__ORG_PERSONNEL__ ? 'Swap, shift, or cancel — everything different about this day' : 'Swap, shift, cancel, or move a student — everything different about this day'}
                >
                  <CalendarClock size={14} /> Change this day
                </button>
              )}
            </div>
            {dayEvents.length === 0
              && (assignByDate[selectedDate] ?? []).length === 0
              && (apptByDate[selectedDate] ?? []).length === 0 ? (
              __ORG_PERSONNEL__ && live!.loading ? <p className="dir-loading" role="status">Loading…</p>
              : <div className="dir-day-empty">No events scheduled. Tap + to add one. {dailyPun('dir-sched').en}</div>
            ) : (
              <>
                {dayEvents.map(e => eventCard(e))}
                {(apptByDate[selectedDate] ?? []).map(a => (
                  <div key={a.id} className="dir-sc-ov dir-sc-ov-appt" style={{ borderLeftColor: APPT_COLOR }}>
                    <div className="dir-sc-ov-body">
                      <div className="dir-sc-ov-title">
                        🗓 {formatClockMin(a.startMin)} · {a.studentName}
                      </div>
                      <div className="dir-sc-ov-meta">
                        {a.formTitle}
                        {a.grade ? ` · ${a.grade}` : ''}
                        {a.instrument ? ` · ${a.instrument}` : ''}
                        {a.complete ? '' : ' · paperwork not finished'}
                      </div>
                    </div>
                  </div>
                ))}
                {(assignByDate[selectedDate] ?? []).map(a => (
                  <div key={a.id} className="dir-sc-ov" style={{ borderLeftColor: ASSIGN_COLOR }}>
                    <div className="dir-sc-ov-body">
                      <div className="dir-sc-ov-title">{assignmentEmoji(a.type)} {a.title}</div>
                      <div className="dir-sc-ov-meta">{a.type} · due this day · grade it in Assignments</div>
                    </div>
                  </div>
                ))}
              </>
            )}
          </div>
        </div>
      ) : (
        /* List view — upcoming from today, then (Concerts tab) what already
           happened, so a program can still be corrected after the fact. */
        <div className="dir-list-view">
          {upcomingEvents.length === 0 && pastEvents.length === 0 ? (
            __ORG_PERSONNEL__ && live!.loading ? <p className="dir-loading" role="status">Loading…</p>
            : <div className="dir-empty-inline">No upcoming events.</div>
          ) : (
            <>
              {upcomingEvents.length === 0 && (
                <div className="dir-empty-inline">Nothing coming up.</div>
              )}
              {dayGroupedList(upcomingEvents)}
              {pastEvents.length > 0 && (
                <>
                  <div className="dir-list-past-header">Earlier</div>
                  {dayGroupedList(pastEvents)}
                </>
              )}
            </>
          )}
        </div>
      )}

      {__ORG_PERSONNEL__ && page!.id ? null : <button className="dir-fab" onClick={() => setEditing('new')} aria-label="New event">
        <CalendarPlus size={22} />
      </button>}

      {editing !== null && (
        <EventForm
          event={editing === 'new' ? null : editing}
          ensembles={ensembles}
          defaultDate={selectedDate}
          initialDraft={editing === 'new' ? quickAddDraft : undefined}
          onSave={async data => {
            let eventId: string | undefined;
            if (editing === 'new') eventId = await addEvent(data);
            else { await updateEvent(editing.id, data); eventId = editing.id; }
            // Pieces↔events are linked from BOTH sides and every reader
            // takes the union, so a piece taken off here loses its own link
            // too, on a rehearsal as on a concert (#piece-unlink).
            if (eventId) {
              await Promise.all(pieceLinkWrites(data, eventId, pieces).map(w => updatePiece(w.id, { eventIds: w.eventIds })));
            }
          }}
          onDelete={editing !== 'new' ? async () => (__ORG_PERSONNEL__ ? deleteEvent(editing.id).then(page!.close) : deleteEvent(editing.id)) : undefined}
          onClose={() => { setEditing(null); setQuickAddDraft(undefined); }}
        />
      )}

      {quickAdding && (
        <QuickAddView
          onClose={() => setQuickAdding(false)}
          onContinue={draft => {
            setQuickAddDraft(draft);
            setQuickAdding(false);
            setEditing('new');
          }}
        />
      )}

      {rosterEvent && (
        <EventRoster
          event={rosterEvent}
          ensembles={ensembles}
          onClose={() => setRosterEvent(null)}
          onNavigate={onNavigate}
        />
      )}

      {importingIcs && !assistantMode && <IcsImport onClose={() => setImportingIcs(false)} />}
    </div>
  );
}
