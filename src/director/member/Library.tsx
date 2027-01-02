import { LineBox } from '../../shared/LineBox';
import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { ScoreBooks } from './ScoreBooks';
import type { RowOf } from '../personnel/RehearsalPanel';
import { Check, ChevronRight, FileMusic, Library as LibraryIcon, Pencil, Plus, Printer, X } from 'lucide-react';
import { MAX_COMPOSER, MAX_FILE_BYTES, MAX_TAG, MAX_TAGS, MAX_TITLE, QUOTA_BYTES, cleanMeta, libraryPath, mb, searchLibrary, searchShelf, titleFromFileName, type LibraryFile } from '../../shared/library';
import { READER_FILE_BYTES } from '../../shared/readerLimits';
import { partRights } from '../../shared/partRights';
import { LIBRARY, deletePart, getPart, isUpdated, listParts, partFileName, putPart, sha256Hex } from './partStore';
import { partWords, staffOwnerId, wholePart, type LayerSeat, type ReaderMarks } from './partPages';
import { useModalA11y } from '../../shared/useModalA11y';
import { audioPath, type Recording } from '../../shared/libraryAudio';
import { watchRecordings } from './audioStore';
import { LibraryRefused, callBytes, fetchFile, importPdf, removeFile, saveMeta, tooBig, watchLibrary, type LibraryLists } from './libraryStore';
import { Setlists, type Book, type HubPart } from './Setlists';
import type { ScoreDoor } from './StudyView';
import { Offers, SendForm } from './LibrarySend';
import { Scan } from './LibraryScan';
import { useRepertoire } from '../hooks/useRepertoire';
import { useEvents } from '../hooks/useEvents';
import { shelfGroups, shelfPrograms, type ShelfProgram } from './shelfOrder';
import { orgClock } from '../../shared/memberView';
import { fmtShortDate } from '../../shared/dates';
import { ORG } from '../../org';
import type { RepertoirePiece } from '../types';
import { partsInScoreOrder } from '../scoreOrder';
import { useCurrentDirector } from '../currentDirector';
import { assignsParts, writesOrchestraLayer } from '../scopedRoles';
import { getBlob, ref as storageRef } from 'firebase/storage';
import { storage } from '../firebaseAuth';
import { isSha256, pageBundlePath, unpackPages, type PageImage, type PageSize } from '../../shared/pageBundle';
import './member.css';
import { ask } from '../../shared/overlayBack';

/**
 * My library (#reader-library, personnel orgs only; docs/reader-library.md):
 * a signed-in person's own PDFs, beside the parts the orchestra hands out.
 * `owner` is whose it is, the same id their marks are kept under (a player's
 * roster id, or `staff:<uid>`); `uid` is the account the copies on this
 * device are kept for.
 *
 * It opens a file in the Hub's one reader (PartReader), with that person's
 * own marks, keyed by the file's Storage path so they are there on every
 * device. A file opened once is kept on the device (partStore), so it opens
 * again with no signal; sign-out deletes the copies with the Hub's parts.
 * The limits are the Hub's (`memberLibrary`, the rules): this screen only
 * says them.
 */

declare const __ORG_READER__: 'on' | 'read-only' | 'off';
/** The standalone reader (docs/fair-copy/reader-standalone.md): one person's library with no orchestra, so nothing is sent or received. Read bare at each use, so it folds out of an orchestra's build. */
declare const __ORG_STANDALONE__: boolean;
// The office's Assign panel in the reader (#office-assign), loaded when opened; never in the standalone reader.
const OfficeParts = __ORG_STANDALONE__ ? null : lazy(() => import('../personnel/OfficeParts'));
const OfficeRehearsal = __ORG_STANDALONE__ ? null : lazy(() => import('../personnel/RehearsalPanel'));
/** The reader is read-only for this orchestra (#reader-addon): pieces open and can be deleted; nothing is added or changed. The Hub refuses it too. */
const LOCKED = __ORG_READER__ === 'read-only';

const loadReader = () => import('./PartReader');
const PartReader = lazy(loadReader);

const NO_PARTS: readonly HubPart[] = [];
/** One piece and the parts the Hub hands out for it, as the office's library lists them. */
interface ShelfPiece { id: string; title: string; composer?: string; parts: readonly HubPart[]; /** The orchestra does not play it (RepertoirePiece.tacet). */ tacet?: boolean; /** Any part of it is hire material: no batch is printed (sectionPrint.ts refuses it too). */ hire?: boolean }
const NO_SHELF: readonly ShelfPiece[] = [];
const NO_PROGRAMS: readonly ShelfProgram[] = [];
/** Concert order or A to Z, remembered on this device. Private browsing may refuse it: then concert order. */
const ORDER_KEY = 'hub.libraryOrder';
const savedAz = () => { try { return localStorage.getItem(ORDER_KEY) === 'az'; } catch { return false; } };
// The shelf's concert order; the same listener the score books use. Folded away in the standalone reader, which has no
// concerts: useEvents brings the Hub's writes with it, and that build says no "Hub" (csp.selfcheck.mjs).
const useShelfPrograms: (pieces: RepertoirePiece[]) => readonly ShelfProgram[] = __ORG_STANDALONE__ ? () => NO_PROGRAMS : function useConcertPrograms(pieces) {
  const { events } = useEvents({ types: ['Concert'] });
  return useMemo(() => shelfPrograms(events, pieces, orgClock(ORG.timezone).today), [events, pieces]);
};
const NOT_KEPT = 'Not saved on this device, so it will need internet next time.';
// The standalone reader's words name no Hub (docs/fair-copy/reader-standalone.md).
const NO_ANSWER = __ORG_STANDALONE__ ? 'That did not go through. Check your internet and try again.' : 'The Hub did not answer. Check your internet and try again.';
const said = (err: unknown) => (err instanceof LibraryRefused ? err.message : NO_ANSWER);


