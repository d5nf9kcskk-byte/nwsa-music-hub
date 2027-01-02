import { useState, type ReactNode } from 'react';
import { MapPin, Music, ExternalLink, ScrollText, ChevronDown, ChevronRight, StickyNote, BookOpen, Armchair } from 'lucide-react';
import { Link, useNavigate } from 'react-router';
import type { CalendarEvent, Ensemble, RepertoirePiece } from '../../director/types';
import { formatTime, ensembleColor, ensembleDisplayName, findPartForInstrument, CONCERT_COLOR, eventPieceMovements } from '../../director/utils';
import { t, tType, useLang } from '../../shared/i18n';
import { fmtShortDate, formatLang } from '../../shared/dates';
import { changeNoteBesideStatus, noteAlone } from '../../shared/changeNoteEs';
import { EnsembleLink, EnsembleLinks } from './EnsembleLink';
import { Linkify } from '../../director/components/Linkify';
import { NotesText } from './NotesText';
import { EventChip } from './EventChip';
import { LocationText } from './LocationText';
import { AddToCalendarButton } from './AddToCalendar';
import { eventPieces, cardPieces, CARD_PIECES_SHOWN } from '../../shared/studentRepertoire';
import { hasPartBooks, myPartBook } from '../../shared/partBooks';
import { audienceEnsembleIds } from '../../shared/requiredAudience';
import { seniorsExcused } from '../../shared/audienceExcusal';
import './pubEventCard.css';
import { linkAttrs } from '../../shared/richTextParse';
import { LinkChips } from './LinkChips';

// A rehearsal never runs all day either (personnel builds; build-time literal).
declare const __ORG_PERSONNEL__: boolean;

interface Props {
  event: CalendarEvent;
  ensembleMap: Record<string, Ensemble>;
  /** Show the date in the meta row (for lists that span multiple days). */
  showDate?: boolean;
  /** Show the rehearsal notes (student-facing reminders). */
  showNotes?: boolean;
  /** Mark this card as a substitute assignment. */
  isSub?: boolean;
  /** Student must ATTEND (audience) but is not performing. */
  attendanceOnly?: boolean;
  /** Restrict the ensembles named in the title (e.g. only the student's). */
  ensembleIds?: string[];
  /** Repertoire lookup so linked pieces can be shown. */
  piecesById?: Record<string, RepertoirePiece>;
  /** When set, surfaces the part link matching this instrument on each piece. */
  studentInstrument?: string;
  /** Show a "Details" link to the event's own page (default true). */
  detailLink?: boolean;
  /** On a student's own schedule: the pieces on this event THEY play
   *  (`studentEventPieces`). Anything else on the program is left off the
   *  card, so an audience-only concert shows no repertoire at all. */
  onlyPieceIds?: ReadonlySet<string>;
  /** Extra line at the bottom of the card (Required Concerts' "did I get
   *  credit" answer for a past concert). */
  footer?: ReactNode;
}

/**
 * Shared, consistently-styled public event card. Ensemble names link to hubs.
 * Time-first (#32): the start time is the biggest thing on the card, with the
 * room as a pill beside it. Type + ensemble identity live in the EventChip
 * (#31). Cancellation grammar (#30): struck title, red tag, dimmed time.
 */
