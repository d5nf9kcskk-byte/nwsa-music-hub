/**
 * A layer of one's own, copied (#reader-layer-copy): beside itself, or into another piece. As in Newzik.
 *
 * A copy is a new layer with the same marks, page for page. What is copied for another piece waits in memory only, as
 * Select's Copy does: never on the device, never sent, gone with the page. It is a snapshot: marks made on the layer
 * afterwards are not in it. Pictures go by their id, since both layers are in one person's own space.
 */
import { SPILLS, isStroke, markBox, moved, newStrokeId, pageDocId, type Spill, type Stroke } from './markings.ts';

interface Paper { width: number; height: number }
/** `paper`: the page it was written on, for what is pasted into another piece. */
export interface PageCopy { page: number; spill: Spill; sha256?: string; strokes: Record<string, Stroke>; paper?: Paper }
type Docs = ReadonlyMap<string, { sha256?: unknown; strokes?: Record<string, unknown> }>;

/** Every mark on a layer that can be seen: no erased one, and no page with none. In page order. */
export function copyOf(docs: Docs): PageCopy[] {
  const out: PageCopy[] = [];
  for (const [id, d] of docs) {
    const page = parseInt(id, 10), spill = SPILLS.find(s => pageDocId(page, s) === id);
    const strokes = Object.fromEntries(Object.entries(d.strokes ?? {}).filter((e): e is [string, Stroke] => isStroke(e[1]) && e[1].x === undefined));
    if (spill !== undefined && page > 0 && Object.keys(strokes).length) out.push({ page, spill, strokes, ...(typeof d.sha256 === 'string' ? { sha256: d.sha256 } : {}) });
  }
  return out.sort((a, b) => a.page - b.page || a.spill.length - b.spill.length);
}

interface LayerClip { owner: string; name: string; pages: PageCopy[] }
let kept: LayerClip | null = null;
export const keepLayer = (c: LayerClip) => { kept = c; };
/** The layer waiting to be pasted, for the person who copied it and nobody else. */
export const keptLayer = (owner: string): LayerClip | null => (kept?.owner === owner ? kept : null);
/** What of it has a page to go on, in a part of `count` pages. */
export const fitting = (c: LayerClip, count: number) => c.pages.filter(p => p.page <= count);
/** The marks of one page as the copy's own: new ids in the order they had (the screen knows a mark by its id, whichever layer it
 *  is on, so a copy dragged would take the first out of sight), and whole on the paper they go on, where that is smaller than `was`.
 *  Never farther than the paper shrank: a box is a guess, wider than words are drawn. */
export function anew(strokes: Record<string, Stroke>, paper?: Paper, was?: Paper): Record<string, Stroke> {
  const now = Date.now();
  return Object.fromEntries(Object.keys(strokes).sort().map((id, i) => {
    const s = strokes[id], b = markBox(s), dx = paper ? Math.min(0, paper.width - Math.min(b.x1, was?.width ?? Infinity)) : 0, dy = paper ? Math.min(0, paper.height - Math.min(b.y1, was?.height ?? Infinity)) : 0;
    return [newStrokeId(now + i), dx || dy ? { ...s, pts: moved(s, Math.max(dx, Math.min(0, -b.x0)), Math.max(dy, Math.min(0, -b.y0))).pts } : s];
  }));
}
