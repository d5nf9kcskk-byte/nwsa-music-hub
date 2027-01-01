/**
 * YouTube search for the reader (#reader-youtube, AISO only;
 * docs/reader-longtail.md): the server's half. The `youtubeSearch` function
 * (personnelIndex.ts) finds out who is asking, then calls this.
 *
 * Why a server: the Google key. It is a Secret Manager secret this one
 * function reads, sent to Google in a header, and never in an address, an
 * answer or a log line.
 *
 * What it keeps, and the privacy page says the same (PlayerPrivacy.tsx;
 * change one and the other): an answer from Google
 * under a hash of the words (`youtubeSearches`: no words, no person), used
 * again for a day; and the day's counts (`youtubeUse/<day>`, a person as a
 * hash). Both carry `expireAt` and are deleted by the next new search or the
 * library sweep (`sweepYouTube`), and by Firestore's own expiry where it is
 * switched on. No client reads either: no rule names them.
 *
 * Plain values and Dates only in what is written, as in memberLibrary.ts.
 */
import { createHash } from 'node:crypto';
import type { Firestore } from 'firebase-admin/firestore';
import { LINKS_A_DAY, SEARCHES_ALL_DAY, SEARCHES_A_DAY, TITLES_AT_ONCE, TITLES_A_DAY, isVideoId, searchWords, type Video } from '../../src/shared/youtube.ts';

/** 424: Google did not answer as it should. A 4xx, so the reader shows the words (libraryStore.ts `call`). */
export type Refusal = { status: 400 | 404 | 424 | 429; message: string };
export type Answer = { status: 200; videos: Video[] | Pick<Video, 'id' | 'title'>[] };
const no = (status: Refusal['status'], message: string): Refusal => ({ status, message });

const DAY_MS = 864e5;
const GOOGLE = 'https://www.googleapis.com/youtube/v3/';
const PATIENCE_MS = 10_000;
const SEARCHED = 'You have made all your new YouTube searches for today. You can still paste a link, or look on YouTube.';
const ALL_USED_UP = 'The orchestra has used all its YouTube searches for today. You can still paste a link, or look on YouTube.';
const LINKS_USED_UP = 'YouTube answers no more questions from the Hub today. Try again tomorrow.';
const NOT_READY = 'YouTube search is not working yet. You can still look on YouTube itself. If it stays this way, tell the office.';
const BUSY = 'YouTube is busy. Try again in a few minutes.';
const NO_ANSWER = 'YouTube did not answer. Try again in a moment.';
const NOT_PLAYABLE = 'That video cannot play here. It may be private, removed, live now or made for children, or its owner may keep it on YouTube.';

const hash = (s: string) => createHash('sha256').update(s).digest('hex');
/** Google counts its day in California. */
export const googleDay = (now: number) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' }).format(now);

/** What one of Google's answers said when it was not a list. */
class GoogleSaid extends Error {
  readonly why: 'full' | 'busy' | 'key' | 'other';
  constructor(status: number, reason: string, said: string) {
    super(`${status} ${reason}`);
    // Google words "too many a minute" and "none left today" alike, and tells them apart only in its sentence.
    this.why = /quotaExceeded|dailyLimit/i.test(reason) || /per day/i.test(said) ? 'full'
      : status === 429 || /limitExceeded/i.test(reason) ? 'busy'
      // The key is missing, wrong, limited to another service, or the service is off.
      : status === 400 || status === 401 || status === 403 ? 'key' : 'other';
  }
}

export interface Deps { key: string; now: number; fetch: typeof fetch }

async function google(deps: Deps, what: 'search' | 'videos', params: Record<string, string>): Promise<Record<string, unknown>[]> {
  const res = await deps.fetch(`${GOOGLE}${what}?${new URLSearchParams(params)}`, { headers: { 'X-Goog-Api-Key': deps.key }, signal: AbortSignal.timeout(PATIENCE_MS) });
  const body = await res.json().catch(() => null) as { items?: unknown; error?: { errors?: { reason?: unknown }[]; status?: unknown; message?: unknown } } | null;
  if (!res.ok) {
    // The reason is one of Google's own short words. Kept to that shape, so nothing it echoes back reaches a log.
    const reason = String(body?.error?.errors?.[0]?.reason ?? body?.error?.status ?? '');
    throw new GoogleSaid(res.status, /^\w{1,60}$/.test(reason) ? reason : 'no reason', String(body?.error?.message ?? ''));
  }
  if (!Array.isArray(body?.items)) throw new Error('no list');
  return body.items as Record<string, unknown>[];
}

