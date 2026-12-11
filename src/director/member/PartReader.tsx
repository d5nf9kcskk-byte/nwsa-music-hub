import { useEffect, useEffectEvent, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { X, Download, Printer, Share, ZoomIn, ZoomOut } from 'lucide-react';
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist/legacy/build/pdf.mjs';
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import { useModalA11y } from '../../shared/useModalA11y';
import { detectPlatform } from '../../public/platform';

/**
 * A player's part on screen (#parts-reader, personnel orgs only). One page at
 * a time, fitted to the screen; on a phone turned sideways, fitted to the
 * width and read by scrolling down. Turn with the left or right third of the
 * page (tap), a swipe, the arrow / Page keys (a page-turn pedal sends these),
 * and the screen stays awake while it is open. A tap or a key moves down the
 * page first while more of it is below, then turns.
 *
 * Zoom: pinch, double-tap the middle, or the zoom buttons, up to 3x. Zoomed, a
 * finger moves the page around, and taps and swipes no longer turn it (the
 * keys still do). The page is drawn again at the new size, so the notes stay
 * sharp, and only the page on screen is ever drawn.
 *
 * pdf.js loads once the reader is open, not with it: a phone that cannot run
 * it (iOS before 16.4) gets a plain message with Try again and Save, never
 * the crash screen. A failed load of the app's own code stays failed for the
 * life of the page, so there Try again reloads the app.
 *
 * In the app, never a link to the PDF: an iPhone Home Screen app that opens a
 * PDF natively can leave the player with no way back (WebKit bug 290847).
 * Page turns are NOT animated on purpose: they happen constantly. Home and
 * End go to the first and last page, and the page count takes a page number.
 * Back, Escape and Close all close it; Tab stays inside while it is open.
 * The legacy pdf.js build, as PdfSigner: older Safari on players' phones.
 */

/**
 * pdf.js's own decoders for SCANNED parts (fax-style CCITT, JBIG2, JPEG 2000),
 * shipped and precached by vite.config.ts (`pdfjsWasm`). Without them a scan
 * draws as a white page with no error. pdf.js adds the file name.
 */
const WASM_URL = new URL(`${import.meta.env.BASE_URL}assets/pdfjs-wasm/`, document.baseURI).href;

/** iOS refuses canvases much past ~16M pixels; stay well under (as PdfSigner). */
const MAX_CANVAS_EDGE = 4096;
const SWIPE_PX = 50;
/** A finger that moves this far is a drag or a swipe, not a tap. */
const MOVED_PX = 10;
const MAX_ZOOM = 3;
const ZOOM_STEP = 1.5;
const DOUBLE_TAP_MS = 300;
/** A click this soon after a finger or the mouse lifted is that same tap, already read. */
const CLICK_AFTER_UP_MS = 500;
/** A page area this short and wider than tall (a phone turned sideways) fits the page's width. */
const SHORT_AREA = 400;

type Size = { width: number; height: number };
type Box = { w: number; h: number };
type Pt = { x: number; y: number };
type Gesture =
  | { kind: 'one'; at: Pt; left: number; top: number; moved: boolean }
  | { kind: 'pinch'; d0: number; z0: number; m0: Pt; left: number; top: number };

/** The scale at zoom 1: the whole page, or, in a short wide area, the page's width. */
const fitScale = (pg: Size, box: Box) =>
  box.w > box.h && box.h < SHORT_AREA ? box.w / pg.width : Math.min(box.w / pg.width, box.h / pg.height);
const clampZoom = (z: number) => (z < 1.05 ? 1 : Math.min(z, MAX_ZOOM));
const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
const mid = (a: Pt, b: Pt) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

/**
 * Save and Print work from the bytes already on the device (offline too):
 * never a download URL or token, the part stays members-only.
 * Phones and tablets get the share sheet (Save to Files, forScore, Print on
 * iOS); `<a download>` on a blob is unreliable in an iPhone Home Screen app.
 * A computer downloads the file, and prints the PDF itself from a hidden frame.
 * Android's share sheet has no Print, so there the button says Share.
 * A phone or tablet with no share sheet for files gets no Save at all, and
 * never a download: that is the shape of WebKit bug 290847.
 */
const isTouch = () => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
const sharesInstead = () => isTouch() && typeof navigator.canShare === 'function' && detectPlatform() !== 'ios';
const canSave = () => !isTouch() || !!navigator.canShare?.({ files: [new File(['%'], 'part.pdf', { type: 'application/pdf' })] });

async function sharePart(file: File): Promise<boolean> {
  if (!isTouch() || !navigator.canShare?.({ files: [file] })) return false;
  try { await navigator.share({ files: [file] }); } catch { /* closed the sheet */ }
  return true;
}

function downloadPart(file: File) {
  const url = URL.createObjectURL(file);
  const a = Object.assign(document.createElement('a'), { href: url, download: file.name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

function printPart(file: File) {
  const url = URL.createObjectURL(file);
  const frame = Object.assign(document.createElement('iframe'), { src: url, title: file.name });
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
  frame.onload = () => {
    try { frame.contentWindow?.focus(); frame.contentWindow?.print(); }
    catch { window.open(url, '_blank'); } // a browser that will not print a framed PDF: its own tab
  };
  document.body.append(frame);
  setTimeout(() => { frame.remove(); URL.revokeObjectURL(url); }, 10 * 60_000);
}

const asFile = (bytes: Uint8Array, fileName: string) => new File([bytes as BlobPart], fileName, { type: 'application/pdf' });
async function savePart(f: File) { if (!(await sharePart(f)) && !isTouch()) downloadPart(f); }
async function printOrShare(f: File) { if (!(await sharePart(f))) printPart(f); }

/** "Tap the right side to turn", the first time on a device. */
const HINT_KEY = 'hub.partReader.hinted';
const firstOpen = () => { try { return !localStorage.getItem(HINT_KEY); } catch { return false; } };

export default function PartReader({ bytes, title, fileName, note, opener, onClose }: {
  bytes: Uint8Array;
  title: string;
  /** What Save calls it, e.g. "Czardas - Violin 1.pdf" (partFileName). */
  fileName: string;
  /** One line under the header, e.g. "Saved copy: a newer one is up". */
  note?: string;
  /** The button that opened it, which takes focus back on close. */
  opener?: HTMLElement;
  onClose: () => void;
}) {
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [page, setPage] = useState(1);
  /** 'app': pdf.js itself did not load. 'part': pdf.js could not open this part. */
  const [failed, setFailed] = useState<null | 'app' | 'part'>(null);
  const [attempt, setAttempt] = useState(0);
  const [box, setBox] = useState<Box>({ w: 0, h: 0 });
  const [zoom, setZoom] = useState(1);
  const zoomed = zoom > 1;
  const [hint] = useState(firstOpen);
  useEffect(() => { if (hint) try { localStorage.setItem(HINT_KEY, '1'); } catch { /* private mode */ } }, [hint]);
  const [printWord] = useState(() => (sharesInstead() ? 'Share' : 'Print'));
  const [saves] = useState(canSave);
  const areaRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  /** The page's size at scale 1 once drawn, the zoom shown this moment
   *  (ahead of `zoom` during a pinch), and where a turn lands. */
  const pageSize = useRef<Size | null>(null);
  const live = useRef(1);
  const landAt = useRef<'top' | 'bottom' | null>(null);
  const pointers = useRef(new Map<number, Pt>());
  const gesture = useRef<Gesture | null>(null);
  const lastTap = useRef<{ t: number; at: Pt } | null>(null);
  /** When a finger or the mouse last lifted off the page (its click is that same tap). */
  const lastUp = useRef(-Infinity);
  const pages = doc?.numPages ?? 0;
  // Escape and Back close and Tab stays inside. Close takes focus, once.
  const panel = useModalA11y<HTMLDivElement>(onClose, true, { closeOnBack: true });
  useEffect(() => { closeRef.current?.focus(); }, []);
  // On close the hook returns focus to whatever had it when the reader
  // opened, and after a tap on an iPhone that is <body> (a tap does not focus
  // a button). The part's button takes it back instead: this cleanup runs
  // after the hook's, and the page is no longer inert by then.
  useEffect(() => () => { opener?.focus({ preventScroll: true }); }, [opener]);

  // Load. pdf.js comes in here, so a phone that cannot load or run it gets
  // the message below, not the crash screen. It takes the buffer to its
  // worker, so it gets a copy.
  useEffect(() => {
    let dead = false;
    let task: { destroy(): Promise<void> } | null = null;
    import('pdfjs-dist/legacy/build/pdf.mjs')
      .then(({ getDocument, GlobalWorkerOptions }) => {
        if (dead) return;
        GlobalWorkerOptions.workerSrc = workerUrl;
        const loading = getDocument({ data: bytes.slice(), wasmUrl: WASM_URL });
        task = loading;
        return loading.promise.then(d => { if (!dead) setDoc(d); }, () => { if (!dead) setFailed('part'); });
      }, () => { if (!dead) setFailed('app'); })
      .catch(() => { if (!dead) setFailed('part'); });
    return () => { dead = true; void task?.destroy(); };
  }, [bytes, attempt]);

  // Keep the screen awake while the part is open. The browser drops the lock
  // whenever the app is hidden, so take it again on return. Absent or refused
  // (older iPhones in a Home Screen app before iOS 18.4): the screen dims as usual.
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

  useEffect(() => {
    const el = areaRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setBox({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const turnTo = (n: number, land: 'top' | 'bottom' = 'top') => {
    const to = Math.min(Math.max(1, n), Math.max(1, pages));
    if (to === page) return;
    landAt.current = land;
    setPage(to);
  };
  /** Forward or back by a screen: down (up) the page while more of it is there, then the next (previous) page. */
  const step = (by: 1 | -1) => {
    const a = areaRef.current;
    const room = !a ? 0 : by > 0 ? a.scrollHeight - a.clientHeight - a.scrollTop : a.scrollTop;
    if (a && room > 1) a.scrollTop += by * Math.min(room, Math.round(a.clientHeight * 0.85));
    else turnTo(page + by, by > 0 ? 'top' : 'bottom');
  };

  const onKey = useEffectEvent((e: KeyboardEvent) => {
    // Cmd/Ctrl+P prints the part itself, not the screen.
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'p') { e.preventDefault(); void printOrShare(asFile(bytes, fileName)); return; }
    // Space on a focused button presses that button. Not on Close: focus
    // starts there, and a page-turn pedal that sends Space must never shut the part.
    if (e.key === ' ' && e.target instanceof Element && e.target !== closeRef.current && e.target.closest('button, a, input, select, textarea')) return;
    if (['ArrowRight', 'PageDown', ' '].includes(e.key)) { e.preventDefault(); step(1); }
    else if (['ArrowLeft', 'PageUp'].includes(e.key)) { e.preventDefault(); step(-1); }
    else if (e.key === 'Home') { e.preventDefault(); turnTo(1); }
    else if (e.key === 'End') { e.preventDefault(); turnTo(pages); }
  });
  useEffect(() => {
    const listen = (e: KeyboardEvent) => onKey(e);
    window.addEventListener('keydown', listen);
    return () => window.removeEventListener('keydown', listen);
  }, []);

  // Draw the page on screen at the current zoom, off screen first, so a turn
  // or a zoom never flashes white. Sharp at any zoom, within what an iPhone
  // will draw; one page only. Each page lets go of what pdf.js kept for it
  // once its drawing settles, so turning and zooming do not pile it up.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!doc || !canvas || !box.w || !box.h) return;
    let task: RenderTask | null = null;
    let dead = false;
    const off = document.createElement('canvas');
    void doc.getPage(page).then(p => {
      if (dead) { p.cleanup(); return; }
      const base = p.getViewport({ scale: 1 });
      pageSize.current = { width: base.width, height: base.height };
      const scale = fitScale(base, box) * zoom;
      const px = Math.min(scale * (window.devicePixelRatio || 1), MAX_CANVAS_EDGE / Math.max(base.width, base.height));
      const vp = p.getViewport({ scale: px });
      off.width = Math.floor(vp.width);
      off.height = Math.floor(vp.height);
      task = p.render({ canvas: off, viewport: vp });
      return task.promise.then(() => {
        if (dead) return;
        canvas.width = off.width;
        canvas.height = off.height;
        canvas.getContext('2d')?.drawImage(off, 0, 0);
        if (gesture.current?.kind === 'pinch') return; // the pinch lays the page out until it ends
        canvas.style.width = `${Math.floor(base.width * scale)}px`;
        canvas.style.height = `${Math.floor(base.height * scale)}px`;
        live.current = zoom;
        const a = areaRef.current;
        const at = landAt.current;
        landAt.current = null;
        if (a && at) { a.scrollLeft = 0; a.scrollTop = at === 'bottom' ? a.scrollHeight : 0; }
      }).finally(() => { p.cleanup(); });
    }).catch(() => { /* cancelled by a newer turn or zoom */ }).finally(() => { off.width = off.height = 0; });
    return () => { dead = true; task?.cancel(); };
  }, [doc, page, box, zoom]);

  /** Lay the page out at zoom `z` at once (the drawn page stretches until the
   *  sharp one lands), with the point that was under `from` at zoom `was`,
   *  scrolled to `scroll`, now under `to`. Points are in the page area. */
  const lay = (z: number, was: number, scroll: { left: number; top: number }, from: Pt, to: Pt) => {
    const a = areaRef.current, c = canvasRef.current, pg = pageSize.current;
    live.current = z;
    if (!a || !c || !pg) return;
    const f = fitScale(pg, box);
    const size = (zz: number) => ({ w: Math.floor(pg.width * f * zz), h: Math.floor(pg.height * f * zz) });
    const [o, n] = [size(was), size(z)];
    // Smaller than the area, the page sits in the middle (margin: auto).
    const gap = (room: number, len: number) => Math.max(0, (room - len) / 2);
    c.style.width = `${n.w}px`;
    c.style.height = `${n.h}px`;
    const k = z / was;
    a.scrollLeft = (scroll.left + from.x - gap(a.clientWidth, o.w)) * k + gap(a.clientWidth, n.w) - to.x;
    a.scrollTop = (scroll.top + from.y - gap(a.clientHeight, o.h)) * k + gap(a.clientHeight, n.h) - to.y;
  };
  /** Zoom to `z` (1 to 3) around a point of the area, its middle by default. */
  const zoomAt = (z: number, at?: Pt) => {
    const a = areaRef.current;
    const p = at ?? { x: (a?.clientWidth ?? 0) / 2, y: (a?.clientHeight ?? 0) / 2 };
    const to = clampZoom(z);
    lay(to, live.current, { left: a?.scrollLeft ?? 0, top: a?.scrollTop ?? 0 }, p, p);
    setZoom(to);
  };

  // Gestures, by hand (touch-action: none): one finger taps, swipes or moves
  // the page; two pinch. The page holds each pointer until it lifts, even off
  // the page, so a finger that lifts over the header still ends its gesture.
  // Only with a part open: the message's buttons get their clicks as usual.
  const local = (e: ReactPointerEvent): Pt => {
    const r = areaRef.current?.getBoundingClientRect();
    return { x: e.clientX - (r?.left ?? 0), y: e.clientY - (r?.top ?? 0) };
  };
  const down = (e: ReactPointerEvent) => {
    if (e.button !== 0 || !doc) return;
    // The first finger of a new touch (or the mouse) starts afresh.
    if (e.isPrimary) pointers.current.clear();
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* the pointer is already gone */ }
    const p = local(e);
    pointers.current.set(e.pointerId, p);
    const a = areaRef.current;
    const scroll = { left: a?.scrollLeft ?? 0, top: a?.scrollTop ?? 0 };
    if (pointers.current.size === 1) {
      gesture.current = { kind: 'one', at: p, ...scroll, moved: false };
    } else if (pointers.current.size === 2) {
      const [m, n] = [...pointers.current.values()];
      gesture.current = { kind: 'pinch', d0: dist(m, n) || 1, z0: live.current, m0: mid(m, n), ...scroll };
      lastTap.current = null;
    }
  };
  const move = (e: ReactPointerEvent) => {
    if (!pointers.current.has(e.pointerId)) return;
    const p = local(e);
    pointers.current.set(e.pointerId, p);
    const g = gesture.current;
    const a = areaRef.current;
    if (!g || !a) return;
    if (g.kind === 'pinch') {
      const [m, n] = [...pointers.current.values()];
      if (n) lay(Math.min(Math.max(g.z0 * dist(m, n) / g.d0, 1), MAX_ZOOM), g.z0, g, g.m0, mid(m, n));
      return;
    }
    const dx = p.x - g.at.x, dy = p.y - g.at.y;
    if (!g.moved && Math.hypot(dx, dy) > MOVED_PX) g.moved = true;
    // A drag moves whatever does not fit: a zoomed page, or one read by scrolling down.
    if (g.moved) { a.scrollLeft = g.left - dx; a.scrollTop = g.top - dy; }
  };
  /** A pointer lifts, is cancelled, or the page loses hold of it: only a lift taps or swipes. */
  const end = (e: ReactPointerEvent) => {
    if (!pointers.current.delete(e.pointerId)) return;
    if (e.type === 'pointerup') lastUp.current = e.timeStamp;
    const g = gesture.current;
    if (g?.kind === 'pinch') {
      // The pinch keeps the gesture until every finger is up: one left down neither moves nor taps.
      if (pointers.current.size === 1) zoomAt(live.current);
      if (!pointers.current.size) gesture.current = null;
      return;
    }
    gesture.current = null;
    if (g?.kind !== 'one' || e.type !== 'pointerup') return;
    const p = local(e);
    const dx = p.x - g.at.x, dy = p.y - g.at.y;
    // Swipes turn only while the page is not zoomed.
    if (!zoomed && Math.abs(dx) > SWIPE_PX && Math.abs(dx) > Math.abs(dy)) {
      turnTo(page + (dx < 0 ? 1 : -1));
      return;
    }
    if (g.moved) return;
    // A tap on the left or right third turns, while not zoomed. Read here, by
    // where it lands: under the page's hold the click may not reach the side
    // buttons, which stay for the keyboard and screen readers (`press`).
    const w = areaRef.current?.clientWidth ?? 0;
    const by = zoomed ? 0 : p.x < w / 3 ? -1 : p.x > (w * 2) / 3 ? 1 : 0;
    if (by) { lastTap.current = null; step(by); return; }
    // Double tap: in the middle third, zoom in there; zoomed, anywhere fits the page again.
    const last = lastTap.current;
    if (last && e.timeStamp - last.t < DOUBLE_TAP_MS && dist(last.at, p) < 30) {
      lastTap.current = null;
      zoomAt(zoomed ? 1 : 2, p);
    } else lastTap.current = { t: e.timeStamp, at: p };
  };
  // The side buttons, pressed by a key or a screen reader. A click that
  // follows a finger or the mouse lifting is that tap, which `end` has read.
  const press = (e: React.MouseEvent, by: 1 | -1) => { if (e.timeStamp - lastUp.current > CLICK_AFTER_UP_MS) step(by); };

  const goTo = () => {
    const n = Number(window.prompt(`Go to page (1 to ${pages})`, String(page)));
    if (Number.isInteger(n) && n >= 1 && n <= pages) turnTo(n);
  };
  // pdf.js that did not load stays failed for the life of the page: reload the app.
  const retry = () => { if (failed === 'app') location.reload(); else { setFailed(null); setAttempt(n => n + 1); } };
  const action: React.CSSProperties = { minHeight: 44, minWidth: 44, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6, padding: '0 12px', fontSize: 'var(--m-15)', fontWeight: 700 };

  const side: React.CSSProperties = { position: 'absolute', top: 0, bottom: 0, width: '33.34%', background: 'transparent', border: 0, padding: 0, cursor: 'pointer' };

  return (
    // Its box is a class (member.css), not an inline style: opening and
    // closing melt through the page dissolve (OVERLAY in hub2Dissolve.ts),
    // which melts a COPY whose inline style it replaces with a position.
    <div ref={panel} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} className="dir-part-reader">
      <header style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '0 8px', minHeight: 48, borderBottom: '1px solid var(--dir-border)' }}>
        {/* data-autofocus: the reader opens hidden under its melt, where the
            focus below cannot land; the dissolve focuses this once it shows. */}
        <button ref={closeRef} data-autofocus onClick={onClose} aria-label="Close the part" title="Close"
          style={{ minWidth: 44, minHeight: 44, display: 'grid', placeItems: 'center', background: 'transparent', border: 0, borderRadius: 8, color: 'inherit', cursor: 'pointer' }}>
          <X size={22} />
        </button>
        {/* Two lines, so the part's name is never cut off */}
        <div className="dir-part-reader-title">{title}</div>
        {/* Under 480px the two keep their icons and names only for screen readers. */}
        {saves && <button className="dir-tool-btn" style={action} onClick={() => { void savePart(asFile(bytes, fileName)); }} aria-label="Save" title="Save to this device, Files or forScore">
          <Download size={18} aria-hidden /> <span className="dir-part-reader-word">Save</span>
        </button>}
        <button className="dir-tool-btn" style={action} onClick={() => { void printOrShare(asFile(bytes, fileName)); }} aria-label={printWord} title={printWord}>
          {printWord === 'Share' ? <Share size={18} aria-hidden /> : <Printer size={18} aria-hidden />} <span className="dir-part-reader-word">{printWord}</span>
        </button>
      </header>
      {note && <p className="dir-part-reader-note">{note}</p>}
      {hint && <p className="dir-part-reader-hint">Tap the right side to turn the page, the left side to go back. Pinch, or double-tap the middle, to zoom.</p>}
      <div className="dir-part-reader-stage" onPointerDown={down} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end}>
        <div ref={areaRef} className="dir-part-reader-area">
          {failed ? (
            <div className="dir-part-reader-failed">
              <p>
                This part will not open here. {failed === 'app' ? 'Try again reloads the app, then open the part again.' : 'Try again.'}
                {saves && ' Or save it and open it in Files or forScore.'}
              </p>
              <div>
                <button type="button" className="dir-tool-btn" style={action} onClick={retry}>Try again</button>
                {saves && <button type="button" className="dir-tool-btn" style={action} onClick={() => { void savePart(asFile(bytes, fileName)); }}>
                  <Download size={18} aria-hidden /> Save
                </button>}
              </div>
            </div>
          ) : !doc ? <p style={{ margin: 'auto', padding: 16, color: 'var(--dir-text-muted)' }}>Opening…</p>
            : <canvas ref={canvasRef} width={0} height={0} role="img" aria-label={`${title}, page ${page} of ${pages}`} />}
        </div>
        {doc && !zoomed && <>
          <button data-side style={{ ...side, left: 0 }} onClick={e => press(e, -1)} aria-label="Previous page" aria-disabled={page <= 1} />
          <button data-side style={{ ...side, right: 0 }} onClick={e => press(e, 1)} aria-label="Next page" aria-disabled={page >= pages} />
        </>}
      </div>
      <div className="dir-part-reader-foot">
        <span className="dir-sr" aria-live="polite">{pages ? `Page ${page} of ${pages}` : ''}</span>
        {pages ? (<>
          <button type="button" className="dir-part-reader-zoom" onClick={() => zoomAt(zoom / ZOOM_STEP)} disabled={!zoomed} aria-label="Zoom out" title="Zoom out">
            <ZoomOut size={20} aria-hidden />
          </button>
          <button type="button" onClick={goTo} aria-label={`Page ${page} of ${pages}. Go to a page`} title="Go to a page">
            {page}<span style={{ color: 'var(--dir-text-muted)', fontWeight: 600 }}> / {pages}</span>
          </button>
          <button type="button" className="dir-part-reader-zoom" onClick={() => zoomAt(zoom * ZOOM_STEP)} disabled={zoom >= MAX_ZOOM} aria-label="Zoom in" title="Zoom in">
            <ZoomIn size={20} aria-hidden />
          </button>
        </>) : ' '}
      </div>
    </div>
  );
}
