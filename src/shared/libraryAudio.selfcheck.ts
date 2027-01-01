/**
 * Audio with a piece (#reader-longtail): a file is known by its own first
 * bytes, a stored record is read with nothing trusted, and the Storage rule
 * names the same kinds and the same path as the code.
 *   node --experimental-strip-types src/shared/libraryAudio.selfcheck.ts
 */
import { readFileSync } from 'node:fs';
import { AUDIO_TYPES, MAX_RECORDING_NAME, SOUND_SLICE, audioKind, audioOf, audioPath, cleanRecording, nameFromFile, pieceKeyOf, recordingOf, recordingPath, shareOf, shareReaches } from './libraryAudio.ts';

let failed = 0;
const check = (ok: boolean, label: string) => { if (!ok) { failed++; console.error(`✗ ${label}`); } };
const bytes = (start: number[] | string, n = 64) => { const b = new Uint8Array(n).fill(0x20); b.set(typeof start === 'string' ? [...start].map(c => c.charCodeAt(0)) : start); return b; };

check(audioKind(bytes('ID3\u0004')) === 'audio/mpeg', 'an MP3 with an ID3 tag');
check(audioKind(bytes([0xff, 0xfb, 0x90, 0x64])) === 'audio/mpeg', 'an MP3 that starts at a frame');
check(audioKind(bytes([0xff, 0xfe, 0x41, 0x00])) === 'audio/mpeg' || audioKind(bytes([0xff, 0xfe, 0xf1, 0x00])) === null, 'a reserved bit rate is no frame');
check(audioKind(bytes([0xff, 0xfe, 0xfc, 0x00])) === null, 'a reserved bit rate or sample rate is no frame');
check(audioKind(bytes([0xff, 0xe8, 0x90, 0x00])) === null, 'a reserved version is no frame');
check(audioKind(bytes([0, 0, 0, 0x20, ...'ftypM4A '].map(c => (typeof c === 'string' ? c.charCodeAt(0) : c)))) === 'audio/mp4', 'an M4A');
{ const w = bytes('RIFF'); w.set([...'WAVE'].map(c => c.charCodeAt(0)), 8); check(audioKind(w) === 'audio/wav', 'a WAV'); }
check(audioKind(bytes('RIFF')) === null, 'a RIFF that is not a WAVE (an AVI, a WebP)');
check(audioKind(bytes('%PDF-1.7')) === null, 'a PDF is not audio');
check(audioKind(bytes('<!doctype html>')) === null, 'a web page is not audio');
check(audioKind(bytes('ID3', 8)) === null && audioKind(new Uint8Array(0)) === null, 'too short to tell');

check(audioOf(null) === null && audioOf(undefined) === null && audioOf('x') === null, 'no record, no audio');
check(audioOf({ state: 'ready', size: 5, type: 'text/html', at: 1 }) === null, 'a kind that is not audio is not read');
check(audioOf({ state: 'gone', size: 5, type: 'audio/wav', at: 1 }) === null, 'an unknown state is not read');
{
  const a = audioOf({ state: 'pending', size: '9', type: 'audio/mp4', uid: 'u', exp: 5 });
  check(!!a && a.state === 'pending' && a.size === 0 && a.at === 0 && !('uid' in a), 'only its own fields, numbers only');
}
check(audioPath('p1', 'abc') === 'members/library-audio/p1/abc', 'the one path');

