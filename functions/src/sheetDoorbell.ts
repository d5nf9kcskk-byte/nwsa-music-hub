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
 *     workbook is linked, and whether or not the Hub managed to book a pass.
 *     A workbook no `sheetLinks` document names gets nothing: no pass, no
 *     write. (A linked ring does one transaction more, so its answer can come
 *     a few milliseconds later. That is accepted: the answer is the same.)
 *   • The pass runs in the background (`runKick`, the sheetRingPass trigger),
 *     one at a time per lane. A kick runs once, and only while its claim is
 *     live.
 *   • Two lanes. A ring for one tab: at most one pass per RING_GAP_MS, a ring
 *     while one is booked or running says one more is owed, and at most
 *     DAILY_PASSES a day per workbook (`sheetRingDays/{id}`). A ring for the
 *     whole workbook (the script's five-minute heartbeat): at most one pass
 *     per HEARTBEAT_GAP_MS and never counted against the day, so however the
 *     day's passes are spent, the sync keeps its five-minute rhythm.
 *   • A ring for one tab notes the server's time on that tab's stamp
 *     (`editAt`, one field, overwritten): the sheet's side of a clash, which
 *     the Hub wins on a tie (sheetPlan.ts). Accepted: a ring that lands at the
 *     moment of a genuine two-sided edit (both sides changed the same cell
 *     within seconds) gives that clash to the sheet. Nothing a ring sends is
 *     stored, so no ring can make a document grow.
 *
 * Stamps live in `sheetRings/{workbook}__{tab|all}` and kicks in
 * `sheetRingQueue/{same}`. No rule matches any of the three (server only).
 * This file imports nothing heavy, so its self-check runs under plain node.
 */
import { randomBytes } from 'node:crypto';
import type { Firestore, Transaction } from 'firebase-admin/firestore';

/** The shortest time between two passes for one tab. */
export const RING_GAP_MS = 5_000;
/** The shortest time between two whole-workbook passes (the heartbeat rings every five minutes). */
export const HEARTBEAT_GAP_MS = 4 * 60_000;
/** sheetRingPass's timeoutSeconds: one pass per registered tab, each of which may wait 20 s for its link's lock. */
export const PASS_TIMEOUT_S = 300;
/** How long a claim holds its lane: the wait for its start, the longest run, and a minute more. A runner that dies frees it; one that lives never outlasts it. */
export const LEASE_MS = RING_GAP_MS + PASS_TIMEOUT_S * 1000 + 60_000;
/** Tab passes a day per workbook: far more than a day of real editing needs. */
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
 * holds the lane, kicks the runner, and for a tab lane counts it against the
 * workbook's day. Null, and nothing written, when the day's passes are spent.
 */
async function claim(tx: Transaction, db: Firestore, key: string, spreadsheetId: string, s: Record<string, unknown>, patch: Record<string, unknown>, t: number, lease: string, counted: boolean): Promise<Kick | null> {
  const dayRef = db.doc(`sheetRingDays/${spreadsheetId}`);
  let used = 0;
  if (counted) {
    const d = (await tx.get(dayRef)).data() ?? {};
    used = d.day === dayOf(t) ? Number(d.passes ?? 0) : 0;
    if (used >= DAILY_PASSES) return null;
  }
  const kick: Kick = { at: Math.max(t, Number(s.startAt ?? 0) + RING_GAP_MS), lease };
  tx.set(db.doc(`sheetRings/${key}`), { ...patch, startAt: kick.at, lease, leaseUntil: kick.at + LEASE_MS, owed: false }, { merge: true });
  if (counted) tx.set(dayRef, { day: dayOf(t), passes: used + 1 });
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

  try {
    const links = (await db.collection('sheetLinks').where('spreadsheetId', '==', spreadsheetId).get()).docs
      .filter(d => tab == null || d.get('sheetId') === tab);
    if (!links.length) return HEARD;

    const key = ringKey(spreadsheetId, tab);
    const stampRef = db.doc(`sheetRings/${key}`);
    await db.runTransaction(async tx => {
      const t = now();
      const s = (await tx.get(stampRef)).data() ?? {};
      const live = Number(s.leaseUntil ?? 0) > t;
      if (tab == null) {
        // The heartbeat lane: a pass at most every HEARTBEAT_GAP_MS, never counted, nothing owed.
        if (!live && t - Number(s.startAt ?? 0) >= HEARTBEAT_GAP_MS) await claim(tx, db, key, spreadsheetId, s, {}, t, lease(), false);
        return;
      }
      const patch: Record<string, unknown> = { editAt: t };
      if (live) {
        // A pass is booked or running: it owes one more when it is done.
        if (s.owed !== true) patch.owed = true;
        tx.set(stampRef, patch, { merge: true });
        return;
      }
      if (!await claim(tx, db, key, spreadsheetId, s, patch, t, lease(), true)) tx.set(stampRef, patch, { merge: true });
    });
  } catch {
    // Contention or an outage: the same answer. The next ring, or the heartbeat, catches up.
  }
  return HEARD;
}

/**
 * The background half (the sheetRingPass trigger on `sheetRingQueue/{key}`):
 * wait for the kick's start, run the pass, then start the one owed, if any.
 * A kick runs at most once, and only while its claim is the lane's and has
 * not run out: a redelivered or stale kick runs nothing.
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
  const go = await db.runTransaction(async tx => {
    const s = (await tx.get(stampRef)).data() ?? {};
    if (s.lease !== k.lease || Number(s.leaseUntil ?? 0) <= now() || s.ran === k.lease) return false;
    tx.set(stampRef, { ran: k.lease }, { merge: true });
    return true;
  });
  if (!go) return;
  const wait = k.at - now();
  if (wait > 0) await sleep(Math.min(wait, RING_GAP_MS));
  try { await runPass(spreadsheetId, sheetId); } catch { /* a pass reports on its link's status line */ }
  await db.runTransaction(async tx => {
    const s = (await tx.get(stampRef)).data() ?? {};
    if (s.lease !== k.lease) return;
    if (sheetId != null && s.owed === true && await claim(tx, db, key, spreadsheetId, s, {}, now(), lease(), true)) return;
    tx.set(stampRef, { lease: null, leaseUntil: 0 }, { merge: true });
  });
}
