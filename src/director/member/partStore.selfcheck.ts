/**
 * The parts reader's device store (#parts-reader): the key a part lives
 * under, the "Updated" test, that the list reads no PDF, the opening
 * progress, and that sign-out leaves no part behind. Run:
 *   node --experimental-strip-types src/director/member/partStore.selfcheck.ts
 * IndexedDB is a small in-memory stand-in below (Node has none); it keeps
 * databases by name, so deleteDatabase really drops what put wrote.
 */
import { readFileSync } from 'node:fs';
import { PARTS_DB, LIBRARY, MARK_IMAGES, CLEAR_LIMIT_MS, partFileName, partKey, isUpdated, getPart, listParts, putPart, deletePart, clearParts, forgetUnsent, hasUnsent, sha256Hex, readPart, openingLabel, rememberMember, rememberedMember, forgetMember, removalConfirmed, REFUSAL_GAP_MS, RESUME_MS, rememberOpen, forgetOpen, openPlace, partsOpened, notePartOpened, getPages, putPages, pagesKey } from './partStore.ts';

let failures = 0;
const check = (c: unknown, m: string) => { if (!c) { failures++; console.error(`  ✗ ${m}`); } };
const throws = (fn: () => unknown, m: string) => { try { fn(); check(false, m); } catch { /* expected */ } };

// ── Minimal localStorage (Node's own warns without a file) ──
const ls = new Map<string, string>();
(globalThis as Record<string, unknown>).localStorage = new Proxy({
  getItem: (k: string) => ls.get(k) ?? null, setItem: (k: string, v: string) => { ls.set(k, v); }, removeItem: (k: string) => { ls.delete(k); },
}, { ownKeys: () => [...ls.keys()], getOwnPropertyDescriptor: (_, k) => (ls.has(String(k)) ? { value: ls.get(String(k)), enumerable: true, configurable: true } : undefined) }); // its keys can be listed, as a browser's can

// ── Minimal IndexedDB: versions, named stores, a transaction that commits
// after its requests (a timer, so every queued request has run), a cursor.
// Reads of the bytes store are counted, so the list can be held to none.
// Open connections are tracked: an upgrade or a delete first asks each one
// to close (versionchange), and waits, firing `blocked`, while any stays. ──
type Rows = Map<string, unknown>;
const dbs = new Map<string, { version: number; stores: Map<string, Rows> }>();
const bytesReads = { n: 0 };
const fire = (r: Record<string, unknown>, k: string) => (r[k] as (() => void) | undefined)?.();
type Conn = { close(): void; onversionchange?: (() => void) | null };
const conns = new Map<string, Set<Conn>>();
const connsOf = (name: string) => { if (!conns.has(name)) conns.set(name, new Set()); return conns.get(name)!; };
const waiting: Array<() => boolean> = [];
const blockedFires = { n: 0 };
const whenFree = (name: string, r: Record<string, unknown>, then: () => void) => {
  const open = connsOf(name);
  [...open].forEach(c => c.onversionchange?.());
  if (!open.size) { then(); return; }
  blockedFires.n++;
  fire(r, 'onblocked');
  waiting.push(() => { if (open.size) return false; then(); return true; });
};
const closeConn = (name: string, c: Conn) => {
  connsOf(name).delete(c);
  for (let i = waiting.length; i--;) if (waiting[i]()) waiting.splice(i, 1);
};
const later = (ms = 5) => new Promise(r => setTimeout(r, ms));
const req = <T>(fn: () => T) => {
  const r: Record<string, unknown> = {};
  queueMicrotask(() => { r.result = fn(); fire(r, 'onsuccess'); });
  return r;
};
const storeOf = (name: string, rows: Rows) => {
  const read = () => { if (name === 'parts') bytesReads.n++; };
  return {
    get: (k: string) => req(() => { read(); return rows.get(k); }),
    getAll: () => req(() => { read(); return [...rows.values()]; }),
    put: (v: { key: string }) => req(() => { rows.set(v.key, v); return v.key; }),
    delete: (k: string) => req(() => { rows.delete(k); }),
    openCursor() {
      read();
      const vals = [...rows.values()];
      const r: Record<string, unknown> = {};
      let i = 0;
      const step = () => queueMicrotask(() => { r.result = i < vals.length ? { value: vals[i++], continue: step } : null; fire(r, 'onsuccess'); });
      step();
      return r;
    },
  };
};
(globalThis as Record<string, unknown>).indexedDB = {
  open(name: string, version: number) {
    const r: Record<string, unknown> = {};
    queueMicrotask(() => {
      const d = dbs.get(name) ?? { version: 0, stores: new Map<string, Rows>() };
      dbs.set(name, d);
      const storeIn = (n: string) => { const rows = d.stores.get(n); if (!rows) throw new Error(`NotFoundError: ${n}`); return storeOf(n, rows); };
      const conn: Conn & Record<string, unknown> = {
        objectStoreNames: { contains: (n: string) => d.stores.has(n) },
        createObjectStore: (n: string) => { if (d.stores.has(n)) throw new Error(`ConstraintError: ${n}`); d.stores.set(n, new Map()); return storeIn(n); },
        transaction: (names: string[]) => {
          names.forEach(storeIn);
          const t: Record<string, unknown> = { objectStore: storeIn };
          setTimeout(() => fire(t, 'oncomplete'));
          return t;
        },
        close: () => closeConn(name, conn),
      };
      r.result = conn;
      const succeed = () => { connsOf(name).add(conn); fire(r, 'onsuccess'); };
      if (version > d.version) {
        whenFree(name, r, () => {
          r.transaction = { objectStore: storeIn };
          fire(r, 'onupgradeneeded');
          d.version = version;
          setTimeout(succeed);
        });
      } else succeed();
    });
    return r;
  },
  deleteDatabase(name: string) {
    const r: Record<string, unknown> = {};
    queueMicrotask(() => whenFree(name, r, () => { dbs.delete(name); fire(r, 'onsuccess'); }));
    return r;
  },
};

