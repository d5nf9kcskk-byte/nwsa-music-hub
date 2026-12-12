import { useMemo, useState, useCallback } from 'react';
import { Megaphone } from 'lucide-react';
import { useEnsembles } from '../director/hooks/useEnsembles';
import { useAnnouncements, visibleAnnouncements, useMinuteTick } from '../director/hooks/useAnnouncements';
import { todayStr, musicEnsembles } from '../director/utils';
import { PubEnsembleSelect } from './components/PubEnsembleSelect';
import { PubAnnouncements } from './components/PubAnnouncements';
import { useLang, t } from '../shared/i18n';
import { dailyPun, DYNAMICS } from '../shared/whimsy';
import { useTapN } from '../shared/useEggCheer';

declare const __ORG_PERSONNEL__: boolean;

/** Every current announcement, school-wide and per-ensemble, in one place. */
export function PublicAnnouncementsPage() {
  const lang = useLang(); // re-render (and rotate the empty-state pun) on EN/ES switch
  const { ensembles } = useEnsembles();
  const { announcements, loading } = useAnnouncements();
  const today = todayStr();
  // '' = everyone, 'school' = school-wide only, or an ensemble id.
  const [filter, setFilter] = useState('');
  const [dyn, setDyn] = useState<number | null>(null);
  const bumpDyn = useCallback(() => setDyn(d => (d === null ? 0 : (d + 1) % DYNAMICS.length)), []);
  const onMegaTap = useTapN(3, 1500, bumpDyn);

  const ensembleMap = useMemo(() => Object.fromEntries(ensembles.map(e => [e.id, e])), [ensembles]);
  const now = useMinuteTick(); // scheduled posts appear the minute they go live
  const all = useMemo(() => visibleAnnouncements(announcements, today, 'all', now), [announcements, today, now]);
  const items = useMemo(() => {
    if (filter === 'school') return all.filter(a => a.ensembleId === null);
    if (filter) return all.filter(a => a.ensembleId === filter);
    return all;
  }, [all, filter]);

  const orderedEns = useMemo(() => musicEnsembles([...ensembles].sort((a, b) => a.order - b.order)), [ensembles]);

  return (
    <div className="pub-page">
      {/* The title's tap joke (#easter-eggs) is the school's only. */}
      <h1 className="pub-h1" onClick={__ORG_PERSONNEL__ ? undefined : onMegaTap} style={__ORG_PERSONNEL__ ? undefined : { cursor: 'pointer' }}>
        <Megaphone size={20} style={{ verticalAlign: '-3px', marginRight: 6 }} />
        Announcements
        {dyn !== null && <span className="pub-announce-dyn" aria-hidden="true"> · {DYNAMICS[dyn]}</span>}
      </h1>
      {/* The first choice shows every post, so a personnel build says that
          rather than "All ensembles" to an orchestra with one. */}
      {__ORG_PERSONNEL__
        ? <PubEnsembleSelect ensembles={orderedEns} value={filter} onChange={setFilter} allLabel="All posts" extraOptions={[{ value: 'school', label: t('search.schoolWide') }]} />
        : <PubEnsembleSelect ensembles={orderedEns} value={filter} onChange={setFilter} extraOptions={[{ value: 'school', label: 'School-wide' }]} />}
      {loading ? (
        <div className="pub-muted">Loading…</div>
      ) : items.length === 0 ? (
        <div className="pub-card pub-muted">
          {lang === 'es'
            ? `No hay anuncios${filter ? ' con este filtro' : ' por ahora'}. ${dailyPun('announce').es}`
            : `No announcements${filter ? ' for this filter' : ' right now'}. ${dailyPun('announce').en}`}
        </div>
      ) : (
        <PubAnnouncements items={items} ensembleMap={ensembleMap} title="" />
      )}
    </div>
  );
}