// ── Recordings with any piece (#reader-recordings) ──
{
  const P = 'members/parts/pc7/';
  check(['Flute 1.pdf', 'Piccolo.pdf', 'Score.pdf', 'Flute 1 (rev).pdf'].every(f => pieceKeyOf(P + f) === 'part/pc7'), 'every part of a piece, its score and a replaced copy: one key');
  check(pieceKeyOf('members/parts/pc8/Flute 1.pdf') === 'part/pc8', 'another piece, another key');
  check(pieceKeyOf(`members/library/p1/${'a'.repeat(20)}`) === `lib/${'a'.repeat(20)}` && pieceKeyOf(`members/library/staff:u/${'a'.repeat(20)}`) === `lib/${'a'.repeat(20)}`, 'a piece of one\'s own library: its file');
  check([undefined, '', 'members/parts/pc7', 'members/markImages/p1/x', 'x/members/parts/pc7/a.pdf', 'members/parts/../a.pdf', 'members/parts/pc7/../x'].every(p => pieceKeyOf(p) === ''), 'a page with no file (TACET), or any other path: no key');
  const row = { piece: 'part/pc7', title: 'Largo', kind: 'file', name: '  Karajan \n 1962 ' };
  check(cleanRecording(row)?.name === 'Karajan 1962' && !('video' in cleanRecording({ ...row, video: 'dQw4w9WgXcQ' })!), 'a file row: its name on one line, and no video');
  check(cleanRecording({ ...row, name: 'x'.repeat(999) })?.name.length === MAX_RECORDING_NAME, 'a long name is cut');
  check([null, 'x', { ...row, name: ' ' }, { ...row, kind: 'gone' }, { ...row, kind: 'take' }, { ...row, piece: 'pc7' }, { ...row, piece: 'part/a/b' }, { ...row, piece: 'part/' }, { ...row, kind: 'youtube' }, { ...row, kind: 'youtube', video: 'https://youtu.be/x' }].every(v => cleanRecording(v) === null),
    'no name, no such kind, no piece, or a YouTube row with no video id: refused');
  check(cleanRecording({ ...row, kind: 'youtube', video: 'dQw4w9WgXcQ', uid: 'u' })?.video === 'dQw4w9WgXcQ', 'a YouTube row holds the video\'s id');
  check([undefined, '', '  '].every(name => cleanRecording({ ...row, name, kind: 'youtube', video: 'dQw4w9WgXcQ' })?.name === ''), 'a video needs no name of one\'s own, and its row then holds none');
  const stored = recordingOf('r1', { ...row, state: 'ready', size: 9, type: 'audio/mp4', at: 3, uid: 'u', exp: 1 });
  check(stored?.id === 'r1' && stored.size === 9 && stored.type === 'audio/mp4' && !('uid' in stored) && !('exp' in stored), 'a stored row is read as its own fields');
  check(recordingOf('r1', { state: 'gone', exp: 0 }) === null && recordingOf('r1', { ...row, state: 'gone', type: 'audio/mp4' }) === null && recordingOf('r1', undefined) === null && recordingOf('r1', { ...row, state: 'ready', type: 'text/html' }) === null, 'one being deleted, or not sound, is not shown');
  check(nameFromFile('03_Largo_live.mp3') === '03 Largo live' && nameFromFile('.mp3') === 'Recording' && nameFromFile('Op. 95') === 'Op. 95', 'a file\'s name is where its row starts');
  check(recordingPath('p1', 'abc') === 'members/recordings/p1/abc', 'the one path of a recording');
}

