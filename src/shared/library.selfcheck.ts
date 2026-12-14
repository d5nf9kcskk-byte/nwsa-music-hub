/**
 * A member's own library (#reader-library): the limits and words both sides
 * stand on, and that the rules, the server and the spec name the same numbers.
 *   node --experimental-strip-types src/shared/library.selfcheck.ts
 */
import { readFileSync } from 'node:fs';
import {
  FILE_ID, MAX_FILE_BYTES, MAX_SETLIST_ITEMS, MAX_TAGS, QUOTA_BYTES, cleanItems, cleanMeta, isLibraryPath, libraryPath, mb, moveItem, parseTags, searchLibrary,
  sendable, titleFromFileName,
} from './library.ts';

let failures = 0;
const check = (cond: boolean, msg: string) => { if (!cond) { failures++; console.error(`  ✗ ${msg}`); } };
const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');

// ── What is stored of a title, composer and tags ──
{
  const m = cleanMeta({ title: '  Sonata \n no. 2  ', composer: ' Dvořák ', tags: ['etude', 'Etude', '', ' warm  up ', 7, 'x'.repeat(40)], hire: 'yes' });
  check(m?.title === 'Sonata no. 2' && m.composer === 'Dvořák', 'spaces are tidied');
  check(m?.tags.join('|') === `etude|warm up|${'x'.repeat(30)}`, 'tags: no blanks, no repeats whatever the case, no non-words, 30 characters each');
  check(m?.hire === false && cleanMeta({ title: 'x', hire: true })?.hire === true, 'the hire tick is a real true or nothing');
  check(cleanMeta({ title: '   ' }) === null && cleanMeta(null) === null && cleanMeta({ title: 9 }) === null, 'no title, no piece');
  check(cleanMeta({ title: 'x'.repeat(300) })?.title.length === 200 && cleanMeta({ title: 'x', composer: 'y'.repeat(300) })?.composer.length === 120, 'title 200, composer 120');
  check(cleanMeta({ title: 'x', tags: Array.from({ length: 30 }, (_, i) => `t${i}`) })?.tags.length === MAX_TAGS, 'ten tags at most');
  check(parseTags('etude, warm up,, Etude').join('|') === 'etude|warm up', 'tags typed in one box are split at commas');
  check(titleFromFileName('Brahms_Sym_2 - Vln I.PDF') === 'Brahms Sym 2 - Vln I' && titleFromFileName('.pdf') === 'Untitled', 'an import starts with the file\'s name as its title');
}

// ── Paths and ids ──
{
  check(libraryPath('p1', 'A'.repeat(20)) === `members/library/p1/${'A'.repeat(20)}`, 'a file lives at members/library/<owner>/<fileId>');
  check(isLibraryPath('members/library/p1/x') && !isLibraryPath('members/parts/pc/x.pdf') && !isLibraryPath('members/library/../parts/x'), 'a library path is told from a Hub part');
  check(FILE_ID.test('aB3'.padEnd(20, 'x')) && !FILE_ID.test('short') && !FILE_ID.test('a/b'.padEnd(20, 'x')) && !FILE_ID.test('x'.repeat(21)), 'a file id is 20 letters and digits');
}

// ── Search on the device ──
{
  const files = [
    { title: 'Symphony no. 8', composer: 'Dvořák', tags: ['score'], at: 1 },
    { title: 'Slavonic Dances', composer: 'Antonín Dvořák', tags: ['encore'], at: 3 },
    { title: 'Étude in C', composer: 'Kreutzer', tags: ['warm up', 'daily'], at: 2 },
  ];
  const titles = (q: string) => searchLibrary(files, q).map(f => f.title).join('|');
  check(titles('') === 'Slavonic Dances|Étude in C|Symphony no. 8', 'no words: everything, newest first');
  check(titles('dvorak') === 'Slavonic Dances|Symphony no. 8', 'a composer is found with or without its accents');
  check(titles('ETUDE') === 'Étude in C' && titles('warm') === 'Étude in C' && titles('daily kreutzer') === 'Étude in C', 'title, tag and composer are all searched, every word must match');
  check(titles('dvorak encore') === 'Slavonic Dances' && titles('mahler') === '', 'words narrow it; nothing found is nothing');
}

