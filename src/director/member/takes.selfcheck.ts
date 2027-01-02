/**
 * A player's own takes (#reader-takes): the sums, and the promises, on a
 * made-up device (a small stand-in for the database, the recorder and the page).
 * The real ones are tried by scripts/reader-takes.browser-check.mjs.
 *
 *   node --experimental-strip-types src/director/member/takes.selfcheck.ts
 */
import { readFileSync } from 'node:fs';
import { LEAD_MS, clock, closeMic, countAt, offsetOf, openMic, pickTakeType, record, sayMicTaken } from './recorder.ts';
import { AS_PLAYED, blockMs, clampCents, clampRate, clampSemis, isPitched, nodeSemitones, placeAt } from './takePlayer.ts';
import { clearTakes, deleteTake, listTakes, putSound, renameTake, takeBlob, takeFileName, takeKey, takeName, takesOwner, type Take } from './takeStore.ts';
import { askTakes, takesQuestion } from './takesAtSignOut.ts';

let failed = 0;
const check = (ok: unknown, what: string) => { if (!ok) { failed++; console.error(`FAILED: ${what}`); } };
const throws = (fn: () => unknown, what: string) => { let t = false; try { fn(); } catch { t = true; } check(t, what); };
const near = (a: number, b: number) => Math.abs(a - b) < 1e-9;
const sleep = (ms: number) => new Promise(r => { setTimeout(r, ms); });

// ── The pitch sum ──
check(near(nodeSemitones({ rate: 1, semis: 3, cents: 50 }), 3.5), 'at normal speed the shift is the player\'s own');
check(near(nodeSemitones({ rate: 0.5, semis: 0, cents: 0 }), 12), 'half speed drops an octave, and the worklet puts it back');
check(near(nodeSemitones({ rate: 2, semis: -3, cents: 0 }), -15), 'double speed raises an octave, and the worklet takes it off');
check(!isPitched(AS_PLAYED) && !isPitched({ rate: 0.5, semis: 0, cents: 0 }), 'speed alone never loads the pitch library');
check(isPitched({ rate: 1, semis: 0, cents: -1 }), 'a cent is a change of pitch');
check(blockMs(1) === 120 && blockMs(2) === 120 && blockMs(0.25) === 480, 'the window grows with the slowdown only');
check(clampRate(0) === 0.25 && clampRate(9) === 2 && clampRate(NaN) === 1 && clampRate(0.1 + 0.2 + 0.25) === 0.55, 'speed is held to 0.25x to 2x, in hundredths');
check(clampSemis(13) === 12 && clampSemis(-99) === -12 && Object.is(clampSemis(-0.2), 0), 'an octave each way');
check(clampCents(101) === 100 && clampCents(NaN) === 0, 'a hundred cents each way');

// ── The loop ──
check(placeAt(5, 3, 10, false) === 5, 'inside, it stays');
check(placeAt(1, 3, 10, false) === 3, 'never before the music: the count-in is not played');
check(placeAt(10, 3, 10, false) === null, 'at the end it stops');
check(placeAt(10, 3, 10, true) === 3 && placeAt(Infinity, 3, 10, true) === 3, 'repeating, the end is the start of the music');
check(placeAt(NaN, 3, 10, false) === null, 'no place is the end, never a silent hang');

// ── The count and the format ──
check(countAt(0) === 3 && countAt(999) === 3 && countAt(1000) === 2 && countAt(2999) === 1 && countAt(3000) === 0 && countAt(9000) === 0, '3, 2, 1, play');
check(offsetOf(1000, 4040) === 3040 - LEAD_MS, 'the music starts where the count really ended, less the lead');
check(offsetOf(1000, 1010) === 0, 'never before the file');
check(clock(65_000) === '01:05' && clock(3_723_000) === '1:02:03' && clock(-5) === '00:00', 'the clock');
const says = (...yes: string[]) => (t: string) => yes.includes(t);
check(pickTakeType(says('audio/mp4;codecs=mp4a.40.2', 'audio/mp4', 'audio/webm;codecs=opus')) === 'audio/mp4;codecs=mp4a.40.2', 'AAC wherever it can be made');
check(pickTakeType(says('audio/mp4', 'audio/webm', 'audio/webm;codecs=opus')) === 'audio/webm;codecs=opus', 'never a bare MP4 before WebM: it may hold Opus, which an iPhone refuses');
check(pickTakeType(undefined) === '' && pickTakeType(() => false) === '', 'no answer: the browser\'s own');

