/**
 * A player changes their own email, phone, mailing address and how they are
 * paid (#my-profile, personnel orgs). memberHome (personnelIndex.ts) checks
 * the caller is a member, then asks this with the entry's own personnelId.
 *
 * Those five fields and no others: anything else sent is left out. What the
 * office may not type is refused here too, and the payment box keeps to
 * firestore.rules' own test, because a value the rules refuse would stop every
 * later save of that record by the office. A new email settles one waiting
 * from the sheet, as an email the office types does (#sheet-email). It is where
 * the office writes to, never the address the player signs in with.
 */
import type { Firestore } from 'firebase-admin/firestore';
import { staffContactPatch } from '../../src/director/personnel/emailFromSheet.ts';
import { formatPhone } from '../../src/director/personnel/phoneFormat.ts';
import { looksLikeAccount, refusedCell } from '../../src/director/personnel/importPlan.ts';
import { payMethodChoices } from '../../src/director/personnel/contractMoney.ts';
import { hasTaxId } from '../../src/director/office/officeCore.ts';
import { PAY_METHODS } from '../../src/director/types.ts';

type Doc = Record<string, unknown>;

/** Each field's longest value. The payment box's is firestore.rules' own. */
const LONGEST = { email: 254, phone: 60, address: 300, payMethod: 10, payHandle: 120 } as const;
type Field = keyof typeof LONGEST;
const FIELDS = Object.keys(LONGEST) as Field[];

const MARK = String.raw`[^\s@,;:<>()[\]\\"]+`;
/** One address and nothing beside it: a comma or a bracket could send mail to somebody else. */
const EMAIL = new RegExp(`^${MARK}@${MARK}\\.${MARK}$`);
/** firestore.rules' two tests of payHandle, and a bank number with words around it. */
const isAccount = (v: string) => (/^\d[\d -]{6,}\d$/.test(v) && !/^[ -]*(1[ -]*)?(\d[ -]*){10}$/.test(v))
  || (v.match(/(?<!\S)\d+(?: \d+)*(?!\S)/g) ?? []).some(looksLikeAccount);

/** Why this value is refused, in words for the player; '' when it is fine. */
function refusal(k: Field, v: string, stored: unknown, offered?: readonly string[]): string {
  if (v.length > LONGEST[k]) return 'That is too long. Make it shorter and save again.';
  if (k === 'email') return !v ? 'The office needs an email address for you.' : EMAIL.test(v) ? '' : 'That does not look like an email address. Check it and save again.';
  if (k === 'payMethod') return !v || (payMethodChoices(PAY_METHODS, offered, String(stored ?? '')) as string[]).includes(v) ? '' : 'Choose how you are paid from the list.';
  // An address such as 123456789@qq.com is not a tax number.
  if (!v || (k === 'payHandle' && EMAIL.test(v))) return '';
  if (refusedCell(v) || hasTaxId(v)) return 'That looks like a Social Security or tax number. The Hub never keeps those.';
  if (k === 'payHandle' && isAccount(v)) return 'That looks like a bank account number. The Hub never keeps those.';
  if (k === 'phone' && v.replace(/\D/g, '').length < 7) return 'That does not look like a phone number. Check it and save again.';
  return '';
}

/** What to write: only the fields that change, as the office's own saves write them. Or why not. */
export function detailsPatch(stored: Doc | undefined, sent: unknown, offered?: readonly string[]): { patch: Record<string, string> } | { message: string } {
  const patch: Record<string, string> = {};
  for (const k of FIELDS) {
    const raw = sent && typeof sent === 'object' ? (sent as Doc)[k] : undefined;
    if (raw === undefined) continue;
    if (typeof raw !== 'string') return { message: 'That did not reach the Hub correctly.' };
    const line = raw.replace(/\s+/g, ' ').trim();
    const v = k === 'phone' ? formatPhone(line) : line;
    if (v === (stored?.[k] ?? '')) continue;
    const message = refusal(k, v, stored?.[k], offered);
    if (message) return { message };
    patch[k] = v;
  }
  return { patch };
}

/** `del`: the caller's delete marker, FieldValue.delete() (the proof runs on a second copy of the Admin SDK). */
export async function saveDetails(db: Firestore, personnelId: string, sent: unknown, del: unknown, offered?: readonly string[]): Promise<{ status: 200 } | { status: 400; message: string }> {
  const ref = db.doc(`personnelContacts/${personnelId}`);
  return db.runTransaction(async tx => {
    const stored = (await tx.get(ref)).data();
    const answer = detailsPatch(stored, sent, offered);
    if ('message' in answer) return { status: 400 as const, message: answer.message };
    if (Object.keys(answer.patch).length) tx.set(ref, staffContactPatch(stored, answer.patch as Doc, del), { merge: true });
    return { status: 200 as const };
  });
}
