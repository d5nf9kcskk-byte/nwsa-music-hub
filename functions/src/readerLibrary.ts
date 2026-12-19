/**
 * The standalone reader's library, the server's half
 * (docs/fair-copy/reader-standalone.md): one person's own PDFs, in the
 * reader's own Firebase project. Deployed by functions/src/readerIndex.ts,
 * never in an orchestra's project.
 *
 * It is an orchestra's member library (memberLibrary.ts) with the reader's
 * limits: the ticket, the quota counted in a transaction, the sweep, the
 * delete and the recordings are that file's own code, called as they are.
 * What differs is here and nowhere else:
 *   - a piece can be READER_FILE_BYTES (200 MB, src/shared/readerLimits.ts);
 *   - the room is READER_QUOTA_BYTES (500 MB), or READER_OWNER_QUOTA_BYTES
 *     (20 GB) for the one account the deploy names as the owner's;
 *   - an upload may take READER_PENDING_MS (an hour: 200 MB on a slow line);
 *   - the check-in reads the file as a stream, so a 200 MB PDF is never held
 *     in memory whole.
 * Whose library is the caller's own account id: one person, no roster.
 */
import { createHash } from 'node:crypto';
import type { Firestore } from 'firebase-admin/firestore';
import { cleanMeta, FILE_ID, libraryPath, mb } from '../../src/shared/library.ts';
import { READER_FILE_BYTES, READER_OWNER_QUOTA_BYTES, READER_PENDING_MS, READER_QUOTA_BYTES } from '../../src/shared/readerLimits.ts';
import { gone, pictureCommit, plain, reserve, sweep, type LibraryBucket, type LibraryCaller, type Refusal } from './memberLibrary.ts';

type Ok<T> = { status: 200 } & T;
const no = (status: Refusal['status'], message: string): Refusal => ({ status, message });
const LATE = 'That upload ran out of time. Add the piece again.';

/**
 * The account behind a Bearer token: the token checked (and not revoked: a
 * deleted account's is refused), with a proven address, as the reader's
 * access rules ask. Its library is its own account id. null otherwise.
 */
export async function readerCaller(
  auth: { verifyIdToken(token: string, checkRevoked?: boolean): Promise<{ uid?: unknown; email?: unknown; email_verified?: unknown; auth_time?: unknown }> }, idToken: string,
): Promise<(LibraryCaller & { email: string; authTime: unknown }) | null> {
  const claims = await auth.verifyIdToken(idToken, true).catch(() => null);
  if (!claims || claims.email_verified !== true || typeof claims.uid !== 'string' || !claims.uid) return null;
  return { owner: claims.uid, uid: claims.uid, name: '', email: typeof claims.email === 'string' ? claims.email : '', authTime: claims.auth_time };
}

/** The room one account has: the owner's, named at deploy, or everyone else's. */
export const quotaFor = (email: string, ownerEmail: string | undefined): number =>
  ownerEmail && email && email.trim().toLowerCase() === ownerEmail.trim().toLowerCase() ? READER_OWNER_QUOTA_BYTES : READER_QUOTA_BYTES;

/** Step 1: may this person add a PDF of this size? Yes: a ticket the Storage rule will read. */
export async function readerBegin(
  db: Firestore, bucket: LibraryBucket, caller: LibraryCaller, quota: number,
  body: { size?: unknown; title?: unknown; composer?: unknown; tags?: unknown; hire?: unknown }, now = Date.now(),
): Promise<Refusal | Ok<{ fileId: string; path: string }>> {
  const meta = cleanMeta(body);
  if (!meta) return no(400, 'Give the piece a title.');
  const size = body.size;
  if (typeof size !== 'number' || !Number.isInteger(size) || size <= 0) return no(400, 'That file is empty.');
  if (size > READER_FILE_BYTES) return no(413, `That file is ${mb(size)}. One piece can be ${mb(READER_FILE_BYTES)} at most.`);
  await sweep(db, bucket, caller.owner, now);
  // The room is the server's to say, written before it is counted: reserve reads it in its transaction.
  await db.doc(`library/${caller.owner}`).set({ quota }, { merge: true });
  const got = await reserve(db, caller, size, { ...meta, state: 'pending' }, now);
  if ('status' in got) return got;
  // A longer time to arrive than an orchestra's 25 MB pieces need.
  await db.doc(`library/${caller.owner}/files/${got.fileId}`).update({ exp: now + READER_PENDING_MS });
  return { status: 200, fileId: got.fileId, path: libraryPath(caller.owner, got.fileId) };
}

