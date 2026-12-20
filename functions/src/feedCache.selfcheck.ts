/**
 * Self-check for the feed cache (#feed-cache).
 * Run: node --experimental-strip-types functions/src/feedCache.selfcheck.ts
 *
 * Pins the four promises that let a calendar body be served from memory
 * without weakening the token: a second request inside the TTL reads nothing
 * but the token doc, an expired body is rebuilt, a wrong token is refused even
 * while a body sits in the cache, and a reset token revokes the old one on the
 * next request. Also pins that the handlers use it and that refusals are never
 * cached or cacheable.
 */
import { readFileSync } from 'node:fs';
import { FEED_CACHE_CONTROL, FEED_TTL_MS, STAFF_FEED_TTL_MS, serveFeed, type FeedCache } from './feedCache.ts';
import { buildLessonsIcs } from './lessonsFeed.ts';

function assert(cond: unknown, msg: string): void {
  if (!cond) { console.error('FAIL:', msg); process.exit(1); }
}

// A stand-in Firestore that counts every read the calendar build makes.
let buildReads = 0;
const db = {
  collection(name: string) {
    if (name === 'lessons') {
      const chain = {
        where: () => chain,
        async get() {
          buildReads++;
          return { docs: [{ id: 'l1', data: () => ({ date: '2026-12-14', studentId: 's1', status: 'Scheduled' }) }] };
        },
      };
      return chain;
    }
    if (name === 'studentsPublic') return { doc: (id: string) => ({ id }) };
    throw new Error(`unexpected read: ${name}`);
  },
  async getAll(...refs: { id: string }[]) {
    buildReads++;
    return refs.map(r => ({ id: r.id, exists: true, get: () => 'Ana Gómez' }));
  },
} as never;

let stored = 'a'.repeat(32);
let tokenReads = 0;
const readExpected = async () => { tokenReads++; return stored; };
const build = () => buildLessonsIcs(db);
const cache: FeedCache = new Map();
const T0 = 1_000_000;

// ── First request builds.
const first = await serveFeed(cache, 'lessons', stored, readExpected, build, T0);
assert(first.status === 200 && 'body' in first && first.body.includes('Ana Gómez'), 'first request serves the calendar');
const readsAfterFirst = buildReads;
assert(readsAfterFirst > 0, 'the first request read Firestore');

// ── A second request inside the TTL reads nothing but the token doc.
const second = await serveFeed(cache, 'lessons', stored, readExpected, build, T0 + FEED_TTL_MS - 1);
assert(second.status === 200 && 'body' in second && 'body' in first && second.body === first.body, 'second request serves the same body');
assert(buildReads === readsAfterFirst, 'a second request within the TTL does not re-query Firestore');
assert(tokenReads === 2, 'but it DID read the token doc again');

// ── A wrong token is refused even while a body sits in the cache.
const wrong = await serveFeed(cache, 'lessons', 'b'.repeat(32), readExpected, build, T0 + 1);
assert(wrong.status === 404 && !('body' in wrong), 'a wrong token is refused with a cached body present');
assert(buildReads === readsAfterFirst, 'and a refusal builds nothing');

// ── Rotation: the old token is refused on the very next request.
const old = stored;
stored = 'c'.repeat(32);
const revoked = await serveFeed(cache, 'lessons', old, readExpected, build, T0 + 2);
assert(revoked.status === 404, 'a reset token revokes the old one immediately, cache or no cache');
const fresh = await serveFeed(cache, 'lessons', stored, readExpected, build, T0 + 3);
assert(fresh.status === 200, 'the new token is served');

// ── No token doc / a deleted token: refused, same 404.
stored = undefined as unknown as string;
assert((await serveFeed(cache, 'lessons', old, readExpected, build, T0 + 4)).status === 404,
  'a deleted token refuses everyone, cache or no cache');
stored = '';
assert((await serveFeed(cache, 'lessons', '', readExpected, build, T0 + 4)).status === 404,
  'a blank stored token never matches, not even a blank one');
stored = 'c'.repeat(32);

