import { useState, useEffect } from 'react';
import {
  collection, onSnapshot, doc, query, orderBy, where, writeBatch, getDoc,
  updateDoc, deleteField,
} from 'firebase/firestore';
import { ref as storageRef } from 'firebase/storage';
import { putFile } from '../../shared/putFile';
import { db } from '../firebase';
import { storage } from '../firebaseAuth';
import { deleteStoredPaths } from '../storageCleanup';
import {
  attachmentProblem, lessonAttachmentPath, lessonAttachmentsOf, type LessonAttachment,
} from '../lessonAttachments';
import { noteLoadError, noteLoadOk } from '../../shared/appStatus';
import { offerUndo, reportWriteError, trackWrite, whenQueued } from '../writeStatus';
import { publicLessonFields } from '../publicMirror';
import { currentDirectorName, useCurrentDirector, currentDirectorHasRole, currentDirectorIsStaff } from '../currentDirector';
import type { Lesson } from '../types';

/**
 * Private lessons (#roles, #applied) — an Applied Teacher's own scheduled 1:1
 * sessions, including the grade they gave each one. This collection is never
 * world-readable (see firestore.rules); Owner/Director can read all of them
 * for coordination, an Applied Teacher only their own (enforced server-side
 * too, which is why the grade lives on this doc and not in its own
 * collection).
 *
 * Its SCHEDULE half is mirrored to the world-readable `lessonsPublic`
 * (#privacy) so a student's own lesson time reaches their calendar feed —
 * when, where, and with whom, and nothing else. publicLessonFields() is the
 * allowlist; every write below carries the mirror with it.
 */
