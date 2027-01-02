/**
 * Run: node --experimental-strip-types src/director/member/readerSetup.selfcheck.ts
 * The reader's setup follows the account (#reader-setup): two devices, one account, no signal, a removed pen, another
 * person on the same device, a stroke in hand; and that every door opens the one reader that keeps it.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FIRST_PENS, OFF_BAR, PENS_MAX, SETTLE_MS, changedPen, cleanPens, keepSetup, mergePens, openSetup, penIn, readItems, samePen, type SavedPen } from './readerSetup.ts';
import { landsAt } from './penDrag.ts';
import { ACCOUNT_KEY, DEFAULT_SETTINGS, SETUP_KEYS, claimSetup } from './readerSettings.ts';

const pen = (c: string, a = 1, w = 1.4): SavedPen => ({ t: 'pen', c: c as SavedPen['c'], w, a });
const RED = pen('r', 0.5), BLACK = pen('k', 0.4), BLUE = pen('b', 0.6);

// ── A pen is changed where it stands (#reader-pen-copy) ──
{
  const one = changedPen(FIRST_PENS, 1, RED);
  assert.deepEqual(one, { pens: FIRST_PENS.map((p, i) => (i === 1 ? RED : p)), at: 1 }, 'the pen in hand is the one that changes, in its own place, and no second pen is made');
  const alike = changedPen(one.pens, 0, RED);
  assert.deepEqual([alike.pens.length, alike.at], [FIRST_PENS.length, 0], 'a pen changed to be like another stays beside it: no pen goes by itself');
  assert.equal(penIn(alike.pens, 1, RED), 1, 'of two pens alike, the one that was tapped is in hand');
  assert.equal(penIn(alike.pens, 1, FIRST_PENS[2]), 2, 'another pen in hand is found by what it is');
  assert.equal(penIn(alike.pens, 99, pen('k', 0.3)), -1, 'and one that is not on the bar is not');
  assert.deepEqual(changedPen(FIRST_PENS, -1, BLUE), { pens: [...FIRST_PENS, BLUE], at: FIRST_PENS.length }, 'a pen that is not on the bar goes on it as it is changed');
  const full = Array.from({ length: PENS_MAX }, (_, i) => pen('k', 1, 0.5 + i / 10));
  assert.deepEqual(changedPen(full, -1, RED), { pens: full, at: OFF_BAR }, 'a full bar loses nothing');
  { let pens = full, at = -1, was = pen('k', 0.37); // a drag of the thickness, through every saved pen's own
    for (const next of [...full.map(p => p), pen('k', 9.9)]) { const got = changedPen(pens, penIn(pens, at, was), next); pens = got.pens; at = got.at; was = next; }
    assert.deepEqual([pens, at], [full, OFF_BAR], 'a pen off a full bar, dragged past the look of a saved one, never repaints it');
    assert.equal(penIn(full, -1, full[3]), 3, 'as a part opens, the pen in hand is found by what it is'); }
}

// ── Two lists ──
assert.deepEqual(mergePens([], [...FIRST_PENS, RED], [...FIRST_PENS, BLUE]), [...FIRST_PENS, BLUE, RED], 'never met: every pen of both, one of each');
assert.deepEqual(mergePens([RED, BLUE], [BLUE, BLACK], [BLUE, RED]), [BLUE, BLACK], 'taken off here and added here, in the other\'s order');
assert.equal(mergePens([], Array.from({ length: 20 }, (_, i) => pen('k', 1, 0.5 + i / 10)), Array.from({ length: 20 }, (_, i) => pen('r', 1, 0.5 + i / 10))).length, PENS_MAX);
// A new order (#reader-pen-order): kept against a pen merely added or taken off elsewhere; the account's when both moved pens.
assert.deepEqual(mergePens([RED, BLUE], [BLUE, RED], [RED, BLUE, BLACK]), [BLUE, RED, BLACK], 'moved here, added there');
assert.deepEqual(mergePens([RED, BLUE], [RED, BLUE, BLACK], [BLUE, RED]), [BLUE, RED, BLACK], 'added here, moved there');
assert.deepEqual(mergePens([RED, BLUE, BLACK], [BLACK, RED, BLUE], [RED, BLACK]), [BLACK, RED], 'moved here, taken off there');
assert.deepEqual(mergePens([RED, BLUE], [BLACK, RED, BLUE], [RED, BLUE, pen('g')]), [BLACK, RED, BLUE, pen('g')], 'a new pen put first here stays first');
assert.deepEqual(mergePens([RED, BLUE, BLACK], [BLUE, RED, BLACK], [BLACK, RED, BLUE]), [BLACK, RED, BLUE], 'moved on both: the account\'s');
// Two alike (#reader-pen-copy) are two: a copy made on one device is not lost, nor one of them brought back, by the other's change.
assert.deepEqual(mergePens([RED, BLUE], [RED, RED, BLUE], [RED, BLUE, BLACK]), [RED, RED, BLUE, BLACK], 'a copy here, a new pen there');
assert.deepEqual(mergePens([RED, BLUE], [RED, BLUE, BLACK], [RED, RED, BLUE]), [RED, RED, BLUE, BLACK], 'the same the other way');
assert.deepEqual(mergePens([RED, RED, BLUE], [RED, BLUE], [RED, RED, BLUE, BLACK]), [RED, BLUE, BLACK], 'one of two taken off here: one is left');
assert.deepEqual(mergePens([RED], [RED, BLACK], [RED, BLACK]), [RED, BLACK], 'the same new pen on both is one');
assert.deepEqual(mergePens([RED, BLUE], [pen('g'), BLUE], [RED, pen('y')]), [pen('g'), pen('y')], 'each changed another pen: both changes stand');
// A drag lands past half of a neighbour, and never off the row.
assert.deepEqual([[4, 4, -170], [4, 4, -150], [2, 4, 21], [2, 4, 23], [1, 4, 900], [0, 4, -900]].map(([f, l, dx]) => landsAt(f, l, dx, 44)), [0, 1, 2, 3, 4, 0]);

// ── Devices ──
const store = (init: Record<string, unknown> = {}) => {
  const m = new Map(Object.entries(init).map(([k, v]) => [`hub.partReader.${k}`, JSON.stringify(v)]));
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k),
    get: (k: string) => JSON.parse(m.get(`hub.partReader.${k}`) ?? 'null'), put: (k: string, v: unknown) => void m.set(`hub.partReader.${k}`, JSON.stringify(v)) };
};
type Store = ReturnType<typeof store>;
let clock = 1000;
const ANA = { uid: 'u-ana', email: 'ana@orchestra.test' }, BEN = { uid: 'u-ben', email: 'ben@orchestra.test' };
/** The Hub: one text an account, told to every device that is listening. */
const hub = () => {
  const docs = new Map<string, string>(), on = new Map<string, Set<(v: unknown) => void>>();
  let puts = 0;
  return { docs, get puts() { return puts; }, open(ls: Store, who = ANA, o: { online?: boolean; busy?: () => boolean; refuse?: boolean; wire?: (() => void)[] } = {}) {
    let online = o.online ?? true, slow = false, applied = 0, told: ((v: unknown) => void) | undefined;
    openSetup(ls, who);
    const subs = on.get(who.uid) ?? new Set(); on.set(who.uid, subs);
    const s = keepSetup({ ls, who, busy: o.busy ?? (() => false), apply: () => { applied++; }, now: () => ++clock,
      watch: f => { told = v => { if (online && !slow) f(v); }; subs.add(told); f(online ? docs.get(who.uid) : null); return () => subs.delete(told!); },
      put: (v, was) => { puts++; if (o.wire) return new Promise<void>((ok, no) => o.wire!.push(() => { if (docs.get(who.uid) !== was) { no(new Error('changed')); return; } docs.set(who.uid, v); subs.forEach(f => f(v)); ok(); })); if (docs.get(who.uid) !== was) return Promise.reject(new Error('changed')); if (o.refuse) { subs.forEach(f => f(docs.get(who.uid))); return Promise.reject(Object.assign(new Error('refused'), { code: 'permission-denied' })); } docs.set(who.uid, v); subs.forEach(f => f(v)); return Promise.resolve(); } });
    return { ...s, get applied() { return applied; }, slow(v: boolean) { slow = v; if (!v) told!(docs.get(who.uid)); }, net(v: boolean) { online = v; if (v) told!(docs.get(who.uid)); else { online = true; told!(null); online = false; } } };
  } };
};
const set = (ls: Store, k: string, v: Record<string, unknown>) => ls.put(k, { ...ls.get(k), ...v });

