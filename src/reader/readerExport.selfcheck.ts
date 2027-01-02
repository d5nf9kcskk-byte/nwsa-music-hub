/**
 * The standalone reader's account page (docs/fair-copy/reader-standalone.md):
 * "Export everything" (exportPlan.ts, zip.ts: a ZIP read back here, byte for
 * byte), the privacy page's words (a draft until Grant approves them), and
 * Delete my account asking first. Pure: imports only pure modules.
 *
 *   node --experimental-strip-types src/reader/readerExport.selfcheck.ts
 */
import { readFileSync } from 'node:fs';
import { EXPORT_PART_BYTES, audioExt, exportFiles, exportParts, fileNames, manifest, type ManifestPiece } from './exportPlan.ts';
import { crc32, zipParts } from './zip.ts';
import { DRAFT_NOTE, PRIVACY, PRIVACY_APPROVED, privacyText } from './readerPrivacy.ts';

let failed = 0;
const check = (ok: boolean, label: string) => { if (!ok) { failed++; console.log(`  ✗ ${label}`); } };
const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

// ── 1. The ZIP, read back ──
check(crc32(new TextEncoder().encode('123456789')) === 0xCBF43926, 'CRC-32 is the standard one');
const files = [
  { name: 'library.json', bytes: new TextEncoder().encode('{"a":1}') },
  { name: 'music/Élégie (2).pdf', bytes: Uint8Array.from({ length: 70_000 }, (_, i) => (i * 7) & 0xff) },
  { name: 'empty.txt', bytes: new Uint8Array(0) },
];
const zip = (() => { const parts = zipParts(files); const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of parts) { out.set(p, at); at += p.length; } return out; })();
{
  const v = new DataView(zip.buffer);
  const end = zip.length - 22;
  check(v.getUint32(end, true) === 0x06054B50 && v.getUint16(end + 10, true) === files.length, 'the end record is where a reader looks, and counts every file');
  let c = v.getUint32(end + 16, true);
  const dec = new TextDecoder();
  for (const f of files) {
    check(v.getUint32(c, true) === 0x02014B50, `${f.name}: central record`);
    const nameLen = v.getUint16(c + 28, true), local = v.getUint32(c + 42, true);
    check(dec.decode(zip.subarray(c + 46, c + 46 + nameLen)) === f.name && (v.getUint16(c + 8, true) & 0x0800) !== 0, `${f.name}: its name, marked UTF-8`);
    check(v.getUint16(c + 14, true) !== 0, `${f.name}: a real date (a zero date is none)`);
    check(v.getUint32(local, true) === 0x04034B50 && v.getUint16(local + 8, true) === 0, `${f.name}: local header, stored as it is`);
    const lnl = v.getUint16(local + 26, true), size = v.getUint32(local + 18, true);
    const data = zip.subarray(local + 30 + lnl, local + 30 + lnl + size);
    check(size === f.bytes.length && data.every((b, i) => b === f.bytes[i]), `${f.name}: its bytes, whole`);
    check(v.getUint32(c + 16, true) === crc32(f.bytes) && v.getUint32(local + 14, true) === crc32(f.bytes), `${f.name}: its CRC, in both records`);
    c += 46 + nameLen;
  }
}

// ── 2. Parts a phone can hold ──
const piece = (id: string, size: number, audio = 0): ManifestPiece => ({ id, title: id, size, audio, composer: '', tags: [], at: 0, marks: { settings: null, pages: {} } });
const MB = 1024 * 1024;
const many = [piece('a', 100 * MB), piece('b', 100 * MB, 20 * MB), piece('c', 200 * MB), piece('d', 10 * MB), piece('e', 300 * MB), piece('f', 1)];
const parts = exportParts(many);
check(parts.flat().map(p => p.id).join() === many.map(p => p.id).join(), 'every piece in exactly one part, in order');
check(parts.every(p => p.length === 1 || p.reduce((n, x) => n + x.size + (x.audio ?? 0), 0) <= EXPORT_PART_BYTES), 'a part is at most the limit, unless one piece alone is larger');
check(EXPORT_PART_BYTES <= 250 * MB, 'a part is small enough for a phone to make in memory');
check(exportParts([]).length === 1 && exportParts([]).flat().length === 0, 'an empty library is one part, with the list alone');
{
  const at = exportParts([piece('x', 200 * MB, 25 * MB), piece('y', 25 * MB)]);
  check(at.length === 1, 'a 200 MB piece with its 25 MB recording, and one more of 25 MB, fit one part to the byte');
  check(exportParts([piece('x', 200 * MB, 25 * MB), piece('y', 25 * MB + 1)]).length === 2, 'one byte more starts a second part');
}

