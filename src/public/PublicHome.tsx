import { useCallback, useMemo, useState, useEffect, useReducer, useRef } from 'react';
import { Link } from 'react-router';
import { CalendarDays, UserSearch, Megaphone, Music, ChevronRight, Ticket, HelpCircle, Music2, AlertTriangle, LogIn, Users, BookOpen, GraduationCap } from 'lucide-react';
import { useEnsembles } from '../director/hooks/useEnsembles';
import { usePublicEvents } from './hooks/usePublicEvents';
import { useAnnouncements, visibleAnnouncements, useMinuteTick, homeAnnouncementOrder } from '../director/hooks/useAnnouncements';
import { useRepertoire } from '../director/hooks/useRepertoire';
import { useAssignments } from '../director/hooks/useAssignments';
import { todayStr, formatTime, formatTimeRange, ensembleColor, ensembleDisplayName, addDays, assignmentEmoji, highSchoolEnsembles, collegeEnsembles, isAssignmentOpen, byDueDateOpenFirst, CONCERT_COLOR, ASSIGN_COLOR } from '../director/utils';
import { PubEventCard } from './components/PubEventCard';
import { PubAnnouncements } from './components/PubAnnouncements';
import { SkeletonCards, EmptyState } from './components/PageHeader';
import { HomeNow } from './components/HomeNow';
import { PubFold } from './components/PubFold';
import { usePastDimming } from './components/usePastDimming';
import { eventLabel } from './eventLabel';
import { getIdentity, onIdentityChange } from '../shared/identity';
import { t, useLang, getLang } from '../shared/i18n';
import { fmtLongDate, fmtShortDate, formatLang } from '../shared/dates';
import { changeNoteFor, noteAfterWord } from '../shared/changeNoteEs';
import { composerBirthdaysOn, birthdayLine, musicHolidayOn, concertDayLine, dailyPun, say, schoolMomentLine, weekdayMomentLine, fermataHoldLine } from '../shared/whimsy';
import { useTapTempo } from '../shared/useTapTempo';
import { useEggCheer } from '../shared/useEggCheer';
import { NoteBurst } from '../shared/NoteBurst';
import { groupScheduleAlerts } from '../shared/groupAlerts';
import { AlertGroupSections } from '../shared/AlertGroupSections';
import { publicAlertGroupTitle, publicMoreLabels } from './alertGroupTitle';
import { SignupAlert } from './components/SignupAlert';
import { FamilyAlertsButton } from './components/FamilyAlertsButton';
import { AskField } from './ask/AskField';
import { WelcomeHubBanner } from './components/WelcomeHubBanner';
import { PinnedHubGuide } from './components/PinnedHubGuide';
import { showPinnedHubGuide } from './welcomeHubSchedule';
import type { CalendarEvent } from '../director/types';

// Build-time literal (vite.config.ts `define`), as in DirectorApp.tsx. An
// adult orchestra's Home has no "find your name" step, start guide,
// assignments or school-year lines (#adult-cleanup); the calendar, the
// announcements and the music read the same.
declare const __ORG_PERSONNEL__: boolean;
declare const __ORG_SERVER_FUNCTIONS__: boolean;

const LOOKAHEAD_DAYS = 14;

