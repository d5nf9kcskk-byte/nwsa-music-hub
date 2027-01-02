/**
 * YouTube in the reader (#reader-youtube, AISO only; docs/reader-longtail.md):
 * the words and shapes both sides stand on. The `youtubeSearch` function
 * (functions/src/youtubeSearch.ts) asks Google and enforces the limits; the
 * reader shows what it answers. Pure: imports nothing, runs nothing at import.
 * Pinned by functions/src/youtubeSearch.selfcheck.ts.
 */

/** One video, as the search list shows it. `at`: the day it went up, YYYY-MM-DD. `views` is missing where the channel hides it. */
export interface Video { id: string; title: string; channel: string; at: string; seconds: number; views?: number; picture: string }

/** New searches a person may make a day. An answer the Hub already holds, and a pasted link, count toward none of these. */
export const SEARCHES_A_DAY = 10;
/** Google's own ceiling for the whole orchestra, a day (midnight to midnight in California). */
export const SEARCHES_ALL_DAY = 100;
/** Pasted links a person may look up a day. They cost next to nothing; this only stops a runaway. */
export const LINKS_A_DAY = 60;
/** Times a day a person's reader may ask what its kept videos are called, and how many at once (Google's own most). A runaway's stop, as above. */
export const TITLES_A_DAY = 60;
export const TITLES_AT_ONCE = 50;
export const MAX_SEARCH_WORDS = 120;

/** What was typed, as one search: the same words in other capitals or spacing are the same search. */
export const searchWords = (v: unknown) => (typeof v === 'string' ? v.normalize('NFKC').replace(/\s+/g, ' ').trim().slice(0, MAX_SEARCH_WORDS).trim() : '');

const ID = /^[A-Za-z0-9_-]{11}$/;
export const isVideoId = (v: unknown): v is string => typeof v === 'string' && ID.test(v);

/**
 * The video a pasted link opens. null: no YouTube link in it, so it is words
 * to search for (eleven letters alone are words too: "Shostakovic"). '': a
 * YouTube link, but to a channel, a playlist or a search, not one video.
 */
export function videoIn(text: string): string | null {
  const found = /(?:https?:\/\/)?(?:[a-z0-9-]+\.)*(?:youtube\.com|youtube-nocookie\.com|youtu\.be)(?:\/[^\s<>"']*)?/i.exec(text);
  if (!found) return null;
  // A letter or a dot right before it is another site's name ("notyoutube.com"). With its own https:// it is a link
  // even straight after the words in the search box, where a paste puts it.
  if (!/^https?:/i.test(found[0]) && /[\w.@/-]/.test(text[found.index - 1] ?? ' ')) return null;
  let url: URL;
  try { url = new URL(/^https?:/i.test(found[0]) ? found[0] : `https://${found[0]}`); } catch { return null; }
  const [first = '', second = ''] = url.pathname.split('/').filter(Boolean);
  const id = url.hostname.toLowerCase().endsWith('youtu.be') ? first
    : /^(shorts|embed|live|v)$/.test(first) ? second
    : url.searchParams.get('v') ?? '';
  return isVideoId(id) ? id : '';
}

/** Where a video is on YouTube itself, from `at` seconds on. */
export const videoPage = (id: string, at = 0) => `https://www.youtube.com/watch?v=${id}${at >= 1 ? `&t=${Math.floor(at)}s` : ''}`;
export const searchPage = (words: string) => `https://www.youtube.com/results?search_query=${encodeURIComponent(words)}`;

/** "1:02:03", "4:09". */
export function lengthWords(seconds: number): string {
  const s = Math.max(0, Math.round(seconds)), two = (n: number) => String(n).padStart(2, '0');
  const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60;
  return h ? `${h}:${two(m)}:${two(s % 60)}` : `${m}:${two(s % 60)}`;
}

/** "1.2M views", "843 views", "1 view". '' where the channel hides it. */
export function viewWords(views: number | undefined): string {
  if (views === undefined) return '';
  if (views < 1000) return `${views} view${views === 1 ? '' : 's'}`;
  const [n, unit] = views < 999_500 ? [views / 1e3, 'K'] : views < 999_500_000 ? [views / 1e6, 'M'] : [views / 1e9, 'B'];
  return `${n < 9.95 ? String(Math.round(n * 10) / 10) : String(Math.round(n))}${unit} views`;
}

/** "3 years ago", from two plain days. '' for a day that is not one. */
export function agoWords(at: string, today: string): string {
  const days = Math.floor((Date.parse(today) - Date.parse(at)) / 864e5);
  if (!Number.isFinite(days)) return '';
  if (days < 1) return 'today';
  const [n, unit] = days < 7 ? [days, 'day'] : days < 31 ? [Math.floor(days / 7), 'week'] : days < 365 ? [Math.max(1, Math.floor(days / 30.44)), 'month'] : [Math.floor(days / 365.25) || 1, 'year'];
  return `${n} ${unit}${n === 1 ? '' : 's'} ago`;
}