export function PubEventCard({
  event: e, ensembleMap, showDate, showNotes, isSub, attendanceOnly, ensembleIds, piecesById, studentInstrument, detailLink = true, onlyPieceIds, footer,
}: Props) {
  useLang(); // tags/labels re-render on EN/ES switch
  const navigate = useNavigate();
  const ids = ensembleIds ?? e.ensembleIds;
  const ensembleObjs = ids.map(id => ensembleMap[id]).filter(Boolean) as Ensemble[];
  const barColor = e.type === 'Concert' ? CONCERT_COLOR : ensembleColor(ensembleObjs[0]);
  const cancelled = e.status === 'Cancelled';

  // Time-first: the big number is the start time (fall back to a lone end time).
  const startLabel = formatTime(e.startTime) || formatTime(e.endTime);
  const endLabel = e.startTime && e.endTime ? formatTime(e.endTime) : '';

  // The whole card opens the event page; inner links/buttons keep their own action.
  function handleCardTap(ev: React.MouseEvent) {
    if (!detailLink) return;
    if ((ev.target as HTMLElement).closest('a, button')) return;
    navigate(`/event/${e.id}`);
  }

  // Pieces linked to this event from either direction (program order first).
  const pieces: RepertoirePiece[] = piecesById
    ? eventPieces(e, piecesById).filter(p => !onlyPieceIds || onlyPieceIds.has(p.id))
    : [];
  // A long program shows its first few and a See more that grows the card.
  const [piecesOpen, setPiecesOpen] = useState(__ORG_PERSONNEL__ && !detailLink);
  // Read the clock once, not on every render: "Updated" means the last 5 days.
  const [mountedAt] = useState(() => Date.now());
  const shownPieces = cardPieces(pieces, piecesOpen);

  // Personnel builds add no single event: a copy never hears of a change, so
  // the whole calendar syncs instead (#member-calendar).
  const showAddToCal = __ORG_PERSONNEL__ ? false : !cancelled && Boolean(e.date);

  // Part books (#part-books): a player's whole program as one PDF. On a
  // student's own schedule this card already lists only what they PLAY
  // (`onlyPieceIds`), so an audience-only concert reaches here with no pieces
  // and offers no book; a performer gets their own book when one matches,
  // and everyone else a link to the full list on the event page.
  const books = !cancelled && !attendanceOnly && hasPartBooks(e);
  const myBook = books && studentInstrument ? myPartBook(e, studentInstrument) : undefined;

  // Groups that must come and LISTEN (#required-audience). On the card itself,
  // not only the event page: the card is what Home, the Calendar and an
  // ensemble page show, and it used to name only the groups that play, so a
  // Symphony member had no reason to think "Opera Scenes" was theirs.
  const audience = cancelled
    ? []
    : audienceEnsembleIds(e).map(id => ensembleMap[id]).filter(Boolean) as Ensemble[];

  return (
    <div
      className={`pub-event pub-ev2 ${cancelled ? 'cancelled' : ''} ${detailLink ? 'tappable' : ''} ${isSub ? 'pub-temp' : ''}`}
      onClick={handleCardTap}
    >
      <span className="pub-event-bar" style={{ background: barColor }} />
      <div className="pub-event-body">
        {/* Identity row: ensemble+type chip plus status tags */}
        <div className="pub-ev2-chiprow">
          <EventChip ensemble={ensembleObjs[0]} type={e.type} />
          {isSub && <span className="pub-sub-tag">{t('card.sub')}</span>}
          {attendanceOnly && <span className="pub-attend-tag">{t('card.attendanceRequired')}</span>}
          {cancelled && <span className="pub-cancelled-tag">{t('card.cancelled')}</span>}
          {!cancelled && e.changeNote && <span className="pub-changed-tag">{t(__ORG_PERSONNEL__ ? 'card.updated' : 'card.changed')}</span>}
          {!cancelled && !e.changeNote && e.updatedAt && mountedAt - e.updatedAt < 5 * 86400_000 && (
            <span className="pub-changed-tag" title={__ORG_PERSONNEL__ ? undefined : e.changeLog ?? 'Recently updated'}>{t('card.updated')}</span>
          )}
        </div>

        {/* Time-first row: big start time, small end time, room pill */}
        <div className="pub-ev2-timerow">
          {startLabel
            ? <span className="pub-ev2-start">{startLabel}</span>
            : <span className="pub-ev2-start allday">
                {/* No time on a CONCERT means the time isn't set yet — a
                    concert never runs all day. Festival days, holidays and
                    other genuinely untimed items keep "All day". */}
                {__ORG_PERSONNEL__
                  ? t(e.type === 'Concert' || e.type === 'Rehearsal' ? 'card.timeTba' : 'card.allDay')
                  : t(e.type === 'Concert' ? 'card.timeTba' : 'card.allDay')}
              </span>}
          {endLabel && <span className="pub-ev2-end">– {endLabel}</span>}
          {/* A personnel rehearsal has a call time and a dress too (#rehearsal-call). */}
          {(__ORG_PERSONNEL__ || e.type === 'Concert') && e.callTime && (
            <span className="pub-ev2-call">{t('card.call')} {formatTime(e.callTime)}</span>
          )}
          {e.location && <span className="pub-ev2-room"><MapPin size={12} /> <LocationText room={e.location} /></span>}
        </div>

        <div className="pub-event-title pub-ev2-title">
          {e.title
            ? <span>{e.title}</span>
            : ensembleObjs.length > 0
              ? <EnsembleLinks ensembles={ensembleObjs} />
              : <span>{tType(e.type)}</span>}
        </div>

        {/* Our slot inside someone else's show — directly under the title,
            because it qualifies what "this concert" even means. Same string
            the Concert Season sheet prints; it lives on the event, not in
            two places that can drift. */}
        {__ORG_PERSONNEL__
          ? (e.slot || (detailLink && e.dress && e.type !== 'Concert')) && <div className="pub-event-slot">{[e.slot, detailLink && e.type !== 'Concert' && e.dress && `${t('event.dress')}: ${e.dress}`].filter(Boolean).join(' · ')}</div>
          : e.slot && <div className="pub-event-slot">{e.slot}</div>}

        {/* A personnel build shows a call's note only when it is cancelled: never what an updated call used to be (#player-no-history). */}
        {__ORG_PERSONNEL__ && !cancelled ? null : changeNoteBesideStatus(e, formatLang()) && <div className="pub-event-change">⚠ {__ORG_PERSONNEL__ ? noteAlone(e.changeNote) : changeNoteBesideStatus(e, formatLang())}</div>}

        {/* One orchestra: its name on every titled call says nothing. */}
        {__ORG_PERSONNEL__ && Object.keys(ensembleMap).length < 2 ? null : e.title && ensembleObjs.length > 0 && (
          <div className="pub-tag-row pub-tag-row-sm">
            {ensembleObjs.map(en => (
              <span key={en.id} className="pub-ens-tag" style={{ background: ensembleColor(en) }}>
                <EnsembleLink ensemble={en} className="pub-ens-tag-link" />
              </span>
            ))}
          </div>
        )}

        {audience.length > 0 && (
          <div className="pub-event-audience">
            <Armchair size={15} aria-hidden="true" />
            <span>
              <strong>{t('card.audienceRequired')}</strong>{' '}
              {audience.map((en, i) => (
                <span key={en.id}>
                  {i > 0 && ', '}
                  <EnsembleLink ensemble={en} className="pub-event-audience-link" />
                </span>
              ))}{' '}
              {t('card.audienceBody')}
              {seniorsExcused(e) && <> {t('event.attendanceSeniorsExcused')}</>}
            </span>
          </div>
        )}

        {showDate && (
          <div className="pub-event-meta">
            <span>{fmtShortDate(e.date)}</span>
          </div>
        )}

        {e.repertoire && <div className="pub-event-rep"><Linkify text={e.repertoire} /></div>}

        {/* What a CLASS meeting covers — its answer to repertoire (#classes).
            The Event form has asked for it since classes existed and it
            rendered in exactly one place: the .ics DESCRIPTION. So a class's
            schedule read as bare dates on the site while a calendar
            subscription carried the unit. */}
        {e.unitInfo && <div className="pub-event-rep">{t('event.unit')} <Linkify text={e.unitInfo} /></div>}

        {showNotes && e.notes && (
          <div className="pub-event-notes-inline">
            <StickyNote size={12} />
            {/* Rich text, not the plain linkifier: paragraphs, bullets and
                headings survive, and a pasted address can no longer be
                squeezed into a one-character column by the flex row. */}
            <div className="pub-event-notes-body"><NotesText text={e.notes} /></div>
          </div>
        )}

        {pieces.length > 0 && (
          <div className="pub-event-pieces" {...(__ORG_PERSONNEL__ && !detailLink ? { 'data-head': t('nav.repertoire') } : {})}>
            {shownPieces.map(p => {
              const myPart = findPartForInstrument(p, studentInstrument);
              const mvts = eventPieceMovements(e, p).map(m => m.title).filter(Boolean);
              return (
                <div key={p.id} className="pub-event-piece">
                  <div className="pub-event-piece-head">
                    <Link to={`/piece/${p.id}`} className="pub-event-piece-link">
                      {/* Title and composer in ONE text run: as two flex
                          items a long title and its composer wrapped into
                          two side-by-side columns. */}
                      <Music size={11} /> <span>{p.title}{p.composer ? <span className="pub-event-piece-by">{__ORG_PERSONNEL__ ? '\u00a0· ' : ' · '}{p.composer}</span> : ''}</span>
                    </Link>
                    {myPart && (
                      <a className="pub-event-mypart" {...linkAttrs(myPart.url)}>
                        {t('card.myPart')} <ExternalLink size={10} />
                      </a>
                    )}
                  </div>
                  {mvts.length > 0 && (
                    <ul className="pub-event-piece-mvts">
                      {mvts.map((title, i) => (
                        <li key={i}>{title}</li>
                      ))}
                    </ul>
                  )}
                </div>
              );
            })}
            {(!__ORG_PERSONNEL__ || detailLink) && pieces.length > CARD_PIECES_SHOWN + 1 && (
              <button
                type="button"
                className="pub-see-more"
                aria-expanded={piecesOpen}
                onClick={() => setPiecesOpen(o => !o)}
              >
                {piecesOpen ? t('card.seeLess') : t('card.seeMore', { n: pieces.length - CARD_PIECES_SHOWN })}
                <ChevronDown size={14} className={piecesOpen ? 'open' : undefined} aria-hidden="true" />
              </button>
            )}
            {myBook ? (
              <a className="pub-event-program-link" {...linkAttrs(myBook.url)}>
                <BookOpen size={12} /> {t('card.myBook')} <ExternalLink size={10} />
              </a>
            ) : books && (
              <Link to={`/event/${e.id}#part-books`} className="pub-event-program-link">
                <BookOpen size={12} /> {t('card.partBooks')}
              </Link>
            )}
            {e.type === 'Concert' && (
              <Link to={`/program/${e.id}`} className="pub-event-program-link">
                <ScrollText size={12} /> {t('card.viewProgram')}
              </Link>
            )}
          </div>
        )}

        {/* Related links (#linking): the same chips an announcement renders,
            at the bottom of the card. In-app targets stay in the shell;
            external ones open in a new tab. */}
        <LinkChips links={e.links} />

        {(showAddToCal || detailLink) && (
          <div className="pub-ev2-foot">
            {showAddToCal && <AddToCalendarButton event={e} ensembleName={ensembleDisplayName(ensembleObjs[0]) || undefined} />}
            {detailLink && (
              <Link to={`/event/${e.id}`} className="pub-event-detail-link">
                {t('card.details')} <ChevronRight size={13} />
              </Link>
            )}
          </div>
        )}
        {footer}
      </div>
    </div>
  );
}
