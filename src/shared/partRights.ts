/**
 * A posted part's rights class (#reader-addon, docs/reader-addon.md §2):
 * public domain, an owned edition, or hire material. One pure module decides
 * for the memberPart function, the ingest script, the librarian's upload and
 * the player page, so they never disagree.
 *
 * Hire material is blocked from distribution (memberPart refuses it) and from
 * export (the player page will not open or keep it) unless a publisher's
 * permission is recorded, and then only through its end date.
 */
export type RightsClass = 'pd' | 'owned' | 'hire';
export interface PartRights { c: RightsClass; holder: string; until?: string; permit?: string }

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

/**
 * The part's rights: its own `rights`, else read from the piece's
 * `partsLicence.status` (public-domain → pd; own or purchased → owned).
 * With neither, undefined: served as before, so nothing already posted changes.
 * A `rights` that is there but unreadable counts as hire with no permission,
 * so a damaged entry is held back, never let through.
 */
export function partRights(part: { rights?: unknown } | undefined, licence?: { status?: unknown } | null): PartRights | undefined {
  const r = part?.rights;
  if (r != null) {
    const o = (typeof r === 'object' ? r : {}) as Record<string, unknown>;
    const c = o.c === 'pd' || o.c === 'owned' || o.c === 'hire' ? o.c : 'hire';
    const until = str(o.until), permit = str(o.permit);
    return { c, holder: str(o.holder), ...(DATE.test(until) ? { until } : {}), ...(permit ? { permit } : {}) };
  }
  const s = licence?.status;
  if (s === 'public-domain') return { c: 'pd', holder: 'Public domain' };
  if (s === 'own' || s === 'purchased') return { c: 'owned', holder: '' };
  return undefined;
}

/** Why this part may not go out today ('YYYY-MM-DD', the org's date), or null if it may. */
export function rightsBlock(r: PartRights | undefined, today: string): string | null {
  if (r?.c !== 'hire') return null;
  if (!r.permit || !r.until) return 'This part is hire material with no publisher permission on file. Ask the librarian.';
  if (today > r.until) return `The publisher's permission for this part ended on ${r.until}. Ask the librarian.`;
  return null;
}

/**
 * What is wrong with rights a librarian sends with a new part, or null.
 * The function trusts nothing else: the class, a holder, and for hire a
 * permission note and an end date that is not already past.
 */
export function rightsRefusal(input: unknown, today: string): string | null {
  const o = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  if (o.c !== 'pd' && o.c !== 'owned' && o.c !== 'hire') return 'Say whether the part is public domain, an edition you own, or hire material.';
  const holder = str(o.holder);
  if (o.c !== 'pd' && !holder) return 'Say who holds the rights.';
  if (holder.length > 200 || str(o.permit).length > 500) return 'That is too long.';
  if (o.c === 'hire') {
    if (!str(o.permit)) return 'Hire material needs the publisher\'s permission recorded.';
    if (!DATE.test(str(o.until))) return 'Hire material needs the date the permission ends.';
    if (str(o.until) < today) return 'That permission has already ended.';
  }
  return null;
}

/** The rights as stored on the part: only the fields that belong. Call after rightsRefusal. */
export function cleanRights(input: Record<string, unknown>): PartRights {
  const c = input.c as RightsClass;
  return {
    c, holder: c === 'pd' && !str(input.holder) ? 'Public domain' : str(input.holder),
    ...(c === 'hire' ? { until: str(input.until), permit: str(input.permit) } : {}),
  };
}
