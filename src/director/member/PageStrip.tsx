import { useEffect, useRef } from 'react';
import { Bookmark, Hash } from 'lucide-react';
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist/legacy/build/pdf.mjs';

/**
 * The strip of pages (#reader-pages, docs/reader-newzik-workflow.md): a small picture of every page of what is open,
 * in a row at the foot, so any page is one tap. Newzik's page strip. The reader opens it from the page number.
 *
 * Pictures are drawn only for the pages near the row's visible part, one at a time, and each page is cleaned up once
 * drawn (#315). A picture that scrolls out of reach gives its canvas back, so a book of hundreds of pages costs a few
 * small canvases and not a pile of memory. A picture is the
 * page as printed: the player's marks are not drawn on it. Nothing here writes anything.
 */

/** A picture's width on the screen, in CSS pixels. */
const THUMB_W = 64;
/** The room around the visible part of the row in which pictures are drawn ahead of the finger. */
const AHEAD_PX = 240;

type Props = {
  doc: PDFDocumentProxy;
  pages: number;
  /** The first and last page on screen: both are marked, and the first is where the row opens. */
  page: number;
  lastOn: number;
  /** Pages with a bookmark, and pages where a piece begins. */
  marked: ReadonlySet<number>;
  starts: ReadonlySet<number>;
  onGo: (n: number) => void;
  /** Type a page number instead. */
  onType: () => void;
};

export function PageStrip({ doc, pages, page, lastOn, marked, starts, onGo, onType }: Props) {
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = row.current;
    if (!el) return;
    const drawn = new Set<number>();
    const visible = new Set<number>();
    const want: number[] = [];
    let busy = false, dead = false, task: RenderTask | null = null, drawing = 0;
    const pump = async () => {
      if (busy || dead) return;
      busy = true;
      try {
        while (!dead) {
          // The nearest to the page on screen first: the row opens there.
          want.sort((a, b) => Math.abs(a - page) - Math.abs(b - page));
          const n = want.shift();
          if (!n) break;
          if (drawn.has(n)) continue;
          const canvas = el.querySelector<HTMLCanvasElement>(`canvas[data-n="${n}"]`);
          if (!canvas) continue;
          const p = await doc.getPage(n);
          drawing = n;
          try {
            if (dead) return;
            const base = p.getViewport({ scale: 1 });
            const dpr = Math.min(window.devicePixelRatio || 1, 2);
            const k = (THUMB_W * dpr) / base.width;
            const vp = p.getViewport({ scale: k });
            canvas.width = Math.max(1, Math.round(vp.width));
            canvas.height = Math.max(1, Math.round(vp.height));
            canvas.style.aspectRatio = `${base.width} / ${base.height}`;
            task = p.render({ canvas, viewport: vp });
            await task.promise;
            drawn.add(n);
            // It scrolled out of reach while it was being drawn: its exit already came, so it gives its canvas back now.
            if (!visible.has(n)) { canvas.width = 0; canvas.height = 0; drawn.delete(n); }
          } catch { /* a picture that did not draw stays a blank page: the number is still there */ drawn.add(n); }
          finally { task = null; drawing = 0; p.cleanup(); }
        }
      } catch { /* the document went away under it: nothing to draw */ }
      finally { busy = false; }
    };
    const seen = new IntersectionObserver(list => {
      for (const it of list) {
        const n = Number((it.target as HTMLElement).dataset.n);
        if (it.isIntersecting) { visible.add(n); if (n && !drawn.has(n) && !want.includes(n)) want.push(n); continue; }
        visible.delete(n);
        // A picture scrolled far out of reach gives its canvas back, so a long book never piles them up; it is drawn again on return.
        const c = it.target.querySelector('canvas');
        if (c && n !== drawing && drawn.delete(n)) { c.width = 0; c.height = 0; }
        const w = want.indexOf(n);
        if (w >= 0) want.splice(w, 1);
      }
      void pump();
    }, { root: el, rootMargin: `0px ${AHEAD_PX}px` });
    el.querySelectorAll<HTMLElement>('button[data-n]').forEach(b => seen.observe(b));
    // Open with the page on screen in the middle of the row.
    const here = el.querySelector<HTMLElement>(`button[data-n="${page}"]`);
    if (here) {
      el.scrollLeft = here.offsetLeft - el.clientWidth / 2 + here.offsetWidth / 2;
      // A keyboard or screen reader that opened the strip lands on the page it is at, not at the start of the foot.
      here.focus({ preventScroll: true });
    }
    return () => { dead = true; seen.disconnect(); task?.cancel(); };
    // Drawn once for this open: the reader closes the strip when the page changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc, pages]);

  const move = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const to = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : e.key === 'Home' ? -Infinity : e.key === 'End' ? Infinity : 0;
    if (!to) return;
    // These keys are the strip's own while it has the focus: they must not turn the page under it.
    e.preventDefault();
    e.stopPropagation();
    const at = Number((e.target as HTMLElement).closest<HTMLElement>('button[data-n]')?.dataset.n) || page;
    const n = Math.min(pages, Math.max(1, to === -Infinity ? 1 : to === Infinity ? pages : at + to));
    const b = row.current?.querySelector<HTMLButtonElement>(`button[data-n="${n}"]`);
    row.current?.querySelectorAll('button[data-n]').forEach(x => x.setAttribute('tabindex', '-1'));
    b?.setAttribute('tabindex', '0');
    b?.focus();
  };

  return (
    <div className="dir-part-reader-sheet dir-part-reader-strip" role="group" aria-label="Pages">
      <div className="dir-part-reader-strip-head">
        <h3>Pages</h3>
        <button type="button" onClick={onType} aria-label="Type a page number" title="Type a page number"><Hash size={16} aria-hidden /><span>Number</span></button>
      </div>
      <div ref={row} className="dir-part-reader-strip-row" onKeyDown={move}>
        {Array.from({ length: pages }, (_, i) => i + 1).map(n => {
          const on = n >= page && n <= lastOn;
          return (
            <button key={n} type="button" data-n={n} tabIndex={n === page ? 0 : -1} aria-current={on || undefined} onClick={() => onGo(n)}
              aria-label={`Page ${n}${marked.has(n) ? ', bookmarked' : ''}${starts.has(n) ? ', a piece begins here' : ''}`}>
              <span className="dir-part-reader-thumb" data-start={starts.has(n) || undefined}>
                <canvas data-n={n} width={0} height={0} aria-hidden />
                {marked.has(n) && <Bookmark size={16} fill="currentColor" aria-hidden />}
              </span>
              <span>{n}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