// ── The key and the name ──
throws(() => takeKey({ uid: '', piece: 'p', at: 1 }), 'no account, no take');
throws(() => takeKey({ uid: 'a', piece: '', at: 1 }), 'no piece, no take');
throws(() => takeKey({ uid: 'a', piece: 'p', at: NaN }), 'no time, no take');
const morning = new Date(2026, 11, 30, 10, 33).getTime();
check(takeName({ at: morning }) === 'Take Dec 30, 2026, 10:33 AM', 'called by its date and time');
check(takeName({ at: new Date(2026, 0, 2, 0, 5).getTime() }) === 'Take Jan 2, 2026, 12:05 AM', 'midnight is 12');
check(takeName({ at: morning, name: 'Slow one' }) === 'Slow one', 'or by the player\'s own name');

// ── A made-up database: two stores, array keys in the real order, and a disk that can refuse ──
type K = string | number | K[];
const cmp = (a: K, b: K): number => {
  const rank = (k: K) => (Array.isArray(k) ? 2 : typeof k === 'string' ? 1 : 0);
  if (rank(a) !== rank(b)) return rank(a) - rank(b);
  if (Array.isArray(a) && Array.isArray(b)) { for (let i = 0; i < Math.min(a.length, b.length); i++) { const c = cmp(a[i], b[i]); if (c) return c; } return a.length - b.length; }
  return a < b ? -1 : a > b ? 1 : 0;
};
type Range = { lo: K; hi: K };
const inside = (k: K, r: Range | K) => { const { lo, hi } = Array.isArray(r) || typeof r !== 'object' ? { lo: r as K, hi: r as K } : r as Range; return cmp(k, lo) >= 0 && cmp(k, hi) <= 0; };
let disk: Record<string, [K, unknown][]> = { takes: [], sound: [] };
/** How many writes the disk will refuse next. */
let refuse = 0;
/** Or which of the next ones, in turn. */
let plan: boolean[] = [];
/** Refused for want of room, or for another reason; or no answer at all. */
let reason = 'QuotaExceededError', mute = false;
/** Run the clocks this many times faster. */
const real = { set: setTimeout, every: setInterval, now: performance.now.bind(performance) };
const fast = (x: number) => { const t0 = real.now(); g.setTimeout = (f: () => void, ms = 0, ...a: []) => real.set(f, ms / x, ...a); g.setInterval = (f: () => void, ms = 0) => real.every(f, ms / x); performance.now = () => t0 + (real.now() - t0) * x; };
const normal = () => { g.setTimeout = real.set; g.setInterval = real.every; performance.now = real.now; };
const g = globalThis as Record<string, unknown>;
g.IDBKeyRange = { bound: (lo: K, hi: K): Range => ({ lo, hi }) };
g.indexedDB = {
  open() {
    const r: Record<string, unknown> = {};
    if (mute) return r;
    queueMicrotask(() => {
      r.result = {
        close() {}, createObjectStore() {},
        transaction(_: string[], mode: string) {
          const t: Record<string, unknown> = { error: null };
          const draft = structuredClone(disk);
          const turn = mode === 'readwrite' && !!plan.shift();
          const bad = turn || (mode === 'readwrite' && refuse > 0);
          if (bad && !turn) refuse--;
          const waits: (() => void)[] = [];
          t.objectStore = (n: string) => ({
            put: (v: unknown, k: K) => { draft[n] = [...draft[n].filter(([x]) => cmp(x, k)), [structuredClone(k), structuredClone(v)] as [K, unknown]].sort((a, b) => cmp(a[0], b[0])); },
            delete: (k: Range | K) => { draft[n] = draft[n].filter(([x]) => !inside(x, k)); },
            get: (k: K) => { const q: Record<string, unknown> = {}; waits.push(() => { q.result = structuredClone(draft[n].find(([x]) => !cmp(x, k))?.[1]); (q.onsuccess as (() => void) | undefined)?.(); }); return q; },
            getAll: (k: Range) => { const q: Record<string, unknown> = {}; waits.push(() => { q.result = draft[n].filter(([x]) => inside(x, k)).map(([, v]) => structuredClone(v)); (q.onsuccess as (() => void) | undefined)?.(); }); return q; },
          });
          setTimeout(() => { for (const w of waits) w(); if (bad) { (t.onerror as (() => void) | undefined)?.(); t.error = new DOMException('refused', reason); (t.onabort as () => void)(); } else { if (mode === 'readwrite') disk = draft; (t.oncomplete as () => void)(); } });
          return t;
        },
      };
      (r.onsuccess as () => void)();
    });
    return r;
  },
};
const bytes = (s: string) => new TextEncoder().encode(s).buffer as ArrayBuffer;
const text = async (t: Take) => (await takeBlob(t)).text();
const take = (uid: string, piece: string, at: number, ms = 2000): Take => ({ uid, piece, at, type: 'audio/mp4', offsetMs: 100, ms });

