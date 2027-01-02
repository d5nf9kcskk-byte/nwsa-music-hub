/**
 * Which part each page of the reader is, and whose marks are kept on it: the small helpers the player's page needs before
 * any music is open. They stand apart from markings.ts, so that page shows without waiting for it (#reader-first-page): it
 * comes after, with markStore.ts. markings.ts hands them on. Imports nothing and runs nothing.
 */
/** One part inside what the reader shows: its Storage path, the sha256 of the
 *  copy that is open, the reader page it starts on (from 1) and its pages. */
export interface PartSpan { path: string; sha256: string; start: number; count: number; part?: string; /** The part's page it begins on, where it is a run of the player's own order (#reader-rearrange). Absent: 1. */ first?: number }
export interface PageRef { path: string; sha256: string; page: number }

/** What the reader is told so it can keep marks: whose they are (a player's
 *  personnelId, or staffOwnerId) and which part each of its pages is.
 *  A seat (#reader-layers, layers.ts) is the shared layer this person writes
 *  on ONE part: which layer, the id and name they publish under, and
 *  `grant`, which asks the Hub to let a Send through (a Section writer;
 *  false is a refusal, a throw is no answer). `layerFor` gives the seat by
 *  the part's path, so a book holds one on some of its parts and none on
 *  others; it is asked on every draw, so give it a table made as the part
 *  opens, not a search. `layer`: the same seat on every part here (a single
 *  part opened from Repertoire). */
export interface LayerSeat { kind: 'o' | 's'; by: string; name: string; grant?: (path: string) => Promise<boolean> }
export interface ReaderMarks { ownerId: string; parts: PartSpan[]; layer?: LayerSeat; layerFor?: (path: string) => LayerSeat | undefined }

/** A single part: every reader page is that part's page. */
export const wholePart = (path: string, sha256: string, part?: string): PartSpan[] => [{ path, sha256, start: 1, count: Infinity, ...(part ? { part } : {}) }];

/** A part's name in words, written with its marks (`part`): the piece, then the part. A Storage path names a file; this names the music. */
export const partWords = (pieceTitle: string, label: string): string => `${pieceTitle}: ${label}`;

/** A concert book's parts, in order, with their page counts. A TACET page has no path: it takes no marks. */
export function bookSpans(entries: readonly { path?: string; sha256?: string; pages: number; part?: string }[]): PartSpan[] {
  const out: PartSpan[] = [];
  let start = 1;
  for (const e of entries) {
    if (e.path) out.push({ path: e.path, sha256: e.sha256 ?? '', start, count: e.pages, ...(e.part ? { part: e.part } : {}) });
    start += e.pages;
  }
  return out;
}

/** One piece of a book (#book-pieces): its title and the reader page it begins on. Never stored: the reader lists it from the book's own entries. */
/** `no`: its number in the concert's program (#concert-front), when the book does not hold every piece; 0 for none. */
export interface BookPiece { title: string; at: number; composer?: string; no?: number }

/** Which piece reader page `n` is in: its index in `pieces`, or -1 before the first one. */
export const pieceAt = (pieces: readonly BookPiece[], n: number): number => pieces.reduce((c, p, i) => (p.at <= n ? i : c), -1);

/**
 * A book's pieces, in the order the book runs, each at its first reader page. Entries are the same ones `bookSpans`
 * takes, each with the title of its piece (`piece`); a TACET entry has one too, so a piece the player sits out is there,
 * at its TACET page. Parts of one piece that run together (a flute and its piccolo) are one piece. An entry with no
 * title takes its pages and starts nothing. ponytail: two pieces with one title side by side read as one piece.
 */
export function pieceStarts(entries: readonly { pages: number; piece?: string; composer?: string }[]): BookPiece[] {
  const out: BookPiece[] = [];
  let start = 1;
  for (const e of entries) {
    if (e.piece && out[out.length - 1]?.title !== e.piece) out.push({ title: e.piece, at: start, ...(e.composer ? { composer: e.composer } : {}) });
    start += e.pages;
  }
  return out;
}

/** The part and its own page number behind reader page `n`, or null (a TACET page). */
export function pageRef(spans: readonly PartSpan[], n: number): PageRef | null {
  const s = spans.find(p => n >= p.start && n < p.start + p.count);
  return s ? { path: s.path, sha256: s.sha256, page: n - s.start + (s.first ?? 1) } : null;
}

/** The part's key: 40 hex of the sha256 of its Storage path (as partLockKey, functions/src/partReplace.ts). */
export async function markKey(path: string): Promise<string> {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(path)));
  return Array.from(d, b => b.toString(16).padStart(2, '0')).join('').slice(0, 40);
}
export const staffOwnerId = (uid: string) => `staff:${uid}`;
