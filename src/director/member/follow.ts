/**
 * Page turns that follow a recording (#reader-follow, AISO, after Newzik's synchronization): what is kept, and every change
 * to it. A line is a moment of one recording and the page that comes there.
 *
 * Kept with the part's settings as a list (`prefs.fol`), one entry a recording. `r` is the recording's key in the reader's
 * list (soundRows.ts). `s` is in the recording's own seconds, so it is right at every speed; `p` is the part file's own
 * page, as marks are. Nobody else sees it. Runs nothing at import. Pinned by follow.selfcheck.ts.
 */
export interface Line { s: number; p: number }
export interface Followed { r: string; l: Line[] }
export const MAX_LINES = 300;
/** Recordings a part keeps turns for. The one saved longest ago goes first. */
export const MAX_FOLLOWED = 30;
/** Turns nearer than this are one: a page too far and back again, or two at once. */
const NEAR = 1;
/** A player put at a line may say a hair before it. */
const HAIR = 0.05;
/** Lines never stand closer than this. */
export const APART = 0.1;
const MAX_S = 86_400;

const num = (v: unknown, lo: number, hi: number): v is number => typeof v === 'number' && v >= lo && v <= hi;
/** In order, one at a moment (the later one given), and none that brings the page that is there already. */
const tidy = (lines: readonly Line[]): Line[] =>
  [...new Map(lines.map(({ s, p }) => [Math.round(s * 100), { s: Math.round(s * 100) / 100, p }])).values()]
    .sort((a, b) => a.s - b.s).filter((l, i, all) => l.p !== all[i - 1]?.p).slice(0, MAX_LINES);

/** Read through this, always: what it does not know is left out. */
export function readFollowed(v: unknown): Followed[] {
  const out = new Map<string, Followed>();
  for (const f of Array.isArray(v) ? v as (Record<string, unknown> | null)[] : []) {
    if (!f || typeof f.r !== 'string' || !f.r || f.r.length > 300 || !Array.isArray(f.l)) continue;
    const l = tidy((f.l as (Partial<Line> | null)[]).filter((x): x is Line => !!x && num(x.s, 0, MAX_S) && Number.isInteger(x.p) && num(x.p, 1, 999)));
    if (l.length) out.set(f.r, { r: f.r, l });
  }
  return [...out.values()].slice(-MAX_FOLLOWED);
}
const NONE: readonly Line[] = [];
export const linesOf = (list: readonly Followed[], r: string): readonly Line[] => list.find(f => f.r === r)?.l ?? NONE;
/** The list with the lines of one recording replaced; none of them, and it is off the list. */
export const withLines = (list: readonly Followed[], r: string, lines: readonly Line[]): Followed[] => {
  const l = tidy(lines);
  return [...list.filter(f => f.r !== r), ...(l.length ? [{ r, l }] : [])].slice(-MAX_FOLLOWED);
};

/** The line in force at `s`, by its place in the list; -1 before the first. */
export const lineAt = (lines: readonly Line[], s: number): number => lines.findLastIndex(l => l.s <= s + HAIR);
/**
 * The page to go to as the sound moves from `was` to `at`, or null. Only where a line lies between them, either way: so a turn by
 * hand stands until the next line. `was` -Infinity: it has only begun.
 */
export function pageFor(lines: readonly Line[], was: number, at: number): number | null {
  const i = lineAt(lines, at);
  return i < 0 || i === lineAt(lines, was) ? null : lines[i].p;
}

/** A stretch being remembered: from where, how far it has come, and the lines made in it. Lines outside it stay. */
export interface Run { base: readonly Line[]; from: number; to: number; made: readonly Line[] }
const before = (run: Run): number | undefined => run.made.at(-1)?.p ?? run.base[lineAt(run.base, run.from)]?.p;
/** The page they start on is a line too, unless the lines there say it already: from the top, the first page comes back. */
export function startRun(base: readonly Line[], s: number, p: number): Run {
  const from = Math.max(s, base[lineAt(base, s)]?.s ?? 0); // a line in force by a hair is not in the stretch
  return turned({ base, from, to: from, made: [] }, from, p);
}
/** They turned to `p` at `s`. */
export function turned(run: Run, s: number, p: number): Run {
  const last = run.made.at(-1), again = !!last && s - last.s < NEAR;
  const left: Run = { ...run, to: Math.max(run.to, s), made: again ? run.made.slice(0, -1) : run.made };
  return before(left) === p ? left : { ...left, made: [...left.made, { s: again ? last.s : s, p }] };
}
/** All the lines, with the stretch as it is once the sound has come to `s`. */
export function runLines(run: Run, s = run.to): Line[] {
  const to = Math.max(run.to, s);
  return tidy([...run.base.filter(l => l.s <= run.from || l.s > to), ...run.made]);
}

/** A line moved, never past its neighbours or the end (0: not known). */
export function moveLine(lines: readonly Line[], i: number, s: number, end = 0): Line[] {
  const lo = i ? lines[i - 1].s + APART : 0, hi = i < lines.length - 1 ? lines[i + 1].s - APART : end || MAX_S;
  return tidy(lines.map((l, k) => (k === i ? { ...l, s: Math.max(lo, Math.min(hi, s)) } : l)));
}
export const dropLine = (lines: readonly Line[], i: number): Line[] => tidy(lines.filter((_, k) => k !== i));
