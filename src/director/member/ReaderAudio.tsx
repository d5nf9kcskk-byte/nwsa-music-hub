import { useEffect, useRef, useState } from 'react';
import { AUDIO_SPEEDS, type PieceAudio } from '../../shared/libraryAudio';
import { mb } from '../../shared/library';
import { attachAudio, fetchAudio, removeAudio, watchAudio } from './audioStore';
import { LibraryRefused } from './libraryStore';
import { sayPlaying } from './practice';
import { ReaderAsk } from './ReaderAsk';

/**
 * Audio with a piece (#reader-longtail, docs/reader-longtail.md): one audio
 * file the player already has, attached to a piece of their own library and
 * played while they read. Part of the reader's tools. The browser's own
 * player does play, pause and seek; this adds the three speeds. It keeps
 * playing with its box shut, and stops when the reader closes or concert
 * mode takes the tools away.
 */
export interface AudioWith { owner: string; fileId: string; title: string; /** false: the reader is read-only: a recording plays and can be taken off, and none is added or replaced. */ canAdd: boolean }

/** The standalone reader (docs/fair-copy/reader-standalone.md): its words name no Hub. Read bare at each use, so it folds out of an orchestra's build. */
declare const __ORG_STANDALONE__: boolean;
const NO_ANSWER = __ORG_STANDALONE__ ? 'That did not go through. Check the connection and try again.' : 'That did not reach the Hub. Check the connection and try again.';
const SPEED_WORD: Record<number, string> = { 0.5: 'Half speed', 0.75: 'Three-quarter speed', 1: 'Full speed' };

export default function ReaderAudio({ shown, w }: { shown: boolean; w: AudioWith }) {
  const { owner, fileId, title, canAdd } = w;
  // Nothing is asked of the Hub until the box has been opened once.
  const [used, setUsed] = useState(shown);
  if (shown && !used) setUsed(true);
  const [audio, setAudio] = useState<PieceAudio | null | undefined>(undefined);
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState<number | null>(null);
  const [note, setNote] = useState('');
  const [speed, setSpeed] = useState(1);
  const player = useRef<HTMLAudioElement>(null);
  const pick = useRef<HTMLInputElement>(null);

  useEffect(() => (used ? watchAudio(owner, fileId, setAudio) : undefined), [used, owner, fileId]);

  // The bytes, once the record says they are there; again when it is another recording.
  const at = audio?.state === 'ready' ? audio.at : 0;
  useEffect(() => {
    if (!audio || !at) return;
    let live = true, made = '';
    fetchAudio(owner, fileId, audio).then(
      blob => { if (live) { made = URL.createObjectURL(blob); setUrl(made); } },
      () => { if (live) setNote('The recording could not be fetched. It needs the internet the first time on each device.'); },
    );
    return () => { live = false; setUrl(''); if (made) URL.revokeObjectURL(made); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [owner, fileId, at]);

  const rate = (n: number) => { setSpeed(n); if (player.current) player.current.playbackRate = n; };
  const playing = () => {
    // An iPhone with its ring switch off plays nothing from a page that has not said it is playing music.
    sayPlaying();
    try { if ('mediaSession' in navigator) navigator.mediaSession.metadata = new MediaMetadata({ title }); } catch { /* no lock-screen title */ }
  };
  const add = async (file: File | undefined) => {
    if (!file) return;
    setNote('');
    setBusy(0);
    try { await attachAudio(owner, fileId, new Uint8Array(await file.arrayBuffer()), setBusy); }
    catch (e) { setNote(e instanceof LibraryRefused ? e.message : NO_ANSWER); }
    setBusy(null);
  };
  const [asking, setAsking] = useState(false);
  // A card shut with the question up takes the question with it: a modal left in a hidden card would block the page unseen.
  if (asking && !shown) setAsking(false);
  const remove = async () => {
    setNote('');
    try { await removeAudio(owner, fileId); } catch (e) { setNote(e instanceof LibraryRefused ? e.message : NO_ANSWER); }
  };

  const ready = audio?.state === 'ready';
  return (
    <div className="dir-reader-tool" hidden={!shown}>
      {asking && <ReaderAsk title="Remove recording" say="Take this recording off the piece? The file on your own computer or phone is not touched." yes="Remove" onNo={() => setAsking(false)} onYes={() => { setAsking(false); void remove(); }} />}
      {/* Always in the tree once fetched, so it plays on with the box shut. */}
      {ready && url && <audio ref={player} className="dir-reader-audio" src={url} controls preload="metadata" onPlay={playing} onLoadedMetadata={e => { e.currentTarget.playbackRate = speed; }} />}
      {ready && url && (
        <div className="dir-reader-tool-row" role="group" aria-label="Speed">
          {AUDIO_SPEEDS.map(n => <button key={n} type="button" aria-pressed={speed === n} aria-label={SPEED_WORD[n]} onClick={() => rate(n)}>{n}×</button>)}
        </div>
      )}
      {ready && !url && !note && <p>Fetching the recording…</p>}
      {busy !== null && <p role="status">Adding the recording… {Math.round(busy * 100)}%</p>}
      {audio === undefined && <p>Looking…</p>}
      {audio !== undefined && !ready && busy === null && (
        <p>{canAdd
          ? 'Add a recording of this piece that you already have: an MP3, M4A or WAV file, 25 MB at most. Only you can play it. It counts toward your library\'s space.'
          : 'This piece has no recording. The reader is read-only for this orchestra, so none can be added.'}</p>
      )}
      <input ref={pick} type="file" hidden accept="audio/mpeg,audio/mp4,audio/x-m4a,audio/wav,.mp3,.m4a,.wav" onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; void add(f); }} />
      {audio !== undefined && busy === null && (
        <div className="dir-reader-tool-row">
          {canAdd && <button type="button" className="dir-reader-tool-word" onClick={() => pick.current?.click()}>{ready ? 'Replace the recording' : 'Add a recording'}</button>}
          {ready && <button type="button" className="dir-reader-tool-word" onClick={() => setAsking(true)}>Remove it</button>}
        </div>
      )}
      {ready && <p>{mb(audio.size)}. It keeps playing with this box closed, and is kept on this device with the piece. It is never sent along when you send the piece to someone.</p>}
      {note && <p role="alert">{note}</p>}
    </div>
  );
}
