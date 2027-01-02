import { useRef, useState, type CSSProperties, type MouseEvent, type ReactNode } from 'react';
import { Pause, Play, Repeat } from 'lucide-react';
import { clock } from './recorder';
import { into, type Passage } from './soundRows';
import type { Player, PlayerView } from './takePlayer';
import './readerSounds.css';

/**
 * The reader's one player bar (#reader-player-bar), Newzik's: the time so far,
 * a timeline to drag, the whole length, play, loop. It drives anything with the
 * `Player` shape: a recording, a take, a YouTube video. It holds no sound and
 * knows no kind; whoever owns the `Player` closes it.
 */
export default function PlayerBar({ name, player, view, passage, lead, tail, over, onDrag, onSeek }: {
  /** What is loaded, in words; '' when nothing is, and then there is no timeline. */
  name: string;
  /** null: nothing is loaded, or it is still being fetched. */
  player: Player | null;
  view: PlayerView;
  /** The part Repeat repeats, shown along the timeline (#reader-passage). */
  passage?: Passage | null;
  /** Buttons before the time (speed and pitch) and after loop (record). */
  lead?: ReactNode;
  tail?: ReactNode;
  /** What lies on the timeline (the page turns, #reader-follow), and who hears of the finger on it and where it is let go, in the file's seconds. */
  over?: ReactNode;
  onDrag?: (s: number) => void;
  onSeek?: (s: number) => void;
}) {
  // While the timeline is held it shows where the finger is; the sound moves once, when it is let go.
  const [drag, setDrag] = useState<number | null>(null);
  const held = useRef(false);
  const length = Math.max(0, view.to - view.from);
  const share = (s: number) => (length ? (s - view.from) / length : 0), again = passage ? 'Repeat the passage' : 'Repeat';
  const at = drag ?? Math.min(length || Infinity, into(view));
  const seek = (s: number) => { onSeek?.(s); player?.seek(s); }; // told first: the player says its new place at once
  // A finger's press gives the keys back to the reader, so a page-turn pedal still turns. A keyboard's own press moves nothing.
  const giveBack = (el: Element) => window.setTimeout(() => el.closest<HTMLElement>('.dir-part-reader')?.focus({ preventScroll: true }));
  const pressed = (e: MouseEvent) => { if (e.detail > 0) giveBack(e.currentTarget); };
  return (
    <div className="dir-reader-bar" role="group" aria-label={name ? `Player: ${name}` : 'Player'}>
      {lead}
      {name && (view.trouble === 'sound'
        ? <span className="dir-reader-time" role="alert">This device cannot play that recording.</span>
        : <span className="dir-reader-time">
          <span aria-hidden>{clock(at * 1000)}</span>
          <span className="dir-reader-slider">
            {passage && <i aria-hidden style={{ '--a': share(passage.from), '--b': share(passage.to) } as CSSProperties} />}
            <input type="range" min={0} max={length || 1} step={1} value={at} disabled={!player || !length}
              aria-label={`Place in ${name}`} aria-valuetext={`${clock(at * 1000)} of ${clock(length * 1000)}`}
              onPointerDown={e => { held.current = true; e.currentTarget.setPointerCapture(e.pointerId); }}
              onChange={e => { const s = Number(e.target.value); if (held.current) { setDrag(s); onDrag?.(view.from + s); } else seek(view.from + s); }}
              onLostPointerCapture={e => {
                held.current = false;
                if (drag !== null) seek(view.from + drag);
                setDrag(null);
                giveBack(e.currentTarget);
              }} />
            {over}
          </span>
          <span aria-hidden>{length ? clock(length * 1000) : '--:--'}</span>
        </span>)}
      <button type="button" disabled={!player} aria-label={view.playing ? 'Pause' : 'Play'} title={view.playing ? 'Pause' : 'Play'}
        onClick={e => { if (view.playing) player?.pause(); else player?.play(); pressed(e); }}>
        {view.playing ? <Pause size={22} aria-hidden /> : <Play size={22} aria-hidden />}
      </button>
      <button type="button" disabled={!player} aria-pressed={view.loop} aria-label={again} title={again}
        onClick={e => { player?.repeat(!view.loop); pressed(e); }}><Repeat size={20} aria-hidden /></button>
      {tail}
    </div>
  );
}