// ── The key ──
check(partKey('uidA', 'members/parts/p1/Flute 2.pdf') === 'uidA|members/parts/p1/Flute 2.pdf', 'key is account + members path');
check(partKey('uidA', 'members/parts/p1/x.pdf') !== partKey('uidB', 'members/parts/p1/x.pdf'), 'two accounts never share a key');
throws(() => partKey('', 'members/parts/p1/x.pdf'), 'no account, no key');
throws(() => partKey('uidA', 'documents/x.pdf'), 'a public path is refused');
throws(() => partKey('uidA', 'members/parts/../signupSignedForms/x.pdf'), 'path traversal is refused');
// A member's own library file (#reader-library) is kept the same way, under the same account.
check(partKey('uidA', `${LIBRARY}p1/abc`) === 'uidA|members/library/p1/abc', 'a library file has a key');
throws(() => partKey('uidA', `${LIBRARY}../parts/x.pdf`), 'path traversal is refused there too');
throws(() => partKey('uidA', 'members/roster/x.pdf'), 'nothing else under members/ is kept');
// The pictures on a member's marks (#reader-pictures) too, so a snippet or a photo draws with no signal.
check(partKey('uidA', `${MARK_IMAGES}p1/${'A'.repeat(20)}`) === `uidA|members/markImages/p1/${'A'.repeat(20)}`, 'a picture on a mark has a key');
throws(() => partKey('uidA', `${MARK_IMAGES}../parts/x.pdf`), 'path traversal is refused for pictures too');

// ── Updated ──
check(isUpdated({ sha256: 'aa' }, 'bb'), 'different hash is updated');
check(isUpdated({ sha256: 'aa' }, 'AA') === false, 'hash compare ignores case');
check(!isUpdated(undefined, 'bb'), 'nothing stored is not updated');
check(!isUpdated({ sha256: 'aa' }, ''), 'unknown current hash is not updated');
check(!isUpdated({ sha256: 'aa' }, 'aa'), 'same hash is not updated');

