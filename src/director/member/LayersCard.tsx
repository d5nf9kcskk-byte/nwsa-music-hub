import { LineBox } from '../../shared/LineBox';
import { SwipeDelete, UndoLine } from './SwipeDelete';
import { typingUndo } from './typingUndo';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowLeft, ChevronDown, ChevronUp, ClipboardPaste, Copy, CopyPlus, Eye, EyeOff, MinusCircle, Plus, Settings, UserRound } from 'lucide-react';
import type { LayerKind } from './layers';
import { FIRST, MAX_EVER, MAX_NAME, MAX_OWN, NEW_NAME, addOwn, dropOwn, goneOwn, hideOwn, liveOwn, moveOwn, newLayerId, ownFull, putBackOwn, renameOwn, type OwnLayer, type OwnPatch } from './ownLayers';
import './layersCard.css';

/** The Section or the Orchestra layer, as a row under the player's own. */
export interface SharedLayer {
  kind: LayerKind;
  name: string;
  /** Its shape, in its colour. */
  icon: ReactNode;
  hidden: boolean;
  /** This person may write on it. Without this the row makes nothing active. */
  may: boolean;
  /** Who sees what is on it, under its name: it is read where the layer is chosen (#reader-layer-name). */
  sees: string;
  /** Who writes on it and who sees it, in a sentence. */
  who: string;
}

const count = (n: number) => (n === 1 ? '1 mark' : `${n} marks`);
const ONLY_YOU = 'Only you see it';
/** The page for a layer not made yet. No layer's id: those are letters and digits. */
const NEW = '+';
/** After a touch the reader has the keyboard again, or a pedal's Space would press the button. Someone who came by keyboard stays,
 *  unless what they pressed goes away (`gone`). */
const giveBack = (el: HTMLElement, gone = false) => { if (gone || !el.matches(':focus-visible')) el.closest<HTMLElement>('.dir-part-reader')?.focus({ preventScroll: true }); };

/**
 * The layers, from the marking bar (#reader-own-layers), as in Newzik: a card
 * that grows out of the layer's name. A row is a layer: tap it to write on it,
 * its gear for its own page, its eye to hide it. The player's own come first,
 * then the shared ones.
 *
 * It stays mounted while marking and `open` shows it, so that it can shrink
 * back as it shuts (layersCard.css); shut, it is `display: none`.
 *
 * No browser box asks anything (#reader-swipe): a name is typed where it stands,
 * and a delete, which only sets the layer aside, is taken back with Undo.
 *
 * It changes nothing itself. `onOwn(patch)` saves one change to the list;
 * `onPick(id)` puts the pen on a layer ('o' and 's' are the shared ones).
 * `onFill(to, from)` puts the marks of a layer on the new one just added (#reader-layer-copy); `from` null, those copied.
 * Without `mayAdd` the player's own list cannot change: no "+", no Edit, no name box and no eye on it.
 */
