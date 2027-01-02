/**
 * A player's own layers (#reader-own-layers): what the list holds, that no
 * change to it can lose a layer or its marks, and that the card, the copies
 * and the clean-up all know of them. Run:
 *   node --experimental-strip-types src/director/member/ownLayers.selfcheck.ts
 */
import { readFileSync } from 'node:fs';
import { alphaOf, makeStroke, markKey } from './markings.ts';
import { draftPath, grayed } from './layers.ts';
import { FIRST, FIRST_NAME, MAX_EVER, MAX_OWN, addOwn, dropOwn, goneOwn, hideOwn, liveOwn, mergeOwn, moveOwn, newLayerId, ownFull, ownPath, putBackOwn, readOwn, renameOwn, type OwnPatch } from './ownLayers.ts';

let failures = 0;
const check = (c: unknown, m: string) => { if (!c) { failures++; console.error(`  ✗ ${m}`); } };
const names = (v: unknown) => liveOwn(readOwn(v)).map(l => l.name).join();
/** What the Hub holds after each patch, saved in turn. A refused change (null) fails here. */
const saved = (v: unknown, ...ps: (OwnPatch | null)[]) => ps.reduce<unknown>((s, p) => { check(p && Object.keys(p).length > 0, 'a change that is saved is never an empty patch: a merge of one would empty the list'); return p ? mergeOwn(s, p) : s; }, v);
const A = 'aaaaaaaa', B = 'bbbbbbbb';

// ── The marks a player always had are the first layer, where they always were ──
check(ownPath('a/b.pdf', FIRST) === 'a/b.pdf', 'the first layer is the part\'s own path: nothing is moved');
check(new Set(await Promise.all([ownPath('a/b.pdf', FIRST), ownPath('a/b.pdf', A), ownPath('a/b.pdf', B), draftPath('a/b.pdf', 'o'), draftPath('a/b.pdf', 's')].map(markKey))).size === 5, 'every layer and every draft has a key of its own');
for (const none of [undefined, null, 'x', [], {}, { [FIRST]: 'x' }]) {
  const l = readOwn(none);
  check(l.length === 1 && l[0].id === FIRST && l[0].name === FIRST_NAME && !l[0].hidden && !l[0].gone, 'with no list, or a broken one, there is the first layer, shown');
}
check(liveOwn(readOwn({ [A]: { n: 'Bowings', o: 1 } })).map(l => l.name).join() === `Bowings,${FIRST_NAME}` && readOwn({ [FIRST]: { h: true, n: 'Mine' } })[0].hidden, 'the list is read top first, and the first layer is renamed and hidden like any');
check(dropOwn(FIRST, 5) === null && !readOwn({ [FIRST]: { x: 5 } })[0].gone, 'the first layer is never deleted, whatever the settings say');

// ── Changes ──
{
  let v = saved({}, addOwn(readOwn({}), A, '  Bowings   for  Friday '));
  check(names(v) === `Bowings for Friday,${FIRST_NAME}`, 'a new layer goes on top, its name cleaned');
  v = saved(v, addOwn(readOwn(v), B, '   '));
  check(names(v) === `Layer,Bowings for Friday,${FIRST_NAME}`, 'with no name it is "Layer"');
  const cut = readOwn(addOwn(readOwn({}), A, `${'x'.repeat(39)}🎻🎻`))[0].name;
  check(cut === `${'x'.repeat(39)}🎻` && readOwn(addOwn(readOwn({}), A, 'a\ud83c'))[0].name === 'a', 'a long name is cut by whole characters');
  check(addOwn(readOwn(v), A, 'Again') === null, 'an id in use is never taken twice');
  v = saved(v, moveOwn(readOwn(v), FIRST, -1));
  check(names(v) === `Layer,${FIRST_NAME},Bowings for Friday`, 'a layer moves one place, the first one too');
  check(moveOwn(readOwn(v), B, -1) === null && moveOwn(readOwn(v), A, 1) === null && moveOwn(readOwn(v), 'zzzzzzzz', 1) === null, 'no further than the ends');
  v = saved(v, renameOwn(readOwn(v), B, 'Breaths'), hideOwn(B, true));
  check(readOwn(v)[0].name === 'Breaths' && readOwn(v)[0].hidden, 'a layer is renamed and hidden');
  check(renameOwn(readOwn(v), B, ' ') === null && renameOwn(readOwn(v), B, 'Breaths') === null, 'no name, or the same one, changes nothing');
  v = saved(v, dropOwn(B, 100), dropOwn(A, 200));
  check(names(v) === FIRST_NAME && goneOwn(readOwn(v)).map(l => l.id).join() === `${A},${B}`, 'deleted layers are out of the list and can be named, the latest first');
  v = saved(v, putBackOwn(readOwn(v), B));
  check(names(v) === `Breaths,${FIRST_NAME}` && !readOwn(v)[0].hidden, 'Put back brings one back where it was, shown');
  check(readOwn(saved(saved(v, dropOwn(B, 300)), putBackOwn(readOwn(v), B, true)))[0].hidden, 'Undo brings a hidden layer back hidden');
}

