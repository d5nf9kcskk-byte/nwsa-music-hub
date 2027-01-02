/** The pdf.js pages the reader keeps decoded because they are in view (#reader-speed).
 *  Anything else that draws a page (the page strip, a snippet) must not clean one of these
 *  up after its own draw, or the next redraw at a new size decodes the whole scan again. */
export const HELD_PAGES = new WeakSet<object>();

/** Let go of what pdf.js decoded for a page, unless the reader holds it. */
export function letGoUnlessHeld(page: { cleanup(): unknown }): void {
  if (!HELD_PAGES.has(page)) page.cleanup();
}

/** How long a page waits for its picture before pdf.js draws it from the part, and how long once one has been late (#reader-slow-net). */
export const PICTURE_WAIT_MS = 3000;
const LATE_WAIT_MS = 250;

/** A picture if it comes in time, else null. `late` holds the copies whose pictures were late: their next pages ask, but hardly
 *  wait, and a copy leaves it as soon as its pictures arrive. Never throws. */
export async function inTime<T>(asked: Promise<T | null>, copy: string, late: Set<string>, wait = PICTURE_WAIT_MS): Promise<T | null> {
  let clock: ReturnType<typeof setTimeout> | undefined;
  const got = asked.then(a => { if (a) late.delete(copy); return a; }, () => null);
  const slow = new Promise<null>(done => { clock = setTimeout(() => { late.add(copy); done(null); }, late.has(copy) ? Math.min(LATE_WAIT_MS, wait) : wait); });
  try { return await Promise.race([got, slow]); } finally { clearTimeout(clock); }
}
