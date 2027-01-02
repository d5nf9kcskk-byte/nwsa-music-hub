import { Pick } from '../../shared/Pick';
import './member.css'; // the bar is drawn before the player's page is in
import { createPortal } from 'react-dom';
import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import { Eye } from 'lucide-react';
import { usePersonnel } from '../hooks/usePersonnel';
import { usePersonnelContacts } from '../hooks/usePersonnelContacts';
import { useContracts } from '../hooks/useContracts';
import { usePayments } from '../hooks/usePayments';
import { useConcertPersonnel } from '../hooks/useConcertPersonnel';
import { useServiceAttendance } from '../hooks/useServiceAttendance';
import { memberView } from '../../shared/memberView';
import { useModalA11y } from '../../shared/useModalA11y';
import { byLastName, displayName, lastFirst } from '../../shared/personName';
import { useCurrentDirector } from '../currentDirector';
import { recordActivity } from '../hooks/useActivityLog';
import { writesOrchestraLayer } from '../scopedRoles';
import { staffOwnerId } from './markings';
import { scoreOrderRank } from '../scoreOrder';

/**
 * Musician view (personnel orgs, Owner/Director): the player page exactly as a
 * signed-in musician sees it, for any player on the roster. Built with the
 * SAME projection the `memberHome` function uses (memberView), over the rows
 * staff already read, so it shows a player nothing more than they would see.
 * Read-only: MemberApp's `preview` mode writes nothing of the player's (see
 * there). A part opens with the same tools as on the player's phone, the
 * marks being the office member's own (#one-destination).
 */
type Page = typeof import('./MemberApp').default;
/** The page once its file is here. Drawn straight away, so the view opens on the page and not on "Loading…". */
let here: Page | undefined;
const loadMemberApp = () => import('./MemberApp').then(m => { here = m.default; return m; });
const LazyMemberApp = lazy(loadMemberApp);

/** The bar's two pickers: white with navy words in both themes (the bar is outside .dir-app and has no theme), the words
 *  in the middle of the box however many lines they take; 16px, or an iPhone zooms the page. Never the `background`
 *  shorthand: it wipes the arrow .dir-select draws. */
const BAR_PICK = { minHeight: 44, backgroundColor: '#fff', color: '#0f172a', fontFamily: 'inherit', display: 'flex', alignItems: 'center', padding: '6px 34px 6px 14px', border: 0, borderRadius: 12, fontSize: 16, lineHeight: 1.3 };

type Row = Record<string, unknown>;
const rows = <T extends { id: string }>(list: T[]) => list.map(x => ({ id: x.id, data: x as unknown as Row }));

export function MusicianViewButton({ user, className }: { user: User; className?: string }) {
  const [open, setOpen] = useState(false);
  // Fetched a little ahead, so the view does not open on an empty page.
  useEffect(() => { const t = setTimeout(() => { void loadMemberApp().catch(() => {}); }, 3000); return () => clearTimeout(t); }, []);
  return (
    <>
      <button className={className} onClick={() => setOpen(true)} aria-label="Player view" title="Player view: see the Hub as a player">
        <Eye size={20} aria-hidden /><span className="dir-header-word">Player view</span>
      </button>
      {/* Portalled: .dir-header's backdrop-filter makes it the containing block
          for position:fixed, which shrank this full-screen view to the header. */}
      {open && createPortal(<MusicianView user={user} onExit={() => setOpen(false)} />, document.body)}
    </>
  );
}

