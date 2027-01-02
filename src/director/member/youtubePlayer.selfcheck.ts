/**
 * The video window's logic (#reader-youtube), against a stand-in for YouTube's
 * frame that answers with the messages the real one was seen to send.
 * Run: node --experimental-strip-types src/director/member/youtubePlayer.selfcheck.ts
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mock } from 'node:test';
import { videoPage } from '../../shared/youtube.ts';
import { BESIDE, CARD_LEAST, LEAST, LOAD_MS, MIDDLE, SMALL, STRIP, TUBE, cardRoom, clearAtTop, heldTo, highOf, keptSize, landing, standsAt, steer, stripOf, widest, wideOf, asksLine, type Corner, type TubeView } from './youtubePlayer.ts';

// ── Where it lands ──
const page = { w: 834, h: 1194 }, size = { w: 400, h: 270 }, still = { x: 0, y: 0 };
const at = (x: number, y: number, speed = still) => landing({ x, y, ...size }, speed, page);
assert.deepEqual(at(20, 80), { corner: 'tl', away: '' });
assert.deepEqual(at(420, 900), { corner: 'br', away: '' });
assert.deepEqual(at(420, 900, { x: -2500, y: -4000 }), { corner: 'tl', away: '' }, 'a throw goes to the corner it was thrown at');
assert.deepEqual(at(420, 900, { x: 9000, y: 0 }), { corner: 'br', away: '' }, 'a hard throw at a side stops at the side: only pushing puts it away');
assert.deepEqual(at(434 + 121, 80), { corner: 'tr', away: 'right' });
assert.deepEqual(at(434 + 119, 80), { corner: 'tr', away: '' });
assert.deepEqual(at(-121, 900, { x: 3000, y: 0 }), { corner: 'bl', away: 'left' });
// A phone is hardly wider than the window: a small push must not put it away.
assert.equal(landing({ x: 60, y: 300, w: 351, h: 246 }, still, { w: 375, h: 812 }).away, '');

// ── Clear of what is open ──
const stand = (w: number, h: number) => (c: Corner) => ({ x: c[1] === 'l' ? 12 : w - 412, y: c[0] === 't' ? 80 : h - 400, w: 400, h: 270 });
const pad = stand(834, 1194);
assert.equal(standsAt('br', pad, []), 'br', 'nothing open: it stays where it was put');
assert.equal(standsAt('br', pad, [{ x: 400, y: 600, w: 420, h: 480, gives: true }]), 'tr', 'over a tool\'s card, it goes to the other end of the page');
assert.equal(standsAt('tr', pad, [{ x: 430, y: 80, w: 392, h: 1000 }]), 'tl', 'a menu down the whole side: the other side');
assert.equal(standsAt('tr', pad, [{ x: 0, y: 80, w: 834, h: 1000 }]), '', 'no corner is free: it steps aside');
const phone = (c: Corner) => ({ x: 12, y: c[0] === 't' ? 110 : 420, w: 366, h: 250 });
const card = { x: 8, y: 200, w: 374, h: 440, gives: true };
assert.equal(standsAt('tr', phone, [card]), 'tr', 'a tool\'s card is made shorter under it');
assert.equal(cardRoom(phone('tr'), card), 640 - 360 - 8);
assert.equal(cardRoom(phone('tr'), { ...card, y: 368, h: 272 }), 640 - 360 - 8, 'and made shorter, it asks for no other height: the two must not chase each other');
assert.equal(standsAt('tr', phone, [{ ...card, h: 360 + CARD_LEAST - 200 }]), '', 'but not to nothing');
assert.ok(!clearAtTop({ x: 0, y: 0, w: 834, h: 500 }, [{ x: 0, y: 0, w: 834, h: 100 }]) && clearAtTop({ x: 0, y: 0, w: 834, h: 500 }, [{ x: 0, y: 500, w: 834, h: 100 }]));

// ── Its size (#reader-tube-size) ──
for (let w = 0; w <= 1400; w += 7) {
  const wide = heldTo(w, 1000);
  assert.ok(wide - 2 >= 200 && highOf(wide) >= 200 && stripOf(wide) >= 28 && stripOf(wide) <= STRIP, `never under YouTube's 200 by 200 (${w})`);
}
assert.equal(SMALL, 202); assert.equal(LEAST, 200); assert.equal(highOf(SMALL), 200);
assert.deepEqual([SMALL, 212, 222, MIDDLE].map(stripOf), [28, 36, STRIP, STRIP], 'the strip thins only under 222, with the edge');
assert.ok(highOf(LEAST + BESIDE) === 200, 'where the edge narrows, the video is at its least, so the edge takes nothing from it');
assert.equal(heldTo(900, 351), 351, 'no wider than there is room for');
assert.equal(heldTo(900, 100), SMALL, 'and with no room at all, still whole: it is the corner that is not free then');
assert.ok(Math.abs(wideOf(highOf(800)) - 800) < 2, 'from the large one to a small one and back, the same size');
const wideAt = (w: number) => (c: Corner) => ({ x: c[1] === 'l' ? 12 : 834 - 12 - w, y: c[0] === 't' ? 80 : 1050 - STRIP - highOf(w), w, h: STRIP + highOf(w) });
const menu = [{ x: 430, y: 80, w: 392, h: 1000 }], clear = (over: typeof menu) => (w: number) => standsAt('br', wideAt(w), over) !== '';
assert.equal(widest(700, clear([])), 700, 'nothing open: its own size');
assert.ok(!clear(menu)(700) && widest(700, clear(menu)) === 400, 'a menu open: smaller, it has the corner the larger one had not');
const both = [{ x: 250, y: 80, w: 572, h: 1000 }];
assert.ok(!clear(both)(MIDDLE) && widest(MIDDLE, clear(both)) >= SMALL, 'and the smallest stands where the middle one could not');
assert.equal(widest(700, clear([{ x: 0, y: 0, w: 834, h: 1194 }])), 0, 'with no corner for the smallest, none');
assert.deepEqual(keptSize('{"wide":310,"big":true,"tall":500}'), { wide: 310, big: true, tall: 500 });
for (const bad of [null, '', 'x', '4', '[]', '{}', '{"wide":"9","big":1,"tall":null}', '{"wide":-5,"tall":-1}']) assert.deepEqual(keptSize(bad), { wide: MIDDLE, big: false, tall: 0 }, `what is not ours is the middle size (${bad})`);
assert.equal(keptSize('{"wide":10}').wide, SMALL);
// A line with its name (#reader-tube-line).
assert.ok(asksLine(SMALL, 0.5) && asksLine(222, 0.6), 'closed once more from the smallest, it is a line');
assert.ok(!asksLine(SMALL, 0.8), 'not for a twitch');
for (const by of [0.9, 0.5, 0.1]) assert.ok(!asksLine(MIDDLE, by), 'and a larger one brought down stops at the smallest, however close the fingers come');
assert.equal(keptSize('{"wide":222}').wide, SMALL, 'left at the smallest there was before, it is the smallest');

// ── The player ──
mock.timers.enable({ apis: ['setInterval', 'setTimeout'] });
let hear: ((e: object) => void) | null = null;
const sent: { event: string; func?: string; args?: unknown[] }[] = [];
const box = { postMessage: (m: string, to: string) => { assert.equal(to, TUBE, 'a message for YouTube goes to YouTube only'); sent.push(JSON.parse(m)); } };
Object.assign(globalThis, {
  window: Object.assign(globalThis, { addEventListener: (_: string, f: typeof hear) => { hear = f; }, removeEventListener: () => { hear = null; } }),
  location: { origin: 'https://hub.example' },
});
let online = true;
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { get onLine() { return online; } } });
const frame = { contentWindow: box, src: '', onload: null as (() => void) | null };
let v = null as unknown as TubeView;
const answer = (event: string, info?: unknown, origin: string = TUBE, source: object = box) => hear?.({ source, origin, data: JSON.stringify({ event, info }) });
/** A page of the player that has just come up, with this video in it. */
const hello = (id: string) => answer('initialDelivery', { playerState: 5, duration: 100, currentTime: 0, videoData: { video_id: id } });
const knocks = () => { sent.length = 0; mock.timers.tick(1000); return sent.filter(m => m.event === 'listening').length; };
const asked = () => sent.splice(0).filter(m => m.func).map(m => `${m.func} ${JSON.stringify(m.args)}`);
let heardBy = (x: TubeView) => { v = x; };
const tube = steer(frame as unknown as HTMLIFrameElement, x => heardBy(x));

