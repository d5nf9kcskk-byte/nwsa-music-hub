/**
 * A principal runs their own section's chairs (#principal-assign, personnel
 * orgs; Grant, 2026-12-19: "All players marked as principal should be able to
 * view all of the parts for their section and then also make assignments, all
 * within their musician login").
 *
 * Seeing the parts is not here: `partsForPlayer` already hands a principal
 * every book of the section they lead, marked `bowing` (#reader-layers).
 * This module is the ASSIGNING half, the ONE answer for both sides:
 *
 * - `sectionDesks`: what the `memberHome` projection adds for a principal,
 *   and only for the section they lead on a concert they are called to: who
 *   else that concert seats in the section (first name first, chair), and the
 *   concert's part changes on that section's books. A change naming a player
 *   from another section carries a count, never their id (a roster id can be
 *   a name slug).
 * - `sectionChange`: the `memberPart` function's `{ assign }` test. The chair
 *   must be a chair of a posted part of a piece on that concert, a book of the
 *   section the caller leads there; everyone named must be a section player
 *   on that concert. It returns the change to apply to the list AS STORED,
 *   in a transaction (applyPartChange, the office's own one-chair save, #326).
 *
 * Pure and Node-loadable: only memberView.ts and personName.ts.
 */
import { chairHeld, isSectionBook, partChairs, withConcertChairs, withPrincipals, type Principal } from './memberView.ts';
import { displayName } from './personName.ts';

type Doc = Record<string, unknown>;
const key = (s?: string) => (s ?? '').trim().toLowerCase();
const list = (v: unknown): Doc[] => (Array.isArray(v) ? v : []).filter((d): d is Doc => !!d && typeof d === 'object');
const str = (v: unknown) => (typeof v === 'string' ? v : undefined);
const num = (v: unknown) => (typeof v === 'number' ? v : undefined);

/** The projection's keys, pinned by memberView.selfcheck.ts. */
export const MEMBER_SECTION_KEYS = ['eventId', 'section', 'players', 'holders'] as const;
export const MEMBER_SECTION_PLAYER_KEYS = ['id', 'name', 'seat'] as const;
export const MEMBER_SECTION_HOLDER_KEYS = ['pieceId', 'label', 'personnelIds', 'others'] as const;

export interface SectionPlayer { id: string; name: string; seat?: number }
/** A part change on one of the section's books. `others`: how many it names from outside the section. */
export interface SectionHolder { pieceId: string; label: string; personnelIds: string[]; others?: number }
export interface MemberSection { eventId: string; section: string; players: SectionPlayer[]; holders: SectionHolder[] }

/**
 * The players one concert seats in `section`, among `called` (the players the
 * concert calls, playersCalled): roster rows after the concert's own chairs
 * and principal marks (withConcertChairs, then withPrincipals, as everywhere),
 * and anyone with an extra seat there. By chair, then name.
 */
export function sectionPlayers(
  section: string, concert: Doc, roster: { id: string; data: Doc }[], called: ReadonlySet<string>,
): SectionPlayer[] {
  const people = roster.filter(r => called.has(r.id)).map(r => ({ id: r.id, section: str(r.data.section), seat: num(r.data.seat), name: str(r.data.name) ?? '' }));
  const chairs = list(concert.chairs).filter(c => typeof c.personnelId === 'string' && typeof c.section === 'string')
    .map(c => ({ personnelId: c.personnelId as string, section: c.section as string, seat: num(c.seat) }));
  const doubles = list(concert.doubles).filter(d => typeof d.personnelId === 'string' && typeof d.section === 'string' && called.has(d.personnelId as string))
    .map(d => ({ personnelId: d.personnelId as string, section: d.section as string, seat: num(d.seat) }));
  const principals = list(concert.principals).filter(x => typeof x.section === 'string' && typeof x.personnelId === 'string') as unknown as Principal[];
  const seated = withPrincipals(withConcertChairs(people, chairs), doubles, principals);
  const names = new Map(people.map(p => [p.id, displayName(p.name)]));
  const out = new Map<string, SectionPlayer>();
  for (const p of seated.people) if (key(p.section) === key(section)) out.set(p.id, { id: p.id, name: names.get(p.id) ?? '', ...(p.seat != null ? { seat: p.seat } : {}) });
  for (const d of seated.doubles) if (key(d.section) === key(section) && !out.has(d.personnelId) && names.has(d.personnelId)) {
    out.set(d.personnelId, { id: d.personnelId, name: names.get(d.personnelId) ?? '', ...(d.seat != null ? { seat: d.seat } : {}) });
  }
  return [...out.values()].sort((a, b) => (a.seat ?? 999) - (b.seat ?? 999) || a.name.localeCompare(b.name));
}

/** The sections this player leads on this concert, where the concert seats them in it. */
export function ledSections(personnelId: string, concert: Doc, players: (section: string) => SectionPlayer[]): string[] {
  return list(concert.principals)
    .filter(x => x.personnelId === personnelId && typeof x.section === 'string' && (x.section as string).trim())
    .map(x => x.section as string)
    .filter(s => players(s).some(p => p.id === personnelId));
}