await putSound(take('anna', 'p1', 1), 0, bytes('one'));
await putSound(take('anna', 'p1', 1, 4000), 1, bytes('two'));
for (let i = 2; i < 12; i++) await putSound(take('anna', 'p1', 1, 2000 * (i + 1)), i, bytes(String(i % 10)));
await putSound(take('anna', 'p2', 2), 0, bytes('other piece'));
await putSound(take('ann', 'p1', 3), 0, bytes('not hers'));
await putSound(take('annab', 'p1', 4), 0, bytes('nor hers'));
check((await listTakes('anna')).map(t => t.at).join() === '2,1', 'an account\'s own takes, newest first');
check((await listTakes('anna', 'p1')).map(t => t.at).join() === '1', 'or one piece\'s');
check((await listTakes('ben')).length === 0 && (await listTakes('')).length === 0 && (await listTakes('anna', '')).length === 0, 'another account, or none, sees nothing');
check((await listTakes('ann')).map(t => t.at).join() === '3', 'a name inside another name is another account');
const [first] = await listTakes('anna', 'p1');
check(await text(first) === 'onetwo2345678901', 'the sound in its order, past the tenth piece too');
check(first.ms === 24_000, 'its length is what is kept');
check(await renameTake(first, '  Slow   one ') && (await listTakes('anna', 'p1'))[0].name === 'Slow one', 'renamed');
check(await renameTake(first, ' ') && !('name' in (await listTakes('anna', 'p1'))[0]), 'an empty name puts the date back');
check(!(await putSound(take('anna', 'p1', 98), 3, bytes('late'))) && !disk.sound.some(([k]) => !cmp((k as K[])[2], 98)), 'a take deleted while it is made does not come back as sound with no beginning');
check(!(await renameTake(take('anna', 'p1', 99), 'ghost')) && (await listTakes('anna')).length === 2, 'a deleted take is not made again by naming it');
await deleteTake(first);
check((await listTakes('anna')).map(t => t.at).join() === '2' && await text(first) === '', 'deleted, sound and all');
await clearTakes('');
await clearTakes('anna');
check((await listTakes('anna')).length === 0 && (await listTakes('ann')).length === 1 && (await listTakes('annab')).length === 1, 'signing out deletes one account\'s takes and no other\'s');
await clearTakes('ann'); await clearTakes('annab');
check(!disk.takes.length && !disk.sound.length, 'no sound is left behind without its row');

