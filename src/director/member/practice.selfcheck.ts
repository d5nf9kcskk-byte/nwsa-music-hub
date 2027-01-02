/**
 * The reader's practice tools (#reader-longtail): tap tempo, the tuner's
 * ear and its note names, and the limits. Run:
 *   node --experimental-strip-types src/director/member/practice.selfcheck.ts
 */
import { readFileSync } from 'node:fs';
import { A4_MAX, A4_MIN, BPM_MAX, BPM_MIN, PACE_MAX, PACE_MIN, clampA4, clampAccuracy, clampBeats, clampBpm, clampCountBars, clampPace, clampRef, clampSub, clampTranspose, clampVol, detectPitch, firstCount, flashMs, noteHz, noteOf, seeOf, soundOf, tapTempo, toneOf, typedNumber, writtenHz, retime, sayPlaying, takeClick } from './practice.ts';

let failures = 0;
const check = (c: unknown, m: string) => { if (!c) { failures++; console.error(`  ✗ ${m}`); } };

// ── Limits ──
check(BPM_MIN === 5 && BPM_MAX === 360 && clampBpm(1) === 5 && clampBpm(999) === 360 && clampBpm(119.6) === 120 && clampBpm('x') === 60 && clampBpm(NaN) === 60, 'a tempo is held to 5 to 360, and junk is 60');
check(clampBeats(0) === 1 && clampBeats(40) === 16 && clampBeats(undefined) === 4, 'beats in a bar are 1 to 16');
check(clampPace(1) === PACE_MIN && clampPace(1e6) === PACE_MAX && clampPace(null) === 60, 'a page is 5 to 600 seconds');
check(A4_MIN === 300 && A4_MAX === 600 && clampA4(200) === 300 && clampA4(700) === 600 && clampA4({}) === 440, 'the A is 300 to 600, 440 to start');

// ── Tap tempo ──
check(tapTempo([]) === null && tapTempo([1000]) === null, 'one tap is no tempo');
check(tapTempo([0, 500, 1000, 1500]) === 120, 'taps half a second apart are 120');
check(tapTempo([0, 500, 1000, 9000, 10000]) === 60, 'a long gap starts the count again');
check(tapTempo([0, 400, 800, 1200, 2200, 3200, 4200, 5200, 6200, 7200, 8200]) === 60, 'only the last six gaps count');
check(tapTempo([0, 150]) === BPM_MAX && tapTempo([0, 14000]) === BPM_MIN, 'and the answer stays inside the limits');
// Slow ones (#tap-slow): down to the slowest the metronome goes, 5 (12 seconds a tap).
check(tapTempo([0, 2400]) === 25 && tapTempo([0, 6000, 12000]) === 10 && tapTempo([0, 12000]) === BPM_MIN, 'tempos under 30 can be tapped, down to 5');
check(tapTempo([0, 15001]) === null, 'more than 15 seconds apart starts over');
// Past 2 seconds, a gap far off the one before is a stop or a new tempo, not one to average in.
check(tapTempo([0, 500, 1000, 6000]) === null, 'the first tap after a stop changes nothing');
check(tapTempo([0, 500, 1000, 6000, 6750]) === 80, 'and the stop is not counted in the new tempo');
check(tapTempo([0, 2200, 3400]) === 50 && tapTempo([0, 3000, 5000]) === 30, 'nor is a short one, under twice the new beat');
check(tapTempo([0, 1500, 3000, 5500, 6833]) === 45, 'nor one between two slow tempos');
check(tapTempo([0, 12000, 24000, 25000]) === 60, 'a much faster tap counts at once');
check(tapTempo([0, 8000, 8500, 9000]) === 120, 'a lone tap left behind is dropped');
check(tapTempo([0, 10]) === null && tapTempo([0, 500, 1000, 1030, 1500]) === 120 && tapTempo([0, 12000, 12050, 24000]) === BPM_MIN, 'a finger touching twice is one tap');
check(tapTempo([0, 170, 340, 435, 675, 770, 1010, 1180])! >= 350, 'rough taps under 100 ms apart still count at the fastest');
check(tapTempo([0, 300, 450, 750]) === 240 && tapTempo([0, 500, 1000, 1900, 2800]) === 86, 'rough gaps of 2 seconds or less are averaged');

