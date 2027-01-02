import { LineBox } from '../../shared/LineBox';
import { Pick } from '../../shared/Pick';
import type { SetlistRow } from './PartReader';
import { useState, type CSSProperties } from 'react';
import { ArrowDown, ArrowUp, FileMusic, ListMusic, Pencil, Plus, X } from 'lucide-react';
import { MAX_SETLISTS, MAX_SETLIST_ITEMS, MAX_SETLIST_NAME, freeSetlistId, libraryPath, moveItem, type LibraryFile, type Setlist, type SetlistItem } from '../../shared/library';
import { getPart, isUpdated, partFileName, putPart, sha256Hex } from './partStore';
import { bookSpans, partWords, pieceStarts, type BookPiece, type ReaderMarks } from './partPages';
import { PartRefused } from './playerPage';
import { rightsBlock, type PartRights } from '../../shared/partRights';
import { removeSetlist, saveSetlist } from './libraryStore';
import { ask } from '../../shared/overlayBack';

/** The standalone reader (docs/fair-copy/reader-standalone.md): its words name no Hub. Read bare at each use, so it folds out of an orchestra's build. */
declare const __ORG_STANDALONE__: boolean;

/**
 * Setlists (#reader-library, docs/reader-library.md): an ordered list of the
 * person's own library pieces and the Hub's parts they may open, read as ONE
 * book in the Hub's reader, turned like a concert book. Each page of the book
 * is its piece's own page (`bookSpans`), so a mark made here and in the
 * single piece is the same mark.
 *
 * A list is one Firestore doc the owner writes (the rules bound it), so it
 * is on every device and every change is kept as it is made, with or without
 * signal. Opening a list keeps every piece in it on the device.
 */

/** A part the Hub hands out that this person may open, as a setlist offers it. */
export interface HubPart { path: string; label: string; piece: string; composer?: string; sha256?: string; rights?: PartRights }
export type Book = { key: string; bytes: Uint8Array; title: string; fileName: string; note?: string; opener?: HTMLElement; marks: ReaderMarks; pieces?: BookPiece[]; setlist?: SetlistRow[] };

declare const __ORG_READER__: 'on' | 'read-only' | 'off';
/** The reader is read-only for this orchestra (#reader-addon): setlists open; they do not change (the rules refuse it too). */
const LOCKED = __ORG_READER__ === 'read-only';

const sameItem = (a: SetlistItem, b: SetlistItem) => (a.k === 'lib' ? b.k === 'lib' && a.id === b.id : b.k === 'part' && a.path === b.path);

/**
 * One book from a list of library pieces and Hub parts, in that order (a
 * setlist, or a concert's score book, #score-book). Each page is its piece's
 * own page (`bookSpans`). Null when nothing in the list could go in. Throws
 * PartRefused when the Hub says no, and an Error (its `cause` set) naming the
 * part that has no copy here and no answer from the Hub.
 */
// Kept beside Setlists: library.selfcheck.ts reads these lines in this file. Fast refresh reloads the page for it.
// eslint-disable-next-line react-refresh/only-export-components
export async function buildBook({ owner, uid, key, name, fileName, items, files = [], hubParts, today = '', fileBytes, fetchHubPart, opener }: {
  owner: string; uid: string; key: string; name: string; fileName: string; items: readonly SetlistItem[]; files?: readonly LibraryFile[];
  hubParts: readonly HubPart[]; today?: string; opener?: HTMLElement;
  fileBytes?: (f: LibraryFile) => Promise<{ bytes: Uint8Array; unkept: boolean }>;
  fetchHubPart?: (part: HubPart) => Promise<Uint8Array>;
}): Promise<Book | null> {
  const fileOf = (id: string) => files.find(f => f.id === id);
  const [{ PDFDocument }] = await Promise.all([import('pdf-lib'), import('./PartReader')]);
  const book = await PDFDocument.create();
  const inBook: { path: string; sha256: string; pages: number; part: string; piece: string; composer?: string }[] = [];
  let unkept = false;
  for (const item of items) {
    let bytes: Uint8Array, path: string, part: string, piece: string, composer: string | undefined;
    if (item.k === 'lib') {
      const f = fileOf(item.id);
      if (!f || !fileBytes) continue; // deleted since: the list says so, and the book goes on without it
      ({ bytes } = await fileBytes(f).then(r => { unkept ||= r.unkept; return r; }));
      path = libraryPath(owner, f.id);
      part = piece = f.title;
      composer = f.composer;
    } else {
      // This device's copy unless the Hub has posted a newer one; with no answer, the copy it has.
      const now = hubParts.find(p => p.path === item.path);
      const kept = await getPart(uid, item.path).catch(() => undefined);
      // Hire material with no publisher permission in date is not read here either, from the Hub or from a kept copy (as the part book: MemberApp).
      const held = today ? rightsBlock(now?.rights, today) ?? rightsBlock(kept?.rights, today) : null;
      if (held) throw new PartRefused(`${item.piece}, ${item.label}: ${held}`);
      if (kept && !isUpdated(kept, now?.sha256)) bytes = kept.bytes;
      else {
        try {
          if (!fetchHubPart) throw new Error('no fetch');
          bytes = await fetchHubPart({ ...item, sha256: now?.sha256 });
          await putPart(uid, { path: item.path, label: item.label, pieceTitle: item.piece, bytes, rights: now?.rights }).catch(() => { unkept = true; });
        } catch (err) {
          // The Hub said no (not on the roster for it, hire material): a kept copy does not stand in for that answer.
          if (err instanceof PartRefused) throw new PartRefused(`${item.piece}, ${item.label}: ${err.message}`);
          if (!kept) throw new Error(`${item.piece}, ${item.label}`, { cause: err });
          bytes = kept.bytes;
        }
      }
      path = item.path;
      part = partWords(item.piece, item.label);
      piece = item.piece;
    }
    const src = await PDFDocument.load(bytes, { ignoreEncryption: true });
    (await book.copyPages(src, src.getPageIndices())).forEach(pg => book.addPage(pg));
    inBook.push({ path, sha256: await sha256Hex(bytes), pages: src.getPageCount(), part, piece, composer });
  }
  if (!inBook.length) return null;
  return {
    key, bytes: await book.save(), title: name, fileName, opener,
    note: unkept ? 'Not all of it could be saved on this device, so it will need internet next time.' : undefined,
    marks: { ownerId: owner, parts: bookSpans(inBook) },
    pieces: pieceStarts(inBook),
  };
}

