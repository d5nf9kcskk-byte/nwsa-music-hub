/** The reader's recordings list and player bar (#reader-recordings-list). Run: node --experimental-strip-types src/director/member/soundRows.selfcheck.ts */
import { readFileSync } from 'node:fs';
import type { Recording } from '../../shared/libraryAudio.ts';
import { PASSAGE_LEAST, backIn, inSlices, marked, stepped, into, rowsOf, shareGroups, sharedNow, sharedRows, type KeptShare, sharedWith, viewKept } from './soundRows.ts';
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
  // The copies kept on a player's device follow the Hub's answer, and only its answer (#reader-share).
  const rec = (id: string, piece: string): KeptShare => ({ id, piece, kind: 'file', name: id, size: 1, type: 'audio/mpeg', at: 1 });
  const kept = [rec('a', 'part/1'), rec('b', 'part/1'), rec('c', 'part/2'), rec('d', 'part/3')];
  const run = async (hub: (piece: string) => Promise<KeptShare[]>, piece = 'part/1', tidy = true) => {
    const gone: string[] = [], calls: string[] = [];
    const got = await sharedNow(piece, kept, tidy, { ask: p => { calls.push(p); return hub(p); }, drop: async id => { gone.push(id); }, refused: e => e === 'refused' }, 30);
    await new Promise(r => setTimeout(r, 20));
    return `${got.rows.map(r => r.id)}|${gone.sort()}|${calls}${got.reached ? '' : '|not reached'}`;
  };
  check(await run(async p => (p === 'part/1' ? [rec('b', p), rec('n', p)] : p === 'part/2' ? [rec('c', p)] : [])) === 'b,n|a,d|part/1,part/2,part/3', 'the list is the Hub\'s, and a kept copy it does not name goes, on this piece and the others');
  check(await run(async p => kept.filter(k => k.piece === p && k.id !== 'd'), '') === '|d|part/1,part/2,part/3', 'on a page the orchestra shares nothing with, every kept copy is asked about all the same');
  check(await run(async p => { if (p === 'part/2') throw new Error('failed'); return []; }) === '|a,b,d|part/1,part/2,part/3', 'one piece that fails keeps no other from being put right, and loses nothing itself');
  check(await run(async () => { throw new Error('offline'); }) === 'a,b||part/1,part/2,part/3|not reached', 'with no internet: what is kept for this piece, and nothing is dropped');
  check(await run(() => new Promise(() => {})) === 'a,b||part/1|not reached', 'with no answer in time: the same');
  check(await run(async () => [], 'part/1', false) === '|a,b|part/1', 'a page turned with the list open asks about its own piece alone');
  let busy = 0, most = 0;
  await run(async () => { most = Math.max(most, ++busy); await new Promise(r => setTimeout(r, 2)); busy--; return []; });
  check(most === 1, 'never two pieces at once');
  check(await run(async () => { throw 'refused'; }) === '||part/1,part/2,part/3|not reached', 'refused: nothing is offered, nothing is dropped, and it is not called an empty list');
  const whole = Uint8Array.from({ length: 10 }, (_, i) => i), slices = (n: number) => inSlices(n, 4, async from => whole.slice(from, from + 4));
  check((await slices(10)).map(b => [...b]).join() === [...whole].join() && await slices(11).then(() => false, () => true), 'a long sound is joined in order, and one that is short of its size is refused');
}
{
  // Shared with the orchestra (#reader-share).
  const film = (id: string, name: string, video: string) => ({ id, kind: 'youtube' as const, name, video, size: 0, at: 1 });
  const titles = new Map([['aaaaaaaaaaa', 'What YouTube calls it'], ['bbbbbbbbbbb', '']]);
  const names = (list: ReturnType<typeof film>[]) => [
    rowsOf('part/1', list.map(r => ({ ...r, piece: 'part/1', title: 'Largo', state: 'ready' as const })), [], null, titles).here, sharedRows('part/1', 'Largo', list, titles),
  ].map(rows => rows.map(r => `${r.name}|${r.gone ?? ''}`).join());
  check(names([film('1', 'Ours', 'aaaaaaaaaaa'), film('2', '', 'aaaaaaaaaaa'), film('3', '', 'bbbbbbbbbbb'), film('4', 'Ours', 'bbbbbbbbbbb'), film('5', '', 'ccccccccccc')]).every(n => n === 'Ours|,What YouTube calls it|,YouTube video|true,Ours|true,YouTube video|'),
    'a video shows one\'s own name, or else YouTube\'s title, or else what it is, and says when it is gone; the same for one the orchestra shared');
  const got = sharedRows('part/1', 'Largo', [{ id: 'a', kind: 'file', name: 'First', size: 9, type: 'audio/mpeg', at: 1 }, { id: 'b', kind: 'youtube', name: 'Second', video: 'aaaaaaaaaaa', size: 0, at: 2 }]);
  check(got.map(r => r.name).join() === 'Second,First' && got.every(r => r.shared && !r.file && !r.take && !r.old && r.piece === 'part/1') && !rowsOf('part/1', saved, takes, null).here.some(r => got.some(g => g.key === r.key)), 'what the orchestra shared: rows of their own kind, newest first, never taken for the player\'s own');
  const part = (label: string, role?: string) => ({ label, role });
  const groups = shareGroups([part('Basses'), part('Violins II'), part('Timpani'), part('Flute 2'), part('Horn 1-2'), part('Score', 'score'), part('Violins I'), part('Kazoo'), part('Harp'), part('Flute 1'), part('Celesta')]);
  check(JSON.stringify(groups.map(g => [g.name, ...g.parts])) === JSON.stringify([['Score', 'Score'], ['Woodwinds', 'Flute 1', 'Flute 2'], ['Brass', 'Horn 1-2'], ['Percussion', 'Timpani'], ['Keys / rhythm', 'Celesta'], ['Strings', 'Harp', 'Violins I', 'Violins II', 'Basses'], ['Other parts', 'Kazoo']]), `the share card: the score, then the sections in score order, and a part nobody knows is still there (${JSON.stringify(groups)})`);
  check(sharedWith({ all: true }) === 'all parts' && sharedWith({ parts: ['Flute 1', 'Oboe'] }) === 'Flute 1, Oboe' && sharedWith({ parts: ['a', 'b', 'c', 'd'] }) === '4 parts', 'a row says who has it');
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
  // A passage to repeat (#reader-passage), in a take whose music starts at 3 s.
  const v: PlayerView = { playing: true, at: 13, from: 3, to: 63, tune: { rate: 1, semis: 0, cents: 0 }, loop: true, trouble: '' };
  const is = (p: { from: number; to: number }, from: number, to: number) => p.from === from && p.to === to;
  check(is(marked(v, null, 'from', 20), 20, 63) && is(marked(v, { from: 20, to: 63 }, 'to', 30), 20, 30), 'start here, then end here');
  check(is(marked(v, { from: 20, to: 30 }, 'from', 40), 40, 63) && is(marked(v, { from: 20, to: 30 }, 'to', 10), 3, 10), 'a start past the end, or an end before the start, begins a new passage');
  check(is(marked(v, null, 'from', 99), 63 - PASSAGE_LEAST, 63) && is(marked(v, null, 'to', 0), 3, 3 + PASSAGE_LEAST), 'never outside the music, never shorter than a second');
  check(stepped(v, null, 'from', 1) === 4 && stepped(v, null, 'to', 1) === 63 && stepped(v, null, 'from', -1) === 3 && stepped(v, { from: 31, to: 32 }, 'from', 1) === 31 && stepped(v, { from: 30, to: 31 }, 'to', -1) === 31, 'a second at a time stops at the other end, and keeps it');
  const p = { from: 20, to: 30 }, at = (s: number, more: Partial<PlayerView> = {}) => backIn({ ...v, at: s, ...more }, p);
  check(at(30) === 0 && at(45) === 0 && at(10) === 0 && at(25) === null && at(19.5) === null, 'past its end, or well before its start, it goes to the start; inside it plays');
  check(Math.round(at(29.8)!) === 200 && Math.round(at(29.8, { tune: { ...v.tune, rate: 0.5 } })!) === 400, 'the last moment is timed, at the speed it plays');
  check(at(45, { loop: false }) === null && at(45, { playing: false }) === null && backIn(v, null) === null, 'Repeat off, paused, or no passage: nothing is moved');
}
{
  const list = read('./ReaderSounds.tsx'), bar = read('./PlayerBar.tsx'), css = read('./readerSounds.css'), library = read('./Library.tsx');
  const [reader, inList] = list.split('\nfunction List(');
  const store = read('./audioStore.ts'), share = read('./ShareWith.tsx');
  check(inList.includes("const mayShare = writesOrchestraLayer(useCurrentDirector()) && owner.startsWith('staff:');") && inList.includes("{mayShare && r.file && !pending && r.piece.startsWith('part/') && (canAdd"), 'Share is offered to the office alone, on a recording of a posted piece');
  check(inList.includes('{!r.shared && !editing && <button type="button" className="dir-reader-sounds-more"') && inList.includes('open = (editing || more === r.key) && !r.shared'), 'one shared with a player has no More, and Edit opens nothing under it: they cannot rename, delete or pass it on');
  check(store.split('deletePart(me, SHARED').length === 2 && store.includes('sharedNow(piece, await keptShares(me), tidy, { ask, drop: id => deletePart(me, SHARED + id),') && store.includes('sharedOnDevice(uid(), of, tidy,') && store.includes('if (me && uid() === me) await'), 'a kept shared copy is dropped through sharedNow alone');
  check(inList.includes('const tidy = tidied.current !== look; tidied.current = look; void sharedRecordings(owner, piece, tidy)') && inList.includes('tidied = useRef(-1)'), 'every opening of the list asks about every kept copy: the privacy page says one is deleted the next time Recordings is opened');
  check(share.includes('onChange={e => { if (busy) return;') && share.includes('setWork(p.title)'), 'the share card: no tick is lost while it saves, and the piece has its own name');
  check(share.includes('Share only a recording the orchestra may use'), 'the card asks for a recording the orchestra may use');
  check(!!inList && inList.includes('watchRecordings(owner') && !/watchRecordings\(|watchAudio\(|listTakes\(/.test(reader), 'the Hub is listened to by the list alone, which is mounted only while it is open');
  check(/setView\(was => viewKept\(was, v\)\)/.test(list), 'the clock is drawn once a second at most');
  // The player says it itself: a second way to start a sound would forget to.
  check(/play\(\) \{[^}]*sayPlaying\(\);/.test(read('./takePlayer.ts')) && /sayPlaying\(\)/.test(read('./ReaderAudio.tsx')) && ![list, bar, read('./ReaderAudio.tsx')].some(t => /audioSession|new Audio\(/.test(t)), 'every Play asks through sayPlaying, so a listening tuner keeps its microphone');
  check(/onGone=\{r => \{ if \(isIt\(r, loaded\.current\)\) stop\(\); \}\}/.test(list), 'a delete answered late stops what is loaded by then only if it is the one deleted');
  check(/if \(s\.empty && s\.metadata\.fromCache\) \{ on\(null\); return; \}/.test(read('./audioStore.ts')) && /\{saved === null && late && <p role="alert">/.test(list), 'offline with nothing kept: "could not be read", never "you have none"');
  check(/__ORG_STANDALONE__ \|\| away \? undefined : watchRecordings\(/.test(library) && /!known \? 'any recordings'/.test(library), 'the library listens to no recordings while the reader is open, and its question never leaves out ones it does not know of');
  const pick = list.slice(list.indexOf('const pick = async')), begun = pick.indexOf('const begun = inTap();');
  check(begun > 0 && begun < pick.indexOf('await takeBlob(') && pick.includes(', tell, begun));'), 'a sound that must be fetched is begun in the tap, before anything is waited for: Safari refuses it seconds later');
  check((list.match(/act\(r, [^)]*'delete'/g) ?? []).length === 1 && /void act\(r, ask\.name === undefined \? 'delete'/.test(list) && !/window\.(confirm|prompt)\(/.test(list), 'nothing is deleted without a question, and no browser box asks it');
  check(/prefers-reduced-motion: reduce\) \{\s*\.dir-part-reader-changes-at\[data-tool="sounds"\] > \.dir-part-reader-changes \{ animation: none !important; \}/.test(css) && !/\.animate\(/.test(list + bar), 'reduced motion: the card is there and gone, with no travel');
  check(/recs\.reduce\(\(n, r\) => n \+ r\.size, 0\)/.test(library) && /recs\.filter\(r => r\.piece === `lib\/\$\{f\.id\}`\)\.length \+ \(f\.audio \? 1 : 0\)/.test(library), 'the library\'s used figure counts recordings, and its delete question says they go too');
  const privacy = read('../../public/PlayerPrivacy.tsx');
  for (const words of [
    'The recordings you add to a piece: an audio file, with the name you give it. For a YouTube video, the Hub keeps only which video it is and your name for it. Add only a recording you may keep a copy of. One you add or play is saved on your phone, and signing out deletes it from the phone. If the orchestra shares an audio recording with your part, playing it saves a copy on your phone the same way.',
    'Only you can play your recordings or see their names. The office\'s screens do not show them, and they are never sent along when you send a piece to another player. The one exception is a recording that the Hub\'s owner, an admin or the librarian added and chose to share: the players who have the parts it was shared with see its name and can play it, until the sharing stops. A copy already on a phone is deleted the next time Recordings is opened there with internet.',
    'A recording is deleted at once when you delete it, or when you delete the piece of your own library it is with. Otherwise it is kept and deleted with your library.',
  ]) check(privacy.includes(`<li>${words}</li>`), `the privacy page has the words Grant approved: ${words.slice(0, 50)}`);
}

if (failed) { console.error(`${failed} failed`); process.exit(1); }
console.log('soundRows selfcheck: ok');
