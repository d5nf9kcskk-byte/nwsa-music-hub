import { LineBox } from '../../shared/LineBox';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { RotateCcw, Save, SlidersHorizontal, Trash2 } from 'lucide-react';
import PitchCard from './PitchCard';
import PlayerBar from './PlayerBar';
import { COUNT_MS, clock, closeMic, countAt, onMicTaken, openMic, record, type Ended, type MicTrouble, type Recording } from './recorder';
import { quietAll } from './takePlayer';
import { deleteTake, renameTake, takeName, type Take } from './takeStore';
import { useTakePlayer } from './useTakePlayer';
import './readerTools.css';
import './readerTakes.css';

/**
 * The recorder's card (#reader-takes), after Newzik's: a big red button, 3-2-1,
 * the red clock, then the take with Delete, Redo and Save. The take is kept as
 * it is made; Save only closes, and closing any other way keeps it too. The
 * list of them is the reader's one list of recordings (ReaderSounds.tsx).
 * Redo records another beside it. Only Delete deletes: no program can tell which take is the good one.
 */

/** The standalone reader's words name no Hub. Read bare at each use, so it folds out of an orchestra's build. */
declare const __ORG_STANDALONE__: boolean;
const REFUSED = __ORG_STANDALONE__
  ? 'The microphone is off for this app. Allow it in this device\'s settings, then tap Try again.'
  : 'The microphone is off for the Hub. Allow it in this device\'s settings, then tap Try again.';
const TAKEN = 'The tuner took the microphone.';
const NONE = 'This device gives no microphone here. Close other apps that use it, then tap Try again.';

/** The take is kept, but its beginning at least is empty. */
const EMPTY = 'No sound came from the microphone when this take began. Listen to it before you keep it.';
const UNSURE = 'This device could not check that there is sound in this take. Listen to it before you keep it.';
const SILENT = 'No sound is coming from the microphone. Stop, check that nothing else is using it, and try again.';

/** What to tell the player when it was not they who stopped it. `kept`: there is a take. */
const endedWords = (why: Ended, kept: boolean): string => {
  if (why === 'you') return '';
  const what = {
    hidden: 'Recording stopped when you left the app.',
    cut: 'Recording stopped: a call, the tuner or another app took the microphone.',
    full: 'Recording stopped: this device would not keep any more. Free some space on it.',
    stuck: 'Recording stopped: this device stopped saving it. Close this app\'s other tabs, then try again.',
    gone: 'Recording stopped: the take was deleted.',
    dead: 'Recording stopped: no sound came from the microphone.',
  }[why];
  return `${what} ${kept ? 'What you played until then is kept.' : 'Nothing was kept.'}`;
};

type Phase = 'asking' | MicTrouble | 'ready' | 'on' | 'keeping' | 'took';

/** The player's own name for a take. Kept when the box is left, on Enter, and when it goes with a name still in it. */
function TakeNameBox({ take, onName, onFail }: { take: Take; onName: (name: string) => void; onFail: () => void }) {
  const kept = useRef(take.name ?? '');
  const keep = () => {
    const name = take.name ?? '', was = kept.current;
    if (name === was) return;
    kept.current = name;
    renameTake(take, name).catch(() => { kept.current = was; onFail(); });
  };
  const last = useEffectEvent(keep);
  useEffect(() => () => last(), []);
  return (
    <LineBox className="dir-reader-rec-name" value={take.name ?? ''} placeholder={takeName({ at: take.at })} aria-label="Title of this recording" maxLength={80} autoComplete="off" enterKeyHint="done"
      onChange={e => onName(e.target.value)} onBlur={keep}
      onKeyDown={e => {
        // Its keys are its own: the reader turns pages with some of them, and shuts the card on Escape.
        e.stopPropagation();
        if (e.key === 'Escape') onName(kept.current);
        if (e.key === 'Enter' || e.key === 'Escape') e.currentTarget.closest<HTMLElement>('.dir-reader-rec')?.focus({ preventScroll: true });
      }} />
  );
}