export function Setlists({ owner, uid, lists, files, hubParts, today = '', muted, fileBytes, fetchHubPart, onRead, onError }: {
  owner: string; uid: string; lists: readonly Setlist[]; files: readonly LibraryFile[]; hubParts: readonly HubPart[]; muted: CSSProperties;
  /** A library piece's bytes: this device's copy, or the Hub's (and then kept). The library's own. */
  fileBytes: (f: LibraryFile) => Promise<{ bytes: Uint8Array; unkept: boolean }>;
  /** A Hub part's bytes, from whoever hosts the library: the player page's guarded fetch, or the office's. */
  fetchHubPart?: (part: HubPart) => Promise<Uint8Array>;
  /** The orchestra's date today: with it, a hire part with no publisher permission in date is held back (#reader-addon, partRights). */
  today?: string;
  onRead: (book: Book) => void; onError: (text: string) => void;
}) {
  const [editing, setEditing] = useState('');
  const [building, setBuilding] = useState('');
  const fileOf = (id: string) => files.find(f => f.id === id);
  const words = (i: SetlistItem): { title: string; sub: string } | null => {
    if (i.k === 'part') return { title: i.piece || 'Part', sub: i.label };
    const f = fileOf(i.id);
    return f ? { title: f.title, sub: f.composer } : null;
  };
  const save = (l: Setlist, change: Partial<Pick<Setlist, 'name' | 'items'>>) => {
    saveSetlist(owner, l.id, (change.name ?? l.name).trim().slice(0, MAX_SETLIST_NAME) || 'Setlist', change.items ?? l.items)
      .catch(() => onError(__ORG_STANDALONE__ ? `${l.name}: that change was not saved.` : `${l.name}: the Hub would not take that change.`));
  };

  function add() {
    // One of the fifty slots the rules hold (SETLIST_ID); none free, no new list.
    const id = freeSetlistId(lists.map(l => l.id));
    if (!id) return;
    const name = `Setlist ${lists.length + 1}`;
    saveSetlist(owner, id, name, []).catch(() => onError(__ORG_STANDALONE__ ? `${name}: it was not saved.` : `${name}: the Hub would not take it.`));
    setEditing(id);
  }

  async function open(l: Setlist, opener: HTMLElement) {
    onError('');
    setBuilding(l.id);
    try {
      const book = await buildBook({ owner, uid, key: `list:${l.id}`, name: l.name, fileName: partFileName(l.name, 'Setlist'), items: l.items, files, hubParts, today, fileBytes, fetchHubPart, opener });
      if (!book) { onError(`${l.name}: there is nothing in it to open.`); return; }
      onRead(book);
    } catch (err) {
      if (err instanceof PartRefused) { onError(`${l.name}: ${err.message}`); return; }
      const which = err instanceof Error && err.cause ? `${err.message}: ` : '';
      onError(__ORG_STANDALONE__ ? `${l.name}: ${which}this device has no copy of it, and it could not be downloaded just now. Check your internet and try again.` : `${l.name}: ${which}this device has no copy of it, and the Hub did not answer. Check your internet and try again.`);
    } finally {
      setBuilding('');
    }
  }

  async function remove(l: Setlist) {
    if (!(await ask(`Delete the setlist “${l.name}”? The pieces in it stay in your library.`, 'Delete'))) return;
    setEditing('');
    removeSetlist(owner, l.id).catch(() => onError(__ORG_STANDALONE__ ? `${l.name}: it was not deleted.` : `${l.name}: the Hub would not delete it.`));
  }

  return (
    <div className="dir-library-lists">
      <div className="dir-member-sub">Setlists</div>
      {lists.length === 0 && !LOCKED && <p style={muted}>Put pieces in the order you will play them, and read them as one book.</p>}
      {lists.map(l => {
        const shown = l.items.map(words);
        const count = shown.filter(Boolean).length;
        return (
          <div key={l.id} className="dir-member-row">
            <div>
              <div className="dir-member-row-title">{l.name}</div>
              <div style={muted}>{count === 0 ? 'Empty' : `${count} ${count === 1 ? 'piece' : 'pieces'}`}</div>
            </div>
            <div className="dir-member-parts">
              <button type="button" className="dir-tool-btn" disabled={building === l.id || count === 0} aria-label={`Open the setlist ${l.name}`} onClick={e => { void open(l, e.currentTarget); }}>
                <ListMusic size={16} aria-hidden /> {building === l.id ? 'Building…' : 'Open'}
              </button>
              {!LOCKED && (
                <button type="button" className="dir-tool-btn" aria-expanded={editing === l.id} aria-label={`Edit the setlist ${l.name}`} onClick={() => setEditing(editing === l.id ? '' : l.id)}>
                  <Pencil size={16} aria-hidden /> Edit
                </button>
              )}
            </div>
            {editing === l.id && (
              <div className="dir-library-details">
                <label htmlFor={`sl-${l.id}-n`} style={muted}>Name</label>
                {/* Kept when the box is left: a list is not written again on every letter. */}
                <LineBox key={l.name} id={`sl-${l.id}-n`} className="dir-input" defaultValue={l.name} maxLength={MAX_SETLIST_NAME}
                  onBlur={e => { if (e.target.value.trim() && e.target.value.trim() !== l.name) save(l, { name: e.target.value }); }}
                  onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
                <ol className="dir-library-items">
                  {l.items.map((item, i) => {
                    const w = shown[i];
                    return (
                      <li key={item.k === 'lib' ? item.id : item.path}>
                        <span className="dir-library-item-name">
                          <FileMusic size={14} aria-hidden /> {w ? w.title : 'A piece you deleted'}
                          {w?.sub && <span style={muted}> · {w.sub}</span>}
                        </span>
                        <button type="button" className="dir-tool-btn" disabled={i === 0} aria-label={`Move ${w?.title ?? 'it'} up`} onClick={() => save(l, { items: moveItem(l.items, i, i - 1) })}><ArrowUp size={16} aria-hidden /></button>
                        <button type="button" className="dir-tool-btn" disabled={i === l.items.length - 1} aria-label={`Move ${w?.title ?? 'it'} down`} onClick={() => save(l, { items: moveItem(l.items, i, i + 1) })}><ArrowDown size={16} aria-hidden /></button>
                        <button type="button" className="dir-tool-btn" aria-label={`Take ${w?.title ?? 'it'} out of the setlist`} onClick={() => save(l, { items: l.items.filter((_, n) => n !== i) })}><X size={16} aria-hidden /></button>
                      </li>
                    );
                  })}
                </ol>
                {l.items.length >= MAX_SETLIST_ITEMS ? <p style={muted}>A setlist holds {MAX_SETLIST_ITEMS} pieces at most.</p> : (
                  <>
                    <label htmlFor={`sl-${l.id}-a`} style={muted}>Add a piece</label>
                    {/* Picking adds it: one tap, no second button. */}
                    <Pick id={`sl-${l.id}-a`} className="dir-select" value="" onChange={e => {
                      const v = e.target.value;
                      const item: SetlistItem | undefined = v.startsWith('lib:') ? { k: 'lib', id: v.slice(4) }
                        : hubParts.filter(p => `part:${p.path}` === v).map(p => ({ k: 'part' as const, path: p.path, label: p.label, piece: p.piece }))[0];
                      if (item) save(l, { items: [...l.items, item] });
                    }}>
                      <option value="">Choose…</option>
                      {files.length > 0 && (
                        <optgroup label="My library">
                          {files.filter(f => !l.items.some(i => sameItem(i, { k: 'lib', id: f.id }))).map(f => <option key={f.id} value={`lib:${f.id}`}>{f.title}{f.composer ? `, ${f.composer}` : ''}</option>)}
                        </optgroup>
                      )}
                      {hubParts.length > 0 && (
                        <optgroup label="Parts from the orchestra">
                          {hubParts.filter(p => !(today && rightsBlock(p.rights, today)) && !l.items.some(i => i.k === 'part' && i.path === p.path)).map(p => <option key={p.path} value={`part:${p.path}`}>{p.piece}: {p.label}</option>)}
                        </optgroup>
                      )}
                    </Pick>
                  </>
                )}
                <div className="dir-library-actions">
                  <button type="button" className="dir-tool-btn" onClick={() => setEditing('')}>Done</button>
                  <button type="button" className="dir-tool-btn dir-library-delete" onClick={() => remove(l)}>Delete setlist…</button>
                </div>
              </div>
            )}
          </div>
        );
      })}
      {!LOCKED && lists.length < MAX_SETLISTS && (
        <p><button type="button" className="dir-tool-btn" onClick={add}><Plus size={16} aria-hidden /> New setlist</button></p>
      )}
    </div>
  );
}
