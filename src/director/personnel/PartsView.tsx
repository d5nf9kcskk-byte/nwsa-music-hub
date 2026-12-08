import { useState } from 'react';
import { displayName } from '../../shared/personName';
import { useModalA11y } from '../../shared/useModalA11y';
import { backdropClose } from '../../shared/backdropClose';
import { bySeat, pieceParts, withPartHolders, type PartRow } from './partAssignment';
import type { DoubleSeat } from './doubling';
import type { PartHolder, Personnel, RepertoirePiece } from '../types';

/**
 * Personnel → a concert → Parts (#part-assignment): each piece on the concert,
 * its chairs in score order, and who plays each one. A file printed for
 * several chairs ("Flute 1-2") is one row per chair (#parts-per-chair): the
 * assignment is to the notes a player plays, and each holder still gets the
 * whole file. Tap a chair to choose who
 * plays it on this piece at this concert ("On one piece first and second
 * clarinet may switch"). A change never adds anyone to the concert; that is
 * still the contracts. Arithmetic in partAssignment.ts.
 */
export function PartsView({ pieces, people, doubles, holders, nameOf, onSave }: {
  pieces: Pick<RepertoirePiece, 'id' | 'title' | 'composer' | 'memberParts'>[];
  /** Who is on the concert (the contracts). */
  people: Personnel[];
  doubles: DoubleSeat[];
  holders: PartHolder[];
  nameOf: (id: string) => string;
  onSave: (holders: PartHolder[]) => void;
}) {
  const [editing, setEditing] = useState<{ pieceId: string; title: string; row: PartRow } | null>(null);
  const withParts = pieces.filter(p => (p.memberParts ?? []).some(x => x.role !== 'score'));

  if (!withParts.length) {
    return (
      <div className="dir-empty">
        <h3>No parts yet</h3>
        <p>None of this concert's pieces has parts in the library. Once the librarian posts them, they show here.</p>
      </div>
    );
  }
  return (
    <div className="pm-parts-list">
      {withParts.map(piece => {
        const v = pieceParts(piece, people, doubles, holders);
        const changed = v.rows.filter(r => r.changed).length;
        // Closed by default, any number open at once: a piece is opened to
        // compare or fix it, and comparing two pieces is a real use.
        return (
          <details key={piece.id} className="pm-sec pm-parts">
            <summary className="pm-sec-head pm-parts-sum">
              <h3>{piece.title}{piece.composer ? <small className="pm-parts-composer"> · {piece.composer}</small> : null}</h3>
              <small className="pm-parts-hint">
                {v.rows.length} {v.rows.length === 1 ? 'part' : 'parts'}
                {changed > 0 && <> · {changed} changed</>}
                {v.vanished.length > 0 && <> · <span className="pm-parts-hint-warn">needs a look</span></>}
              </small>
            </summary>
            {v.vanished.map(h => (
              <div key={h.label} className="pm-parts-warn">
                A change for “{h.label}”, a part this piece no longer has.
                <button className="pm-add" onClick={() => onSave(withPartHolders(holders, piece.id, h.label, null))}>Remove</button>
              </div>
            ))}
            {v.books.map(h => (
              <div key={h.label} className="pm-parts-warn">
                A change for the whole “{h.label}” book: {h.personnelIds.length ? h.personnelIds.map(id => displayName(nameOf(id))).join(', ') : 'nobody'}. It applies to each of its chairs without a change of its own.
                <button className="pm-add" onClick={() => onSave(withPartHolders(holders, piece.id, h.label, null))}>Remove</button>
              </div>
            ))}
            <ol className="pm-rows">
              {v.rows.map(row => (
                <li key={`${row.part.label}|${row.chair}`} className="pm-row">
                  <button className="pm-row-btn" onClick={() => setEditing({ pieceId: piece.id, title: piece.title, row })}>
                    <span className="pm-parts-label">{row.chair}{row.chair !== row.part.label && <small> · {row.part.label}</small>}</span>
                    <span className="pm-name">
                      {row.holders.length ? row.holders.map(p => displayName(p.name)).join(', ') : <small>Nobody</small>}
                      {row.changed && <small> · changed</small>}
                      {row.offConcert.length > 0 && <small> · {row.offConcert.length} not on this concert</small>}
                    </span>
                  </button>
                </li>
              ))}
            </ol>
          </details>
        );
      })}
      {editing && (
        <PartSheet
          title={`${editing.title}: ${editing.row.chair}`}
          row={editing.row} people={people} nameOf={nameOf}
          onClose={() => setEditing(null)}
          onSave={ids => {
            const { row } = editing;
            const usual = row.usual.map(p => p.id);
            // Under a whole-file change, "Back to the usual" stores the usual players for this chair.
            onSave(row.book
              ? withPartHolders(holders, editing.pieceId, row.chair, ids ?? usual, null)
              : withPartHolders(holders, editing.pieceId, row.chair, ids, usual));
            setEditing(null);
          }}
        />
      )}
    </div>
  );
}

/** Tick who plays this part on this piece. One decision per sheet. */
function PartSheet({ title, row, people, nameOf, onClose, onSave }: {
  title: string; row: PartRow; people: Personnel[]; nameOf: (id: string) => string;
  onClose: () => void; onSave: (ids: string[] | null) => void;
}) {
  const panelRef = useModalA11y<HTMLDivElement>(onClose, true, { closeOnBack: true });
  const [ticked, setTicked] = useState(() => new Set([...row.holders.map(p => p.id), ...row.offConcert]));
  const usual = new Set(row.usual.map(p => p.id));
  const toggle = (id: string) => setTicked(s => { const n = new Set(s); if (!n.delete(id)) n.add(id); return n; });
  // Everyone on the concert in score order (section, seat, last name); "usually" is a tag, not a position.
  const list = [...people].sort(bySeat);
  return (
    <div className="dir-drawer-overlay" {...backdropClose(onClose)}>
      <div className="dir-drawer" ref={panelRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title}>
        <div className="dir-drawer-handle" />
        <div className="dir-drawer-header">
          <span className="dir-drawer-title">{title}</span>
          <button className="dir-drawer-close" onClick={onClose} aria-label="Close">×</button>
        </div>
        <div className="dir-drawer-body">
          <p className="pc-note">Who plays this {row.chair === row.part.label ? 'part' : `chair (printed in the “${row.part.label}” book)`} on this piece at this concert. Usually: {row.usual.length ? row.usual.map(p => displayName(p.name)).join(', ') : 'nobody matches it'}.</p>
          <ul className="pm-rows">
            {row.offConcert.map(id => (
              <li key={id} className="pm-row">
                <label className="pm-row-btn">
                  <input type="checkbox" checked={ticked.has(id)} onChange={() => toggle(id)} />
                  <span className="pm-name">{displayName(nameOf(id))} <small>· not on this concert</small></span>
                </label>
              </li>
            ))}
            {list.map(p => (
              <li key={p.id} className="pm-row">
                <label className="pm-row-btn">
                  <input type="checkbox" checked={ticked.has(p.id)} onChange={() => toggle(p.id)} />
                  <span className="pm-name">{displayName(p.name)} <small>· {p.section || p.instrument || 'no section'}{usual.has(p.id) ? ', usually' : ''}</small></span>
                </label>
              </li>
            ))}
          </ul>
        </div>
        <div className="dir-drawer-footer">
          {row.changed && <button className="dir-btn dir-btn-ghost" onClick={() => onSave(null)}>Back to the usual</button>}
          <button className="dir-btn dir-btn-primary" onClick={() => onSave([...ticked])}>Save</button>
        </div>
      </div>
    </div>
  );
}
