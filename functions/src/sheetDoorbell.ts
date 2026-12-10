/**
 * The workbook's doorbell (#aiso-personnel step 4): what `sheetEdited` does
 * with a ring from the personnel workbook's script (docs/aiso-sheet-sync.gs).
 *
 * A ring means exactly one thing: "this workbook changed, re-read the tabs the
 * Hub already has registered for it". It carries no identity and is trusted
 * for nothing else:
 *
 *   • Tabs are linked in the Hub (Admin Panel, Personnel), never from the
 *     sheet. A ring that asks for anything else (`action`) is refused.
 *   • A workbook no `sheetLinks` document names gets nothing: no pass, no read
 *     of any sheet, no write anywhere.
 *   • At most one pass per tab per RING_GAP_MS, per workbook. The stamp lives
 *     in `sheetRings`, which no rule matches (server only). A ring inside the
 *     gap books the pass for the end of the gap; when a pass is already booked
 *     for later, that pass reads the sheet after this edit, so the ring only
 *     notes the edited rows' time and leaves the rest to it.
 *
 * The pass itself (sheetPush.ts `ring`) is passed in, so this file imports
 * nothing heavy and its self-check (sheetDoorbell.selfcheck.ts) runs under
 * plain node with a fake database.
 */
import type { Firestore } from 'firebase-admin/firestore';

/** The shortest time between two passes for one tab (or the whole workbook). */
export const RING_GAP_MS = 5_000;
const WORKBOOK_ID = /^[\w-]{20,100}$/;
const HUB_ID = /^[A-Za-z0-9]{10,40}$/;

export interface DoorbellAnswer { status: number; body: { ok: boolean; message?: string; linked?: boolean } }
/** One pass for the registered tabs (all of the workbook's when `sheetId` is null). */
export type RunPass = (spreadsheetId: string, sheetId: number | null, ids: string[]) => Promise<unknown>;

const no = (status: number, message: string): DoorbellAnswer => ({ status, body: { ok: false, message } });

/**
 * When a ring's pass may start, given when the last booked pass starts:
 * now, the end of the gap, or null when a pass booked for later covers it.
 */
export function passSlot(last: number, now: number, gap = RING_GAP_MS): number | null {
  const at = Math.max(now, last + gap);
  return at - now > gap ? null : at;
}

export async function doorbell(
  db: Firestore, raw: unknown, runPass: RunPass,
  now: () => number = Date.now,
  sleep: (ms: number) => Promise<unknown> = ms => new Promise(r => { setTimeout(r, ms); }),
): Promise<DoorbellAnswer> {
  const body = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  if ('action' in body) return no(400, 'Tabs are linked in the Hub now (Admin Panel, Personnel), not from the sheet.');
  const { spreadsheetId, sheetId, ids } = body;
  if (typeof spreadsheetId !== 'string' || !WORKBOOK_ID.test(spreadsheetId)) return no(400, 'Which workbook?');
  if (sheetId != null && !(Number.isInteger(sheetId) && (sheetId as number) >= 0)) return no(400, 'Which tab?');
  const tab = (sheetId ?? null) as number | null;
  const okIds = Array.isArray(ids) ? ids.filter((x): x is string => typeof x === 'string' && HUB_ID.test(x)).slice(0, 500) : [];

  const links = (await db.collection('sheetLinks').where('spreadsheetId', '==', spreadsheetId).get()).docs
    .filter(d => tab == null || d.get('sheetId') === tab);
  if (!links.length) return { status: 200, body: { ok: true, linked: false } };

  const t = now();
  const stamp = db.doc(`sheetRings/${spreadsheetId}__${tab ?? 'all'}`);
  const at = await db.runTransaction(async tx => {
    const s = passSlot(Number((await tx.get(stamp)).get('at') ?? 0), t);
    if (s != null) tx.set(stamp, { at: s });
    return s;
  });
  if (at == null) {
    // The booked pass reads this edit; the edited rows' time decides a clash (sheetPlan.ts), so note it now.
    if (okIds.length) {
      const sheetAt = Object.fromEntries(okIds.map(id => [id, t]));
      await Promise.all(links.map(d => db.doc(`sheetState/${d.id}`).set({ sheetAt }, { merge: true })));
    }
    return { status: 200, body: { ok: true, linked: true } };
  }
  if (at > t) await sleep(at - t);
  await runPass(spreadsheetId, tab, okIds);
  return { status: 200, body: { ok: true, linked: true } };
}
