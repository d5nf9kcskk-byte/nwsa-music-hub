/**
 * Bookmarks in a concert book of two parts (#reader-bookmarks): each is saved
 * under its own part at that part's own page, and listed where that page now is.
 * Run: node --experimental-strip-types src/director/member/bookmarks.selfcheck.ts
 */
import { readFileSync } from 'node:fs';
import { listToBuildOn, placedBookmarks, putBookmark, SENT_MS, suggestedName } from './bookmarks.ts';
import { drawPicture } from './pagePicture.ts';
import { MAX_BOOKMARKS, readPrefs, withBookmark, type Bookmark } from './layers.ts';

let failures = 0;
const check = (ok: boolean, what: string) => { if (!ok) { failures++; console.error(`FAIL: ${what}`); } };

// A book: Violin of piece one on pages 1 to 3, a TACET page 4, Violin of piece two on pages 5 to 9.
const parts = [{ path: 'a.pdf', sha256: 'aa', start: 1, count: 3 }, { path: 'b.pdf', sha256: 'bb', start: 5, count: 5 }];
const store = new Map<string, { bm: Bookmark[] }>();
const listOf = (path: string) => store.get(path)?.bm ?? [];
const put = (to: number, name: string, colour?: string, from?: number) => {
  const got = putBookmark(parts, listOf, to, name, colour, from);
  if (got && typeof got !== 'string') store.set(got.path, { bm: got.bm });
  return got;
};
const seen = () => placedBookmarks(parts, 9, store).map(b => `${b.at}:${b.path}:${b.p}:${b.n}:${b.c ?? '-'}`).join(' ');

put(6, 'Coda', '#1d4ed8');
put(2, 'Trio');
check(JSON.stringify(listOf('b.pdf')) === '[{"p":2,"n":"Coda","c":"#1d4ed8"}]' && JSON.stringify(listOf('a.pdf')) === '[{"p":2,"n":"Trio"}]',
  'each part keeps its own, by its own page; no colour is no field');
check(seen() === '2:a.pdf:2:Trio:- 6:b.pdf:2:Coda:#1d4ed8', 'listed at the book\'s pages, in reading order');
put(8, 'Coda 2', '#16a34a', 6);
check(seen() === '2:a.pdf:2:Trio:- 8:b.pdf:4:Coda 2:#16a34a', 'changed and moved within its part: gone from the old page');
check(put(4, 'No part') === null && put(6, 'Other part', undefined, 2) === 'other' && seen() === '2:a.pdf:2:Trio:- 8:b.pdf:4:Coda 2:#16a34a',
  'a TACET page takes none, and a bookmark never crosses into another part');
put(5, 'Top');
put(8, 'Top', undefined, 5);
check(seen() === '2:a.pdf:2:Trio:- 8:b.pdf:4:Top:-', 'moved onto a page that has one, it replaces it');
put(8, '');
check(seen() === '2:a.pdf:2:Trio:-', 'with no name it comes off');
check(placedBookmarks(parts, 9, new Map([['b.pdf', { bm: [{ p: 9, n: 'Gone' }] }]])).length === 0, 'a page that is not there any more lists nothing');
{ // Their own order of the pages (#reader-rearrange): 3, a blank one, 2, 3 again, and page 1 taken out.
  const own = [{ path: 'a.pdf', sha256: 'aa', start: 1, count: 1, first: 3 }, { path: 'a.pdf', sha256: 'aa', start: 3, count: 2, first: 2 }], kept = new Map([['a.pdf', { bm: [1, 2, 3].map(p => ({ p, n: `n${p}` })) }]]);
  check(placedBookmarks(own, 4, kept).map(b => `${b.at}:${b.p}`).join(' ') === '1:3 3:2', 'in their own order a bookmark is where its page is, once; one on a page that is out is not listed');
  const got = putBookmark(own, path => kept.get(path)?.bm ?? [], 4, 'again');
  check(!!got && typeof got !== 'string' && got.bm.map(b => `${b.p}${b.n}`).join(' ') === '1n1 2n2 3again', 'and it is kept by the posted page, whichever copy it was put on, with the one that is out');
}
store.set('a.pdf', { bm: Array.from({ length: MAX_BOOKMARKS }, (_, i) => ({ p: i + 10, n: `x${i}` })) });
check(put(1, 'One more') === 'full' && listOf('a.pdf').length === MAX_BOOKMARKS, 'a full part says so and drops none');
store.set('a.pdf', { bm: Array.from({ length: MAX_BOOKMARKS }, (_, i) => ({ p: i + 1, n: `x${i}` })) });
check(put(2, 'Renamed') !== 'full' && put(3, 'Moved', undefined, 1) !== 'full', 'a full part still takes a change');

check(suggestedName([]) === 'Bookmark 1' && suggestedName([{ n: 'Bookmark 1' }, { n: 'Bookmark 3' }]) === 'Bookmark 2', 'the first number not taken');

// The stored shape: an older bookmark reads as it was, a colour is kept, a bad one is dropped.
const read = readPrefs({ prefs: { bm: [{ p: 1, n: 'Old' }, { p: 2, n: 'New', c: '#0f766e' }, { p: 3, n: 'Bad', c: 'url(x)' }, { p: 4, n: 'Also', c: 7 }] } }).bm;
check(JSON.stringify(read) === '[{"p":1,"n":"Old"},{"p":2,"n":"New","c":"#0f766e"},{"p":3,"n":"Bad"},{"p":4,"n":"Also"}]', 'a colour is one optional field, a hex or nothing');
check(withBookmark([], 1, 'x', '#FFFFFF')[0].c === '#FFFFFF', 'either case of hex');

const panel = readFileSync(new URL('./BookmarksPanel.tsx', import.meta.url), 'utf8');
const css = readFileSync(new URL('./bookmarks.css', import.meta.url), 'utf8');
check(!/window\.(prompt|confirm|alert)/.test(panel), 'no browser pop-up box');
check(panel.includes('const said = (at: number) => at - pieceOf(at).first + 1;'), 'a page is said by its piece\'s own number');
check(/@media \(prefers-reduced-motion: reduce\) \{ \.rd-bm-pane \{ transition: none; \} \}/.test(css), 'the card does not travel for reduced motion');

{ // Two changes before the store has answered the first: the second is made from what was sent, not from the screen's list.
  const old: Bookmark[] = [{ p: 1, n: 'A' }, { p: 2, n: 'B' }, { p: 3, n: 'C' }];
  let sent: { bm: readonly Bookmark[]; at: number } | undefined;
  const take = (to: number, now: number) => {
    const got = putBookmark(parts, () => listToBuildOn(sent, old, now), to, '');
    if (got && typeof got !== 'string') sent = { bm: got.bm, at: now };
    return sent?.bm.map(b => b.n).join('');
  };
  take(1, 0);
  check(take(2, 200) === 'C', 'minus on A, then on B: both are gone');
  check(listToBuildOn(sent, old, 200 + SENT_MS) === old && listToBuildOn(undefined, old, 0) === old, 'and after a little the stored list is the one again');
}
{ // A page stepped past in the card is not drawn when its turn comes.
  let asked = 0;
  const pdf = { getPage: () => { asked++; return Promise.reject(new Error('drawn')); } } as unknown as Parameters<typeof drawPicture>[0];
  const got = await drawPicture(pdf, 1, 480, () => '').catch(() => 'drawn');
  check(got === '' && asked === 0, 'a picture nobody wants any more is not drawn');
}

if (failures) { console.error(`bookmarks.selfcheck: ${failures} failed`); process.exit(1); }
console.log('bookmarks.selfcheck: all pass');