// ── A made-up recorder and page ──
class Track extends EventTarget { readyState = 'live'; stopped = false; stop() { this.stopped = true; this.readyState = 'ended'; } }
class Rec {
  static isTypeSupported = (t: string) => t.startsWith('audio/mp4');
  static last: Rec;
  state = 'inactive'; mimeType = 'audio/mp4;codecs=mp4a.40.2'; silentGoodbye = false; lastWords = 'end';
  onstart?: () => void; onstop?: () => void; onerror?: () => void; ondataavailable?: (e: { data: Blob }) => void;
  options: { mimeType?: string };
  constructor(_: unknown, options: { mimeType?: string }) { this.options = options; Rec.last = this; }
  start() { this.state = 'recording'; setTimeout(() => this.onstart?.()); }
  give(s: string) { this.ondataavailable?.({ data: new Blob([s], { type: this.mimeType }) }); }
  stop() { this.state = 'inactive'; if (!this.silentGoodbye) setTimeout(() => { this.give(this.lastWords); this.onstop?.(); }); }
}
g.MediaRecorder = Rec;
const page = Object.assign(new EventTarget(), { hidden: false });
g.document = page;
const win = new EventTarget();
g.addEventListener = win.addEventListener.bind(win);
g.removeEventListener = win.removeEventListener.bind(win);
g.dispatchEvent = win.dispatchEvent.bind(win);
const session = Object.assign(new EventTarget(), { type: '', state: 'active' });
Object.defineProperty(navigator, 'audioSession', { value: session, configurable: true });
const begin = (uid = 'anna', countMs = 20) => {
  const track = new Track();
  const stream = { getAudioTracks: () => [track], getTracks: () => [track] } as unknown as MediaStream;
  const r = record(stream, { uid, piece: 'p1' }, { countMs });
  return { r, track, rec: Rec.last };
};
const wipe = () => { disk = { takes: [], sound: [] }; refuse = 0; reason = 'QuotaExceededError'; mute = false; normal(); page.hidden = false; };

