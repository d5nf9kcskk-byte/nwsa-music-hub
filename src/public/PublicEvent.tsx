import { ShareButton } from '../shared/ShareButton';
import { useContext, useEffect, useMemo, useRef, useCallback } from 'react';
import { useParams, Link, useLocation } from 'react-router';
import { CalendarPlus, MapPin, ScrollText, XCircle, AlertTriangle, Music, Armchair } from 'lucide-react';
import { BackLink } from './components/BackLink';
import { useEnsembles } from '../director/hooks/useEnsembles';
import { useEvent } from '../director/hooks/useEvents';
import { useRepertoire } from '../director/hooks/useRepertoire';
import { todayStr, formatTime, keepTimes, formatTimeRange, ensembleDisplayName, isMasterClass } from '../director/utils';
import { PlayingToday } from './components/PlayingToday';
import { PubEventCard } from './components/PubEventCard';
import { NotesText } from './components/NotesText';
import { CheckinCallout } from './components/CheckinCallout';
import { PartBooks } from './components/PartBooks';
import { hasPartBooks } from '../shared/partBooks';
import { SkeletonCards } from './components/PageHeader';
import { t, tType, useLang } from '../shared/i18n';
import { fmtFullDate, fmtShortDate, formatLang } from '../shared/dates';
import { changeNoteFor, noteAlone } from '../shared/changeNoteEs';
import { isSharedBlock, sharedBlockLabel } from '../shared/sharedBlock';
import { AddToCalendarButton } from './components/AddToCalendar';
import { CalendarSync } from '../shared/CalendarSync';
import { concertDayLine, cancelledNotPersonalLine } from '../shared/whimsy';
import { getLang } from '../shared/i18n';
import { useEggCheer } from '../shared/useEggCheer';
import { NoteBurst } from '../shared/NoteBurst';
import type { CalendarEvent, EquipmentTally, RepertoirePiece } from '../director/types';
import { percussionPlan, shownEquipment } from '../shared/equipment';
import { schoolTally } from '../shared/equipmentRoster';
import { useStudentsPublic, usePublicOverrides } from './hooks/usePublicRoster';
import { audienceEnsembleIds } from '../shared/requiredAudience';
import { OfficeEvent } from './officeEvent';
import { ORG } from '../org';
import './pubDaySheet.css';
import './pubEventShell.css';

// Build-time literal (vite.config.ts `define`), as in DirectorApp.tsx.
declare const __ORG_PERSONNEL__: boolean;

/**
 * Dedicated page for one calendar event — rehearsal, concert, school date —
 * with everything a student/parent needs: time, place, repertoire (with
 * parts), student-facing notes, and any cancellation / schedule change.
 * On a personnel build the office calendar shows this same page when an event
 * is tapped (#view-first, EventView.tsx), naming the event by OfficeEvent.
 */
