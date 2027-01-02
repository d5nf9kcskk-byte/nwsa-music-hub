import { useMemo } from 'react';
import { displayName } from '../../shared/personName';
import { fetchState } from '../member/layers';
import { instrumentFamily } from '../../shared/instrumentFamily';
import { ChairRow } from './ChairRow';
import { bySeat, pieceParts, sheetMatches, sheetSeat, PART_NOT_SAVED, PART_SAVE_MS, type PartChange } from './partAssignment';
import { reportWriteError, whenQueued } from '../writeStatus';
import type { DoubleSeat } from './doubling';
import type { PartHolder, Personnel, RepertoirePiece } from '../types';
import { plainError } from '../../shared/plainError';

/**
 * Personnel → a concert → Parts (#part-assignment): each piece on the concert,
 * its chairs in score order, and who plays each one. A file printed for
 * several chairs ("Flute 1-2") is one row per chair (#parts-per-chair): the
 * assignment is to the notes a player plays, and each holder still gets the
 * whole file. Change on a chair (`ChairRow`, the one editor, #one-chair-editor)
 * chooses who plays it on this piece at this concert ("On one piece first and second
 * clarinet may switch"). A change never adds anyone to the concert; that is
 * still the contracts. Arithmetic in partAssignment.ts.
 *
 * Each piece is worked out once per change to its inputs (`useMemo`): with
 * ninety players and twenty pieces, every render would otherwise run the part
 * matcher tens of thousands of times. A save sends ONE chair's change
 * (`PartChange`), which the hook applies to the list as stored. Online it is
 * refused rather than queued when the Hub does not answer: the editor stays
 * open with the reason, and a Remove that is refused goes to the save tray.
 */
