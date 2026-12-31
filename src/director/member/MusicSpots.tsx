/**
 * The spots on the music while they read (#reader-jumps): a jump's From spot, and the smart buttons, each a real button
 * that lies on its place in the page. Where a jump lands shows its spot for a moment, and fades (musicSpots.css).
 * `regions` is what is on screen, so a trim, a half turn, two pages or a book need nothing here.
 */
import { useEffect, useRef, type PointerEvent as ReactPointerEvent } from 'react';
import { ArrowDown, ArrowUp, Gauge, Timer } from 'lucide-react';
import { isJump, spotAt, spotSays, type Place, type Spot, type SpotRegion } from './spots';
import './musicSpots.css';

export interface Landing { path: string; at: Place; n: number }

const hold = (e: ReactPointerEvent) => e.stopPropagation();

export default function MusicSpots({ regions, of, landing, playing, onPress, onLanded }: {
  regions: readonly SpotRegion[];
  of: (path: string) => readonly Spot[];
  landing: Landing | null;
  /** The tempo the click runs at now, or 0. */
  playing: number;
  onPress: (s: Spot, path: string) => void;
  onLanded: () => void;
}) {
  const landed = useRef<HTMLSpanElement>(null);
  // Zoomed in, or fitted to the width, the place they land on may be off the screen: it is brought to the middle.
  useEffect(() => {
    const el = landed.current, a = el?.closest<HTMLElement>('.dir-part-reader-area');
    if (!el || !a) return;
    const r = el.getBoundingClientRect(), b = a.getBoundingClientRect();
    a.scrollTop += r.top + r.height / 2 - b.top - b.height / 2;
    a.scrollLeft += r.left + r.width / 2 - b.left - b.width / 2;
  }, [landing, regions]);
  return <>{regions.map((g, r) => {
    if (!g.ref) return null;
    const { path, page } = g.ref, to = landing?.path === path && landing.at.p === page ? spotAt(g, landing.at.x, landing.at.y) : null;
    return <span key={r} className="spot-page">
      {of(path).map((s, i) => {
        const at = s.p === page ? spotAt(g, s.x, s.y) : null;
        if (!at) return null;
        const on = s.k === 'metro' && playing === s.bpm;
        return <button key={i} type="button" className="spot-on" data-k={s.k} style={at} aria-pressed={s.k === 'metro' ? on : undefined}
          aria-label={isJump(s) ? 'Jump' : s.k === 'metro' ? `${s.n ? `${s.n}. ` : ''}Metronome at ${s.bpm}` : `${s.n ? `${s.n}. ` : ''}Tempo ${s.bpm}`}
          onPointerDown={hold} onPointerMove={hold} onPointerUp={hold} onPointerCancel={hold} onClick={() => onPress(s, path)}>
          {isJump(s) ? <ArrowUp aria-hidden /> : <>{s.k === 'metro' ? <Timer aria-hidden /> : <Gauge aria-hidden />}<b>{spotSays(s)}</b></>}
        </button>;
      })}
      {to && <span key={`to ${landing!.n}`} ref={landed} className="spot-on spot-landed" data-k="jump" style={to} aria-hidden onAnimationEnd={e => { if (e.target === e.currentTarget) onLanded(); }}><ArrowDown /></span>}
    </span>;
  })}</>;
}