export function PublicEvent() {
  useLang();
  const { id = '' } = useParams();
  // eslint-disable-next-line react-hooks/rules-of-hooks -- a build-time constant: the same branch every render
  const office = __ORG_PERSONNEL__ ? useContext(OfficeEvent) : '';
  const { event, loading } = useEvent(__ORG_PERSONNEL__ ? office || id : id);
  const { ensembles } = useEnsembles();
  const { pieces } = useRepertoire();

  const ensembleMap = useMemo(() => Object.fromEntries(ensembles.map(e => [e.id, e])), [ensembles]);
  const piecesById = useMemo(() => Object.fromEntries(pieces.map(p => [p.id, p])), [pieces]);

  if (loading && !event) return <div className="pub-page"><SkeletonCards n={2} /></div>;
  if (!event) {
    return (
      <div className="pub-page">
        {__ORG_PERSONNEL__ && office ? null : <BackLink fallback="/calendar" label={t('event.back')} className="pub-back-link" />}
        <div className="pub-card pub-muted">{t('event.notOnCalendar')}</div>
      </div>
    );
  }

  const dateLabel = fmtFullDate(event.date);
  const sharedNames = event.ensembleIds.map(eid => ensembleDisplayName(ensembleMap[eid])).filter(Boolean);
  const heroTitle = event.title
    || (isSharedBlock(event) ? sharedBlockLabel(sharedNames) : sharedNames.join(' + '))
    || tType(event.type);
  const isToday = event.date === todayStr();

  const cancelled = event.status === 'Cancelled';
  const primaryEnsembleName = ensembleDisplayName(ensembleMap[event.ensembleIds[0] ?? '']) || undefined;
  const shortDate = fmtShortDate(event.date);

  // A master class is the one kind of meeting whose roster is "who plays"
  // (#masterclass-performers). Deciding it here keeps PlayingToday — and the
  // two extra listeners it opens — off every other event page.
  const masterClass = event.ensembleIds.some(eid => {
    const ens = ensembleMap[eid];
    return Boolean(ens && isMasterClass(ens));
  });

  return <EventBody event={event} cancelled={cancelled} primaryEnsembleName={primaryEnsembleName}
    shortDate={shortDate} dateLabel={dateLabel} heroTitle={heroTitle} isToday={isToday}
    ensembleMap={ensembleMap} piecesById={piecesById} masterClass={masterClass} />;
}

