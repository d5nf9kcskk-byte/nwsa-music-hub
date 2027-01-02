/**
 * Rename a posted part (#part-rename, personnel orgs; Grant, 2027-01-02:
 * "trumpet 2 for Tico is actually 2 & 3, but you haven't given a way to
 * change that"). Ops of the `replacePart` function (personnelIndex.ts,
 * `X-Part-Rename`), for the same people who may add a part.
 *
 * Only the name changes. The file never moves: marks, shared layers and the
 * copies on players' devices are all kept by its path. What the Hub stores by
 * NAME moves in the same transaction: who plays the part on each concert
 * (`partHolders`) and the recordings shared with it. The name also says whose
 * part it is (partChairs): "Trumpet 2 & 3" reaches both chairs by itself.
 */
import type { Firestore } from 'firebase-admin/firestore';
import { partChairs } from '../../src/shared/memberView.ts';
import { shareOf } from '../../src/shared/libraryAudio.ts';
import { partLabel, LABEL_RULE } from './partAdd.ts';
import { partPiece } from './partReplace.ts';
import { recordingsOf } from './memberLibrary.ts';

type Holder = { pieceId: string; label: string };
export type RenameAnswer = { status: 200; label: string } | { status: 400 | 404 | 409; message: string };

/**
 * One concert's choices of who plays what, after the rename. `labels`: every
 * name on the piece as it now stands. A choice that still names a chair of the
 * piece stays ("Trumpet 2" under "Trumpet 2 & 3"); the whole part's goes to the
 * new name; a chair's goes to the same place in a new name with as many
 * chairs. Anything else is left, and the Parts view lists it as no longer on
 * the piece. Never onto a choice already made for that name.
 */
export function movedHolders<H extends Holder>(holders: H[], pieceId: string, was: string, now: string, labels: string[]): H[] {
  const stands = new Set(labels.flatMap(l => [l, ...partChairs(l)]));
  const taken = new Set(holders.filter(h => h?.pieceId === pieceId).map(h => h.label));
  const from = partChairs(was), to = partChairs(now);
  return holders.map(h => {
    if (h?.pieceId !== pieceId || stands.has(h.label)) return h;
    const label = h.label === was ? now : from.length === to.length ? to[from.indexOf(h.label)] : undefined;
    return label && !taken.has(label) ? { ...h, label } : h;
  });
}

/** `input`: { path, was, label }. `was` is the name the person saw: renamed by somebody else since, nothing is written. */
export async function renamePart(db: Firestore, input: unknown, by: string): Promise<RenameAnswer> {
  const o = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  const pieceId = partPiece(o.path), label = partLabel(o.label);
  if (!pieceId) return { status: 400, message: 'Which part?' };
  if (!label) return { status: 400, message: LABEL_RULE };
  const ref = db.doc(`repertoire/${pieceId}`);
  return db.runTransaction(async tx => {
    const parts = ((await tx.get(ref)).get('memberParts') ?? []) as { label: string; path: string }[];
    const part = parts.find(p => p.path === o.path);
    if (!part) return { status: 404, message: 'That part is not posted on this piece any more.' } as const;
    const was = part.label;
    if (was !== o.was) return { status: 409, message: `This part is now called ${was}. Look again, then rename it.` } as const;
    if (was === label) return { status: 200, label } as const;
    if (parts.some(p => p !== part && p.label?.toLowerCase() === label.toLowerCase())) return { status: 409, message: `${label} is already posted on this piece. Give this one another name.` } as const;
    const next = parts.map(p => (p === part ? { ...p, label } : p));
    // ponytail: reads every concert's setup, one small doc each; a list of piece ids on the doc if there are ever thousands.
    const concerts = (await tx.get(db.collection('concertPersonnel'))).docs;
    const shares = (await tx.get(db.collection('recordingShares').where('piece', '==', `part/${pieceId}`))).docs;
    const rows = await Promise.all(shares.map(s => tx.get(recordingsOf(db, s.get('owner') as string).doc(s.id))));

    tx.update(ref, { memberParts: next, updatedAt: Date.now(), updatedBy: by });
    for (const c of concerts) {
      const held = c.get('partHolders') as Holder[] | undefined;
      if (!Array.isArray(held)) continue;
      const moved = movedHolders(held, pieceId, was, label, next.map(p => p.label));
      if (moved.some((h, i) => h !== held[i])) tx.update(c.ref, { partHolders: moved });
    }
    rows.forEach((row, i) => {
      const share = row.exists ? shareOf(row.get('share')) : null;
      if (!share || !('parts' in share) || !share.parts.includes(was)) return;
      const to = { parts: [...new Set(share.parts.map(p => (p === was ? label : p)))] };
      tx.update(row.ref, { share: to });
      tx.update(shares[i].ref, { share: to });
    });
    return { status: 200, label } as const;
  });
}
