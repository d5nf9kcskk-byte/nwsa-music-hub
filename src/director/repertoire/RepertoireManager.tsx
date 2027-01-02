import { LineBox } from '../../shared/LineBox';
import { useState, useRef, useMemo, lazy, Suspense } from 'react';
import { partsInScoreOrder } from '../scoreOrder';
import { RichTextArea } from '../components/RichTextArea';
import { Plus, Pencil, Music, Trash2, GripVertical, ChevronRight, ChevronLeft, ChevronDown } from 'lucide-react';
import { useRepertoire } from '../hooks/useRepertoire';
import { useEnsembles } from '../hooks/useEnsembles';
import { useEvents } from '../hooks/useEvents';
import { useSeatingCharts } from '../hooks/useSeatingCharts';
import { ensembleColor, parseDate, musicEnsembles, pieceEnsembleIds, formatTime, keepTimes, todayStr } from '../utils';
import { cardPieces, upcomingFirst } from '../../shared/studentRepertoire';
import { EnsembleFilter } from '../components/EnsembleFilter';
import { EditedByLine } from '../components/EditedByLine';
import { useModalA11y } from '../../shared/useModalA11y';
import { askToClose } from '../../shared/overlayBack';
import { chartPieceIds } from '../../shared/concertRosters';
import type { RepertoirePiece, CalendarEvent, Ensemble, PieceMovement, PiecePartLink, SeatingChart } from '../types';
import { backdropClose } from '../../shared/backdropClose';
import { GroupPicker } from '../components/GroupPicker';
import { ref as storageRef, getBlob } from 'firebase/storage';
import { auth, storage } from '../firebaseAuth';
import { createPortal } from 'react-dom';
import { callsUsingPiece, programmedFor } from '../schedule/formGuards';
import { partFileName, sha256Hex } from '../member/partStore';
import { staffOwnerId, wholePart, type ReaderMarks } from '../member/markings';
import { useCurrentDirector } from '../currentDirector';
import { ShareButton } from '../../shared/ShareButton';
import { publicLink } from '../shareLink';
import { assignsParts, looksOnly, writesOrchestraLayer } from '../scopedRoles';
import { useSetAndScore } from './postedPartsReader';
import type { RowOf } from '../personnel/RehearsalPanel';
import { plainError } from '../../shared/plainError';

declare const __ORG_PERSONNEL__: boolean;
declare const __ORG_READER__: 'on' | 'read-only' | 'off';
// Replace a posted part (#part-replace): personnel builds only, loaded when shown.
const RenamePart = __ORG_PERSONNEL__ ? lazy(() => import('../personnel/ReplacePart').then(m => ({ default: m.RenamePart }))) : null;
const ReplacePart = __ORG_PERSONNEL__ ? lazy(() => import('../personnel/ReplacePart').then(m => ({ default: m.ReplacePart }))) : null;
// Add a part (#reader-addon): an Owner, Admin or Librarian, while the reader add-on is on.
const AddPart = __ORG_PERSONNEL__ && __ORG_READER__ === 'on' ? lazy(() => import('../personnel/ReplacePart').then(m => ({ default: m.AddPart }))) : null;
// A posted part opens in the players' own reader (#parts-reader), never a new
// tab: a Home Screen app can lose its way back from one. Its look comes with it.
// With the reader add-on off (#reader-addon) the part is handed over as a file instead (PartFile).
const loadReader = __ORG_PERSONNEL__
  ? () => Promise.all([__ORG_READER__ !== 'off' ? import('../member/PartReader') : import('../member/PartFile'), import('../member/member.css')]).then(([m]) => m)
  : null;
const PartReader = loadReader ? lazy(loadReader) : null;
// The office's Assign panel in the reader (#office-assign): who plays each chair, as on Personnel → Parts.
const OfficeParts = __ORG_PERSONNEL__ ? lazy(() => import('../personnel/OfficeParts')) : null;
const OfficeRehearsal = __ORG_PERSONNEL__ ? lazy(() => import('../personnel/RehearsalPanel')) : null;

interface Props {
  onClose: () => void;
  ensembleId?: string;
  asTab?: boolean;
  /** Tab mode: lets a "By concert" heading open that concert (#concerts).
   *  Absent in drawer mode, where navigating away would strand the drawer. */
  onNavigate?: import('../types-nav').DirNavigate;
}

/** A piece is "on" a concert via EITHER linkage — the piece's own eventIds, or
 *  the event's pieceIds (what the concert's piece-picker writes). Union so a
 *  piece shows under its concert no matter which side linked it. */
const pieceOnConcert = (p: RepertoirePiece, c: CalendarEvent) =>
  (p.eventIds ?? []).includes(c.id) || (c.pieceIds ?? []).includes(p.id);

