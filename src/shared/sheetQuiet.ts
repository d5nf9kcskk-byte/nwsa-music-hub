/**
 * When the personnel workbook's own script has gone quiet, and what the Hub
 * says about it (#aiso-personnel step 4). Zero imports, so the sheet pass
 * (functions/src/sheetNotes.ts, which also reads the school's org file) and
 * the Personnel screen share ONE set of words. Pinned by
 * functions/src/sheetPlan.selfcheck.ts and concertRoster.selfcheck.ts.
 */

/** How long the script may stay silent (it rings every five minutes) before the status line says so. */
export const QUIET_MS = 30 * 60_000;

/** How the sentence starts: a status line that already holds it needs no second copy. */
export const QUIET_LEAD = "The sheet's own script has";

/** The sentence added when the Hub last heard from the sheet `heardAt` (ms,
 *  0 = never) and that is QUIET_MS or more ago; '' otherwise. `when` writes a
 *  time in the org's own zone. Starts with a space, to follow a status line. */
export function quietWords(heardAt: number, now: number, when: (ms: number) => string): string {
  if (heardAt && now - heardAt < QUIET_MS) return '';
  return ` ${QUIET_LEAD} ${heardAt ? `not checked in since ${when(heardAt)}` : 'never checked in'}, so edits made in the sheet wait for the next change in the Hub. Ask whoever set up the Hub to check the script.`;
}