export function PublicHome() {
  useLang(); // re-render headings on EN/ES switch
  const { ensembles } = useEnsembles();
  const { events, loading, concertsLoading, known } = usePublicEvents();
  const { announcements } = useAnnouncements();
  const now = useMinuteTick(); // scheduled posts appear the minute they go live
  const { assignments } = useAssignments();
  const { pieces } = useRepertoire();
  // Hidden delight (#easter-eggs): tap the date in rhythm → a tempo reading.
  const { cheer: tempoCheer, onTap: onDateTap } = useTapTempo();
  const { cheer: holdCheer, show: showHold } = useEggCheer();
  const holdTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(holdTimer.current), []);

  function onHeroHoldStart() {
    clearTimeout(holdTimer.current);
    holdTimer.current = setTimeout(() => showHold(fermataHoldLine(getLang())), 1500);
  }
  function onHeroHoldEnd() {
    clearTimeout(holdTimer.current);
  }

  // Saved identity (student or parent's kids) personalizes the schedule CTA.
  const [, bump] = useReducer(x => x + 1, 0);
  useEffect(() => onIdentityChange(bump), []);
  const savedStudents = getIdentity().students;
  // Cards with nothing to say (HomeNow). When that is all of them, today's list
  // is drawn in the open instead.
  const [blanks, setBlanks] = useState<Record<string, boolean>>({});
  const onBlank = useCallback((id: string, blank: boolean) => setBlanks(b => !!b[id] === blank ? b : { ...b, [id]: blank }), []);

  // The school's page goes by the org's clock, as the Now card on it does.
  const { today: orgToday, isPast } = usePastDimming();
  const today = __ORG_PERSONNEL__ ? todayStr() : orgToday;
  const ensembleMap = useMemo(() => Object.fromEntries(ensembles.map(e => [e.id, e])), [ensembles]);
  const piecesById = useMemo(() => Object.fromEntries(pieces.map(p => [p.id, p])), [pieces]);

  // Today: EVERYTHING, including cancelled/changed — students must see those.
  const todayEvents = events
    .filter(e => e.date === today)
    .sort((a, b) => (a.startTime ?? '99').localeCompare(b.startTime ?? '99'));

  // Anything unusual today → red banner up top.
  const alerts = todayEvents.filter(e => e.status === 'Cancelled' || e.changeNote);
  const alertGroups = groupScheduleAlerts(alerts, ensembles, publicAlertGroupTitle(ensembles));

  // Coming up: whole days only — never cut off in the middle of a day.
  const [lookaheadDays, setLookaheadDays] = useState(LOOKAHEAD_DAYS);
  const horizon = addDays(today, lookaheadDays);
  const future = events.filter(e => e.date > today && e.status !== 'Cancelled');
  const upcomingRehearsals = future.filter(e => e.type === 'Rehearsal' || e.type === 'Sectional')
    .filter(e => e.date <= horizon)
    .sort(byDateTime);
  const moreRehearsalsExist = future.some(e =>
    (e.type === 'Rehearsal' || e.type === 'Sectional') && e.date > horizon);
  const upcomingClasses = future.filter(e => e.type === 'Class')
    .filter(e => e.date <= horizon)
    .sort(byDateTime);
  // Concerts/events look far ahead but always end on a day boundary.
  const upcomingConcerts = capWholeDays(future.filter(e => e.type === 'Concert').sort(byDateTime), 5);
  const upcomingEvents = capWholeDays(future.filter(e => e.type === 'Event').sort(byDateTime), 6);
  const upcomingAssignments = useMemo(
    () => assignments.filter(a => isAssignmentOpen(a, today, now)).sort(byDueDateOpenFirst(today)).slice(0, 5),
    [assignments, today, now],
  );

  const homeAnnouncements = useMemo(
    // Every group's posts, not only school-wide ones: announcements are the
    // first thing on this page, and an ensemble post that only shows on the
    // ensemble's own page is one most students never see.
    () => homeAnnouncementOrder(visibleAnnouncements(announcements, today, 'all', now)),
    [announcements, today, now],
  );

  const label = (e: CalendarEvent) => eventLabel(e, ensembleMap);
  function color(e: CalendarEvent) {
    return e.type === 'Concert' ? CONCERT_COLOR : ensembleColor(ensembleMap[e.ensembleIds[0]]);
  }

  const orderedEnsembles = highSchoolEnsembles([...ensembles].sort((a, b) => a.order - b.order));
  const orderedCollege = collegeEnsembles([...ensembles].sort((a, b) => a.order - b.order));

  // Tonight's stays until its posted end, or all evening when none is posted.
  const nextConcert = events
    .filter(e => e.type === 'Concert' && e.status !== 'Cancelled' && e.date >= today && !(e.endTime && isPast(e)))
    .sort(byDateTime)[0];
  // Today's whole list is in the open for nobody saved, or when no card has
  // anything to say. Else it is first under Coming up.
  const todayOpen = savedStudents.every(s => blanks[s.id]) && (savedStudents.length === 0 || known || todayEvents.length > 0);
  // What the closed fold says: the first thing in it still to come, and how many
  // changed.
  const ahead = [...upcomingRehearsals, ...upcomingClasses, ...upcomingConcerts, ...upcomingEvents];
  const firstUp = (!todayOpen && todayEvents.find(e => e.status !== 'Cancelled' && !isPast(e))) || [...ahead].sort(byDateTime)[0];
  const changedAhead = ahead.filter(e => e.changeNote).length;
  const firstGroup = orderedEnsembles[0] ?? orderedCollege[0];

  // The same parts in both kinds of build. A personnel build draws them one
  // under the other; the school folds all but the first (#quiet-pages).
  const todayList = loading ? (
      <SkeletonCards n={3} />
    ) : !__ORG_PERSONNEL__ && !known && todayEvents.length === 0 ? (
      <p className="pub-card pub-muted">{t('home.notLoaded')}</p>
    ) : todayEvents.length === 0 ? (
      <EmptyState icon={<CalendarDays size={26} />}>
        {t('home.noEventsToday')} {say(dailyPun('home'), getLang())}
      </EmptyState>
    ) : (
      todayEvents.map(e => (
        <PubEventCard key={e.id} event={e} ensembleMap={ensembleMap} piecesById={piecesById} showNotes />
      ))
    );

  const quickLinks = (
    <div className="pub-quick">
      <Link to="/calendar" className="pub-quick-btn"><CalendarDays size={22} /><span>{t('home.fullCalendar')}</span></Link>
      <Link to="/announcements" className="pub-quick-btn"><Megaphone size={22} /><span>{t('nav.announcements')}</span></Link>
      <Link to="/repertoire" className="pub-quick-btn"><Music size={22} /><span>{t('nav.repertoire')}</span></Link>
      <Link to="/concerts" className="pub-quick-btn"><Ticket size={22} /><span>{t('nav.concerts')}</span></Link>
      {!__ORG_PERSONNEL__ && <Link to="/start" className="pub-quick-btn"><HelpCircle size={22} /><span>{t('nav.startHere')}</span></Link>}
    </div>
  );

  const comingUp = (
    <>
      {upcomingRehearsals.length > 0 && (
        <>
          <h2 className="pub-section-title">{t('home.comingUpRehearsals')}</h2>
          {upcomingRehearsals.map(e => <UpcomingRow key={e.id} e={e} label={label(e)} color={color(e)} />)}
          {moreRehearsalsExist && (
            <button className="pub-show-more" onClick={() => setLookaheadDays(d => d + 14)}>
              {t('misc.showMoreDays')} <ChevronRight size={14} style={{ transform: 'rotate(90deg)' }} />
            </button>
          )}
        </>
      )}

      {upcomingClasses.length > 0 && (
        <>
          <h2 className="pub-section-title">{t('home.comingUpClasses')}</h2>
          {upcomingClasses.map(e => <UpcomingRow key={e.id} e={e} label={label(e)} color={color(e)} />)}
        </>
      )}

      {upcomingConcerts.length > 0 && (
        <>
          <h2 className="pub-section-title">{t('home.comingUpConcerts')}</h2>
          {upcomingConcerts.map(e => <UpcomingRow key={e.id} e={e} label={label(e)} color={color(e)} />)}
        </>
      )}

      {upcomingEvents.length > 0 && (
        <>
          <h2 className="pub-section-title">{t(__ORG_PERSONNEL__ ? 'home.comingUpEventsOnly' : 'home.comingUpEvents')}</h2>
          {upcomingEvents.map(e => <UpcomingRow key={e.id} e={e} label={label(e)} color={color(e)} />)}
        </>
      )}

      {!__ORG_PERSONNEL__ && upcomingAssignments.length > 0 && (
        <>
          <h2 className="pub-section-title">{t('home.comingUpAssignments')}</h2>
          {upcomingAssignments.map(a => (
            <Link key={a.id} to={`/assignments/${a.id}`} className="pub-upcoming">
              <span className="pub-upcoming-date">
                {fmtShortDate(a.dueDate)}
              </span>
              <span className="pub-upcoming-dot" style={{ background: ASSIGN_COLOR }} />
              <span className="pub-upcoming-label">
                {assignmentEmoji(a.type)} {a.title}
              </span>
              <ChevronRight size={15} className="pub-upcoming-chev" />
            </Link>
          ))}
        </>
      )}
    </>
  );

  const groupLinks = (
    <>
      {orderedEnsembles.length > 0 && (
        <>
          {/* One ensemble is not "ensembles" (a personnel org is one orchestra). */}
          <h2 className="pub-section-title">{__ORG_PERSONNEL__ && orderedEnsembles.length === 1 ? 'Our ensemble' : t('home.ourEnsembles')}</h2>
          <div className="pub-ens-btn-grid">
            {orderedEnsembles.map(en => (
              <Link key={en.id} to={`/ensemble/${en.id}`} className="pub-ens-btn" style={{ '--ens-color': ensembleColor(en) } as React.CSSProperties}>
                {ensembleDisplayName(en)} <ChevronRight size={15} />
              </Link>
            ))}
          </div>
        </>
      )}

      {orderedCollege.length > 0 && (
        <>
          <h2 className="pub-section-title">{t('nav.collegeEnsembles')}</h2>
          <div className="pub-ens-btn-grid">
            {orderedCollege.map(en => (
              <Link key={en.id} to={`/ensemble/${en.id}`} className="pub-ens-btn" style={{ '--ens-color': ensembleColor(en) } as React.CSSProperties}>
                {ensembleDisplayName(en)} <ChevronRight size={15} />
              </Link>
            ))}
          </div>
        </>
      )}

      {!__ORG_PERSONNEL__ && (orderedEnsembles.length > 0 || orderedCollege.length > 0) && (
        <Link to="/repertoire" className="pub-quick-btn" style={{ marginTop: 10 }}>
          <Music size={18} /><span>{t('rep.browseAll')}</span>
        </Link>
      )}
    </>
  );

  return (
    <div className="pub-page">
      <div
        className="pub-hero pub-hero-fancy"
        onPointerDown={onHeroHoldStart}
        onPointerUp={onHeroHoldEnd}
        onPointerLeave={onHeroHoldEnd}
        onPointerCancel={onHeroHoldEnd}
      >
        <div className="pub-hero-date" onClick={onDateTap}>{fmtLongDate(today)}</div>
        <h1><Music2 size={22} style={{ verticalAlign: '-3px' }} /> {t('home.todayAt')}</h1>
      </div>

      {/* Announcements are the first thing on the page — two, the rest one
          tap away, long ones folded to a few lines. */}
      <PubAnnouncements items={homeAnnouncements} ensembleMap={ensembleMap} collapseAfter={2} />

      {/* One slot, not `&&`: a personnel build keeps no empty child (#ask). */}
      {__ORG_PERSONNEL__ ? <WelcomeHubBanner /> : <><AskField /><WelcomeHubBanner /></>}
      {/* Open sign-ups this device hasn't answered yet (#signups) — stays at
          the top: a sign-up with a next-day deadline is the one thing on this
          page that expires. What's New lives in the public menu (PublicLayout). */}
      <SignupAlert />

      {showPinnedHubGuide(today) && <PinnedHubGuide />}

      {/* Hidden delights (#easter-eggs), each only on its own day: composer
          birthdays, musical holidays, school moments, weekday quips, concert ribbon. */}
      {composerBirthdaysOn(new Date()).map(b => (
        <div key={b.name} className="pub-birthday-line">{birthdayLine(b, getLang(), new Date())}</div>
      ))}
      {musicHolidayOn(new Date(), getLang()) && (
        <div className="pub-birthday-line">{musicHolidayOn(new Date(), getLang())}</div>
      )}
      {!__ORG_PERSONNEL__ && schoolMomentLine(new Date(), getLang()) && (
        <div className="pub-birthday-line">{schoolMomentLine(new Date(), getLang())}</div>
      )}
      {weekdayMomentLine(new Date(), getLang()) && (
        <div className="pub-birthday-line">{weekdayMomentLine(new Date(), getLang())}</div>
      )}
      {!__ORG_PERSONNEL__ && todayEvents.some(e => e.type === 'Concert' && e.status !== 'Cancelled') && (
        <div className="pub-birthday-line">{concertDayLine(getLang())}</div>
      )}

      {/* Schedule alerts: cancellations, double blocks, rotations, moves */}
      {alerts.length > 0 && (
        <div className="pub-alert-banner">
          <div className="pub-alert-title"><AlertTriangle size={15} style={{ verticalAlign: '-2px' }} /> {t('alert.scheduleChangeToday')}</div>
          <AlertGroupSections
            groups={alertGroups}
            sectionClassName="pub-alert-group pub-alert-group-in-banner"
            labels={publicMoreLabels()}
            renderItem={e => (
              <Link key={e.id} to={`/event/${e.id}`} className="pub-alert-row">
                <strong>{label(e)}</strong>
                {e.status === 'Cancelled' ? (__ORG_PERSONNEL__ ? `: ${t('alert.cancelled')}` : ` — ${t('alert.cancelled')}`) : ''}
                {__ORG_PERSONNEL__ && e.status !== 'Cancelled' ? `: ${t('card.updated')}` : e.changeNote ? (__ORG_PERSONNEL__ ? noteAfterWord(e.changeNote) : ` — ${changeNoteFor(e, formatLang())}`) : ''}
                <ChevronRight size={14} />
              </Link>
            )}
          />
        </div>
      )}

      {__ORG_PERSONNEL__ ? (
        <>
          {todayList}
          {/* Literals, not a translation key: translations.ts ships in the
              school's bundle, and this branch does not. */}
          <Link to="/director" className="pub-cta-btn">
            <LogIn size={22} /> {getLang() === 'es' ? 'Mi página' : 'My page'}
          </Link>
          {comingUp}
          {groupLinks}
        </>
      ) : (
        <>
          {/* Someone saved on this device: where they should be now and next, a
              card each. Nobody saved: the whole school's day, and the way to
              save a name. */}
          {savedStudents.length > 0 ? (
            <>
              {savedStudents.map(s => (
                <HomeNow
                  key={s.id} saved={s} events={events} loading={loading || concertsLoading} known={known}
                  ensembles={ensembles} ensembleMap={ensembleMap} now={now} onBlank={onBlank}
                />
              ))}
              {todayOpen && todayList}
              <Link to="/lookup" className="pub-quick-row">
                <UserSearch size={18} aria-hidden="true" /> {t('home.findSomeoneElse')}
              </Link>
              {/* Invisible until a director opens alerts to families (#push), and
                  never there in a Hub with no Cloud Functions to send one. */}
              {__ORG_SERVER_FUNCTIONS__ && <FamilyAlertsButton students={savedStudents} />}
            </>
          ) : (
            <>
              {todayList}
              <Link to="/lookup" className="pub-cta-btn">
                <UserSearch size={22} /> {t('home.findMySchedule')}
              </Link>
            </>
          )}

          {/* Always here, so nobody has to open anything to see it. */}
          <Link to={nextConcert ? `/event/${nextConcert.id}` : '/concerts'} className="pub-upcoming pub-next-concert">
            <Ticket size={18} aria-hidden="true" />
            <span className="pub-upcoming-label">
              <small>{t('home.nextConcert')}</small>{' '}
              {nextConcert ? <>
                {label(nextConcert)}
                <span className="pub-upcoming-time">{'\u00a0· '}{whenOf(nextConcert, today)}</span>
                {nextConcert.changeNote && <>{' '}<span className="pub-changed-tag">{t('card.changed')}</span></>}
              </> : t(concertsLoading ? 'misc.loading' : known ? 'home.noConcert' : 'home.notLoaded')}
            </span>
            <ChevronRight size={15} className="pub-upcoming-chev" aria-hidden="true" />
          </Link>

          {(!todayOpen || firstUp || upcomingAssignments.length > 0) && (
            <PubFold
              id="coming-up" title={t('home.comingUp')}
              says={firstUp ? `${label(firstUp)}, ${whenOf(firstUp, today)}` : upcomingAssignments[0]?.title}
              badge={changedAhead > 0 && <span className="pub-changed-tag">{t('home.changedCount', { n: changedAhead })}</span>}
            >
              {!todayOpen && <><h2 className="pub-section-title">{t('cal.today')}</h2>{todayList}</>}
              {comingUp}
            </PubFold>
          )}
          {firstGroup && (
            <PubFold id="groups" title={t('home.groups')} says={andMore(ensembleDisplayName(firstGroup), orderedEnsembles.length + orderedCollege.length - 1)}>
              {groupLinks}
              <div className="pub-quick">
                <Link to="/ensembles" className="pub-quick-btn"><Users size={22} /><span>{t('nav.allEnsembles')}</span></Link>
                <Link to="/classes" className="pub-quick-btn"><BookOpen size={22} /><span>{t('nav.allClasses')}</span></Link>
                <Link to="/college" className="pub-quick-btn"><GraduationCap size={22} /><span>{t('nav.allCollege')}</span></Link>
              </div>
            </PubFold>
          )}
          <PubFold id="more" title={t('nav.more')} says={andMore(t('home.fullCalendar'), 4)}>{quickLinks}</PubFold>
        </>
      )}

      <NoteBurst cheer={tempoCheer || holdCheer} />
    </div>
  );
}