// ── The tuner's ear ──
const RATE = 48000, N = 4096;
const wave = (hz: number, parts: number[] = [1], level = 0.3) => Float32Array.from({ length: N }, (_, i) => level * parts.reduce((s, a, k) => s + a * Math.sin((2 * Math.PI * hz * (k + 1) * i) / RATE), 0));
const centsOff = (got: number | null, want: number) => (got === null ? Infinity : Math.abs(1200 * Math.log2(got / want)));
for (const hz of [41.2, 110, 196, 440, 442, 1318.5, 3520]) check(centsOff(detectPitch(wave(hz), RATE), hz) < 5, `a plain tone at ${hz} Hz is heard within five cents`);
// A string's sound: strong overtones, and the note is still the bottom one, not an octave off either way.
check(centsOff(detectPitch(wave(110, [1, 0.9, 0.7, 0.5, 0.3]), RATE), 110) < 5, 'a note with strong overtones is its fundamental');
check(centsOff(detectPitch(wave(220, [0.3, 1, 0.2]), RATE), 220) < 5, 'and so is one whose second overtone is the loudest');
check(detectPitch(new Float32Array(N), RATE) === null && detectPitch(wave(440, [1], 0.001), RATE) === null, 'silence, and a sound too soft, name no note');
// An iPad's microphone with its gain control off (the tuner turns it off) hands over very small numbers: about -50 dB is a note played across a room.
for (const hz of [98, 440, 1318.5]) check(centsOff(detectPitch(wave(hz, [1, 0.5], 0.004), RATE), hz) < 5, `a quiet microphone still hears ${hz} Hz`);
{
  let seed = 11, was = 0;
  const hiss = Float32Array.from({ length: N }, () => { seed = (seed * 1103515245 + 12345) % 2147483648; return (was = 0.9 * was + 0.1 * (seed / 2147483648 - 0.5) * 0.05); });
  check(detectPitch(hiss, RATE) === null, 'broadband hiss above the gate is still no note');
}
{
  let seed = 7;
  const noise = Float32Array.from({ length: N }, () => { seed = (seed * 1103515245 + 12345) % 2147483648; return (seed / 2147483648 - 0.5) * 0.6; });
  check(detectPitch(noise, RATE) === null, 'noise names no note');
  check(detectPitch(new Float32Array(4), RATE) === null, 'a buffer too short to hold a note names none');
}
{
  // The quick sums (#reader-still) against every pair added up, which is what they stand for: the same pitch, and far sooner.
  const plain = (buf: Float32Array): number | null => {
    const max = buf.length >> 1, c = new Float32Array(max);
    for (let lag = 0; lag < max; lag++) { let s = 0, m = 0; for (let i = 0; i < max; i++) { const x = buf[i], y = buf[i + lag]; s += x * y; m += x * x + y * y; } c[lag] = m ? (2 * s) / m : 0; }
    let d = 0; while (d < max - 1 && c[d] > c[d + 1]) d++;
    const best = Math.max(...c.subarray(d));
    if (best < c[0] * 0.5) return null;
    for (let i = Math.max(d, 1); i < max - 1; i++) if (c[i] >= best * 0.9 && c[i] >= c[i - 1] && c[i] >= c[i + 1]) { const a = c[i - 1], b = c[i], e = c[i + 1], bend = a - 2 * b + e; return RATE / (i + (bend ? (0.5 * (a - e)) / bend : 0)); }
    return null;
  };
  // Swelling, a little noisy, two notes at once, a glide: nothing a pure tone would hide.
  const rough = (hz: number, k: number) => Float32Array.from({ length: N }, (_, i) => (0.1 + 0.2 * i / N) * (Math.sin(2 * Math.PI * hz * i / RATE * (1 + 0.004 * k * i / N)) + 0.6 * Math.sin(4 * Math.PI * hz * i / RATE + k) + 0.2 * k * Math.sin(3.1 * hz * i / RATE)) + 0.02 * Math.sin(i * i));
  const sounds = [28, 41, 73.4, 98, 233, 466, 988, 2093, 3900].flatMap(hz => [0, 1, 2].map(k => rough(hz, k)));
  check(sounds.every(b => { const was = plain(b), is = detectPitch(b, RATE); return was === null || was < 25 || was > 4200 ? is === null : centsOff(is, was) < 0.05; }), 'the tuner hears what the plain sum hears, to a twentieth of a cent');
  const best = (f: () => void) => Math.min(...Array.from({ length: 8 }, () => { const t = performance.now(); f(); return performance.now() - t; }));
  check(best(() => sounds.forEach(plain)) > 4 * best(() => sounds.forEach(b => detectPitch(b, RATE))), 'and in under a quarter of the time: it runs eleven times a second on the thread the pen writes on');
}

