import { useState } from 'react';
import { ChevronDown, Users } from 'lucide-react';
import { chairHolders, sectionChairs, type MemberSection } from '../../shared/sectionLead';
import type { RepertoirePiece } from '../types';

/**
 * Who plays which chair of my section (#principal-assign): under a piece's
 * parts, for a principal, one fold per concert they lead it on, opened by a
 * real button (Grant, 2026-12-19: the old text heading "is not at all obvious.
 * It's just text."). Each chair
 * shows who plays it and, on Change, the section's players on that concert as
 * ticks. Save asks the Hub (memberPart `{ assign }`), which checks it all
 * again and saves that one chair. Never in the staff Player view (MemberApp
 * passes no desks there).
 */
export function SectionChairs({ piece, desks, when, onSave, open }: {
  piece: RepertoirePiece;
  /** Unfolded from the start (the reader's Principal panel, where the fold is the only thing in it). */
  open?: boolean;
  desks: MemberSection[];
  /** The concert's name and day, for the fold's heading. */
  when: (eventId: string) => string;
  onSave: (eventId: string, pieceId: string, label: string, ids: string[] | null) => Promise<void>;
}) {
  return (
    <>
      {desks.map(desk => {
        const chairs = sectionChairs(desk.section, piece.memberParts ?? []);
        if (!chairs.length) return null;
        return (
          <details key={`${desk.eventId}|${desk.section}`} className="dir-member-section-chairs" open={open}>
            <summary className="dir-member-chairs-btn">
              <Users size={20} aria-hidden />
              <span>Choose who plays each {desk.section.toLowerCase()} part</span>
              <small>{when(desk.eventId)}</small>
              <ChevronDown size={20} className="dir-member-chairs-go" aria-hidden />
            </summary>
            <p className="dir-member-section-note">You lead the {desk.section.toLowerCase()} section on this concert, so you choose who plays each part. The office sees every change.</p>
            <ul className="dir-line-list">
              {chairs.map(c => <ChairRow key={c.chair} desk={desk} pieceId={piece.id} file={c.file} chair={c.chair} onSave={onSave} />)}
            </ul>
          </details>
        );
      })}
    </>
  );
}

/**
 * The reader's Principal panel (#principal-reader; Grant, 2026-12-19: "they should have their own principal menu in the
 * reader, and they should be able to directly assign the part from there"): the same SectionChairs, for the piece on the
 * page first, and a list to switch to the concert's other pieces. Same save (memberPart `{ assign }`), same words.
 */
export function PrincipalPanel({ options, start, when, onSave }: {
  /** Each piece on a concert this player leads a section on, with those desks, in concert order. */
  options: { piece: RepertoirePiece; desks: MemberSection[] }[];
  /** The piece on the page. */
  start?: string;
  when: (eventId: string) => string;
  onSave: (eventId: string, pieceId: string, label: string, ids: string[] | null) => Promise<void>;
}) {
  const [id, setId] = useState(() => (options.some(o => o.piece.id === start) ? start : options[0]?.piece.id));
  const on = options.find(o => o.piece.id === id) ?? options[0];
  if (!on) return null;
  return (
    <>
      <h3>Your section</h3>
      {options.length > 1 && (
        <label className="dir-member-principal-piece">
          <span>Piece</span>
          <select className="dir-input" value={on.piece.id} onChange={e => setId(e.target.value)}>
            {options.map(o => <option key={o.piece.id} value={o.piece.id}>{o.piece.title}</option>)}
          </select>
        </label>
      )}
      <SectionChairs key={on.piece.id} piece={on.piece} desks={on.desks} when={when} onSave={onSave} open />
    </>
  );
}

function ChairRow({ desk, pieceId, file, chair, onSave }: {
  desk: MemberSection; pieceId: string; file: string; chair: string;
  onSave: (eventId: string, pieceId: string, label: string, ids: string[] | null) => Promise<void>;
}) {
  const now = chairHolders(desk, pieceId, file, chair);
  const [editing, setEditing] = useState(false);
  const [picked, setPicked] = useState<string[]>(now.ids);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const nameOf = (id: string) => desk.players.find(p => p.id === id)?.name || 'A player';
  const who = [...now.ids.map(nameOf), ...(now.others ? [now.others === 1 ? 'a player from another section' : `${now.others} players from other sections`] : [])];
  async function save(ids: string[] | null) {
    setBusy(true); setMsg('');
    try {
      await onSave(desk.eventId, pieceId, chair, ids);
      setEditing(false);
    } catch (e) {
      setMsg(e instanceof Error && e.message ? e.message : 'Not saved. Try again.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <li className="dir-member-chair-row">
      <div className="dir-member-chair-line">
        <span className="dir-line-text">
          <span className="dir-line-name">{chair}</span>
          <span className="dir-line-meta">{who.length ? who.join(', ') : 'Nobody yet'}{now.changed ? ' · Changed for this concert' : ''}</span>
        </span>
        {!editing && <button type="button" className="dir-btn dir-btn-ghost" onClick={() => { setPicked(now.ids); setEditing(true); setMsg(''); }}>Change</button>}
      </div>
      {editing && (
        <fieldset className="dir-member-chair-edit" disabled={busy}>
          <legend>Who plays {chair}?</legend>
          {desk.players.map(p => (
            <label key={p.id} className="tick-row">
              <input type="checkbox" className="tick" checked={picked.includes(p.id)}
                onChange={e => setPicked(xs => (e.target.checked ? [...xs, p.id] : xs.filter(x => x !== p.id)))} />
              <span>{p.name || 'A player'}{p.seat != null ? ` (chair ${p.seat})` : ''}</span>
            </label>
          ))}
          {now.others > 0 && <p className="dir-member-section-note">Saving takes the player from another section off this part.</p>}
          <div className="dir-member-chair-actions">
            <button type="button" className="dir-btn dir-btn-primary" onClick={() => { void save(picked); }}>{busy ? 'Saving…' : 'Save'}</button>
            {now.changed && <button type="button" className="dir-btn dir-btn-ghost" onClick={() => { void save(null); }}>Back to the usual</button>}
            <button type="button" className="dir-btn dir-btn-ghost" onClick={() => setEditing(false)}>Cancel</button>
          </div>
        </fieldset>
      )}
      {msg && <p className="dir-member-section-note" role="alert">{msg}</p>}
    </li>
  );
}
