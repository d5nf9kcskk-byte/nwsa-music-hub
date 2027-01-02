import { useEffect, useEffectEvent, useImperativeHandle, useLayoutEffect, useRef, useState, type FormEvent, type KeyboardEvent, type MouseEvent, type PointerEvent as ReactPointerEvent, type Ref } from 'react';
import { flushSync } from 'react-dom';
import { Check, ChevronLeft, ChevronRight, ExternalLink, GripHorizontal, Maximize2, Minimize2, Minus, Play, Plus, X } from 'lucide-react';
import { useModalA11y } from '../../shared/useModalA11y';
import { agoWords, lengthWords, searchPage, searchWords, videoIn, videoPage, viewWords, type Video } from '../../shared/youtube';
import { ORG } from '../../org';
import { db } from '../firebase';
import { FIXTURES_ON } from '../hooks/fixtures';
import { addVideo, deleteRecording, watchRecordings } from './audioStore';
import { glide, stopGlide, trail } from './glide';
import { LibraryRefused, call } from './libraryStore';
import type { Recording } from '../../shared/libraryAudio';
import { sayPlaying } from './practice';
import { onMicTaken } from './recorder';
import { PALM_MS } from './markings';
import { NO_VIEW, soundsNow } from './takePlayer';
import { AGREED, agreed, noteTitles } from './videoTitles';
import { CORNERS, CORNER_WORDS, LEAST, MIDDLE, PAST, SMALL, STRIP, UNDER, asksLine, cardRoom, clearAtTop, heldTo, highOf, keptSize, landing, standsAt, steer, stripOf, wideOf, widest, type Box, type Corner, type Over, type Trouble, type Tube, type TubeView, type VideoPlayer, type VideoView } from './youtubePlayer';
import './readerYouTube.css';
import { tell as showNotice } from '../../shared/overlayBack';

/**
 * YouTube in the reader (#reader-youtube, AISO only; docs/reader-longtail.md):
 * the search sheet, the question asked once, and the small window a video
 * plays in. One lazy chunk behind `__ORG_YOUTUBE__`.
 *
 * YouTube's rules shape the window: at least 200 by 200 points, nothing over
 * it, and no sound while it is out of sight. So it is thrown to a corner,
 * pinched no smaller than that (#reader-tube-size), what goes wrong is said above the video and never
 * on it, and pushed off the page or made a line (#reader-tube-line) it stops. The frame is one element that is
 * never moved in the page: moved, it would load again and stop.
 */

export interface YouTubeDoor {
  /** A kept video, ready to play in the window; `tell` as it goes. Never plays by itself. `name`: what the line says. null: the person has not agreed to YouTube. */
  open(video: string, tell: (v: VideoView) => void, name: string): Promise<VideoPlayer | null>;
  /** The video in the window has another name now: the line says it. */
  named(name: string): void;
  /** The search sheet. */
  search(): void;
  /** Who is told of a video that was not added, or not taken off, once nothing here is left to say it: the list of recordings. */
  missed(say: (what: string) => void): void;
  /** Who plays a video just found by the search: the recordings, so their bar drives it. `open` puts it in the window at once, in the same tap. */
  found(play: (v: { id: string; title: string }, open: (to: (v: VideoView) => void) => VideoPlayer) => void): void;
}

export interface YouTubeProps {
  ref?: Ref<YouTubeDoor>;
  /** Whose library: a roster id or `staff:<uid>`. */
  owner: string;
  /** The piece on the page. `key`: pieceKeyOf; '' keeps nothing with it. */
  piece: { key: string; title: string; composer: string };
  /** Concert mode: out of sight and stopped. It is back after, and waits for a tap: nothing may sound by itself on a stage. */
  aside?: boolean;
  /** Where the large window ends, in points from the top of the reader: the page starts there. 0 while it is small, away or closed. */
  onRoom?: (points: number) => void;
  /** Asked to play where the window and the open list of recordings do not both fit: the list is to go. */
  onNarrow?: () => void;
}

/** In points: the handle under a large one with its line, and the least that one can be. */
const PULL = 25, SHORTEST = STRIP + LEAST + PULL;
/** The size someone gave it, on this device alone. */
const SIZE_KEY = 'hub.partReader.tube';
/** Two fingers that land this close together in time are one pinch, with one of them on the window and the other this near it. */
const TOGETHER_MS = 120, NEAR = 100;
/** How far apart two fingers are. Closer than fingers go, a twitch would double the window. */
const apart = (p: { x: number; y: number }, q: { x: number; y: number }) => Math.max(40, Math.hypot(p.x - q.x, p.y - q.y));
/** The pills over the page strip take this much, and count from this height of the reader on. */
const PILLS = 56, TALL = 900;
/** And the page number with the saved sign, under the top bar, and the page strip: a line alone keeps off those on a phone. */
const NUMBER = 42, SCRUB = 51;
/** From this width on, between a phone's notches, the window and the list of recordings stand side by side. */
const WIDE = 840;
/** A phone held sideways (readerYouTube.css has the same number), and the most a small one is there: a wider one is taller too. */
const LOW = 480, LOW_MOST = 320;
/** What the reader leaves the window. `top`, `bottom`: what it keeps clear of there, the notch and the home bar included. `start`: where a
 *  large one began, marking or not. `head`, `notes`, `foot`: where the bars end, the notes under them end, and the foot begins. `stands`: its corner now, '' with nowhere to stand.
 *  `two`: a score is beside the part. `cap`: a tool's card's height.
 *  `wide`, `most`: how wide a small one is drawn, and could be at most. */
interface Room { wide: number; most: number; top: number; bottom: number; start: number; head: number; notes: number; foot: number; page: number; full: number; stands: Corner | ''; two: boolean; cap: number }
/** Beside a score there is no large window: three things share the screen, and it would cover one of them. */
const twoUp = (reader: HTMLElement) => !!reader.querySelector(':scope > .dir-part-reader-duo[data-on]');
/** The height a large window was given, held to the page there is now: a phone may have been turned since. */
const tallest = (page: number, start: number) => Math.round(Math.max(SHORTEST, (page - start) * 0.65));
/** A small one is no wider than the page, and its video no taller than a large one's may be: that much of the music stays. */
const mostWide = (wide: number, page: number, start: number) => heldTo(Math.min(wide, page <= LOW ? LOW_MOST : wideOf(tallest(page, start) - STRIP - PULL)), Infinity);
/** What a large one is until someone gives it a height: a picture as wide as the page, `full` wide. */
const fullTall = (full: number) => STRIP + PULL + full * 9 / 16;
const tallAt = (asked: number, page: number, start: number) => Math.round(Math.max(SHORTEST, Math.min(asked, tallest(page, start))));
/** A closed window's frame is let go of after this long: a list that goes from one video to the next keeps it. */
const KEEP_MS = 30_000;

const WRONG: Record<Exclude<Trouble, ''>, string> = {
  offline: 'You are offline. YouTube needs the internet.',
  load: 'YouTube did not load. Check your internet, then try again.',
  owner: 'YouTube will not play this one here. Its owner may allow it only on YouTube, or it may be private or removed.',
  gone: 'This video was removed or is private.',
  video: 'YouTube stopped playing this video.',
};

const fxOn = FIXTURES_ON && !db;
/** The fixtures' answers. The first is Google's own sample video; the others are nobody's. */
const samples = (): Video[] => [
  { id: 'M7lc1UVf-VE', title: 'A sample video that plays', channel: 'Sample channel', at: '2013-06-20', seconds: 1344, views: 1_250_000, picture: 'https://i.ytimg.com/vi/M7lc1UVf-VE/mqdefault.jpg' },
  { id: 'xxxxxxxxxxx', title: 'A video YouTube will not play here, with a title long enough to need a second line on a phone and then some', channel: 'Another sample channel', at: '2024-11-02', seconds: 249, views: 843, picture: '' },
  { id: 'yyyyyyyyyyy', title: 'One that hides its views', channel: 'A third channel', at: '2026-12-20', seconds: 5025, picture: '' },
];
async function ask(op: 'search' | 'video', body: object): Promise<Video[]> {
  if (!fxOn) return (await call<{ videos: Video[] }>(op, body, 'youtubeSearch')).videos;
  await new Promise(r => setTimeout(r, 400));
  const words = (body as { words?: string }).words ?? '';
  if (/^full$/i.test(words)) throw new LibraryRefused('You have made all your new YouTube searches for today. You can still paste a link, or look on YouTube.');
  return op === 'video' ? [{ ...samples()[0], id: (body as { video: string }).video }] : /^nothing$/i.test(words) ? [] : samples();
}
const whyNot = (err: unknown) => (err instanceof LibraryRefused ? err.message : navigator.onLine ? 'That did not work. Try again in a moment.' : WRONG.offline);