/**
 * What memberHome adds for a principal (MEMBER_SECTION_KEYS). `concerts` are
 * the concertPersonnel docs of the CONCERTS the player is called to and that
 * are not over (the caller decides which); `calledOn` answers who each one
 * calls. Nothing for a concert they do not lead.
 */
export function sectionDesks(
  personnelId: string, concerts: { id: string; data: Doc }[], roster: { id: string; data: Doc }[],
  calledOn: (eventId: string) => ReadonlySet<string>,
): MemberSection[] {
  return concerts.flatMap(c => {
    const called = calledOn(c.id);
    if (!called.has(personnelId)) return [];
    const players = (s: string) => sectionPlayers(s, c.data, roster, called);
    return ledSections(personnelId, c.data, players).map(section => {
      const mates = players(section);
      const ids = new Set(mates.map(p => p.id));
      const holders = list(c.data.partHolders)
        .filter(h => typeof h.pieceId === 'string' && typeof h.label === 'string' && Array.isArray(h.personnelIds)
          && isSectionBook({ label: h.label as string }, { section }))
        .map(h => {
          const all = (h.personnelIds as unknown[]).filter((x): x is string => typeof x === 'string');
          const others = all.filter(x => !ids.has(x)).length;
          return { pieceId: h.pieceId as string, label: h.label as string, personnelIds: all.filter(x => ids.has(x)), ...(others ? { others } : {}) };
        });
      return { eventId: c.id, section, players: mates, holders };
    });
  });
}

/** Who holds one chair now, as the principal's page shows it: the stored change, else the section's usual players. */
export function chairHolders(desk: MemberSection, pieceId: string, file: string, chair: string): { ids: string[]; others: number; changed: boolean } {
  const own = desk.holders.find(h => h.pieceId === pieceId && h.label === chair);
  const h = own ?? (chair !== file ? desk.holders.find(x => x.pieceId === pieceId && x.label === file) : undefined);
  const usual = usualIds(desk, file, chair);
  if (!h) return { ids: usual, others: 0, changed: false };
  // As the office's sheet reads it (PartRow.changed): a change that names the usual players again is no change.
  const same = !h.others && h.personnelIds.length === usual.length && h.personnelIds.every(id => usual.includes(id));
  return { ids: h.personnelIds, others: h.others ?? 0, changed: !same };
}

/** The section players who play this chair with no change: by their seat in the section. */
export function usualIds(desk: Pick<MemberSection, 'section' | 'players'>, file: string, chair: string): string[] {
  return desk.players.filter(p => chairHeld(file, chair, [{ section: desk.section, seat: p.seat }]) != null).map(p => p.id);
}

/** The section's chairs on one piece: each chair of each posted part that is a book of the section (never a score). */
export function sectionChairs(section: string, parts: readonly { label: string; role?: string }[]): { file: string; chair: string }[] {
  return parts.filter(p => p.role !== 'score' && typeof p.label === 'string')
    .flatMap(p => partChairs(p.label).map(chair => ({ file: p.label, chair })))
    .filter(x => isSectionBook({ label: x.chair }, { section }));
}

export const ASSIGN_REFUSED = 'You can change chairs only in the section you lead, on that concert. Ask the office.';

/**
 * The `{ assign }` request, checked. `desk` is the caller's own, built by
 * sectionDesks on the server's read (never sent by the page); `piece` the
 * repertoire doc; `concert` the event. `ids: null` puts the chair back to the
 * usual players. Answers the change for applyPartChange, or a refusal.
 */
export function sectionChange(
  desk: MemberSection | undefined,
  piece: { id: string; eventIds?: unknown; memberParts?: unknown },
  concert: { id: string; pieceIds?: unknown },
  label: unknown, ids: unknown,
): { change: { pieceId: string; label: string; ids: string[] | null; usualIds: string[]; file: string } } | { refused: string } {
  if (!desk || desk.eventId !== concert.id) return { refused: ASSIGN_REFUSED };
  const onConcert = (Array.isArray(concert.pieceIds) && concert.pieceIds.includes(piece.id))
    || (Array.isArray(piece.eventIds) && piece.eventIds.includes(concert.id));
  if (!onConcert || typeof label !== 'string') return { refused: ASSIGN_REFUSED };
  const parts = list(piece.memberParts).filter(p => typeof p.label === 'string') as { label: string; role?: string }[];
  const chair = sectionChairs(desk.section, parts).find(x => x.chair === label);
  if (!chair) return { refused: ASSIGN_REFUSED };
  if (ids !== null && (!Array.isArray(ids) || ids.length > desk.players.length || !ids.every(x => typeof x === 'string' && desk.players.some(p => p.id === x)))) {
    return { refused: 'Pick players from your section on this concert.' };
  }
  return { change: { pieceId: piece.id, label, ids: ids === null ? null : [...new Set(ids as string[])], usualIds: usualIds(desk, chair.file, label), file: chair.file } };
}
