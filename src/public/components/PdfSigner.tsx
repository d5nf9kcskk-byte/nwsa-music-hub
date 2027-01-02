import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { Type, PenLine, CalendarDays, ZoomIn, ZoomOut, X, Minus, Plus, Move } from 'lucide-react';
import { getDocument, GlobalWorkerOptions, type PDFDocumentProxy, type RenderTask } from 'pdfjs-dist/legacy/build/pdf.mjs';
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import { fitText, LINE_GAP, LINE_HEIGHT, markWidth, type InkMark, type PdfMark, type TextMark } from '../../shared/pdfStamp';
import { t, useLang } from '../../shared/i18n';
import './pdfSigner.css';

/**
 * The official PDF on screen, for a family to fill in, sign and date ON THE
 * PAGE (#sign-pdf) — the district's own form, not the Hub's questions about
 * it. Pick a tool, tap the page where it goes: Text opens a box to type in,
 * Signature opens a pad to sign with a finger, Date drops today's date.
 * Every mark can be moved, resized and removed until Send.
 *
 * Marks are kept in PDF POINTS (see pdfStamp.ts), never in screen pixels, so
 * zooming or turning the phone sideways never moves anything on the page.
 *
 * The legacy pdf.js build on purpose: the modern one needs a newer Safari
 * than plenty of parents' phones have.
 */

GlobalWorkerOptions.workerSrc = workerUrl;

type Tool = 'text' | 'sign' | 'date';
interface PageSize { w: number; h: number }

const TEXT_SIZE = 9;
const ZOOMS = [1, 1.5, 2, 3];
/** The four buttons over a mark (pdfSigner.css), which stay on the paper. */
const MARK_BAR = 146;
/** iOS refuses canvases much past ~16M pixels; stay well under. */
const MAX_CANVAS_EDGE = 4096;

/** Helvetica width on screen, for the same shrink-to-fit the stamp does. */
let measureCtx: CanvasRenderingContext2D | null = null;
function measure(text: string, size: number): number {
  measureCtx ??= document.createElement('canvas').getContext('2d');
  if (!measureCtx) return 0;
  measureCtx.font = `${size}px Helvetica, Arial, sans-serif`;
  return measureCtx.measureText(text).width;
}

let nextId = 0;
const newId = () => `m${Date.now().toString(36)}${(nextId++).toString(36)}`;

function todayLabel(): string {
  const d = new Date();
  return `${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}/${d.getFullYear()}`;
}

