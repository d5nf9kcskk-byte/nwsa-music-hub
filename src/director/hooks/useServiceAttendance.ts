import { useState, useEffect } from 'react';
import { collection, doc, setDoc, deleteDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { watchCollection } from '../../shared/watchCollection';
import { trackWrite } from '../writeStatus';
import { currentDirectorName, currentDirectorRole } from '../currentDirector';
import type { ServiceAttendance, ServiceAttendanceStatus } from '../types';
import { usePersonnelGate } from './personnelGate';
import { FIXTURES_ON } from './fixtures';
import { FIXTURE_SERVICE_ATTENDANCE } from './fixturesAdult';
import { fxPatch, fxApply, useFxVersion } from '../personnel/fixtureWrites';

/** The rules-enforced doc id: one record per person per service, ever. */
export function serviceAttendanceDocId(eventId: string, personnelId: string) {
  return `${eventId}__${personnelId}`;
}

/**
 * Roll marks at services for the paid roster (#personnel Step 5; #aiso-roll).
 * Query-and-rule agreement, both halves:
 *   • The rule is a role check (Owner/Director only, like every #personnel
 *     sibling), so the matching query is subscribing only as that role —
 *     usePersonnelGate, the same gate as usePersonnel. A teacher or
 *     assistant never attaches a listener that would die on
 *     permission-denied; they render empty with loading false.
 *   • Writes use the deterministic `${eventId}__${personnelId}` doc id the
 *     rules enforce, so a duplicate mark is structurally impossible and two
 *     services on the same day never share a record.
 *
 * Exception-only (Dec 2026): a record is a Late / Absent / Excused mark and
 * no record means present, so the whole collection stays small, and Take
 * Roll, Who's Out and the Personnel screen all read it in one listener.
 * ponytail: whole collection, unfiltered; add a date field and a range query
 * if a season ever holds thousands of marks.
 *
 * No optimistic overlay: setDoc/deleteDoc echo through the local listener
 * immediately via Firestore latency compensation. The fixture build (no
 * Firebase) keeps its marks in memory through fixtureWrites.
 */
export function useServiceAttendance() {
  const [records, setRecords] = useState<ServiceAttendance[]>([]);
  const [settled, setSettled] = useState(false);
  const gate = usePersonnelGate();
  useFxVersion();
  // Local fixtures, behind the same gate — see usePersonnel.
  const fixtures = !db && FIXTURES_ON && gate === 'open';
  const all = fixtures ? fxApply('serviceAttendance', FIXTURE_SERVICE_ATTENDANCE) : records;
  const loading = Boolean(db) && gate !== 'blocked' && !settled;

  useEffect(() => {
    if (!db || gate !== 'open') return;
    return watchCollection(
      collection(db, 'serviceAttendance'),
      'serviceAttendance',
      s => setRecords(s.docs.map(d => ({ id: d.id, ...d.data() } as ServiceAttendance))),
      () => setSettled(true),
    );
  }, [gate]);

  /** Remove a mark: the row reads unmarked (here) again. */
  async function clearMark(eventId: string, personnelId: string) {
    const id = serviceAttendanceDocId(eventId, personnelId);
    if (!db) { if (fixtures) fxPatch('serviceAttendance', id, null); return; }
    const ref = doc(db, 'serviceAttendance', id);
    await trackWrite('Attendance clear', () => deleteDoc(ref));
  }

  /** Set a mark; tapping the already-active status clears back to present. */
  async function setStatus(eventId: string, personnelId: string, status: ServiceAttendanceStatus) {
    const id = serviceAttendanceDocId(eventId, personnelId);
    if (all.find(r => r.id === id)?.status === status) return clearMark(eventId, personnelId);
    const data = {
      personnelId, eventId, status,
      updatedAt: Date.now(),
      updatedBy: currentDirectorName(),
      updatedByRole: currentDirectorRole(),
    };
    if (!db) { if (fixtures) fxPatch('serviceAttendance', id, data); return; }
    const ref = doc(db, 'serviceAttendance', id);
    await trackWrite('Attendance mark', () => setDoc(ref, data));
  }

  return { records: all, loading, setStatus, clearMark };
}
