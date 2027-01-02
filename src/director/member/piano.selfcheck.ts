/**
 * The reader's piano (#reader-piano), its pure parts: where the keys are, what
 * the fingers hold, what is remembered, and that it makes its own sound.
 * Run: npx tsx src/director/member/piano.selfcheck.ts
 */
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { BLACK_H, FAMILIES, GRAND, INSTRUMENTS, KEY_WIDTHS, RECORDED, dropGrand, hands, keyAt, keyName, keysOf, loadGrand, octMax, readPiano, ready, whiteMidi, whitesFor } from './piano';

// Keys: nineteen white from C4 end on G6, as Newzik opens, with black keys where a piano has them.
assert.equal(whiteMidi(4, 0), 60);
assert.equal(whiteMidi(4, 18), 91, 'the nineteenth white key from C4 is G6');
const keys = keysOf(4, 19);
assert.equal(keys.filter(k => !k.black).length, 19);
assert.deepEqual(keys.filter(k => k.black).map(k => k.midi % 12), [1, 3, 6, 8, 10, 1, 3, 6, 8, 10, 1, 3, 6]);
assert.deepEqual(keys.map(k => k.midi), Array.from({ length: keys.length }, (_, i) => 60 + i), 'every semitone once, low to high');
assert.equal(keysOf(4, 8).at(-1)!.midi, 72, 'no black key after the last white one');

// A point to a note: black keys sit over the seam in the upper part only.
const w = 1 / 19;
assert.equal(keyAt(keys, w * 0.5, 0.9), 60);
assert.equal(keyAt(keys, w * 1.0, 0.1), 61, 'the seam high up is the black key');
assert.equal(keyAt(keys, w * 1.01, BLACK_H + 0.01), 62, 'below the black key it is the white one');
assert.equal(keyAt(keys, w * 3.0, 0.1), 65, 'no black key between E and F');
assert.equal(keyAt(keys, 0.999, 1), 91);
for (const [x, y] of [[-0.01, 0.5], [1, 0.5], [0.5, -0.01], [0.5, 1.01], [NaN, 0.5]]) assert.equal(keyAt(keys, x, y), null, `${x},${y} is off the keys`);
assert.equal(keyName(61), 'C sharp 4');

// Octaves and sizes.
assert.equal(octMax(19), 6, 'at 19 keys the right arrow stops at the sixth octave');
assert.equal(octMax(8), 7);
assert.equal(whitesFor(1024, 54), 19);
assert.equal(whitesFor(375, 54), 8, 'a phone still gets C to C');
assert.ok(whitesFor(1366, KEY_WIDTHS[0]) <= 29);
for (let n = 8; n <= 29; n++) assert.ok(whiteMidi(octMax(n), n - 1) <= 115, `${n} keys never go past G8`);

// Fingers: chords, sliding, two fingers on one key, the lock as a sustain pedal.
const log: string[] = [];
const h = hands(m => log.push(`+${m}`), m => log.push(`-${m}`));
const said = () => log.splice(0).join(' ');
h.put(1, 60); h.put(2, 64); h.put(3, 67);
assert.equal(said(), '+60 +64 +67', 'three fingers, three notes');
assert.deepEqual(h.sounding(), [60, 64, 67]);
h.put(1, 62);
assert.equal(said(), '-60 +62', 'sliding lets one key go and takes the next');
h.put(1, 62);
assert.equal(said(), '', 'a finger moving inside its key does nothing');
h.put(1, 64);
assert.equal(said(), '-62', 'sliding onto a key another finger holds does not strike it again');
h.put(1, null);
assert.equal(said(), '', 'that key still has a finger');
h.put(2, null); h.put(3, null);
assert.equal(said(), '-64 -67');
h.lock(true);
h.put(1, 60); h.put(1, 62); h.put(1, null);
assert.equal(said(), '+60 +62', 'locked, nothing is let go');
h.put(1, 60); h.put(1, null);
assert.equal(said(), '+60', 'a ringing key struck again sounds again');
h.lock(false);
assert.equal(said().split(' ').sort().join(' '), '-60 -62', 'the lock off lets every held note go');
h.lock(true); h.put(1, 60); h.put(2, 64); h.put(1, null); said();
h.stopAll();
assert.equal(said(), '-60 -64', 'stopAll stops the locked and the fingered alike');
assert.deepEqual(h.sounding(), []);
h.put(2, null);
assert.equal(said(), '', 'a lift after stopAll says nothing');
h.lock(false);
h.put(4, 72); h.lock(true); h.lock(false);
assert.equal(said(), '+72', 'the lock off keeps what a finger is on');