// ── Save file name ──
check(partFileName('Czardas', 'Violin 1') === 'Czardas - Violin 1.pdf', 'file name is "Piece - Part.pdf"');
check(partFileName('A Fifth: of / Beethoven', 'Vln 1?') === 'A Fifth of Beethoven - Vln 1.pdf', 'no path or colon characters');
check(partFileName('', '') === 'Part.pdf', 'never an empty name');

// ── Store, then sign-out ──
const bytes = new TextEncoder().encode('%PDF-1.7 sample');
const saved = await putPart('uidA', { path: 'members/parts/p1/Flute 2.pdf', label: 'Flute 2', pieceTitle: 'Overture', bytes });
check(saved.sha256 === await sha256Hex(bytes) && saved.sha256.length === 64, 'stored hash is the bytes\' sha256');
check((await getPart('uidA', 'members/parts/p1/Flute 2.pdf'))?.label === 'Flute 2', 'stored part reads back');
check(await getPart('uidB', 'members/parts/p1/Flute 2.pdf') === undefined, 'another account cannot read it');
check((await listParts('uidB')).length === 0 && (await listParts('uidA')).length === 1, 'list is per account');
// The list reads the small records, never a PDF (a phone with forty parts
// kept used to load every one of them to draw a list of names).
bytesReads.n = 0;
const listed = await listParts('uidA');
check(bytesReads.n === 0, 'the list reads none of the kept bytes');
check(listed[0]?.label === 'Flute 2' && listed[0]?.pieceTitle === 'Overture' && listed[0]?.sha256 === saved.sha256 && !('bytes' in listed[0]),
  'the list has the name, piece and hash, and no bytes');
check((await getPart('uidA', 'members/parts/p1/Flute 2.pdf'))?.bytes?.length === bytes.length, 'opening a part still reads its bytes');
// Removing one takes it off the list and out of the store together.
await putPart('uidA', { path: 'members/parts/p2/Flute 2.pdf', label: 'Flute 2', pieceTitle: 'Finale', bytes });
await deletePart('uidA', 'members/parts/p2/Flute 2.pdf');
check((await listParts('uidA')).map(p => p.pieceTitle).join() === 'Overture' && await getPart('uidA', 'members/parts/p2/Flute 2.pdf') === undefined,
  'a removed part leaves both the list and the store');
// The player page's lists are the Hub's parts; the library lists its own files.
await putPart('uidA', { path: `${LIBRARY}p1/abc`, label: 'Sonata', pieceTitle: '', bytes });
check((await listParts('uidA')).map(p => p.pieceTitle).join() === 'Overture', 'a library file is never in the list of the Hub\'s parts');
check((await listParts('uidA', LIBRARY)).map(p => p.label).join() === 'Sonata', 'the library lists its own files only');
await putPart('uidA', { path: `${MARK_IMAGES}p1/${'A'.repeat(20)}`, label: 'waiting', pieceTitle: '', bytes });
check((await listParts('uidA')).map(p => p.pieceTitle).join() === 'Overture' && (await listParts('uidA', LIBRARY)).length === 1, 'a picture is in neither the parts\' list nor the library\'s');
check((await listParts('uidA', MARK_IMAGES)).map(p => p.label).join() === 'waiting', 'the pictures list their own, so one still to be sent is found again');
// A part copy's pictures (#reader-page-images): kept by account, sha256 and size, gone at sign-out.
const shaP = 'c'.repeat(64);
await putPages('uidA', shaP, 'full', new Uint8Array([7, 7]));
check((await getPages('uidA', shaP, 'full'))?.length === 2 && await getPages('uidB', shaP, 'full') === undefined && await getPages('uidA', shaP, 'phone') === undefined,
  'pictures are kept per account and size');
