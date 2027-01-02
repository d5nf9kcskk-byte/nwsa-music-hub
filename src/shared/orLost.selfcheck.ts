// An upload whose connection was lost ends in an error within about 30 seconds; a slow one never does (#stalled-uploads).
import { readFileSync, readdirSync } from 'node:fs';
import { orLost } from './orLost';
import { LOST, withRetry } from './withRetry';

let bad = 0;
const check = (ok: unknown, what: string) => { if (!ok) { bad++; console.error(`FAIL ${what}`); } };

// A second lasts 4 ms here.
const real = globalThis.setTimeout;
globalThis.setTimeout = ((f: () => void, ms = 0) => real(f, ms / 250)) as typeof setTimeout;
let net: 'up' | 'down' | 'silent' = 'up', asked = 0;
globalThis.fetch = (() => { asked++; return net === 'up' ? Promise.resolve(new Response()) : net === 'down' ? Promise.reject(new TypeError('no')) : new Promise(() => {}); }) as typeof fetch;
const seconds = (n: number) => new Promise<void>(r => setTimeout(r, n * 1000));
const forever = new Promise<never>(() => {});
const ends = (p: Promise<unknown>, limit: number) => Promise.race([p.then(() => 'done', (e: { code?: string }) => e.code ?? 'error'), seconds(limit).then(() => 'still going')]);

for (const how of ['down', 'silent'] as const) {
  net = how;
  let stopped = 0, at = 0;
  const begun = asked;
  const p = orLost(forever, () => 7, () => { stopped++; }).catch((e: { code?: string }) => { at = asked - begun; throw e; });
  check(await ends(p, 90) === LOST && stopped === 1, `${how}: given up, in Storage's own code, and the work is stopped`);
  check(at === 10, `${how}: the internet is asked 10 times, a second apart, before giving up (${at})`);
}
const src = readFileSync('src/shared/orLost.ts', 'utf8');
check(/const QUIET = 20, ASK = 10;/.test(src), 'told within about 30 seconds');

net = 'up';
check(await ends(orLost(seconds(150)), 400) === 'done', 'nothing seen to move for 150 seconds, but the internet answers: never cut off');
net = 'down';
let n = 0;
const moving = setInterval(() => { n++; }, 8);
check(await ends(orLost(seconds(100), () => n), 400) === 'done', 'bytes still moving: never cut off, whatever else answers');
clearInterval(moving);
const back = ends(orLost(seconds(60)), 400);
await seconds(10); net = 'up';
check(await back === 'done', 'gone for 10 seconds and back: it carries on by itself');
check(await ends(orLost(Promise.reject(Object.assign(new Error('x'), { code: 'storage/unauthorized' }))), 90) === 'storage/unauthorized', 'any other failure comes through as it was');

let tries = 0;
net = 'down';
await withRetry(() => { tries++; return orLost(forever); }).catch(() => {});
check(tries === 1, 'a lost connection is not waited for three times over');
tries = 0;
await withRetry(() => { tries++; return Promise.reject(Object.assign(new Error('x'), { code: LOST })); }).catch(() => {});
check(tries === 3, "any other failed piece of a video is still tried three times, Storage's own limit included");

// One door: an upload started anywhere else would have no limit, and the SDK's own limit cuts slow ones off.
for (const f of readdirSync('src', { recursive: true, encoding: 'utf8' })) {
  if (!/\.tsx?$/.test(f) || f.includes('selfcheck') || f.endsWith('shared/putFile.ts')) continue;
  const code = readFileSync(`src/${f}`, 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, '');
  check(!/\b(uploadBytes|uploadBytesResumable|uploadString|maxUploadRetryTime)\b/.test(code), `src/${f} uploads through putFile`);
}
check(/return orLost\([^\n]*, \(\) => sent, \(\) => \{ task\.cancel\(\); \}\);/.test(readFileSync('src/shared/putFile.ts', 'utf8')), 'putFile watches the connection and the bytes, and stops the upload it gives up');
for (const [f, n] of Object.entries({ 'public/chunkedUpload.ts': 1, 'public/PublicAbsence.tsx': 1, 'public/components/SubmissionForm.tsx': 3, 'director/components/FileUpload.tsx': 1, 'director/member/libraryStore.ts': 1, 'director/personnel/ReplacePart.tsx': 2 })) {
  check((readFileSync(`src/${f}`, 'utf8').match(/await orLost\(/g) ?? []).length === n, `src/${f}: what an upload waits on is watched too`);
}

if (bad) process.exit(1);
console.log('orLost self-check passed');
