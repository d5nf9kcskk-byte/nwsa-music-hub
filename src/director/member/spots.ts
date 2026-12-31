/**
 * What a player puts on the music to press (#reader-jumps, after Newzik): jumps (a From spot that goes to a To spot) and
 * smart buttons (the metronome, or its tempo). One list for both, `prefs.btn` on the part's settings doc.
 *
 * A LIST, saved whole: the settings are saved with a merge, and a map would keep what was taken off. Two devices that
 * change it at once keep the last save, as bookmarks do. They are not marks: Undo, Save and Print never see them.
 * A place is the part file's own page and that page's points, as marks are kept, so a crop, a trim, a zoom or a
 * concert book moves nothing. Imports nothing and runs nothing at import.
 */
export interface Place { p: number; x: number; y: number }
/** `to`: where a jump lands. */
export interface Jump extends Place { k: 'jump'; to: Place }
/** `metro` sets the tempo and starts the click; `tempo` only sets it. `n`: its label, which may be empty. */
export interface Smart extends Place { k: 'metro' | 'tempo'; bpm: number; n: string }
export type Spot = Jump | Smart;

export const MAX_SPOTS = 40;
export const MAX_LABEL = 16;
/** The metronome's own limits (practice.ts, held together by the self-check). */
export const SPOT_BPM = [5, 360] as const;
/** How wide a spot is, as a share of the page (Newzik's, measured). */
export const SPOT_W = 0.077;

const num = (v: unknown, lo: number, hi: number): v is number => typeof v === 'number' && v >= lo && v <= hi;
const isPlace = (v: Partial<Place> | null | undefined): v is Place => !!v && Number.isInteger(v.p) && num(v.p, 1, 999) && num(v.x, 0, 20_000) && num(v.y, 0, 20_000);
const place = ({ p, x, y }: Place): Place => ({ p, x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 });
export const label = (s: string) => s.replace(/\s+/g, ' ').trimStart().slice(0, MAX_LABEL);

/** Read through this, always: what it does not know is left out. */
export function readSpots(v: unknown): Spot[] {
  const out: Spot[] = [];
  for (const s of Array.isArray(v) ? v as (Record<string, unknown> | null)[] : []) {
    if (!s || typeof s !== 'object' || !isPlace(s)) continue;
    if (s.k === 'jump') { const to = s.to as Place | null; if (isPlace(to)) out.push({ k: 'jump', ...place(s), to: place(to) }); }
    else if ((s.k === 'metro' || s.k === 'tempo') && Number.isInteger(s.bpm) && num(s.bpm, ...SPOT_BPM)) out.push({ k: s.k, ...place(s), bpm: s.bpm as number, n: typeof s.n === 'string' ? label(s.n).trimEnd() : '' });
  }
  return out.slice(0, MAX_SPOTS);
}

export const isJump = (s: Spot): s is Jump => s.k === 'jump';
/** The list with every spot of one kind replaced by `now`: a placing screen saves its own kind and leaves the other. */
export const swapSpots = (list: readonly Spot[], kind: 'jump' | 'smart', now: readonly Spot[]): Spot[] =>
  readSpots([...list.filter(s => isJump(s) !== (kind === 'jump')), ...now]);
/** What a smart button says: its label, else its tempo, so it is never blank. */
export const spotSays = (s: Smart) => s.n || String(s.bpm);
/** A point of a page kept on the page. */
export const onPage = (p: number, x: number, y: number, size: { width: number; height: number }): Place =>
  place({ p, x: Math.min(size.width, Math.max(0, x)), y: Math.min(size.height, Math.max(0, y)) });

/** One part's page as it lies on screen: `x0` to `y1` are shares of the view, `ox` and `oy` where the cut begins. */
export interface SpotRegion { ref: { path: string; page: number } | null; size: { width: number; height: number }; x0?: number; x1?: number; y0: number; y1: number; ox?: number; oy?: number }
/** Where a place lies in the view, or null while it is cut off or under a half page. */
export function spotAt(g: SpotRegion, x: number, y: number) {
  const x0 = g.x0 ?? 0, w = (g.x1 ?? 1) - x0, fx = (x - (g.ox ?? 0)) / g.size.width, fy = (y - (g.oy ?? 0)) / g.size.height;
  return fx < 0 || fx > 1 || fy < g.y0 || fy > g.y1 ? null : { left: `${(x0 + fx * w) * 100}%`, top: `${fy * 100}%`, width: `${SPOT_W * w * 100}%` };
}
