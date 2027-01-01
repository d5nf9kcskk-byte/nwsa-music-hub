#!/usr/bin/env node
/**
 * YouTube search for the reader (#reader-youtube, docs/reader-longtail.md),
 * the server's own code (functions/src/youtubeSearch.ts) on the emulator,
 * against a stand-in for Google's answers and AISO's GENERATED rules:
 *
 *   PATH="/opt/homebrew/opt/openjdk/bin:$PATH" firebase emulators:exec \
 *     --config firebase.emulators.aiso.json --only auth,firestore \
 *     --project demo-youtube "node scripts/youtube-search.emulator-check.mjs"
 *
 * What: one answer serves everyone for a day and costs Google one search;
 * ten new searches a person, a hundred in all, counted right when they come
 * at once; a pasted link counts as no search; every way Google can refuse
 * comes back in words, and nothing of the key, the words or the person is
 * stored or logged; what is past its day is deleted; no browser, the Owner's
 * included, reads or writes any of it. Nothing here reaches Google.
 */
import { createHash } from 'node:crypto';
import { initializeApp, deleteApp } from 'firebase/app';
import { getAuth, connectAuthEmulator, signInWithCredential, GoogleAuthProvider } from 'firebase/auth';
import { getFirestore, connectFirestoreEmulator, doc, getDoc, setDoc, collection, getDocs, terminate } from 'firebase/firestore';
import { initializeApp as initializeAdminApp } from 'firebase-admin/app';
import { getFirestore as getAdminFirestore } from 'firebase-admin/firestore';
import { googleDay, sweepYouTube, youtube } from '../functions/src/youtubeSearch.ts';

const PROJECT = process.env.GCLOUD_PROJECT || 'demo-youtube';
if (!PROJECT.startsWith('demo-')) { console.error('Refusing: the project id must start with demo-.'); process.exit(2); }
const AUTH_HOST = process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9099';
const FS_HOST = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080';
process.env.FIRESTORE_EMULATOR_HOST = FS_HOST;
const db = getAdminFirestore(initializeAdminApp({ projectId: PROJECT }));

let failed = 0;
const say = (ok, label, detail = '') => { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}${ok || !detail ? '' : ` (${detail})`}`); };

// ── The stand-in for Google ──
const KEY = 'demo-not-a-real-key', DAY = 864e5, T0 = Date.parse('2026-12-30T20:00:00Z');
const id = n => `video${String(n).padStart(6, '0')}`;
const facts = (n, over = {}) => ({
  id: id(n), snippet: { title: `Take ${n} & "more"`, channelTitle: 'A channel', publishedAt: '2020-01-02T00:00:00Z', thumbnails: { medium: { url: `https://i.ytimg.com/vi/${id(n)}/mqdefault.jpg` } } },
  contentDetails: { duration: 'PT5M' }, statistics: { viewCount: '10' }, status: { embeddable: true, madeForKids: false, privacyStatus: 'public' }, ...over,
});
let asked = [], google = {};
const reply = (status, body) => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });
const fakeFetch = async (url, init) => {
  const u = new URL(url), what = u.pathname.split('/').pop();
  asked.push({ what, q: u.searchParams.get('q'), url, key: init.headers['X-Goog-Api-Key'], params: u.searchParams });
  if (google[what]) return google[what](u);
  if (what === 'search') return reply(200, { items: [3, 1, 2, 4].map(n => ({ id: { kind: 'youtube#video', videoId: id(n) } })) });
  // Google answers in its own order, and says nothing of a video it does not have.
  const wanted = u.searchParams.get('id').split(',');
  return reply(200, { items: [facts(1), facts(2, { status: { embeddable: true, madeForKids: true, privacyStatus: 'public' } }), facts(3), facts(4)].filter(v => wanted.includes(v.id)) });
};
const ask = (who, body, now = T0, key = KEY) => youtube(db, who, body, { key, now, fetch: fakeFetch });
const search = (who, words, now) => ask(who, { op: 'search', words }, now);
const asks = what => asked.filter(a => a.what === what).length;
const logged = [];
const error = console.error;
console.error = (...a) => { logged.push(a.join(' ')); };

// ── One answer for everyone ──
let a = await search('p1', 'Mahler 5  Adagietto');
say(a.status === 200 && a.videos.map(v => v.id).join() === [3, 1, 4].map(id).join(), 'a search answers in YouTube\'s order, without the one made for children', JSON.stringify(a));
say(a.videos?.[0].title === 'Take 3 & "more"', 'titles are plain text, not HTML');
const s = asked.find(x => x.what === 'search').params;
say(s.get('type') === 'video' && s.get('videoEmbeddable') === 'true' && s.get('videoSyndicated') === 'true' && s.get('part') === 'id', 'it asks only for videos that may play here');
say(asked.every(x => x.key === KEY && !x.url.includes(KEY)), 'the key goes in the header and in no address');
asked = [];
a = await search('p2', ' mahler 5 ADAGIETTO ', T0 + DAY - 1);
say(a.status === 200 && a.videos.length === 3 && !asked.length, 'the same words from someone else within a day cost Google nothing');
await search('p2', 'mahler 5 adagietto', T0 + DAY);
say(asks('search') === 1, 'a day later it is asked afresh');

