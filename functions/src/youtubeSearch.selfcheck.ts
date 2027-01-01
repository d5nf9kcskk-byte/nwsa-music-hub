/**
 * YouTube search (#reader-youtube): the pure half, with no database.
 *   node --experimental-strip-types functions/src/youtubeSearch.selfcheck.ts
 * The limits, the shared answers and who may read them are asked on the
 * emulator, against a stand-in for Google: scripts/youtube-search.emulator-check.mjs.
 */
import { readFileSync } from 'node:fs';
import { agoWords, lengthWords, searchWords, videoIn, viewWords } from '../../src/shared/youtube.ts';
import { googleDay, secondsOf, videoOf, youtube } from './youtubeSearch.ts';

let failed = 0;
const check = (ok: boolean, what: string) => { if (!ok) failed++; console.log(`  ${ok ? '✓' : '✗'} ${what}`); };
const same = (got: unknown, want: unknown, what: string) => check(JSON.stringify(got) === JSON.stringify(want), JSON.stringify(got) === JSON.stringify(want) ? what : `${what}: got ${JSON.stringify(got)}, wanted ${JSON.stringify(want)}`);
const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');

const ID = 'AbC-_123456';
for (const link of [
  `https://www.youtube.com/watch?v=${ID}`, `https://youtu.be/${ID}?si=zz&t=42`, `youtu.be/${ID}`, `https://m.youtube.com/watch?app=desktop&v=${ID}&list=PLx`,
  `https://www.youtube.com/shorts/${ID}`, `https://www.youtube.com/live/${ID}?feature=share`, `https://www.youtube.com/embed/${ID}`, `https://www.youtube-nocookie.com/embed/${ID}`,
  `https://music.youtube.com/watch?v=${ID}`, `Listen to this: https://youtu.be/${ID} (second movement)`, `HTTPS://WWW.YOUTUBE.COM/watch?v=${ID}`,
  `Gustav Mahler Symphony No. 5https://youtu.be/${ID}?si=abcDEF`,
]) same(videoIn(link), ID, `the video in ${link}`);
for (const link of ['https://www.youtube.com/@berlinphil', 'https://www.youtube.com/playlist?list=PLabc', 'https://www.youtube.com/results?search_query=x', 'https://youtu.be/', 'https://www.youtube.com/watch?v=short']) same(videoIn(link), '', `no one video in ${link}`);
for (const words of ['', 'Shostakovic', 'Mahler 5 adagietto', 'https://example.org/watch?v=AbC-_123456', 'https://notyoutube.com/watch?v=AbC-_123456', 'https://youtube.com.example.org/watch?v=AbC-_123456', 'youtube']) {
  // "youtube.com.example.org" is read as a link to youtube.com itself, with nothing after it: refused, never opened.
  check(!videoIn(words), `not a video: "${words}"`);
}

same(searchWords('  Mahler \n 5\u00a0Adagietto '), 'Mahler 5 Adagietto', 'one search, whatever the spacing');
same([searchWords(undefined), searchWords({}), searchWords('x'.repeat(500)).length], ['', '', 120], 'nothing but words, and not too many');
same(['PT4M9S', 'PT1H2M3S', 'PT45S', 'P1DT1S', 'P0D', 'PT0S', '', undefined, 'x'].map(secondsOf), [249, 3723, 45, 86401, 0, 0, 0, 0, 0], 'lengths; a live stream and one to come have none');
same([249, 3723, 45, 0].map(lengthWords), ['4:09', '1:02:03', '0:45', '0:00'], 'lengths in words');
same([undefined, 0, 1, 843, 1000, 1240, 15_600, 999_499, 999_500, 1_250_000, 34_000_000, 1_200_000_000].map(viewWords),
  ['', '0 views', '1 view', '843 views', '1K views', '1.2K views', '16K views', '999K views', '1M views', '1.3M views', '34M views', '1.2B views'], 'views in words');
same(['2026-12-30', '2026-12-29', '2026-12-20', '2026-11-28', '2026-01-02', '2025-12-30', '2015-06-01', 'x', ''].map(d => agoWords(d, '2026-12-30')),
  ['today', '1 day ago', '1 week ago', '1 month ago', '11 months ago', '1 year ago', '11 years ago', '', ''], 'how long ago');
same([googleDay(Date.parse('2026-12-30T07:59:00Z')), googleDay(Date.parse('2026-12-30T08:01:00Z'))], ['2026-12-29', '2026-12-30'], 'Google\'s day turns at midnight in California');