/** What the check-in needs of a stored file, beyond memberLibrary's: its bytes as a stream. */
export type StreamFile = { createReadStream(opts?: { decompress?: boolean }): AsyncIterable<Buffer> };

/**
 * Step 3: the bytes are up; look at them, as memberLibrary's commit does,
 * read as a stream: the real size against the ticket and the limit, a PDF's
 * own first bytes (the type a browser names is only a word), and the sha256
 * the reader checks a kept copy against. Anything wrong and the object and
 * the record are deleted.
 */
export async function readerCommit(
  db: Firestore, bucket: LibraryBucket, caller: LibraryCaller, fileId: unknown, now = Date.now(),
): Promise<Refusal | Ok<{ sha256: string; size: number }>> {
  if (typeof fileId !== 'string' || !FILE_ID.test(fileId)) return no(400, 'Which piece?');
  const ref = db.doc(`library/${caller.owner}/files/${fileId}`);
  const snap = await ref.get();
  if (!snap.exists) return no(404, LATE);
  if (snap.get('state') === 'ready') return { status: 200, sha256: String(snap.get('sha256') ?? ''), size: Number(snap.get('size')) || 0 };
  if (snap.get('state') !== 'pending') return no(409, 'That piece is still arriving.');
  if (Number(snap.get('exp')) < now) { await gone(db, bucket, caller.owner, fileId); return no(404, LATE); }
  const file = bucket.file(libraryPath(caller.owner, fileId));
  if (!(await file.exists())[0]) return no(409, 'The upload did not finish. Try again.');
  const [meta] = await file.getMetadata();
  const size = Number(meta.size);
  if (!Number.isFinite(size) || size <= 0 || size > READER_FILE_BYTES || size > Number(snap.get('size'))) {
    await gone(db, bucket, caller.owner, fileId);
    return no(413, `That file is larger than it said. One piece can be ${mb(READER_FILE_BYTES)} at most.`);
  }
  const hash = createHash('sha256');
  let read = 0;
  let head = Buffer.alloc(0);
  // As stored: bytes marked as gzip are not unpacked here.
  for await (const chunk of (file as unknown as StreamFile).createReadStream({ decompress: false })) {
    if (head.length < 1024) head = Buffer.concat([head, chunk]).subarray(0, 1024);
    hash.update(chunk);
    read += chunk.length;
    if (read > size) break;
  }
  // A PDF starts "%PDF-" (readers allow a little junk before it; this allows none past the first kilobyte).
  if (read !== size || !head.includes('%PDF-')) {
    await gone(db, bucket, caller.owner, fileId);
    return no(415, 'That file is not a PDF, so it was not added.');
  }
  const sha256 = hash.digest('hex');
  await plain(file);
  const done = await db.runTransaction(async tx => {
    const cur = await tx.get(ref);
    if (!cur.exists) return false;
    if (cur.get('state') === 'ready') return true;
    if (Number(cur.get('exp')) < Date.now()) return false;
    const rest = { ...cur.data() };
    delete rest.exp;
    tx.set(ref, { ...rest, state: 'ready', size, sha256 });
    return true;
  });
  if (!done) { await gone(db, bucket, caller.owner, fileId); return no(404, LATE); }
  return { status: 200, sha256, size };
}

/**
 * A picture on the person's own marks, just uploaded (#reader-pictures):
 * memberLibrary's own step, which takes Storage's download link off. Its
 * "not here yet" words name the Hub; the reader has none.
 */
export async function readerPicture(bucket: LibraryBucket, caller: LibraryCaller, id: unknown): Promise<Refusal | Ok<object>> {
  const answer = await pictureCommit(bucket, caller, id);
  return answer.status === 404 ? no(404, 'That picture has not arrived yet.') : answer;
}