export default function RecorderCard({ uid, piece, shown = true, onClose, onSaved, onBegun, onRunning }: {
  /** `takesOwner`; '' when nobody is signed in. */
  uid: string;
  /** `pieceKeyOf` the page's file; '' on a page with no piece (TACET). */
  piece: string;
  /** false: another tool is open over it, and a recording goes on, unseen. */
  shown?: boolean;
  onClose: () => void;
  /** Save was tapped. */
  onSaved?: (piece: string) => void;
  /** A recording was begun: keep this card, whatever else opens or shuts, until `onClose`. How it ended is said here and nowhere else. */
  onBegun?: () => void;
  /** A recording is going on now, or no longer. */
  onRunning?: (on: boolean) => void;
}) {
  /** The piece the last recording was begun on: a page with no music, turned to since, ends nothing and hides nothing. */
  const [begun, setBegun] = useState('');
  const can = !!uid && !!(piece || begun);
  const [phase, setPhase] = useState<Phase>('asking');
  const [since, setSince] = useState(-1);
  const [take, setTake] = useState<Take | null>(null);
  /** The take Redo was tapped on: shown again if the new one comes to nothing. */
  const [old, setOld] = useState<Take | null>(null);
  const [said, setSaid] = useState('');
  const mic = useRef<MediaStream | null>(null);
  const going = useRef<Recording | null>(null);
  /** The microphone was let go because the app went out of sight: ask again on the way back. */
  const away = useRef(false);
  const dead = useRef(false);
  /** The newest request for the microphone; 0 = none is wanted. An older answer is let go. */
  const wanted = useRef(0), asks = useRef(0);
  const root = useRef<HTMLDivElement>(null);
  const [tuning, setTuning] = useState(false);
  /** Delete asks in the card (#reader-no-popups). */
  const [dropping, setDropping] = useState(0); // when Delete asked; 0: no question
  const [player, view, lost] = useTakePlayer(phase === 'took' ? take : null);

  const ask = async () => {
    setPhase('asking');
    quietAll();
    const mine = wanted.current = ++asks.current;
    const got = await openMic();
    // The card shut, the player kept the old take, or the app left, while the device was asking.
    if (wanted.current !== mine || (document.hidden && typeof got !== 'string')) {
      if (wanted.current === mine) { away.current = true; wanted.current = 0; }
      if (typeof got !== 'string') closeMic(got);
      return;
    }
    if (typeof got === 'string') { setPhase(got); return; }
    mic.current = got;
    setPhase('ready');
  };
  useEffect(() => {
    if (!can) return;
    dead.current = false;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the card opens by a tap, and opening it is asking for the microphone
    void ask();
    // Nobody's microphone is held by a page nobody is looking at. A recording stops by itself (recorder.ts).
    const seen = () => {
      if (document.hidden) { if (mic.current) { closeMic(mic.current); mic.current = null; away.current = true; } }
      else if (away.current) { away.current = false; void ask(); }
    };
    document.addEventListener('visibilitychange', seen);
    // Open and not yet recording: the tuner may have it. A recording hears this for itself.
    const free = onMicTaken(() => { if (mic.current) { closeMic(mic.current); mic.current = null; setPhase('taken'); } });
    return () => {
      free();
      dead.current = true;
      wanted.current = 0;
      document.removeEventListener('visibilitychange', seen);
      if (going.current) going.current.stop(); else if (mic.current) closeMic(mic.current);
      mic.current = null;
    };
  }, [can]);
  const running = phase === 'on' || phase === 'keeping';
  const tell = useEffectEvent((on: boolean) => onRunning?.(on));
  useEffect(() => { if (!running) return; tell(true); return () => tell(false); }, [running]);
  // The button just pressed has gone: the card takes the keys. On the page, Escape would shut the part.
  useEffect(() => { if (shown && document.activeElement === document.body) root.current?.focus({ preventScroll: true }); });
  // Looked at ten times a second, drawn once: the card shows whole seconds (#reader-still).
  useEffect(() => {
    if (phase !== 'on') return;
    const id = setInterval(() => { if (going.current?.ended()) setPhase('keeping'); else setSince(Math.floor((going.current?.elapsed() ?? -1) / 1000) * 1000); }, 100);
    return () => clearInterval(id);
  }, [phase]);

  /** The tap itself: nothing may be awaited before `record` (recorder.ts). */
  const go = () => {
    const stream = mic.current;
    if (!stream) return;
    const of = old?.piece ?? (piece || begun);
    let r: Recording;
    // Something started in the player bar since the card opened. Started later, it is played along with, and that is theirs to choose.
    quietAll();
    // Redo is of the same piece, wherever the page has turned.
    try { r = record(stream, { uid, piece: of }, { onSilent: () => { if (!dead.current) setSaid(SILENT); } }); } catch { closeMic(stream); mic.current = null; setPhase('none'); return; }
    mic.current = null;
    going.current = r;
    setBegun(of);
    onBegun?.();
    setSaid('');
    setSince(-1);
    setPhase('on');
    void r.done.then(({ take: made, why, silent: empty }) => {
      going.current = null;
      if (dead.current) return;
      setSaid([endedWords(why, !!made), made && empty ? EMPTY : made && empty === null ? UNSURE : ''].filter(Boolean).join(' '));
      if (made) { setTake(made); setTuning(false); setPhase('took'); } else if (old) back(); else if (why === 'you') void ask(); else setPhase('none');
    });
  };
  const stop = () => { setPhase('keeping'); going.current?.stop(); };
  const redo = () => { setOld(take); setSaid(''); void ask(); };
  /** The take before this one, as it was. */
  const back = () => { setTake(old); setOld(null); setPhase('took'); };
  const keepOld = () => { wanted.current = 0; away.current = false; if (mic.current) closeMic(mic.current); mic.current = null; setSaid(''); back(); };
  const drop = async () => {
    if (!take) return;
    // The question stays up until it is done: a second tap of a double one must not find Redo or Save under it.
    try { await deleteTake(take); } catch { setDropping(0); setSaid('It could not be deleted. Try again.'); return; }
    setDropping(0);
    if (old) { setSaid(''); back(); } else onClose();
  };

  const n = since < 0 ? countAt(0) : countAt(since);
  if (!can) return <div className="dir-reader-tool" hidden={!shown}><p role="alert">{uid ? 'There is no music on this page to record.' : 'Sign in again to record.'}</p></div>;
  return (
    <div ref={root} tabIndex={-1} className="dir-reader-tool dir-reader-rec" hidden={!shown} data-phase={running ? 'on' : phase} onKeyDown={e => { if (e.key === 'Escape' && phase === 'took') { e.stopPropagation(); onClose(); } }}>
      {phase === 'took' && take ? <>
        <TakeNameBox key={take.at} take={take} onName={name => setTake({ ...take, name })} onFail={() => setSaid('This device did not keep the name. Type it again.')} />
        <PlayerBar name="the recording" player={player} view={view}
          lead={<button type="button" aria-expanded={tuning} aria-label="Speed and pitch" title="Speed and pitch" onClick={() => setTuning(!tuning)}><SlidersHorizontal size={20} aria-hidden /></button>} />
        {lost && <p role="alert">This device could not read the recording.</p>}
        {tuning && <PitchCard tune={view.tune} onTune={t => player?.tune(t)} trouble={view.trouble === 'pitch'} />}
        {old && <p>The take before this one is kept too.</p>}
        {dropping ? <div className="dir-reader-rec-ask" onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); setDropping(0); } }}>
          <p role="alert">Delete this take? It cannot be brought back.</p>
          <div className="dir-reader-tool-row">
            <button type="button" data-keys autoFocus onClick={() => setDropping(0)}>Cancel</button>
            {/* Not the second tap of a double one, wherever it falls. */}
            <button type="button" onClick={() => { if (Date.now() - dropping >= 500) void drop(); }}>Delete</button>
          </div>
        </div> : <div className="dir-reader-rec-rows">
          <button type="button" className="dir-reader-rec-drop" onClick={() => setDropping(Date.now())}><Trash2 size={20} aria-hidden /> Delete</button>
          <button type="button" onClick={redo}><RotateCcw size={20} aria-hidden /> Redo</button>
          <button type="button" onClick={() => { onClose(); onSaved?.(take.piece); }}><Save size={20} aria-hidden /> Save</button>
        </div>}
      </> : <>
        <div className="dir-reader-rec-now">
          {/* Seen, not read out: a voice counting would be in the recording. */}
          <span className="dir-reader-tool-big" aria-hidden data-count={(phase === 'on' && n > 0) || undefined}>
            {phase === 'on' && n > 0 ? n : clock(phase === 'on' || phase === 'keeping' ? since - COUNT_MS : 0)}
          </span>
          {running && <span className="dir-reader-rec-word" aria-hidden>REC</span>}
          {phase === 'on' || phase === 'keeping' || phase === 'ready' || phase === 'asking'
            ? <button type="button" className="dir-reader-rec-go" data-on={phase === 'on' || undefined} disabled={phase === 'keeping' || phase === 'asking'}
                onClick={phase === 'on' ? stop : go} aria-label={phase === 'on' || phase === 'keeping' ? 'Stop recording' : 'Record'}><i aria-hidden /></button>
            : <button type="button" className="dir-reader-tool-go" onClick={() => { setSaid(''); void ask(); }}>Try again</button>}
        </div>
        <p role="status">{phase === 'asking' ? 'Opening the microphone…' : phase === 'refused' ? REFUSED : phase === 'taken' ? TAKEN : phase === 'none' ? (said ? '' : NONE)
          : phase === 'keeping' ? 'Keeping it…' : phase === 'on' ? (n > 0 ? 'Get ready.' : 'Recording.') : 'Tap the red button. It counts 3, 2, 1, then you play.'}</p>
        {(phase === 'ready' || phase === 'asking') && !old && <p>Recordings stay on this device. Signing out deletes them, after a warning.</p>}
        {old && phase !== 'on' && phase !== 'keeping' && <div className="dir-reader-tool-row">
          <button type="button" onClick={keepOld}>Keep the one I have</button>
        </div>}
      </>}
      {said && <p role="alert">{said}</p>}
    </div>
  );
}
