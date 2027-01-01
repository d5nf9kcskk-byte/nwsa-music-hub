// Marks made fast stay on the page while this device's store is still answering the first of them (#reader-fast-pen).
//   node --experimental-strip-types src/director/member/markStore.selfcheck.ts
// The real markStore.ts over a pretend Firestore that answers one write at a time, late, as the real one does.
import { registerHooks } from 'node:module';

type Doc = { sha256?: string; strokes?: Record<string, Record<string, unknown>> };
type Fake = { write: (id: string, data: Doc) => Promise<void>; watch: (cb: (s: unknown) => void) => () => void};
const g = globalThis as unknown as { __ORG_STANDALONE__: boolean; __fake: Fake };
g.__ORG_STANDALONE__ = false;
const mock: Record<string, string> = {
  'firebase/firestore': `const no = () => { throw new Error('not here'); };
    export const collection = (_, p) => p, doc = (_, p, id) => ({ p, id }), deleteField = () => null, setDoc = (d, data) => globalThis.__fake.write(d.id, data), onSnapshot = (_, cb) => globalThis.__fake.watch(cb);
    export const deleteDoc = no, getDoc = no, getDocs = no, writeBatch = no, runTransaction = no;`,
  '../firebase': 'export const db = {};',
  '../firebaseAuth': 'export const auth = null;',
  '../hooks/fixtures': 'export const FIXTURES_ON = false;',
};
registerHooks({
  resolve: (name, ctx, next) => (name in mock ? { url: `data:text/javascript,${encodeURIComponent(mock[name])}`, shortCircuit: true } : next(name.startsWith('.') && !name.endsWith('.ts') ? `${name}.ts` : name, ctx)),
});
const { watchMarks, writeMarks } = await import('./markStore.ts');
const { applyPatch, liveStrokes } = await import('./markings.ts');

let failed = 0;
const check = (ok: boolean, what: string) => { if (!ok) { failed++; console.error(`FAIL: ${what}`); } };
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const pen = (t: number) => ({ tool: 'pen' as const, color: 'k' as const, w: 1, t, pts: 'AAAAAAAAPAAP' });

/** A fresh store, watched as the reader watches it. `answer()`: the listener is told of the next write; `settle`: the Hub takes or refuses a write. */
const start = (key: string, has: Doc = {}) => {
  const queue: { id: string; data: Doc }[] = [], settle: { ok: () => void; no: () => void }[] = [];
  const docs = new Map<string, Doc>([['1', has]]);
  let tell = () => {};
  g.__fake = {
    write: (id, data) => { queue.push({ id, data }); return new Promise<void>((ok, no) => settle.push({ ok, no: () => no(new Error('refused')) })); },
    watch: cb => { tell = () => cb({ forEach: (f: (d: unknown) => void) => docs.forEach((d, id) => f({ id, data: () => structuredClone(d) })) }); tell(); return () => {}; },
  };
  const seen: { ids: string[]; own: boolean; marks: Record<string, unknown> }[] = [];
  const off = watchMarks('me', key, (pages, own) => { const s = pages.get('1')?.strokes; seen.push({ ids: liveStrokes(s).map(([id]) => id), own, marks: s ?? {} }); }, () => {});
  const answer = () => { const w = queue.shift(); if (w) docs.set(w.id, { ...docs.get(w.id), strokes: applyPatch(docs.get(w.id)?.strokes, w.data.strokes as never) as never }); tell(); };
  const put = (patch: Parameters<typeof writeMarks>[4]) => { const p = writeMarks('me', key, 1, '', patch, 'sha'); p.catch(() => {}); return p; };
  return { seen, answer, put, settle, off, docs, tell: () => tell(), last: () => seen[seen.length - 1] };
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
if (failed) { console.error(`markStore: ${failed} failed`); process.exit(1); }
console.log('markStore selfcheck: ok');
