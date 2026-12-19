#!/usr/bin/env node
/**
 * The ways into the standalone reader (functions/src/readerAuth.ts,
 * readerIndex.ts; docs/fair-copy/reader-standalone.md), asked of the real
 * blocking functions on the Auth and Functions emulators:
 *
 *   npm --prefix functions ci && node functions/build-org.mjs reader && \
 *   firebase emulators:exec --config firebase.emulators.reader.json \
 *     --only auth,functions --project demo-reader-signin \
 *     "node scripts/reader-signin.emulator-check.mjs"
 *
 * The danger it closes: email links need Firebase's Email/Password setting
 * on, which also lets anyone make a password account for someone else's
 * address before they first sign in; their link would then open that same
 * account, password and all. Here: a password sign-up is refused, so no such
 * account exists; the owner's email link makes their account, proven; the
 * attacker's password opens nothing; Google works. Project ids must start
 * with demo-. Everything here is made up.
 */
import { initializeApp } from 'firebase/app';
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
const client = () => { const a = getAuth(initializeApp({ apiKey: 'demo-key', projectId: PROJECT }, `c${n++}`)); connectAuthEmulator(a, `http://${HOST}`, { disableWarnings: true }); return a; };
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

try {
  const { user } = await signInWithCredential(client(), GoogleAuthProvider.credential(JSON.stringify({ sub: 'google-1', email: 'player@example.test', email_verified: true })));
  say(user.emailVerified === true, 'Google makes and opens an account');
} catch (e) { say(false, 'Google makes and opens an account', `${e?.code} ${e?.message}`); }

console.log(`\n${asked} asked, ${failed} failed`);
process.exit(failed ? 1 : 0);
