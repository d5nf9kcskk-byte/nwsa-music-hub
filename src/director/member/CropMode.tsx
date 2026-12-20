/**
 * Crop mode (#reader-crop; Grant, 2026-12-20, after Newzik's crop screen): a full-screen page with a box on it.
 * Drag the box's edges, corners or middle to set the crop by hand; the slider takes in or lets out every side
 * together from where the box was last set (its start is the automatic margin crop, `autoBox`). Done saves the box
 * on the part's prefs and it applies to every page of the part; Reset removes it; Cancel leaves it as it was.
 * The crop only changes what is drawn: marks stay where they were written, because the reader maps them through
 * the same cut it draws the page with (`cropPoints` feeds `cutOf` in PartReader).
 */
import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { ChevronLeft, ChevronRight, Maximize2, Minimize2 } from 'lucide-react';
import type { PDFDocumentProxy } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { dragCrop, isWhole, scaleCrop, type CropEdge, type PartCrop } from './layers';
import { PageScrubber } from './PageScrubber';
import './CropMode.css';

/** How far the slider takes a side in or out, percent of the page. */
const SLIDE = 20;
const WHOLE: PartCrop = { x: 0, y: 0, w: 1, h: 1 };
/** Each handle, where it sits on the box and which edges it moves. */
const HANDLES: [CropEdge, number, number][] = [
  ['tl', 0, 0], ['t', 50, 0], ['tr', 100, 0], ['r', 100, 50], ['br', 100, 100], ['b', 50, 100], ['bl', 0, 100], ['l', 0, 50],
];

export function CropMode({ doc, pages, page, crop, autoBox, onGo, onDone, onCancel }: {
  doc: PDFDocumentProxy;
  pages: number;
  page: number;
  /** The crop already saved for this part, if any. */
  crop: PartCrop | null;
  /** The automatic margin crop of a page, or null for a blank page. */
  autoBox: (n: number) => Promise<PartCrop | null>;
  onGo: (n: number) => void;
  /** Save the box (null: no crop). */
  onDone: (c: PartCrop | null) => void;
  onCancel: () => void;
}) {
  const [box, setBox] = useState<PartCrop>(crop ?? WHOLE);
  const [base, setBase] = useState<PartCrop>(crop ?? WHOLE);
  const [slide, setSlide] = useState(0);
  const canvas = useRef<HTMLCanvasElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  /** The handle being dragged, where the pointer went down, and the box then. */
  const [drag, setDrag] = useState<{ edge: CropEdge; x: number; y: number; start: PartCrop } | null>(null);

  // Start from the automatic margin crop, unless a crop is already saved.
  useEffect(() => {
    if (crop) return;
    let dead = false;
    void autoBox(page).then(b => { if (!dead && b) { setBox(b); setBase(b); } }, () => {});
    return () => { dead = true; };
    // Only on open: the box stays as the player set it while they turn pages.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The page on screen, drawn large (its own size only; the box is set on top in fractions).
  useEffect(() => {
    let dead = false;
    let task: { cancel: () => void } | null = null;
    void doc.getPage(page).then(async p => {
      const c = canvas.current;
      if (dead || !c) return;
      const vp = p.getViewport({ scale: 1.4 });
      c.width = Math.ceil(vp.width);
      c.height = Math.ceil(vp.height);
      const t = p.render({ canvas: c, viewport: vp });
      task = t;
      await t.promise;
    }).catch(() => {});
    return () => { dead = true; task?.cancel(); };
  }, [doc, page]);

  const down = (edge: CropEdge) => (e: ReactPointerEvent<HTMLElement>) => {
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    setDrag({ edge, x: e.clientX, y: e.clientY, start: box });
  };
  const move = (e: ReactPointerEvent<HTMLElement>) => {
    const d = drag;
    const el = wrap.current;
    if (!d || !el) return;
    const r = el.getBoundingClientRect();
    setBox(dragCrop(d.start, d.edge, (e.clientX - d.x) / r.width, (e.clientY - d.y) / r.height));
  };
  const up = () => {
    if (!drag) return;
    setDrag(null);
    // The box as dragged is the new starting point for the slider.
    setBase(box);
    setSlide(0);
  };
  const slideTo = (v: number) => {
    setSlide(v);
    setBox(scaleCrop(base, v));
  };
  const keys = (e: ReactKeyboardEvent<HTMLDivElement>) => { if (e.key === 'Escape') onCancel(); };

  return (
    <div className="crop-mode" role="dialog" aria-modal="true" aria-label="Crop" tabIndex={-1} onKeyDown={keys}>
      <div className="crop-top">
        <button type="button" className="crop-text" onClick={onCancel}>Cancel</button>
        <div className="crop-slide">
          <Minimize2 aria-hidden size={18} />
          <input type="range" min={-SLIDE} max={SLIDE} step={1} value={slide} aria-label="How tight the crop is"
            onChange={e => slideTo(Number(e.target.value))} />
          <Maximize2 aria-hidden size={18} />
        </div>
        <button type="button" className="crop-text crop-done" onClick={() => onDone(isWhole(box) ? null : box)}>Done</button>
      </div>
      <div className="crop-stage">
        <button type="button" className="crop-arrow crop-prev" disabled={page <= 1} aria-label="Previous page" onClick={() => onGo(page - 1)}>
          <ChevronLeft size={28} aria-hidden />
        </button>
        <div className="crop-page" ref={wrap}>
          <canvas ref={canvas} />
          <div className="crop-box" style={{ left: `${box.x * 100}%`, top: `${box.y * 100}%`, width: `${box.w * 100}%`, height: `${box.h * 100}%` }}
            onPointerDown={down('all')} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
            {HANDLES.map(([edge, x, y]) => (
              <i key={edge} className="crop-handle" style={{ left: `${x}%`, top: `${y}%` }} data-edge={edge} onPointerDown={down(edge)} />
            ))}
          </div>
        </div>
        <button type="button" className="crop-arrow crop-next" disabled={page >= pages} aria-label="Next page" onClick={() => onGo(page + 1)}>
          <ChevronRight size={28} aria-hidden />
        </button>
      </div>
      <div className="crop-foot">
        <button type="button" className="crop-text" onClick={() => onDone(null)}>Reset</button>
        <span className="crop-count">Page {page} of {pages}</span>
      </div>
      <PageScrubber doc={doc} pages={pages} page={page} lastOn={page} marked={new Set()} starts={new Set()} onGo={onGo} />
    </div>
  );
}