{ // Stopped by the player.
  const { r, track, rec } = begin();
  check(rec.state === 'recording', 'the recorder starts inside the call, so inside the tap');
  await sleep(5); rec.give('count,'); await sleep(40); rec.give('a,'); await sleep(20);
  const mid = await listTakes('anna');
  check(mid.length === 1 && await text(mid[0]) === 'count,a,', 'what was played is on the device while recording goes on, so a crash keeps it');
  r.stop(); r.stop();
  const k = await r.done;
  check(k.why === 'you' && k.take && await text(k.take) === 'count,a,end', 'the last sound is kept too');
  check(k.take?.type === 'audio/mp4;codecs=mp4a.40.2' && rec.options.mimeType === 'audio/mp4;codecs=mp4a.40.2', 'its type is written down');
  check(track.stopped, 'the microphone is let go');
  wipe();
}
{ // Stopped in the count.
  const { r, rec } = begin('anna', 60);
  await sleep(5); rec.give('count,'); r.stop();
  const k = await r.done;
  check(!k.take && !disk.takes.length && !disk.sound.length, 'stopped in the count: nothing was played and nothing is kept');
  await sleep(80);
  check(!disk.takes.length, 'nor later');
  wipe();
}
for (const [what, reason, cut] of [
  ['a hidden app', 'hidden', () => { page.hidden = true; page.dispatchEvent(new Event('visibilitychange')); }],
  ['a closed page', 'hidden', () => { win.dispatchEvent(new Event('pagehide')); }],
  ['a call (muted)', 'cut', (t: Track) => { t.dispatchEvent(new Event('mute')); }],
  ['a microphone taken away', 'cut', (t: Track) => { t.dispatchEvent(new Event('ended')); }],
  ['the sound taken by the system', 'cut', () => { session.state = 'interrupted'; session.dispatchEvent(new Event('statechange')); session.state = 'active'; }],
  ['the recorder\'s own fault', 'cut', () => { Rec.last.onerror?.(); }],
  ['the recorder stopping by itself', 'cut', () => { Rec.last.stop(); }],
] as [string, string, (t: Track) => void][]) {
  const { r, track, rec } = begin();
  await sleep(40); rec.give('a,'); const t0 = performance.now(); cut(track);
  const k = await r.done;
  check(k.take && await text(k.take) === 'a,end' && (await listTakes('anna')).length === 1, `${what}: stopped and kept`);
  check(k.why === reason, `${what}: and the player is told why (${k.why})`);
  check(performance.now() - t0 < 1000, `${what}: at once, not when the watchdog looks`);
  wipe();
}
{ // A disk that refuses once, then one that is full.
  const { r, rec } = begin();
  await sleep(40); refuse = 1; rec.give('a,'); await sleep(400); rec.give('b,'); r.stop();
  const k = await r.done;
  check(k.why === 'you' && k.take && await text(k.take) === 'a,b,end', 'a write refused once is tried again, and nothing is missing or doubled');
  wipe();
}
{
  const { r, rec } = begin();
  await sleep(40); rec.give('a,'); await sleep(20); refuse = 99; rec.give('b,'); const t0 = performance.now();
  const k = await r.done;
  check(performance.now() - t0 < 2000 && k.why === 'full' && k.take && await text(k.take) === 'a,' && k.take.ms > 0, 'a full device: it stops, says so, and what fitted is a whole take');
  wipe();
}
{ // Two pieces waiting, each refused once.
  const { r, rec } = begin();
  await sleep(40); plan = [true, false, true, false]; rec.give('a,'); rec.give('b,'); await sleep(700);
  check(rec.state === 'recording', 'one piece\'s refusal is not counted against the next');
  r.stop();
  const k = await r.done;
  check(k.why === 'you' && k.take && await text(k.take) === 'a,b,end', 'and both are kept');
  plan = [];
  wipe();
}
{ // Refused for a moment, for a reason of its own: a lost connection, not a full disk.
  const { r, rec } = begin();
  await sleep(40); rec.give('a,'); await sleep(20); reason = 'UnknownError'; refuse = 3; rec.give('b,'); await sleep(900); rec.give('c,'); await sleep(20);
  check(rec.state === 'recording' && (await listTakes('anna')).length === 1, 'a second of refusal does not end the recording');
  r.stop();
  const k = await r.done;
  check(k.why === 'you' && k.take && await text(k.take) === 'a,b,c,end', 'and everything played meanwhile is caught up');
  wipe();
}
{ // A database that never answers (the iPad incident).
  const { r, rec } = begin();
  await sleep(40); rec.give('a,'); await sleep(20);
  fast(20); mute = true; rec.give('b,'); const t0 = performance.now();
  const beat = real.every(() => { if (rec.state === 'recording') rec.give('.'); }, 100);
  const k = await Promise.race([r.done, new Promise<null>(resolve => { real.set(resolve, 3000, null); })]);
  const took = performance.now() - t0;
  clearInterval(beat); mute = false; normal();
  check(k?.why === 'stuck' && k.take && await text(k.take) === 'a,', `(${k?.why}) ` + 'a database that never answers: it stops and says so, rather than run the clock over nothing');
  check(took < 15_000, `and does not try it again for every piece that waits (${Math.round(took / 1000)} s)`);
  wipe();
}
{ // Put to sleep at the stop, awake ten minutes later.
  const { r, rec } = begin();
  await sleep(40); rec.give('a,'); await sleep(20);
  rec.stop = function () { this.state = 'inactive'; };
  page.hidden = true; page.dispatchEvent(new Event('visibilitychange'));
  performance.now = () => real.now() + 600_000;
  rec.give('end'); rec.onstop?.();
  const k = await r.done;
  check(k.take && await text(k.take) === 'a,end' && k.take.ms < 2000, 'time asleep is not in the take\'s length');
  wipe();
}
{ // Deleted while it is being made.
  const { r, rec } = begin();
  await sleep(40); rec.give('a,'); await sleep(20); await clearTakes('anna'); rec.give('b,');
  const k = await r.done;
  check(k.why === 'gone' && !k.take && !disk.takes.length && !disk.sound.length, 'deleted while it is made: it stays deleted, and it stops');
  wipe();
}
{ // It never says goodbye.
  const { r, rec } = begin();
  await sleep(40); rec.give('a,'); rec.silentGoodbye = true; r.stop();
  const k = await r.done;
  check(k.take && await text(k.take) === 'a,', 'a recorder that never answers does not hang the card or lose the take');
  wipe();
}
{ // It dies in silence.
  const { r, rec } = begin();
  await sleep(40); rec.give('a,'); await sleep(20);
  performance.now = () => real.now() + 60_000;
  const k = await r.done;
  check(k.why === 'dead' && k.take, 'no sound for seconds: it stops and says so rather than run an empty clock');
  wipe();
}
{ // Two accounts on one device.
  const a = begin('anna'); await sleep(40); a.rec.give('hers,'); a.r.stop(); await a.r.done;
  check((await listTakes('ben')).length === 0, 'the next player on this device is not shown it');
  wipe();
}
throws(() => record({ getAudioTracks: () => [], getTracks: () => [] } as unknown as MediaStream, { uid: 'a', piece: 'p' }), 'no microphone: it does not pretend to record');

