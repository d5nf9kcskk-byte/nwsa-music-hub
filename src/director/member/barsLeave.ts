import { useLayoutEffect, useRef, type RefObject } from 'react';

/** As marking opens, the strip of pages and the foot slide off the bottom, as Newzik's do (#reader-bars-slide). React has taken
 *  them off the page by then, so the very same boxes are put back for that fifth of a second, in a holder nothing can press,
 *  reach or read, and nothing of the reader's measures. They come back by the bars' own slide (`data-bars="on"`). */
export function useBarsLeave(panel: RefObject<HTMLElement | null>, marking: boolean, away: boolean): void {
  const was = useRef<Element[]>([]);
  // After every draw: which boxes they are, for when they are gone.
  useLayoutEffect(() => { if (!marking) was.current = away ? [] : [...panel.current?.querySelectorAll(':scope > :is(.dir-part-reader-scrub, .dir-part-reader-foot)') ?? []]; });
  useLayoutEffect(() => {
    const gone = was.current.filter(e => !e.isConnected), el = panel.current;
    // On a phone the timeline of a recording stands in the strip's place (member.css), and out of the reader the strip would show again.
    if (!marking || !el || !gone.length || matchMedia('(prefers-reduced-motion: reduce)').matches || (innerWidth <= 520 && gone.some(e => e.querySelector('.dir-reader-time')))) return;
    const box = document.createElement('div');
    box.className = 'dir-part-reader-leaving';
    box.inert = true;
    box.append(...gone);
    el.append(box);
    // A row put back starts at its first page again.
    const row = box.querySelector('.dir-part-reader-scrub-row'), at = row?.querySelector<HTMLElement>('[aria-current]');
    if (row && at) row.scrollLeft = at.offsetLeft - (row.clientWidth - at.offsetWidth) / 2;
    const t = setTimeout(() => box.remove(), 200);
    return () => { clearTimeout(t); box.remove(); };
  }, [marking, panel]);
}