export function useLessons(opts: {
  /**
   * Narrow the listener to ONE date. The day board needs the handful of
   * lessons on the day it is showing, not a school year of them — about 1,400
   * docs for a studio of forty, pulled on a screen opened from a "change
   * today's schedule" button. A single equality filter needs no composite
   * index, and the sort is done here either way.
   *
   * An Applied Teacher's listener is already scoped by `teacherEmail`, and
   * adding a second equality clause to THAT would need a composite index — so
   * their query is left alone and the date is filtered in memory.
   */
  date?: string;
} = {}) {
  const { date: onDate } = opts;
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [loading, setLoading] = useState(true);
  const me = useCurrentDirector();
  // An Applied Teacher may only READ their own lessons (audit rec #5) — so
  // their listener has to ASK for only their own, or Firestore rejects the whole
  // query. Deliberately no orderBy alongside the filter: an equality query
  // plus a sort on another field needs a composite index, and a teacher's
  // lesson list is small enough to sort here.
  // Applied teachers who are NOT also directors get a scoped query only.
  // Director+teacher combos see every lesson (Dean overview) on the Lessons
  // tab and their own on My Lessons.
  const mine = me && currentDirectorHasRole('teacher') && !currentDirectorIsStaff() ? me.email : null;

  useEffect(() => {
    if (!db) { setLoading(false); return; }
    // Wait for the signed-in identity to resolve before subscribing, so a
    // teacher never briefly opens the unscoped query and trips the rules.
    if (!me) return;
    const q = mine
      ? query(collection(db, 'lessons'), where('teacherEmail', '==', mine))
      : onDate
        ? query(collection(db, 'lessons'), where('date', '==', onDate))
        : query(collection(db, 'lessons'), orderBy('date'));
    return onSnapshot(q, snap => {
      let rows = snap.docs.map(d => ({ id: d.id, ...d.data() } as Lesson));
      // The teacher's query could not carry the date clause; apply it here so
      // both roles hand back the same list for the same arguments.
      if (mine && onDate) rows = rows.filter(l => l.date === onDate);
      if (mine || onDate) rows.sort((a, b) => a.date.localeCompare(b.date));
      setLessons(rows);
      noteLoadOk('lessons');
      setLoading(false);
    }, () => { noteLoadError('lessons'); setLoading(false); });
  }, [me, mine, onDate]);

  async function addLesson(data: Omit<Lesson, 'id' | 'createdAt' | 'updatedAt' | 'updatedBy'>): Promise<string | undefined> {
    if (!db) return;
    const dbRef = db;
    const payload = { ...data, createdAt: Date.now(), updatedAt: Date.now(), updatedBy: currentDirectorName() };
    // Mirror batched with the source doc, same id (#privacy) — a lesson that
    // exists but is missing from lessonsPublic is a lesson the student's own
    // calendar silently drops.
    const ref = doc(collection(dbRef, 'lessons'));
    const written = await trackWrite('Lesson', async () => {
      const batch = writeBatch(dbRef);
      batch.set(ref, payload);
      batch.set(doc(dbRef, 'lessonsPublic', ref.id), publicLessonFields(payload));
      await batch.commit();
      return ref;
    });
    return written?.id;
  }

  async function updateLesson(id: string, data: Partial<Omit<Lesson, 'id'>>) {
    if (!db) return;
    const dbRef = db;
    const payload = { ...data, updatedAt: Date.now(), updatedBy: currentDirectorName() };
    await trackWrite('Lesson update', async () => {
      // REPLACE the mirror, never merge into it.
      //
      // A merge cannot remove a key, and /lessonsPublic is pinned to an exact
      // key allowlist. So one mirror doc that ever drifted outside that list
      // fails the rule on every later save — and because the mirror rides in
      // THIS batch, the rejection takes the lesson's own write down with it.
      // The teacher gets "Lesson update failed to save", the retry does the
      // identical thing, and the log they just typed is gone. That happened:
      // lessonsPublic/6wpSwYNwxJtBnvr1LQdi picked up updatedAt + updatedBy on
      // 2026-11-05 and bricked that lesson until this change. Replacing the
      // doc is self-healing — whatever it held, what lands is exactly the
      // allowlist — and it also expresses a CLEARED field, which the merge
      // could not.
      //
      // An update is a PARTIAL, so the projection is built from the lesson as
      // the SERVER has it plus this write, not from the payload alone (which
      // would blank the fields the caller didn't send) and not from the local
      // `lessons` snapshot (stale within one save: saveLesson calls this twice,
      // and the second call would publish the time the first one just changed).
      // One read on a screen that saves a handful of times a day —
      // syncLessonMirror already pays exactly this cost for exactly this
      // reason.
      let after: Lesson | undefined;
      try {
        const snap = await getDoc(doc(dbRef, 'lessons', id));
        if (snap.exists()) after = { id, ...snap.data() } as Lesson;
      } catch { /* offline with nothing cached — fall back to the merge below */ }

      const batch = writeBatch(dbRef);
      batch.update(doc(dbRef, 'lessons', id), payload);
      const mirror = doc(dbRef, 'lessonsPublic', id);
      if (after) batch.set(mirror, publicLessonFields({ ...after, ...payload }));
      // No read to go on: a full set would blank what this partial does not
      // carry — a student's calendar losing its lesson time — so keep the old
      // merge and let syncLessonMirror converge it.
      else batch.set(mirror, publicLessonFields(payload), { merge: true });
      await batch.commit();
    });
  }

  /**
   * Rebuild one mirror doc from the lesson as it now stands.
   *
   * The merge in updateLesson cannot express a REMOVED field, and the log form
   * clears `location` with deleteField() on its own updateDoc. Re-reading the
   * source doc is immune to every write path — including ones added later —
   * which is worth one extra read on a screen that writes a handful of times
   * a day. scripts/backfill-public-projections.mjs converges anything missed.
   */
  async function syncLessonMirror(id: string) {
    if (!db) return;
    const snap = await getDoc(doc(db, 'lessons', id));
    if (!snap.exists()) return;
    await trackWrite('Lesson calendar', () =>
      // set (not merge) so a field the source no longer has leaves the mirror.
      writeBatch(db!).set(doc(db!, 'lessonsPublic', id), publicLessonFields(snap.data() as Lesson)).commit());
  }

  async function deleteLesson(id: string) {
    if (!db) return;
    const gone = lessons.find(x => x.id === id);
    const batch = writeBatch(db);
    batch.delete(doc(db, 'lessons', id));
    batch.delete(doc(db, 'lessonsPublic', id));
    await batch.commit();
    if (gone) {
      const { id: _id, ...data } = gone;
      void _id;
      // Its files go only once the undo window lapses: deleting them now
      // would hand a restored lesson links to nothing (audit rec #6).
      const paths = lessonAttachmentsOf(gone).map(a => a.path);
      offerUndo('lessons', id, data, `Deleted lesson — restore?`, [
        { collection: 'lessonsPublic', docId: id, data: publicLessonFields(data) },
      ], paths.length ? () => { void deleteStoredPaths(paths); } : undefined);
    }
  }

  /**
   * Attach one file to a lesson (#lesson-attachments). Upload FIRST, then
   * the doc: storage.rules anchors the upload on the lesson existing and on
   * the uploader being its teacher or a director, and `teacherEmail` rides
   * as metadata so the teacher can still clean the file up once the lesson
   * itself is deleted. If the doc write fails the object is removed again,
   * so no file sits in the bucket that no lesson names.
   */
  async function attachLessonFile(l: Lesson, file: File): Promise<string | null> {
    const current = lessonAttachmentsOf(l);
    const problem = attachmentProblem(file, current.length);
    if (problem) return problem;
    if (!db || !storage) return 'Uploads are not available right now.';
    const path = lessonAttachmentPath(l.id, file.name, Date.now());
    try {
      await putFile(storageRef(storage, path), file, {
        contentType: file.type,
        customMetadata: { teacherEmail: l.teacherEmail },
      });
    } catch {
      return 'That file did not upload. Check your connection and try again.';
    }
    const entry: LessonAttachment = { name: file.name.slice(0, 200), path, contentType: file.type, size: file.size };
    let left = false;
    try {
      // Not waited for without end: with no connection the save is queued and goes up by itself.
      await whenQueued(updateDoc(doc(db, 'lessons', l.id), {
        attachments: [...current, entry],
        updatedAt: Date.now(),
        updatedBy: currentDirectorName(),
      }).catch(async e => {
        await deleteStoredPaths([path]);
        if (left) reportWriteError('Lesson attachment failed to save');
        throw e;
      }));
      left = true;
    } catch {
      return 'The file uploaded but could not be saved on the lesson. Try again.';
    }
    return null;
  }

  /** Take one file off a lesson: the doc first, then the object, so a
   *  failed delete leaves an orphan rather than a link to nothing. */
  async function removeLessonAttachment(l: Lesson, path: string) {
    if (!db) return;
    const dbRef = db;
    const rest = lessonAttachmentsOf(l).filter(a => a.path !== path);
    await trackWrite('Lesson attachment', () => updateDoc(doc(dbRef, 'lessons', l.id), {
      attachments: rest.length ? rest : deleteField(),
      updatedAt: Date.now(),
      updatedBy: currentDirectorName(),
    }));
    await deleteStoredPaths([path]);
  }

  /**
   * Skip a single date without deleting the record (#applied). The doc
   * SURVIVES with status:'Cancelled' — that's the whole point: a
   * cancelled-but-present lesson is what keeps `pendingSlotDates()` in
   * lessonSchedule.ts from treating the week as never-scheduled and
   * silently re-creating it the next time the standing time is expanded.
   * Delete does not have that property, which is why it is a separate,
   * more destructive action from the caller's point of view, not a synonym.
   *
   * Offers the same undo `deleteLesson` does, restoring the whole prior doc
   * (status included) rather than just flipping the field back — symmetric
   * with how the cancel itself is one write, not a diff.
   */
  async function cancelLesson(l: Lesson) {
    await updateLesson(l.id, { status: 'Cancelled' });
    const { id: _id, ...data } = l;
    void _id;
    offerUndo('lessons', l.id, data, 'Cancelled — undo?', [
      { collection: 'lessonsPublic', docId: l.id, data: publicLessonFields(data) },
    ]);
  }

  /**
   * Cancel a lesson because the whole DAY was cancelled
   * (#college-hs-calendar-deps) — the same write as `cancelLesson`, plus the
   * `changeFrom` receipt that tells "Back to normal" this one is the day
   * plan's to put back. Snapshot-once, exactly like an event's: a second
   * cancel must never overwrite the original status.
   *
   * No `offerUndo`: a day cancel writes a dozen of these at once and a dozen
   * undo toasts fighting each other is not an undo. The whole plan reverses
   * in one press from the same screen, which is where a bulk change belongs.
   */
  async function cancelLessonForDay(l: Lesson) {
    await updateLesson(l.id, {
      status: 'Cancelled',
      ...(l.changeFrom ? {} : { changeFrom: { status: l.status } }),
    });
  }

  /**
   * Put a day-cancelled lesson back where it was. Mirrors revertEvent: the
   * snapshot decides the status, the receipt is cleared with deleteField (an
   * `undefined` would be dropped by ignoreUndefinedProperties and the lesson
   * would look day-cancelled forever), and the public mirror is rebuilt from
   * the source doc so the student's feed carries it again.
   */
  async function revertLessonForDay(id: string, from: Lesson['changeFrom']) {
    if (!db) return;
    const dbRef = db;
    await trackWrite('Lesson revert', () => updateDoc(doc(dbRef, 'lessons', id), {
      status: from?.status ?? 'Scheduled',
      changeFrom: deleteField(),
      updatedAt: Date.now(),
      updatedBy: currentDirectorName(),
    }));
    await syncLessonMirror(id);
  }

  return {
    lessons, loading, addLesson, updateLesson, deleteLesson, cancelLesson,
    cancelLessonForDay, revertLessonForDay, syncLessonMirror,
    attachLessonFile, removeLessonAttachment,
  };
}