export function RepertoireManager({ onClose, ensembleId, asTab, onNavigate }: Props) {
  // The Executive Director looks and changes nothing (#executive-view): no pencil, no Add, no Edit. A constant on the school's build.
  // eslint-disable-next-line react-hooks/rules-of-hooks -- a build-time constant: the same branch every render
  const views = __ORG_PERSONNEL__ ? looksOnly(useCurrentDirector()) : false;
  // Kept whole: AISO reads `loading` from it, and one more name in the braces would change the school's build.
  const store = useRepertoire();
  const { pieces, addPiece, updatePiece, deletePiece } = store;
  const { ensembles } = useEnsembles();
  const { events, updateEvent } = useEvents();
  const { charts, updateChart } = useSeatingCharts();
  const [editing, setEditing] = useState<RepertoirePiece | 'new' | null>(null);
  // A tap on a piece opens it to read, the way a musician sees it; only the pencil edits.
  const [viewing, setViewing] = useState<RepertoirePiece | null>(null);

  const ensembleMap = useMemo(() => Object.fromEntries(ensembles.map(e => [e.id, e])), [ensembles]);
  const musicEns = musicEnsembles(ensembles);
  // Remember the last ensemble filter (tab mode only; a locked ensembleId wins).
  const [filterEns, setFilterEns] = useState(() => {
    try { return localStorage.getItem('dir.repertoire.ensemble') ?? ''; } catch { return ''; }
  });
  function pickEns(id: string) {
    setFilterEns(id);
    try { localStorage.setItem('dir.repertoire.ensemble', id); } catch { /* private mode */ }
  }
  // Honor the persisted filter only in tab mode, where the chip row can clear
  // it. In drawer mode (no asTab, no ensembleId) there is no chip UI, so fall
  // back to showing every piece rather than a silently-stuck filter.
  const activeEns = ensembleId ?? (asTab ? filterEns : '');
  const shown = activeEns ? pieces.filter(p => pieceEnsembleIds(p).includes(activeEns)) : pieces;
  const [groupBy, setGroupBy] = useState<'ensemble' | 'concert'>(__ORG_PERSONNEL__ ? 'concert' : 'ensemble');

  // Build grouped sections for the list view.
  const groups = useMemo(() => {
    if (groupBy === 'concert') {
      const concerts = events
        .filter(e => e.type === 'Concert')
        .sort((a, b) => a.date.localeCompare(b.date));
      const out: { key: string; label: string; color: string; eventId?: string; pieces: typeof shown }[] = [];
      for (const c of concerts) {
        const ps = __ORG_PERSONNEL__ ? inProgramOrder(shown.filter(p => pieceOnConcert(p, c)), c) : shown.filter(p => pieceOnConcert(p, c));
        if (ps.length) out.push({ key: c.id, label: c.title || 'Concert', color: ensembleColor(ensembleMap[c.ensembleIds[0]]), eventId: c.id, pieces: ps });
      }
      const unassigned = shown.filter(p => !concerts.some(c => pieceOnConcert(p, c)));
      if (unassigned.length) out.push({ key: '_none', label: 'Not on a concert yet', color: '#94a3b8', pieces: unassigned });
      return out;
    }
    // by ensemble — a shared piece appears under each of its ensembles
    const out: { key: string; label: string; color: string; eventId?: string; pieces: typeof shown }[] = [];
    for (const e of musicEnsembles([...ensembles].sort((a, b) => a.order - b.order))) {
      const ps = shown.filter(p => pieceEnsembleIds(p).includes(e.id));
      if (ps.length) out.push({ key: e.id, label: e.name, color: ensembleColor(e), pieces: ps });
    }
    return out;
  }, [groupBy, shown, events, ensembles, ensembleMap]);

  if (editing) {
    const piece = editing === 'new' ? null : editing;
    const scopedEnsId = (piece ? pieceEnsembleIds(piece)[0] : undefined) ?? ensembleId;
    const nextOrder =
      pieces
        .filter(p => !scopedEnsId || pieceEnsembleIds(p).includes(scopedEnsId))
        .reduce((m, p) => Math.max(m, p.order ?? 0), 0) + 1;
    return (
      <RepertoireForm
        piece={__ORG_PERSONNEL__ && piece ? { ...piece, memberParts: pieces.find(p => p.id === piece.id)?.memberParts ?? piece.memberParts } : piece /* the posted parts live: one renamed here shows its new name (#part-rename) */}
        ensembles={musicEns}
        events={events}
        lockedEnsembleId={ensembleId}
        nextOrder={nextOrder}
        charts={charts}
        onSave={async (data, rosterChartIds) => {
          let pieceId: string | undefined;
          if (editing === 'new') pieceId = await addPiece(data);
          else { await updatePiece(editing.id, data); pieceId = editing.id; }
          // Piece rosters (#piece-rosters) are the same two-sided-link problem
          // as the concerts below: the link lives on the CHART (`pieceIds`),
          // which is what the seating editor and both public readers already
          // use, so the piece form writes that field rather than inventing a
          // second one to drift from it. This piece is added to or removed
          // from each chart's list — a chart other works also use keeps them.
          if (pieceId) {
            for (const c of charts) {
              const current = chartPieceIds(c);
              const wanted = rosterChartIds.includes(c.id);
              if (wanted === current.includes(pieceId)) continue;
              const next = wanted ? [...current, pieceId] : current.filter(id => id !== pieceId);
              // Writing the list also retires this doc's legacy single
              // `pieceId`, so the two spellings can never disagree. '' rather
              // than undefined — ignoreUndefinedProperties drops undefined
              // and would leave the old link standing.
              await updateChart(c.id, { pieceIds: next, pieceId: '' });
            }
          }
          // Keep each concert's pieceIds in sync with the piece's "Programmed
          // for" selection, so the concert-side and piece-side links never drift.
          if (pieceId) {
            const wanted = new Set(data.eventIds ?? []);
            for (const ev of events) {
              if (ev.type !== 'Concert' && ev.type !== 'Event') continue;
              const has = (ev.pieceIds ?? []).includes(pieceId);
              if (wanted.has(ev.id) && !has) await updateEvent(ev.id, { pieceIds: [...(ev.pieceIds ?? []), pieceId] });
              else if (!wanted.has(ev.id) && has) await updateEvent(ev.id, { pieceIds: (ev.pieceIds ?? []).filter(id => id !== pieceId) });
            }
          }
        }}
        onDelete={editing !== 'new' ? async () => deletePiece(editing.id) : undefined}
        onBack={() => setEditing(null)}
      />
    );
  }

  // AISO only (Grant, 2026-12-04): NWSA keeps tap-to-edit.
  if (__ORG_PERSONNEL__ && viewing) {
    const live = pieces.find(p => p.id === viewing.id) ?? viewing;
    return (
      <PieceView
        piece={live}
        concerts={events.filter(e => (e.pieceIds ?? []).includes(live.id))}
        onEdit={views ? undefined : () => { setViewing(null); setEditing(live); }}
        onBack={() => setViewing(null)}
      />
    );
  }

  const pieceRow = (p: RepertoirePiece) => (
    <div key={p.id} className="dir-ens-row" onClick={() => (__ORG_PERSONNEL__ ? setViewing(p) : setEditing(p))}>
      <span className="dir-ens-swatch" style={{ background: ensembleColor(ensembleMap[pieceEnsembleIds(p)[0]]) }} />
      <div className="dir-ens-info">
        <div className="dir-ens-name">
          {__ORG_PERSONNEL__ ? null : <Music size={12} style={{ verticalAlign: '-1px', marginRight: 4 }} />}
          {__ORG_PERSONNEL__ ? <button type="button" className="dir-open-title">{p.title}</button> : p.title}
        </div>
        <div className="dir-ens-sub">
          {__ORG_PERSONNEL__
            ? keepTimes([p.composer, musicEns.length > 1 && groupBy === 'concert' && !ensembleId && pieceEnsembleIds(p).map(id => ensembleMap[id]?.name).filter(Boolean).join(', '), p.duration && `${p.duration}\u00a0min`].filter(Boolean).join(' · '))
            : [p.composer, groupBy === 'concert' && !ensembleId ? pieceEnsembleIds(p).map(id => ensembleMap[id]?.name).filter(Boolean).join(', ') : null].filter(Boolean).join('\u00a0· ') || '—'}
          {__ORG_PERSONNEL__ ? null : p.duration ? ` · ${p.duration} min` : ''}
        </div>
      </div>
      {__ORG_PERSONNEL__ && p.memberParts?.length ? (
        // The score is not a part: counted as one, a piece with its score alone said "1 part".
        <span className="dir-rep-parts">{(n => (n ? `${n} ${n === 1 ? 'part' : 'parts'}` : 'Score only'))(p.memberParts.filter(m => m.role !== 'score').length)}</span>
      ) : __ORG_PERSONNEL__ && p.tacet ? (
        <span className="dir-rep-parts" title="The orchestra does not play it: off players' lists, a TACET page in their part books.">Tacet</span>
      ) : null}
      {__ORG_PERSONNEL__ && views ? null : <button className="dir-icon-btn" onClick={e => { e.stopPropagation(); setEditing(p); }} aria-label="Edit">
        <Pencil size={16} />
      </button>}
    </div>
  );

  const listBody = (
    <>
      {!ensembleId && asTab && (
        <EnsembleFilter ensembles={ensembles} value={filterEns} onChange={pickEns} />
      )}
      {/* One orchestra (personnel builds): "By ensemble" would be one group. */}
      {__ORG_PERSONNEL__ && musicEns.length < 2 ? null : <div className="dir-mode-toggle">
        <button className={`dir-segment-btn ${groupBy === 'ensemble' ? 'active' : ''}`} onClick={() => setGroupBy('ensemble')}>By ensemble</button>
        <button className={`dir-segment-btn ${groupBy === 'concert' ? 'active' : ''}`} onClick={() => setGroupBy('concert')}>By concert</button>
      </div>}
      {/* Same nested-scroller trap as the Announcements tab: .dir-drawer-body
          scrolls and contains overscroll, which strands a full tab at the top
          of its own inner box. .dir-page-body is the tab equivalent. */}
      <div className={asTab ? 'dir-page-body' : 'dir-drawer-body'}>
        {__ORG_PERSONNEL__ && store.loading ? <p className="dir-loading" role="status">Loading…</p> : shown.length === 0 ? (
          <div className="dir-empty-inline">{__ORG_PERSONNEL__ ? 'No repertoire yet.' : 'No repertoire yet. Add a piece below.'}</div>
        ) : (
          groups.map(g => {
            // A concert heading opens that concert, so "the order is wrong
            // here" is one tap from where you noticed it (#concerts). The
            // ensemble headings and "Not on a concert yet" stay plain text —
            // there is nothing to open.
            const openable = !!(g.eventId && onNavigate);
            const header = (
              <>
                <span className="dir-roster-swatch" style={{ background: g.color }} />
                {g.label}
                <span className="dir-roster-count">{g.pieces.length}</span>
                {openable && <ChevronRight size={15} className="dir-group-open-hint" />}
              </>
            );
            return (
              <div key={g.key} className="dir-roster-group">
                {openable ? (
                  <button
                    type="button"
                    className="dir-roster-group-header dir-roster-group-link"
                    onClick={() => onNavigate?.('concerts', { eventId: g.eventId })}
                    title={`Open ${g.label}`}
                  >
                    {header}
                  </button>
                ) : (
                  <div className="dir-roster-group-header">{header}</div>
                )}
                {g.pieces.map(pieceRow)}
              </div>
            );
          })
        )}
      </div>
      {/* As a tab, AISO's Add Piece is at the top of the list, like every other list's. */}
      {__ORG_PERSONNEL__ && (views || asTab) ? null : <div className="dir-drawer-footer">
        <button className="dir-btn dir-btn-primary" onClick={() => setEditing('new')}>
          <Plus size={16} style={{ verticalAlign: '-3px' }} /> Add Piece
        </button>
      </div>}
    </>
  );

  if (asTab) {
    return <div className="dir-tab-page">{__ORG_PERSONNEL__ ? (
      <>
        <div className="dir-section-header">
          <span className="dir-section-title">Repertoire</span>
          {views ? null : <div className="dir-section-header-actions">
            <button className="dir-btn dir-btn-primary dir-btn-sm" onClick={() => setEditing('new')}>
              <Plus size={15} style={{ verticalAlign: '-3px' }} /> Add Piece
            </button>
          </div>}
        </div>
        {listBody}
      </>
    ) : listBody}</div>;
  }

  return (
    <div className="dir-drawer-overlay" {...backdropClose(onClose)}>
      <div className="dir-drawer">
        <div className="dir-drawer-handle" />
        <div className="dir-drawer-header">
          <span className="dir-drawer-title">
            Repertoire{ensembleId ? ` · ${ensembleMap[ensembleId]?.name ?? ''}` : ''}
          </span>
          <button className="dir-drawer-close" onClick={onClose}>×</button>
        </div>
        {listBody}
      </div>
    </div>
  );
}

