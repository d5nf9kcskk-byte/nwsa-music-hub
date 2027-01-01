import { TITLES_AT_ONCE, isVideoId } from '../../shared/youtube.ts';

/**
 * What YouTube calls the videos a person keeps (#reader-youtube). A
 * recording's row holds the video's id and, if they gave one, the person's own
 * name: never this, because YouTube's rules let a title be kept for 30 days at
 * most. So it is asked for again after three days, kept on this device alone
 * for a hall with no signal, and never shown or kept past a week: the drop is
 * at each start of the Hub (AuthGate), at each look at the list, and at
 * sign-out (`clearParts` in partStore.ts names the key too).
 *
 * Runs nothing at import (videoTitles.selfcheck.ts runs it under plain Node).
 */
/** Who has agreed to YouTube on this device: the owner's id (ReaderYouTube.tsx asks). Gone at sign-out, as the titles are. */
export const AGREED = 'hub.youtubeAgreed';
export const agreed = (owner: string): boolean => { try { return localStorage.getItem(AGREED) === owner; } catch { return false; } };

const KEY = 'hub.youtubeTitles';
/** Three days and seven, as plain numbers: a sum here would stay in the school's bundle. */
export const FRESH_MS = 259_200_000, KEEP_MS = 604_800_000;

/** A list and not a map by id: "constructor" is an id YouTube could give out. `title` '': removed, or made private. */
type Kept = [id: string, title: string, at: number];
export interface Titled { id: string; title: string }

function read(now: number): Kept[] {
  try {
    const all: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(all) ? all.filter((k): k is Kept => Array.isArray(k) && isVideoId(k[0]) && typeof k[1] === 'string' && typeof k[2] === 'number' && k[2] <= now && now - k[2] < KEEP_MS) : [];
  } catch { return []; } // no storage here, or not ours
}
function write(all: Kept[]): void {
  try { if (all.length) localStorage.setItem(KEY, JSON.stringify(all)); else localStorage.removeItem(KEY); } catch { /* full, or none: asked again next time */ }
}

/** What this device knows, by id. Not there: not known. '': removed, or made private. */
export const keptTitles = (now = Date.now()): Map<string, string> => new Map(read(now).map(k => [k[0], k[1]]));

export function noteTitles(said: readonly Titled[], now = Date.now()): void {
  const ids = new Set(said.map(v => v.id));
  write([...read(now).filter(k => !ids.has(k[0])), ...said.map(({ id, title }): Kept => [id, title, now])]);
}

/** Those past their week are deleted. */
export const dropOldTitles = (now = Date.now()): void => write(read(now));

/**
 * The titles of these videos, asked for only where this device's are missing
 * or three days old. One the answer leaves out is gone from YouTube. Never
 * fails: with no answer it gives what is known here. One question at a time:
 * a second list asked about meanwhile finds what the first was told. Called
 * with none, it only deletes those past their week.
 */
export function titlesOf(ids: readonly string[], ask: (ids: string[]) => Promise<Titled[]>, now = Date.now()): Promise<Map<string, string>> {
  const mine = (line ?? Promise.resolve()).then(() => askFor(ids, ask, now));
  line = mine;
  return mine;
}
let line: Promise<unknown> | undefined;

async function askFor(ids: readonly string[], ask: (ids: string[]) => Promise<Titled[]>, now: number): Promise<Map<string, string>> {
  dropOldTitles(now);
  const fresh = new Set(read(now).filter(k => now - k[2] < FRESH_MS).map(k => k[0])), told = keptTitles(now);
  const want = [...new Set(ids)].filter(id => !fresh.has(id));
  for (let i = 0; i < want.length; i += TITLES_AT_ONCE) {
    const these = want.slice(i, i + TITLES_AT_ONCE);
    try {
      const got = new Map((await ask(these)).map(v => [v.id, v.title])), said = these.map(id => ({ id, title: got.get(id) ?? '' }));
      noteTitles(said, now);
      for (const v of said) told.set(v.id, v.title);
    } catch { break; }
  }
  return told;
}
