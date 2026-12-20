import { useMemo, useState } from 'react';
import { displayName } from '../../shared/personName';
import { fetchState } from '../member/layers';
import { instrumentFamily } from '../../shared/instrumentFamily';
import { useModalA11y } from '../../shared/useModalA11y';
import { backdropClose } from '../../shared/backdropClose';
import { bySeat, pieceParts, sheetMatches, sheetSeat, PART_NOT_SAVED, PART_SAVE_MS, type PartChange, type PartRow } from './partAssignment';
import { reportWriteError, whenQueued } from '../writeStatus';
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
 *
 * Each piece is worked out once per change to its inputs (`useMemo`): with
 * ninety players and twenty pieces, every render would otherwise run the part
 * matcher tens of thousands of times. A save sends ONE chair's change
 * (`PartChange`), which the hook applies to the list as stored. Online it is
 * refused rather than queued when the Hub does not answer: the sheet stays
 * open with the reason, and a Remove that is refused goes to the save tray.
 */
/** A refused part change, in the save tray. */
const refused = (e: unknown) => reportWriteError(e instanceof Error ? e.message : PART_NOT_SAVED);

/** A wind or brass chair is one player's: two on it is worth a look. Strings share. */
const oneChair = (label: string) => ['woodwind', 'brass'].includes(instrumentFamily(label) ?? '');

/** Beside a player's name when the fetch records can be read (#reader-fetch-table). Words, not only a colour. */
const FETCH_WORDS = { has: 'has it', old: 'has an older copy', no: 'not yet' } as const;