// ── 3. Names every computer takes ──
const names = fileNames(['Sonata: "No. 1"', 'sonata: "no. 1"', '..hidden', '', 'a/b\\c', 'x'.repeat(150), 'Tab\there'], 'pdf');
check(names[0] === 'Sonata No. 1.pdf', `unsafe marks become spaces (${names[0]})`);
check(names[1].endsWith('(2).pdf'), 'the same name twice, whatever the case, is numbered');
check(names[2] === 'hidden.pdf' && names[3] === 'Untitled.pdf' && names[4] === 'a b c.pdf', 'no hidden file, no empty name, no folders');
check(names[5].length <= 104 && names[6] === 'Tab here.pdf', 'long names are cut; control characters go');
{
  const again = fileNames(['Prelude', 'Prelude', 'Prelude (2)', 'PRELUDE'], 'pdf');
  check(new Set(again.map(n => n.toLowerCase())).size === 4, `no two files share a name, numbered ones included (${again.join(', ')})`);
  const odd = fileNames(['CON', 'lpt1', '. spaced', `${'x'.repeat(99)}🎻🎻`, 'end.'], 'pdf');
  check(odd[0] === 'CON piece.pdf' && odd[1] === 'lpt1 piece.pdf', 'a name Windows keeps for a device is not used');
  check(odd[2] === 'spaced.pdf' && odd[4] === 'end.pdf', 'no name starts with a space or ends with a dot');
  check(!odd[3].includes('\uFFFD') && odd[3] === `${'x'.repeat(99)}🎻.pdf`, 'a cut never splits a character in two');
}
check(audioExt('audio/mpeg') === 'mp3' && audioExt('audio/wav') === 'wav' && audioExt('audio/mp4') === 'm4a', 'a recording keeps its own kind of file');
{
  const ps = [piece('p1', 5, 3), piece('p2', 5)];
  ps[0].audioType = 'audio/mpeg';
  ps[0].title = 'Prelude'; ps[1].title = 'Prelude';
  const where = exportFiles(ps);
  check(where.get('p1')!.pdf === 'music/Prelude.pdf' && where.get('p1')!.audio === 'recordings/Prelude.mp3' && where.get('p2')!.pdf === 'music/Prelude (2).pdf' && !where.get('p2')!.audio,
    'pieces go in music/, recordings beside them in recordings/, same name');
  const m = JSON.parse(manifest('me@example.test', ps, [{ name: 'Recital', ids: ['p2', 'gone', 'p1'] }], Date.UTC(2027, 0, 2)));
  check(m.exportedAt === '2027-01-02T00:00:00.000Z' && m.account === 'me@example.test' && m.pieces.length === 2, 'the list names when and whose');
  check(JSON.stringify(m.setlists) === JSON.stringify([{ name: 'Recital', pieces: ['music/Prelude (2).pdf', 'music/Prelude.pdf'] }]), 'a setlist names its pieces by their file, in order, a deleted one left out');
}

