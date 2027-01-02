import { useEffect, useMemo, useState, Fragment } from 'react';
import { firstName } from '../shared/personName';
import { formPath } from '../shared/formLink';
import { useParams, Link } from 'react-router';
import { useMonthSwipe } from '../shared/useMonthSwipe';
import { NowNext } from './components/NowNext';
import { NextDue, ASSIGNMENTS_ANCHOR } from './components/NextDue';
import { NowLine, nowLineIndex } from './components/NowLine';
import { usePastDimming } from './components/usePastDimming';
import { PracticeCard } from './components/PracticeCard';
import { PlannedAbsenceButton } from './components/PlannedAbsence';
import { SignupAlert } from './components/SignupAlert';
import { ConcertTally } from './components/ConcertTally';
import { CheckinStrip } from './components/CheckinStrip';
import { BackLink } from './components/BackLink';
import { ChevronLeft, ChevronRight, ExternalLink, LayoutList, Grid3x3, CalendarX, GraduationCap, CalendarClock } from 'lucide-react';
import { useEnsembles } from '../director/hooks/useEnsembles';
import { useStudentsPublic } from './hooks/usePublicRoster';
import { usePublicEvents } from './hooks/usePublicEvents';
import { usePublicOverrides } from './hooks/usePublicRoster';
import { useAnnouncements, visibleAnnouncements, useMinuteTick, homeAnnouncementOrder } from '../director/hooks/useAnnouncements';
import { useRepertoire } from '../director/hooks/useRepertoire';
import { useSeatingCharts } from '../director/hooks/useSeatingCharts';
import { studentDay, type StudentDayEvent } from '../shared/studentDay';
import { useAssignments } from '../director/hooks/useAssignments';
import { useSignupForms, useStudentSlotBookings } from '../director/hooks/useSignups';
import { useStudentLessons } from './hooks/usePublicLessons';
import { LessonTimes } from './components/LessonTimes';
import { resolveBookedSlots, upcomingBookedSlots, slotCalendarEvent } from '../shared/signupBooking';
import { AddToCalendarButton } from './components/AddToCalendar';
import { addDays, toDateStr, parseDate, formatTime, ensembleColor, ensembleDisplayName, findPartForInstrument, assignmentEmoji, CONCERT_COLOR, ASSIGN_COLOR } from '../director/utils';
import { PubEventCard } from './components/PubEventCard';
import { PubSelect } from './components/PubSelect';
import { PubAnnouncements } from './components/PubAnnouncements';
import { SkeletonCards, EmptyState } from './components/PageHeader';
import { AssignmentCard } from './components/AssignmentCard';
import { SubscribeButton } from './components/SubscribeButton';
import { getIdentity } from '../shared/identity';
import { t, useLang, getLang } from '../shared/i18n';
import { dailyPun, instrumentQuip, say, yesThatsYouLine } from '../shared/whimsy';
import { useEggCheer, useTapN } from '../shared/useEggCheer';
import { NoteBurst } from '../shared/NoteBurst';
import { fmtDayHeader, fmtMonthYear, fmtShortDate, formatLang, weekdayInitials } from '../shared/dates';
import { changeNoteFor } from '../shared/changeNoteEs';
import { AlertGroupSections } from '../shared/AlertGroupSections';
import type { PublicLesson } from '../shared/publicLesson';
import { publicMoreLabels } from './alertGroupTitle';
import { eventLabel } from './eventLabel';
import { PubFold } from './components/PubFold';
import type { CalendarEvent } from '../director/types';
import { PUBLIC_STUDENT_INFO } from './publicStudentInfo';
import { linkAttrs } from '../shared/richTextParse';

type TypeFilter = 'all' | 'rehearsals' | 'classes' | 'concerts' | 'events';

const FILTERS: { key: TypeFilter; labelKey: string }[] = [
  { key: 'all',        labelKey: 'lookup.all' },
  { key: 'rehearsals', labelKey: 'cal.rehearsals' },
  { key: 'classes',    labelKey: 'cal.classes' },
  { key: 'concerts',   labelKey: 'cal.concerts' },
  { key: 'events',     labelKey: 'cal.events' },
];

