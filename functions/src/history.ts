/**
 * History (#history): one row for every change to AISO's records, whoever or
 * whatever made it. Personnel bundle only.
 *
 * WHAT changed comes from Firestore itself: two triggers that match every
 * collection, so a new screen, a script, or a hand edit in the console leaves
 * a row without anyone remembering to write one. What is not history, and
 * which values are never kept, is src/shared/history.ts.
 *
 * WHO is a note (`historyWho`) saved in the SAME commit as the change. The
 * app adds it to every save (src/director/historyStamp.ts) and the rules let
 * an account write one in its own name only; a save made by a function adds
 * its own here (`stampWrites`). Firestore gives every write of one commit one
 * time, so note and change are matched on that time, exactly. A change with
 * no note is still recorded, and says that no name came with it.
 *
 * Nothing here can slow or stop the change: it runs after it. A row that
 * cannot be written is tried again, then written without its details, then
 * logged; and when a person's note is cleared with no row to show for it,
 * that is a row too ('missed'), so a failure is on the Owner's screen.
 */
import { AsyncLocalStorage } from 'node:async_hooks';
import { FieldValue, Timestamp, type Firestore, type QueryDocumentSnapshot } from 'firebase-admin/firestore';
import {
  DID_KIND, HISTORY, KEEP_DAYS, WHO, WHO_MS, eventLabel, isRecorded, keyOf, namesWanted, rowOf, same, tagged,
  type HistoryBy, type HistoryRow,
} from '../../src/shared/history.ts';

/* ── Whose change: the functions' own saves ── */

interface Actor { by: HistoryBy; email?: string }
const actor = new AsyncLocalStorage<Actor>();
/** Everything `run` saves is this one's. */
export const as = <T>(by: HistoryBy, run: () => T): T => actor.run({ by }, run);
/** The caller has been checked: what this request saves from here on is theirs. */
export function actingAs(email: string | undefined | null) {
  const a = actor.getStore();
  if (a && email) { a.by = 'person'; a.email = email; }
}

interface Op { docPath: string; op: () => { delete?: string | null } }
interface Batch { _ops: Op[]; set(ref: unknown, data: unknown): unknown; _commit(o?: { methodName?: string }): Promise<unknown> }
/**
 * Every save the functions make carries its note, by the one place the Admin
 * SDK sends them from (batch, transaction, and a single set/update/delete are
 * all one WriteBatch). `_commit` is the SDK's own and not public: if it ever
 * goes, saves go on without notes, and history.selfcheck.ts fails first.
 */
export function stampWrites(db: Firestore): boolean {
  const proto = Object.getPrototypeOf(db.batch()) as Batch & { _noted?: true };
  if (typeof proto._commit !== 'function') return false;
  if (proto._noted) return true;
  const send = proto._commit;
  proto._noted = true;
  proto._commit = function (this: Batch & { _firestore?: Firestore }, o) {
    try {
      const ops = this._ops.filter(x => isRecorded(x.docPath));
      // batchWrite is the bulk writer's: not one commit, so no one time to match.
      if (o?.methodName !== 'batchWrite' && ops.length && !this._ops.some(x => x.docPath.startsWith(`${WHO}/`))) {
        const a = actor.getStore() ?? { by: 'hub' as const };
        const now = Date.now();
        this.set((this._firestore ?? db).collection(WHO).doc(), {
          by: a.by, ...(a.email ? { email: a.email } : {}),
          paths: [...new Set(ops.map(x => x.docPath))], gone: [...new Set(ops.filter(x => x.op().delete).map(x => x.docPath))],
          at: new Date(now), expireAt: new Date(now + 86_400_000),
        });
      }
    } catch { /* the save matters more than its note */ }
    return send.call(this, o);
  };
  return true;
}

/* ── The row ── */

interface Snap { exists: boolean; data(): Record<string, unknown> | undefined; ref: { path: string }; updateTime?: Timestamp }
export interface Change { before: Snap; after: Snap }
export interface Ctx { eventId: string; timestamp: string }

/** A delete has no time of its own on the record, so its note is the nearest one that says it deleted it. */
const DELETE_SLACK_MS = 10_000;

async function noteFor(db: Firestore, path: string, change: Change, at: Timestamp): Promise<QueryDocumentSnapshot | undefined> {
  const notes = (await db.collection(WHO).where('paths', 'array-contains', path).get()).docs;
  if (change.after.exists) return notes.find(n => n.createTime.isEqual(at));
  const off = (n: QueryDocumentSnapshot) => Math.abs(n.createTime.toMillis() - at.toMillis());
  return notes.filter(n => (n.get('gone') as string[] | undefined)?.includes(path) && off(n) <= DELETE_SLACK_MS).sort((a, b) => off(a) - off(b))[0];
}

