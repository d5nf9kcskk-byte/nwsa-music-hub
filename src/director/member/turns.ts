/**
 * Synced page turns (#reader-longtail, docs/reader-longtail.md): one player
 * leads the turns of a file and others reading the same file may follow.
 * Pure: imports nothing and runs nothing at import. Pinned by
 * turns.selfcheck.ts; the rules are proved in scripts/turns.emulator-check.mjs.
 *
 * Firestore: `turns/{partKey}/leads/{leader}` = `{ page, at, name }`, there
 * only while that player leads. `partKey` is the marks' key for the file
 * (markKey), `leader` the marks' owner id, `page` the FILE's own page (a
 * concert book maps it to its reader page, as bookmarks do), `at` the time
 * of the turn. A file of the leader's own library has its lead at
 * `library/{owner}/turns/{fileId}` instead, the same doc, which only its
 * owner reads (their second device).
 */
import type { PartSpan } from './markings.ts';

/** A lead with no turn for this long is offered to nobody (its device closed without a word). */
export const LEAD_FRESH_MS = 2 * 60 * 60 * 1000;
export const leadsPath = (key: string) => `turns/${key}/leads`;

export interface Lead { leader: string; path: string; page: number; at: number; name: string }

/** A library file's id, from its Storage path `members/library/{owner}/{fileId}`; '' for any other path. */
export const libraryFileOf = (path: string, owner: string): string => {
  const m = /^members\/library\/([^/]+)\/([A-Za-z0-9]{20})$/.exec(path);
  return m && m[1] === owner ? m[2] : '';
};

/** Where `owner`'s lead on the file at `path` (whose marks' key is `key`) is kept: [collection, doc id]. */
export const ownLeadAt = (path: string, key: string, owner: string): [string, string] => {
  const file = libraryFileOf(path, owner);
  return file ? [`library/${owner}/turns`, file] : [leadsPath(key), owner];
};

/** What a leader writes at a turn. */
export const leadDoc = (page: number, at: number, name: string) => ({ page: Math.max(1, Math.round(page)), at: Math.round(at), name });

/** One stored doc as a lead, or null: nothing in it is trusted. */
export function readLead(leader: string, path: string, d: unknown): Lead | null {
  const o = d as { page?: unknown; at?: unknown; name?: unknown } | null | undefined;
  if (!o || typeof o.page !== 'number' || !Number.isInteger(o.page) || o.page < 1 || typeof o.at !== 'number' || !Number.isFinite(o.at)) return null;
  return { leader, path, page: o.page, at: o.at, name: typeof o.name === 'string' ? o.name.slice(0, 100) : '' };
}

/**
 * Who is leading on what is open, newest turn first, one line a leader: each
 * leader's latest doc across the open parts (a concert book has several),
 * leaving out stale ones. `docs`: by part path, then by leader id.
 */
export function leads(docs: ReadonlyMap<string, ReadonlyMap<string, unknown>>, now: number): Lead[] {
  const best = new Map<string, Lead>();
  for (const [path, byLeader] of docs) for (const [leader, d] of byLeader) {
    const l = readLead(leader, path, d);
    // A clock a little ahead is still now; one far ahead is not believed.
    if (!l || now - l.at > LEAD_FRESH_MS || l.at - now > LEAD_FRESH_MS) continue;
    const was = best.get(leader);
    if (!was || l.at > was.at) best.set(leader, l);
  }
  return [...best.values()].sort((a, b) => b.at - a.at);
}

/** The reader page a lead is on in what is open, or 0 when that page is not in it. */
export function leadPage(spans: readonly PartSpan[], lead: Pick<Lead, 'path' | 'page'>): number {
  const s = spans.find(p => p.path === lead.path && lead.page <= p.count);
  return s ? s.start + lead.page - 1 : 0;
}
