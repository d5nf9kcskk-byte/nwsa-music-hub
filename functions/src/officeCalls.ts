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
import { calledIds } from '../../src/director/personnel/personnelOrder.ts';
import type { CalendarEvent, Contract } from '../../src/director/types.ts';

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
  // The newest contract that calls them, as the Personnel screen reads it (contractFor).
  const newest = (pid: string) => contracts.filter(c => c.personnelId === pid && calledIds([c], concert).has(pid))
    .sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0))[0];
  return { status: 200, players: rows.filter(r => r.exists).map(r => callRow(r.id, r.data() ?? {}, newest(r.id))) };
}