/** YouTube's own mark, in its own shape and colour: it names where the videos come from. */
const Mark = () => <svg className="dir-reader-tube-mark" viewBox="0 0 24 24" aria-hidden="true"><path fill="#fff" d="M9 8h7.5v8H9z" /><path fill="#f03" d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z" /></svg>;
const Out = ({ href, children }: { href: string; children: string }) => <a href={href} target="_blank" rel="noopener">{children}<ExternalLink size={14} aria-hidden="true" /></a>;

/** Asked once for each person on a device, before anything reaches YouTube (its terms ask for it). */
function Agree({ onAnswer }: { onAnswer: (yes: boolean) => void }) {
  const panel = useModalA11y<HTMLDivElement>(() => onAnswer(false), true, { closeOnBack: true });
  return (
    <div className="dir-reader-tube-sheet" role="dialog" aria-modal="true" aria-labelledby="tube-agree" tabIndex={-1} ref={panel}>
      <h3 id="tube-agree">Before you use YouTube here</h3>
      <p>The videos come from YouTube, which belongs to Google. When you search, the Hub sends YouTube your words, but not your name. When you see its pictures or play a video, YouTube learns your internet address, which video it is, and the kind of device and browser you have. It may save cookies on this device and show ads. The Hub never tells YouTube your name or your email.</p>
      <p>By pressing “I agree”, you agree to the YouTube Terms of Service and to the Hub’s privacy page.</p>
      <p className="dir-reader-tube-links">
        <Out href="https://www.youtube.com/t/terms">YouTube Terms of Service</Out>
        <Out href={`${ORG.basePath}privacy`}>What the Hub keeps about you</Out>
        <Out href="https://policies.google.com/privacy">Google Privacy Policy</Out>
      </p>
      <div className="dir-reader-tube-answer">
        <button type="button" onClick={() => onAnswer(false)}>Not now</button>
        <button type="button" data-main="" onClick={() => onAnswer(true)}>I agree</button>
      </div>
    </div>
  );
}

/** `off`: what went wrong was the Undo. `refused`: the Hub said no, and trying again changes nothing. */
type Adding = { step: '' | 'busy' | 'added' | 'had' | 'undone' | 'tight' } | { step: 'wrong'; off: boolean; why: string; refused: boolean };
/** Those being taken off, or just taken off, by the recording's id: a list that has not heard yet still has them. */
const leaving = new Map<string, Promise<void>>();
/** A video added to a piece with nothing asked, and taken off again. Both doors use it: a tap on a result, whose word is in the window, and the plus, whose word is under the result. */
function useAdding(owner: string, missed: (what: string) => void) {
  const [now, setNow] = useState<Adding>({ step: '' });
  /** The piece it is said of. */
  const [of, setOf] = useState('');
  /** "No room for it now" is said over what is there, for a moment: what went wrong, or the Undo, comes back after it. */
  const [full, setFull] = useState(false);
  useEffect(() => { if (!full) return; const id = setTimeout(() => setFull(false), SAY_MS / 2); return () => clearTimeout(id); }, [full]);
  /** The last one asked for: how an earlier one went is not said here. */
  const turn = useRef(0), last = useRef<{ v: Video; piece: YouTubeProps['piece']; id: string } | null>(null);
  const run = async (it: { v: Video; piece: YouTubeProps['piece'] }, off: boolean, what: () => Promise<Adding>) => {
    const mine = ++turn.current;
    setNow({ step: 'busy' });
    const then = await what().catch((err: unknown): Adding => ({ step: 'wrong', off, why: whyNot(err), refused: err instanceof LibraryRefused }));
    if (mine === turn.current) setNow(then);
    // Its window or its sheet is gone, or another video is in it.
    else if (then.step === 'wrong') missed(`“${it.v.title}” ${off ? 'is still with' : 'was not added to'} “${it.piece.title}”. ${then.why}`);
  };
  useEffect(() => () => { turn.current = -1; }, []);
  const add = (v: Video, piece: YouTubeProps['piece']) => {
    const it = last.current = { v, piece, id: '' };
    setOf(piece.key);
    noteTitles([v]); // before the row is there, so the list has its title at once
    void run(it, false, async () => { await Promise.allSettled(leaving.values()); const { id, had } = await addVideo({ piece: piece.key, title: piece.title, video: v.id }); it.id = id; return { step: had ? 'had' : 'added' }; });
  };
  const undo = () => {
    const it = last.current;
    if (!it?.id) return;
    const off = deleteRecording(owner, it.id);
    leaving.set(it.id, off);
    void run(it, true, async () => { try { await off; } catch (err) { leaving.delete(it.id); throw err; } return { step: 'undone' }; });
  };
  return {
    now, add, full,
    /** What is said on this piece: a page turned to another takes the words and the Undo with it, but never what went wrong. */
    on: (key: string): Adding => (full ? { step: 'tight' } : now.step === 'wrong' || of === key ? now : { step: '' }),
    again: () => { if (now.step === 'wrong' && now.off) undo(); else if (last.current) add(last.current.v, last.current.piece); },
    undo,
    /** Asked to be a window or a line where there is no place for it: it stays what it was, and says so. */
    tight: setFull,
    clear: () => { turn.current++; setNow({ step: '' }); setFull(false); },
  };
}
const SAID = { '': '', busy: 'One moment…', added: 'Added to this piece', had: 'Already with this piece', undone: 'Taken off this piece', tight: 'No room for it now' };
/** What went wrong is short: on the smallest phone, in the largest words, it shares one line with Try again. */
const saidOf = (a: Adding) => (a.step !== 'wrong' ? SAID[a.step] : a.off ? 'Not taken off' : 'Not added');

function Result({ v, owner, piece, today, kept, missed, onPlay }: { v: Video; owner: string; piece: YouTubeProps['piece']; today: string; kept: boolean; missed: (what: string) => void; onPlay: () => void }) {
  const { now, add, undo } = useAdding(owner, missed);
  return (
    <li>
      <button type="button" className="dir-reader-tube-video" onClick={onPlay} aria-label={`Play ${v.title}${!piece.key ? '' : kept ? ', already with this piece' : ' and add it to this piece'}`}>
        <span className="dir-reader-tube-picture">{v.picture ? <img src={v.picture} alt="" loading="lazy" /> : <Play size={22} aria-hidden="true" />}</span>
        <span>
          <b>{v.title}</b>
          <small>{v.channel}</small>
          <small>{[lengthWords(v.seconds), viewWords(v.views), agoWords(v.at, today)].filter(Boolean).join(' · ')}</small>
        </span>
      </button>
      {/* One button all along, so the keys stay on it. */}
      {piece.key && <button type="button" className="dir-reader-tube-add" aria-disabled={kept || now.step === 'busy' || undefined} onClick={() => { if (!kept && now.step !== 'busy') add(v, piece); }}
        aria-label={kept ? `${v.title} is with this piece` : `Add ${v.title} without playing it`} title={kept ? 'With this piece' : 'Add without playing'}>{kept ? <Check size={22} aria-hidden="true" /> : <Plus size={22} aria-hidden="true" />}</button>}
      <p className="dir-reader-tube-kept" role="status">{saidOf(now)}{now.step === 'wrong' ? `. ${now.why}` : ''}{now.step === 'added' && <button type="button" onClick={e => { (e.currentTarget.closest('li')?.querySelector('.dir-reader-tube-add') as HTMLElement | null)?.focus(); undo(); }} aria-label={`Undo: take ${v.title} off this piece`}>Undo</button>}</p>
    </li>
  );
}

