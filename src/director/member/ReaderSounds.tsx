import { useEffect, useEffectEvent, useMemo, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { LineBox } from '../../shared/LineBox';
import { Check, CircleDot, CircleStop, Ellipsis, Mic, Minus, Music, Pause, Play, Plus, Share, SlidersHorizontal, Video } from 'lucide-react';
import { mb } from '../../shared/library';
import { useCurrentDirector } from '../currentDirector';
import { writesOrchestraLayer } from '../scopedRoles';
import { MAX_RECORDING_NAME, cleanRecordingName, nameFromFile, type PieceAudio, type Recording, type RecordingShare, type SharedRecording } from '../../shared/libraryAudio';
import { addRecording, askTitles, deleteRecording, fetchAudio, fetchRecording, fetchShared, removeAudio, renameRecording, shareRecording, sharedRecordings, takesOf, watchAudio, watchRecordings } from './audioStore';
import { LibraryRefused } from './libraryStore';
import { downloadPart, isTouch, sharePart } from './partHandOver';
import PitchCard from './PitchCard';
import PlayerBar from './PlayerBar';
import { readFollowed, type At, type Followed } from './follow';
import { beat } from './practice';
import { clock, onMicTaken } from './recorder';
import ShareWith from './ShareWith';
import { NO_TITLE, backIn, marked, rowsOf, sharedRows, sharedWith, stepped, viewKept, type Passage, type Row, type Titles } from './soundRows';
import { NO_VIEW, inTap, makePlayer, soundsNow, type Player, type PlayerView } from './takePlayer';
import { deleteTake, keepTurns, listTakes, renameTake, takeBlob, type Take } from './takeStore';
import TurnLines from './TurnLines';
import TurnsCard from './TurnsCard';
import { useFollow, type FollowWith } from './useFollow';
import { agreed, keptTitles, titlesOf } from './videoTitles';
import './readerTools.css';
import './readerSounds.css';

/** Bare: a build without YouTube in the reader has no word of it (#reader-youtube). */
declare const __ORG_YOUTUBE__: boolean;

/**
 * Recordings with the piece on the page, as Newzik has them
 * (#reader-recordings-list; docs/reader-longtail.md). The reader mounts this
 * once and is told nothing while a sound plays: what is loaded, the clock and
 * the timeline live here, and the player bar is drawn into a place the reader's
 * foot gives (`bar`). One sound at a time. It plays on with the list shut and
 * over page turns, and stops for concert mode or when the reader takes this away.
 */

/** The card over the page; '' for none. The reader holds this one word and nothing else of the sound. */
export type SoundCard = '' | 'list' | 'tune';
export interface VideoWith {
  /** Opens a video in its window and gives back the way to drive it; null: the person said not now. The window says its own troubles, and `closed` when its own button shut it. */
  open: (video: string, tell: (v: PlayerView & { closed?: true }) => void, name: string) => Promise<Player | null>;
  /** The video in the window is called this now. */
  named?: (name: string) => void;
  /** Opens the search for one, to add to this piece. */
  search: () => void;
  /** Who hears of a video that was not added when its window and its sheet are gone: the list says it. */
  missed: (say: (what: string) => void) => void;
  /** Who plays a video just found by the search. `open` opens it at once: this is still the tap. */
  found?: (play: (v: { id: string; title: string }, open: (tell: (v: PlayerView & { closed?: true }) => void) => Player) => void) => void;
}

/** A video's page turns are not kept yet: the privacy page says the Hub keeps only which video it is and the name given to it. True once its words say more. */
const VIDEO_TURNS: boolean = false;
const NO_ANSWER = 'That did not reach the Hub. Check the connection and try again.';
const said = (e: unknown) => (e instanceof LibraryRefused ? e.message : NO_ANSWER);
/** A video, of one's own or shared: it plays in its own window. */
const filmOf = (r: Row | null) => { const f = r?.file ?? r?.shared; return f?.kind === 'youtube' ? f : null; };
/** A video found by search, before it is a row: by its piece too, for another piece may have the same video. */
const foundKey = (piece: string, video: string) => `y:${piece} ${video}`;
/** Is this row what `key` says is loaded? A video just found has no row's key: the row that comes of it is known by the video. */
const isIt = (r: Row, key: string) => r.key === key || foundKey(r.piece, filmOf(r)?.video ?? '') === key;
/** The videos in an answer, as one word: a new array with the same ones in it is not asked about again. */
const filmsIn = (rows: readonly Pick<Recording, 'kind' | 'video'>[] | null | undefined) => [...new Set((rows ?? []).flatMap(r => (r.kind === 'youtube' && r.video ? [r.video] : [])))].sort().join();
/** A card's way out takes this long (readerSounds.css). */
const CLOSE_MS = 180;

export default function ReaderSounds({ show, onShow, bar, concert, owner, piece, title, canAdd, video, onRecord, follow, sayPage }: {
  show: SoundCard;
  onShow: (c: SoundCard) => void;
  /** Where in the foot the player bar goes; null while there is no foot (marking), and the sound goes on. */
  bar: HTMLElement | null;
  /** Concert mode: no sound, and nothing said until it ends. A file being added goes on. */
  concert: boolean;
  /** Whose recordings: the marks' owner. The takes are this device's, of whoever is signed in. */
  owner: string;
  /** `pieceKeyOf` the file on the page; '' on a page that has none (TACET). */
  piece: string;
  title: string;
  /** false: the reader is read-only. Recordings play and can be deleted, and none is added or renamed. */
  canAdd: boolean;
  video?: VideoWith;
  /** Opens the recorder (#reader-takes). Not given: nothing can be recorded here. */
  onRecord?: (from: Element) => void;
  /** The pages that turn with what plays (#reader-follow). Not given: there are no settings to keep them with (a score to study). */
  follow?: FollowWith;
  /** A page of the part on the page, as the reader numbers it. */
  sayPage: (at: At) => number;
}): ReactNode {
  const [sound, setSound] = useState<Row | null>(null);
  const [player, setPlayer] = useState<Player | null>(null);
  const [view, setView] = useState<PlayerView>(NO_VIEW);
  /** The metronome counts before it plays (#reader-count-in). The buttons say Pause meanwhile, and pressing one calls it off. */
  const [counting, setCounting] = useState(false);
  const on = view.playing || counting;
  /** The part of it that Repeat repeats (#reader-passage); null: all of it. What plays reads `part`. It goes with the recording. */
  const [passage, setPassage] = useState<Passage | null>(null);
  const part = useRef<Passage | null>(null), goBack = useRef(0);
  /** Where it is, to the quarter second: `view` is drawn once a second only. */
  const place = useRef(0);
  const [note, setNote] = useState('');
  /** What was added while concert mode was on, said once it is over, until the list is shut. */
  const [added, setAdded] = useState('');
  const [adding, setAdding] = useState<{ name: string; n: number; of: number; done: number } | null>(null);
  /** Goes up at each sound asked for: an answer for an older one is let go. */
  const turn = useRef(0);
  const live = useRef<Player | null>(null);
  /** The key of what is loaded now: a delete is answered later, and by then it may be another. */
  const loaded = useRef('');
  /** What it is called now: its title may be told while it is still being fetched. */
  const called = useRef('');
  const videoNow = useRef(video);
  useEffect(() => { videoNow.current = video; }, [video]);
  /** The list is there at once and YouTube's window a moment later (#reader-bar-start): a quick tap waits for it. */
  const tube = async () => { for (let n = 0; !videoNow.current && n < 30; n++) await new Promise(r => window.setTimeout(r, 100)); return videoNow.current; };
  // A video is known by itself: one found by search has no row yet, and the orchestra's and one's own of it are the same music.
  const film = filmOf(sound), turnsKey = !film ? sound?.key ?? '' : VIDEO_TURNS ? `y:${film.video}` : '';
  /** A take's turns stay with the take, on this device, and not in the settings the Hub keeps. */
  const [taken, setTaken] = useState<Followed[]>([]), take = sound?.take;
  /** As last kept, by the take: a list left open still has the row it read before. */
  const keptLast = useRef(new Map<string, Followed[]>());
  const turns = useFollow(take && follow ? {
    ...follow, known: true,
    of: path => taken.flatMap(f => (f.r === path ? [{ r: turnsKey, l: f.l }] : [])),
    save: (path, list) => {
      const next = [...taken.filter(f => f.r !== path), ...list.map(f => ({ r: path, l: f.l }))];
      setTaken(next);
      keptLast.current.set(sound.key, next);
      void keepTurns(take, next).catch(() => follow.onLost?.());
    },
  } : follow, turnsKey);
  const gone = useEffectEvent(() => { if (!bar) turns.letGo(); });
  useEffect(() => { gone(); }, [bar]);
  const showing = useRef(show);
  useEffect(() => { showing.current = show; }, [show]);
  // Gone from the list meanwhile (shut it, marks, records): the search stays away.
  const find = async () => { const v = videoNow.current ?? await tube(); if (onStage.current || showing.current !== 'list') return; if (v) v.search(); else setNote('YouTube could not be opened. Check your internet and try again.'); };
  useEffect(() => { video?.missed(what => setNote(was => [was, what].filter(Boolean).join('\n'))); }, [video]);

  const stop = () => {
    turn.current++;
    turns.fresh();
    beat.now?.music(false);
    beat.now?.end();
    live.current?.close();
    live.current = null;
    window.clearTimeout(goBack.current);
    part.current = null;
    setPassage(null);
    loaded.current = '';
    setPlayer(null);
    setSound(null);
    setView(NO_VIEW);
    try { if (navigator.mediaSession) navigator.mediaSession.metadata = null; } catch { /* none */ }
  };
  // Leaving (the part closed): no sound outlives this.
  useEffect(() => stop, []);
  // Concert mode: no sound either. A file that was being added goes on, and once it is over the list opens on how it went.
  const onStage = useRef(concert);
  const staged = useEffectEvent(() => {
    if (onStage.current === concert) return;
    onStage.current = concert;
    if (concert) stop(); else if (adding || note || added) onShow('list');
  });
  // eslint-disable-next-line react-hooks/set-state-in-effect -- the sound must stop as the stage begins, and only this knows it
  useEffect(() => { staged(); }, [concert]);
  // The microphone opens (a recording, the tuner): what is loaded falls silent, a video's window too, and one still being fetched is let go, or it would start in the middle of the take.
  useEffect(() => onMicTaken(() => { if (live.current) live.current.pause(); else stop(); }), []);

  const titled = (name: string) => { called.current = name; try { navigator.mediaSession.metadata = new MediaMetadata({ title: name }); } catch { /* no lock-screen title */ } };
  /** A recording whose Play has the metronome's count before it, where that is on. A video (`film`) has none: an iPad lets one start only in the tap itself. */
  const withBeat = (p: Player, film = false): Player => {
    let due = false;
    const off = () => { due = false; setCounting(false); };
    const me: Player = {
      ...p,
      play() {
        if (film) beat.now?.warm(); // it says later that it plays
        if (film || !beat.now?.begin(() => { off(); p.play(); }, off)) { p.play(); return; }
        p.ready?.();
        due = true;
        setCounting(true);
        soundsNow(me); // what sounded stops now, and whatever sounds next stops the count
      },
      pause() { if (due) beat.now?.end(); else p.pause(); },
    };
    return me;
  };
  const repeatOnly = (p: Passage | null) => { window.clearTimeout(goBack.current); part.current = p; setPassage(p); live.current?.repeat(!!p); };
  const begin = (p: Player) => { titled(called.current); p.play(); };
  const pick = async (r: Row, opens?: (tell: (v: PlayerView & { closed?: true }) => void) => Player) => {
    if (sound && !opens && isIt(r, sound.key)) { if (player && on) player.pause(); else if (player) begin(player); return; }
    stop();
    setNote('');
    setSound(r);
    setTaken(keptLast.current.get(r.key) ?? readFollowed(r.take?.turns));
    loaded.current = r.key;
    called.current = r.name;
    const mine = turn.current;
    let at = 0, sent = 0;
    const tell = (v: PlayerView) => {
      if (mine !== turn.current) return;
      // Back to the passage's start, on time: a player speaks only four times a second. `sent`: a video goes on telling its old place for a moment.
      window.clearTimeout(goBack.current);
      const wait = performance.now() - sent < (filmOf(r) ? 700 : 0) ? null : backIn(v, part.current);
      const back = () => { sent = performance.now(); turns.seek(part.current!.from, false); live.current?.seek(part.current!.from); };
      if (wait === 0) { back(); return; }
      if (wait !== null) goBack.current = window.setTimeout(back, wait);
      // The metronome goes with it, where that is on, and begins its bar again where the music does: Repeat, or the timeline at its start.
      beat.now?.music(v.playing && !v.waits, v.at < at && v.at <= (part.current ?? v).from);
      at = place.current = v.at;
      turns.hear(v);
      setView(was => viewKept(was, v));
    };
    try {
      let made: Player | null;
      const film = filmOf(r);
      if (film) {
        beat.now?.warm();
        const video = videoNow.current ?? await tube(); // there: still in the tap
        if (mine !== turn.current) return;
        if (!video || !film.video) throw new Error('no window');
        const hear = (v: PlayerView & { closed?: true }) => {
          if (mine !== turn.current) return;
          if (v.closed) { live.current = null; stop(); } else tell({ ...v, trouble: '' });
        };
        made = opens ? opens(hear) : await video.open(film.video, hear, r.name);
        if (!made) { if (mine === turn.current) stop(); return; }
        made = withBeat(made, true);
      } else {
        const begun = inTap();
        beat.now?.warm();
        const blob = r.take ? await takeBlob(r.take) : r.shared ? await fetchShared(r.piece, r.shared) : r.old ? await fetchAudio(owner, r.piece.slice(4), r.old) : await fetchRecording(owner, r.file!);
        if (mine !== turn.current) return;
        if (!blob.size) throw new Error('empty');
        made = withBeat(makePlayer(blob, (r.take?.offsetMs ?? 0) / 1000, r.take ? r.take.ms / 1000 : Infinity, tell, begun));
      }
      if (mine !== turn.current) { made.close(); return; }
      live.current = made;
      setPlayer(made);
      begin(made);
    } catch (e) {
      if (mine !== turn.current) return;
      stop();
      setNote(e instanceof LibraryRefused ? `“${r.name}”: ${e.message}` : `“${r.name}” ${r.take ? 'could not be read on this device.' : 'could not be fetched. It needs the internet the first time on each device.'}`);
    }
  };

  const playFound = useEffectEvent((v: { id: string; title: string }, open: NonNullable<Parameters<typeof pick>[1]>) => {
    void pick({ key: foundKey(piece, v.id), name: v.title, piece, title, at: 0, file: { id: '', piece, title, kind: 'youtube', name: '', video: v.id, state: 'ready', size: 0, at: 0 } }, open);
  });
  useEffect(() => { video?.found?.((v, open) => playFound(v, open)); }, [video]);

  // Here and not in the list, so shutting the list does not lose sight of an upload.
  const add = async (files: File[]) => {
    setNote(''); setAdded('');
    const bad: string[] = [], quiet: string[] = [];
    for (const [i, f] of files.entries()) {
      const step = (done: number) => setAdding(was => (was?.n === i + 1 && Math.round(was.done * 100) === Math.round(done * 100) ? was : { name: f.name, n: i + 1, of: files.length, done }));
      step(0);
      try { await addRecording(owner, { piece, title, name: nameFromFile(f.name) }, f, step); if (onStage.current) quiet.push(`“${nameFromFile(f.name)}”`); }
      catch (e) { bad.push(`${f.name}: ${said(e)}`); }
    }
    setAdding(null);
    setNote(bad.join('\n'));
    if (quiet.length) setAdded(`Added ${quiet.join(', ')} during concert mode.`);
  };

  /** Edit, as Newzik's: what the three dots hold, open under every row. Over once the list is shut. `any`: there is a row to edit. */
  const [editing, setEditing] = useState(false);
  const [any, setAny] = useState(false);
  // A card that is shut shrinks away before it goes.
  const [last, setLast] = useState<SoundCard>(show);
  if (show && show !== last) { setLast(show); setEditing(false); }
  useEffect(() => {
    if (show || !last) return;
    const id = window.setTimeout(() => { setLast(''); setEditing(false); setAny(false); if (!onStage.current) { setAdded(''); setNote(''); } }, CLOSE_MS);
    return () => window.clearTimeout(id);
  }, [show, last]);
  const card = show || last;
  // Its card goes with what was loaded (a video closed by its own X): what is left on it would do nothing.
  const bare = useEffectEvent(() => { if (show === 'tune' && !sound) onShow(''); });
  useEffect(() => { bare(); }, [show, sound]);
  /** In the bar as Newzik has it, and at the top of the list. On a phone the timeline has its own row, so it stays there too (#reader-sound-room). */
  const recordBtn = (cls = '') => onRecord && canAdd && piece && <button type="button" className={`dir-reader-record ${cls}`.trim()} onClick={e => { toReader(e); onRecord(e.currentTarget); }} aria-label="Record" title="Record yourself"><CircleDot size={22} aria-hidden /></button>;
  /** A finger's press in the bar leaves the keys with the reader, so the card gives them back to it and not to the button: a pedal's Space would press that again, and the bars would stay. */
  const toReader = (e: MouseEvent<HTMLElement>) => { if (e.detail > 0 && e.currentTarget.closest('.dir-reader-bar')) e.currentTarget.closest<HTMLElement>('.dir-part-reader')?.focus({ preventScroll: true }); };
  // A video's speed is set in its own window.
  const mayTurn = !!follow && canAdd && !!turnsKey, tuneName = film ? 'Repeat a passage' : mayTurn ? 'Speed, pitch, passage and page turns' : 'Speed, pitch and passage';
  // While the turns are remembered the card is shut, so the music is in sight, and this one press ends it.
  const tuneBtn = sound && (turns.on ? <button type="button" className="dir-reader-turns-stop" aria-label="Stop remembering page turns" title="Stop remembering page turns" onClick={e => { toReader(e); turns.finish(); }}><CircleStop size={20} aria-hidden /></button> :
    <button type="button" aria-expanded={show === 'tune'} aria-label={tuneName} title={tuneName} onClick={e => { toReader(e); onShow(show === 'tune' ? '' : 'tune'); }}><SlidersHorizontal size={20} aria-hidden /></button>
  );
  // The card stands on the foot, as the Setlist's does, so it never covers it however many rows it has.
  return bar && createPortal(
    <>
      <PlayerBar name={sound?.name ?? ''} player={player} view={counting ? { ...view, playing: true } : view} passage={passage} lead={tuneBtn} tail={recordBtn()}
        onDrag={turns.drag} onSeek={s => turns.seek(passage && backIn({ ...view, at: s }, passage) === 0 ? passage.from : s)} over={<TurnLines lines={turns.lines} from={view.from} to={view.to} say={sayPage} onMove={show === 'tune' && mayTurn && turns.known ? turns.set : undefined} />} />
      {card && (
        <Card key={card} name={card === 'list' ? 'Recordings' : tuneName} closing={!show} onClose={() => onShow('')}
          action={card === 'list' && (any || (canAdd && piece)) ? <span className="dir-reader-head-two">
            {canAdd && piece && <>{recordBtn('dir-reader-pill')}<AddButton busy={!!adding} onFiles={f => { void add(f); }} /></>}
            {any && <button type="button" className="dir-reader-pill" onClick={() => setEditing(!editing)} aria-label={editing ? 'Done editing' : 'Edit recordings'}>{editing ? 'Done' : 'Edit'}</button>}
          </span> : null}>
          {card === 'tune'
            ? <PitchCard tune={film ? null : view.tune} onTune={t => player?.tune(t)} trouble={view.trouble === 'pitch'}>
                <PassageRows view={view} passage={passage} ready={!!player && view.to > view.from} onMark={(end, s) => repeatOnly(marked(view, passage, end, s ?? place.current))} onClear={() => repeatOnly(null)} />
                {mayTurn && <TurnsCard follow={turns} from={view.from} to={view.to} say={sayPage} onStart={() => { turns.start(); onShow(''); if (player && !on) begin(player); }} />}
              </PitchCard>
            : <List {...{ owner, piece, title, canAdd, editing }} onFind={() => { void find(); }} onAny={setAny} playing={sound?.key ?? ''} waiting={!!sound && !player} on={on}
              onPick={r => { void pick(r); }} onGone={r => { if (isIt(r, loaded.current)) stop(); }}
              onNamed={(key, name) => { if (loaded.current !== key || sound?.name === name) return; setSound(s => s && { ...s, name }); titled(name); if (film) videoNow.current?.named?.(name); }} onNote={setNote}>
              {adding && <p role="status">Adding “{adding.name}”{adding.of > 1 ? `, ${adding.n} of ${adding.of}` : ''}… {Math.round(adding.done * 100)}%</p>}
              {added && <p role="status">{added}</p>}
              {note && <p role="alert" className="dir-reader-sounds-note">{note}</p>}
            </List>}
        </Card>
      )}
    </>,
    bar,
  );
}

/** Start and end of the part to repeat (#reader-passage): each is put where the music is now, or moved a second at a time. */
function PassageRows({ view, passage, ready, onMark, onClear }: { view: PlayerView; passage: Passage | null; ready: boolean; /** No `s`: where the music is now. */ onMark: (end: 'from' | 'to', s?: number) => void; onClear: () => void }) {
  const row = (end: 'from' | 'to', name: string) => {
    const s = (passage ?? view)[end], at = clock((s - view.from) * 1000), less = stepped(view, passage, end, -1), more = stepped(view, passage, end, 1);
    return (
      <div className="dir-reader-passage" role="group" aria-label={name}>
        <button type="button" aria-disabled={!ready} onClick={() => { if (ready) onMark(end); }}>{name} here</button>
        <output aria-live="polite">{at}</output>
        <button type="button" aria-disabled={!ready || less === s} onClick={() => { if (ready && less !== s) onMark(end, less); }} aria-label={`${name}: a second earlier`}><Minus size={20} aria-hidden /></button>
        <button type="button" aria-disabled={!ready || more === s} onClick={() => { if (ready && more !== s) onMark(end, more); }} aria-label={`${name}: a second later`}><Plus size={20} aria-hidden /></button>
      </div>
    );
  };
  return (
    <>
      <div className="dir-reader-pitch-head"><b>Repeat a passage</b><button type="button" aria-label="Clear the passage" aria-disabled={!passage} onClick={() => { if (passage) onClear(); }}>Clear</button></div>
      {row('from', 'Start')}
      {row('to', 'End')}
      <p>Play to where it begins and press Start here, then End here where it ends. It repeats while Repeat is on.</p>
    </>
  );
}

/** The box both cards use: it takes the keys itself, so a pedal still turns, and gives them back to what had them. */
function Card({ name, closing, onClose, action, children }: { name: string; closing: boolean; onClose: () => void; action: ReactNode; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null), from = useRef<Element | null>(null);
  useEffect(() => {
    const me = box.current, now = document.activeElement;
    if (!closing) { if (!me?.contains(now)) from.current = now; me?.focus({ preventScroll: true }); return; }
    // At once, not when it has shrunk away: with the keys on the page, Escape shuts the part.
    if (now && now !== document.body && !me?.contains(now)) return;
    const back = from.current?.isConnected && from.current !== document.body ? from.current : me?.closest('.dir-part-reader');
    (back as HTMLElement | null | undefined)?.focus({ preventScroll: true });
  }, [closing]);
  const calm = (e: MouseEvent) => { if (e.detail > 0) window.setTimeout(() => { const at = document.activeElement; if (box.current?.contains(at) && !at?.matches('[tabindex="-1"], textarea, [data-keys]')) box.current.focus({ preventScroll: true }); }); };
  return (
    <div className="dir-part-reader-changes-at" data-tool="sounds" data-closing={closing || undefined} inert={closing || undefined}>
      <div ref={box} tabIndex={-1} className="dir-part-reader-changes" role="region" aria-label={name} onClick={calm}
        onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } }}>
        <div className="dir-reader-head">
          <button type="button" className="dir-reader-pill" onClick={onClose} aria-label={`Close ${name}`}>Close</button>
          <b>{name}</b>
          {action}
        </div>
        {children}
      </div>
    </div>
  );
}

