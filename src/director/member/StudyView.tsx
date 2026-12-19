import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { ChevronLeft, ChevronRight, Columns2, Minus, Plus, Rows2, X } from 'lucide-react';
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist/legacy/build/pdf.mjs';
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import { useModalA11y } from '../../shared/useModalA11y';

/**
 * Score and part side by side (#study-scores; Grant, 2026-12-19: "view both
 * the score and their part at the same time, side by side"). Two panes, each
 * with its own pages: the score to study, view only, and the player's own
 * part. Side by side when the screen is wider than tall, one above the other
 * when it is taller (a phone held upright), and a button gives either pane
 * more room. Each pane zooms on its own and scrolls when zoomed.
 *
 * View only, as the score is (PartReader's `viewOnly`): no Save, Print or
 * Share, the browser's own Print prints a blank page (member.css), no
 * right-click or long-press save. Nothing here keeps or hands over a file.
 * Keys: arrows and Page Up/Down turn the PART (a page-turn pedal sends
 * those); with Shift they turn the score.
 */
const WASM_URL = new URL(`${import.meta.env.BASE_URL}assets/pdfjs-wasm/`, document.baseURI).href;
const ZOOMS = [1, 1.5, 2, 3];
/** A canvas past this many pixels a side is blank on older iPhones. */
const MAX_SIDE = 4096;
type Split = 'even' | 'score' | 'part';
const SPLIT_NEXT: Record<Split, Split> = { even: 'score', score: 'part', part: 'even' };
const SPLIT_WORD: Record<Split, string> = { even: 'Even', score: 'Score larger', part: 'Part larger' };
const btn = { minWidth: 44, minHeight: 44, display: 'inline-grid', placeItems: 'center', background: 'transparent', border: 0, borderRadius: 8, color: 'inherit', cursor: 'pointer' } as const;

export type StudyDoc = { bytes: Uint8Array; label: string };

export default function StudyView({ title, score, part, opener, onClose }: {
  title: string; score: StudyDoc; part: StudyDoc; opener?: HTMLElement; onClose: () => void;
}) {
  const panel = useModalA11y<HTMLDivElement>(() => { onClose(); opener?.focus({ preventScroll: true }); }, true, { closeOnBack: true });
  const [split, setSplit] = useState<Split>('even');
  const [tall, setTall] = useState(() => matchMedia('(orientation: portrait)').matches);
  const turns = useRef<{ score?: (by: number) => void; part?: (by: number) => void }>({});

  useEffect(() => {
    const m = matchMedia('(orientation: portrait)');
    const on = () => setTall(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);

  // The screen stays awake while they read, as in the part reader.
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    let gone = false;
    const take = () => {
      if (document.visibilityState !== 'visible' || !('wakeLock' in navigator)) return;
      navigator.wakeLock.request('screen').then(l => { if (gone) void l.release(); else lock = l; }).catch(() => {});
    };
    take();
    document.addEventListener('visibilitychange', take);
    return () => { gone = true; document.removeEventListener('visibilitychange', take); void lock?.release().catch(() => {}); };
  }, []);

  const sizes = split === 'even' ? '1fr 1fr' : split === 'score' ? '2fr 1fr' : '1fr 2fr';
  return (
    <div ref={panel} tabIndex={-1} role="dialog" aria-modal="true" aria-label={`${title}: score and part`} className="dir-part-reader dir-study" data-view-only
      onContextMenu={e => e.preventDefault()}
      onKeyDown={e => {
        const by = e.key === 'ArrowRight' || e.key === 'ArrowDown' || e.key === 'PageDown' || e.key === ' ' ? 1
          : e.key === 'ArrowLeft' || e.key === 'ArrowUp' || e.key === 'PageUp' ? -1 : 0;
        if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'p') { e.preventDefault(); return; }
        if (!by || (e.target instanceof Element && e.target.closest('button') && e.key === ' ')) return;
        e.preventDefault();
        (e.shiftKey ? turns.current.score : turns.current.part)?.(by);
      }}>
      <header className="dir-study-head">
        <button data-autofocus onClick={onClose} aria-label="Close score and part" title="Close" style={btn}><X size={22} /></button>
        <div className="dir-part-reader-title">{title}</div>
        <button className="dir-tool-btn" onClick={() => setSplit(SPLIT_NEXT[split])} aria-label={`Room for each: ${SPLIT_WORD[split]}. Tap to change.`} title="Give the score or the part more room">
          {tall ? <Rows2 size={18} aria-hidden /> : <Columns2 size={18} aria-hidden />} <span>{SPLIT_WORD[split]}</span>
        </button>
      </header>
      <div className="dir-study-panes" style={tall ? { gridTemplateRows: sizes } : { gridTemplateColumns: sizes }}>
        <Pane name="Score" doc={score} note="View only" register={f => { turns.current.score = f; }} />
        <Pane name={part.label} doc={part} register={f => { turns.current.part = f; }} />
      </div>
    </div>
  );
}

/** One document: its own page, zoom and scroll. */
function Pane({ name, doc, note, register }: { name: string; doc: StudyDoc; note?: string; register: (turn: (by: number) => void) => void }) {
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [failed, setFailed] = useState(false);
  const [page, setPage] = useState(1);
  const [zoom, setZoom] = useState(0);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const area = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const pages = pdf?.numPages ?? 0;
  const turn = (by: number) => setPage(p => Math.min(Math.max(1, p + by), pages || 1));
  useEffect(() => { register(turn); });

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

  // A tap on the left third goes back, on the right third forward. Zoomed, a tap turns nothing (it is reading or
  // scrolling the page, as in the part reader, #315); the ‹ › buttons and the keys still turn.
  const tap = (e: MouseEvent<HTMLDivElement>) => {
    if (e.currentTarget.dataset.zoomed) return;
    const r = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width;
    if (x < 1 / 3) turn(-1);
    else if (x > 2 / 3) turn(1);
  };

  // One bar a pane, page turn and zoom together, so a phone gives the pages the room (two bars a pane took a quarter of it).
  return (
    <section className="dir-study-pane" aria-label={name}>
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