function Search({ owner, piece, missed, onPlay, onClose }: { owner: string; piece: YouTubeProps['piece']; missed: (what: string) => void; onPlay: (v: Video, kept: boolean) => void; onClose: () => void }) {
  const panel = useModalA11y<HTMLDivElement>(onClose, true, { closeOnBack: true });
  const [text, setText] = useState(() => searchWords(`${piece.composer} ${piece.title}`));
  const [now, setNow] = useState<{ busy?: true; wrong?: string; videos?: Video[] }>({});
  const link = videoIn(text);
  /** The last question asked: an answer to an earlier one is dropped. */
  const turn = useRef(0);
  const go = async (e: FormEvent) => {
    e.preventDefault();
    if (!searchWords(text) || now.busy) return;
    if (link === '') { setNow({ wrong: 'That link does not open one video. Open the video on YouTube, then copy its link.' }); return; }
    const mine = ++turn.current;
    setNow({ busy: true });
    try {
      const videos = await (link ? ask('video', { video: link }) : ask('search', { words: searchWords(text) }));
      if (mine === turn.current) setNow({ videos });
    } catch (err) { if (mine === turn.current) setNow({ wrong: whyNot(err) }); }
  };
  useEffect(() => () => { turn.current = -1; }, []);
  /** The videos this piece has. Not known (no answer yet): the Hub adds none twice. */
  const [rows, setRows] = useState<Recording[] | null>(null);
  useEffect(() => watchRecordings(owner, setRows), [owner]);
  const kept = (id: string) => !!rows?.some(r => r.piece === piece.key && r.video === id && !leaving.has(r.id));
  const today = new Date().toLocaleDateString('en-CA');
  return (
    <div className="dir-reader-tube-sheet" data-kind="search" role="dialog" aria-modal="true" aria-labelledby="tube-search" tabIndex={-1} ref={panel}>
      <header>
        <h3 id="tube-search"><Mark />YouTube</h3>
        <button type="button" onClick={onClose} aria-label="Close"><X size={22} aria-hidden="true" /></button>
      </header>
      <form onSubmit={go} role="search">
        <input type="search" enterKeyHint="search" value={text} maxLength={500} aria-label="Search YouTube, or paste a link" placeholder="Search, or paste a link"
          onChange={e => setText(e.target.value)} />
        <button type="submit" data-main="" disabled={!searchWords(text) || now.busy}>{link === null ? 'Search' : 'Open link'}</button>
      </form>
      <div className="dir-reader-tube-found">
        <p role="status">{now.busy ? 'Looking…' : now.videos && !now.videos.length ? 'Nothing found. Try other words.' : now.videos && piece.key ? 'Tap a video to play it and add it to this piece.' : ''}</p>
        {now.wrong && <p role="alert">{now.wrong}</p>}
        {!!now.videos?.length && <ul>{now.videos.map(v => <Result key={v.id} v={v} owner={owner} piece={piece} today={today} kept={kept(v.id)} missed={missed} onPlay={() => onPlay(v, kept(v.id))} />)}</ul>}
      </div>
      <footer><Out href={link === null ? searchPage(searchWords(text)) : link ? videoPage(link) : 'https://www.youtube.com/'}>Look on YouTube</Out></footer>
    </div>
  );
}

/** How long "Added to this piece" and its Undo stay. Later, it is Delete in the list. */
const SAY_MS = 8000;
const AT_REST: TubeView = { playing: false, waits: false, at: 0, to: 0, rate: 1, loop: false, trouble: '' };

