import type { Ref } from 'react';
import { Pause, Play } from 'lucide-react';
import PitchCard from './PitchCard';
import { clock } from './recorder';
import type { Player, PlayerView } from './takePlayer';
import './readerTools.css';
import './readerTakes.css';

/** Play, the place in it, and the speed and pitch, folded. */
export default function TakeBar({ player, view, lost, main }: { player: Player | null; view: PlayerView; lost: boolean; main?: Ref<HTMLButtonElement> }) {
  const { from, to } = view, at = Math.min(to, Math.max(from, view.at));
  return <>
    <div className="dir-reader-rec-play">
      <button ref={main} type="button" disabled={!player} onClick={() => (view.playing ? player?.pause() : player?.play())} aria-label={view.playing ? 'Pause' : 'Play'}>
        {view.playing ? <Pause size={22} aria-hidden /> : <Play size={22} aria-hidden />}
      </button>
      <input type="range" className="dir-reader-slider" min={from} max={to} step={0.1} value={at} disabled={!player}
        aria-label="Place in the recording" aria-valuetext={clock((at - from) * 1000)} onChange={e => player?.seek(Number(e.target.value))} />
      <span>{clock((at - from) * 1000)} / {clock((to - from) * 1000)}</span>
    </div>
    {(lost || view.trouble === 'sound') && <p role="alert">This device could not play the recording.</p>}
    <details className="dir-reader-rec-tune">
      <summary>Speed and pitch{view.tune.rate !== 1 || view.tune.semis || view.tune.cents ? ' (changed)' : ''}</summary>
      <PitchCard tune={view.tune} onTune={t => player?.tune(t)} trouble={view.trouble === 'pitch'} />
    </details>
  </>;
}
