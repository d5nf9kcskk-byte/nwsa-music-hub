import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { ChevronLeft, ChevronRight, Minus, Plus } from 'lucide-react';
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist/legacy/build/pdf.mjs';
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import { SIDE_ZONE } from './markings';

/**
 * The score beside the part (#study-scores; Grant, 2026-12-19: "view both the
 * score and their part at the same time, side by side"). Once its own view
 * (StudyView, a door of its own); since Grant, 2026-12-19, "multiple doors, one
 * destination", it is a pane INSIDE the part reader (PartReader's Score
 * button), so the part beside it is the part with its marks, layers and every
 * other tool, whichever door opened it.
 *
 * View only: no Save, Print or Share, Print never puts it on paper
 * (member.css), no right-click or long-press save. Nothing here keeps or hands
 * over a file. It zooms and scrolls on its own; its own buttons turn its pages
 * (the reader's keys and taps turn the part).
 */
const WASM_URL = new URL(`${import.meta.env.BASE_URL}assets/pdfjs-wasm/`, document.baseURI).href;
const ZOOMS = [1, 1.5, 2, 3];
/** A canvas past this many pixels a side is blank on older iPhones. */
const MAX_SIDE = 4096;
const btn = { minWidth: 44, minHeight: 44, display: 'inline-grid', placeItems: 'center', background: 'transparent', border: 0, borderRadius: 8, color: 'inherit', cursor: 'pointer' } as const;

export type StudyDoc = { bytes: Uint8Array; label: string };
/** A part's score to read beside it in the reader (#one-destination): asked of the Hub each time it shows (`load`), never kept. */
export type ScoreDoor = { path: string; label: string; load: () => Promise<Uint8Array> };

/** One document: its own page, zoom and scroll. */
export function ScorePane({ name, doc, note }: { name: string; doc: StudyDoc; note?: string }) {
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [failed, setFailed] = useState(false);
  const [page, setPage] = useState(1);
  const [zoom, setZoom] = useState(0);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const area = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const pages = pdf?.numPages ?? 0;
  const turn = (by: number) => setPage(p => Math.min(Math.max(1, p + by), pages || 1));

  // pdf.js loads here, as in the part reader; it takes the buffer to its worker, so it gets a copy.
  useEffect(() => {
    let dead = false;
    let task: { destroy(): Promise<void> } | null = null;
    import('pdfjs-dist/legacy/build/pdf.mjs').then(({ getDocument, GlobalWorkerOptions }) => {
      if (dead) return;
      GlobalWorkerOptions.workerSrc = workerUrl;
      const loading = getDocument({ data: doc.bytes.slice(), wasmUrl: WASM_URL });
      task = loading;
      return loading.promise.then(d => { if (!dead) setPdf(d); });
    }).catch(() => { if (!dead) setFailed(true); });
    return () => { dead = true; void task?.destroy(); };
  }, [doc.bytes]);

  useEffect(() => {
    const el = area.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setBox({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Draw the page: fitted whole into the pane at zoom 1, larger (and scrolled) above it, sharp on any screen.
  useEffect(() => {
    if (!pdf || !box.w || !box.h || !canvas.current) return;
    let dead = false;
    let task: RenderTask | null = null;
    void pdf.getPage(page).then(pg => {
      if (dead || !canvas.current) return;
      const base = pg.getViewport({ scale: 1 });
      const fit = Math.min((box.w - 16) / base.width, (box.h - 16) / base.height) * ZOOMS[zoom];
      const dpr = window.devicePixelRatio || 1;
      const px = Math.min(fit * dpr, MAX_SIDE / Math.max(base.width, base.height));
      const vp = pg.getViewport({ scale: px });
      const c = canvas.current;
      c.width = Math.floor(vp.width);
      c.height = Math.floor(vp.height);
      c.style.width = `${Math.floor(base.width * fit)}px`;
      c.style.height = `${Math.floor(base.height * fit)}px`;
      const ctx = c.getContext('2d');
      if (!ctx) return;
      task = pg.render({ canvasContext: ctx, canvas: c, viewport: vp });
      task.promise.then(() => pg.cleanup(), () => {});
    }).catch(() => {});
    return () => { dead = true; task?.cancel(); };
  }, [pdf, page, zoom, box]);

  // A tap on the left quarter goes back, on the right quarter forward, as in the part reader (SIDE_ZONE). Zoomed, a tap turns nothing (it is reading or
  // scrolling the page, as in the part reader, #315); the ‹ › buttons and the keys still turn.
  const tap = (e: MouseEvent<HTMLDivElement>) => {
    if (e.currentTarget.dataset.zoomed) return;
    const r = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width;
    if (x < SIDE_ZONE) turn(-1);
    else if (x > 1 - SIDE_ZONE) turn(1);
  };

  // One bar a pane, page turn and zoom together, so a phone gives the pages the room (two bars a pane took a quarter of it).
  return (
    <section className="dir-study-pane" aria-label={name} onContextMenu={e => e.preventDefault()}>
      <div className="dir-study-bar">
        <span className="dir-study-label" title={note ? `${name}, ${note.toLowerCase()}` : name}>
          <b>{name}</b>
          {note && <span className="dir-member-chair">{note}</span>}
        </span>
        <span className="dir-study-tools">
          <button style={btn} onClick={() => turn(-1)} aria-disabled={page <= 1} aria-label={`${name}: previous page`} title="Previous page"><ChevronLeft size={22} /></button>
          <span className="dir-study-page" aria-hidden>{page}<span> / {pages || '…'}</span></span>
          <span className="dir-study-sr" aria-live="polite">{pages ? `${name}, page ${page} of ${pages}` : ''}</span>
          <button style={btn} onClick={() => turn(1)} aria-disabled={!pages || page >= pages} aria-label={`${name}: next page`} title="Next page"><ChevronRight size={22} /></button>
          <button style={btn} onClick={() => setZoom(z => Math.max(0, z - 1))} aria-disabled={zoom === 0} aria-label={`${name}: zoom out`} title="Zoom out"><Minus size={18} /></button>
          <button style={btn} onClick={() => setZoom(z => Math.min(ZOOMS.length - 1, z + 1))} aria-disabled={zoom === ZOOMS.length - 1} aria-label={`${name}: zoom in`} title="Zoom in"><Plus size={18} /></button>
        </span>
      </div>
      <div ref={area} className="dir-study-area" onClick={tap} data-zoomed={zoom > 0 || undefined}>
        {failed ? <p className="dir-study-msg">This will not open here. Close it and try again.</p>
          : !pdf ? <p className="dir-study-msg">Opening…</p>
            : <canvas ref={canvas} role="img" aria-label={`${name}, page ${page} of ${pages}`} />}
      </div>
    </section>
  );
}
