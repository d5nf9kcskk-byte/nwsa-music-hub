/**
 * Who a concert calls, for the reader's Assign panel (#office-assign; Grant,
 * 2026-12-19: "for conductor, personnel and librarian they will also need to
 * be able to make part assignments directly from the part reader"). The
 * Librarian (the conductor's level) may not read the roster or the contracts
 * (pay tier), so the panel's list of players comes from here: `memberLibrary`
 * op `calls`, staff only. The answer is the same people the Personnel screen
 * puts on that concert (`calledIds` over every contract, as written), with
 * only what the Parts rows show: id, name, preferred name, instrument,
 * section, seat, status, and whether their contract for it is still a Draft.
 * Never a fee, a note, a contact or a contract id. Who plays a part is saved
 * by the app itself (`savePartHolder`), under the rules.
 */
import type { Firestore } from 'firebase-admin/firestore';
import { byAgreement, calledIds, peopleAt, withPodium } from '../../src/director/personnel/personnelOrder.ts';
import { MEMBER_CONTRACT_STATUSES } from '../../src/shared/memberView.ts';
import type { CalendarEvent, ConcertPersonnel, Contract, Personnel } from '../../src/director/types.ts';

/** The keys of one player in the answer, pinned by passwordSetup.selfcheck.ts. */
export const OFFICE_CALL_KEYS = ['id', 'name', 'preferredName', 'instrument', 'section', 'seat', 'status', 'draft'] as const;
export type OfficeCall = { id: string; name: string; preferredName?: string; instrument?: string; section?: string; seat?: number; status: string; draft?: true };

const str = (v: unknown) => (typeof v === 'string' ? v : undefined);
const okId = (v: unknown): v is string => typeof v === 'string' && !!v && v.length <= 200 && !v.includes('/') && !/^__.*__$/.test(v) && v !== '.' && v !== '..';

/** One roster row and its newest calling contract, as the answer carries them. */
export function callRow(id: string, row: Record<string, unknown>, newest: Pick<Contract, 'status'> | undefined): OfficeCall {
  const seat = typeof row.seat === 'number' && Number.isFinite(row.seat) ? row.seat : undefined;
  return {
    id, name: str(row.name) ?? '', status: str(row.status) ?? '',
    ...(str(row.preferredName) ? { preferredName: str(row.preferredName) } : {}),
    ...(str(row.instrument) ? { instrument: str(row.instrument) } : {}),
    ...(str(row.section) ? { section: str(row.section) } : {}),
    ...(seat != null ? { seat } : {}),
    ...(newest?.status === 'Draft' ? { draft: true as const } : {}),
  };
}

export async function officeCalls(db: Firestore, eventId: unknown): Promise<{ status: 200; players: OfficeCall[] } | { status: 400 | 404; message: string }> {
  if (!okId(eventId)) return { status: 400, message: 'Which concert?' };
  const event = await db.doc(`events/${eventId}`).get();
  if (!event.exists) return { status: 404, message: 'That concert is not in the Hub any more.' };
  const concert = { id: event.id, ...event.data() } as CalendarEvent;
  const contracts = (await db.collection('contracts').get()).docs.map(d => ({ id: d.id, ...d.data() }) as Contract);
  const ids = [...calledIds(contracts, concert)].filter(okId);
  const rows = ids.length ? await db.getAll(...ids.map(id => db.doc(`personnel/${id}`))) : [];
  // The contract that calls them, as the Personnel screen reads it (contractFor: byAgreement).
  const newest = (pid: string) => contracts.filter(c => c.personnelId === pid && calledIds([c], concert).has(pid))
    .sort(byAgreement)[0];
  return { status: 200, players: rows.filter(r => r.exists).map(r => callRow(r.id, r.data() ?? {}, newest(r.id))) };
}

/** The keys of one player at a rehearsal, pinned by passwordSetup.selfcheck.ts: a name and a chair, nothing else. */
export const REHEARSAL_KEYS = ['id', 'name', 'preferredName', 'instrument', 'section', 'seat'] as const;
export type RehearsalSeat = Omit<OfficeCall, 'status' | 'draft'>;
export function rehearsalSeat(p: Personnel): RehearsalSeat {
  const row = callRow(p.id, p as unknown as Record<string, unknown>, undefined);
  return Object.fromEntries(REHEARSAL_KEYS.filter(k => row[k] !== undefined).map(k => [k, row[k]])) as RehearsalSeat;
}

/**
 * Who is at one rehearsal, for the reader's Rehearsal panel (#rehearsal-panel; Grant, 2027-01-02: "I need to have a special
 * rehearsal mode for the conductor"), asked by someone who may not read the roster. The people and their chairs are Take
 * Roll's own answer (`peopleAt`), in score order.
 *
 * `conductor`: the asker's roster id when they are signed in as a player. Then it answers only for a rehearsal still on
 * the calendar, today or later, that a podium contract of theirs covers, and a contract not sent yet (a Draft) calls
 * nobody, as on every player's page. Without it the asker is the office (memberLibrary checks that).
 */
export async function rehearsalPlayers(
  db: Firestore, eventId: unknown, clock: { today: string }, conductor?: string,
): Promise<{ status: 200; players: RehearsalSeat[] } | { status: 400 | 403 | 404; message: string }> {
  if (!okId(eventId)) return { status: 400, message: 'Which rehearsal?' };
  const [event, shows, paper] = await Promise.all([
    db.doc(`events/${eventId}`).get(),
    db.collection('events').where('type', '==', 'Concert').get(),
    db.collection('contracts').get(),
  ]);
  const gone = { status: 404 as const, message: 'That rehearsal is not on the calendar any more.' };
  if (!event.exists) return gone;
  const service = { id: event.id, ...event.data() } as CalendarEvent;
  const concerts = shows.docs.map(d => ({ id: d.id, ...d.data() }) as CalendarEvent);
  const contracts = paper.docs.map(d => ({ id: d.id, ...d.data() }) as Contract)
    .filter(c => conductor === undefined || MEMBER_CONTRACT_STATUSES.includes(c.status));
  if (conductor !== undefined) {
    if (!withPodium([service], contracts, conductor, concerts)[0].podium) return { status: 403, message: 'Only its conductor sees who is at a rehearsal.' };
    if (service.status === 'Cancelled' || service.date < clock.today) return gone;
  }
  // ponytail: the whole roster and every concert's setup (an orchestra's worth of each), as the office's own screens read them.
  const [people, setups] = await Promise.all([db.collection('personnel').get(), db.collection('concertPersonnel').get()]);
  const players = peopleAt(service, concerts, people.docs.map(d => ({ id: d.id, ...d.data() }) as Personnel), contracts,
    setups.docs.map(d => ({ id: d.id, ...d.data() }) as ConcertPersonnel));
  return { status: 200, players: players.map(rehearsalSeat) };
}