export default function PdfSigner({ bytes, marks, onMarks, fixed = [] }: {
  bytes: Uint8Array;
  /** Text the Hub fills in from the family's answers (name, ID, grade) —
   *  shown where it will print, but edited in the questions, not here. */
  fixed?: PdfMark[];
  marks: PdfMark[];
  onMarks: (next: PdfMark[]) => void;
}) {
  useLang(); // re-render when the EN|ES toggle flips
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [sizes, setSizes] = useState<PageSize[]>([]);
  const [loadError, setLoadError] = useState(false);
  const [tool, setTool] = useState<Tool>('text');
  const [zoomIdx, setZoomIdx] = useState(0);
  const [width, setWidth] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  /** Just placed a signature: the date goes next, beside it. */
  const [justSigned, setJustSigned] = useState(false);
  /** Where a new signature goes once the pad is done. */
  const [padAt, setPadAt] = useState<{ page: number; x: number; y: number } | null>(null);
  const padClosed = useRef(0);
  const scrollRef = useRef<HTMLDivElement>(null);
  const canvases = useRef<(HTMLCanvasElement | null)[]>([]);

  // Load once. pdf.js hands the buffer to its worker (detaching it), so it
  // gets a copy — the caller still needs the original to stamp.
  useEffect(() => {
    let dead = false;
    const task = getDocument({ data: bytes.slice() });
    task.promise.then(async d => {
      const out: PageSize[] = [];
      for (let i = 1; i <= d.numPages; i++) {
        const vp = (await d.getPage(i)).getViewport({ scale: 1 });
        out.push({ w: vp.width, h: vp.height });
      }
      if (dead) return;
      setDoc(d);
      setSizes(out);
    }).catch(() => { if (!dead) setLoadError(true); });
    return () => { dead = true; void task.destroy(); };
  }, [bytes]);

  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    setWidth(el.clientWidth);
    return () => ro.disconnect();
  }, []);

  const maxW = Math.max(1, ...sizes.map(s => s.w));
  const scale = width > 0 ? (width / maxW) * ZOOMS[zoomIdx] : 0;

  useEffect(() => {
    if (!doc || !scale) return;
    const dpr = window.devicePixelRatio || 1;
    const tasks: RenderTask[] = [];
    let dead = false;
    void (async () => {
      for (let i = 0; i < doc.numPages; i++) {
        const canvas = canvases.current[i];
        if (!canvas || dead) continue;
        const page = await doc.getPage(i + 1);
        const base = page.getViewport({ scale: 1 });
        const px = Math.min(scale * dpr, MAX_CANVAS_EDGE / Math.max(base.width, base.height));
        const vp = page.getViewport({ scale: px });
        canvas.width = Math.floor(vp.width);
        canvas.height = Math.floor(vp.height);
        const task = page.render({ canvas, viewport: vp });
        tasks.push(task);
        await task.promise.catch(() => { /* cancelled by a newer zoom */ });
      }
    })();
    return () => { dead = true; tasks.forEach(t => t.cancel()); };
  }, [doc, scale]);

  function update(id: string, patch: Partial<TextMark> | Partial<InkMark>) {
    onMarks(marks.map(m => (m.id === id ? { ...m, ...patch } as PdfMark : m)));
  }
  function remove(id: string) {
    onMarks(marks.filter(m => m.id !== id));
    setSelected(null);
  }

  function tapPage(e: React.MouseEvent<HTMLDivElement>, page: number) {
    if (e.target !== e.currentTarget) return;
    // The second half of a double tap on the pad's button lands here, and
    // wrote a stray date on the paper under it.
    if (Date.now() - padClosed.current < 500) return;
    // A tap on empty paper while something is selected just puts it down —
    // otherwise every "I'm done with that box" would plant a new one. An
    // empty text box is dropped on the way.
    if (selected) {
      const m = marks.find(x => x.id === selected);
      if (m?.kind === 'text' && !m.text.trim()) onMarks(marks.filter(x => x.id !== selected));
      setSelected(null);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    // Measured from the paper itself, not `scale`: the Aa menu's larger text
    // zooms the whole page, and a tap comes in zoomed pixels (TextSize.tsx).
    const perPoint = rect.width / sizes[page].w;
    const x = (e.clientX - rect.left) / perPoint;
    const y = (e.clientY - rect.top) / perPoint;
    if (tool === 'sign') { setPadAt({ page, x, y }); return; }
    const m: TextMark = {
      kind: 'text', id: newId(), page, size: TEXT_SIZE,
      // The tap is the middle of the line being written on.
      x, y: y - (TEXT_SIZE * LINE_HEIGHT) / 2,
      text: tool === 'date' ? todayLabel() : '',
    };
    onMarks([...marks, m]);
    setSelected(m.id);
    setJustSigned(false);
  }

  function placeSignature(png: string, aspect: number) {
    if (!padAt) return;
    // Small enough to sit on its own line, clear of the words above and the
    // DATE beside it; Bigger is one tap away.
    let w = 110;
    let h = w * aspect;
    if (h > 22) { h = 22; w = h / aspect; }
    // The tap is the signature LINE: the ink sits on it, not centred over it.
    padClosed.current = Date.now();
    const m: InkMark = { kind: 'ink', id: newId(), page: padAt.page, x: padAt.x, y: padAt.y + 4 - h, w, h, png };
    onMarks([...marks, m]);
    // Signature first, then its date (director's order, 2026-10-01): hand
    // over to the Date tool with nothing selected, so the very next tap on
    // the date line places the date instead of just putting the ink down.
    setSelected(null);
    setPadAt(null);
    setTool('date');
    setJustSigned(true);
  }

  /** Drag a mark by its move handle (or a signature by itself). */
  function startDrag(e: ReactPointerEvent, m: PdfMark) {
    e.preventDefault();
    e.stopPropagation();
    setSelected(m.id);
    const sx = e.clientX, sy = e.clientY, ox = m.x, oy = m.y;
    const perPoint = e.currentTarget.closest('.pub-pdf-layer')!.getBoundingClientRect().width / sizes[m.page].w;
    const move = (ev: PointerEvent) => update(m.id, { x: ox + (ev.clientX - sx) / perPoint, y: oy + (ev.clientY - sy) / perPoint });
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  }

  function resize(m: PdfMark, factor: number) {
    if (m.kind === 'text') update(m.id, { size: Math.min(24, Math.max(6, Math.round(m.size * factor * 2) / 2)) });
    else update(m.id, { w: m.w * factor, h: m.h * factor });
  }

  if (loadError) return <div className="pub-absence-error">⚠ {t('pdf.cantOpen')}</div>;

  return (
    <div className="pub-pdf">
      <div className="pub-pdf-tools" role="toolbar" aria-label={t('pdf.toolbar')}>
        {([
          ['text', <Type size={16} key="i" />, 'pdf.text'],
          ['sign', <PenLine size={16} key="i" />, 'pdf.sign'],
          ['date', <CalendarDays size={16} key="i" />, 'abs.date'],
        ] as const).map(([id, icon, label]) => (
          <button key={id} type="button" aria-pressed={tool === id}
            className={`pub-pdf-tool ${tool === id ? 'active' : ''}`}
            onClick={() => { setTool(id); setSelected(null); setJustSigned(false); }}>
            {icon} {t(label)}
          </button>
        ))}
        <span className="pub-pdf-zoom">
          <button type="button" className="pub-pdf-tool" aria-label={t('pdf.zoomOut')} disabled={zoomIdx === 0}
            onClick={() => setZoomIdx(i => Math.max(0, i - 1))}><ZoomOut size={16} /></button>
          <button type="button" className="pub-pdf-tool" aria-label={t('pdf.zoomIn')} disabled={zoomIdx === ZOOMS.length - 1}
            onClick={() => setZoomIdx(i => Math.min(ZOOMS.length - 1, i + 1))}><ZoomIn size={16} /></button>
        </span>
      </div>
      <p className="pub-pdf-hint">
        {tool === 'text' && t('pdf.hint.text')}
        {tool === 'sign' && t('pdf.hint.sign')}
        {tool === 'date' && (justSigned
          ? t('pdf.hint.dateNext')
          : t('pdf.hint.date'))}
        {' '}{t('pdf.hint.general')}
      </p>

      <div className="pub-pdf-scroll" ref={scrollRef}>
        {!doc && <div className="pub-signup-loading">{t('su.opening')}</div>}
        {doc && scale > 0 && sizes.map((s, i) => (
          <div key={i} className="pub-pdf-page" style={{ width: s.w * scale, height: s.h * scale }}>
            <canvas ref={el => { canvases.current[i] = el; }} className="pub-pdf-canvas" aria-label={t('pdf.page', { n: i + 1 })} />
            <div className="pub-pdf-layer" onClick={e => tapPage(e, i)}>
              {fixed.filter((m): m is TextMark => m.page === i && m.kind === 'text').map(m => {
                // Shrunk and turned on screen exactly as the stamp will do it.
                const { size, lines } = fitText(m.text, m.size, markWidth(m, s.w), measure);
                return lines.map((line, n) => (
                  <span key={`${m.id}-${n}`} className="pub-pdf-fixed" style={{
                    left: m.x * scale, top: (m.y - (lines.length - 1 - n) * size * LINE_GAP) * scale,
                    fontSize: size * scale,
                    lineHeight: `${m.size * LINE_HEIGHT * scale}px`,
                  }}>{line}</span>
                ));
              })}
              {marks.filter(m => m.page === i).map(m => (
                <MarkView key={m.id} mark={m} scale={scale} pageWidth={s.w} selected={selected === m.id}
                  onSelect={() => setSelected(m.id)}
                  onText={text => update(m.id, { text })}
                  onDrag={e => startDrag(e, m)}
                  onResize={f => resize(m, f)}
                  onRemove={() => remove(m.id)} />
              ))}
            </div>
          </div>
        ))}
      </div>

      {padAt && <SignaturePad onCancel={() => { padClosed.current = Date.now(); setPadAt(null); }} onDone={placeSignature} />}
    </div>
  );
}

