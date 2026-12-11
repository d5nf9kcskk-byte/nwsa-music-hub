/**
 * One of a player's own parts, as bytes (#parts-guard, personnel orgs).
 *
 * Storage `members/parts/**` is staff-only: a rule cannot tell which chair a
 * player sits in, and Storage `read` includes listing, so any member could
 * otherwise enumerate and download every rental part. The `memberPart`
 * function (personnelIndex.ts) checks the caller is a member, then asks this:
 * the path must be theirs by partAllowed() (src/shared/memberView.ts), the
 * same partsForPlayer() answer their page shows. The Admin SDK reads the
 * object; no link to it ever exists.
 *
 * ponytail: bytes in the response body, so a part over MAX_PART_BYTES (a 1st
 * gen function answers at most 10 MB) is refused with words; hand out a
 * 5-minute signed URL instead if a real part ever gets that big.
 */
import type { DocumentData, Firestore } from 'firebase-admin/firestore';
import { memberView, partAllowed } from '../../src/shared/memberView.ts';

export const MAX_PART_BYTES = 9 * 1024 * 1024;

/**
 * The roster rows of the concerts' principals (#section-principal): memberView
 * reads only their section and seat, to seat whoever they move out of chair 1.
 * memberHome (the chairs the page shows) and servePart (the part it serves)
 * both read them here, so the two always seat the player the same way.
 */
export async function principalRows(
  db: Firestore, concerts: { get(field: string): unknown }[], personnelId: string,
): Promise<{ id: string; data: DocumentData }[]> {
  const ids = [...new Set(concerts.flatMap(d => (Array.isArray(d.get('principals')) ? d.get('principals') as { personnelId?: unknown }[] : [])
    .map(x => x?.personnelId).filter((x): x is string => typeof x === 'string' && !!x && !x.includes('/') && x !== personnelId)))];
  const rows = ids.length ? await db.getAll(...ids.map(x => db.doc(`personnel/${x}`))) : [];
  return rows.filter(d => d.exists).map(d => ({ id: d.id, data: d.data() ?? {} }));
}

type Bucket = { file(path: string): { download(): Promise<[Buffer]> } };
export type PartAnswer = { status: 200; bytes: Buffer } | { status: 400 | 403 | 404 | 413; message: string };

export async function servePart(db: Firestore, bucket: Bucket, personnelId: string, path: unknown): Promise<PartAnswer> {
  if (typeof path !== 'string' || path.length > 500 || !path.startsWith('members/parts/')) return { status: 400, message: 'Which part?' };
  const pieceId = path.split('/')[2] ?? '';
  if (!pieceId) return { status: 400, message: 'Which part?' };
  const [piece, person, concerts, events] = await Promise.all([
    db.doc(`repertoire/${pieceId}`).get(),
    db.doc(`personnel/${personnelId}`).get(),
    // Their extra seats, part changes and principals' chairs, as memberHome reads them.
    db.collection('concertPersonnel').get(),
    db.collection('events').where('pieceIds', 'array-contains', pieceId).get(),
  ]);
  if (!piece.exists) return { status: 404, message: 'That part is not posted any more.' };
  const view = memberView(personnelId, person.data(), undefined, [], [], concerts.docs.map(d => ({ id: d.id, data: d.data() })),
    await principalRows(db, concerts.docs, personnelId));
  const on = piece.get('eventIds');
  const eventIds = [...new Set([...(Array.isArray(on) ? on.filter((x): x is string => typeof x === 'string') : []), ...events.docs.map(d => d.id)])];
  if (!partAllowed(view, { id: piece.id, memberParts: piece.get('memberParts') }, eventIds, path)) {
    return { status: 403, message: 'That part is not yours. Ask the librarian if it should be.' };
  }
  const [bytes] = await bucket.file(path).download();
  if (bytes.length > MAX_PART_BYTES) return { status: 413, message: 'That part is too large to send. Tell the librarian.' };
  return { status: 200, bytes };
}
