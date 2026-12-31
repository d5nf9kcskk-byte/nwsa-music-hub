/**
 * The page strip (#reader-scrubber; Grant, 2026-12-20, after Newzik's miniatures bar): the reader's ONE strip of pages,
 * a row of small pictures of every page of what is open, just above the foot, shown with the bars. A piece's first page
 * and a bookmarked page are marked. Put a finger on it and slide: a large
 * picture of the page under the finger shows; lift it there and the reader goes to that page. The page on screen is
 * outlined.
 *
 * Cheap on purpose: a picture is drawn only when its place in the row is on screen, one at a time, at 160px
 * wide, after the page itself (a turn is never kept waiting), and kept per document for the life of the page.
 */
import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { Bookmark } from 'lucide-react';
import { letGoUnlessHeld } from './heldPages';
import type { PDFDocumentProxy } from 'pdfjs-dist/legacy/build/pdf.mjs';

/** How wide a picture in the row is drawn, in pixels (the row shows it at 32 CSS pixels). */
const THUMB_PX = 160;
/** Pictures drawn, per document: a document is only ever the one part or book open, so this is small. */
const drawn = new WeakMap<PDFDocumentProxy, Map<number, string>>();
let queue: Promise<unknown> = Promise.resolve();

/** A picture of one page, drawn once per document, one at a time behind any other. */
function thumb(doc: PDFDocumentProxy, n: number): Promise<string> {
  let got = drawn.get(doc);
  if (!got) drawn.set(doc, (got = new Map()));
  const have = got.get(n);
  if (have) return Promise.resolve(have);
  const job = queue.then(async () => {
    const hit = got!.get(n);
    if (hit) return hit;
    const pg = await doc.getPage(n);
    const v = pg.getViewport({ scale: 1 });
    const vp = pg.getViewport({ scale: THUMB_PX / v.width });
    const c = document.createElement('canvas');
    c.width = Math.ceil(vp.width); c.height = Math.ceil(vp.height);
    await pg.render({ canvas: c, viewport: vp }).promise;
    letGoUnlessHeld(pg);
    const url = c.toDataURL('image/jpeg', 0.7);
    got!.set(n, url);
    return url;
  });
  queue = job.catch(() => '');
  return job;
}

