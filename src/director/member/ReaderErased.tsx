import { memo, useEffect, useRef } from 'react';
import { stampName, swatchOf, decodePts, drawStroke, markBox, reaches, type Spill, type Stroke } from './markings';

/**
 * Erased marks (#reader-longtail, docs/reader-longtail.md): the player's own
 * marks on the page in view that they erased in the last 30 days, each drawn
 * small, with Bring back. Part of the reader's tools. Nothing new is stored:
 * these are the tombstones the marks already keep, and bringing one back is
 * the lifted tombstone, as Undo does it.
 */
export interface ErasedMark { id: string; s: Stroke; spill: Spill; /** The page it was read from, so it goes back there whatever is in view by then. */ path: string; page: number }

const W = 72, H = 48;
/** A dot is not blown up to fill the box: at most this many pixels a PDF point. */
const MAX_SCALE = 3;
/** The most shown at once: a cleared page can hold two thousand, and each is a canvas (an iPad's canvas memory is small). */
const SHOWN = 50;
const TOOL_WORD: Record<Stroke['tool'], string> = { pen: 'Pen', hi: 'Highlighter', st: 'Stamp', tx: 'Text', wo: 'White-out', im: 'Picture' };

const words = (s: Stroke) => (s.tool === 'tx' ? `Text: ${s.s ?? ''}` : s.tool === 'st' && s.g ? `Stamp: ${stampName(s.g)}` : s.tool === 'wo' || s.tool === 'im' ? TOOL_WORD[s.tool] : `${swatchOf(s.tool, s.color).name} ${TOOL_WORD[s.tool].toLowerCase()}`);
/** What a thumbnail draws: every snapshot of the marks makes new objects, and the same mark is not drawn again. */
const drawn = (s: Stroke) => [s.tool, s.color, s.w, s.a, s.g, s.s, s.pts].join('|');
const when = (at: number) => new Date(at).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

/** The mark by itself, fitted to a small box. */
const Thumb = memo(function Thumb({ s }: { s: Stroke }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current, ctx = c?.getContext('2d');
    if (!c || !ctx) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    c.width = W * dpr;
    c.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const xy = decodePts(s.pts);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const all = s.r ? reaches(s) : xy; // a turned picture, whole
    for (let i = 0; i + 1 < all.length; i += 2) { x0 = Math.min(x0, all[i]); x1 = Math.max(x1, all[i]); y0 = Math.min(y0, all[i + 1]); y1 = Math.max(y1, all[i + 1]); }
    if (s.tool === 'tx') { ctx.font = `${s.w}px Helvetica, Arial, sans-serif`; const b = markBox(s); x1 = x0 + Math.max(...(s.s ?? '').split('\n').map(l => ctx.measureText(l).width)); y1 = b.y1 - s.w * 0.6; }
    // Room for the line's own width; a stamp and a line of text reach about their size either way.
    const pad = s.tool === 'st' || s.tool === 'tx' ? s.w : s.w / 2 + 1;
    const k = Math.min((W - 4) / (x1 - x0 + 2 * pad), (H - 4) / (y1 - y0 + 2 * pad), MAX_SCALE);
    ctx.translate(W / 2 - (k * (x0 + x1)) / 2, H / 2 - (k * (y0 + y1)) / 2);
    ctx.scale(k, k);
    drawStroke(ctx, s, xy);
  }, [s]);
  return <canvas ref={ref} className="dir-reader-erased-thumb" style={{ width: W, height: H }} aria-hidden />;
}, (a, b) => drawn(a.s) === drawn(b.s));

export default function ReaderErased({ list, onBring }: { list: readonly ErasedMark[]; onBring: (m: ErasedMark) => void }) {
  const said = useRef<HTMLParagraphElement>(null);
  // The row goes when its mark comes back: the next row's button takes the focus first, or the line above when none is left.
  const bring = (m: ErasedMark, li: Element | null) => {
    ((li?.nextElementSibling ?? li?.previousElementSibling)?.querySelector('button') ?? said.current)?.focus();
    onBring(m);
  };
  return (
    <div className="dir-reader-tool">
      <p ref={said} tabIndex={-1} aria-live="polite">{list.length === 0
        ? 'Nothing was erased on this page in the last 30 days.'
        : `Marks you erased on this page in the last 30 days, the newest first${list.length > SHOWN ? ` (the newest ${SHOWN} of ${list.length})` : ''}. Undo takes one away again.`}</p>
      {list.length > 0 && <ul className="dir-reader-erased">
        {list.slice(0, SHOWN).map(m => (
          <li key={m.id}>
            <Thumb s={m.s} />
            <span>{words(m.s)}<small>Erased {when(m.s.x ?? 0)}</small></span>
            <button type="button" onClick={e => bring(m, e.currentTarget.closest('li'))} aria-label={`Bring back: ${words(m.s)}, erased ${when(m.s.x ?? 0)}`}>Bring back</button>
          </li>
        ))}
      </ul>}
    </div>
  );
}
