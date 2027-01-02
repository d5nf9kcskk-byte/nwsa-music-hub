/**
 * Unsent writing, kept on this device as it is typed (#drafts, Grant,
 * 2026-12-19: an AISO announcement he had been writing for seven minutes
 * vanished from the Chrome app, and the only copy left anywhere was Chrome's
 * own session file). The announcement form and Write to players save every
 * change here, list what is waiting as Drafts, and remove a draft only once
 * its post or message is sent.
 *
 * One localStorage key per draft (`hub.draft.<kind>.<email>.<id>`), so two
 * windows writing two drafts never write over each other, and keyed by the
 * signed-in address, so another staff member on the same browser does not see
 * yours. Not Firestore: an announcement there is a published announcement.
 * Kept through sign-out on purpose: the text is the person's own, and the key
 * already keeps it to them. (The office's thread drafts, `hub.officeDraft.*`,
 * are keyed by player and still cleared at sign-out.)
 *
 * Zero imports, so `drafts.selfcheck.ts` runs it under plain Node.
 */
export type DraftKind = 'announcement' | 'broadcast';

export interface Draft<T> {
  id: string;
  savedAt: number;
  data: T;
}

const prefix = (kind: DraftKind, email: string) => `hub.draft.${kind}.${email.trim().toLowerCase()}.`;

function store(): Storage | null {
  try { return typeof localStorage === 'undefined' ? null : localStorage; } catch { return null; }
}

/** Every draft of this kind for this person, newest first. A value that will
 *  not parse is skipped, never thrown: a screen that cannot open is worse
 *  than one missing draft. */
export function listDrafts<T>(kind: DraftKind, email: string | undefined): Draft<T>[] {
  const s = store();
  if (!s || !email) return [];
  const p = prefix(kind, email);
  const out: Draft<T>[] = [];
  try {
    for (let i = 0; i < s.length; i++) {
      const k = s.key(i);
      if (!k?.startsWith(p)) continue;
      try {
        const d = JSON.parse(s.getItem(k) ?? '') as Draft<T>;
        if (d && typeof d === 'object' && d.data && typeof d.savedAt === 'number') out.push({ ...d, id: k.slice(p.length) });
      } catch { /* a corrupt draft is skipped */ }
    }
  } catch { return []; }
  return out.sort((a, b) => b.savedAt - a.savedAt);
}

export function getDraft<T>(kind: DraftKind, email: string | undefined, id: string): Draft<T> | null {
  return listDrafts<T>(kind, email).find(d => d.id === id) ?? null;
}

export function putDraft<T>(kind: DraftKind, email: string | undefined, id: string, data: T, now = Date.now()): void {
  const s = store();
  if (!s || !email) return;
  try { s.setItem(prefix(kind, email) + id, JSON.stringify({ id, savedAt: now, data })); }
  catch { /* quota or private mode: the form still works, it just will not survive */ }
}

export function dropDraft(kind: DraftKind, email: string | undefined, id: string): void {
  const s = store();
  if (!s || !email) return;
  try { s.removeItem(prefix(kind, email) + id); } catch { /* nothing to clean up */ }
}

/** A new draft's id. Letters and digits only, so it is safe in a key. */
/** The start of a draft's text, for its row in the Drafts list. */
export function draftPreview(text: string, max = 160): string {
  const t = text.trim();
  return t.length > max ? `${t.slice(0, max + 1).replace(/\s+\S*$|\S$/, '')}…` : t; // ends on a whole word
}

export function newDraftId(): string {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}
