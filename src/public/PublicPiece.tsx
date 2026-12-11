import { useMemo, useState } from 'react';
import { NotesText } from './components/NotesText';
import { soloistLine } from '../shared/soloistLine';
import { useParams, Link } from 'react-router';
import { ExternalLink, Clock, FileText, Video, Headphones, BookOpen, Armchair, Copy, ChevronDown } from 'lucide-react';
import { BackLink } from './components/BackLink';
import { useRepertoire } from '../director/hooks/useRepertoire';
import { useEnsembles } from '../director/hooks/useEnsembles';
import { usePublicEvents } from './hooks/usePublicEvents';
import { useSeatingCharts } from '../director/hooks/useSeatingCharts';
import { useStudentsPublic } from './hooks/usePublicRoster';
import { ensembleColor, ensembleDisplayName, findPartForInstrument, pieceEnsembleIds, formatTime, todayStr } from '../director/utils';
import { primaryStudent } from '../shared/identity';
import { GradientHero } from './components/GradientHero';
import { SeatingChartCard } from './components/SeatingChartCard';
import { PUBLIC_STUDENT_INFO } from './publicStudentInfo';
import { t, tType, useLang } from '../shared/i18n';
import { fmtShortDate } from '../shared/dates';
import { cardPieces, CARD_PIECES_SHOWN } from '../shared/studentRepertoire';
import { concertChartFor, pieceChartsFor } from '../shared/concertRosters';