// ── The limits ──
asked = [];
const at = T0 + 10 * DAY;
const many = await Promise.all(Array.from({ length: 14 }, (_, i) => search('p3', `piece ${i}`, at)));
say(many.filter(x => x.status === 200).length === 10 && many.filter(x => x.status === 429).length === 4 && asks('search') === 10, 'ten new searches a person a day, though fourteen came at once', many.map(x => x.status).join());
say((await search('p3', 'piece 0 again', at)).message?.includes('all your new YouTube searches'), 'and the eleventh says why, in words');
say((await search('p3', many.findIndex(x => x.status === 200) >= 0 ? `piece ${many.findIndex(x => x.status === 200)}` : '', at)).status === 200, 'an answer the Hub holds is still given to them');
say((await ask('p3', { op: 'video', video: id(1) }, at)).status === 200, 'and a pasted link still opens');
say((await search('p3', 'piece 99', at + DAY)).status === 200, 'the next day they may search again');
asked = [];
await db.doc(`youtubeUse/${googleDay(at)}`).set({ all: 99 }, { merge: true });
const last = await Promise.all(['p4', 'p5', 'p6'].map(p => search(p, `for ${p}`, at)));
say(last.filter(x => x.status === 200).length === 1 && asks('search') === 1, 'a hundred in all for the orchestra, though three came at once', last.map(x => x.status).join());
say(last.find(x => x.status === 429)?.message.includes('orchestra has used all'), 'and the rest are told so in words');
await db.doc(`youtubeUse/${googleDay(at)}`).update({ all: 0 });
asked = [];
const links = await Promise.all(Array.from({ length: 5 }, () => ask('p7', { op: 'video', video: id(4) }, at)));
say(links.every(x => x.status === 200) && asks('search') === 0 && (await db.doc(`youtubeUse/${googleDay(at)}`).get()).get('all') === 0, 'a pasted link is no search');

// ── What kept videos are called ──
asked = [];
a = await ask('p12', { op: 'titles', videos: [id(4), id(2), id(77), id(4)] }, at);
say(a.status === 200 && JSON.stringify(a.videos) === JSON.stringify([{ id: id(2), title: 'Take 2 & "more"' }, { id: id(4), title: 'Take 4 & "more"' }]) && asked.length === 1, 'titles for several in one question, the removed one left out', JSON.stringify(a));
const day = async () => (await db.doc(`youtubeUse/${googleDay(at)}`).get()).data();
say((await day()).all === 0 && asks('search') === 0 && !JSON.stringify(await day()).includes('Take'), '...which is no search, and no title is kept');
await ask('p13', { op: 'titles', videos: [id(1)] }, at);
const who13 = createHash('sha256').update('p13').digest('hex');
await db.doc(`youtubeUse/${googleDay(at)}`).update({ [`titles.${who13}`]: 58 });
const names = await Promise.all(Array.from({ length: 5 }, () => ask('p13', { op: 'titles', videos: [id(1)] }, at)));
say(names.filter(x => x.status === 200).length === 2 && names.filter(x => x.status === 429).length === 3, 'sixty times a person a day, though more came at once', names.map(x => x.status).join());
say((await ask('p13', { op: 'video', video: id(1) }, at)).status === 200 && (await search('p13', 'after the titles', at)).status === 200, 'and their links and searches are counted apart');