export function PageScrubber({ doc, pages, page, hidden, lastOn, marked, starts, onGo, thumbOf }: {
  doc: PDFDocumentProxy;
  pages: number;
  /** The first and last page on screen: both are outlined. */
  page: number; lastOn: number;
  /** Away with the bars: it keeps its pictures, and finds the page again as it comes back. */
  hidden?: boolean;
  /** Pages with a bookmark, and pages where a piece begins. */
  marked: ReadonlySet<number>; starts: ReadonlySet<number>;
  onGo: (n: number) => void;
  /** A page's picture made when the part was posted (#reader-page-images), or null: then pdf.js draws it. */
  thumbOf?: (n: number) => Promise<string | null>;
}) {
  const pic = (n: number) => (thumbOf ? thumbOf(n).then(u => u ?? thumb(doc, n), () => thumb(doc, n)) : thumb(doc, n));
  const from = 1, to = pages;
  const row = useRef<HTMLDivElement>(null);
  const [pics, setPics] = useState<ReadonlyMap<number, string>>(() => drawn.get(doc) ?? new Map());
  const [at, setAt] = useState<number | null>(null);
  const [atX, setAtX] = useState(0);
  /** A finger is sliding on the row (a ref: a move can come before the render the press asked for). */
  const sliding = useRef(false);

  // Draw the pictures whose places are on screen, a moment after the page itself.
  useEffect(() => {
    const el = row.current;
    if (!el) return;
    let live = true;
    const io = new IntersectionObserver(seen => {
      for (const s of seen) {
        if (!s.isIntersecting) continue;
        const n = Number((s.target as HTMLElement).dataset.n);
        io.unobserve(s.target);
        void pic(n).then(url => { if (live && url) setPics(m => new Map(m).set(n, url)); }, () => {});
      }
    }, { root: el, rootMargin: '0px 200px' });
    const t = window.setTimeout(() => el.querySelectorAll('[data-n]').forEach(b => io.observe(b)), 250);
    return () => { live = false; window.clearTimeout(t); io.disconnect(); };
  }, [doc, from, to]);

  // The page on screen stays in view in the row.
  // By the row's own scroll: scrollIntoView would move the reader too, while the strip is still sliding in from under it.
  useEffect(() => {
    const el = row.current, b = el?.querySelector<HTMLElement>(`[data-n="${page}"]`);
    if (!el || !b || hidden) return;
    const r = el.getBoundingClientRect(), p = b.getBoundingClientRect();
    if (p.left < r.left) el.scrollLeft -= r.left - p.left + 8; else if (p.right > r.right) el.scrollLeft += p.right - r.right + 8;
  }, [page, hidden]);
  /** A page's number in its own piece, as the page number says it. */
  const said = (p: number) => { let first = 1; for (const s of starts) if (s <= p && s > first) first = s; return p - first + 1; };

  /** The page under a finger at x, from the places in the row (the nearest when it is past either end). */
  const pageAt = (x: number): number => {
    const el = row.current;
    if (!el) return page;
    let best = page, d = Infinity;
    el.querySelectorAll<HTMLElement>('[data-n]').forEach(b => {
      const r = b.getBoundingClientRect(), c = Math.abs(x - (r.left + r.width / 2));
      if (c < d) { d = c; best = Number(b.dataset.n); }
    });
    return best;
  };
  const slide = (e: ReactPointerEvent) => {
    const n = pageAt(e.clientX);
    setAt(n); setAtX(e.clientX);
    if (!pics.has(n)) void pic(n).then(url => { if (url) setPics(m => new Map(m).set(n, url)); }, () => {});
  };

  /** Arrow keys, Home and End move along the row; they never turn the page under it. Enter or Space goes there. */
  const move = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const by = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : e.key === 'Home' ? -Infinity : e.key === 'End' ? Infinity : 0;
    if (!by) return;
    e.preventDefault(); e.stopPropagation();
    const at = Number((e.target as HTMLElement).closest<HTMLElement>('[data-n]')?.dataset.n) || page;
    const k = Math.min(to, Math.max(from, by === -Infinity ? from : by === Infinity ? to : at + by));
    row.current?.querySelector<HTMLButtonElement>(`[data-n="${k}"]`)?.focus();
  };

  const n = to - from + 1;
  if (n < 2) return null;
  return (
    <div className="dir-part-reader-scrub" role="group" aria-label="Pages">
      {at !== null && !hidden && (
        <div className="dir-part-reader-scrub-peek" style={{ left: atX }} aria-hidden>
          {pics.get(at) ? <img src={pics.get(at)} alt="" /> : <span />}
          <b>{said(at)}</b>
        </div>
      )}
      <div ref={row} className="dir-part-reader-scrub-row"
        // The finger is the row's until it lifts: sliding never scrolls the page or turns it. A strip that went away under it
        // has no pages to measure: the lift goes nowhere.
        onPointerDown={e => { e.stopPropagation(); sliding.current = true; slide(e); try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* a pointer the page no longer holds */ } }}
        onPointerMove={e => { if (sliding.current) { e.stopPropagation(); slide(e); } }}
        // Only a touch that began here goes anywhere: one that shut a card (PartReader) did not.
        onPointerUp={e => { e.stopPropagation(); const held = sliding.current; sliding.current = false; setAt(null); if (hidden || !held) return; const go = pageAt(e.clientX); if (go !== page) onGo(go); }}
        onPointerCancel={() => { sliding.current = false; setAt(null); }} onKeyDown={move}>
        {Array.from({ length: n }, (_, i) => from + i).map(p => (
          <button key={p} type="button" data-n={p} tabIndex={p === page ? 0 : -1} aria-current={p >= page && p <= lastOn ? 'page' : undefined}
            aria-label={`Page ${said(p)}${marked.has(p) ? ', bookmarked' : ''}${starts.has(p) ? ', a piece begins here' : ''}`} data-start={starts.has(p) || undefined}
            // A key or a screen reader goes by click; a finger or the mouse went by the lift above.
            onClick={e => { if (e.detail === 0 && p !== page) onGo(p); }}>
            {pics.get(p) ? <img src={pics.get(p)} alt="" draggable={false} /> : null}
            {marked.has(p) && <Bookmark size={12} fill="currentColor" aria-hidden />}
          </button>
        ))}
      </div>
    </div>
  );
}