// What the device remembers: anything odd reads as the start.
assert.deepEqual(readPiano(null), { oct: 4, keyW: 54, touch: 7, sound: 'grand', y: 0 });
assert.deepEqual(readPiano({ oct: 99, keyW: 55, touch: 0, sound: 'kazoo', y: -5 }), { oct: 7, keyW: 54, touch: 1, sound: 'grand', y: 0 });
assert.deepEqual(readPiano({ oct: 2, keyW: 72, touch: 3, sound: 'organ', y: 320.4 }), { oct: 2, keyW: 72, touch: 3, sound: 'organ', y: 320 });
assert.deepEqual(FAMILIES, ['Piano', 'Organ', 'Strings', 'Reed']);
assert.equal(new Set(INSTRUMENTS.map(x => x.id)).size, INSTRUMENTS.length);

// Its sounds are made here, but for the recorded grand: nothing of it is there until it is asked for.
assert.deepEqual(RECORDED, {});
const src = (f: string) => readFileSync(new URL(f, import.meta.url), 'utf8');
for (const f of ['./piano.ts', './ReaderPiano.tsx', './readerPiano.css']) {
  assert.ok(!/https?:\/\/|url\(|new Audio\(/.test(src(f)), `${f}: the piano loads nothing from anywhere else`);
}
assert.equal(src('./piano.ts').match(/fetch\(/g)!.length, 1, 'one place fetches, and only the grand');

// The recorded grand (#reader-piano-grand): the thirty files, their credit, and who gets them.
const PIANO = new URL('../../../public/piano/', import.meta.url);
const files = readdirSync(PIANO).sort();
assert.deepEqual(files, [...GRAND.map(g => `${g[0]}.mp3`), 'CREDIT.txt'].sort(), 'the thirty notes and their credit, no other file');
assert.equal(GRAND.reduce((n, g) => n + statSync(new URL(`${g[0]}.mp3`, PIANO)).size, 0), 2012677, 'the files as they were published');
assert.deepEqual(GRAND.map(g => g[1]), Array.from({ length: 30 }, (_, i) => 21 + 3 * i), 'A0 to C8, every minor third');
const PITCH: Record<string, number> = { C: 0, Ds: 3, Fs: 6, A: 9 };
for (const [file, midi] of GRAND) assert.equal(12 * (Number(file.slice(-1)) + 1) + PITCH[file.slice(0, -1)], midi, `${file} is note ${midi}`);
assert.ok(GRAND.every(([, , cents, db]) => Math.abs(cents) < 100 && db > 10 && db < 40), 'tuning within a semitone, and every note turned up');
const credit = readFileSync(new URL('CREDIT.txt', PIANO), 'utf8');
assert.match(credit, /Alexander Holm/);
assert.match(credit, /Creative Commons Attribution 3\.0/);
assert.match(src('./ReaderPiano.tsx'), /Alexander Holm, CC BY 3\.0/, 'and the credit is on the screen');
const orgs = new URL('../../../config/orgs/', import.meta.url);
for (const f of readdirSync(orgs)) {
  const org = JSON.parse(readFileSync(new URL(f, orgs), 'utf8')) as { assets: string[]; buildOnlyAssets?: string[]; features?: { recordedPiano?: boolean } };
  assert.equal([...org.assets, ...(org.buildOnlyAssets ?? [])].includes('piano'), f === 'aiso.json', `${f}: only AISO ships the piano files`);
  assert.equal(!!org.features?.recordedPiano, f === 'aiso.json', `${f}: and only AISO asks for them`);
}
const globs = /globPatterns: \[(.*)\]/.exec(readFileSync(new URL('../../../vite.config.ts', import.meta.url), 'utf8'))![1];
assert.ok(!globs.includes('mp3'), 'never in the precache: every player would download it');

// A note made ready: one channel, the silence before it gone, its end faded, ten seconds at most.
const rate = 1000, left = new Float32Array(12000), right = new Float32Array(12000);
left.fill(0.1, 50); right.fill(0.3, 50);
const made = ready([left, right], rate, 0);
assert.equal(made.length, 10000);
assert.ok(Math.abs(made[100] - 0.2) < 1e-6, 'the two channels averaged');
assert.ok(made[2] > 0.19, 'no more than 2 ms of silence is left');
assert.equal(made.at(-1), 0, 'faded to nothing');
assert.ok(made[9800] > 0 && made[9800] < 0.1, 'over the last half second');
assert.ok(Math.abs(ready([left, right], rate, 20)[100] - 2) < 1e-6, 'turned up by the decibels given');

// Loading: kept on the device, made from the device with no signal, and a failure leaves the sound made here.
const store = new Map<string, Response>();
let online = true, fetched = 0, bad = '', portal = false;
Object.assign(globalThis, {
  caches: { open: async () => ({ match: async (u: string) => store.get(u)?.clone(), put: async (u: string, r: Response) => { store.set(u, r); }, delete: async (u: string) => store.delete(u) }) },
  fetch: async (u: string) => { if (!online) throw new Error('offline'); fetched++; const no = u.endsWith(bad || '\0'); return new Response(no && portal ? '<html>' : no ? 'not a sound' : 'sound', { headers: { 'content-type': no && portal ? 'text/html' : 'audio/mpeg' } }); },
  OfflineAudioContext: class {
    async decodeAudioData(b: ArrayBuffer) {
      if (new TextDecoder().decode(b) !== 'sound') throw new Error('not a sound');
      return { numberOfChannels: 1, sampleRate: rate, getChannelData: () => left };
    }
    createBuffer(_: number, n: number) { const d = new Float32Array(n); return { length: n, getChannelData: () => d }; }
  },
});
console.warn = () => {};
online = false;
await loadGrand('/');
assert.equal(RECORDED.grand, undefined, 'no signal and nothing kept: the sound made here');
online = true; bad = 'C4.mp3'; portal = true;
await loadGrand('/');
assert.equal(RECORDED.grand, undefined);
assert.ok(!store.has('/piano/C4.mp3'), 'a sign-in page in place of a note is not kept');
assert.equal(store.size, 29, 'and the notes that came are');
store.clear();
const shutEarly = loadGrand('/');
dropGrand();
await shutEarly;
assert.ok(store.size === 29 && !store.has('/piano/C4.mp3'), 'nor when the piano is shut before anything is decoded');
portal = false;
store.set('/piano/C4.mp3', new Response('not a sound', { headers: { 'content-type': 'audio/mpeg' } }));
await loadGrand('/');
assert.equal(RECORDED.grand, undefined);
assert.ok(!store.has('/piano/C4.mp3'), 'one kept that will not decode is thrown out, so the next opening asks again');
bad = ''; fetched = 0;
await loadGrand('/');
assert.equal(fetched, 1, 'only what is missing is fetched');
assert.equal(RECORDED.grand!.length, 30);
assert.equal(RECORDED.grand![0].midi, 21 - 0.24, 'each at the pitch it really has');
assert.equal(store.size, 30);
dropGrand();
assert.equal(RECORDED.grand, undefined);
online = false; fetched = 0;
await loadGrand('/');
assert.equal(RECORDED.grand!.length, 30, 'with no signal, from the device');
assert.equal(fetched, 0);
dropGrand();
store.clear(); online = true;
const late = loadGrand('/');
dropGrand();
await late;
assert.equal(RECORDED.grand, undefined, 'a piano shut while it loads holds no notes');
assert.equal(store.size, 30, 'and still keeps the files for the hall');
const css = src('./readerPiano.css');
assert.ok(!/@keyframes|animation\s*:/.test(css), 'nothing on the piano runs by itself');
const moves = css.split('\n').filter(l => /transition\s*:(?! none)/.test(l));
assert.ok(moves.length && moves.every(l => l.includes('dir-reader-piano-card')), 'the keyboard appears at once: only its two cards move');
assert.match(css, /prefers-reduced-motion: reduce\) \{[^}]*dir-reader-piano-card[^}]*transition: none/, 'and none of it for less motion');
const screen = src('./ReaderPiano.tsx');
assert.match(screen, /document\.hidden\) \{ eng\.sleep\(\)/, 'silent in the background');
assert.match(screen, /size\.disconnect\(\); eng\.close\(\); dropGrand\(\); \}/, 'closing the piano stops every note and lets the recording go');
assert.match(screen, /if \(ORG\.features\.recordedPiano\) void loadGrand\(import\.meta\.env\.BASE_URL\);/, 'fetched when the piano first opens');
assert.match(screen, /const A4_KEY = 'hub\.partReader\.a4';/);
assert.match(src('./ReaderTools.tsx') + src('./practice.ts'), /const A4_KEY = 'hub\.partReader\.a4';/, 'the piano and the tuner share one A');

assert.ok(!/\sdisabled=|:disabled/.test(screen + src('./readerPiano.css')), 'a button that goes dead keeps focus, or Escape shuts the whole part');
assert.ok(screen.indexOf('{card && (') < screen.indexOf('<div ref={board}'), 'the open card comes before the keys for Tab and VoiceOver');

console.log('piano.selfcheck: all pass');