// ── Shared with the orchestra (#reader-share) ──
{
  const j = (v: unknown) => JSON.stringify(shareOf(v));
  check(j({ all: true }) === '{"all":true}' && j({ parts: ['Flute 1', 'Flute 1', 'Oboe'] }) === '{"parts":["Flute 1","Oboe"]}', 'every part, or these');
  check([null, undefined, {}, 'all', { all: false }, { all: 'true' }, { all: 1 }, { parts: [] }, { parts: 'Flute 1' }, { parts: [''] }, { parts: ['Flute 1', null] }, { all: false, parts: ['Flute 1'] }, { all: true, parts: ['Flute 1'] }, { parts: Array(201).fill('x') }].every(v => shareOf(v) === null),
    'a damaged share is no share, never a wider one');
  const flute = ['Flute 1'];
  check(shareReaches({ all: true }, flute) && !shareReaches({ all: true }, []), 'all: everyone who holds a part of the piece, and nobody who holds none');
  check(shareReaches({ parts: ['Flute 1'] }, flute) && !shareReaches({ parts: ['Flute 2', 'flute 1', 'Flute'] }, flute), 'some: the parts named, by their exact names');
  const row = { piece: 'part/pc7', title: 'Largo', kind: 'file', name: 'R', state: 'ready', size: 9, type: 'audio/mp4', at: 3 };
  check(JSON.stringify(recordingOf('r', { ...row, share: { all: true } })?.share) === '{"all":true}' && !('share' in recordingOf('r', { ...row, share: null })!), 'a row says who has it; one no longer shared says nothing');
  check(SOUND_SLICE < 9.5 * 1024 * 1024, 'a piece of sound fits a function\'s answer');
  const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8').replace(/\s+/g, ' ');
  const share = read('../../functions/src/recordingShare.ts'), library = read('../../functions/src/memberLibrary.ts');
  check(library.includes("if (cur) { tx.set(ref, { state: 'gone', exp: 0 }); tx.delete(shareRef(db, id)); }"), 'every way a recording goes ends its share first, and only its own owner\'s');
  check(share.split('await reaching(db,').length === 2 && share.includes('pointers.map(d => reaching(db, d, held))') && share.includes('return await sharer(db, owner) ? row : null;'), 'the list and the sound ask one question, the sharer\'s role included');
  const index = read('../../functions/src/personnelIndex.ts'), at = (s: string) => { const i = index.indexOf(s, index.indexOf('export const memberLibrary =')); check(i > 0, `memberLibrary has ${s}`); return i; };
  check(at("if (caller === 'ended')") < at('if (!caller) { refuse(401') && at('if (!caller) { refuse(401') < at("body.op === 'sharedSound'") && at("body.op === 'sharedSound'") < at("body.op === 'shared' ?"), 'nobody signed out or off the roster gets as far as a shared recording');
  check(!/getSignedUrl|DownloadTokens|getDownloadURL/.test(share), 'never a link');
  for (const p of ['../../firestore.rules', '../../firestore.aiso.rules', '../../firestore.reader.rules']) check(!read(p).includes('recordingShares'), `${p}: no rule opens the shares`);
}

const gate = readFileSync(new URL('../../scripts/gate-rules.mjs', import.meta.url), 'utf8');
const rules = readFileSync(new URL('../../storage.aiso.rules', import.meta.url), 'utf8');
for (const [name, text] of [['gate-rules.mjs', gate], ['storage.aiso.rules', rules]] as const) {
  check(text.includes(`request.resource.contentType in [${AUDIO_TYPES.map(t => `'${t}'`).join(', ')}]`), `${name} takes the same three kinds`);
  check(text.includes('match /members/library-audio/{owner}/{file}'), `${name} guards the same path`);
  check(text.split(`request.resource.contentType in [${AUDIO_TYPES.map(t => `'${t}'`).join(', ')}]`).length === 3 && text.includes('match /members/recordings/{owner}/{file}'), `${name}: a recording is the same three kinds, at its own path`);
}
check(!/library-audio|members\/recordings/.test(readFileSync(new URL('../../storage.rules', import.meta.url), 'utf8')), 'the school\'s rules have no such path');
{
  const server = readFileSync(new URL('../../functions/src/memberLibrary.ts', import.meta.url), 'utf8');
  // The sweep deletes sound no row names: it must know the rows, and list the objects before it reads them.
  check(/await sweepAudio\(db, bucket, owner, now\);\s*await sweepRecordings\(db, bucket, owner, now\);/.test(server)
    && /const \[objects\] = await bucket\.getFiles\(\{ prefix: recordingPath\(owner, ''\) \}\);[\s\S]{0,80}const named = new Set\(\(await recordingsOf\(db, owner\)/.test(server), 'the sweep knows the recordings, objects listed before rows are read');
  check(/used: \[\.\.\.files\.docs, \.\.\.recordings\.docs\]\.reduce/.test(server) && server.split('await space(tx, db, caller.owner)').length === 4, 'pieces, their audio and recordings are one sum, asked by every step that takes room');
  // The standalone reader has no recordings, and its own rules know no such path.
  check(!/recBegin/.test(readFileSync(new URL('../../functions/src/readerIndex.ts', import.meta.url), 'utf8')) && !/recordings\/\{/.test(readFileSync(new URL('../../storage.reader.rules', import.meta.url), 'utf8')), 'the standalone reader keeps the one-recording route alone');
}

if (failed) { console.error(`${failed} failed`); process.exit(1); }
console.log('libraryAudio selfcheck: ok');
