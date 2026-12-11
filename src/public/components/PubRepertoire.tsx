import { useState } from 'react';
import { Music, ExternalLink, ChevronDown } from 'lucide-react';
import { Link } from 'react-router';
import { findPartForInstrument } from '../../director/utils';
import { t, tn, tType, useLang } from '../../shared/i18n';
import { fmtMonthDay } from '../../shared/dates';
import { cardPieces, CARD_PIECES_SHOWN } from '../../shared/studentRepertoire';
import type { RepertoirePiece, CalendarEvent } from '../../director/types';
import { Linkify } from '../../director/components/Linkify';
import { safeHref } from '../../shared/richTextParse';

interface Props {
  pieces: RepertoirePiece[];
  eventsById: Record<string, CalendarEvent>;
  studentInstrument?: string;
}

/**
 * Public repertoire list for an ensemble (the ensemble page and /repertoire).
 * One piece per row, top to bottom. Everything about a piece is plain text
 * and plain links: these rows used to carry rounded chips for the catalog
 * number, minutes and movement count, a rounded tag per concert, a Parts
 * button and a Details button that went where the title already goes, and
 * together they read as a jumble of buttons. A long list shows the first few
 * and a See more, the same fold as the event cards (`cardPieces`).
 */
export function PubRepertoire({ pieces, eventsById, studentInstrument }: Props) {
  useLang();
  const [open, setOpen] = useState(false);
  if (pieces.length === 0) return null;
  return (
    <div className="pub-card pub-rep-list">
      {cardPieces(pieces, open).map(p => {
        const linkedEvents = (p.eventIds ?? []).map(id => eventsById[id]).filter(Boolean) as CalendarEvent[];
        const myPart = findPartForInstrument(p, studentInstrument);
        const partsUrl = p.partsSharedUrl || p.partsUrl;
        const facts = [
          p.catalogNumber,
          p.duration ? t('rep.minutes', { count: p.duration }) : '',
          p.movements?.length ? tn('rep.movements', p.movements.length) : '',
        ].filter(Boolean);

        return (
          <div key={p.id} className="pub-rep-row">
            <Music size={16} className="pub-rep-icon" />
            <div className="pub-rep-body">
              <Link to={`/piece/${p.id}`} className="pub-rep-title">{p.title}</Link>
              {(p.composer || p.arranger) && (
                <div className="pub-rep-by">
                  {p.composer}
                  {p.composerDates && <span className="pub-rep-dates"> ({p.composerDates})</span>}
                  {p.arranger ? ` · arr. ${p.arranger}` : ''}
                </div>
              )}
              {facts.length > 0 && <div className="pub-rep-facts">{facts.join(' · ')}</div>}
              {p.notes && <div className="pub-rep-notes"><Linkify text={p.notes} /></div>}
              {linkedEvents.length > 0 && (
                <div className="pub-rep-events">
                  {linkedEvents.map((ev, i) => (
                    <span key={ev.id}>
                      {i > 0 && ' · '}
                      <Link to={`/event/${ev.id}`} className="pub-rep-event-link">
                        {ev.title || tType(ev.type)}, {fmtMonthDay(ev.date)}
                      </Link>
                    </span>
                  ))}
                </div>
              )}
              {(myPart || partsUrl) && (
                <div className="pub-rep-links">
                  {myPart && (
                    <a className="pub-rep-link" href={safeHref(myPart.url)} target="_blank" rel="noreferrer">
                      {t('rep.yourPart', { instrument: myPart.instrument })} <ExternalLink size={11} />
                    </a>
                  )}
                  {partsUrl && (
                    <a className="pub-rep-link" href={safeHref(partsUrl)} target="_blank" rel="noreferrer">
                      {t('rep.parts')} <ExternalLink size={11} />
                    </a>
                  )}
                </div>
              )}
            </div>
          </div>
        );
      })}
      {pieces.length > CARD_PIECES_SHOWN + 1 && (
        <button type="button" className="pub-see-more" aria-expanded={open} onClick={() => setOpen(o => !o)}>
          {open ? t('card.seeLess') : t('card.seeMore', { n: pieces.length - CARD_PIECES_SHOWN })}
          <ChevronDown size={14} className={open ? 'open' : undefined} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