let badKey = false;
try { pagesKey('uidA', '../x', 'full'); } catch { badKey = true; }
check(badKey, 'pictures are keyed by a sha256 only');
await clearParts();
check(!dbs.has(PARTS_DB), 'sign-out deletes the whole parts database');
check(await getPages('uidA', shaP, 'full') === undefined, 'and every part\'s pictures with it');
check(await getPart('uidA', `${LIBRARY}p1/abc`) === undefined, 'and a kept library file with it');
check(await getPart('uidA', `${MARK_IMAGES}p1/${'A'.repeat(20)}`) === undefined, 'and every picture kept for a mark');
check(await getPart('uidA', 'members/parts/p1/Flute 2.pdf') === undefined, 'after sign-out the part is gone');
check((await listParts('uidA')).length === 0, 'after sign-out the list is empty');
await clearParts();

// A device that kept parts before the list existed (version 1: the bytes
// store only) lists them after the update, and still opens them.
dbs.set(PARTS_DB, { version: 1, stores: new Map([['parts', new Map<string, unknown>([
  ['uidC|members/parts/p9/Oboe.pdf', { key: 'uidC|members/parts/p9/Oboe.pdf', uid: 'uidC', path: 'members/parts/p9/Oboe.pdf', label: 'Oboe', pieceTitle: 'Nocturne', sha256: 'ab', savedAt: 1, bytes }],
])]]) });
const upgraded = await listParts('uidC');
check(upgraded.length === 1 && upgraded[0].label === 'Oboe' && !('bytes' in upgraded[0]), 'a version 1 device lists the parts it already kept');
check((await getPart('uidC', 'members/parts/p9/Oboe.pdf'))?.bytes?.length === bytes.length && dbs.get(PARTS_DB)?.version === 3,
  'and still opens them, on version 3');
await clearParts();
check(!dbs.has(PARTS_DB), 'sign-out deletes the upgraded database too');

// ── Another tab ──
// A tab still on the old app holds version 1 open, with no versionchange
// hook. Opening a part is refused at once, so the part downloads instead of
// waiting, and the connection that opens once that tab lets go is closed.
dbs.set(PARTS_DB, { version: 1, stores: new Map([['parts', new Map<string, unknown>()]]) });
const oldTab: Conn = { close: () => closeConn(PARTS_DB, oldTab) };
connsOf(PARTS_DB).add(oldTab);
const opened = await Promise.race([getPart('uidC', 'members/parts/p9/Oboe.pdf').then(() => 'opened', () => 'refused'), later(300).then(() => 'still waiting')]);
check(opened === 'refused', 'with an old tab holding the parts, opening one is refused at once (the part downloads instead)');
oldTab.close();
await later();
check(connsOf(PARTS_DB).size === 0 && dbs.get(PARTS_DB)?.version === 3, 'once the old tab lets go, the upgrade finishes and its late connection is closed, not kept');
// Every connection lets go when another tab upgrades or deletes, so a
// sign-out while the list is being read is never held up.
blockedFires.n = 0;
const reading = listParts('uidC').catch(() => []);
await clearParts();
check(blockedFires.n === 0 && !dbs.has(PARTS_DB), 'an open connection closes itself for a delete: sign-out is not blocked');
await reading;
// Sign-out resolves when the parts are deleted, never when the delete is only
// blocked. A tab that never lets go holds it up for the time limit at most,
// and the delete still happens once that tab closes.
const holdOpen = async () => {
  await putPart('uidD', { path: 'members/parts/p1/Horn.pdf', label: 'Horn', pieceTitle: 'March', bytes });
  const c: Conn = { close: () => closeConn(PARTS_DB, c) };
  connsOf(PARTS_DB).add(c);
  return c;
};
const holder = await holdOpen();
let cleared = false;
const clearing = clearParts(1000).then(() => { cleared = true; });
await later(30);
check(!cleared && dbs.has(PARTS_DB), 'sign-out waits while another tab blocks the delete (blocked is not deleted)');
holder.close();
await clearing;
check(cleared && !dbs.has(PARTS_DB), 'and finishes, the parts gone, once that tab lets go');
const stuck = await holdOpen();
const t0 = Date.now();
await Promise.race([clearParts(60), later(900)]);
check(Date.now() - t0 < 850 && dbs.has(PARTS_DB), 'a tab that never lets go holds sign-out up for the time limit only');
stuck.close();
await later();
check(!dbs.has(PARTS_DB), 'the delete still happens once that tab closes');
check(CLEAR_LIMIT_MS >= 1000 && CLEAR_LIMIT_MS <= 5000, 'sign-out waits a few seconds at most');