// ── Two devices with no signal: neither one's layer is lost ──
{
  const both = saved({}, addOwn(readOwn({}), A, 'iPad'), addOwn(readOwn({}), B, 'Phone'));
  check(liveOwn(readOwn(both)).length === 3, 'a layer added on each of two devices: both are there');
  const mixed = saved(both, renameOwn(readOwn(both), A, 'Mine'), hideOwn(A, true));
  check(readOwn(mixed).some(l => l.id === A && l.name === 'Mine' && l.hidden), 'a name from one and an eye from the other both stand');
}

// ── The most there can be ──
{
  let v: unknown = {};
  while (!ownFull(readOwn(v))) v = saved(v, addOwn(readOwn(v), newLayerId(), 'x'));
  check(liveOwn(readOwn(v)).length === MAX_OWN && addOwn(readOwn(v), A, 'x') === null, 'a part holds so many and no more');
  const [top] = readOwn(v);
  v = saved(v, dropOwn(top.id, 1), addOwn(readOwn(mergeOwn(v, { [top.id]: { x: 1 } })), A, 'x'));
  check(putBackOwn(readOwn(v), top.id) === null, 'Put back is refused when the part is full');
  check(liveOwn(readOwn(mergeOwn(v, { [B]: { n: 'from another device', o: 99 } }))).length === MAX_OWN + 1, 'one too many from another device is shown, never hidden');
  const many = Object.fromEntries(Array.from({ length: MAX_EVER }, (_, i) => [String(i).padStart(8, '0'), { n: 'x', x: 1 }]));
  check(addOwn(readOwn(many), A, 'x') === null, 'no more are ever made than the Hub clears away');
}
check(Array.from({ length: 200 }, newLayerId).every(id => readOwn({ [id]: {} }).length === 2), 'every id that is made is one that is read');
check(readOwn({ constructor: {}, toString: {}, 'a/b': {}, [A]: { n: 7, o: 'x', h: 1, x: -4 } }).length === 2, 'a key that is no id is passed over, and a broken field reads as nothing');

// ── Gray: a mark is not changed by being shown gray ──
{
  const pen = makeStroke('pen', 'r', [1, 1, 9, 9], 1), before = JSON.stringify(pen), g = grayed(pen), wo = makeStroke('wo', 'k', [1, 1, 9, 9], 1);
  check(JSON.stringify(pen) === before && g.pts === pen.pts && alphaOf(g) < alphaOf(pen) && alphaOf(g) > 0.3, 'gray is a copy, see-through, and the mark itself is as it was');
  const im = { ...wo, tool: 'im' } as typeof wo;
  check(grayed(wo) === wo && grayed(im) === im, 'white-out and a picture still cover what is under them');
}