function EventBody({ event, cancelled, primaryEnsembleName, shortDate, dateLabel, heroTitle, isToday, ensembleMap, piecesById, masterClass }: {
  event: CalendarEvent; cancelled: boolean; primaryEnsembleName?: string; shortDate: string; dateLabel: string;
  heroTitle: string; isToday: boolean; ensembleMap: Record<string, import('../director/types').Ensemble>;
  piecesById: Record<string, import('../director/types').RepertoirePiece>;
  masterClass: boolean;
}) {
  useLang();
  // eslint-disable-next-line react-hooks/rules-of-hooks -- a build-time constant: the same branch every render
  const office = __ORG_PERSONNEL__ ? useContext(OfficeEvent) : '';
  const audienceNames = audienceEnsembleIds(event).map(id => ensembleDisplayName(ensembleMap[id])).filter(Boolean);
  // Dock the action bar flush against the real rendered tab bar — its height
  // varies with safe-area insets, the Aa zoom level, and label wrapping.
  const barRef = useRef<HTMLDivElement>(null);
  const { cheer, show } = useEggCheer();
  const lastCancelTap = useRef(0);
  const onCancelTap = useCallback(() => {
    const now = Date.now();
    if (!__ORG_PERSONNEL__ && now - lastCancelTap.current < 500) show(cancelledNotPersonalLine(getLang()));
    lastCancelTap.current = now;
  }, [show]);
  // The concert card's "Part books" link lands on /event/<id>#part-books
  // (#part-books); SPA navigation does not scroll to a fragment by itself.
  const { hash } = useLocation();
  useEffect(() => {
    if (hash === '#part-books') document.getElementById('part-books')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [hash, event.id]);
  useEffect(() => {
    const tab = document.querySelector('.pub-tabbar') as HTMLElement | null;
    const bar = barRef.current;
    if (!tab || !bar) return;
    const apply = () => bar.style.setProperty('--pub-tabbar-h', `${tab.offsetHeight}px`);
    apply();
    const ro = new ResizeObserver(apply);
    ro.observe(tab);
    return () => ro.disconnect();
  }, [cancelled, event.id]);

  const infoTitle =
    event.type === 'Rehearsal' ? t('event.infoRehearsal')
    : event.type === 'Class' ? t('event.infoClass')
    : event.type === 'Concert' ? t('event.infoConcert')
    : event.type === 'Sectional' ? t('event.infoSectional')
    : t('event.infoEvent');

  return (
    <div className="pub-page pub-page-wide pub-hall">
      {__ORG_PERSONNEL__ && office ? null : <BackLink fallback="/calendar" label={t('event.back')} className="pub-back-link" />}

      <div className="pub-hero">
        <div className="pub-hero-kicker">{infoTitle}</div>
        <h1 className="pub-h1" style={{ marginBottom: 2 }}>{heroTitle}</h1>
        <ShareButton title={String(heroTitle)} {...(__ORG_PERSONNEL__ ? { url: `${ORG.publicUrl.replace(/\/$/, '')}/event/${event.id}` } : {})} className="pub-share-inline" />
        <div className="pub-hero-date">{dateLabel}{isToday ? ` ${t('event.todaySuffix')}` : ''}</div>
        {isSharedBlock(event) && (
          <div className="pub-hero-date">
            {t('event.combined')}: {event.ensembleIds
              .map(id => ensembleDisplayName(ensembleMap[id]))
              .filter(Boolean)
              .join(' + ')}
          </div>
        )}
        {/* Who must come and listen (#required-audience), in the hero because
            on a phone the concert card starts below the day sheet. */}
        {!cancelled && audienceNames.length > 0 && (
          <div className="pub-hero-audience">
            <Armchair size={15} aria-hidden="true" />
            <span><strong>{t('card.audienceRequired')}</strong> {audienceNames.join(', ')} {t('card.audienceBody')}</span>
          </div>
        )}
      </div>

      {/* Hidden delight (#easter-eggs): the concert-day ribbon, only on the day. */}
      {isToday && event.type === 'Concert' && !cancelled && (
        <div className="pub-birthday-line">{concertDayLine(getLang())}</div>
      )}

      {cancelled && (
        <div className="pub-alert-banner" onClick={onCancelTap} style={{ cursor: 'pointer' }}>
          <XCircle size={15} style={{ verticalAlign: '-2px' }} />{' '}
          <strong>{t('event.isCancelled', { type: tType(event.type).toLowerCase() })}</strong>
          {noteAlone(changeNoteFor(event, formatLang())) ? <div className="pub-alert-note">{noteAlone(changeNoteFor(event, formatLang()))}</div> : null}
        </div>
      )}
      {/* A personnel build marks an updated call and shows it as it stands, never its note or what it was (#player-no-history). */}
      {!cancelled && event.changeNote && (__ORG_PERSONNEL__ ? (
        <div className="pub-alert-banner changed"><AlertTriangle size={14} style={{ verticalAlign: '-2px' }} /> <strong>{t('card.updated')}</strong></div>
      ) : (
        <div className="pub-alert-banner changed">
          <AlertTriangle size={14} style={{ verticalAlign: '-2px' }} /> <strong>{t('event.scheduleChange')}</strong>
          <div className="pub-alert-note">{changeNoteFor(event, formatLang())}</div>
        </div>
      ))}

      {/* Desktop: sticky action panel right, content left. Mobile: this grid
          is display:contents, so the day sheet keeps its current position. */}
      <div className="pub-event-grid">
        <div className="pub-event-side">
          {/* A personnel build has one labelled sheet for every call: call time, start and end, dress, venue. */}
          {(__ORG_PERSONNEL__ || event.type === 'Concert') && <ConcertDaySheet event={event} ensembleName={primaryEnsembleName} />}
          {__ORG_PERSONNEL__ ? null : event.type !== 'Concert' && (
            // Personnel builds show it at every width: on a phone it is the
            // only place a rehearsal's address and directions appear.
            <div className={__ORG_PERSONNEL__ ? 'pub-daysheet' : 'pub-daysheet pub-event-desktop-side'}>
              <div className="pub-daysheet-head">{t('event.when')}</div>
              <div className="pub-daysheet-rows">
                <div className="pub-daysheet-row">
                  <span className="pub-daysheet-value">{dateLabel}</span>
                  {event.startTime && (
                    <span className="pub-daysheet-time">
                      {keepTimes(formatTime(event.startTime))}{event.endTime ? ` – ${keepTimes(formatTime(event.endTime))}` : ''}
                    </span>
                  )}
                </div>
                {(event.location || event.venueAddress) && (
                  <div className="pub-daysheet-row">
                    <span className="pub-daysheet-value">
                      {event.location && <span>{event.location}</span>}
                      {event.venueAddress && <span className="pub-daysheet-addr">{event.venueAddress}</span>}
                    </span>
                  </div>
                )}
              </div>
              {!cancelled && (__ORG_PERSONNEL__ ? <CalendarSync className="pub-subscribe-btn" /> : <AddToCalendarButton event={event} ensembleName={primaryEnsembleName} variant="primary" />)}
              {!cancelled && event.venueAddress?.trim() && (
                <a
                  className="pub-daysheet-directions"
                  href={`https://maps.google.com/?q=${encodeURIComponent(event.venueAddress.trim())}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  <MapPin size={14} /> {t('event.getDirections')}
                </a>
              )}
            </div>
          )}
        </div>

        <div className="pub-event-main">
          {/* Personnel builds print the notes once, under Notes & directions. */}
          <PubEventCard event={event} ensembleMap={ensembleMap} piecesById={piecesById} showNotes={!__ORG_PERSONNEL__} detailLink={false} />

          {/* One PDF per player with the whole program (#part-books). */}
          {!cancelled && hasPartBooks(event) && <PartBooks event={event} />}

          {/* Whether this concert counts, and toward which pot (#concert-checkin).
              Absent on every event that predates the feature, which renders nothing. */}
          {event.concertAttendance && (
            <div className={`pub-card pub-attend-card ${event.concertAttendance}`}>
              <strong>
                {event.concertAttendance === 'required'
                  ? t('ci.required')
                  : t('ci.optional')}
              </strong>{' '}
              {event.concertAttendance === 'required'
                ? t('event.attend.required')
                : t('event.attend.optional')}
            </div>
          )}

          {/* The running order for a master class (#masterclass-performers) —
              booked sign-up times first, then anyone the director named. */}
          {masterClass && <PlayingToday event={event} />}

          {/* The door station checks students in: not in a personnel org. */}
          {!__ORG_PERSONNEL__ && <CheckinCallout event={event} />}

          {/* Equipment this concert needs on stage (#equipment): chairs,
              stands, conductor podium/stand, and the percussion battery.
              Public on purpose — the venue and crew work from this page.
              Absent on every event that predates the field. */}
          {!cancelled && (event.type === 'Concert' || event.equipment) && (
            __ORG_PERSONNEL__
              ? <EquipmentSection event={event} piecesById={piecesById} tally={event.equipment?.tally} />
              : <SchoolEquipment event={event} piecesById={piecesById} />
          )}

          {event.notes && (
            <>
              <h2 className="pub-section-title">{t('event.notesDirections')}</h2>
              <div className="pub-card pub-event-notes"><NotesText text={event.notes} /></div>
            </>
          )}

          {/* Not on a personnel build: "Back to calendar" is at the top of this same page. */}
          {__ORG_PERSONNEL__ ? null : <div className="pub-subscribe-section">
            <Link to={`/calendar?ensemble=${event.ensembleIds[0] ?? ''}`} className="pub-quick-btn" style={{ maxWidth: 260, margin: '0 auto' }}>
              <CalendarPlus size={20} /><span>{t('event.seeFullCalendar')}</span>
            </Link>
          </div>}
        </div>
      </div>

      {/* Mobile: contextual action bar stacked ABOVE the tab bar. Not on a
          personnel build: its day sheet, at the top at every width, already
          has the button and the labelled call time, and the bar repeated both
          (the time with no label) over the content. */}
      {__ORG_PERSONNEL__ ? null : !cancelled && (
        <>
          <div className="pub-event-actionbar-spacer no-print" aria-hidden="true" />
          <div className="pub-event-actionbar no-print" ref={barRef}>
            <div className="pub-event-actionbar-info">
              <div className="pub-event-actionbar-date">
                {shortDate}
                {(event.type === 'Concert' && event.callTime ? event.callTime : event.startTime) &&
                  `\u00a0· ${keepTimes(formatTime(event.type === 'Concert' && event.callTime ? event.callTime : event.startTime!))}`}
              </div>
              {/* The room or hall; the page has the whole place. */}
              {event.location && <div className="pub-event-actionbar-venue">{event.location.split(',')[0]}</div>}
            </div>
            <AddToCalendarButton event={event} ensembleName={primaryEnsembleName} variant="primary" />
          </div>
        </>
      )}
      <NoteBurst cheer={cheer} />
    </div>
  );
}

/**
 * A school concert counts its own roster, live, from the public projections
 * (#equipment-auto, src/shared/equipmentRoster.ts). They already publish every
 * field the count reads, so it publishes nothing new.
 */
function SchoolEquipment({ event, piecesById }: { event: CalendarEvent; piecesById: Record<string, RepertoirePiece> }) {
  const { students } = useStudentsPublic();
  const { overrides } = usePublicOverrides();
  const tally = useMemo(() => schoolTally(event, students, overrides), [event, students, overrides]);
  return <EquipmentSection event={event} piecesById={piecesById} tally={tally} />;
}

/**
 * Equipment needed for a concert (#equipment) — totals first, then the
 * percussion battery itemized by instrument, then any program piece whose
 * percussion nobody has listed yet. Counted from the roster and the program
 * unless the director typed a value (`shownEquipment`, the one reader shared
 * with the Edit Event form). Renders nothing when there is nothing to say.
 */
function EquipmentSection({ event, piecesById, tally }: {
  event: CalendarEvent; piecesById: Record<string, RepertoirePiece>; tally?: EquipmentTally;
}) {
  const pieces = (event.pieceIds ?? []).map(id => piecesById[id]).filter(Boolean);
  const equipment = shownEquipment(event.equipment, tally, percussionPlan(pieces));
  const percussion = equipment.percussion;
  const hasTotals = equipment.chairs != null || equipment.stands != null || equipment.podium;
  if (!hasTotals && percussion.length === 0 && equipment.unlisted.length === 0) return null;
  return (
    <>
      <h2 className="pub-section-title">{t('event.equipment')}</h2>
      <div className="pub-card pub-equipment">
        {hasTotals && (
          <div className="pub-daysheet-rows">
            {equipment.chairs != null && (
              <div className="pub-daysheet-row">
                <span className="pub-daysheet-label">{t('event.eqChairs')}</span>
                <span className="pub-daysheet-value">{equipment.chairs}</span>
              </div>
            )}
            {equipment.stands != null && (
              <div className="pub-daysheet-row">
                <span className="pub-daysheet-label">{t('event.eqStands')}</span>
                <span className="pub-daysheet-value">{equipment.stands}</span>
              </div>
            )}
            {equipment.podium && (
              <div className="pub-daysheet-row">
                <span className="pub-daysheet-label">{t('event.eqPodium')}</span>
                <span className="pub-daysheet-value">1</span>
              </div>
            )}
          </div>
        )}
        {percussion.length > 0 && (
          <>
            <div className="pub-equipment-perc-head">{t('event.eqPercussion')}</div>
            <ul className="pub-equipment-perc">
              {percussion.map((line, i) => <li key={i}>{line}</li>)}
            </ul>
          </>
        )}
        {equipment.unlisted.length > 0 && (
          <p className="pub-muted" style={{ margin: "10px 0 0", fontSize: 14 }}>{t('event.eqUnlisted', { pieces: equipment.unlisted.join(', ') })}</p>
        )}
      </div>
    </>
  );
}

/**
 * Concert Hub day sheet (#9) — the four answers every family needs on concert
 * day (call time, dress, venue, pickup) plus the downbeat, in one card.
 */
function ConcertDaySheet({ event, ensembleName }: { event: CalendarEvent; ensembleName?: string }) {
  const hasDetails = __ORG_PERSONNEL__ || Boolean(event.callTime || event.dress || event.venueAddress || event.location || event.pickupTime);
  const hasProgram = __ORG_PERSONNEL__ && event.type !== 'Concert' ? false : (event.pieceIds ?? []).length > 0;
  const cancelled = event.status === 'Cancelled';

  return (
    <div className="pub-daysheet">
      {__ORG_PERSONNEL__ && event.type !== 'Concert' ? <div className="pub-daysheet-head">{t('event.when')}</div>
        : <div className="pub-daysheet-head"><Music size={15} style={{ verticalAlign: '-2px' }} /> {t('event.daySheet')}</div>}
      {!cancelled && (__ORG_PERSONNEL__ ? <CalendarSync className="pub-subscribe-btn" /> : <AddToCalendarButton event={event} ensembleName={ensembleName} variant="primary" />)}
      {!cancelled && event.venueAddress?.trim() && (
        <a
          className="pub-daysheet-directions"
          href={`https://maps.google.com/?q=${encodeURIComponent(event.venueAddress.trim())}`}
          target="_blank"
          rel="noreferrer"
        >
          <MapPin size={14} /> {t('event.getDirections')}
        </a>
      )}
      {hasDetails ? (
        <div className="pub-daysheet-rows">
          {event.callTime && (
            <div className="pub-daysheet-row">
              <span className="pub-daysheet-label">{t('event.callTime')}</span>
              <span className="pub-daysheet-time">{keepTimes(formatTime(event.callTime))}</span>
            </div>
          )}
          {(__ORG_PERSONNEL__ || event.startTime) && (
            <div className="pub-daysheet-row">
              <span className="pub-daysheet-label">{__ORG_PERSONNEL__ ? tType(event.type) : t('event.concertStarts')}</span>
              <span className="pub-daysheet-time">{__ORG_PERSONNEL__ ? keepTimes(formatTimeRange(event.startTime, event.endTime)) || t(event.type === 'Concert' || event.type === 'Rehearsal' ? 'card.timeTba' : 'card.allDay') : keepTimes(formatTime(event.startTime))}</span>
            </div>
          )}
          {event.dress && (
            <div className="pub-daysheet-row">
              <span className="pub-daysheet-label">{t('event.dress')}</span>
              <span className="pub-daysheet-value">{event.dress}</span>
            </div>
          )}
          {(event.venueAddress || event.location) && (
            <div className="pub-daysheet-row">
              <span className="pub-daysheet-label">{t('event.venue')}</span>
              <span className="pub-daysheet-value">
                {event.location && <span>{event.location}</span>}
                {event.venueAddress && <span className="pub-daysheet-addr">{event.venueAddress}</span>}
                {__ORG_PERSONNEL__ ? null : event.venueAddress?.trim() && (
                  <a
                    className="pub-daysheet-maps"
                    href={`https://maps.google.com/?q=${encodeURIComponent(event.venueAddress.trim())}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <MapPin size={13} /> {t('event.openMaps')}
                  </a>
                )}
              </span>
            </div>
          )}
          {event.pickupTime && (
            <div className="pub-daysheet-row">
              <span className="pub-daysheet-label">{t('event.pickup')}</span>
              <span className="pub-daysheet-time">{keepTimes(formatTime(event.pickupTime))}</span>
            </div>
          )}
        </div>
      ) : (
        <div className="pub-daysheet-empty">{t('event.detailsComing')}</div>
      )}
      {hasProgram && (
        <Link to={`/program/${event.id}`} className="pub-daysheet-program">
          <ScrollText size={14} /> {__ORG_PERSONNEL__ ? t('card.viewProgram') : t('event.printableProgram')}
        </Link>
      )}
    </div>
  );
}