export function PublicPiece() {
  useLang();
  const { id = '' } = useParams();
  const { pieces, loading: piecesLoading } = useRepertoire();
  const { ensembles } = useEnsembles();
  const { events } = usePublicEvents();

  const piece = pieces.find(p => p.id === id);
  const { charts: seatingCharts } = useSeatingCharts(piece ? (pieceEnsembleIds(piece)[0] ?? '') : '');
  const { students: allStudents } = useStudentsPublic();
  const myPart = piece ? findPartForInstrument(piece, primaryStudent()?.instrument) : undefined;
  const ensemble = useMemo(() => piece ? ensembles.find(e => pieceEnsembleIds(piece).includes(e.id)) : undefined, [ensembles, piece]);
  // Linked from either side, like the staff piece form's "Programmed for": a
  // concert's program picker writes the event's pieceIds, not the piece's
  // eventIds. Only a Concert or Event counts from that side, since a
  // rehearsal's pieceIds is what gets rehearsed, not a program.
  const linkedEvents = useMemo(
    () => piece
      ? events
        .filter(e => (piece.eventIds ?? []).includes(e.id)
          || ((e.type === 'Concert' || e.type === 'Event') && (e.pieceIds ?? []).includes(piece.id)))
        // Upcoming first, soonest at the top, then past ones newest first, so
        // the next concert is never folded away under "See more".
        .sort((a, b) => {
          const today = todayStr();
          const aPast = a.date < today, bPast = b.date < today;
          if (aPast !== bPast) return aPast ? 1 : -1;
          const soonest = a.date.localeCompare(b.date) || (a.startTime ?? '').localeCompare(b.startTime ?? '');
          return aPast ? -soonest : soonest;
        })
      : [],
    [piece, events],
  );
  const [concertsOpen, setConcertsOpen] = useState(false);

  if (!piece) {
    return (
      <div className="pub-page">
        <BackLink fallback="/ensembles" label="Back" />
        <div className="pub-card pub-muted">{piecesLoading ? 'Loading…' : 'Piece not found.'}</div>
      </div>
    );
  }

  const totalDuration = piece.movements?.reduce((s, m) => s + (m.duration ?? 0), 0) ?? 0;

  // Applied seating: a chart tied to this piece if one exists, else the
  // ensemble's current (newest) published chart.
  const studentName = (sid: string) => allStudents.find(s => s.id === sid)?.name ?? '—';
  const pieceCharts = pieceChartsFor(piece.id, seatingCharts);
  const appliedChart = pieceCharts[0]
    ?? concertChartFor(undefined, pieceEnsembleIds(piece)[0] ?? '', seatingCharts)
    ?? null;

  return (
    <div className="pub-page">
      <BackLink fallback="/repertoire" label="Back" />

      {/* Breadcrumb (#7): the ensemble. The concerts used to ride here as a
          row of pills too; they are the dated list under the hero now. */}
      {ensemble && (
        <div className="pub-crumbs">
          <Link to={`/ensemble/${ensemble.id}`} className="pub-crumb" style={{ borderColor: ensembleColor(ensemble) }}>
            {ensembleDisplayName(ensemble)}
          </Link>
        </div>
      )}

      {/* Album hero — the one full-Spotify surface: the content here really
          is music. Gradient derives from the owning ensemble's color; ink is
          computed; prints as an outlined box. */}
      <GradientHero
        color={ensemble ? ensembleColor(ensemble) : '#0d7e8e'}
        seed={pieceEnsembleIds(piece)[0] || piece.id}
        eyebrow={t('nav.repertoire')}
        title={piece.title}
        compact
      >
        {piece.fullTitle && piece.fullTitle !== piece.title && (
          <div className="pub-ghero-meta" style={{ fontStyle: 'italic' }}>{piece.fullTitle}</div>
        )}
        <div className="pub-ghero-meta">
          {piece.composer}
          {piece.composerDates && ` (${piece.composerDates})`}
          {piece.arranger && ` · arr. ${piece.arranger}`}
        </div>
        {soloistLine(piece) && (
          <div className="pub-ghero-meta">{soloistLine(piece)}</div>
        )}
      </GradientHero>
      <div className="pub-piece-meta-row" style={{ marginTop: -8, marginBottom: 14 }}>
        {piece.catalogNumber && <span className="pub-piece-chip">{piece.catalogNumber}</span>}
        {piece.year && <span className="pub-piece-chip">{piece.year}</span>}
        {(piece.duration || totalDuration > 0) && (
          <span className="pub-piece-chip">
            <Clock size={11} style={{ verticalAlign: '-1px' }} /> {piece.duration ?? totalDuration} min
          </span>
        )}
      </div>

      {/* The concerts this piece is on, one per line in date order, folding
          after four like the concert cards' piece lists. */}
      {linkedEvents.length > 0 && (
        <div className="pub-card pub-piece-section">
          <div className="pub-piece-section-title">Programmed for</div>
          <ul className="pub-piece-events">
            {cardPieces(linkedEvents, concertsOpen).map(e => (
              <li key={e.id} className="pub-piece-event">
                <Link to={`/event/${e.id}`} className="pub-piece-event-link">{e.title || tType(e.type)}</Link>
                <span className="pub-piece-event-when">
                  {' · '}{fmtShortDate(e.date)}{e.startTime ? `, ${formatTime(e.startTime)}` : ''}
                </span>
              </li>
            ))}
          </ul>
          {linkedEvents.length > CARD_PIECES_SHOWN + 1 && (
            <button type="button" className="pub-see-more" aria-expanded={concertsOpen} onClick={() => setConcertsOpen(o => !o)}>
              {concertsOpen ? t('card.seeLess') : t('card.seeMore', { n: linkedEvents.length - CARD_PIECES_SHOWN })}
              <ChevronDown size={14} className={concertsOpen ? 'open' : undefined} aria-hidden />
            </button>
          )}
        </div>
      )}

      {/* Parts */}
      {(piece.partsSharedUrl || piece.partsUrl || (piece.partsLinks && piece.partsLinks.length > 0)) && (
        <div className="pub-card pub-piece-section">
          <div className="pub-piece-section-title">Parts</div>
          {myPart && (
            <a className="pub-piece-link" href={myPart.url} target="_blank" rel="noreferrer" style={{ fontWeight: 800 }}>
              ⭐ My part ({myPart.instrument}) <ExternalLink size={12} />
            </a>
          )}
          {piece.partsLinks && piece.partsLinks.length > 0 && (
            <div className="pub-piece-parts-list">
              {piece.partsLinks.map((l, i) => (
                <a key={i} className="pub-piece-part-link" href={l.url} target="_blank" rel="noreferrer">
                  {l.instrument} <ExternalLink size={11} />
                </a>
              ))}
            </div>
          )}
          {piece.partsSharedUrl && (
            <a className="pub-piece-link" href={piece.partsSharedUrl} target="_blank" rel="noreferrer">
              All parts (shared folder) <ExternalLink size={12} />
            </a>
          )}
          {!piece.partsSharedUrl && piece.partsUrl && (
            <a className="pub-piece-link" href={piece.partsUrl} target="_blank" rel="noreferrer">
              Download parts <ExternalLink size={12} />
            </a>
          )}
        </div>
      )}

      {/* A clean copy of a part (#copy-requests) — shown whether or not parts
          are posted, since a bad page turn is a problem with the paper copy.
          A request names a student, so there is no link where the public
          student roster is off (a personnel org has no /copies page). */}
      {PUBLIC_STUDENT_INFO && (
        <Link className="pub-piece-link" to={`/copies?piece=${encodeURIComponent(piece.id)}`} style={{ marginBottom: 14, display: 'inline-flex', gap: 6, alignItems: 'center' }}>
          <Copy size={13} /> Request a copy of my part
        </Link>
      )}

      {/* Media links */}
      {(piece.imslpUrl || piece.videoUrl || piece.audioUrl) && (
        <div className="pub-card pub-piece-section">
          <div className="pub-piece-section-title">Score &amp; recordings</div>
          <div className="pub-piece-media-row">
            {piece.imslpUrl && (
              <a className="pub-piece-media-btn" href={piece.imslpUrl} target="_blank" rel="noreferrer">
                <FileText size={14} /> Find on IMSLP
              </a>
            )}
            {piece.videoUrl && (
              <a className="pub-piece-media-btn" href={piece.videoUrl} target="_blank" rel="noreferrer">
                <Video size={14} /> Find recording
              </a>
            )}
            {piece.audioUrl && (
              <a className="pub-piece-media-btn" href={piece.audioUrl} target="_blank" rel="noreferrer">
                <Headphones size={14} /> Audio
              </a>
            )}
          </div>
        </div>
      )}

      {/* Movements as the tracklist — only when movements exist (most band
          charts are single-movement; an empty tracklist reads as broken). */}
      {piece.movements && piece.movements.length > 0 && (
        <div className="pub-card pub-piece-section">
          <div className="pub-piece-section-title">Movements</div>
          <ol className="pub-piece-movements">
            {piece.movements.map((m, i) => (
              <li key={i} className="pub-piece-movement">
                <span className="pub-piece-mvt-title">{m.title}</span>
                {m.duration ? <span className="pub-piece-mvt-dur">{m.duration} min</span> : null}
              </li>
            ))}
          </ol>
        </div>
      )}

      {/* Instrumentation (Daniels format) + percussion detail */}
      {(piece.instrumentation || piece.percussion) && (
        <div className="pub-card pub-piece-section">
          <div className="pub-piece-section-title">Instrumentation</div>
          {piece.instrumentation && <div className="pub-piece-body" style={{ fontFamily: 'ui-monospace, Menlo, monospace' }}>{piece.instrumentation}</div>}
          {piece.percussion && (
            <div className="pub-piece-body" style={{ marginTop: 6 }}>
              <strong>Percussion:</strong> {piece.percussion}
            </div>
          )}
        </div>
      )}

      {/* Program notes */}
      {(piece.programNotes || piece.programNotesUrl) && (
        <div className="pub-card pub-piece-section">
          <div className="pub-piece-section-title">
            <BookOpen size={14} style={{ verticalAlign: '-2px', marginRight: 5 }} />Program notes
          </div>
          {piece.programNotes && <div className="pub-piece-body"><NotesText text={piece.programNotes} /></div>}
          {piece.programNotesUrl && (
            <a className="pub-piece-link" href={piece.programNotesUrl} target="_blank" rel="noreferrer">
              Read full notes <ExternalLink size={12} />
            </a>
          )}
        </div>
      )}

      {/* Applied seating chart — piece-specific when one exists, otherwise the
          ensemble's current chart, shown the way students read it. */}
      {PUBLIC_STUDENT_INFO && appliedChart && (
        <>
          <h2 className="pub-section-title"><Armchair size={15} style={{ verticalAlign: '-2px' }} /> Seating</h2>
          <SeatingChartCard
            chart={appliedChart}
            studentName={studentName}
            subtitle={pieceCharts.length > 0 ? 'For this piece' : `Current seating${ensemble ? ` — ${ensembleDisplayName(ensemble)}` : ''}`}
          />
        </>
      )}

    </div>
  );
}
