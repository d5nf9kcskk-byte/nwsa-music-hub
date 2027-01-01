import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import { linesOf, pageFor, runLines, startRun, turned, withLines, type Followed, type Line, type Run } from './follow';
import type { PlayerView } from './takePlayer';

/**
 * Pages that turn with a recording (#reader-follow): this hears all a player says, four times a second, and tells the reader
 * only when a page is to turn. The reader and its pen are not drawn for anything else.
 *
 * A page turns where a line is crossed, and at no other time: a turn by hand or by the pedal stands until the next line. While
 * the turns are being remembered nothing turns by itself, and each turn is saved as it is made.
 */
export interface FollowWith {
  /** The part on the page and its own page there; '' and 0 where there is none. */
  path: string;
  page: number;
  /** Its settings are in hand: a list saved over one not read yet would lose what it held. */
  known: boolean;
  of: (path: string) => readonly Followed[];
  save: (path: string, list: Followed[]) => void;
  /** Turn to a page of that part, if the reader may turn now. */
  go: (path: string, page: number) => void;
}
/** A player just put in another place may still say the old one for this long. */
const SETTLE_MS = 700;
/** Back by more than this, with nobody having moved it: it ended, or began again. */
const BACK_S = 0.5;
const NOWHERE = { s: 0, t: 0, rate: 0, settled: 0 };

export function useFollow(w: FollowWith | undefined, key: string) {
  const now = useRef(w);
  useLayoutEffect(() => { now.current = w; });
  /** Where it was last heard, when, and how fast it goes (0: it stands). */
  const told = useRef(NOWHERE);
  /** The place the pages have followed to. -Infinity: this recording has not played yet. */
  const was = useRef(-Infinity);
  const held = useRef(false);
  const run = useRef<{ run: Run; path: string; key: string } | null>(null);
  const [on, setOn] = useState(false);
  /** The lines as they were before the last change, for Undo. */
  const [old, setOld] = useState<{ path: string; key: string; lines: readonly Line[] } | null>(null);

  const has = (path: string, k: string) => linesOf(now.current?.of(path) ?? [], k);
  const put = (path: string, k: string, lines: readonly Line[]) => now.current?.save(path, withLines(now.current.of(path), k, lines));
  /** Where it is this moment: it says so only four times a second. */
  const place = () => { const { s, t, rate } = told.current; return s + Math.min(1, (performance.now() - t) / 1000) * rate; };
  const finish = (s = place()) => {
    const r = run.current;
    if (!r) return;
    run.current = null;
    was.current = s;
    put(r.path, r.key, runLines(r.run, s));
    setOn(false);
  };
  const begin = (path: string, s: number, page: number) => {
    run.current = { run: startRun(has(path, key), s, page), path, key };
    put(path, key, runLines(run.current.run));
  };
  const start = () => {
    if (!w?.known || !w.path || !w.page || !key) return;
    setOld({ path: w.path, key, lines: has(w.path, key) });
    begin(w.path, place(), w.page);
    setOn(true);
  };
  const to = (s: number) => {
    const at = now.current, page = at?.path ? pageFor(has(at.path, key), was.current, s) : null;
    was.current = s;
    if (at && page) at.go(at.path, page);
  };

  // A page turned while remembering, by whatever turned it. Another part's page (a book) ends it: these lines are this part's.
  const page = useEffectEvent(() => {
    const r = run.current;
    if (!r) return;
    if (w?.path !== r.path) { finish(); return; }
    if (!w.page) return;
    const next = turned(r.run, place(), w.page), made = next.made !== r.run.made;
    r.run = next;
    if (made) put(r.path, r.key, runLines(next));
  });
  useEffect(() => { page(); }, [w?.path, w?.page]);

  const lines = w?.path && key ? linesOf(w.of(w.path), key) : [];
  return {
    lines, on, start, finish,
    /** It may be remembered here. */
    may: !!w?.path && !!w.page && !!key,
    known: !!w?.known,
    /** All the player says, as it says it. Its place while it stands is no move: one that has ended is back at its start, and the page stays. */
    hear(v: PlayerView) {
      const t = performance.now(), rate = v.playing ? v.tune.rate : 0, { s, settled } = told.current;
      if (t < settled) { told.current = { ...told.current, s: place(), t, rate }; return; }
      if (run.current && v.at < s - BACK_S) finish(s);
      else if (!run.current && v.playing && !held.current) to(v.at);
      told.current = { s: v.at, t, rate, settled: 0 };
    },
    /** The timeline is under a finger: the pages go with it. */
    drag(s: number) { held.current = true; if (!run.current) to(s); },
    /** And is let go there. While remembering: what was done is kept, and it goes on from there, on that place's own page. */
    seek(s: number) {
      const r = run.current;
      held.current = false;
      if (r) {
        finish();
        const there = pageFor(has(r.path, key), -Infinity, s) ?? w?.page ?? 1;
        was.current = s;
        begin(r.path, s, there);
        setOn(true);
        now.current?.go(r.path, there);
      } else to(s);
      told.current = { ...told.current, s, t: performance.now(), settled: performance.now() + SETTLE_MS };
    },
    /** Another recording, or none. */
    fresh() { finish(); told.current = NOWHERE; was.current = -Infinity; held.current = false; },
    /** Changed by hand. */
    set(next: readonly Line[]) { if (!w?.path || !w.known) return; setOld({ path: w.path, key, lines }); put(w.path, key, next); },
    undo: old && !on && old.path === w?.path && old.key === key ? () => { put(old.path, old.key, old.lines); setOld(null); } : undefined,
  };
}
export type Follow = ReturnType<typeof useFollow>;
