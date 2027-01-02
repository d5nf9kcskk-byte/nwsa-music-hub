import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import { entryOf, linesOf, otherOf, pageFor, runLines, startRun, turned, withEntry, withLines, type At, type Followed, type Line, type Run } from './follow';
import type { PlayerView } from './takePlayer';

/**
 * Pages that turn with a recording (#reader-follow): this hears all a player says, four times a second, and tells the reader
 * only when a page is to turn. The reader and its pen are not drawn for anything else.
 *
 * A page turns where a line is crossed, and at no other time: a turn by hand or by the pedal stands until the next line. While
 * the turns are being remembered nothing turns by itself, and each turn is saved as it is made.
 */
export interface FollowWith {
  /** The part on the page ('': none), its own page there (0: a blank one the player put in), and which copy of it. */
  path: string;
  page: number;
  copy: number;
  /** The sha256 of the part as it is open: turns made on another copy of it turn nothing here. */
  sha256: string;
  /** Its settings are in hand: a list saved over one not read yet would lose what it held. */
  known: boolean;
  of: (path: string) => readonly Followed[];
  save: (path: string, list: Followed[]) => void;
  /** Turn to a page of that part. False: not now (they are marking, or a finger is on the page), and it is asked again in a moment. */
  go: (path: string, at: At) => boolean;
  /** The turns are being remembered, or no longer. */
  onRun?: (on: boolean) => void;
  /** They could not be kept. */
  onLost?: () => void;
  /** What plays has turns, made on another copy of this part (or no longer). */
  onOther?: (other: boolean) => void;
}
/** A player just put in another place may still say the old one for this long. */
const SETTLE_MS = 700;
/** Back by more than this, with nobody having moved it: it ended, or began again. */
const BACK_S = 0.5;
/** And on by more than this past where it should be: moved by something else, as the lock screen. */
const SKIP_S = 2;
const NOWHERE = { s: 0, t: 0, rate: 0, settled: 0, top: 0 };