const item = (over: Record<string, unknown> = {}) => ({
  id: ID, snippet: { title: 'Adagietto & more', channelTitle: 'An orchestra', publishedAt: '2015-06-01T10:00:00Z', thumbnails: { medium: { url: 'https://i.ytimg.com/vi/x/mqdefault.jpg' } } },
  contentDetails: { duration: 'PT10M' }, statistics: { viewCount: '1234' }, status: { embeddable: true, madeForKids: false, privacyStatus: 'public' }, ...over,
});
const st = item().status;
same(videoOf(item()), { id: ID, title: 'Adagietto & more', channel: 'An orchestra', at: '2015-06-01', seconds: 600, views: 1234, picture: 'https://i.ytimg.com/vi/x/mqdefault.jpg' }, 'a video as the reader shows it');
check(!!videoOf(item({ status: { ...st, privacyStatus: 'unlisted' } })), 'an unlisted video a colleague sent plays');
for (const [why, over] of Object.entries({
  'its owner keeps it on YouTube': { status: { ...st, embeddable: false } }, 'made for children': { status: { ...st, madeForKids: true } },
  'YouTube does not say who it is made for': { status: { embeddable: true, privacyStatus: 'public' } }, private: { status: { ...st, privacyStatus: 'private' } },
  'live now': { contentDetails: { duration: 'P0D' } }, 'no title': { snippet: {} }, 'no such id': { id: '../../etc' }, 'nothing said': { status: undefined },
})) check(videoOf(item(over)) === null, `left out: ${why}`);
same(videoOf(item({ snippet: { ...item().snippet, thumbnails: { medium: { url: 'https://evil.example/a.jpg' } } }, statistics: {} })), { id: ID, title: 'Adagietto & more', channel: 'An orchestra', at: '2015-06-01', seconds: 600, picture: '' }, 'a picture from anywhere else is dropped, and hidden views are left out');

// What kept videos are called: asked, answered, and kept nowhere on the server.
{
  const db = (used: number) => ({ doc: () => ({}), runTransaction: (f: (tx: unknown) => unknown) => f({ get: async () => ({ get: () => used }), set: () => {} }) }) as never;
  const asked: string[] = [];
  const google = (body: unknown, status = 200) => (async (url: string) => { asked.push(url); return new Response(JSON.stringify(body), { status }); }) as never;
  const ask = (videos: unknown, fetch = google({ items: [item({ status: undefined, contentDetails: undefined }), { id: 'bbbbbbbbbbb', snippet: {} }] }), used = 0) => youtube(db(used), 'p', { op: 'titles', videos }, { key: 'k', now: 0, fetch });
  same(await ask([ID, ID, 'x', 'bbbbbbbbbbb', 'ccccccccccc']), { status: 200, videos: [{ id: ID, title: 'Adagietto & more' }] }, 'their titles and nothing else; one YouTube does not have is left out');
  check(asked.length === 1 && new URL(asked[0]).searchParams.get('id') === `${ID},bbbbbbbbbbb,ccccccccccc` && new URL(asked[0]).searchParams.get('part') === 'snippet' && asked[0].includes('/videos?'), 'one question for all of them, which is no search');
  same((await Promise.all([undefined, [], 'x', ['x'], Array(51).fill(ID)].map(v => ask(v)))).map(a => a.status), [400, 400, 400, 400, 400], 'nonsense, or too many at once: refused');
  same([asked.length, (await ask([ID], undefined, 60)).status, asked.length], [1, 429, 1], 'a runaway is stopped before Google is asked');
}

// The key, and what is kept. Text pins: a change here changes what the privacy page must say.
const src = read('./youtubeSearch.ts'), index = read('./personnelIndex.ts');
check((src.match(/deps\.key/g) ?? []).length === 2 && /headers: \{ 'X-Goog-Api-Key': deps\.key \}/.test(src) && !/key=/.test(src) && !/process\.env/.test(src), 'the key goes to Google in a header only: never in an address or a stored word');
same(src.match(/console\.\w+\(.*?\);/g), ["console.error('youtubeSearch: no key');", "console.error('youtubeSearch: Google answered', err.message);", "console.error('youtubeSearch failed:', (err as Error | null)?.name ?? 'unknown');"],
  'three log lines, word for word: none names a search, a person or the key');
check(/super\(`\$\{status\} \$\{reason\}`\);/.test(src) && /\/\^\\w\{1,60\}\$\/\.test\(reason\) \? reason : 'no reason'/.test(src), 'and what Google said is one of its own short words');
check(/kept\.set\(\{ videos, at: now, expireAt: [^}]*\}\)/.test(src) && /youtubeSearches\/\$\{hash\(words\.toLowerCase\(\)\)\}/.test(src) && /who = hash\(owner\)/.test(src), 'an answer is kept with no words and no person; a count names a person by a hash');
check(/features as \{ youtube\?: boolean \}\)\.youtube === true\s*\? runWith\(\{ maxInstances: MAX_INSTANCES, secrets: \['YOUTUBE_API_KEY'\] \}\)/.test(index) && (index.match(/process\.env\.YOUTUBE_API_KEY/g) ?? []).length === 1,
  'the function, and its need for the secret, exist only where the org has YouTube on');
const config = new URL('../../config/orgs/', import.meta.url);
const { readdirSync } = await import('node:fs');
same(readdirSync(config).filter(f => f.endsWith('.json') && JSON.parse(readFileSync(new URL(f, config), 'utf8')).features?.youtube !== undefined), ['aiso.json'], 'YouTube is on for AISO alone');
for (const rules of ['firestore.rules', 'firestore.aiso.rules']) check(!/youtube(Searches|Use)/.test(read(`../../${rules}`)), `${rules} opens neither collection to any browser`);
check(/await sweepYouTube\(getFirestore\(\), Date\.now\(\)\);/.test(read('../../scripts/aiso-library-sweep.mjs')), 'the library sweep deletes what is past its day');

console.log(failed ? `youtube search self-check: ${failed} failure(s)` : 'youtube search self-check: ok');
process.exit(failed ? 1 : 0);
