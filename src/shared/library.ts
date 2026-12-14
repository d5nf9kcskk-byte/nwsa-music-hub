/**
 * A member's own library (#reader-library, personnel orgs only;
 * docs/reader-library.md). The limits and the words both sides stand on:
 * the `memberLibrary` function (functions/src/memberLibrary.ts) enforces
 * them, the screen only says them. Pure: imports nothing, runs nothing at
 * import. Pinned by library.selfcheck.ts.
 */

/** One file. Also in the Storage rule (scripts/gate-rules.mjs): change both. */
export const MAX_FILE_BYTES = 25 * 1024 * 1024;
/** One member's whole library, unless `library/{owner}.quota` says otherwise. */
export const QUOTA_BYTES = 500 * 1024 * 1024;
export const MAX_FILES = 500;
export const MAX_TITLE = 200;
export const MAX_COMPOSER = 120;
export const MAX_TAG = 30;
export const MAX_TAGS = 10;
export const MAX_SETLIST_ITEMS = 100;
export const MAX_SETLISTS = 50;
export const MAX_SETLIST_NAME = 120;
/** How long an upload the server let in may take to arrive. */
export const PENDING_MS = 10 * 60 * 1000;
/** A piece sent to a colleague waits this long for an answer. */
export const OFFER_MS = 30 * 24 * 60 * 60 * 1000;
export const SENDS_A_DAY = 20;
/** A recipient holds at most this many unanswered offers; more are dropped unsaid. */
export const MAX_WAITING = 30;

export const FILE_ID = /^[A-Za-z0-9]{20}$/;
/** The ONE place a library file's Storage path is built. `owner`: a roster id, or `staff:<uid>`. */
export const libraryPath = (owner: string, fileId: string) => `members/library/${owner}/${fileId}`;
export const isLibraryPath = (path: string) => path.startsWith('members/library/') && !path.includes('..');

export interface LibraryMeta { title: string; composer: string; tags: string[]; hire: boolean }
/** What the member reads of one of their files (`library/{owner}/files/{id}`). */
export interface LibraryFile extends LibraryMeta {
  id: string;
  state: 'pending' | 'copying' | 'ready';
  size: number;
  sha256?: string;
  /** It arrived by a send: who from. Such a file is never sent on. */
  from?: { name: string };
  at: number;
}
export type SetlistItem = { k: 'lib'; id: string } | { k: 'part'; path: string; label: string; piece: string };
export interface Setlist { id: string; name: string; items: SetlistItem[]; at: number }
export interface LibraryOffer { id: string; fromName: string; title: string; composer: string; size: number; marks: boolean; at: number; exp: number }

const line = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');

/** Title, composer, tags and the hire tick as they are stored, whatever was sent. null: no title. */
export function cleanMeta(v: unknown): LibraryMeta | null {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  const title = line(o.title, MAX_TITLE);
  if (!title) return null;
  const seen = new Set<string>();
  const tags = (Array.isArray(o.tags) ? o.tags : []).map(t => line(t, MAX_TAG)).filter(t => {
    const k = t.toLowerCase();
    if (!t || seen.has(k)) return false;
    seen.add(k);
    return true;
  }).slice(0, MAX_TAGS);
  return { title, composer: line(o.composer, MAX_COMPOSER), tags, hire: o.hire === true };
}

/** "Sonata no. 2.pdf" → "Sonata no. 2": the title an import starts with. */
export const titleFromFileName = (name: string) => line(name.replace(/\.pdf$/i, '').replace(/[_]+/g, ' '), MAX_TITLE) || 'Untitled';

/** Tags as typed in one box: commas between them. */
export const parseTags = (text: string) => cleanMeta({ title: 'x', tags: text.split(',') })!.tags;

const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/**
 * Search on the device: every word typed must be in the title, the composer
 * or a tag, accents and case aside ("dvorak" finds "Dvořák"). No words: all.
 * Newest first.
 */
export function searchLibrary<T extends { title: string; composer: string; tags: string[]; at: number }>(files: readonly T[], query: string): T[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  return files
    .filter(f => { const hay = fold([f.title, f.composer, ...f.tags].join(' \n ')); return words.every(w => hay.includes(w)); })
    .sort((a, b) => b.at - a.at);
}

/** "12.3 MB". */
export const mb = (bytes: number) => `${(bytes / (1024 * 1024)).toFixed(bytes >= 10 * 1024 * 1024 ? 0 : 1)} MB`;

/** May this file be sent to a colleague? Only one the member imported, and not hire or rental music. */
export const sendable = (f: { state: string; from?: unknown; hire?: boolean }) => f.state === 'ready' && !f.from && f.hire !== true;

/** A setlist's items as stored: known shapes only, in order, capped. */
export function cleanItems(v: unknown): SetlistItem[] {
  const out: SetlistItem[] = [];
  for (const raw of Array.isArray(v) ? v : []) {
    const i = raw as { k?: unknown; id?: unknown; path?: unknown; label?: unknown; piece?: unknown } | null;
    if (!i || typeof i !== 'object') continue;
    if (i.k === 'lib' && typeof i.id === 'string' && FILE_ID.test(i.id)) out.push({ k: 'lib', id: i.id });
    else if (i.k === 'part' && typeof i.path === 'string' && i.path.startsWith('members/parts/') && i.path.length <= 500)
      out.push({ k: 'part', path: i.path, label: line(i.label, 120), piece: line(i.piece, MAX_TITLE) });
    if (out.length >= MAX_SETLIST_ITEMS) break;
  }
  return out;
}

/** Move item `from` to `to` (both clamped): the up and down buttons. */
export function moveItem<T>(items: readonly T[], from: number, to: number): T[] {
  const out = [...items];
  if (from < 0 || from >= out.length) return out;
  const [it] = out.splice(from, 1);
  out.splice(Math.max(0, Math.min(to, out.length)), 0, it);
  return out;
}