export function LayersCard({ open, own, shared, none, at, owner, onPick, mayAdd, onShared, children }: {
  open: boolean;
  /** readOwn's list: every own layer, deleted ones too. */
  own: readonly OwnLayer[];
  shared: readonly SharedLayer[];
  /** Said under the rows where this person has no layer to write on for others, though they have one on another part that is open. */
  none?: string;
  /** What the pen writes on: an own layer's id, or 'o' or 's'. */
  at: string;
  /** The player's name, for "Owner". */
  owner: string;
  onPick: (id: string) => void;
  /** `marks`: how many marks an own layer has on this part, or null while they load. */
  mayAdd?: {
    onOwn: (patch: OwnPatch) => void; marks: (id: string) => number | null;
    onFill: (to: string, from: string | null) => void; onCopy: (id: string) => void;
    /** The name of the layer that was copied and waits to be pasted. */
    copied: string | null;
  };
  onShared: (kind: LayerKind, hidden: boolean) => void;
  /** This page's marks: Erased, Clear page, Clear part. */
  children?: ReactNode;
}) {
  // `page` stays the last one opened, so it has its words while it slides away.
  const [page, setPage] = useState(''), [inPage, setInPage] = useState(false), [edit, setEdit] = useState(false), [note, setNote] = useState('');
  /** The name for the layer being made, the name being typed in the list (Edit), and the layer just deleted. */
  const [fresh, setFresh] = useState(NEW_NAME), [draft, setDraft] = useState<{ id: string; name: string; was: string } | null>(null), [undo, setUndo] = useState<{ id: string; said: string; pen: boolean; hidden: boolean } | null>(null);
  const [was, setWas] = useState(open);
  if (was !== open) { setWas(open); if (open) { setInPage(false); setEdit(false); setNote(''); setDraft(null); setUndo(null); } }
  const root = useRef<HTMLDivElement>(null), back = useRef<HTMLButtonElement>(null), gear = useRef<HTMLButtonElement | null>(null);

  const live = liveOwn(own), gone = goneOwn(own), full = ownFull(own);
  const mine = own.find(l => l.id === page), theirs = shared.find(s => s.kind === page);
  const making = page === NEW && !!mayAdd;
  // A layer that is gone (deleted on another device, or another part is on the page) has no page: the list comes back, and stays.
  if (inPage && !making && !theirs && !(mine && !mine.gone)) setInPage(false);
  // Whatever had the keyboard on a page that slid away hands it to the reader.
  useEffect(() => {
    const el = document.activeElement;
    if (!inPage && el instanceof HTMLElement && el.closest('.dir-layers-page')) giveBack(el, true);
  }, [inPage]);
  const save = (p: OwnPatch | null) => { if (p) mayAdd?.onOwn(p); return !!p; };
  // The pen goes back to a layer put back only once the list says it is there: moved sooner, the reader takes it for
  // one deleted elsewhere and moves the pen off it again.
  const penTo = useRef('');
  useEffect(() => {
    const id = penTo.current;
    if (id && own.some(l => l.id === id && !l.gone)) { penTo.current = ''; onPick(id); }
  }, [own, onPick]);
  const TOO_MANY = full ? `${MAX_OWN} layers of your own is the most a part can have. Delete one first.` : `This part has had ${MAX_EVER} layers, the most it can. Put a deleted one back instead.`;

  /** When a layer was pasted: the rows move under the finger then, so the second tap of a double tap picks none of them. */
  const pasted = useRef(-Infinity);
  /** A new layer on top, with the pen on it. `from`: the layer its marks come from, null for the copied one; none, it is empty. */
  const make = (name: string, from?: string | null) => {
    const id = newLayerId();
    if (!save(addOwn(own, id, name))) { setNote(TOO_MANY); return; }
    setNote('');
    setUndo(null);
    if (from !== undefined) mayAdd?.onFill(id, from);
    onPick(id);
  };
  /** Duplicate, and Copy for another piece. Never half a layer: its marks must have loaded. */
  const copy = (l: OwnLayer, el: HTMLElement, here: boolean) => {
    const n = mayAdd?.marks(l.id) ?? null;
    if (!inPage) return; // pressed twice, as the page slides away
    giveBack(el);
    if (n === null) setNote('Its marks are still loading. Try again in a moment.');
    else if (here) { make(`${[...l.name].slice(0, 35).join('')} copy`, l.id); setInPage(false); }
    else if (!n) setNote('There is nothing on this layer to copy.');
    else { mayAdd?.onCopy(l.id); setNote(`Copied, with ${count(n)}. Open the other piece, then tap Mark and the layer’s name: Paste is under the layers.`); }
  };
  const drop = (l: OwnLayer, el: HTMLElement) => {
    const n = mayAdd?.marks(l.id) ?? null;
    if (!save(dropOwn(l.id))) return;
    setUndo({ id: l.id, said: `Deleted ${l.name}${n ? ` and its ${count(n)}` : ''}.`, pen: at === l.id && !l.hidden, hidden: l.hidden });
    if (at === l.id) onPick(live.find(x => x.id !== l.id && !x.hidden)?.id ?? FIRST);
    setInPage(false);
    giveBack(el, true);
  };
  /** The layer set aside comes back as it was: its marks, hidden if it was, and the pen with it. */
  const putBack = (id: string, el: HTMLElement, pen: boolean, hidden: boolean) => {
    if (gone.some(l => l.id === id)) {
      if (!save(putBackOwn(own, id, hidden))) { setNote(TOO_MANY); return; }
      if (pen) penTo.current = id;
    }
    setNote('');
    setUndo(null);
    giveBack(el, true);
  };
  /** A new name, kept as it is typed: the card can shut under the box. Empty puts the old one back. */
  const rename = (l: OwnLayer, typed: string) => {
    const old = draft?.id === l.id ? draft.was : l.name;
    setDraft({ id: l.id, name: typed, was: old });
    save(renameOwn(own, l.id, typed.trim() ? typed : old));
  };
  const openPage = (id: string, el: HTMLButtonElement) => { gear.current = el; setPage(id); setInPage(true); setNote(''); if (el.matches(':focus-visible')) requestAnimationFrame(() => back.current?.focus({ preventScroll: true })); else giveBack(el); };
  const leave = (el: HTMLElement) => { setInPage(false); setNote(''); if (el.matches(':focus-visible')) requestAnimationFrame(() => gear.current?.focus({ preventScroll: true })); else giveBack(el); };
  const add = (el: HTMLButtonElement) => { if (full) { setNote(TOO_MANY); return; } setFresh(NEW_NAME); openPage(NEW, el); };
  const create = (el: HTMLElement) => { leave(el); make(fresh); };

  const row = (id: string, name: string, hidden: boolean, may: boolean, sees: string, onEye?: () => void, icon?: ReactNode, mineToDrop?: OwnLayer) => (
    <li key={id} className={mineToDrop ? 'rd-swipe' : undefined} data-on={at === id || undefined} data-hidden={hidden || undefined}>
      {may
        ? <button type="button" className="dir-layers-name" aria-pressed={at === id} aria-label={`${name}${hidden ? ', hidden' : ''}: write on it. ${sees}`} onClick={e => { onPick(id); giveBack(e.currentTarget); }}>{icon}<span>{name}<small>{sees}</small></span></button>
        : <span className="dir-layers-name">{icon}<span>{name}<small>{sees}</small></span></span>}
      <button type="button" aria-label={`About ${name}`} title="About this layer" onClick={e => openPage(id, e.currentTarget)}><Settings size={22} aria-hidden /></button>
      {onEye && <button type="button" aria-label={hidden ? `Show ${name}` : `Hide ${name}`} title={hidden ? 'Show' : 'Hide'} onClick={e => { onEye(); giveBack(e.currentTarget); }}>
        {hidden ? <EyeOff size={24} aria-hidden /> : <Eye size={24} aria-hidden />}
      </button>}
      {mineToDrop && <SwipeDelete name={mineToDrop.name} onDelete={el => drop(mineToDrop, el)} />}
    </li>
  );

  return (
    <div ref={root} className="dir-part-reader-sheet dir-layers" data-open={open ? 'on' : 'off'} data-page={inPage ? 'on' : undefined} role="group" aria-label="Layers" onKeyDown={typingUndo}>
      <div className="dir-layers-in">
        <section className="dir-layers-list">
          <header>
            {mayAdd ? <button type="button" className="dir-layers-round" aria-label="New layer" title="New layer" aria-disabled={full || undefined} onClick={e => add(e.currentTarget)}><Plus size={22} aria-hidden /></button> : <i aria-hidden />}
            <h3>Layers</h3>
            {mayAdd ? <button type="button" className="dir-layers-pill" aria-pressed={edit} onClick={e => { setEdit(!edit); setNote(''); setDraft(null); giveBack(e.currentTarget); }}>{edit ? 'Done' : 'Edit'}</button> : <i aria-hidden />}
          </header>
          {/* Always there, so that a screen reader says what comes into it. */}
          <p role="status" className="dir-layers-note">{inPage ? '' : note}</p>
          {edit ? <>
            <ul>
              {live.map((l, i) => (
                <li key={l.id}>
                  {l.id === FIRST ? <i aria-hidden /> : <button type="button" className="dir-layers-red" aria-label={`Delete ${l.name}`} title="Delete" onClick={e => drop(l, e.currentTarget)}><MinusCircle size={22} aria-hidden /></button>}
                  <LineBox className="dir-layers-rename" aria-label={`Rename ${draft?.id === l.id ? draft.was : l.name}`} value={draft?.id === l.id ? draft.name : l.name} maxLength={MAX_NAME} autoComplete="off" enterKeyHint="done"
                    onChange={e => rename(l, e.target.value)} onBlur={() => setDraft(null)} onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); giveBack(e.currentTarget, true); } }} />
                  <button type="button" aria-label={`Move ${l.name} up`} title="Up" aria-disabled={i === 0 || undefined} onClick={() => save(moveOwn(own, l.id, -1))}><ChevronUp size={22} aria-hidden /></button>
                  <button type="button" aria-label={`Move ${l.name} down`} title="Down" aria-disabled={i === live.length - 1 || undefined} onClick={() => save(moveOwn(own, l.id, 1))}><ChevronDown size={22} aria-hidden /></button>
                </li>
              ))}
            </ul>
            {gone.length > 0 && <>
              <h4>Deleted</h4>
              <ul>
                {gone.map(l => (
                  <li key={l.id}>
                    <span className="dir-layers-name"><span>{l.name}</span></span>
                    <button type="button" className="dir-layers-pill" aria-label={`Put back ${l.name}`} onClick={e => { if (save(putBackOwn(own, l.id))) { setNote(''); giveBack(e.currentTarget, true); } else setNote(TOO_MANY); }}>Put back</button>
                  </li>
                ))}
              </ul>
            </>}
          </> : <>
            <ul onClickCapture={e => { if (e.timeStamp - pasted.current < 400) e.stopPropagation(); }}>
              {live.map(l => row(l.id, l.name, l.hidden, true, ONLY_YOU, mayAdd && (() => save(hideOwn(l.id, !l.hidden))), undefined, mayAdd && l.id !== FIRST ? l : undefined))}
              {shared.map(s => row(s.kind, s.name, s.hidden, s.may, s.sees, () => onShared(s.kind, !s.hidden), s.icon))}
              {mayAdd?.copied && <li><button type="button" className="dir-layers-name" onClick={e => { pasted.current = e.timeStamp; giveBack(e.currentTarget); make(mayAdd.copied ?? NEW_NAME, null); }}><ClipboardPaste size={22} aria-hidden /><span>Paste “{mayAdd.copied}”</span></button></li>}
            </ul>
            {none && <p>{none}</p>}
            {children && <><h4>This page</h4><div className="dir-part-reader-opts">{children}</div></>}
          </>}
          {/* Gone once the layer is back, however it came back: Put back, or another device. */}
          <UndoLine said={undo && gone.some(l => l.id === undo.id) ? undo.said : null} onUndo={() => { if (undo) putBack(undo.id, root.current!, undo.pen, undo.hidden); }} />
        </section>
        <section className="dir-layers-page">
          <header>
            <button ref={back} type="button" className="dir-layers-round" aria-label="Back to the layers" title="Back" onClick={e => leave(e.currentTarget)}><ArrowLeft size={22} aria-hidden /></button>
            <h3>{making ? 'New layer' : mine?.name ?? theirs?.name}</h3>
            {making ? <button type="button" className="dir-layers-pill" aria-label="Add this layer" onClick={e => create(e.currentTarget)}>Add</button>
              : mine && mine.id !== FIRST ? <button type="button" className="dir-layers-pill dir-layers-red" onClick={e => drop(mine, e.currentTarget)}>Delete</button> : <i aria-hidden />}
          </header>
          <p role="status" className="dir-layers-note">{inPage ? note : ''}</p>
          {making && <>
            <h4>Name</h4>
            <LineBox aria-label="Name of the new layer" value={fresh} maxLength={MAX_NAME} autoComplete="off" enterKeyHint="done" onFocus={e => e.currentTarget.select()} onChange={e => setFresh(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); create(e.currentTarget); } }} />
          </>}
          {mine && mayAdd && <>
            <h4>Name</h4>
            {/* Kept on Enter and on leaving the box; an empty name leaves the old one. */}
            <LineBox key={`${mine.id} ${mine.name}`} aria-label="Layer name" defaultValue={mine.name} maxLength={40} autoComplete="off" enterKeyHint="done"
              onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) e.currentTarget.blur(); }}
              onBlur={e => { if (!save(renameOwn(own, mine.id, e.target.value))) e.target.value = mine.name; }} />
          </>}
          {!making && <>
            <h4>{mine ? 'Owner' : 'Who writes here'}</h4>
            <p className="dir-layers-owner">
              {mine ? <b aria-hidden>{owner.split(/\s+/).map(w => w[0] ?? '').join('').slice(0, 2).toUpperCase()}</b> : theirs?.icon}
              <span>{mine ? owner : theirs?.who}</span>
              {mine && <UserRound size={20} aria-hidden />}
            </p>
          </>}
          {mine && mayAdd && <div className="dir-part-reader-opts">
            <button type="button" onClick={e => copy(mine, e.currentTarget, true)}><CopyPlus size={22} aria-hidden />Duplicate</button>
            <button type="button" onClick={e => copy(mine, e.currentTarget, false)}><Copy size={22} aria-hidden />Copy for another piece</button>
          </div>}
          {mine && <p>Only you see this layer. {mayAdd && mine.id === FIRST ? 'It is your first layer, so it stays. Clear part, in the list of layers, takes its marks off.' : ''}</p>}
        </section>
      </div>
    </div>
  );
}