export default function ReaderYouTube({ ref, owner, piece, aside = false, onRoom, onNarrow }: YouTubeProps) {
  /** Until the list is there to hear it: nothing. */
  const list = useRef<(what: string) => void>(() => {});
  const missed = (what: string) => list.current(what);
  /** The recordings take a video just found, so their bar drives it; until they ask for it, it plays by itself. */
  const bar = useRef<(v: { id: string; title: string }, open: (to: (v: VideoView) => void) => VideoPlayer) => void>((_, open) => open(() => {}).play());
  const { now, on, add, full, again, undo, tight, clear } = useAdding(owner, missed);
  const adding = on(piece.key);
  const layer = useRef<HTMLDivElement>(null), box = useRef<HTMLDivElement>(null), frame = useRef<HTMLIFrameElement>(null);
  const [sheet, setSheet] = useState<'' | 'agree' | 'search'>('');
  /** The video in the window. '' with a frame: closed, and its frame kept a little. */
  const [video, setVideo] = useState('');
  /** What it is called: on screen only, never stored. */
  const [name, setName] = useState('');
  const [framed, setFramed] = useState(false);
  const [view, setView] = useState(AT_REST);
  /** On a phone the recordings open over the foot, so it begins at the top. */
  const [corner, setCorner] = useState<Corner>(() => (innerWidth < 600 ? 'tr' : 'br'));
  /** Put away, and paused: pushed off a side, where a tab brings it back, or a line with its name (#reader-tube-line). */
  const [away, setAway] = useState<'' | 'left' | 'right' | 'line'>('');
  const line = away === 'line', tabbed = !!away && !line;
  // The size it was given stays: thrown, turned with the device, closed and opened again. Drawn, it is held to the room there is.
  const [was] = useState(() => { try { return keptSize(localStorage.getItem(SIZE_KEY)); } catch { return keptSize(null); } });
  const [big, setBig] = useState(was.big);
  /** The large one's height, once someone has set it. 0: never, and it goes with the page's width (`fullTall`). */
  const [asked, setAsked] = useState(was.tall);
  const [size, setSize] = useState(was.wide);
  useEffect(() => { try { localStorage.setItem(SIZE_KEY, JSON.stringify({ wide: size, big, tall: asked })); } catch { /* private mode: for this time only */ } }, [size, big, asked]);
  const [room, setRoom] = useState<Room>({ wide: Math.min(was.wide, MIDDLE), most: MIDDLE, top: 0, bottom: 0, start: 0, head: 0, notes: 0, foot: 0, page: 0, full: 0, stands: 'br', two: false, cap: 0 });
  const { top, bottom, start: began, page } = room;
  // Put away it is small: it was pushed off beside a score, and the score may have gone since.
  const large = big && !room.two && !away;
  const tube = useRef<Tube | null>(null);
  const seen = useRef(AT_REST);
  /** Who asked for the video in the window, and is told of it. */
  const teller = useRef<((v: VideoView) => void) | null>(null);
  const answer = useRef<((yes: boolean) => void) | null>(null);
  /** It was playing when it was put away: it goes on when it is back. */
  const goOn = useRef(false);
  /** Asked to play, and not heard to yet: put away meanwhile, it goes on all the same. */
  const asking = useRef(false);
  const hidden = useRef(false);
  /** Out of sight, but for having been pushed off the side: concert mode, a sheet over it, closed. */
  const outNow = useRef(false);
  const asideNow = useRef(aside);
  const drop = useRef(0);
  /** The finger moving the window, and the one making it taller. */
  const held = useRef<{ id: number; sx: number; sy: number; from: DOMRect; page: DOMRect; moved: boolean; x: number; y: number; trail: ReturnType<typeof trail> } | null>(null);
  const pull = useRef<{ id: number; y: number; h: number; kept: number } | null>(null);
  /** The finger on the edge beside a small one. `way`: 1 where the edge is at its right. */
  const edge = useRef<{ id: number; x: number; wide: number; way: number; now: number } | null>(null);
  /** The fingers down on the window, and two of them sizing it. `fx`, `fy`: the place on the window between them. `by`: how far apart they are now, of what they were.
   *  `sized`: they have moved apart or together, and were not only put down. */
  const fingers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ ids: number[]; gap: number; fx: number; fy: number; wide: number; big: boolean; more: number; by: number; sized: boolean } | null>(null);
  const pinched = useRef(-Infinity);
  /** When a Pencil was last on the page: no end to it while it is. */
  const pen = useRef(-Infinity);
  /** The last finger to land beside the window. */
  const beside = useRef<{ id: number; x: number; y: number; t: number; on: Element } | null>(null);

  /** One object until the speed changes: the bar is drawn again only when something on it differs (`viewKept`). */
  const tune = useRef(NO_VIEW.tune);
  const tell = (v: TubeView, closed?: true) => teller.current?.({ playing: v.playing, waits: v.waits, at: v.at, from: 0, to: v.to, tune: tune.current.rate === v.rate ? tune.current : (tune.current = { ...NO_VIEW.tune, rate: v.rate }), loop: v.loop, trouble: v.trouble ? 'sound' : '', ...(closed ? { closed } : {}) });
  const heard = (v: TubeView) => {
    // YouTube's own buttons, a headphone's, or a slow start: nothing plays while it is out of sight.
    if (v.playing && hidden.current) { goOn.current = true; tube.current?.pause(); return; }
    if (v.playing || v.trouble) asking.current = false;
    // Also from YouTube's own button: one thing sounds at a time in the reader.
    if (v.playing && !seen.current.playing) soundsNow(me);
    seen.current = v; setView(v); tell(v);
  };
  /** Another sound begins, or the microphone opens: it stops, and does not go on by itself. */
  const [me] = useState(() => ({ pause: () => { goOn.current = asking.current = false; tube.current?.pause(); } }));
  const go = () => { goOn.current = false; asking.current = true; soundsNow(me); tube.current?.play(); };
  const putAway = () => { if (seen.current.playing || asking.current) goOn.current = true; asking.current = false; hidden.current = true; tube.current?.pause(); };
  /** The keys go back to the reader, or a pedal would do nothing. */
  const toReader = () => layer.current?.closest<HTMLElement>('[tabindex="-1"]')?.focus({ preventScroll: true });
  useEffect(() => onMicTaken(me.pause), [me]);
  // What was measured goes with it: nothing measures while it is gone, and the next one begins from the reader as it stands.
  const letGo = () => { clearTimeout(drop.current); tube.current?.end(); tube.current = null; setFramed(false); setRoom(r => ({ ...r, page: 0 })); };
  /** A hand has sized it: what it drew goes, and what was decided shows. */
  const unhand = (el: HTMLElement) => {
    edge.current = pinch.current = null;
    for (const a of ['data-moving', 'data-pinch', 'data-line-next']) el.removeAttribute(a);
    for (const p of ['left', 'top', '--tube-wide', '--tube-high', '--tube-strip', '--tube-tall']) el.style.removeProperty(p);
  };
  const shut = (byHand: boolean) => {
    me.pause();
    // Its frame stays a little, and a headphone's button could start it again.
    hidden.current = true;
    held.current = pull.current = null;
    const el = box.current;
    if (el) { stopGlide(el); el.style.transform = ''; el.removeAttribute('data-moving'); unhand(el); }
    fingers.current.clear(); layer.current?.removeAttribute('data-held');
    if (byHand) tell({ ...seen.current, playing: false }, true);
    teller.current = null;
    setVideo('');
    clear(); // one still on its way is told of by the list
    clearTimeout(drop.current);
    if (byHand) letGo(); else drop.current = window.setTimeout(letGo, KEEP_MS);
  };
  // Drawn where it stands first: put away, its tab has a place where a large one may have none.
  const back = () => { flushSync(() => setAway('')); if (outNow.current) clearTheWay(); hidden.current = outNow.current; if (goOn.current && !outNow.current) go(); };
  // The player bar keeps an old `play`: it asks for today's list, not the one that was open then.
  const narrowNow = useRef(onNarrow);
  useEffect(() => { narrowNow.current = onNarrow; });
  /** On a phone the list of recordings leaves the window no place, so it would neither show nor play; nor would a large one over the list on
   *  an iPad on its side. A window that has a place leaves the list where it is. In the same tap, or YouTube may not start. */
  const clearTheWay = () => {
    const reader = layer.current?.parentElement;
    if (!narrowNow.current || !reader) return;
    // The foot's borders are the notches (#reader-notch): what is inside them is what there is.
    if (!outNow.current && (reader.clientHeight >= TALL || (reader.querySelector(':scope > .dir-part-reader-foot') ?? reader).clientWidth >= WIDE)) return;
    flushSync(narrowNow.current);
    flushSync(() => layNow.current());
  };
  /** And an old `play` asks for today's: whether it is a line now, and where. */
  const playNow = useRef(() => {});

  /** The video in the window, its frame made if there is none: at once, so a play in the same tap reaches it. */
  const start = (id: string, to: ((v: VideoView) => void) | null, called: string) => {
    if (teller.current) tell({ ...seen.current, playing: false }, true);
    teller.current = to;
    clearTimeout(drop.current);
    goOn.current = asking.current = false;
    hidden.current = asideNow.current;
    seen.current = AT_REST;
    clear(); // what was said of the video before
    flushSync(() => { setFramed(true); setVideo(id); setName(called); setView(AT_REST); setSheet(''); });
    // No place for it now: it waits until there is. Put away, it stays so until it is played, or with no place it would be gone.
    if (outNow.current || away) hidden.current = true;
    tube.current ??= steer(frame.current!, v => heardNow.current(v));
    tube.current.show(id);
    sayPlaying();
  };
  const heardNow = useRef(heard);
  useEffect(() => { heardNow.current = heard; });

  /** The answer to "may YouTube be used?", asked if it never was. */
  const mayI = () => {
    if (agreed(owner)) return Promise.resolve(true);
    answer.current?.(false);
    setSheet('agree');
    return new Promise<boolean>(done => { answer.current = done; });
  };
  const answered = (yes: boolean) => {
    if (yes) { try { localStorage.setItem(AGREED, owner); } catch { /* private mode: asked again next time */ } }
    setSheet('');
    answer.current?.(yes);
    answer.current = null;
  };

  const drive = (id: string, to: (v: VideoView) => void, called: string): VideoPlayer => {
    start(id, to, called);
    /** Another video, or the window's own close, has ended this one: its bar's last calls do nothing. */
    const mine = () => teller.current === to;
    return {
      play: () => { if (mine()) playNow.current(); },
      pause: () => { if (mine()) me.pause(); },
      seek: s => { if (mine()) tube.current?.seek(s); },
      tune: t => { if (mine()) tube.current?.speed(t.rate); },
      repeat: on => { if (mine()) tube.current?.repeat(on); },
      close: () => { if (mine()) shut(false); },
    };
  };

  const door: YouTubeDoor = {
    open: async (id, to, called) => (await mayI() ? drive(id, to, called) : null),
    // At once: the question's own step back in the history and this sheet's step forward cancel out only in one go.
    async search() { if (await mayI()) flushSync(() => setSheet('search')); },
    named: setName,
    missed(say) { list.current = say; },
    found(play) { bar.current = play; },
  };
  // One handle for as long as it is on screen, always with today's answers: the reader may keep it in its state.
  const doorNow = useRef(door);
  useEffect(() => { doorNow.current = door; });
  useImperativeHandle(ref, () => ({ open: (id, to, called) => doorNow.current.open(id, to, called), search: () => doorNow.current.search(), named: setName, missed: say => doorNow.current.missed(say), found: play => doorNow.current.found(play) }), []);

  // ── What it keeps clear of ──
  /** The reader as it stands: its bars, the marking tools, the piano, the open cards. By class name, from the reader itself. */
  const lay = () => {
    const reader = layer.current?.parentElement, el = box.current;
    if (!reader || !el || held.current || edge.current || pinch.current) return;
    const own = (name: string) => reader.querySelector<HTMLElement>(`:scope > .${name}`);
    const page = reader.clientHeight, wide = reader.clientWidth, draw = reader.hasAttribute('data-draw'), out = reader.dataset.bars === 'off';
    const bars = ['dir-part-reader-head', 'dir-part-reader-foot', 'dir-part-reader-scrub', 'dir-part-reader-float'].map(own);
    // Turned while the bars are away: they are measured as they will be when they are back, at once and unseen.
    const turned = out && room.page !== page;
    if (turned) { for (const b of bars) if (b) b.style.transition = 'none'; delete reader.dataset.bars; }
    const head = own('dir-part-reader-head'), kit = own('dir-part-reader-kit'), piano = own('dir-reader-piano');
    const under = (e: HTMLElement | null) => (e?.offsetHeight ? e.offsetTop + e.offsetHeight : 0);
    const all = reader.getBoundingClientRect();
    const seenAt = (e: Element): Box => { const r = e.getBoundingClientRect(); return { x: r.x - all.x, y: r.y - all.y, w: r.width, h: r.height }; };
    /** Where a card stands once it is there: it grows into its place. */
    const placed = (e: HTMLElement): Box => {
      let x = 0, y = 0;
      for (let p: HTMLElement | null = e; p && p !== reader; p = p.offsetParent as HTMLElement | null) { x += p.offsetLeft; y += p.offsetTop; }
      return { x, y, w: e.offsetWidth, h: e.offsetHeight };
    };
    const over: Over[] = [];
    for (const c of reader.querySelectorAll<HTMLElement>('.dir-part-reader-changes-at:not([hidden], [data-closing]) > :is(.dir-part-reader-sheet, .dir-part-reader-changes)')) if (c.offsetHeight) over.push({ ...placed(c), gives: c.parentElement!.hasAttribute('data-tool') && (draw || !c.querySelector('.dir-reader-rec[data-phase="took"]')) }); // a finished take is in the middle of the page (#reader-rec-screen): shorter, it would still be under it
    for (const c of kit?.querySelectorAll<HTMLElement>(':scope > :is(.dir-part-reader-tray, .dir-part-reader-sheet)') ?? []) if (c.offsetHeight) over.push(seenAt(c)); // the layers' card is there while shut
    for (const c of piano?.querySelectorAll<HTMLElement>(':scope .dir-reader-piano-card') ?? []) if (c.offsetHeight) over.push(seenAt(c));
    // By place in the page, not on the screen: a bar may be on its way in.
    // On a phone held sideways the page strip goes under it, or the window would reach over the top bar.
    const feet = [own('dir-part-reader-foot'), own('dir-part-reader-scrub')].filter(e => e?.offsetHeight && (page > LOW || !e.matches('.dir-part-reader-scrub'))).map(e => e!.offsetTop);
    // The tuner and the metronome float over the strip. Where there is height for it without covering the page's arrow, they stay in reach.
    const pills = own('dir-part-reader-float[data-at="bottom"]');
    if (page >= TALL && pills?.childElementCount && pills.offsetParent) feet.push(pills.offsetTop - PILLS);
    let top = under(head), foot = Math.min(page, ...feet);
    // Notes over the page, their Got it with them. A line that goes by itself (`-hint`) moves nothing.
    let notes = [...reader.querySelectorAll<HTMLElement>(':scope > :is(.dir-part-reader-tip, .dir-part-reader-note), :scope > .dir-part-reader-over > .dir-part-reader-note')].reduce((y, n) => (n.offsetHeight ? Math.max(y, placed(n).y + n.offsetHeight) : y), 0);
    // Bars that hide leave it where it is: it hops for nobody, and a page under a large one stays put (#reader-still).
    if (out && !turned) { top = room.head; notes = room.notes; foot = room.foot; }
    const bare = { head: top, notes, foot };
    // The large one's own top: the page was laid out under it, and must not move as marking begins.
    const start = draw && room.page === page && room.start ? room.start : top;
    const large = big && !twoUp(reader) && !away;
    // The marking tools and the piano can be anywhere: the small one stands between them and the nearer end of the page.
    let tools = 0, low = foot;
    for (const b of [kit?.querySelector('.dir-part-reader-tools'), piano]) {
      if (!b || !(b as HTMLElement).offsetHeight) continue;
      const r = b === piano ? placed(piano) : seenAt(b);
      if (large) over.push(r);
      else if (r.y + r.h / 2 > page / 2) low = Math.min(low, r.y);
      else tools = Math.max(tools, r.y + r.h);
    }
    // A line is small enough to stand clear of them, of the page strip, and of the page number and the saved sign: by their being there, since they may be away with the bars.
    const numbers = [...own('dir-part-reader-float[data-at="top"]')?.children ?? []] as HTMLElement[];
    const number = line && numbers.length ? Math.max(NUMBER, ...numbers.map(n => n.offsetTop + n.offsetHeight)) : 0;
    const strip = line && low === foot && page <= LOW && own('dir-part-reader-scrub') ? SCRUB : 0, pill = line && low === foot && page < TALL && pills?.childElementCount ? PILLS : 0;
    if (turned) { reader.dataset.bars = 'off'; void reader.offsetHeight; for (const b of bars) if (b) b.style.transition = ''; }
    // The camera's side of a phone held sideways (#reader-notch), from the reader itself: marking, there is no bar to ask.
    const look = getComputedStyle(reader), left = parseFloat(look.getPropertyValue('--rd-l')) || 0, right = parseFloat(look.getPropertyValue('--rd-r')) || 0;
    // Past the page's arrows on a phone (readerYouTube.css).
    const side = (line && parseFloat(getComputedStyle(el).getPropertyValue('--line-in'))) || 12;
    const cropping = !!own('crop-mode');
    const most = mostWide(wide - 24 - left - right, page, start), want = heldTo(size, most);
    // Above the video: the strip, what went wrong, and a line at the top and the foot. What went wrong takes more lines in a narrower
    // window, so it is measured at the width that is asked about: at today's, a width could fit until it was drawn, without end.
    const trouble = el.querySelector<HTMLElement>('.dir-reader-tube-wrong'), more = (w: number) => {
      if (!trouble?.offsetHeight) return stripOf(w) + 2;
      trouble.style.cssText = `width: ${w - 2}px; transition: none`; // with less motion asked for, a width too takes a moment to be true
      const h = stripOf(w) + 2 + trouble.offsetHeight;
      trouble.style.cssText = '';
      return h;
    };
    /** Where it stands, this wide, with the page's room beginning at `from`, and this much more kept free at the top and the foot. */
    const put = (from: number, w: number, above = 0, below = 0) => {
      const h = line ? el.offsetHeight : more(w) + highOf(w); // a line is as tall as its words
      const high = Math.max(from, tools) + above, end = low - below;
      const at = (c: Corner): Box => ({ x: c[1] === 'l' ? side + left : wide - side - right - w, y: Math.max(0, c[0] === 't' ? Math.min(high + 8, page - h) : end - 8 - h), w, h });
      const largeAt: Box = { x: 0, y: from, w: wide, h: Math.max(SHORTEST, start + tallAt(asked || fullTall(wide), page, start) - from) };
      // Put away, its tab keeps off what is open too.
      const tab: Box = { x: away === 'left' ? 0 : wide - 46 - right, y: corner[0] === 't' ? high + 40 : low - 130, w: 46 + (away === 'left' ? left : right), h: 90 };
      // The tools or the piano, dragged to the middle of a phone, may leave too little at either end.
      // And a video taller than it must be never goes over a bar.
      const squeezed = (line || high > top || low < foot || highOf(w) > LEAST) && end - high < h + 8;
      const stands = cropping ? '' : tabbed ? standsAt(corner, () => tab, over.map(o => ({ ...o, gives: false }))) : large ? (clearAtTop(largeAt, over) ? corner : '') : squeezed ? '' : standsAt(corner, at, over);
      return { stands, top: large ? from : high, end, now: large ? largeAt : at(stands || corner) };
    };
    // A line clear of all that floats, or of as much as there is room for: over a pill is better than gone. Clear of a note where it can be, and a large one of the foot too. No video goes for a note: with no place left it lies over it.
    const place = (w0: number) => { const w = line ? el.offsetWidth : w0, from = Math.max(top, notes), free = line && [[from, number, strip + pill], [top, number, strip + pill], [top, number, strip], [top, 0, strip]].map(([y, above, below]) => put(y, w, above, below)).find(p => p.stands); if (free) return free; const noted = put(from, w); return noted.stands && (!large || noted.now.y + noted.now.h <= foot) ? noted : put(top, w); };
    // With no free corner at its own size it is drawn smaller, and has its size back when there is room (#reader-tube-size).
    const drawn = (!large && !away && widest(want, w => place(w).stands !== '')) || want, { stands, now, top: from, end } = place(drawn);
    // A tool's card under a window at the top is as tall as what is left there, and scrolls.
    const caps = stands && !tabbed && (large || stands[0] === 't') ? over.filter(o => o.gives && o.x < now.x + now.w && now.x < o.x + o.w).map(o => cardRoom(now, o)) : [];
    const next: Room = { top: from, bottom: page - (large ? foot : end), start, ...bare, page, full: wide, stands, two: twoUp(reader), wide: drawn, most, cap: caps.length ? Math.min(...caps) : 0 };
    if ((Object.keys(next) as (keyof Room)[]).some(k => next[k] !== room[k])) setRoom(next);
  };
  const layNow = useRef(lay);
  useLayoutEffect(() => { layNow.current = lay; });
  useLayoutEffect(() => { layNow.current(); }, [framed, big, corner, away, asked, size]);
  useEffect(() => {
    const reader = layer.current?.parentElement;
    if (!reader || !framed) return;
    let due = 0;
    const known = new WeakSet<Element>();
    const size = new ResizeObserver(() => layNow.current());
    const watch = () => {
      for (const el of [reader, box.current, ...reader.querySelectorAll(':scope > :is(.dir-part-reader-head, .dir-part-reader-foot, .dir-part-reader-scrub, .dir-part-reader-tip, .dir-part-reader-note), .dir-part-reader-changes-at > *, .dir-reader-piano-card')]) if (el && !known.has(el)) { known.add(el); size.observe(el); }
    };
    const soon = () => { due ||= requestAnimationFrame(() => { due = 0; watch(); layNow.current(); }); };
    // What opens, goes, or is dragged: the piano and the marking tools move by their style alone.
    // Its own box it moves and measures by itself.
    const come = new MutationObserver(seen => { if (seen.some(m => !box.current?.contains(m.target))) soon(); });
    come.observe(reader, { childList: true, subtree: true, attributes: true, attributeFilter: ['style', 'hidden', 'data-closing', 'data-on', 'data-open', 'data-draw', 'data-bars'] });
    reader.addEventListener('transitionend', soon);
    watch();
    return () => { cancelAnimationFrame(due); come.disconnect(); size.disconnect(); reader.removeEventListener('transitionend', soon); };
  }, [framed]);

  // Out of sight, it stops; back in sight, it goes on as it was.
  const out = aside || sheet !== '' || !video || !room.stands;
  useEffect(() => {
    // Whatever was asked of it meanwhile, a headphone's Play too.
    if (asideNow.current && !aside) goOn.current = false;
    asideNow.current = aside;
    if (out === outNow.current) return;
    outNow.current = out;
    if (out) { putAway(); return; }
    if (away) return;
    hidden.current = false;
    if (goOn.current) go();
  });
  const shutSheet = () => { if (sheet === 'agree') answered(false); else setSheet(''); };
  // Concert mode shuts a sheet too, with "not now" for an answer: a question must not come back over the music hours later.
  if (aside && sheet) setSheet('');
  useEffect(() => { if (aside) { answer.current?.(false); answer.current = null; } });
  useEffect(() => () => { clearTimeout(drop.current); tube.current?.end(); answer.current?.(false); }, []);

  // A touch on the video gives YouTube the keys, and a page-turn pedal is keys. They come back to the
  // reader a moment later, once the touch is done; not when someone went into the video with Tab.
  useEffect(() => {
    let tab = 0, wait = 0;
    const key = (e: globalThis.KeyboardEvent) => { if (e.key === 'Tab') tab = e.timeStamp; };
    const lost = (e: Event) => {
      if (document.activeElement !== frame.current || !frame.current || e.timeStamp - tab < 500) return;
      clearTimeout(wait);
      wait = window.setTimeout(() => {
        if (document.activeElement !== frame.current) return;
        frame.current?.blur();
        window.focus();
        toReader();
      }, 400);
    };
    window.addEventListener('keydown', key, true);
    window.addEventListener('blur', lost);
    return () => { clearTimeout(wait); window.removeEventListener('keydown', key, true); window.removeEventListener('blur', lost); };
  }, []);

  // ── Moved ──
  const dragged = useRef(false);
  /** Put where it rests, and slid there from where it is on the screen now. */
  const rest = (c: Corner, to: typeof away, wide = size) => {
    const el = box.current!, was = el.getBoundingClientRect();
    stopGlide(el);
    el.style.transform = '';
    unhand(el);
    flushSync(() => { setCorner(c); setAway(to); setSize(wide); });
    flushSync(() => layNow.current()); // what opened meanwhile is made room for first: one slide, to where it stays
    const is = el.getBoundingClientRect();
    glide(el, was.x - is.x, was.y - is.y);
  };
  /** What last touched the window: a click does not say, in every browser. */
  const tapped = useRef('');
  /** A hand that writes rests on the page, and on the window: none of it moves, sizes or presses anything. */
  const writes = (e: { pointerType: string; timeStamp: number }) => e.pointerType === 'touch' && e.timeStamp - pen.current < PALM_MS;
  const down = (e: ReactPointerEvent<HTMLButtonElement>) => {
    dragged.current = false;
    const el = box.current;
    if (large || held.current || e.button !== 0 || !el || writes(e)) return;
    const from = el.getBoundingClientRect();
    stopGlide(el);
    const home = el.getBoundingClientRect();
    e.currentTarget.setPointerCapture(e.pointerId);
    held.current = { id: e.pointerId, sx: e.clientX - (from.x - home.x), sy: e.clientY - (from.y - home.y), from: home, page: layer.current!.getBoundingClientRect(), moved: from.x !== home.x || from.y !== home.y, x: 0, y: 0, trail: trail() };
    held.current.trail.add(e);
    if (held.current.moved) move(e);
  };
  const move = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const d = held.current, el = box.current;
    if (!d || d.id !== e.pointerId || !el) return;
    d.trail.add(e);
    d.x = e.clientX - d.sx;
    // Past the sides, never past the bars.
    d.y = Math.min(Math.max(e.clientY - d.sy, d.page.y + top - d.from.y), d.page.bottom - bottom - d.from.bottom);
    if (!d.moved && Math.hypot(d.x, d.y) < 6) return;
    d.moved = true;
    // The video takes no touch while the window moves, or the finger would be lost over it.
    el.setAttribute('data-moving', '');
    el.style.transform = `translate(${d.x}px, ${d.y}px)`;
  };
  const up = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const d = held.current, el = box.current;
    if (!d || d.id !== e.pointerId || !el) return;
    held.current = null;
    el.removeAttribute('data-moving');
    if (!d.moved) { layNow.current(); return; }
    dragged.current = true;
    if (e.type === 'pointerup') d.trail.add(e);
    const l = landing({ x: d.from.x - d.page.x + d.x, y: d.from.y - d.page.y + d.y, w: d.from.width, h: d.from.height }, e.type === 'pointerup' ? d.trail.speed(e.timeStamp) : { x: 0, y: 0 }, { w: d.page.width, h: d.page.height });
    if (l.away) putAway();
    rest(l.corner, l.away || (line ? away : ''));
  };
  const nextCorner = (e: MouseEvent) => {
    if (dragged.current && e.detail) { dragged.current = false; return; }
    if (large) return;
    // A line with little room beside it has two places, not four.
    const full = line && box.current!.offsetWidth > layer.current!.clientWidth - 160;
    rest(full ? `${at[0] === 't' ? 'b' : 't'}${at[1]}` as Corner : CORNERS[(CORNERS.indexOf(at) + 1) % CORNERS.length], line ? away : '');
  };
  // A key pressed it: the keys go on to what took its place. A finger's go to the reader, or a pedal would press what it touched.
  const keysOn = (byKey: boolean) => { if (byKey) (layer.current?.querySelector<HTMLElement>('.dir-reader-tube-tab') ?? box.current?.querySelector('button'))?.focus(); else toReader(); };
  /** A line with its name (#reader-tube-line). YouTube allows no sound without its picture, so it pauses. With no place for the line it stays a window. */
  const toLine = (byKey: boolean) => { putAway(); rest(corner, 'line'); if (outNow.current) { rest(corner, ''); back(); tight(true); } keysOn(byKey); };
  /** And the window again, where it was and as large. `go`: to play, whatever it did before.
   *  With no place for the window it stays a line, or its tab, or the tap would leave nothing on the screen, and the video would start by itself later.
   *  `byKey` null: the player bar or the list asked, and the keys stay there. */
  const fromAway = (byKey: boolean | null, go = false) => {
    const went = goOn.current;
    if (go) goOn.current = true;
    clearTheWay(); rest(corner, ''); back();
    const none = !!away && outNow.current;
    if (none) { goOn.current = went; rest(corner, away); }
    tight(none);
    if (byKey !== null) keysOn(byKey);
  };
  useLayoutEffect(() => {
    playNow.current = () => { if (away) { fromAway(null, true); return; } clearTheWay(); if (hidden.current) { goOn.current = true; back(); } else go(); };
  });

  // ── Sized (#reader-tube-size) ──
  /** Drawn this wide while a hand is on it. */
  const draw = (el: HTMLElement, wide: number) => { el.style.setProperty('--tube-wide', `${wide}px`); el.style.setProperty('--tube-high', `${highOf(wide)}px`); el.style.setProperty('--tube-strip', `${stripOf(wide)}px`); };
  /** Asked for larger while a menu holds it small, it is never left smaller than it was asked to be before. */
  const asks = (wide: number) => { const now = heldTo(wide, room.most); return wide >= room.wide ? Math.max(now, size) : now; };
  /** And the large one's height, from how tall it was as they began. Asked for no other than it was, what was kept stays, never set too. */
  const asksTall = (high: number, from = tall, kept = asked) => { const to = keepTall(high); return to < from ? to : to > from ? Math.max(to, kept) : kept; };
  const edgeDown = (e: ReactPointerEvent) => {
    const el = box.current;
    e.preventDefault(); // a palm's touch too, or it takes the keys, and a pedal sizes the window
    if (!el || held.current || edge.current || e.button !== 0 || writes(e)) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    stopGlide(el);
    edge.current = { id: e.pointerId, x: e.clientX, wide: room.wide, way: at[1] === 'l' ? 1 : -1, now: room.wide };
    el.setAttribute('data-moving', '');
  };
  const edgeMove = (e: ReactPointerEvent) => { const d = edge.current; if (d?.id === e.pointerId && box.current) draw(box.current, d.now = heldTo(d.wide + (e.clientX - d.x) * d.way, room.most)); };
  const edgeUp = (e: ReactPointerEvent) => {
    const d = edge.current, el = box.current;
    if (d?.id !== e.pointerId || !el) return;
    flushSync(() => { unhand(el); if (d.now !== d.wide) { setSize(asks(d.now)); setBig(false); } });
    layNow.current();
  };
  const edgeKey = (e: KeyboardEvent) => {
    const by = ({ ArrowUp: 24, ArrowDown: -24, ArrowLeft: at[1] === 'l' ? -24 : 24, ArrowRight: at[1] === 'l' ? 24 : -24 } as Record<string, number | undefined>)[e.key];
    if (!by) return;
    e.preventDefault(); e.stopPropagation();
    // Held down it stops at the smallest: the line is a press of its own.
    if (by < 0 && room.wide <= SMALL) { if (!e.repeat) toLine(true); return; }
    setSize(asks(room.wide + by)); setBig(false);
  };

  // Two fingers. An iPad gives a whole pinch to the page its first finger is on: begun on the video it is YouTube's, and nothing of it
  // is heard here. Begun on the strip or the edge, all of it comes here, wherever the other finger is.
  const fingerDown = (e: ReactPointerEvent | PointerEvent) => {
    const el = box.current, on = fingers.current;
    if (sheet || e.pointerType !== 'touch' || !el || !layer.current) return;
    // No other finger is down, whatever was heard of the last ones.
    if (e.isPrimary) { on.clear(); layer.current.removeAttribute('data-held'); if (pinch.current) unhand(el); }
    if (writes(e)) return;
    if (!on.size && !el.contains(e.target as Node)) return;
    // A third finger is nobody's: kept here it would never be heard to lift.
    if (pinch.current) { e.stopPropagation(); return; }
    const first = !on.size, b = beside.current, r = el.getBoundingClientRect();
    on.set(e.pointerId, { x: e.clientX, y: e.clientY });
    layer.current.setAttribute('data-held', '');
    if (first) {
      // The other one landed just before it, beside so small a thing. Held below, it is lost to the page, which then neither turns, zooms nor writes for it.
      if (e.isPrimary || !b || e.timeStamp - b.t > TOGETHER_MS || b.x < r.left - NEAR || b.x > r.right + NEAR || b.y < r.top - NEAR || b.y > r.bottom + NEAR) return;
      on.set(b.id, b);
    }
    const ids = [...on.keys()].slice(-2), [p, q] = ids.map(id => on.get(id)!);
    try { for (const id of ids) el.setPointerCapture(id); } catch { on.clear(); layer.current.removeAttribute('data-held'); return; } // one of them has gone
    // The page hears of the hold it lost. The page strip and the piano's header do not, and would wait for that finger for good.
    if (first && b && !b.on.closest('.dir-part-reader-stage')) b.on.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true, pointerId: b.id, pointerType: 'touch' }));
    e.stopPropagation();
    held.current = edge.current = pull.current = null;
    stopGlide(el);
    el.style.transform = '';
    const mx = (p.x + q.x) / 2, my = (p.y + q.y) / 2, video = frame.current!.offsetHeight;
    pinch.current = { ids, gap: apart(p, q), fx: (mx - r.left) / r.width, fy: (my - r.top) / r.height, wide: large ? wideOf(video) : r.width, big: large, more: 2 + el.querySelector<HTMLElement>('.dir-reader-tube-wrong')!.offsetHeight, by: 1, sized: false };
    pinchDraw(); // at once: a slide was caught, or a drag had moved it
  };
  const pinchDraw = () => {
    const d = pinch.current, el = box.current, page = layer.current?.getBoundingClientRect();
    if (!d || !el || !page) return;
    const [p, q] = d.ids.map(id => fingers.current.get(id)!), mx = (p.x + q.x) / 2, my = (p.y + q.y) / 2;
    d.by = apart(p, q) / d.gap;
    d.sized ||= Math.abs(d.by - 1) * d.gap > 6;
    if (!d.sized) d.by = 1;
    el.setAttribute('data-moving', '');
    if (line) return; // it has no size: apart, it is the window again at the lift
    el.toggleAttribute('data-line-next', !d.big && asksLine(d.wide, d.by));
    if (d.big && d.by >= UNDER) {
      el.removeAttribute('data-pinch'); el.style.left = el.style.top = '';
      el.style.setProperty('--tube-tall', `${Math.max(SHORTEST, began + keepTall(tall * d.by) - top)}px`);
      return;
    }
    const wide = heldTo(d.wide * d.by, room.most), high = d.more + stripOf(wide) + highOf(wide);
    draw(el, wide);
    el.setAttribute('data-pinch', '');
    el.style.left = `${Math.max(0, Math.min(mx - page.left - d.fx * wide, page.width - wide))}px`;
    // Between the bars, and over one where a phone on its side has no room for it between them.
    el.style.top = `${Math.max(0, Math.min(page.height - high, Math.max(top, Math.min(my - page.top - d.fy * high, page.height - bottom - high))))}px`;
  };
  const fingerMove = (e: ReactPointerEvent) => {
    const f = fingers.current.get(e.pointerId);
    if (!f) return;
    f.x = e.clientX; f.y = e.clientY;
    if (pinch.current?.ids.includes(e.pointerId)) pinchDraw();
  };
  const fingerUp = (e: ReactPointerEvent) => {
    const d = pinch.current, el = box.current, page = layer.current?.getBoundingClientRect();
    if (!fingers.current.has(e.pointerId)) return;
    if (d?.ids.includes(e.pointerId) && el && page) {
      if (e.type === 'pointerup') fingerMove(e);
      pinched.current = e.timeStamp;
      if (line) { unhand(el); if (d.by > PAST) fromAway(false); else layNow.current(); }
      else if (!d.big && asksLine(d.wide, d.by)) toLine(false);
      else if (d.big && d.by >= UNDER) { const to = asksTall(tall * d.by); flushSync(() => unhand(el)); layNow.current(); if (d.sized) setTall(to); }
      else if (!d.big && !room.two && d.wide * d.by > room.most * PAST) { unhand(el); if (asked) setAsked(Math.max(asked, STRIP + PULL + highOf(room.most))); step('large'); } // never smaller than it was between the fingers
      else {
        const r = el.getBoundingClientRect();
        if (d.sized) flushSync(() => setBig(false));
        rest(landing({ x: r.x - page.x, y: r.y - page.y, w: r.width, h: r.height }, { x: 0, y: 0 }, { w: page.width, h: page.height }).corner, '', d.sized ? asks(d.wide * d.by) : size);
      }
    }
    fingers.current.delete(e.pointerId);
    if (!fingers.current.size) layer.current?.removeAttribute('data-held');
  };
  const fingerNow = useRef(fingerDown);
  /** The Pencil is down: what a resting hand had begun here is let go, as if it had not. A large one stays as tall as it was pulled: put back, it would move the page under the Pencil. */
  const wrote = useRef(() => {});
  useEffect(() => {
    fingerNow.current = fingerDown;
    wrote.current = () => {
      const el = box.current;
      if (!el || !(held.current || edge.current || pinch.current || pull.current)) return;
      held.current = pull.current = null; el.style.transform = '';
      unhand(el);
      layNow.current();
    };
  });
  useEffect(() => {
    // While a finger is on the window, the next one on the page is the window's too. Heard here, before the page hears of it, and never
    // by a layer laid over the page: a Pencil beside a resting hand has to reach the music.
    const land = (e: PointerEvent) => {
      // On the window too: a hand beside a Pencil that drags it does nothing. And that hand counts no more, or the next finger on the page would be its second.
      if (e.pointerType === 'pen') { pen.current = Infinity; fingers.current.clear(); layer.current?.removeAttribute('data-held'); wrote.current(); }
      if (layer.current?.contains(e.target as Node)) return;
      if (e.pointerType !== 'touch') return;
      const on = fingers.current.size;
      if (on) fingerNow.current(e);
      if (!on || e.isPrimary) beside.current = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp, on: e.target as Element };
    };
    const lift = (e: PointerEvent) => { if (e.pointerType === 'pen') pen.current = e.timeStamp; if (beside.current?.id === e.pointerId) beside.current = null; };
    window.addEventListener('pointerdown', land, true);
    window.addEventListener('pointerup', lift, true);
    window.addEventListener('pointercancel', lift, true);
    return () => { window.removeEventListener('pointerdown', land, true); window.removeEventListener('pointerup', lift, true); window.removeEventListener('pointercancel', lift, true); };
  }, []);

  // ── Large: across the top, the page below it ──
  const keepTall = (h: number) => tallAt(h, page, began);
  const tall = keepTall(asked || fullTall(room.full));
  /** Small, middle, large, and round again. Beside a score there is no large one. */
  const next = large ? 'small' : Math.min(size, room.most) < Math.min(MIDDLE, room.most) ? 'middle' : room.two ? 'small' : 'large';
  const step = (to: 'small' | 'middle' | 'large') => {
    flushSync(() => { if (to !== 'large') setSize(to === 'small' ? SMALL : MIDDLE); setBig(to === 'large'); });
    if (outNow.current) clearTheWay();
  };
  /** As tall as asked for. With no place left over the list, the list goes. */
  const setTall = (high: number) => { flushSync(() => setAsked(high)); if (outNow.current) clearTheWay(); };
  const pullKey = (e: KeyboardEvent) => {
    const by = ({ ArrowUp: -24, ArrowDown: 24 } as Record<string, number | undefined>)[e.key];
    if (!by) return;
    e.preventDefault(); e.stopPropagation();
    const handle = e.currentTarget as HTMLElement;
    setTall(asksTall(tall + by));
    handle.focus({ preventScroll: true }); // the list, going, gives the keys to the page, and the next press would turn it
  };
  // Behind a sheet or a card it keeps its room, or the page would jump twice. Marking, it gives way at its top and ends where it did.
  const taken = large && !aside && video ? began + tall : 0;
  const roomNow = useRef(onRoom);
  useEffect(() => { roomNow.current = onRoom; });
  useEffect(() => {
    roomNow.current?.(taken);
    // The page's arrows stand in the middle of what a large window leaves (readerYouTube.css).
    const reader = layer.current?.parentElement;
    reader?.toggleAttribute('data-tube', taken > 0);
    reader?.style.setProperty('--tube-room', `${taken}px`);
    return () => { reader?.removeAttribute('data-tube'); reader?.style.removeProperty('--tube-room'); };
  }, [taken]);
  // Pushed down by a note it ends lower than its room, and the metronome's green frame must not cross the video.
  const ends = Math.max(taken, top + SHORTEST);
  useEffect(() => { layer.current?.parentElement?.style.setProperty('--tube-end', `${ends}px`); }, [ends]);
  useEffect(() => () => roomNow.current?.(0), []);
  const cap = out ? 0 : room.cap;
  useLayoutEffect(() => {
    const reader = layer.current?.parentElement;
    if (!reader || !cap) return;
    reader.setAttribute('data-tube-cap', '');
    reader.style.setProperty('--tube-cap', `${cap}px`);
    return () => { reader.removeAttribute('data-tube-cap'); reader.style.removeProperty('--tube-cap'); };
  }, [cap]);

  // Said for a while, then the strip is as it was. What went wrong stays until the next video.
  const unsay = useEffectEvent(clear);
  // By its step alone: a playing video draws this again every second, which would begin the wait again.
  useEffect(() => {
    if (full || now.step === '' || now.step === 'busy' || now.step === 'wrong') return;
    const id = window.setTimeout(() => unsay(), SAY_MS);
    return () => clearTimeout(id);
  }, [now.step, full]);
  // Undo and Try again go as they are pressed, with their time, or with the page. The keys do not go with them.
  const keysBack = useEffectEvent(() => { if (!sheet && document.activeElement === document.body) toReader(); });
  useEffect(() => keysBack(), [adding.step]);

  const at = room.stands || corner;
  const wrong = view.trouble && WRONG[view.trouble];
  const title = name || 'YouTube video';
  const Side = away === 'left' ? ChevronRight : ChevronLeft;
  return (
    <div className="dir-reader-tube" ref={layer} data-sheet={sheet || undefined} onPointerDownCapture={e => { tapped.current = e.pointerType; fingerDown(e); }} onPointerMove={fingerMove} onPointerUp={fingerUp} onPointerCancel={fingerUp}
      // A finger of a pinch that was on a button does not press it, nor does a hand that writes.
      onClickCapture={e => { if (e.detail && (e.timeStamp - pinched.current < 400 || writes({ pointerType: tapped.current, timeStamp: e.timeStamp }))) { e.stopPropagation(); e.preventDefault(); } tapped.current = ''; }}
      onClick={e => { if (sheet && e.target === e.currentTarget) shutSheet(); }}
      // Keys pressed in a sheet are the sheet's: the reader under it turns pages on arrows, and shuts its own cards on Escape.
      // Held down on the strip, a key does its one thing: what takes the keys next is not pressed, and no page turns.
      onKeyDown={e => {
        if (e.key === 'Tab') return;
        if (sheet) { e.stopPropagation(); if (e.key === 'Escape') shutSheet(); } else if (e.repeat && (e.target as Element).closest('.dir-reader-tube-strip')) { e.stopPropagation(); e.preventDefault(); }
      }} style={{ '--tube-top': `${top}px`, '--tube-bottom': `${bottom}px`, '--tube-tall': `${Math.max(SHORTEST, began + tall - top)}px`, '--tube-wide': `${room.wide}px`, '--tube-high': `${highOf(room.wide)}px`, '--tube-strip': `${stripOf(room.wide)}px` } as React.CSSProperties}>
      {framed && (
        <div className="dir-reader-tube-box" ref={box} role="group" aria-label="YouTube video" data-at={at} data-away={away || undefined} data-big={large || undefined} data-out={out || undefined}
          inert={out || tabbed} onTransitionEnd={e => { if (e.target === e.currentTarget && !held.current) stopGlide(e.currentTarget); }}>
          {/* The buttons take no focus from a finger, or a pedal would press them. */}
          <div className="dir-reader-tube-strip" onMouseDown={e => e.preventDefault()}>
            {line && <button type="button" onClick={e => fromAway(!e.detail, true)} aria-label="Play, and bring the video back" title="Play"><Play size={20} fill="currentColor" aria-hidden="true" /></button>}
            <button type="button" className="dir-reader-tube-grip" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onClick={nextCorner}
              aria-label={large ? 'YouTube' : `${line ? `${title}. ` : ''}Move the video, now at the ${CORNER_WORDS[at]}`} aria-disabled={large || undefined}>
              {line ? <Mark /> : !large && <GripHorizontal size={20} aria-hidden="true" />}<span data-said={(adding.step !== 'busy' && saidOf(adding)) || undefined}>{(adding.step !== 'busy' && saidOf(adding)) || (line ? title : 'Sound stops when the screen locks')}</span>
            </button>
            {/* In the strip, where it takes no room: the window would be taller, and a phone may have no place for it then. */}
            {adding.step === 'added' && <button type="button" className="dir-reader-tube-word" onClick={undo} aria-label="Undo: take it off this piece">Undo</button>}
            {adding.step === 'wrong' && <button type="button" className="dir-reader-tube-word" onClick={() => { if (adding.refused) void showNotice(adding.why); else again(); }}>{adding.refused ? 'Why?' : 'Try again'}</button>}
            {/* A link, never window.open (#tube-link): YouTube's own button opens a window by script, and in a Home Screen app iPadOS
                leaves that window blank over the reader once the YouTube app has the video. A link leaves nothing behind. */}
            {!line && !wrong && adding.step !== 'added' && adding.step !== 'wrong' && <a className="dir-reader-tube-go" href={videoPage(video, view.at)} target="_blank" rel="noopener" onClick={me.pause} draggable={false} aria-label="Open in YouTube" title="Open in YouTube"><Mark /></a>}
            {!line && <button type="button" className="dir-reader-tube-less" onClick={e => toLine(!e.detail)} aria-label="Minimize to a line" title="Minimize"><Minus size={20} aria-hidden="true" /></button>}
            {!line && <button type="button" className="dir-reader-tube-size" onClick={() => step(next)} aria-label={next === 'small' ? 'Smallest' : 'Larger'} title={next === 'small' ? 'Smallest' : 'Larger'}>{next === 'small' ? <Minimize2 size={20} aria-hidden="true" /> : <Maximize2 size={20} aria-hidden="true" />}</button>}
            <button type="button" onClick={() => { shut(true); toReader(); }} aria-label="Close the video" title="Close"><X size={22} aria-hidden="true" /></button>
          </div>
          <p className="dir-reader-tube-told" role="status">{adding.step !== 'busy' && saidOf(adding)}{adding.step === 'wrong' && `. ${adding.why}`}</p>
          <div className="dir-reader-tube-wrong" role="alert">
            {wrong && <p>{wrong} {(view.trouble === 'load' || view.trouble === 'offline') && <button type="button" onClick={() => tube.current?.again()}>Try again</button>} {view.trouble !== 'offline' && <Out href={videoPage(video)}>Open in YouTube</Out>}</p>}
          </div>
          <iframe ref={frame} title="YouTube video" allow="autoplay; encrypted-media; fullscreen" referrerPolicy="strict-origin-when-cross-origin" />
          {/* Beside the video, toward the middle of the page: there is always room that way. */}
          {!large && !line && (
            <div className="dir-reader-tube-edge" role="separator" aria-orientation="vertical" aria-label="How wide the video is" aria-valuenow={room.wide} aria-valuemin={SMALL} aria-valuemax={room.most} tabIndex={0} onKeyDown={edgeKey}
              onPointerDown={edgeDown} onPointerMove={edgeMove} onPointerUp={edgeUp} onPointerCancel={edgeUp}><i /></div>
          )}
          {large && (
            <div className="dir-reader-tube-pull" role="separator" aria-orientation="horizontal" aria-label="How tall the video is" aria-valuenow={tall} aria-valuemin={SHORTEST} aria-valuemax={tallest(page, began)} tabIndex={0} onKeyDown={pullKey}
              onPointerDown={e => { e.preventDefault(); if (writes(e)) return; e.currentTarget.setPointerCapture(e.pointerId); pull.current = { id: e.pointerId, y: e.clientY, h: tall, kept: asked }; box.current?.setAttribute('data-moving', ''); }}
              onPointerMove={e => { const p = pull.current; if (p?.id === e.pointerId) setTall(asksTall(p.h + e.clientY - p.y, p.h, p.kept)); }}
              onPointerUp={() => { pull.current = null; box.current?.removeAttribute('data-moving'); }} onPointerCancel={() => { pull.current = null; box.current?.removeAttribute('data-moving'); }}><i /></div>
          )}
        </div>
      )}
      {tabbed && !out && (
        <button type="button" className="dir-reader-tube-tab" data-at={corner} onClick={e => fromAway(!e.detail)} aria-label="Bring the video back"><Side size={22} aria-hidden="true" /><Mark /></button>
      )}
      {/* Beside the tab: the strip that says it elsewhere is off the page. There all along, or it would not be read out. */}
      {framed && <p className="dir-reader-tube-full" role="status" data-at={corner}>{tabbed && !out && adding.step === 'tight' && SAID.tight}</p>}
      {sheet === 'agree' && <Agree onAnswer={answered} />}
      {sheet === 'search' && <Search owner={owner} piece={piece} missed={missed} onClose={() => setSheet('')} onPlay={(v, kept) => { bar.current({ id: v.id, title: v.title }, to => drive(v.id, to, v.title)); if (piece.key && !kept) add(v, piece); }} />}
    </div>
  );
}
