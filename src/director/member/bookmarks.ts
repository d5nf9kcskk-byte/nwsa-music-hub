/**
 * Where bookmarks lie in what is open, and what is saved when one is made,
 * changed or taken off (#reader-bookmarks). A bookmark is kept with its part, at
 * that part file's own page; the screen works in the reader's pages, which in a
 * concert book run one part into the next. This is the one place the two meet.
 * No screen and no store here: BookmarksPanel.tsx and PartReader.tsx use it.
 * Pinned by bookmarks.selfcheck.ts.
 */
import { pageRef, type PartSpan } from './markings.ts';
import { MAX_BOOKMARKS, withBookmark, type Bookmark } from './layers.ts';

/** A bookmark and where it is now: its part, and the reader's page. */
export interface Placed extends Bookmark { path: string; at: number }

/** Every open part's bookmarks, in reading order. One whose page is not there (a shorter file posted since, or taken out by the player) is not listed, and stays kept. */
export function placedBookmarks(parts: readonly PartSpan[], pages: number, prefs: ReadonlyMap<string, { bm: readonly Bookmark[] }>): Placed[] {
  const at = new Map<string, number>();
  for (let n = 1; n <= pages; n++) { const r = pageRef(parts, n); if (r && !at.has(`${r.path}|${r.page}`)) at.set(`${r.path}|${r.page}`, n); } // a page shown twice (#reader-rearrange): its first place
  return [...prefs].flatMap(([path, p]) => p.bm.map(b => ({ ...b, path, at: at.get(`${path}|${b.p}`) ?? 0 }))).filter(b => b.at).sort((a, b) => a.at - b.at);
}

/** How long a list just saved is built on, while the store may not have answered. */
export const SENT_MS = 5000;

/**
 * The list the next save is made from. The screen hears of a save only when the store answers, so a second change made
 * before then would be built on the old list and undo the first. Not for good: a refused save, or a newer list from
 * another device, takes over again.
 */
export function listToBuildOn(sent: { bm: readonly Bookmark[]; at: number } | undefined, stored: readonly Bookmark[], now = Date.now()): readonly Bookmark[] {
  return sent && now - sent.at < SENT_MS ? sent.bm : stored;
}

/** A list on its way to the store, with when it went. */
export const asSent = (bm: readonly Bookmark[]) => ({ bm, at: Date.now() });

/** "Bookmark 1", "Bookmark 2": the first number no bookmark on the list has. */
export function suggestedName(list: readonly { n: string }[]): string {
  const taken = new Set(list.map(b => b.n));
  let k = 1;
  while (taken.has(`Bookmark ${k}`)) k++;
  return `Bookmark ${k}`;
}

/**
 * The part and its new list, to save: a bookmark on the reader's page `to`,
 * moved there from `from` when it was changed. With no name, the one on `to`
 * comes off. One a page: what was on `to` is replaced. 'full' when the part
 * holds all it can (withBookmark would drop one without a word). 'other' where
 * `from` is another part's page: one is kept with its part. null where no part
 * is (a TACET page).
 */
export function putBookmark(parts: readonly PartSpan[], listOf: (path: string) => readonly Bookmark[], to: number, name: string, colour?: string, from?: number): { path: string; bm: Bookmark[] } | 'full' | 'other' | null {
  const now = pageRef(parts, to), was = from === undefined ? null : pageRef(parts, from);
  if (!now) return null;
  if (was && was.path !== now.path) return 'other';
  const had = was ? withBookmark(listOf(now.path), was.page) : listOf(now.path);
  if (name.trim() && had.length >= MAX_BOOKMARKS && !had.some(b => b.p === now.page)) return 'full';
  return { path: now.path, bm: withBookmark(had, now.page, name, colour) };
}
