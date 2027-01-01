import { Pick } from '../../shared/Pick';
import { useState } from 'react';
import { ChevronDown, Users } from 'lucide-react';
import { chairHolders, sectionChairs, usualIds, type MemberSection } from '../../shared/sectionLead';
import { ChairRow } from '../personnel/ChairRow';
import type { RepertoirePiece } from '../types';

/**
 * Who plays which chair of my section (#principal-assign): under a piece's
 * parts, for a principal, one fold per concert they lead it on, opened by a
 * real button (Grant, 2026-12-19: the old text heading "is not at all obvious.
 * It's just text."). Each chair is the app's one `ChairRow`
 * (#one-chair-editor), with the section's players on that concert to tick.
 * Save asks the Hub (memberPart `{ assign }`), which checks it all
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
            <ul className="chair-rows">
              {chairs.map(({ file, chair }) => {
                const now = chairHolders(desk, piece.id, file, chair);
                const names = [...now.ids.map(id => desk.players.find(p => p.id === id)?.name || 'A player'),
                  ...(now.others ? [now.others === 1 ? 'a player from another section' : `${now.others} players from other sections`] : [])];
                return (
                  <ChairRow key={chair} chair={chair} who={names.join(', ') || 'Nobody yet'} changed={now.changed} reset={now.changed}
                    people={() => desk.players.map(p => ({ id: p.id, name: p.name || 'A player', ...(p.seat != null ? { note: `Chair ${p.seat}` } : {}) }))}
                    picked={now.ids} usual={usualIds(desk, file, chair)}
                    {...(now.others ? { warn: 'Saving takes the player from another section off this part.' } : {})}
                    onSave={ids => onSave(desk.eventId, piece.id, chair, ids)} />
                );
              })}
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
          <Pick className="dir-select" value={on.piece.id} onChange={e => setId(e.target.value)}>
            {options.map(o => <option key={o.piece.id} value={o.piece.id}>{o.piece.title}</option>)}
          </Pick>
        </label>
      )}
      <SectionChairs key={on.piece.id} piece={on.piece} desks={on.desks} when={when} onSave={onSave} open />
    </>
  );
}