/** "PT1H2M3S" in seconds. 0 for a live stream, one still to come, or anything else. */
export function secondsOf(v: unknown): number {
  const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(typeof v === 'string' ? v : '');
  return m ? Number(m[1] ?? 0) * 86400 + Number(m[2] ?? 0) * 3600 + Number(m[3] ?? 0) * 60 + Number(m[4] ?? 0) : 0;
}

/** One line of Google's, as plain text. */
const plain = (v: unknown) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, 200) : '');

/**
 * One of Google's `videos` as the reader shows it, or null for one the reader
 * may not play: its owner keeps it off other sites, it is made for children
 * (YouTube's terms ask each app to look, and such a video may not be
 * followed), it is private or not finished, or it has no length.
 */
export function videoOf(item: Record<string, unknown>): Video | null {
  const part = (k: string) => (item[k] && typeof item[k] === 'object' ? item[k] : {}) as Record<string, unknown>;
  const s = part('snippet'), d = part('contentDetails'), st = part('status'), views = Number(part('statistics').viewCount ?? NaN);
  const id = item.id, title = plain(s.title), seconds = secondsOf(d.duration), picture = (s.thumbnails as { medium?: { url?: unknown } } | undefined)?.medium?.url;
  if (!isVideoId(id) || !title || !seconds) return null;
  if (st.embeddable !== true || st.madeForKids !== false || (st.privacyStatus !== 'public' && st.privacyStatus !== 'unlisted')) return null;
  return {
    id, title, channel: plain(s.channelTitle), at: plain(s.publishedAt).slice(0, 10), seconds,
    ...(Number.isFinite(views) && views >= 0 ? { views } : {}),
    // The page policy lets pictures in from this one address.
    picture: typeof picture === 'string' && picture.startsWith('https://i.ytimg.com/') ? picture : '',
  };
}

/** The facts for these ids, in their order. Titles from `videos` are plain text; those from `search` are HTML. */
async function facts(deps: Deps, ids: string[]): Promise<Video[]> {
  if (!ids.length) return [];
  const items = await google(deps, 'videos', { part: 'snippet,contentDetails,statistics,status', id: ids.join(','), maxResults: '50' });
  const by = new Map(items.map(i => [i.id, videoOf(i)]));
  return ids.map(id => by.get(id)).filter((v): v is Video => !!v);
}

/** What a person is counted for, apart: the most a day, and what the one after it is told. */
const COUNTED = {
  searches: [SEARCHES_A_DAY, SEARCHED],
  links: [LINKS_A_DAY, 'That is a lot of links for one day. Try again tomorrow.'],
  titles: [TITLES_A_DAY, LINKS_USED_UP],
} as const;
type Counted = keyof typeof COUNTED;

const dayRef = (db: Firestore, now: number) => db.doc(`youtubeUse/${googleDay(now)}`);

/** A place in today's count, or the refusal. Taken before Google is asked, since Google counts a search that fails too. */
async function take(db: Firestore, owner: string, now: number, kind: Counted): Promise<Refusal | null> {
  const ref = dayRef(db, now), who = hash(owner);
  return db.runTransaction(async tx => {
    const day = await tx.get(ref);
    const mine = Number(day.get(`${kind}.${who}`)) || 0, all = Number(day.get('all')) || 0;
    if (mine >= COUNTED[kind][0]) return no(429, COUNTED[kind][1]);
    if (kind === 'searches' && all >= SEARCHES_ALL_DAY) return no(429, ALL_USED_UP);
    tx.set(ref, { [kind]: { [who]: mine + 1 }, ...(kind === 'searches' ? { all: all + 1 } : {}), expireAt: new Date(now + 2 * DAY_MS) }, { merge: true });
    return null;
  });
}

/** The place given back, where Google never counted the question: it was not reached, or it refused the key. */
async function giveBack(db: Firestore, owner: string, now: number, kind: Counted): Promise<void> {
  const ref = dayRef(db, now), who = hash(owner);
  await db.runTransaction(async tx => {
    const day = await tx.get(ref), less = (field: string) => Math.max(0, (Number(day.get(field)) || 0) - 1);
    tx.set(ref, { [kind]: { [who]: less(`${kind}.${who}`) }, ...(kind === 'searches' ? { all: less('all') } : {}) }, { merge: true });
  });
}

