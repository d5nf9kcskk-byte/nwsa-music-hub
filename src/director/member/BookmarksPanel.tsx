/**
 * The reader's Bookmarks panel (#reader-bookmarks; Grant, 2026-12-30, after
 * Newzik): the list, and the card that makes or changes one. PartReader holds
 * the bookmarks and saves them; every page here is a page of what is open, and
 * `pieceOf` says which piece it is in, so the numbers are the piece's own, as
 * the page number says them.
 */
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Filter, Info, Minus, Plus, Search, X } from 'lucide-react';
import { LineBox } from '../../shared/LineBox';
import { SwipeDelete, UndoLine } from './SwipeDelete';
import { PALETTE } from './markings.ts';
import type { Placed } from './bookmarks.ts';
import './bookmarks.css';

/** An older bookmark has no colour, and shows this one. */
const FIRST_COLOUR = '#d11a2a';
const COLOUR_KEY = 'hub.partReader.bmColour';
const lastColour = () => { try { const c = localStorage.getItem(COLOUR_KEY); return PALETTE.some(h => h.ink === c) ? c! : FIRST_COLOUR; } catch { return FIRST_COLOUR; } };
const colourName = (c: string) => PALETTE.find(h => h.ink === c)?.name ?? 'Custom colour';
const Square = ({ c }: { c: string }) => <i className="rd-bm-square" style={{ background: c }} aria-hidden />;

/** The piece a page is in: its first page, how many it has, and its title where what is open has more than one. */
export interface Piece { first: number; count: number; title?: string }
/** The card: the bookmark being changed (its page; none for a new one), the page it is to be on, its name and colour. */
interface Card { from?: number; to: number; name: string; colour: string; nth?: number }