tube.show('aaaaaaaaaaa');
assert.ok(frame.src.startsWith(`${TUBE}/embed/aaaaaaaaaaa?`) && frame.src.includes('enablejsapi=1') && frame.src.includes('playsinline=1'));
tube.play();
assert.equal(v.playing, false, 'asked to play is not playing yet');
assert.equal(knocks(), 4, 'it knocks until the page answers: the page says nothing by itself');
answer('initialDelivery', { playerState: 5, duration: 100, currentTime: 0, videoData: { video_id: 'aaaaaaaaaaa' } }, 'https://elsewhere.example');
answer('initialDelivery', { duration: 100, videoData: { video_id: 'aaaaaaaaaaa' } }, TUBE, {});
assert.equal(v.to, 0, 'only YouTube is listened to, and only this frame');
hello('aaaaaaaaaaa');
const CATCH = ['addEventListener ["onError"]', 'setPlaybackRate [1]'];
assert.deepEqual(asked(), [...CATCH, 'loadVideoById [{"videoId":"aaaaaaaaaaa","startSeconds":0}]'], 'a play pressed before it was up is not lost, and later errors are asked for');
assert.equal(knocks(), 4, 'an answer before this page has loaded may be the last page\'s: it knocks on');
frame.onload?.();
assert.equal(knocks(), 0, 'and stops once it is up and loaded');
mock.timers.tick(LOAD_MS);
assert.equal(v.trouble, '', 'one that came up is not given up on');
answer('infoDelivery', { playerState: 1, currentTime: 12.5 });
assert.deepEqual([v.playing, v.at, v.to], [true, 12.5, 100]);
tube.seek(500);
assert.deepEqual([asked(), v.at], [['seekTo [100,true]'], 100], 'never past the end');
tube.speed(0.6);
assert.deepEqual(asked(), ['setPlaybackRate [0.5]'], 'the nearest speed YouTube has');
answer('infoDelivery', { playerState: 2 });
assert.equal(v.playing, false, 'its own pause button is heard');
tube.play(); answer('infoDelivery', { playerState: 3 });
assert.deepEqual([v.playing, v.waits], [true, true], 'asked to play and still loading: the metronome waits for the sound');
answer('infoDelivery', { playerState: 1 }); assert.equal(v.waits, false);
answer('infoDelivery', { playerState: 3 }); assert.deepEqual([v.playing, v.waits], [true, false], 'a stall part way is no new start'); asked();
answer('infoDelivery', { playerState: 2 });
answer('infoDelivery', { playerState: 1 }); answer('infoDelivery', { playerState: 3 });
assert.equal(v.playing, true, 'started from its own button, a wait for more of it is no pause');
answer('infoDelivery', { playerState: 2 }); answer('infoDelivery', { playerState: 3 });
assert.equal(v.playing, false, 'and after a pause it is not playing');
tube.pause();