// ── A token doc that cannot be read is a 503, never the cached calendar.
const broken = await serveFeed(cache, 'lessons', stored, async () => { throw new Error('down'); }, build, T0 + 5);
assert(broken.status === 503 && !('body' in broken), 'a failed token read never serves the cache');

// ── An expired body is rebuilt.
await serveFeed(cache, 'lessons', stored, readExpected, build, T0 + FEED_TTL_MS);
assert(buildReads > readsAfterFirst, 'an expired cache rebuilds from Firestore');

// ── Refusals never enter the cache; keys are separate per person.
const perPerson: FeedCache = new Map();
await serveFeed(perPerson, 'x@nwsa.edu', 'b'.repeat(32), readExpected, build, T0);
assert(perPerson.size === 0, 'a refused request stores nothing');
const n = buildReads;
await serveFeed(perPerson, 'x@nwsa.edu', stored, readExpected, build, T0);
await serveFeed(perPerson, 'y@nwsa.edu', stored, readExpected, build, T0);
assert(buildReads === n + 4 && perPerson.size === 2, 'two people never share one cached body');

// ── staffFeed waits an hour: a body 59 minutes old is served, 60 rebuilds.
const staff: FeedCache = new Map();
await serveFeed(staff, 's@nwsa.edu', stored, readExpected, build, T0, STAFF_FEED_TTL_MS);
const m = buildReads;
await serveFeed(staff, 's@nwsa.edu', stored, readExpected, build, T0 + STAFF_FEED_TTL_MS - 1, STAFF_FEED_TTL_MS);
assert(buildReads === m, 'staffFeed serves its cached body for the whole hour');
await serveFeed(staff, 's@nwsa.edu', stored, readExpected, build, T0 + STAFF_FEED_TTL_MS, STAFF_FEED_TTL_MS);
assert(buildReads > m, 'and rebuilds after it');
assert(STAFF_FEED_TTL_MS === 24 * 60 * 60 * 1000, 'staffFeed caches for a day (break; was 60 minutes)');
const indexSrc = readFileSync(new URL('./index.ts', import.meta.url), 'utf8');
const staffHandler = indexSrc.slice(indexSrc.indexOf('export const staffFeed = '));
assert(staffHandler.slice(0, staffHandler.indexOf('\n});')).includes('STAFF_FEED_TTL_MS'), 'the staffFeed handler uses the hour');

// ── The TTL and the header are what was asked for.
assert(FEED_TTL_MS === 24 * 60 * 60 * 1000, 'the cache lives a day (break; was 20 minutes)');
assert(FEED_CACHE_CONTROL === 'private, max-age=900', 'success responses: private, max-age=900');

// ── The three handlers go through it, and refusals stay no-store.
const index = readFileSync(new URL('./index.ts', import.meta.url), 'utf8');
for (const [fn, cacheName] of [['lessonsFeed', 'lessonsCache'], ['appointmentsFeed', 'appointmentsCache'], ['staffFeed', 'staffCache']]) {
  const start = index.indexOf(`export const ${fn} = `);
  const body = index.slice(start, index.indexOf('\n});', start));
  assert(start > 0, `${fn} is exported`);
  assert(body.includes(`serveFeed(\n    ${cacheName},`), `${fn} serves through its own cache`);
  assert(body.includes("res.set('Access-Control-Allow-Origin', ALLOWED_ORIGIN);"), `${fn} sets CORS before any answer`);
  assert((body.match(/build\w*Ics\(/g) ?? []).length === 1, `${fn} builds only inside serveFeed`);
}
const send = index.slice(index.indexOf('function sendFeed'), index.indexOf('export const lessonsFeed'));
assert(send.includes('FEED_CACHE_CONTROL') && !send.includes('private, no-store'), 'a success says private, max-age=900');
assert(send.includes("if (result.status === 404) { deny(); return; }"), 'a 404 is the one generic deny');
assert(/503[\s\S]*'no-store'/.test(send), 'a 503 is no-store');

console.log('feedCache.selfcheck: OK');