function byDateTime(a: CalendarEvent, b: CalendarEvent) {
  return a.date.localeCompare(b.date) || (a.startTime ?? '99').localeCompare(b.startTime ?? '99');
}

/** "Thu, Jan 7, 2:10 PM", or the time alone when it is today. */
function whenOf(e: CalendarEvent, today: string): string {
  return [e.date === today ? t('cal.today') : fmtShortDate(e.date), formatTime(e.startTime)].filter(Boolean).join(', ');
}

/** "Symphony Orchestra +11 more" */
function andMore(first: string, n: number): string {
  return n > 0 ? `${first} ${t('sched.nextDueMore', { n })}` : first;
}

/** Cap a sorted list at ~min items but always finish the last included day. */
function capWholeDays(list: CalendarEvent[], min: number): CalendarEvent[] {
  if (list.length <= min) return list;
  const lastDate = list[min - 1].date;
  let end = min;
  while (end < list.length && list[end].date === lastDate) end++;
  return list.slice(0, end);
}

function UpcomingRow({ e, label, color }: { e: CalendarEvent; label: string; color: string }) {
  return (
    <Link to={`/event/${e.id}`} className="pub-upcoming">
      <span className="pub-upcoming-date">
        {fmtShortDate(e.date)}
      </span>
      <span className="pub-upcoming-dot" style={{ background: color }} />
      <span className="pub-upcoming-label">
        {label}
        {e.status === 'Cancelled' && <span className="pub-cancelled-tag" style={{ marginLeft: 6 }}>{t('card.cancelled')}</span>}
        {e.status !== 'Cancelled' && e.changeNote && <span className="pub-changed-tag" style={{ marginLeft: 6 }}>{t(__ORG_PERSONNEL__ ? 'card.updated' : 'card.changed')}</span>}
        {e.startTime ? <span className="pub-upcoming-time">{__ORG_PERSONNEL__ ? '' : '\u00a0· '}{formatTimeRange(e.startTime, e.endTime)}</span> : __ORG_PERSONNEL__ && (e.type === 'Concert' || e.type === 'Rehearsal') ? <span className="pub-upcoming-time">{t('card.timeTba')}</span> : null}
      </span>
      <ChevronRight size={15} className="pub-upcoming-chev" />
    </Link>
  );
}