// ── The card in the reader (the rest is in scripts/reader-layers.browser-check.mjs, run by hand) ──
{
  const read = (f: string) => readFileSync(new URL(f, import.meta.url), 'utf8'), css = read('./layersCard.css');
  check(/if \(sheet === 'layers' && !at\.closest\('\.dir-layers, \.dir-part-reader-layerbtn, \.dir-part-reader-duo'\)\) \{ setSheet\(null\); panel\.current\?\.focus/.test(read('./PartReader.tsx')),
    'a tap outside the card shuts it');
  const reader = read('./PartReader.tsx');
  check(/if \(hidden\.has\(ref\.path\)\) return \[\];/.test(reader) && /if \(Object\.values\(patch\)\.some\(l => l\?\.h\)\) setHeld\(null\);/.test(reader), 'nothing on a hidden layer is drawn, rubbed out, held or cleared');
  check(/if \(home && hid\) \{ saveOwn\(home\.path, hideOwn\(hid\.id, false\)\);/.test(reader.slice(reader.indexOf('  const send = ('), reader.indexOf('  const remember = ('))), 'a write on a hidden layer shows it again: every write goes through send');
  check(/keys\.current\.set\(space, await markKey\(space\)\);[^\n]*\n[^\n]*if \(ownRaw\.current\.get\(path\) !== raw\) return;[^\n]*\n[\s\S]{0,60}?setOwns\(/.test(reader), 'a layer takes the pen only once it has somewhere to keep a mark');
  check(/r\?\.path === homeOf\(g\.on\.ref\.path\)\?\.path/.test(reader) && !/pageRef\([^\n]*=== (g\.on|on|u)\.ref\.path/.test(reader), 'a snippet finds its page from any own layer');
  check(/if \(!ownOffs\.current\.has\(space\)\) ownOffs\.current\.set\(space,\s*watchMarks\(/.test(reader) && !/ownOffs\.current\.delete/.test(reader), 'every own layer is listened to, and a change to the list stops no listener: with no signal a new one is empty');
  check(/setOwnAt\(m => new Map\(m\)\.set\(onPart, ownIdOn\(onPart\)\)\);\s*setHeld\(null\);[^\n]*\n\s*if \(draw && target === 'mine'\) setInkNote\(`“\$\{lost\.name\}” was deleted/.test(reader), 'deleted under a pen that is on a shared layer: no word of it, and Undo stays for what is elsewhere');
  check(/if \(patch\[FIRST\]\?\.h\) early\.current\.delete\(path\);/.test(reader) && /setInkNote\(n => \(!draw && n !== STOP_FIRST && liesOver\(n\) \? n : ''\)\);/.test(reader), 'the first layer hidden on purpose stays hidden, and a first line that shows a layer again says so');
  check(/if \(home && !listed\.current\.has\(home\.path\)\) early\.current\.add\(home\.path\);/.test(reader) && /if \(early\.current\.delete\(path\) && first\?\.hidden\) \{ saveOwn\(path, hideOwn\(FIRST, false\)\);/.test(reader), 'a line written before the list came is never left unseen');
  check(/const next = \(\) => \{ const i = shownStep\(from\); return i < 0 \? undefined : from\.splice\(i, 1\)\[0\]\.filter\(w => !goneOn\(w\.path\)\); \};\s*let back = next\(\);\s*while \(back && !back\.length\) back = next\(\);/.test(reader), 'Undo changes nothing on a deleted layer, and still undoes the rest of that step');
  check(/if \(!draw\) setOwnAt\(new Map\(paths\.filter\(p => listed\.current\.has\(p\)\)\.map\(p => \[p, ownIdOn\(p\)\]\)\)\);/.test(reader) && /if \(pen === 'mine'\) setOwnAt\(m => new Map\(m\)\.set\(onPart, ownId\)\);\s*else if \(patch\[ownAt\.get\(onPart\) \?\? ''\]\?\.h\)/.test(reader), 'as marking opens every part of a book has its layer settled, so no eye moves the pen');
  check(/store\.current\.set\(space, pages\); if \(own\) onOwn\(\); else onMarks\(same\); \}/.test(reader), 'what is held on an added layer follows a write made here, as on the first');
  check(/const dead = goneOn\(ref\.path\);\s*if \(dead\) setInkNote\(/.test(reader), 'a line that landed on a layer deleted meanwhile says where it is');
  check(/&& known\) void takeOwn\(/.test(reader) && /snap\.exists\(\) \|\| !snap\.metadata\.fromCache/.test(readFileSync(new URL('./markStore.ts', import.meta.url), 'utf8')), 'no settings on this device and no signal is not an empty list');
  check((reader.match(/writeOwn\(/g) ?? []).length === 1 && !/savePrefs\([^\n]*own/.test(reader), 'the list is saved in one place, as a patch');
  check(/list: ownRefs\(ref\)\.reverse\(\)\.flatMap\(on => strokesOn\(on\)/.test(reader), 'the screen, Save and Print draw every layer that shows, the lowest first');
  check(/if \(!__ORG_STANDALONE__ && known\) void takeOwn\(/.test(reader) && /mayAdd=\{WRITES && onPart && !__ORG_STANDALONE__ \?/.test(reader), 'the standalone reader has no layers: its export reads the first alone');
  check(/Hidden layers and your layers’ names are not sent\./.test(read('./LibrarySend.tsx')), 'Send my marks too says what stays behind');
  check(/const openPage = [^\n]*else giveBack\(el\); \};/.test(read('./LayersCard.tsx')), 'a tap on a gear leaves the keys with the reader, or Escape shuts the part');
  check(/\[data-page\] \.dir-layers-page \{ visibility: inherit;/.test(css), 'a layer\'s page hides with its card while the tools are dragged');
  check(/li\[data-on\] > \.dir-layers-name > svg \{ color: inherit !important; \}/.test(css), 'the shape of a shared layer is seen on the blue row');
  check(/attributeFilter: \[[^\]]*'data-open'/.test(read('./ReaderYouTube.tsx')), 'the YouTube window hears the card open: it is always mounted');
}

// ── Everything that knows a part's marks knows these too ──
{
  const src = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');
  const lib = src('../../../functions/src/memberLibrary.ts'), store = src('./markStore.ts'), print = src('../../../functions/src/sectionPrint.ts'), card = src('./LayersCard.tsx');
  const goneFn = lib.slice(lib.indexOf('export async function gone('), lib.indexOf('await ref.delete();'));
  check(/for \(const l of \(await ownLayers\(db, owner, path\)\)/.test(goneFn) && /ownPath\(path, l\.id\)/.test(goneFn) && goneFn.indexOf('ownPath(path, l.id)') < goneFn.indexOf('recursiveDelete(marksRef(db, owner, path))'), 'a deleted piece takes its layers with it, and they go before the list that names them');
  const take = lib.slice(lib.indexOf('if (offer.marks === true)'), lib.indexOf('await gone(db, bucket, caller.owner, got.fileId);'));
  check(/const shownLayers = [^\n]*liveOwn\([^\n]*filter\(l => !l\.hidden\)/.test(lib) && /\(await shownLayers\(db, from, srcPath\)\)\.filter\(l => sent\.includes\(l\.id\)\)/.test(take) && !/l\.name/.test(take), 'a sent piece carries no hidden or deleted layer, and no layer\'s name');
  check(take.indexOf('prefs: { own:') > 0 && take.indexOf('prefs: { own:') < take.indexOf("collection('pages').doc(p.id).set("), 'the recipient\'s list is written before any mark on the layer');
  check(/liveOwn\(readOwn\(part\.get\('prefs\.own'\)\)\)/.test(store.slice(store.indexOf('export async function primeMarks'))), 'the offline copy takes every layer');
  const prime = store.slice(store.indexOf('export async function primeMarks'));
  check(/read\(await markKey\(ownPath\(path, l\.id\)\)\)/.test(prime), '...each from its own place');
  check(/setDoc\(doc\(db, path, key\), data, \{ merge: true \}\)/.test(store.slice(store.indexOf('export function writePrefs'), store.indexOf('export function writeOwn'))) && /writePrefs\(ownerId, key, partPath, \{ own: patch \}\)/.test(store), 'the list is saved merged, never whole');
  check(/if \(Object\.keys\(patch\)\.length\) writePrefs\(/.test(store), 'an empty patch is never saved');
  check(/const shownLayers = [^\n]*\.slice\(-MAX_OWN\)\.reverse\(\)/.test(lib), 'a sent piece carries no more layers than a part may have');
  check(!/markings\/|ownLayers/.test(print.replace(/^\s*(\*|\/\/).*$/gm, '').replace(/from '[^']*'/g, '')), 'the office\'s batch print never reads a person\'s own marks');
  check(!/firebase|markStore|writeMarks|writePrefs/.test(card), 'the card saves nothing itself');
}

if (failures) { console.error(`ownLayers.selfcheck: ${failures} failed`); process.exit(1); }
console.log('ownLayers.selfcheck: all pass');
