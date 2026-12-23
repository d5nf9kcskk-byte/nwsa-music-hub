import type { ReactNode } from 'react';
import {
  Bus, ExternalLink, HelpCircle, MessageSquarePlus, QrCode, ShieldCheck, Wrench, type LucideIcon,
} from 'lucide-react';
import { DIRECTOR_FEEDBACK_FORM_URL } from '../feedbackForm';
import { AppVersionRow } from '../components/AppVersionRow';
import { Hub2PreviewToggle } from '../components/Hub2PreviewToggle';
import { InstallAppButton } from '../components/InstallAppButton';
import { PushAlertsButton } from '../components/PushAlertsPanel';
import { DirNavGroup, type DirNavGroupSpec } from '../DirNavGroup';
import type { DirTab, DirNavOpts } from '../types-nav';
import { Fold } from './Fold';

interface MenuItem { id: DirTab; label: string; Icon: LucideIcon }

/**
 * The director's whole menu on a school build (#quiet-pages, #one-nav): seven
 * rows, then People, Library, Groups and Setup as folds. The side menu and the
 * phone menu both draw THIS, so neither can have a row the other lacks. All
 * `rail` picks is a class name and an icon size.
 *
 * A closed fold carries the sum of the counts inside it, and opens for the
 * page you are on. Phone alerts stays out of the folds: it is also how a
 * person turns alerts off.
 */
export function DirMenu({ rail, top, folds, groups, tab, ensembleId, count, hint, owner, go, visit, onQr, onAlerts, onChaperone, onLeave }: {
  rail?: boolean;
  top: MenuItem[];
  /** People and Library. */
  folds: { head: string; items: MenuItem[] }[];
  /** Ensembles, Classes and College. */
  groups: DirNavGroupSpec[];
  tab: DirTab;
  ensembleId?: string;
  /** What waits on that page: a number for its badge, or 0. */
  count: (id: DirTab) => number;
  hint: (id: DirTab) => string | undefined;
  owner: boolean;
  go: (t: DirTab, opts?: DirNavOpts) => void;
  visit: (path: string) => void;
  onQr: () => void;
  /** The phone menu's: it unmounts, so the panel has to live outside it. */
  onAlerts?: () => void;
  onChaperone: () => void;
  /** A link that opens elsewhere was tapped. */
  onLeave?: () => void;
}) {
  const cls = rail ? 'dir-rail-item' : 'dir-menu-item';
  const size = rail ? 18 : 19;
  const here = `${tab}|${ensembleId ?? ''}`;
  const badge = (n: number) => (n > 0 ? <span className="dir-nav-badge">{n}</span> : null);
  /** `about` is a line shown on hover. The seven on top have none. */
  const page = ({ id, label, Icon }: MenuItem, about?: string) => (
    <button key={id} className={`${cls}${tab === id ? ' active' : ''}`} onClick={() => go(id)} aria-current={tab === id ? 'page' : undefined} title={about}>
      <Icon size={size} /> {label}{badge(count(id))}
    </button>
  );
  const row = (label: string, Icon: LucideIcon, onClick: () => void) => (
    <button className={cls} onClick={onClick}><Icon size={size} /> {label}</button>
  );
  const fold = (title: string, holds: DirTab[], body: ReactNode) => (
    <Fold key={title} title={title} current={holds.includes(tab)} open={holds.includes(tab) && here} badge={badge(holds.reduce((n, id) => n + count(id), 0))}>{body}</Fold>
  );

  return (
    <>
      {top.map(i => page(i))}
      {folds.map(f => fold(f.head, f.items.map(i => i.id), f.items.map(i => page(i, hint(i.id)))))}
      {fold('Groups', ['ensembles', 'classes', 'college', 'ensembleHub'], groups.map(g => (
        <DirNavGroup key={g.key} group={g} rail={rail} tab={tab} activeEnsembleId={ensembleId} go={go} />
      )))}
      {fold('Setup', ['setup', 'directors'], <>
        {page({ id: 'setup', label: 'Setup and tools', Icon: Wrench }, hint('setup'))}
        {owner && page({ id: 'directors', label: 'Directors', Icon: ShieldCheck }, hint('directors'))}
        {row('QR Kit', QrCode, onQr)}
        {row('Start guide (all audiences)', HelpCircle, () => visit('/start?staff=1'))}
        <a className={cls} href={DIRECTOR_FEEDBACK_FORM_URL} target="_blank" rel="noreferrer" onClick={onLeave}>
          <MessageSquarePlus size={size} /> Suggest a change
        </a>
        <InstallAppButton rail={rail} />
        <AppVersionRow rail={rail} />
        {owner && row('Chaperone view', Bus, onChaperone)}
        {owner && <Hub2PreviewToggle rail={rail} />}
      </>)}
      {row('View public site', ExternalLink, () => visit('/'))}
      <PushAlertsButton rail={rail} onOpen={onAlerts} />
    </>
  );
}