// ── Opening progress (the part's button while it downloads) ──
const body = (...chunks: number[][]) => new ReadableStream<Uint8Array>({ start(c) { chunks.forEach(x => c.enqueue(new Uint8Array(x))); c.close(); } });
const seen: number[] = [];
const got = await readPart(new Response(body([1, 2, 3, 4], [5, 6, 7, 8, 9, 10]), { headers: { 'Content-Length': '10' } }), d => seen.push(d));
check(seen.join() === '0.4,1' && got.join() === '1,2,3,4,5,6,7,8,9,10', 'progress follows the bytes against the answer\'s length, and every byte arrives');
const seenShort: number[] = [];
const gotLong = await readPart(new Response(body([1, 2, 3], [4, 5, 6]), { headers: { 'Content-Length': '4' } }), d => seenShort.push(d));
check(gotLong.length === 6 && Math.max(...seenShort) === 1, 'a length shorter than the bytes (a compressed answer) never passes 100% and loses nothing');
const gotFew = await readPart(new Response(body([1, 2, 3]), { headers: { 'Content-Length': '10' } }), () => {});
check(gotFew.join() === '1,2,3' && gotFew.buffer.byteLength === 3, 'a length longer than the bytes keeps exactly the bytes that came');
const storeSrc = readFileSync(new URL('./partStore.ts', import.meta.url), 'utf8');
check(/let out = new Uint8Array\(total\);[^]*?out\.set\(value, got\);/.test(storeSrc) && !/chunks\.push\(/.test(storeSrc),
  'with a length, the bytes land in one buffer as they arrive (not gathered, then copied)');
const seenNone: number[] = [];
check((await readPart(new Response(body([7, 8, 9])), d => seenNone.push(d))).join() === '7,8,9' && seenNone.length === 0,
  'with no length it reads the whole answer and reports nothing');
check(openingLabel() === 'Opening…' && openingLabel(0.4) === 'Opening… 40%' && openingLabel(0.999) === 'Opening… 99%' && openingLabel(3) === 'Opening… 100%',
  'the button says "Opening…", then the share downloaded');

// ── The remembered player (an offline reopen before this device holds their entry) ──
check(!rememberedMember('uidA'), 'nobody is remembered on a fresh device');
rememberMember('uidA');
check(rememberedMember('uidA'), 'a granted player is remembered');
check(!rememberedMember('uidB') && !rememberedMember(''), 'only that sign-in account is remembered');
forgetMember();
check(!rememberedMember('uidA'), 'a refusal forgets the player');
rememberMember('uidA');
await clearParts();
check(!rememberedMember('uidA'), 'sign-out forgets the player with the parts');
// Their yes to YouTube holds their id, so it goes too, under the very name the window keeps it by (#reader-youtube).
(globalThis as { __ORG_YOUTUBE__?: boolean }).__ORG_YOUTUBE__ = true;
const YES = /const AGREED = '([^']+)'/.exec(readFileSync(new URL('./videoTitles.ts', import.meta.url), 'utf8'))?.[1] ?? '';
ls.set(YES, 'p1'); ls.set('hub.youtubeTitles', '[]');
await clearParts();
check(!!YES && !ls.has(YES), 'sign-out forgets that they said yes to YouTube');
check(!ls.has('hub.youtubeTitles'), 'and what their videos are called');
// ── Where the player was reading (#reader-resume) ──
{
  const T = 1_800_000_000_000;
  // When each part was last opened (#part-dates): this account's, from when the device began to note it, gone at sign-out.
  check(partsOpened('uidA', T).since === T && partsOpened('uidA', T + 5).since === T, 'the device remembers when it began to note opens');
  notePartOpened('uidA', 'members/parts/x/F.pdf', 'aa', T + 9);
  check(JSON.stringify(partsOpened('uidA').parts) === '{"members/parts/x/F.pdf":{"sha256":"aa","at":' + (T + 9) + '}}', 'an open is kept with the copy that was opened');
  check(Object.keys(partsOpened('uidB', T + 10).parts).length === 0, 'and never shown to another account');
  notePartOpened('uidB', 'members/parts/x/F.pdf', 'aa', T + 11);
  await clearParts();
  check(partsOpened('uidB', T + 20).since === T + 20 && !Object.keys(partsOpened('uidB').parts).length, 'sign-out drops it');
  check(openPlace('uidA', T) === null, 'no note on a fresh device');
  const book = { kind: 'book' as const, call: { id: 'concert-1', title: 'Gala', type: 'Concert' },
    entries: [{ part: { path: 'members/parts/a/Flute 1.pdf', label: 'Flute 1' }, pieceTitle: 'Overture' }, { tacet: true as const, pieceTitle: 'Adagio', composer: 'Barber' }] };
  rememberOpen({ uid: 'uidA', what: book, owner: 'p1', page: 7 }, T);
  const was = openPlace('uidA', T + 60_000);
  check(was?.page === 7 && was.owner === 'p1' && JSON.stringify(was.what) === JSON.stringify(book),
    'the open book comes back whole: its call, every part and TACET page in order, whose marks, and the page, with nothing asked of the Hub');
  check(openPlace('uidB', T) === null && openPlace('', T) === null, 'one player\'s note never opens for another');
  check(openPlace('uidA', T + RESUME_MS) !== null && openPlace('uidA', T + RESUME_MS + 1) === null && openPlace('uidA', T - 1) === null,
    'a note older than the limit, or from a clock set back, opens nothing');
  check(RESUME_MS >= 3 * 3600_000 && RESUME_MS <= 12 * 3600_000, 'the limit covers a rehearsal or a concert, not the next day');
  forgetOpen();
  check(openPlace('uidA', T) === null, 'closing the reader drops the note');
  const part = { kind: 'part', path: 'members/parts/x/Flute 1.pdf', label: 'Flute 1', pieceTitle: 'Overture' };
  const note = (over: Record<string, unknown>) => JSON.stringify({ uid: 'uidA', what: part, owner: 'p1', page: 1, at: T, ...over });
  ls.set('hub.partReader.open', note({}));
  check(openPlace('uidA', T)?.what.kind === 'part', 'a part\'s note opens');
  for (const bad of ['{', 'null', '[]', note({ what: { ...part, kind: 'score' } }), note({ what: { ...part, path: '' } }), note({ what: { ...part, label: 7 } }), note({ what: undefined }), note({ owner: undefined }),
    note({ what: { kind: 'book', call: { id: 'c' }, entries: [] } }), note({ what: { kind: 'book', call: {}, entries: book.entries } }), note({ what: { kind: 'next', call: { id: 'c' }, entries: [{ pieceTitle: 'x' }] } }),
    note({ what: { kind: 'book', call: { id: 'c' }, entries: [null] } }), note({ page: 0 }), note({ page: 1.5 }), note({ page: '2' })]) {
    ls.set('hub.partReader.open', bad);
    check(openPlace('uidA', T) === null, `a note that is not one opens nothing: ${bad}`);
  }
  rememberOpen({ uid: 'uidA', what: { kind: 'part', path: 'members/parts/x/Flute 1.pdf', label: 'Flute 1', pieceTitle: 'Overture' }, owner: '', page: 2 }, T);
  check(openPlace('uidA', T)?.owner === '', 'a note with no marks owner (a part nobody may write on) still opens');
  await clearParts();
  check(openPlace('uidA', T) === null, 'sign-out drops the note with the parts');
}