export default function BookmarksPanel({ list, page, write, canAdd, waiting, suggested, pieceOf, samePage, picture, onSave, onRemove, onGo }: {
  list: readonly Placed[];
  /** The page on screen. */
  page: number;
  /** Bookmarks can be changed (not a read-only reader). */
  write: boolean;
  /** The page on screen can take one. */
  canAdd: boolean;
  /** It would, but the part's saved list is not in hand yet. */
  waiting: boolean;
  suggested: string;
  pieceOf: (at: number) => Piece;
  /** Are these one page of the part? It may be shown twice (#reader-rearrange). */
  samePage: (a: number, b: number) => boolean;
  picture: (at: number, gone: () => boolean) => Promise<string>;
  /** Make or change one. Words back: it was not kept, and they say why. */
  onSave: (to: number, name: string, colour?: string, from?: number) => string | undefined;
  onRemove: (at: number) => void;
  onGo: (at: number) => void;
}) {
  const [card, setCard] = useState<Card | null>(null);
  /** The card is in front. Put away, it keeps what it showed while it slides off. */
  const [shown, setShown] = useState(false);
  const [editing, setEditing] = useState(false);
  const [find, setFind] = useState('');
  const [filtering, setFiltering] = useState(false);
  const [only, setOnly] = useState<string | null>(null);
  /** The name being typed in the list (Edit), by its row. */
  const [draft, setDraft] = useState<{ key: string; name: string; was: string } | null>(null);
  /** Why the tick did not keep the card. Said in the card: a note on the page would lie under the panel. */
  const [bad, setBad] = useState('');
  /** The one just taken off, for Undo. */
  const [gone, setGone] = useState<readonly Placed[]>([]);
  const colours = PALETTE.map(h => h.ink).filter(c => list.some(b => (b.c ?? FIRST_COLOUR) === c));
  const rows = list.filter(b => (!only || !colours.includes(only) || (b.c ?? FIRST_COLOUR) === only) && b.n.toLowerCase().includes(find.trim().toLowerCase()));
  const said = (at: number) => at - pieceOf(at).first + 1;

  // Focus follows what is in front, so a key never lands behind the reader. Never in a text box: that raises the keyboard.
  const root = useRef<HTMLDivElement>(null), addRef = useRef<HTMLButtonElement>(null), cardRef = useRef<HTMLFormElement>(null), was = useRef(false);
  useEffect(() => {
    if (shown === was.current) return;
    was.current = shown;
    // The panel keeps its scroll from one pane to the other: on a short screen the card's X and tick would be out of sight.
    const sheet = root.current?.closest('.dir-part-reader-sheet');
    if (sheet) sheet.scrollTop = 0;
    (shown ? cardRef.current : addRef.current ?? root.current)?.focus({ preventScroll: true });
  }, [shown]);
  // What had the focus can go away (a row taken off, a colour picked, an arrow at the last page). Keep it in the panel:
  // from the page itself, Escape shuts the whole part.
  useEffect(() => {
    const a = document.activeElement;
    if (a === document.body || (a instanceof HTMLButtonElement && a.disabled)) (shown ? cardRef.current : root.current)?.focus({ preventScroll: true });
  });

  // Each opening is a card of its own: nothing typed or opened in the last one is left on it.
  const open = (c: Card) => { setCard(had => ({ ...c, nth: (had?.nth ?? 0) + 1 })); setShown(true); setEditing(false); setBad(''); };
  const fresh = () => open({ to: page, name: suggested, colour: lastColour() });
  const done = (c: Card) => {
    const why = onSave(c.to, c.name.trim() || suggested, c.colour, c.from);
    if (why) { setBad(why); return; }
    try { localStorage.setItem(COLOUR_KEY, c.colour); } catch { /* private mode */ }
    setShown(false);
  };
  /** A new name typed over one in the list (Edit), kept as it is typed: the panel can shut under the box with no blur.
   *  Empty puts the old one back. */
  const rename = (b: Placed, key: string, typed: string) => {
    const old = draft?.key === key ? draft.was : b.n;
    setDraft({ key, name: typed, was: old });
    onSave(b.at, typed.trim() || old, b.c, b.at);
  };
  const remove = (b: Placed) => { onRemove(b.at); setGone(had => [...had, b]); setBad(''); };
  // The last one deleted comes back first. Not onto a page that has a bookmark again: it would lie over that one.
  const last = gone.findLast(g => !list.some(b => b.at === g.at));
  /** Back where it was, under its name and colour. */
  const back = () => {
    if (!last) return;
    const why = onSave(last.at, last.n, last.c);
    if (why) setBad(why); else { setGone(had => had.filter(g => g !== last)); root.current?.focus({ preventScroll: true }); }
  };

  return (
    <div ref={root} tabIndex={-1} className="rd-bm" data-card={shown || undefined}>
      <div className="rd-bm-pane rd-bm-list" inert={shown}>
        <div className="dir-part-reader-menu-head">
          {write && canAdd ? <button ref={addRef} type="button" className="dir-part-reader-icon" aria-label="New bookmark" title="New bookmark" onClick={fresh}><Plus size={22} aria-hidden /></button> : <span />}
          <h3>Bookmarks</h3>
          {write && list.length > 0 ? <button type="button" className="rd-bm-edit" aria-pressed={editing} onClick={() => { setEditing(!editing); setFind(''); setOnly(null); setFiltering(false); }}>{editing ? 'Done' : 'Edit'}</button> : <span />}
        </div>
        {!editing && <div className="rd-bm-findrow">
          <label className="dir-part-reader-find"><Search size={16} aria-hidden /><input type="search" placeholder="Search" aria-label="Search bookmarks" value={find} onChange={e => setFind(e.target.value)} /></label>
          {colours.length > 1 && <button type="button" className="dir-part-reader-icon" aria-expanded={filtering} aria-label="Filter by colour" title="Filter by colour" data-on={only || undefined}
            onClick={() => { setFiltering(!filtering); setOnly(null); }}><Filter size={20} aria-hidden /></button>}
        </div>}
        {filtering && colours.length > 1 && <div className="rd-bm-colours" role="group" aria-label="Show one colour">
          {colours.map(c => <button key={c} type="button" aria-label={colourName(c)} title={colourName(c)} aria-pressed={only === c} onClick={() => setOnly(only === c ? null : c)}><Square c={c} /></button>)}
        </div>}
        {bad && !shown && <p className="rd-bm-there" role="alert">{bad}</p>}
        {write && waiting && <p className="dir-part-reader-menu-note" role="status">Your saved bookmarks have not loaded yet. Open this part once with internet, then add one.</p>}
        {list.length === 0 ? write && canAdd && <button type="button" className="dir-tool-btn dir-part-reader-addbm" onClick={fresh}>Add a bookmark</button>
          : rows.length === 0 ? <p className="dir-part-reader-menu-note">No bookmark matches.</p>
            : <ul className="rd-bm-rows">
              {rows.map(b => {
                const title = pieceOf(b.at).title, c = b.c ?? FIRST_COLOUR;
                const key = `${b.path}|${b.p}`;
                return <li key={key} className={write && !editing ? 'rd-swipe' : undefined}>
                  {editing ? <>
                    <button type="button" className="rd-bm-minus" aria-label={`Delete ${b.n}`} title="Delete" onClick={() => remove(b)}><i><Minus size={16} aria-hidden /></i></button>
                    <Square c={c} />
                    <LineBox className="rd-bm-rename" aria-label={`Name of the bookmark on page ${said(b.at)}`} value={draft?.key === key ? draft.name : b.n} maxLength={40} enterKeyHint="done"
                      onChange={e => rename(b, key, e.target.value)} onBlur={() => setDraft(null)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); root.current?.focus({ preventScroll: true }); } }} />
                  </> : <>
                    <button type="button" className="rd-bm-go" aria-current={b.at === page || undefined} onClick={() => onGo(b.at)}>
                      <Square c={c} /><span>{b.n}<small>{title && `${title} · `}Page {said(b.at)}</small></span>
                    </button>
                    {write && <button type="button" className="dir-part-reader-icon" aria-label={`Change ${b.n}`} title="Change" onClick={() => open({ from: b.at, to: b.at, name: b.n, colour: c })}><Info size={20} aria-hidden /></button>}
                    {write && <SwipeDelete name={b.n} onDelete={() => remove(b)} />}
                  </>}
                </li>;
              })}
            </ul>}
        <UndoLine said={last ? `Deleted ${last.n}.` : null} onUndo={back} />
      </div>
      {card && <CardForm key={card.nth} ref={cardRef} card={card} shown={shown} set={c => { setCard(c); setBad(''); }} bad={bad} piece={pieceOf(card.to)} picture={picture}
        there={list.find(b => b.at !== card.from && samePage(b.at, card.to))} back={() => setShown(false)} done={done} />}
    </div>
  );
}

