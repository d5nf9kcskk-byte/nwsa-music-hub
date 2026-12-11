import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { X, Download, Printer, Share } from 'lucide-react';
import { getDocument, GlobalWorkerOptions, type PDFDocumentProxy, type RenderTask } from 'pdfjs-dist/legacy/build/pdf.mjs';
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import { useModalA11y } from '../../shared/useModalA11y';
import { detectPlatform } from '../../public/platform';

/**
 * A player's part on screen (#parts-reader, personnel orgs only). One page at
 * a time, fitted to the screen. Turn with the left or right third of the page
 * (tap), a swipe, the arrow / Page keys (a page-turn pedal sends these), and
 * the screen stays awake while it is open.
 *
 * In the app, never a link to the PDF: an iPhone Home Screen app that opens a
 * PDF natively can leave the player with no way back (WebKit bug 290847).
 * Page turns are NOT animated on purpose: they happen constantly. Home and
 * End go to the first and last page, and the page count takes a page number.
 * Back, Escape and Close all close it; Tab stays inside while it is open.
 * The legacy pdf.js build, as PdfSigner: older Safari on players' phones.
 */

GlobalWorkerOptions.workerSrc = workerUrl;

/**
 * pdf.js's own decoders for SCANNED parts (fax-style CCITT, JBIG2, JPEG 2000),
 * shipped and precached by vite.config.ts (`pdfjsWasm`). Without them a scan
 * draws as a white page with no error. pdf.js adds the file name.
 */
const WASM_URL = new URL(`${import.meta.env.BASE_URL}assets/pdfjs-wasm/`, document.baseURI).href;

/** iOS refuses canvases much past ~16M pixels; stay well under (as PdfSigner). */
const MAX_CANVAS_EDGE = 4096;
const SWIPE_PX = 50;

/**
 * Save and Print work from the bytes already on the device (offline too):
 * never a download URL or token, the part stays members-only.
 * Phones and tablets get the share sheet (Save to Files, forScore, Print on
 * iOS); `<a download>` on a blob is unreliable in an iPhone Home Screen app.
 * A computer downloads the file, and prints the PDF itself from a hidden frame.
 * Android's share sheet has no Print, so there the button says Share.
 */
