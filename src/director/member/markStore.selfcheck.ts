// Marks made fast stay on the page while this device's store is still answering the first of them (#reader-fast-pen).
//   node --experimental-strip-types src/director/member/markStore.selfcheck.ts
// The real markStore.ts over a pretend Firestore that answers one write at a time, late, as the real one does.
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';

type Doc = { sha256?: string; strokes?: Record<string, Record<string, unknown>> };
type Fake = { once?: () => Promise<unknown>; lists?: boolean | ((path: string) => boolean); server?: () => Promise<unknown>; cached?: () => Promise<unknown>; write: (id: string, data: Doc) => Promise<void>; watch: (cb: (s: unknown) => void) => () => void};
const kept = new Map<string, string>();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) } });
const g = globalThis as unknown as { __ORG_STANDALONE__: boolean; __fake: Fake };
g.__ORG_STANDALONE__ = false;
const mock: Record<string, string> = {
  'firebase/firestore': `const no = () => { throw new Error('not here'); };
    export const collection = (_, p) => p, doc = (_, p, id) => ({ p, id }), deleteField = () => null, setDoc = (d, data) => globalThis.__fake.write(d.id, data), onSnapshot = (_, a, b) => globalThis.__fake.watch(typeof a === 'function' ? a : b);
    export const deleteDoc = no, getDoc = () => globalThis.__fake.once(), getDocFromCache = () => globalThis.__fake.cached?.() ?? Promise.reject(new Error('not in cache')), getDocFromServer = () => globalThis.__fake.server(), waitForPendingWrites = async () => {}, getDocs = async p => { globalThis.__lists = (globalThis.__lists ?? 0) + 1; const l = globalThis.__fake.lists; return { metadata: { fromCache: typeof l === 'function' ? l(p) : !!l } }; }, writeBatch = no, runTransaction = no;`,
  '../firebase': 'export const db = {}; export let persisting = true; globalThis.__persist = on => { persisting = on; };',
  '../firebaseAuth': 'export const auth = null;',
  '../hooks/fixtures': 'export const FIXTURES_ON = false;',
  '../currentDirector': 'export const currentDirectorRoles = () => globalThis.__roles ?? ["member"];',
};
registerHooks({
  resolve: (name, ctx, next) => (name in mock ? { url: `data:text/javascript,${encodeURIComponent(mock[name])}`, shortCircuit: true } : next(name.startsWith('.') && !name.endsWith('.ts') ? `${name}.ts` : name, ctx)),
});
const { keepAhead, marksAsked, primeMarks, putSetup, readAhead, watchMarks, whenKnown, writeMarks } = await import('./markStore.ts');
const { applyPatch, liveStrokes } = await import('./markings.ts');

let failed = 0;
const check = (ok: boolean, what: string) => { if (!ok) { failed++; console.error(`FAIL: ${what}`); } };
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// The Executive Director's reader settings stay on the device (#executive-view): nothing is sent. Anyone else's are.
{
  const sent = async (roles: string[]) => { Object.assign(globalThis, { __roles: roles }); try { await putSetup('u1', '{}', undefined); return false; } catch { return true; } };
  check(!(await sent(['executive'])) && await sent(['executive', 'personnel']) && await sent(['member']), 'only someone who only looks keeps their reader settings off the Hub');
  Object.assign(globalThis, { __roles: undefined });
}
const pen = (t: number) => ({ tool: 'pen' as const, color: 'k' as const, w: 1, t, pts: 'AAAAAAAAPAAP' });