function AddButton({ busy, onFiles }: { busy: boolean; onFiles: (f: File[]) => void }) {
  const input = useRef<HTMLInputElement>(null);
  return <>
    <button type="button" className="dir-reader-pill" aria-disabled={busy || undefined} onClick={() => { if (!busy) input.current?.click(); }} aria-label="Add recordings from this device" title="Add from this device"><Plus size={20} aria-hidden /></button>
    <input ref={input} type="file" multiple hidden accept="audio/mpeg,audio/mp4,audio/x-m4a,audio/wav,.mp3,.m4a,.wav"
      onChange={e => { const f = Array.from(e.target.files ?? []); e.target.value = ''; if (f.length) onFiles(f); }} />
  </>;
}

/** A row's name box (#reader-no-popups). Gone by Done, Close, another row or the card, it keeps what was typed, as the
 *  recorder's title box does; Cancel and Escape do not. */
function RenameRow({ name, label, was, onSave, onLeft, onCancel }: {
  name: string; label: string; was: string; onSave: (typed: string) => void; onLeft: (typed: string) => void; onCancel: () => void;
}) {
  const [typed, setTyped] = useState(was);
  const done = useRef(false);
  const left = useEffectEvent(() => { if (!done.current && typed !== was) onLeft(typed); });
  useEffect(() => () => left(), []);
  const cancel = () => { done.current = true; onCancel(); };
  return (
    <form className="dir-reader-sounds-ask" aria-label={`Rename ${name}`} onSubmit={e => { e.preventDefault(); done.current = true; onSave(typed); }}
      onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); cancel(); } }}>
      <label>{label}
        <LineBox autoFocus value={typed} maxLength={MAX_RECORDING_NAME} enterKeyHint="done" onFocus={e => e.currentTarget.select()} onChange={e => setTyped(e.target.value)} />
      </label>
      <div className="dir-reader-tool-row">
        <button type="button" onClick={cancel}>Cancel</button>
        <button type="submit">Save</button>
      </div>
    </form>
  );
}

