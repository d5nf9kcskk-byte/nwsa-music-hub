/**
 * A member's own library (#reader-library): the limits and words both sides
 * stand on, and that the rules, the server and the spec name the same numbers.
 *   node --experimental-strip-types src/shared/library.selfcheck.ts
 */
import { readFileSync } from 'node:fs';
import {
  FILE_ID, MAX_FILE_BYTES, MAX_SCAN_PAGES, MAX_SETLIST_ITEMS, MAX_TAGS, QUOTA_BYTES, SCAN_EDGE_PX, cleanItems, cleanMeta, fitWithin, isLibraryPath, libraryPath, mb, moveItem, parseTags, searchLibrary, searchShelf,
  MAX_SETLISTS, MAX_SETLIST_TEXT, SETLIST_ID, freeSetlistId, itemsFrom, itemsText, libraryOp, sendable, titleFromFileName,
} from './library.ts';
import { partsInScoreOrder } from '../director/scoreOrder.ts';
// eslint-disable-next-line no-restricted-imports -- a self-check is in no bundle
import { shelfGroups, shelfPrograms } from '../director/member/shelfOrder.ts';
import type { CalendarEvent, RepertoirePiece } from '../director/types.ts';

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

// ── The library is the reader's (#reader-addon): on, read-only, off ──
{
  const ops = ['begin', 'commit', 'delete', 'send', 'accept', 'decline', 'audioBegin', 'audioCommit', 'audioDelete', 'recBegin', 'recCommit', 'recDelete', 'recShare', 'recUnshare', 'shared', 'sharedSound', 'print', 'picture'];
  check(ops.every(op => libraryOp('on', op) === 'ok'), 'reader on: every library op');
  check(libraryOp('read-only', 'calls') === 'ok' && libraryOp('off', 'calls') === 'off', 'who a concert calls, for assigning parts (#office-assign), is not the reader\'s to lock, and there is none with no reader');
  check(libraryOp('read-only', 'rehearsal') === 'ok' && libraryOp('off', 'rehearsal') === 'off', 'nor is who is at a rehearsal (#rehearsal-panel)');
  check(ops.every(op => libraryOp('off', op) === 'off') && libraryOp(undefined, 'begin') === 'off' && libraryOp('ON', 'begin') === 'off', 'no reader (or an unknown state): no library');
  check(ops.filter(op => libraryOp('read-only', op) === 'ok').join() === 'delete,decline,audioDelete,recDelete,recUnshare,shared,sharedSound,print,picture' && libraryOp('read-only', 'begin') === 'locked' && libraryOp('read-only', undefined) === 'locked',
    'reader read-only: a person may delete a piece, take its audio off, delete a recording, decline an offer and have a picture\'s link taken off, and the office may print a batch; nothing else');
  const index = read('../../functions/src/personnelIndex.ts');
  check(/const may = libraryOp\(\(ORG\.features as \{ reader\?: string \}\)\.reader, req\.body\?\.op\);\s*if \(may === 'off'\) \{ refuse\(404[^\n]*\n\s*if \(may === 'locked'\) \{ refuse\(403/.test(index), 'the memberLibrary function asks it before anything else');
  const gate = read('../../scripts/gate-rules.mjs');
  check(/allow update: if readerOpen\(\) && markOwner\(owner\)\s*&& resource\.data\.state == 'ready'/.test(gate) && /allow delete: if readerOpen\(\) && markOwner\(owner\);\s*allow create, update: if readerOpen\(\) && markOwner\(owner\)\s*&& id\.matches/.test(gate),
    'every library write in the rules starts with readerOpen()');
  check(/if \(READER === 'off'\) storageRoles\.pop\(\);/.test(gate) && !/\/\/ 11\. a member's own library/.test(gate), 'the library rules are in the reader\'s block, and its Storage block goes with the reader');
  const dir = read('../director/DirectorApp.tsx'), app2 = read('../director/member/MemberApp.tsx');
  check(/const LibraryButton = __ORG_PERSONNEL__ && __ORG_READER__ !== 'off' \? lazy\(/.test(dir) && /const Library = lazy\(\(\) => \(READS \? import\('\.\/Library'\) : /.test(app2)
    && /const libraryOwner = preview \|\| !uid \|\| !READS \? '' : marksOwner \|\| rememberedOwner\(uid\);/.test(app2), 'a build with no reader has no library code and no library on either page');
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
  check(mb(600) === '1 KB' && mb(30 * 1024) === '30 KB' && mb(0) === '0.0 MB' && mb(60 * 1024) === '0.1 MB', 'a small piece reads in KB, never "0.0 MB"');
}

// ── The rules, the server and the spec say the same numbers ──
{
  const gate = read('../../scripts/gate-rules.mjs');
  check(MAX_FILE_BYTES === 25 * 1024 * 1024 && gate.includes('request.resource.size <= 25 * 1024 * 1024'), 'the Storage rule holds the same 25 MB');
  check(gate.includes("request.resource.contentType == 'application/pdf'") && gate.includes('resource == null') && gate.includes("file.matches('^[A-Za-z0-9]{20}$')"),
    'the Storage rule takes a PDF by type, never over an object that is there, at a file id');
  check(/match \/members\/library\/\{owner\}\/\{file\} \{\s*allow get: if libraryOwner\(owner\);\s*allow list: if false;/.test(gate) && /allow update, delete: if false;\s*\}\s*match \/\{allPaths=\*\*\}/.test(gate),
    'the owner gets their own file; nobody lists, changes or deletes one from the app');
  check(/match \/files\/\{file\} \{\s*allow read: if markOwner\(owner\);\s*allow update: if readerOpen\(\) && markOwner\(owner\)\s*&& resource\.data\.state == 'ready'\s*&& request\.resource\.data\.diff\(resource\.data\)\.affectedKeys\(\)\.hasOnly\(\['title', 'composer', 'tags', 'hire'\]\)/.test(gate)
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
  check(/const meta = cleanMeta\(f\);[\s\S]*title: meta\.title, composer: meta\.composer,/.test(server) && /const meta = cleanMeta\(\{ title: offer\.title, composer: offer\.composer \}\);[\s\S]*title: meta\.title, composer: meta\.composer,/.test(server),
    'a title and composer are cleaned again before another person is shown them, and an accepted piece is named as it was offered');
  // ── What the security review of 2026-12-14 shut ──
  check(/async function gone\([^)]*\): Promise<void> \{\s*const path = libraryPath\(owner, fileId\);\s*const ref = filesOf\(db, owner\)\.doc\(fileId\);\s*await ref\.set\(\{ state: 'gone', exp: 0 \}\);\s*await bucket\.file\(path\)\.delete\(\{ ignoreNotFound: true \}\);\s*(?:\/\/[^\n]*\s*)?for \(const l of \(await ownLayers\(db, owner, path\)\)\.filter\(l => l\.id !== FIRST\)\.slice\(0, MAX_EVER\)\) await db\.recursiveDelete\(marksRef\(db, owner, ownPath\(path, l\.id\)\)\);\s*await db\.recursiveDelete\(marksRef\(db, owner, path\)\);\s*await bucket\.file\(path\)\.delete\(\{ ignoreNotFound: true \}\);\s*await dropRecordings\(db, bucket, owner, [^;]*`lib\/\$\{fileId\}`[^;]*\);\s*await ref\.delete\(\);/.test(server)
    && !/async function discard/.test(server), 'a file\'s record stops being a ticket first (`gone`), then bytes, marks (each layer the player added, then the first with the list of them), bytes again, and its recordings, and the record goes last: a delete that dies half way is finished by the next sweep');
  check(/const \[objects\] = await bucket\.getFiles\(\{ prefix: libraryPath\(owner, ''\) \}\);[\s\S]{0,200}const known = new Set\(/.test(server), 'bytes with no record are swept, the objects listed before the records are read');
  check(/const libraries = await sweepAll\(getFirestore\(\), getStorage\(\)\.bucket\(\), Date\.now\(\) - GRACE_MS\);/.test(read('../../scripts/aiso-library-sweep.mjs'))
    && /projectMismatch\(sa, PROJECT_ID\)/.test(read('../../scripts/aiso-library-sweep.mjs'))
    && /- cron: '20 [^']*'[\s\S]*run: node scripts\/aiso-library-sweep\.mjs/.test(read('../../.github/workflows/aiso-library-sweep.yml'))
    && !/librarySweep|pubsub\.schedule/.test(read('../../functions/src/personnelIndex.ts'))
    && /export async function sweepAll\([\s\S]{0,400}listDocuments\(\)[\s\S]{0,600}for \(const owner of owners\) await sweep\(db, bucket, owner, now\)\.catch\(err => \{ failed \?\?= err; \}\);\s*if \(failed\) throw failed;/.test(server),
    'every library is swept on the clock (hourly; weekly during the Dec 2026 break, which pins only minute 20), its owner back or not: owners with a record, and owners with only bytes; one that fails does not stop the rest');
  check(/const \[cur, still\] = await Promise\.all\(\[tx\.get\(dstRef\), tx\.get\(offerRef\)\]\);\s*if \(!still\.exists \|\| !cur\.exists \|\| cur\.get\('state'\) !== 'copying'\) return false;[\s\S]{0,300}if \(!done\) \{ await gone\(db, bucket, caller\.owner, got\.fileId\); return no\(410, GONE\); \}/.test(server),
    'an accepted piece is finished in a transaction: deleted while it arrived, or the offer already taken, the copy goes too');
  check(/file\.download\(\{ decompress: false \}\)/.test(server) && /&& \(request\.resource\.contentDisposition == null \|\| request\.resource\.contentDisposition == "inline; filename\*=utf-8''" \+ file\)\s*&& \(request\.resource\.contentEncoding == null \|\| request\.resource\.contentEncoding == 'identity'\)/.test(gate)
    && /setMetadata\(\{ contentDisposition: null, contentEncoding: null, cacheControl: null, contentLanguage: null, metadata: \{ \.\.\.custom, firebaseStorageDownloadTokens: null \} \}\)/.test(server)
    && /await plain\(file\);\s*const done = await db\.runTransaction/.test(server) && /\.copy\(dstPath\);\s*await plain\(bucket\.file\(dstPath\)\);/.test(server) && !/untoken/.test(server),
    'an upload carries no filename or encoding of its own (unset, or what the live store fills in for unset: the object\'s own id, and identity), the server never unpacks one, and a checked-in or copied piece is made plain: no link, no headers, no custom keys');
  check(/if \(Number\(snap\.get\('exp'\)\) < now\) \{ await gone\(db, bucket, caller\.owner, fileId\); return no\(404, LATE\); \}/.test(server) && /if \(cur\.get\('state'\) === 'ready'\) return true;\s*if \(Number\(cur\.get\('exp'\)\) < Date\.now\(\)\) return false;/.test(server),
    'a ticket past its time is never checked in, and a second commit of a checked-in piece leaves it standing');
  check(/offers\.where\('exp', '>', now\)\.select\('from'\)\.get\(\)/.test(server) && /offers\.where\('exp', '<=', now\)/.test(server), 'offers past their time neither count nor stay');
  // ── What the security review of 2026-12-14 (Phase 6) shut; each proved in scripts/library.emulator-check.mjs ──
  check(/waiting\.length >= MAX_WAITING \|\| waiting\.filter\(d => d\.get\('from'\) === caller\.owner\)\.length >= MAX_FROM_ONE\) return answer;/.test(server), 'one sender holds only a few of a colleague\'s waiting places');
  check(server.indexOf('if (count >= SENDS_A_DAY) return false;') < server.indexOf('await isHubPart(db, f.sha256)') && server.indexOf('if (count >= SENDS_A_DAY) return false;') > 0, 'the day\'s count is asked before every piece is read');
  check(/const left = !!from && !from\.includes\('\/'\) && !from\.startsWith\('staff:'\) && playerEnded\(/.test(server), 'an offer from a player who has left the roster is not taken');
  check(/if \(known\.has\(o\.name\.slice\(o\.name\.lastIndexOf\('\/'\) \+ 1\)\)\) await unlink\(bucket, o\);/.test(server) && /if \(named\.has\([^\n]*\) \{ await unlink\(bucket, o\); continue; \}/.test(server), 'every sweep takes a download link off a piece and off a recording');
  check(/\.\.\.\(s\.a !== undefined \? \{ a: s\.a \} : \{\}\)/.test(server), 'a sent mark keeps its opacity (#reader-palette)');
  check(/\.\.\.\(i \? \{ i \} : \{\}\), \.\.\.\(s\.r && \(i \|\| s\.tool === 'st' \|\| s\.tool === 'tx'\) \? \{ r: s\.r \} : \{\}\),/.test(server), 'a sent picture keeps its angle (#reader-twist), and so do a stamp and words (#reader-rearrange)');
  check(/let room = SENT_MARKS_BYTES, left = SENT_MARKS_PAGES;[\s\S]*for \(const \[i, l\] of layers\.entries\(\)\) \{[\s\S]*if \(left <= 0\) break;[\s\S]*\.limit\(left\)\.stream\(\)\) \{\s*left--;/.test(server) && /room -= JSON\.stringify\(raw \?\? \{\}\)\.length;\s*if \(room < 0\) break;\s*if \(![^\n]*\.test\(p\.id\)\) continue;\s*await ownPictures\(bucket, from, caller\.owner, raw, pictures\);\s*const strokes = ownStrokes\(raw, pictures\);/.test(server) && /const SENT_MARKS_PAGES = 300,/.test(server), 'the marks that travel are read a page at a time, charged as read (erased ink too), up to a held size and one count of pages, every layer together');
  // Pictures on sent marks (#reader-pictures; proved in scripts/mark-images.emulator-check.mjs): each copied into the
  // recipient's own space with its link and name taken off, a bounded number an accept; a mark whose picture was not copied is left behind.
  check(/const i = s\.tool === 'im' \? pictures\.get\(s\.i \?\? ''\) : undefined;\s*if \(s\.tool === 'im' && !i\) continue;/.test(server)
    && /\.copy\(dst\)\.then\(\(\) => plain\(bucket\.file\(dst\)\)\)/.test(server) && /pictures\.size >= SENT_PICTURES\) continue;/.test(server) && /const SENT_PICTURES = 40;/.test(server),
    'a picture on sent marks becomes the recipient\'s own plain copy, at most 40 an accept, and a mark with no copy is not sent');
  check(/if \(body\.op === 'send'\) await new Promise\(done => setTimeout\(done, Math\.max\(0, SEND_FLOOR_MS - \(Date\.now\(\) - began\)\)\)\);/.test(read('../../functions/src/personnelIndex.ts')), 'every send takes the same least time, whoever the address is');
  check(/directorDoc\(\)\.get\('roles', \[\]\) == \['member'\] && !owner\.matches\('\^staff:\.\*'\)/.test(gate), 'the Storage rule\'s player is exactly a player\'s entry');
  check(/id\.matches\('\^\[0-4\]\[0-9\]\$'\)/.test(gate) && /request\.resource\.data\.items is string && request\.resource\.data\.items\.size\(\) <= 100000/.test(gate) && MAX_SETLIST_TEXT === 100000 && MAX_SETLISTS === 50
    && SETLIST_ID.test('00') && SETLIST_ID.test('49') && !SETLIST_ID.test('50') && !SETLIST_ID.test('7'), 'the rules hold fifty setlists (the id is a slot) and each one\'s size (items are text)');
  {
    const items = [{ k: 'lib', id: 'A'.repeat(20) }, { k: 'part', path: 'members/parts/x/Flute 1.pdf', label: 'Flute 1', piece: 'Overture' }];
    check(JSON.stringify(itemsFrom(itemsText(items))) === JSON.stringify(items) && itemsFrom('not json').length === 0 && itemsFrom([{ k: 'lib', id: 'A'.repeat(20) }]).length === 0 && itemsFrom(undefined).length === 0,
      'a setlist\'s items go in as text and come back; anything else is an empty list');
    const full = Array.from({ length: MAX_SETLIST_ITEMS }, (_, n) => ({ k: 'part', path: `members/parts/${'p'.repeat(480)}${String(n).padStart(3, '0')}`, label: 'L'.repeat(120), piece: 'P'.repeat(200) }));
    check(itemsText(full).length <= MAX_SETLIST_TEXT, 'the longest setlist the app can make fits the size the rules hold');
    const all = Array.from({ length: MAX_SETLISTS }, (_, n) => String(n).padStart(2, '0'));
    check(freeSetlistId([], 0) === '00' && freeSetlistId(['00', '01'], 0) === '02' && freeSetlistId(all.slice(1), 0.99) === '00' && freeSetlistId(all) === '' && SETLIST_ID.test(freeSetlistId([], 0.999)),
      'a new setlist takes a free slot, and there is none past fifty');
  }

  // ── The screen: lazy, the office's and the players', and the device's copies ──
  const app = read('../director/member/MemberApp.tsx');
  const shell = read('../director/DirectorApp.tsx');
  const button = read('../director/member/LibraryButton.tsx');
  const screen = read('../director/member/Library.tsx');
  const store = read('../director/member/libraryStore.ts');
  check(/const Library = lazy\(\(\) => \(READS \? import\('\.\/Library'\) : /.test(app) && !/from '\.\/Library'/.test(app) && !/from '\.\/libraryStore'/.test(app),
    'the player page loads the library\'s code only when it shows it');
  check(/const libraryOwner = preview \|\| !uid \|\| !READS \? '' : marksOwner \|\| rememberedOwner\(uid\);/.test(app) && /\{LIBRARY_SHOWN && libraryOwner && \(\s*<section aria-labelledby="m-library">/.test(app),
    'a player\'s library is theirs under their marks\' id, never in Musician view, and still there with no signal');
  // Hidden from players since 2026-12-19 (Grant: "For now, hide my library from everyone's view."): one switch, off,
  // gates the menu row and the section, and <Library is drawn nowhere else, so its chunk never loads.
  check(/^const LIBRARY_SHOWN = false;$/m.test(app)
    && /\{ id: 'm-library', label: 'My library', Icon: LibraryIcon, on: LIBRARY_SHOWN && !!libraryOwner, group: 'Music' \}/.test(app)
    && (app.match(/<Library /g) ?? []).length === 1 && /\{LIBRARY_SHOWN && libraryOwner && \(\s*<section aria-labelledby="m-library">[\s\S]{0,300}<Library /.test(app),
    'My library is hidden from players: no menu row, no section, and its code never loads (LIBRARY_SHOWN)');
  check(/const LibraryButton = __ORG_PERSONNEL__ && __ORG_READER__ !== 'off' \? lazy\(\(\) => import\('\.\/member\/LibraryButton'\)/.test(shell)
    && /\{__ORG_PERSONNEL__ && MusicianViewButton && me && /.test(shell) && /\{__ORG_PERSONNEL__ && LibraryButton && me \? \(\s*<><Suspense fallback=\{null\}><LibraryButton [^\n]* rail \/>/.test(shell) && /onOpen=\{\(\) => setMenuOpen\(false\)\} \/><\/Suspense><InstallAppButton \/>/.test(shell),
    'the office\'s library is a lazy row in the rail and the drawer, on a ternary of an existing child, so the school\'s build is unchanged');
  check(/const LEVELS = \['owner', 'director', 'personnel', 'librarian'\];/.test(button) && /roles\.some\(r => r === 'owner' \|\| r === 'director' \|\| r === 'personnel' \|\| r === 'librarian'\)/.test(server),
    'the button shows for the same levels the server lets in');
  check(/onAuthStateChanged\(auth, u => \{ if \(!u\) void clearParts\(\); \}\)/.test(button) && /lazy\(\(\) => import\('\.\/Library'\)/.test(button),
    'the office signing out deletes the copies kept on the device, and the library loads when it is opened');
  check(/: 'The file and your marks on it';\s*if \(!\(await ask\(`Delete “\$\{f\.title\}”\? \$\{gone\} are deleted from every device\. This cannot be undone\.`, 'Delete'\)\)\) return;/.test(screen)
    && /await removeFile\(f\.id\);\s*await deletePart\(uid, pathOf\(f\)\)/.test(screen), 'delete asks first, says the marks go too, and takes this device\'s copy');
  // The office's shelf (#library-shelf): every posted part, by piece, with the office's own marks.
  {
    const shelf = [
      { title: 'Festive Overture', composer: 'Shostakovich', parts: [{ label: 'Violin 1' }, { label: 'Flute 2' }] },
      { title: 'Slavonic Dance', composer: 'Dvořák', parts: [{ label: 'Violin 1' }] },
    ];
    const got = (q: string) => searchShelf(shelf, q).map(p => `${p.title}:${p.parts.map(x => x.label).join('+')}`).join('|');
    check(got('') === 'Festive Overture:Violin 1+Flute 2|Slavonic Dance:Violin 1', 'no words: the whole shelf, in its order');
    check(got('dvorak') === 'Slavonic Dance:Violin 1', 'a composer finds the whole piece, accents aside');
    check(got('violin') === 'Festive Overture:Violin 1|Slavonic Dance:Violin 1', 'a part\'s name leaves only that part of each piece');
    check(got('festive flute') === 'Festive Overture:Flute 2' && got('tuba') === '', 'words may be split between the piece and the part; no match is nothing');
    check(/shelf=\{shelf\} programs=\{programs\} layerFor=\{layerFor\} scoreFor=\{scoreFor\} \/>/.test(screen) && !/shelf=/.test(app), 'only the office\'s library has the shelf: a player\'s parts are on their own page');
    // Grant, 2026-12-19: "Music Library", the score then score order, one line per file. Tico-Tico (Morch) as posted, alphabetical.
    const posted = ['Accordion', 'Alto Saxophone 1', 'Alto Saxophone 2', 'Bass Clarinet', 'Bass Guitar', 'Bassoon', 'Cello', 'Clarinet 1', 'Clarinet 2', 'Flute 1', 'Flute 2', 'Flute 3', 'Guitar',
      'Keyboard 1', 'Keyboard 2', 'Percussion 1 (Triangle)', 'Percussion 2 (Maracas)', 'Percussion 3 (Bongos)', 'Percussion 4 (Drum Set)', 'Piccolo', 'Tenor Saxophone', 'Trombone', 'Trumpet 1', 'Trumpet 2', 'Tuba', 'Violin 1', 'Violin 2']
      .map(label => ({ label, role: 'part' })).concat({ label: 'Score', role: 'score' });
    check(partsInScoreOrder(posted).map(p => p.label).join('|') === ['Score', 'Piccolo', 'Flute 1', 'Flute 2', 'Flute 3', 'Clarinet 1', 'Clarinet 2', 'Bass Clarinet', 'Bassoon', 'Alto Saxophone 1', 'Alto Saxophone 2', 'Tenor Saxophone',
      'Trumpet 1', 'Trumpet 2', 'Trombone', 'Tuba', 'Percussion 1 (Triangle)', 'Percussion 2 (Maracas)', 'Percussion 3 (Bongos)', 'Percussion 4 (Drum Set)', 'Keyboard 1', 'Keyboard 2', 'Accordion', 'Guitar', 'Bass Guitar',
      'Violin 1', 'Violin 2', 'Cello'].join('|'), 'the shelf lists a piece\'s score first, then its parts in score order (Tico-Tico as posted)');
    check(/parts: partsInScoreOrder\(p\.memberParts \?\? \[\]\)\.map\(/.test(screen) && /<ul className="dir-line-list">/.test(screen) && !/<div className="dir-member-parts">\s*\{p\.parts\.map/.test(screen)
      && /> Music Library<\/h2>/.test(screen) && /\/> Music Library\s*<\/button>/.test(button) && /export const inScoreOrder = partsInScoreOrder;/.test(read('../../scripts/newzik-sync.mjs')),
      'the office\'s library is called Music Library, its shelf is one line per file in that order, and Newzik uses the same order');
    check(/__ORG_PERSONNEL__ \? partsInScoreOrder\(parts\) :/.test(read('../director/repertoire/RepertoireManager.tsx')) && /const parts = partsInScoreOrder\(/.test(read('../director/personnel/partAssignment.ts')),
      'the piece drawer and the Parts tab use the one score-order helper');
    check(/marks: \{ ownerId: owner, parts: wholePart\(p\.path, sha256, partWords\(p\.piece, p\.label\)\), layer: layerFor\?\.\(p\.path\) \}/.test(screen)
      && /if \(!copy \|\| isUpdated\(copy, p\.sha256\)\) \{/.test(screen) && /if \(!bytes\) throw err; \/\/ no signal: the copy it has/.test(screen) && /const sha256 = await sha256Hex\(bytes\);\s*if \(still && !still\(\)\) return undefined;/.test(screen),
      'a part off the shelf opens with the office\'s own marks keyed by the part\'s path, from this device\'s copy unless a newer one is posted');
  }
  // Concert order (Grant, 2026-12-31): the next concert's program first, by concertPieces, the players' own order.
  {
    const concert = (id: string, date: string, pieceIds: string[], more = {}) => ({ id, date, type: 'Concert', title: id, pieceIds, ...more }) as unknown as CalendarEvent;
    const pieces = ['a', 'b', 'c', 'd', 'x'].map(id => ({ id, title: id, ...(id === 'x' ? { tacet: true } : {}) })) as unknown as RepertoirePiece[];
    const events = [concert('spring', '2027-03-01', ['a']), concert('ny', '2027-01-03', ['c', 'x', 'd', 'b']), concert('old', '2026-11-01', ['d']), concert('off', '2027-01-02', ['a'], { status: 'Cancelled' })];
    const shelf = [{ id: 'a' }, { id: 'b' }, { id: 'c' }], withX = [...shelf, { id: 'x' }];
    const got = (on: CalendarEvent[], today: string) => shelfGroups(shelf, shelfPrograms(on, pieces, today)).map(g => `${g.program?.id ?? 'other'}:${g.rows.map(r => `${r.n ?? ''}${r.piece.id}`).join(' ')}`).join('|');
    check(got(events, '2027-01-03') === 'ny:1c 3b|spring:1a', 'coming concerts in date order, each in its own program order, numbered over the whole program (d has no parts)');
    check(shelfGroups(withX, shelfPrograms(events, pieces, '2027-01-03')).map(g => g.rows.map(r => `${r.n ?? '-'}${r.piece.id}`).join(' ')).join('|') === '1c -x 3b|1a',
      'a tacet piece with a page posted keeps its place, with no number, and moves nobody else\'s (Grant, 2027-01-02)');
    check(got(events, '2027-04-01') === 'spring:1a|other:b c', 'no concert coming: the most recent one, then the rest A to Z');
    check(got([], '2027-01-01') === 'other:a b c', 'no concert at all: the shelf as it is');
    check(/useState\(savedAz\)/.test(screen) && /localStorage\.getItem\(ORDER_KEY\) === 'az'/.test(screen) && /\[false, 'Concert order'\], \[true, 'A to Z'\]/.test(screen) && /aria-pressed=\{az === v\}/.test(screen)
      && /shelfGroups\(shelved, programs\)/.test(screen) && /\.dir-library-shelf-head \.dir-segment-btn \{ min-height: 44px; \}/.test(read('../director/member/member.css')),
      'concert order by default, A to Z by a 44px two-way control, remembered on the device; search keeps the order');
  }
  check(/marks: \{ ownerId: owner, parts: wholePart\(pathOf\(f\), /.test(screen) && /<PartReader key=\{reading\.key\}/.test(screen) && !/pdfjs|getDocument/.test(screen),
    'a library file opens in the Hub\'s one reader, with the owner\'s own marks keyed by its path');
  // The standalone reader's own limit sits on the flag's other side (docs/fair-copy/reader-standalone.md); an orchestra's build folds to MAX_FILE_BYTES.
  check(/if \(file\.size > \(__ORG_STANDALONE__ \? READER_FILE_BYTES : MAX_FILE_BYTES\)\) throw new LibraryRefused\(tooBig\(file\.size\)\);/.test(screen) && /call<\{ fileId: string \}>\('begin'/.test(store) && /contentType: 'application\/pdf'/.test(store) && /call<\{ sha256: string \}>\('commit'/.test(store),
    'an import asks the Hub first, uploads as a PDF, and has the Hub check what arrived');
  check(!/setDoc\(doc\(db, 'library', owner, 'files'|deleteDoc\(doc\(db, 'library', owner, 'files'/.test(store), 'the screen never makes or deletes a file record itself');

  // ── Setlists: one book in the one reader, the Hub's parts by the Hub's own door ──
  const lists = read('../director/member/Setlists.tsx');
  check(/marks: \{ ownerId: owner, parts: bookSpans\(inBook\) \}/.test(lists) && /path = libraryPath\(owner, f\.id\);/.test(lists) && !/pdfjs|getDocument|<canvas/.test(lists),
    'a setlist is one book whose pages are their pieces\' own pages, so marks are the same marks, and it draws nothing itself');
  check(/const fetchSetlistPart = \(p: \{ path: string; label: string; piece: string \}\) => download\(p\.path, p\.label, p\.piece, false, \(\) => \{\}\);/.test(app)
    && /const setlistParts = useMemo\(\(\) => myParts\.flatMap\(/.test(app), 'a player\'s setlist offers only their own parts, fetched through memberPart');
  {
    const lists = readFileSync(new URL('../director/member/Setlists.tsx', import.meta.url), 'utf8');
    check(/rights: rightsByPath\.get\(p\.path\) \}\)\)\), \[myParts, rightsByPath\]\)/.test(app) && /fetchHubPart=\{fetchSetlistPart\} today=\{today\} layerFor=\{sectionLayer\} handed=\{libraryOwner === personnelId \? handedPart : undefined\} \/>/.test(app)
      && /const held = today \? rightsBlock\(now\?\.rights, today\) \?\? rightsBlock\(kept\?\.rights, today\) : null;\s*if \(held\) throw new PartRefused\(/.test(lists)
      && /if \(err instanceof PartRefused\) throw new PartRefused\(/.test(lists) && /bytes, rights: now\?\.rights \}\)/.test(lists),
      'a setlist holds back hire material with no permission in date, from the Hub or a kept copy, and a refusal from the Hub is not papered over with a kept copy (#reader-addon)');
  }
  check(/if \(kept && !isUpdated\(kept, now\?\.sha256\)\) bytes = kept\.bytes;/.test(lists) && /if \(!kept\) throw new Error\(/.test(lists),
    'a part in a setlist opens from this device\'s copy, and with no answer from the Hub the copy it has');
  check(/await ask\(`Delete the setlist “\$\{l\.name\}”\? The pieces in it stay in your library\.`, 'Delete'\)/.test(lists) && /lists\.length < MAX_SETLISTS/.test(lists) && /l\.items\.length >= MAX_SETLIST_ITEMS/.test(lists),
    'deleting a setlist asks first and says the pieces stay; the screen stops at the limits');

  // ── Sending: the Hub decides; the screen asks and shows its answer ──
  const sendScreen = read('../director/member/LibrarySend.tsx');
  check(/const why = notSendable\(file\);\s*if \(why\) return <p style=\{muted\}>\{why\}<\/p>;/.test(sendScreen) && /sendable\(f\) \? '' : f\.from \?/.test(sendScreen),
    'a piece that cannot be sent (received, or hire) shows why and no Send');
  check(/call<\{ message: string \}>\('send', \{ fileId, email, marks \}\)/.test(store) && /await call\('accept', \{ offerId \}\)/.test(store) && /await call\('decline', \{ offerId \}\)/.test(store)
    && !/setDoc\([^)]*offers|deleteDoc\([^)]*offers/.test(store), 'sending, accepting and declining all go to the Hub; the screen writes no offer');
  check(/const \{ message \} = await sendFile\(file\.id, email\.trim\(\), marks\);\s*setNote\(\{ text: message, bad: false \}\);/.test(sendScreen) && /useState\(false\);\s*const \[busy/.test(sendScreen),
    'the screen shows the Hub\'s one answer for any address, and marks travel only when ticked (off to begin with)');

  // ── Scan: the browser's camera and pdf-lib, then the same import ──
  const scan = read('../director/member/LibraryScan.tsx');
  check(fitWithin(4032, 3024, SCAN_EDGE_PX).w === 1650 && fitWithin(4032, 3024, SCAN_EDGE_PX).h === 1238, 'a camera photo is drawn down to the scan size');
  check(fitWithin(800, 600, SCAN_EDGE_PX).w === 800 && fitWithin(800, 600, SCAN_EDGE_PX).h === 600, 'a small picture is never drawn up');
  check(fitWithin(0, 0, SCAN_EDGE_PX).w === 1 && fitWithin(0, 0, SCAN_EDGE_PX).h === 1, 'an empty picture does not divide by nothing');
  check(MAX_SCAN_PAGES * 600_000 < MAX_FILE_BYTES, 'a full scan at a usual page size fits the per-file limit');
  check(/type="file" accept="image\/\*" capture="environment"/.test(scan) && /import\('pdf-lib'\)/.test(scan) && !/getUserMedia|tesseract|opencv/i.test(scan),
    'a scan uses the browser\'s own camera input and pdf-lib, and recognises nothing');
  check(/<Scan disabled=\{busy\} muted=\{muted\} onPdf=\{pdf => \{ void add\(\[pdf\]\); \}\} \/>/.test(screen), 'a scan goes into the library by the same import as any PDF, under the same limits');

  // ── The players' privacy page says so (#player-privacy) ──
  const privacy = read('../public/PlayerPrivacy.tsx');
  check(/<li>The music you add to your own library, with the title, composer and tags you give it, and the setlists you make\. Add only music you may keep a copy of\.[^<]*signing out deletes it from the phone\.<\/li>/.test(privacy)
    && /<li>Your library is shown only to you\. The office's screens do not show it\. If you send a piece to another player, they get a copy with your name on it, and your marks only if you choose to send them\.<\/li>/.test(privacy)
    && /<li>Your library stays while you are on the roster\. A piece you delete is deleted at once, with your marks on it\. After your roster record is deleted, what is left of your library is kept for up to 400 days from the last change you made to it, and then deleted\.<\/li>/.test(privacy),
    'the privacy page says the Hub keeps a library, that only its owner sees it, and when it is deleted');
  const cleanup = read('../../scripts/aiso-after-concert.mjs');
  check(/const library = d\.library\.filter\(f => \(gone\.has\(f\.pid\) \|\| !onRoster\.has\(f\.pid\)\) && libraryOld\(f\.pid\)\);/.test(cleanup) && /!id\.startsWith\('staff:'\) && !rows\.has\(id\)\);\s*d\.library = \[\];/.test(cleanup),
    'the cleanup deletes a library by the marks\' rule, and never a staff library');
  const spec = read('../../docs/reader-library.md');
  check(spec.includes('25 MB') && spec.includes('500 MB and 500 files') && spec.includes('20 a day'), 'the spec names the limits');
}

if (failures) { console.error(`library self-check: ${failures} failure(s)`); process.exit(1); }
console.log('library self-check: ok');
