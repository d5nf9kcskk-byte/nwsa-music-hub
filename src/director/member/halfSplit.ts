/**
 * Where a half-page turn is cut (#reader-half-split, AISO): the line between the top of the next page and the rest of this
 * one. The middle, until the player drags it, for one page or for the whole part, or to the bottom: then that page turns whole.
 *
 * Kept with the part's settings as a list. `p` is the part file's own page, 0 for every page with no line of its own. `y`
 * is a share of the PAPER's height, as marks are, so the line stays between the same two staves when the page is cropped. `q`: how far the
 * page was turned then (#reader-rearrange). Turned another way, that height is in other music: the usual line is used, until it is turned back.
 */
export interface Split { p: number; y: number; q?: number }
/** The line never goes nearer the top or the bottom of what shows than this. */
export const SPLIT_EDGE = 0.1;
/** Dropped lower than this share of what shows: no half turn on that page. */
export const SPLIT_OFF = 0.95;
const MAX_SPLITS = 300;
/** What shows of a page: a crop or a trim, in the page's points. None: all of it. */
type Cut = { y: number; height: number } | null;

export function readSplits(v: unknown): Split[] {
  const out = new Map<number, Split>();
  for (const s of Array.isArray(v) ? v.slice(0, MAX_SPLITS) : []) {
    const { p, y, q } = (s ?? {}) as Partial<Split>;
    if (Number.isInteger(p) && p! >= 0 && p! <= 999 && typeof y === 'number' && y > 0 && y <= 1) out.set(p!, { p: p!, y, ...(p && (q === 90 || q === 180 || q === 270) ? { q } : {}) });
  }
  return [...out.values()];
}
/** The list with page `p` cut at `y`. Page 0 is every page, so the pages' own lines go, but for the ones turned off. */
export const withSplit = (list: readonly Split[], p: number, y: number, q = 0): Split[] =>
  [...list.filter(s => (p ? s.p !== p : s.p !== 0 && s.y === 1)), { p, y: Math.round(y * 1e4) / 1e4, ...(p && q ? { q } : {}) }].slice(-MAX_SPLITS);
/** The list with page `p` turned on again, at the part's own line. */
export const withoutSplit = (list: readonly Split[], p: number): Split[] => list.filter(s => s.p !== p);

/** What is kept for page `p`, turned `q`: its own line, or the part's. Undefined: the middle of what shows. 1: no half turn, whichever way up it is. */
export const keptSplit = (list: readonly Split[], p: number, q = 0): number | undefined => (list.find(s => s.p === p && (s.y === 1 || (s.q ?? 0) === q)) ?? list.find(s => s.p === 0))?.y;
/** Where page `p` is cut, as a share of what shows of it, or null: this page has no half turn. */
export function splitOn(list: readonly Split[], p: number, cut: Cut, tall: number, q = 0): number | null {
  const y = keptSplit(list, p, q);
  if (y === undefined) return 0.5;
  if (y === 1) return null;
  return Math.min(1 - SPLIT_EDGE, Math.max(SPLIT_EDGE, cut ? (y * tall - cut.y) / cut.height : y));
}
/** The other way: a share of what shows, as a share of the paper. Past SPLIT_OFF it is 1, off. */
export const splitAt = (shown: number, cut: Cut, tall: number): number => {
  if (shown > SPLIT_OFF) return 1;
  const f = Math.min(1 - SPLIT_EDGE, Math.max(SPLIT_EDGE, shown));
  return Math.min(0.999, cut ? (cut.y + f * cut.height) / tall : f);
};
