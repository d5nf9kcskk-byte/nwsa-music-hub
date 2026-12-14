/**
 * Audio with a piece (#reader-longtail): a file is known by its own first
 * bytes, a stored record is read with nothing trusted, and the Storage rule
 * names the same kinds and the same path as the code.
 *   node --experimental-strip-types src/shared/libraryAudio.selfcheck.ts
 */
import { readFileSync } from 'node:fs';
import { AUDIO_TYPES, audioKind, audioOf, audioPath } from './libraryAudio.ts';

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

const gate = readFileSync(new URL('../../scripts/gate-rules.mjs', import.meta.url), 'utf8');
const rules = readFileSync(new URL('../../storage.aiso.rules', import.meta.url), 'utf8');
for (const [name, text] of [['gate-rules.mjs', gate], ['storage.aiso.rules', rules]] as const) {
  check(text.includes(`request.resource.contentType in [${AUDIO_TYPES.map(t => `'${t}'`).join(', ')}]`), `${name} takes the same three kinds`);
  check(text.includes('match /members/library-audio/{owner}/{file}'), `${name} guards the same path`);
}
check(!readFileSync(new URL('../../storage.rules', import.meta.url), 'utf8').includes('library-audio'), 'the school\'s rules have no such path');

if (failed) { console.error(`${failed} failed`); process.exit(1); }
console.log('libraryAudio selfcheck: ok');
