/**
 * Replace a posted part from the Hub (#part-replace, personnel orgs; Grant,
 * 2026-12-11). Storage `members/parts/**` takes no client writes, so staff
 * send the new PDF to the `replacePart` function (personnelIndex.ts), which
 * checks it here, writes it over the posted file with the Admin SDK, and then
 * sets that part's `sha256` on the piece. A player's saved copy no longer
 * matches it, so their page says "Updated" and fetches the new one
 * (partStore.ts isUpdated). Only a part already on the piece's card can be
 * replaced: this never posts a new part or writes anywhere else.
 */
import { createHash } from 'node:crypto';
import type { Firestore } from 'firebase-admin/firestore';
import { MAX_PART_BYTES } from './memberPart.ts';
import { entryLock, type EntryLock } from './entryLock.ts';
import { partRights, rightsBlock } from '../../src/shared/partRights.ts';

interface Bucket { file(path: string): { save(data: Buffer, opts: { contentType: string; resumable: boolean }): Promise<unknown> } }
type Part = { label: string; role: string; path: string; sha256: string; rights?: unknown; changedAt?: number };
export type ReplaceAnswer = { status: 200; sha256: string } | { status: 400 | 403 | 404 | 409 | 413; message: string };

/** The piece a posted part's path names, or '' when it is no such path. */
export const partPiece = (path: unknown): string => (typeof path !== 'string' || path.length > 500 || !path.startsWith('members/parts/')
  || path.split('/').length !== 4 || path.split('/').some(s => !s || s === '.' || s === '..') ? '' : path.split('/')[2]);

/** Which posted part, and is this a PDF it may be: the checks before any write. */
export function replaceRefusal(path: unknown, bytes: Buffer | undefined): ReplaceAnswer | { pieceId: string; path: string } {
  const pieceId = partPiece(path);
  if (!pieceId) return { status: 400, message: 'Which part?' };
  if (!bytes?.length) return { status: 400, message: 'That file is empty.' };
  if (bytes.length > MAX_PART_BYTES) return { status: 413, message: 'That file is over 9 MB, too large for players to open. Make it smaller and try again.' };
  if (bytes.subarray(0, 5).toString('latin1') !== '%PDF-') return { status: 400, message: 'That file is not a PDF.' };
  return { pieceId, path: path as string };
}

export const sha256Hex = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');

/** The claim one replacement holds on one part (signInLocks, entryLock.ts). */
export const partLockKey = (path: string) => `part__${createHash('sha256').update(path).digest('hex').slice(0, 40)}`;

export async function replacePart(db: Firestore, bucket: Bucket, path: unknown, bytes: Buffer | undefined, by: string, today: string, lock: EntryLock = entryLock(db)): Promise<ReplaceAnswer> {
  const ok = replaceRefusal(path, bytes);
  if ('status' in ok) return ok;
  // One replacement of a part at a time, so the file and the card's sha256
  // always come from the same upload.
  return lock(partLockKey(ok.path), () => swap(db, bucket, ok, bytes!, by, today));
}

async function swap(db: Firestore, bucket: Bucket, ok: { pieceId: string; path: string }, bytes: Buffer, by: string, today: string): Promise<ReplaceAnswer> {
  const ref = db.doc(`repertoire/${ok.pieceId}`);
  const card = await ref.get();
  const posted = (card.get('memberParts') ?? []) as Part[];
  const part = posted.find(p => p.path === ok.path);
  if (!part) return { status: 404, message: 'That part is not posted on this piece.' };
  // A hire part with no permission in date is not given a new copy (#reader-addon).
  // The part keeps its rights: only its sha256 changes below, and the day it changed (#part-dates).
  const blocked = rightsBlock(partRights(part, card.get('partsLicence')), today);
  if (blocked) return { status: 403, message: blocked };
  // The file first: a card that names the new sha256 must have the new file behind it.
  await bucket.file(ok.path).save(bytes, { contentType: 'application/pdf', resumable: false });
  const sha256 = sha256Hex(bytes);
  return db.runTransaction(async tx => {
    const now = ((await tx.get(ref)).get('memberParts') ?? []) as Part[];
    if (!now.some(p => p.path === ok.path)) return { status: 409, message: 'That part was taken off the piece meanwhile.' } as const;
    tx.update(ref, { memberParts: now.map(p => (p.path === ok.path ? { ...p, sha256, ...(p.sha256 === sha256 ? {} : { changedAt: Date.now() }) } : p)), updatedAt: Date.now(), updatedBy: by });
    return { status: 200, sha256 } as const;
  });
}
