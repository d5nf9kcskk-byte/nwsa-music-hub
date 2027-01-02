import './chairRow.css';
import { useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { scoreMatch } from '../../shared/fuzzy';
import { TickAll } from './TickAll';
import { withTicks } from './ticks';

/** Someone who may be put on the chair. */
export interface ChairPerson {
  id: string;
  name: string;
  /** Small words after the name: their chair, what else they play. */
  note?: string;
  /** Does the search find them? Without it, by name and note. */
  match?: (query: string) => boolean;
}

/** A list longer than this gets a search box. */
const LONG = 12;

/** The editor as it opens: all of it on screen, its first ticked player in view, and the focus on it but not in the
 *  search box, so a phone's keyboard stays down. */
function opened(el: HTMLFieldSetElement | null) {
  if (!el) return;
  const list = el.querySelector<HTMLElement>('.tick-list'), first = el.querySelector<HTMLElement>('.tick:checked')?.closest<HTMLElement>('.tick-row');
  if (list && first) list.scrollTop = first.offsetTop - list.offsetTop;
  el.focus({ preventScroll: true });
  el.scrollIntoView({ block: 'nearest' });
}

/**
 * One chair and who plays it, with Change (#one-chair-editor; Grant, 2026-12-30: "Any ux/ui improvements or changes to
 * one part should show up for all!"). The ONE editor: a principal's section chairs (My parts and the reader's Principal
 * panel, `SectionChairs`) and the office's (the reader's Assign panel and Personnel → Parts, `PartsView`). It opens in
 * its own row, never over the page: the office's used to be a full-screen drawer, which an iPhone cropped to the
 * reader's small panel, with Save out of reach.
 */
export function ChairRow({ chair, book, who, changed, more, people, picked, usual, reset, warn, onSave }: {
  chair: string;
  /** The printed book the chair is in, when it holds more than this chair. */
  book?: string;
  /** Who plays it now, in words. */
  who: ReactNode;
  /** It differs from the usual on this concert. */
  changed: boolean;
  /** Anything worth a look, after the names. */
  more?: ReactNode;
  /** Who may be ticked, in order. Asked only when the editor is open: an office list is ninety players a chair. */
  people: () => ChairPerson[];
  /** Ticked as the editor opens. */
  picked: string[];
  /** Who plays it when nobody has changed it. */
  usual: string[];
  /** Offer "Back to the usual". */
  reset: boolean;
  /** Said above Save. */
  warn?: string;
  /** Absent: who plays it, and no Change (#executive-view). Resolves once saved; a refusal's own words show here and the editor stays open. Null: back to the usual. */
  onSave?: (ids: string[] | null) => Promise<void>;
}) {
  const [ticked, setTicked] = useState<string[] | null>(null);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const change = useRef<HTMLButtonElement>(null);
  const close = () => { flushSync(() => setTicked(null)); change.current?.focus({ preventScroll: true }); };
  async function save(ids: string[] | null) {
    if (!onSave) return;
    setBusy(true); setMsg('');
    try {
      await onSave(ids);
      close();
    } catch (e) {
      setMsg(e instanceof Error && e.message ? e.message : 'Not saved. Try again.');
    } finally {
      setBusy(false);
    }
  }
  const all = ticked ? people() : [];
  const shown = all.filter(p => !q.trim() || (p.match ? p.match(q) : scoreMatch(q, `${p.name} ${p.note ?? ''}`) > 0));
  // A ticked player the search hides is still saved: the count says so.
  const hidden = ticked ? ticked.filter(id => !shown.some(p => p.id === id)).length : 0;
  return (
    <li className="chair-row">
      <div className="chair-line">
        <span>
          <span className="chair-name">{chair}{book && <small>{book}</small>}</span>
          <span className="chair-who">{who}{changed && '\u00a0· Changed for this concert'}{more}</span>
        </span>
        {!ticked && onSave && <button ref={change} type="button" className="dir-btn dir-btn-ghost" aria-label={`Change who plays ${chair}`} onClick={() => { setTicked(picked); setQ(''); setMsg(''); }}>Change</button>}
      </div>
      {ticked && (
        <fieldset ref={opened} tabIndex={-1} className="chair-edit" disabled={busy}
          onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } }}>
          <legend>Who plays {chair}?</legend>
          {all.length > LONG && (
            <>
              <input className="dir-input" type="search" autoComplete="off" placeholder="Name, instrument or part" aria-label="Find a player" value={q} onChange={e => setQ(e.target.value)} />
              <p className="chair-note" aria-live="polite">{ticked.length} selected{hidden ? `, ${hidden} hidden by the search` : ''}</p>
            </>
          )}
          {shown.length > 1 && (
            <label className="tick-row chair-all">
              <TickAll ids={shown.map(p => p.id)} ticked={new Set(ticked)} onChange={on => setTicked(xs => [...withTicks(new Set(xs), shown.map(p => p.id), on)])} />
              <span>Select all {shown.length}{shown.length < all.length ? ' shown' : ''}</span>
            </label>
          )}
          <div className="tick-list">
            {shown.map(p => {
              const note = [p.note, usual.includes(p.id) && 'usually'].filter(Boolean).join('\u00a0· ');
              return (
                <label key={p.id} className="tick-row">
                  <input type="checkbox" className="tick" checked={ticked.includes(p.id)}
                    onChange={e => setTicked(xs => (e.target.checked ? [...(xs ?? []), p.id] : (xs ?? []).filter(x => x !== p.id)))} />
                  <span>{p.name}{note && <small>{note}</small>}</span>
                </label>
              );
            })}
            {!shown.length && <p className="chair-note">{q.trim() ? `Nobody here matches “${q.trim()}”.` : 'Nobody is called to this concert yet.'}</p>}
          </div>
          {warn && <p className="chair-note">{warn}</p>}
          {msg && <p className="chair-note chair-err" role="alert">{msg}</p>}
          <div className="chair-actions">
            <button type="button" className="dir-btn dir-btn-primary" onClick={() => { void save(ticked); }}>{busy ? 'Saving…' : 'Save'}</button>
            {reset && <button type="button" className="dir-btn dir-btn-ghost" onClick={() => { void save(null); }}>Back to the usual</button>}
            <button type="button" className="dir-btn dir-btn-ghost" onClick={close}>Cancel</button>
          </div>
        </fieldset>
      )}
    </li>
  );
}
