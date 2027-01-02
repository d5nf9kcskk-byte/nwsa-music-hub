import { announcementPreview as preview } from '../../shared/announcementPreview';
import { useEffect, useMemo, useReducer, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { doc, getDoc } from 'firebase/firestore';
import { CheckCircle2, Siren, AlertTriangle } from 'lucide-react';
import { usePublicEvents } from '../hooks/usePublicEvents';
import { useAnnouncements, visibleAnnouncements, useMinuteTick } from '../../director/hooks/useAnnouncements';
import { useEnsembles } from '../../director/hooks/useEnsembles';
import { db } from '../../director/firebase';
import { directorEmailId, isStaffMember } from '../../director/hooks/useDirectors';
import { todayStr, ensembleDisplayName } from '../../director/utils';
import { getIdentity, onIdentityChange } from '../../shared/identity';
import { t, useLang, getLang } from '../../shared/i18n';
import { formatLang } from '../../shared/dates';
import { changeNoteBesideStatus, noteAfterWord } from '../../shared/changeNoteEs';
import { groupScheduleAlerts, groupUrgentAnnouncements } from '../../shared/groupAlerts';
import { AlertGroupSections } from '../../shared/AlertGroupSections';
import { publicAlertGroupTitle, publicMoreLabels } from '../alertGroupTitle';
import { allClearExtraLine } from '../../shared/whimsy';
import { CheckinStrip } from './CheckinStrip';

// Build-time literal (vite.config.ts `define`), as in DirectorApp.tsx.
declare const __ORG_PERSONNEL__: boolean;

/**
 * Alert strip for the pages where schedule noise belongs: Home and Calendar.
 * Ensemble hubs use EnsembleAlerts instead. Event/class/rehearsal detail pages
 * stay quiet so opening a card isn't drowned in site-wide banners.
 *
 * Signed-in staff tapping an urgent banner land in the director Announcement
 * editor (edit / remove). Families keep the public announcements list.
 */
export function GlobalAlerts() {
  const { pathname } = useLocation();
  // Ensemble pages render EnsembleAlerts in-page; everywhere else (event
  // detail, repertoire, documents, …) stays clear of this strip. It lives in
  // the public layout, so gating BEFORE the hooks keeps every one of those
  // pages from opening the events / announcements listeners at all (#reads).
  if (pathname !== '/' && pathname !== '/calendar') return null;
  return <AlertStrip onHome={pathname === '/'} />;
}

function AlertStrip({ onHome }: { onHome: boolean }) {
  useLang();
  const { events } = usePublicEvents();
  const { announcements } = useAnnouncements();
  const { ensembles } = useEnsembles();
  const today = todayStr();
  const now = useMinuteTick();
  const [isStaff, setIsStaff] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let unsub: (() => void) | undefined;
    Promise.all([import('firebase/auth'), import('../../director/firebaseAuth')])
      .then(([{ onAuthStateChanged }, { auth }]) => {
        if (cancelled || !auth) return;
        unsub = onAuthStateChanged(auth, async (u) => {
          if (!u?.email || !db) { setIsStaff(false); return; }
          try {
            const snap = await getDoc(doc(db, 'directors', directorEmailId(u.email)));
            // A personnel org lists its PLAYERS here too ({ roles: ['member'] }),
            // so "has an entry" is not "may edit": only Owner/Director may
            // write announcements (isStaff() in firestore.rules).
            setIsStaff(__ORG_PERSONNEL__ ? snap.exists() && isStaffMember(snap.data()) : snap.exists());
          } catch {
            setIsStaff(false);
          }
        });
      })
      .catch(() => { /* chunk unavailable */ });
    return () => { cancelled = true; unsub?.(); };
  }, []);

  const [, bump] = useReducer(x => x + 1, 0);
  useEffect(() => onIdentityChange(bump), []);
  const saved = getIdentity().students;
  const myEnsembles = saved.length > 0 ? saved.flatMap(s => s.ensembleIds) : null;

  const problems = useMemo(() =>
    events.filter(e => e.date === today
      && (e.status === 'Cancelled' || e.changeNote)
      && (!myEnsembles || e.ensembleIds.length === 0 || e.ensembleIds.some(id => myEnsembles.includes(id)))),
    [events, today, myEnsembles]);

  const urgent = useMemo(() =>
    visibleAnnouncements(announcements, today, 'all', now).filter(a => a.priority === 'urgent'),
    [announcements, today, now]);

  const ensName = (ids: string[]) =>
    ids.map(id => ensembleDisplayName(ensembles.find(e => e.id === id))).filter(Boolean).join(' + ') || t('alert.school');

  // The check-in strip (#concert-checkin). Rendered in BOTH exits below: an
  // otherwise quiet night must not swallow the one banner a student standing
  // in a concert lobby actually needs. The station checks STUDENTS in, so a
  // personnel org has no door to point at.
  const checkinStrip = __ORG_PERSONNEL__ ? null : <CheckinStrip events={events} ensembles={ensembles} />;

  // Built every render, not memoized: the headings are translated as the
  // groups are built, so they have to follow the EN|ES toggle.
  const urgentGroups = groupUrgentAnnouncements(urgent, ensembles, publicAlertGroupTitle(ensembles));
  const problemGroups = groupScheduleAlerts(problems, ensembles, publicAlertGroupTitle(ensembles));
  const moreLabels = publicMoreLabels();

  if (urgent.length === 0 && (problems.length === 0 || onHome)) {
    if (onHome || events.length === 0) return checkinStrip;
    return (
      <>
      {checkinStrip}
      <div className="pub-allclear" role="status">
        <CheckCircle2 size={15} style={{ verticalAlign: '-2.5px' }} /> {t('alert.allClear')}{' '}
        <span className="pub-allclear-extra">{allClearExtraLine(getLang())}</span>
      </div>
      </>
    );
  }

  return (
    <div role="status" aria-live="polite" className="pub-global-alert-groups">
      {checkinStrip}
      <AlertGroupSections
        groups={urgentGroups}
        labels={moreLabels}
        renderItem={a => (
          <Link
            key={a.id}
            to={isStaff ? `/director/announcements?announcement=${encodeURIComponent(a.id)}` : '/announcements'}
            className="pub-urgent-banner"
          >
            <Siren size={15} style={{ verticalAlign: '-2.5px' }} /> <strong>{a.title}</strong>
            {a.body ? (__ORG_PERSONNEL__ ? `: ${preview(a.body, 90)}` : ` — ${preview(a.body, 90)}`) : ''}
            {isStaff ? `\u00a0· ${t('alert.edit')}` : ''}
          </Link>
        )}
      />
      {!onHome && (
        <AlertGroupSections
          groups={problemGroups}
          labels={moreLabels}
          renderItem={e => (
            <Link key={e.id} to={`/event/${e.id}`} className="pub-strip-alert">
              <AlertTriangle size={14} style={{ verticalAlign: '-2px' }} />{' '}
              {e.status === 'Cancelled' ? t('alert.cancelledToday') : __ORG_PERSONNEL__ ? 'Updated today' : t('alert.changedToday')}:{' '}
              {e.title || ensName(e.ensembleIds)}
              {__ORG_PERSONNEL__ && e.status !== 'Cancelled' ? '' : changeNoteBesideStatus(e, formatLang()) ? (__ORG_PERSONNEL__ ? noteAfterWord(e.changeNote) : ` — ${changeNoteBesideStatus(e, formatLang())}`) : ''}
            </Link>
          )}
        />
      )}
    </div>
  );
}
