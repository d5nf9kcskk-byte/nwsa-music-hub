// The saved sign says "Saved" only when everything is on the Hub (#reader-saved).
//   node --experimental-strip-types src/director/member/saved.selfcheck.ts
// The real saved.ts over a pretend Hub: each tab and each visit is a fresh copy of the module over one device's queue, as the
// real store is, and the clock is turned by hand. The real store itself is tried in scripts/reader-saved.browser-check.mjs.
import { registerHooks } from 'node:module';
import { setMaxListeners } from 'node:events';
import { mock } from 'node:test';

type Data = Record<string, unknown>;
type Batch = { at: string; data: Data; memory: boolean; ok: () => void; no: (e: Error) => void };
type Tab = typeof import('./saved.ts');
const on = { net: true, refuse: false, throws: false, memory: false };
const hub = new Map<string, Data>(), kept = new Map<string, string>();
let reads = 0, slow = 0, hang = false, dead = '';
let queue: Batch[] = [], waits: { last: Batch; go: () => void }[] = [];
const isMap = (v: unknown): v is Data => !!v && typeof v === 'object' && !Array.isArray(v);
const merge = (a: Data, b: Data): Data => { const out = { ...a }; for (const [k, v] of Object.entries(b)) { if (v === null) delete out[k]; else out[k] = isMap(v) && Object.keys(v).length ? merge(isMap(out[k]) ? out[k] as Data : {}, v) : v; } return out; };

const g = globalThis as unknown as Record<string, unknown>;
const define = (k: string, value: unknown) => Object.defineProperty(globalThis, k, { configurable: true, value });
define('localStorage', new Proxy({}, {
  get: (_, k) => k === 'getItem' ? (x: string) => kept.get(x) ?? null : k === 'setItem' ? (x: string, v: string) => void kept.set(x, v) : k === 'removeItem' ? (x: string) => void kept.delete(x) : undefined,
  ownKeys: () => [...kept.keys()], getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true }),
}));
const page = Object.assign(new EventTarget(), { visibilityState: 'visible' });
define('window', new EventTarget());
define('document', page);
define('navigator', { get onLine() { return on.net; } });
g.__ORG_STANDALONE__ = false;
g.__hub = {
  // The device's store holds its own tabs' writes, never those of a tab in memory.
  wait: (db: { memory: boolean }) => { const last = queue.filter(b => !b.memory).pop(); return db.memory || !last ? Promise.resolve() : new Promise<void>(go => waits.push({ last, go })); },
  read: async (at: string) => { reads++; if (at === dead) throw new Error('unavailable'); if (hang) await new Promise(() => {}); if (slow) await new Promise(r => setTimeout(r, slow)); if (!on.net) throw new Error('unavailable'); return { data: () => structuredClone(hub.get(at)) }; },
  get persisting() { return !on.memory; },
};
const fakes: Record<string, string> = {
  'firebase/firestore': 'export const doc = (_, at) => at, waitForPendingWrites = db => globalThis.__hub.wait(db), getDocFromServer = at => globalThis.__hub.read(at);',
};
let visit = 0;
registerHooks({
  resolve: (name, ctx, next) => {
    if (name === '../firebase') return { url: `data:text/javascript,export const db = { memory: ${on.memory} }, persisting = ${!on.memory}; // ${visit}`, shortCircuit: true };
    return name in fakes ? { url: `data:text/javascript,${encodeURIComponent(fakes[name])}`, shortCircuit: true } : next(name, ctx);
  },
});
setMaxListeners(0, window, page);
mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: 1_000_000 });

