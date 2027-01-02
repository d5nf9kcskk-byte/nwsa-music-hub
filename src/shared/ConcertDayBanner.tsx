import { Link } from 'react-router';
import { Music } from 'lucide-react';
import { useEvents } from '../director/hooks/useEvents';
import { useEnsembles } from '../director/hooks/useEnsembles';
import { useRepertoire } from '../director/hooks/useRepertoire';
import { formatTime, keepTimes, todayStr, ensembleDisplayName } from '../director/utils';
import { concertsToday, concertOver, repertoireLine, showCheckinLink } from './concertToday';
import { tIn, useLang } from './i18n';
import { orgClock } from './memberView';
import { ORG } from '../org';

// Build-time literal (vite.config.ts `define`), as in DirectorApp.tsx.
declare const __ORG_PERSONNEL__: boolean;

interface ConcertDayBannerProps {
  /** Public site links straight to /checkin; the director shell has no
   *  router for that tab, so it gets a callback instead (go('concertCheckin')). */
  checkinNav: { to: string } | { onClick: () => void };
  /** Follow the public site's EN|ES toggle. The director shell leaves this
   *  off: it has no toggle and stays English (#alerts-es). Only the app's
   *  own words translate; titles, names, places and pieces never do. */
  localized?: boolean;
}

/**
 * Concert-day reminder (#concert-day-alert), top of every page on both
 * shells. Reads only fields the director already sets on the event —
 * concertAttendance and checkin.enabled — never a new guess at "is this
 * required / open" (see concertCheckin.ts and its door doc).
 */
export function ConcertDayBanner({ checkinNav, localized = false }: ConcertDayBannerProps) {
  const deviceLang = useLang();
  const lang = localized ? deviceLang : 'en';
  const say = (key: string, params?: Record<string, string>) => tIn(lang, key, params);
  const { events } = useEvents({ types: ['Concert'] });
  const { ensembles } = useEnsembles();
  const { pieces } = useRepertoire();
  const today = todayStr();
  // Personnel builds take a concert down once it is over (an afternoon
  // concert's banner used to stay up until midnight), on the org's own clock.
  // Not the school: its banner carries the check-in door, and check-out scans
  // come after a concert ends.
  const concerts = __ORG_PERSONNEL__
    ? (({ today: day, now }) => concertsToday(events, day).filter(e => !concertOver(e, now)))(orgClock(ORG.timezone))
    : concertsToday(events, today);

  if (concerts.length === 0) return null;

  const pieceById = (id: string) => pieces.find(p => p.id === id);

  return (
    <div className="concert-day-banner">
      {concerts.map(event => {
        const names = event.ensembleIds
          .map(id => ensembleDisplayName(ensembles.find(e => e.id === id)))
          .filter(Boolean);
        const label = event.title || names.join(' + ') || tIn(lang, 'type.Concert');
        const time = event.callTime || event.startTime;
        const repertoire = repertoireLine(event, pieceById);

        return (
          <details key={event.id} className="concert-day-banner-item">
            <summary>
              {__ORG_PERSONNEL__ ? <><Music size={15} aria-hidden="true" style={{ verticalAlign: '-2px' }} /> </> : '🎵 '}{say('cday.tonight', { label })}
              {time ? (__ORG_PERSONNEL__ ? `, ${event.callTime ? 'call' : 'starts'} ${keepTimes(formatTime(time))}` : `, ${keepTimes(formatTime(time))}`) : ''}
              {event.location ? `\u00a0· ${event.location}` : ''}
            </summary>
            <div className="concert-day-banner-detail">
              {names.length > 0 && <div>{say('cday.performing', { names: names.join(', ') })}</div>}
              {time && <div>{say(__ORG_PERSONNEL__ ? (event.callTime ? 'cday.callTime' : 'cday.startTime') : 'cday.time', { time: formatTime(time) })}</div>}
              {event.location && <div>{say('cday.location', { location: event.location })}</div>}
              {repertoire && <div>{say('cday.repertoire', { list: repertoire })}</div>}
              {event.concertAttendance === 'required' && <div>{say('cday.required')}</div>}
              {event.concertAttendance === 'optional' && <div>{say('cday.optional')}</div>}
              {/* The door station checks STUDENTS in, so a personnel org has
                  no such page on either side to send anyone to. */}
              {!__ORG_PERSONNEL__ && showCheckinLink(event) && (
                'to' in checkinNav ? (
                  <Link to={checkinNav.to} className="concert-day-banner-checkin">{say('cday.checkIn')}</Link>
                ) : (
                  <button type="button" onClick={checkinNav.onClick} className="concert-day-banner-checkin">
                    {say('cday.checkIn')}
                  </button>
                )
              )}
            </div>
          </details>
        );
      })}
    </div>
  );
}