const expireAt = (at: Timestamp) => Timestamp.fromMillis(at.toMillis() + KEEP_DAYS * 86_400_000);
const text = (v: unknown, max = 300) => (typeof v === 'string' && v ? v.slice(0, max) : undefined);
const idOf = (ctx: Ctx) => ctx.eventId.replace(/\//g, '_');

async function write(db: Firestore, id: string, row: HistoryRow, at: Timestamp, note?: string) {
  // create(): an event delivered twice is one row, and no row is ever written over.
  await db.doc(`${HISTORY}/${id}`).create({ ...row, ...(note ? { note } : {}), t: tagged(row, at), at, expireAt: expireAt(at) })
    .catch(e => { if ((e as { code?: number }).code !== 6) throw e; });
}

/** Done with no signal and sent later: the moment it was done, by that device's clock. */
const late = (done: unknown, at: Timestamp) => (typeof done === 'number' && at.toMillis() - done > 120_000 ? { tappedAt: done } : {});

/** The part a Send is for, in words. Its log names no part; the pages sent beside it do. */
async function partOf(db: Firestore, path: string, log: Record<string, unknown>): Promise<string> {
  const pages = await db.doc(path).parent.where('by', '==', log.by ?? '').limit(5).get();
  const file = pages.docs.map(d => text(d.get('path'))).find(Boolean);
  const piece = file ? (await db.doc(`repertoire/${file.split('/')[2]}`).get()).data() : undefined;
  const part = (Array.isArray(piece?.memberParts) ? piece.memberParts as { path?: unknown; label?: unknown }[] : []).find(p => p?.path === file);
  return [text(piece?.title), text(part?.label)].filter(Boolean).join(', ') || 'a part';
}

async function build(db: Firestore, change: Change, ctx: Ctx, zone: string) {
  const path = change.after.ref.path, key = keyOf(path);
  const before = change.before.exists ? change.before.data() : undefined;
  const after = change.after.exists ? change.after.data() : undefined;
  const at = change.after.exists && change.after.updateTime ? change.after.updateTime : Timestamp.fromDate(new Date(ctx.timestamp));
  // Firestore's own clean-up of a record past its date is nobody's action.
  const ends = before?.expireAt as Timestamp | undefined;
  const note = await noteFor(db, path, change, at);
  if (!after && !note && ends && typeof ends.toMillis === 'function' && ends.toMillis() <= at.toMillis()) return;
  const by = (note ? note.get('by') ?? 'person' : 'unknown') as HistoryBy;
  // The cleanup deletes what it promised to delete: one row says so, written by the script.
  if (by === 'cleanup') return;

  if (key === 'loginEvents' || key === 'activityLog') {
    if (before || !after) return;
    const did = key === 'loginEvents' ? 'sign-in' : text(after.action, 100) ?? '';
    const email = text(after.email) ?? '', claimed = text(after.ref, 300);
    // The rules prove the address on it and nothing else: the name is the one the Hub holds for that address.
    const me = email ? await db.doc(`directors/${email}`).get() : undefined;
    const mine = text(me?.get('personnelId'));
    // A player's own line stands in their own history, never in another record's.
    const about = after.role === 'member' && claimed !== `personnel/${mine}` ? undefined : claimed;
    const it = about && /^(personnel|contracts|events)\/[^/]+$/.test(about) ? await db.doc(about).get() : null;
    const label = text(about?.startsWith('events/') ? eventLabel(it?.data() ?? {}) : it?.get('name') ?? it?.get('personnelName'), 120);
    const pid = text(about?.startsWith('personnel/') ? it?.id : it?.get('personnelId') ?? mine);
    const detail = text(after.detail, 500) ?? label;
    const name = text(me?.get('name')) ?? email;
    await write(db, idOf(ctx), {
      by: 'person', email, name, role: text(after.role),
      kind: key === 'loginEvents' ? 'access' : DID_KIND(did), act: key === 'loginEvents' ? 'create' : 'did', col: key, doc: about ?? path,
      ...(key === 'activityLog' ? { did, ...(detail ? { detail } : {}) } : {}),
      ...(pid ? { players: [{ id: pid, name: label ?? name }] } : {}),
      ...late(after.at, at),
    }, at, note?.id);
    return;
  }

  // The names its ids stand for, as they are today: a record deleted later keeps its name here.
  // A sign-in account is put on an entry only for the person who has just proven that address (bindGoogle, the password link).
  const self = by === 'hub' && key === 'directors' && after?.boundUid && after.boundUid !== before?.boundUid ? path.split('/')[1] : undefined;
  const email = text(note?.get('email')) ?? self;
  const wanted = namesWanted(path, before, after, zone);
  const refs = [...(email ? [`directors/${email}`] : []), ...wanted];
  const docs = refs.length ? await db.getAll(...refs.map(r => db.doc(r))) : [];
  const names = new Map(docs.filter(d => d.exists).map(d => {
    const v = d.data()!;
    return [d.ref.path, text(d.ref.path.startsWith('events/') ? eventLabel(v) : v.name ?? v.title ?? v.personnelName)];
  }));
  const row = rowOf(path, before, after, p => names.get(p), zone);
  if (row && key === 'partLayers/pages') row.about = await partOf(db, path, after ?? before!);
  if (!row) {
    // Nothing to keep: it comes off its note, or it would be counted as missed.
    if (note) await ((note.get('paths') as string[]).length === 1 ? note.ref.delete() : note.ref.update({ paths: FieldValue.arrayRemove(path) }));
    return;
  }
  const me = email ? docs[0]?.data() : undefined;
  // Only a name this change wrote: one left from the save before is somebody who had nothing to do with it.
  const claim = by === 'unknown' && (['updatedBy', 'updatedAt'] as const).some(k => !same(before?.[k], after?.[k])) ? text(after?.updatedBy) : undefined;
  await write(db, idOf(ctx), {
    ...row, by: self ? 'person' : by,
    ...(email ? { email, name: text(me?.name) ?? email } : {}),
    ...(me ? { role: (Array.isArray(me.roles) ? me.roles : [me.role ?? 'director']).join(', ') } : {}),
    ...(claim ? { claim } : {}),
    ...late(note?.get('tapped'), at),
  }, at, note?.id);
}

/**
 * Old notes go. A change a person signed for that no row answers was lost: that is said. Not every note without a
 * row is a loss: saving a record as it already was, or deleting one already gone, changes nothing. So a save counts
 * only while the record still stands as of that very commit (a later change shows the gap by its own "was"), and a
 * delete, which nothing can prove any more, is said as "may have".
 */
async function sweep(db: Firestore, now: number) {
  const old = await db.collection(WHO).where('at', '<', new Date(now - WHO_MS)).limit(20).get();
  for (const n of old.docs) {
    const signed = n.get('by') ? [] : (n.get('paths') as string[]).filter(isRecorded);
    const told = signed.length ? new Set((await db.collection(HISTORY).where('note', '==', n.id).get()).docs.map(d => d.get('doc') as string)) : new Set<string>();
    const open = signed.filter(p => !told.has(p)), email = text(n.get('email'));
    if (open.length) {
      const [me, ...docs] = await db.getAll(db.doc(`directors/${email}`), ...open.map(p => db.doc(p)));
      const gone = new Set((n.get('gone') as string[] | undefined) ?? []);
      for (const d of docs) {
        const path = d.ref.path, off = gone.has(path);
        if (off ? d.exists : !d.updateTime?.isEqual(n.createTime)) continue;
        const roles = Array.isArray(me.get('roles')) ? (me.get('roles') as string[]).join(', ') : text(me.get('role'));
        const row: HistoryRow = { by: 'person', email, name: text(me.get('name')) ?? email, ...(roles ? { role: roles } : {}), kind: 'other', act: 'missed', col: keyOf(path), doc: path, ...(off ? { did: 'delete' } : {}) };
        await write(db, `missed_${n.id}_${path.replace(/\//g, '_')}`, row, n.createTime, n.id);
      }
    }
    await n.ref.delete();
  }
}

/** One change. Never throws: what a failure leaves is a row without its details, or a line in the log. */
export async function record(db: Firestore, change: Change, ctx: Ctx, zone: string, pause = 1000): Promise<void> {
  const path = change.after.ref.path;
  if (path.startsWith(`${WHO}/`)) {
    if (!change.before.exists) await sweep(db, Date.now()).catch(() => { /* the next change tries again */ });
    return;
  }
  if (!isRecorded(path)) return;
  let why: unknown;
  for (let i = 0; i < 3; i++) {
    try { await build(db, change, ctx, zone); return; }
    catch (e) { why = e; await new Promise(r => setTimeout(r, pause * 2 ** i)); }
  }
  const at = change.after.exists && change.after.updateTime ? change.after.updateTime : Timestamp.fromDate(new Date(ctx.timestamp));
  const key = keyOf(path);
  await write(db, idOf(ctx), { by: 'unknown', kind: 'other', act: 'missed', col: key, doc: key === 'passwordSetup' ? key : path }, at)
    .catch(() => { console.error('history: a change was not recorded:', key, (why as { code?: unknown } | null)?.code ?? 'unknown'); });
}
