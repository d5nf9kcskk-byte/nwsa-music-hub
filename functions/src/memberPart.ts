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
import { callsUntil, memberView, partAllowed } from '../../src/shared/memberView.ts';
import { calledIds } from '../../src/director/personnel/personnelOrder.ts';
import type { CalendarEvent, Contract } from '../../src/director/types.ts';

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

/**
 * `today` is the org's date (todayInZone): the player page reads its calls
 * from today to callsUntil(today), and so does this, so a part is served only
 * for a piece on a service the player is called to in that window.
 */
export async function servePart(db: Firestore, bucket: Bucket, personnelId: string, path: unknown, today: string): Promise<PartAnswer> {
  if (typeof path !== 'string' || path.length > 500 || !path.startsWith('members/parts/')) return { status: 400, message: 'Which part?' };
  const pieceId = path.split('/')[2] ?? '';
  if (!pieceId) return { status: 400, message: 'Which part?' };
  const docs = (q: { docs: { id: string; data(): DocumentData }[] }) => q.docs.map(d => ({ id: d.id, data: d.data() }));
  const [piece, person, contracts, concerts, events] = await Promise.all([
    db.doc(`repertoire/${pieceId}`).get(),
    db.doc(`personnel/${personnelId}`).get(),
    // Their contracts, extra seats, part changes and principals' chairs, as memberHome reads them.
    db.collection('contracts').where('personnelId', '==', personnelId).get(),
    db.collection('concertPersonnel').get(),
    // The page's own events window: calledIds reads a rehearsal's concerts from this same list.
    db.collection('events').where('date', '>=', today).where('date', '<=', callsUntil(today)).get(),
  ]);
  if (!piece.exists) return { status: 404, message: 'That part is not posted any more.' };
  const view = memberView(personnelId, person.data(), undefined, docs(contracts), [], docs(concerts),
    await principalRows(db, concerts.docs, personnelId));
  // The player's calls, as their page finds them (MemberApp: calledIds over
  // memberHome's contracts, given the events). The school's seeded `reh-` ids, which
  // the page's normalizeEvent retypes, never exist in a personnel org.
  const evs = events.docs.map(d => ({ id: d.id, ...d.data() }) as CalendarEvent);
  const calls = evs.filter(e => calledIds(view.contracts as unknown as Contract[], e, evs).has(personnelId));
  if (!partAllowed(view, { id: piece.id, eventIds: piece.get('eventIds'), memberParts: piece.get('memberParts') }, calls, path)) {
    return { status: 403, message: 'That part is not yours. Ask the librarian if it should be.' };
  }
  const [bytes] = await bucket.file(path).download();
  if (bytes.length > MAX_PART_BYTES) return { status: 413, message: 'That part is too large to send. Tell the librarian.' };
  return { status: 200, bytes };
}
