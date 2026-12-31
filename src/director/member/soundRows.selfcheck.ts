/** The reader's recordings list and player bar (#reader-recordings-list). Run: node --experimental-strip-types src/director/member/soundRows.selfcheck.ts */
import { readFileSync } from 'node:fs';
import type { Recording } from '../../shared/libraryAudio.ts';
import { into, rowsOf, viewKept } from './soundRows.ts';
import type { PlayerView } from './takePlayer.ts';

let failed = 0;
const check = (ok: boolean, what: string) => { if (!ok) { failed++; console.error(`FAIL: ${what}`); } };
const read = (f: string) => readFileSync(new URL(f, import.meta.url), 'utf8');

const rec = (id: string, piece: string, at: number, more: Partial<Recording> = {}): Recording => ({ id, piece, title: `Piece ${piece}`, kind: 'file', name: id, state: 'ready', size: 1, type: 'audio/mpeg', at, ...more });
const take = (piece: string, at: number) => ({ uid: 'u', piece, at, type: 'audio/mp4', offsetMs: 3000, ms: 9000 });
const saved = [rec('a', 'part/1', 1), rec('b', 'part/2', 5), rec('c', 'part/1', 3, { state: 'pending' })];
const takes = [take('part/1', 2), take('part/2', 9), take('part/3', 4)];
const old = { state: 'ready', size: 7, type: 'audio/wav', at: 8 } as const;
{
  const { here, elsewhere } = rowsOf('part/1', saved, takes, null);
  check(here.map(r => r.at).join() === '3,2,1', 'this piece: files and takes in one list, newest first, one still being added too');
  check(elsewhere.map(r => r.at).join() === '9,5,4', 'every other piece\'s are there as well, takes included: nothing is out of reach when the space is full');
  check(elsewhere[0].title === 'Piece part/2' && elsewhere[2].title === 'Another piece', 'a take of another piece is named by a recording of the same piece, or plainly');
  const twice = rowsOf('part/1', saved, [...takes, take('part/1', 7)], null), all = [...twice.here, ...twice.elsewhere];
  check(new Set(all.map(r => r.key)).size === all.length && all.every(r => [r.file, r.take, r.old].filter(Boolean).length === 1), 'every row has a key of its own and is one kind');
}
{
  const { here, elsewhere } = rowsOf('', saved, takes, null);
  check(!here.length && elsewhere.length === 6, 'a TACET page has none of its own, and still reaches them all');
  check(rowsOf('lib/x', saved, [], old).here[0].old === old && !Object.values(rowsOf('', [], [], old)).flat().length, 'an older version\'s one recording is a row of its library piece');
}
{
  const v: PlayerView = { playing: true, at: 13.1, from: 3, to: 63, tune: { rate: 1, semis: 0, cents: 0 }, loop: false, trouble: '' };
  check(viewKept(v, { ...v, at: 13.9 }) === v, 'inside one second nothing is drawn again');
  check(viewKept(v, { ...v, at: 14.01 }) !== v && viewKept({ ...v, from: 3.5 }, { ...v, from: 3.5, at: 13.6 }) !== v, 'the next second is, counted from where the music starts');
  // A take whose count-in is 3.013 s, moved a second at a time: 16.013 - 3.013 is 12.999...
  for (let s = 0; s < 120; s++) { const a = { ...v, from: 3.013, at: 3.013 + s }, b = { ...a, at: 3.013 + s + 1 }; check(into(b) === s + 1 && viewKept(a, b) === b, `one second on from ${s} is told`); }
  for (const change of [{ playing: false }, { loop: true }, { to: 64 }, { from: 2 }, { tune: { rate: 0.5, semis: 0, cents: 0 } }, { trouble: 'sound' as const }]) check(viewKept(v, { ...v, ...change }) !== v, `a change of ${Object.keys(change)[0]} is told at once`);
}
{
  const list = read('./ReaderSounds.tsx'), bar = read('./PlayerBar.tsx'), css = read('./readerSounds.css'), library = read('./Library.tsx');
  const [reader, inList] = list.split('\nfunction List(');
  check(!!inList && inList.includes('watchRecordings(owner') && !/watchRecordings\(|watchAudio\(|listTakes\(/.test(reader), 'the Hub is listened to by the list alone, which is mounted only while it is open');
  check(/setView\(was => viewKept\(was, v\)\)/.test(list), 'the clock is drawn once a second at most');
  // The player says it itself: a second way to start a sound would forget to.
  check(/play\(\) \{[^}]*sayPlaying\(\);/.test(read('./takePlayer.ts')) && /sayPlaying\(\)/.test(read('./ReaderAudio.tsx')) && ![list, bar, read('./ReaderAudio.tsx')].some(t => /audioSession|new Audio\(/.test(t)), 'every Play asks through sayPlaying, so a listening tuner keeps its microphone');
  check(/onGone=\{r => \{ if \(loaded\.current === r\.key\) stop\(\); \}\}/.test(list), 'a delete answered late stops what is loaded by then only if it is the one deleted');
  check(/if \(s\.empty && s\.metadata\.fromCache\) \{ on\(null\); return; \}/.test(read('./audioStore.ts')) && /\{saved === null && late && <p role="alert">/.test(list), 'offline with nothing kept: "could not be read", never "you have none"');
  check(/__ORG_STANDALONE__ \|\| away \? undefined : watchRecordings\(/.test(library) && /!known \? 'any recordings'/.test(library), 'the library listens to no recordings while the reader is open, and its question never leaves out ones it does not know of');
  const pick = list.slice(list.indexOf('const pick = async')), begun = pick.indexOf('const begun = inTap();');
  check(begun > 0 && begun < pick.indexOf('await takeBlob(') && pick.includes(', tell, begun);'), 'a sound that must be fetched is begun in the tap, before anything is waited for: Safari refuses it seconds later');
  check(/what === 'delete'\) \{\s*if \(!window\.confirm\(/.test(list), 'nothing is deleted without a question');
  check(/prefers-reduced-motion: reduce\) \{\s*\.dir-part-reader-changes-at\[data-tool="sounds"\] > \.dir-part-reader-changes \{ animation: none !important; \}/.test(css) && !/\.animate\(/.test(list + bar), 'reduced motion: the card is there and gone, with no travel');
  check(/recs\.reduce\(\(n, r\) => n \+ r\.size, 0\)/.test(library) && /recs\.filter\(r => r\.piece === `lib\/\$\{f\.id\}`\)\.length \+ \(f\.audio \? 1 : 0\)/.test(library), 'the library\'s used figure counts recordings, and its delete question says they go too');
  const privacy = read('../../public/PlayerPrivacy.tsx');
  for (const words of [
    'The recordings you add to a piece: an audio file, with the name you give it. For a YouTube video, the Hub keeps only which video it is and your name for it. Add only a recording you may keep a copy of. One you add or play is saved on your phone, and signing out deletes it from the phone.',
    'Only you can play your recordings or see their names. The office\'s screens do not show them, and they are never sent along when you send a piece to another player.',
    'A recording is deleted at once when you delete it, or when you delete the piece of your own library it is with. Otherwise it is kept and deleted with your library.',
  ]) check(privacy.includes(`<li>${words}</li>`), `the privacy page has the words Grant approved: ${words.slice(0, 50)}`);
}

if (failed) { console.error(`${failed} failed`); process.exit(1); }
console.log('soundRows selfcheck: ok');
