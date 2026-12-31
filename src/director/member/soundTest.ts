/**
 * The iPad sound test (#reader-takes, sound-test.html): the real recorder, store
 * and player, on a page of its own, in words a person can read back. It is here
 * to be tried once on a real iPad and then deleted with its page. Its takes live
 * under an account of its own that no player can have, and its last button
 * deletes them.
 */
import { clock, closeMic, countAt, openMic, record, soundFor, type Kept } from './recorder';
import { clearTakes, listTakes, takeBlob, type Take } from './takeStore';
import { makePlayer, type Player, type PlayerView, type Tune } from './takePlayer';

const TO = { uid: 'sound-test', piece: 'sound-test' };
const TEN_S = 10_000;
const root = document.getElementById('root')!;
/** Step 5 closes the app: what was said until then is kept for the end. */
const NOTES = 'sound-test';
const lines: string[] = (localStorage.getItem(NOTES) ?? '').split('\n').filter(Boolean);
if (lines.length) lines.push('--- opened again ---');
const report = document.createElement('textarea');
report.readOnly = true;
report.setAttribute('aria-label', 'What happened, in words');
const say = (s: string) => { lines.push(s); localStorage.setItem(NOTES, lines.join('\n')); report.value = lines.join('\n'); report.scrollTop = report.scrollHeight; };

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, text = '', into: HTMLElement = root) => { const e = document.createElement(tag); e.textContent = text; into.append(e); return e; };
const button = (text: string, into: HTMLElement, tap: (b: HTMLButtonElement) => void) => { const b = el('button', text, into); b.type = 'button'; b.onclick = () => tap(b); return b; };
const section = (title: string, words: string) => { const s = el('section'); el('h2', title, s); el('p', words, s); return s; };
/** The ear is the judge: two buttons after each sound. */
const ask = (into: HTMLElement, what: string, yes = 'Sounded right', no = 'Wrong or silent') => {
  const pick = (b: HTMLButtonElement, other: () => HTMLButtonElement, word: string) => { b.setAttribute('aria-pressed', 'true'); other().setAttribute('aria-pressed', 'false'); say(`${what}: ${word}`); };
  const a: HTMLButtonElement = button(yes, into, b => pick(b, () => z, yes));
  const z: HTMLButtonElement = button(no, into, b => pick(b, () => a, no));
};

const home = matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
const nav = navigator as { audioSession?: { type: string; state?: string } };
say(`${new Date().toLocaleString()} | opened from the ${home ? 'Home Screen' : 'BROWSER, not the Home Screen icon'}`);
say(navigator.userAgent);
say(`audio session: ${nav.audioSession ? 'yes' : 'no'} | AAC recording: ${typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported('audio/mp4;codecs=mp4a.40.2') ? 'yes' : 'NO'} | worklet: ${typeof AudioWorkletNode !== 'undefined' ? 'yes' : 'NO'}`);

/** How loud the file is and how long it really is. Decoded whole: ten seconds only, never in the reader. */
async function measure(b: Blob): Promise<string> {
  const ctx = new OfflineAudioContext(1, 1, 48_000);
  try {
    const d = (await ctx.decodeAudioData(await b.arrayBuffer())), x = d.getChannelData(0);
    let peak = 0;
    for (const v of x) peak = Math.max(peak, Math.abs(v));
    return `${d.duration.toFixed(1)} s of sound, ${peak < 0.002 ? 'SILENT' : `loudest ${(20 * Math.log10(peak)).toFixed(0)} dB`}, ${Math.round(b.size / 1024)} KB`;
  } catch (e) { return `could NOT be read (${(e as Error).name})`; }
}

let take: Take | null = null;
let player: Player | null = null;
let view: PlayerView | null = null;
const playable: HTMLButtonElement[] = [];
async function load(k: Take | null) {
  player?.close();
  player = null;
  take = k;
  if (!k) return;
  player = makePlayer(await takeBlob(k), k.offsetMs / 1000, k.ms / 1000, v => { view = v; });
  for (const b of playable) b.disabled = false;
}