export default function Library({ owner, uid, mutedStyle, hubParts = NO_PARTS, fetchHubPart, today, shelf = NO_SHELF, programs = NO_PROGRAMS, layerFor, handed, assign, scoreFor }: {
  owner: string; uid: string; mutedStyle?: CSSProperties;
  /** The shared layer this person may write on one of the Hub's parts, if any (#reader-layers): the office's
   *  Orchestra layer, a principal's or the concertmaster's Section layer. So the reader offers it here as it
   *  does everywhere else that part opens, by itself or inside a book (a setlist, a score book), part by part.
   *  The rules and the Hub decide at the Send; this only offers. */
  layerFor?: (path: string) => LayerSeat | undefined;
  /** A player's reader asks this once when a part's shared layers are refused (PartReader's `marks.handed`). */
  handed?: (path: string) => Promise<boolean>;
  /** The office's library only: every part the Hub hands out, by piece, to open and mark as their own. */
  shelf?: readonly ShelfPiece[];
  /** The concerts the shelf is ordered by (shelfOrder.ts), from LibrarySheet with `shelf`. */
  programs?: readonly ShelfProgram[];
  /** The office's Assign panel in the reader (#office-assign), from LibrarySheet only: never on the player page. */
  assign?: (path: string | undefined) => React.ReactNode;
  /** The score beside the part on the page (#one-destination), from LibrarySheet: the office reads every score. */
  scoreFor?: (path: string) => ScoreDoor | undefined;
  /** The Hub's parts this person may open, for a setlist, and how their bytes are fetched (the host's own guarded way). */
  hubParts?: readonly HubPart[]; fetchHubPart?: (part: HubPart) => Promise<Uint8Array>; today?: string;
}) {
  const muted: CSSProperties = mutedStyle ?? { fontSize: 'var(--m-15)', color: 'var(--dir-text-muted)' };
  const [lists, setLists] = useState<LibraryLists | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => watchLibrary(owner, l => { setLists(l); setFailed(false); }, () => setFailed(true)), [owner]);

  // Which files this device holds a copy of: the small records only, never the bytes.
  const [kept, setKept] = useState<ReadonlySet<string>>(new Set());
  const refreshKept = useCallback(() => { void listParts(uid, LIBRARY).then(p => setKept(new Set(p.map(x => x.path)))).catch(() => {}); }, [uid]);
  useEffect(refreshKept, [refreshKept]);

  const [query, setQuery] = useState('');
  const [error, setError] = useState('');
  /** What an upload that lost its connection left unsent, kept so Try again needs no second pick. */
  const [again, setAgain] = useState<File[]>([]);
  const [job, setJob] = useState<{ name: string; done: number } | null>(null);
  const [editing, setEditing] = useState('');
  const [opening, setOpening] = useState('');
  const [reading, setReading] = useState<(Omit<Book, 'marks'> & { marks?: Book['marks'] }) | null>(null);
  // One object per open book: a new marks object makes the reader listen afresh.
  const readerMarks = useMemo(() => (reading?.marks && handed ? { ...reading.marks, handed } : reading?.marks), [reading, handed]);
  /** A book carries its seats part by part, worked out once as it opens (so the marks object stays the same one):
   *  one for each part `layerFor` gives one, and none for the rest of it. A single part carries its own (`openHub`). */
  const seated = (m: ReaderMarks): ReaderMarks => {
    if (!layerFor) return m;
    const seats = new Map(m.parts.map(s => [s.path, layerFor(s.path)] as const));
    return { ...m, layerFor: path => seats.get(path) };
  };
  const read = (book: Book) => { refreshKept(); setReading({ ...book, marks: seated(book.marks) }); };
  /** The office's batch of marked parts (reader plan, Phase 6): the piece whose parts are being ticked, and the ticks. */
  const [batch, setBatch] = useState<{ id: string; paths: readonly string[] } | null>(null);
  const picker = useRef<HTMLInputElement>(null);

  const ready = useMemo(() => (lists?.files ?? []).filter(f => f.state === 'ready'), [lists]);
  const shown = useMemo(() => searchLibrary(ready, query), [ready, query]);
  // Recordings with any piece share the space (#reader-recordings). The standalone reader has none.
  // null: not known. Not listened to while the reader is open: every answer would draw it again (#reader-still).
  const [known, setKnown] = useState<Recording[] | null>(null);
  const recs = known ?? [], away = !!reading;
  useEffect(() => (__ORG_STANDALONE__ || away ? undefined : watchRecordings(owner, r => { if (r) setKnown(r); })), [owner, away]);
  const used = ready.reduce((n, f) => n + f.size + (f.audio ?? 0), 0) + recs.reduce((n, r) => n + r.size, 0);
  const pathOf = (f: LibraryFile) => libraryPath(owner, f.id);

  async function add(picked: File[]) {
    setError(''); setAgain([]);
    let last = '';
    for (const file of picked) {
      try {
        // Said before the file is read: a wrong pick may be far bigger than a score.
        if (file.size > (__ORG_STANDALONE__ ? READER_FILE_BYTES : MAX_FILE_BYTES)) throw new LibraryRefused(tooBig(file.size));
        setJob({ name: file.name, done: 0 });
        const bytes = new Uint8Array(await file.arrayBuffer());
        const title = titleFromFileName(file.name);
        const { fileId } = await importPdf(owner, bytes, { title, composer: '', tags: [], hire: false }, done => setJob({ name: file.name, done }));
        // The bytes are in hand, so this device keeps its copy now.
        await putPart(uid, { path: libraryPath(owner, fileId), label: title, pieceTitle: '', bytes }).catch(() => {});
        last = fileId;
      } catch (err) {
        setError(`${file.name}: ${said(err)}`);
        if (!(err instanceof LibraryRefused)) setAgain(picked.slice(picked.indexOf(file)));
        break;
      }
    }
    setJob(null);
    refreshKept();
    // One piece added: its details open, so the composer and tags go in while it is in mind.
    if (picked.length === 1 && last) setEditing(last);
  }

  /** The file's bytes: this device's copy when it is the same file, else from the Hub (and then kept). */
  async function bytesOf(f: LibraryFile): Promise<{ bytes: Uint8Array; unkept: boolean }> {
    const path = pathOf(f);
    const copy = await getPart(uid, path).catch(() => undefined);
    if (copy && (!f.sha256 || copy.sha256 === f.sha256)) return { bytes: copy.bytes, unkept: false };
    const bytes = await fetchFile(owner, f.id);
    let unkept = false;
    await putPart(uid, { path, label: f.title, pieceTitle: f.composer, bytes }).catch(() => { unkept = true; });
    return { bytes, unkept };
  }

  async function open(f: LibraryFile, opener: HTMLElement) {
    setError('');
    setOpening(f.id);
    try {
      const [{ bytes, unkept }] = await Promise.all([bytesOf(f), loadReader()]);
      refreshKept();
      setReading({
        key: f.id, bytes, opener, note: unkept ? NOT_KEPT : undefined,
        title: f.composer ? `${f.title}, ${f.composer}` : f.title,
        fileName: partFileName(f.composer, f.title),
        // The sha256 is the open copy's own, so marks made on another copy are told apart.
        marks: { ownerId: owner, parts: wholePart(pathOf(f), f.sha256 || await sha256Hex(bytes), f.title) },
      });
    } catch {
      setError(__ORG_STANDALONE__ ? `${f.title}: this device has no copy of it, and it could not be downloaded just now. Check your internet and try again.` : `${f.title}: this device has no copy of it, and the Hub did not answer. Check your internet and try again.`);
    } finally {
      setOpening('');
    }
  }

  /**
   * A section's marked parts, for paper players and subs: the Hub makes ONE
   * PDF of the ticked parts with what was sent on their Orchestra and Section
   * layers drawn on (functions/src/sectionPrint.ts), and it opens in the
   * reader as a plain file. Printing or saving it is the reader's own button,
   * so nothing here opens a print dialog by itself. Nobody's own marks are in it.
   */
  async function openBatch(p: ShelfPiece, paths: readonly string[], opener: HTMLElement) {
    setError('');
    setOpening(`batch:${p.id}`);
    try {
      const [bytes] = await Promise.all([callBytes('print', { pieceId: p.id, paths }, 'application/pdf'), loadReader()]);
      setReading({ key: `batch:${p.id}:${paths.join('|')}`, bytes, opener, title: `${p.title}: marked parts`, fileName: partFileName(p.title, 'Marked parts') });
      setBatch(null);
    } catch (err) {
      setError(`${p.title}: ${said(err)}`);
    } finally {
      setOpening('');
    }
  }

  /** A part off the shelf: this device's copy unless the Hub has posted a newer one, in the one reader, with this person's own marks on it. */
  /** `still`: from inside the reader (SetlistRow in PartReader.tsx), which is asked before it is replaced and says what went wrong itself. */
  async function openHub(p: HubPart, opener?: HTMLElement, still?: () => boolean): Promise<string | undefined> {
    setError('');
    setOpening(p.path);
    try {
      const copy = await getPart(uid, p.path).catch(() => undefined);
      let bytes = copy?.bytes;
      let unkept = false;
      if (!copy || isUpdated(copy, p.sha256)) {
        try {
          if (!fetchHubPart) throw new Error('no fetch');
          bytes = await fetchHubPart(p);
          await putPart(uid, { path: p.path, label: p.label, pieceTitle: p.piece, bytes }).catch(() => { unkept = true; });
        } catch (err) {
          if (!bytes) throw err; // no signal: the copy it has
        }
      }
      if (!bytes) throw new Error('no bytes');
      await loadReader();
      const sha256 = await sha256Hex(bytes);
      if (still && !still()) return undefined;
      setReading({
        key: p.path, bytes, opener, note: unkept ? NOT_KEPT : undefined,
        title: partWords(p.piece, p.label), fileName: partFileName(p.piece, p.label),
        // Keyed by the part's own path: the same marks as in a setlist and in Repertoire.
        marks: { ownerId: owner, parts: wholePart(p.path, sha256, partWords(p.piece, p.label)), layer: layerFor?.(p.path) },
      });
    } catch {
      const text = __ORG_STANDALONE__ ? `${partWords(p.piece, p.label)}: this device has no copy of it, and it could not be downloaded just now. Check your internet and try again.` : `${partWords(p.piece, p.label)}: this device has no copy of it, and the Hub did not answer. Check your internet and try again.`;
      if (still) return text;
      setError(text);
    } finally {
      setOpening('');
    }
    return undefined;
  }
  const shelved = useMemo(() => searchShelf(shelf, query), [shelf, query]);
  const [az, setAz] = useState(savedAz);
  const pickOrder = (next: boolean) => { setAz(next); try { localStorage.setItem(ORDER_KEY, next ? 'az' : 'concert'); } catch { /* not remembered */ } };

  // Every piece this device does not hold, fetched one at a time, for a hall with no signal.
  const missing = ready.filter(f => !kept.has(pathOf(f)));
  const [keeping, setKeeping] = useState<{ done: number; total: number } | null>(null);
  async function keepAll() {
    setError('');
    const todo = missing;
    try {
      for (let i = 0; i < todo.length; i++) {
        setKeeping({ done: i, total: todo.length });
        if ((await bytesOf(todo[i])).unkept) throw new Error('full');
      }
    } catch (err) {
      setError(err instanceof Error && err.message === 'full' ? 'This device could not store more (private browsing, or it is full).' : NO_ANSWER);
    }
    setKeeping(null);
    refreshKept();
  }

  async function remove(f: LibraryFile) {
    const heard = recs.filter(r => r.piece === `lib/${f.id}`).length + (f.audio ? 1 : 0);
    const gone = heard || (!known && !__ORG_STANDALONE__) ? `The file, your marks on it and ${!known ? 'any recordings' : heard === 1 ? 'the recording' : `the ${heard} recordings`} you added to it` : 'The file and your marks on it';
    if (!(await ask(`Delete “${f.title}”? ${gone} are deleted from every device. This cannot be undone.`, 'Delete'))) return;
    setError('');
    try {
      await removeFile(f.id);
      await deletePart(uid, pathOf(f)).catch(() => {});
      await deletePart(uid, audioPath(owner, f.id)).catch(() => {});
      setEditing('');
      refreshKept();
    } catch (err) {
      setError(`${f.title}: ${said(err)}`);
    }
  }

  async function forget(f: LibraryFile) {
    await deletePart(uid, pathOf(f)).catch(() => {});
    await deletePart(uid, audioPath(owner, f.id)).catch(() => {});
    refreshKept();
  }

  if (failed && !lists) return <p style={muted}>{__ORG_STANDALONE__ ? 'Your library could not be read just now. Check your internet and open this page again.' : 'Your library could not be read just now. Check your internet and open the Hub again.'}</p>;
  if (!lists) return null;
  const busy = !!job || !!keeping;

  return (
    <div className="dir-library">
      <div className="dir-library-bar">
        {(ready.length > 0 || shelf.length > 0) && (
          <input type="search" className="dir-input" aria-label="Search the Music Library" placeholder="Title, composer or tag" value={query} onChange={e => setQuery(e.target.value)} />
        )}
        {!LOCKED && <button type="button" className="dir-tool-btn" disabled={busy} onClick={() => picker.current?.click()}><Plus size={16} aria-hidden /> Add PDFs</button>}
        <input ref={picker} type="file" accept="application/pdf,.pdf" multiple hidden
          onChange={e => { const picked = Array.from(e.target.files ?? []); e.target.value = ''; if (picked.length) void add(picked); }} />
        {/* Paper into the library: the scan becomes a PDF here, and goes in by the same door as any other. */}
        {!LOCKED && <Scan disabled={busy} muted={muted} onPdf={pdf => { void add([pdf]); }} />}
      </div>
      {LOCKED && <p style={muted}>The reader is read-only for this orchestra. You can open and delete your pieces, not add or change them.</p>}
      <p style={muted}>
        {ready.length === 0
          ? LOCKED ? shelf.length ? 'None of your own PDFs here.' : 'Nothing here.'
            : `${shelf.length ? 'None of your own PDFs here yet. Add them' : 'Nothing here yet. Add your own PDFs'}: they are yours alone, and they are on every device you sign in on.${shelf.length ? ' The orchestra\u2019s parts are below.' : ''}`
          : `${ready.length} ${ready.length === 1 ? 'piece' : 'pieces'} · ${mb(used)} of ${mb(lists.quota ?? QUOTA_BYTES)}${recs.length ? `, with ${recs.length === 1 ? '1 recording' : `${recs.length} recordings`}` : ''}`}
        {ready.length === 0 && recs.length > 0 && ` Your recordings use ${mb(used)} of ${mb(lists.quota ?? QUOTA_BYTES)}.`}
      </p>
      {__ORG_STANDALONE__ ? null : <Offers offers={lists.offers} muted={muted} onTaken={refreshKept} />}
      {job && <p role="status" style={muted}>Adding {job.name}… {Math.round(job.done * 100)}%</p>}
      {keeping && <p role="status" style={muted}>Storing {keeping.done + 1} of {keeping.total} on this device…</p>}
      {error && <p role="alert" className="dir-member-error">{error}</p>}
      {error && again.length > 0 && !job && <button type="button" className="dir-tool-btn" onClick={() => void add(again)}>Try again</button>}
      {ready.length > 0 && shown.length === 0 && shelved.length === 0 && <p style={muted}>Nothing matches “{query.trim()}”.</p>}
      {shown.map(f => (
        <div key={f.id} className="dir-member-row">
          <div>
            {/* The title opens the piece, as Open does; its tags put that tag in the search box, and the same tag again shows everything (Grant, 2026-12-19: chips that did nothing). */}
            <button type="button" className="dir-member-row-title dir-library-title" disabled={opening === f.id} onClick={e => { void open(f, e.currentTarget); }}>{f.title}</button>
            <div style={muted}>
              {[f.composer, f.from ? `From ${f.from.name || 'a colleague'}` : '', mb(f.size)].filter(Boolean).join(' · ')}
              {kept.has(pathOf(f)) && <span className="dir-library-kept"> <Check size={13} aria-hidden /> On this device</span>}
            </div>
            {f.tags.length > 0 && (
              <div className="dir-library-tags" role="group" aria-label={`Tags of ${f.title}`}>
                {f.tags.map(t => (
                  <button key={t} type="button" className="dir-library-tag" aria-pressed={query.trim() === t} title={query.trim() === t ? 'Show every piece' : `Show the pieces tagged ${t}`}
                    onClick={() => setQuery(query.trim() === t ? '' : t)}>{t}</button>
                ))}
              </div>
            )}
          </div>
          <div className="dir-member-parts">
            <button type="button" className="dir-tool-btn" disabled={opening === f.id} aria-label={`Open ${f.title}`} onClick={e => { void open(f, e.currentTarget); }}>
              <FileMusic size={16} aria-hidden /> {opening === f.id ? 'Opening…' : 'Open'}
            </button>
            <button type="button" className="dir-tool-btn" aria-expanded={editing === f.id} aria-label={`Details of ${f.title}`} onClick={() => setEditing(editing === f.id ? '' : f.id)}>
              <Pencil size={16} aria-hidden /> Details
            </button>
          </div>
          {editing === f.id && (<>
            <Details file={f} muted={muted} kept={kept.has(pathOf(f))}
              onSave={meta => { setEditing(''); saveMeta(owner, f.id, meta).catch(() => setError(__ORG_STANDALONE__ ? `${meta.title}: that change was not saved.` : `${meta.title}: the Hub would not take that change.`)); }}
              onCancel={() => setEditing('')} onForget={() => { void forget(f); }} onDelete={() => { void remove(f); }} />
            {/* Its own form, beside the details': sending is the Hub's to decide (memberLibrary). */}
            {__ORG_STANDALONE__ ? null : <div className="dir-library-sendbox"><SendForm file={f} muted={muted} /></div>}
          </>)}
        </div>
      ))}
      {missing.length > 0 && ready.length > 1 && (
        <p><button type="button" className="dir-tool-btn" disabled={busy} onClick={() => { void keepAll(); }}>Store all {ready.length} on this device</button></p>
      )}
      {(ready.length > 0 || hubParts.length > 0 || lists.setlists.length > 0) && (
        <Setlists owner={owner} uid={uid} lists={lists.setlists} files={ready} hubParts={hubParts} today={today} muted={muted} fileBytes={bytesOf} fetchHubPart={fetchHubPart}
          onRead={read} onError={setError} />
      )}
      {/* The conductor's score books (#score-book): the office's library only, so none in the standalone reader. */}
      {__ORG_STANDALONE__ ? null : shelf.length > 0 && <ScoreBooks owner={owner} uid={uid} muted={muted} fetchHubPart={fetchHubPart} onRead={read} onError={setError} />}
      {__ORG_STANDALONE__ ? null : shelf.length > 0 && (
        <div className="dir-library-lists">
          <div className="dir-library-shelf-head">
            <div className="dir-member-sub">The orchestra’s parts</div>
            <div className="dir-segment" role="group" aria-label="Order of the orchestra’s parts">
              {([[false, 'Concert order'], [true, 'A to Z']] as const).map(([v, label]) => (
                <button key={label} type="button" className={az === v ? 'dir-segment-btn active' : 'dir-segment-btn'} aria-pressed={az === v} onClick={() => pickOrder(v)}>{label}</button>
              ))}
            </div>
          </div>
          <p style={muted}>Every part posted in the Hub, by piece. Your marks on one are yours alone, and are the same marks in a setlist and in Repertoire.{layerFor ? ' To write for everyone with a part: open it, or a setlist or score book it is in, tap Mark, tap the layer’s name on the marking bar, then choose the Orchestra or Section layer. It is a draft until you send it.' : ''}</p>
          {shelf.length > 0 && shelved.length === 0 && ready.length === 0 && <p style={muted}>Nothing matches “{query.trim()}”.</p>}
          {(az ? shelfGroups(shelved, NO_PROGRAMS) : shelfGroups(shelved, programs)).map(g => (
            <div key={g.program?.id ?? ''}>
              {!az && programs.length > 0 && (
                <div className="dir-library-concert" role="heading" aria-level={3}>
                  <span>{g.program?.title ?? 'Other music'}</span>{g.program && <span>{fmtShortDate(g.program.date)}</span>}
                </div>
              )}
          {g.rows.map(({ piece: p, n }) => (
            <details key={p.id} className="dir-library-shelf" open={query.trim() ? true : undefined}>
              <summary>
                <span className="dir-line-text">
                  <span className="dir-line-title">{n ? `${n}. ` : ''}{p.title}</span>
                  <span className="dir-line-meta">{[p.composer, p.tacet ? 'Tacet' : `${p.parts.length} ${p.parts.length === 1 ? 'part' : 'parts'}`].filter(Boolean).join(' · ')}</span>
                </span>
                <ChevronRight className="dir-line-go" aria-hidden />
              </summary>
              {/* A piece's parts are a list, one row each (Grant, 2026-12-19), never a pile of buttons. */}
              <ul className="dir-line-list">
                {p.parts.map(x => (
                  <li key={x.path}>
                    <button type="button" className="dir-line-item" disabled={opening === x.path} aria-label={`Open ${partWords(x.piece, x.label)}`} onClick={e => { void openHub(x, e.currentTarget); }}>
                      <FileMusic aria-hidden />
                      <span className="dir-line-text"><span className="dir-line-name">{opening === x.path ? 'Opening…' : x.label}</span></span>
                      <ChevronRight className="dir-line-go" aria-hidden />
                    </button>
                  </li>
                ))}
              </ul>
              {/* The office's batch print. Never offered for hire material, and the Hub refuses it as well. */}
              {p.hire ? <p style={muted}>Hire material: its parts are not printed in a batch.</p>
                : batch?.id !== p.id ? (
                  <button type="button" className="dir-tool-btn dir-library-batch-open" onClick={() => setBatch({ id: p.id, paths: [] })}>
                    <Printer size={16} aria-hidden /> Print a section’s marked parts
                  </button>
                ) : (
                  <fieldset className="dir-library-batch">
                    <legend>Print a section’s marked parts</legend>
                    <p style={muted}>Tick the parts. The Hub makes one PDF of them with the marks sent on their Orchestra and Section layers, for paper players and subs. Nobody’s own marks are in it.</p>
                    {p.parts.map(x => (
                      <label key={x.path} className="tick-row">
                        <input type="checkbox" className="tick" checked={batch.paths.includes(x.path)}
                          onChange={e => setBatch({ id: p.id, paths: e.target.checked ? [...batch.paths, x.path] : batch.paths.filter(q => q !== x.path) })} /> {x.label}
                      </label>
                    ))}
                    <div className="dir-member-parts">
                      <button type="button" className="dir-tool-btn" disabled={!batch.paths.length || opening === `batch:${p.id}`} onClick={e => { void openBatch(p, batch.paths, e.currentTarget); }}>
                        <Printer size={16} aria-hidden /> {opening === `batch:${p.id}` ? 'Making the PDF…' : batch.paths.length ? `Open ${batch.paths.length} to print` : 'Open to print'}
                      </button>
                      <button type="button" className="dir-tool-btn" onClick={() => setBatch(null)}>Cancel</button>
                    </div>
                  </fieldset>
                )}
            </details>
          ))}
            </div>
          ))}
        </div>
      )}
      {/* Over everything, from <body>. The player sizes the reader's words use, set here for the office's shell; and the
          shell's own light or dark (#reader-colors), as the office's library sheet takes it, on a box that draws nothing. */}
      {reading && createPortal(
        <div className="dir-app" data-dir-theme={document.querySelector('#root .dir-app')?.getAttribute('data-dir-theme') === 'dark' ? 'dark' : undefined}
          style={{ display: 'contents', '--m-11': '11px', '--m-13': '13px', '--m-15': '15px', '--m-22': '22px', '--m-box': '12px' } as CSSProperties}>
          <Suspense fallback={null}>
            <PartReader key={reading.key} bytes={reading.bytes} title={reading.title} fileName={reading.fileName} note={reading.note} opener={reading.opener} marks={readerMarks} pieces={reading.pieces} {...(reading.setlist ? { setlist: reading.setlist } : {})}
              parts={shelf.find(p => p.parts.some(x => x.path === reading.key))?.parts.map(x => ({ title: x.label, here: x.path === reading.key, open: x.path === reading.key ? undefined : still => openHub(x, reading.opener, still) }))} onClose={() => setReading(null)} assign={assign} scoreFor={scoreFor} {...(OfficeRehearsal && owner.startsWith('staff:') ? { rehearsal: (rowOf: RowOf) => <Suspense fallback={null}><OfficeRehearsal rowOf={rowOf} /></Suspense> } : {})} {...(owner.startsWith('staff:') ? { pageImages: staffPages } : {})} />
          </Suspense>
        </div>,
        document.body,
      )}
    </div>
  );
}