// ── Note names ──
const said = (hz: number, a4?: number) => { const n = noteOf(hz, a4); return `${n.name}${n.octave} ${n.cents}`; };
check(said(440) === 'A4 0' && said(261.63) === 'C4 0' && said(41.2) === 'E1 0' && said(466.16) === 'B♭4 0', 'pitches are named, with their octave');
check(said(445) === 'A4 20' && said(435) === 'A4 -20', 'sharp is plus, flat is minus');
check(said(442, 442) === 'A4 0' && said(440, 442) === 'A4 -8', 'against the A the player set');

// ── Newzik-style options ──
check(clampSub(3) === 3 && clampSub(5) === 1 && clampSub('x') === 1, 'subdivisions are 1 to 4, junk is none');
check(clampVol(0) === 1 && clampVol(99) === 10 && clampVol(undefined) === 7, 'volume is 1 to 10');
check(clampTranspose(-20) === -12 && clampTranspose(2) === 2 && clampTranspose('x') === 0, 'transposition is 12 either way');
check(clampRef(0) === 36 && clampRef(69) === 69 && clampRef(96) === 95, 'the reference note is C2 to B6');
check(soundOf('woodlow').id === 'woodlow' && soundOf('wood').id === 'wood' && soundOf('nope').id === 'click' && soundOf('cowbell').id === 'cowbell', 'an unknown sound is the click');
check(seeOf('visible') === 'visible' && seeOf('both') === 'both' && seeOf(undefined) === 'audible' && seeOf('x') === 'audible', 'the beat is heard unless the player asked to see it: nobody gets a flash unasked');
check(clampAccuracy(2) === 2 && clampAccuracy(10) === 10 && clampAccuracy(undefined) === 5 && clampAccuracy(7) === 5, 'in tune is within 2, 5 or 10 cents, 5 to start');
check(toneOf('square') === 'square' && toneOf('x') === 'sine', 'the pitch pipe is a sine unless another wave was chosen');

// ── The green frame's time on each beat ──
check(flashMs(5) === 140 && flashMs(108) === 140 && flashMs(214) === 140 && flashMs(247) < 122 && flashMs(360) < 84, '140 ms, or half a beat where that is shorter');
check([5, 60, 120, 247, 360].every(b => flashMs(b) <= 30000 / b), 'so it is never lit more than half the time');