export function PartsView({ pieces, people, doubles, holders, draftIds, nameOf, onSave, fetches, openId }: {
  pieces: Pick<RepertoirePiece, 'id' | 'title' | 'composer' | 'memberParts'>[];
  /** Who is on the concert (the contracts), with this concert's principal marks. */
  people: (Personnel & { principal?: true })[];
  doubles: DoubleSeat[];
  holders: PartHolder[];
  /** Players whose contract for this concert is still a Draft: they do not see their parts yet. */
  draftIds: Set<string>;
  nameOf: (id: string) => string;
  onSave: (change: PartChange) => Promise<void>;
  /** Each player's record of the parts their device was handed, by roster id. Absent: not readable, say nothing. */
  fetches?: Map<string, unknown>;
  /** A piece to show open from the start: the one on the page in the reader's Assign panel (#office-assign). */
  openId?: string;
}) {
  const [editing, setEditing] = useState<{ pieceId: string; title: string; row: PartRow } | null>(null);
  const withParts = useMemo(() => pieces.filter(p => (p.memberParts ?? []).some(x => x.role !== 'score')), [pieces]);
  const without = pieces.filter(p => !withParts.includes(p));
  /** Per piece: its chairs and who holds them, and the chairs each player holds (to say "also holds"). */
  const views = useMemo(() => new Map(withParts.map(piece => {
    const v = pieceParts(piece, people, doubles, holders);
    const chairsOf = new Map<string, string[]>();
    for (const r of v.rows) for (const h of r.holders) chairsOf.set(h.id, [...(chairsOf.get(h.id) ?? []), r.chair]);
    return [piece.id, { v, chairsOf }] as const;
  })), [withParts, people, doubles, holders]);
  const who = (p: Personnel & { principal?: true }) => `${displayName(p.name)}${p.principal ? ' (principal)' : ''}${draftIds.has(p.id) ? ' (contract is a draft: they do not see this yet)' : ''}`;

  if (!withParts.length) {
    return (
      <div className="dir-empty">
        <h3>No parts yet</h3>
        <p>None of this concert's pieces has parts in the library. The office posts parts here when they are ready.</p>
      </div>
    );
  }
  return (
    <div className="pm-parts-list">
      {fetches && <p className="pc-note">“Has it”: the Hub handed that player’s device the copy posted now. Counted since December 2026; a part a device saved before then says “not yet” until it is opened again.</p>}
      {without.length > 0 && (
        <p className="pm-parts-warn">No parts posted yet for {without.map(p => p.title).join(', ')}. The office posts parts here when they are ready.</p>
      )}
      {withParts.map(piece => {
        const { v, chairsOf } = views.get(piece.id)!;
        const changed = v.rows.filter(r => r.changed).length;
        const empty = v.rows.filter(r => !r.holders.length).length;
        const held = v.rows.flatMap(r => r.holders.map(h => fetchState(fetches?.get(h.id), r.part)));
        const holding = held.length, have = held.filter(f => f === 'has').length;
        const look = v.vanished.length > 0 || v.rows.some(r => r.offConcert.length > 0);
        // Closed by default, any number open at once: a piece is opened to
        // compare or fix it, and comparing two pieces is a real use.
        return (
          <details key={piece.id} className="pm-sec pm-parts" open={piece.id === openId || undefined}>
            <summary className="pm-sec-head pm-parts-sum">
              <h3>{piece.title}{piece.composer ? <small className="pm-parts-composer"> · {piece.composer}</small> : null}</h3>
              <small className="pm-parts-hint">
                {v.rows.length} {v.rows.length === 1 ? 'part' : 'parts'}
                {fetches && holding > 0 && <> · {have} of {holding} have it</>}
                {changed > 0 && <> · {changed} changed</>}
                {empty > 0 && <> · <span className="pm-parts-hint-warn">{empty} with nobody</span></>}
                {look && <> · <span className="pm-parts-hint-warn">needs a look</span></>}
              </small>
            </summary>
            {v.vanished.map(h => (
              <div key={h.label} className="pm-parts-warn">
                A change for “{h.label}”, a part this piece no longer has.
                <button className="pm-add" onClick={() => void onSave({ pieceId: piece.id, label: h.label, ids: null }).catch(refused)}>Remove</button>
              </div>
            ))}
            {v.books.map(h => (
              <div key={h.label} className="pm-parts-warn">
                A change for the whole “{h.label}” book: {h.personnelIds.length ? h.personnelIds.map(id => displayName(nameOf(id))).join(', ') : 'nobody'}. It applies to each of its chairs without a change of its own.
                <button className="pm-add" onClick={() => void onSave({ pieceId: piece.id, label: h.label, ids: null }).catch(refused)}>Remove</button>
              </div>
            ))}
            <ol className="pm-rows">
              {v.rows.map(row => {
                const also = row.holders.flatMap(h => (chairsOf.get(h.id) ?? []).filter(c => c !== row.chair).map(c => `${displayName(h.name)} also holds ${c}`));
                const missed = row.changed ? row.usual.filter(u => !row.holders.some(h => h.id === u.id)) : [];
                return (
                  <li key={`${row.part.label}|${row.chair}`} className="pm-row">
                    <button className="pm-row-btn" onClick={() => setEditing({ pieceId: piece.id, title: piece.title, row })}>
                      <span className="pm-parts-label">{row.chair}{row.chair !== row.part.label && <small className="pm-parts-book">{row.part.label}</small>}</span>
                      <span className="pm-name">
                        {row.holders.length ? row.holders.map((h, i) => {
                          const f = fetches && (fetchState(fetches.get(h.id), row.part) ?? 'no');
                          return <span key={h.id}>{i > 0 && ', '}{who(h)}{f && <small className={f === 'old' ? 'pm-parts-hint-warn' : undefined}> {FETCH_WORDS[f]}</small>}</span>;
                        }) : <span className="pm-parts-hint-warn">Nobody</span>}
                        {row.changed && <small> · changed</small>}
                        {missed.length > 0 && <small> · not: {missed.map(u => displayName(u.name)).join(', ')}</small>}
                        {row.holders.length > 1 && oneChair(row.chair) && <small className="pm-parts-hint-warn"> {row.holders.length} on one chair</small>}
                        {also.length > 0 && <small> · {also.join('; ')}</small>}
                        {row.offConcert.length > 0 && <small className="pm-parts-hint-warn"> {row.offConcert.map(id => displayName(nameOf(id))).join(', ')}: not on this concert</small>}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>
          </details>
        );
      })}
      {editing && (
        <PartSheet
          title={`${editing.title}: ${editing.row.chair}`}
          row={editing.row} people={people} nameOf={nameOf} chairsOf={views.get(editing.pieceId)?.chairsOf ?? new Map()}
          onClose={() => setEditing(null)}
          onSave={async ids => {
            const { row } = editing;
            const usual = row.usual.map(p => p.id);
            // Under a whole-file change, "Back to the usual" stores the usual players for this chair.
            const save = onSave(row.book
              ? { pieceId: editing.pieceId, label: row.chair, ids: ids ?? usual, usualIds: null }
              : { pieceId: editing.pieceId, label: row.chair, ids, usualIds: usual });
            // Online the save answers within PART_SAVE_MS, and a refusal keeps
            // the sheet open (PartSheet shows it). Offline it is queued: close,
            // and a late refusal goes to the save tray.
            if (await whenQueued(save, PART_SAVE_MS + 2500) === 'queued') void save.catch(refused);
            setEditing(null);
          }}
        />
      )}
    </div>
  );
}

/** Tick who plays this part on this piece. One decision per sheet. */
function PartSheet({ title, row, people, nameOf, chairsOf, onClose, onSave }: {
  title: string; row: PartRow; people: Personnel[]; nameOf: (id: string) => string;
  /** The chairs each player holds on this piece. */
  chairsOf: Map<string, string[]>;
  onClose: () => void; onSave: (ids: string[] | null) => Promise<void>;
}) {
  const panelRef = useModalA11y<HTMLDivElement>(onClose, true, { closeOnBack: true });
  const [ticked, setTicked] = useState(() => new Set([...row.holders.map(p => p.id), ...row.offConcert]));
  const usual = new Set(row.usual.map(p => p.id));
  const toggle = (id: string) => setTicked(s => { const n = new Set(s); if (!n.delete(id)) n.add(id); return n; });
  // Everyone on the concert in score order (section, seat, last name); "usually" is a tag, not a position.
  const list = [...people].sort(bySeat);
  // Ninety players is a long list: a box narrows it by name, section, seat or chair.
  const [q, setQ] = useState('');
  const shown = list.filter(p => sheetMatches(p, chairsOf.get(p.id) ?? [], q));
  // A ticked player the search hides is still saved: the header says so.
  const hidden = list.filter(p => ticked.has(p.id) && !shown.includes(p)).length;
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');
  const save = async (ids: string[] | null) => {
    setSaving(true);
    setErr('');
    try {
      await onSave(ids);
    } catch (e) {
      setSaving(false);
      setErr(e instanceof Error ? e.message : PART_NOT_SAVED);
    }
  };
  return (
    <div className="dir-drawer-overlay" {...backdropClose(onClose)}>
      <div className="dir-drawer" ref={panelRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title}>
        <div className="dir-drawer-handle" />
        <div className="dir-drawer-header">
          <span className="dir-drawer-title">{title}<small className="pm-parts-count">{ticked.size} selected{hidden ? `, ${hidden} hidden by the search` : ''}</small></span>
          <button className="dir-drawer-close" onClick={onClose} aria-label="Close">×</button>
        </div>
        <div className="dir-drawer-body">
          <p className="pc-note">Who plays this {row.chair === row.part.label ? 'part' : `chair (printed in the “${row.part.label}” book)`} on this piece at this concert. Usually: {row.usual.length ? row.usual.map(p => displayName(p.name)).join(', ') : 'nobody matches it'}.</p>
          <input className="dir-input pm-parts-filter" type="search" placeholder="Find a name, instrument or part" aria-label="Find a player" value={q} onChange={e => setQ(e.target.value)} />
          <ul className="pm-rows pm-parts-sheet">
            {row.offConcert.map(id => (
              <li key={id} className="pm-row">
                <label className="pm-row-btn tick-row">
                  <input type="checkbox" className="tick" checked={ticked.has(id)} onChange={() => toggle(id)} />
                  <span className="pm-name">{displayName(nameOf(id))} <small>· not on this concert</small></span>
                </label>
              </li>
            ))}
            {shown.map(p => (
              <li key={p.id} className="pm-row">
                <label className="pm-row-btn tick-row">
                  <input type="checkbox" className="tick" checked={ticked.has(p.id)} onChange={() => toggle(p.id)} />
                  <span className="pm-name">{displayName(p.name)} <small>· {sheetSeat(p)}{usual.has(p.id) ? ', usually' : ''}{chairsOf.get(p.id)?.length ? ` · plays ${chairsOf.get(p.id)!.join(', ')}` : ''}</small></span>
                </label>
              </li>
            ))}
            {!shown.length && q.trim() && <li className="pc-note">Nobody on this concert matches “{q.trim()}”.</li>}
          </ul>
        </div>
        {err && <p className="pc-field-err pm-parts-err" role="alert">{err}</p>}
        <div className="dir-drawer-footer">
          {row.stored && <button className="dir-btn dir-btn-ghost" disabled={saving} onClick={() => void save(null)}>Back to the usual</button>}
          <button className="dir-btn dir-btn-primary" disabled={saving} onClick={() => void save([...ticked])}>{saving ? 'Saving…' : 'Save'}</button>
        </div>
      </div>
    </div>
  );
}
