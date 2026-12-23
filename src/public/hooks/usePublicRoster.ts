import { useState, useEffect } from 'react';
import { collection, doc, onSnapshot, query, orderBy, where } from 'firebase/firestore';
import { db } from '../../director/firebase';
import { noteLoadError, noteLoadOk } from '../../shared/appStatus';
import type { Student, RosterOverride } from '../../director/types';
import { FIXTURES_ON, FIXTURE_STUDENTS, FIXTURE_ROSTER_OVERRIDES } from '../../director/hooks/fixtures';
import { PUBLIC_STUDENT_INFO } from '../publicStudentInfo';

/**
 * Public-site roster hooks (#privacy). The full `students` and
 * `rosterOverrides` collections are staff-only; the public surface reads the
 * `studentsPublic` / `rosterOverridesPublic` projections instead (no
 * pronunciation, no free-text override reasons — see
 * src/director/publicMirror.ts for the field contract). The returned shapes
 * are Student / RosterOverride with staff-only fields simply absent, so
 * public components consume them unchanged.
 *
 * When PUBLIC_STUDENT_INFO is false, both hooks return empty lists so every
 * public consumer (lookup, personal schedule, ensemble roster, program
 * personnel) hides student identity without touching Firestore.
 */

export function useStudentsPublic(ensembleId?: string) {
  const [students, setStudents] = useState<Student[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!PUBLIC_STUDENT_INFO) {
      setStudents([]);
      setLoading(false);
      return;
    }
    if (!db) { if (FIXTURES_ON) setStudents(FIXTURE_STUDENTS); setLoading(false); return; }
    const q = query(collection(db, 'studentsPublic'), orderBy('name'));
    return onSnapshot(q, snap => {
      // Same legacy-doc defaulting as useStudents: no status ⇒ Active.
      const all = snap.docs.map(d => {
        const data = d.data();
        return { id: d.id, ...data, status: data.status ?? 'Active' } as Student;
      });
      setStudents(
        ensembleId
          ? all.filter(s => s.ensembleIds?.includes(ensembleId) && s.status === 'Active')
          : all
      );
      noteLoadOk('studentsPublic');
      setLoading(false);
    }, () => { noteLoadError('studentsPublic'); setLoading(false); });
  }, [ensembleId]);

  return { students, loading };
}

export function usePublicOverrides() {
  const [overrides, setOverrides] = useState<RosterOverride[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!PUBLIC_STUDENT_INFO) {
      setOverrides([]);
      setLoading(false);
      return;
    }
    if (!db) { setLoading(false); return; }
    const q = query(collection(db, 'rosterOverridesPublic'));
    return onSnapshot(q, snap => {
      setOverrides(snap.docs.map(d => ({ id: d.id, ...d.data() } as RosterOverride)));
      noteLoadOk('rosterOverridesPublic');
      setLoading(false);
    }, () => { noteLoadError('rosterOverridesPublic'); setLoading(false); });
  }, []);

  // Fixtures are derived, not set in the effect (see useSeatingCharts).
  return { overrides: !db && FIXTURES_ON && PUBLIC_STUDENT_INFO ? FIXTURE_ROSTER_OVERRIDES : overrides, loading };
}

/**
 * One saved student: their own public record and the pull-outs filed for them
 * (#quiet-pages). Two small reads, so a visit to Home never loads the whole
 * roster. `studentDay()` gives the same answer from these as from everyone's
 * (#student-day). `student` stays undefined when the record is gone or could
 * not be read, and `loading` until the server itself has answered: with no
 * signal the empty answer is only this device's, and it proves nothing.
 */
export function useOneStudent(id: string) {
  const [student, setStudent] = useState<Student>();
  const [overrides, setOverrides] = useState<RosterOverride[]>();
  const [failed, setFailed] = useState(false);
  const enabled = PUBLIC_STUDENT_INFO && !!db;

  useEffect(() => {
    if (!enabled || !db) return;
    const fail = (source: string) => () => { noteLoadError(source); setFailed(true); };
    const fromServer = { includeMetadataChanges: true };
    const stop = [
      onSnapshot(doc(db, 'studentsPublic', id), fromServer, snap => {
        if (!snap.exists()) { if (!snap.metadata.fromCache) setFailed(true); return; }
        const data = snap.data();
        noteLoadOk('studentsPublic');
        setStudent({ id: snap.id, ...data, status: data.status ?? 'Active' } as Student);
      }, fail('studentsPublic')),
      onSnapshot(query(collection(db, 'rosterOverridesPublic'), where('studentId', '==', id)), fromServer, snap => {
        if (snap.empty && snap.metadata.fromCache) return;
        noteLoadOk('rosterOverridesPublic');
        setOverrides(snap.docs.map(d => ({ id: d.id, ...d.data() } as RosterOverride)));
      }, fail('rosterOverridesPublic')),
    ];
    return () => stop.forEach(f => f());
  }, [enabled, id]);

  if (!enabled) {
    const show = FIXTURES_ON && PUBLIC_STUDENT_INFO;
    return {
      student: show ? FIXTURE_STUDENTS.find(s => s.id === id) : undefined,
      overrides: show ? FIXTURE_ROSTER_OVERRIDES : NO_OVERRIDES,
      loading: false,
    };
  }
  return { student: failed ? undefined : student, overrides: overrides ?? NO_OVERRIDES, loading: !failed && (!student || !overrides) };
}
const NO_OVERRIDES: RosterOverride[] = [];
