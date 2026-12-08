import { useState, useEffect } from 'react';
import {
  collection, addDoc, updateDoc, deleteDoc, doc,
  query, where, orderBy,
} from 'firebase/firestore';
import { db } from '../firebase';
import { offerUndo } from '../writeStatus';
import { watchCollection } from '../../shared/watchCollection';
import type { ProgressNote } from '../types';

export function useProgressNotes(studentId?: string) {
  const [notes, setNotes] = useState<ProgressNote[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!db) { setLoading(false); return; }
    // Per student: equality filter only, sorted here. `where studentId` plus
    // `orderBy date` needs a composite index this project has never had, so
    // that query failed on every student record and latched the "Some data
    // couldn't load" banner. Same shape as useAttendanceHistory.
    const q = studentId
      ? query(collection(db, 'progressNotes'), where('studentId', '==', studentId))
      : query(collection(db, 'progressNotes'), orderBy('date', 'desc'));
    return watchCollection(q, 'progressNotes', snap => {
      const all = snap.docs.map(d => ({ id: d.id, ...d.data() } as ProgressNote));
      if (studentId) all.sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''));
      setNotes(all);
    }, () => setLoading(false));
  }, [studentId]);

  async function addNote(data: Omit<ProgressNote, 'id'>) {
    if (!db) return;
    await addDoc(collection(db, 'progressNotes'), data);
  }

  async function updateNote(id: string, data: Partial<Omit<ProgressNote, 'id'>>) {
    if (!db) return;
    await updateDoc(doc(db, 'progressNotes', id), data);
  }

  async function deleteNote(id: string) {
    if (!db) return;
    const gone = notes.find(x => x.id === id);
    await deleteDoc(doc(db, 'progressNotes', id));
    if (gone) {
      const { id: _id, ...data } = gone;
      void _id;
      offerUndo('progressNotes', id, data, 'Deleted note — restore?');
    }
  }

  return { notes, loading, addNote, updateNote, deleteNote };
}