function MusicianView({ user, onExit }: { user: User; onExit: () => void }) {
  const [MemberApp] = useState<Page | typeof LazyMemberApp>(() => here ?? LazyMemberApp);
  const { personnel, loading: rosterLoading } = usePersonnel();
  const { contacts, loading: contactsLoading } = usePersonnelContacts();
  const { contracts, loading: contractsLoading } = useContracts();
  const { payments, loading: paymentsLoading } = usePayments();
  const { concertDocs, loading: concertsLoading } = useConcertPersonnel();
  const { records, loading: marksLoading } = useServiceAttendance();
  // Your own marks on a part, as in the Music Library, and the Orchestra layer if you write it (#one-destination).
  const me = useCurrentDirector();
  const may = writesOrchestraLayer(me), name = me?.name && !me.name.includes('@') ? me.name : ''; // never an email: every player reads this name
  const staff = useMemo(() => ({ owner: staffOwnerId(user.uid), ...(may ? { seat: { kind: 'o' as const, by: staffOwnerId(user.uid), name } } : {}) }), [user.uid, may, name]);
  // The Admin Panel behind goes out of sight instead of under an opaque sheet:
  // the sheet also hid the look's colour field, so this view showed the player
  // page flatter than a player's phone does (Dec 2026). Declared before
  // useModalA11y so it is undone first, and focus can go back to the button.
  useEffect(() => {
    const root = document.getElementById('root'), from = document.activeElement as HTMLElement | null;
    if (!root) return;
    root.style.visibility = 'hidden';
    return () => {
      root.style.visibility = '';
      // With Reduce Motion on, base.css gives everything a tiny transition and `visibility` passes down one box a frame,
      // so the button is still hidden when useModalA11y hands the focus back.
      setTimeout(() => { if (document.activeElement === document.body) from?.focus({ preventScroll: true }); }, 200);
    };
  }, []);
  const ref = useModalA11y<HTMLDivElement>(onExit, true, { closeOnBack: true });

  const people = useMemo(() => personnel
    .filter(p => p.status !== 'Inactive')
    .sort((a, b) => byLastName(a.name, b.name)), [personnel]);
  // Default: the first player with a live contract (they have calls and parts to show).
  const sample = people.find(p => contracts.some(c => c.personnelId === p.id && c.status !== 'Void')) ?? people[0];
  const [picked, setPicked] = useState('');
  // Picker order (Grant, 2026-12-21): by name, by instrument A to Z, or by instrument in score order.
  const [order, setOrder] = useState<'name' | 'instrument' | 'score'>('name');
  const listed = useMemo(() => order === 'name' ? people : [...people].sort((a, b) =>
    (order === 'score' ? scoreOrderRank(a.section) - scoreOrderRank(b.section) : 0)
    || (a.section ?? '\uffff').localeCompare(b.section ?? '\uffff', 'en', { numeric: true })
    || byLastName(a.name, b.name)), [people, order]);
  // The roster and the contracts first, or the view opened on one player and jumped to the next.
  const picking = rosterLoading || contractsLoading;
  const id = picking ? '' : picked || sample?.id || '';

  const seen = people.find(p => p.id === id)?.name;
  useEffect(() => { if (id && seen) recordActivity('playerview.open', displayName(seen), `personnel/${id}`); }, [id, seen]);
  const view = useMemo(() => id ? memberView(id,
    people.find(p => p.id === id) as unknown as Row | undefined,
    contacts[id] as unknown as Row | undefined,
    rows(contracts), rows(payments), rows(concertDocs), rows(people), rows(records)) : undefined,
  [id, people, contacts, contracts, payments, concertDocs, records]);

  return (
    <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Player view" className="dir-musician-view">
      {/* dir-musician-bar: out of the tab order while a part is open (member.css). */}
      <div className="no-print dir-musician-bar" style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', padding: 'calc(8px + env(safe-area-inset-top)) calc(16px + env(safe-area-inset-right)) 8px calc(16px + env(safe-area-inset-left))', background: '#1f2937', color: '#fff', fontSize: 14 }}>
        <Eye size={16} aria-hidden style={{ flex: 'none' }} />
        <span className="dir-musician-name"><strong>Player view</strong> <small>read-only</small></span>
        <div className="dir-musician-picks">
          <Pick value={id} onChange={e => setPicked(e.target.value)} aria-label="Player to view as" style={{ ...BAR_PICK, flex: '3 1 200px' }}>
            {listed.map(p => <option key={p.id} value={p.id}>{order === 'name'
              ? `${lastFirst(p.name)}${p.section ? ` (${p.section})` : ''}`
              : `${p.section ? `${p.section}: ` : ''}${lastFirst(p.name)}`}</option>)}
          </Pick>
          <Pick value={order} onChange={e => setOrder(e.target.value as typeof order)} aria-label="Sort players" style={{ ...BAR_PICK, flex: '2 1 130px' }}>
            <option value="name">By name</option>
            <option value="instrument">By instrument, A to Z</option>
            <option value="score">By instrument, score order</option>
          </Pick>
        </div>
        {/* Always here (Grant, 2026-12-19: "I can't go back to the admin side"), and the one way out: the page's own
            header scrolls away under this bar. */}
        <button className="dir-tool-btn dir-musician-exit" style={{ marginLeft: 'auto' }} onClick={onExit}>Back to the Office</button>
      </div>
      {/* Player view stays open: what a player's link opens (a call, a form, a link in a post) opens beside it. The link
          itself is followed, never window.open: an installed app on an iPad can leave that window blank (#tube-link). */}
      <div style={{ flex: 1, minHeight: 0, overflow: 'auto', position: 'relative' }} onClickCapture={e => {
        const a = (e.target as Element).closest<HTMLAnchorElement>('a[href^="/"], a[href^="http"]');
        if (a) { a.target = '_blank'; a.rel = 'noopener'; e.stopPropagation(); }
      }}>
        {view ? (
          <Suspense fallback={<p className="dir-loading" role="status">Loading…</p>}>
            <MemberApp key={id} user={user} signOut={onExit} preview={view} previewLoading={concertsLoading || contactsLoading || paymentsLoading || marksLoading} staff={staff} />
          </Suspense>
        ) : <p className="dir-loading" role="status">{picking ? 'Loading…' : 'No players on the roster yet.'}</p>}
      </div>
    </div>
  );
}