// ── Count-in (#reader-count-in; played in reader-sounds.browser-check.mjs --only counts) ──
check(clampCountBars(undefined) === 1 && clampCountBars(9) === 4 && clampCountBars(0) === 1 && clampCountBars(3) === 3, 'a count-in is 1 to 4 bars');
{
  const tools = readFileSync(new URL('./ReaderTools.tsx', import.meta.url), 'utf8'), sounds = readFileSync(new URL('./ReaderSounds.tsx', import.meta.url), 'utf8');
  check(/lead: k\?\.lead === true/.test(tools), 'and off until the player turns it on');
  check(/along: k\?\.along === true/.test(tools) && /beat\.now\?\.music\(v\.playing && !v\.waits,/.test(sounds), 'the click during playback is off until turned on, and follows what the player says, not the button');
  check(/const wanted = lead && !recording;/.test(tools), 'none during a take: it would be recorded, and lie over Stop');
  check(/const begun = inTap\(\);\n\s*beat\.now\?\.warm\(\);/.test(sounds), 'its clicks are made ready in the tap, before the sound is fetched, or an iPhone keeps them silent');
}

// ── A number typed by hand ──
const typed = (t: string) => { const r = typedNumber(t, A4_MIN, A4_MAX); return `${r.value} ${r.done}`; };
check(typed('4') === 'null false' && typed('44') === 'null false' && typed('441') === '441 true', 'a pitch is taken once it is inside 300 to 600, and not before');
check(typed('') === 'null false' && typed('4a1') === 'null false' && typed('601') === 'null false' && typed('299') === 'null false', 'and junk, or outside the limits, is refused');
check(typedNumber('12', BPM_MIN, BPM_MAX).value === 12 && !typedNumber('12', BPM_MIN, BPM_MAX).done && typedNumber('120', BPM_MIN, BPM_MAX).done && typedNumber('36', BPM_MIN, BPM_MAX).done === false && typedNumber('37', BPM_MIN, BPM_MAX).done, 'a tempo of two digits waits while a third could follow');
{
  const c = firstCount(0); takeClick(c, 120, 1, 0); retime(c, 120);
  check(c.next === 0.5, 'a change that is not of tempo moves no click');
  retime(c, 240);
  check(c.next === 0.25, 'a faster tempo comes in at once, measured from the last click');
  retime(c, 60);
  check(c.next === 0.25, 'and a slower one leaves the click already due');
}
{
  const c = firstCount(0), at: string[] = [];
  takeClick(c, 60, 2, 0);
  for (let i = 0; i < 4; i++) { retime(c, 60); const d = takeClick(c, 60, 4, 0); at.push(`${d.at}:${d.beat}.${d.part}`); }
  check(at.join(' ') === '0.5:0.1 1:1.0 1.25:1.1 1.5:1.2', 'new clicks a beat start on the next beat, and the beat does not shift');
}
check(typed('300') === '300 true' && typed('600') === '600 true' && typedNumber('5', BPM_MIN, BPM_MAX).value === BPM_MIN, 'the limits themselves are taken');
check(Math.abs(noteHz(69) - 440) < 1e-9 && Math.abs(noteHz(60, 440) - 261.6256) < 1e-3 && Math.abs(noteHz(69, 442) - 442) < 1e-9, 'a note number is its pitch');
{ const n = noteOf(writtenHz(466.16, 2)); check(n.name === 'C' && n.octave === 5 && Math.abs(n.cents) <= 1, 'a B♭ clarinet sounding B♭4 reads C5'); }

{
  const late = Float32Array.from({ length: 4096 }, (_, i) => (i < 2048 ? 0 : 0.5 * Math.sin((2 * Math.PI * 440 * i) / 44100)));
  check(detectPitch(late, 44100) === null, 'silence, then a note, names nothing yet');
}

// A tuner that reads only zeros (an iPad's audio made before its microphone opened) makes its audio afresh once, then says so.
{
  const tools = readFileSync(new URL('./ReaderTools.tsx', import.meta.url), 'utf8');
  check(/buf\.every\(x => x === 0\)/.test(tools) && /zeros === DEAF_READINGS && !remade/.test(tools) && /createMediaStreamSource\(m\.stream\)/.test(tools) && /got && before && /.test(tools) && /'The microphone is sending no sound\.'/.test(tools),
    'a microphone that sends only zeros is not left looking as if it listens');
}

// ── #reader-still: a card open over the page leaves the thread the pen writes on alone ──
{
  const src = (f: string) => readFileSync(new URL(f, import.meta.url), 'utf8');
  const tools = src('./ReaderTools.tsx'), piano = src('./ReaderPiano.tsx'), card = src('./RecorderCard.tsx');
  check((tools.match(/onBpm\(/g) ?? []).length === 1 && Number(/const FOOT_MS = (\d+);/.exec(tools)?.[1]) >= 100
    && /window\.setTimeout\(\(\) => onBpm\(bpm\), FOOT_MS\); return \(\) => window\.clearTimeout\(id\); \}, \[bpm, onBpm\]/.test(tools), 'the tempo reaches the reader once the slider rests: telling it at every step draws the whole reader');
  check(/const hush = \(\) => \{[^\n]*audio\.current\?\.close\(\)[^\n]*audio\.current = null; \};/.test(tools) && /\} else if \(along\) rest\(\); else hush\(\);/.test(tools) && /const rest = \(\) => \{ drop\(\); void audio\.current\?\.suspend\(\)/.test(tools)
    && /if \(document\.hidden\) \{ callOff\(\); hush\(\); going\.current = mine\.current = false; setOn\(false\)/.test(tools) && /removeEventListener\('visibilitychange', hide\);[^\n]* hush\(\); \};/.test(tools), 'Stop, the background and closing each close the metronome\'s sound; the next start makes its own, inside the tap. With the click during playback on, Stop only rests it: the music may go on again without a tap');
  check((piano.match(/setLit\((?!\[\]\))/g) ?? []).length === 2 && /const put = [^\n]*show\(\); \};/.test(piano) && /was\.length === now\.length && was\.every\(\(m, i\) => m === now\[i\]\) \? was : now/.test(piano), 'a finger that moves on one key draws no key');
  check(/setSince\(Math\.floor\(\(going\.current\?\.elapsed\(\) \?\? -1\) \/ 1000\) \* 1000\)/.test(card), 'the recorder\'s clock is drawn once a second, not ten times');
}

