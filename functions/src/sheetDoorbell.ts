/**
 * The workbook's doorbell (#aiso-personnel step 4): what `sheetEdited` does
 * with a ring from the personnel workbook's script (docs/aiso-sheet-sync.gs).
 *
 * A ring means exactly one thing: "this workbook changed, re-read the tabs the
 * Hub already has registered for it". It carries no identity and no data:
 * which workbook, and which tab, is all that is read from it.
 *
 *   • Tabs are linked in the Hub (Admin Panel, Personnel), never from the
 *     sheet. A ring that asks for anything else (`action`) is refused.
 *   • Every well-formed ring gets the same answer at once, whether or not the
 *     workbook is linked. A workbook no `sheetLinks` document names gets
 *     nothing: no pass, no write.
 *   • The pass runs in the background (`runKick`, the sheetRingPass trigger),
 *     one at a time per tab. A ring while one is booked or running only marks
 *     that one more is owed, and the runner starts it when it is done. Never
 *     two passes for one tab at once, and at most one per RING_GAP_MS.
 *   • At most DAILY_PASSES passes a day per workbook (`sheetRingDays/{id}`).
 *   • A ring for one tab notes the server's time on that tab's stamp
 *     (`editAt`, one field, overwritten): the sheet's side of a clash, which
 *     the Hub wins on a tie (sheetPlan.ts). Nothing a ring sends is stored, so
 *     no ring can make a document grow.
 *
 * Stamps live in `sheetRings/{workbook}__{tab|all}` and kicks in
 * `sheetRingQueue/{same}`. No rule matches any of the three (server only).
 * This file imports nothing heavy, so its self-check runs under plain node.
 */
import { randomBytes } from 'node:crypto';
import type { Firestore, Transaction } from 'firebase-admin/firestore';

/** The shortest time between two passes for one tab (or the whole workbook). */
export const RING_GAP_MS = 5_000;
/** How long a claimed pass holds its tab: longer than the runner may run (60 s), so a runner that dies frees it. */
export const LEASE_MS = 120_000;
/** Passes a day per workbook: far more than a day of real editing needs. */
export const DAILY_PASSES = 500;

const WORKBOOK_ID = /^[\w-]{20,100}$/;

export interface DoorbellAnswer { status: number; body: { ok: boolean; message?: string } }
/** The answer to every well-formed ring, linked or not. */
export const HEARD: DoorbellAnswer = { status: 200, body: { ok: true } };
/** What the runner is told: when the pass may start, and the claim it holds. */
export interface Kick { at: number; lease: string }
/** One pass for the registered tabs (all of the workbook's when `sheetId` is null). */
export type RunPass = (spreadsheetId: string, sheetId: number | null) => Promise<unknown>;

export const ringKey = (spreadsheetId: string, sheetId: number | null) => `${spreadsheetId}__${sheetId ?? 'all'}`;
const dayOf = (t: number) => new Date(t).toISOString().slice(0, 10);
const newLease = () => randomBytes(9).toString('base64url');
const no = (status: number, message: string): DoorbellAnswer => ({ status, body: { ok: false, message } });

/**
 * Claims the next pass for `key` inside `tx`, after its stamp `s` was read:
 * counts it against the workbook's day, holds the tab, and kicks the runner.
 * Null, and nothing written, when the day's passes are spent.
 */
async function claim(tx: Transaction, db: Firestore, key: string, spreadsheetId: string, s: Record<string, unknown>, patch: Record<string, unknown>, t: number, lease: string): Promise<Kick | null> {
  const dayRef = db.doc(`sheetRingDays/${spreadsheetId}`);
  const d = (await tx.get(dayRef)).data() ?? {};
  const used = d.day === dayOf(t) ? Number(d.passes ?? 0) : 0;
  if (used >= DAILY_PASSES) return null;
  const kick: Kick = { at: Math.max(t, Number(s.startAt ?? 0) + RING_GAP_MS), lease };
  tx.set(db.doc(`sheetRings/${key}`), { ...patch, startAt: kick.at, lease, leaseUntil: kick.at + LEASE_MS, owed: false }, { merge: true });
  tx.set(dayRef, { day: dayOf(t), passes: used + 1 });
  tx.set(db.doc(`sheetRingQueue/${key}`), kick);
  return kick;
}