function matchesFilter(e: CalendarEvent, f: TypeFilter): boolean {
  if (f === 'all') return true;
  if (f === 'rehearsals') return e.type === 'Rehearsal' || e.type === 'Sectional';
  if (f === 'classes') return e.type === 'Class';
  if (f === 'concerts') return e.type === 'Concert';
  return e.type === 'Event';
}

export function PublicSchedule() {
  useLang();
  const { id = '' } = useParams();
  const { ensembles } = useEnsembles();
  const { students, loading: studentsLoading } = useStudentsPublic();
  const { events, loading, concertsLoading, known, ensureMonth } = usePublicEvents();
  const { overrides } = usePublicOverrides();
  const { announcements } = useAnnouncements();
  const now = useMinuteTick(); // scheduled posts appear the minute they go live
  const { pieces } = useRepertoire();
  const { charts } = useSeatingCharts();
  const { assignments } = useAssignments();
  const { forms: signupForms } = useSignupForms();
  const { bookings: myBookings } = useStudentSlotBookings(id);
  const { lessons: myLessons } = useStudentLessons(id);

  // Plain component state on purpose: the filter and view reset every time the
  // student re-opens this page, so nothing stays silently hidden.
  const [filter, setFilter] = useState<TypeFilter>('all');
  const [view, setView] = useState<'list' | 'calendar'>('list');
  const [showAllUpcoming, setShowAllUpcoming] = useState(false);
  const { cheer, show } = useEggCheer();
  const onNameTap = useTapN(4, 2000, () => show(yesThatsYouLine(getLang())));

  const student = students.find(s => s.id === id);
  // Today and now from the org's clock (usePastDimming), everywhere on this
  // page, so the NOW line, Today and the lists agree on a phone in any zone.
  const { today, nowHM, isPast } = usePastDimming();
  const ensembleMap = useMemo(() => Object.fromEntries(ensembles.map(e => [e.id, e])), [ensembles]);
  const piecesById = useMemo(() => Object.fromEntries(pieces.map(p => [p.id, p])), [pieces]);

  // What this student has, from today on (#student-day): the events they are
  // expected at — performing, subbing in, booked to play at a master class, or
  // required in the audience — the pieces they play on each, their lesson
  // times, and the assignments due. src/shared/studentDay.ts is the ONE answer,
  // shared with the personal .ics feed, so this page and the calendar a
  // student subscribes to from it say the same thing. Do not re-derive any of
  // it here.
  const day = useMemo(
    () => studentDay(id, { from: today, now }, {
      students, events, overrides, ensembles, pieces, charts, assignments,
      forms: signupForms, bookings: myBookings, lessons: myLessons,
    }),
    [id, today, now, students, events, overrides, ensembles, pieces, charts, assignments, signupForms, myBookings, myLessons],
  );
  const mySchedule = day.events;
  // Said in place of "nothing", which only a list that is really here can say.
  const notHere = loading || concertsLoading ? t('misc.loading') : known ? undefined : t('home.notLoaded');

  const todayItems = mySchedule.filter(x => x.event.date === today);
  const todayNowIdx = nowLineIndex(todayItems.map(x => x.event), today, nowHM);
  const upcomingItems = mySchedule.filter(x => x.event.date > today && matchesFilter(x.event, filter));

  const myAnnouncements = useMemo(
    () => student ? homeAnnouncementOrder(visibleAnnouncements(announcements, today, student.ensembleIds ?? [], now)) : [],
    [announcements, today, student, now],
  );

  // The student's own lesson times (#applied). Split the same way the rest of
  // the page is: today's sit in the Today block beside their rehearsals, and
  // the rest get their own section. Cancelled ones stay VISIBLE — "your
  // lesson is off this week" is the single most useful thing this section can
  // tell somebody, and dropping it silently is how a student walks to an
  // empty room.
  const lessonsToday = useMemo(
    () => day.lessons.filter(l => l.date === today),
    [day, today],
  );
  const lessonsUpcoming = useMemo(
    () => day.lessons.filter(l => (l.date ?? '') > today),
    [day, today],
  );

  // Conflict explainer (#10): today's lesson windows that override a rehearsal.
  const myLessonsToday = useMemo(
    () => student
      ? overrides.filter(o => o.kind === 'lesson' && o.studentId === student.id
          && o.startDate && o.endDate && o.startDate <= today && today <= o.endDate)
      : [],
    [overrides, student, today],
  );

  const myAssignments = day.assignments;

  // Time slots this student BOOKED on a sign-up (#signups) — an audition
  // time or a hearing is a real appointment, but it lives in
  // `signupSlotBookings`, not on the calendar, so it would otherwise be
  // invisible on the one page the student actually opens. Reads only
  // world-readable docs; the staff-only response never comes near this page.
  const myTimes = useMemo(
    () => upcomingBookedSlots(resolveBookedSlots(signupForms, myBookings), today),
    [signupForms, myBookings, today],
  );

  // The pieces this student PLAYS at each upcoming event (#student-repertoire).
  // An audience-only concert contributes none, and a shared program
  // contributes only their own ensemble's works.
  const myPiecesByEvent = useMemo(() => {
    const out: Record<string, Set<string>> = {};
    for (const { event: e, pieces: mine } of mySchedule) out[e.id] = new Set(mine.map(p => p.id));
    return out;
  }, [mySchedule]);

  // Pieces the student plays at upcoming events that have a part for their instrument.
  const myParts = useMemo(() => {
    if (!student) return [];
    const result: { piece: typeof pieces[0]; partUrl: string; eventTitles: string[] }[] = [];
    for (const p of pieces) {
      const partLink = findPartForInstrument(p, student.instrument);
      if (!partLink) continue;
      const linked = mySchedule.filter(x => myPiecesByEvent[x.event.id]?.has(p.id));
      if (linked.length === 0) continue;
      result.push({ piece: p, partUrl: partLink.url, eventTitles: linked.map(x => x.event.title || x.event.type) });
    }
    return result;
  }, [student, mySchedule, pieces, myPiecesByEvent]);

  // What is off or changed after today, soonest first. Today's own cards say it.
  const changes = [
    ...mySchedule.filter(x => x.event.date > today && (x.event.status === 'Cancelled' || x.event.changeNote)).map(({ event: e }) => ({
      key: e.id, date: e.date, off: e.status === 'Cancelled', to: `/event/${e.id}`,
      name: eventLabel(e, ensembleMap), when: eventWhen(e),
      what: e.status === 'Cancelled' ? t('alert.cancelled') : changeNoteFor(e, formatLang()),
    })),
    ...lessonsUpcoming.filter(l => l.status === 'Cancelled').map(l => ({
      key: l.id, date: l.date!, off: true, to: '#lessons',
      name: t('sched.lesson'), when: lessonWhen(l), what: t('alert.cancelled'),
    })),
  ].sort((a, b) => a.date.localeCompare(b.date));
  const nextLesson = lessonsUpcoming.find(l => l.status !== 'Cancelled');
  // The first thing under Practice and parts: this week's music, an exam, a part.
  const firstPart = mySchedule.filter(x => x.event.date <= addDays(today, 7)).flatMap(x => x.pieces)[0]
    ?? myAssignments.find(a => a.dueDate <= addDays(today, 14)) ?? myParts[0]?.piece;
  const nextUp = mySchedule.find(x => x.event.date > today && x.event.status !== 'Cancelled');

  if (!PUBLIC_STUDENT_INFO) {
    return (
      <div className="pub-page">
        <BackLink fallback="/lookup" label={t('event.back')} />
        <div className="pub-card pub-muted">{t('lookup.rosterPending')}</div>
      </div>
    );
  }

  if (!student) {
    return (
      <div className="pub-page">
        <BackLink fallback="/lookup" label={t('event.back')} />
        {studentsLoading ? <SkeletonCards n={3} /> : <div className="pub-card pub-muted">{t('sched.studentNotFound')}</div>}
      </div>
    );
  }

  const homeEnsembles = ensembles.filter(e => student.ensembleIds?.includes(e.id));

  return (
    <div className="pub-page">
      <BackLink fallback="/lookup" label={t('event.back')} />

      {/* Parent mode: quick switch between saved students (#11) */}
      {getIdentity().students.length > 1 && (
        <div className="pub-chips" style={{ paddingBottom: 6 }}>
          {getIdentity().students.map(s => (
            <Link key={s.id} to={`/student/${s.id}`} className={`pub-chip ${s.id === student.id ? 'active' : ''}`}>
              {firstName(s.name)}
            </Link>
          ))}
        </div>
      )}

      <div className="pub-ens-hero">
        <h1 className="pub-h1" onClick={onNameTap} style={{ cursor: 'pointer' }}>{student.name}</h1>
        <div className="pub-muted">{[student.instrument, student.grade].filter(Boolean).join('\u00a0· ')}</div>
        <Link to="/lookup" className="pub-muted" style={{ display: 'inline-block', marginTop: 4, fontWeight: 700 }}>
          {t('sched.notYou')}
        </Link>
        {homeEnsembles.length > 0 && (
          <div className="pub-tag-row">
            {homeEnsembles.map(e => (
              <Link key={e.id} to={`/ensemble/${e.id}`} className="pub-ens-tag" style={{ background: ensembleColor(e) }}>{ensembleDisplayName(e)}</Link>
            ))}
          </div>
        )}
      </div>

      {/* Announcements lead the page, under the student's name (Grant,
          2026-12-19: "An announcement needs everyone's attention immediately.
          It goes at the top, in the section called Announcements."). Short
          previews, as on Home: two, the rest one tap away, long ones folded
          (#clear-cards), so the check-in strip is still a glance below. */}
      <PubAnnouncements items={myAnnouncements} ensembleMap={ensembleMap} collapseAfter={2} />

      {/* Check in / check out, while a concert's window is open
          (#concert-checkin). Right under the announcements and above
          everything else: the window is ten minutes wide, so a student
          opening their own page at 6:55 must land on it rather than hunt
          for it. */}
      <CheckinStrip events={events} ensembles={ensembles} />

      {/* Anything this student still has to answer (#signups). */}
      <SignupAlert student={student} />

      {/* Order (#clear-cards, iPhone check 2026-10-27): after the
          announcements, what this page is FOR: now, next and today, in the
          open. The rest folds, with the tools (concert count, report an
          absence, subscribe) last (#quiet-pages). */}
      <NowNext day={day} slots={myTimes} ensembleMap={ensembleMap} />
      <NextDue items={myAssignments} today={today} />

      {/* Hidden delight (#easter-eggs): a line for your own instrument, one a day. */}
      {instrumentQuip(student.instrument, getLang()) && (
        <div className="pub-instrument-quip">{instrumentQuip(student.instrument, getLang())}</div>
      )}

      {myLessonsToday.map(o => (
        <div key={o.id} className="pub-conflict-chip">
          <GraduationCap size={14} style={{ verticalAlign: '-2px' }} />{' '}
          {t('sched.lessonOverride', {
            time: o.startTime && o.endTime ? ` ${formatTime(o.startTime)} – ${formatTime(o.endTime)}` : '', // formatTimeRange's spacing
            ensemble: ensembleMap[o.ensembleId]?.name ?? t('type.Rehearsal').toLowerCase(),
          })}
        </div>
      ))}

      <h2 className="pub-section-title">
        {t('cal.today')}{'\u00a0· '}{fmtDayHeader(today)}
      </h2>
      {/* A lesson counts as something scheduled today — the empty state has to
          know about it, or a student with a lesson and no rehearsal is told
          they have nothing on. */}
      {todayItems.length === 0 && lessonsToday.length === 0 ? (
        <EmptyState icon={<CalendarX size={24} />}>
          {notHere ?? <>{t('sched.nothingToday')} {say(dailyPun('my-sched'), getLang())}</>}
        </EmptyState>
      ) : (
        <>
          {todayItems.map(({ event: e, exp }, i) => (
            <Fragment key={e.id}>
              {i === todayNowIdx && <NowLine />}
              <div className={isPast(e) ? 'pub-past-dim' : undefined}>
                <PubEventCard event={e} ensembleMap={ensembleMap} piecesById={piecesById} studentInstrument={student.instrument} ensembleIds={exp.ensembleIds} isSub={exp.isSub} attendanceOnly={exp.attendanceOnly} onlyPieceIds={myPiecesByEvent[e.id]} showNotes />
              </div>
            </Fragment>
          ))}
          {todayNowIdx === todayItems.length && todayItems.length > 0 && <NowLine />}
          <LessonTimes lessons={lessonsToday} studentName={student.name} />
        </>
      )}

      {/* A change further ahead stays in sight. Its row is also inside Coming up
          or Your lessons, and those are folded (#quiet-pages). */}
      {changes.length > 0 && (
        <div className={`pub-alert-banner pub-changes ${changes.some(c => c.off) ? '' : 'changed'}`}>
          <AlertGroupSections
            groups={[{ key: 'mine', title: t('sched.changes'), items: changes }]}
            preview={changes.length}
            headingClassName="pub-alert-title"
            sectionClassName="pub-alert-group pub-alert-group-in-banner"
            labels={publicMoreLabels()}
            renderItem={c => (
              <Link key={c.key} to={c.to} className="pub-alert-row">
                <span><strong>{c.name}</strong>{'\u00a0· '}{c.when}{'\u00a0· '}{c.what}</span>
                <ChevronRight size={14} aria-hidden="true" />
              </Link>
            )}
          />
        </div>
      )}

      {myTimes.length > 0 && (
        <>
          <h2 className="pub-section-title">{t('sched.yourTimes')}</h2>
          <div className="pub-card pub-booked-times">
            {myTimes.map(slot => {
              const ev = slotCalendarEvent(slot.form, slot.booking.questionId, slot.booking.slotIndex);
              return (
                <div key={slot.booking.id} className="pub-booked-time">
                  <div className="pub-booked-time-info">
                    <Link to={formPath(slot.form.id)} className="pub-booked-time-title">
                      {slot.form.title}
                    </Link>
                    <div className="pub-booked-time-when">
                      <CalendarClock size={13} aria-hidden="true" /> {slot.label}
                    </div>
                  </div>
                  {/* No button for a hand-typed slot: it has no date to save. */}
                  {ev && <AddToCalendarButton event={ev} />}
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* Folded, each saying its first item (#quiet-pages). A link to `#lessons`,
          `#your-assignments`, `#concerts` or `#more` opens that fold. */}
      {lessonsUpcoming.length > 0 && (
        <PubFold id="lessons" title={t('sched.yourLessons')} says={nextLesson && lessonWhen(nextLesson)}>
          <LessonTimes lessons={lessonsUpcoming} studentName={student.name} />
        </PubFold>
      )}

      {myAssignments.length > 0 && (
        <PubFold id={ASSIGNMENTS_ANCHOR} title={t('sched.yourAssignments')} says={`${myAssignments[0].title}, ${fmtShortDate(myAssignments[0].dueDate)}`}>
          {/* Summary only — the exam form, the music, and the recorder are
              all on the assignment's own page now, so this row no longer
              nests a link inside a link. */}
          {myAssignments.map(a => (
            <AssignmentCard key={a.id} assignment={a} ensembles={ensembles} />
          ))}
        </PubFold>
      )}

      {firstPart && <PubFold id="parts" title={t('sched.practiceParts')} says={firstPart.title}>
        <PracticeCard today={today} student={student} schedule={mySchedule} piecesById={piecesById} assignments={myAssignments} charts={charts} />
        {myParts.length > 0 && (
          <>
            <h3 className="pub-section-title">{t('sched.yourParts')}</h3>
            <div className="pub-card">
              {myParts.map(({ piece, partUrl, eventTitles }) => (
                <div key={piece.id} className="pub-mypart-row">
                  <div className="pub-mypart-info">
                    <Link to={`/piece/${piece.id}`} className="pub-mypart-title">{piece.title}</Link>
                    {eventTitles.length > 0 && (
                      <div className="pub-mypart-events">{eventTitles.join(', ')}</div>
                    )}
                  </div>
                  <a className="pub-mypart-btn" {...linkAttrs(partUrl)}>
                    {t('sched.part')} <ExternalLink size={12} />
                  </a>
                </div>
              ))}
            </div>
          </>
        )}
      </PubFold>}

      <PubFold id="coming-up" title={t('home.comingUp')} says={nextUp ? `${eventLabel(nextUp.event, ensembleMap)}, ${eventWhen(nextUp.event)}` : notHere ?? t('cal.noUpcomingMine')}>
        <div className="pub-section-row">
          <button
            className="pub-view-toggle"
            onClick={() => setView(v => v === 'list' ? 'calendar' : 'list')}
          >
            {view === 'list'
              ? <><Grid3x3 size={13} /> {t('cal.calendarView')}</>
              : <><LayoutList size={13} /> {t('cal.listView')}</>}
          </button>
        </div>

        {/* Type filter — a compact dropdown; resets to All every visit so nothing stays hidden */}
        <div className="pub-filter-selects">
          <PubSelect
            value={filter}
            onChange={v => setFilter(v as TypeFilter)}
            ariaLabel={t('cal.filterByType')}
            options={FILTERS.map(f => ({ value: f.key, label: t(f.labelKey) }))}
          />
        </div>

        {view === 'calendar' ? (
          <StudentMonth
            items={mySchedule.filter(x => matchesFilter(x.event, filter))}
            assignments={myAssignments}
            ensembleMap={ensembleMap}
            piecesById={piecesById}
            studentInstrument={student.instrument}
            myPiecesByEvent={myPiecesByEvent}
            onMonth={ensureMonth}
          />
        ) : upcomingItems.length === 0 ? (
          <div className="pub-muted">
            {notHere ?? t(filter === 'all' ? 'cal.noUpcomingMine' : 'cal.noneInCategory')}
          </div>
        ) : (
          <>
            {(showAllUpcoming ? upcomingItems : upcomingItems.slice(0, 20)).map(({ event: e, exp }) => (
              <PubEventCard key={e.id} event={e} ensembleMap={ensembleMap} piecesById={piecesById} studentInstrument={student.instrument} ensembleIds={exp.ensembleIds} isSub={exp.isSub} attendanceOnly={exp.attendanceOnly} onlyPieceIds={myPiecesByEvent[e.id]} showDate showNotes />
            ))}
            {!showAllUpcoming && upcomingItems.length > 20 && (
              <button className="pub-view-toggle" style={{ width: '100%', justifyContent: 'center' }} onClick={() => setShowAllUpcoming(true)}>
                {t('cal.showAllUpcoming', { count: upcomingItems.length })}
              </button>
            )}
          </>
        )}
      </PubFold>

      {/* Their own concert count (#concert-checkin). Asks for the school email
          they check in with — attendance is staff-only data, so this page must
          not become a way to read a classmate's record. */}
      <PubFold id="concerts" title={t('sched.concertCount')} says={t('sched.concertCountSays')}>
        <ConcertTally student={student} />
      </PubFold>

      <PubFold id="more" title={t('nav.more')} says={t('sched.moreSays')}>
        <PlannedAbsenceButton student={student} />
        {/* Personal calendar feed — the one subscription that follows THIS student. */}
        <SubscribeButton studentId={student.id} label={t('sched.subscribeMine', { name: firstName(student.name) })} />
      </PubFold>

      <NoteBurst cheer={cheer} />
    </div>
  );
}

const eventWhen = (e: CalendarEvent) => [fmtShortDate(e.date), formatTime(e.startTime)].filter(Boolean).join(', ');
const lessonWhen = (l: PublicLesson) => [fmtShortDate(l.date!), formatTime(l.startTime)].filter(Boolean).join(', ');

/** Personal month calendar: dots on days with this student's events; tap a day for details. */
function StudentMonth({ items, assignments, ensembleMap, piecesById, studentInstrument, myPiecesByEvent, onMonth }: {
  items: Pick<StudentDayEvent, 'event' | 'exp'>[];
  assignments: import('../director/types').Assignment[];
  ensembleMap: Record<string, import('../director/types').Ensemble>;
  piecesById: Record<string, import('../director/types').RepertoirePiece>;
  studentInstrument?: string;
  myPiecesByEvent: Record<string, Set<string>>;
  /** Load the month being viewed — only a window around today is live (#reads). */
  onMonth: (cursor: Date) => void;
}) {
  useLang(); // month/weekday names follow the EN/ES toggle
  const { today } = usePastDimming();
  const [cursor, setCursor] = useState(() => {
    const d = parseDate(today);
    d.setDate(1);
    return d;
  });
  const [selectedDate, setSelectedDate] = useState(today);

  useEffect(() => { onMonth(cursor); }, [cursor, onMonth]);

  const byDate = useMemo(() => {
    const m: Record<string, typeof items> = {};
    for (const it of items) (m[it.event.date] ??= []).push(it);
    return m;
  }, [items]);

  const assignByDate = useMemo(() => {
    const m: Record<string, typeof assignments> = {};
    for (const a of assignments) (m[a.dueDate] ??= []).push(a);
    return m;
  }, [assignments]);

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

  const monthLabel = fmtMonthYear(cursor);
  const dayItems = byDate[selectedDate] ?? [];
  const shiftMonth = (n: number) => setCursor(c => new Date(c.getFullYear(), c.getMonth() + n, 1));
  const { dragX, animating, viewportRef, handlers } = useMonthSwipe(shiftMonth);

  return (
    <>
      <div className="pub-cal-nav">
        <button className="pub-cal-arrow" onClick={() => shiftMonth(-1)} aria-label={t('cal.prevMonth')}>
          <ChevronLeft size={18} />
        </button>
        <span className="pub-cal-month">{monthLabel}</span>
        <button className="pub-cal-arrow" onClick={() => shiftMonth(1)} aria-label={t('cal.nextMonth')}>
          <ChevronRight size={18} />
        </button>
      </div>
      <div className="pub-cal" onTouchStart={handlers.onTouchStart} onTouchMove={handlers.onTouchMove} onTouchEnd={handlers.onTouchEnd}>
        <div className="pub-cal-weekdays">
          {weekdayInitials().map((d, i) => <div key={i}>{d}</div>)}
        </div>
        <div className="pub-cal-swipe-viewport" ref={viewportRef} style={{ overflow: 'hidden' }}>
          <div className="pub-cal-grid" style={{ transform: `translateX(${dragX}px)`, transition: animating ? 'transform 0.2s ease-out' : 'none' }}>
            {cells.map((date, i) => date === null ? (
              <div key={i} className="pub-cal-cell empty" />
            ) : (
              <button
                key={i}
                className={`pub-cal-cell ${date === today ? 'today' : ''} ${date === selectedDate ? 'selected' : ''}`}
                onClick={() => setSelectedDate(date)}
              >
                <span className="pub-cal-day">{Number(date.slice(8))}</span>
                <span className="pub-cal-dots">
                  {(byDate[date] ?? []).slice(0, 3).map((it, j) => (
                    <span
                      key={j}
                      className="pub-cal-dot"
                      style={{ background: it.event.type === 'Concert' ? CONCERT_COLOR : ensembleColor(ensembleMap[it.exp.ensembleIds[0] ?? it.event.ensembleIds[0]]) }}
                    />
                  ))}
                  {(assignByDate[date] ?? []).slice(0, 2).map(a => (
                    <span key={a.id} className="pub-cal-dot" style={{ background: ASSIGN_COLOR }} />
                  ))}
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>

      <h3 className="pub-section-title">
        {fmtDayHeader(selectedDate)}
      </h3>
      {dayItems.length === 0 && (assignByDate[selectedDate] ?? []).length === 0 ? (
        <div className="pub-muted">{t('cal.nothingThisDay')}</div>
      ) : (
        <>
          {dayItems.map(({ event: e, exp }) => (
            <PubEventCard key={e.id} event={e} ensembleMap={ensembleMap} piecesById={piecesById} studentInstrument={studentInstrument} ensembleIds={exp.ensembleIds} isSub={exp.isSub} attendanceOnly={exp.attendanceOnly} onlyPieceIds={myPiecesByEvent[e.id]} showNotes />
          ))}
          {(assignByDate[selectedDate] ?? []).map(a => (
            <Link key={a.id} to={`/assignments/${a.id}`} className="pub-assign-card pub-assign-link">
              <span className="pub-assign-emoji">{assignmentEmoji(a.type)}</span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="pub-assign-title">{a.title}</div>
                <div className="pub-assign-meta"><span className="pub-assign-type">{a.type}</span><span>{t('cal.dueThisDay')}</span></div>
              </div>
            </Link>
          ))}
        </>
      )}
    </>
  );
}
