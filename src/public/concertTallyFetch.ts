import { normalizeEmail } from '../shared/concertCheckin';
import { t } from '../shared/i18n';

/**
 * The ONE call to the concertTally Cloud Function (#concert-checkin), shared by
 * the "Your concerts" count on My Schedule and the per-concert credit line on
 * Required Concerts. Both ask the same question with the same email gate, so
 * they cannot disagree about whether a concert counted.
 */

const EMAIL_KEY = 'nwsa.checkin.email.v1';

export interface TermTally {
  termId: string;
  termName: string;
  required: number;
  optional: number;
  requiredGoal?: number;
  optionalGoal?: number;
}

export interface TallyAnswer {
  terms: TermTally[];
  /** Checked in but never out: no credit. */
  incomplete: { eventId?: string; eventTitle: string; eventDate: string }[];
  /** Event ids this student got credit for. Absent from a function deployed
   *  before this field existed, so read it as possibly undefined. */
  credited?: string[];
}

export function rememberedEmail(): string {
  try { return localStorage.getItem(EMAIL_KEY) ?? ''; } catch { return ''; }
}

/** The function answers in English and sends no failure code. It has exactly
 *  two refusals; map those by their exact text and show anything else as the
 *  function wrote it. */
const SERVER_MESSAGE_KEY: Record<string, string> = {
  'We could not match that name and email. Use the school address you check in with, or ask a director.': 'tally.srv.noMatch',
  'The Hub is busy. Try once more.': 'tally.srv.busy',
};

function tallyEndpoint(): string {
  const projectId = import.meta.env.VITE_FIREBASE_PROJECT_ID;
  return projectId ? `https://us-central1-${projectId}.cloudfunctions.net/concertTally` : '';
}

/** Resolves to the answer, or throws an Error whose message is ready to show. */
export async function fetchTally(studentId: string, email: string): Promise<TallyAnswer> {
  const url = tallyEndpoint();
  if (!url) throw new Error(t('tally.off'));
  let data: { ok: boolean; message?: string } & Partial<TallyAnswer>;
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ studentId, email: normalizeEmail(email) }),
    });
    data = await res.json();
  } catch {
    throw new Error(t('tally.network'));
  }
  if (!data.ok) {
    const key = data.message ? SERVER_MESSAGE_KEY[data.message] : '';
    throw new Error(key ? t(key) : data.message || t('tally.failed'));
  }
  try { localStorage.setItem(EMAIL_KEY, normalizeEmail(email)); } catch { /* private mode */ }
  return { terms: data.terms ?? [], incomplete: data.incomplete ?? [], credited: data.credited };
}