// The saved sign's notes go at a sign-out that emptied the store, and at no other time (#reader-saved).
ls.set('hub.unsent.aa', '{}'); ls.set('hub.unsent.aa.', '{}'); ls.set('hub.partReader.hinted', '1');
await clearParts(); check(ls.has('hub.unsent.aa') && hasUnsent(), 'clearing the parts leaves the notes of what was not sent: the store may still hold it');
forgetUnsent(); check(!hasUnsent() && !ls.has('hub.unsent.aa') && !ls.has('hub.unsent.aa.') && ls.has('hub.partReader.hinted'), 'an emptied store takes those notes with it, and nothing else');
ls.delete('hub.partReader.hinted');
check(/const PRE = 'hub\.unsent\.';/.test(readFileSync(new URL('./saved.ts', import.meta.url), 'utf8')), 'the notes go by the name saved.ts gives them');
check(/if \(__ORG_PERSONNEL__ && flushed && !persisting && hasUnsent\(\)\) flushed = false;\s*if \(!flushed && !window\.confirm\([\s\S]{0,420}?return;[^\n]*\n\s*\}\s*if \(__ORG_PERSONNEL__\) agreed = !flushed;[\s\S]*if \(__ORG_PERSONNEL__ && agreed && !problems\.length\) forgetUnsent\(\);/.test(readFileSync(new URL('../components/AuthGate.tsx', import.meta.url), 'utf8')), 'AuthGate forgets them only when the person agreed to lose what waits and the store was cleared, and a tab in memory asks when there is a note');

// AuthGate: the mark is read in ONE place, the 8-second "no answer" timer
// (never in place of a refusal), set at a real grant, dropped when the Hub
// says there is no entry. All behind the personnel build switch.
const gate = readFileSync(new URL('../components/AuthGate.tsx', import.meta.url), 'utf8');
const timer = gate.slice(gate.indexOf('const failTimer = setTimeout('), gate.indexOf('}, 8000);'));
check(gate.split('rememberedMember(').length === 2 && timer.includes('__ORG_PERSONNEL__ && rememberedMember(user.uid)'),
  'AuthGate reads the remembered player only in its no-answer timer');
check(/if \(!snap\.exists\(\)\) \{ if \(__ORG_PERSONNEL__\) \{ forgetMember\(\); void clearParts\(\); \}/.test(gate),
  'AuthGate forgets the player, and clears their saved parts, when the server says there is no entry');

// A refused read clears a player's saved parts only once a fresh server read
// confirms the removal: App Check at a venue or a rules deploy landing
// mid-session refuses an active player too, right before a concert.
const refused = () => Promise.reject(Object.assign(new Error('refused'), { code: 'permission-denied' }));
const offline = () => Promise.reject(Object.assign(new Error('offline'), { code: 'unavailable' }));
const script = (...answers: Array<() => Promise<boolean>>) => { let i = 0; return () => answers[i++](); };
const waits: number[] = [];
const wait = async (ms: number) => { waits.push(ms); };
check(await removalConfirmed(script(() => Promise.resolve(false)), wait) === true, 'the server saying "no such entry" confirms a removal');
check(await removalConfirmed(script(refused, refused), wait) === true && waits.join() === String(REFUSAL_GAP_MS),
  'two refusals in a row, a few seconds apart, confirm a removal');
check(REFUSAL_GAP_MS >= 2000, 'the two refusals are seconds apart, not back to back');
check(await removalConfirmed(script(refused, () => Promise.resolve(true)), wait) === false, 'one refusal, then the entry is there: not removed');
check(await removalConfirmed(script(refused, offline), wait) === false, 'one refusal, then no signal: not removed');
check(await removalConfirmed(script(offline), wait) === false, 'no signal: not removed');
check(await removalConfirmed(script(() => Promise.resolve(true)), wait) === false, 'an entry that is there: not removed');
// The listener's refusal goes through that test; it never clears by itself.
const pwBranch = gate.slice(gate.indexOf("err.code === 'permission-denied'\n"), gate.indexOf('if (__ORG_PERSONNEL__\n          ? (err.code'));
check(/void removalConfirmed\(\(\) => getDocFromServer\(doc\(db!, 'directors', email\)\)\.then\(s => s\.exists\(\)\)\)\.then\(gone => \{\s*if \(cancelled\) return;\s*if \(!gone\) \{ fallBack\(\); return; \}\s*forgetMember\(\);\s*void clearParts\(\);/.test(pwBranch),
  'AuthGate clears a refused player\'s parts only after removalConfirmed, and otherwise shows "could not reach the Hub"');
check(pwBranch.split('clearParts(').length === 2 && pwBranch.split('forgetMember(').length === 2,
  'AuthGate\'s refusal branch clears and forgets in one place only');
check(/includes\('member'\)\) rememberMember\(user\.uid\); else forgetMember\(\);/.test(gate), 'AuthGate remembers a player only at a real member grant');

// Sign-out deletes the parts once the session has ENDED, never before the
// question: the player page asks and deletes nothing (playerPage.selfcheck.ts),
// and this listener is what clears, so a Cancel anywhere keeps them.
check(/u => \{\s*setUser\(u\);\s*if \(!u\) \{ void clearParts\(\); try \{ clearDrafts\(sessionStorage\); \}/.test(gate), 'AuthGate clears the parts, and the unsent message drafts, when the session ends');

// The pictures on marks (#reader-pictures) are kept only here, like the parts: in this store, cleared with it at
// sign-out. Never Cache Storage, never a link (WebKit 290847, and a link would need no sign-in): read with getBlob.
{
  const pics = readFileSync(new URL('./markImages.ts', import.meta.url), 'utf8');
  const reader = readFileSync(new URL('./PartReader.tsx', import.meta.url), 'utf8');
  check(/getBlob\(storageRef\(storage, path\)\)/.test(pics) && !/getDownloadURL|createObjectURL|caches\.|serviceWorker/.test(pics),
    'a picture is read with getBlob, and never through a download link, an object URL or Cache Storage');
  check(/const JPEG = 'image\/jpeg';/.test(pics) && /putFile\(storageRef\(storage!, path\), bytes, \{ contentType: JPEG \}\)/.test(pics),
    'a picture is sent as the one JPEG the storage rules take');
  check(/await putPart\(me, \{ path, label: fxOn \? '' : WAITING, pieceTitle: '', bytes \}\)/.test(pics) && /listParts\(me, MARK_IMAGES\)/.test(pics),
    'a new picture is kept on this device before it is sent, and one still waiting is found again under MARK_IMAGES');
  check(/const there = await getMetadata\(storageRef\(storage!, path\)\)\.then\(\(\) => true, [^\n]*'storage\/object-not-found' \? false : Promise\.reject\(e\)\)\);\s*if \(!there\) await send\(path, kept\.bytes\);\s*await unlink\(path\);\s*await putPart\(me, \{ path, label: '', /.test(pics)
    && /const unlink = \(path: string\) => call\('picture', /.test(pics),
    'a picture stops waiting only once Storage has it AND the Hub has taken its download link off, and its bytes are sent only if Storage does not have them');
  check(/within\(getBlob\(storageRef\(storage, path\)\), READ_MS\)/.test(pics) && /if \(!net \|\| fxOn \|\| !storage \|\| offline\(\)\) throw new Error\('gone'\);/.test(pics) && /if \(e\?\.message === 'slow'\) line\.up = false;/.test(pics)
    && /const line = \{ up: true \};\s*for \(let n = 1; n <= posted\.numPages; n\+\+\) \{/.test(reader) && /loadPictures\(marks\.ownerId, ids, line\)/.test(reader),
    'with no signal a picture not on the device is not waited for, and a slow answer gives up, once for all of Save and Print');
  check(/if \(s\.bmp && k !== path && now - \(s\.seen \?\? 0\) > SEEN_MS\)/.test(pics) && /export function clearPictures\(\): void \{/.test(pics),
    'a picture on screen is never let go to make room (that would load it again and again), and all go when the reader closes');
}

if (failures) { console.error(`partStore self-check: ${failures} failed`); process.exit(1); }
console.log('partStore self-check OK');