/** The ring itself: answers at once; any pass it earns runs in the background. */
export async function doorbell(db: Firestore, raw: unknown, now: () => number = Date.now, lease: () => string = newLease): Promise<DoorbellAnswer> {
  const body = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  if ('action' in body) return no(400, 'Tabs are linked in the Hub now (Admin Panel, Personnel), not from the sheet.');
  const { spreadsheetId, sheetId } = body;
  if (typeof spreadsheetId !== 'string' || !WORKBOOK_ID.test(spreadsheetId)) return no(400, 'Which workbook?');
  if (sheetId != null && !(Number.isInteger(sheetId) && (sheetId as number) >= 0)) return no(400, 'Which tab?');
  const tab = (sheetId ?? null) as number | null;

  const links = (await db.collection('sheetLinks').where('spreadsheetId', '==', spreadsheetId).get()).docs
    .filter(d => tab == null || d.get('sheetId') === tab);
  if (!links.length) return HEARD;

  const key = ringKey(spreadsheetId, tab);
  const stampRef = db.doc(`sheetRings/${key}`);
  await db.runTransaction(async tx => {
    const t = now();
    const s = (await tx.get(stampRef)).data() ?? {};
    const patch: Record<string, unknown> = tab == null ? {} : { editAt: t };
    if (Number(s.leaseUntil ?? 0) > t) {
      // A pass is booked or running: it owes one more when it is done.
      if (s.owed !== true) patch.owed = true;
      if (Object.keys(patch).length) tx.set(stampRef, patch, { merge: true });
      return;
    }
    const kick = await claim(tx, db, key, spreadsheetId, s, patch, t, lease());
    if (!kick && Object.keys(patch).length) tx.set(stampRef, patch, { merge: true });
  });
  return HEARD;
}

/**
 * The background half (the sheetRingPass trigger on `sheetRingQueue/{key}`):
 * wait for the kick's start, run the pass, then start the one owed, if any.
 * A kick whose claim is no longer the tab's (a retried delivery, a stale one)
 * runs nothing.
 */
export async function runKick(
  db: Firestore, key: string, raw: unknown, runPass: RunPass,
  now: () => number = Date.now,
  sleep: (ms: number) => Promise<unknown> = ms => new Promise(r => { setTimeout(r, ms); }),
  lease: () => string = newLease,
): Promise<void> {
  const k = (raw && typeof raw === 'object' ? raw : {}) as Partial<Kick>;
  if (typeof k.lease !== 'string' || typeof k.at !== 'number') return;
  const cut = key.lastIndexOf('__');
  const spreadsheetId = key.slice(0, cut), rest = key.slice(cut + 2);
  const sheetId = rest === 'all' ? null : Number(rest);
  if (cut < 0 || !WORKBOOK_ID.test(spreadsheetId) || (sheetId != null && !(Number.isInteger(sheetId) && sheetId >= 0))) return;
  const stampRef = db.doc(`sheetRings/${key}`);
  if ((await stampRef.get()).get('lease') !== k.lease) return;
  const wait = k.at - now();
  if (wait > 0) await sleep(Math.min(wait, RING_GAP_MS));
  try { await runPass(spreadsheetId, sheetId); } catch { /* a pass reports on its link's status line */ }
  await db.runTransaction(async tx => {
    const s = (await tx.get(stampRef)).data() ?? {};
    if (s.lease !== k.lease) return;
    if (s.owed === true && await claim(tx, db, key, spreadsheetId, s, {}, now(), lease())) return;
    tx.set(stampRef, { leaseUntil: 0 }, { merge: true });
  });
}