/** One piece's details: rename, retag, the hire tick, and the two ways to let go of it. */
function Details({ file, muted, kept, onSave, onCancel, onForget, onDelete }: {
  file: LibraryFile; muted: CSSProperties; kept: boolean;
  onSave: (meta: NonNullable<ReturnType<typeof cleanMeta>>) => void; onCancel: () => void; onForget: () => void; onDelete: () => void;
}) {
  const [title, setTitle] = useState(file.title);
  const [composer, setComposer] = useState(file.composer);
  const [tags, setTags] = useState(file.tags.join(', '));
  const [hire, setHire] = useState(file.hire);
  const [bad, setBad] = useState(false);
  const id = `lib-${file.id}`;
  function save(e: FormEvent) {
    e.preventDefault();
    const meta = cleanMeta({ title, composer, tags: tags.split(','), hire });
    if (!meta) { setBad(true); return; }
    onSave(meta);
  }
  return (
    <form className="dir-library-details" onSubmit={save}>
      <label htmlFor={`${id}-t`} style={muted}>Title</label>
      <LineBox id={`${id}-t`} className="dir-input" disabled={LOCKED} value={title} maxLength={MAX_TITLE} required aria-invalid={bad} onChange={e => { setTitle(e.target.value); setBad(false); }} />
      <label htmlFor={`${id}-c`} style={muted}>Composer</label>
      <LineBox id={`${id}-c`} className="dir-input" disabled={LOCKED} value={composer} maxLength={MAX_COMPOSER} onChange={e => setComposer(e.target.value)} />
      <label htmlFor={`${id}-g`} style={muted}>Tags, with commas between (up to {MAX_TAGS})</label>
      <LineBox id={`${id}-g`} className="dir-input" disabled={LOCKED} value={tags} maxLength={(MAX_TAG + 2) * MAX_TAGS} placeholder="solo, wedding, etudes" onChange={e => setTags(e.target.value)} />
      {/* The tick only says a piece is never sent, and the standalone reader sends nothing. */}
      {__ORG_STANDALONE__ ? null : <label className="dir-library-tick"><input type="checkbox" className="tick" disabled={LOCKED} checked={hire} onChange={e => setHire(e.target.checked)} /> Hire or rental music. It is never sent to anyone.</label>}
      {bad && <p role="alert" className="dir-member-error">Give the piece a title.</p>}
      <div className="dir-library-actions">
        {!LOCKED && <button type="submit" className="dir-tool-btn">Save</button>}
        <button type="button" className="dir-tool-btn" onClick={onCancel}>Cancel</button>
        {kept && <button type="button" className="dir-tool-btn" onClick={onForget}>Remove from this device</button>}
        <button type="button" className="dir-tool-btn dir-library-delete" onClick={onDelete}>Delete…</button>
      </div>
    </form>
  );
}

