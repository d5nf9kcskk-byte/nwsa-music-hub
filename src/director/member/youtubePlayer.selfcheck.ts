/**
 * The video window's logic (#reader-youtube), against a stand-in for YouTube's
 * frame that answers with the messages the real one was seen to send.
 * Run: node --experimental-strip-types src/director/member/youtubePlayer.selfcheck.ts
 */
import assert from 'node:assert/strict';
import { TUBE, landing, steer, type TubeView } from './youtubePlayer.ts';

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

// ── The player ──
let hear: ((e: object) => void) | null = null;
const sent: { event: string; func?: string; args?: unknown[] }[] = [];
const box = { postMessage: (m: string, to: string) => { assert.equal(to, TUBE, 'a message for YouTube goes to YouTube only'); sent.push(JSON.parse(m)); } };
Object.assign(globalThis, {
  window: Object.assign(globalThis, { addEventListener: (_: string, f: typeof hear) => { hear = f; }, removeEventListener: () => { hear = null; } }),
  location: { origin: 'https://hub.example' },
});
let online = true;
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { get onLine() { return online; } } });
const frame = { contentWindow: box, src: '' };
let v = null as unknown as TubeView;
const answer = (event: string, info?: unknown, origin: string = TUBE) => hear?.({ source: box, origin, data: JSON.stringify({ event, info }) });
const asked = () => sent.splice(0).filter(m => m.func).map(m => `${m.func} ${JSON.stringify(m.args)}`);
let heardBy = (x: TubeView) => { v = x; };
const tube = steer(frame as unknown as HTMLIFrameElement, x => heardBy(x));

tube.show('aaaaaaaaaaa');
assert.ok(frame.src.startsWith(`${TUBE}/embed/aaaaaaaaaaa?`) && frame.src.includes('enablejsapi=1') && frame.src.includes('playsinline=1'));
tube.play();
assert.equal(v.playing, false, 'asked to play is not playing yet');
answer('initialDelivery', { playerState: 5, duration: 100, currentTime: 0, videoData: { video_id: 'aaaaaaaaaaa' } }, 'https://elsewhere.example');
assert.equal(v.to, 0, 'only YouTube is listened to');
answer('initialDelivery', { playerState: 5, duration: 100, currentTime: 0, videoData: { video_id: 'aaaaaaaaaaa' } });
assert.deepEqual(asked(), ['setPlaybackRate [1]', 'loadVideoById [{"videoId":"aaaaaaaaaaa","startSeconds":0}]'], 'a play pressed before it was up is not lost');
answer('infoDelivery', { playerState: 1, currentTime: 12.5 });
assert.deepEqual([v.playing, v.at, v.to], [true, 12.5, 100]);
tube.seek(500);
assert.deepEqual([asked(), v.at], [['seekTo [100,true]'], 100], 'never past the end');
tube.speed(0.6);
assert.deepEqual(asked(), ['setPlaybackRate [0.5]'], 'the nearest speed YouTube has');
answer('infoDelivery', { playerState: 2 });
assert.equal(v.playing, false, 'its own pause button is heard');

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
tube.repeat(true); tube.play(); asked();
answer('infoDelivery', { playerState: 0 });
assert.deepEqual([asked(), v.at], [['seekTo [0,true]', 'playVideo []'], 0]);
tube.repeat(false);
answer('infoDelivery', { playerState: 0 });
assert.deepEqual([asked(), v.playing, v.at], [[], false, 100]);

// Another video: the last one's words are not taken for its own.
tube.show('bbbbbbbbbbb');
assert.deepEqual(asked(), ['setPlaybackRate [1]', 'cueVideoById [{"videoId":"bbbbbbbbbbb"}]']);
answer('infoDelivery', { playerState: 1, currentTime: 60, duration: 100, videoData: { video_id: 'aaaaaaaaaaa' } });
answer('infoDelivery', { currentTime: 61 });
assert.deepEqual([v.playing, v.at, v.to], [false, 0, 0]);
answer('infoDelivery', { playerState: 5, currentTime: 0, duration: 200, videoData: { video_id: 'bbbbbbbbbbb' } });
assert.equal(v.to, 200);
tube.seek(30);
assert.deepEqual(asked(), ['cueVideoById [{"videoId":"bbbbbbbbbbb","startSeconds":30}]'], 'a jump never starts a video that was not playing');

// What went wrong, in one word each.
for (const [code, word] of [[2, 'gone'], [5, 'video'], [100, 'gone'], [101, 'owner'], [150, 'owner'], [153, 'load']] as const) {
  answer('onError', code);
  assert.deepEqual([v.trouble, v.playing], [word, false], `error ${code}`);
}
tube.show('ccccccccccc'); online = false; tube.again();
assert.equal(v.trouble as string, 'offline');
online = true; tube.play();
assert.ok((v.trouble as string) === '' && frame.src.includes('ccccccccccc'), 'play tries again once there is internet');
tube.end();
assert.equal(hear, null, 'it stops listening');

console.log('youtube window self-check: ok');