const isTouch = () => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
const sharesInstead = () => isTouch() && typeof navigator.canShare === 'function' && detectPlatform() !== 'ios';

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
async function savePart(f: File) { if (!(await sharePart(f))) downloadPart(f); }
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
  const [failed, setFailed] = useState(false);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [hint] = useState(firstOpen);
  useEffect(() => { if (hint) try { localStorage.setItem(HINT_KEY, '1'); } catch { /* private mode */ } }, [hint]);
  const [printWord] = useState(() => (sharesInstead() ? 'Share' : 'Print'));
  const areaRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const swiped = useRef(false);
  const pages = doc?.numPages ?? 0;
  const turn = (by: number) => setPage(p => Math.min(Math.max(1, p + by), Math.max(1, pages)));
  // Escape and Back close and Tab stays inside. Close takes focus, once.
  const panel = useModalA11y<HTMLDivElement>(onClose, true, { closeOnBack: true });
  useEffect(() => { closeRef.current?.focus(); }, []);
  // On close the hook returns focus to whatever had it when the reader
  // opened, and after a tap on an iPhone that is <body> (a tap does not focus
  // a button). The part's button takes it back instead: this cleanup runs
  // after the hook's, and the page is no longer inert by then.
  useEffect(() => () => { opener?.focus({ preventScroll: true }); }, [opener]);

  // Load. pdf.js takes the buffer to its worker, so it gets a copy.
  useEffect(() => {
    let dead = false;
    const task = getDocument({ data: bytes.slice(), wasmUrl: WASM_URL });
    task.promise.then(d => { if (!dead) setDoc(d); }).catch(() => { if (!dead) setFailed(true); });
    return () => { dead = true; void task.destroy(); };
  }, [bytes]);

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

  useEffect(() => {
    const last = Math.max(1, pages);
    const onKey = (e: KeyboardEvent) => {
      // Cmd/Ctrl+P prints the part itself, not the screen.
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'p') { e.preventDefault(); void printOrShare(asFile(bytes, fileName)); return; }
      // Space on a focused button presses that button. Not on Close: focus
      // starts there, and a page-turn pedal that sends Space must never shut the part.
      if (e.key === ' ' && e.target instanceof Element && e.target !== closeRef.current && e.target.closest('button, a, input, select, textarea')) return;
      if (['ArrowRight', 'PageDown', ' '].includes(e.key)) { e.preventDefault(); setPage(p => Math.min(p + 1, last)); }
      else if (['ArrowLeft', 'PageUp'].includes(e.key)) { e.preventDefault(); setPage(p => Math.max(p - 1, 1)); }
      else if (e.key === 'Home') { e.preventDefault(); setPage(1); }
      else if (e.key === 'End') { e.preventDefault(); setPage(last); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [pages, bytes, fileName]);

  // Render the current page to fit the area.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!doc || !canvas || !box.w || !box.h) return;
    let task: RenderTask | null = null;
    let dead = false;
    void doc.getPage(page).then(p => {
      if (dead) return;
      const base = p.getViewport({ scale: 1 });
      const fit = Math.min(box.w / base.width, box.h / base.height);
      const px = Math.min(fit * (window.devicePixelRatio || 1), MAX_CANVAS_EDGE / Math.max(base.width, base.height));
      const vp = p.getViewport({ scale: px });
      canvas.width = Math.floor(vp.width);
      canvas.height = Math.floor(vp.height);
      canvas.style.width = `${Math.floor(base.width * fit)}px`;
      canvas.style.height = `${Math.floor(base.height * fit)}px`;
      task = p.render({ canvas, viewport: vp });
      task.promise.catch(() => { /* cancelled by a newer turn */ });
    });
    return () => { dead = true; task?.cancel(); };
  }, [doc, page, box]);

  const down = (e: ReactPointerEvent) => { swipe.current = { x: e.clientX, y: e.clientY }; swiped.current = false; };
  const up = (e: ReactPointerEvent) => {
    const s = swipe.current;
    swipe.current = null;
    if (!s) return;
    const dx = e.clientX - s.x;
    if (Math.abs(dx) > SWIPE_PX && Math.abs(dx) > Math.abs(e.clientY - s.y)) { swiped.current = true; turn(dx < 0 ? 1 : -1); }
  };
  // A swipe that ends over a tap zone must not turn twice.
  const tap = (by: number) => () => { if (!swiped.current) turn(by); swiped.current = false; };

  const goTo = () => {
    const n = Number(window.prompt(`Go to page (1 to ${pages})`, String(page)));
    if (Number.isInteger(n) && n >= 1 && n <= pages) setPage(n);
  };
  const action: React.CSSProperties = { minHeight: 44, minWidth: 44, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6, padding: '0 12px', fontSize: 'var(--m-15)', fontWeight: 700 };

  const zone: React.CSSProperties = { position: 'absolute', top: 0, bottom: 0, width: '33.34%', background: 'transparent', border: 0, padding: 0, cursor: 'pointer' };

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
        <button className="dir-tool-btn" style={action} onClick={() => { void savePart(asFile(bytes, fileName)); }} aria-label="Save" title="Save to this device, Files or forScore">
          <Download size={18} aria-hidden /> <span className="dir-part-reader-word">Save</span>
        </button>
        <button className="dir-tool-btn" style={action} onClick={() => { void printOrShare(asFile(bytes, fileName)); }} aria-label={printWord} title={printWord}>
          {printWord === 'Share' ? <Share size={18} aria-hidden /> : <Printer size={18} aria-hidden />} <span className="dir-part-reader-word">{printWord}</span>
        </button>
      </header>
      {note && <p className="dir-part-reader-note">{note}</p>}
      {hint && <p className="dir-part-reader-hint">Tap the right side to turn the page, the left side to go back. To zoom, tap Save and open it in Files or forScore.</p>}
      <div ref={areaRef} onPointerDown={down} onPointerUp={up} onPointerCancel={() => { swipe.current = null; }}
        style={{ position: 'relative', flex: 1, minHeight: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', touchAction: 'none', userSelect: 'none', overflow: 'hidden' }}>
        {failed ? <p style={{ padding: 16 }}>This part will not show here. Tap Save to open it in Files or forScore.</p>
          : !doc ? <p style={{ padding: 16, color: 'var(--dir-text-muted)' }}>Opening…</p>
          : <canvas ref={canvasRef} role="img" aria-label={`${title}, page ${page} of ${pages}`} style={{ background: '#fff', boxShadow: '0 0 0 1px var(--dir-border)' }} />}
        {doc && <>
          <button style={{ ...zone, left: 0 }} onClick={tap(-1)} aria-label="Previous page" aria-disabled={page <= 1} />
          <button style={{ ...zone, right: 0 }} onClick={tap(1)} aria-label="Next page" aria-disabled={page >= pages} />
        </>}
      </div>
      <div className="dir-part-reader-foot">
        <span className="dir-sr" aria-live="polite">{pages ? `Page ${page} of ${pages}` : ''}</span>
        {pages ? (
          <button type="button" onClick={goTo} aria-label={`Page ${page} of ${pages}. Go to a page`} title="Go to a page">
            {page}<span style={{ color: 'var(--dir-text-muted)', fontWeight: 600 }}> / {pages}</span>
          </button>
        ) : ' '}
      </div>
    </div>
  );
}
