import { auth } from '../firebaseAuth';
import type { Personnel, ServiceAttendanceStatus } from '../types';

/** One player on the reader's Rehearsal panel (#rehearsal-panel). `mark`: the roll's own, for the levels that read the roll. */
export type RehearsalPlayer = Pick<Personnel, 'id' | 'name' | 'preferredName' | 'instrument' | 'section' | 'seat'> & { mark?: ServiceAttendanceStatus };

/** What the Hub answered in this sitting, so the list is still there when the hall has no signal. In memory only: it is other people's names. */
const kept = new Map<string, RehearsalPlayer[]>();
const keyOf = (eventId: string) => `${auth?.currentUser?.uid ?? ''}|${eventId}`;
export const keptPlayers = (eventId: string) => kept.get(keyOf(eventId));

/** Who is at a rehearsal, for someone who may not read the roster: a conductor signed in as a player (`memberPart`, for the
 *  calls they conduct) or the Librarian (`memberLibrary`). Names and chairs only (functions/src/officeCalls.ts). */
export async function askPlayers(fn: 'memberPart' | 'memberLibrary', eventId: string): Promise<RehearsalPlayer[]> {
  const key = keyOf(eventId);
  const { call, LibraryRefused } = await import('../member/libraryStore');
  try {
    const { players } = await call<{ players: RehearsalPlayer[] }>('rehearsal', { eventId }, fn);
    kept.set(key, players);
    return players;
  } catch (e) {
    if (e instanceof LibraryRefused) kept.delete(key); // the Hub said no: what it said before is not shown either
    throw e;
  }
}
