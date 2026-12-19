#!/usr/bin/env node
/**
 * The ways into the standalone reader (functions/src/readerAuth.ts,
 * readerIndex.ts; docs/fair-copy/reader-standalone.md), asked of the real
 * blocking functions on the Auth and Functions emulators:
 *
 *   npm --prefix functions ci && node functions/build-org.mjs reader && \
 *   firebase emulators:exec --config firebase.emulators.reader.json \
 *     --only auth,firestore,storage,functions --project demo-reader-signin \
 *     "node scripts/reader-signin.emulator-check.mjs"
 *
 * The danger it closes: email links need Firebase's Email/Password setting
 * on, which also lets anyone make a password account for someone else's
 * address before they first sign in; their link would then open that same
 * account, password and all. Here: a password sign-up is refused, so no such
 * account exists; the owner's email link makes their account, proven; the
 * attacker's password opens nothing; Google works. Then the library
 * function itself, over HTTP as the page calls it (the built bundle, its
 * steps, its answer to a browser's preflight, and the reader's own 200 MB
 * limit rather than an orchestra's 25 MB). Project ids must start with
 * demo-. Everything here is made up.
 */
import { initializeApp } from 'firebase/app';
import { getStorage, connectStorageEmulator, ref, uploadBytes, uploadBytesResumable } from 'firebase/storage';
import { readFileSync } from 'node:fs';
import {
  getAuth, connectAuthEmulator, createUserWithEmailAndPassword, signInWithEmailAndPassword, sendSignInLinkToEmail, signInWithEmailLink,
  signInWithCredential, updatePassword, GoogleAuthProvider,
} from 'firebase/auth';

const PROJECT = process.env.GCLOUD_PROJECT || 'demo-reader-signin';
if (!PROJECT.startsWith('demo-')) { console.error('Refusing: the project id must start with demo-.'); process.exit(2); }
const HOST = process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9099';

let failed = 0;
let asked = 0;
const say = (ok, label, detail = '') => { asked++; if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}${!ok && detail ? ` (${detail})` : ''}`); };
const refusedByReader = e => /Sign in with Google, or with a link sent to your email/.test(e?.message ?? '');
let n = 0;
const client = () => { const a = getAuth(initializeApp({ apiKey: 'demo-key', projectId: PROJECT, storageBucket: `${PROJECT}.appspot.com` }, `c${n++}`)); connectAuthEmulator(a, `http://${HOST}`, { disableWarnings: true }); return a; };
async function refused(label, fn) {
  try { await fn(); say(false, label, 'let in'); } catch (e) { say(refusedByReader(e), label, `${e?.code} ${e?.message}`); }
}

await refused('a password sign-up for someone else\'s address is refused by the reader', () =>
  createUserWithEmailAndPassword(client(), 'owner@example.test', 'attacker chose this'));

const mine = client();
await sendSignInLinkToEmail(mine, 'owner@example.test', { url: 'https://reader.fair-copy.example/', handleCodeInApp: true });
const { oobCodes } = await (await fetch(`http://${HOST}/emulator/v1/projects/${PROJECT}/oobCodes`)).json();
const link = oobCodes.filter(c => c.email === 'owner@example.test').at(-1)?.oobLink;
let owner = null;
try { owner = (await signInWithEmailLink(mine, 'owner@example.test', link)).user; } catch (e) { say(false, 'the owner\'s email link makes their account', `${e?.code} ${e?.message}`); }
if (owner) say(owner.emailVerified === true, 'the owner\'s email link makes their account, with the address proven');

try { await signInWithEmailAndPassword(client(), 'owner@example.test', 'attacker chose this'); say(false, 'the attacker\'s password opens nothing', 'opened'); }
catch { say(true, 'the attacker\'s password opens nothing'); }

// A password set on the account afterwards opens nothing either: the sign-in is refused, not only the sign-up.
if (owner) {
  await updatePassword(owner, 'set later on this account');
  await refused('a password set on the account later does not open it', () =>
    signInWithEmailAndPassword(client(), 'owner@example.test', 'set later on this account'));
}