// ── A click started while the tuner listens leaves it its microphone ──
{
  const s = { type: 'play-and-record' }, tools = readFileSync(new URL('./ReaderTools.tsx', import.meta.url), 'utf8');
  Object.defineProperty(navigator, 'audioSession', { value: s, configurable: true });
  sayPlaying();
  const kept = s.type; s.type = 'auto'; sayPlaying();
  check(kept === 'play-and-record' && s.type === 'playback' && /if \(type\) session\(type\); else sayPlaying\(\);/.test(tools), 'the click says it plays, but never over an open microphone');
  check((tools.match(/session\('playback'\)/g) ?? []).length === 1 && /const letGo = \(\) => \{\n[^\n]*\n {4}if \(holds\.current\) session\('playback'\);/.test(tools), 'and only the tuner, letting go of a microphone it holds, says it outright (the recorder may have it by then): the click then has its normal sound');
}

// ── An outside tap shuts a card; the pipe's tone goes on behind it (#reader-practice) ──
{
  const src = (f: string) => readFileSync(new URL(f, import.meta.url), 'utf8');
  const tools = src('./ReaderTools.tsx'), reader = src('./PartReader.tsx'), strip = src('./PageScrubber.tsx');
  check(/\(toolBox === 'metro' \|\| toolBox === 'tuner'\) && !at\.closest\('\.dir-part-reader-changes-at\[data-tool\], \.dir-part-reader-footright'\)\) \{\s*setToolBox\(null\);/.test(reader)
    && /if \(at\.closest\('\.dir-part-reader-duo, \.dir-part-reader-scrub'\)\) \{ hushed\.current = true; paneHushed\.current = !at\.closest\('\.dir-part-reader-stage'\); e\.stopPropagation\(\); \}/.test(reader)
    && /if \(hidden \|\| !held\) return;/.test(strip),
    'a tap outside the metronome\'s or the tuner\'s card shuts it, and on the page or the strip does nothing else');
  check(/\{!concert && <Tuner shown=\{tool === 'tuner'\} open=\{asked === 'tuner'\}/.test(tools) && !/if \(open\) return \(\) => \{ hush\(\)/.test(tools)
    && /useEffect\(\(\) => \(\) => \{ hush\(\); onTone\(false\); \}, \[\]\);/.test(tools) && /if \(document\.hidden\) \{ letGo\(\); hush\(\); setTone\(false\);/.test(tools),
    'a shut card keeps the tone; the reader closing, concert mode and the background stop it');
  check(/if \(open\) \{ setSettings\(false\); setA4\(keptA4\(\)\); \}/.test(tools) && /if \(recording\) \{ hush\(\); setTone\(false\); \}/.test(tools)
    && /recording=\{recording\} cue=\{cue\}/.test(reader),
    'kept mounted, the card still reads the saved A each time it opens; a take stops the tone');
  check(/aria-label=\{toneOn \? 'Tuner, a pitch is sounding' : 'Tuner'\}/.test(reader) && /aria-label="A pitch is sounding\. Open the tuner"/.test(reader),
    'a tone that sounds is said, not only coloured');
}

// ── Pure: the file imports nothing and runs nothing when loaded ──
check(!/^\s*import\s/m.test(readFileSync(new URL('./practice.ts', import.meta.url), 'utf8')), 'practice.ts imports nothing');

if (failures) { console.error(`\npractice.selfcheck: ${failures} FAILED`); process.exit(1); }
console.log('practice.selfcheck: all checks passed');
