import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Pause, Play, RotateCcw, Save, Trash2 } from 'lucide-react';
import { COUNT_MS, clock, closeMic, countAt, openMic, record, type Ended, type MicTrouble, type Recording } from './recorder';
import { deleteTake, takeName, type Take } from './takeStore';
import type { Player } from './takePlayer';
import { useTakePlayer } from './useTakePlayer';
import './readerTools.css';
import './readerTakes.css';

/**
 * The recorder's card (#reader-takes), after Newzik's: a big red button, 3-2-1,
 * the red clock, then the take with Delete, Redo and Save. The take is kept as
 * it is made; Save only closes, and closing any other way keeps it too.
 * Redo deletes nothing: the takes it is to replace go only when the player taps Save on the new one.
 */

/** The standalone reader's words name no Hub. Read bare at each use, so it folds out of an orchestra's build. */
declare const __ORG_STANDALONE__: boolean;
const REFUSED = __ORG_STANDALONE__
  ? 'The microphone is off for this app. Allow it in this device\'s settings, then tap Try again.'
  : 'The microphone is off for the Hub. Allow it in this device\'s settings, then tap Try again.';
const NONE = 'This device gives no microphone here. Close other apps that use it, then tap Try again.';

/** The take is kept, but its beginning at least is empty. */
const EMPTY = 'No sound came from the microphone when this take began. Listen to it before you keep it.';
const SILENT = 'No sound is coming from the microphone. Stop, check that nothing else is using it, and try again.';

/** What to tell the player when it was not they who stopped it. `kept`: there is a take. */
const endedWords = (why: Ended, kept: boolean): string => {
  if (why === 'you') return '';
  const what = {
    hidden: 'Recording stopped when you left the app.',
    cut: 'Recording stopped: a call or another app took the microphone.',
    full: 'Recording stopped: this device would not keep any more. Free some space on it.',
    stuck: 'Recording stopped: this device stopped saving it. Close this app\'s other tabs, then try again.',
    gone: 'Recording stopped: the take was deleted.',
    dead: 'Recording stopped: no sound came from the microphone.',
  }[why];
  return `${what} ${kept ? 'What you played until then is kept.' : 'Nothing was kept.'}`;
};

type Phase = 'asking' | MicTrouble | 'ready' | 'on' | 'keeping' | 'took';