export function useFollow(w: FollowWith | undefined, key: string) {
  /** As it is now, for a player that was given its `hear` before this recording's key was drawn. */
  const now = useRef({ w, key });
  useLayoutEffect(() => { now.current = { w, key }; });
  /** Where it was last heard, when, how fast it goes (0: it stands), and where its music begins. */
  const told = useRef(NOWHERE);
  /** The place the pages have followed to. -Infinity: this recording has not played yet. */
  const was = useRef(-Infinity);
  const held = useRef(false);
  /** A turn is due and could not be made yet. */
  const late = useRef(false);
  const run = useRef<{ run: Run; path: string; key: string; of: string } | null>(null);
  const [on, setOn] = useState(false);
  /** What was kept on this copy before the last change, for Undo. */
  const [old, setOld] = useState<{ path: string; key: string; of: string; was: Followed | undefined } | null>(null);

  const has = (path: string, k: string, of: string) => linesOf(now.current.w?.of(path) ?? [], k, of);
  const save = (path: string, change: (list: readonly Followed[]) => Followed[]) => {
    const { w } = now.current;
    if (!w) return;
    const next = change(w.of(path));
    w.save(path, next);
    now.current = { ...now.current, w: { ...w, of: p => (p === path ? next : w.of(p)) } }; // until it is drawn: two saves in a row build on each other
  };
  const put = (path: string, k: string, of: string, lines: readonly Line[]) => save(path, list => withLines(list, k, of, lines));
  /** Where it is this moment: it says so only four times a second. */
  const place = () => { const { s, t, rate } = told.current; return s + Math.min(1, (performance.now() - t) / 1000) * rate; };
  const finish = (s = place()) => {
    const r = run.current;
    if (!r) return;
    run.current = null;
    was.current = s;
    put(r.path, r.key, r.of, runLines(r.run, s));
    setOn(false);
  };
  const begin = (path: string, of: string, s: number, at: At) => {
    const { key } = now.current;
    run.current = { run: startRun(has(path, key, of), s, at, told.current.top), path, key, of };
    put(path, key, of, runLines(run.current.run));
  };
  const start = () => {
    if (!w?.known || !w.path || !w.page || !w.sha256 || !key) return;
    setOld({ path: w.path, key, of: w.sha256, was: entryOf(w.of(w.path), key, w.sha256) });
    begin(w.path, w.sha256, place(), { p: w.page, c: w.copy });
    setOn(true);
  };
  const to = (s: number) => {
    const { w, key } = now.current;
    // A page of no part: the place goes on, or coming back would put out the page they came back to.
    if (!w?.path || !key) { was.current = s; return; }
    const line = pageFor(has(w.path, key, w.sha256), was.current, s);
    late.current = !!line && !w.go(w.path, line);
    if (!late.current) was.current = s;
  };

  // A page turned while remembering, by whatever turned it. Another part's page (a book) ends it: these lines are this part's.
  const page = useEffectEvent(() => {
    const r = run.current;
    // A turn by hand while one was due: theirs stands.
    if (!r) { if (late.current) { late.current = false; was.current = told.current.s; } return; }
    if (w?.path !== r.path || w.sha256 !== r.of) { finish(); return; }
    if (!w.page) return;
    const next = turned(r.run, place(), { p: w.page, c: w.copy }), made = next.made !== r.run.made;
    r.run = next;
    if (made) put(r.path, r.key, r.of, runLines(next));
  });
  useEffect(() => { page(); }, [w?.path, w?.page, w?.copy, w?.sha256]);

  const runs = useEffectEvent((on: boolean) => w?.onRun?.(on));
  useEffect(() => { if (!on) return; runs(true); return () => runs(false); }, [on]);

  const list = w?.path && key ? w.of(w.path) : [], sha = w?.sha256 ?? '', lines = linesOf(list, key, sha), others = otherOf(list, key, sha), other = !!others;
  const tells = useEffectEvent(() => w?.onOther?.(other));
  useEffect(() => { tells(); }, [other, key, w?.path]);
  /** Changed by hand. */
  const set = (next: readonly Line[]) => { if (!w?.path || !w.known || !w.sha256) return; setOld({ path: w.path, key, of: w.sha256, was: entryOf(list, key, w.sha256) }); put(w.path, key, w.sha256, next); };
  /** Let go at `s`. While remembering: what was done is kept, and it goes on from there, on that place's own page.
   *  `again` false: a passage begins again, and the remembering is over, or a second time through would put out the first.
   *  Called BEFORE the player is moved: it says its new place at once, and the stretch in between was not played. */
  const seek = (s: number, again = true) => {
    const r = run.current;
    held.current = false;
    if (r && !again) finish();
    if (r && again) {
      finish();
      const { w } = now.current, there = pageFor(has(r.path, r.key, r.of), -Infinity, s) ?? has(r.path, r.key, r.of)[0] ?? { p: w?.page || 1, c: w?.copy }; // before the first line: the page that line brings
      was.current = s;
      begin(r.path, r.of, s, there);
      setOn(true);
      w?.go(r.path, there);
    } else to(s);
    told.current = { ...told.current, s, t: performance.now(), settled: performance.now() + SETTLE_MS };
  };
  return {
    lines, on, start, finish, seek, set,
    /** Turns made on another copy of this part: the player may use them here. */
    useOther: others && !on ? () => set(others.l) : undefined,
    /** It may be remembered here. */
    may: !!w?.path && !!w.page && !!key,
    known: !!w?.known,
    /** All the player says, as it says it. Its place while it stands is no move: one that has ended is back at its start, and the page stays. */
    hear(v: PlayerView) {
      told.current = { ...told.current, top: v.from };
      const t = performance.now(), sounds = v.playing && !v.waits, rate = sounds ? v.tune.rate : 0, { s, settled, t: then, rate: fast } = told.current;
      if (t < settled) { told.current = { ...told.current, s: place(), t, rate }; return; }
      if (run.current && v.at > s + ((t - then) / 1000) * fast + SKIP_S) { seek(v.at); return; }
      if (run.current && v.at < s - BACK_S) finish(s);
      else if (!run.current && sounds && !held.current) to(v.at);
      told.current = { s: v.at, t, rate, settled: 0, top: v.from };
    },
    /** The timeline is under a finger: the pages go with it. */
    drag(s: number) { held.current = true; if (!run.current) to(s); },
    /** The timeline went away under the finger (they began to write): the recording is heard again. */
    letGo() { held.current = false; },
    /** Another recording, or none. */
    fresh() { finish(); told.current = NOWHERE; was.current = -Infinity; held.current = late.current = false; },
    undo: old && !on && old.path === w?.path && old.key === key && old.of === w.sha256 ? () => { save(old.path, list => withEntry(list, old.key, old.of, old.was)); setOld(null); } : undefined,
  };
}
export type Follow = ReturnType<typeof useFollow>;