/** A Hub part's bytes for the office: straight from Storage, as the Library's own reader opens them. */
/**
 * A posted part's page pictures for the office (#reader-page-images, #reader-phone-memory): straight from Storage,
 * as its parts are. Without them a long score went through pdf.js, which decodes each scan whole and closed
 * iPhone Safari on a concert's score book. Null (no pictures, no access): the reader draws with pdf.js.
 */
const staffPagesAsked = new Map<string, Promise<PageImage[] | null>>();
function staffPages(path: string, sha256: string, size: PageSize): Promise<PageImage[] | null> {
  if (!storage || !path.startsWith('members/parts/') || !isSha256(sha256)) return Promise.resolve(null);
  const k = `${sha256}|${size}`;
  const had = staffPagesAsked.get(k);
  if (had) return had;
  const s = storage;
  const job = getBlob(storageRef(s, pageBundlePath(sha256, size))).then(async b => unpackPages(new Uint8Array(await b.arrayBuffer())), () => null);
  // A miss is kept too: a long score has no full size, and asking again on every page draw is 60 refusals a book.
  staffPagesAsked.set(k, job);
  // Only the last few: a concert's score book holds 18 scores, and keeping every one's pictures filled an iPhone.
  while (staffPagesAsked.size > 6) staffPagesAsked.delete(staffPagesAsked.keys().next().value as string);
  return job;
}