let player = null;
const googleApp = client();
try {
  ({ user: player } = await signInWithCredential(googleApp, GoogleAuthProvider.credential(JSON.stringify({ sub: 'google-1', email: 'player@example.test', email_verified: true }))));
  say(player.emailVerified === true, 'Google makes and opens an account');
} catch (e) { say(false, 'Google makes and opens an account', `${e?.code} ${e?.message}`); }

// ── The library function, over HTTP, as the page calls it ──
// emulators:exec names the hub, which knows where the functions emulator listens.
const hub = process.env.FIREBASE_EMULATOR_HUB;
const fnInfo = hub ? (await (await fetch(`http://${hub}/emulators`)).json()).functions : null;
const FN = fnInfo ? `${fnInfo.host}:${fnInfo.port}` : '127.0.0.1:5001';
const ST_HOST = process.env.FIREBASE_STORAGE_EMULATOR_HOST || '127.0.0.1:9199';
const URL_ = `http://${FN}/${PROJECT}/us-central1/memberLibrary`;
const ORIGIN = new URL(JSON.parse(readFileSync(new URL('../config/orgs/reader.json', import.meta.url), 'utf8')).publicUrl).origin;
if (player) {
  const token = await player.getIdToken();
  const post = async (body, auth = true) => {
    const r = await fetch(URL_, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(auth ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
    return { status: r.status, ...(await r.json().catch(() => ({}))) };
  };
  const pre = await fetch(URL_, { method: 'OPTIONS', headers: { Origin: ORIGIN, 'Access-Control-Request-Method': 'POST' } });
  say(pre.status === 204 && pre.headers.get('access-control-allow-origin') === ORIGIN && /Authorization/.test(pre.headers.get('access-control-allow-headers') ?? ''),
    'a browser\'s preflight from the reader\'s own address is answered', `${pre.status} ${pre.headers.get('access-control-allow-origin')}`);
  say((await post({ op: 'begin', title: 'x', size: 10 }, false)).status === 401, 'no sign-in, no library');
  say((await post({ op: 'send' })).status === 400 && (await post({})).status === 400, 'an orchestra\'s step, or none, is refused');

  // 26 MB: past an orchestra's 25 MB, within the reader's 200 MB, so only the reader's own steps take it.
  const st = getStorage(googleApp.app);
  connectStorageEmulator(st, ...ST_HOST.split(':').map((v, i) => (i ? Number(v) : v)));
  const size = 26 * 1024 * 1024;
  const bytes = new Uint8Array(size); bytes.set(new TextEncoder().encode('%PDF-1.7\n'));
  const begun = await post({ op: 'begin', title: 'A long score', size });
  say(begun.status === 200 && typeof begun.path === 'string', 'begin gives a ticket for a 26 MB piece', `${begun.status} ${begun.message ?? ''}`);
  if (begun.status === 200) {
    try {
      await new Promise((done, fail) => uploadBytesResumable(ref(st, begun.path), bytes, { contentType: 'application/pdf' }).on('state_changed', null, fail, done));
      const done = await post({ op: 'commit', fileId: begun.fileId });
      say(done.status === 200, 'commit checks it in, as the reader\'s own step', `${done.status} ${done.message ?? ''}`);
    } catch (e) { say(false, 'the 26 MB piece goes up', `${e?.code} ${e?.message}`); }
  }

  const id = 'p'.repeat(20);
  try {
    await uploadBytes(ref(st, `members/markImages/${player.uid}/${id}`), new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10]), { contentType: 'image/jpeg' });
    const pic = await post({ op: 'picture', id });
    say(pic.status === 200, 'a picture on a mark is checked in', `${pic.status} ${pic.message ?? ''}`);
  } catch (e) { say(false, 'a picture on a mark goes up', `${e?.code} ${e?.message}`); }
}

console.log(`\n${asked} asked, ${failed} failed`);
process.exit(failed ? 1 : 0);