function CardForm({ ref, card, shown, set, bad, piece, picture, there, back, done }: {
  ref: React.Ref<HTMLFormElement>;
  card: Card;
  shown: boolean;
  set: (c: Card) => void;
  bad: string;
  piece: Piece;
  picture: (at: number, gone: () => boolean) => Promise<string>;
  /** Another bookmark already on the card's page: the tick replaces it. */
  there?: Placed;
  back: () => void;
  done: (c: Card) => void;
}) {
  const n = card.to - piece.first + 1;
  /** What is in the page box while it is being typed in. */
  const [typed, setTyped] = useState<string | null>(null);
  const [palette, setPalette] = useState(false);
  const [pic, setPic] = useState<{ at: number; url: string } | null>(null);
  const load = useEffectEvent(picture);
  useEffect(() => {
    let live = true;
    void load(card.to, () => !live).then(url => { if (live) setPic({ at: card.to, url }); }, () => { if (live) setPic({ at: card.to, url: '' }); });
    return () => { live = false; };
  }, [card.to]);
  const toPage = (k: number) => { setTyped(null); set({ ...card, to: piece.first + Math.min(Math.max(k, 1), piece.count) - 1 }); };
  const title = card.from === undefined ? 'New bookmark' : 'Edit bookmark';
  return (
    <form ref={ref} tabIndex={-1} className="rd-bm-pane rd-bm-card" aria-label={title} inert={!shown}
      onSubmit={e => { e.preventDefault(); done(card); }}
      // Escape goes back to the list, without saving: the reader's own Escape would shut the whole panel.
      onKeyDown={e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (palette) setPalette(false); else back(); } }}>
      <div className="dir-part-reader-menu-head">
        <button type="button" className="dir-part-reader-icon" aria-label="Back without saving" title="Back without saving" onClick={back}><X size={22} aria-hidden /></button>
        <h3>{title}</h3>
        <button type="submit" className="dir-part-reader-icon rd-bm-tick" aria-label="Save bookmark" title="Save"><Check size={22} aria-hidden /></button>
      </div>
      {bad && <p className="rd-bm-there" role="alert">{bad}</p>}
      <div className="rd-bm-line">
        <LineBox className="rd-bm-name" aria-label="Name" value={card.name} maxLength={40} enterKeyHint="done" onFocus={e => e.currentTarget.select()} onChange={e => set({ ...card, name: e.target.value })} />
        <button type="button" className="dir-part-reader-icon rd-bm-swatch" aria-expanded={palette} aria-label={`Colour: ${colourName(card.colour)}`} title="Colour" onClick={() => setPalette(!palette)}><Square c={card.colour} /></button>
      </div>
      {palette && <div className="rd-bm-colours" role="group" aria-label="Colour">
        {PALETTE.map(h => <button key={h.ink} type="button" aria-label={h.name} title={h.name} aria-pressed={card.colour === h.ink} onClick={() => { set({ ...card, colour: h.ink }); setPalette(false); }}><Square c={h.ink} /></button>)}
      </div>}
      <label className="rd-bm-page">Page
        <input type="number" inputMode="numeric" min={1} max={piece.count} value={typed ?? n} onFocus={e => e.currentTarget.select()} onBlur={() => setTyped(null)}
          onChange={e => { setTyped(e.target.value); const k = Number(e.target.value); if (Number.isInteger(k) && k >= 1) set({ ...card, to: piece.first + Math.min(k, piece.count) - 1 }); }} />
        <span>of {piece.count}{piece.title && ` · ${piece.title}`}</span>
      </label>
      {there && <p className="rd-bm-there" role="status">Page {n} has a bookmark, {there.n}. The tick replaces it.</p>}
      <div className="rd-bm-picture">
        <button type="button" className="dir-part-reader-icon" aria-label="Page before" disabled={n <= 1} onClick={() => toPage(n - 1)}><ChevronLeft size={28} aria-hidden /></button>
        {pic?.at === card.to && pic.url ? <img src={pic.url} alt={`Page ${n}`} /> : <span className="rd-bm-wait" role="status">{pic?.at === card.to ? 'No picture' : 'Loading'}</span>}
        <button type="button" className="dir-part-reader-icon" aria-label="Page after" disabled={n >= piece.count} onClick={() => toPage(n + 1)}><ChevronRight size={28} aria-hidden /></button>
      </div>
    </form>
  );
}