// Pushed off the page it is paused by whoever hears that it plays: once, not for ever.
let pauses = 0;
const tell = (x: TubeView) => { v = x; if (x.playing && away) { pauses++; assert.ok(pauses < 5); tube.pause(); } };
let away = false;
heardBy = tell;
tube.play(); answer('infoDelivery', { playerState: 1 });
away = true;
answer('infoDelivery', { currentTime: 13 });
assert.deepEqual([pauses, v.playing, asked().at(-1)], [1, false, 'pauseVideo []']);
heardBy = x => { v = x; };

// Round again, and at its end.
tube.repeat(true); tube.play(); answer('infoDelivery', { playerState: 1 }); asked();
answer('infoDelivery', { playerState: 0 });
assert.deepEqual([asked(), v.at, v.playing, v.waits], [['seekTo [0,true]', 'playVideo []'], 0, true, false], 'round again is no stop: a click switched off by hand stays off');
tube.repeat(false);
answer('infoDelivery', { playerState: 0 });
assert.deepEqual([asked(), v.playing, v.at], [[], false, 100]);

// Another video: the last one's words are not taken for its own, nor its speed and repeat.
tube.repeat(true); tube.speed(2); asked();
tube.show('bbbbbbbbbbb');
assert.deepEqual([asked(), v.rate, v.loop], [['setPlaybackRate [1]', 'cueVideoById [{"videoId":"bbbbbbbbbbb"}]'], 1, false]);
answer('infoDelivery', { playerState: 1, currentTime: 60, duration: 100, videoData: { video_id: 'aaaaaaaaaaa' } });
answer('infoDelivery', { currentTime: 61 });
assert.deepEqual([v.playing, v.at, v.to], [false, 0, 0]);
answer('infoDelivery', { playerState: 5, currentTime: 0, duration: 200, videoData: { video_id: 'bbbbbbbbbbb' } });
assert.equal(v.to, 200);
tube.seek(30);
assert.deepEqual(asked(), ['cueVideoById [{"videoId":"bbbbbbbbbbb","startSeconds":30}]'], 'a jump never starts a video that was not playing');

