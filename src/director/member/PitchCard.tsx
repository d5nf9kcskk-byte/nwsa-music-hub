import type { ReactNode } from 'react';
import { Minus, Plus } from 'lucide-react';
import { AS_PLAYED, CENTS_MAX, RATE_MAX, RATE_MIN, SEMIS_MAX, clampCents, clampRate, clampSemis, type Tune } from './takePlayer';
import './readerTools.css';
import './readerTakes.css';

/** Newzik's Audio card (#reader-takes): how fast, and how high. For any recording a `Player` plays. */
function Line({ name, value, show, min, max, step, onChange }: { name: string; value: number; show: string; min: number; max: number; step: number; onChange: (n: number) => void }) {
  return (
    <div className="dir-reader-pitch-line" role="group" aria-label={name}>
      <span>{name}</span>
      <output aria-live="polite">{show}</output>
      <button type="button" onClick={() => onChange(value - step)} disabled={value <= min} aria-label={`${name}: less`}><Minus size={20} aria-hidden /></button>
      <input type="range" className="dir-reader-slider" min={min} max={max} step={step} value={value} aria-label={`${name}, slider`} aria-valuetext={show} onChange={e => onChange(Number(e.target.value))} />
      <button type="button" onClick={() => onChange(value + step)} disabled={value >= max} aria-label={`${name}: more`}><Plus size={20} aria-hidden /></button>
    </div>
  );
}
const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');

export default function PitchCard({ tune, onTune, trouble, children }: { /** null: its speed and pitch are not changed here (a video). */ tune: Tune | null; onTune: (t: Tune) => void; /** The pitch could not be changed on this device. */ trouble?: boolean; children?: ReactNode }) {
  return (
    <div className="dir-reader-tool dir-reader-pitch">
      {tune && <>
      <div className="dir-reader-pitch-head"><b>Speed</b><button type="button" aria-label="Reset the speed" disabled={tune.rate === 1} onClick={() => onTune({ ...tune, rate: 1 })}>Reset</button></div>
      <Line name="Rate" value={tune.rate} show={`${tune.rate.toFixed(2)}x`} min={RATE_MIN} max={RATE_MAX} step={0.05} onChange={n => onTune({ ...tune, rate: clampRate(n) })} />
      <div className="dir-reader-pitch-head"><b>Transposition</b><button type="button" aria-label="Reset the transposition" disabled={!tune.semis && !tune.cents} onClick={() => onTune({ ...AS_PLAYED, rate: tune.rate })}>Reset</button></div>
      <Line name="Semitones" value={tune.semis} show={signed(tune.semis)} min={-SEMIS_MAX} max={SEMIS_MAX} step={1} onChange={n => onTune({ ...tune, semis: clampSemis(n) })} />
      <Line name="Fine tuning (cents)" value={tune.cents} show={signed(tune.cents)} min={-CENTS_MAX} max={CENTS_MAX} step={1} onChange={n => onTune({ ...tune, cents: clampCents(n) })} />
      {trouble && <p role="alert">This device could not change the pitch. The speed still works.</p>}
      </>}
      {children}
    </div>
  );
}
