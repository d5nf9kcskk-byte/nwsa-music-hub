import './season.css';
import { useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { Armchair, Clock, MapPin, Printer, Ticket } from 'lucide-react';
import { usePublicEvents } from './hooks/usePublicEvents';
import { useEnsembles } from '../director/hooks/useEnsembles';
import { t, tType, useLang } from '../shared/i18n';
import { fmtDate, fmtMonthYear } from '../shared/dates';
import { PageHeader, SkeletonCards } from './components/PageHeader';
import { todayStr, parseDate, formatTimeRange, ensembleColor, ensembleDisplayName, musicEnsembles } from '../director/utils';
import { PubEnsembleSelect } from './components/PubEnsembleSelect';
import { printViaPopup } from '../shared/printPopup';
import type { CalendarEvent, Ensemble } from '../director/types';
import { ORG } from '../org';

// Build-time literal (vite.config.ts `define`), as in DirectorApp.tsx.
declare const __ORG_PERSONNEL__: boolean;

/** Season at a Glance (#13): every concert of the year on one printable page. */
export function SeasonPage() {
  useLang();
  const { events, loading } = usePublicEvents();
  const { ensembles } = useEnsembles();
  const [filter, setFilter] = useState('');
  const pageRef = useRef<HTMLDivElement>(null);
  function handlePrint() {
    if (pageRef.current) printViaPopup(`${ORG.brandName} — Season`, pageRef.current.outerHTML);
    else window.print();
  }

  const today = todayStr();
  const ensembleMap = useMemo(() => Object.fromEntries(ensembles.map(e => [e.id, e])), [ensembles]);

  const concerts = useMemo(
    () => events.filter(e => e.type === 'Concert').sort(byDateTime),
    [events],
  );

  // Only offer chips for ensembles that actually appear on a concert.
  const concertEnsembles = useMemo(() => {
    const ids = new Set(concerts.flatMap(c => [...c.ensembleIds, ...(c.attendanceEnsembleIds ?? [])]));
    return musicEnsembles([...ensembles].sort((a, b) => a.order - b.order)).filter(e => ids.has(e.id));
  }, [concerts, ensembles]);

  const filtered = filter
    ? concerts.filter(c => c.ensembleIds.includes(filter) || (c.attendanceEnsembleIds ?? []).includes(filter))
    : concerts;

  const upcoming = filtered.filter(c => c.date >= today);
  const past = filtered.filter(c => c.date < today);

  return (
    <div className="pub-page pub-season pub-hall" ref={pageRef}>
      <PageHeader
        title={t('nav.concerts')}
        action={
          <button className="pub-season-print" onClick={handlePrint}>
            <Printer size={14} /> {t('season.print')}
          </button>
        }
      />
      <p className="pub-season-intro">
        {/* Personnel builds name the orchestra on paper (personnelLook.css
            shows .pub-season-org in print only). */}
        {__ORG_PERSONNEL__ ? <>
          <span className="pub-season-org">{ORG.brandName}</span>
          <span className="pub-season-intro-screen">{t('season.intro')}</span>
        </> : <span className="pub-season-intro-screen">{t('season.intro')}</span>}
        {filter && (
          <span className="pub-season-filter-note">
            {' '}{t('season.showingOnly', { name: ensembleDisplayName(concertEnsembles.find(e => e.id === filter)) || '—' })}
          </span>
        )}
      </p>

      {/* Concerts a group must sit in on are a school's rule, and that page
          is not in a personnel org. */}
      {!__ORG_PERSONNEL__ && (
        <Link to="/required-concerts" className="pub-required-link no-print">
          <Armchair size={15} /> {t('season.requiredLink')}
        </Link>
      )}

      {concertEnsembles.length > 1 && (
        <PubEnsembleSelect ensembles={concertEnsembles} value={filter} onChange={setFilter} allLabel={t('nav.allEnsembles')} />
      )}

      {loading ? (
        <SkeletonCards n={4} slim />
      ) : filtered.length === 0 ? (
        <div className="pub-card pub-muted">{t('season.none')}</div>
      ) : (
        <>
          {upcoming.length === 0 && (
            <div className="pub-card pub-muted">{t('season.noUpcoming')}</div>
          )}
          {groupByMonth(upcoming).map(([label, list]) => (
            <section key={label} className="pub-season-month">
              <h2 className="pub-season-month-title">{label}</h2>
              {list.map(e => <SeasonRow key={e.id} e={e} ensembleMap={ensembleMap} />)}
            </section>
          ))}

          {past.length > 0 && (
            <div className="pub-season-past">
              <h2 className="pub-season-past-title">{t('season.earlier')}</h2>
              {groupByMonth(past).map(([label, list]) => (
                <section key={label} className="pub-season-month">
                  <h2 className="pub-season-month-title">{label}</h2>
                  {list.map(e => <SeasonRow key={e.id} e={e} ensembleMap={ensembleMap} past />)}
                </section>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

function byDateTime(a: CalendarEvent, b: CalendarEvent) {
  return a.date.localeCompare(b.date) || (a.startTime ?? '99').localeCompare(b.startTime ?? '99');
}

/** Group a date-sorted list into [monthLabel, events[]] pairs, in order. */
function groupByMonth(list: CalendarEvent[]): [string, CalendarEvent[]][] {
  const out: [string, CalendarEvent[]][] = [];
  for (const e of list) {
    const label = fmtMonthYear(parseDate(e.date));
    const last = out[out.length - 1];
    if (last && last[0] === label) last[1].push(e);
    else out.push([label, [e]]);
  }
  return out;
}

function SeasonRow({ e, ensembleMap, past }: {
  e: CalendarEvent;
  ensembleMap: Record<string, Ensemble>;
  past?: boolean;
}) {
  useLang(); // date + tags follow the EN/ES toggle
  const ens = e.ensembleIds.map(id => ensembleMap[id]).filter(Boolean) as Ensemble[];
  const d = parseDate(e.date);
  // Every row on this page is a concert, and a concert with no time is one
  // whose time isn't settled — same wording as the event card.
  const time = formatTimeRange(e.startTime, e.endTime) || t('card.timeTba');
  const cancelled = e.status === 'Cancelled';

  return (
    <Link
      to={`/event/${e.id}`}
      className={`pub-season-row ${past ? 'past' : ''} ${cancelled ? 'cancelled' : ''}`}
    >
      <span className="pub-season-date">
        <span className="pub-season-dow">{fmtDate(d, { weekday: 'short' })}</span>
        <span className="pub-season-day">{d.getDate()}</span>
        <span className="pub-season-mon">{fmtDate(d, { month: 'short' })}</span>
      </span>
      <span className="pub-season-body">
        <span className="pub-season-title">
          <Ticket size={14} style={{ verticalAlign: '-2px' }} /> {e.title || (ens.length > 0 ? ens.map(x => ensembleDisplayName(x)).join(', ') : tType('Concert'))}
          {cancelled && <span className="pub-season-cancelled-tag">{t('card.cancelled')}</span>}
        </span>
        {/* Who plays it, as plain names with the ensemble's color as a dot
            (a text glyph, so it prints), not a row of filled chips. */}
        {ens.length > 0 && (
          <span className="pub-season-ens">
            {ens.map(en => (
              <span key={en.id}>
                <span className="pub-season-ens-dot" style={{ color: ensembleColor(en) }} aria-hidden>●</span>
                {ensembleDisplayName(en)}
              </span>
            ))}
          </span>
        )}
        {(time || e.location) && (
          <span className="pub-season-meta">
            {time && <span><Clock size={12} /> {time}</span>}
            {e.location && <span><MapPin size={12} /> {e.location}</span>}
          </span>
        )}
        {/* Our slot inside someone else's show. Its own line rather than a
            third chip in the meta row: on a printed season sheet the meta row
            is the where-and-when, and "Opens the show · 20 minutes" is
            neither. Absent on an ordinary concert, which is most of them. */}
        {e.slot && <span className="pub-season-slot">{e.slot}</span>}
      </span>
    </Link>
  );
}
