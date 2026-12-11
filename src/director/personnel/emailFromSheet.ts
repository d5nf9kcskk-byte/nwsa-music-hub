/**
 * An email address that arrives from the personnel sheet waits for staff
 * (#sheet-email, Grant, 2026-12-11). The sheet sync never writes `email`
 * with a value: a new or changed Email cell becomes `emailFromSheet` (with
 * `emailFromSheetAt`) on `personnelContacts`, and nothing sends to it.
 * Invitations, broadcasts and office nudges read `email` only, so a typo in
 * the sheet can never send a sign-in link or a message to a stranger. An
 * Owner or Director confirms it on the player's card ("Use it") or keeps the
 * address the Hub had.
 *
 * The sheet keeps showing what was typed while it waits: the sync's view of
 * the player's email is `sheetEmail()`, the waiting address first, so both
 * sides agree and nothing loops. Confirming changes nothing on the sheet;
 * keeping the old one puts it back there on the next pass.
 *
 * Zero imports: the functions bundle (sheetPush.ts, sheetAreas.ts) and the
 * Personnel screen load it, and the planner self-check runs it under plain
 * Node. `del` is the caller's delete marker (FieldValue.delete() on the
 * server, deleteField() in the app).
 */

export interface EmailFields { email?: string; emailFromSheet?: string; emailFromSheetAt?: number }

const fold = (s?: string) => (s ?? '').trim().toLowerCase();

/** The address the sheet shows for this player: the one waiting, else the Hub's own. */
export const sheetEmail = (c?: EmailFields | null): string => c?.emailFromSheet || c?.email || '';

/** The address from the sheet still waiting for staff to confirm; '' when none. */
export function emailToConfirm(c?: EmailFields | null): string {
  const p = (c?.emailFromSheet ?? '').trim();
  return p && fold(p) !== fold(c?.email) ? p : '';
}

/**
 * The contact write for an Email cell the sheet changed (or a new row's
 * email). Anything new waits. The Hub's own address, typed back, settles
 * what was waiting. A cleared cell withdraws what was waiting, or, with
 * nothing waiting, clears the address as before (removing sends nothing).
 */
export function sheetEmailPatch<D>(c: EmailFields | undefined, value: string, now: number, del: D): Record<string, string | number | D> {
  const v = value.trim();
  const settle = { emailFromSheet: del, emailFromSheetAt: del };
  if (!v) return emailToConfirm(c) ? settle : { email: del, ...settle };
  if (fold(v) === fold(c?.email)) return settle;
  return { emailFromSheet: v, emailFromSheetAt: now };
}

/**
 * A staff write to a contact. Typing an email in the Hub still sets `email`
 * at once, and settles whatever the sheet had waiting (so the sheet then
 * shows the Hub's address). `{ emailFromSheet: '' }` is Keep / Dismiss: the
 * only thing staff may do with a waiting address besides copying it into
 * `email` (firestore.rules refuses any other value).
 */
export function staffContactPatch<P extends Record<string, unknown>, D>(c: EmailFields | undefined, patch: P, del: D): P {
  const changed = typeof patch.email === 'string' && fold(patch.email) !== fold(c?.email);
  if (!changed && !('emailFromSheet' in patch)) return patch;
  return { ...patch, emailFromSheet: del, emailFromSheetAt: del };
}