let mic: MediaStream | null = null;
const now = section('1. Record', 'Tap "Open the microphone" and allow it. Then tap "Record 10 seconds": it counts 3, 2, 1, then play or sing for ten seconds. Start exactly when the numbers end.');
const face = el('div', '', now);
face.id = 'clock';
const words = el('p', '', now);
/** `open` and `go` are two taps on purpose: the recorder must start inside the second one. */
function recorderButtons(into: HTMLElement, name: string, stopAfter: number | null, then: (k: Kept) => void) {
  const open = button('Open the microphone', into, async () => {
    open.disabled = true;
    if (mic) closeMic(mic);
    mic = null;
    const m = await openMic();
    open.disabled = false;
    if (typeof m === 'string') { say(`${name}: microphone ${m}`); words.textContent = 'The microphone did not open. Allow it for this app in Settings, then tap again.'; return; }
    mic = m;
    const s = m.getAudioTracks()[0]?.getSettings();
    say(`${name}: microphone open, ${s?.sampleRate ?? '?'} Hz, clean-up filters ${s?.echoCancellation || s?.noiseSuppression || s?.autoGainControl ? 'ON' : 'off'}, muted ${m.getAudioTracks()[0]?.muted ? 'YES' : 'no'}`);
    go.disabled = false;
  });
  const go = button(stopAfter ? 'Record 10 seconds' : 'Record', into, () => {
    if (!mic) return;
    player?.pause();
    let r;
    try { r = record(mic, TO, { onSilent: () => say(`${name}: THE MICROPHONE IS SENDING NO SOUND`) }); } catch (e) { say(`${name}: would not start (${(e as Error).message})`); return; }
    mic = null;
    go.disabled = open.disabled = true;
    const rec = r;
    const id = setInterval(() => {
      const t = rec.elapsed(), n = countAt(Math.max(0, t));
      face.textContent = n ? String(n) : clock(t - 3000);
      if (stopAfter && t > 3000 + stopAfter) rec.stop();
    }, 60);
    void r.done.then(async k => {
      clearInterval(id);
      open.disabled = false;
      face.textContent = '';
      say(`${name}: ended (${k.why}), ${k.take ? `kept ${(k.take.ms / 1000).toFixed(1)} s, music starts at ${(k.take.offsetMs / 1000).toFixed(2)} s, ${k.take.type}` : 'NOTHING KEPT'}`);
      if (k.silent !== false) say(`${name}: ${k.silent ? 'NO SOUND AT THE START' : 'COULD NOT LOOK FOR SOUND'}`);
      if (k.take) say(`${name}: ${await measure(await takeBlob(k.take))}`);
      words.textContent = k.take ? 'It is on this iPad. Go on to the next step.' : 'Nothing was kept. Tap "Open the microphone" and try once more.';
      then(k);
    });
  });
  go.disabled = true;
}
recorderButtons(now, 'Take 1', TEN_S, k => { void load(k.take); });

const hear = section('2. Listen', 'Tap each one, listen for a few seconds, then say how it sounded. The first must begin with your first note, not before it and not after.');
const TUNES: [string, Tune][] = [
  ['Normal speed', { rate: 1, semis: 0, cents: 0 }], ['Half speed', { rate: 0.5, semis: 0, cents: 0 }], ['Quarter speed', { rate: 0.25, semis: 0, cents: 0 }], ['Double speed', { rate: 2, semis: 0, cents: 0 }],
  ['3 half steps higher', { rate: 1, semis: 3, cents: 0 }], ['3 half steps lower', { rate: 1, semis: -3, cents: 0 }], ['Half speed, 3 higher', { rate: 0.5, semis: 3, cents: 0 }], ['Quarter speed, 3 lower', { rate: 0.25, semis: -3, cents: 0 }], ['Double speed, 3 higher', { rate: 2, semis: 3, cents: 0 }],
];
function playButtons(into: HTMLElement, tunes: [string, Tune][]) {
  for (const [name, tune] of tunes) {
    const row = el('div', '', into);
    row.className = 'row';
    const b = button(`Play: ${name}`, row, () => {
      const p = player;
      if (!p || !take) return;
      const from = take.offsetMs / 1000;
      p.pause();
      p.seek(from);
      p.tune(tune);
      p.play();
      const t0 = performance.now();
      setTimeout(() => {
        if (p !== player || !view) return;
        const went = view.at - from, s = (performance.now() - t0) / 1000;
        say(`${name}: ${view.trouble ? `TROUBLE (${view.trouble})` : view.playing ? `moving at ${(went / s).toFixed(2)}x` : went > 0.5 ? 'finished' : 'DID NOT PLAY'}`);
      }, 4000);
    });
    b.disabled = true;
    playable.push(b);
    ask(row, name);
  }
}
playButtons(hear, TUNES);
button('Stop the sound', hear, () => player?.pause());

const again = section('3. Record again', 'The same as step 1. An iPad has a fault where a second recording, made after listening, comes out empty.');
recorderButtons(again, 'Take 2', TEN_S, k => { void load(k.take); });
playButtons(again, [['Take 2', { rate: 1, semis: 0, cents: 0 }]]);

const leave = section('4. Leave while recording', 'Open the microphone, tap Record, play a few seconds after the count, then go to the Home Screen. Come back from the icon. If you can, do it once more and have someone call you instead of leaving.');
recorderButtons(leave, 'Leaving', null, k => { void load(k.take); });
playButtons(leave, [['What was kept', { rate: 1, semis: 0, cents: 0 }]]);

