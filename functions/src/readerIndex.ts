/**
 * The standalone reader's Cloud Functions (docs/fair-copy/reader-standalone.md),
 * deployed only to the reader's own Firebase project:
 *
 *   node functions/build-org.mjs reader   (builds this file, never personnelIndex.ts)
 *   firebase deploy --config firebase.reader.json --project <the reader's project>
 *
 *   memberLibrary   one person's own PDFs: begin (the quota, a ticket), commit
 *                   (looks at what arrived, as a stream), delete, a
 *                   recording beside a piece, and a picture on their marks.
 *                   Named as an orchestra's is, so the reader's page calls
 *                   it the same way.
 *   readerBeforeCreate, readerBeforeSignIn
 *                   Firebase Auth's blocking functions: no account is made
 *                   or opened but by Google or an email link (readerAuth.ts
 *                   says why). They need Identity Platform switched on in
 *                   the project, which is Grant's step in the docs.
 *
 * Who is asking: the Firebase ID token in the Authorization header, verified
 * here, with a proven address (email_verified), as the reader's access rules
 * ask. The library's owner is that account's own id: one person, no roster,
 * nothing sent to anyone. It answers pages from the reader's own address only.
 * Nothing an orchestra's functions do is here, and nothing here is in theirs.
 */
import { auth, runWith, https } from 'firebase-functions/v1';
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';
import ORG from '../../config/orgs/nwsa.json' with { type: 'json' };
import { audioBegin, audioCommit, audioRemove, remove, type LibraryBucket, type LibraryCaller } from './memberLibrary.ts';
import { quotaFor, readerBegin, readerCommit, readerPicture } from './readerLibrary.ts';
import { NO_PASSWORDS, signInAllowed } from './readerAuth.ts';

initializeApp();

/** The page that may call: the reader's own address (build-org.mjs swaps the org config in). */
const ALLOWED_ORIGIN = new URL(ORG.publicUrl).origin;
const SIGNED_OUT = 'You are signed out. Sign in again, then try once more.';

type Req = Parameters<Parameters<typeof https.onRequest>[0]>[0];
type Res = Parameters<Parameters<typeof https.onRequest>[0]>[1];

function cors(req: Req, res: Res): boolean {
  res.set('Access-Control-Allow-Origin', ALLOWED_ORIGIN);
  res.set('Vary', 'Origin');
  res.set('Cache-Control', 'no-store');
  if (req.method !== 'OPTIONS') return false;
  res.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.set('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.set('Access-Control-Max-Age', '3600');
  res.status(204).send('');
  return true;
}

/** The account behind a Bearer token, with a proven address; null otherwise. */
export async function readerCaller(idToken: string): Promise<(LibraryCaller & { email: string }) | null> {
  const claims = await getAuth().verifyIdToken(idToken, true).catch(() => null);
  if (!claims || claims.email_verified !== true || typeof claims.uid !== 'string' || !claims.uid) return null;
  return { owner: claims.uid, uid: claims.uid, name: '', email: typeof claims.email === 'string' ? claims.email : '' };
}

/**
 * The library. POST { op, ... } with the person's Bearer token. Answers
 * { ok: true, ... } or { ok: false, message } in plain words. At most 20 at
 * once, as an orchestra's; five minutes, for reading a 200 MB file back.
 */
export const memberLibrary = runWith({ maxInstances: 20, timeoutSeconds: 300, memory: '512MB' }).https.onRequest(async (req, res) => {
  if (cors(req, res)) return;
  const refuse = (status: number, message: string) => { res.status(status).json({ ok: false, message }); };
  if (req.method !== 'POST') { refuse(405, 'That did not go through. Try again.'); return; }
  const header = req.get('Authorization') ?? '';
  const idToken = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!idToken) { refuse(401, SIGNED_OUT); return; }
  try {
    const caller = await readerCaller(idToken);
    if (!caller) { refuse(401, SIGNED_OUT); return; }
    const db = getFirestore(), bucket = getStorage().bucket() as unknown as LibraryBucket;
    const body = (req.body ?? {}) as Record<string, unknown>;
    // The owner's account is named at deploy (READER_OWNER_EMAIL, from a repository secret), never in the repo.
    const answer = body.op === 'begin' ? await readerBegin(db, bucket, caller, quotaFor(caller.email, process.env.READER_OWNER_EMAIL), body)
      : body.op === 'commit' ? await readerCommit(db, bucket, caller, body.fileId)
      : body.op === 'delete' ? await remove(db, bucket, caller, body.fileId)
      : body.op === 'audioBegin' ? await audioBegin(db, bucket, caller, body)
      : body.op === 'audioCommit' ? await audioCommit(db, bucket, caller, body.fileId, body.ticket)
      : body.op === 'audioDelete' ? await audioRemove(db, bucket, caller, body.fileId)
      : body.op === 'picture' ? await readerPicture(bucket, caller, body.id)
      : { status: 400 as const, message: 'That did not go through. Try again.' };
    if (answer.status !== 200) { refuse(answer.status, answer.message); return; }
    res.status(200).json({ ...answer, ok: true });
  } catch (err) {
    console.error('memberLibrary failed:', (err as { code?: unknown } | null)?.code ?? 'unknown');
    refuse(500, 'That did not work on our side. Try again in a moment.');
  }
});

/** No account is made but by Google or an email link (readerAuth.ts). */
export const readerBeforeCreate = runWith({ maxInstances: 10 }).auth.user().beforeCreate((_user, context) => {
  if (!signInAllowed(context.eventType)) throw new auth.HttpsError('permission-denied', NO_PASSWORDS);
});

/** ...and none is opened another way, a password set on it afterwards included. */
export const readerBeforeSignIn = runWith({ maxInstances: 10 }).auth.user().beforeSignIn((_user, context) => {
  if (!signInAllowed(context.eventType)) throw new auth.HttpsError('permission-denied', NO_PASSWORDS);
});