{ // The device he made them on fills the account; a clean one gets the same bar, and every setting.
  const h = hub(), ipad = store({ pens: [...FIRST_PENS, RED, BLACK], style: { pen: { c: 'b', w: 1.4, a: 0.6 } }, erase: 'part', settings: { sepia: true }, bar: { v: 1 } }), phone = store();
  h.open(ipad).stop();
  assert.deepEqual(ipad.get('pens'), [...FIRST_PENS, RED, BLACK, BLUE], 'a pen in hand that said "not saved" is kept');
  h.open(phone).stop();
  assert.deepEqual(phone.get('pens'), ipad.get('pens'));
  assert.equal(phone.get('erase'), 'part');
  assert.equal(phone.get('settings').sepia, true);
  assert.equal(phone.get('bar'), null, 'where the tools sit is the device\'s own');
  assert.ok(!('bar' in readItems(h.docs.get(ANA.uid))));
  const puts = h.puts;
  h.open(phone).stop(); h.open(ipad).stop();
  assert.equal(h.puts, puts, 'nothing changed, nothing written');
}
{ // A second device that had pens of its own: both lists. After that a pen taken off stays off.
  const h = hub(), a = store({ pens: [...FIRST_PENS, RED] }), b = store({ pens: [...FIRST_PENS, BLUE] });
  h.open(a).stop(); h.open(b).stop(); h.open(a).stop();
  assert.deepEqual(a.get('pens'), [...FIRST_PENS, RED, BLUE]);
  assert.deepEqual(b.get('pens'), a.get('pens'));
  const s = h.open(a); a.put('pens', [...FIRST_PENS, BLUE]); s.stop();
  h.open(b).stop(); h.open(a).stop();
  for (const d of [a, b]) assert.deepEqual(d.get('pens'), [...FIRST_PENS, BLUE], 'a removed pen does not come back');
  const o = h.open(b); b.put('pens', [BLUE, ...FIRST_PENS]); o.stop(); h.open(a).stop();
  assert.deepEqual(a.get('pens'), [BLUE, ...FIRST_PENS], 'a new order is a new order everywhere');
}
{ // A new order made with no signal, while another device added a pen (#reader-pen-order).
  const h = hub(), a = store(), b = store();
  h.open(a).stop(); h.open(b).stop();
  const s = h.open(a), order = [FIRST_PENS[4], ...FIRST_PENS.slice(0, 4)];
  s.net(false); a.put('pens', order); s.settle();
  const t = h.open(b); b.put('pens', [...FIRST_PENS, RED]); t.stop();
  s.net(true); s.stop(); h.open(b).stop();
  for (const d of [a, b]) assert.deepEqual(d.get('pens'), [...order, RED], 'the new order stands, with the new pen');
}
{ // Two devices with no signal change different things, and both the pens: nothing is lost.
  const h = hub(), a = store(), b = store();
  h.open(a).stop(); h.open(b).stop();
  const s = h.open(a), t = h.open(b);
  s.net(false); t.net(false);
  set(a, 'settings', { sepia: true }); a.put('pens', [...FIRST_PENS, RED]); s.settle();
  set(b, 'settings', { minis: false }); set(b, 'stampSize', { mf: 20 }); b.put('pens', [...FIRST_PENS.slice(1), BLUE]); t.settle();
  assert.equal(h.docs.size, 0, 'nothing is sent unseen');
  s.net(true); t.net(true); s.stop(); t.stop(); h.open(a).stop();
  for (const d of [a, b]) {
    assert.deepEqual({ s: d.get('settings').sepia, m: d.get('settings').minis, f: d.get('stampSize').mf }, { s: true, m: false, f: 20 });
    assert.deepEqual(d.get('pens'), [...FIRST_PENS.slice(1), RED, BLUE]);
  }
}
{ // Both write at the same moment, neither having heard of the other's: the second is not written over the first.
  const h = hub(), a = store(), b = store(), s = h.open(a), t = h.open(b);
  t.slow(true);
  a.put('pens', [...FIRST_PENS, RED]); s.settle();
  b.put('pens', [...FIRST_PENS, BLUE]); t.settle();
  assert.deepEqual(readItems(h.docs.get(ANA.uid)).pens[1], [...FIRST_PENS, RED], 'nothing is written over a copy it has not seen');
  t.slow(false); s.stop(); t.stop();
  for (const d of [a, b]) assert.deepEqual(d.get('pens'), [...FIRST_PENS, RED, BLUE]);
}
{ // The pens change again while the last change is still on its way: the answer to it is this device's own word, not another's.
  const go = (first: SavedPen[], then: SavedPen[], what: string) => {
    const h = hub(), wire: (() => void)[] = [], a = store(), s = h.open(a, ANA, { wire });
    a.put('pens', first); s.settle(); a.put('pens', then); wire.shift()!(); while (wire.length) wire.shift()!();
    assert.deepEqual(a.get('pens'), then, what); assert.deepEqual(readItems(h.docs.get(ANA.uid)).pens[1], then, what); s.stop();
  };
  go([...FIRST_PENS, RED], FIRST_PENS, 'a pen taken off meanwhile stays off');
  go([...FIRST_PENS, pen('r', 1, 2)], [...FIRST_PENS, pen('r', 1, 3)], 'a slider held still for a moment makes one pen');
  go([BLUE, RED, BLACK], [BLACK, BLUE, RED], 'a second new order stands');
}
{ // The reader closed before the answer came: a pen taken off at the next opening still stays off.
  const h = hub(), wire: (() => void)[] = [], a = store(), s = h.open(a, ANA, { wire });
  a.put('pens', [...FIRST_PENS, RED]); s.stop(); wire.shift()!(); await Promise.resolve();
  const t = h.open(a, ANA, { online: false }); a.put('pens', FIRST_PENS); t.settle(); t.net(true); t.stop();
  assert.deepEqual(a.get('pens'), FIRST_PENS);
}
{ // Two tabs on one device: what one changed is read by the other, though there is nothing to take from the Hub.
  const h = hub(), ls = store(); let busy = true;
  const s = h.open(ls), t = h.open(ls, ANA, { busy: () => busy });
  ls.put('pens', [RED]); s.settle(); t.elsewhere(); t.settle(); assert.equal(t.applied, 0, 'not under a stroke');
  busy = false; t.settle(); assert.equal(t.applied, 1); t.settle(); assert.equal(t.applied, 1);
  s.stop(); t.stop();
}
{ // The later change of one thing stands, and a device whose clock is behind still counts as later than what it changed.
  const h = hub(), a = store(), b = store();
  const s = h.open(a); a.put('erase', 'part'); s.stop();
  h.open(b).stop(); clock -= 500;
  const t = h.open(b); b.put('erase', 'whole'); t.stop(); clock += 500; h.open(a).stop();
  assert.equal(a.get('erase'), 'whole');
}
{ // A stroke in hand, or concert mode: nothing on screen moves until it is over.
  const h = hub(), a = store(), b = store();
  let busy = true;
  const s = h.open(a, ANA, { busy: () => busy }), t = h.open(b);
  b.put('pens', [...FIRST_PENS, RED]); t.settle();
  assert.equal(a.get('pens'), null); assert.equal(s.applied, 0);
  busy = false; s.settle();
  assert.deepEqual(a.get('pens'), [...FIRST_PENS, RED]); assert.equal(s.applied, 1);
  s.stop(); t.stop();
}
{ // A setting the app has just brought. Here it stands at its default, and nobody chose that: what another device chose stays.
  const h = hub(), a = store(), b = store(), old = { ...DEFAULT_SETTINGS } as Record<string, unknown>;
  h.open(a).stop();
  const rec = JSON.parse(a.getItem(ACCOUNT_KEY)!); delete rec.at['settings.scrollMark']; a.setItem(ACCOUNT_KEY, JSON.stringify(rec)); // as an app without it left it
  const s = h.open(b); b.put('settings', { ...DEFAULT_SETTINGS, scrollMark: false }); s.settle(); s.stop();
  a.put('settings', { ...DEFAULT_SETTINGS, anim: false });
  h.open(a).stop();
  assert.deepEqual([a.get('settings').scrollMark, a.get('settings').anim], [false, false]);
  assert.equal(readItems(h.docs.get(ANA.uid))['settings.scrollMark'][1], false);
  // And an older app, opened once more, writes the settings without it: it is put back.
  delete old.scrollMark; a.put('settings', { ...old, anim: false });
  const t = h.open(a); assert.equal(a.get('settings').scrollMark, false); t.settle(); t.stop();
  assert.equal(readItems(h.docs.get(ANA.uid))['settings.scrollMark'][1], false, 'and stays so for the account');
  // Chosen by hand as the very first thing, it counts.
  const c = store(); h.open(c, BEN).stop(); const own = JSON.parse(c.getItem(ACCOUNT_KEY)!); delete own.at['settings.scrollMark']; c.setItem(ACCOUNT_KEY, JSON.stringify(own));
  c.put('settings', { ...DEFAULT_SETTINGS, scrollMark: false }); h.open(c, BEN).stop();
  assert.equal(readItems(h.docs.get(BEN.uid))['settings.scrollMark'][1], false);
}
{ // The shapes' own look (#reader-shape-look) came later than the tools': at its start here, it does not cover the one chosen on another device.
  const h = hub(), a = store(), b = store(), start = { c: 'k', w: 1.4, a: 1 }, chosen = { c: 'r', w: 4, a: 1 };
  h.open(a).stop();
  const rec = JSON.parse(a.getItem(ACCOUNT_KEY)!); delete rec.at['style.sh']; a.setItem(ACCOUNT_KEY, JSON.stringify(rec));
  const s = h.open(b); b.put('style', { sh: chosen }); s.settle(); s.stop();
  a.put('style', { pen: { c: 'b', w: 2, a: 1 }, sh: start });
  h.open(a).stop();
  assert.deepEqual([a.get('style').sh, a.get('style').pen.c], [chosen, 'b']);
  // An older copy of the app writes the tools it knows and drops the shapes' look: it is put back, never sent as black.
  const c = h.open(a); a.put('style', { pen: { c: 'g', w: 2, a: 1 } }); c.settle(); c.stop();
  h.open(a).stop();
  assert.deepEqual([a.get('style').sh, a.get('style').pen.c], [chosen, 'g'], 'a look an older app dropped is put back');
}
{ // A Hub that refuses is asked once, not round and round; the change is still there for the next opening.
  const h = hub(), a = store(), s = h.open(a, ANA, { refuse: true });
  a.put('pens', [RED]); s.settle(); s.settle();
  assert.equal(h.puts, 1); s.stop();
  h.open(a).stop();
  assert.deepEqual(readItems(h.docs.get(ANA.uid)).pens[1], [RED]);
}
{ // The metronome, the tuner and the A follow the account too (#reader-tool-settings), one setting at a time.
  const h = hub(), a = store(), b = store({ metro: { bpm: 200, beats: 3 }, a4: 415 }), old = store({ metro: { bpm: 99 }, a4: 432 });
  for (const d of [a, b, old]) h.open(d, ANA, { online: false }).stop(); // each has a record, as a device has had since the pens
  a.put('metro', { bpm: 72, beats: 4 }); a.put('tuner', { shift: 2 }); a.put('a4', 442);
  h.open(a).stop();
  const s = h.open(b);
  assert.deepEqual([b.get('metro'), b.get('tuner'), b.get('a4')], [{ bpm: 72, beats: 4 }, { shift: 2 }, 442]);
  b.put('metro', { bpm: 60, beats: 4 }); s.settle(); s.stop();
  h.open(a).stop();
  assert.deepEqual(a.get('metro'), { bpm: 60, beats: 4 }, 'a later change reaches the other device');
  h.open(old).stop();
  assert.deepEqual([old.get('metro').bpm, old.get('a4')], [60, 442], 'what an old device had covers nothing');
  assert.equal(readItems(h.docs.get(ANA.uid))['metro.bpm'][1], 60);
}
{ // One kept on a device before these followed the account, with a record already: it does not cover what another chose since.
  const h = hub(), a = store(), b = store();
  h.open(a).stop(); h.open(b).stop();
  a.put('a4', 442); h.open(a).stop();
  b.put('a4', 415); b.put('metro', { bpm: 200 }); // as an app without the sync left them: on the device, not in its record
  const rec = b.get('account'); delete rec.v; b.put('account', rec);
  h.open(b).stop();
  assert.equal(b.get('a4'), 442);
  assert.equal(b.get('metro').bpm, 200, 'and what only it has goes up');
  assert.equal(readItems(h.docs.get(ANA.uid))['metro.bpm'][1], 200);
}
{ // Two devices from before, each with a whole card kept though one thing was touched: neither's untouched settings cover the other's.
  const whole = { bpm: 60, beats: 4, sub: 1, vol: 7 }, pipe = { shift: 0, ref: 69, acc: 5, tone: 'sine' };
  for (const phoneFirst of [true, false]) {
    const h = hub(), phone = store(), ipad = store();
    for (const d of [phone, ipad]) { h.open(d, ANA, { online: false }).stop(); const rec = d.get('account'); delete rec.v; d.put('account', rec); }
    phone.put('metro', { ...whole, vol: 4 }); phone.put('tuner', { ...pipe, tone: 'square' });
    ipad.put('metro', { ...whole, bpm: 132, beats: 3 }); ipad.put('tuner', { ...pipe, shift: 2 });
    for (const d of phoneFirst ? [phone, ipad, phone] : [ipad, phone, ipad]) h.open(d).stop();
    for (const d of [phone, ipad]) assert.deepEqual([d.get('metro'), d.get('tuner')], [{ bpm: 132, beats: 3, sub: 1, vol: 4 }, { shift: 2, ref: 69, acc: 5, tone: 'square' }], `phone first: ${phoneFirst}`);
  }
}
{ // A record from before: an old app had noted another device's tempo without putting it here. That copy covers nothing.
  const h = hub(), a = store(), b = store();
  h.open(a).stop(); h.open(b).stop();
  a.put('metro', { bpm: 72, sub: 2 }); h.open(a).stop();
  const rec = b.get('account');
  delete rec.v;
  rec.at['metro.bpm'] = readItems(h.docs.get(ANA.uid))['metro.bpm'];
  b.put('account', rec); b.put('metro', { bpm: 120 });
  h.open(b).stop();
  assert.deepEqual([b.get('metro'), b.get('account').v], [{ bpm: 72, sub: 2 }, 2], 'the account\'s choice stands');
  h.open(a).stop();
  assert.equal(a.get('metro').bpm, 72);
}
{ // Another person on the same device sees none of it, and hands none of it on. The first one's comes back with them.
  const h = hub(), ls = store({ pens: [...FIRST_PENS, RED] });
  h.open(ls).stop();
  claimSetup(ls, BEN);
  for (const k of [...SETUP_KEYS.whole, ...SETUP_KEYS.split]) assert.equal(ls.get(k), null, k);
  h.open(ls, BEN).stop();
  assert.ok(!h.docs.has(BEN.uid), 'nothing of the last person\'s is sent as theirs');
  assert.ok(!ls.getItem(ACCOUNT_KEY)!.includes('@'), 'no address is left on the device');
  h.open(ls, ANA).stop();
  assert.deepEqual(ls.get('pens'), [...FIRST_PENS, RED]);
  claimSetup(ls, { uid: 'u-ana-2', email: 'Ana@orchestra.test' });
  assert.deepEqual(ls.get('pens'), [...FIRST_PENS, RED], 'the same person under a new account id keeps theirs');
}
// What the account holds is never trusted to be well made.
assert.deepEqual(readItems('{"pens":[5,[]],"erase":"part","shape":[0,"line"],"x":[1,null]}'), { pens: [5, []] });
for (const bad of [undefined, null, 5, '[', '[]', '"x"']) assert.deepEqual(readItems(bad), {});
assert.deepEqual(cleanPens([{ t: 'pen', c: 'javascript:1', w: 1, a: 1 }, { t: 'st', c: 'k', w: 1, a: 1 }, null, RED]), [RED]);
assert.ok(samePen(pen('k'), pen('k')) && SETTLE_MS < 2000);

