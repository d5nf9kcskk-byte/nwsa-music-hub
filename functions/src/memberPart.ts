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
import { createHash } from 'node:crypto';
import type { DocumentData, Firestore } from 'firebase-admin/firestore';
import { MEMBER_CONTRACT_STATUSES, callsUntil, isOver, memberView, partAllowed, pieceParts, sectionWriterUntil, type MemberView } from '../../src/shared/memberView.ts';
import { sectionChairs, sectionChange, sectionDesks, type MemberSection } from '../../src/shared/sectionLead.ts';
import { applyPartChange } from '../../src/director/personnel/partAssignment.ts';
import { playerEnded } from './memberToken.ts';
import { calledIds, playersCalled, withPodium } from '../../src/director/personnel/personnelOrder.ts';
import { displayName } from '../../src/shared/personName.ts';
import { partRights, rightsBlock } from '../../src/shared/partRights.ts';
import { MAX_BUNDLE_BYTES, isPageSize, isSha256, pageBundlePath } from '../../src/shared/pageBundle.ts';
import type { CalendarEvent, Contract, PartHolder } from '../../src/director/types.ts';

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

/** A part's key in the reader's collections: 40 hex of the sha256 of its Storage path (markKey, src/director/member/markings.ts). */
export const partKey = (path: string) => createHash('sha256').update(path).digest('hex').slice(0, 40);

type Refusal = { status: 400 | 403 | 404; message: string };
type Access = { path: string; piece: { id: string; eventIds: unknown; memberParts: unknown; partsLicence?: unknown }; view: MemberView; calls: CalendarEvent[] };

/** A piece's document id: Firestore throws on the others. */
export const isPieceId = (id: string) => !!id && !id.includes('/') && id !== '.' && id !== '..' && !/^__.*__$/.test(id) && !/\p{Cs}/u.test(id);

/**
 * One piece, this player and their calls: the one reading behind every
 * question about a part of theirs (partAccess, heldParts). `clock` is the org's date and time
 * (orgClock), the player page's own clock: the page reads its calls from
 * today to callsUntil(today) and drops one that is over (isOver), and so does
 * this, so a part is served only for a piece on a service the player is
 * called to and the page still lists.
 */
async function pieceAccess(db: Firestore, personnelId: string, pieceId: string, clock: { today: string; now: string }): Promise<Refusal | Omit<Access, 'path'>> {
  if (!isPieceId(pieceId)) return { status: 400, message: 'Which part?' };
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
  const calls = withPodium(evs.filter(e => calledIds(visible, e, evs).has(personnelId) && !isOver(e, today, now)), visible, personnelId, evs);
  // Extra seats, part changes and principals' chairs: only the called services' records.
  const concerts = calls.length ? (await db.getAll(...calls.map(e => db.doc(`concertPersonnel/${e.id}`)))).filter(d => d.exists) : [];
  const view = memberView(personnelId, person.data(), undefined, docs(contracts.docs), [], docs(concerts),
    await principalRows(db, concerts, personnelId));
  const p = { id: piece.id, eventIds: piece.get('eventIds') as unknown, memberParts: piece.get('memberParts') as unknown, partsLicence: piece.get('partsLicence') as unknown };
  return { piece: p, view, calls };
}

/** Is this part this player's, and on which calls? Behind servePart, servePages, noteHanded and grantSectionWriter. */
async function partAccess(db: Firestore, personnelId: string, path: unknown, clock: { today: string; now: string }): Promise<Refusal | Access> {
  if (typeof path !== 'string' || path.length > 500 || !path.startsWith('members/parts/')) return { status: 400, message: 'Which part?' };
  const a = await pieceAccess(db, personnelId, path.split('/')[2] ?? '', clock);
  if ('status' in a) return a;
  if (!partAllowed(a.view, a.piece, a.calls, path)) return { status: 403, message: 'That part is not yours. Ask the office if it should be.' };
  return { path, ...a };
}

const postedPart = (a: Access) => (Array.isArray(a.piece.memberParts) ? a.piece.memberParts as { path?: unknown; sha256?: unknown; rights?: unknown }[] : []).find(m => m?.path === a.path);
/** The words that refuse a hire part with no publisher's permission in date, or '' (servePart and noteHanded ask alike). */
const rightsRefusal = (a: Access, today: string) => rightsBlock(partRights(postedPart(a), a.piece.partsLicence as { status?: unknown } | undefined), today);