answer('infoDelivery', { playerState: 5, currentTime: 0 });
assert.equal(v.at, 30, 'it says 0 until it plays: the place asked for stands');

// The last video's error, come late, is not this one's; its own stays.
answer('onError', 150); answer('infoDelivery', { playerState: 5, videoData: { video_id: 'bbbbbbbbbbb' } });
assert.equal(v.trouble, '');
answer('onError', 150); answer('infoDelivery', { playerState: -1, videoData: { video_id: 'bbbbbbbbbbb' } });
assert.equal(v.trouble as string, 'owner');
answer('infoDelivery', { playerState: 1 });
assert.equal(v.trouble as string, '', 'one that plays after all has no trouble');

// What went wrong, in one word each.
for (const [code, word] of [[2, 'gone'], [5, 'video'], [100, 'gone'], [101, 'owner'], [150, 'owner'], [153, 'load']] as const) {
  answer('onError', code);
  assert.deepEqual([v.trouble, v.playing], [word, false], `error ${code}`);
}
tube.show('ccccccccccc'); online = false; tube.again();
assert.equal(v.trouble as string, 'offline');
online = true; tube.play();
assert.ok((v.trouble as string) === '' && frame.src.includes('ccccccccccc'), 'play tries again once there is internet');

// Another video while the page is still on its way: it is not loaded twice, and the new one goes in when it is up.
const src = frame.src;
tube.show('ddddddddddd'); tube.seek(7);
assert.equal(frame.src, src);
asked(); hello('ccccccccccc'); frame.onload?.();
assert.deepEqual(asked(), [...CATCH, 'cueVideoById [{"videoId":"ddddddddddd","startSeconds":7}]']);
assert.deepEqual([v.to, v.at], [0, 7], 'and what the first one says is not its own');

// Loaded afresh: the page before answers first, then the new one, which is told everything again.
tube.play(); tube.again(); asked();
hello('ddddddddddd'); asked(); hello('ddddddddddd');
assert.deepEqual(asked(), [...CATCH, 'loadVideoById [{"videoId":"ddddddddddd","startSeconds":7}]']);
frame.onload?.();

// The same with nothing asked of the new one yet: it still takes the first one's place.
tube.again(); tube.show('eeeeeeeeeee'); asked(); hello('ddddddddddd'); frame.onload?.();
assert.deepEqual(asked(), [...CATCH, 'cueVideoById [{"videoId":"eeeeeeeeeee","startSeconds":0}]']);

// No answer at all.
tube.again();
mock.timers.tick(LOAD_MS - 1);
assert.equal(v.trouble as string, '');
mock.timers.tick(1);
assert.deepEqual([v.trouble as string, knocks()], ['load', 0], 'given up on, said, and knocked on no more');
tube.again(); tube.end();
assert.deepEqual([hear, knocks()], [null, 0], 'ended, it neither listens nor knocks');
heardBy = () => assert.fail('and says nothing');
mock.timers.tick(LOAD_MS);

