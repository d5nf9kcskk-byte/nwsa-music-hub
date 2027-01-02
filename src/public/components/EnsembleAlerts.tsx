import { forSections } from '../../shared/postAudience';
import { announcementPreview as preview } from '../../shared/announcementPreview';
import { Link } from 'react-router';
import { AlertTriangle, Siren } from 'lucide-react';
import type { Announcement, CalendarEvent } from '../../director/types';
import { useEnsembles } from '../../director/hooks/useEnsembles';
import { fmtShortDate, formatLang } from '../../shared/dates';
import { changeNoteBesideStatus, noteAfterWord } from '../../shared/changeNoteEs';
import { t, useLang } from '../../shared/i18n';
import { formatTime, keepTimes } from '../../director/utils';
import { groupScheduleAlerts, groupUrgentAnnouncements } from '../../shared/groupAlerts';
import { AlertGroupSections } from '../../shared/AlertGroupSections';
import { publicAlertGroupTitle, publicMoreLabels } from '../alertGroupTitle';

declare const __ORG_PERSONNEL__: boolean;

/**
 * Ensemble-page Alerts: this ensemble's cancelled/changed rehearsals & classes,
 * plus active everyone-wide (and this-ensemble) urgent notices. Grouped under
 * Classes / ensemble / Everyone headings; each alert stays its own card.
 */
export function EnsembleAlerts({
  ensembleId,
  ensembleName,
  scheduleAlerts,
  urgentAlerts,
}: {
  ensembleId: string;
  ensembleName: string;
  scheduleAlerts: CalendarEvent[];
  urgentAlerts: Announcement[];
}) {
  useLang();
  const { ensembles } = useEnsembles();
  if (scheduleAlerts.length === 0 && urgentAlerts.length === 0) return null;

  const urgentGroups = groupUrgentAnnouncements(urgentAlerts, ensembles, publicAlertGroupTitle(ensembles));
  const scheduleGroups = groupScheduleAlerts(scheduleAlerts, ensembles, publicAlertGroupTitle(ensembles));
  const moreLabels = publicMoreLabels();

  return (
    <section className="pub-ens-alerts" aria-label={t('alert.sectionTitle')}>
      <h2 className="pub-section-title">
        <AlertTriangle size={14} style={{ verticalAlign: '-2px', marginRight: 5 }} />
        {t('alert.sectionTitle')}
      </h2>
      {__ORG_PERSONNEL__ ? null : <p className="pub-ens-alerts-lead">
        {t('alert.sectionLead', { ensemble: ensembleName })}
      </p>}

      <AlertGroupSections
        groups={urgentGroups}
        labels={moreLabels}
        renderItem={a => {
          const everyone = a.ensembleId == null;
          return (
            <Link key={a.id} to="/announcements" className="pub-ens-alert-row urgent">
              {__ORG_PERSONNEL__ && !forSections(a) ? null : <span className={`pub-ens-alert-scope ${everyone ? 'everyone' : 'ensemble'}`}>
                {(__ORG_PERSONNEL__ ? forSections(a) : '') || (everyone ? t('alert.scopeEveryone') : ensembleName)}
              </span>}
              <span className="pub-ens-alert-body">
                <Siren size={14} /> <strong>{a.title}</strong>
                {a.body ? (__ORG_PERSONNEL__ ? `: ${preview(a.body, 100)}` : ` — ${preview(a.body, 100)}`) : ''}
              </span>
            </Link>
          );
        }}
      />

      <AlertGroupSections
        groups={scheduleGroups}
        labels={moreLabels}
        renderItem={e => {
          const forThis = e.ensembleIds.includes(ensembleId);
          const cancelled = e.status === 'Cancelled';
          return (
            <Link key={e.id} to={`/event/${e.id}`} className={`pub-ens-alert-row ${cancelled ? 'cancelled' : 'changed'}`}>
              {__ORG_PERSONNEL__ ? null : <span className={`pub-ens-alert-scope ${forThis ? 'ensemble' : 'everyone'}`}>
                {forThis ? ensembleName : t('alert.scopeEveryone')}
              </span>}
              <span className="pub-ens-alert-body">
                <AlertTriangle size={14} />
                <strong>
                  {cancelled ? t('alert.cancelled') : t(__ORG_PERSONNEL__ ? 'card.updated' : 'card.changed')}
                  {': '}
                  {e.title || e.type}
                </strong>
                {__ORG_PERSONNEL__ ? '\u00a0· ' : ' · '}{fmtShortDate(e.date)}
                {e.startTime ? (__ORG_PERSONNEL__ ? keepTimes(` · ${formatTime(e.startTime)}`) : ` · ${formatTime(e.startTime)}`) : ''}
                {/* AISO: no dash, and not "Cancelled" a second time. */}
                {__ORG_PERSONNEL__ && !cancelled ? '' : changeNoteBesideStatus(e, formatLang()) ? (__ORG_PERSONNEL__ ? noteAfterWord(e.changeNote) : ` — ${changeNoteBesideStatus(e, formatLang())}`) : ''}
              </span>
            </Link>
          );
        }}
      />
    </section>
  );
}