interface FormProps {
  piece: RepertoirePiece | null;
  ensembles: Ensemble[];
  events: CalendarEvent[];
  charts: SeatingChart[];
  lockedEnsembleId?: string;
  nextOrder: number;
  /** `rosterChartIds` is the piece's own personnel (#piece-rosters). It is NOT
   *  a field on the piece — the link lives on each chart as `pieceId`, the one
   *  spelling the seating editor already writes — so the caller syncs it onto
   *  the charts the way it already syncs `eventIds` onto the concerts. */
  onSave: (data: Omit<RepertoirePiece, 'id'>, rosterChartIds: string[]) => Promise<void>;
  onDelete?: () => Promise<void>;
  onBack: () => void;
}

function RepertoireForm({
  piece, ensembles, events, charts, lockedEnsembleId, nextOrder,
  onSave, onDelete, onBack,
}: FormProps) {
  const [rosterChartIds, setRosterChartIds] = useState<string[]>(
    () => (piece ? charts.filter(c => chartPieceIds(c).includes(piece.id)).map(c => c.id) : []),
  );
  const [ensembleIds, setEnsembleIds] = useState<string[]>(() => {
    const init = piece ? pieceEnsembleIds(piece) : (lockedEnsembleId ? [lockedEnsembleId] : []);
    return init.length ? init : (ensembles[0] ? [ensembles[0].id] : []);
  });
  /** Typed words are asked about before they go, as in New Event. A save still closes at once. */
  const leave = () => askToClose(!!panelRef.current?.dataset.typed, onBack);
  const panelRef = useModalA11y<HTMLDivElement>(__ORG_PERSONNEL__ ? leave : onBack, true, { closeOnBack: true });
  const [title, setTitle] = useState(piece?.title ?? '');
  const [fullTitle, setFullTitle] = useState(piece?.fullTitle ?? '');
  const [composer, setComposer] = useState(piece?.composer ?? '');
  const [composerDates, setComposerDates] = useState(piece?.composerDates ?? '');
  const [arranger, setArranger] = useState(piece?.arranger ?? '');
  const [catalogNumber, setCatalogNumber] = useState(piece?.catalogNumber ?? '');
  const [year, setYear] = useState(piece?.year ?? '');
  const [instrumentation, setInstrumentation] = useState(piece?.instrumentation ?? '');
  const [percussion, setPercussion] = useState(piece?.percussion ?? '');
  const [duration, setDuration] = useState(piece?.duration?.toString() ?? '');
  const [movements, setMovements] = useState<PieceMovement[]>(piece?.movements ?? []);
  const [movementKeys, setMovementKeys] = useState<number[]>(() => (piece?.movements ?? []).map((_, i) => i));
  const [mvtDrag, setMvtDrag] = useState<{ from: number; to: number } | null>(null);
  const mvtListRef = useRef<HTMLDivElement>(null);
  const [soloists, setSoloists] = useState<{ name: string; instrument: string }[]>(() =>
    piece?.soloists?.length ? piece.soloists
      : piece?.soloistName || piece?.soloistInstrument
        ? [{ name: piece.soloistName ?? '', instrument: piece.soloistInstrument ?? '' }]
        : []);
  const [soloistKeys, setSoloistKeys] = useState<number[]>(() => soloists.map((_, i) => -1 - i));
  const [programNotes, setProgramNotes] = useState(piece?.programNotes ?? '');
  const [programNotesUrl, setProgramNotesUrl] = useState(piece?.programNotesUrl ?? '');
  const [imslpUrl, setImslpUrl] = useState(piece?.imslpUrl ?? '');
  const [videoUrl, setVideoUrl] = useState(piece?.videoUrl ?? '');
  const [audioUrl, setAudioUrl] = useState(piece?.audioUrl ?? '');
  const [partsSharedUrl, setPartsSharedUrl] = useState(piece?.partsSharedUrl ?? '');
  const [partsUrl, setPartsUrl] = useState(piece?.partsUrl ?? '');
  const [partsLinks, setPartsLinks] = useState<PiecePartLink[]>(piece?.partsLinks ?? []);
  const [partKeys, setPartKeys] = useState<number[]>(() => (piece?.partsLinks ?? []).map((_, i) => i + 1000));
  const rowSeq = useRef(2000);
  const [notes, setNotes] = useState(piece?.notes ?? '');
  // Union of the piece's own eventIds and any concert that already lists this
  // piece (linked from the concert view), so both show as checked.
  const [eventIds, setEventIds] = useState<string[]>(() => (piece ? programmedFor(piece, events) : []));
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(
    !!(piece && (piece.fullTitle || piece.catalogNumber || piece.year || piece.composerDates)),
  );

  const linkableEvents = useMemo(
    () => events
      .filter(e => e.ensembleIds.some(id => ensembleIds.includes(id)) && (e.type === 'Concert' || e.type === 'Event'))
      .sort(upcomingFirst(todayStr())),
    [events, ensembleIds],
  );
  // The list folds after four like the concert cards. A concert that was
  // ticked at any point while the form is open stays in view folded, so a
  // programmed concert is never hidden and unticking one does not make its
  // row vanish under the pointer.
  const [eventsOpen, setEventsOpen] = useState(false);
  const [pinnedEventIds, setPinnedEventIds] = useState(() => new Set(eventIds));
  const foldedEventIds = new Set(cardPieces(linkableEvents, false).map(e => e.id));
  const inFold = (e: CalendarEvent) => foldedEventIds.has(e.id) || pinnedEventIds.has(e.id);
  const eventsFoldHides = linkableEvents.filter(e => !inFold(e)).length;
  const shownEvents = eventsOpen ? linkableEvents : linkableEvents.filter(inFold);

  function toggleEvent(id: string) {
    setEventIds(ids => ids.includes(id) ? ids.filter(x => x !== id) : [...ids, id]);
    setPinnedEventIds(pinned => pinned.has(id) ? pinned : new Set(pinned).add(id));
  }

  /** Seating charts this piece could use as its own personnel: every chart
   *  belonging to an ensemble that plays it. A chart another work already
   *  uses is still offered — several works can share one reduced orchestra,
   *  and ticking it here adds this piece rather than taking it from them. */
  const linkableCharts = useMemo(
    () => charts
      .filter(c => ensembleIds.includes(c.ensembleId))
      .sort((a, b) => (b.date ?? '').localeCompare(a.date ?? '') || b.createdAt - a.createdAt),
    [charts, ensembleIds],
  );
  /** The concert a chart is attached to, which is what tells this year's
   *  personnel apart from the same work's chart two seasons ago. */
  const chartConcert = (chartId: string) =>
    events.find(e => (e.seatingChartIds ?? []).includes(chartId));
  function toggleRosterChart(id: string) {
    setRosterChartIds(ids => ids.includes(id) ? ids.filter(x => x !== id) : [...ids, id]);
  }
  // Movements
  function addMovement() {
    setMovements(ms => [...ms, { title: '' }]);
    setMovementKeys(ks => [...ks, rowSeq.current++]);
  }
  function updateMovement(i: number, field: 'title' | 'duration', val: string) {
    setMovements(ms => ms.map((m, idx) =>
      idx === i
        ? { ...m, [field]: field === 'duration' ? (val ? Number(val) : undefined) : val }
        : m,
    ));
  }
  function removeMovement(i: number) {
    setMovements(ms => ms.filter((_, idx) => idx !== i));
    setMovementKeys(ks => ks.filter((_, idx) => idx !== i));
  }

  function pendingMovements(): { movements: PieceMovement[]; keys: number[] } {
    if (!mvtDrag || mvtDrag.from === mvtDrag.to) return { movements, keys: movementKeys };
    const nextM = [...movements];
    const nextK = [...movementKeys];
    const [m] = nextM.splice(mvtDrag.from, 1);
    const [k] = nextK.splice(mvtDrag.from, 1);
    nextM.splice(mvtDrag.to, 0, m);
    nextK.splice(mvtDrag.to, 0, k);
    return { movements: nextM, keys: nextK };
  }

  function onMvtGripDown(e: React.PointerEvent<HTMLButtonElement>, displayIndex: number) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setMvtDrag({ from: displayIndex, to: displayIndex });
  }

  function onMvtGripMove(e: React.PointerEvent<HTMLButtonElement>) {
    if (!mvtDrag) return;
    const rows = Array.from(
      mvtListRef.current?.querySelectorAll<HTMLElement>('[data-mvt-row]') ?? [],
    );
    let to = rows.length - 1;
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i].getBoundingClientRect();
      if (e.clientY < r.top + r.height / 2) { to = i; break; }
    }
    if (to !== mvtDrag.to) setMvtDrag(d => (d ? { ...d, to } : d));
  }

  function onMvtGripUp() {
    if (!mvtDrag) return;
    if (mvtDrag.from !== mvtDrag.to) {
      const pending = pendingMovements();
      setMovements(pending.movements);
      setMovementKeys(pending.keys);
    }
    setMvtDrag(null);
  }

  function moveMovement(i: number, delta: number) {
    const j = i + delta;
    if (j < 0 || j >= movements.length) return;
    const nextM = [...movements];
    const nextK = [...movementKeys];
    [nextM[i], nextM[j]] = [nextM[j], nextM[i]];
    [nextK[i], nextK[j]] = [nextK[j], nextK[i]];
    setMovements(nextM);
    setMovementKeys(nextK);
  }

  // Per-instrument parts
  function addPartLink() {
    setPartsLinks(ls => [...ls, { instrument: '', url: '' }]);
    setPartKeys(ks => [...ks, rowSeq.current++]);
  }
  function updatePartLink(i: number, field: 'instrument' | 'url', val: string) {
    setPartsLinks(ls => ls.map((l, idx) => idx === i ? { ...l, [field]: val } : l));
  }
  function removePartLink(i: number) {
    setPartsLinks(ls => ls.filter((_, idx) => idx !== i));
    setPartKeys(ks => ks.filter((_, idx) => idx !== i));
  }

  function addSoloist() {
    setSoloists(ls => [...ls, { name: '', instrument: '' }]);
    setSoloistKeys(ks => [...ks, rowSeq.current++]);
  }
  function updateSoloist(i: number, field: 'name' | 'instrument', val: string) {
    setSoloists(ls => ls.map((l, idx) => idx === i ? { ...l, [field]: val } : l));
  }
  function removeSoloist(i: number) {
    setSoloists(ls => ls.filter((_, idx) => idx !== i));
    setSoloistKeys(ks => ks.filter((_, idx) => idx !== i));
  }

  function buildData(): Omit<RepertoirePiece, 'id'> {
    const cleanSoloists = soloists
      .map(x => ({ name: x.name.trim(), instrument: x.instrument.trim() }))
      .filter(x => x.name || x.instrument);
    const cleanMovements = movements.filter(m => m.title.trim());
    const cleanParts = partsLinks.filter(l => l.instrument.trim() && l.url.trim());
    return {
      ensembleId: ensembleIds[0],   // keep the legacy field pointing at the primary
      ensembleIds,
      title: title.trim(),
      fullTitle: fullTitle.trim() || undefined,
      composer: composer.trim() || undefined,
      composerDates: composerDates.trim() || undefined,
      arranger: arranger.trim() || undefined,
      catalogNumber: catalogNumber.trim() || undefined,
      year: year.trim() || undefined,
      instrumentation: instrumentation.trim() || undefined,
      percussion: percussion.trim() || undefined,
      duration: duration ? Number(duration) : undefined,
      movements: cleanMovements.length ? cleanMovements : undefined,
      // The first soloist also fills the legacy pair, for older readers;
      // an empty list sends undefined for all three, which the hook deletes.
      soloists: cleanSoloists.length ? cleanSoloists : undefined,
      soloistName: cleanSoloists[0]?.name || undefined,
      soloistInstrument: cleanSoloists[0]?.instrument || undefined,
      programNotes: programNotes.trim() || undefined,
      programNotesUrl: programNotesUrl.trim() || undefined,
      imslpUrl: imslpUrl.trim() || undefined,
      videoUrl: videoUrl.trim() || undefined,
      audioUrl: audioUrl.trim() || undefined,
      partsSharedUrl: partsSharedUrl.trim() || undefined,
      partsUrl: partsUrl.trim() || undefined,
      partsLinks: cleanParts.length ? cleanParts : undefined,
      notes: notes.trim() || undefined,
      eventIds: eventIds.length ? eventIds : undefined,
      order: piece?.order ?? nextOrder,
    };
  }

  async function handleSave() {
    if (!title.trim() || ensembleIds.length === 0) return;
    setSaving(true);
    setSaveError('');
    try {
      await Promise.race([
        onSave(buildData(), rosterChartIds),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('Save timed out — check your connection')), 15_000)
        ),
      ]);
      onBack();
    } catch (err) {
      setSaving(false);
      setSaveError(plainError(err, 'Not saved. Check your connection, then try again.'));
    }
  }

  async function handleDelete() {
    if (!onDelete) return;
    setSaving(true);
    if (__ORG_PERSONNEL__) {
      // A refused delete (#office-guards) says why, under the form.
      try { await onDelete(); } catch (e) {
        setSaving(false);
        setSaveError(plainError(e, 'Could not delete the piece. Try again.'));
        return;
      }
    } else await onDelete();
    onBack();
  }

  const canSave = title.trim() && ensembleIds.length > 0;

  const label = piece ? 'Edit Piece' : 'New Piece';
  const inner = (
    <>
        {__ORG_PERSONNEL__ ? (
          <>
            <div className="dir-assign-page-top">
              <button type="button" className="dir-drawer-back" onClick={leave}>
                <ChevronLeft size={16} /> Back
              </button>
            </div>
            <header className="dir-assign-page-head">
              <div className="dir-assign-page-title">{label}</div>
            </header>
          </>
        ) : (
          <>
            <div className="dir-drawer-handle" />
            <div className="dir-drawer-header">
              <span className="dir-drawer-title">{label}</span>
              <button className="dir-drawer-close" onClick={onBack} aria-label="Close">×</button>
            </div>
          </>
        )}

        <div className={__ORG_PERSONNEL__ ? 'dir-page-body' : 'dir-drawer-body'}>
          {piece && <EditedByLine updatedAt={piece.updatedAt} updatedBy={piece.updatedBy} />}

          {!lockedEnsembleId && (
            <div className="dir-field">
              <label className="dir-label">Ensembles *</label>
              <GroupPicker
                ensembles={ensembles}
                value={ensembleIds}
                onChange={setEnsembleIds}
                label="Ensembles that play this piece"
              />
              <div className="dir-field-hint">{__ORG_PERSONNEL__ ? 'Pick every ensemble that plays this piece.' : 'Pick every ensemble that plays this piece — e.g. Wind Ensemble + Symphony + Choir.'}</div>
            </div>
          )}

          <div className="dir-field">
            <label className="dir-label">Title *</label>
            <LineBox className="dir-input" value={title} onChange={e => setTitle(e.target.value)} placeholder="Working title e.g. Symphony No. 5" />
          </div>

          <div className="dir-field-row">
            <div className="dir-field">
              <label className="dir-label">Composer</label>
              <LineBox className="dir-input" value={composer} onChange={e => setComposer(e.target.value)} placeholder="e.g. Beethoven" />
            </div>
            <div className="dir-field" style={{ flex: '0 0 128px' }}>
              <label className="dir-label">Dates</label>
              <LineBox className="dir-input" value={composerDates} onChange={e => setComposerDates(e.target.value)} placeholder="1770–1827" />
            </div>
          </div>

          <div className="dir-field">
            <label className="dir-label">Arranger</label>
            <LineBox className="dir-input" value={arranger} onChange={e => setArranger(e.target.value)} placeholder="optional" />
          </div>

          <button
            className="dir-section-toggle"
            onClick={() => setShowAdvanced(s => !s)}
            type="button"
          >
            {showAdvanced ? '▾' : '▸'} Catalog / formal title
          </button>

          {showAdvanced && (
            <>
              <div className="dir-field">
                <label className="dir-label">Full formal title</label>
                <LineBox className="dir-input" value={fullTitle} onChange={e => setFullTitle(e.target.value)} placeholder="e.g. Symphony No. 5 in C minor, Op. 67" />
              </div>
              <div className="dir-field-row">
                <div className="dir-field">
                  <label className="dir-label">Catalog / opus</label>
                  <LineBox className="dir-input" value={catalogNumber} onChange={e => setCatalogNumber(e.target.value)} placeholder="Op. 67 / BWV 1068 / K. 550" />
                </div>
                <div className="dir-field" style={{ flex: '0 0 96px' }}>
                  <label className="dir-label">Year</label>
                  <LineBox className="dir-input" value={year} onChange={e => setYear(e.target.value)} placeholder="1807–08" />
                </div>
              </div>
            </>
          )}

          <div className="dir-form-section-label">Performance</div>

          <div className="dir-field">
            <label className="dir-label">Instrumentation <span className="dir-label-hint">{__ORG_PERSONNEL__ ? 'winds, brass, percussion, strings' : 'Daniels format'}</span></label>
            <LineBox className="dir-input" value={instrumentation} onChange={e => setInstrumentation(e.target.value)} placeholder="3[1.2.pic] 2 2 2 — 4 2 3 1 — tmp+3 — hp — str" />
          </div>

          <div className="dir-field">
            <label className="dir-label">Percussion <span className="dir-label-hint">specific instruments</span></label>
            <LineBox className="dir-input" value={percussion} onChange={e => setPercussion(e.target.value)} placeholder="Snare Drum, Bass Drum, Cymbals, Triangle, Glockenspiel" />
          </div>

          <div className="dir-field" style={{ flex: '0 0 120px' }}>
            <label className="dir-label">Duration (min)</label>
            <input className="dir-input" type="number" min="1" max="200" value={duration} onChange={e => setDuration(e.target.value)} placeholder="e.g. 33" />
          </div>

          <div className="dir-field">
            <div className="dir-label-row">
              <label className="dir-label">Movements</label>
              <button className="dir-link-btn" onClick={addMovement} type="button">+ Add</button>
            </div>
            {movements.length === 0 ? (
              <div className="dir-empty-inline">No movements added yet.</div>
            ) : (
              (() => {
                const pending = pendingMovements();
                const display = pending.movements;
                const keys = pending.keys;
                const srcIndex = (displayI: number) => {
                  if (!mvtDrag) return displayI;
                  const order = movements.map((_, idx) => idx);
                  const [moved] = order.splice(mvtDrag.from, 1);
                  order.splice(mvtDrag.to, 0, moved);
                  return order[displayI];
                };
                return (
              <div className="dir-movements-list" ref={mvtListRef}>
                {display.map((m, i) => {
                  const src = srcIndex(i);
                  return (
                  <div
                    key={keys[i] ?? i}
                    data-mvt-row
                    className={`dir-movement-row${mvtDrag && mvtDrag.to === i ? ' dragging' : ''}`}
                  >
                    <button
                      type="button"
                      className="dir-piece-grip"
                      aria-label={`Reorder movement ${i + 1} — drag, or use arrow keys`}
                      onPointerDown={e => onMvtGripDown(e, i)}
                      onPointerMove={onMvtGripMove}
                      onPointerUp={onMvtGripUp}
                      onPointerCancel={() => setMvtDrag(null)}
                      onKeyDown={e => {
                        if (e.key === 'ArrowUp') { e.preventDefault(); moveMovement(src, -1); }
                        if (e.key === 'ArrowDown') { e.preventDefault(); moveMovement(src, 1); }
                      }}
                    >
                      <GripVertical size={16} />
                    </button>
                    <LineBox
                      className="dir-input dir-movement-title"
                      placeholder={`Movement ${i + 1} title`}
                      value={m.title}
                      onChange={e => updateMovement(src, 'title', e.target.value)}
                    />
                    <input
                      className="dir-input dir-movement-dur"
                      type="number"
                      min="1"
                      placeholder="min"
                      value={m.duration ?? ''}
                      onChange={e => updateMovement(src, 'duration', e.target.value)}
                    />
                    <button className="dir-icon-btn" onClick={() => removeMovement(src)} type="button" aria-label="Remove">
                      <Trash2 size={14} />
                    </button>
                  </div>
                  );
                })}
              </div>
                );
              })()
            )}
          </div>

          <div className="dir-field">
            <div className="dir-label-row">
              <label className="dir-label">Soloists</label>
              <button className="dir-link-btn" onClick={addSoloist} type="button">+ Add soloist</button>
            </div>
            {soloists.length > 0 && (
              <div className="dir-parts-list">
                {soloists.map((l, i) => (
                  <div key={soloistKeys[i] ?? i} className="dir-part-row">
                    <LineBox
                      className="dir-input dir-part-url"
                      placeholder="Name as printed on the program"
                      aria-label={`Soloist ${i + 1} name`}
                      value={l.name}
                      onChange={e => updateSoloist(i, 'name', e.target.value)}
                    />
                    <LineBox
                      className="dir-input dir-part-instr"
                      placeholder="e.g. violin, piano"
                      aria-label={`Soloist ${i + 1} instrument`}
                      value={l.instrument}
                      onChange={e => updateSoloist(i, 'instrument', e.target.value)}
                    />
                    <button className="dir-icon-btn" onClick={() => removeSoloist(i)} type="button" aria-label={`Remove soloist ${i + 1}`}>
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
          <div className="dir-field-hint" style={{ marginTop: -6 }}>
            Shown on the public concert program whenever this piece is programmed.
          </div>

          <div className="dir-form-section-label">Links</div>

          <div className="dir-field">
            <label className="dir-label">IMSLP</label>
            <LineBox className="dir-input" value={imslpUrl} onChange={e => setImslpUrl(e.target.value)} placeholder="https://imslp.org/wiki/…" inputMode="url" spellCheck={false} />
          </div>

          <div className="dir-field">
            <label className="dir-label">Video (YouTube / recording)</label>
            <LineBox className="dir-input" value={videoUrl} onChange={e => setVideoUrl(e.target.value)} placeholder="https://youtube.com/watch?v=…" inputMode="url" spellCheck={false} />
          </div>

          <div className="dir-field">
            <label className="dir-label">Audio</label>
            <LineBox className="dir-input" value={audioUrl} onChange={e => setAudioUrl(e.target.value)} placeholder="Spotify / other audio link" inputMode="url" spellCheck={false} />
          </div>

          <div className="dir-field">
            <label className="dir-label">Program notes (link)</label>
            <LineBox className="dir-input" value={programNotesUrl} onChange={e => setProgramNotesUrl(e.target.value)} placeholder="Link to external program notes" inputMode="url" spellCheck={false} />
          </div>

          <div className="dir-form-section-label">Program notes</div>

          <div className="dir-field">
            <RichTextArea
              value={programNotes}
              onChange={setProgramNotes}
              rows={3}
              placeholder={__ORG_PERSONNEL__ ? '2 or 3 sentences for the concert program' : '2–3 sentences for the concert program (or leave for AI to fill)'}
            />
          </div>

          <div className="dir-form-section-label">Parts</div>

          {/* Personnel builds: parts reach a player through Posted parts only,
              each player their own (memberParts, behind the memberPart guard).
              No link can be added to a piece. A piece saved with a link still
              shows the three fields, with why to clear them, so the office can
              take it off; nothing else is done with it. */}
          {__ORG_PERSONNEL__ ? <>
            {piece?.memberParts?.length ? <PostedParts parts={piece.memberParts} title={piece.title} /> : null}
            {partsSharedUrl || partsUrl || partsLinks.length ? (
              <div className="dir-signup-warn" role="alert">
                Players can open these links. Clear them and post parts through the Hub instead.
              </div>
            ) : null}
          </> : null}
          {__ORG_PERSONNEL__ && !(piece?.partsSharedUrl || piece?.partsUrl || piece?.partsLinks?.length) ? null : <div className={__ORG_PERSONNEL__ ? 'dir-field dir-part-link' : 'dir-field'}>
            <label className="dir-label">Shared folder / all-parts link</label>
            <LineBox className="dir-input" value={partsSharedUrl} onChange={e => setPartsSharedUrl(e.target.value)} placeholder="Google Drive folder or IMSLP parts page" inputMode="url" spellCheck={false} />
          </div>}

          {__ORG_PERSONNEL__ && !(piece?.partsSharedUrl || piece?.partsUrl || piece?.partsLinks?.length) ? null : <div className={__ORG_PERSONNEL__ ? 'dir-field dir-part-link' : 'dir-field'}>
            <label className="dir-label">Legacy single parts link</label>
            <LineBox className="dir-input" value={partsUrl} onChange={e => setPartsUrl(e.target.value)} placeholder={__ORG_PERSONNEL__ ? 'Optional. Use per-instrument links below instead.' : '(optional — use per-instrument links below instead)'} inputMode="url" spellCheck={false} />
          </div>}

          {__ORG_PERSONNEL__ && !(piece?.partsSharedUrl || piece?.partsUrl || piece?.partsLinks?.length) ? null : <div className={__ORG_PERSONNEL__ ? 'dir-field dir-part-link' : 'dir-field'}>
            <div className="dir-label-row">
              <label className="dir-label">Per-instrument parts</label>
              <button className="dir-link-btn" onClick={addPartLink} type="button">+ Add</button>
            </div>
            {partsLinks.length === 0 ? (
              <div className="dir-empty-inline">{__ORG_PERSONNEL__ ? 'No per-instrument links yet. Players see their own part automatically when added.' : 'No per-instrument links yet. Musicians see their own part automatically when added.'}</div>
            ) : (
              <div className="dir-parts-list">
                {partsLinks.map((l, i) => (
                  <div key={partKeys[i] ?? i} className="dir-part-row">
                    <LineBox
                      className="dir-input dir-part-instr"
                      placeholder="Instrument e.g. Violin I"
                      value={l.instrument}
                      onChange={e => updatePartLink(i, 'instrument', e.target.value)}
                    />
                    <LineBox
                      className="dir-input dir-part-url"
                      placeholder="URL"
                      value={l.url}
                      onChange={e => updatePartLink(i, 'url', e.target.value)}
                      inputMode="url"
                      spellCheck={false}
                    />
                    <button className="dir-icon-btn" onClick={() => removePartLink(i)} type="button" aria-label="Remove">
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>}

          <div className="dir-field">
            <label className="dir-label">{__ORG_PERSONNEL__ ? 'Notes for players' : 'Director notes'}</label>
            {__ORG_PERSONNEL__ ? <>
              <RichTextArea value={notes} onChange={setNotes} rows={2} placeholder="Edition, cuts, bowings, etc." />
              <div className="dir-field-hint">Anyone with the link can read these on the piece's page. The player page does not show them.</div>
            </> : <RichTextArea value={notes} onChange={setNotes} rows={2} placeholder="Edition, cuts, bowings, etc." />}
          </div>

          <div className="dir-form-section-label">Programmed for</div>

          {linkableEvents.length === 0 ? (
            <div className="dir-empty-inline">No concerts / events for this ensemble yet.</div>
          ) : (
            <>
              <ul className="dir-programmed-list">
                {shownEvents.map(ev => (
                  <li key={ev.id}>
                    <label className="dir-programmed-row tick-row">
                      <input type="checkbox" className="tick" checked={eventIds.includes(ev.id)} onChange={() => toggleEvent(ev.id)} />
                      <span>
                        <span className="dir-programmed-title">{ev.title || ev.type}</span>
                        <span className="dir-programmed-when">
                          {'\u00a0· '}{parseDate(ev.date).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}
                          {ev.startTime ? `, ${formatTime(ev.startTime)}` : ''}
                        </span>
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
              {eventsFoldHides > 0 && (
                <button type="button" className="dir-event-pieces-more" aria-expanded={eventsOpen} onClick={() => setEventsOpen(o => !o)}>
                  {eventsOpen ? 'See less' : `See ${eventsFoldHides} more`}
                  <ChevronDown size={14} className={eventsOpen ? 'open' : undefined} aria-hidden />
                </button>
              )}
            </>
          )}

          {/* Who played THIS work (#piece-rosters) — the winds for the Mozart,
              the chamber players out of the full orchestra. Ticking a chart
              here prints it as its own roster page in the concert program,
              headed by the piece, beside the ensemble's own page.

              Nothing ticked is the NORMAL case and the one the copy leads
              with: the work prints under the concert's own roster, which is
              chosen once on the concert. This section is only for the works
              that differ from it. */}
          {/* No Seating on personnel builds: each of the three children folds out. */}
          {__ORG_PERSONNEL__ ? null : <div className="dir-form-section-label">Roster for this piece</div>}
          {__ORG_PERSONNEL__ ? null : <div className="dir-field-hint" style={{ marginBottom: 6 }}>
            Leave every box clear and this work prints under the concert's roster,
            like everything else on the program. Tick a chart only when fewer — or
            different — players perform this one.
          </div>}
          {__ORG_PERSONNEL__ ? null : linkableCharts.length === 0 ? (
            <div className="dir-empty-inline">
              No seating charts yet for {ensembleIds.length === 1 ? 'this ensemble' : 'these ensembles'}.
              Make one under the ensemble's Seating — seat just the players this work
              uses — then come back. Until then it prints under the concert's roster.
            </div>
          ) : (
            <>
              <div className="dir-checklist">
                {linkableCharts.map(c => {
                  const concert = chartConcert(c.id);
                  return (
                    <label key={c.id} className="dir-check-row">
                      <input
                        type="checkbox" className="tick"
                        checked={rosterChartIds.includes(c.id)}
                        onChange={() => toggleRosterChart(c.id)}
                      />
                      <span>
                        {c.title || 'Seating'}
                        {ensembles.find(e => e.id === c.ensembleId)?.name
                          ? `\u00a0· ${ensembles.find(e => e.id === c.ensembleId)?.name}` : ''}
                        {/* The concert, not just the date: two charts for this
                            same work are two different years, and the concert
                            each is attached to is what tells them apart. */}
                        {concert
                          ? `\u00a0· ${concert.title || concert.type} ${parseDate(concert.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`
                          : c.date ? `\u00a0· ${c.date}` : ''}
                      </span>
                    </label>
                  );
                })}
              </div>
              <div className="dir-field-hint" style={{ marginTop: 4 }}>
                Prints as a roster page under this work's title. A chart other works
                also use is fine — ticking it here adds this piece, it does not take
                the chart from them. Playing this work at more than one concert? Tick
                each concert's chart; every program prints its own.
              </div>
            </>
          )}

          {piece && onDelete && (
            confirmDelete ? (
              <div style={__ORG_PERSONNEL__ ? { display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' } : { display: 'flex', gap: 8, marginTop: 8 }}>
                {__ORG_PERSONNEL__ ? <>
                  <div className="dir-field-hint" role="alert" style={{ flexBasis: '100%', margin: 0 }}>{deleteWarning(piece, callsUsingPiece(piece, events))}</div>
                  {callsUsingPiece(piece, events).length ? null : <button className="dir-btn dir-btn-danger" style={{ flex: 1 }} onClick={handleDelete} disabled={saving}>Confirm Delete</button>}
                </> : <button className="dir-btn dir-btn-danger" style={{ flex: 1 }} onClick={handleDelete} disabled={saving}>Confirm Delete</button>}
                <button className="dir-btn dir-btn-ghost" onClick={() => setConfirmDelete(false)}>Cancel</button>
              </div>
            ) : (
              <button className="dir-btn dir-btn-danger" style={{ marginTop: 8 }} onClick={() => setConfirmDelete(true)}>Delete</button>
            )
          )}
        </div>

        {saveError && (
          <div style={{ padding: '4px 16px 0', fontSize: 13, color: 'var(--dir-danger)' }}>{saveError}</div>
        )}
        <div className={__ORG_PERSONNEL__ ? 'dir-assign-form-footer' : 'dir-drawer-footer'}>
          <button className="dir-btn dir-btn-ghost" onClick={__ORG_PERSONNEL__ ? leave : onBack}>Cancel</button>
          <button className="dir-btn dir-btn-primary" onClick={handleSave} disabled={saving || !canSave}>
            {saving ? 'Saving…' : 'Save'}
          </button>
        </div>
    </>
  );

  // AISO: a PAGE, not a drawer (Grant, 2026-12-02), the same shape as the
  // assignment editor (#assignment-page). NWSA keeps the side drawer
  // (Grant, 2026-12-04). Esc and the phone's Back close both through useModalA11y.
  return __ORG_PERSONNEL__ ? (
    <div className="dir-tab-page dir-assign-page dir-assign-form-page" role="region" aria-label={label} tabIndex={-1} ref={panelRef} onInput={e => { e.currentTarget.dataset.typed = '1'; }}>
      <div>{inner}</div>
    </div>
  ) : (
    <div className="dir-drawer-overlay" {...backdropClose(onBack)}>
      <div className="dir-drawer" role="dialog" aria-modal="true" aria-label={label} tabIndex={-1} ref={panelRef}>
        {inner}
      </div>
    </div>
  );
}

/** A concert's pieces in its own program order (pieceIds), any it does not
 *  list after them in library order. */
function inProgramOrder(ps: RepertoirePiece[], c: CalendarEvent): RepertoirePiece[] {
  const at = (p: RepertoirePiece) => { const i = (c.pieceIds ?? []).indexOf(p.id); return i < 0 ? Infinity : i; };
  return [...ps].sort((a, b) => at(a) - at(b));
}

/** Personnel builds (#office-guards): a piece on any call, past ones
 *  included, is not deleted; the sentence says where it is. Otherwise what
 *  deleting it leaves behind. Its posted part files stay in Storage on
 *  purpose: only staff can read them, and the parts upload owns them. */
function deleteWarning(piece: RepertoirePiece, calls: CalendarEvent[]): string {
  if (calls.length) {
    const named = calls.slice(0, 3).map(c => `${c.title || c.type}, ${parseDate(c.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`);
    const more = calls.length > 3 ? ` and ${calls.length - 3} more` : '';
    return `This piece is on ${named.join('; ')}${more}. Take it off ${calls.length === 1 ? 'that program' : 'those programs'} first, then delete it.`;
  }
  const parts = piece.memberParts?.length ?? 0;
  return parts
    ? `Delete this piece? It is on no call, so no player sees it. Its ${parts} posted part files are not deleted.`
    : 'Delete this piece? It is on no call, so no player sees it.';
}

/** Personnel builds only (rendered under __ORG_PERSONNEL__; the school's build
 *  drops it). The parts the Bottega ingest posted (members/parts/<pieceId>/), score first.
 *  Read-only: the ingest is the only writer. Staff may read them (storage.rules). */
function PostedParts({ parts, title }: { parts: NonNullable<RepertoirePiece['memberParts']>; title: string }) {
  const [err, setErr] = useState('');
  // `marks`: staff write on a part too, and their marks are their own, kept
  // under their own account (#reader-markings), never a player's.
  const [reading, setReading] = useState<{ bytes: Uint8Array; label: string; opener: HTMLElement; path: string; marks?: ReaderMarks; title?: string } | null>(null);
  // An Owner, Admin or Librarian also writes the part's Orchestra layer (#reader-layers), which every player with that part sees once it is sent.
  const me = useCurrentDirector();
  // The Executive Director reads and writes nothing, so the reader opens view only, as a player's study score does (#executive-view).
  const views = looksOnly(me);
  // The Setlist and Score buttons (#same-reader), personnel builds only: the school's build folds this away.
  // eslint-disable-next-line react-hooks/rules-of-hooks -- a build-time constant: the same branch every render
  const setAndScore = __ORG_PERSONNEL__ ? useSetAndScore() : undefined;
  async function open(path: string, label: string, opener: HTMLElement) {
    setErr('');
    try {
      if (!storage || !loadReader) throw new Error('no storage');
      // The reader's code loads with the part, so a failure says so here
      // rather than on a crash screen.
      const [blob] = await Promise.all([getBlob(storageRef(storage, path)), loadReader()]);
      const bytes = new Uint8Array(await blob.arrayBuffer());
      const uid = auth?.currentUser?.uid;
      const layer = uid && writesOrchestraLayer(me) ? { kind: 'o' as const, by: staffOwnerId(uid), name: me?.name && !me.name.includes('@') ? me.name : '' } : undefined; // never an email: every player reads this name
      setReading({ bytes, label, opener, path, marks: uid && !views ? { ownerId: staffOwnerId(uid), parts: wholePart(path, await sha256Hex(bytes)), layer } : undefined });
    } catch {
      setErr('Could not open that part. Check your connection and try again.');
    }
  }
  const sorted = __ORG_PERSONNEL__ ? partsInScoreOrder(parts) : [...parts].sort((a, b) => (a.role === 'score' ? 0 : 1) - (b.role === 'score' ? 0 : 1));
  return (
    <div className="dir-field">
      <label className="dir-label">Posted parts <span className="dir-label-hint">{parts.length} files, players only</span></label>
      {/* Above the list and in view wherever it is scrolled: under forty parts it was off the screen. */}
      {err && <div className="dir-sc-error" role="alert" style={{ position: 'sticky', top: 8, zIndex: 1 }}>{err}</div>}
      <ul className={__ORG_PERSONNEL__ ? 'dir-posted-parts dir-posted-list' : 'dir-posted-parts'}>
        {sorted.map(p => (
          <li key={p.path} {...(__ORG_PERSONNEL__ ? { className: 'dir-posted-part' } : {})}>
            <button type="button" className={__ORG_PERSONNEL__ ? 'dir-posted-part-open' : 'dir-link-btn'} onClick={e => { void open(p.path, p.label, e.currentTarget); }}>{p.label}</button>{' '}{__ORG_PERSONNEL__ && ReplacePart && RenamePart ? <Suspense fallback={null}><RenamePart path={p.path} label={p.label} /><ReplacePart path={p.path} label={p.label} /></Suspense> : null}
          </li>
        ))}
      </ul>
      {/* Over everything, from <body>: this list sits inside a drawer or the
          piece page. The player sizes the reader's words use, set here. */}
      {reading && PartReader ? createPortal(
        <div style={{ '--m-13': '13px', '--m-15': '15px', '--m-22': '22px' } as React.CSSProperties}>
          <Suspense fallback={null}>
            <PartReader bytes={reading.bytes} title={__ORG_PERSONNEL__ && reading.title ? `${reading.title}: ${reading.label}` : `${title}: ${reading.label}`} fileName={__ORG_PERSONNEL__ && reading.title ? partFileName(reading.title, reading.label) : partFileName(title, reading.label)} opener={reading.opener} marks={reading.marks} viewOnly={views} onClose={() => setReading(null)}
              {...(__ORG_PERSONNEL__ && setAndScore && (reading.marks || views) ? {
                scoreFor: setAndScore.scoreFor,
                setlist: setAndScore.setlistFor(reading.path, reading.label, (path, label, pieceTitle) => {
                  // A fresh reader for the other piece (it is keyed by nothing here): close, then open.
                  const at = reading.opener;
                  setReading(null);
                  void open(path, label, at).then(() => setReading(r => (r ? { ...r, title: pieceTitle } : r)));
                }),
              } : {})}
              {...(__ORG_PERSONNEL__ && OfficeRehearsal ? { rehearsal: (rowOf: RowOf) => <Suspense fallback={null}><OfficeRehearsal rowOf={rowOf} /></Suspense> } : {})}
              {...(__ORG_PERSONNEL__ && OfficeParts && assignsParts(me) ? { assign: (path: string | undefined) => <Suspense fallback={null}><OfficeParts path={path} /></Suspense> } : {})} />
          </Suspense>
        </div>,
        document.body,
      ) : null}
    </div>
  );
}

/** Who passed the parts' proof check, in plain words (`partsProof`, written
 *  by the parts upload). A value it does not know is shown as it is. */
function proofWords(proof: string): string {
  return ({ 'autopilot-sweep': 'checked by the parts sweep', 'waived-by-grant': 'waived by Grant', unrecorded: 'not recorded' } as Record<string, string>)[proof] ?? proof;
}

/** Personnel builds only (rendered under __ORG_PERSONNEL__; the school's build
 *  drops it). Read-only piece page: what a musician sees, plus every posted part (staff
 *  may open any). Editing is behind the Edit button only. */
function PieceView({ piece, concerts, onEdit, onBack }: {
  piece: RepertoirePiece;
  concerts: CalendarEvent[];
  /** Absent for someone who only looks (#executive-view). */
  onEdit?: () => void;
  onBack: () => void;
}) {
  const panelRef = useModalA11y<HTMLDivElement>(onBack, true, { closeOnBack: true });
  const byline = [piece.composer, piece.arranger ? `arr. ${piece.arranger}` : ''].filter(Boolean).join('\u00a0· ');
  return (
    <div className="dir-drawer-overlay" {...backdropClose(onBack)}>
      <div className="dir-drawer" role="dialog" aria-modal="true" aria-label={piece.title} tabIndex={-1} ref={panelRef}>
        <div className="dir-drawer-handle" />
        <div className="dir-drawer-header">
          <span className="dir-drawer-title">{piece.title}</span>
          <ShareButton className="dir-link-btn" url={publicLink(`/piece/${piece.id}`)} title={piece.title} />
          {onEdit && <button className="dir-link-btn" onClick={onEdit} type="button">
            <Pencil size={14} style={{ verticalAlign: '-2px', marginRight: 4 }} />Edit
          </button>}
          <button className="dir-drawer-close" onClick={onBack} aria-label="Close">×</button>
        </div>
        <div className="dir-drawer-body">
          {byline && <p className="dir-piece-byline">{byline}{piece.duration ? ` · ${piece.duration} min` : ''}</p>}
          {concerts.length > 0 && (
            <p className="dir-piece-byline">{concerts.map(c => `${c.title || c.type}${__ORG_PERSONNEL__ ? '\u00a0' : ' '}· ${__ORG_PERSONNEL__ ? parseDate(c.date).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }).replace(/ /g, '\u00a0') : parseDate(c.date).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}`).join('; ')}</p>
          )}
          {piece.memberParts?.length
            ? <PostedParts parts={piece.memberParts} title={piece.title} />
            : <div className="dir-empty-inline">No parts posted yet.</div>}
          {__ORG_PERSONNEL__ && AddPart ? <Suspense fallback={null}><AddPart pieceId={piece.id} /></Suspense> : null}
          {piece.partsLicence || piece.partsProof ? (
            <p className="dir-piece-byline">License: {[piece.partsLicence?.status, piece.partsLicence?.credit, piece.partsProof && `proof ${proofWords(piece.partsProof)}`].filter(Boolean).join('\u00a0· ')}</p>
          ) : null}
        </div>
      </div>
    </div>
  );
}
