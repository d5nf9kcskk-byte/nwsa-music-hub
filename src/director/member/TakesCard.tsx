import { useEffect, useEffectEvent, useState } from 'react';
import RecorderCard from './RecorderCard';
import TakeBar from './TakeBar';
import TakeRows from './TakeRows';
import type { Take } from './takeStore';
import { useTakePlayer } from './useTakePlayer';
import './readerTools.css';
import './readerTakes.css';

/**
 * Record (#reader-takes), Newzik's "Audio Record": the takes of the piece on
 * the page, and the recorder. The microphone is asked for by the Record button,
 * never by opening this. A page turned to another piece in the middle of a
 * recording changes nothing until it is done: a take belongs to the piece it was begun on.
 */
export default function TakesCard({ uid, piece: onPage, shown, onRecording }: {
  uid: string;
  /** `pieceKeyOf` of the page's file. '' for a page with no piece (TACET). */
  piece: string;
  /** Another tool is open over it: a recording goes on, unseen. */
  shown: boolean;
  /** A recording is being made, or was just made and not yet put away: keep this card, whatever else opens or shuts. */
  onRecording?: (on: boolean) => void;
}) {
  const [recording, setRecording] = useState(false);
  const [piece, setPiece] = useState(onPage);
  const [open, setOpen] = useState<Take | null>(null);
  const [version, setVersion] = useState(0);
  if (!recording && piece !== onPage) { setPiece(onPage); setOpen(null); }
  const [player, view, lost] = useTakePlayer(recording ? null : open);
  // The tap that chose it plays it, once its sound is read. A device that wants a tap of its own leaves it paused, with Play beside it.
  const begin = useEffectEvent(() => { player?.play(); });
  useEffect(() => { if (player) begin(); }, [player]);
  const back = () => { setRecording(false); onRecording?.(false); setVersion(n => n + 1); };

  return (
    <div className="dir-reader-tool dir-reader-takes-card" hidden={!shown}>
      {!uid ? <p role="alert">Sign in again to record.</p>
        : recording ? <RecorderCard uid={uid} piece={piece} onClose={back} onBusy={onRecording} />
        : <>
          {piece ? <>
            <div className="dir-reader-tool-row"><button type="button" className="dir-reader-tool-go" onClick={() => { setOpen(null); setRecording(true); }}><i className="dir-reader-rec-dot" aria-hidden /> Record</button></div>
            {/* Above the list: a long one would push it out of reach. */}
            {open && <TakeBar player={player} view={view} lost={lost} />}
            <TakeRows uid={uid} piece={piece} open={open?.at ?? null} playing={view.playing} version={version}
              onPlay={t => { if (open?.at !== t.at) setOpen(t); else if (view.playing) player?.pause(); else player?.play(); }} onGone={t => { if (open?.at === t.at) setOpen(null); }} />
          </> : <p>There is no music on this page to record.</p>}
          <p>Recordings stay on this device. Signing out deletes them, after a warning.</p>
        </>}
    </div>
  );
}