let failed = 0, checks = 0;
const check = (ok: boolean, what: string) => { checks++; if (!ok) { failed++; console.error(`FAIL: ${what}`); } };
/** Let every answer land. */
const settle = async () => { for (let i = 0; i < 60; i++) await Promise.resolve(); };
const pass = async (ms: number) => { for (let t = 0; t < ms; t += 500) { mock.timers.tick(500); await settle(); } };
/** The Hub answers all that waits, or these of it, if there is a signal. */
const pump = async (these = queue) => {
  if (on.net) for (const b of [...these]) {
    queue = queue.filter(x => x !== b);
    if (on.refuse) b.no(new Error('permission-denied')); else { hub.set(b.at, merge(hub.get(b.at) ?? {}, b.data)); b.ok(); }
    for (const w of waits.filter(x => x.last === b)) w.go();
    waits = waits.filter(x => x.last !== b);
  }
  await settle();
};
/** A tab opened on the device, watched as the reader watches it. */
const open = async (pictures = { left: 0 }) => {
  const memory = on.memory, tab = await import(`./saved.ts?visit=${++visit}`) as Tab, said: (string | null)[] = [];
  let off = tab.watchSaved('me', async () => pictures.left, s => { said.push(s); });
  await settle();
  const write = (data: Data, at = 'markings/me/parts/p/pages/1') => {
    const p = tab.track(at, data, () => {
      if (on.throws) throw new Error('INTERNAL ASSERTION FAILED');
      return new Promise<void>((ok, no) => queue.push({ at, data, memory, ok, no }));
    });
    p.catch(() => {});
    return p;
  };
  return { tab, said, write, now: () => said[said.length - 1], off: () => off(), again: async () => { off = tab.watchSaved('me', async () => pictures.left, s => { said.push(s); }); await settle(); } };
};
/** The app is ended: nothing of it answers any more, and its own note is all that is left. The device keeps its queue. */
const end = async (t: { off: () => void }) => {
  window.dispatchEvent(new Event('pagehide'));
  t.off();
  // What is still on its way is the device's now, and tells no page.
  queue = queue.map(b => ({ ...b, ok: () => {}, no: () => {} }));
  waits = [];
  await settle();
};
/** A new device. The last one's notes are let out first. */
const fresh = async () => { await pass(2_000); Object.assign(on, { net: true, refuse: false, throws: false, memory: false }); hub.clear(); kept.clear(); queue = []; waits = []; };
const mark = (id: string, more: Data = {}) => ({ strokes: { [id]: { tool: 'pen', w: 1, pts: 'AAAA', ...more } } });