// ── What only a browser shows, so that it is not taken out by mistake ──
const windowSrc = readFileSync(new URL('./ReaderYouTube.tsx', import.meta.url), 'utf8');
assert.match(windowSrc, /playNow\.current = \(\) => \{ if \(away\) \{ fromAway\(null, true\); return; \} clearTheWay\(\);/, 'on a phone the list of recordings goes before a video is asked to play, or it is hidden and silent');
assert.match(windowSrc, /clearTheWay\(\); rest\(corner, ''\); back\(\);/, 'and before a video put away is brought back');
assert.match(windowSrc, /const toLine = \(byKey: boolean\) => \{ putAway\(\); rest\(corner, 'line'\);/, 'a line is paused before it is drawn: YouTube allows no sound without its picture');
assert.equal(windowSrc.match(/<iframe /g)?.length, 1, 'and its frame stays the one it is, where it is');
assert.match(windowSrc, /if \(!e\.repeat\) toLine\(true\)/, 'a key held down stops at the smallest');
assert.match(windowSrc, /const back = \(\) => \{ flushSync\(\(\) => setAway\(''\)\); if \(outNow\.current\) clearTheWay\(\);/, 'a large one that was put away is drawn before it is asked whether it has a place');
assert.match(windowSrc, /if \(!outNow\.current && \(reader\.clientHeight >= TALL/, 'nor does a tablet keep the list where the window has no place: a large one on an iPad on its side');
assert.match(windowSrc, /if \(e\.pointerType === 'pen'\) \{ pen\.current = Infinity; fingers\.current\.clear\(\);.*\n\s+if \(layer\.current\?\.contains/, 'a resting hand counts no more once the Pencil is down, on the page or on the window');
assert.match(windowSrc, /const el = box\.current;\n\s+e\.preventDefault\(\);/, 'a palm on the edge does not take the keys');
assert.match(windowSrc, /onPointerDown=\{e => \{ e\.preventDefault\(\); if \(writes\(e\)\) return;/, 'nor on the large one\'s handle');
assert.match(windowSrc, /dispatchEvent\(new PointerEvent\('pointercancel'/, 'the page strip and the piano are told that their finger is gone');
assert.match(windowSrc, /querySelector\(':scope > \.dir-part-reader-foot'\) \?\? reader\)\.clientWidth >= WIDE/, 'a phone on its side is measured between its notches');
assert.match(readFileSync(new URL('./PartReader.tsx', import.meta.url), 'utf8'), /onNarrow=\{\(\) => \{ if \(!soundCard\) return; setSoundCard\(''\);/, 'the reader closes its list when the window asks');
assert.equal(windowSrc.match(/const large = big && [^;,]*&& !away[;,]/g)?.length, 2, 'put away it is never large: drawn and measured alike');
assert.match(windowSrc, /setSize\(wide\); \}\);\n\s+flushSync\(\(\) => layNow\.current\(\)\);.*\n\s+const is = /, 'let go, it is given its place before it slides there, or it jumps when something opened meanwhile. Only a slide shows it');
assert.match(windowSrc, /\{ e\.stopPropagation\(\); e\.preventDefault\(\); \} tapped\.current = '';/, 'a palm does not open the link to YouTube either, and a press with no touch before it is never taken for one');
assert.match(windowSrc, /const on = fingers\.current\.size;\n\s+if \(on\) fingerNow\.current\(e\);/, 'two fingers in one instant, one of them on the page: both are the window\'s. Only an iPad shows it, so it is held here');
assert.ok(!/scale\(|zoom:/.test(windowSrc + readFileSync(new URL('./readerYouTube.css', import.meta.url), 'utf8')), 'a smaller window is a smaller video, never a full one drawn small: YouTube counts what is seen');
assert.match(windowSrc, /if \(!reader \|\| !el \|\| held\.current \|\| edge\.current \|\| pinch\.current\) return;/, 'nothing is laid out anew under a hand: a large one\'s page moves when it is let go');

assert.match(windowSrc, /bar\.current\(\{ id: v\.id, title: v\.title \}, to => drive\(v\.id, to, v\.title\)\); if \(piece\.key && !kept\) add\(v, piece\);/, 'a tap on a result plays before it adds: YouTube starts only inside the tap, and plays even when adding fails');
assert.ok(!/<form className|MAX_RECORDING_NAME|window\.prompt/.test(windowSrc), 'no name is asked for');
assert.equal(windowSrc.match(/\{(?:now|adding)\.step === 'added' && <button/g)?.length, 2, 'Undo is offered for what was added now, never for what the piece had before: it would delete it');
assert.match(windowSrc, /else if \(then\.step === 'wrong'\) missed\(/, 'a video not added is told of though its window or its sheet is gone');
const listSrc = readFileSync(new URL('./ReaderSounds.tsx', import.meta.url), 'utf8');
assert.match(listSrc, /video\?\.missed\(what => setNote\(/, 'and the list of recordings says it');
assert.match(listSrc, /\[films, films \|\| agreed\(owner\) \? sharedFilms : ''\]/, 'nobody who has not agreed has YouTube asked about a video shared with them: the privacy page says so');
assert.match(windowSrc, /document\.activeElement === document\.body\) toReader\(\); \}\);\s+useEffect\(\(\) => keysBack\(\), \[adding\.step\]\);/, 'the keys go to the reader as Undo or Try again goes, or a pedal does nothing');
assert.doesNotMatch(windowSrc.slice(windowSrc.indexOf('function useAdding'), windowSrc.indexOf('function Result')), /addVideo\(\{[^}]*(name|v\.title)/, 'and YouTube\'s title is never sent to be kept with a recording');
// A window opened by script stays blank over a Home Screen app on an iPad once the YouTube app has taken the video (WebKit 199029).
assert.match(windowSrc, /<a className="dir-reader-tube-go" href=\{videoPage\(video, view\.at\)\} target="_blank" rel="noopener" onClick=\{me\.pause\}/, 'the way to YouTube is a real link, at the second the video is at');
assert.doesNotMatch(windowSrc, /window\.open\(/, 'and nothing here opens a window by script');
assert.deepEqual([videoPage('M7lc1UVf-VE'), videoPage('M7lc1UVf-VE', 0.9), videoPage('M7lc1UVf-VE', 83.7)], ['', '', '&t=83s'].map(t => `https://www.youtube.com/watch?v=M7lc1UVf-VE${t}`));
assert.doesNotMatch(listSrc, /<img|ytimg/, 'the list shows no picture of YouTube\'s: one may open it before they agreed');

assert.match(windowSrc, /SAY_MS\);\n.*\n\s+\}, \[now\.step, full\]\);/, '"Added to this piece" goes after its time, though a playing video draws the window again every second');
// ── The words Grant approved on 2026-12-31, word for word: a change goes to him first ──
const words = (file: string) => readFileSync(new URL(file, import.meta.url), 'utf8').replace(/\{\/\*.*?\*\/\}/gs, '').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ');
const has = (file: string, all: string[]) => { const page = words(file); for (const w of all) assert.ok(page.includes(w), `${file} no longer says: ${w}`); };
has('./ReaderYouTube.tsx', [
  'Before you use YouTube here',
  'The videos come from YouTube, which belongs to Google. When you search, the Hub sends YouTube your words, but not your name. When you see its pictures or play a video, YouTube learns your internet address, which video it is, and the kind of device and browser you have. It may save cookies on this device and show ads. The Hub never tells YouTube your name or your email.',
  'By pressing “I agree”, you agree to the YouTube Terms of Service and to the Hub’s privacy page.',
  'YouTube Terms of Service What the Hub keeps about you Google Privacy Policy',
]);
has('../../public/PlayerPrivacy.tsx', [
  'The reader can find and play videos from YouTube. It does this with YouTube API Services, which belong to Google. Nothing goes to YouTube until you agree to it in the reader and then search or open a video.',
  'When you search, the Hub sends your words to YouTube without your name. It keeps the list of videos that comes back, so that for the next day another player who looks for the same piece gets it at once. It does not keep who searched for it. It counts how many searches each person makes in a day, because YouTube allows the whole orchestra 100. The lists and the counts are deleted within about a week.',
  'When you see the pictures beside the videos or play one, they come to your phone or tablet straight from YouTube. YouTube then learns your internet address, which video it is, the kind of device and browser you have, and that you are using the Hub. It may save cookies or similar information on your device and show its own ads. The Hub never tells YouTube your name or your email. What YouTube does with what it learns is in the Google Privacy Policy. The YouTube Terms of Service apply to the videos.',
  'The Hub does not sell your information or share it with anyone outside the office. {__ORG_YOUTUBE__ && \'The one exception is what YouTube learns if you use it in the reader, described above. \'}',
]);

console.log('youtube window self-check: ok');