/** What is past its day, deleted: a few at a time, on each new search and on the library sweep's clock. */
export async function sweepYouTube(db: Firestore, now: number): Promise<number> {
  let n = 0;
  for (const kind of ['youtubeSearches', 'youtubeUse']) {
    const old = await db.collection(kind).where('expireAt', '<=', new Date(now)).limit(200).get();
    if (old.empty) continue;
    const batch = db.batch();
    old.docs.forEach(d => batch.delete(d.ref));
    await batch.commit();
    n += old.size;
  }
  return n;
}

/**
 * `{ op: 'search', words }` -> up to 25 videos, best first; `{ op: 'video', video }`
 * -> the one video a pasted link names; `{ op: 'titles', videos }` -> what these
 * are called now, for the list of recordings. An id missing from that answer is
 * a video removed or made private. Nothing of it is kept here: the reader keeps
 * a title for some days (videoTitles.ts), and the recording's row never has one.
 * Refusals are in words the reader shows.
 */
export async function youtube(db: Firestore, owner: string, body: Record<string, unknown>, deps: Deps): Promise<Answer | Refusal> {
  const { now } = deps;
  if (!deps.key) { console.error('youtubeSearch: no key'); return no(424, NOT_READY); }
  /** The place taken and not yet spent at Google. */
  let taken: Counted | '' = '';
  try {
    if (body.op === 'video') {
      if (!isVideoId(body.video)) return no(400, 'That link does not open one video.');
      const refused = await take(db, owner, now, 'links');
      if (refused) return refused;
      taken = 'links';
      const videos = await facts(deps, [body.video]);
      return videos.length ? { status: 200, videos } : no(404, NOT_PLAYABLE);
    }
    if (body.op === 'titles') {
      const ids = Array.isArray(body.videos) && body.videos.length <= TITLES_AT_ONCE ? [...new Set(body.videos.filter(isVideoId))] : [];
      if (!ids.length) return no(400, 'Name the videos.');
      const refused = await take(db, owner, now, 'titles');
      if (refused) return refused;
      taken = 'titles';
      const items = await google(deps, 'videos', { part: 'snippet', id: ids.join(','), maxResults: '50' });
      return { status: 200, videos: items.map(i => ({ id: i.id, title: plain((i.snippet as { title?: unknown } | undefined)?.title) })).filter((v): v is { id: string; title: string } => isVideoId(v.id) && !!v.title) };
    }
    const words = searchWords(body.words);
    if (body.op !== 'search' || !words) return no(400, 'Type what to look for.');
    const kept = db.doc(`youtubeSearches/${hash(words.toLowerCase())}`);
    const had = await kept.get();
    if (had.exists && now - Number(had.get('at')) < DAY_MS) return { status: 200, videos: had.get('videos') as Video[] };
    const refused = await take(db, owner, now, 'searches');
    if (refused) return refused;
    taken = 'searches';
    const found = await google(deps, 'search', { part: 'id', type: 'video', videoEmbeddable: 'true', videoSyndicated: 'true', regionCode: 'US', maxResults: '25', q: words });
    taken = '';
    const ids = found.map(i => (i.id as { videoId?: unknown } | undefined)?.videoId).filter(isVideoId);
    const videos = await facts(deps, [...new Set(ids)]);
    await kept.set({ videos, at: now, expireAt: new Date(now + DAY_MS) });
    await sweepYouTube(db, now).catch(() => {});
    return { status: 200, videos };
  } catch (err) {
    // A connection never made is a TypeError (so is one cut half way, which is rare); one that ran out of time may have been counted.
    if (taken && (err instanceof TypeError || (err instanceof GoogleSaid && err.why === 'key'))) await giveBack(db, owner, now, taken).catch(() => {});
    if (err instanceof GoogleSaid) {
      console.error('youtubeSearch: Google answered', err.message);
      if (err.why === 'full') {
        if (body.op !== 'search') return no(429, LINKS_USED_UP);
        // Google's own count is the one that decides: nobody else asks it again today.
        await dayRef(db, now).set({ all: SEARCHES_ALL_DAY, expireAt: new Date(now + 2 * DAY_MS) }, { merge: true });
        return no(429, ALL_USED_UP);
      }
      return err.why === 'busy' ? no(429, BUSY) : err.why === 'key' ? no(424, NOT_READY) : no(424, NO_ANSWER);
    }
    // A name only: a failed request's own message can hold the address it asked, and that holds the words.
    console.error('youtubeSearch failed:', (err as Error | null)?.name ?? 'unknown');
    return no(424, NO_ANSWER);
  }
}
