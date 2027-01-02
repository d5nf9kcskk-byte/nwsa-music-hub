/**
 * Page turns that follow a recording (#reader-follow, AISO, after Newzik's synchronization): what is kept, and every change
 * to it. A line is a moment of one recording and the page that comes there.
 *
 * Kept with the part's settings as a list (`prefs.fol`), one entry a recording. `r` is the recording's key in the reader's
 * list (soundRows.ts). `s` is in the recording's own seconds, so it is right at every speed; `p` is the part file's own
 * page, as marks are, and `c` which copy of it, where the player's own order shows it more than once (#reader-rearrange; the
 * first has none). `of` is the sha256 of the copy of the part they were made on: on another one a page number may be other
 * music, so there they turn nothing, and are kept until the player says to use them (as the order of the pages). Nobody else
 * sees it. Runs nothing at import. Pinned by follow.selfcheck.ts.
 */
/** A page of the part, and which copy of it. */
export interface At { p: number; c?: number }
export interface Line extends At { s: number }
export interface Followed { r: string; of: string; l: Line[] }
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
const same = (a: At | undefined, b: At | undefined) => a?.p === b?.p && (a?.c ?? 1) === (b?.c ?? 1);
const lineOf = (s: number, { p, c }: At): Line => ({ s, p, ...(c && c > 1 ? { c } : {}) });
/** In order, one at a moment (the later one given), and none that brings the page that is there already. */
const tidy = (lines: readonly Line[]): Line[] =>
  [...new Map(lines.map(l => [Math.round(l.s * 100), lineOf(Math.round(l.s * 100) / 100, l)])).values()]
    .sort((a, b) => a.s - b.s).filter((l, i, all) => !same(l, all[i - 1])).slice(0, MAX_LINES);

/** Not past its measure: one that a newer copy of the part has taken the place of goes first, then the one saved longest ago. */
function capped(list: Followed[]): Followed[] {
  while (list.length > MAX_FOLLOWED) list.splice(Math.max(0, list.findIndex((f, i) => list.some((x, k) => k > i && x.r === f.r))), 1);
  return list;
}
/** Read through this, always: what it does not know is left out. */
export function readFollowed(v: unknown): Followed[] {
  const out = new Map<string, Followed>();
  for (const f of Array.isArray(v) ? v as (Record<string, unknown> | null)[] : []) {
    if (!f || typeof f.r !== 'string' || !f.r || f.r.length > 300 || typeof f.of !== 'string' || !f.of || f.of.length > 64 || !Array.isArray(f.l)) continue;
    const l = tidy((f.l as (Partial<Line> | null)[]).filter((x): x is Line => !!x && num(x.s, 0, MAX_S) && Number.isInteger(x.p) && num(x.p, 1, 999))
      .map(x => lineOf(x.s, { p: x.p, c: Number.isInteger(x.c) && num(x.c, 2, 999) ? x.c : 1 })));
    if (l.length) out.set(`${f.of} ${f.r}`, { r: f.r, of: f.of, l });
  }
  return capped([...out.values()]);
}
const NONE: readonly Line[] = [];
/** What is kept of a recording on the copy `of`. Each copy has its own: a stretch remembered on a new one puts out nothing of the old. */
export const entryOf = (list: readonly Followed[], r: string, of: string): Followed | undefined => list.find(f => f.r === r && f.of === of);
/** ...and on another copy, the one saved last, where this one has none. */
export const otherOf = (list: readonly Followed[], r: string, of: string): Followed | undefined => (entryOf(list, r, of) ? undefined : list.findLast(f => f.r === r));
/** The lines to turn by on the copy `of`: none where they were made on another. */
export const linesOf = (list: readonly Followed[], r: string, of: string): readonly Line[] => entryOf(list, r, of)?.l ?? NONE;
/** The list with the lines of one recording on one copy replaced. None left, and it is off the list with every copy: they were
 *  deleted, and those of an old copy would be offered again for ever. */
export const withLines = (list: readonly Followed[], r: string, of: string, lines: readonly Line[]): Followed[] => {
  const l = tidy(lines);
  return l.length ? capped([...list.filter(f => f.r !== r || f.of !== of), { r, of, l }]) : list.filter(f => f.r !== r);
};
/** One recording on one copy put back as it `was`, and what went with the change. All else stays as it is now: another device may have saved it since. */
export const undone = (list: readonly Followed[], was: readonly Followed[], r: string, of: string): Followed[] => {
  const mine = (f: Followed) => f.r === r && f.of === of;
  return capped([...was.filter(f => !mine(f) && !entryOf(list, f.r, f.of)), ...list.filter(f => !mine(f)), ...was.filter(mine)]);
};

/** The line in force at `s`, by its place in the list; -1 before the first. */
export const lineAt = (lines: readonly Line[], s: number): number => lines.findLastIndex(l => l.s <= s + HAIR);
/**
 * The page to go to as the sound moves from `was` to `at`, or null. Only where a line lies between them, either way: so a turn by
 * hand stands until the next line. `was` -Infinity: it has only begun.
 */
export function pageFor(lines: readonly Line[], was: number, at: number): Line | null {
  const i = lineAt(lines, at);
  return i < 0 || i === lineAt(lines, was) ? null : lines[i];
}

/** A stretch being remembered: from where, when that was asked (`press`), how far it has come, and the lines made in it. Lines outside it stay. */
export interface Run { base: readonly Line[]; from: number; press: number; to: number; made: readonly Line[] }
const before = (run: Run): Line | undefined => run.made.at(-1) ?? run.base[lineAt(run.base, run.from)];
/** Remember is pressed a moment after Play: begun this near the top, with no line before it, the first page is the top's. */
const EARLY = 10;
/** The page they start on is a line too, unless the lines there say it already: from the top, the first page comes back. `top`: where the
 *  music begins in the file (a take has a count before it). */
export function startRun(base: readonly Line[], s: number, at: At, top = 0): Run {
  const line = base[lineAt(base, s)], from = line ? Math.max(s, line.s) : s - top < EARLY ? Math.min(top, s) : s; // a line in force by a hair is not in the stretch
  return turned({ base, from, press: s, to: from, made: [] }, from, at);
}
/** They turned to that page at `s`. */
export function turned(run: Run, s: number, at: At): Run {
  // The page they began on is only put right by a turn BACK: a turn on, a moment after Remember, is a turn.
  const last = run.made.at(-1), again = !!last && (last.s === run.from ? s - run.press < NEAR && at.p < last.p : s - last.s < NEAR);
  const left: Run = { ...run, to: Math.max(run.to, s), made: again ? run.made.slice(0, -1) : run.made };
  return same(before(left), at) ? left : { ...left, made: [...left.made, lineOf(again ? last.s : s, at)] };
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