function MarkView({ mark: m, scale, pageWidth, selected, onSelect, onText, onDrag, onResize, onRemove }: {
  mark: PdfMark; scale: number; pageWidth: number; selected: boolean;
  onSelect: () => void; onText: (t: string) => void; onDrag: (e: ReactPointerEvent) => void;
  onResize: (factor: number) => void; onRemove: () => void;
}) {
  useLang(); // re-render when the EN|ES toggle flips
  const style = { left: m.x * scale, top: m.y * scale };
  const size = m.kind === 'text' ? fitText(m.text, m.size, markWidth(m, pageWidth), measure).size : 0;
  return (
    <div className={`pub-pdf-mark ${selected ? 'selected' : ''}`} style={style}>
      {selected && (
        <div className="pub-pdf-mark-bar" style={{ left: Math.min(0, (pageWidth - m.x) * scale - MARK_BAR) }} onClick={e => e.stopPropagation()}>
          <button type="button" aria-label={t('pdf.move')} className="pub-pdf-mark-btn pub-pdf-move" onPointerDown={onDrag}><Move size={14} /></button>
          <button type="button" aria-label={t('pdf.smaller')} className="pub-pdf-mark-btn" onClick={() => onResize(0.85)}><Minus size={14} /></button>
          <button type="button" aria-label={t('pdf.bigger')} className="pub-pdf-mark-btn" onClick={() => onResize(1.18)}><Plus size={14} /></button>
          <button type="button" aria-label={t('pdf.remove')} className="pub-pdf-mark-btn" onClick={onRemove}><X size={14} /></button>
        </div>
      )}
      {m.kind === 'text' ? (
        <input
          className="pub-pdf-text"
          value={m.text}
          autoFocus={selected && !m.text}
          maxLength={100}
          onFocus={onSelect}
          onChange={e => onText(e.target.value)}
          aria-label={t('pdf.textAria')}
          style={{
            fontSize: size * scale,
            height: m.size * LINE_HEIGHT * scale,
            lineHeight: `${m.size * LINE_HEIGHT * scale}px`,
            // Helvetica runs ~0.55em a letter, capitals wider; err roomy so
            // the last letter is never clipped while it is being typed.
            width: `${Math.max(3, m.text.length * 0.62 + 1.2)}em`,
            maxWidth: (pageWidth - m.x) * scale,
          }}
        />
      ) : (
        <img className="pub-pdf-ink" src={m.png} alt={t('pdf.sign')} draggable={false}
          style={{ width: m.w * scale, height: m.h * scale }}
          onPointerDown={onDrag} />
      )}
    </div>
  );
}