// ── What Google can say ──
const later = T0 + 20 * DAY;
const said = (status, reason, message = '') => () => reply(status, { error: { code: status, message, errors: [{ reason }] } });
const cases = [
  ['the key is refused', { search: said(400, 'badRequest', 'API key not valid. Please pass a valid API key.') }, 424, 'not working yet'],
  ['the service is not switched on', { search: said(403, 'accessNotConfigured') }, 424, 'not working yet'],
  ['too many a minute', { search: said(429, 'rateLimitExceeded', 'Quota exceeded for limit Queries per minute') }, 429, 'busy'],
  ['Google is down', { search: said(500, 'backendError') }, 424, 'did not answer'],
  ['an answer that is not a list', { search: () => reply(200, '<html>') }, 424, 'did not answer'],
  ['no connection', { search: () => { throw new TypeError(`fetch failed ${KEY} secret words`); } }, 424, 'did not answer'],
  ['the second question fails', { videos: said(500, 'backendError') }, 424, 'did not answer'],
];
for (const [label, g, status, words] of cases) {
  google = g;
  const x = await search('p8', `secret words ${label}`, later);
  say(x.status === status && x.message.includes(words), `${label}: said in words`, JSON.stringify(x));
}
// A question Google never counted costs nobody a search.
const spent = async () => { const d = await db.doc(`youtubeUse/${googleDay(later + DAY)}`).get(); return [d.get('all') ?? 0, Object.values(d.get('searches') ?? {})[0] ?? 0, Object.values(d.get('links') ?? {})[0] ?? 0].join(); };
google = { search: said(400, 'badRequest'), videos: said(400, 'badRequest') };
for (let i = 0; i < 12; i++) await search('p11', `no key ${i}`, later + DAY);
await ask('p11', { op: 'video', video: id(1) }, later + DAY);
google = { search: () => { throw new TypeError('fetch failed'); } };
a = await search('p11', 'no line', later + DAY);
say(a.status === 424 && await spent() === '0,0,0', 'a refused key or no connection takes no search from anyone', await spent());
google = { search: () => { throw new DOMException('late', 'TimeoutError'); } };
await search('p11', 'too slow', later + DAY);
google = { videos: () => { throw new TypeError('fetch failed'); } };
await search('p11', 'half an answer', later + DAY);
say(await spent() === '2,2,0', 'one that may have been counted is', await spent());
google = { search: () => reply(200, { items: [] }) };
a = await search('p8', 'nothing like it', later);
say(a.status === 200 && a.videos.length === 0, 'nothing found is an empty list, not a fault');
google = { search: said(403, 'quotaExceeded', 'The request cannot be completed because you have exceeded your quota.') };
a = await search('p9', 'one too many', later);
asked = [];
const b = await search('p10', 'someone else', later);
say(a.status === 429 && b.status === 429 && !asked.length, 'when Google\'s own day is used up, nobody asks it again that day', `${a.status} ${b.status} ${asked.length}`);
// The same words from Google about a title stop no one's searches.
google = { videos: said(403, 'quotaExceeded') };
a = await ask('p9', { op: 'titles', videos: [id(1)] }, later - 5 * DAY);
google = {};
say(a.status === 429 && (await search('p9', 'still there', later - 5 * DAY)).status === 200, 'a title refused leaves the orchestra its searches', a.status);
say((await ask('p8', { op: 'video', video: id(2) }, later)).status === 404 && (await ask('p8', { op: 'video', video: id(77) }, later)).status === 404, 'a link to a video that may not play here says so');
say((await ask('p8', { op: 'video', video: '../../x' }, later)).status === 400 && (await ask('p8', { op: 'search', words: '  ' }, later)).status === 400 && (await ask('p8', { op: 'drop' }, later)).status === 400, 'nonsense is refused before anything is asked');
asked = [];
say((await ask('p8', { op: 'search', words: 'x' }, later, '')).status === 424 && !asked.length, 'with no key it says so and asks nobody');

// ── What is kept ──
console.error = error;
const all = [...(await db.collection('youtubeSearches').get()).docs, ...(await db.collection('youtubeUse').get()).docs];
const text = JSON.stringify(all.map(d => [d.id, d.data()]));
say(!/adagietto|secret|piece|"p\d+"|not-a-real-key/i.test(text), 'nothing kept names the words, the person or the key');
say(logged.length > 0 && !/secret|p8|not-a-real-key|adagietto/i.test(logged.join('\n')), 'and no log line does', logged.join(' | '));
say(all.every(d => typeof d.get('expireAt')?.toDate === 'function'), 'everything kept carries the day it goes');

// ── No browser reads or writes it, the Owner's included ──
const app = initializeApp({ apiKey: 'demo-key', projectId: PROJECT });
const auth = getAuth(app), web = getFirestore(app);
connectAuthEmulator(auth, `http://${AUTH_HOST}`, { disableWarnings: true });
connectFirestoreEmulator(web, ...FS_HOST.split(':').map((v, i) => (i ? Number(v) : v)));
const { user } = await signInWithCredential(auth, GoogleAuthProvider.credential(JSON.stringify({ sub: 'google-own', email: 'own@orchestra.test', email_verified: true })));
await db.doc('directors/own@orchestra.test').set({ email: 'own@orchestra.test', name: 'Olive Own', roles: ['owner'], googleSub: 'google-own', boundUid: user.uid, boundAt: 1 });
const shut = p => p.then(() => false, e => /permission-denied/.test(e?.code ?? ''));
say(await getDoc(doc(web, 'directors/own@orchestra.test')).then(d => d.exists(), () => false), '(the Owner is signed in)');
for (const kind of ['youtubeSearches', 'youtubeUse']) {
  say(await shut(getDocs(collection(web, kind))) && await shut(getDoc(doc(web, kind, 'x'))) && await shut(setDoc(doc(web, kind, 'x'), { all: 0 })), `the Owner's browser neither reads nor writes ${kind}`);
}
await terminate(web); await deleteApp(app);

// ── What is past its day goes ──
const n = await sweepYouTube(db, later + 3 * DAY);
const left = (await db.collection('youtubeSearches').get()).size + (await db.collection('youtubeUse').get()).size;
say(n > 0 && left === 0, 'the sweep deletes every answer and count past its day', `${n} gone, ${left} left`);
await search('p1', 'fresh', later + 3 * DAY);
say(await sweepYouTube(db, later + 3 * DAY) === 0 && (await db.collection('youtubeSearches').get()).size === 1, 'and leaves today\'s');

console.log(failed ? `\n${failed} failed` : '\nyoutube search emulator check: ok');
process.exit(failed ? 1 : 0);
