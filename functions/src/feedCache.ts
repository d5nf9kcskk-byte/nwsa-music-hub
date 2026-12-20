import type { Firestore } from 'firebase-admin/firestore';
import { tokenMatches } from './appointmentsFeed.ts';

/**
 * In-memory cache of a built calendar body (Dec 2026, #feed-cache).
 *
 * Calendar apps poll a subscribed .ics around the clock, and every poll used
 * to rebuild the calendar from Firestore: about 1.1 million document reads a
 * day for two subscriptions, most of them the events window re-read by
 * staffFeed. A body built in the last FEED_TTL_MS is served again from this
 * instance's memory instead.
 *
 * The token is checked on EVERY request, before the cache is consulted, from
 * the token doc read fresh each time. So a wrong token never receives a cached
 * body, and resetting a token revokes the old one on the very next request,
 * exactly as before. A refusal is never cached: nothing is stored unless the
 * token matched and the build finished.
 *
 * Keyed per feed and, for a per-person feed, per email. Keys exist only for
 * requests that passed the token check, so the map is bounded by the number
 * of people holding a link.
 */
export const FEED_TTL_MS = 24 * 60 * 60 * 1000; // BREAK-SLOWDOWN (was 20 * 60 * 1000); restore Jan 3 2027

/** staffFeed's own TTL (Grant, 2026-12-13). Each build reads the whole
 *  events window (about 2,200 docs), so it waits an hour between builds. */
export const STAFF_FEED_TTL_MS = 24 * 60 * 60 * 1000; // BREAK-SLOWDOWN (was 60 * 60 * 1000); restore Jan 3 2027

/** What a successful feed response tells the client. `private`: no shared
 *  cache may keep it. The in-memory cache above is the real saving; this only
 *  spares a client that honours it from asking again within 15 minutes. */
export const FEED_CACHE_CONTROL = 'private, max-age=900';

export type FeedCache = Map<string, { body: string; at: number }>;

export type FeedResult = { status: 200; body: string } | { status: 404 } | { status: 503 };

/**
 * Token check, then the cached body or a fresh build. `readExpected` reads the
 * token doc; if it throws, the answer is 503 (retry), never the calendar.
 * A missing token, a missing doc and a wrong token are one 404.
 */
export async function serveFeed(
  cache: FeedCache,
  key: string,
  given: string,
  readExpected: () => Promise<string | undefined>,
  build: () => Promise<string>,
  now: number = Date.now(),
  ttlMs: number = FEED_TTL_MS,
): Promise<FeedResult> {
  let expected: string | undefined;
  try {
    expected = await readExpected();
  } catch {
    return { status: 503 };
  }
  if (!expected || !tokenMatches(given, expected)) return { status: 404 };

  const hit = cache.get(key);
  if (hit && now - hit.at < ttlMs) return { status: 200, body: hit.body };

  const body = await build();
  cache.set(key, { body, at: now });
  return { status: 200, body };
}

/**
 * Read only the named docs of a collection (one read per doc), instead of the
 * whole collection. Ids that cannot be a document id are skipped: they would
 * have matched no document in a full read either.
 */
export async function docsById(db: Firestore, collection: string, ids: Iterable<unknown>) {
  const wanted = new Set<string>();
  for (const id of ids) {
    if (typeof id === 'string' && id && !id.includes('/') && id !== '.' && id !== '..'
      && !/^__.*__$/.test(id)) wanted.add(id);
  }
  if (wanted.size === 0) return [];
  return db.getAll(...[...wanted].map(id => db.collection(collection).doc(id)));
}