export default function RecorderCard({ uid, piece, onClose, onChange, children }: {
  uid: string;
  piece: string;
  onClose: () => void;
  /** The takes on the device changed: read the list again. */
  onChange?: () => void;
  /** Anything to show with the finished take. */
  children?: (player: Player) => ReactNode;
}) {
  const [phase, setPhase] = useState<Phase>('asking');
  const [since, setSince] = useState(-1);
  const [take, setTake] = useState<Take | null>(null);
  /** The takes Redo was tapped on, newest last. They stay on the device until a new one is saved. */
  const [old, setOld] = useState<Take[]>([]);
  const [silent, setSilent] = useState(false);
  const [said, setSaid] = useState('');
  const mic = useRef<MediaStream | null>(null);
  const going = useRef<Recording | null>(null);
  /** The microphone was let go because the app went out of sight: ask again on the way back. */
  const away = useRef(false);
  const dead = useRef(false);
  /** The newest request for the microphone; 0 = none is wanted. An older answer is let go. */
  const wanted = useRef(0), asks = useRef(0);
  const main = useRef<HTMLButtonElement>(null);
  const [player, view, lost] = useTakePlayer(phase === 'took' ? take : null);

  const ask = async () => {
    setPhase('asking');
    const mine = wanted.current = ++asks.current;
    const got = await openMic();
    // The card shut, the player kept the old take, or the app left, while the device was asking.
    if (wanted.current !== mine || (document.hidden && typeof got !== 'string')) {
      if (wanted.current === mine) { away.current = true; wanted.current = 0; }
      if (typeof got !== 'string') { if (wanted.current) got.getTracks().forEach(t => t.stop()); else closeMic(got); }
      return;
    }
    if (typeof got === 'string') { setPhase(got); return; }
    mic.current = got;
    setPhase('ready');
  };
  useEffect(() => {
    dead.current = false;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the card opens by a tap, and opening it is asking for the microphone
    void ask();
    // Nobody's microphone is held by a page nobody is looking at. A recording stops by itself (recorder.ts).
    const seen = () => {
      if (document.hidden) { if (mic.current) { closeMic(mic.current); mic.current = null; away.current = true; } }
      else if (away.current) { away.current = false; void ask(); }
    };
    document.addEventListener('visibilitychange', seen);
    return () => {
      dead.current = true;
      wanted.current = 0;
      document.removeEventListener('visibilitychange', seen);
      if (going.current) going.current.stop(); else if (mic.current) closeMic(mic.current);
      mic.current = null;
    };
  }, []);
  // The button just pressed has gone: the next main one takes the focus, so the keyboard and VoiceOver are not dropped.
  useEffect(() => { if (document.activeElement === document.body) main.current?.focus({ preventScroll: true }); }, [phase, player]);
  useEffect(() => {
    if (phase !== 'on') return;
    const id = setInterval(() => { if (going.current?.ended()) setPhase('keeping'); else setSince(going.current?.elapsed() ?? -1); }, 100);
    return () => clearInterval(id);
  }, [phase]);

  /** The tap itself: nothing may be awaited before `record` (recorder.ts). */
  const go = () => {
    const stream = mic.current;
    if (!stream) return;
    let r: Recording;
    try { r = record(stream, { uid, piece }, { onSilent: () => { if (!dead.current) setSaid(SILENT); } }); } catch { closeMic(stream); mic.current = null; setPhase('none'); return; }
    mic.current = null;
    going.current = r;
    setSaid('');
    setSince(-1);
    setPhase('on');
    void r.done.then(({ take: made, why, silent: empty }) => {
      going.current = null;
      if (made) onChange?.();
      if (dead.current) return;
      setSaid([endedWords(why, !!made), made && empty ? EMPTY : ''].filter(Boolean).join(' '));
      if (made) { setTake(made); setSilent(empty); setPhase('took'); } else if (old.length) back(); else if (why === 'you') void ask(); else setPhase('none');
    });
  };
  const stop = () => { setPhase('keeping'); going.current?.stop(); };
  const redo = () => { if (take) setOld([...old, take]); setSaid(''); void ask(); };
  /** The take before this one, as it was. */
  const back = () => { setTake(old[old.length - 1]); setOld(old.slice(0, -1)); setSilent(false); setPhase('took'); };
  const keepOld = () => { wanted.current = 0; away.current = false; if (mic.current) closeMic(mic.current); mic.current = null; setSaid(''); back(); };
  /** An empty take never costs the player a good one. */
  const save = async () => {
    if (old.length && !silent) { for (const t of old) await deleteTake(t).catch(() => {}); onChange?.(); }
    onClose();
  };
  const drop = async () => {
    if (!take || !window.confirm('Delete this take? It cannot be brought back.')) return;
    try { await deleteTake(take); } catch { setSaid('It could not be deleted. Try again.'); return; }
    onChange?.();
    if (old.length) { setSaid(''); back(); } else onClose();
  };

  const from = take ? take.offsetMs / 1000 : 0, to = take ? take.ms / 1000 : 0;
  const n = since < 0 ? countAt(0) : countAt(since);
  return (
    <div className="dir-reader-tool dir-reader-rec">
      {phase === 'took' && take ? <>
        <p className="dir-reader-tool-said">{takeName(take)}</p>
        <div className="dir-reader-rec-play">
          <button ref={main} type="button" disabled={!player} onClick={() => (view.playing ? player?.pause() : player?.play())} aria-label={view.playing ? 'Pause' : 'Play'}>
            {view.playing ? <Pause size={22} aria-hidden /> : <Play size={22} aria-hidden />}
          </button>
          <input type="range" className="dir-reader-slider" min={from} max={to} step={0.1} value={Math.min(to, Math.max(from, view.at))} disabled={!player}
            aria-label="Place in the take" aria-valuetext={clock((view.at - from) * 1000)} onChange={e => player?.seek(Number(e.target.value))} />
          <span>{clock((view.at - from) * 1000)} / {clock((to - from) * 1000)}</span>
        </div>
        {player && children?.(player)}
        {(lost || view.trouble === 'sound') && <p role="alert">This device could not play the take.</p>}
        {old.length > 0 && <p>{silent ? 'The take before this one is kept.' : 'Save puts this take in place of the one before it.'}</p>}
        <div className="dir-reader-rec-rows">
          <button type="button" className="dir-reader-rec-drop" onClick={() => { void drop(); }}><Trash2 size={20} aria-hidden /> Delete</button>
          <button type="button" onClick={redo}><RotateCcw size={20} aria-hidden /> Redo</button>
          <button type="button" onClick={() => { void save(); }}><Save size={20} aria-hidden /> Save</button>
        </div>
      </> : <>
        <div className="dir-reader-rec-now">
          {/* Seen, not read out: a voice counting would be in the recording. */}
          <span className="dir-reader-tool-big" aria-hidden data-count={(phase === 'on' && n > 0) || undefined}>
            {phase === 'on' && n > 0 ? n : clock(phase === 'on' || phase === 'keeping' ? since - COUNT_MS : 0)}
          </span>
          {phase === 'on' || phase === 'keeping' || phase === 'ready' || phase === 'asking'
            ? <button ref={main} type="button" className="dir-reader-rec-go" data-on={phase === 'on' || undefined} disabled={phase === 'keeping' || phase === 'asking'}
                onClick={phase === 'on' ? stop : go} aria-label={phase === 'on' || phase === 'keeping' ? 'Stop recording' : 'Record'}><i aria-hidden /></button>
            : <button ref={main} type="button" className="dir-reader-tool-go" onClick={() => { void ask(); }}>Try again</button>}
        </div>
        <p role="status">{phase === 'asking' ? 'Opening the microphone…' : phase === 'refused' ? REFUSED : phase === 'none' ? (said ? '' : NONE)
          : phase === 'keeping' ? 'Keeping it…' : phase === 'on' ? (n > 0 ? 'Get ready.' : 'Recording.') : 'Tap the red button. It counts 3, 2, 1, then you play.'}</p>
        {old.length > 0 && phase !== 'on' && phase !== 'keeping' && <div className="dir-reader-tool-row">
          <button type="button" onClick={keepOld}>Keep the one I have</button>
        </div>}
      </>}
      {said && <p role="alert">{said}</p>}
    </div>
  );
}