// ── 4. The privacy page: a draft until Grant approves it ──
const page = read('src/reader/PrivacyPage.tsx');
check(/\{!PRIVACY_APPROVED && <p role="note" className="reader-draft">\{DRAFT_NOTE\}<\/p>\}/.test(page), 'while not approved, the page says it is a draft, in plain sight');
check(typeof PRIVACY_APPROVED === 'boolean' && /^Draft:/.test(DRAFT_NOTE), 'the approval is one switch, and the note starts "Draft:"');
const words = JSON.stringify(PRIVACY);
check(!/\bHub\b/.test(words) && !words.includes('\u2014'), 'no Hub and no long dash in the words');
for (const must of ['Export everything', 'Delete my account', 'Sign out removes', 'microphone', 'No advertising', '{contact}'])
  check(words.includes(must), `the words cover "${must}"`);
check(privacyText('App', 'a@b.example').every(s => s.lines.every(l => !l.includes('{'))), 'the name and address are put in everywhere');
const app = read('src/reader/ReaderApp.tsx');
check(/const ON_PRIVACY = \/\\\/privacy\\\/\?\$\/\.test\(window\.location\.pathname\);/.test(app) && /\{ON_PRIVACY \? \(\s*<Suspense fallback=\{null\}><PrivacyPage \/><\/Suspense>/.test(app),
  'the page is at /privacy, open signed in or not');

// ── 5. Delete my account asks first, then clears the device ──
const panel = read('src/reader/AccountPanel.tsx');
check(/if \(!\(await ask\(DELETE_QUESTION, 'Delete my account'\)\)\) return;[\s\S]{0,120}await call\('deleteAccount', \{\}\);\s*onGone\(\);/.test(panel), 'Delete asks first, and clears the device only once the account is gone');
check(/cannot be brought back/.test(panel), 'and says it cannot be undone');
check(/onGone=\{\(\) => \{ void leave\(false\); \}\}/.test(app) && /async function leave\(asks = true\) \{\s*if \(asks && !\(await ask\(/.test(app), 'the device is cleared as at sign-out, without asking twice');
check(/await savePart\(|void savePart\(m\.file!\)/.test(panel) && /onClick=\{\(\) => \{ void make\(i\); \}\}/.test(panel), 'a part is made by one tap and handed over by a second (a phone shares only from a tap)');
check(/setMade\(all => all\.map\(\(x, n\) => \(n === i \? \{ file \} : x\.file \? \{\} : x\)\)\)/.test(panel), 'one made file is held at a time: making a part lets go of the last');
check(/if \(isTouch\(\) && detectPlatform\(\) !== 'ios' && did === false\) \{ downloadPart\(file\); return; \}/.test(panel), 'a phone that shares no ZIP (Android) downloads it instead');
check(/currentUser\?\.reload\(\)[\s\S]{0,200}auth\/user-not-found[\s\S]{0,120}if \(gone\) \{ onGone\(\); return; \}/.test(panel), 'a delete whose answer was lost, but which happened, clears the device all the same');
check(/!\(firestore\.\)?exists|deleted\//.test(read('firestore.reader.rules')) && read('storage.reader.rules').includes('!firestore.exists(/databases/(default)/documents/deleted/$(owner))'), 'a deleted account writes nothing back, in both rule files');

// ── 6. Export reads the person's own things only ──
const exp = read('src/reader/readerExport.ts');
const paths = [...exp.matchAll(/(?:collection|doc)\(db, `([^`]*)`/g)].map(m => m[1]);
check(paths.length === 3 && paths.every(p => /^(library|markings)\/\$\{owner\}\//.test(p)), `every list read is under the owner (${paths.join(', ')})`);
check([...exp.matchAll(/bytesOf\(([a-zA-Z]+)\(owner, /g)].length === 3 && !/bytesOf\((?![a-zA-Z]+\(owner, )/.test(exp.replace('const bytesOf = async (path: string)', '')), 'and every file read is the owner\'s piece, recording or picture');
check(!/fetch\(|sendBeacon|XMLHttpRequest|uploadBytes/.test(exp), 'and nothing is sent anywhere');

console.log(failed ? `\nreaderExport self-check: ${failed} failed` : 'readerExport self-check OK');
process.exit(failed ? 1 : 0);
