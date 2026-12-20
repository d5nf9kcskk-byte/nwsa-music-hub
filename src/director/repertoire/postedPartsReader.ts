/**
 * Personnel builds only (#same-reader): the Setlist and Score buttons for a
 * part opened from Repertoire's posted parts, so this door hands the reader
 * what the player page and the office's Music Library do. Called from
 * RepertoireManager only behind `__ORG_PERSONNEL__`, so the school's bundle
 * never holds it.
 *
 * Setlist: the program of the next coming concert this piece is on (else the
 * last one), in program order. A tap opens the same part name on that piece
 * ("Flute 1"), else its score. Score: the piece's posted score beside any
 * other part of it.
 */
import { useMemo } from 'react';
import { useRepertoire } from '../hooks/useRepertoire';
import { useEvents } from '../hooks/useEvents';
import { concertPieces } from '../personnel/concertRoster';
import { todayStr } from '../utils';
import type { RepertoirePiece } from '../types';
import { getBlob, ref as storageRef } from 'firebase/storage';
import { storage } from '../firebaseAuth';
import type { ScoreDoor } from '../member/StudyView';
import type { SetlistRow } from '../member/PartReader';

type Part = NonNullable<RepertoirePiece['memberParts']>[number];
export type OpenPart = (path: string, label: string, pieceTitle: string) => void;

/** The posted part on `p` a reader of `label` would open next: the same name, else the score. */
export function partLike(p: RepertoirePiece, label: string): Part | undefined {
  const ps = p.memberParts ?? [];
  const want = label.trim().toLowerCase();
  return ps.find(m => m.label.trim().toLowerCase() === want) ?? ps.find(m => m.role === 'score');
}

async function load(path: string): Promise<Uint8Array> {
  if (!storage) throw new Error('no storage');
  return new Uint8Array(await (await getBlob(storageRef(storage, path))).arrayBuffer());
}

export function useSetAndScore() {
  const { pieces } = useRepertoire();
  const { events } = useEvents();
  return useMemo(() => {
    const pieceOf = (path: string) => pieces.find(p => p.memberParts?.some(m => m.path === path));
    const scoreFor = (path: string): ScoreDoor | undefined => {
      const sc = pieceOf(path)?.memberParts?.find(m => m.role === 'score');
      return sc && sc.path !== path ? { path: sc.path, label: sc.label, load: () => load(sc.path) } : undefined;
    };
    const setlistFor = (path: string, label: string, open: OpenPart): SetlistRow[] | undefined => {
      const piece = pieceOf(path);
      if (!piece) return undefined;
      const today = todayStr();
      const on = events.filter(e => e.type === 'Concert' && e.status !== 'Cancelled' && concertPieces([piece], e).length)
        .sort((a, b) => a.date.localeCompare(b.date));
      const c = on.find(e => e.date >= today) ?? on[on.length - 1];
      const list = c ? concertPieces(pieces, c) : [];
      if (list.length < 2) return undefined;
      return list.map(p => {
        const part = p.id === piece.id ? undefined : partLike(p, label);
        return {
          title: p.title, by: p.composer, here: p.id === piece.id,
          mark: p.tacet ? 'Tacet' : !p.memberParts?.length ? 'Parts not posted yet' : undefined,
          open: part ? () => open(part.path, part.label, p.title) : undefined,
        };
      });
    };
    return { scoreFor, setlistFor };
  }, [pieces, events]);
}
