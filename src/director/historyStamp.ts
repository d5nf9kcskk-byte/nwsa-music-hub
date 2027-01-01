/**
 * Whose change it is (#history, personnel builds only): the browser's half.
 *
 * vite.config.ts hands every `firebase/firestore` import in a personnel
 * build this file instead, so every save in the app, today's and any written
 * later, carries a signed note (`historyWho`) in the SAME commit. Nobody has
 * to remember to call anything, and there is no save that skips it. What
 * changed is not written here: a function reads that from Firestore itself
 * (functions/src/history.ts). The rules let an account sign only as itself.
 *
 * The note never costs the save: if the save is refused, it is sent once more
 * without the note, and the history then says no name came with it.
 */
import {
  addDoc as _addDoc, collection, deleteDoc as _deleteDoc, doc, runTransaction as _runTransaction, serverTimestamp, setDoc as _setDoc, updateDoc as _updateDoc, writeBatch as _writeBatch,
  type CollectionReference, type DocumentReference, type Firestore, type SetOptions, type Transaction, type WriteBatch,
} from '@firebase/firestore';
import { WHO, isRecorded } from '../shared/history';
import { signer } from './historySigner';

export * from '@firebase/firestore';

interface Op { path: string; gone?: true; put: (b: WriteBatch) => void }

/** The note for these writes, or null when none is history or nobody is signed in. */
function noteFor(db: Firestore, ops: Op[]) {
  // A log row is checked against its own sender by the rules: it needs no second note.
  const mine = ops.filter(o => isRecorded(o.path) && !/^(activityLog|loginEvents)\//.test(o.path)), me = signer();
  if (!mine.length || !me?.email) return null;
  return {
    ref: doc(collection(db, WHO)),
    data: {
      email: me.email, uid: me.uid, at: serverTimestamp(), tapped: Date.now(),
      paths: [...new Set(mine.map(o => o.path))], gone: [...new Set(mine.filter(o => o.gone).map(o => o.path))],
    },
  };
}
const refused = (e: unknown) => (e as { code?: unknown } | null)?.code === 'permission-denied';
const unsigned = () => console.error('history: saved without a name; the rules refused the note');

async function commit(db: Firestore, ops: Op[], ready?: WriteBatch): Promise<void> {
  const fill = () => { const b = _writeBatch(db); ops.forEach(o => o.put(b)); return b; };
  const note = noteFor(db, ops);
  const batch = ready ?? fill();
  if (!note) return batch.commit();
  batch.set(note.ref, note.data);
  try { await batch.commit(); }
  catch (e) {
    if (!refused(e)) throw e;
    await fill().commit();
    unsigned();
  }
}

type Any = DocumentReference<unknown>;
const setOp = (ref: Any, data: unknown, options?: SetOptions): Op => ({ path: ref.path, put: b => { if (options) b.set(ref, data as object, options); else b.set(ref, data as object); } });
const updateOp = (ref: Any, args: unknown[]): Op => ({ path: ref.path, put: b => { (b.update as (...a: unknown[]) => unknown)(ref, ...args); } });
const deleteOp = (ref: Any): Op => ({ path: ref.path, gone: true, put: b => { b.delete(ref); } });

export const setDoc = ((ref: Any, data: unknown, options?: SetOptions) => commit(ref.firestore, [setOp(ref, data, options)])) as typeof _setDoc;
export const updateDoc = ((ref: Any, ...args: unknown[]) => commit(ref.firestore, [updateOp(ref, args)])) as typeof _updateDoc;
export const deleteDoc = ((ref: Any) => commit(ref.firestore, [deleteOp(ref)])) as typeof _deleteDoc;
export const addDoc = (async (col: CollectionReference<unknown>, data: unknown) => {
  const ref = doc(col);
  await commit(ref.firestore, [setOp(ref, data)]);
  return ref;
}) as typeof _addDoc;

export function writeBatch(db: Firestore): WriteBatch {
  const ops: Op[] = [], real = _writeBatch(db);
  const add = (o: Op) => { o.put(real); ops.push(o); return batch; };
  const batch = {
    set: (ref: Any, data: unknown, options?: SetOptions) => add(setOp(ref, data, options)),
    update: (ref: Any, ...args: unknown[]) => add(updateOp(ref, args)),
    delete: (ref: Any) => add(deleteOp(ref)),
    commit: () => commit(db, ops, real),
  } as unknown as WriteBatch;
  return batch;
}

export const runTransaction = (async (db: Firestore, run: (tx: Transaction) => Promise<unknown>, options?: Parameters<typeof _runTransaction>[2]) => {
  const attempt = (sign: boolean) => _runTransaction(db, async real => {
    const ops: Op[] = [];
    const add = (o: Op) => { o.put(real as unknown as WriteBatch); ops.push(o); return tx; };
    const tx = {
      get: (ref: DocumentReference) => real.get(ref),
      set: (ref: Any, data: unknown, o?: SetOptions) => add(setOp(ref, data, o)),
      update: (ref: Any, ...args: unknown[]) => add(updateOp(ref, args)),
      delete: (ref: Any) => add(deleteOp(ref)),
    } as unknown as Transaction;
    const out = await run(tx);
    const note = sign ? noteFor(db, ops) : null;
    if (note) { real.set(note.ref, note.data); signed = true; }
    return out;
  }, options);
  let signed = false;
  try { return await attempt(true); }
  catch (e) {
    if (!refused(e) || !signed) throw e;
    const out = await attempt(false);
    unsigned();
    return out;
  }
}) as typeof _runTransaction;
