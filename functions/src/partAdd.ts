/**
 * A librarian adds a part to a piece (#reader-addon, docs/reader-addon.md §3).
 * Storage `members/parts/**` takes no client writes, so an Owner, Admin or
 * Librarian sends the PDF to the `replacePart` function with `X-Part-Add`
 * (personnelIndex.ts), which checks it here, writes it with the Admin SDK at
 * `members/parts/<pieceId>/<label>.pdf`, and appends the part, with its
 * rights class, to the piece's `memberParts`. It never writes over a file
 * that is there already, and never touches another part.
 */
import type { Firestore } from 'firebase-admin/firestore';
import { replaceRefusal, sha256Hex, partLockKey } from './partReplace.ts';
import { entryLock, type EntryLock } from './entryLock.ts';
import { cleanRights, rightsRefusal } from '../../src/shared/partRights.ts';

interface Bucket {
  file(path: string): {
    metadata?: { generation?: string | number };
    exists(): Promise<[boolean]>;
    delete(opts: { ifGenerationMatch: string | number }): Promise<unknown>;
    save(data: Buffer, opts: { contentType: string; resumable: boolean; preconditionOpts: { ifGenerationMatch: number } }): Promise<unknown>;
  };
}
export type AddAnswer = { status: 200; path: string; sha256: string } | { status: 400 | 404 | 409 | 413; message: string };

export const LABEL_RULE = 'Give the part a name of up to 80 characters, with no slash.';
/** A name a posted part may have, trimmed, or '' (LABEL_RULE says why). Add a part and Rename ask alike. */
export function partLabel(v: unknown): string {
  const label = typeof v === 'string' ? v.trim() : '';
  return label.length > 80 || label.startsWith('.') || /[/\\]|\p{Cc}|\p{Cs}/u.test(label) ? '' : label;
}

/** A file added under a score's name is the score (#score-book): everything that looks for one asks the role, never the
 *  name. Filed as a part it reached no score book, no conductor and no Score button (Grant, 2027-01-02). */
export const partRole = (label: string): 'score' | 'part' => (/^(?:(?:full|conductor(?:['’]?s)?)\s+)?score$/i.test(label) ? 'score' : 'part');

/** The checks before any read or write: which piece, what label, what rights, and is it a PDF it may be. */
export function addRefusal(input: unknown, bytes: Buffer | undefined, today: string): AddAnswer | { pieceId: string; label: string; path: string; rights: ReturnType<typeof cleanRights> } {
  const o = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  const pieceId = typeof o.pieceId === 'string' ? o.pieceId : '';
  if (!pieceId || pieceId.length > 200 || pieceId === '.' || pieceId === '..' || /[/\\]|^__.*__$|\p{Cs}|\p{Cc}/u.test(pieceId)) return { status: 400, message: 'Which piece?' };
  const label = partLabel(o.label);
  if (!label) return { status: 400, message: LABEL_RULE };
  const why = rightsRefusal(o.rights, today);
  if (why) return { status: 400, message: why };
  const path = `members/parts/${pieceId}/${label}.pdf`;
  // The same file checks a replacement gets: a PDF, not empty, not over 9 MB.
  const file = replaceRefusal(path, bytes);
  if ('status' in file) return file.status === 413 ? file : { status: 400, message: file.message };
  return { pieceId, label, path, rights: cleanRights(o.rights as Record<string, unknown>) };
}

export async function addPart(db: Firestore, bucket: Bucket, input: unknown, bytes: Buffer | undefined, by: string, today: string, lock: EntryLock = entryLock(db)): Promise<AddAnswer> {
  const ok = addRefusal(input, bytes, today);
  if ('status' in ok) return ok;
  // One add of a name at a time, whatever its case ("Oboe" and "oboe" are one part).
  return lock(partLockKey(`members/parts/${ok.pieceId}/${ok.label.toLowerCase()}.pdf`), () => put(db, bucket, ok, bytes!, by));
}

async function put(db: Firestore, bucket: Bucket, ok: Exclude<ReturnType<typeof addRefusal>, AddAnswer>, bytes: Buffer, by: string): Promise<AddAnswer> {
  const ref = db.doc(`repertoire/${ok.pieceId}`);
  const card = await ref.get();
  if (!card.exists) return { status: 404, message: 'That piece is not in the Library any more.' };
  const taken = (parts: unknown) => (Array.isArray(parts) ? parts as { label?: unknown; path?: unknown }[] : [])
    .some(p => p?.path === ok.path || (typeof p?.label === 'string' && p.label.toLowerCase() === ok.label.toLowerCase()));
  if (taken(card.get('memberParts'))) return { status: 409, message: `${ok.label} is already posted on this piece. Use Replace beside it, or give the new one another name.` };
  const file = bucket.file(ok.path);
  if ((await file.exists())[0]) return { status: 409, message: `A file named ${ok.label} is already stored for this piece. Give the part another name.` };
  // The file first: a card that lists the part must have the file behind it.
  // ifGenerationMatch 0: Storage itself refuses to write over a file that is there.
  try {
    await file.save(bytes, { contentType: 'application/pdf', resumable: false, preconditionOpts: { ifGenerationMatch: 0 } });
  } catch (err) {
    if ((err as { code?: unknown } | null)?.code === 412) return { status: 409, message: `A file named ${ok.label} is already stored for this piece. Give the part another name.` };
    throw err;
  }
  const sha256 = sha256Hex(bytes);
  // A file this add stored but the card did not take is removed, so the name is
  // not blocked for good: only that very upload (its generation), never a file
  // someone else wrote there since. With no generation, it is left alone.
  const gen = file.metadata?.generation;
  const undo = async () => { if (gen != null) await file.delete({ ifGenerationMatch: gen }).catch(() => { /* best effort */ }); };
  // A commit can throw after it went through: undo only if the card does not list the part.
  const listed = async () => ref.get()
    .then(c => ((c.get('memberParts') ?? []) as { path?: unknown }[]).some(p => p?.path === ok.path))
    .catch(() => true);
  const answer = await db.runTransaction(async tx => {
    const now = await tx.get(ref);
    if (!now.exists) return { status: 404, message: 'That piece is not in the Library any more.' } as const;
    const parts = (now.get('memberParts') ?? []) as unknown[];
    if (taken(parts)) return { status: 409, message: `${ok.label} was posted on this piece meanwhile.` } as const;
    tx.update(ref, { memberParts: [...parts, { label: ok.label, role: partRole(ok.label), path: ok.path, sha256, rights: ok.rights, changedAt: Date.now() }], updatedAt: Date.now(), updatedBy: by });
    return { status: 200, path: ok.path, sha256 } as const;
  }).catch(async (err: unknown) => { if (!(await listed())) await undo(); throw err; });
  if (answer.status !== 200) await undo();
  return answer;
}