/** A fresh store, watched as the reader watches it. `answer()`: the listener is told of the next write; `settle`: the Hub takes or refuses a write. */
const start = (key: string, has: Doc = {}) => {
  const queue: { id: string; data: Doc }[] = [], settle: { ok: () => void; no: () => void }[] = [];
  const docs = new Map<string, Doc>([['1', has]]);
  let tell = () => {};
  const read: string[] = [];
  g.__fake = {
    write: (id, data) => { queue.push({ id, data }); return new Promise<void>((ok, no) => settle.push({ ok, no: () => no(new Error('refused')) })); },
    // As the real one: only the docs that changed since it last spoke, and what went.
    watch: cb => {
      let was = new Map<string, string>();
      tell = () => {
        const now = new Map([...docs].map(([id, d]) => [id, JSON.stringify(d)]));
        const went = [...was.keys()].filter(id => !now.has(id)).map(id => ({ type: 'removed', doc: { id, data: () => ({}) } }));
        const came = [...now].filter(([id, d]) => was.get(id) !== d).map(([id, d]) => { read.push(id); return { type: was.has(id) ? 'modified' : 'added', doc: { id, data: () => JSON.parse(d) as Doc } }; });
        was = now;
        cb({ docChanges: () => [...went, ...came] });
      };
      tell();
      return () => {};
    },
  };
  const seen: { ids: string[]; own: boolean; same: boolean; marks: Record<string, unknown>; pages: Map<string, unknown> }[] = [];
  const off = watchMarks('me', key, (pages, own, same) => { const s = pages.get('1')?.strokes; seen.push({ ids: liveStrokes(s).map(([id]) => id), own, same, marks: s ?? {}, pages }); }, () => {});
  const answer = () => { const w = queue.shift(); if (w) docs.set(w.id, { ...docs.get(w.id), strokes: applyPatch(docs.get(w.id)?.strokes, w.data.strokes as never) as never }); tell(); };
  const put = (patch: Parameters<typeof writeMarks>[4]) => { const p = writeMarks('me', key, 1, '', patch, 'sha'); p.catch(() => {}); return p; };
  return { seen, answer, put, settle, off, docs, read, tell: () => tell(), last: () => seen[seen.length - 1] };
};