/**
 * The posted parts of one piece that are this player's now, by the names the
 * Hub posts them under (#reader-share, recordingShare.ts): each one asked as
 * memberPart asks it (partAllowed, then the hire rights), so what is shared
 * with a part reaches the players the Hub would hand that part to. Each entry
 * by its own name and rights (memberPart reads the first one on a path).
 * A score every called player may read (`study`, #study-scores) is nobody's
 * part, so it is left out: the score is the conductor's.
 */
export async function heldParts(db: Firestore, personnelId: string, pieceId: string, clock: { today: string; now: string }): Promise<string[]> {
  const a = await pieceAccess(db, personnelId, pieceId, clock);
  if ('status' in a) return [];
  type Posted = { label: string; path: string; role?: string };
  return (Array.isArray(a.piece.memberParts) ? a.piece.memberParts as Partial<Posted>[] : [])
    .filter((m): m is Posted => typeof m?.label === 'string' && typeof m.path === 'string')
    .filter(m => {
      // Each entry on its own: two names on one file are two parts.
      const piece = { ...a.piece, memberParts: [m] };
      return partAllowed(a.view, piece, a.calls, m.path) && !rightsRefusal({ ...a, piece, path: m.path }, clock.today) && !pieceParts(a.view, piece, a.calls)[0]?.study;
    })
    .map(m => m.label);
}

export async function servePart(
  db: Firestore, bucket: Bucket, personnelId: string, path: unknown, clock: { today: string; now: string },
): Promise<PartAnswer> {
  const a = await partAccess(db, personnelId, path, clock);
  if ('status' in a) return a;
  // Hire material without a publisher's permission in date never goes out (#reader-addon).
  const posted = postedPart(a);
  const blocked = rightsRefusal(a, clock.today);
  if (blocked) return { status: 403, message: blocked };
  // The size from the object's metadata first: a file too large is never downloaded.
  const file = bucket.file(a.path);
  const [meta] = await file.getMetadata();
  const size = Number(meta.size);
  if (!Number.isFinite(size) || size <= 0) return { status: 422, message: UNCHECKED };
  if (size > MAX_PART_BYTES) return { status: 413, message: TOO_LARGE };
  const [bytes] = await file.download();
  if (bytes.length > MAX_PART_BYTES) return { status: 413, message: TOO_LARGE };
  // That this player's device fetched this copy (#reader-layers; the Parts
  // view shows it to the Owner alone): written here, by the server, so no player writes it.
  // Best effort: a part is never held back for it.
  await db.doc(`partFetches/${personnelId}`).set({ parts: { [partKey(a.path)]: {
    path: a.path, at: Date.now(), ...(typeof posted?.sha256 === 'string' ? { sha256: posted.sha256 } : {}),
  } } }, { merge: true }).catch(() => { /* the part still goes out */ });
  return { status: 200, bytes };
}

/**
 * The part's pages as pictures, one size, in one answer (#reader-page-images,
 * `{ path, pages: 'full' | 'phone' | 'thumb' }`): the same guard as the part
 * itself (partAccess, then the hire-rights refusal), and the pictures of the
 * copy the card posts now (its sha256), made when it was posted
 * (scripts/lib/partPages.mjs). 404 when there are none yet: the reader then
 * draws the part with pdf.js. No fetch is noted: pictures are not a copy.
 */
export async function servePages(
  db: Firestore, bucket: Bucket & { file(path: string): { exists(): Promise<[boolean]> } }, personnelId: string, path: unknown, size: unknown, clock: { today: string; now: string },
): Promise<PartAnswer> {
  if (!isPageSize(size)) return { status: 400, message: 'Which size?' };
  const a = await partAccess(db, personnelId, path, clock);
  if ('status' in a) return a;
  const blocked = rightsRefusal(a, clock.today);
  if (blocked) return { status: 403, message: blocked };
  const sha = postedPart(a)?.sha256;
  if (!isSha256(sha)) return { status: 404, message: 'No pictures for that part yet.' };
  const file = bucket.file(pageBundlePath(sha, size));
  const [there] = await file.exists();
  if (!there) return { status: 404, message: 'No pictures for that part yet.' };
  const [meta] = await file.getMetadata();
  const n = Number(meta.size);
  if (!Number.isFinite(n) || n <= 0) return { status: 422, message: UNCHECKED };
  if (n > MAX_BUNDLE_BYTES) return { status: 413, message: TOO_LARGE };
  const [bytes] = await file.download();
  return { status: 200, bytes };
}

/**
 * Note that this part is this player's to open, with no bytes sent
 * (#reader-layers; `{ path, handed: true }`). The rules let a player read a
 * part's shared layers only when `partFetches` says the Hub handed them the
 * part, and a copy a device kept from before that record existed (or whose
 * record could not be written) has none. The reader asks this once when the
 * layers are refused. The same test as servePart (partAccess), so it notes
 * nothing for a part the Hub would not serve. An entry already there is left
 * as it is; a new one carries no sha256, because the Hub handed over no copy
 * now and cannot say which one the device holds (the Parts view then reads
 * it as an older copy, never as the posted one).
 */