const shut = section('5. Close it while recording', 'Open the microphone, tap Record, play about ten seconds, then swipe this app away completely. Open it again from its icon and come back to this step: it says what is still here.');
recorderButtons(shut, 'Closing', null, k => { void load(k.take); });
const kept = el('p', '', shut);
playButtons(shut, [['The newest one kept', { rate: 1, semis: 0, cents: 0 }]]);
const showKept = async () => {
  const all = await listTakes(TO.uid).catch((e: Error) => { say(`the takes could NOT be read (${e.name})`); return []; });
  kept.textContent = all.length ? `Kept on this iPad: ${all.map(t => `${new Date(t.at).toLocaleTimeString()}, ${clock(t.ms - t.offsetMs)}`).join(' | ')}` : 'Nothing was here when this page opened.';
  say(`kept from before: ${all.length ? all.map(t => `${new Date(t.at).toLocaleTimeString()} ${(t.ms / 1000).toFixed(1)} s`).join(', ') : 'none'}`);
  if (all[0]) { say(`newest: ${await measure(await takeBlob(all[0]))}`); await load(all[0]); }
};

/* YouTube, for the reader's video box: does our own button start it, and does its sound go on when the box moves?
   Driven by messages to its frame, so no script of theirs runs here. The video is YouTube's own sample for developers. */
const tube = section('6. YouTube', 'Tap "Show the video", then "Our Play button". When you hear it, tap "Move the box": the sound should go on without a gap.');
const box = el('div', '', tube);
box.id = 'tube';
const YT = 'https://www.youtube.com';
let frame: HTMLIFrameElement | null = null, state = 'nothing yet';
const tell = (func: string) => frame?.contentWindow?.postMessage(JSON.stringify({ event: 'command', func, args: [] }), YT);
addEventListener('message', e => {
  if (e.origin !== YT || e.source !== frame?.contentWindow) return;
  try {
    const d = JSON.parse(String(e.data)) as { event?: string; info?: { playerState?: number } | number };
    const s = d.event === 'onStateChange' ? d.info : typeof d.info === 'object' ? d.info?.playerState : undefined;
    if (typeof s === 'number') state = ({ [-1]: 'not started', 0: 'ended', 1: 'PLAYING', 2: 'paused', 3: 'loading', 5: 'ready' } as Record<number, string>)[s] ?? String(s);
    if (d.event === 'onError') { state = `error ${JSON.stringify(d.info)}`; say(`YouTube: ${state}`); }
  } catch { /* not ours */ }
});
button('Show the video', tube, () => {
  if (frame) return;
  frame = el('iframe', '', box);
  frame.title = 'YouTube video';
  frame.allow = 'autoplay; encrypted-media; picture-in-picture';
  frame.referrerPolicy = 'strict-origin-when-cross-origin';
  frame.src = `${YT}/embed/M7lc1UVf-VE?enablejsapi=1&playsinline=1&rel=0&origin=${encodeURIComponent(location.origin)}`;
  frame.onload = () => { frame?.contentWindow?.postMessage(JSON.stringify({ event: 'listening', id: 1 }), YT); say('YouTube: the frame loaded'); };
});
button('Our Play button', tube, () => { soundFor('playback'); tell('playVideo'); setTimeout(() => say(`YouTube 3 s after our Play button: ${state}`), 3000); });
ask(tube, 'YouTube from our button', 'It played', 'It did not');
button('Move the box', tube, () => { box.classList.toggle('moved'); setTimeout(() => say(`YouTube 1 s after the move: ${state}`), 1000); });
ask(tube, 'YouTube after the move', 'Sound went on', 'It stopped');
button('Our Pause button', tube, () => { tell('pauseVideo'); });

const last = section('7. Send it', 'Tap "Send what happened" and send it to yourself. Then delete the test recordings and take the icon off the Home Screen.');
button('Send what happened', last, () => { const text = report.value; if (navigator.share) void navigator.share({ text }).catch(() => {}); else void navigator.clipboard?.writeText(text); });
button('Delete the test recordings', last, () => { void clearTakes(TO.uid).then(async () => { player?.close(); player = null; for (const b of playable) b.disabled = true; kept.textContent = 'Nothing is kept.'; say(`deleted; left: ${(await listTakes(TO.uid)).length}`); localStorage.removeItem(NOTES); }); });
last.append(report);
void showKept();
void navigator.storage?.persisted?.().then(p => say(`the iPad promised not to clear it: ${p ? 'yes' : 'not yet'}`)).catch(() => {});