// ── Sending, setlists ──
{
  check(sendable({ state: 'ready' }) && !sendable({ state: 'pending' }) && !sendable({ state: 'ready', from: { name: 'A' } }) && !sendable({ state: 'ready', hire: true }),
    'only a ready piece the member imported, not marked hire, may be sent');
  const items = cleanItems([
    { k: 'lib', id: 'A'.repeat(20) }, { k: 'lib', id: 'nope' }, { k: 'part', path: 'members/parts/pc/Flute 1.pdf', label: ' Flute 1 ', piece: 'Overture', extra: 1 },
    { k: 'part', path: 'members/library/p2/x', label: 'x', piece: 'y' }, null, 'x', { k: 'other' },
  ]);
  check(JSON.stringify(items) === JSON.stringify([{ k: 'lib', id: 'A'.repeat(20) }, { k: 'part', path: 'members/parts/pc/Flute 1.pdf', label: 'Flute 1', piece: 'Overture' }]),
    'a setlist keeps library files and Hub parts, and drops anything else');
  check(cleanItems(Array(150).fill({ k: 'lib', id: 'A'.repeat(20) })).length === MAX_SETLIST_ITEMS, 'a hundred items at most');
  check(moveItem(['a', 'b', 'c'], 0, 1).join('') === 'bac' && moveItem(['a', 'b', 'c'], 2, 0).join('') === 'cab' && moveItem(['a', 'b'], 1, 9).join('') === 'ab' && moveItem(['a'], 5, 0).join('') === 'a',
    'an item moves up or down, and never off the list');
  check(mb(MAX_FILE_BYTES) === '25 MB' && mb(QUOTA_BYTES) === '500 MB' && mb(1.5 * 1024 * 1024) === '1.5 MB', 'sizes read in MB');
}

// ── The rules, the server and the spec say the same numbers ──
{
  const gate = read('../../scripts/gate-rules.mjs');
  check(MAX_FILE_BYTES === 25 * 1024 * 1024 && gate.includes('request.resource.size <= 25 * 1024 * 1024'), 'the Storage rule holds the same 25 MB');
  check(gate.includes("request.resource.contentType == 'application/pdf'") && gate.includes('resource == null') && gate.includes("file.matches('^[A-Za-z0-9]{20}$')"),
    'the Storage rule takes a PDF by type, never over an object that is there, at a file id');
  check(/match \/members\/library\/\{owner\}\/\{file\} \{\s*allow get: if libraryOwner\(owner\);\s*allow list: if false;/.test(gate) && /allow update, delete: if false;\s*\}\s*match \/\{allPaths=\*\*\}/.test(gate),
    'the owner gets their own file; nobody lists, changes or deletes one from the app');
  check(/match \/files\/\{file\} \{\s*allow read: if markOwner\(owner\);\s*allow update: if markOwner\(owner\)\s*&& resource\.data\.state == 'ready'\s*&& request\.resource\.data\.diff\(resource\.data\)\.affectedKeys\(\)\.hasOnly\(\['title', 'composer', 'tags', 'hire'\]\)/.test(gate)
    && /allow create, delete: if false;/.test(gate), 'a client changes only the title, composer, tags and hire tick of a ready file, and makes or deletes none');
  for (const built of ['../../firestore.rules', '../../storage.rules']) check(!/library/.test(read(built).replace(/members-only library parts|library parts/gi, '')), `${built.slice(6)}: the school's rules know no library`);
  const server = read('../../functions/src/memberLibrary.ts');
  check(/files\.size >= MAX_FILES/.test(server) && /used \+ size > quota/.test(server) && /tx\.set\(ownerRef, \{ at: now \}, \{ merge: true \}\)/.test(server),
    'the server counts files and bytes in one transaction that also writes the owner doc, so two imports cannot both take the last room');
  check(/bytes\.subarray\(0, 1024\)\.includes\('%PDF-'\)/.test(server) && /size > MAX_FILE_BYTES \|\| size > Number\(snap\.get\('size'\)\)/.test(server),
    'at commit the server reads the real size and the PDF\'s first bytes');
  check(!/FieldValue|Timestamp|FieldPath/.test(server.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '')), 'the server writes plain values (the proof hands in another copy of the Admin SDK)');
  check(/out\[newId\(\)\] = \{/.test(server) && /if \(!isStroke\(s\) \|\| s\.x !== undefined\) continue;/.test(server),
    'marks that travel with a sent piece are rebuilt under ids the server picks (never a key the sender chose)');
  const spec = read('../../docs/reader-library.md');
  check(spec.includes('25 MB') && spec.includes('500 MB and 500 files') && spec.includes('20 a day'), 'the spec names the limits');
}

if (failures) { console.error(`library self-check: ${failures} failure(s)`); process.exit(1); }
console.log('library self-check: ok');