{ // Ten marks before the store has answered one.
  const s = start('fast'), ids = Array.from({ length: 10 }, (_, i) => `s${i}`);
  ids.forEach((id, i) => { void s.put({ [id]: pen(i + 1) }); check(same(s.last().ids, ids.slice(0, i + 1)) && s.last().own, `mark ${i + 1} is known the moment it is written`); });
  for (let i = 0; i < 10; i++) { s.answer(); check(same(s.last().ids, ids) && !s.last().own, `the store's answer ${i + 1} of 10 takes no newer mark off the page`); }
  const told = s.seen.length;
  for (const w of s.settle) w.ok();
  await new Promise(r => setTimeout(r));
  check(s.seen.length === told, 'a mark that is kept draws nothing again');
  s.docs.set('1', { strokes: {} }); s.tell();
  check(same(s.last().ids, []), 'once the Hub has kept the marks the listener is believed again: what another device takes away goes');
}
{ // The answer to a mark made here holds nothing new, so nothing is painted under the next one (#reader-pen-lag). What is new always is.
  const s = start('lag', { sha256: 'sha', strokes: { old: pen(1) } });
  s.docs.set('2', { sha256: 'sha', strokes: { far: pen(1) } }); s.tell();
  check(!s.seen[0].same && !s.last().same, 'the first answer, and a page from another device, are new');
  const far = s.last().pages.get('2');
  for (let i = 0; i < 5; i++) { void s.put({ [`n${i}`]: pen(i + 2) }); check(s.last().own && !s.last().same, 'a mark made here is told at once'); s.answer(); check(s.last().same && !s.last().own && s.last().ids.length === i + 2, 'and the answer to it says it is the same'); }
  check(s.last().pages.get('2') === far && s.read.filter(id => id === '2').length === 1, 'a page not written to is not read again');
  void s.put({ old: { x: 9 } }); s.answer(); check(s.last().same, 'an erase is answered the same');
  for (const w of s.settle) w.ok();
  await new Promise(r => setTimeout(r));
  s.docs.set('1', { ...s.docs.get('1'), strokes: { ...s.docs.get('1')?.strokes, n1: { ...pen(3), pts: 'theirs' } } }); s.tell();
  check(!s.last().same, 'a mark changed on another device is new');
  s.docs.set('1', { ...s.docs.get('1'), sha256: 'other' }); s.tell(); check(!s.last().same, 'so is a page now made on another copy');
  const rest = { ...s.docs.get('1')!.strokes! }; delete rest.n0; s.docs.set('1', { ...s.docs.get('1'), strokes: rest }); s.tell(); check(!s.last().same, 'so is a mark that went');
  s.docs.delete('2'); s.tell(); check(!s.last().same && !s.last().pages.has('2'), 'and a page that went');
}
{ // A mark on a page made on an older copy: the page's own copy changes with the answer, so the note about it is looked at again.
  const s = start('older', { sha256: 'before', strokes: { a: pen(1) } });
  void s.put({ b: pen(2) }); s.docs.set('1', { sha256: 'sha', strokes: { a: pen(1), b: pen(2) } }); s.tell();
  check(!s.last().same, 'an answer that moves the page to this copy is new');
}
{ // Refused after it was answered: the page is painted again without it.
  const s = start('no3'); void s.put({ a: pen(1) }); s.answer(); check(s.last().same, 'answered'); s.docs.set('1', { strokes: {} }); s.settle[0].no(); await new Promise(r => setTimeout(r)); s.tell();
  check(s.seen.some(x => !x.same && !x.own && !x.ids.length && s.seen.indexOf(x) > 2), 'a refused mark is never called the same');
}
{ // Undo before the store has answered, one mark at a time.
  const s = start('undo');
  void s.put({ a: pen(1) }); void s.put({ b: pen(2) }); void s.put({ b: { x: 9 } });
  check(same(s.last().ids, ['a']), 'Undo takes back the last mark, and only that');
  for (let i = 0; i < 3; i++) { s.answer(); check(same(s.last().ids, ['a']), 'and it stays undone at every answer'); }
  void s.put({ b: { x: null } });
  check(same(s.last().ids, ['a', 'b']), 'Redo brings it back');
}
{ // A mark moved twice: each answer is older than the page.
  const s = start('move', { strokes: { a: pen(1) } });
  void s.put({ a: { pts: 'one' } }); void s.put({ a: { pts: 'two' } });
  s.answer(); check((s.last().marks.a as { pts: string }).pts === 'two', 'the first move answered does not pull the mark back');
  s.answer(); check((s.last().marks.a as { pts: string }).pts === 'two' && (s.last().marks.a as { w: number }).w === 1, 'a moved mark keeps the rest of itself');
}
{ // A mark moved, and Undo before any answer; then Redo sends the same patch again.
  const s = start('back', { strokes: { a: { ...pen(1), pts: 'one' } } }), pts = () => (s.last().marks.a as { pts: string }).pts, there = { a: { pts: 'two' } };
  void s.put(there); void s.put({ a: { pts: 'one' } });
  for (let i = 0; i < 2; i++) { s.answer(); check(pts() === 'one', 'a mark moved and put back does not jump away again at an older answer'); }
  void s.put(there); s.settle[0].ok(); await new Promise(r => setTimeout(r)); s.tell();
  check(pts() === 'two', 'nor does one put there again, when the first of the two is kept');
}
{ // The precise eraser: every move takes the last piece away and leaves a smaller one.
  const s = start('rub', { strokes: { p0: pen(1) } });
  for (let i = 1; i <= 5; i++) void s.put({ [`p${i - 1}`]: null, [`p${i}`]: pen(1) });
  for (let i = 0; i < 5; i++) { s.answer(); check(same(s.last().ids, ['p5']), 'ink rubbed out does not come back at an older answer'); }
}
{ // We move a mark, then recolour it; the move is kept, and another device moves it before the colour is.
  const s = start('theirs', { strokes: { a: pen(1) } }), a = () => s.last().marks.a as { pts: string; color: string };
  void s.put({ a: { pts: 'ours' } }); void s.put({ a: { color: 'r' } });
  s.answer(); s.answer(); s.settle[0].ok(); await new Promise(r => setTimeout(r));
  s.docs.set('1', { strokes: { a: { ...pen(1), color: 'r', pts: 'theirs' } } }); s.tell();
  check(a().pts === 'theirs' && a().color === 'r', 'a move that is kept no longer hides another device\'s, though our colour still waits');
}
{ // The same, but theirs comes before ours is kept: nothing more is heard, and the page still ends right.
  const s = start('late', { strokes: { a: pen(1) } });
  void s.put({ a: { pts: 'ours' } }); s.answer();
  s.docs.set('1', { strokes: { a: { ...pen(1), pts: 'theirs' } } }); s.tell();
  s.settle[0].ok(); await new Promise(r => setTimeout(r));
  check((s.last().marks.a as { pts: string }).pts === 'theirs', 'once all is settled the page is what the listener says, with no new answer');
}
{ // Another device writes meanwhile.
  const s = start('two');
  void s.put({ mine: pen(1) });
  s.docs.set('1', { strokes: { theirs: pen(2) } }); s.tell();
  check(same(s.last().ids, ['mine', 'theirs']), 'two devices: both marks stay');
}
{ // Refused by the Hub.
  const s = start('no');
  const p = s.put({ a: pen(1) }).then(() => 'kept', () => 'refused');
  void s.put({ b: pen(2) });
  s.settle[0].no();
  check(await p === 'refused' && same(s.last().ids, ['b']) && !s.last().own, 'a refused mark comes off the page and says so; the next one stays');
  const t = start('no2'); void t.put({ a: pen(1) }); void t.put({ a: { pts: 'moved' } });
  t.settle[0].no(); await new Promise(r => setTimeout(r));
  check(same(t.last().ids, []), 'a refused mark comes off though a move of it still waits');
}
{ // The part shut before the store answered, and opened again.
  const s = start('shut'); void s.put({ a: pen(1) }); s.off();
  const again = start('shut');
  check(same(again.last().ids, ['a']), 'a part opened again at once still has the mark');
}
{ // A layer just made is known to be empty: what is written there is told at once, before the store has said anything of it.
  g.__fake = { write: () => new Promise<void>(() => {}), watch: () => () => {} };
  const told: string[][] = [], listen = (key: string, known?: Parameters<typeof watchMarks>[4]) => watchMarks('me', key, pages => { told.push(liveStrokes(pages.get('1')?.strokes).map(([id]) => id)); }, () => {}, known);
  const off = [listen('unread'), listen('made', new Map())];
  void writeMarks('me', 'unread', 1, '', { a: pen(1) }, 'sha'); check(!told.length, 'marks not read yet are not guessed at');
  void writeMarks('me', 'made', 1, '', { a: pen(1) }, 'sha'); check(same(told, [['a']]), 'a mark on a layer just made is known the moment it is written');
  for (const o of off) o();
}
{ // Bookmarks and crops with no signal (#reader-bookmarks, #reader-crop): known from a copy that came whole from the server, never from one this device only wrote to.
  const snap = (there: boolean, pending: boolean, fromCache = true, has = '') => ({ exists: () => there, get: (f: string) => (f === has ? [] : undefined), metadata: { fromCache, hasPendingWrites: pending } });
  const known = async (key: string, s: ReturnType<typeof snap>, here = true, field: 'bm' | 'crop' | 'btn' | 'ord' = 'bm') => {
    let yes = false;
    g.__fake = { write: () => Promise.resolve(), watch: cb => { cb(s); return () => {}; }, cached: () => (here ? Promise.resolve(s) : Promise.reject(new Error('not in cache'))) };
    whenKnown('me', key, field, () => { yes = true; });
    await new Promise(r => setTimeout(r));
    return yes;
  };
  const made = snap(true, true, true, 'prefs.bm'); // a bookmark made here with no signal, on a part never read
  check(await known('made', made) && !await known('made', made, true, 'crop'), 'a list kept here is in hand, and says nothing of the crops, which were never read');
  check(!await known('made', made, true, 'btn') && await known('placed', snap(true, true, true, 'prefs.btn'), true, 'btn'), 'nor of the jumps and smart buttons, which are known once their own list is here');
  check(!await known('made', made, true, 'ord') && await known('ordered', snap(true, true, true, 'prefs.ord'), true, 'ord'), 'nor of the order of the pages (#reader-rearrange): Rearrange waits for it');
  check(/const PLACED = \[[^\]]*'ord'\];/.test(readFileSync(new URL('./markStore.ts', import.meta.url), 'utf8')), 'the saved sign answers for the order too');
  check(!await known('unread', snap(true, true)), 'a doc this device only wrote to is not the kept list');
  check(!await known('unread', snap(true, false), true, 'crop'), 'nor is it once that one setting was sent: nothing is unsent, and the Hub has more');
  check(!await known('never', snap(false, false), false), 'nothing here and no signal is not known to be empty');
  check(await known('read', snap(true, false, false)), 'the Hub\'s own answer is believed');
  check(await known('read', snap(true, false)) && await known('read', snap(true, false), true, 'crop'), 'settings that began as the Hub\'s, no bookmark and no crop yet, no signal: both can be made');
  check(await known('read', snap(true, true)), 'and still, with a setting changed here and unsent');
  check(!await known('read', snap(false, false), false), 'but not with no copy left here (signed out, the cache cleared, a memory-only tab): the note goes with the copy');
  check(!await known('read', snap(true, true)), 'and once no copy was found, one written here since is not the kept list');
  check(await known('none', snap(false, false)) && await known('none', snap(true, true)), 'a part the Hub said has no settings yet: known, and still after the first one made here');
  g.__fake.once = () => Promise.resolve({ ...snap(true, false, false), get: () => undefined }); await primeMarks('me', 'primed');
  check(await known('primed', snap(true, false)), 'a part read ahead of the hall is known there');
  let first = 0, hub = 0, here = false; const lists = () => (globalThis as unknown as { __lists?: number }).__lists ?? 0;
  const ahead = async () => { const was = [first, hub, lists()]; g.__fake = { ...g.__fake, once: () => { first++; here = true; return Promise.resolve(snap(true, false, false)); }, server: () => { hub++; return Promise.resolve(snap(true, false, false)); }, cached: () => (here ? Promise.resolve(snap(true, false)) : Promise.reject(new Error('not in cache'))) }; await readAhead('me', 'ahead'); return [first - was[0], hub - was[1], lists() - was[2]].join(); };
  check(await ahead() === '1,0,1' && await known('ahead', snap(true, false)), 'a part on the player\'s page is read ahead, its settings and its marks');
  check(await ahead() === '0,1,0' && await ahead() === '0,1,0', 'its settings are asked of the Hub again at every visit, never of the copy here; its marks are not');
  here = false; check(await ahead() === '1,0,1', 'signed out and in again the note is left and the copy is not: all of it is read again');
  // The signal goes between the settings and the marks: the marks came from here, and would never have been asked for again.
  g.__fake = { ...g.__fake, lists: true, once: () => Promise.resolve(snap(true, false, false)) };
  check(await readAhead('me', 'cut').then(() => false, () => true) && !await known('cut', snap(true, false)), 'a part whose marks did not come from the Hub is not read, and says so');
  kept.set('hub.settingsRead.me/cut', '1'); g.__fake = { ...g.__fake, cached: () => Promise.reject(new Error('not in cache')) };
  check(await readAhead('me', 'cut').then(() => false, () => true), 'nor by a note left from before they signed out');
  { // A copy to keep (#save-all): the Hub's own word on the player's marks, on what others sent and on a writer's draft, before it is made.
    const was = g.__fake, asked = (old: string, no = '') => { g.__fake = { ...was, once: () => Promise.resolve(snap(true, false, false)), lists: p => { if (no && p.includes(no)) throw new Error('refused'); return !!old && p.includes(old); } }; return marksAsked('me', 'k', 'd'); };
    check(await asked('') && await asked('', 'partLayers/k/'), 'the Hub answered for all of it, and a refusal of the shared layers is an answer');
    check(!await asked('parts/k/') && !await asked('partLayers/k/') && !await asked('parts/d/'), 'an answer that came from this device is none: not the marks, not what others sent, not the draft');
    g.__fake = { ...was, once: () => Promise.reject(new Error('client is offline')) }; check(await marksAsked('me', 'k', '').then(() => false, () => true), 'nor with no signal and no settings kept here');
    g.__fake = was;
  }
  { // Visits: the app opened, back in front, the signal back.
    const page = Object.assign(new EventTarget(), { visibilityState: 'visible' }), win = new EventTarget(), clock = Date.now; let at = 1e12, rounds = 0, fails = false;
    Object.assign(globalThis, { document: page, window: win }); Date.now = () => at;
    const rest = async () => { for (let i = 0; i < 20; i++) await new Promise(r => setTimeout(r)); }, back = async (by: number, where: EventTarget = page, what = 'visibilitychange') => { const was = rounds; at += by * 60_000; where.dispatchEvent(new Event(what)); await rest(); return rounds - was; };
    g.__fake = { ...g.__fake, lists: false, cached: () => Promise.reject(new Error('not in cache')), once: () => (fails ? Promise.reject(new Error('no signal')) : Promise.resolve(snap(true, false, false))) };
    const stop = keepAhead('me', async () => { rounds++; return ['a.pdf', 'b.pdf', 'a.pdf']; }); await rest();
    check(rounds === 1 && await back(0.3) === 0 && await back(0.3) === 1, 'the app back in front asks again, and not twice in half a minute');
    page.visibilityState = 'hidden'; check(await back(10) === 0, 'not as it goes'); page.visibilityState = 'visible';
    fails = true; await back(1); fails = false; check(await back(0, win, 'online') === 1, 'a round that missed a part is made again when the signal is back');
    const real = globalThis.setTimeout, waits: number[] = []; let due = () => {};
    globalThis.setTimeout = ((f: () => void, ms = 0) => (ms < 1000 ? real(f, ms) : (waits.push(ms / 1000), due = f, 0))) as typeof setTimeout;
    fails = true; await back(1); due(); await rest(); due(); await rest(); fails = false; const was = rounds; due(); await rest();
    check(waits.join() === '30,60,120' && rounds === was + 1, `...and by itself with no word of a signal, later each time (${waits})`);
    fails = true; await back(1); check(waits.at(-1) === 30, 'a good round begins the waits again'); fails = false;
    stop(); due(); check(await back(10) === 0, 'and no more once the page is gone'); Date.now = clock; globalThis.setTimeout = real;
  }
  const memory = (on: boolean) => (globalThis as unknown as { __persist: (on: boolean) => void }).__persist(!on), notes = () => JSON.stringify([...kept]);
  const before = notes(); memory(true); check(await known('tab', snap(true, false, false)) && !await known('read2', snap(true, false)) && !await known('ahead', snap(false, false), false) && notes() === before, 'a memory-only tab believes the Hub, and neither sets nor lifts a note');
  memory(false); check(!await known('tab', snap(true, false)), 'so what it read does not vouch for the copy the other tabs keep');
}
if (failed) { console.error(`markStore: ${failed} failed`); process.exit(1); }
console.log('markStore selfcheck: ok');