// ── One reader behind every door, and every key of it sorted ──
const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');
const R = read('./PartReader.tsx');
assert.match(R, /const \[account\] = useState\(\(\) => \{ const who = setupAccount\(\);/, 'whose setup: the sign-in account, not the marks\' owner');
assert.ok(R.indexOf('openSetup(localStorage, who)') < R.indexOf('useState<SavedPen[]>(keptPens)'), 'claimed before anything is read');
assert.match(R, /setup\.current\?\.changed\(\); \}, \[styles, pens, recentColors, eraseMode, shape, stampSizes, favs, recent, rs\]\)/, 'every part of the setup is sent when it changes');
assert.match(R, /addEventListener\('storage', tab\)/, 'another tab is heard');
assert.match(R, /changedPen\(pens, tool !== t && fresh \? -1 : tool !== t && v\.c \? pens\.findIndex\(p => samePen\(p, next\)\) : penIn\(pens, penPick, was\), next\)/, 'the pen in hand changes where it stands; a colour taken with the eraser in hand repaints no pen');
assert.match(R, /<button key=\{i\} ref=\{on \? inRow : undefined\}/, 'the row scrolls to the pen in hand');
assert.match(R, /setupBusy = useEffectEvent\(\(\) => concert \|\| !!gesture\.current \|\| !!penRowRef\.current\?\.hasAttribute\('data-moving'\)\)/);
for (const door of ['../repertoire/RepertoireManager.tsx', './MemberApp.tsx', './Library.tsx']) assert.match(read(door), /import\('(\.\.\/member|\.)\/PartReader'\)/, `${door} opens the one reader`);
/** This device's alone, on purpose. A new key goes here or in SETUP_KEYS. */
const DEVICE = ['bar', 'half', 'pace', 'hinted', 'markTip', 'open', 'piano', 'size', 'tube', 'account'];
const src = ['PartReader.tsx', 'ReaderTools.tsx', 'ReaderYouTube.tsx', 'readerSettings.ts'].map(f => read(`./${f}`)).join('\n');
for (const [, k] of src.matchAll(/'hub\.partReader\.(\w+)'/g)) assert.ok([...DEVICE, ...SETUP_KEYS.whole, ...SETUP_KEYS.split].includes(k as never), `hub.partReader.${k}: say whether it follows the account (SETUP_KEYS) or stays on the device`);
const T = read('./ReaderTools.tsx'), Pn = read('./ReaderPiano.tsx');
assert.doesNotMatch(T, /keepNumber\((METRO|TUNER)_KEY/, 'a card keeps only what was chosen, so an untouched setting never covers the account\'s');
assert.match(T, /keepChosen\(METRO_KEY,[\s\S]*keepChosen\(TUNER_KEY, p\)/);
for (const src of [T, Pn]) assert.match(src, /keptWritten\(\); \};/, 'a card says when it kept something, so it is sent');
assert.match(R, /window\.addEventListener\(KEPT_EVENT, wrote\);/);
assert.equal(T.split('useKeptAgain(() =>').length + Pn.split('useKeptAgain(() =>').length, 5, 'the metronome, the tuner and the piano read again what another device sent');
assert.match(read('../components/AuthGate.tsx'), /if \(u\) claimSetupHere\(u\);/, 'the last person\'s setup goes as another signs in');

console.log('readerSetup: all checks pass');