async function staffFetch(part: HubPart): Promise<Uint8Array> {
  if (!storage) {
    // The fixture build's sample stands in for Storage, as it does on the player page: without it no preview could open
    // a posted part as the office, and the Assign panel shipped cut off on a phone (#one-chair-editor).
    if (import.meta.env.VITE_FIXTURES) return (await import('../hooks/fixturePartPdf')).fixturePartPdf(part.label, part.piece);
    throw new Error('no storage');
  }
  return new Uint8Array(await (await getBlob(storageRef(storage, part.path))).arrayBuffer());
}

/** On the sheet's two parts and not on the sheet: the copy that melts in (hub2Dissolve.ts) loses the sheet's own inline style. */
const SHEET_SIZES = { '--m-13': '13px', '--m-15': '15px', '--m-16': '16px', '--m-18': '18px', '--m-22': '22px' } as CSSProperties;

/**
 * The office's own library, over the Admin Panel (LibraryButton). Theirs
 * under their own account (`staff:<uid>`), as their marks are. A full-screen
 * sheet of the office's shell, so it takes the shell's colours and its dark
 * theme; the player sizes the library's words use are set here.
 */
export function LibrarySheet({ uid, onExit }: { uid: string; onExit: () => void }) {
  const ref = useModalA11y<HTMLDivElement>(onExit, true, { closeOnBack: true });
  // Every part the Hub hands out may go in the office's setlists: these levels may read them all (storage rules).
  const { pieces } = useRepertoire();
  // The same parts by piece for the shelf: the score, then the parts in score order (as in Newzik).
  const shelf = useMemo(() => pieces.filter(p => p.memberParts?.length)
    .map(p => ({ id: p.id, title: p.title, composer: p.composer, tacet: p.tacet, hire: (p.memberParts ?? []).some(m => partRights(m, p.partsLicence)?.c === 'hire'),
      parts: partsInScoreOrder(p.memberParts ?? []).map(m => ({ path: m.path, label: m.label, piece: p.title, sha256: m.sha256 })) }))
    .sort((a, b) => a.title.localeCompare(b.title)), [pieces]);
  const programs = useShelfPrograms(pieces);
  const hubParts = useMemo(() => shelf.flatMap(p => p.parts).sort((a, b) => a.piece.localeCompare(b.piece) || a.label.localeCompare(b.label)), [shelf]);
  const dark = document.querySelector('#root .dir-app')?.getAttribute('data-dir-theme') === 'dark';
  // The Orchestra layer, offered on every posted part as it is in Repertoire (Owner, Admin, Librarian).
  const me = useCurrentDirector();
  const may = writesOrchestraLayer(me), by = staffOwnerId(uid), name = me?.name && !me.name.includes('@') ? me.name : ''; // never an email: every player reads this name
  const layerFor = useMemo(() => (may ? () => ({ kind: 'o' as const, by, name }) : undefined), [may, by, name]);
  // Who plays each part (#office-assign): the paid-roster levels and the Librarian, the ones the rules let write it.
  const assign = OfficeParts && assignsParts(me) ? (path: string | undefined) => <Suspense fallback={null}><OfficeParts path={path} /></Suspense> : undefined;
  // The Score button (#one-destination): any part of a piece with a posted score opens that score beside it, as on the player page.
  const scoreFor = useMemo(() => {
    const by = new Map<string, ScoreDoor>();
    for (const p of pieces) {
      const sc = (p.memberParts ?? []).find(m => m.role === 'score');
      if (!sc) continue;
      const door: ScoreDoor = { path: sc.path, label: sc.label, load: () => staffFetch({ path: sc.path, label: sc.label, piece: p.title }) };
      for (const m of p.memberParts ?? []) if (m.path !== sc.path) by.set(m.path, door);
    }
    return (path: string) => by.get(path);
  }, [pieces]);
  return (
    <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="lib-sheet-title" className="dir-app dir-library-sheet" data-dir-theme={dark ? 'dark' : undefined} style={{ outline: 'none' }}>
      <div className="dir-library-sheet-bar" style={SHEET_SIZES}>
        <h2 id="lib-sheet-title"><LibraryIcon size={18} aria-hidden /> Music Library</h2>
        <button type="button" className="dir-tool-btn" onClick={onExit}><X size={16} aria-hidden /> Close</button>
      </div>
      <div className="dir-library-sheet-body" style={SHEET_SIZES}>
        <Library owner={staffOwnerId(uid)} uid={uid} hubParts={hubParts} fetchHubPart={staffFetch} assign={assign} shelf={shelf} programs={programs} layerFor={layerFor} scoreFor={scoreFor} />
      </div>
    </div>
  );
}