/** Mounted only while the list is open: that is what keeps the Hub from being listened to, and the reader from being drawn, the rest of the time. */
function List({ owner, piece, title, canAdd, editing, onFind, onAny, playing, waiting, on, onPick, onGone, onNamed, onNote, children }: {
  owner: string; piece: string; title: string; canAdd: boolean; editing: boolean;
  /** Find on YouTube. */
  onFind: () => void;
  /** Is there a row of one's own: then there is an Edit. */
  onAny: (any: boolean) => void;
  /** The key of what is loaded, whether it is still being fetched, and whether it sounds now. */
  playing: string; waiting: boolean; on: boolean;
  onPick: (r: Row) => void; onGone: (r: Row) => void; onNamed: (key: string, name: string) => void; onNote: (s: string) => void; children: ReactNode;
}) {
  /** undefined: not answered yet. null: refused, or no connection and nothing kept. */
  const [saved, setSaved] = useState<Recording[] | null | undefined>(undefined);
  /** With its piece: an answer about the last piece says nothing of this one. */
  const [oldOf, setOldOf] = useState<{ piece: string; a: PieceAudio | null } | null>(null);
  const [takes, setTakes] = useState<Take[] | undefined>(undefined);
  // Rows wait for both answers, so none moves under a finger; with no connection the takes wait no longer than this.
  const [late, setLate] = useState(false);
  useEffect(() => { const id = window.setTimeout(() => setLate(true), 1500); return () => window.clearTimeout(id); }, []);
  const [more, setMore] = useState('');
  /** What a row's Rename or Delete is asking, in the row itself (#reader-no-popups). `at`: when Delete asked. */
  const [ask, setAsk] = useState<{ key: string; what: 'rename' | 'delete'; at: number } | null>(null);
  const [askedIn, setAskedIn] = useState(editing);
  if (askedIn !== editing) { setAskedIn(editing); setAsk(null); } // Edit on or off: nothing is left asked
  useEffect(() => watchRecordings(owner, setSaved), [owner]);
  // The one recording an older version hung on a piece of the person's own library.
  useEffect(() => (piece.startsWith('lib/') ? watchAudio(owner, piece.slice(4), a => setOldOf({ piece, a })) : undefined), [owner, piece]);
  /** What the orchestra shared with this part, and of which piece that is. The Hub is asked each time the list opens. */
  const [sharedOf, setSharedOf] = useState<{ piece: string; rows: SharedRecording[]; reached: boolean; look: number } | null>(null);
  const [look, setLook] = useState(0), tidied = useRef(-1);
  useEffect(() => { let on = true; const tidy = tidied.current !== look; tidied.current = look; void sharedRecordings(owner, piece, tidy).then(got => { if (on) setSharedOf({ piece, look, ...got }); }); return () => { on = false; }; }, [owner, piece, look]);
  // Only what the Hub asks again at the press (recordingShare.ts): this offers it, and grants nothing.
  const mayShare = writesOrchestraLayer(useCurrentDirector()) && owner.startsWith('staff:');
  const [sharing, setSharing] = useState('');
  const readTakes = () => listTakes(takesOf()).then(setTakes, () => setTakes([])); // no store on this device: no takes
  useEffect(() => { void readTakes(); }, []);

  // What YouTube calls the videos, one's own and the shared: asked each time the list opens, and only for those this device does not know of late.
  const films = filmsIn(saved), sharedFilms = filmsIn(sharedOf?.rows);
  const [told, setTold] = useState<{ of: string; titles: Titles }>({ of: '', titles: new Map() });
  // A shared one only for a person who has agreed to YouTube, here or, with a video of their own, elsewhere: the privacy page says nothing goes there before.
  const asking = __ORG_YOUTUBE__ ? [films, films || agreed(owner) ? sharedFilms : ''].filter(Boolean).join() : '';
  useEffect(() => { let on = true; if (__ORG_YOUTUBE__) void titlesOf(asking ? asking.split(',') : [], askTitles).then(titles => { if (on && asking) setTold({ of: asking, titles }); }); return () => { on = false; }; }, [asking]);
  // Read again as a video comes in: the search notes its title here as it adds it.
  const titles = useMemo<Titles>(() => (asking ? new Map([...keptTitles(), ...told.titles]) : told.titles), [asking, told]);
  /** A row waits for its title as for any answer: it would grow by a line under a finger. */
  const untitled = (rows: readonly Pick<Recording, 'kind' | 'name' | 'video'>[] | null | undefined) => !late && !!rows?.some(r => r.kind === 'youtube' && !r.name && asking.includes(r.video ?? '') && !titles.has(r.video ?? '') && !told.of.includes(r.video ?? ''));

  // A button that went with what it did (Rename, Delete) leaves the keys on the page, where Escape shuts the part: the card takes them.
  const box = useRef<HTMLDivElement>(null);
  // The share card opens at its top, and so does the list after it.
  useEffect(() => { if (box.current) box.current.scrollTop = 0; }, [sharing]);
  useEffect(() => { if (document.activeElement === document.body) box.current?.closest<HTMLElement>('[tabindex]')?.focus({ preventScroll: true }); });

  const old = oldOf?.piece === piece ? oldOf.a : null;
  const ready = (!!saved && !!takes && (!piece.startsWith('lib/') || oldOf?.piece === piece) && !untitled(saved)) || late;
  const { here, elsewhere } = rowsOf(piece, ready ? saved ?? [] : [], (ready && takes) || [], ready ? old : null, titles);
  /** Below one's own rows, and what is under them waits for them: no row moves under a finger. */
  const settled = sharedOf?.piece === piece && !untitled(sharedOf.rows), looking = settled && sharedOf.look !== look, given = ready && saved !== undefined && settled ? sharedRows(piece, title, sharedOf.rows, titles) : [];
  const choosing = sharing ? here.find(r => r.file?.id === sharing) ?? elsewhere.find(r => r.file?.id === sharing) : undefined;
  // What is loaded keeps the name its row has now, in the bar and on the lock screen: changed here, on another device, or told late.
  const nowNamed = playing ? [...here, ...given, ...elsewhere].find(r => isIt(r, playing))?.name : undefined;
  const any = !choosing && here.length + elsewhere.length > 0, // in the chooser a Done in the card's head would share nothing
     sayAny = useEffectEvent(() => onAny(any));
  useEffect(() => { sayAny(); }, [any]);
  const rename = useEffectEvent(() => { if (nowNamed) onNamed(playing, nowNamed); });
  useEffect(() => { rename(); }, [nowNamed, playing]);
  const space = (saved ?? []).reduce((n, r) => n + r.size, 0);

  const keepName = async (r: Row, typed: string) => {
    // A video may go without: YouTube's title shows then. That title itself is never stored as a name.
    const film = filmOf(r), was = film ? film.name : r.name;
    const name = film && cleanRecordingName(typed) === titles.get(film.video ?? '') ? '' : cleanRecordingName(typed);
    if (name === was || (!name && !film)) return;
    onNote('');
    try { if (r.take) await renameTake(r.take, name); else await renameRecording(owner, r.file!.id, name); } catch (e) {
      onNote(`“${r.name}”: ${r.take ? 'this device would not do that. Try again.' : said(e)}`);
    } finally {
      if (r.take) void readTakes();
    }
  };
  /** The row the action was for shuts, and no other: a late answer must not take a box from under the typing. */
  const shutRow = (r: Row) => setMore(m => (m === r.key ? '' : m));

  const act = async (r: Row, what: 'rename' | 'delete' | 'share', typed = '') => {
    setAsk(null);
    onNote('');
    try {
      if (what === 'rename') {
        await keepName(r, typed);
      } else if (what === 'delete') {
        if (r.take) await deleteTake(r.take); else if (r.old) await removeAudio(owner, r.piece.slice(4)); else await deleteRecording(owner, r.file!.id);
        onGone(r);
      } else {
        const blob = await takeBlob(r.take!);
        const f = new File([blob], `${r.name.replace(/[/\\:]/g, '.')}.${blob.type.includes('webm') ? 'webm' : 'm4a'}`, { type: blob.type.split(';')[0] });
        const did = await sharePart(f);
        if (did === 'again') onNote('Tap Share again.'); else if (!did && !isTouch()) downloadPart(f);
        return;
      }
      shutRow(r);
    } catch (e) {
      onNote(`“${r.name}”: ${r.take ? 'this device would not do that. Try again.' : said(e)}`);
    } finally {
      if (r.take) void readTakes();
    }
  };

  const setShare = async (r: Row, share: RecordingShare | null) => {
    const { id } = r.file!;
    onNote('');
    try { await shareRecording(id, share); setSharing(s => (s === id ? '' : s)); shutRow(r); } catch (e) {
      onNote(`“${r.name}”: ${said(e)}`);
      if (box.current) box.current.scrollTop = 0; // where the note is
    }
  };

  const row = (r: Row, far = false) => {
    const pending = (r.file ?? r.old)?.state === 'pending', film = !!filmOf(r), noWindow = film && !__ORG_YOUTUBE__, now = isIt(r, playing), share = r.file?.share, Kind = film ? Video : r.take ? Mic : Music, open = (editing || more === r.key) && !r.shared, hand = isTouch() ? 'Share' : 'Save a copy';
    const about = pending ? 'Being added' : now && waiting ? 'Opening' : r.take ? `${clock(r.take.ms - r.take.offsetMs)}, only on this device` : film ? (r.gone ? 'Removed or private on YouTube' : 'YouTube') + (r.name === NO_TITLE ? `. Added ${new Date(r.at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}` : '') : mb((r.file ?? r.shared ?? r.old)?.size ?? 0);
    const who = r.shared ? 'From the orchestra. ' : '', to = share ? `. Shared with ${sharedWith(share)}` : '';
    return (
      <li key={r.key} data-now={now || undefined}>
        <div>
          <button type="button" className="dir-reader-sounds-go" disabled={pending || noWindow} aria-disabled={(now && waiting) || undefined} aria-current={now || undefined}
            aria-label={`${now && on ? 'Pause' : 'Play'} ${r.name}, ${who}${about}${to}`} onClick={() => onPick(r)}>
            {now && on ? <Pause size={20} aria-hidden /> : <Play size={20} aria-hidden />}
            <span><b>{r.name}</b><small><Kind size={14} aria-hidden /> {far ? `${r.title}. ` : ''}{who}{about}{to}</small></span>
            {now && <Check className="dir-reader-sounds-tick" size={20} strokeWidth={3} aria-hidden />}
          </button>
          {r.take && <button type="button" className="dir-reader-sounds-more" aria-label={`${hand}: ${r.name}`} title={hand} onClick={() => { void act(r, 'share'); }}><Share size={20} aria-hidden /></button>}
          {!r.shared && !editing && <button type="button" className="dir-reader-sounds-more" aria-expanded={more === r.key} aria-label={`More for ${r.name}`} title="More" onClick={() => { setMore(more === r.key ? '' : r.key); setAsk(null); }}><Ellipsis size={20} aria-hidden /></button>}
        </div>
        {open && ask?.key === r.key && (ask.what === 'rename'
          ? <RenameRow name={r.name} label={film ? 'Your name for this video. Leave it empty to show YouTube’s title.' : 'Name of this recording'} was={filmOf(r)?.name ?? r.name}
            onSave={typed => { void act(r, 'rename', typed); }} onLeft={typed => { void keepName(r, typed); }} onCancel={() => setAsk(null)} />
          : <form className="dir-reader-sounds-ask" aria-label={`Delete ${r.name}`} onSubmit={e => { e.preventDefault(); void act(r, 'delete'); }}
            onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); setAsk(null); } }}>
            <p role="alert">Delete “{r.name}”? {r.take ? 'It is only on this device, so nothing can bring it back.' : `${r.file?.share ? 'It is shared with the orchestra, and the players will lose it too. ' : ''}It is deleted from the Hub and from all your devices. This cannot be undone.`}</p>
            <div className="dir-reader-tool-row">
              <button type="button" data-keys autoFocus onClick={() => setAsk(null)}>Cancel</button>
              {/* It comes up under the finger that asked: the second tap of a double one is no answer. */}
              <button type="submit" onClick={e => { if (Date.now() - ask.at < 500) e.preventDefault(); }}>Delete</button>
            </div>
          </form>)}
        {open && ask?.key !== r.key && <div className="dir-reader-tool-row" role="group" aria-label={r.name}>
          {canAdd && !pending && !r.old && <button type="button" onClick={() => setAsk({ key: r.key, what: 'rename', at: 0 })}>Rename</button>}
          {mayShare && r.file && !pending && r.piece.startsWith('part/') && (canAdd
            ? <button type="button" onClick={() => { onNote(''); setSharing(r.file!.id); }}>{share ? 'Change who has it' : 'Share with the orchestra'}</button>
            : share && <button type="button" onClick={() => { void setShare(r, null); }}>Stop sharing</button>)}
          <button type="button" onClick={() => setAsk({ key: r.key, what: 'delete', at: Date.now() })}>Delete</button>
        </div>}
      </li>
    );
  };
  if (choosing) return (
    <div ref={box} className="dir-reader-tool dir-reader-sounds">
      {children}
      <ShareWith key={choosing.key} recording={{ ...choosing.file!, name: choosing.name }} onShare={share => setShare(choosing, share)} onBack={() => setSharing('')} />
    </div>
  );
  return (
    <div ref={box} className="dir-reader-tool dir-reader-sounds">
      {children}
      {saved === null && late && <p role="alert">Your recordings on the Hub could not be read just now. Check the connection.</p>}
      {(!ready || saved === undefined) && <p>Looking…</p>}
      {here.length > 0 && <ul>{here.map(r => row(r))}</ul>}
      {ready && saved !== undefined && !settled && <p>Looking for more…</p>}
      {given.length > 0 && <ul aria-label="From the orchestra">{given.map(r => row(r))}</ul>}
      {given.length > 0 || !settled || sharedOf.reached ? null : <p>What the orchestra shares could not be checked just now.</p>}
      {settled && !sharedOf.reached && <div className="dir-reader-tool-row"><button type="button" aria-disabled={looking || undefined} onClick={() => { if (!looking) setLook(n => n + 1); }}>{looking ? 'Looking…' : given.length ? 'Look for more from the orchestra' : 'Look again'}</button></div>}
      {ready && saved && settled && sharedOf.reached && !here.length && !given.length && <p>{!piece ? 'This page has no music on it, so it has no recordings of its own.'
        : canAdd ? `No recordings of this piece yet. Tap + to add MP3, M4A or WAV files you already have, 25 MB each at most. Only you can play them.${mayShare && piece.startsWith('part/') ? ' You can then share one with the orchestra.' : ''}`
          : 'No recordings of this piece. The reader is read-only for this orchestra, so none can be added.'}</p>}
      {/* There from the start: a row that came late would move the others from under a finger. */}
      {__ORG_YOUTUBE__ && settled && canAdd && piece && <div className="dir-reader-tool-row"><button type="button" onClick={onFind}><Video size={20} aria-hidden /> Find on YouTube</button></div>}
      {settled && elsewhere.length > 0 && <details><summary>On your other pieces ({elsewhere.length})</summary><ul>{elsewhere.map(r => row(r, true))}</ul></details>}
      {space > 0 && <p>Your recordings use {mb(space)} of your space.</p>}
    </div>
  );
}