{ // A take goes only by the player's own Delete.
  const card = readFileSync(new URL('./RecorderCard.tsx', import.meta.url), 'utf8');
  check((card.match(/deleteTake\(/g) ?? []).length === 1 && /const drop = async \(\) => \{\n\s*if \(!take\) return;\n[^\n]*\n\s*try \{ await deleteTake\(take\)/.test(card) && /Delete this take\?[^]*?onClick=\{\(\) => \{ if \(Date\.now\(\) - dropping >= 500\) void drop\(\); \}\}>Delete</.test(card), 'the card deletes a take only when the player says so: not on Redo, not on Save');
  const rows = readFileSync(new URL('./ReaderSounds.tsx', import.meta.url), 'utf8');
  check((rows.match(/deleteTake\(/g) ?? []).length === 1 && /what: 'rename' \| 'delete' \| 'share'[^]*?\} else if \(what === 'delete'\) \{\n\s*if \(r\.take\) await deleteTake\(r\.take\)/.test(rows) && (rows.match(/act\(r, [^)]*'delete'/g) ?? []).length === 1 && /onSubmit=\{e => \{ e\.preventDefault\(\); void act\(r, 'delete'\)/.test(rows), 'nor does the list');
}

{ // Whose they are: a new password makes a new account, with a new id, for the same address.
  check(takesOwner({ email: ' Anna@X.org ' }) === 'anna@x.org' && takesOwner(null) === '' && takesOwner({}) === '', 'takes go by the address signed in with');
  const by = (f: string) => readFileSync(new URL(f, import.meta.url), 'utf8');
  check(/takesOf = \(\) => \(auth \? takesOwner\(auth\.currentUser\)/.test(by('./audioStore.ts')) && by('./ReaderSounds.tsx').includes('listTakes(takesOf())') && by('./ReaderTools.tsx').includes('uid={takesOf()}') && by('../components/AuthGate.tsx').includes('askTakes(auth.currentUser,'), 'the recorder, the list and sign-out all ask for the same person');
}

// ── Signing out ──
check(takeFileName({ at: 1, name: '../a/b: "c"?', type: 'audio/mp4;codecs=mp4a.40.2' }) === '-a-b- -c-.m4a' && takeFileName({ at: 1, name: 'x', type: 'audio/webm;codecs=opus' }) === 'x.webm', 'a shared file\'s name holds nothing a file\'s name may not');
{
  for (const who of ['anna', 'anna', 'ben']) { const t = begin(who); await sleep(40); t.rec.give('a,'); t.r.stop(); await t.r.done; }
  const asked: string[] = [], ask = (yes: boolean) => async (w: string) => { asked.push(w); return yes; };
  const count = async (uid: string) => (await listTakes(uid)).length;
  check(await askTakes({ email: 'anna' }, ask(false)) === null && await count('anna') === 2 && asked[0] === takesQuestion(2), 'sign-out says how many go; Cancel keeps them and the session');
  const forget = await askTakes({ email: 'anna' }, ask(true));
  check(await count('anna') === 2, 'a yes alone deletes nothing: a sign-out that is then refused has lost nothing');
  await sleep(5);
  const late = begin('anna'); await sleep(40); late.rec.give('b,'); late.r.stop(); await late.r.done;
  check(await forget!() && await count('anna') === 1 && await count('ben') === 1, 'signed out: those the question counted go, not one made since, nor another account\'s');
  const before = asked.length;
  check(await (await askTakes({ email: 'nobody' }, ask(false)))!() && asked.length === before, 'with none, no question');
  wipe();
}
{ // The one place that signs out, and the one that hears a session end by itself.
  const gate = readFileSync(new URL('../components/AuthGate.tsx', import.meta.url), 'utf8');
  check((gate.match(/askTakes\(/g) ?? []).length === 1 && (gate.match(/takesAtSignOut|clearTakes/g) ?? []).length === 1, 'only the Sign out button reaches the takes: never a session that was lost');
  check(/if \(__ORG_PERSONNEL__ && signedOut && forgetTakes && !\(await forget\(\)\)\)/.test(gate) && (gate.match(/forgetTakes!?\(\)/g) ?? []).length === 1 && /unwatch = onAuthStateChanged\(auth, u => \{ if \(!u\) void forget\(\); \}\)/.test(gate), 'they are deleted only when the sign-out went through');
  const out = gate.slice(gate.indexOf('async function handleSignOut()')), at = (s: string) => out.indexOf(s);
  check(at('askTakes(') > 0 && at('askTakes(') < at('waitForPendingWrites(db)') && at('unwatch = ') < at('await signOutSteps(') && at('signedOut = !problems') < at('await forget()') && at('await forget()') < at('window.location.reload()'), 'asked before anything is given up; deleted the moment the session ends, whatever the cache steps do, and before the page reloads');
}
{ // The words Grant approved, on the page a player reads (2026-12-30). A change to them goes to him first.
  // The reader's own lines: Record in the bar and in the list, the recorder's card, and where a saved take is then seen.
  const by = (f: string) => readFileSync(new URL(f, import.meta.url), 'utf8');
  const reader = by('./PartReader.tsx'), sounds = by('./ReaderSounds.tsx');
  check(reader.includes("takes={WRITES && heard && !__ORG_STANDALONE__ ? { piece: heard.piece, onSaved: of => { if (of !== heard.piece) setInkNote(SAVED_THERE); else if (draw) setInkNote('Saved. It is in your recordings of this piece.'); else openSounds('list'); }, onRunning: on => { setRecording(on); if (!on) setInkNote(n => (n === STOP_FIRST ? '' : n)); }, listed: !!soundCard } : undefined}")
    && reader.includes("if (c && recording) { openTool('takes'); return; }") && reader.includes('if (recording) { setInkNote(STOP_FIRST); return; }\n    // A finished take') && reader.includes("[recording, draw, concert, cropping || !!placing || !!arranging, toolBox === 'takes']") && reader.includes("if ((t === 'tuner' || t === 'metro') && recording) { setInkNote(STOP_FIRST); return; }") && reader.includes("if (e.key === 'Escape' && recording && !concert")
    && /onRecord=\{from => \{ aimAt\([^;]*\); openTool\('takes'\); \}\}/.test(reader)
    && sounds.includes("tail={recordBtn()}") && sounds.includes("recordBtn('dir-reader-pill')") && sounds.includes('onRecord && canAdd && piece &&')
    && /signing out deletes it, after a warning/.test(by('./helpWords.ts')),
    'the reader opens the recorder from the bar and the list, a saved take opens the list, and Help says what becomes of it');
  const page = readFileSync(new URL('../../public/PlayerPrivacy.tsx', import.meta.url), 'utf8');
  check(page.includes('<li>Recordings you make in the reader are kept only on this device. Nobody else can play one unless you share it. Signing out deletes them, after a warning. Please record only your own playing.</li>'), 'the privacy page says what a take is, word for word');
}
{ // One microphone, two tools: whoever takes it, the other lets go first.
  const tools = readFileSync(new URL('./ReaderTools.tsx', import.meta.url), 'utf8');
  check(/sayMicTaken\(\)[\s\S]{0,900}getUserMedia/.test(tools) && /onMicTaken\(/.test(tools), 'the tuner says it is taking the microphone, and lets go when the recorder does');
  check(/__ORG_STANDALONE__ \? null : lazy\(\(\) => import\('\.\/RecorderCard'\)\)/.test(tools), 'the standalone reader has no recorder');
}

{ // The microphone asked for twice, and the first answer late: it may not turn the sound setting back under the second.
  const nav = navigator as unknown as { mediaDevices?: unknown; audioSession: { type: string } }, was = nav.mediaDevices, answers: ((s: MediaStream) => void)[] = [];
  Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia: () => new Promise(r => { answers.push(r); }) }, configurable: true });
  const stream = () => { const t = { live: true, stop() { this.live = false; } }; return { t, getTracks: () => [t] } as unknown as MediaStream & { t: { live: boolean } }; };
  const one = openMic(), two = openMic(), a = stream(), b = stream();
  answers[0](a);
  check(await one === 'taken' && !a.t.live && nav.audioSession.type === 'play-and-record', 'an older request\'s microphone is let go, and the setting stays the recorder\'s');
  answers[1](b);
  check(await two === b && b.t.live, 'and the newest one has it');
  const three = openMic(), c = stream(); answers[2](c); await three; closeMic(b);
  check(nav.audioSession.type === 'play-and-record', 'a late goodbye to an older one changes nothing either');
  closeMic(c);
  check(nav.audioSession.type === 'playback', 'the newest one\'s does');
  const four = openMic(), d = stream(); sayMicTaken(); nav.audioSession.type = 'the tuner\'s'; answers[3](d);
  check(await four === 'taken' && !d.t.live && nav.audioSession.type === 'the tuner\'s', 'the tuner takes it while the recorder waits: the recorder lets go and leaves the setting alone');
  Object.defineProperty(navigator, 'mediaDevices', { value: was, configurable: true });
}

// ── Never to the Hub, and never lost with the parts ──
const src = (f: string) => readFileSync(new URL(f, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
for (const f of ['takeStore.ts', 'recorder.ts', 'takePlayer.ts', 'useTakePlayer.ts', 'RecorderCard.tsx', 'PitchCard.tsx', 'PlayerBar.tsx', 'takesAtSignOut.ts']) {
  check(!/firebase|firestore|fetch\(|XMLHttp|sendBeacon|WebSocket|memberLibrary|audioStore|https?:/i.test(src(`./${f}`)), `${f} has no way to send a take anywhere`);
}
check(!src('./partStore.ts').includes('hub-member-takes'), 'the parts\' clear-out never touches the takes');
const go = src('./RecorderCard.tsx').match(/const go = \(\) => \{[\s\S]*?record\(/)?.[0] ?? '';
check(go && !/await|then\(|setTimeout/.test(go), 'nothing is awaited between the Record tap and the recorder (WebKit 325916)');

if (failed) { console.error(`${failed} failed`); process.exit(1); }
console.log('takes self-check OK');