export async function noteHanded(
  db: Firestore, personnelId: string, path: unknown, clock: { today: string; now: string },
): Promise<{ status: 200 } | Refusal> {
  const a = await partAccess(db, personnelId, path, clock);
  if ('status' in a) return a;
  const blocked = rightsRefusal(a, clock.today);
  if (blocked) return { status: 403, message: blocked };
  const ref = db.doc(`partFetches/${personnelId}`), key = partKey(a.path);
  await db.runTransaction(async tx => {
    const snap = await tx.get(ref);
    if ((snap.get('parts') as Record<string, unknown> | undefined)?.[key]) return;
    tx.set(ref, { parts: { [key]: { path: a.path, at: Date.now() } } }, { merge: true });
  });
  return { status: 200 };
}

const DAY_MS = 24 * 60 * 60 * 1000;
export type GrantAnswer = { status: 200; writer: boolean } | Refusal;

/**
 * Name this player a writer of this part's Section layer, or take them off
 * (#reader-layers, docs/reader-layers.md). The reader asks before each Send.
 * `partLayers/{partKey}.writers` is this function's alone (the rules let no
 * client read or write it): `{ [personnelId]: <until> }`, which the rules
 * compare with the time of the write. sectionWriterUntil decides, on the
 * same reading servePart serves the part by: a concert's principal for the
 * books of the section they lead, or the concertmaster for a string book
 * (Grant, 2026-12-14).
 *
 * A grant lasts a day, and never past two days after the last call that
 * gives it: a principal who is unmarked, or archived, stops within a day
 * without anyone remembering to take them off.
 */
export async function grantSectionWriter(
  db: Firestore, personnelId: string, path: unknown, clock: { today: string; now: string }, nowMs: number = Date.now(),
): Promise<GrantAnswer> {
  const a = await partAccess(db, personnelId, path, clock);
  // A part that is gone (404) or not theirs (403) takes them off its list; a path that is no part (400) has no list.
  if ('status' in a && a.status === 400) return a;
  // A hire part the Hub will not send has no writer either (security review, 2026-12-14).
  const until = 'status' in a || rightsRefusal(a, clock.today) ? null : sectionWriterUntil(a.view, a.piece, a.calls, a.path);
  const ref = db.doc(`partLayers/${partKey(path as string)}`);
  // One name on the list, set or cleared. Plain values in a transaction (no FieldValue, FieldPath or Timestamp
  // class): it must not matter which copy of the Admin SDK `db` came from, and a roster id may hold any character.
  const list = (end: Date | null) => db.runTransaction(async tx => {
    const snap = await tx.get(ref);
    if (!end && !snap.exists) return; // no list for this part
    const rest = { ...(snap.get('writers') as Record<string, unknown> | undefined) };
    delete rest[personnelId];
    tx.set(ref, end ? { path, writers: { ...rest, [personnelId]: end } } : { writers: rest }, { mergeFields: end ? ['path', 'writers'] : ['writers'] });
  });
  if (!until) {
    // Not (or no longer) its writer: off the list, if the list is there.
    await list(null);
    return 'status' in a && a.status === 404 ? a : { status: 200, writer: false };
  }
  const end = Math.min(nowMs + DAY_MS, Date.parse(`${until}T00:00:00Z`) + 3 * DAY_MS);
  // Their name on their log, from the roster: the Hub's word for who sent, which the rules let no player change.
  const name = displayName(typeof a.view.person?.name === 'string' ? a.view.person.name : '').slice(0, 100);
  await Promise.all([
    list(new Date(end)),
    ref.collection('pages').doc(`s0_${personnelId}`).set({ kind: 's', by: personnelId, page: 0, name }, { merge: true }),
  ]);
  return { status: 200, writer: true };
}

/**
 * A principal's section desks (#principal-assign, src/shared/sectionLead.ts):
 * for each concert they lead and are called to, still to come, who that
 * concert seats in their section and its part changes there. memberHome adds
 * them to the view; the `{ assign }` op reads them again to check a change.
 * Reads nothing more unless a principal mark names this player.
 */
