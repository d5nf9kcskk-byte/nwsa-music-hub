/**
 * The words a sheet pass leaves on its link's status line (the Personnel
 * screen and the workbook's Hub tab): what happened, in counts, and what a
 * refusal from Google means. Pure, and loadable by plain node, so
 * sheetPlan.selfcheck.ts pins it; sheetPush.ts re-exports it.
 *
 * Plain words for the personnel manager: no status codes, no console
 * addresses, no "builder". Never a cell's value, never which sheet; the
 * one name it gives is a player whose SIGNED contract a deleted row voided.
 */
import ORG from '../../config/orgs/nwsa.json' with { type: 'json' };
import { ownerOf } from '../../src/director/personnel/doubling.ts';
import { MAX_SHEET_OFFS, type SheetEdits } from './sheetPlan.ts';
import { MAX_SHEET_GONE, type TableEdits, type TableSpec } from './sheetTable.ts';

/** What a refusal from Google means, in words a person can act on. `write`:
 *  the request was a change, so the Hub had already read the sheet. Pinned by
 *  the emulator proof and sheetPlan.selfcheck.ts. */
export function sheetsError(status: number, body: unknown, share: string, write = false): string {
  const e = ((body as { error?: { details?: { reason?: string }[]; errors?: { reason?: string }[] } } | null)?.error) ?? {};
  const reasons = [...(e.details ?? []), ...(e.errors ?? [])].map(d => d.reason);
  if (reasons.includes('SERVICE_DISABLED') || reasons.includes('accessNotConfigured')) {
    return 'Google Sheets is switched off for the Hub. Ask whoever set up the Hub to turn on the Google Sheets API.';
  }
  if (reasons.includes('ACCESS_TOKEN_SCOPE_INSUFFICIENT')) return 'The Hub asked Google for the wrong kind of access. This is the Hub\'s problem, not the sheet\'s: tell whoever set up the Hub.';
  if (status === 404) return 'There is no spreadsheet at that link. Check the link.';
  if (status === 403 && write) return `The Hub can read the sheet but may not change it: it is shared as Viewer, or the tab is protected. Share it as Editor with ${share}.`;
  if (status === 403) return `The sheet is not shared with the Hub. Share it (Editor) with ${share}.`;
  if (status === 429) return 'Google says the Hub is asking too often. It catches up on the next change.';
  if (status >= 500) return 'Google did not answer just now. The Hub tries again on the next change.';
  return 'Google refused the Hub\'s change to the sheet. The Hub tries again on the next change; if this stays, tell whoever set up the Hub.';
}

const n = (k: number, one: string, many = `${one}s`) => `${k} ${k === 1 ? one : many}`;
const list = (names: string[]) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);

/** The status line, in counts only, and the players whose signed contract a deleted row voided. */
export function statusNote(e: SheetEdits, requests: number, voided: string[] = []): string {
  const { matched, added, removed, unknown, fromSheet, refused, clashes, restored } = e.counts;
  const parts: string[] = [];
  if (fromSheet) parts.push(`took ${n(fromSheet, 'change')} from the sheet`);
  if (requests) parts.push(`wrote ${n(e.cells.length, 'cell')}, added ${added}, removed ${n(removed, 'row')} on the sheet`);
  let note = parts.length ? `${parts.join('; ')}.` : 'Up to date.';
  note = note[0].toUpperCase() + note.slice(1);
  note += ` ${new Set(Object.keys(e.base.players).map(ownerOf)).size || matched + added} players on the tab.`;
  if (voided.length) note += ` A deleted row voided the signed contract of ${list(voided)}.`;
  if (clashes) note += ` ${n(clashes, 'cell')} changed on both sides at once: the later edit was kept.`;
  if (refused) note += ` ${n(refused, 'value')} the Hub cannot take ${refused === 1 ? 'was' : 'were'} put back (a tax ID's shape, a word in Seat or Paid, a blank Payment, a cleared Paid, Paid, a yes or Declined on a row it had just met, a fee on a signed contract, Paid on a contract not signed yet, a season player's row, a fee or Paid on a contract for several concerts).`;
  if (restored) note += ` ${restored} rows vanished at once (more than ${MAX_SHEET_OFFS}), so the Hub put them back and took nobody off. To take that many players off, do it in the Hub.`;
  if (unknown) note += ` ${n(unknown, 'row')} the Hub does not know left alone.`;
  return note;
}

/** The status line for a flat tab (Musicians, Schedule), in counts only. */
export function tableNote(e: TableEdits, requests: number, spec: Pick<TableSpec, 'noun' | 'goneWhy'>): string {
  const { added, removed, unknown, fromSheet, refused, clashes, restored, held = 0 } = e.counts;
  const parts: string[] = [];
  if (fromSheet) parts.push(`took ${n(fromSheet, 'change')} from the sheet`);
  if (requests) parts.push(`wrote ${n(e.cells.length, 'cell')}, added ${added}, removed ${n(removed, 'row')} on the sheet`);
  let note = parts.length ? `${parts.join('; ')}.` : 'Up to date.';
  note = note[0].toUpperCase() + note.slice(1);
  note += ` ${n(Object.keys(e.base.rows).length, ...spec.noun)} on the tab.`;
  if (clashes) note += ` ${n(clashes, 'cell')} changed on both sides at once: the later edit was kept.`;
  if (refused) note += ` ${n(refused, 'value')} the Hub cannot take ${refused === 1 ? 'was' : 'were'} put back.`;
  if (restored) note += restored > MAX_SHEET_GONE ? ` ${restored} rows vanished at once (more than ${MAX_SHEET_GONE}), so the Hub put them back and changed nothing. To change that many at once, do it in the Hub.` : ` ${spec.goneWhy}`;
  if (held) note += ` ${held} Status cells changed at once (more than ${MAX_SHEET_GONE}), so the Hub put them back and changed nobody. To change that many players at once, do it in the Hub.`;
  if (unknown) note += ` ${n(unknown, 'row')} the Hub could not use left alone.`;
  return note;
}

/** How long the workbook's script may stay silent (it rings every five minutes) before the status line says so. */
export const QUIET_MS = 30 * 60_000;
const WHEN = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: ORG.timezone });

/** Added to a pass's status line when the workbook's own script has stopped
 *  ringing (or never has): the Hub then hears of sheet edits only on its own
 *  next change, so "Up to date" alone would be wrong. `heardAt`: the last
 *  ring of any kind (ms, 0 = never). */
export function quietNote(heardAt: number, now: number): string {
  if (heardAt && now - heardAt < QUIET_MS) return '';
  return ` The sheet's own script has ${heardAt ? `not checked in since ${WHEN.format(heardAt)}` : 'never checked in'}, so edits made in the sheet wait for the next change in the Hub. Ask whoever set up the Hub to check the script.`;
}
