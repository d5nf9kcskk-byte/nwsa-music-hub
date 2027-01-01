/**
 * The spots on the music while they read (#reader-jumps): a jump's From spot, and the smart buttons, each a real button
 * that lies on its place in the page. Where a jump lands shows its spot for a moment, and fades (musicSpots.css).
 * It is told what is on screen (`ref`), so a trim, a half turn, two pages or a book need nothing here.
 */
import { useEffect, useImperativeHandle, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent, type Ref } from 'react';
import { ArrowDown, ArrowUp, Gauge, Timer } from 'lucide-react';
import { fitLabel, isJump, spotAt, spotSays, type Place, type Spot, type SpotRegion } from './spots';
import './musicSpots.css';

/** Lower on the page than this, in percent, a label has no room under its button. */
const LOW = 90;

let pen: CanvasRenderingContext2D | null = null;
/** In ems, in the label's own letters (.spot-name). */
const wide = (t: string) => {
  pen ??= document.createElement('canvas').getContext('2d');
  if (!pen) return t.length * 0.7;
  pen.font = '700 100px Arial, sans-serif';
  return pen.measureText(t).width / 100;
};
/** A jump's label, under its button (or over it, low on the page) and never wider. Its button says it to a screen reader. */
export function SpotName({ n, up }: { n: string; up: boolean }) {
  const { size, lines } = useMemo(() => fitLabel(n, wide), [n]);
  return <span className="spot-name" data-up={up || undefined} aria-hidden style={{ fontSize: `${size}cqw` }}>{lines.map((l, i) => <span key={i}>{l}</span>)}</span>;
}

export interface Landing { path: string; at: Place; n: number }

export default function MusicSpots({ ref, of, landing, playing, say, onPress, onLanded }: {
  /** Takes what is on screen, each time a page is painted. */
  ref: Ref<(r: readonly SpotRegion[]) => void>;
  of: (path: string) => readonly Spot[];
  landing: Landing | null;
  /** The tempo the click runs at now, or 0. */
  playing: number;
  /** A page of the part as the reader says it. */
  say: (path: string, p: number) => number;
  /** Its click. The reader's own gestures hear a finger, the Pencil and the mouse on it first, and click it for a tap. */
  onPress: (s: Spot, path: string, e: ReactMouseEvent) => void;
  onLanded: () => void;
}) {
  const [regions, setRegions] = useState<readonly SpotRegion[]>([]);
  useImperativeHandle(ref, () => setRegions, []);
  const landed = useRef<HTMLSpanElement>(null);
  const brought = useRef(0);
  // Zoomed in, or fitted to the width, the place they land on may be off the screen: it is brought to the middle.
  // Once a jump: a page painted again while the spot fades must not pull back what they scrolled.
  useEffect(() => {
    const el = landed.current, a = el?.closest<HTMLElement>('.dir-part-reader-area');
    if (!el || !a || !landing || brought.current === landing.n) return;
    brought.current = landing.n;
    const r = el.getBoundingClientRect(), b = a.getBoundingClientRect();
    a.scrollTop += r.top + r.height / 2 - b.top - b.height / 2;
    a.scrollLeft += r.left + r.width / 2 - b.left - b.width / 2;
  }, [landing, regions]);
  // A page arrow lies over the page's edge at mid-height. Where a spot is under it, the arrow goes up out of its way.
  const first = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const stage = first.current?.closest<HTMLElement>('.dir-part-reader-stage'), area = first.current?.closest('.dir-part-reader-area'), arrows = [...stage?.querySelectorAll<HTMLElement>('.dir-part-reader-arrow') ?? []];
    const place = () => {
      const spots = [...stage?.querySelectorAll('.spot-on') ?? []].map(s => {
        const { left, right, top, bottom } = s.getBoundingClientRect(), n = s.querySelector('.spot-name')?.getBoundingClientRect();
        return { left, right, top: Math.min(top, n?.top ?? top), bottom: Math.max(bottom, n?.bottom ?? bottom) };
      });
      for (const el of arrows) {
        el.style.translate = '';
        const r = el.getBoundingClientRect(), under = spots.filter(s => s.left < r.right && s.right > r.left && s.top - 8 < r.bottom && s.bottom + 8 > r.top);
        if (under.length) el.style.translate = `0 ${Math.min(...under.map(s => s.top)) - 12 - r.bottom}px`;
      }
    };
    place();
    area?.addEventListener('scroll', place, { passive: true });
    const late = window.setTimeout(place, 300); // the bars and the fit settle after the paint
    return () => { window.clearTimeout(late); area?.removeEventListener('scroll', place); for (const el of arrows) el.style.translate = ''; };
  });
  return <><span ref={first} className="spot-page" />{regions.map((g, r) => {
    if (!g.ref) return null;
    const { path, page } = g.ref, to = landing?.path === path && landing.at.p === page ? spotAt(g, landing.at.x, landing.at.y) : null;
    const from = to && of(path).find(s => isJump(s) && s.to === landing!.at);
    return <span key={r} className="spot-page">
      {/* Every label before every button, so where two are close a label never lies over a button. Each is a button for a
          touch alone: a screen reader hears it from the jump's own. */}
      {of(path).map((s, i) => {
        const at = isJump(s) && s.n && s.p === page ? spotAt(g, s.x, s.y) : null;
        return at && <button key={`n${i}`} type="button" className="spot-on" data-tag data-n tabIndex={-1} aria-hidden style={at} onClick={e => onPress(s, path, e)}><SpotName n={s.n!} up={parseFloat(at.top) > LOW} /></button>;
      })}
      {of(path).map((s, i) => {
        const at = s.p === page ? spotAt(g, s.x, s.y) : null;
        if (!at) return null;
        const on = s.k === 'metro' && playing === s.bpm;
        return <button key={i} type="button" className="spot-on" data-k={s.k} data-n={(isJump(s) && !!s.n) || undefined} style={at} aria-pressed={s.k === 'metro' ? on : undefined}
          aria-label={isJump(s) ? `${s.n ? `${s.n.replace(/\n/g, ' ')}, jump` : 'Jump'} to page ${say(path, s.to.p)}` : s.k === 'metro' ? `${s.n ? `${s.n}. ` : ''}Metronome at ${s.bpm}` : `${s.n ? `${s.n}. ` : ''}Tempo ${s.bpm}`} onClick={e => onPress(s, path, e)}>
          {isJump(s) ? <ArrowUp aria-hidden /> : <>{s.k === 'metro' ? <Timer aria-hidden /> : <Gauge aria-hidden />}<b>{spotSays(s)}</b></>}
        </button>;
      })}
      {to && <span key={`to ${landing!.n}`} ref={landed} className="spot-on spot-landed" data-k="jump" data-n={!!from?.n || undefined} style={to} aria-hidden onAnimationEnd={e => { if (e.target === e.currentTarget) onLanded(); }}><ArrowDown />{from?.n && <SpotName n={from.n} up={parseFloat(to.top) > LOW} />}</span>}
    </span>;
  })}</>;
}
