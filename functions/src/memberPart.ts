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
import { callsUntil, isOver, memberView, partAllowed } from '../../src/shared/memberView.ts';
import { calledIds } from '../../src/director/personnel/personnelOrder.ts';
import type { CalendarEvent, Contract } from '../../src/director/types.ts';

export const MAX_PART_BYTES = 9 * 1024 * 1024;
const TOO_LARGE = 'That part is too large to send. Tell the office.';
/** An object with no size (or none at all) is not served: nobody can say what it holds. */
const UNCHECKED = 'That part could not be checked, so it was not sent. Tell the office.';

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

type Bucket = { file(path: string): { getMetadata(): Promise<[{ size?: string | number }, ...unknown[]]>; download(): Promise<[Buffer]> } };
export type PartAnswer = { status: 200; bytes: Buffer } | { status: 400 | 403 | 404 | 413 | 422; message: string };

/**
 * `clock` is the org's date and time (orgClock), the player page's own clock:
 * the page reads its calls from today to callsUntil(today) and drops one that
 * is over (isOver), and so does this, so a part is served only for a piece on
 * a service the player is called to and the page still lists.
 */
export async function servePart(
  db: Firestore, bucket: Bucket, personnelId: string, path: unknown, clock: { today: string; now: string },
): Promise<PartAnswer> {
  if (typeof path !== 'string' || path.length > 500 || !path.startsWith('members/parts/')) return { status: 400, message: 'Which part?' };
  const pieceId = path.split('/')[2] ?? '';
  if (!pieceId) return { status: 400, message: 'Which part?' };
  const { today, now } = clock;
  const docs = (list: { id: string; data(): DocumentData | undefined }[]) => list.map(d => ({ id: d.id, data: d.data() ?? {} }));
  const [piece, person, contracts, events] = await Promise.all([
    db.doc(`repertoire/${pieceId}`).get(),
    db.doc(`personnel/${personnelId}`).get(),
    // Their contracts, as memberHome reads them.
    db.collection('contracts').where('personnelId', '==', personnelId).get(),
    // The page's own events window: calledIds reads a rehearsal's concerts from this same list.
    db.collection('events').where('date', '>=', today).where('date', '<=', callsUntil(today)).get(),
  ]);
  if (!piece.exists) return { status: 404, message: 'That part is not posted any more.' };
  // The player's calls, as their page finds them (MemberApp: calledIds over
  // memberHome's contracts, given the events; callPlan drops one that is over).
  // The school's seeded `reh-` ids, which the page's normalizeEvent retypes,
  // never exist in a personnel org.
  const visible = memberView(personnelId, person.data(), undefined, docs(contracts.docs), []).contracts as unknown as Contract[];
  const evs = events.docs.map(d => ({ id: d.id, ...d.data() }) as CalendarEvent);
  const calls = evs.filter(e => calledIds(visible, e, evs).has(personnelId) && !isOver(e, today, now));
  // Extra seats, part changes and principals' chairs: only the called services' records.
  const concerts = calls.length ? (await db.getAll(...calls.map(e => db.doc(`concertPersonnel/${e.id}`)))).filter(d => d.exists) : [];
  const view = memberView(personnelId, person.data(), undefined, docs(contracts.docs), [], docs(concerts),
    await principalRows(db, concerts, personnelId));
  if (!partAllowed(view, { id: piece.id, eventIds: piece.get('eventIds'), memberParts: piece.get('memberParts') }, calls, path)) {
    return { status: 403, message: 'That part is not yours. Ask the office if it should be.' };
  }
  // The size from the object's metadata first: a file too large is never downloaded.
  const file = bucket.file(path);
  const [meta] = await file.getMetadata();
  const size = Number(meta.size);
  if (!Number.isFinite(size) || size <= 0) return { status: 422, message: UNCHECKED };
  if (size > MAX_PART_BYTES) return { status: 413, message: TOO_LARGE };
  const [bytes] = await file.download();
  if (bytes.length > MAX_PART_BYTES) return { status: 413, message: TOO_LARGE };
  return { status: 200, bytes };
}