{ // Online.
  await fresh();
  const t = await open();
  check(t.now() === 'saved', 'nothing written, nothing waiting: saved');
  void t.write(mark('a'));
  check(t.now() === 'saving', 'the moment something is written it is not saved');
  await pass(2_000);
  check(t.now() === 'saving', 'and not before the Hub has it');
  await pump();
  check(t.now() === 'saved', 'accepted: saved');
  await pass(2_000);
  check(![...kept.keys()].some(k => k.startsWith('hub.unsent.')), 'and no note is left on the device');
  void t.write(mark('b')); void t.write(mark('c'));
  const c = queue.pop()!;
  await pump();
  check(t.now() === 'saving', 'one of two accepted: not saved');
  queue.push(c); await pump();
  check(t.now() === 'saved', 'both: saved');
  void t.write(mark('d')); await pass(10_000);
  check(t.now() === 'late', 'online, and no answer for six seconds: "Not saved yet"');
  await pump(); await pass(3_000);
  check(t.now() === 'saved', 'the answer came: saved');
  t.off();
}
{ // No signal.
  await fresh();
  const t = await open();
  on.net = false; window.dispatchEvent(new Event('offline')); await settle();
  check(t.now() === 'saved', 'no signal, and nothing waits for one: still saved');
  const n = t.said.length;
  void t.write(mark('a')); await pass(20_000);
  check(t.now() === 'waiting' && !t.said.slice(n).includes('saved'), 'written with no signal: waiting, however long');
  on.net = true; window.dispatchEvent(new Event('online')); await settle();
  check(t.now() !== 'saved', 'the signal is back and it is not sent yet: not saved');
  await pump(); await pass(3_000);
  check(t.now() === 'saved', 'sent: saved');
  t.off();
}
{ // Refused, at once and by a store that throws.
  await fresh();
  const t = await open();
  on.refuse = true; void t.write(mark('a')); await pump();
  check(t.now() === 'lost', 'refused: says so');
  on.refuse = false; void t.write(mark('b')); await pump(); await pass(4_000);
  check(t.now() === 'lost', 'the next mark being saved does not hide it');
  void t.write(mark('a')); await pump();
  check(t.now() === 'saved', 'the same thing written again and accepted does');
  on.throws = true; void t.write(mark('c')); await settle();
  check(t.now() === 'lost', 'a store that throws has refused');
  t.tab.forgetLost('me'); await settle();
  check(t.now() === 'saved', 'the person has read it: the rest is saved');
  t.off();
}
{ // One mark written twice: the first answer does not settle the second.
  await fresh();
  const t = await open();
  void t.write(mark('a')); void t.write({ strokes: { a: { w: 3 } } });
  on.refuse = false; const second = queue.pop()!; await pump();
  on.refuse = true; queue.push(second); await pump();
  check(t.now() === 'lost', 'the second change to a mark refused, the first accepted: says so');
  t.off();
}
{ // Written with no signal, the app shut, opened again.
  await fresh();
  let t = await open();
  on.net = false; void t.write(mark('a')); await end(t);
  t = await open(); await pass(4_000);
  check(t.now() === 'waiting', 'opened again with no signal: what the last visit wrote still waits');
  on.net = true; await pump(); await pass(3_000);
  check(t.now() === 'saved' && ![...kept.keys()].some(k => k.startsWith('hub.unsent.')), 'sent in this visit: saved, and its note is gone');
  // The same, sent and refused while nobody is there to be told.
  on.net = false; void t.write(mark('b')); await end(t);
  on.net = true; on.refuse = true; await pump();
  t = await open(); await pass(8_000);
  check(!t.said.includes('saved') && t.now() === 'lost', 'refused while the app was shut: never "saved", and says so');
  await end(t); t = await open(); await pass(4_000);
  check(t.now() === 'lost', 'and again in the next visit, until it is read');
  t.tab.forgetLost('me'); await settle();
  check(t.now() === 'saved', 'read: saved');
  t.off();
}
{ // The note could not be kept (no room on the device): its store is asked all the same. And a note the Hub answers a moment late is not lost.
  await fresh();
  let t = await open();
  on.net = false; void t.write(mark('a')); await end(t); kept.clear();
  t = await open(); await pass(4_000);
  check(t.now() === 'waiting', 'no note, and a mark in the store: waiting');
  on.net = true; await pump(); await pass(3_000);
  check(t.now() === 'saved', 'sent: saved');
  on.refuse = true; void t.write({}, 'markings/me/parts/p'); await pump();
  check(t.now() === 'saved', 'a view switch the Hub refused is not worth a word');
  await end(t);
  kept.set('hub.unsent.old', JSON.stringify({ 'markings/me/parts/p/pages/1': { 'strokes/z/w': '3t05' } }));
  t = await open();
  check(t.now() !== 'lost' && t.now() !== 'saved', 'not on the Hub when first asked: neither saved nor lost');
  window.dispatchEvent(new Event('online')); await settle();
  check(t.now() !== 'lost', 'asked again at once: still not lost');
  await pass(3_000);
  check(t.now() === 'lost', 'nor when asked again: lost');
  await end(t);
}
{ // Two visits with no signal add to one list. The newer list holds the older, so nothing is missing.
  await fresh();
  const prefs = 'markings/me/parts/p';
  let t = await open();
  on.net = false; void t.write({ prefs: { bm: [{ p: 1 }] } }, prefs); await end(t);
  t = await open(); void t.write({ prefs: { bm: [{ p: 1 }, { p: 2 }] } }, prefs); await pass(2_000);
  on.net = true; await pump(); await pass(8_000);
  check(t.now() === 'saved', 'a bookmark added in each of two visits with no signal: saved, not lost');
  // Map keys come back in another order.
  void t.write({ prefs: { bm: [{ p: 3, n: 'x' }] } }, prefs); await end(t);
  hub.set(prefs, { prefs: { bm: [{ n: 'x', p: 3 }] } }); queue = [];
  t = await open(); await pass(4_000);
  check(t.now() === 'saved', 'the Hub gives the keys back in an order of its own');
  // Another person's note on this device is theirs.
  kept.set('hub.unsent.old', JSON.stringify({ 'markings/you/parts/p': { 'prefs/bm': 'zz' } }));
  await end(t); t = await open(); await pass(8_000);
  check(t.now() === 'saved' && kept.has('hub.unsent.old'), 'another person\'s note says nothing about me, and is kept for them');
  void t.write({}, prefs); await pump(); void t.write({ prefs: { crop: {} } }, prefs); await pump();
  check(t.now() === 'saved', 'a view switch, and an empty list, are saved like any other');
  t.off();
}
{ // A thing and what is inside it, in one note: only the later can be on the Hub.
  await fresh();
  const prefs = 'markings/me/parts/p';
  let t = await open();
  on.net = false;
  void t.write(mark('a')); void t.write({ strokes: { a: null } });
  void t.write({ prefs: { crop: null } }, prefs); void t.write({ prefs: { crop: { l: 1 } } }, prefs);
  await end(t); t = await open();
  void t.write({ prefs: { crop: null } }, prefs); await pass(2_000); await end(t);
  on.net = true; await pump();
  t = await open(); await pass(8_000);
  check(t.now() === 'saved' && !t.said.includes('lost'), 'made and taken away again with no signal, in one visit and across two: saved, not lost');
  await end(t);
}
{ // Long with no signal: one question when it is back, not one for every time it was asked. And an answer slower than the next time of asking counts.
  await fresh();
  let t = await open();
  on.net = false; void t.write(mark('a')); await end(t);
  t = await open(); await pass(60_000);
  reads = 0; on.net = true; await pump();
  check(t.now() === 'saved' && reads === 1, `a minute with no signal, then one question to the Hub (${reads})`);
  on.net = false; void t.write(mark('b')); await end(t); on.net = true; await pump();
  slow = 4_000; t = await open(); await pass(10_000); slow = 0;
  check(t.now() === 'saved', 'a Hub that takes four seconds to answer is heard');
  await end(t);
}
{ // Two tabs.
  await fresh();
  const a = await open(), b = await open();
  on.net = false; void a.write(mark('a')); await pass(1_500);
  const key = [...kept.keys()].find(k => k.startsWith('hub.unsent.'))!;
  window.dispatchEvent(Object.assign(new Event('storage'), { key })); await settle();
  check(a.now() === 'waiting' && b.now() === 'waiting', 'written in one tab with no signal: the other waits too');
  on.net = true; await pump(); await pass(4_000);
  check(a.now() === 'saved' && b.now() === 'saved', 'sent: both say saved');
  a.off(); b.off();
}
{ // A tab that lives in memory cannot see the device's queue.
  await fresh();
  const t = await open();
  on.net = false; void t.write(mark('a')); await end(t);
  on.memory = true; on.net = true;
  const left = { left: 1 }, p = await open(left); await pass(12_000);
  check(p.now() === 'late' && !p.said.includes('shut'), 'in memory, with a picture of its own still to go: keep it open, never told to shut it');
  left.left = 0; await pass(4_000); check(p.now() === 'shut', 'the picture is there, and only the device\'s store still holds something: now it is');
  p.off();
  const m = await open(); await pass(12_000);
  check(!m.said.includes('saved') && m.now() === 'shut', 'in memory, with the device\'s store still holding a mark: not saved, not called lost, and told to open the Hub afresh');
  slow = 4_000; const from = m.said.length; await pass(20_000); slow = 0;
  check(m.said.length > from && m.said.slice(from).every(s => s === 'shut'), 'a slow answer does not change the words back and forth');
  await pass(4_000);
  await pump(); await pass(4_000);
  check(m.now() === 'saved', 'once the Hub has it: saved');
  m.off(); on.memory = false;
  // The same list written again from there is taken, and the older one is still to be sent over it.
  const prefs = 'markings/me/parts/p';
  const o = await open(); on.net = false; void o.write({ prefs: { bm: [1] } }, prefs); await end(o);
  const old = queue.splice(0);
  on.memory = true; on.net = true;
  const n = await open(); void n.write({ prefs: { bm: [2] } }, prefs); await pump(); await pass(8_000);
  check(!n.said.includes('saved'), 'a newer list from a tab in memory, the older still in the device\'s store: not saved');
  queue = old; await pump(); await pass(8_000);
  check(!n.said.includes('saved'), 'and when the older is sent over it: still not saved');
  n.off(); on.memory = false;
  const o2 = await open(); await pass(8_000);
  check(o2.now() === 'lost' && !o2.said.includes('saved'), 'the next visit says so');
  await end(o2);
}
{ // Taken out, and a piece of it written again: the first refused, the second taken.
  await fresh();
  const t = await open(), two = (x: unknown) => ({ strokes: { a: x } }) as Data;
  void t.write({ strokes: { a: { w: 1, c: 'red' } } }); await pump();
  void t.write(two(null)); void t.write(two({ w: 2 }));
  on.refuse = true; const [, later] = queue; queue.length = 1; await pump();
  on.refuse = false; queue = [later]; await pump(); await pass(8_000);
  check(t.now() === 'lost', 'the taking out refused, a piece written after it taken: says so');
  void t.write(two({ w: 3 })); await pump(); await pass(4_000);
  check(t.now() === 'lost', 'and a piece written once more does not unsay it');
  await end(t);
}
{ // What another tab took out of this one's note stays out.
  await fresh();
  const prefs = 'markings/me/parts/p', a = await open(), b = await open();
  on.net = false;
  void a.write({ prefs: { bm: [1] } }, prefs); await pass(1_500);
  void b.write({ prefs: { bm: [1, 2] } }, prefs); await pass(1_500);
  void a.write(mark('z')); await pass(1_500);
  await end(a); await end(b); on.net = true; await pump();
  const c = await open(); await pass(8_000);
  check(c.now() === 'saved' && !c.said.includes('lost'), 'one list written in two tabs with no signal, then a mark in the first: saved, not lost');
  await end(c);
}
const PART = 'markings/me/parts/p';
const news = async () => { for (const key of [...kept.keys()]) window.dispatchEvent(Object.assign(new Event('storage'), { key })); await settle(); };
// An answer for an earlier write only is no time to read: the later one may yet come over what is there. Nor for a sign taken down between the two (marking).
for (const down of [false, true]) {
  await fresh();
  const a = await open(); on.net = false;
  void a.write({ prefs: { crop: [1] } }, PART); await pass(1_500); if (down) a.off(); void a.write({ prefs: { bm: [1] } }, PART); if (down) await a.again(); await pass(1_500);
  on.memory = true; const m = await open(); on.memory = false;
  void m.write({ prefs: { bm: [1, 2] } }, PART); await pass(1_500);
  const [crop, old, newer] = queue; on.net = true;
  await pump([newer]); await pump([crop]); await pass(4_000);
  await pump([old]); await news(); await pass(8_000);
  check(a.now() === 'lost' && !a.said.slice(3).includes('saved'), `an older list sent over a newer one, in two halves${down ? ', the sign down between them' : ''}: says so (${a.now()})`);
  await end(m); await end(a);
}
{ // Added and taken away again with no signal: what waits matches the Hub, and it is still to be sent.
  await fresh();
  const a = await open(); void a.write({ prefs: { bm: [1] } }, PART); await pump(); await pass(2_000);
  on.net = false; void a.write({ prefs: { bm: [1, 2] } }, PART); void a.write({ prefs: { bm: [1] } }, PART); await end(a);
  const old = queue.splice(0); on.net = true;
  on.memory = true; const m = await open(); on.memory = false; await pass(4_000);
  void m.write({ prefs: { bm: [1, 3] } }, PART); await pump(); await pass(4_000); await end(m);
  queue = old; await pump();
  const b = await open(); await pass(8_000);
  check(b.now() === 'lost' && !b.said.includes('saved'), `a note that matches the Hub is not for a tab in memory to take away (${b.now()})`);
  await end(b);
}
{ // Taken out here, a piece of it written in another tab: the first refused, the second taken.
  await fresh();
  const a = await open(), b = await open(); void a.write({ strokes: { a: { w: 1, c: 'red' } } }); await pump(); await pass(2_000);
  on.net = false; void a.write({ strokes: { a: null } }); await pass(1_500); void b.write({ strokes: { a: { w: 2 } } }); await pass(1_500); void a.write(mark('z')); await pass(1_500);
  const [out, ...rest] = queue; on.net = true; on.refuse = true; await pump([out]); on.refuse = false; await pump(rest); await pass(8_000);
  check(a.now() === 'lost', `refused, though another tab has written a piece of it since: says so (${a.now()})`);
  await end(a); await end(b);
}
{ // A mark changed twice: the first taken, and the app shut before the second is refused.
  await fresh();
  const a = await open(); on.net = false; void a.write(mark('a')); void a.write(mark('a', { w: 2 })); const [one] = queue; on.net = true; await pump([one]); await pass(1_500);
  await end(a); queue = []; const b = await open(); await pass(8_000);
  check(b.now() === 'lost', `the first answer does not settle the second change (${b.now()})`);
  await end(b);
}
{ // The Hub slow, and with no answer at all.
  await fresh();
  const a = await open(); on.net = false; void a.write(mark('a')); await end(a); on.net = true; await pump();
  on.memory = true; slow = 4_000; const m = await open(); on.memory = false; await pass(12_000);
  check(m.now() === 'saved', `an answer that takes longer than the time between two askings is still heard (${m.now()})`);
  slow = 0; await end(m);
  hang = true; const b = await open(); await pass(10_000); hang = false;
  check(b.now() === 'late', 'no answer at all: not saved'); await pass(35_000);
  check(b.now() === 'saved', 'and asked again after half a minute');
  await end(b);
}
{ // One thing lost, and another in doubt: both are known before it is read, so it is said once.
  await fresh();
  const a = await open(); on.net = false; void a.write(mark('a')); await end(a); queue = []; on.net = true;
  const b = await open(); await pass(8_000);
  kept.set('hub.unsent.zz', JSON.stringify({ [PART]: { 'strokes/q/w': 'abc' } })); await news(); await pass(5_000);
  b.tab.forgetLost('me'); await settle(); const n = b.said.length; await pass(40_000);
  check(b.now() === 'saved' && !b.said.slice(n).includes('lost'), 'read once, and not said again');
  await end(b);
}
{ // Taken out with no signal and put back in the next visit; and one page of two the Hub gives no answer for.
  await fresh();
  let t = await open(); on.net = false;
  void t.write({ strokes: { a: null } }); await end(t);
  t = await open(); void t.write(mark('a')); void t.write(mark('b'), 'markings/me/parts/q/pages/1'); await pass(2_000); await end(t);
  on.net = true; await pump();
  dead = 'markings/me/parts/q/pages/1'; t = await open(); await pass(10_000);
  check(!t.said.includes('saved') && !t.said.includes('lost'), 'one page with no answer from the Hub: not saved, and not called lost');
  dead = ''; await pass(4_000);
  check(t.now() === 'saved' && !t.said.includes('lost'), 'answered, and a mark put back is not lost');
  await end(t);
}
{ // Many pieces left, and a slow Hub: each is asked for once or twice, not once for every time of asking.
  await fresh();
  const t = await open(); on.net = false;
  for (let i = 0; i < 30; i++) void t.write(mark('a'), `markings/me/parts/p${i}/pages/1`);
  await end(t); on.net = true; await pump();
  reads = 0; slow = 7_000; const u = await open(); await pass(20_000); slow = 0;
  check(u.now() === 'saved' && reads <= 60, `thirty pages left, seven seconds an answer: saved, and ${reads} questions`);
  await end(u);
  // Lost, and not read yet: asked for again now and then only.
  on.net = false; const v = await open(); void v.write(mark('q')); await end(v); queue = []; on.net = true;
  const w = await open(); await pass(8_000); reads = 0; await pass(60_000);
  check(w.now() === 'lost' && reads <= 3, `lost and not read: ${reads} questions in a minute`);
  await end(w);
}
{ // Pictures go their own way, to Storage.
  await fresh();
  const left = { left: 1 }, t = await open(left);
  await pass(10_000);
  check(!t.said.includes('saved') && t.now() === 'late', 'a picture not in Storage yet: not saved');
  left.left = 0; await pass(3_000);
  check(t.now() === 'saved', 'there: saved');
  t.off();
}
{ // The sign is taken away while marking, and comes back.
  await fresh();
  const t = await open();
  t.off(); const n = t.said.length;
  on.net = false; void t.write(mark('a')); await pass(3_000);
  check(t.said.length === n, 'nobody is told while it is away');
  await t.again();
  check(!t.said.slice(n).includes('saved') && t.now() === 'waiting', 'back: what was written meanwhile waits');
  t.off();
}
mock.timers.reset();
if (failed) { console.error(`\n${failed} of ${checks} failed`); process.exit(1); }
console.log(`saved.selfcheck: ${checks} checks pass`);
