import { useLayoutEffect } from 'react';
import { useLocation, useNavigationType } from 'react-router';

/** How far down each page was, by history entry. */
const PLACES = new Map<string, number>();

/**
 * The staff side, and the public pages on a phone, scroll inside `#main`, and no browser puts that back. On Back or
 * Forward this returns to the place that was left; any other move starts at the top, or at its #place. `page` is what
 * makes it another page: a drawer, or ?event= in the address, never moves the one that is open.
 */
export function useKeepPlace(page: string) {
  const { key, hash } = useLocation();
  const back = useNavigationType() === 'POP';
  // A layout effect, so that the new page's own first scroll is never written down as the old page's place.
  useLayoutEffect(() => {
    const save = (e: Event) => {
      const main = e.target as HTMLElement;
      if (main.id === 'main') PLACES.set(key, main.scrollTop);
    };
    document.addEventListener('scroll', save, { capture: true, passive: true });
    return () => document.removeEventListener('scroll', save, { capture: true });
  }, [key]);
  useLayoutEffect(() => {
    const main = document.getElementById('main');
    const place = back ? PLACES.get(key) : 0;
    if (!main) return;
    if (!place) {
      if (!document.getElementById(decodeURIComponent(hash.slice(1)))) main.scrollTop = 0;
      return;
    }
    // A list that is still loading leaves the page too short, and a line that goes as it loads takes the place away
    // again, so this puts it back as the page fills, until the person moves or three seconds are up.
    const done = new AbortController();
    const put = () => { main.scrollTop = place; };
    const filling = new MutationObserver(put);
    const t = setTimeout(() => done.abort(), 3000);
    done.signal.addEventListener('abort', () => { filling.disconnect(); clearTimeout(t); });
    for (const move of ['wheel', 'pointerdown', 'keydown']) window.addEventListener(move, () => done.abort(), { capture: true, passive: true, signal: done.signal });
    filling.observe(main, { childList: true, subtree: true });
    put();
    return () => done.abort();
    // The page alone: see above.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page]);
}