/** Where a finger is on the pad, in the pad's own pixels (the Aa menu zooms the page, not them). */
function penAt(e: ReactPointerEvent<HTMLCanvasElement>): [number, number] {
  const c = e.currentTarget, r = c.getBoundingClientRect(), zoom = r.width / c.offsetWidth;
  return [(e.clientX - r.left) / zoom, (e.clientY - r.top) / zoom];
}

/**
 * A finger (or mouse) signature, trimmed to the ink. A <dialog> opened with
 * showModal(), so it lies over the whole screen: the cards are glass
 * (backdrop-filter), and inside one `position: fixed` means "fixed to the
 * card", which opened the pad far off the screen.
 */
function SignaturePad({ onCancel, onDone }: { onCancel: () => void; onDone: (png: string, aspect: number) => void }) {
  useLang(); // re-render when the EN|ES toggle flips
  const box = useRef<HTMLDialogElement>(null);
  const ref = useRef<HTMLCanvasElement>(null);
  const [inked, setInked] = useState(false);

  useLayoutEffect(() => {
    const c = ref.current;
    if (!c) return;
    if (!box.current!.open) box.current!.showModal(); // first: the pad has no size until it shows
    const dpr = window.devicePixelRatio || 1;
    c.width = c.clientWidth * dpr;
    c.height = c.clientHeight * dpr;
    const ctx = c.getContext('2d')!;
    ctx.scale(dpr, dpr);
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#0b1f66';
  }, []);

  function down(e: ReactPointerEvent<HTMLCanvasElement>) {
    const c = e.currentTarget;
    c.setPointerCapture(e.pointerId);
    const ctx = c.getContext('2d')!;
    const [x, y] = penAt(e);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 0.1, y + 0.1);
    ctx.stroke();
    setInked(true);
  }
  function move(e: ReactPointerEvent<HTMLCanvasElement>) {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    const ctx = e.currentTarget.getContext('2d')!;
    ctx.lineTo(...penAt(e));
    ctx.stroke();
  }
  function clear() {
    const c = ref.current!;
    c.getContext('2d')!.clearRect(0, 0, c.width, c.height);
    setInked(false);
  }
  function done() {
    const c = ref.current!;
    const ctx = c.getContext('2d')!;
    const { data, width, height } = ctx.getImageData(0, 0, c.width, c.height);
    let x0 = width, y0 = height, x1 = -1, y1 = -1;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (data[(y * width + x) * 4 + 3] > 0) {
          if (x < x0) x0 = x; if (x > x1) x1 = x;
          if (y < y0) y0 = y; if (y > y1) y1 = y;
        }
      }
    }
    if (x1 < 0) return;
    const pad = 4;
    x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad);
    x1 = Math.min(width - 1, x1 + pad); y1 = Math.min(height - 1, y1 + pad);
    const out = document.createElement('canvas');
    out.width = x1 - x0 + 1;
    out.height = y1 - y0 + 1;
    out.getContext('2d')!.drawImage(c, x0, y0, out.width, out.height, 0, 0, out.width, out.height);
    onDone(out.toDataURL('image/png'), out.height / out.width);
  }

  return (
    <dialog ref={box} className="pub-pdf-pad-back" aria-label={t('pdf.padAria')} onCancel={onCancel}>
      <div className="pub-pdf-pad">
        <div className="pub-pdf-pad-title">{t('pdf.padTitle')}</div>
        <canvas ref={ref} className="pub-pdf-pad-canvas"
          onPointerDown={down} onPointerMove={move} />
        <div className="pub-pdf-pad-line" aria-hidden="true" />
        <div className="pub-pdf-pad-row">
          <button type="button" className="pub-pdf-btn" onClick={onCancel}>{t('pdf.cancel')}</button>
          <button type="button" className="pub-pdf-btn" onClick={clear} disabled={!inked}>{t('pdf.clear')}</button>
          <button type="button" className="pub-pdf-btn primary" onClick={done} disabled={!inked}>{t('pdf.use')}</button>
        </div>
      </div>
    </dialog>
  );
}