export async function principalDesks(
  db: Firestore, personnelId: string, concerts: { id: string; get(field: string): unknown; data(): DocumentData | undefined }[], clock: { today: string; now: string },
): Promise<MemberSection[]> {
  const leads = concerts.filter(d => (Array.isArray(d.get('principals')) ? d.get('principals') as { personnelId?: unknown }[] : [])
    .some(x => x?.personnelId === personnelId));
  if (!leads.length) return [];
  const { today, now } = clock;
  const [contracts, events] = await Promise.all([
    // ponytail: every live contract (a season is a few hundred), as the call's own message reach reads them.
    db.collection('contracts').where('status', 'in', [...MEMBER_CONTRACT_STATUSES]).get(),
    db.collection('events').where('date', '>=', today).where('date', '<=', callsUntil(today)).get(),
  ]);
  const evs = events.docs.map(d => ({ id: d.id, ...d.data() }) as CalendarEvent);
  const shows = leads.map(c => ({ c, e: evs.find(e => e.id === c.id) }))
    .filter((x): x is { c: typeof x.c; e: CalendarEvent } => !!x.e && x.e.type === 'Concert' && x.e.status !== 'Cancelled' && !isOver(x.e, today, now));
  if (!shows.length) return [];
  const all = contracts.docs.map(d => d.data());
  const called = new Map(shows.map(({ e }) => [e.id, playersCalled(all, e, evs)]));
  const ids = [...new Set([...called.values()].flatMap(s => [...s]))].filter(x => !!x && !x.includes('/'));
  const rows = (ids.length ? await db.getAll(...ids.map(x => db.doc(`personnel/${x}`))) : [])
    .filter(d => d.exists && !playerEnded(d.data())).map(d => ({ id: d.id, data: d.data() ?? {} }));
  // An archived player is on no section (#roster-ended): only the rows still active count as called.
  const active = new Set(rows.map(r => r.id));
  return sectionDesks(personnelId, shows.map(({ c }) => ({ id: c.id, data: c.data() ?? {} })), rows,
    id => new Set([...(called.get(id) ?? [])].filter(x => active.has(x))));
}

export type AssignAnswer = { status: 200 } | { status: 400 | 403 | 404 | 409; message: string };

/**
 * `{ assign: { eventId, pieceId, label, ids } }` (#principal-assign): a
 * principal sets who plays one chair of their section's parts on a concert
 * they lead, as the office does on Personnel > a concert > Parts. Checked on
 * this server's own read (principalDesks, sectionChange), then saved as ONE
 * chair in a transaction on the list as stored (applyPartChange, #326), so it
 * never writes over another chair or another editor's change. `ids: null` is
 * back to the usual players.
 */
export async function assignChair(db: Firestore, personnelId: string, body: unknown, clock: { today: string; now: string }): Promise<AssignAnswer> {
  const a = (body && typeof body === 'object' ? body : {}) as { eventId?: unknown; pieceId?: unknown; label?: unknown; ids?: unknown };
  const ok = (v: unknown): v is string => typeof v === 'string' && !!v && v.length <= 200 && !v.includes('/') && !/^__.*__$/.test(v) && v !== '.' && v !== '..';
  if (!ok(a.eventId) || !ok(a.pieceId) || typeof a.label !== 'string' || a.label.length > 200) return { status: 400, message: 'Which chair?' };
  const ref = db.doc(`concertPersonnel/${a.eventId}`);
  const [concert, event, piece] = await Promise.all([ref.get(), db.doc(`events/${a.eventId}`).get(), db.doc(`repertoire/${a.pieceId}`).get()]);
  if (!concert.exists || !event.exists || !piece.exists) return { status: 404, message: 'That concert or piece is not in the Hub any more.' };
  const desk = (await principalDesks(db, personnelId, [concert], clock)).find(d => sectionChairs(d.section, piece.get('memberParts') as { label: string }[] ?? []).some(x => x.chair === a.label));
  const checked = sectionChange(desk, { id: piece.id, eventIds: piece.get('eventIds'), memberParts: piece.get('memberParts') },
    { id: event.id, pieceIds: event.get('pieceIds') }, a.label, a.ids);
  if ('refused' in checked) return { status: 403, message: checked.refused };
  const { file, ...c } = checked.change;
  await db.runTransaction(async tx => {
    const snap = await tx.get(ref);
    const stored = (Array.isArray(snap.get('partHolders')) ? snap.get('partHolders') : []) as PartHolder[];
    // A change for the whole file governs a chair with none of its own: store even the usual set, or the chair would fall back to it.
    const book = c.label !== file && !stored.some(h => h.pieceId === c.pieceId && h.label === c.label) && stored.some(h => h.pieceId === c.pieceId && h.label === file);
    const change = book ? { ...c, ids: c.ids ?? c.usualIds, usualIds: null } : c;
    tx.set(ref, { partHolders: applyPartChange(stored, change) }, { merge: true });
  });
  return { status: 200 };
}