/** A refused part change, in the save tray. */
const refused = (e: unknown) => reportWriteError(plainError(e, PART_NOT_SAVED));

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
  /** Absent: looked at, never changed (#executive-view). */
  onSave?: (change: PartChange) => Promise<void>;
  /** Each player's record of the parts their device was handed, by roster id. Absent: not readable, say nothing. */
  fetches?: Map<string, unknown>;
  /** A piece to show open from the start: the one on the page in the reader's Assign panel (#office-assign). */
  openId?: string;
}) {
  const withParts = useMemo(() => pieces.filter(p => (p.memberParts ?? []).some(x => x.role !== 'score')), [pieces]);
  const without = pieces.filter(p => !withParts.includes(p));
  /** Per piece: its chairs and who holds them, and the chairs each player holds (to say "also holds"). */
  const views = useMemo(() => new Map(withParts.map(piece => {
    const v = pieceParts(piece, people, doubles, holders);
    const chairsOf = new Map<string, string[]>();
    for (const r of v.rows) for (const h of r.holders) chairsOf.set(h.id, [...(chairsOf.get(h.id) ?? []), r.chair]);
    return [piece.id, { v, chairsOf }] as const;
  })), [withParts, people, doubles, holders]);
  // Everyone on the concert in score order (section, seat, last name); "usually" is a tag, not a position.
  const list = useMemo(() => [...people].sort(bySeat), [people]);
  const who = (p: Personnel & { principal?: true }) => `${displayName(p.name)}${p.principal ? ' (principal)' : ''}${draftIds.has(p.id) ? ' (contract is a draft: they do not see this yet)' : ''}`;

  if (!withParts.length) {
    return (
      <div className="dir-empty">
        <h3>No parts yet</h3>
        <p>None of this concert's pieces has parts yet. Parts are added to a piece under Repertoire.</p>
      </div>
    );
  }
  return (
    <div className="pm-parts-list">
      {fetches && <p className="pc-note">“Has it”: the Hub handed that player’s device the copy posted now. Counted since December 2026; a part a device saved before then says “not yet” until it is opened again.</p>}
      {without.length > 0 && (
        <p className="pm-parts-warn">No parts posted yet for {without.map(p => p.title).join(', ')}. Parts are added to a piece under Repertoire.</p>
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
              <h3>{piece.title}{piece.composer ? <small className="pm-parts-composer">&nbsp;· {piece.composer}</small> : null}</h3>
              <small className="pm-parts-hint">
                {v.rows.length} {v.rows.length === 1 ? 'part' : 'parts'}
                {fetches && holding > 0 && <>&nbsp;· {have} of {holding} have it</>}
                {changed > 0 && <>&nbsp;· {changed} changed</>}
                {empty > 0 && <>&nbsp;· <span className="pm-parts-hint-warn">{empty} with nobody</span></>}
                {look && <>&nbsp;· <span className="pm-parts-hint-warn">needs a look</span></>}
              </small>
            </summary>
            {v.vanished.map(h => (
              <div key={h.label} className="pm-parts-warn">
                A change for “{h.label}”, a part this piece no longer has.
                {onSave && <button className="pm-add" onClick={() => void onSave({ pieceId: piece.id, label: h.label, ids: null }).catch(refused)}>Remove</button>}
              </div>
            ))}
            {v.books.map(h => (
              <div key={h.label} className="pm-parts-warn">
                A change for the whole “{h.label}” book: {h.personnelIds.length ? h.personnelIds.map(id => displayName(nameOf(id))).join(', ') : 'nobody'}. It applies to each of its chairs without a change of its own.
                {onSave && <button className="pm-add" onClick={() => void onSave({ pieceId: piece.id, label: h.label, ids: null }).catch(refused)}>Remove</button>}
              </div>
            ))}
            <ol className="chair-rows">
              {v.rows.map(row => {
                const also = row.holders.flatMap(h => (chairsOf.get(h.id) ?? []).filter(c => c !== row.chair).map(c => `${displayName(h.name)} also holds ${c}`));
                const missed = row.changed ? row.usual.filter(u => !row.holders.some(h => h.id === u.id)) : [];
                const usual = row.usual.map(p => p.id);
                return (
                  <ChairRow key={`${row.part.label}|${row.chair}`} chair={row.chair} {...(row.chair !== row.part.label ? { book: row.part.label } : {})}
                    changed={row.changed} reset={row.stored} usual={usual} picked={[...row.holders.map(p => p.id), ...row.offConcert]}
                    who={row.holders.length ? row.holders.map((h, i) => {
                      const f = fetches && (fetchState(fetches.get(h.id), row.part) ?? 'no');
                      return <span key={h.id}>{i > 0 && ', '}{who(h)}{f && <span className={f === 'old' ? 'pm-parts-hint-warn' : undefined}> ({FETCH_WORDS[f]})</span>}</span>;
                    }) : <span className="pm-parts-hint-warn">Nobody</span>}
                    more={<>
                      {missed.length > 0 && `\u00a0· not: ${missed.map(u => displayName(u.name)).join(', ')}`}
                      {row.holders.length > 1 && oneChair(row.chair) && <span className="pm-parts-hint-warn"> {row.holders.length} on one chair</span>}
                      {also.length > 0 && `\u00a0· ${also.join('; ')}`}
                      {row.offConcert.length > 0 && <span className="pm-parts-hint-warn"> {row.offConcert.map(id => displayName(nameOf(id))).join(', ')}: not on this concert</span>}
                    </>}
                    people={() => [
                      ...row.offConcert.map(id => ({ id, name: displayName(nameOf(id)), note: 'not on this concert' })),
                      ...list.map(p => {
                        const plays = chairsOf.get(p.id) ?? [], other = plays.filter(c => c !== row.chair);
                        return { id: p.id, name: displayName(p.name), note: [sheetSeat(p), ...(other.length ? [`plays ${other.join(', ')}`] : [])].join('\u00a0· '), match: (q: string) => sheetMatches(p, plays, q) };
                      }),
                    ]}
                    onSave={onSave && (async ids => {
                      // Under a whole-file change, "Back to the usual" stores the usual players for this chair.
                      const save = onSave(row.book
                        ? { pieceId: piece.id, label: row.chair, ids: ids ?? usual, usualIds: null }
                        : { pieceId: piece.id, label: row.chair, ids, usualIds: usual });
                      // Online the save answers within PART_SAVE_MS, and a refusal keeps the editor open with the
                      // reason. Offline it is queued: the editor closes, and a late refusal goes to the save tray.
                      if (await whenQueued(save, PART_SAVE_MS + 2500) === 'queued') void save.catch(refused);
                    })} />
                );
              })}
            </ol>
          </details>
        );
      })}
    </div>
  );
}
