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
 * (#student-day). `student` stays undefined when the record is gone or either
 * read failed: a day drawn without the pull-outs could be wrong. An empty answer
 * that is only this device's proves nothing, so `loading` lasts until the server
 * has spoken, unless there is no signal to hear it by.
 */
export function useOneStudent(id: string) {
  // undefined: not heard yet. null: gone, or could not be read.
  const [student, setStudent] = useState<Student | null>();
  const [overrides, setOverrides] = useState<RosterOverride[] | null>();
  const enabled = PUBLIC_STUDENT_INFO && !!db;

  useEffect(() => {
    if (!enabled || !db) return;
    const fromServer = { includeMetadataChanges: true };
    const guess = (fromCache: boolean) => fromCache && navigator.onLine;
    const stop = [
      onSnapshot(doc(db, 'studentsPublic', id), fromServer, snap => {
        const data = snap.data();
        if (!data) { if (!guess(snap.metadata.fromCache)) setStudent(null); return; }
        noteLoadOk('studentsPublic');
        setStudent({ id: snap.id, ...data, status: data.status ?? 'Active' } as Student);
      }, () => { noteLoadError('studentsPublic'); setStudent(null); }),
      onSnapshot(query(collection(db, 'rosterOverridesPublic'), where('studentId', '==', id)), fromServer, snap => {
        if (snap.empty && guess(snap.metadata.fromCache)) return;
        noteLoadOk('rosterOverridesPublic');
        setOverrides(snap.docs.map(d => ({ id: d.id, ...d.data() } as RosterOverride)));
      }, () => { noteLoadError('rosterOverridesPublic'); setOverrides(null); }),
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
  const bad = student === null || overrides === null;
  return { student: bad ? undefined : student, overrides: overrides ?? NO_OVERRIDES, loading: !bad && (!student || !overrides) };
}
const NO_OVERRIDES: RosterOverride[] = [];
