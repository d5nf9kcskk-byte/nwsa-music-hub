import { Component, Suspense, lazy, memo, useCallback, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { flushSync } from 'react-dom';
import {
  CopyPlus, X, Download, Printer, Share, Pencil, Highlighter, Eraser, Undo2, Redo2, ChevronLeft, ChevronRight, Lock, Stamp as StampIcon, Send as SendIcon, History, Type, PaintRoller, Check,
  BookOpen, Bookmark, Users, Crop, ArchiveRestore, PenLine, Gauge, Star, Lasso, Shapes as ShapesIcon, Scissors, Trash2, Plus, SquareDashed, ImagePlus, ListMusic, Ellipsis, ChevronDown, Layers,
  ArrowUpToLine, ArrowDownToLine, UserCheck, CircleHelp, Timer, Settings as SettingsIcon, Info, Piano,
  Music, ArrowLeft, ArrowRight, CornerDownRight, LayoutGrid, Hand, Hash, MousePointerClick, Shrink, SquarePen, Monitor, ArrowLeftRight, Bluetooth } from 'lucide-react';
import type { PDFDocumentProxy, PDFPageProxy, RenderTask } from 'pdfjs-dist/legacy/build/pdf.mjs';
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import { useModalA11y } from '../../shared/useModalA11y';
import { registerOverlayClose } from '../../shared/overlayBack';
import { loadAgain } from '../../shared/reloadOnce';
import { asFile, canSave, printOrShare, savePart, sharesInstead } from './partHandOver';
import {
  MAX_TEXT, PEN_ALPHA, alphaOf, STAMP_CATS, stampsIn, stampName, stampBox, stampOf, boxOf, markBox, turnedRound as roundBox, keptTurn, inPoly, lassoed, moved, pairOf, partOf, upright, pasted, keptColor, keptAlpha, type Box as MarkBox, PALETTE, SPILLS, WIDTH, WIDTH_RANGE, ALPHA, MIN_ALPHA, clampWidth, isColor, paintOf, swatchOf, drawGlyph, drawStroke, decodePts, encodePts, hitsStroke, sameLine, snapDrawn, type Snapped, erasedStrokes, liveStrokes, madeOnOlderCopy, makeStamp, makeStroke, makeText, markKey, newStrokeId, pageDocId, pageRef,
  BAR_LIFT, BAR_STEP, barArea, barAt, barEdge, barHeld, barKept, barLand, barLoose, barPlace, barPlaceOf, barRoom, BAR_START, type ScreenBox,
  SIDE_ZONE, placeStroke, smooth, applyPatch, cutLine, cutsPart, rubsOut, makePicture, PAPER, onPaper, MIN_PICTURE, PICTURE_EDGE, pointerRole, handTurns, penRate, aheadOf, AHEAD_PX, type PenTally, PALM_MS, TAP_MS, regionAt, spreadPages, turnLands, strokeBytes, type Color, type Glyph, type LayerSeat, type Mark, pieceAt, type BookPiece, type PageRef, type ReaderMarks, type Spill, type Stroke, type StrokePatch, type Tool,
} from './markings';
import { GRAY_INK, LAYER_INK, LAYER_KINDS, LAYER_NAME, MAX_BOOKMARKS, MAX_ZOOM, NO_PREFS, changedPages, draftLive, draftPath, drawLayerTag, grayed, layerDocId, layerHas, layerSends, layerStrokes, logDoc, publishedPage, readPrefs, tagAt, unseenSends, type LayerKind, type PartPrefs, type PartCrop, type PartCrops, cropFor, cropPoints, packCrops } from './layers';
import { marksAsked, putSetup, sendLayers, setupAccount, watchLayers, watchMarks, watchPrefs, watchSetup, whenKnown, writeMarks, writeOwn, writePrefs, type LayerDocs, type PartMarks } from './markStore';
import type { PageOverlay } from './markedPdf';
import { clampBpm, clampPace } from './practice';
import type { TurnSync } from './ReaderTurns';
import type { Cue, ReaderTool } from './ReaderTools';
import type { ErasedMark } from './ReaderErased';
import type { ScoreDoor } from './StudyView';
import { pieceKeyOf } from '../../shared/libraryAudio';
import type { SoundCard } from './ReaderSounds';
import type { YouTubeDoor } from './ReaderYouTube';
import { isLibraryPath } from '../../shared/library';
import { PageScrubber } from './PageScrubber';
import BookmarksPanel from './BookmarksPanel';
import { asSent, listToBuildOn, placedBookmarks, putBookmark, suggestedName } from './bookmarks';
import { drawPicture } from './pagePicture';
import { HELD_PAGES, inTime, letGoUnlessHeld } from './heldPages';
import { pageSizeFor, type PageImage, type PageSize } from '../../shared/pageBundle';
import { CropMode, type CropChange, type CropPage } from './CropMode';
import MusicSpots, { type Landing } from './MusicSpots';
import { MAX_SPOTS, isJump, swapSpots, type Smart, type Spot, type SpotRegion } from './spots';
import { glide, stopGlide, trail } from './glide';
import { shrinkBack } from './shrinkBack';
import { useAwake } from './useAwake';
import { dragPens, scrollerOf } from './penDrag';
import { GRIPS, SHAPE_LIST, findShape, gripsOf, isShapeId, nearest, newShape, placedAt, pullEnd, pullSide, resized, scaled, type Found, type ShapeId } from './shapes';
import { ShapeIcon, ShapesCard } from './ShapesCard';
import { MORE_COLOURS } from './colours';
import { PasteHere, SelectMenu } from './SelectMenu';
import { PageText } from './PageText';
import { wrapWords } from './words';
import { TWIST_ROOM, heldOn, heldTo, twist, type Part, type Twist } from './selectPlace';
import { inHeight, quarterCut, boxStyle, levelled, levelTurn, onSheet, roomAt, heldPt, offPaper, pointAt, shows, spun, toPagePoints, turnOf, viewAt, viewBox, type Laid } from './pagePoints';
import { inPosted, orderedDoc } from './orderedDoc';
import type { At, Followed } from './follow';
import { eyeRows, copyAt, follow as followPage, lastShown, layOrder, nthCopy, orderFor, packOrder, pagesOf, placeOf, rawOf, spotsKept, spotsShown, turnedBox, type Ord, type Order, type OrderPage } from './pageOrder';
import type { PartSpan } from './partPages';
import { LayersCard, type SharedLayer } from './LayersCard';
import SavedSign from './SavedSign';
import { useBarsLeave } from './barsLeave';
import { FIRST, hideOwn, liveOwn, mergeOwn, ownPath, readOwn, type OwnLayer, type OwnPatch } from './ownLayers';
import { anew, copyOf, fitting, keepLayer, keptLayer } from './layerCopy';
import { normalizeText } from '../../shared/fuzzy';
import { ClipboardList, Search } from 'lucide-react';
import './readerMotion.css';
import './pageCurl.css';
import { FIRST_PENS, OFF_BAR, PENS_MAX, STYLE_IDS, changedPen, cleanPens, keepSetup, openSetup, penIn, samePen, styledAs, type SavedPen, type Style, type StyleId } from './readerSetup';
import { curlPage, curls, endCurl, type Band } from './pageCurl';
import { ReaderAsk } from './ReaderAsk';
import { keptSplit, splitAt, splitOn, withSplit, withoutSplit, type Split } from './halfSplit';
import SplitLine, { type SplitGrip } from './SplitLine';
import { SLOW_MS, markAt, scrollFirst } from './scrollFirst';
import ScrollMark from './ScrollMark';
import { CAME_EVENT, KEPT_EVENT, SETTINGS_KEY, SETUP_KEYS, readSettings, writeSettings, pedalBy, type ReaderSettings, type Pedal } from './readerSettings';
import { clearPictures, loadPictures, onPictures, pictureOf, savePicture, sendWaiting, toJpeg } from './markImages';

/**
 * A player's part on screen (#parts-reader, personnel orgs only). One page at
 * a time, fitted to the screen; on a phone turned sideways, fitted to the
 * width and read by scrolling down. Turn with the left or right quarter of the
 * page (tap), a swipe, the arrow / Page keys (a page-turn pedal sends these),
 * and the screen stays awake while it is open. A tap or a key moves down the
 * page first while more of it is below, then turns.
 *
 * Zoom: pinch, double-tap the middle, or the zoom buttons, up to 3x. Zoomed, a
 * finger moves the page around, and taps and swipes no longer turn it (the
 * keys still do). The page is drawn again at the new size, so the notes stay
 * sharp, and only the page on screen is ever drawn.
 *
 * pdf.js loads once the reader is open, not with it: a phone that cannot run
 * it (iOS before 16.4) gets a plain message with Try again and Save, never
 * the crash screen. A failed load of the app's own code stays failed for the
 * life of the page, so there Try again reloads the app.
 *
 * In the app, never a link to the PDF: an iPhone Home Screen app that opens a
 * PDF natively can leave the player with no way back (WebKit bug 290847).
 * Page turns are NOT animated on purpose: they happen constantly. Home and
 * End go to the first and last page, and the page count takes a page number.
 * Back, Escape and Close all close it; Tab stays inside while it is open.
 *
 * The bars (#reader-top-bar, docs/reader-newzik-workflow.md): the top bar is the way out, the piece and part, then Mark,
 * Bookmarks, Save, Print (or Share) and More; while marking there is none, and the marking bar holds what it held (#reader-two-rows). A tap on the
 * middle of the page hides the top bar and the foot, and the page number asks for a page; the one strip of pages is the miniatures bar (PageScrubber).
 * The legacy pdf.js build, as PdfSigner: older Safari on players' phones.
 *
 * Marks (#reader-markings, docs/reader-markings.md): given `marks`, the
 * pencil button turns on draw mode: pen, highlighter, an eraser that takes a
 * whole stroke, three colours, Undo. An Apple Pencil always writes. In draw
 * mode one finger (or the mouse) writes too, until a Pencil has been on the
 * page since the part opened; from then on the hand moves the page (#pen-finger,
 * `pointerRole` in markings.ts). Two fingers pinch, move or swipe to turn, and
 * drop what the first one began; the arrows on the marking bar turn too. Strokes are drawn on
 * two canvases over the page (the kept marks, and the one being drawn) and
 * stored in PDF points, so zoom never moves them. A page of a concert book is
 * its part's own page (`pageRef`); a TACET page takes no marks.
 *
 * Half-page turns (the ½ at the foot, kept on this device): a turn forward
 * first lays the top of the next page over this one, so the bottom of
 * this page is still there to finish reading; the next turn shows that page
 * whole. Only while the whole page is on screen. The line between them is the
 * middle until the player drags it (#reader-half-split, halfSplit.ts), for one
 * page or for the whole part, or off the bottom: that page turns whole.
 *
 * Score view (#reader-score-view, "Two pages" in the view settings, kept for
 * the part): on a screen wider than tall, this page and the next side by
 * side, each its own region with its own marks; a turn moves two pages. The
 * half-page turn is off while two pages show.
 *
 * Shared layers (#reader-layers, docs/reader-layers.md): under the player's
 * own marks the page draws what the Orchestra and the Section have SENT on
 * this part, each in its layer's colour with its shape beside every mark,
 * and each with a switch in the Menu. A writer has a seat on a part
 * (`seatFor`): with the marking tools open, the marking bar names the layer the
 * pen is on, filled in its colour when others will see it, and the card under
 * the name says who sees each (#reader-layer-name). On the layer they draw a
 * draft, kept in their own marks; Send publishes the pages of that part that
 * differ. Changes lists the sends. In concert mode a send that arrives never
 * repaints the page on screen. In a book the seat is each part's own: it
 * follows the page, and so do the pen, the draft and Send.
 */

/**
 * pdf.js's own decoders for SCANNED parts (fax-style CCITT, JBIG2, JPEG 2000),
 * shipped and precached by vite.config.ts (`pdfjsWasm`). Without them a scan
 * draws as a white page with no error. pdf.js adds the file name.
 */
const WASM_URL = new URL(`${import.meta.env.BASE_URL}assets/pdfjs-wasm/`, document.baseURI).href;

/** iOS refuses canvases much past ~16M pixels; stay well under (as PdfSigner). */
const MAX_CANVAS_EDGE = 4096;
/** Pixels of drawn pages kept for instant turns (#reader-instant): about 160 MB, a whole part on an iPad at fit.
 *  A phone keeps a quarter (#reader-phone-memory): a whole concert's score book on an iPhone held 160 MB of
 *  pages beside the merged scores, and Safari closed the page ("A problem repeatedly occurred"). */
const PHONE = Math.min(window.screen?.width ?? 1024, window.screen?.height ?? 1024) < 600;
const VIEW_CACHE_PX = PHONE ? 10_000_000 : 40_000_000;
/** Views drawn ahead after the page in view: a phone draws its few neighbours, not a whole concert's book, which
 *  kept it busy (slow turns) and full (Safari closed the page) (#reader-phone-memory). */
const AHEAD_VIEWS = PHONE ? 4 : Infinity;
/** A view's region before its marks' page reference is looked up at paint time. */
type KeptRegion = Laid & { pn: number };
/** What shows of a page, in its points: its corner, its size, and how far it is turned (#reader-straighten). */
type PageCut = Size & { x: number; y: number; r?: number; q?: number };
/** ...as a region has it. `paper`: the whole page, which a turned cut can reach past at its corners. */
const laidBy = (c: PageCut | null, { width, height }: Size) => ({ ox: c?.x, oy: c?.y, paper: { width, height }, ...(c?.r ? { r: c.r } : {}), ...(c?.q ? { q: c.q } : {}) });
/** One drawn view: its bitmap, where its pages sit and its size in points. */
type DrawnView = { c: HTMLCanvasElement; regions: KeptRegion[]; full: Size; n: number; h: boolean; line?: HalfLine };
/** Where a half turn is cut, as a share of what shows of the page under it; and that page's cut and its paper's height, to keep another place. */
type HalfLine = { at: number; cut: { y: number; height: number } | null; tall: number };
/** A half turn cut at `at`: over the line the next page at this one's width and its own scale, as much of it as there is
 *  (two pages may be cut to different shapes, #reader-crop), and under it the rest of this page. Each given as it shows whole. */
function halfRegions(on: KeptRegion, next: KeptRegion, at: number): KeptRegion[] {
  const height = (next.size.width * on.size.height) / on.size.width;
  return [{ ...next, ...inHeight(next, height), y0: 0, y1: Math.min(at, next.size.height / height) }, { ...on, y0: at, y1: 1 }];
}
const SWIPE_PX = 50;
/** A finger that moves this far is a drag or a swipe, not a tap. */
const MOVED_PX = 10;
/** Samples this far from the event they came with are another touch's (CSS pixels). */
const STRAY_PX = 40;
/** The line drawn ahead of the pen goes back to the pen when nothing more has come for this long: two frames. */
const AHEAD_MS = 34;
/** How long a held line, arrow, bracket or slur is on screen before its ends get handles (#reader-shapes). */
const END_GAP_PX = 24;
const DOUBLE_TAP_MS = 300;
/** Two fingers tapped twice, this quickly, while marking: Undo (#reader-trash). Each tap is shorter than TAP_MS and still. */
const TWO_TAP_MS = 400;
/** ...and a second two-finger tap this soon after the one that opened the marking tools is the same wish to mark, made
 *  twice (#reader-pencil): it neither undoes nor shuts anything. Longer than Undo's, so a slow double tap still ends marking. */
const OPEN_TWICE_MS = 800;
/** One key a tool, while marking, on a keyboard (#reader-trash). Never with Cmd, Ctrl or Alt, never in a box to type in. */
const KEY_TOOL: Readonly<Record<string, Tool | 'erase' | 'sel' | 'sh'>> = { p: 'pen', h: 'hi', e: 'erase', s: 'st', t: 'tx', l: 'sh', w: 'wo', v: 'sel' };
/** A click this soon after a finger or the mouse lifted is that same tap, already read. */
const CLICK_AFTER_UP_MS = 500;
/** Marking begun by the Pencil, the bars come over a page that stays where it is (#reader-pencil). For this long after a line
 *  the player may still be writing where a bar now is: a Pencil's line there is a line, its tap a tap on the bar. */
const WRITING_MS = 2000;
/** A Pencil's dot under a bar that just came, this near the last mark and this soon after (`TWO_TAP_MS`), is the next dot. */
const NEAR_PX = 200;
/** A click this soon after the reader opened is the tap that opened it, landing on the middle button that was not there yet. */
const CLICK_AFTER_OPEN_MS = 600;
/** A reader this short and wider than tall fits the page's width: a phone turned sideways (440 at most), never the half an iPad gives a part beside its score. */
const SHORT_AREA = 450;

/** The eraser's reach around the pointer, in screen pixels. */
const ERASER_PX = 10;
/** How far Undo reaches back while a part is open (#reader-eraser: Newzik's is unlimited); steps are small patches. */
const UNDO_STEPS = 1000;
/** The magnifier while putting a stamp or a shape's end down (#reader-loupe): its size on the screen, how much it enlarges, and how far
 *  above the fingertip it sits. */
const LOUPE_PX = 200;
const LOUPE_ZOOM = 2;
const LOUPE_GAP = 44;
/** The eraser takes whole marks, or only the part of a line it rubs (#reader-eraser). It follows the account (#reader-setup). */
type EraseMode = 'whole' | 'part';
const ERASE_KEY = 'hub.partReader.erase';
/** Colours chosen closer together than this in the device's colour picker are one choice: Safari (WebKit) fires the
 *  picker's change on every colour passed in a drag, Chrome once when it closes. */
const COLOR_MERGE_MS = 1500;
const HALF_LINE = '#2563eb';

type Size = { width: number; height: number };
type Box = { w: number; h: number };
type Pt = { x: number; y: number };
/** A part of the page canvas that shows one reader page: all of it; in a
 *  half turn, what is over its line (the next page) and under it (this one); in
 *  score view, the left columns (this page) and the right ones (the next).
 *  The page fills columns `x0`..`x1` (all, when absent) top to bottom, and
 *  rows `y0`..`y1` of it show; all are shares of the canvas. `size` is that page at scale 1.
 *  With the margins trimmed (#reader-view) `size` is the part of the page shown and `ox`,`oy` its corner on the whole page. */
type Region = Laid & { ref: PageRef | null };
/** The region a pointer writes on. `ref` is the marks space the pen is on there: the player's own, or the draft of the
 *  shared layer they write on THAT part, and then `ink` is the layer's colour. Settled as the pointer goes down. */
type Under = Region & { ref: PageRef; ink?: string };
type Gesture =
  | { kind: 'one'; at: Pt; t: number; left: number; top: number; /** Where this finger last left the page. */ put?: number; moved: boolean; pen: boolean; /** Began on a spot on the music (#reader-jumps): a tap presses it. */ spot: HTMLElement | null; /** Let in for its spot alone: a tap presses it, and a drag moves and turns nothing. With no spot, a tap does nothing either. */ tapOnly: boolean;
      /** Began on the half turn's dot (#reader-half-split). True: it went up or down, and has the line. */ line?: boolean }
  /** `m0`, `m1`: the two fingers' midpoint at the start and now. */
  | { kind: 'pinch'; d0: number; z0: number; m0: Pt; m1: Pt; left: number; top: number; t: number;
      /** When the first finger went down (-Infinity: not known), and whether the first finger up ended a still, short tap. */
      t0: number; still?: boolean;
      /** The most fingers down at once, where each came down, and whether any has moved since (then it is no tap). */
      n: number; from: Map<number, Pt>; far: boolean;
      /** Both landed on the marks held (#reader-twist): they move, size and turn those, not the page. Where they landed, in PDF
       *  points, every point held, and what they have come to. */
      hold?: { key: string; on: Under; a: readonly [number, number]; b: readonly [number, number]; from: readonly [number, number]; parts: Part[]; t?: Twist } }
  /** Drawing or erasing with pointer `id`. `xy`: PDF points on `on`'s page. `touch`: a finger, not a Pencil or mouse. */
  | { kind: 'ink'; id: number; /** The tool it began with: another can come to hand before it lifts (a photo that is ready). */ tool: Tool | 'erase' | 'sel' | 'sh' | 'snip'; on: Under; pxPerPt: number; xy: number[]; erased: { id: string; spill: Spill }[]; touch: boolean; rub: boolean;
      /** Begun on a bar (`onBar`): the button there, or null; and whether it is the next dot whatever its size. */ over?: HTMLElement | null; quick?: boolean;
      /** When it went down: a finger's erase a second finger joins at once was a two-finger tap, not an erase. */
      t0: number;
      /** Where it is on the screen now: where it ended, if its lift is never heard. */
      now: readonly [number, number];
      /** The precise eraser (#reader-eraser): where it was last (to rub the way between), the pieces of lines it left
       *  (kept until rubbed again), and every mark it took this stroke. */
      last?: readonly [number, number]; made?: Map<string, { s: Stroke; spill: Spill }>; gone?: Set<string>;
      /** Where a finger or a Pencil putting a stamp down is on the screen, for the magnifier (#reader-loupe); never a mouse. */
      at?: readonly [number, number];
      /** A stamp is being put down (#reader-stamps): a new one, or `grab`, one already on the page being moved (held `dx`,`dy` from its centre). */
      put?: { grab?: { id: string; spill: Spill; s: Stroke; dx: number; dy: number } };
      /** The Select tool (#reader-select): drawing a lasso round marks, or (`move`) dragging the marks it holds. */
      sel?: { move: boolean; key: string };
      /** A shape being dragged out (#reader-shapes): `xy` is where it began and where the pointer is. */
      shape?: ShapeId;
      /** A snippet's box being dragged out (#reader-pictures), as a shape's is. */
      snip?: true;
      /** Hold still to straighten (#reader-shapes): where the pointer last came to rest, and whether the line is now straight. */
      still?: { x: number; y: number }; straight?: boolean;
      /** Held still and made a clean shape (#reader-snap): its points, which stay put until the pointer lifts. */
      snap?: Extract<Snapped, { kind: 'shape' }>;
      /** The line a little ahead of the tip, where the browser expects the pen next (#reader-pen-lag): drawn on a plain line, never
       *  kept. `came`: when the last event came; `step`: how far the pen went in it. */
      guess?: number[]; came?: number; step?: readonly [number, number] };
type Ink = Extract<Gesture, { kind: 'ink' }>;
/** A stamp on the page, chosen (#reader-stamp-tray): which, in which doc, where it was drawn, and on which reader page. */
type Chosen = { id: string; spill: Spill; on: Under; s: Stroke; at: number };
/** The box a chosen stamp's handle sits on, a little larger than the stamp. */
function chosenBox(c: Chosen, w: number): MarkBox | null {
  const box = stampBox(c.s.g, w), [x, y] = decodePts(c.s.pts), pad = w * 0.15;
  return box && roundBox({ x0: x - box.w / 2 - pad, y0: y - box.h / 2 - pad, x1: x + box.w / 2 + pad, y1: y + box.h / 2 + pad }, x, y, c.s.r);
}
/** A stamp or words put on a page that stands on its side (#reader-rearrange) are upright for the eye: how they are turned on the page. */
const stands = (on: Region): { r?: number } => { const r = keptTurn(-(on.q ?? 0)); return r ? { r } : {}; };
/** Select's box stands this far off the marks, in points. */
const HELD_PAD = 4;
/** A page point as the place of something over the page. */
const placeOn = (on: Region, x: number, y: number) => { const [l, t] = viewAt(on, x, y); return { left: `${l * 100}%`, top: `${t * 100}%` }; };
/** The marks the Select tool holds (#reader-select): on one page of one marks space, and the reader page they were taken on. */
type Picked = { on: Under; at: number; list: { id: string; spill: Spill; s: Stroke }[]; loop?: { xy: readonly number[]; b: MarkBox } };
/** The line drawn round them (#reader-lasso), where it is now: it goes where their box goes, and grows with it. */
const loopAt = (l: NonNullable<Picked['loop']>, b: MarkBox): number[] => {
  const was = Math.max(l.b.x1 - l.b.x0, l.b.y1 - l.b.y0), k = was > 0 ? Math.max(b.x1 - b.x0, b.y1 - b.y0) / was : 1;
  const mid = [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2], from = [(l.b.x0 + l.b.x1) / 2, (l.b.y0 + l.b.y1) / 2];
  return l.xy.map((v, i) => mid[i % 2] + (v - from[i % 2]) * k);
};
/** The marks' box and the line round them, as one box: their menu stands clear of both. */
const withLoop = (b: MarkBox, xy: readonly number[]): MarkBox => {
  const xs = xy.filter((_, i) => !(i % 2)), ys = xy.filter((_, i) => i % 2);
  return { x0: Math.min(b.x0, ...xs), y0: Math.min(b.y0, ...ys), x1: Math.max(b.x1, ...xs), y1: Math.max(b.y1, ...ys) };
};
/** Which marks are held, as one string: a scale drag is kept only for the marks it began on. */
const heldKeyOf = (p: Picked | null) => (p ? p.list.map(h => h.id).join() : '');
/** What Copy and Cut keep, for Paste in this part or another (#reader-select). In memory only: never stored on the device. */
let clip: { path: string; page: number; list: Stroke[]; n: number; r: number; q: number } | null = null;
const keepClip = (on: Under, list: Stroke[]) => { clip = { path: on.ref.path, page: on.ref.page, list, n: 0, r: on.r ?? 0, q: on.q ?? 0 }; };
/** How far what is pasted on another page turns, so that it looks as it did where it was copied (#reader-straighten). */
const clipTurn = (on: Under) => (clip && !(clip.path === on.ref.path && clip.page === on.ref.page) ? clip.r - (on.r ?? 0) : 0);
/** Words turned about their middle can begin off the paper, where no point is kept: all that is pasted is made this far in from its
 *  edge, and put where it goes after. */
const clipSlide = (on: Under) => (clip && !(clip.path === on.ref.path && clip.page === on.ref.page) && clip.q !== (on.q ?? 0) ? 1000 : 0);
/** The marks to paste on (path, page): each paste on the page they came from lands 12 points lower right than the last. */
/** `here`: where they were, for a paste that is put in its own place (#reader-paste-here). */
function fromClip(on: Under, here = false): Stroke[] {
  if (!clip) return [];
  const same = clip.path === on.ref.path && clip.page === on.ref.page, off = (!here && same ? 12 * ++clip.n : 0) + clipSlide(on);
  // A stamp and words stay as they stood for the eye, whichever way up the two pages are.
  const by = same ? 0 : clip.q - (on.q ?? 0), mid = (s: Stroke) => { const b = markBox(s)!; return [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2]; };
  return clip.list.map(s => {
    if (!by || (s.tool !== 'st' && s.tool !== 'tx')) return pasted(s, off, off, 0);
    // About their own middle: words are kept by where they begin, and would swing away from what they stood beside.
    const now = { ...s, r: keptTurn((s.r ?? 0) + by) }, [x, y] = mid(s), [nx, ny] = mid(now);
    return pasted(now, off + x - nx, off + y - ny, 0);
  });
}
/** The fields a change to picked marks writes. */
type Fields = Partial<Record<'pts' | 'w' | 'color' | 'a' | 's' | 'r', string | number | null>>;
/** A mark as two fingers have it (#reader-twist). */
const twistOf = (s: Stroke, t: Twist): Fields => scaled(s, t.k, t.cx, t.cy, t.dx, t.dy, t.deg);
const twisted = (s: Stroke, t: Twist): Stroke => { const f = twistOf(s, t); return { ...s, ...f, r: f.r === undefined ? s.r : f.r ?? undefined } as Stroke; };
/** Words being typed on the page (#reader-page-text): where, and, for words that were there, which. */
type Typing = { on: Under; x: number; y: number; /** How they are turned on the page (`stands`). */ r?: number; value: string; old?: { id: string; spill: Spill; s: Stroke }; /** What was picked for words that were there. */ look?: { w?: number; c?: Color } };
/** How wide a line of typed words may be, from its point to the edge of what shows of the page (at least a quarter of the page, or a tap near the edge would break every word). */
const textRoom = (on: Under, x: number, y: number, r = 0): number => {
  const wide = (r % 180 ? on.paper?.height : on.paper?.width) ?? on.size.width, [dx, dy] = spun(1, 0, r);
  let most = 0;
  while (most < wide && shows(on, x + dx * (most + 6), y + dy * (most + 6))) most += 6;
  return Math.max(most, wide / 4);
};
/** A drag of marks held to their part of the page: the move (dx, dy) cut short where their box would leave `on`'s region
 *  (off the page, or under the other half of a half turn). A box already past an edge is never pushed back by it (a tap
 *  moves nothing); it only cannot go further out. */
function keepDelta(list: readonly Stroke[], on: Region, dx: number, dy: number): [number, number] {
  const t = list.length ? heldOn(on, list.map(partOf), { dx, dy, k: 1, deg: 0, cx: 0, cy: 0 }) : { dx, dy };
  return [t.dx, t.dy];
}
/** The shapes held by their sides (shapes.ts), which lie square to something: to what is seen. */
const SIDED: ReadonlySet<ShapeId> = new Set(['cresc', 'dim', 'staff', 'rect', 'rectf', 'oval', 'ovalf']);
/** A shape dragged out on a page (#reader-straighten): on a turned one, a box is level with the music and holds what was dragged round. */
function shapeOn(on: Region, id: ShapeId, color: Color, xy: readonly number[], t: number, w: number, a?: number): Stroke | null {
  const turn = !!on.r && SIDED.has(id);
  const [x0, y0, x1, toY] = turn ? onSheet(on, levelled(on, xy)) : xy;
  // A hairpin opens both ways alike, no farther than the paper leaves room for (`shapeLine` knows only a level page's top).
  const y1 = turn && (id === 'cresc' || id === 'dim') ? y0 + Math.min(Math.abs(toY - y0), roomAt(on, (id === 'cresc' ? Math.max : Math.min)(x0, x1), y0)) : toY;
  const s = newShape(id, color, x0, y0, x1, y1, t, w, a);
  return s && turn ? { ...s, pts: encodePts(levelled(on, decodePts(s.pts), true)) } : s;
}
/** A line held still, made clean: upright for the eye, as the page is turned. */
function snapOn(on: Region, xy: readonly number[], min: number): Snapped | null {
  if (!on.r) return snapDrawn(xy, min);
  const s = snapDrawn(levelled(on, xy), min);
  return s?.kind === 'shape' ? { ...s, pts: levelled(on, onSheet(on, s.pts), true) } : s;
}
/** A mark held by Select, drawn where it is going. White-out cannot show on the live (multiplied) layer: its box does. */
function heldMark(ctx: CanvasRenderingContext2D, s: Stroke, m: { pts: string; w?: number }, pxPerPt: number, ink?: string, pic?: PictureOf) {
  // A picture is a little see-through in the hand, so the music it is laid against shows (Newzik's).
  if (s.tool !== 'wo') { drawMark(ctx, { ...s, ...(m.w === undefined ? {} : { w: m.w }), ...(s.tool === 'im' ? { a: alphaOf(s) * 0.75 } : {}) }, decodePts(m.pts), ink, pic); return; }
  const b = markBox({ ...s, ...m });
  if (b) lassoLine(ctx, [b.x0, b.y0, b.x1, b.y0, b.x1, b.y1, b.x0, b.y1, b.x0, b.y0], pxPerPt);
}
/** A picture's bytes, decoded, or null while they are not here (#reader-pictures). */
type PictureOf = (id: string) => ImageBitmap | null | undefined;
/** One mark: a picture from its bytes (a frame while they are not here), anything else as drawStroke draws it. */
function drawMark(ctx: CanvasRenderingContext2D, s: Stroke, xy: readonly number[], ink?: string, pic?: PictureOf, paper?: string) {
  const b = s.tool === 'im' && s.i ? pic?.(s.i) : null;
  if (!b) { drawStroke(ctx, s, xy, ink, paper); return; }
  ctx.globalAlpha = alphaOf(s);
  const [x0, y0, x1, y1] = upright(xy, s.r), w = x1 - x0, h = y1 - y0;
  if (!s.r) { ctx.drawImage(b, x0, y0, w, h); return; }
  ctx.save();
  ctx.translate(x0 + w / 2, y0 + h / 2);
  ctx.rotate((s.r * Math.PI) / 180);
  ctx.drawImage(b, -w / 2, -h / 2, w, h);
  ctx.restore();
}
/** A box's four corners, closed, as a path. */
const rectPath = (x0: number, y0: number, x1: number, y1: number) => [x0, y0, x1, y0, x1, y1, x0, y1, x0, y0];
/** The lasso, as it is drawn: a thin dashed line, the same on any zoom. `run`: how far its dashes have run, in pixels. */
function lassoLine(ctx: CanvasRenderingContext2D, xy: readonly number[], pxPerPt: number, run = 0) {
  ctx.globalAlpha = 1;
  ctx.strokeStyle = '#0b6bd3';
  ctx.lineWidth = 1.5 / pxPerPt;
  ctx.setLineDash([9 / pxPerPt, 6 / pxPerPt]);
  ctx.lineDashOffset = -run / pxPerPt;
  ctx.beginPath();
  ctx.moveTo(xy[0], xy[1]);
  for (let i = 2; i + 1 < xy.length; i += 2) ctx.lineTo(xy[i], xy[i + 1]);
  ctx.stroke();
}
/** One Undo: the writes that take a step back. `redo`: the writes that do it again, where turning `patch` round cannot say (a stamp moved). */
type UndoStep = { path: string; page: number; spill: Spill; patch: StrokePatch; redo?: StrokePatch }[];
/** The page as the precise eraser sees it during one sample (#reader-eraser): each mark with its box. */
type Rubbed = Map<string, { id: string; s: Stroke; spill: Spill; b: MarkBox }>;

/** Whether the page is fitted to its width: in a short wide reader, or any wide one with `wide` on. Asked of the whole
 *  reader (`drawBox`), never of what the bars leave, so they cannot flip it. */
const fitsWidth = (box: Box, wide: boolean) => box.w > box.h && (wide || box.h < SHORT_AREA);
/** The scale at zoom 1: the whole page, or its width (`fitsWidth`). */
const fitScale = (pg: Size, room: Box, byWidth: boolean) => (byWidth ? room.w / pg.width : Math.min(room.w / pg.width, room.h / pg.height));
/** The automatic margin crop of page n, as fractions of the page (what Crop mode starts from). */
async function autoCrop(doc: PDFDocumentProxy, n: number): Promise<PartCrop | null> {
  const p = await doc.getPage(n);
  const base = p.getViewport({ scale: 1 });
  const b = await contentBox(p, base, []);
  return b && { x: b.x / base.width, y: b.y / base.height, w: b.width / base.width, h: b.height / base.height };
}
/** Margin trim (#reader-view): the part of a page that has anything printed on it, in PDF points, with a little air.
 *  Found on a small drawing of the page; a row or column needs two dark dots to count, so a speck of scanner dust
 *  does not hold a margin open. null: nothing to trim (a blank page, or a scan dark to its edges).
 *  ponytail: a mark the player wrote in a margin that is trimmed off does not show until trim is off again. */
type Crop = Size & { x: number; y: number };
const TRIM_PX = 200;
/** Every music draw (#reader-speed): the screen's intent, and no annotation layer
 *  (`AnnotationMode.DISABLE` is 0; pdf.js loads lazily, so the number is written here). */
const DRAW = { intent: 'display', annotationMode: 0 } as const;
/** How long the page area must keep one size before the page is drawn sharp at it (#reader-speed). */
const SETTLE_MS = 150;
/** All of the page, in shares of it. */
const WHOLE = { x: 0, y: 0, w: 1, h: 1 };
/** Is ink over the whole page softer than the screen? An overlay canvas holds at most about a screenful of pixels (an
 *  iPad's canvas memory is what runs out on stage), so on a zoomed page they were spread two screen pixels wide. */
function spreadThin(base: HTMLCanvasElement) {
  const dpr = window.devicePixelRatio || 1, k = Math.min(1, Math.sqrt((window.innerWidth * window.innerHeight * dpr * dpr) / Math.max(1, base.width * base.height)));
  return { k, soft: base.width * k < base.getBoundingClientRect().width * dpr * 0.98 };
}
/** Pages are drawn ahead only once this long has passed since the last mark (#reader-still). */
const CALM_MS = 400;
async function contentBox(p: PDFPageProxy, full: Size, tasks: RenderTask[]): Promise<Crop | null> {
  const k = TRIM_PX / full.width;
  const vp = p.getViewport({ scale: k });
  const c = document.createElement('canvas');
  c.width = Math.ceil(vp.width);
  c.height = Math.ceil(vp.height);
  try {
    const task = p.render({ canvas: c, viewport: vp });
    tasks.push(task);
    await task.promise;
    const d = c.getContext('2d')?.getImageData(0, 0, c.width, c.height).data;
    if (!d) return null;
    const cols = new Uint16Array(c.width), rows = new Uint16Array(c.height);
    for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) {
      const i = (y * c.width + x) * 4;
      if (d[i + 3] > 32 && d[i] + d[i + 1] + d[i + 2] < 600) { cols[x]++; rows[y]++; }
    }
    const first = (a: Uint16Array) => a.findIndex(n => n > 1), last = (a: Uint16Array) => a.findLastIndex(n => n > 1);
    const [x0, x1, y0, y1] = [first(cols), last(cols), first(rows), last(rows)];
    if (x0 < 0 || y0 < 0) return null;
    const air = full.width * 0.02;
    const x = Math.max(0, x0 / k - air), y = Math.max(0, y0 / k - air);
    const width = Math.min(full.width, (x1 + 1) / k + air) - x, height = Math.min(full.height, (y1 + 1) / k + air) - y;
    return width * height > full.width * full.height * 0.96 ? null : { x, y, width, height };
  } finally { c.width = c.height = 0; }
}
/** How much smaller a page is shown while two fingers pinch it under its full size: half as much as they ask, and never under three quarters. */
const pinchedTo = (z: number) => Math.max(0.75, 1 - (1 - z) / 2);
const clampZoom = (z: number) => (z < 1.05 ? 1 : Math.min(z, MAX_ZOOM));
const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
const mid = (a: Pt, b: Pt) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });


/** "Tap the right side to turn", the first time on a device. */
const HINT_KEY = 'hub.partReader.hinted';
const firstOpen = () => { try { return !localStorage.getItem(HINT_KEY); } catch { return false; } };
/** "You can write on this", with Mark drawn in the accent, until the player has written once or tapped Got it (#book-marks):
 *  the one-time hint above is gone after the first part, and a player who never noticed Mark never learned a book takes marks. */
const MARK_TIP_KEY = 'hub.partReader.markTip';
const markTipDue = () => { try { return !localStorage.getItem(MARK_TIP_KEY); } catch { return false; } };
/** Half-page turns are on. */
const HALF_KEY = 'hub.partReader.half';
/** Each tool's own colour, width and opacity, as last picked (#reader-palette): picking a colour for the
 *  highlighter leaves the pen's alone. A colour starts as the tool's first letter, so an untouched mark is kept as before. */
type Styles = Record<StyleId, Style>;
const STYLE_KEY = 'hub.partReader.style';
/** The stamps' own sizes, the starred ones and the last used (#reader-stamp-tray). */
const STAMP_SIZE_KEY = 'hub.partReader.stampSize';
const STAMP_FAV_KEY = 'hub.partReader.stampFav';
const STAMP_RECENT_KEY = 'hub.partReader.stampRecent';
const RECENT_MAX = 16;
/** The pens on the bar (#reader-pens, Newzik's saved pens). They follow the account, with the rest of the setup (#reader-setup, readerSetup.ts). */
const PENS_KEY = 'hub.partReader.pens';
/** The pens' row scrolls to the pen in hand, once, as it is taken up: a pen just made is never out of sight at the end. Only
 *  the row moves (scrollIntoView could move the page while the bar is still gliding in). */
const inRow = (b: HTMLElement | null) => {
  const row = b?.parentElement && scrollerOf(b.parentElement);
  if (!b || !row) return;
  const p = b.getBoundingClientRect(), r = row.getBoundingClientRect();
  if (p.right > r.right) row.scrollLeft += p.right - r.right;
  else if (p.left < r.left) row.scrollLeft -= r.left - p.left;
};
const BAR_FULL = `The bar holds ${PENS_MAX} pens and is full, so this one is not kept. Remove a pen to make room, then tap plus.`;
/** Custom colours picked lately, newest first (#reader-pens: Newzik's favourite colours). */
const RECENT_COLORS_KEY = 'hub.partReader.recentColors';
const RECENT_COLORS_MAX = 6;
function keptJson<T>(k: string, fallback: T): T {
  try { const v: unknown = JSON.parse(localStorage.getItem(k) ?? 'null'); return v !== null && typeof v === typeof fallback && Array.isArray(v) === Array.isArray(fallback) ? v as T : fallback; } catch { return fallback; }
}
const keepJson = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } };
/** The one line size picked before each tool kept its own (#reader-width: 0.5, 1 or 2 times the width). */
const OLD_SIZE_KEY = 'hub.partReader.size';
const keptStyles = (): Styles => {
  let kept: Partial<Record<StyleId, Partial<Style>>> = {}, old = 1;
  try {
    kept = JSON.parse(localStorage.getItem(STYLE_KEY) ?? '{}') ?? {};
    old = [0.5, 1, 2].includes(Number(localStorage.getItem(OLD_SIZE_KEY))) ? Number(localStorage.getItem(OLD_SIZE_KEY)) : 1;
  } catch { /* private mode, or not ours */ }
  return Object.fromEntries(STYLE_IDS.map(id => {
    const k = kept[id] ?? {}, t = styledAs(id);
    return [id, {
      c: isColor(k.c) ? k.c : 'k',
      w: clampWidth(t, typeof k.w === 'number' ? k.w : WIDTH[t] * (t === 'pen' || t === 'hi' || t === 'wo' ? old : 1)),
      a: typeof k.a === 'number' && k.a >= MIN_ALPHA && k.a <= 1 ? k.a : ALPHA[t],
    }];
  })) as Styles;
};
const keptPens = (): SavedPen[] => (kept(PENS_KEY) ? cleanPens(keptJson<unknown[]>(PENS_KEY, [])) : FIRST_PENS);
const keptColors = (): Color[] => keptJson<unknown[]>(RECENT_COLORS_KEY, []).filter(isColor).slice(0, RECENT_COLORS_MAX);
const keptErase = (): EraseMode => (keptJson<unknown>(ERASE_KEY, 'whole') === 'part' ? 'part' : 'whole');
const keptShape = (): ShapeId => { const v = keptJson<string>(SHAPE_KEY, 'line'); return isShapeId(v) ? v : 'line'; };
/** A pen as the bar shows it, Newzik's way: a disc of its colour with a squiggle about its width; a highlighter see-through, over checks. */
function PenDot({ p }: { p: SavedPen }) {
  return (
    <span className={`dir-part-reader-swatch dir-part-reader-dot${p.t === 'hi' ? ' dir-part-reader-checks' : ''}`} aria-hidden>
      <svg viewBox="0 0 28 28" width={28} height={28}>
        <circle cx={14} cy={14} r={14} fill={paintOf(p.t, p.c)} fillOpacity={p.a} />
        <path d="M6 17 C 10 8, 15 21, 22 11" fill="none" stroke="#ffffff" strokeLinecap="round" strokeWidth={p.t === 'hi' ? Math.min(9, 4 + p.w / 6) : Math.min(6, 1 + p.w)} />
      </svg>
    </span>
  );
}
const penWords = (p: SavedPen) => `${swatchOf(p.t, p.c).name} ${p.t === 'hi' ? 'highlighter' : 'pen'}, ${p.w} pt, ${Math.round(p.a * 100)}%`;
const kept = (k: string) => { try { return !!localStorage.getItem(k); } catch { return false; } };
const keep = (k: string, on: boolean) => { try { if (on) localStorage.setItem(k, '1'); else localStorage.removeItem(k); } catch { /* private mode */ } };

/** The time a stroke is made or erased. Only pointer and click handlers ask. */
const stamp = () => Date.now();
/** A finer clock, for what drawing a line costs (#pen-test). Only the pointer handler asks. */
const tick = () => performance.now();
/** Concert mode (#concert-mode): a pedal's second press the SAME way inside
 *  this long is the same press (a bounce). The other way is never delayed. */
const PEDAL_MS = 150;
/** ...and "Unlock" stays up this long after the lock is tapped. */
const UNLOCK_MS = 4000;
/** Read out, not shown. Set here and not only by the player page's `.dir-sr`: staff open the reader outside that page, where the words would draw on screen. */
const SR: React.CSSProperties = { position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap' };
/** ...and a tap left of this share of the page goes back; anywhere else goes on. */
const BACK_ZONE = 0.35;
/** A step back, turned round: what Undo erased comes back, what it brought back goes. */
const turnedRound = (step: UndoStep): UndoStep => step.map(w => (w.redo ? { ...w, patch: w.redo, redo: w.patch } : {
  ...w, patch: Object.fromEntries(Object.entries(w.patch).map(([id, v]) => [id, { x: v && 'x' in v && v.x === null ? stamp() : null }])),
}));
/** The marking tools: its id, its full name (read out, and the tooltip) and its icon.
 *  The three reached for most come first (#reader-groups): pen, highlighter, eraser. */
const TOOLS: [Tool | 'erase' | 'sh', string, typeof Pencil][] = [['pen', 'Pen', Pencil], ['hi', 'Highlighter', Highlighter], ['erase', 'Eraser', Eraser],
  ['st', 'Stamps', StampIcon], ['tx', 'Text: tap the page, then type; tap your words to change them', Type],
  ['sh', 'Shapes', ShapesIcon], // its button is drawn as the shape picked last, and says which
  ['wo', 'White-out: covers what is printed, under your marks', PaintRoller]];
/** The shape picked last. It follows the account (#reader-setup). */
const SHAPE_KEY = 'hub.partReader.shape';
/** Hold still this long at the end of a pen or highlighter line and it straightens (Newzik's rule). Tunable by feel. */
const HOLD_MS = 600;
/** How long moves that waited while the page was busy have to be heard, after HOLD_MS. */
const LATE_MS = 50;
/** A stamp as its tray button shows it: drawn by the same code that draws it on the page, fitted to the button. */
/** Drawn again only when its stamp changes: the tray holds up to 25 of them. (Opening the tray draws them in the colours
 *  of the moment; a light or dark switch while it is open shows at the next opening.) */
const GlyphIcon = memo(function GlyphIcon({ g }: { g: Glyph }) {
  return (
    <canvas width={96} height={64} style={{ width: 48, height: 32 }} aria-hidden ref={c => {
      const ctx = c?.getContext('2d'), box = stampBox(g, 18);
      if (!c || !ctx || !box) return;
      ctx.clearRect(0, 0, 96, 64);
      // Its size at which it fills the button; a dot, engraved true to size, is drawn at most six times larger, so it stays a dot,
      // and words no larger than 44, so short words and long ones read alike.
      const fit = Math.min(18 * Math.min(88 / box.w, 54 / box.h, 6), stampOf(g)?.t !== undefined ? 44 : Infinity);
      drawGlyph(ctx, g, 48, 32, fit, getComputedStyle(c).color);
      ctx.globalAlpha = 1;
    }} />
  );
});
/** The tools by name, for the panel that styles one. */
const TOOL_LABEL: Record<Tool, string> = { pen: 'Pen', hi: 'Highlighter', st: 'Stamps', tx: 'Text', wo: 'White-out', im: 'Picture' };
/** The mark in hand as it will look, one CSS pixel a point, drawn by the same code that draws the page. */
function Preview({ m, ink }: { m: Mark; ink?: string }) {
  return (
    <canvas width={144} height={88} style={{ width: 72, height: 44 }} aria-hidden ref={c => {
      const ctx = c?.getContext('2d');
      if (!c || !ctx) return;
      ctx.setTransform(2, 0, 0, 2, 0, 0);
      ctx.clearRect(0, 0, 72, 44);
      // White-out shows on grey; everything else on the page's own white.
      ctx.fillStyle = m.tool === 'wo' ? '#9ca3af' : '#ffffff';
      ctx.fillRect(0, 0, 72, 44);
      drawStroke(ctx, m, m.tool === 'st' || m.tool === 'tx' ? [m.tool === 'tx' ? 6 : 36, 22] : [10, 30, 24, 14, 40, 26, 56, 12, 62, 16], ink);
      ctx.globalAlpha = 1;
    }} />
  );
}
/** A layer's shape: the cue that is not colour. */
function LayerShape({ kind }: { kind: LayerKind }) {
  return (
    <svg width={18} height={18} viewBox="0 0 18 18" aria-hidden style={{ color: LAYER_INK[kind], flex: 'none' }}>
      {kind === 'o' ? <rect x={3} y={3} width={12} height={12} fill="currentColor" /> : <path d="M9 2 16.5 15h-15Z" fill="currentColor" />}
    </svg>
  );
}
const NO_DOCS: LayerDocs = new Map();
const SENT_TO: Record<LayerKind, string> = { o: 'orchestra', s: 'section' };
const NOT_SENT = 'Not sent. Check your internet, then send again.';
const SEND_REFUSED = 'Not sent. The Hub does not have you down to mark this part for your section.';
/** When a page turn takes the pen off a shared layer (a book: the next part is not theirs to mark for everyone): over the page, until the next touch. */
const OWN_AGAIN = 'The pen is back on your own copy. Only you see what you write on this part.';
const NOT_YOURS = 'You cannot write for everyone on this part.';
/** A TACET page of a concert book is no part's page, so it takes no marks (#book-marks): said, never a pen that silently does nothing. */
/** A blank page of the player's own (#reader-rearrange). */
const BLANK_NOTE = 'You put this blank page in. It takes no marks.';
const TACET_NOTE = 'Tacet page: you do not play this piece, so there is nothing here to write on.';
/** The same on a concert book's first page (#concert-front). */
const FRONT_NOTE = 'This is the concert’s information page. Marks go on the music, from the next page on.';
const sentAt = (at: number) => new Date(at).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const NOT_SAVING = 'Your marks are not saving. Check that you are still signed in, then close the part and open it again.';
const NOT_LOADED = 'Your marks did not load. Close the part and open it again.';
const PAGE_FULL = 'This page is full of marks. Erase some to add more.';
const TAP_AGAIN = 'Your copy is ready.', SAVING_ALL = 'Making one PDF, with your marks…';
const MARKS_LATE = __ORG_STANDALONE__ ? '' : 'The Hub has not answered yet, so some of your marks or page changes may be missing from this copy.';
/** Snippets and pictures (#reader-pictures): on one's own copy only (a shared layer carries none), never a TACET page. */
const PICTURE_OWN = 'Snippets and pictures go on your own copy only. Tap the layer’s name on the bar and choose one of your own.';
const PICTURE_FAILED = 'That picture could not be used. Try another, or try again.';
/** How long the bars stay with nothing touched before they hide (#reader-bars-auto). */
export const BARS_IDLE_MS = 4000;
/** And after a page turned on the page itself: Newzik's are gone about a second later, off the first and last staves. */
export const BARS_TURNED_MS = 1000;
const SNIP_SMALL = 'Drag a box round the bars to copy.';
const PHOTO_READY = 'Your photo is ready. Tap the music where you want it, then tap Paste.';
const SNIPPED = 'Snippet copied. Tap the music where you want it, on any page of this part or another, then tap Paste.';

declare const __ORG_READER__: 'on' | 'read-only' | 'off';
declare const __ORG_YOUTUBE__: boolean;
declare const __ORG_STANDALONE__: boolean;
/**
 * Marks are written (#reader-addon). Read-only (a lapsed orchestra): every
 * kept mark and every sent layer still shows, Save and Print still carry them,
 * and view settings change for this sitting only; no pen, tool, Send, Keep or
 * Clear, or bookmark change. The generated rules refuse those writes as well.
 */
const WRITES = __ORG_READER__ === 'on';
/**
 * The shared layer this person writes on ONE part of what is open (#reader-layers): the host's answer for that part
 * (`layerFor`, or `layer` for every part). In a book it is asked for the part each page belongs to. Never on a piece
 * of someone's own library, which nobody else holds, and none while the reader is read-only.
 */
const seatFor = (marks: ReaderMarks | undefined, path: string | undefined): LayerSeat | undefined =>
  (WRITES && path && !isLibraryPath(path) ? marks?.layerFor?.(path) ?? marks?.layer : undefined);
/** A player's own layers on a part before their list has loaded: the first alone (#reader-own-layers). */
const OWN = readOwn(null);
/** #reader-rearrange: a replaced part, and a jump to a page that is not in their order. */
const ORDER_OFF = 'You put the pages in order on another copy of this part, so it shows as posted. Open Rearrange in the “…” menu to use your page order again.';
/** The same for the turns that follow a recording (#reader-follow). */
const TURNS_OFF = 'You made the page turns of this recording on another copy of this part, so the pages do not turn by themselves. Tap the sliders button beside Play to use them here, or to remember them again.';
/** ...and on a copy that is saved or printed, where the part may be another one of the book. */
const ORDER_LEFT_OUT = 'You put a part’s pages in order on another copy of it, so here it is as posted. Go to that part and open Rearrange in the “…” menu to use your page order again.';
const PAGE_OUT = 'That page is taken out of your page order. Open Rearrange in the “…” menu to put it back.';
const MARKS_LEFT_OUT = 'Your marks could not be put on this copy. It is the part as posted.';
const PAGES_LEFT_OUT = 'Your crop and page order could not be put in this copy. Its pages are as posted.';
const PICTURE_LEFT_OUT = 'A picture on your marks could not be had here (check your internet): on this copy it shows as a crossed box.';
/** All that a copy can be said to lack. */
const COPY_LACKS = [MARKS_LEFT_OUT, PICTURE_LEFT_OUT, PAGES_LEFT_OUT, ORDER_LEFT_OUT, `${PICTURE_LEFT_OUT} ${PAGES_LEFT_OUT}`, `${PICTURE_LEFT_OUT} ${ORDER_LEFT_OUT}`];

/**
 * The practice tools (#reader-longtail, docs/reader-longtail.md): a metronome,
 * a tuner and the box for automatic turns, loaded when Tools is first opened
 * and taken away whole in concert mode. A phone that cannot load them (no
 * signal, and the file not yet kept) is told so, not sent to the crash screen.
 */
/** A tuning fork (lucide has none): two tines, a stem, drawn like the lucide icons beside it. */
function TuningFork() {
  return (
    <svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M8 2v8a4 4 0 0 0 8 0V2" /><path d="M12 14v8" />
    </svg>
  );
}

const ReaderTools = lazy(() => import('./ReaderTools').catch(() => ({ default: ToolsUnavailable })));
/** What a tap that would end a recording says instead (#reader-takes). */
const STOP_FIRST = 'You are recording. Tap Stop first.';
/** And what would take away a finished take's card, where alone it says how it ended. */
const SAVE_FIRST = 'Save or delete your recording first.', CLOSE_FIRST = 'Close the recording card first.';
/** Save, where the list would not show the take: another piece is on the page by now. */
const SAVED_THERE = 'Saved. It is with the recordings of the piece you began it on.';
/** A bookmark the store would not take (#reader-bookmarks). */
const BOOKMARK_LOST = 'Your bookmark was not saved. Check your internet and try again.';
/** A note as it is read: once a Pencil has been on the page a finger's tap there turns it or does nothing, so what waits for Paste
 *  asks for the Pencil. */
const noteSaid = (n: string, pencil: boolean) => (pencil ? n.replace('Tap the music where', 'Tap the music with the Pencil where') : n);
/** Said as they write or record, so it lies over the page and moves nothing, and the next touch puts it away: STOP_FIRST and those beside it,
 *  and what is said of one of the player's own layers. What is said of the page or the pen has a place of its own (`otherPart`). */
const liesOver = (n: string) => [STOP_FIRST, SAVE_FIRST, CLOSE_FIRST, SAVED_THERE, PHOTO_READY].includes(n) || /^“.*” (is hidden|is showing again|was deleted)/.test(n);
/** The foot's height, on the reader as `--foot-h`: the cards that stand on it do not guess its rows. Straight to the page, so
 *  nothing is drawn again. Hidden, it keeps the last height. */
const measureFoot = (foot: HTMLDivElement | null) => {
  if (!foot) return;
  const ro = new ResizeObserver(() => { if (foot.offsetHeight) foot.parentElement?.style.setProperty('--foot-h', `${foot.offsetHeight}px`); });
  ro.observe(foot);
  return () => ro.disconnect();
};
/** A note that is cut (the largest text on a small screen) takes the finger, so it scrolls; whole, it lets it through to the page.
 *  `data-tight`: it leaves less page than the number and the tools need one above the other, so those wait until it is put away. */
const noteFits = (note: HTMLElement | null) => {
  if (!note) return;
  const room = () => note.parentElement?.querySelector<HTMLElement>('.dir-part-reader-room');
  const ro = new ResizeObserver(() => { note.toggleAttribute('data-more', note.scrollHeight > note.clientHeight + 1); note.toggleAttribute('data-tight', (room()?.offsetHeight ?? 0) < 110); });
  for (const el of [note, room()]) if (el) ro.observe(el);
  return () => ro.disconnect();
};
/** The piano (#reader-piano): its own chunk. The standalone reader has no door to it. */
const ReaderPiano = lazy(() => __ORG_STANDALONE__ ? Promise.reject(new Error('not here')) : import('./ReaderPiano').catch(() => ({ default: ({ onClose }: { onClose: () => void }) => <ToolsUnavailable tool="metro" onClose={onClose} /> })));
/** The piece's recordings and the player bar (#reader-recordings-list): their own chunk, loaded once the part is open, since the bar is in the foot from the start (#reader-bar-start). The standalone reader ships none of it.
 *  It is asked for unasked, so a bad moment may miss it: what stands in is for that time only, and the reader's next drawing (the tap on the button) asks again. */
const loadSounds = () => lazy(() => __ORG_STANDALONE__ ? Promise.reject(new Error('not here')) : import('./ReaderSounds').catch(() => { ReaderSounds = loadSounds(); return { default: (({ show, onShow }) => <ToolsUnavailable tool={show ? 'metro' : null} onClose={() => onShow('')} />) as typeof import('./ReaderSounds').default }; }));
let ReaderSounds = loadSounds();
/** YouTube (#reader-youtube, AISO only): its search and its window, loaded with the recordings. It fails quietly: a kept video's row then says it cannot be played. */
const ReaderYouTube = __ORG_YOUTUBE__ ? lazy(() => import('./ReaderYouTube').catch(() => ({ default: (() => null) as unknown as typeof import('./ReaderYouTube').default }))) : null;
/** The Jump screen (#reader-jumps): loaded when it is opened, and kept for a hall with no signal. */
const PlaceMode = lazy(() => import('./PlaceMode').catch(() => ({ default: (({ onCancel }) => <ToolsUnavailable tool="metro" onClose={onCancel} />) as typeof import('./PlaceMode').default })));
const SmartMode = lazy(() => import('./SmartMode').catch(() => ({ default: (({ onCancel }) => <ToolsUnavailable tool="metro" onClose={onCancel} />) as typeof import('./SmartMode').default })));
/** The Rearrange screen (#reader-rearrange): the same. */
const RearrangeMode = lazy(() => __ORG_STANDALONE__ ? Promise.reject(new Error('not here')) : import('./RearrangeMode').catch(() => ({ default: (({ onCancel }) => <ToolsUnavailable tool="metro" onClose={onCancel} />) as typeof import('./RearrangeMode').default })));
/** The score beside the part (#one-destination): its own chunk, loaded the first time Score is tapped. */
const ScorePane = lazy(() => import('./StudyView').then(m => ({ default: m.ScorePane }))
  .catch(() => ({ default: () => <section className="dir-study-pane"><p className="dir-study-msg">The score will not open here. Close the part and try again.</p></section> })));

/** What a door hands the reader to show (#rehearsal-panel) never takes the page down: its file may not load with no signal. */
class PanelGuard extends Component<{ children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? <p role="alert">This did not load. Check your internet, then close the app and open it again.</p> : this.props.children; }
}
function ToolsUnavailable({ tool, onClose }: { tool: ReaderTool | null; onClose: () => void }) {
  return (
    <div className="dir-part-reader-changes-at" hidden={!tool}>
      <div className="dir-part-reader-changes" role="alert">
        <p>The tools did not load. Check your internet, close the part, and open it again.</p>
        <button type="button" className="dir-tool-btn" onClick={onClose}>Close</button>
      </div>
    </div>
  );
}
/**
 * The reader's groups (#reader-groups, Grant, 2026-12-18: "icons and minimal words ... sub categories"). Each button
 * at the foot (View, Turns, Practice), and Bookmarks and More at the top (#reader-top-bar), opens its own small panel; nothing is more than
 * one tap below the page. A group button is its icon and one word; its full name is read out and is its tooltip.
 * `on`: something in the group is running (the metronome, automatic or shared turns), shown as a dot.
 */
type Sheet = 'title' | 'view' | 'turns' | 'bookmarks' | 'practice' | 'file' | 'style' | 'bar' | 'pieces' | 'layers' | 'principal' | 'assign' | 'rehearsal';
/** One choice in a group's panel: an icon and a word or two. What it does is its tooltip (and read out after its name).
 *  A switch that is on is ringed and ticked, never colour alone. */
function Opt({ Icon, icon, word, tip, on, off, here, onClick }: { Icon?: typeof Pencil; icon?: React.ReactNode; word: string; tip: string; on?: boolean; off?: boolean; here?: boolean; onClick: (e: React.MouseEvent<HTMLButtonElement>) => void }) {
  return (
    <button type="button" aria-pressed={on} aria-current={here || undefined} disabled={off} aria-label={tip.split(':')[0]} title={tip} onClick={onClick}>
      {icon ?? (Icon && <Icon size={22} aria-hidden />)}<span>{word}</span>{on && <Check className="dir-part-reader-on" size={14} aria-hidden />}
    </button>
  );
}
/** The "…" menu's pages (#reader-newzik): its list, Piece details, and Settings' four pages. */
type MenuPage = 'root' | 'details' | 'display' | 'annotations' | 'turn' | 'pedal';
/** One row of the "…" menu or a Settings page, Newzik's: an icon, its words, and at the right a switch, an arrow or a tick. */
function Row({ Icon, word, sw, go, tick, open, off, onClick }: { Icon?: typeof Pencil; word: string; sw?: boolean; go?: boolean; tick?: boolean; open?: boolean; off?: boolean; onClick: () => void }) {
  return (
    <button type="button" className="dir-part-reader-row" role={sw !== undefined ? 'switch' : undefined} aria-checked={sw} aria-expanded={open} aria-pressed={tick}
      disabled={off} onClick={onClick}>
      {Icon ? <Icon size={20} aria-hidden /> : <span className="dir-part-reader-row-pad" aria-hidden />}<span>{word}</span>
      {sw !== undefined && <span className="dir-part-reader-switch" data-on={sw || undefined} aria-hidden><i /></span>}
      {go && <ChevronRight size={18} aria-hidden />}
      {open !== undefined && <ChevronDown size={18} aria-hidden data-open={open || undefined} />}
      {tick && <Check size={18} aria-hidden />}
    </button>
  );
}
/** What a row of the "…" menu opens in place: it unrolls (readerMotion.css), so its rows are in one box of their own. */
const Sub = ({ children }: { children: React.ReactNode }) => <div className="dir-part-reader-sub"><div>{children}</div></div>;
/** Where the marking tools sit (#reader-toolbar): one key on this device, its shape numbered (barKept, markings.ts). */
const BAR_KEY = 'hub.partReader.bar';
/** The least room the tools are given: one 44px button and the strip's edges. */
const BAR_MIN = 48;
const barSaid = (at: number) => { const edge = barEdge(at); return edge ? `Marking tools at the ${edge}.` : 'Marking tools moved.'; };
/** What is free of the bars: the gap between them (#reader-still), or, beside a score, the page's own pane. */
const freeRoom = (reader: Element) => reader.querySelector('.dir-part-reader-duo[data-on] > .dir-part-reader-stage') ?? reader.querySelector('.dir-part-reader-room');
/** The room the marking tools have and their size in it: what the bars leave of the page (beside a score, the stage) within
 *  the screen's safe area. Never smaller than one button, so the grip stays on screen however small that gets. */
function toolsRoom(el: HTMLElement | null): { area: ScreenBox; size: { w: number; h: number } } | null {
  const reader = el?.closest('.dir-part-reader'), stage = reader && freeRoom(reader), safe = reader?.querySelector('.dir-part-reader-safe');
  if (!el || !stage || !safe) return null;
  const box = (r: DOMRect): ScreenBox => ({ x: r.left, y: r.top, w: r.width, h: r.height });
  const area = barArea(box(stage.getBoundingClientRect()), box(safe.getBoundingClientRect()));
  el.style.width = `${Math.max(area.w, BAR_MIN)}px`;
  el.style.maxHeight = `${Math.max(area.h, BAR_MIN)}px`;
  const r = el.getBoundingClientRect();
  return { area, size: { w: r.width, h: r.height } };
}
/** The rows of the marking bar that scroll sideways when they hold more than fits (member.css, by the bar's own width). */
const BAR_ROWS = '.dir-part-reader-nav, .dir-part-reader-strip, .dir-part-reader-pens';
/** As tall as a note over the page gets, on a phone. */
const NOTE_ROOM = 90;
/** Puts the marking tools at their place, and sets on the kit the room their panels open into (barRoom). Written straight
 *  onto the page. Answers where their top is, and the room. */
function placeTools(el: HTMLElement | null, kit: HTMLElement | null, at: number) {
  const got = toolsRoom(el);
  if (!el || !kit || !got) return null;
  const p = barAt(at, got.area, got.size), room = barRoom(p.y, got.size, got.area);
  el.style.left = `${p.x}px`;
  el.style.top = `${p.y}px`;
  // A row that holds more than fits: a finger scrolls it. Else nothing there scrolls, and the browser takes no Pencil's line for a pan.
  for (const row of el.querySelectorAll(BAR_ROWS)) row.toggleAttribute('data-more', row.scrollWidth > row.clientWidth);
  kit.setAttribute('data-bar-open', room.open);
  for (const k of ['x', 'y', 'w', 'h'] as const) kit.style.setProperty(`--bar-room-${k}`, `${room[k]}px`);
  // What is said over the page (`liesOver`) stands under the tools where they are along the top, or it would hide the layer's name.
  const head = p.y - got.area.y;
  el.closest<HTMLElement>('.dir-part-reader')?.style.setProperty('--rd-over', head < NOTE_ROOM ? `${Math.round(head + got.size.h)}px` : '0px');
  return { home: p.y, ...got };
}
/** Automatic turns: seconds a page, kept on this device (the key is ReaderTools' PACE_KEY). */
const PACE_KEY = 'hub.partReader.pace';
const keptPace = () => { try { return clampPace(JSON.parse(localStorage.getItem(PACE_KEY) ?? 'null')); } catch { return clampPace(null); } };
/** One frame of automatic turning counts for no more than this: a page left in the background does not turn the moment it is back. */
const AUTO_FRAME_MS = 100;
/** No pieces: a single part, which has one start and needs no list of them. */
const NO_PIECES: readonly BookPiece[] = [];

/** One piece of a single part's concert program (#reader-setlist): `open` opens its part in this same reader; none (no part
 *  of theirs, TACET, not posted) says why in `mark`. `here`: the piece of the part that is open.
 *  A part may have to be fetched first (#reader-title): `open` asks `still` just before it puts the part up, and drops it on a
 *  no, since they may have begun to record or write meanwhile. It answers with what went wrong, in words, for the reader to say. */
export type SetlistRow = { /** Its number in My parts; 0 for none. */ no?: number; title: string; by?: string; /** Its composer, where `by` may be something else (a score's label). */ composer?: string; mark?: string; here?: boolean; open?: (still: () => boolean) => Promise<string | undefined> | void };
const NO_SETLIST: readonly SetlistRow[] = [];
/** A pedal that types Enter must not send what the note field was asked about: Send is pressed (#reader-ask). */
const noEnter = (e: { key: string; preventDefault: () => void }) => { if (e.key === 'Enter') e.preventDefault(); };
/** A long list opens with the lit row in sight: the first one, where a panel holds two lists. */
/** As the search compares: an iPhone types a curly apostrophe where a title has a straight one. */
const plain = (s: string) => normalizeText(s.replace(/[\u2018\u2019]/g, "'"));
const toSight = (li: HTMLLIElement | null) => {
  const box = li?.closest<HTMLElement>('.dir-part-reader-sheet'), list = li?.parentElement;
  if (!li || !box || !list || box.querySelector('[aria-current]') !== li.firstElementChild) return;
  box.scrollTop = li.offsetTop - box.clientHeight / 2;
  list.scrollTop = li.offsetTop - list.offsetTop - (list.clientHeight - li.offsetHeight) / 2;
};

export default function PartReader({ bytes, title, fileName, note, opener, marks: postedMarks, pieces: postedPieces = NO_PIECES, setlist = NO_SETLIST, parts = NO_SETLIST, startPage = 1, startPlace = 0, onTurned, onClose, viewOnly = false, saveAll = false, sounds, scoreFor, principal, assign, rehearsal, pageImages }: {
  bytes: Uint8Array;
  title: string;
  /** What Save calls it, e.g. "Czardas - Violin 1.pdf" (partFileName). */
  fileName: string;
  /** One line under the header, e.g. "Saved copy: a newer one is up". */
  note?: string;
  /** The button that opened it, which takes focus back on close. */
  opener?: HTMLElement;
  /** Whose marks, and which part each reader page is. Absent: a part nobody may write on (the Musician view). */
  /** `handed`: asked once when a part's shared layers are refused (a copy this device kept from before the Hub
   *  noted who it hands a part to). The Hub checks the part is this player's and notes it; true: listen again. */
  marks?: ReaderMarks & { handed?: (path: string) => Promise<boolean> };
  /** The pieces of a book and the page each begins on (#book-pieces): the Setlist panel lists them, TACET included. Never stored. */
  pieces?: readonly BookPiece[];
  /** A single part's concert program, in order (#reader-setlist): the Setlist panel, where a tap opens another piece's part. Never stored. */
  setlist?: readonly SetlistRow[];
  /** This piece's parts that this person has, the open one marked (#reader-title): the title opens them, above the program. Never stored. */
  parts?: readonly SetlistRow[];
  /** The page to open on, and a word each time the page shown changes (#reader-resume). */
  /** By the pages as posted. `startPlace` and `place`: where that page is in the player's own order (#reader-rearrange), which may hold it twice. */
  startPage?: number;
  startPlace?: number;
  onTurned?: (page: number, place: number) => void;
  onClose: () => void;
  /** A score to study (#study-scores): to read here and nothing else. No File group (Save, Print, Share), Cmd/Ctrl+P does
   *  nothing, the browser's own print prints a blank page (member.css), and a long press or right click offers no save. */
  viewOnly?: boolean;
  /** "Save all my parts" opened it (#save-all): the book is handed over as soon as its marks are in. */
  saveAll?: boolean;
  /** A score to study has no marks, and its piece has recordings all the same: whose they are, the score's own path, and the piece's name. */
  sounds?: { owner: string; path: string; title: string; composer?: string };
  /** The score of the part on the page, to read beside it (#one-destination: every door to a part gets it, a book too,
   *  by the part on the page). Absent, or undefined for a part: no Score button. */
  scoreFor?: (path: string) => ScoreDoor | undefined;
  /** A part copy's pages as pictures (#reader-page-images): the reader paints a page from one when it is sharp
   *  enough for the screen, and draws it with pdf.js otherwise. Pages map through `marks` (path, sha256, page). */
  pageImages?: (path: string, sha256: string, size: PageSize) => Promise<PageImage[] | null>;
  /** A concert's section principal (#principal-reader): their own panel, given the part on the page, to choose who plays
   *  each chair of their section. Absent: no Principal button (anyone else, the Player view, a view-only score). */
  principal?: (path: string | undefined) => React.ReactNode;
  /** The office (#office-assign: Owner and Admin, the levels that may write a concert's part changes): every chair of
   *  the piece on the page, for any concert it is on. Absent: no Assign button (players, everyone else). */
  assign?: (path: string | undefined) => React.ReactNode;
  /** The conductor and the office (#rehearsal-panel): this rehearsal's order and its players, one tap away while reading.
   *  It is handed the program's row for a piece by its title (two of one title: by composer), so a tap on the order opens that piece. Absent: no button. */
  rehearsal?: (rowOf: (piece: { title: string; composer?: string }) => { here: boolean; go?: () => void } | undefined) => React.ReactNode;
}) {
  /** Whose setup this is. The device's copy is made theirs before anything below reads it (#reader-setup). */
  const [account] = useState(() => { const who = setupAccount(); try { if (who) openSetup(localStorage, who); } catch { /* no storage */ } return who; });
  // What is open, as posted: the file (`posted`), its parts (`postedMarks`) and its pieces (`postedPieces`). `doc`, `marks` and
  // `pieces` are the same things in the player's own order (#reader-rearrange), and very the same where there is none: what
  // turns, draws and is counted goes by those. What is KEPT goes by the posted page, which `pageRef` gives for either.
  const [posted, setPosted] = useState<PDFDocumentProxy | null>(null);
  /** The orders in force, as text: taken from the settings only while no hand is on the music (`calm`). */
  const [ords, setOrds] = useState('[]');
  const order = useMemo<Order | null>(() => {
    if (__ORG_STANDALONE__ || !posted || !postedMarks || ords === '[]') return null;
    const of = new Map<string, Ord>(JSON.parse(ords));
    return layOrder(postedMarks.parts, posted.numPages, path => of.get(path));
  }, [posted, postedMarks, ords]);
  const doc = useMemo(() => posted && orderedDoc(posted, order), [posted, order]);
  /** ...with each page standing as it is seen, for pictures of them. */
  const eyeDoc = useMemo(() => posted && orderedDoc(posted, order, true), [posted, order]);
  const marks = useMemo(() => (postedMarks && order ? { ...postedMarks, parts: order.parts } : postedMarks), [postedMarks, order]);
  const pieces = useMemo(() => (order ? postedPieces.map(p => ({ ...p, at: order.from.get(p.at) ?? p.at })) : postedPieces), [postedPieces, order]);
  /** How far reader page `n` is turned to stand upright. */
  const quarterAt = (n: number) => order?.rows[n - 1]?.q ?? 0;
  const [page, setPage] = useState(startPage);
  /** 'app': pdf.js itself did not load. 'part': pdf.js could not open this part. */
  const [failed, setFailed] = useState<null | 'app' | 'part'>(null);
  const [attempt, setAttempt] = useState(0);
  const [box, setBox] = useState<Box>({ w: 0, h: 0 });
  const [zoom, setZoom] = useState(1);
  const zoomed = zoom > 1;
  const [hint, setHint] = useState(firstOpen);
  useEffect(() => { if (hint) try { localStorage.setItem(HINT_KEY, '1'); } catch { /* private mode */ } }, [hint]);
  const [markTip, setMarkTip] = useState(markTipDue);
  /** The player has found the pen (they wrote, or opened the tools) or said Got it: the tip goes, on this device. */
  /** Got it: the note goes, and the reader takes the keys its button had, or Escape would shut the part. */
  const gotIt = (put: () => void) => { put(); panel.current?.focus({ preventScroll: true }); };
  const tipDone = () => { if (!markTip) return; setMarkTip(false); try { localStorage.setItem(MARK_TIP_KEY, '1'); } catch { /* private mode: it shows again */ } };
  /** The reader page a pen or finger tried to write on where there is no part (a TACET page): the note shows on that page only. */
  const [tacetTry, setTacetTry] = useState(0);
  const [printWord] = useState(() => (sharesInstead() ? 'Share' : 'Print'));
  const [saves] = useState(() => !viewOnly && canSave());
  const areaRef = useRef<HTMLDivElement>(null);
  /** The gap between the bars (#reader-still), and the room the page was last laid out in. */
  const roomRef = useRef<HTMLDivElement>(null);
  const laidIn = useRef<{ w: number; h: number; all: number; top: number; bottom: number } | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  // Marks. `ready`: every part's key is worked out, so a stroke has somewhere to go.
  const [ready, setReady] = useState(false);
  const [draw, setDraw] = useState(false);
  const [tool, setTool] = useState<Tool | 'erase' | 'sel' | 'sh' | 'snip'>('pen');
  const [styles, setStyles] = useState<Styles>(keptStyles);
  const [eraseMode, setEraseMode] = useState<EraseMode>(keptErase);
  const [pens, setPens] = useState<SavedPen[]>(keptPens);
  const [recentColors, setRecentColors] = useState<Color[]>(keptColors);
  const keepPens = (next: SavedPen[]) => { setPens(next); keepJson(PENS_KEY, next); };
  const penRowRef = useRef<HTMLSpanElement>(null);
  /** The place on the bar of the pen last taken up: two may be alike (#reader-pen-copy), and `penIn` says which is in hand. */
  const [penPick, setPenPick] = useState(-1);
  /** One tool's colour, width or opacity changes, and is kept for next time. */
  const restyle = (t: StyleId, v: Partial<Style>) => setStyles(was => {
    const next = { ...was, [t]: { ...was[t], ...v } };
    try { localStorage.setItem(STYLE_KEY, JSON.stringify(next)); } catch { /* private mode */ }
    return next;
  });
  /** The tool in hand is changed. A pen or highlighter of one's own copy changes where it stands on the bar (#reader-pen-copy). (A
   *  shared layer has one colour and no pens.) With another tool in hand, as the eraser, a colour repaints no pen: it takes
   *  up the one like that, or makes it. `fresh`: it makes it, since a colour picker says every colour it passes. */
  const tune = (t: Tool, v: Partial<Style>, fresh = false) => {
    restyle(t, v);
    if ((t !== 'pen' && t !== 'hi') || pen !== 'mine') return;
    const was = { t, ...styles[t] }, next = { ...was, ...v };
    const got = changedPen(pens, tool !== t && fresh ? -1 : tool !== t && v.c ? pens.findIndex(p => samePen(p, next)) : penIn(pens, penPick, was), next);
    if (got.at < 0) setInkNote(BAR_FULL);
    setPenPick(got.at);
    keepPens(got.pens);
  };
  /** The colour a mark is kept in: the tool's own, or on a shared layer (which draws in its layer's colour) plain black, so
   *  a device or a batch print from before the palette still reads it (#reader-palette review). */
  const colorOn = (on: Under, t: StyleId): Color => (on.ink ? 'k' : styles[t].c);
  /** The stamp in hand, and whether the tray is open (it floats over the foot of the page). */
  const [shape, setShape] = useState<ShapeId>(keptShape);
  const holdTimer = useRef(0);
  useEffect(() => () => window.clearTimeout(holdTimer.current), []);
  const [glyph, setGlyph] = useState<Glyph>(() => keptJson<string[]>(STAMP_RECENT_KEY, []).find(g => stampOf(g)) ?? 'mf');
  const [tray, setTray] = useState(false);
  /** What is typed in the Setlist's search box. */
  const [find, setFind] = useState('');
  /** The stamps (#reader-stamp-tray): each one's own size for new ones (Grant: "your one size is not good for all music"),
   *  the starred ones, the last used, and the tray's page. All but the page follow the account (#reader-setup). */
  const [stampSizes, setStampSizes] = useState<Record<string, number>>(() => keptJson(STAMP_SIZE_KEY, {}));
  const [favs, setFavs] = useState<string[]>(() => keptJson(STAMP_FAV_KEY, []));
  const [recent, setRecent] = useState<string[]>(() => keptJson(STAMP_RECENT_KEY, []));
  const [cat, setCat] = useState<string>(() => (keptJson<string[]>(STAMP_RECENT_KEY, []).length ? 'recent' : 'dyn'));
  /** A stamp's size for new ones: its own, or the starting size. */
  const sizeFor = (g: Glyph) => clampWidth('st', stampSizes[g] ?? WIDTH.st);
  const sizeStamp = (g: Glyph, w: number) => setStampSizes(was => { const next = { ...was, [g]: clampWidth('st', w) }; keepJson(STAMP_SIZE_KEY, next); return next; });
  const starStamp = (g: Glyph) => setFavs(was => { const next = was.includes(g) ? was.filter(x => x !== g) : [...was, g]; keepJson(STAMP_FAV_KEY, next); return next; });
  const usedStamp = (g: Glyph) => setRecent(was => { const next = [g, ...was.filter(x => x !== g)].slice(0, RECENT_MAX); keepJson(STAMP_RECENT_KEY, next); return next; });
  /** What a tool draws with now, before the mark is kept: a stamp at the size of the one in hand. */
  const inkOf = (t: Tool): Mark => ({ tool: t, color: styles[t].c, w: t === 'st' ? sizeFor(glyph) : styles[t].w, a: styles[t].a, ...(t === 'st' ? { g: glyph } : {}) });
  /** A new stamp of `g`, ready to keep. */
  const newStamp = (on: Under, g: Glyph, x: number, y: number, now: number) => ({ ...makeStamp(g, colorOn(on, 'st'), x, y, now, sizeFor(g), styles.st.a), ...stands(on) });
  /** The stamp on the page last put down, moved or tapped: its box shows, with a handle to size it. On the page it was on. */
  const [chosen, setChosen] = useState<Chosen | null>(null);
  /** The chosen stamp's size while its handle or slider moves, before it is kept. */
  const [chosenW, setChosenW] = useState<number | null>(null);
  /** A handle drag: its pointer, the stamp it sizes, the size it started at and the size it has reached. */
  const resizing = useRef<{ id: number; pen: boolean; sid: string; w0: number; d0: number; w: number; sx: number; sy: number; moved: boolean } | null>(null);
  const choose = (c: Chosen | null) => { setChosen(c); setChosenW(null); };
  const [held, setHeld] = useState<Picked | null>(null);
  /** The picked marks' scale while their handle is dragged, and the opacity while its slider moves, before either is kept. */
  const [pickK, setPickK] = useState<number | null>(null);
  const [pickA, setPickA] = useState<number | null>(null);
  /** The marks held are being dragged: their menu waits, and the box round them (`heldBox`) goes along. */
  const [carried, setCarried] = useState(false);
  const heldBox = useRef<HTMLDivElement>(null);
  /** What two fingers have made of them, before it is kept (#reader-twist). */
  const [twistNow, setTwistNow] = useState<Twist | null>(null);
  /** Where "Paste" is offered (#reader-paste-here): it goes with its page (`follow`). */
  const [pasteAt, setPasteAt] = useState<{ on: Under; x: number; y: number; at: number } | null>(null);
  /** How many times something was copied: each shows the "Copied" card afresh. */
  const [copies, setCopies] = useState(0);
  /** Words being typed on the page: the ref is what they are now, the state what is drawn. */
  const typing = useRef<Typing | null>(null);
  const [typed, setTyped] = useState<Typing | null>(null);
  const scaling = useRef<{ id: number; pen: boolean; d0: number; cx: number; cy: number; k: number; key: string; sx: number; sy: number; moved: boolean } | null>(null);
  /** A handle of the held shape being dragged (#reader-shapes): what the shape was as it began, which handle, and where that is now. */
  const pulling = useRef<{ id: number; touch: boolean; i: number; n: number; f: Found; key: string; pts: string; x0: number; y0: number; x: number; y: number; dx: number; dy: number; sx: number; sy: number; moved: boolean } | null>(null);
  /** The held shape's points while a handle is dragged. */
  const [pullPts, setPullPts] = useState<string | null>(null);
  /** Something has been copied: Paste is offered (the copy itself is `clip`, in memory). */
  const [hasClip, setHasClip] = useState(() => clip !== null);
  /** The picked marks being dragged or scaled: left out of the kept ink while they are drawn in hand. */
  const liftedMany = useRef<ReadonlySet<string>>(new Set());
  /** When a touch on the page last shut the shapes card (an event's time). */
  const cardShut = useRef(-Infinity);
  /** What the shapes card is changing on the shape held, while its slider or picker moves. */
  const looking = useRef<Partial<Style> | null>(null);
  /** The same, for the card to show until the mark comes back changed: a kept change takes a moment to arrive. */
  const [lookNow, setLookNow] = useState<{ v: Partial<Style>; done: boolean } | null>(null);
  /** The held marks the custom colour last recoloured, and when: a Safari drag is one Undo step, not one a colour. */
  const lastRecolour = useRef<{ key: string; t: number; step: UndoStep } | null>(null);
  /** A stamp being moved: left out of the kept ink until it is put down. */
  const lifted = useRef<string | null>(null);
  /** A stamp being dragged out of the tray. */
  const trayDrag = useRef<Glyph | null>(null);
  /** A stamp just carried out of the tray: the click a mouse sends after it must not let the new stamp go. */
  const justPut = useRef(false);
  /** A stylus has been on the page since the part opened (pointerRole, rule 4): from then on the hand moves the page.
   *  This reading only, never kept on the device: a stored flag once left a player's finger unable to write. */
  const [pencil, setPencil] = useState(false);
  /** The pen test (#pen-test, More, staff only): after each line, what the page was sent while it was drawn. While it
   *  is on, the line drawn ahead of the tip (`guess`) can be switched off, to compare. */
  const [penTest, setPenTest] = useState(false);
  const [lookAhead, setLookAhead] = useState(true);
  const [penStat, setPenStat] = useState<ReturnType<typeof penRate>>(null);
  const tally = useRef<PenTally>({ n: 0, events: 0, t0: 0, t1: 0, paint: 0, draws: 0, ahead: 0, wait: 0, late: 0 });
  const [inkNote, setInkNote] = useState(saveAll ? SAVING_ALL : '');
  /** What `sayElsewhere` says, OWN_AGAIN, and that the page beside this one takes no marks: apart from `inkNote`, so none of them wipes a warning that marks were not saved or sent. Gone with the next touch or a turn (`stopFirstOff`), or a layer chosen. */
  const [otherPart, setOtherPart] = useState('');
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);
  /** The pages on screen whose marks were made on an older copy of the part. */
  const [older, setOlder] = useState<PageRef[]>([]);
  const inkRef = useRef<HTMLCanvasElement>(null);
  const liveRef = useRef<HTMLCanvasElement>(null);
  /** The frame the stroke in hand is waiting to be drawn in, or 0. */
  const liveRaf = useRef(0);
  /** The magnifier while a stamp is being put down or moved by a finger or a Pencil (#reader-loupe). */
  const loupeRef = useRef<HTMLCanvasElement>(null);
  const noLoupe = () => { if (loupeRef.current) loupeRef.current.hidden = true; };
  /** White-out (#reader-tools): its own canvas under the ink, not multiplied over the page, so it covers what is printed. */
  const woRef = useRef<HTMLCanvasElement>(null);
  /** The browser is printing what is on the screen. */
  const onSheet = useRef(false);
  /** The part of the page each overlay canvas lies on (`wiped`); whether the page is still; the wait for it to be. */
  const inkOn = useRef(new WeakMap<HTMLCanvasElement, typeof WHOLE>());
  const inkStill = useRef(false);
  const inkTimer = useRef(0);
  const inkDue = useRef(false);
  const inkNow = useRef({ paint: () => {}, moves: () => {} });
  /** White-out being drawn is on that canvas already (white would not show on the multiplied one). */
  const woLive = useRef(false);
  /** The marked copy last made for Save or Print (#reader-marked-pdf), until the marks change. */
  // The kept marked copy, good only while nothing it shows has changed: every change to marks, layers or settings counts `changed` up.
  // `short`: the words for what it lacks.
  const copy = useRef<{ at: number; file: File; short: string } | null>(null);
  const changed = useRef(0);
  const keys = useRef(new Map<string, string>());
  const store = useRef(new Map<string, PartMarks>());
  const undo = useRef<UndoStep[]>([]);
  const redo = useRef<UndoStep[]>([]);
  const lastPen = useRef(-Infinity);
  // Shared layers. A seat is one part's (`seatFor`), so in a book it follows the page. `target`: what the writer chose
  // to write on. `penOn`: what the pen writes on a part right now: their own marks, unless the marking tools are open
  // (so the choice is in sight) and that part gives them the layer they chose; then that layer's draft, a marks space of its own.
  const [target, setTarget] = useState<'mine' | LayerKind>('mine');
  const penOn = (path: string | undefined): 'mine' | LayerKind => (draw && target !== 'mine' && seatFor(marks, path)?.kind === target ? target : 'mine');
  // The player's own layers (#reader-own-layers; ownLayers.ts), by the part's path. `ownRaw`: each list as stored, which a change
  // is merged into. `ownAt`: the one the pen was last on, by part, on this device only while the part is open.
  const [owns, setOwns] = useState<ReadonlyMap<string, OwnLayer[]>>(new Map());
  const ownRaw = useRef(new Map<string, unknown>());
  /** Parts whose list has come, and those written on before it did. */
  const listed = useRef(new Set<string>()), early = useRef(new Set<string>());
  const [ownAt, setOwnAt] = useState<ReadonlyMap<string, string>>(new Map());
  const ownOn = (path: string | undefined): OwnLayer[] => (path ? owns.get(path) : undefined) ?? OWN;
  /** Hidden own layers by marks space: nothing there is drawn, so nothing there is rubbed out, picked or cleared, and a write shows it again (`send`). */
  const hidden = useMemo(() => new Map([...owns].flatMap(([path, all]) => liveOwn(all).filter(l => l.hidden).map(l => [ownPath(path, l.id), l] as const))), [owns]);
  /** The own layer the pen is on, on a part. Never a hidden one if another shows (its line would bring it all back), unless they
   *  hid it with the pen on it, which the card says, and the tools are still open. */
  const ownIdOn = (path: string | undefined): string => {
    const all = liveOwn(ownOn(path)), at = all.find(l => l.id === (path && ownAt.get(path))), first = all.find(l => l.id === FIRST)!;
    return (at && (draw || !at.hidden) ? at : [first, ...all].find(l => !l.hidden) ?? at ?? first).id;
  };
  /** The marks space the pen is on, for that page's part. */
  const penRef = (ref: PageRef): PageRef => { const t = penOn(ref.path); return { ...ref, path: t === 'mine' ? ownPath(ref.path, ownIdOn(ref.path)) : draftPath(ref.path, t) }; };
  /** A page on each own layer that shows, top first. */
  const ownRefs = (ref: PageRef): (PageRef & { own: string })[] => liveOwn(ownOn(ref.path)).filter(l => !l.hidden).map(l => ({ ...ref, path: ownPath(ref.path, l.id), own: l.id }));
  /** The part an own layer's marks space belongs to. */
  const homeOf = (space: string) => marks?.parts.find(p => p.path === space || space.startsWith(`${p.path}#m`));
  /** The deleted layer a marks space belongs to, if it does. */
  const goneOn = (space: string) => { const home = homeOf(space); return home && ownOn(home.path).find(l => l.gone && ownPath(home.path, l.id) === space); };
  /** The list of own layers on a part, as stored. It counts once every layer in it has its key, so the pen is never on one with nowhere to write. */
  const takeOwn = async (path: string, raw: unknown) => {
    ownRaw.current.set(path, raw);
    const all = readOwn(raw);
    await Promise.all(all.map(async l => { const space = ownPath(path, l.id); if (!keys.current.has(space)) keys.current.set(space, await markKey(space)); }));
    if (ownRaw.current.get(path) !== raw) return; // a newer list came meanwhile
    changed.current++;
    listed.current.add(path);
    setOwns(m => new Map(m).set(path, all));
    // They wrote before the list came, on the first layer, and it says hidden: it shows, as for any line on a hidden one.
    const first = all.find(l => l.id === FIRST);
    if (early.current.delete(path) && first?.hidden) { saveOwn(path, hideOwn(FIRST, false)); setInkNote(`“${first.name}” is showing again.`); }
  };
  /** One change to it: here at once, and saved. */
  const saveOwn = (path: string, patch: OwnPatch) => {
    const key = keys.current.get(path), was = ownRaw.current.get(path);
    if (!marks || !key) return;
    // A layer just made has no marks: known, not still loading.
    for (const id of Object.keys(patch)) if (!readOwn(was).some(l => l.id === id)) store.current.set(ownPath(path, id), new Map());
    if (patch[FIRST]?.h) early.current.delete(path); // hidden on purpose, whatever was written before the list came
    if (Object.values(patch).some(l => l?.h)) setHeld(null); // no box round marks nobody sees
    void takeOwn(path, mergeOwn(was, patch));
    if (WRITES) writeOwn(marks.ownerId, key, path, patch); // else for this sitting, as savePrefs
  };
  const [, layerCopied] = useState({});
  /** How many pages a part has: one opened by itself says none, and the file does. */
  const countOf = (span: PartSpan) => Math.min(span.count, (posted?.numPages ?? 0) - span.start + 1);
  /** The size of a page of this file as posted, or nothing where the file is gone. */
  const paperOf = async (n: number) => { try { const v = (await posted!.getPage(n)).getViewport({ scale: 1 }); return { width: v.width, height: v.height }; } catch { return undefined; } };
  /** A layer of this part, kept for another piece: its marks as they are at the tap, and the paper of each page. */
  const copyOwn = async (path: string, l: { id: string; name: string }) => {
    const owner = marks?.ownerId, start = postedMarks?.parts.find(p => p.path === path)?.start, list = copyOf(store.current.get(ownPath(path, l.id)) ?? new Map());
    if (!owner || start === undefined) return;
    // At once, so that a quick change of piece finds it; its paper is added as it is known, unless another was copied since.
    const clip = { owner, name: l.name, pages: list };
    keepLayer(clip);
    layerCopied({});
    const papers = await Promise.all(list.map(p => paperOf(start + p.page - 1)));
    if (keptLayer(owner) === clip) keepLayer({ ...clip, pages: list.map((p, i) => ({ ...p, paper: papers[i] })) });
  };
  /** The marks of another layer of this part, or of the one copied, onto the layer `to` just added (#reader-layer-copy). The
   *  layer is saved first: a list that came without it meanwhile would put the pen on another. */
  const fillOwn = async (path: string, to: string, from: string | null) => {
    const part = postedMarks?.parts.find(p => p.path === path), space = ownPath(path, to), clip = marks && keptLayer(marks.ownerId);
    // A part opened by itself has no count of its own: the file's pages say where it ends.
    const copied = from !== null ? copyOf(store.current.get(ownPath(path, from)) ?? new Map()) : clip && part ? fitting(clip, countOf(part)) : [];
    // Its key first: `send` keeps nothing without one.
    keys.current.set(space, await markKey(space));
    // A duplicate goes on saying which copy of the part it was made on. In another piece it is this copy.
    // Another piece may be on smaller paper. Every page is asked first and then all are sent at once: never half a layer.
    const papers = await Promise.all(copied.map(p => (from === null && part ? paperOf(part.start + p.page - 1) : undefined)));
    copied.forEach((p, i) => send({ path: space, page: p.page }, p.spill, anew(p.strokes, papers[i], p.paper), from !== null ? p.sha256 : part?.sha256));
    const left = from === null && clip ? new Set(clip.pages.map(p => p.page)).size - new Set(copied.map(p => p.page)).size : 0;
    if (left > 0) setInkNote(`This part is shorter than the one the layer came from. The marks of ${left} ${left === 1 ? 'page' : 'pages'} past its end were left out.`);
  };
  /** Where the marks space `on` is on screen now, as long as its point (x, y) is in view: `on` itself when nothing moved.
   *  One stored step (0.1pt) of give at each edge: a stamp moved to the edge is kept rounded, a hair past it. */
  const inView = (on: Under, x: number, y: number): Under | null => {
    let other: Under | null = null; // the page may be in view twice (#reader-rearrange): the same copy if it is there
    for (const g of shown.current) {
      const u = g.ref ? under({ ...g, ref: g.ref }) : null;
      if (!u || u.ref.path !== on.ref.path || u.ref.page !== on.ref.page) continue;
      if (!shows(u, x, y, 0.1)) continue;
      const same = u.ink === on.ink && u.y0 === on.y0 && u.y1 === on.y1 && u.x0 === on.x0 && u.x1 === on.x1 && u.ox === on.ox && u.oy === on.oy && u.r === on.r && u.q === on.q
        && u.size.width === on.size.width && u.size.height === on.size.height;
      if (same) return on;
      other ??= u;
    }
    return other;
  };
  /** Where a pointer on region `g` writes: decided by the part under the pointer, not the page number, so the other page of a half turn or of two pages side by side is right too. */
  const under = (g: Region & { ref: PageRef }): Under => { const t = penOn(g.ref.path), ref = penRef(g.ref); return t === 'mine' ? { ...g, ref } : { ...g, ref, ink: LAYER_INK[t] }; };
  /** What has been sent on each part (by path), the newest; `painted` is what the page on screen draws. */
  const [layers, setLayers] = useState<ReadonlyMap<string, LayerDocs>>(new Map());
  const newest = useRef<ReadonlyMap<string, LayerDocs>>(new Map());
  /** Parts whose shared layers this person may not have: nothing more to wait for. */
  const refused = useRef(new Set<string>());
  const painted = useRef<ReadonlyMap<string, LayerDocs>>(new Map());
  const paintedFor = useRef('');
  /** The writer's drafts by draft path (also in `store`, where the pen finds them). */
  const [drafts, setDrafts] = useState<ReadonlyMap<string, PartMarks>>(new Map());
  const [prefs, setPrefs] = useState<ReadonlyMap<string, PartPrefs>>(new Map());
  /** The parts whose kept bookmarks are in hand: only their lists are saved (#reader-bookmarks). */
  const [bmKnown, setBmKnown] = useState<ReadonlySet<string>>(new Set());
  /** And those whose crops are (#reader-crop). */
  const [cropsKnown, setCropsKnown] = useState<ReadonlySet<string>>(new Set());
  /** And those whose page order is (#reader-rearrange). */
  const [ordKnown, setOrdKnown] = useState<ReadonlySet<string>>(new Set());
  const [spotsKnown, setSpotsKnown] = useState<ReadonlySet<string>>(new Set());
  /** And their half turn lines (#reader-half-split). */
  const [linesKnown, setLinesKnown] = useState<ReadonlySet<string>>(new Set());
  /** And their turns that follow a recording (#reader-follow). */
  const [turnsKnown, setTurnsKnown] = useState<ReadonlySet<string>>(new Set());
  /** The list each part was last saved with, and when: the next save is made from it (`listToBuildOn`). */
  const bmSent = useRef(new Map<string, ReturnType<typeof asSent<PartPrefs['bm'][number]>>>());
  /** The same for the turns that follow a recording (#reader-follow), and whether they are being remembered: the bars stay, with the button that ends it. */
  const folSent = useRef(new Map<string, ReturnType<typeof asSent<Followed>>>());
  const [remembering, setRemembering] = useState(false);
  /** The Changes list is open: what each part's last-looked-at was when it opened. */
  const [changes, setChanges] = useState<ReadonlyMap<string, number> | null>(null);
  const [sending, setSending] = useState(false);
  // How this part is shown (#reader-view): kept in the part's settings, the same on every device.
  /** The part the page on screen belongs to (none on a TACET page, or with no marks to keep settings beside). */
  const onPart = marks ? pageRef(marks.parts, page)?.path : undefined;
  /** ...a blank page the player put in belongs to it too, though it takes no marks (#reader-rearrange). */
  const partHere = onPart ?? order?.rows[page - 1]?.path, onBlank = !onPart && !!partHere;
  // The score beside the part (#one-destination): the part on the page's own; in a book it follows the page to the
  // next piece's score. Fetched when shown, never kept (the old side-by-side view's rule).
  const scoreDoor = !viewOnly && partHere ? scoreFor?.(partHere) : undefined;
  const [scoreOn, setScoreOn] = useState(false);
  const [score, setScore] = useState<{ path: string; bytes?: Uint8Array; failed?: true } | null>(null);
  const scorePath = scoreOn ? scoreDoor?.path : undefined;
  const loadScore = useEffectEvent(() => scoreDoor?.load());
  useEffect(() => {
    if (!scorePath) return;
    let dead = false;
    Promise.resolve(loadScore()).then(b => { if (!dead && b) setScore({ path: scorePath, bytes: b }); }, () => { if (!dead) setScore({ path: scorePath, failed: true }); });
    return () => { dead = true; };
  }, [scorePath]);
  /** The layer this person writes on that part, and what the pen is on there now. */
  const seat = seatFor(marks, onPart);
  const pen = penOn(onPart);
  const view =(partHere ? prefs.get(partHere) : undefined) ?? NO_PREFS; // a blank page is shown as its part is: it may be the left one of two
  const { trim, wide } = view;
  /** The crops of every part that is open (#reader-crop), as text: a setting of another kind draws no page again. */
  const crops = useMemo(() => JSON.stringify([...prefs].flatMap(([path, { crop, pc, turn }]) => (crop || pc.length || turn.length ? [[path, { crop, pc, turn }]] : []))), [prefs]);
  /** And their half turn lines (#reader-half-split), for the same reason. */
  const lines = useMemo(() => JSON.stringify([...prefs].flatMap(([path, { hs }]) => (hs.length ? [[path, hs]] : []))), [prefs]);
  /** Score view: two pages side by side, only while the page area is wider than tall. */
  const spread = view.two && box.w > box.h;
  // The groups (#reader-groups): the one panel picked, if any, and the button that opened it (focus goes back there).
  // `sheet` (below) is the panel actually on screen.
  const [picked, setSheet] = useState<Sheet | null>(null);
  const [question, setQuestion] = useState<{ here: string | undefined } & ({ to: 'page' } | { to: 'send'; say: string } | { to: 'clear'; every: boolean; say: string; of: string } | { to: 'mine'; ref: PageRef }) | null>(null);
  /** The reader's Settings (#reader-newzik), the account's (#reader-setup). */
  const [rs, setRs] = useState(readSettings);
  /** Settings → Page turn → Next piece after last page: the next piece's opener, kept from the last render. */
  const nextGo = useRef<(() => void) | undefined>(undefined);
  const putSet = (p: Partial<ReaderSettings>) => setRs(s => { const n = { ...s, ...p }; writeSettings(n); return n; });
  /** Where the "…" menu is: its list, or one of Settings' pages, or Piece details (#reader-newzik). */
  const [menuAt, setMenuAt] = useState<MenuPage>('root');
  const [menuOpen, setMenuOpen] = useState<string | null>(null);
  const openSheet = (s: Sheet, el: HTMLButtonElement) => { setSoundCard(''); if (s === 'file') { setMenuAt('root'); setMenuOpen(null); }
    // A card on its way out keeps its own button (#reader-cards): the next aim is the new card's only.
    panel.current?.querySelectorAll<HTMLElement>('.dir-part-reader-changes-at:not([data-closing])').forEach(h => h.style.setProperty('--rd-sheet-aim', document.documentElement.style.getPropertyValue('--rd-sheet-aim'))); aimAt({ currentTarget: el }, '--rd-sheet-aim'); toolsBtn.current = el; setTray(false); setChanges(null); setSheet(sheet === s ? null : s); };
  /** A choice made in a panel shuts it, and the focus goes back to the button that opened it. */
  const closeSheet = () => { setSheet(null); toolsBtn.current?.focus({ preventScroll: true }); };
  // Where the marking tools sit (#reader-toolbar): always floating over the page, as high or low as they were left, kept on
  // this device. A drag moves them by hand (their transform), and only where they come to rest is rendered.
  const [bar, setBar] = useState(() => { try { return barPlaceOf(JSON.parse(localStorage.getItem(BAR_KEY) ?? 'null')); } catch { return BAR_START; } });
  const barRef = useRef<HTMLSpanElement>(null), kitRef = useRef<HTMLDivElement>(null);
  const barNow = useRef(bar);
  const gesture = useRef<Gesture | null>(null);
  /** The one pointer moving the tools, or that may yet: what holds it (`by`), whether it is the Pencil (`pen`), on a button (`button`) or a row that scrolls
   *  (`rolls`), when and where it went down (`t0`, `sx`, `sy`) and is (`y`), where the tools' top was then (`oy`), is now
   *  (`at`) and rests (`home`), the room they have, and the pointer's last tenth of a second. */
  const barDrag = useRef<{ id: number; by: Element; pen: boolean; button: boolean; rolls: boolean; t0: number; sx: number; sy: number; y: number; oy: number; at: number; home: number; area: ScreenBox; size: { w: number; h: number }; loose: boolean; moved: boolean; trail: ReturnType<typeof trail> } | null>(null);
  /** The fingers on the bar, each with its press: of those at rest, the one that moves has the bar. Once the Pencil lands they are a palm's (`freeGrip`). */
  const barHands = useRef(new Map<number, typeof barDrag.current>());
  /** What the fingers on the bar pressed no longer counts: none of them moves it again without a new press. */
  const restHands = () => { for (const id of barHands.current.keys()) barHands.current.set(id, null); };
  /** The tools' panels are out of sight while the tools move. */
  const barMoving = useCallback((on: boolean) => { kitRef.current?.toggleAttribute('data-bar-moving', on); }, []);
  /** A slide under way (#reader-throw) is over: the tools are where it ends. They rest there from its first moment. */
  const barStill = useCallback(() => { stopGlide(barRef.current); barMoving(false); }, [barMoving]);
  /** The tools put somewhere new: shown, kept, and said. */
  const putBar = (at: number) => {
    barStill();
    barDrag.current = null;
    restHands(); // pressed where the bar was
    barNow.current = at;
    setBar(at);
    try { localStorage.setItem(BAR_KEY, JSON.stringify(barKept(at))); } catch { /* private mode */ }
    setSaid(barSaid(at));
    return placeTools(barRef.current, kitRef.current, at);
  };
  /** A choice in the grip's menu: made with a keyboard (no pointer: detail 0) the focus goes back to the grip; never after
   *  a tap, or a pedal's arrows would move the tools instead of turning the page (the Shapes picker's rule). */
  const barPick = (e: React.MouseEvent, at: number) => { putBar(at); if (e.detail === 0) closeSheet(); else setSheet(null); };
  /** The tools under the pointer that holds them, up and down only, as near it as the room lets them be, or on an edge that
   *  is near (barHeld), but for the one they were picked up or caught beside (barLoose). */
  const barFollow = useCallback((speed: number) => {
    const d = barDrag.current;
    if (!d || !barRef.current) return;
    const y = d.oy + d.y - d.sy;
    d.loose &&= barLoose(y, d.size, d.area);
    d.at = barHeld(y, d.loose ? Infinity : speed, d.size, d.area, d.at);
    barRef.current.style.transform = `translateY(${d.at - d.home}px)`;
  }, []);
  /** A press anywhere on the bar (#reader-bar-grab): still, it is the button's under it; moved up or down, it moves the tools. */
  const gripDown = (e: ReactPointerEvent<HTMLElement>) => {
    const t = e.target as Element, on = t.closest('button'), grip = !!on?.matches('.dir-part-reader-grip'), button = !!on && !grip;
    // The grip never takes the focus from a pointer (no mouse events follow): a button left focused takes a pedal's
    // arrows, and the page would not turn.
    if (grip) e.preventDefault();
    // The line being written, if one is: a line whose lift never came is held by nothing, and is over.
    const g = gesture.current, ink = g?.kind === 'ink' && canvasRef.current?.closest('.dir-part-reader-stage')?.hasPointerCapture(g.id) ? g : null;
    const el = barRef.current, held = barDrag.current, touch = e.pointerType === 'touch';
    palms.current.delete(e.pointerId);
    // A palm by the Pencil (handTurns' rule: the tools can sit over the page it rests on) neither moves the tools nor presses anything.
    // By the Pencil is: it writes, it rests on the bar or carries a pen along it.
    if (touch && ((ink && !ink.touch) || (held?.pen && held.by.hasPointerCapture(held.id)))) { palms.current.add(e.pointerId); return; }
    if (e.pointerType === 'pen') { freeGrip(); lastPen.current = e.timeStamp; }
    if (touch) barHands.current.set(e.pointerId, null);
    // While one finger moves the tools, another moves and presses nothing; one that only rests there gives way to the one that moves. Nor does the
    // hand beside a finger that writes move them, nor a mouse's other buttons. A drag whose pointer is no longer held (its lift or
    // cancel never came) is over, and so is one the Pencil has just ended (`freeGrip`).
    if (held?.moved && barDrag.current === held && held.id !== e.pointerId && held.by.hasPointerCapture(held.id)) { palms.current.add(e.pointerId); return; }
    if (ink || e.button !== 0 || !el) return;
    // Just after the Pencil a touch moves nothing (a palm), but a tap is the button's: a wrong line, and at once the other hand on Undo.
    // Not while the tools the Pencil threw still have a way to slide: the button only passes under the finger.
    if (touch && e.timeStamp - lastPen.current < PALM_MS) { if (Math.abs(new DOMMatrix(getComputedStyle(el).transform).f) > BAR_LIFT) palms.current.add(e.pointerId); return; }
    // Caught mid-slide, the tools stop under the finger: where they are on screen is read before the slide is ended. On a button the
    // last few points of a slide are no catch: the tools are home, and the press is the button's.
    const slid = el.hasAttribute('data-glide'), oy = el.getBoundingClientRect().top;
    barStill();
    const got = placeTools(el, kitRef.current, barNow.current);
    if (!got) return;
    const caught = slid && (!button || Math.abs(oy - got.home) > BAR_LIFT), by = on && !on.disabled ? on : el;
    try { by.setPointerCapture(e.pointerId); } catch { return; /* the pointer is already gone */ }
    const d = barDrag.current = { id: e.pointerId, by, pen: e.pointerType === 'pen', button, rolls: !!t.closest('[data-more]'), t0: e.timeStamp, sx: e.clientX, sy: e.clientY, y: e.clientY, oy, at: oy, ...got, loose: barLoose(oy, got.size, got.area), moved: false, trail: trail() };
    if (touch) barHands.current.set(e.pointerId, d);
    d.trail.add(e);
    if (caught) { gripLift(d, el); barFollow(Infinity); }
  };
  /** The press is a drag from here on. The bar itself holds the pointer: a button can go while it is under the finger. */
  const gripLift = (d: NonNullable<typeof barDrag.current>, el: HTMLElement) => {
    d.moved = true;
    for (const id of touches.current) if (id !== d.id) palms.current.add(id); // a finger at rest, on the bar or on the page: another button may be under it now
    restHands();
    d.by = el;
    el.setPointerCapture(d.id);
    barMoving(true);
  };
  const gripMove = (e: ReactPointerEvent<HTMLElement>) => {
    const el = barRef.current, mine = barHands.current.get(e.pointerId);
    if (mine && (!barDrag.current || barHands.current.get(barDrag.current.id))) barDrag.current = mine; // never from a mouse or the Pencil
    const d = barDrag.current;
    if (!d || !el || d.id !== e.pointerId) return;
    if (e.pointerType === 'pen') lastPen.current = e.timeStamp;
    d.y = e.clientY;
    d.trail.add(e);
    if (!d.moved) {
      // A pen held to be moved along the row (penDrag.ts), or a button that went under the pointer and never heard it lift.
      // The press stays, so that a palm beside the Pencil moves nothing meanwhile.
      if (!e.buttons) barDrag.current = null;
      if (!e.buttons || d.by.hasAttribute('data-held')) return;
      // A tap on a button may slip MOVED_PX. Where a row scrolls, sideways is the row's.
      const far = Math.abs(d.y - d.sy);
      if (far < (d.button ? MOVED_PX : BAR_LIFT) || (d.rolls && Math.abs(e.clientX - d.sx) > far)) return;
      gripLift(d, el);
    }
    barFollow(d.trail.speed(e.timeStamp).y);
  };
  /** Let go: the tools stay there, or, thrown, carry on to the edge (barLand). A finger that slides off the screen, or one
   *  the system takes, has let go too (a lift says where; a cancel may not, so its place is not read). */
  const gripUp = (e: ReactPointerEvent<HTMLElement>) => {
    const d = barDrag.current, el = barRef.current;
    if (e.type !== 'lostpointercapture') barHands.current.delete(e.pointerId);
    if (!d || d.id !== e.pointerId) return;
    // The hold went from the picture in a button to the button, or from the button to the bar.
    if (e.type === 'lostpointercapture' && d.by.hasPointerCapture(e.pointerId)) return;
    if (e.pointerType === 'pen') lastPen.current = e.timeStamp;
    barDrag.current = null;
    if (!d.moved) { // a tap: its click is the button's, but one that slid off the button (a hand's tap may slip MOVED_PX) has changed its mind
      const r = d.by.getBoundingClientRect(), slip = e.pointerType === 'mouse' ? 0 : MOVED_PX;
      if (e.type === 'pointerup' && (e.clientX < r.left - slip || e.clientX > r.right + slip || e.clientY < r.top - slip || e.clientY > r.bottom + slip)) swallow.current = true;
      return;
    }
    swallow.current = true; // the click it ends in presses nothing
    if (e.type === 'pointerup') d.trail.add(e);
    const rest = putBar(barPlace(barLand(d.at, d.trail.speed(e.timeStamp).y, d.size, d.area, d.loose), d.size, d.area));
    if (el && rest && glide(el, 0, d.at - rest.home)) barMoving(true);
  };
  const gripKey = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    const by = ({ ArrowUp: -1, ArrowDown: 1 } as Record<string, number | undefined>)[e.key];
    if (!by || e.metaKey || e.ctrlKey || e.altKey) return;
    // On the grip up and down move the tools, never the page: the reader's own keys (on the window) are not told.
    e.preventDefault();
    e.stopPropagation();
    if (barDrag.current) return;
    const got = placeTools(barRef.current, kitRef.current, barNow.current);
    if (got) putBar(barPlace(got.home + by * BAR_STEP * (e.shiftKey ? 4 : 1), got.size, got.area));
  };
  // Practice tools (#reader-longtail): the box that is open, and whether they have been loaded.
  const [toolBox, setToolBox] = useState<ReaderTool | null>(null);
  const [toolsUsed, setToolsUsed] = useState(false);
  /** Recordings (#reader-recordings-list): the card that is open, whether they have been used (what they bring along is loaded then: the metronome, YouTube), and the place in the foot for the player bar. Nothing else of the sound is held here. */
  const [soundCard, setSoundCard] = useState<SoundCard>('');
  const [soundsUsed, setSoundsUsed] = useState(false);
  /** YouTube's window, once it is loaded, and where it ends while it is large, from the top of the reader. */
  const [tube, setTube] = useState<YouTubeDoor | null>(null);
  const tubeRoom = useRef(0);
  const tubeEnds = () => (tubeRoom.current ? (panel.current?.getBoundingClientRect().top ?? 0) + tubeRoom.current : -Infinity);
  /** The player is recording now (#reader-takes): nothing opens over its Stop, and no other part opens, which would end it. */
  const [recording, setRecording] = useState(false);
  const [soundBar, setSoundBar] = useState<HTMLElement | null>(null);
  /** Erased marks on the page in view (ReaderErased.tsx), listed while that box is open. */
  const [erased, setErased] = useState<ErasedMark[]>([]);
  /** Synced page turns (ReaderTurns.tsx): leading, following someone, or neither. Off until chosen, each time a part opens. */
  const [sync, setSync] = useState<TurnSync>(null);
  const [metroOn, setMetroOn] = useState(false);
  /** The pitch pipe is sounding, its card shut or not. */
  const [toneOn, setToneOn] = useState(false);
  const tunerPill = useRef<HTMLButtonElement>(null);
  /** The metronome's readout in the pill (the kept tempo) and the press the practice chunk is asked to act on. */
  const [bpm, setBpm] = useState(() => { try { return clampBpm((JSON.parse(localStorage.getItem('hub.partReader.metro') ?? 'null') as { bpm?: unknown } | null)?.bpm); } catch { return clampBpm(undefined); } });
  const [cue, setCue] = useState<Cue | null>(null);
  // Loaded while reading, so the switch's first press can sound inside the tap (a phone keeps a sound begun later silent).
  useEffect(() => { void import('./ReaderTools').catch(() => {}); if (!__ORG_STANDALONE__) void import('./ReaderPiano').catch(() => {}); }, []);
  /** The piano lies over the page (#reader-piano). Open or shut is all the reader knows of it. */
  const [piano, setPiano] = useState(false);
  const ask = (c: { what: 'metro'; go?: boolean; bpm?: number } | { what: 'tone' }) => { setToolsUsed(true); setCue(p => ({ ...c, n: (p?.n ?? 0) + 1 })); };
  /** Automatic turns: seconds a page, whether they run, and how far down the page they start from. */
  const [pace, setPace] = useState(keptPace);
  const [auto, setAuto] = useState(false);
  /** How far through its time the page on screen (`key`) is, as a share: where a start, or a change of pace, carries on from. */
  const autoAt = useRef({ key: '', k: 0 });
  /** The touch that stopped automatic turns, shut a panel or missed the sliding tools does nothing else: not its other
   *  fingers, nor its click on a page arrow. Over at the next first finger. */
  const hushed = useRef(false);
  /** Up while automatic turns make their own turn: every other turn stops them. */
  const autoTurn = useRef(false);
  /** The group button whose panel was opened last: focus goes back to it when a panel or a practice box shuts. */
  const toolsBtn = useRef<HTMLButtonElement>(null);
  /** The Changes button and its list: focus goes into the list when it opens, and back to the button when it shuts. */
  const changesBtn = useRef<HTMLButtonElement>(null);
  const changesBox = useRef<HTMLDivElement>(null);
  /** The part asked for from the title or the Setlist, while it is fetched. To record, to write, to crop, concert mode or closing calls it off. */
  const [going, setGoing] = useState<{ id: number; title: string } | null>(null);
  const trip = useRef(0);
  const callOff = () => { trip.current++; setGoing(null); };
  /** Said to a screen reader only: a send that went. */
  const [said, setSaid] = useState('');
  /** Each page's trimmed box, found once (null: nothing to trim). */
  const boxes = useRef(new Map<number, Crop | null>());
  /** The parts whose remembered zoom has been put on (once each, as its settings arrive). */
  const zoomed0 = useRef(new Set<string>());
  /** What the page canvas shows right now (a turn in progress has not landed yet). */
  const shown = useRef<Region[]>([]);
  /** The reader page those regions are shown for: a stamp chosen on the next page's half follows the turn as it lands. */
  const shownAt = useRef(0);
  /** Every view drawn at this fit (#reader-instant): a turn paints one of these at once. */
  const viewCache = useRef<{ doc: PDFDocumentProxy | null; geo: string; views: Map<string, DrawnView> }>({ doc: null, geo: '', views: new Map() });
  // Half-page turns: the setting, and whether the top of the next page is laid over this one.
  // Concert mode: page turns and the Pencil work. No finger drawing, no zoom,
  // no menus, no prompts; a lock in the corner, and "Unlock" behind one tap.
  const [concert, setConcert] = useState(false);
  /** Crop mode is open (#reader-crop). */
  const [cropping, setCropping] = useState(false);
  /** The Jump or the Smart buttons screen is open (#reader-jumps): the part it is for, which stays while turns led by another go on under it. */
  const [placing, setPlacing] = useState<{ kind: 'jump' | 'smart'; path: string; page: number } | null>(null);
  /** The Rearrange screen is open (#reader-rearrange): the part it is for. */
  const [arranging, setArranging] = useState<string | null>(null);
  const [landing, setLanding] = useState<Landing | null>(null);
  /** Tells the spots what is on screen, as each page is painted: they draw themselves again, and the reader does not. */
  const splitGrip = useRef<SplitGrip>(null);
  const toSpots = useRef<((r: readonly SpotRegion[]) => void) | null>(null);
  // The bars hidden (#reader-bars): a tap on the middle of the page shows or hides the top bar and the foot, so the page has the whole screen.
  // Undefined until they first come or go: they slide in when they come back, never as the reader opens (readerMotion.css).
  const [barsOff, setBarsOff] = useState<boolean>();
  /** Whether the page on screen scrolls further up or down: a page arrow is faded only when it has nowhere to go (#reader-arrows). */
  const [edge, setEdge] = useState({ up: false, down: false });
  const edges = () => {
    const a = areaRef.current;
    if (!a) return;
    const up = a.scrollTop > 1, down = a.scrollHeight - a.clientHeight - a.scrollTop > 1;
    setEdge(e => (e.up === up && e.down === down ? e : { up, down }));
    inkNow.current.moves();
  };
  const edgesNow = useEffectEvent(edges);
  const barsTimer = useRef(0);
  const [unlocking, setUnlocking] = useState(false);
  const unlockTimer = useRef(0);
  const lastPedal = useRef({ by: 0, t: -Infinity });
  /** A finger is drawing: an explicit mode, framed, that only Done, a pedal, a page arrow or closing ends. */
  const fingerMode = draw && !pencil && !concert;
  const ToolIcon = tool === 'sel' ? Lasso : tool === 'snip' ? SquareDashed : TOOLS.find(([id]) => id === tool)?.[2] ?? Pencil;
  const [halfTurns, setHalfTurns] = useState(() => kept(HALF_KEY));
  const [half, setHalf] = useState(false);
  /** The line of the half turn on screen (#reader-half-split), and a count that draws it again once it is let go. */
  const [line, setLine] = useState<HalfLine | null>(null);
  const [lineDrops, setLineDrops] = useState(0);
  /** A tall page scrolls before it turns (#reader-scroll-first): the glide, its frame, and the red mark it leaves. */
  const [scroller] = useState(scrollFirst);
  const glideFrame = useRef(0);
  const [markOn, setMarkOn] = useState<{ at: number | null; left: number; n: number } | null>(null);
  /** The page's size at scale 1 once drawn, the zoom shown this moment
   *  (ahead of `zoom` during a pinch), and where a turn lands. */
  const pageSize = useRef<Size | null>(null);
  /** How wide the page (or spread) is laid out before any zoom, as `fitPage` last did: for what the screen needs to know of its size
   *  (a held line's handles, words being typed). */
  const [laidWide, setLaidWide] = useState(0);
  const live = useRef(1);
  // The page pictures' loader is a new function on every render of the page that opened the reader: a ref, so a draw never starts over for it.
  const pageImagesRef = useRef(pageImages);
  /** The strip's picture of a page, from the part's thumbnails (#reader-page-images); kept as a link until the reader closes. */
  const thumbUrls = useRef(new Map<string, string>());
  useEffect(() => () => { for (const u of thumbUrls.current.values()) URL.revokeObjectURL(u); }, []);
  const thumbOf = async (n: number): Promise<string | null> => {
    const ref = marks ? pageRef(marks.parts, n) : null;
    const pics = pageImagesRef.current;
    if (!ref || !pics || quarterAt(n)) return null; // they lie as posted
    return thumbAt(ref);
  };
  const thumbAt = async (ref: PageRef): Promise<string | null> => {
    const pics = pageImagesRef.current;
    if (!pics) return null;
    const k = `${ref.sha256}|${ref.page}`;
    const had = thumbUrls.current.get(k);
    if (had) return had;
    const img = (await pics(ref.path, ref.sha256, 'thumb'))?.[ref.page - 1];
    if (!img) return null;
    const url = URL.createObjectURL(new Blob([img.bytes as BlobPart], { type: 'image/png' }));
    thumbUrls.current.set(k, url);
    return url;
  };
  useLayoutEffect(() => { pageImagesRef.current = pageImages; });
  /** Pages in view whose decoded images pdf.js keeps (#reader-speed). */
  const heldPages = useRef(new Map<number, PDFPageProxy>());
  /** Part copies whose page pictures did not come in time (#reader-slow-net). */
  const latePictures = useRef(new Set<string>());
  const landAt = useRef<'top' | 'bottom' | null>(null);
  /** Somebody, or automatic turns, turned (`turnTo`, `turn`): the next paint may curl. Not a page drawn another way: another layout, the half turn switched off. */
  const turning = useRef(false);
  const pointers = useRef(new Map<number, Pt>());
  // The player's own page order (#reader-rearrange) is put on the music as it arrives, and when another device changes it: never
  // under a hand, while marking, in concert mode, or behind a screen that shows these pages.
  const ordsNow = useMemo(() => JSON.stringify([...prefs].flatMap(([path, { ord }]) => (ord.length ? [[path, ord]] : []))), [prefs]);
  const calm = useEffectEvent(() => !draw && !concert && !cropping && !placing && !arranging && sheet !== 'bookmarks' && !gesture.current);
  useLayoutEffect(() => {
    if (ordsNow === ords) return;
    let t = 0;
    const put = () => { if (calm()) setOrds(ordsNow); else t = window.setTimeout(put, CALM_MS); };
    put();
    return () => window.clearTimeout(t);
  }, [ordsNow, ords]);
  /** Their order of a part was made for another copy of it than the one that is open: it shows as posted, and says so. */
  const isOff = (path: string, ord: Ord | undefined) => { const s = postedMarks?.parts.find(p => p.path === path); return !!s && !!ord?.length && !orderFor(ord, countOf(s), s.sha256); };
  const orderOff = posted && onPart && isOff(onPart, prefs.get(onPart)?.ord) ? onPart : '';
  // It gives way to any other note, as one about their marks. Each time that part comes up, and after concert mode, which shows no note: said once, it could go by unseen.
  useEffect(() => { setInkNote(n => (orderOff && !concert ? n || ORDER_OFF : n === ORDER_OFF ? '' : n)); }, [orderOff, concert]);
  // The setup follows the account (#reader-setup, readerSetup.ts), whichever door opened this reader. What another device
  // changed is put on here while no hand is on the page, and never in concert mode.
  const setup = useRef<ReturnType<typeof keepSetup> | null>(null);
  const setupBusy = useEffectEvent(() => concert || !!gesture.current || !!penRowRef.current?.hasAttribute('data-moving'));
  const setupCame = useEffectEvent(() => {
    setStyles(keptStyles()); setPens(keptPens()); setRecentColors(keptColors()); setEraseMode(keptErase()); setShape(keptShape());
    setStampSizes(keptJson(STAMP_SIZE_KEY, {})); setFavs(keptJson(STAMP_FAV_KEY, [])); setRecent(keptJson(STAMP_RECENT_KEY, [])); setRs(readSettings());
    window.dispatchEvent(new Event(SETTINGS_KEY));
    window.dispatchEvent(new Event(CAME_EVENT));
  });
  useEffect(() => {
    if (__ORG_STANDALONE__ || !account) return;
    let ls: Storage;
    try { ls = localStorage; } catch { return; }
    const on = keepSetup({ ls, who: account, watch: f => watchSetup(account.uid, f), put: (v, was) => (WRITES ? putSetup(account.uid, v, was) : Promise.resolve()), busy: () => setupBusy(), apply: () => setupCame() });
    const hide = () => { if (document.hidden) on.settle(); };
    const tab = (e: StorageEvent) => { if (e.key?.startsWith('hub.partReader.') && ([...SETUP_KEYS.whole, ...SETUP_KEYS.split] as string[]).includes(e.key.slice(15))) on.elsewhere(); };
    setup.current = on;
    const wrote = () => on.changed();
    window.addEventListener('storage', tab);
    window.addEventListener(KEPT_EVENT, wrote);
    document.addEventListener('visibilitychange', hide);
    return () => { window.removeEventListener(KEPT_EVENT, wrote); window.removeEventListener('storage', tab); document.removeEventListener('visibilitychange', hide); setup.current = null; on.stop(); };
  }, [account]);
  useEffect(() => { setup.current?.changed(); }, [styles, pens, recentColors, eraseMode, shape, stampSizes, favs, recent, rs]);
  const lastTap = useRef<{ t: number; at: Pt } | null>(null);
  /** When the last two-finger tap lifted (0: none to pair with). */
  const lastTwoTap = useRef(0);
  /** When a two-finger tap last opened the marking tools. */
  const openTap = useRef(-Infinity);
  /** Set from a Pencil's first line outside marking (#reader-pencil): the page is held where it was as the marking bar comes,
   *  so the next line lands where the hand puts it. The reader's size then, and where the panes stood (beside a score).
   *  Let go when the page turns or zooms, marking ends, the device turns, the score comes or goes, or a finger drags the page
   *  (`letSettle`). */
  const still = useRef<{ w: number; h: number; top: number; bottom: number; score?: string } | null>(null);
  const duoRef = useRef<HTMLDivElement>(null);
  /** Ends the moment in which the bars that just came let a finger's tap through to the page (`passThrough`). */
  const throughTimer = useRef(0);
  /** The pen or the highlighter, whichever was last in hand: marking ends with it. Never another tool: the Pencil
   *  writes with the tools shut (#reader-pencil), and must not erase or take hold of marks then. */
  const wrote = useRef<'pen' | 'hi'>('pen');
  /** The tool in hand while marking, whichever it was: Mark brings it back (#reader-last-tool, as in Newzik). Not a snippet, which
   *  is done once it is taken: that is Select. For this reading only, never kept on the device. */
  const inHandLast = useRef<Tool | 'erase' | 'sel' | 'sh'>('pen');
  useEffect(() => { if (draw) inHandLast.current = tool === 'snip' ? 'sel' : tool; }, [draw, tool]);
  /** Shuts the marking tools after a two-finger tap, unless a second one comes (Undo). */
  const tapTimer = useRef(0);
  /** When a finger or the mouse last lifted off the page (its click is that same tap). */
  const lastUp = useRef(-Infinity);
  /** ...and when the last mark was made. */
  const lastInk = useRef(-Infinity);
  /** Where on the screen that was; when the Pencil's lift began marking; and a click to come that is not the bar's (`onBar`). */
  const inkAt = useRef<Pt>({ x: 0, y: 0 }), penOpened = useRef(-Infinity), swallow = useRef(false);
  /** The fingers down now, and those of a hand that was resting as the bars came: their lift presses nothing, whenever it is. */
  const touches = useRef(new Set<number>()), palms = useRef(new Set<number>());
  /** The last dot kept where a button is (`onBar`), and its Undo: a second tap there was a tap on the button all along. */
  const dotOn = useRef<{ over: HTMLElement; step?: UndoStep } | null>(null);
  /** When the reader opened (set once it is on screen). */
  const openedAt = useRef(Infinity);
  const pages = doc?.numPages ?? 0;
  // The order came or changed: the same page stays up, wherever it is now. And a part replaced by a shorter one since the page was noted opens on its last page.
  const [laidAs, setLaidAs] = useState(order);
  // As it opens, what comes up is the start of their own order where it was opened at the start of a part or a piece, whatever page
  // that is, or the place it was left at. A book's parts answer one after another, so that is asked again of each order, until all
  // are in hand or the player turns. `at`: the page put up last. An order that comes later moves nobody.
  const [opening, setOpening] = useState<{ at: number } | null>({ at: startPage });
  // Until the page it opens on is settled, what is noted is where it was: shut again before their order is here, it still opens there.
  const sayPage = useEffectEvent((n: number) => (opening ? onTurned?.(startPage, startPlace) : onTurned?.(rawOf(order, n), n)));
  useEffect(() => { sayPage(page); }, [page, order, opening]);
  if (laidAs !== order) {
    const now = opening?.at === page, to = (now && !startPlace && order?.from.get(startPage)) || followPage(laidAs, page, order, now ? startPlace : 0);
    setLaidAs(order); setHalf(false); setPage(to); setOpening(now ? { at: to } : null);
  } else if (opening && (opening.at !== page || (posted && ordsNow === ords && !!postedMarks?.parts.every(p => prefs.has(p.path))))) setOpening(null);
  else if (pages && page > pages) setPage(pages);
  /** The last reader page on screen (the right-hand one in score view). */
  const starts = useMemo(() => pieces.map(p => p.at), [pieces]);
  const lastOn = spreadPages(page, pages, spread, starts).at(-1) ?? page;
  /** Page n's half turn line as kept (#reader-half-split): undefined is the middle, 1 is none on that page. */
  const lineOf = (n: number) => { const ref = marks && pageRef(marks.parts, n); return ref ? keptSplit(prefs.get(ref.path)?.hs ?? [], ref.page, quarterAt(n)) : undefined; };
  /** Does a turn from this page go by halves? Never while two pages show. */
  const halves = halfTurns && !spread && lineOf(page) !== 1;
  /** A half turn is showing (a turn in score view lets go of it). */
  const halfOn = half && !spread && lineOf(page) !== 1;
  // The red mark goes once the page fits again, is cut or sized another way, or shows another beside or over it.
  const lies = `${zoomed}|${box.w}x${box.h}|${wide}|${trim}|${crops}|${concert}|${halfOn}|${spread}`, [layAs, setLayAs] = useState(lies);
  if (layAs !== lies) { setLayAs(lies); setMarkOn(null); }
  // Escape and Back close and Tab stays inside. Close takes focus, once.
  // In concert mode neither Escape nor the browser's Back (an edge swipe on an
  // iPad) closes the part. Back has by then used up the history entry that
  // catches it; a register-and-unregister makes overlayBack push it again.
  const panel = useModalA11y<HTMLDivElement>(concert ? () => { registerOverlayClose(() => {})(); } : onClose, true, { closeOnBack: true });
  useEffect(() => { closeRef.current?.focus(); }, []);
  // On close the hook returns focus to whatever had it when the reader
  // opened, and after a tap on an iPhone that is <body> (a tap does not focus
  // a button). The part's button takes it back instead: this cleanup runs
  // after the hook's, and the page is no longer inert by then.
  useEffect(() => () => { opener?.focus({ preventScroll: true }); }, [opener]);

  // Load. pdf.js comes in here, so a phone that cannot load or run it gets
  // the message below, not the crash screen. It takes the buffer to its
  // worker, so it gets a copy.
  useEffect(() => {
    let dead = false;
    let task: { destroy(): Promise<void> } | null = null;
    import('pdfjs-dist/legacy/build/pdf.mjs')
      .then(({ getDocument, GlobalWorkerOptions }) => {
        if (dead) return;
        GlobalWorkerOptions.workerSrc = workerUrl;
        const loading = getDocument({ data: bytes.slice(), wasmUrl: WASM_URL });
        task = loading;
        return loading.promise.then(d => { if (!dead) setPosted(d); }, () => { if (!dead) setFailed('part'); });
      }, () => { if (!dead) setFailed('app'); })
      .catch(() => { if (!dead) setFailed('part'); });
    return () => { dead = true; void task?.destroy(); };
  }, [bytes, attempt]);

  useAwake(); // while the part is open

  // The page stays put when the bars come and go (#reader-still; Grant, 2026-12-30: "no hesitation"). Pages are drawn for
  // the whole reader (`drawBox`), which the bars and marking never change, and laid out in the room there is (`roomOf`):
  // a style, never a new drawing.
  // A finger's tap on the middle is dropped then (`down`, below), so nothing puts the bars away that a finger could not bring
  // back: they stay, the page is fitted between them, and any that were away come back.
  const noFinger = pencil && !rs.fingers;
  useEffect(() => { if (noFinger) setBarsOff(off => off && false); }, [noFinger]);
  /** Bars that stay while the player plays or writes: marking, concert mode, hiding switched off, no finger to hide them. Never for a card that opens. */
  const barsStay = draw || concert || !rs.autoHide || noFinger;
  /** The size pages are drawn for: the reader, or its half beside a score. */
  const drawBox = (): Box => {
    const w = panel.current?.clientWidth ?? 0, h = panel.current?.clientHeight ?? 0;
    return !scorePath || concert ? { w, h } : h >= w ? { w, h: h / 2 } : { w: w / 2, h };
  };
  /** The room the page is laid out in: its area, less what lies over it for good. Bars that come and go lie over the page
   *  and count for nothing; bars that stay (`barsStay`) and notes do (the one a take makes lies over the page, in a holder of its own). */
  const roomOf = () => {
    const a = areaRef.current, at = a?.getBoundingClientRect(), free = roomRef.current?.getBoundingClientRect();
    let top = 0, bottom = 0;
    // Beside a score there is no gap to measure: the area is already what the bars leave.
    if (at && free?.width) {
      if (barsStay) { top = Math.max(0, free.top - at.top); bottom = Math.max(0, at.bottom - free.bottom); }
      else for (const n of panel.current?.querySelectorAll<HTMLElement>(':scope > .dir-part-reader-note') ?? []) top += n.offsetHeight;
    }
    // YouTube's window, large, lies over the top of it for as long as it is there.
    if (at) top = Math.max(top, tubeEnds() - at.top);
    // The whole page never scrolls, so a scrollbar left from the size before takes nothing off it; a page fitted to the width does.
    const all = a?.offsetHeight ?? 0;
    return { w: (fitsWidth(drawBox(), wide) ? a?.clientWidth : a?.offsetWidth) ?? 0, h: Math.max(1, all - top - bottom), all, top, bottom };
  };
  /** Where a page `h` tall begins in the area: in the middle, unless that puts it under something (member.css does the same). */
  const topOf = (h: number, r: ReturnType<typeof roomOf>) => Math.max(r.top, Math.min((r.all - h) / 2, r.all - r.bottom - h));
  /** The space at the left of a page `len` wide in an area `room` wide: it sits in the middle (margin: auto). */
  const gap = (room: number, len: number) => Math.max(0, (room - len) / 2);
  /** The page is held no longer (`still`): the next `fitPage` lays it out for the room there is. */
  const letSettle = () => {
    still.current = null;
    const d = duoRef.current;
    if (d) { delete d.dataset.held; d.style.marginTop = d.style.marginBottom = ''; }
  };
  /** The bars a two-finger tap just brought let what lands on them through to the page, for `ms` (#reader-pencil): the second
   *  tap was on its way before they were there. */
  const passThrough = (ms: number) => {
    window.clearTimeout(throughTimer.current);
    panel.current?.toggleAttribute('data-through', true);
    throughTimer.current = window.setTimeout(() => { if (gesture.current?.kind === 'ink') passThrough(ms); else panel.current?.removeAttribute('data-through'); }, ms);
  };
  /** Lay the page on screen out for the room there is, at once. */
  const fitPage = () => {
    const a = areaRef.current, c = canvasRef.current, pg = pageSize.current;
    if (!a) return;
    if (still.current && (still.current.w !== panel.current?.clientWidth || still.current.h !== panel.current.clientHeight || still.current.score !== scorePath)) letSettle();
    // Beside a score the panes stand between the bars: held where they were too, under a bar that is now taller.
    const d = duoRef.current, hold = still.current;
    if (d && hold && scorePath) {
      const n = d.getBoundingClientRect();
      d.dataset.held = '';
      d.style.marginTop = `${(parseFloat(d.style.marginTop) || 0) + hold.top - n.top}px`;
      d.style.marginBottom = `${(parseFloat(d.style.marginBottom) || 0) + n.bottom - hold.bottom}px`;
    }
    // Read before anything is set: a page that gets shorter takes its scroll back by itself.
    const r = (hold && laidIn.current) || roomOf(), was = laidIn.current ?? r, left = a.scrollLeft, top = a.scrollTop;
    laidIn.current = r;
    a.style.setProperty('--rd-top', `${r.top}px`);
    a.style.setProperty('--rd-bottom', `${r.bottom}px`);
    if (c && pg) {
      const fit = fitScale(pg, r, fitsWidth(drawBox(), wide)), f = fit * live.current;
      setLaidWide(pg.width * fit);
      const ow = parseFloat(c.style.width) || 0, oh = parseFloat(c.style.height) || 0;
      const w = Math.floor(pg.width * f), h = Math.floor(pg.height * f);
      c.style.width = `${w}px`;
      c.style.height = `${h}px`;
      // Read part of the way in, the music stays where it is on screen when bars come or go, and in the middle when the
      // reader has a new size (a turned device).
      if (oh && (left > 0 || top > 0)) {
        const k = h / oh, o = was.all === r.all ? r : was;
        a.scrollLeft = (left + was.w / 2 - gap(was.w, ow)) * k + gap(r.w, w) - r.w / 2;
        a.scrollTop = (top + o.top + o.h / 2 - topOf(oh, was)) * k + topOf(h, r) - r.top - r.h / 2;
      }
    }
    edges();
  };
  const fitNow = useEffectEvent(fitPage);
  const drawBoxNow = useEffectEvent(drawBox);
  useLayoutEffect(() => { fitNow(); }, [draw, concert, barsStay]);
  useEffect(() => {
    const el = areaRef.current, room = roomRef.current;
    if (!el || !room) return;
    // A new size (a rotation, a window drag) stretches the page on screen at
    // once; the sharp draw waits until the size has held for SETTLE_MS, so a
    // drag is one draw, not one per frame (#reader-speed).
    let wait = 0;
    // The size last asked for, not the one last drawn: a device turned and turned back before React has caught up would
    // stay drawn for the size it no longer has.
    let asked: Box = { w: 0, h: 0 };
    const ask = (b: Box) => { asked = b; setBox(b); };
    // The reader's width, not the page area's: that one wraps the page, and shrinks with it.
    let wide = panel.current?.clientWidth, tall = panel.current?.clientHeight ?? 0;
    const ro = new ResizeObserver(() => {
      // A keyboard raised for the reader's question (#reader-ask) takes height only, on Android: the music stays as it is.
      // Shorter than when last fitted, and no narrower or wider. A turn with the box up still fits.
      if (panel.current?.clientWidth === wide && (panel.current?.clientHeight ?? 0) < tall && panel.current?.querySelector('.rd-ask[open] input')) return;
      wide = panel.current?.clientWidth;
      tall = panel.current?.clientHeight ?? 0;
      fitNow();
      const next = drawBoxNow();
      clearTimeout(wait);
      if (next.w === asked.w && next.h === asked.h) return;
      if (!canvasRef.current || !pageSize.current || !asked.w || !next.w || !next.h) { ask(next); return; }
      wait = window.setTimeout(() => ask(next), SETTLE_MS);
    });
    ro.observe(el);
    ro.observe(room);
    return () => { clearTimeout(wait); ro.disconnect(); };
  }, []);

  // ── Erased marks (#reader-longtail): the player's own, on the page in view, of the last 30 days ──
  // ponytail: with two pages side by side this is the left one; a list for each if anyone asks.
  const erasedOn = (n: number): ErasedMark[] => {
    const ref = marks ? pageRef(marks.parts, n) : null;
    // The player's own marks, on the layer of theirs the pen is on.
    const path = ref ? ownPath(ref.path, ownIdOn(ref.path)) : '', pages = store.current.get(path);
    if (!ref || !pages) return [];
    const b = pages.get(pageDocId(ref.page, 'b'))?.strokes;
    return erasedStrokes(stamp(), pages.get(pageDocId(ref.page))?.strokes, b).map(([id, s]) => ({ id, s, spill: b && id in b ? 'b' : '', path, page: ref.page }));
  };

  /** What the pen writes on changes: Undo starts afresh and what is held is let go, so neither reaches into the
   *  marks left behind. */
  const freshUndo = () => { undo.current = []; redo.current = []; setCanUndo(false); setCanRedo(false); setHeld(null); };
  const aim = (t: 'mine' | LayerKind) => {
    if (t !== target) freshUndo();
    setTarget(t);
    setOtherPart('');
  };
  /** "You are recording" lies over what is under it, so what they do next puts it away: a turn, a half turn, a scroll by the
   *  pedal, or a touch that began with it up (`offAtLift`), as it lifts. Never a click or any lift: a tap, or two fingers, that ask
   *  for the next piece say it as the first finger lifts, and the rest of that touch would take it away. */
  const stopFirstOff = () => { setOtherPart(''); setTacetTry(0); setInkNote(n => (liesOver(n) ? '' : n)); };
  const offAtLift = useRef(false);
  const noteLift = () => { if (offAtLift.current) { offAtLift.current = false; stopFirstOff(); } };
  const turnTo = (n: number, land: 'top' | 'bottom' = 'top') => {
    if (!pages) return; // still opening: a pedal now would lose the page it opens on
    if (!autoTurn.current) setAuto(false);
    const to = Math.min(Math.max(1, n), Math.max(1, pages));
    setHalf(false);
    setLanding(null);
    stopFirstOff();
    if (to === page) { if (halfOn) turning.current = true; return; } // its half goes, as with a turn back
    scroller.stop(); // not before: with nowhere to turn, a page on its way goes on to its foot
    setMarkOn(null);
    // A finger that rests on the half turn's line, not moved yet: the next page's line is not its. (One that moves it: `lineBack`.)
    if (gesture.current?.kind === 'one' && !gesture.current.moved && gesture.current.line === false) gesture.current = null;
    setHint(false); // how to turn a page: they know now
    // A book (#reader-layers): the pen does not carry a shared layer into a part this person does not write it on.
    // It goes back to their own marks, and stays there until they choose again. Said only if the pen was on it (the tools open).
    if (target !== 'mine' && seatFor(marks, order ? order.rows[to - 1]?.path : marks && pageRef(marks.parts, to)?.path)?.kind !== target) { aim('mine'); if (draw) setOtherPart(OWN_AGAIN); }
    landAt.current = land;
    turning.current = true;
    letSettle();
    setPage(to);
    if (toolBox === 'erased') setErased(erasedOn(to));
  };
  /** To a page as it is posted, where it is in their order now: the nearest copy of it. Taken out: said, and nothing turns. */
  const goPosted = (n: number): boolean => {
    const to = placeOf(order, n, page);
    if (to) turnTo(to); else setInkNote(PAGE_OUT);
    return !!to;
  };
  /** Can the page scroll? A whole page never does, though a scroll bar that takes room (Windows) says so while it slides in. */
  const scrolls = () => zoomed || fitsWidth(drawBox(), wide);
  /** One turn. With half-page turns on and the whole page on screen, a turn
   *  forward first lays the top of the next page over this one, to its line; the next
   *  turn shows that page whole, and a turn back takes the half away. */
  /** A page turned by hand on the page itself, until the next touch or key: the bars go sooner after it (#reader-bars-auto). */
  const byHand = useRef(false), wasQuiet = useRef(false);
  const turn = (by: 1 | -1, land: 'top' | 'bottom' = by > 0 ? 'top' : 'bottom') => {
    window.clearTimeout(barsTimer.current);
    byHand.current = !autoTurn.current;
    if (!pages) return;
    stopFirstOff();
    const a = areaRef.current;
    const whole = !zoomed && !!a && (!scrolls() || a.scrollHeight <= a.clientHeight + 1);
    if (!autoTurn.current) setAuto(false);
    if (still.current) { letSettle(); fitPage(); }
    if (halfOn) { if (by > 0) turnTo(page + 1); else { turning.current = true; setHalf(false); } }
    else if (by > 0 && halves && whole && page < pages) { turning.current = true; setHalf(true); }
    else if (by > 0 && lastOn >= pages && rs.nextPiece && nextGo.current) nextGo.current();
    else turnTo(turnLands(page, pages, by, spread, starts, rs.single), land);
  };
  /** A turn shows itself by moving: never in concert mode, for reduced motion or with Settings → Page turn → Animation off. */
  const moves = () => !concert && readSettings().anim && !matchMedia('(prefers-reduced-motion: reduce)').matches;
  /** The page goes to where `scroller` says, a frame at a time. Anything else that moves it ends that: a wheel, a zoom, a new size. */
  const glideOn = () => {
    cancelAnimationFrame(glideFrame.current);
    let put = -1;
    const tick = (now: number) => {
      const a = areaRef.current;
      if (!a) return;
      if (put >= 0 && Math.abs(a.scrollTop - put) > 2) scroller.stop();
      const y = scroller.at(now);
      if (y === null) return;
      a.scrollTop = y;
      put = a.scrollTop;
      glideFrame.current = requestAnimationFrame(tick);
    };
    glideFrame.current = requestAnimationFrame(tick);
  };
  /** Forward or back by a screen: down (up) the page while more of it is there, then the next (previous) page (#reader-scroll-first). */
  const step = (by: 1 | -1) => {
    window.clearTimeout(barsTimer.current);
    setAuto(false);
    stopFirstOff();
    const a = areaRef.current;
    // By what the bars leave in sight, not the whole area: a line under a bar has not been read (#reader-still). Nor has one
    // under a recording's timeline, where the foot has grown up over the page (#reader-sound-room).
    const foot = panel.current?.querySelector('.dir-part-reader-foot')?.getBoundingClientRect();
    const box = (roomRef.current?.offsetHeight ? roomRef.current : a)?.getBoundingClientRect();
    let top = Math.max(box?.top ?? 0, tubeEnds()), bottom = Math.min(box?.bottom ?? 0, foot?.height ? foot.top : Infinity);
    // Nor one under the marking tools lying across the page: what counts is the larger side of them.
    const kit = draw ? barRef.current?.getBoundingClientRect() : null;
    if (kit && kit.width > kit.height) { if (kit.top - top > bottom - kit.bottom) bottom = Math.min(bottom, kit.top); else top = Math.max(top, kit.bottom); }
    const at = a && { top: a.scrollTop, max: a.scrollHeight - a.clientHeight, seen: bottom - top };
    // How far the page still has to glide from the press before: what they had in sight is what it was going to show.
    const owed = at ? at.max - scroller.left(1, at) - at.top : 0;
    const to = at && scrolls() ? scroller.press(by, at, rs.slow ? SLOW_MS : undefined) : null;
    if (!a || to === null) { turn(by); return; }
    // The red mark: where what they had in sight ended.
    const sheet = canvasRef.current?.getBoundingClientRect();
    setMarkOn(m => ({ at: sheet ? markAt(by, { top, bottom }, { top: sheet.top - owed, bottom: sheet.bottom - owed }) : null,
      // On a zoomed page, at the left of what is in sight.
      left: sheet ? Math.max(0, a.getBoundingClientRect().left - sheet.left) / sheet.width : 0, n: (m?.n ?? 0) + 1 }));
    if (moves()) glideOn();
    else { scroller.stop(); a.scrollTop = to; }
  };

  // ── Automatic turns (#reader-longtail) ──
  // The page's time runs from when it has landed on screen. A page that
  // scrolls moves down evenly and turns at the end; one that fits waits, then
  // turns (with half-page turns on, the half comes at the midpoint). Anything
  // the player does to the page stops it: `down`, and every turn that is not
  // its own (`turnTo`, `turn` and `step` stop it unless `autoTurn` is up).
  const autoNext = useEffectEvent(() => {
    if (lastOn >= pages) { setAuto(false); return; }
    autoTurn.current = true;
    turn(1);
    autoTurn.current = false;
  });
  useEffect(() => {
    if (!auto) return;
    const key = `${page}|${halfOn}|${spread}`;
    const from = autoAt.current.key === key ? autoAt.current.k : 0;
    let raf = 0, done = -1, last = 0;
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const a = areaRef.current;
      if (!a || paintedFor.current !== key) return;
      const room = a.scrollHeight - a.clientHeight;
      const span = (halves && room <= 1 ? pace / 2 : pace) * 1000;
      if (done < 0) { done = from * span; last = now; }
      done += Math.min(now - last, AUTO_FRAME_MS);
      last = now;
      autoAt.current = { key, k: Math.min(1, done / span) };
      if (room > 1) a.scrollTop = room * Math.min(1, done / span);
      if (done >= span) { cancelAnimationFrame(raf); autoNext(); }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [auto, page, halfOn, spread, pace, halves]);
  const startAuto = () => {
    const a = areaRef.current;
    const room = a ? a.scrollHeight - a.clientHeight : 0;
    autoAt.current = { key: `${page}|${halfOn}|${spread}`, k: a && room > 1 ? a.scrollTop / room : 0 };
    setAuto(true);
    closeTool();
  };
  /** The box shuts and Tools has the focus again (the button that had it has just gone). */
  const closeTool = () => { setToolBox(null); toolsBtn.current?.focus({ preventScroll: true }); };
  /** A card points at the button that opened it, in px from the right edge: the tuner's and metronome's box by --rd-tool-aim
   *  (readerTools.css), a panel by --rd-sheet-aim (member.css). Two, since a box can stay up while a panel opens. */
  const aims = useRef<Record<string, Element>>({});
  /** A touch on the score beside the part shut a panel: its click turns nothing. */
  const paneHushed = useRef(false);
  const aimAt = (e: { currentTarget: Element }, name: '--rd-tool-aim' | '--rd-sheet-aim' = '--rd-tool-aim') => {
    const r = e.currentTarget.getBoundingClientRect();
    aims.current[name] = e.currentTarget;
    document.documentElement.style.setProperty(name, `${Math.round(window.innerWidth - r.left - r.width / 2)}px`);
    // A panel under the top bar is no taller than the room below the bar, which is two rows on a phone.
    const head = e.currentTarget.closest('header');
    if (head) document.documentElement.style.setProperty('--rd-sheet-top', `${Math.round(head.getBoundingClientRect().bottom)}px`);
  };
  // The device turned, or the window changed: the bar is laid out anew, some of it a render later, so it is measured after that.
  const aimAgain = useEffectEvent(() => { for (const [name, el] of Object.entries(aims.current)) if (el.getBoundingClientRect().width) aimAt({ currentTarget: el }, name as '--rd-tool-aim'); });
  useEffect(() => {
    const ro = new ResizeObserver(() => requestAnimationFrame(() => requestAnimationFrame(() => aimAgain())));
    if (panel.current) ro.observe(panel.current);
    return () => ro.disconnect();
  }, [panel]);
  // Turned while the bars were away: the button had no place to measure until now.
  useEffect(() => { if (!barsOff) aimAgain(); }, [barsOff]);
  // A tool taken into the hand slides wholly into view (`inRow`), after its button was measured.
  useLayoutEffect(() => { aimAgain(); }, [tool]);
  const openSounds = (c: SoundCard) => {
    if (c && recording) { openTool('takes'); return; }
    // The card stands on the foot: after a take the bars have gone by themselves, and Save opens the list.
    if (c) { setSheet(null); setChanges(null); setTray(false); setToolBox(null); setBarsOff(off => off && false); }
    setSoundsUsed(true);
    setSoundCard(c);
  };
  // The tuner would take the microphone, the metronome's card the place of Stop.
  const openTool = (t: ReaderTool) => { if ((t === 'tuner' || t === 'metro') && recording) { setInkNote(STOP_FIRST); return; } setSoundCard(''); setToolsUsed(true); setToolBox(t); setSheet(null); setTray(false); if (t === 'erased') setErased(erasedOn(page)); };

  // ── Marks ──
  /** A page's strokes that draw, oldest first, each with the doc it lives in. None on a hidden layer of one's own. */
  const strokesOn = (ref: PageRef): { id: string; s: Stroke; spill: Spill }[] => {
    if (hidden.has(ref.path)) return [];
    const pages = store.current.get(ref.path);
    const b = pages?.get(pageDocId(ref.page, 'b'))?.strokes;
    return liveStrokes(pages?.get(pageDocId(ref.page))?.strokes, b).map(([id, s]) => ({ id, s, spill: b && id in b ? 'b' : '' }));
  };
  /** Draw inside one region of an overlay canvas, in that page's PDF points. */
  const inRegion = (c: HTMLCanvasElement, g: Region, fn: (ctx: CanvasRenderingContext2D) => void) => {
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.save();
    ctx.beginPath();
    // The whole page in this canvas's pixels, and where the canvas lies on it (`wiped`).
    const on = inkOn.current.get(c) ?? WHOLE, W = c.width / on.w, H = c.height / on.h;
    ctx.translate(-on.x * W, -on.y * H);
    const x0 = (g.x0 ?? 0) * W, w = ((g.x1 ?? 1) - (g.x0 ?? 0)) * W;
    ctx.rect(x0, g.y0 * H, w, (g.y1 - g.y0) * H);
    ctx.clip();
    ctx.translate(x0, 0);
    ctx.scale(w / g.size.width, H / g.size.height);
    toPagePoints(ctx, g);
    fn(ctx);
    ctx.restore();
  };
  /** An overlay canvas over the page, wiped. Where the whole page would be soft, it lies over the part of the page on
   *  screen alone, at the screen's own sharpness (#reader-ink-sharp); while the page moves, over all of it (`inkMoves`). */
  const wiped = (c: HTMLCanvasElement | null) => {
    const base = canvasRef.current, a = areaRef.current;
    if (!c || !base) return null;
    const { k, soft } = spreadThin(base), dpr = window.devicePixelRatio || 1;
    let on = WHOLE, w = Math.max(1, Math.round(base.width * k)), h = Math.max(1, Math.round(base.height * k));
    if (onSheet.current) h++; // cleared at its own size as the print begins, it would be a hole in the music
    if (soft && a && inkStill.current) {
      const r = base.getBoundingClientRect(), s = a.getBoundingClientRect();
      const x0 = Math.max(0, s.left - r.left), y0 = Math.max(0, s.top - r.top), x1 = Math.min(r.width, s.right - r.left), y1 = Math.min(r.height, s.bottom - r.top);
      if (x1 > x0 && y1 > y0) {
        on = { x: x0 / r.width, y: y0 / r.height, w: (x1 - x0) / r.width, h: (y1 - y0) / r.height };
        w = Math.max(1, Math.round((x1 - x0) * dpr)); h = Math.max(1, Math.round((y1 - y0) * dpr));
      }
    }
    inkOn.current.set(c, on);
    // Shares of the page, so it stays on its part of the page in a pinch.
    Object.assign(c.style, on === WHOLE ? { left: '', top: '', width: '', height: '' } : { left: `${on.x * 100}%`, top: `${on.y * 100}%`, width: `${on.w * 100}%`, height: `${on.h * 100}%` });
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    else c.getContext('2d')?.clearRect(0, 0, c.width, c.height);
    return c;
  };
  /** The page moves under the ink (a scroll, a pinch, a new layout): the marks are drawn over all of it at once, so none is
   *  missing from what comes into sight, and sharp again when it has been still for SETTLE_MS with no hand on it. */
  const inkMoves = () => {
    if (inkStill.current) { inkStill.current = false; if (inkRef.current && (inkOn.current.get(inkRef.current) ?? WHOLE) !== WHOLE) paintInk(); }
    inkRests();
  };
  /** Once no hand is on the page and no line has just been made: the sharp ink, and a line that lies over what should be over it (`inkDue`). */
  const inkRests = () => {
    window.clearTimeout(inkTimer.current);
    const rest = () => {
      if (gesture.current || performance.now() - lastInk.current < CALM_MS) { inkTimer.current = window.setTimeout(rest, SETTLE_MS); return; }
      const moved = !inkStill.current;
      inkStill.current = true;
      if (inkDue.current || (moved && canvasRef.current && spreadThin(canvasRef.current).soft)) inkNow.current.paint();
    };
    inkTimer.current = window.setTimeout(rest, SETTLE_MS);
  };
  /** A page's marks, bottom to top: what was sent (the Orchestra's, then the Section's), then the player's own. A writer sees their draft in place of what they sent. */
  const marksOn = (ref: PageRef, sent: LayerDocs) => {
    const hide = prefs.get(ref.path)?.hide ?? [];
    // The seat is this part's own: in a book the next part may have another, or none.
    const mine = seatFor(marks, ref.path);
    return {
      // A layer being written on is never a hidden one (turning into a part where it was switched off).
      shared: LAYER_KINDS.filter(kind => !hide.includes(kind) || penOn(ref.path) === kind).map(kind => {
        const draft = mine?.kind === kind ? store.current.get(draftPath(ref.path, kind)) : undefined;
        return [kind, [...layerStrokes(sent, kind, ref.page, draft ? mine?.by : undefined), ...(draft ? draftLive(draft, ref.page) : [])]] as const;
      }),
      // The player's own layers, the lowest first.
      list: ownRefs(ref).reverse().flatMap(on => strokesOn(on).map(x => ({ ...x, own: on.own }))),
    };
  };
  /** A picture on the player's own marks, decoded (#reader-pictures): null while it loads, and the page is drawn again once it is here. */
  const picOf: PictureOf = id => (marks ? pictureOf(marks.ownerId, id) : null);
  /** Draw them: what goes on the paper (`wo`: white-out and pictures), or everything else. On screen and in a marked copy, the same code.
   *  `bright`: the layer the pen is on; every other is gray (#reader-own-layers). Given by the screen while marking, and by nothing else.
   *  `paper`: white-out's colour. Given by the screen alone too (`paperNow`); anywhere else it is white. */
  const drawMarks = (ctx: CanvasRenderingContext2D, wo: boolean, { shared, list }: ReturnType<typeof marksOn>, pic: PictureOf = picOf, bright?: string, paper?: string) => {
    for (const [kind, under] of shared) for (const [id, s] of under) {
      if (id === lifted.current || liftedMany.current.has(id) || (s.tool === 'wo') !== wo) continue;
      const xy = decodePts(s.pts);
      if (xy.length < 2) continue;
      const gray = !!bright && bright !== kind;
      drawStroke(ctx, gray ? grayed(s) : s, xy, gray ? GRAY_INK : LAYER_INK[kind], paper);
      drawLayerTag(ctx, kind, ...tagAt(s, xy), 2.2, gray ? GRAY_INK : LAYER_INK[kind]);
    }
    for (const { id, s, own } of list) {
      if (id === lifted.current || liftedMany.current.has(id) || onPaper(s) !== wo) continue;
      const gray = !!bright && bright !== own;
      drawMark(ctx, gray ? grayed(s) : s, decodePts(s.pts), gray ? GRAY_INK : undefined, pic, paper);
    }
  };
  /** The colour of the page on screen, cream with Sepia on (member.css has the one value): white-out is drawn in it. White for the browser's own Print. */
  const paperNow = () => (onSheet.current ? PAPER : getComputedStyle(canvasRef.current!.parentElement!).backgroundColor);
  /** The kept marks of what is on screen, and which of those pages carry marks from an older copy. `again`: what is held is
   *  read again too. */
  const paintInk = (again = true) => {
    const c = wiped(inkRef.current), below = wiped(woRef.current);
    if (!c) return;
    const paper = paperNow();
    woLive.current = inkDue.current = false;
    const stale: PageRef[] = [];
    for (const g of shown.current) {
      const ref = g.ref;
      if (!ref) continue;
      const m = marksOn(ref, painted.current.get(ref.path) ?? NO_DOCS);
      // White-out first, on its own canvas under the ink: everyone's, then every other mark over it.
      const t = penOn(ref.path), at = under({ ...g, ref }), bright = !draw || concert || onSheet.current ? undefined : t === 'mine' ? ownIdOn(ref.path) : t;
      for (const [cv, wo] of [[below, true], [c, false]] as const) if (cv) inRegion(cv, g, ctx => drawMarks(ctx, wo, m, picOf, bright, paper));
      // The marks taken are drawn over themselves, multiplied: each in a darker shade of its own colour, as it is now.
      if (darkKey && held && bright && held.on.ref.path === at.ref.path && held.on.ref.page === ref.page) inRegion(c, g, ctx => {
        ctx.globalCompositeOperation = 'multiply';
        for (const h of strokesOn(at.ref)) if (held.list.some(x => x.id === h.id) && !onPaper(h.s) && !liftedMany.current.has(h.id)) drawMark(ctx, h.s, decodePts(h.s.pts), at.ink);
      });
      if (ownRefs(ref).some(on => SPILLS.some(sp => { const d = store.current.get(on.path)?.get(pageDocId(ref.page, sp)); return !!d && madeOnOlderCopy(d.sha256, ref.sha256) && liveStrokes(d.strokes).length > 0; }))) stale.push(ref);
    }
    setOlder(was => (was.length === stale.length && was.every((r, i) => r.path === stale[i].path && r.page === stale[i].page) ? was : stale));
    if (again) follow();
  };
  /** What is chosen or held, read again from the marks. After a line kept here too, which draws nothing (`drawn`): or its handles
   *  stay behind, and the next drag begins from what the mark was. */
  const follow = () => {
    // The chosen stamp follows the marks as they stand: moved or sized (here or on another device) it follows, erased it is let go.
    // So does where its page is on screen (a half turn, trimmed margins, score view): out of view, it is let go.
    setChosen(was => {
      const h = was && strokesOn(was.on.ref).find(x => x.id === was.id);
      if (!was || !h) return null;
      const [x, y] = decodePts(h.s.pts), on = inView(was.on, x, y), at = shownAt.current;
      return !on ? null : h.s === was.s && h.spill === was.spill && on === was.on && at === was.at ? was : { ...was, s: h.s, spill: h.spill, on, at };
    });
    // Where Paste is offered, and the words being typed: with their place, or gone with it (the words kept).
    setPasteAt(was => { const on = was && inView(was.on, was.x, was.y); return !was || !on || was.at !== shownAt.current ? null : on === was.on ? was : { ...was, on }; });
    const t = typing.current, tOn = t && inView(t.on, t.x, t.y);
    if (t && !tOn) typeEnd(true, false);
    else if (t && tOn && tOn !== t.on) { typing.current = { ...t, on: tOn }; setTyped(typing.current); }
    // The picked marks too: each read again; erased ones let go, and none left lets the selection go.
    setHeld(was => {
      if (!was) return was;
      const all = strokesOn(was.on.ref), list = was.list.flatMap(h => all.filter(x => x.id === h.id));
      const [x, y] = list.length ? decodePts(list[0].s.pts) : [0, 0], on = list.length ? inView(was.on, x, y) : null, at = shownAt.current;
      return !on ? null : on === was.on && at === was.at && list.length === was.list.length && list.every((h, i) => h.s === was.list[i].s && h.spill === was.list[i].spill) ? was : { ...was, on, list, at };
    });
  };
  /** A line just kept is on the page already, and lines come fast (#reader-fast-pen): its own write draws nothing. Any other
   *  write made here (an Undo, an erase, a size) is drawn at once: the listener can be seconds late. Once for all that one touch
   *  wrote (`owing`): an eraser takes many marks in one move. */
  const drawn = useRef(false), owing = useRef(false);
  const onInk = useEffectEvent(paintInk), onOwn = useEffectEvent(() => {
    follow();
    if (drawn.current || owing.current) return;
    owing.current = true;
    queueMicrotask(() => { owing.current = false; onInk(); });
  });
  // Marking begins or ends, or the pen goes to another layer: the others go gray or come back. The marks alone are drawn, never
  // the page (#reader-still). By a Pencil's first line this comes after the line is kept (`keepMark`), never under the pen.
  useEffect(() => { onInk(); }, [draw, concert, target]);
  // Sepia goes on or off: white-out changes with the page, before the screen shows either (#reader-sepia).
  useLayoutEffect(() => { onInk(); }, [rs.sepia]);
  // Marks taken with Select turn darker, and back (#reader-lasso). Nothing is written, and the page itself is not drawn. What is
  // held is not read again: pasted on a hidden layer, it is not on show yet, and would be let go.
  const darkKey = tool === 'sel' && draw && !concert && held?.at === page ? heldKeyOf(held) : '';
  const darkWas = useRef('');
  useEffect(() => { if (darkWas.current !== darkKey) { darkWas.current = darkKey; onInk(false); } }, [darkKey]);
  useLayoutEffect(() => { inkNow.current = { paint: paintInk, moves: inkMoves }; });
  // The browser's own Print prints the whole page, so the ink goes over all of it first. Only if it is not there already:
  // Chrome prints a hole in the music where a canvas is cleared at its own size as the print begins.
  useEffect(() => {
    const back = () => inkNow.current.moves(), all = () => { back(); window.clearTimeout(inkTimer.current); };
    // A device can let go of what a canvas held while the Hub was put away. The next line no longer brings it back (`same`).
    const seen = () => { if (!document.hidden) { inkDue.current = true; back(); } };
    window.addEventListener('beforeprint', all);
    window.addEventListener('afterprint', back);
    document.addEventListener('visibilitychange', seen);
    return () => { window.clearTimeout(inkTimer.current); document.removeEventListener('visibilitychange', seen); window.removeEventListener('beforeprint', all); window.removeEventListener('afterprint', back); };
  }, []);
  // And while marking it goes there in full colour, whatever the pen is on, and white-out in white, with Sepia on too (after the step above; `wiped` keeps the hole away).
  const onPrint = useEffectEvent((on: boolean) => { onSheet.current = on; if ((draw && !concert) || rs.sepia) paintInk(); });
  useEffect(() => {
    const go = (e: Event) => { onPrint(e.type === 'beforeprint'); };
    window.addEventListener('beforeprint', go);
    window.addEventListener('afterprint', go);
    return () => { window.removeEventListener('beforeprint', go); window.removeEventListener('afterprint', go); };
  }, []);
  // A picture that has just arrived (from this device or Storage) is drawn.
  useEffect(() => { const stop = onPictures(() => onInk()); return () => { stop(); clearPictures(); }; }, []);
  // An iPad with Scribble on holds back a Pencil's touches to see whether they are handwriting, and quick strokes can reach a page
  // late or not at all. A page that takes the Pencil's touch for itself is let be (#reader-fast-pen). The pointer events, which
  // draw, come all the same. Not on a button: its click would go too (the side buttons' is not the Pencil's, `press`, nor a spot's: the reader clicks it itself).
  useEffect(() => {
    const el = panel.current?.querySelector<HTMLElement>('.dir-part-reader-stage');
    if (!marks || !el) return;
    const mine = (e: TouchEvent) => {
      if (e.cancelable && [...e.changedTouches].some(x => (x as Touch & { touchType?: string }).touchType === 'stylus') && !(e.target as Element).closest('button:not([data-side]):not(.spot-on), a')) e.preventDefault();
    };
    el.addEventListener('touchstart', mine, { passive: false });
    el.addEventListener('touchmove', mine, { passive: false });
    return () => { el.removeEventListener('touchstart', mine); el.removeEventListener('touchmove', mine); };
  }, [marks, panel]);
  // Pictures kept on this device that Storage does not have yet go now, and whenever the signal is back (read-only too:
  // their links still come off).
  useEffect(() => {
    if (!marks) return;
    const go = () => { void sendWaiting(); };
    go();
    // And every half minute: one failed try with the signal still there brings no other word (#reader-saved).
    const again = setInterval(go, 30_000);
    window.addEventListener('online', go);
    return () => { clearInterval(again); window.removeEventListener('online', go); };
  }, [marks]);
  /** Word of the player's own marks: drawn (unless it says nothing new, `same`: it is on the page already), and the list of erased ones (if it is open) read again. */
  const onMarks = useEffectEvent((same = false) => { if (!same) paintInk(); if (toolBox === 'erased') setErased(erasedOn(page)); });
  const onOwns = useEffectEvent(() => {
    const id = onPart && ownAt.get(onPart), lost = id ? ownOn(onPart).find(l => l.id === id && l.gone) : undefined;
    // Gone from under the pen: it goes to a layer that shows. Said only while they are writing on their own (deleting it here
    // moves the pen first, and a shared layer's draft keeps its Undo).
    if (onPart && lost) {
      setOwnAt(m => new Map(m).set(onPart, ownIdOn(onPart)));
      setHeld(null); // Undo stays, for what is on other parts: it skips a deleted layer (`stepBack`)
      if (draw && target === 'mine') setInkNote(`“${lost.name}” was deleted on another device. You are writing on “${ownOn(onPart).find(l => l.id === ownIdOn(onPart))!.name}” now.`);
    }
  });
  // The seat on the part in view went while they were writing on its layer: the bar says their own marks, so the pen is on them on
  // every part, and does not go back by itself if the seat does.
  const onSeat = useEffectEvent(() => { aim('mine'); setOtherPart(OWN_AGAIN); });
  const seatLost = draw && !!onPart && target !== 'mine' && pen === 'mine';
  // eslint-disable-next-line react-hooks/set-state-in-effect -- once, as the seat goes: word of it comes from the Hub
  useEffect(() => { if (seatLost) onSeat(); }, [seatLost]);
  // One of the player's own layers made, shown, hidden, moved or taken up, here or on another device.
  // eslint-disable-next-line react-hooks/set-state-in-effect -- the open list of erased marks is that layer's
  useEffect(() => { onMarks(); }, [owns, ownAt]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- once, when another device deletes the layer the pen is on
  useEffect(() => { onOwns(); }, [owns, ownAt, onPart]);
  /** A send arrived. In concert mode the page on screen stays as it is: the next turn shows it. */
  const onLayers = useEffectEvent((path: string) => {
    if (!concert) painted.current = newest.current;
    // A part's first answer has nothing on screen to disturb: it is shown even then.
    else if (!painted.current.has(path)) painted.current = new Map(painted.current).set(path, newest.current.get(path) ?? NO_DOCS);
    else return;
    paintInk();
  });
  // Save and Print hand over the part with the marks on it (#reader-marked-pdf): the player's own and the shared
  // layers they have switched on, on every page of what is open. A part set to "no marks", or with none, goes as posted.
  // Its pages are as the player has them (#reader-rearrange): cropped and straightened by hand, in their own order, unless
  // the part is set to go as posted.
  const markedCopy = async (): Promise<File> => {
    const plain = asFile(bytes, fileName);
    if (!marks || !postedMarks) return plain;
    // Still opening, or it will not open here: which page is which is not known yet. Never without the marks and without a word.
    if (!posted) { setInkNote(MARKS_LEFT_OUT); return plain; }
    const at = changed.current;
    if (copy.current?.at === at) {
      const { file, short } = copy.current;
      if (short) setInkNote(n => (n.endsWith(TAP_AGAIN) ? n : short)); // its note may have gone since (Mark, then Done)
      return file;
    }
    const overlays: PageOverlay[] = [];
    let missing = false;
    const line = { up: true };
    for (let n = 1; n <= posted.numPages; n++) {
      const ref = pageRef(postedMarks.parts, n);
      if (!ref || prefs.get(ref.path)?.bare) continue;
      const m = marksOn(ref, newest.current.get(ref.path) ?? NO_DOCS);
      const all = [...m.shared.flatMap(([, under]) => under.map(([, s]) => s)), ...m.list.map(x => x.s)];
      // A page's pictures are decoded for it alone, and let go once it is drawn: a long book never holds them all.
      const ids = [...new Set(m.list.flatMap(x => (x.s.tool === 'im' && x.s.i ? [x.s.i] : [])))];
      if (all.length) overlays.push({ index: n - 1, wo: all.some(onPaper), ink: all.some(x => !onPaper(x)), paint: async (ctx, wo) => {
        const got = wo && ids.length ? await loadPictures(marks.ownerId, ids, line) : new Map<string, ImageBitmap>();
        if (wo && got.size < ids.length) missing = true;
        try { drawMarks(ctx, wo, m, id => got.get(id)); } finally { for (const b of got.values()) b.close(); }
      } });
    }
    const own = (path?: string) => { const p = path && prefs.get(path); return p && !p.asis ? p : undefined; };
    const laid = __ORG_STANDALONE__ ? null : layOrder(postedMarks.parts, posted.numPages, path => own(path)?.ord);
    const seen = __ORG_STANDALONE__ ? [] : (laid?.rows ?? Array.from({ length: posted.numPages }, (_, i) => ({ raw: i + 1, q: 0 as const }))).map(({ raw, q }) => {
      const ref = raw ? pageRef(postedMarks.parts, raw) : null, set = own(ref?.path);
      return { raw, q, crop: ref && set ? cropFor(set, ref.page) : null };
    });
    const mine = !__ORG_STANDALONE__ && (!!laid || seen.some(s => s.crop));
    const off = !__ORG_STANDALONE__ && postedMarks.parts.some(p => isOff(p.path, own(p.path)?.ord));
    if (!overlays.length && !mine) { if (off) setInkNote(ORDER_LEFT_OUT); return plain; }
    const named = (b: Uint8Array, as: string) => asFile(b, `${fileName.replace(/\.pdf$/i, '')} (${as}).pdf`);
    try {
      let file = plain;
      if (overlays.length) {
        const { markedPdf } = await import('./markedPdf');
        file = named(await markedPdf(bytes, overlays), 'marked');
      }
      let whole = true;
      if (mine) try {
        const { arrangedPdf } = await import('./arrangedPdf');
        file = named(await arrangedPdf(overlays.length ? new Uint8Array(await file.arrayBuffer()) : bytes, seen), overlays.length ? 'marked' : 'my pages');
      } catch { whole = false; }
      // Kept only if nothing changed while it was made: a mark written meanwhile must not be missing from the next hand-over.
      // One that lacks something (`short`: a picture that could not be had, no signal) is kept only until it is handed over.
      const short = [missing && PICTURE_LEFT_OUT, !whole ? PAGES_LEFT_OUT : off && ORDER_LEFT_OUT].filter(Boolean).join(' ');
      copy.current = at === changed.current ? { at, file, short } : null;
      if (short) setInkNote(short);
      return file;
    } catch { copy.current = { at, file: plain, short: MARKS_LEFT_OUT }; setInkNote(MARKS_LEFT_OUT); return plain; }
  };
  /** Making the copy can outlast the tap a phone's share sheet needs: the copy is kept, and the next tap hands it over at once. */
  const hand = async (go: (f: File) => Promise<boolean | 'again'>) => {
    setInkNote(n => (COPY_LACKS.includes(n) ? '' : n)); // said of the last copy, not of this one
    // Pressed before the music, or the marks on every part, were here. Said once the copy has gone: a phone's sheet lies over the note,
    // and the save that "Save all" makes by itself clears it meanwhile.
    const early = !postedMarks ? '' : !posted ? MARKS_LEFT_OUT : postedMarks.parts.every(({ path }) => ordKnown.has(path) && cropsKnown.has(path) && store.current.has(path) && (layers.has(path) || refused.current.has(path))) ? '' : MARKS_LATE;
    // What the copy lacks is said first.
    if ((await go(await markedCopy())) === 'again') { setInkNote(n => (n.endsWith(TAP_AGAIN) ? n : COPY_LACKS.includes(n) ? `${n} ${TAP_AGAIN}` : TAP_AGAIN)); return; }
    if (copy.current?.short) copy.current = null; // the next one tries again for what this one lacks
    setInkNote(n => (n.endsWith(TAP_AGAIN) || [SAVING_ALL, MARKS_LATE].includes(n) ? '' : n));
    if (early) setInkNote(early);
  };
  useEffect(() => {
    const marks = postedMarks; // another order of the pages starts no listener again
    if (!marks) return;
    let dead = false;
    const offs: (() => void)[] = [];
    void Promise.all([...new Set(marks.parts.map(p => p.path))].map(async path => {
      const key = await markKey(path);
      // A draft is listened to on each part this person has a seat on, and on no other.
      const layer = seatFor(marks, path);
      const draft = layer ? draftPath(path, layer.kind) : '';
      const draftKey = draft ? await markKey(draft) : '';
      if (dead) return;
      keys.current.set(path, key);
      offs.push(watchMarks(marks.ownerId, key, (pages, own, same) => { changed.current++; store.current.set(path, pages); if (own) onOwn(); else onMarks(same); }, () => setInkNote(NOT_LOADED)));
      // The shared layers: a reader who cannot have them still has the part and their own marks.
      // The rules give them to those the Hub has handed the part. Refused on a copy this device
      // kept: ask the Hub once to check and note it (marks.handed), then listen again.
      const listen = (again: boolean): (() => void) => watchLayers(key, docs => { changed.current++; newest.current = new Map(newest.current).set(path, docs); setLayers(newest.current); onLayers(path); }, () => {
        if (again || !marks.handed) refused.current.add(path);
        if (again || dead || !marks.handed) return;
        void marks.handed(path).then(ok => { if (ok && !dead) offs.push(listen(true)); else refused.current.add(path); }, () => { refused.current.add(path); });
      });
      offs.push(listen(false));
      const withIt = (had: ReadonlySet<string>) => had.has(path) ? had : new Set(had).add(path);
      offs.push(whenKnown(marks.ownerId, key, 'bm', () => setBmKnown(withIt)), whenKnown(marks.ownerId, key, 'crop', () => setCropsKnown(withIt)), whenKnown(marks.ownerId, key, 'btn', () => setSpotsKnown(withIt)), whenKnown(marks.ownerId, key, 'hs', () => setLinesKnown(withIt)), whenKnown(marks.ownerId, key, 'ord', () => setOrdKnown(withIt)), whenKnown(marks.ownerId, key, 'fol', () => setTurnsKnown(withIt)));
      offs.push(watchPrefs(marks.ownerId, key, (d, known) => {
        changed.current++;
        setPrefs(m => new Map(m).set(path, readPrefs(d)));
        // The standalone reader has no layers yet: its export reads one marks space a piece.
        if (!__ORG_STANDALONE__ && known) void takeOwn(path, (d as { prefs?: { own?: unknown } } | undefined)?.prefs?.own);
      }));
      if (!draft) return;
      keys.current.set(draft, draftKey);
      offs.push(watchMarks(marks.ownerId, draftKey, (pages, own, same) => { changed.current++; store.current.set(draft, pages); if (own) { onOwn(); return; } setDrafts(m => new Map(m).set(draft, pages)); if (!same) onInk(); }, () => setInkNote(NOT_LOADED)));
    })).then(() => { if (!dead) setReady(true); }, () => { if (!dead) setInkNote(NOT_LOADED); });
    return () => { dead = true; for (const off of offs) off(); };
  }, [postedMarks]);
  // The player's other own layers in use, hidden ones too (Delete says how many marks go), each listened to as the first is, from
  // when it is first seen until the music closes: a list that changes never stops a listener, for with no signal a new one has
  // nothing to show.
  const ownOffs = useRef(new Map<string, () => void>());
  const ownSpaces = [...owns].flatMap(([path, all]) => liveOwn(all).filter(l => l.id !== FIRST).map(l => ownPath(path, l.id))).sort().join('\n');
  useEffect(() => {
    const marks = postedMarks;
    if (!marks || !ownSpaces) return;
    for (const space of ownSpaces.split('\n')) if (!ownOffs.current.has(space)) ownOffs.current.set(space,
      watchMarks(marks.ownerId, keys.current.get(space)!, (pages, own, same) => { changed.current++; store.current.set(space, pages); if (own) onOwn(); else onMarks(same); }, () => setInkNote(NOT_LOADED), store.current.get(space)));
  }, [postedMarks, ownSpaces]);
  useEffect(() => { const offs = ownOffs.current; return () => { for (const off of offs.values()) off(); offs.clear(); }; }, [postedMarks]);
  // "Save all my parts" (#save-all): saved by itself once the Hub has answered for the marks on every part (`marksAsked`: this
  // device's own copy comes first, without what another device or a section leader has added since), they are here, and nothing more
  // has come for a moment. With no answer, or a late one, the note says marks may be missing, with Save on it. A part never given a
  // setting has no list of own layers to wait for (`bmKnown`). By the posted part, so another order of the pages never saves it again.
  const draftOn = (path: string) => { const s = postedMarks && seatFor(postedMarks, path); return s ? draftPath(path, s.kind) : ''; };
  const marksIn = useEffectEvent(() => (!postedMarks || (postedMarks.parts.every(({ path }) => store.current.has(path) && (!draftOn(path) || store.current.has(draftOn(path)))
    && prefs.has(path) && (layers.has(path) || refused.current.has(path)) && (owns.has(path) || bmKnown.has(path)))
    && ownSpaces.split('\n').every(at => !at || store.current.has(at))) ? changed.current : -1));
  const askHub = useEffectEvent(() => Promise.all([...new Set(postedMarks?.parts.map(p => p.path))].map(async p => marksAsked(postedMarks!.ownerId, await markKey(p), draftOn(p) && await markKey(draftOn(p))))));
  const saveNow = useEffectEvent(() => { void hand(savePart); });
  useEffect(() => {
    if (!saveAll || !saves || !posted) return;
    let left = 40, seen = -1, still = 0, heard = false;
    void askHub().then(all => { if (all.every(Boolean)) heard = true; else left = 1; }, () => { left = 1; }); // no signal: no use waiting
    const wait = setInterval(() => {
      const at = heard ? marksIn() : -1;
      still = at >= 0 && at === seen ? still + 1 : 0;
      seen = at;
      if (still < 3 && --left) return;
      clearInterval(wait);
      if (still < 3) setInkNote(MARKS_LATE); else saveNow();
    }, 200);
    return () => clearInterval(wait);
  }, [saveAll, saves, posted]);
  // A layer switched off or on draws at once.
  useEffect(() => { onInk(); }, [prefs]);

  // ── Shared layers: what is unsent, Send, Changes, the switches ──
  const paths = marks ? [...new Set(marks.parts.map(p => p.path))] : [];
  /** The pages of one part where the writer's draft is not what they last sent. Nothing until both have loaded. */
  const unsentOn = (path: string): number[] => {
    const s = seatFor(marks, path), d = s && drafts.get(draftPath(path, s.kind)), l = layers.get(path);
    return s && d && l ? changedPages(d, l, s.kind, s.by) : [];
  };
  // A draft belongs to its part, and so does a Send. `unsent`: the pages of the part on the page that are not sent.
  // `waiting`: the other parts of a book whose drafts are not sent; never sent with this one, and never dropped.
  const unsent = onPart ? unsentOn(onPart).length : 0;
  const waiting = (postedMarks?.parts ?? []).filter((span, i, all) => span.path !== onPart && all.findIndex(x => x.path === span.path) === i && unsentOn(span.path).length > 0);
  /** More than one part is open (a concert book, a setlist, a score book): what is said names the part. */
  const book = paths.length > 1;
  const partName = (onPart && marks?.parts.find(p => p.path === onPart)?.part) || '';
  /** The part on the page, as a sentence says it: named in a book, where "this part" could be any of them (#book-marks). */
  const partSaid = book && partName ? partName : 'this part';
  /** Some part of what is open is this person's to write a shared layer on: the reader says where the pen is on every part of it. */
  const anySeat = paths.some(path => !!seatFor(marks, path));
  const sendWord = seat ? (book ? 'Send this part' : `Send to ${SENT_TO[seat.kind]}`) : '';
  /** To the first unsent page of the next part of the book that waits (round to the first, after the last). */
  const goWaiting = () => {
    const at = rawOf(order, page), span = waiting.find(s => s.start > at) ?? waiting[0];
    if (span) goPosted(span.start + Math.min(...unsentOn(span.path)) - 1);
  };
  const news = paths.reduce((n, path) => { const l = layers.get(path), p = prefs.get(path); return n + (l && p ? unseenSends(l, p, seatFor(marks, path)?.by).length : 0); }, 0);
  const anySends = paths.some(path => layerSends(layers.get(path) ?? NO_DOCS).length > 0);
  /** Shown at once, before the store answers (and put right by it, if it refuses): the next save of a list is made from this one. */
  const savePrefs = (path: string, p: Partial<PartPrefs>, failed?: () => void) => {
    const key = keys.current.get(path);
    if (WRITES && marks && key) writePrefs(marks.ownerId, key, path, p, failed);
    else if (WRITES) return;
    // Crops as the store will say them back, or the pages are drawn a second time when it does (`crops`).
    const { crop, pc, turn } = readPrefs({ prefs: p });
    setPrefs(m => new Map(m).set(path, { ...(m.get(path) ?? NO_PREFS), ...p, ...(p.pc ? { crop, pc, turn } : {}) }));
  };
  /** Pick what the pen writes on: 'o' or 's', 'mine' (the player's own, on the layer they were last on), or one own layer by its id.
   *  A shared layer being written on is never a hidden one: switched back on for this part (`marksOn` shows it on any other the pen is carried into). */
  const writeOn = (to: string) => {
    setInkNote(''); setOtherPart(''); // what was said of the layer they leave
    const t = to === 'o' || to === 's' ? to : 'mine';
    if (onPart && t === 'mine' && to !== 'mine') {
      if (ownIdOn(onPart) !== to) freshUndo();
      setOwnAt(m => new Map(m).set(onPart, to));
    }
    aim(t);
    const h = onPart ? prefs.get(onPart)?.hide ?? [] : [];
    if (onPart && t !== 'mine' && h.includes(t)) savePrefs(onPart, { hide: h.filter(k => k !== t) });
  };
  const toggleLayer = (path: string, kind: LayerKind) => {
    const h = prefs.get(path)?.hide ?? [];
    savePrefs(path, { hide: h.includes(kind) ? h.filter(k => k !== kind) : [...h, kind] });
    if (target === kind) aim('mine');
  };
  /** Send: every page of THE PART ON THE PAGE that differs replaces what this writer sent before on it, with one line
   *  in their log. One part a Send, a book too: its other parts' drafts stay drafts until each is sent from its own pages. */
  const sendLayer = async (note?: string, asked?: string) => {
    const s = seat, path = onPart;
    if (!marks || !s || !path || sending) return;
    const pages = unsentOn(path), draft = drafts.get(draftPath(path, s.kind)), key = keys.current.get(path);
    if (!pages.length || !draft || !key) return;
    const whose = book && partName ? `“${partName}”` : 'this part';
    const others = waiting.length ? ` Your marks on ${waiting.length === 1 ? 'one other part' : `${waiting.length} other parts`} of this book are not sent with it.` : '';
    const bare = pages.filter(n => !draftLive(draft, n).length);
    const off = bare.length ? ` This takes your ${LAYER_NAME[s.kind]} marks off ${bare.length === 1 ? 'a page' : `${bare.length} pages`} of it for everyone.` : '';
    const say = `Your ${LAYER_NAME[s.kind]} marks go to everyone with ${whose}.${off}${others}`;
    if (note === undefined || asked !== say) { flushSync(() => setQuestion({ to: 'send', here: path, say })); return; }
    setSending(true);
    setInkNote('');
    setSaid('');
    try {
      // The Hub checks the seat on this part first (a Section writer), before anything is written; no answer is no send.
      if (s.grant && !(await s.grant(path))) { setInkNote(SEND_REFUSED); return; }
      const at = stamp();
      const sha = marks.parts.find(p => p.path === path)?.sha256 ?? '';
      const out = pages.map(n => publishedPage(s.kind, s.by, n, sha, draftLive(draft, n), at, path));
      const left = out.reduce((n, o) => n + o.left, 0);
      const log = logDoc(s.kind, s.by, s.name, newest.current.get(path)?.get(layerDocId(s.kind, 0, s.by)), { at, pages, note });
      // Not waited for: with no signal it goes when there is one, and the page shows it as sent meanwhile.
      sendLayers(key, out.map((o, i) => [layerDocId(s.kind, pages[i], s.by), o.doc] as const), [layerDocId(s.kind, 0, s.by), log]).catch(() => setInkNote(NOT_SENT));
      // The Send button goes once nothing is unsent, and focus with it: say so, and put focus back on the reader.
      setSaid(`Sent to ${SENT_TO[s.kind]}.${others}`);
      panel.current?.focus({ preventScroll: true });
      if (left) setInkNote(`${left} ${left === 1 ? 'mark' : 'marks'} did not fit and ${left === 1 ? 'was' : 'were'} not sent. Erase some on that page, then send again.`);
    } catch { setInkNote(NOT_SENT); } finally { setSending(false); }
  };
  /** Open the Changes list (or shut it). Opening it is looking: the count goes. */
  const changesOpen = !!changes;
  useEffect(() => { if (changesOpen) changesBox.current?.querySelector('button')?.focus({ preventScroll: true }); }, [changesOpen]);
  const closeChanges = () => { setChanges(null); changesBtn.current?.focus({ preventScroll: true }); };
  const toggleChanges = () => {
    if (changes) { closeChanges(); return; }
    setSheet(null);
    setChanges(new Map(paths.map(path => [path, prefs.get(path)?.seen ?? 0])));
    for (const path of paths) {
      // Not capped by this device's clock (only by the log's own time): a send stamped a few minutes ahead must not come back as new.
      const top = layerSends(layers.get(path) ?? NO_DOCS, Number.MAX_SAFE_INTEGER)[0]?.at ?? 0;
      if (top > (prefs.get(path)?.seen ?? 0)) savePrefs(path, { seen: top });
    }
  };
  /** Every send on what is open, each with the reader page its pages start from: the part on the page first, then the
   *  rest of a book, newest first in each. A send is one's own by that part's seat. `on`: its pages and where they are now; `out`: those taken out (#reader-rearrange). */
  const sendLines = !changes ? [] : (postedMarks?.parts ?? []).flatMap(span => layerSends(layers.get(span.path) ?? NO_DOCS)
    .map(s => {
      const at = s.pages.filter(n => n <= countOf(span)).map(n => [n, placeOf(order, span.start + n - 1, page)] as const);
      return { ...s, span, on: at.filter(([, to]) => to), out: at.flatMap(([n, to]) => (to ? [] : [n])), fresh: s.at > (changes.get(span.path) ?? 0) && s.by !== seatFor(marks, span.path)?.by };
    }))
    .sort((a, b) => Number(b.span.path === onPart) - Number(a.span.path === onPart) || b.at - a.at);

  /** `onPage`: it has drawn itself (`drawn`). */
  const send = (ref: { path: string; page: number }, spill: Spill, patch: StrokePatch, sha256?: string, onPage = false) => {
    const key = keys.current.get(ref.path), home = homeOf(ref.path), hid = hidden.get(ref.path);
    const dead = goneOn(ref.path);
    if (dead) setInkNote(`“${dead.name}” was deleted on another device. What you just wrote is on it: Edit can put it back.`);
    // Nothing is ever written unseen: a hidden layer shows again.
    if (home && !listed.current.has(home.path)) early.current.add(home.path);
    if (home && hid) { saveOwn(home.path, hideOwn(hid.id, false)); setInkNote(`“${hid.name}” is showing again.`); }
    // A hidden layer is drawn when its list says it shows (`owns`). Sooner, it reads as hidden still, and what was just pasted is let go.
    drawn.current = onPage || !!hid;
    if (WRITES && marks && key) writeMarks(marks.ownerId, key, ref.page, spill, patch, sha256, ref.path, home?.part).catch(() => setInkNote(NOT_SAVING));
    drawn.current = false;
  };
  const remember = (back: UndoStep) => {
    undo.current.push(back);
    if (undo.current.length > UNDO_STEPS) undo.current.shift();
    redo.current = [];
    setCanUndo(true);
    setCanRedo(false);
    for (const w of back) sayElsewhere(w.path); // every change to a mark comes by here, but Undo and Redo
  };
  const shownStep = (steps: readonly UndoStep[]) => lastShown(steps, order, postedMarks?.parts ?? []);
  const saySteps = () => { setCanUndo(shownStep(undo.current) >= 0); setCanRedo(shownStep(redo.current) >= 0); };
  const stepsNow = useEffectEvent(saySteps);
  useEffect(() => { stepsNow(); }, [order]); // a page that went, or came back, with its steps
  /** Undo takes the last step back (a stroke, an erase, a cleared page); Redo does it again. */
  const stepBack = (from: UndoStep[], to: UndoStep[]) => {
    // Nothing on a layer deleted since: it would change unseen, and Put back would bring it back changed.
    // And nothing on a page that is taken out (#reader-rearrange): that step stays where it is, for when the page is back.
    const next = () => { const i = shownStep(from); return i < 0 ? undefined : from.splice(i, 1)[0].filter(w => !goneOn(w.path)); };
    let back = next();
    while (back && !back.length) back = next();
    if (back) {
      for (const w of back) send(w, w.spill, w.patch);
      to.push(turnedRound(back));
    }
    saySteps();
  };
  // A step back or forward may move, size or erase the chosen stamp: it is let go.
  const undoLast = () => { choose(null); stepBack(undo.current, redo.current); };
  const redoLast = () => { choose(null); stepBack(redo.current, undo.current); };
  /** The last two Undo steps become one: the older step's way back (the values before both), the newer one's way forward. */
  const mergeLastTwo = (): UndoStep | undefined => {
    const cur = undo.current.pop(), prev = undo.current.pop();
    if (!cur || !prev) { if (prev) undo.current.push(prev); if (cur) undo.current.push(cur); return undefined; }
    const same = (a: UndoStep[number], b: UndoStep[number]) => a.path === b.path && a.page === b.page && a.spill === b.spill;
    // Field by field for each mark, `first` winning: the way back keeps the older step's values (the oldest), the way
    // forward the newer step's (the newest).
    const fields = (first: StrokePatch | undefined, then: StrokePatch | undefined): StrokePatch => Object.fromEntries(
      [...new Set([...Object.keys(first ?? {}), ...Object.keys(then ?? {})])].map(id => [id, { ...(then?.[id] ?? {}), ...(first?.[id] ?? {}) }]),
    ) as StrokePatch;
    const merged: UndoStep = [
      ...prev.map(w => { const c = cur.find(x => same(x, w)); return c ? { ...w, patch: fields(w.patch, c.patch), redo: fields(c.redo, w.redo) } : w; }),
      ...cur.filter(x => !prev.some(w => same(x, w))),
    ];
    undo.current.push(merged);
    return merged;
  };
  /** Erasing is a tombstone on each stroke; this is the Undo that lifts them. */
  const unerase = (ref: PageRef, list: { id: string; spill: Spill }[]): UndoStep => SPILLS
    .map(spill => ({ path: ref.path, page: ref.page, spill, patch: Object.fromEntries(list.filter(e => e.spill === spill).map(e => [e.id, { x: null }])) }))
    .filter(w => Object.keys(w.patch).length);
  /** An erased mark comes back: its tombstone lifted, as Undo lifts one, and Undo puts it away again. */
  const bringBack = (m: ErasedMark) => {
    // To the page it was listed from, and only while it is still an erased mark there (another device may have brought it back).
    const span = homeOf(m.path);
    const ref: PageRef | null = span ? { path: m.path, sha256: span.sha256, page: m.page } : null;
    if (!ref || (store.current.get(m.path)?.get(pageDocId(m.page, m.spill))?.strokes?.[m.id] as Stroke | undefined)?.x === undefined) return;
    // The player's own marks, so their own Undo: not the stack of a layer the pen was last on.
    if (target !== 'mine') aim('mine');
    send(ref, m.spill, { [m.id]: { x: null } });
    remember([{ path: ref.path, page: ref.page, spill: m.spill, patch: { [m.id]: { x: stamp() } } }]);
  };
  /** Marks from an older copy of the part: keep them on this one, or clear the page. */
  const keepPage = (ref: PageRef) => {
    for (const on of ownRefs(ref)) for (const sp of SPILLS) if (store.current.get(on.path)?.has(pageDocId(ref.page, sp))) send(on, sp, {}, ref.sha256);
  };
  /** Every mark the pen would write on (one's own, or a shared layer's draft), on this page or on every page of the part on
   *  it, gone with ONE Undo (#reader-trash, Newzik's Trash). Asked first, with the count. */
  const clearMarks = (every: boolean, asked?: string) => {
    if (!marks) return;
    const mine = pageRef(marks.parts, page);
    if (!mine) return;
    // A part twice in one book is its pages once.
    const refs = every ? Array.from({ length: pages }, (_, i) => pageRef(marks.parts, i + 1))
      .filter((r, i, all): r is PageRef => !!r && r.path === mine.path && all.findIndex(q => q?.path === r.path && q.page === r.page) === i) : [mine];
    const lists = refs.map(r => { const ref = penRef(r); return [ref, strokesOn(ref)] as const; }).filter(([, list]) => list.length);
    const n = lists.reduce((a, [, list]) => a + list.length, 0);
    // On a layer's draft the Undo list starts afresh when the pen leaves the layer (aim), so the promise says so.
    const at = penRef(mine).path, onDraft = penOn(mine.path) !== 'mine', own = liveOwn(ownOn(mine.path)), layer = own.length > 1 ? own.find(l => ownPath(mine.path, l.id) === at) : undefined;
    if (layer?.hidden) { setInkNote(`“${layer.name}” is hidden. Show it first.`); return; }
    if (!n) return;
    const say = `Clear ${n === 1 ? '1 mark' : `${n} marks`}${layer ? ` of “${layer.name}”` : ''} on ${every ? `every page ${order ? 'shown ' : ''}of ${partSaid}` : 'this page'}? Undo brings them back${onDraft || layer ? ' while you are still writing on this layer' : ''}.`;
    // `at`: the layer it was asked of. Another layer, or another count, is another question.
    if (asked !== `${at}\n${say}`) { setQuestion({ to: 'clear', here: `${onPart}|${page}`, every, say, of: `${at}\n${say}` }); return; }
    const now = stamp();
    for (const [ref, list] of lists) for (const sp of SPILLS) {
      const patch = Object.fromEntries(list.filter(e => e.spill === sp).map(e => [e.id, { x: now }]));
      // No copy stamp: marks made on an older copy stay marked so, and come back so on Undo.
      if (Object.keys(patch).length) send(ref, sp, patch);
    }
    choose(null);
    setHeld(null);
    remember(lists.flatMap(([ref, list]) => unerase(ref, list)));
  };
  const clearPage = (ref: PageRef, sure = false) => {
    const lists = ownRefs(ref).map(on => [on, strokesOn(on)] as const).filter(([, list]) => list.length);
    if (!lists.length) return;
    if (!sure) { setQuestion({ to: 'mine', here: `${onPart}|${page}`, ref }); return; }
    const now = stamp();
    for (const [on, list] of lists) for (const sp of SPILLS) {
      const patch = Object.fromEntries(list.filter(e => e.spill === sp).map(e => [e.id, { x: now }]));
      if (Object.keys(patch).length) send(on, sp, patch, ref.sha256);
    }
    remember(lists.flatMap(([on, list]) => unerase(on, list)));
  };
  /** Marking ends: Select is put down, so a Pencil writes again rather than lassoing. */
  // Always the pen or the highlighter, on one's own copy: with the tools shut the Pencil writes, and must not erase, stamp or
  // reach a shared layer then, nor lose its first line's Undo as the tools open (#reader-pencil).
  const stopDraw = () => { letSettle(); aim('mine'); setDraw(false); setTool(wrote.current); setHeld(null); };
  /** `byPen`: the Pencil has just written its first line, so what opens is the pen it wrote with. */
  const toggleDraw = (byPen = false) => {
    // Done marking: back to one's own marks. The Pencil writes with the tools shut, and must not write on a shared layer unseen
    // (`penOn` holds it to one's own marks while they are shut). Opening them starts on one's own marks too, every time:
    // on the layer of their own the Pencil was writing on.
    aim('mine');
    // On every part of a book, so that no layer shown or hidden later moves the pen; a part whose list has yet to come waits for it.
    if (!draw) setOwnAt(new Map(paths.filter(p => listed.current.has(p)).map(p => [p, ownIdOn(p)])));
    if (draw) letSettle(); else tipDone();
    window.clearTimeout(barsTimer.current);
    setBarsOff(false);
    // The bars that say it to the eye change; this says it to VoiceOver.
    const t = draw || byPen ? wrote.current : inHandLast.current;
    setSaid(draw ? 'Done marking.' : t === wrote.current ? 'Marking.' : `Marking: ${TOOLS.find(([id]) => id === t)?.[1] ?? 'Select'}.`);
    setDraw(!draw);
    setTool(t);
    setHeld(null);
    setInkNote(n => (!draw && n !== STOP_FIRST && liesOver(n) ? n : '')); // a Pencil's first line may just have said that its layer shows again
    // Marking: no page turns by itself under the pen, and no box over the page.
    setLanding(null); // the spots go meanwhile, and it must not show again after
    setAuto(false);
    setToolBox(null);
    setSoundCard('');
    setSheet(null);
  };
  /** The tools' buttons go or come with this: the keyboard's focus is given back to the reader, so a pedal still turns. */
  const toggleMark = (byPen = false) => { toggleDraw(byPen); panel.current?.focus({ preventScroll: true }); };
  const pick = (t: Tool | 'erase' | 'sel' | 'sh' | 'snip', c?: Color, fresh = false) => { if (t === 'pen' || t === 'hi') wrote.current = t; setTool(t); if (c && t !== 'erase' && t !== 'sel' && t !== 'sh' && t !== 'snip') tune(t, { c }, fresh); if (t !== 'st') choose(null); setPasteAt(null); if (t !== 'sel' && !(t === 'sh' && (tool === 'sh' || (held?.list.length === 1 && held.list[0].s.tool === 'pen' && findShape(held.list[0].s))))) setHeld(null); };
  const enterConcert = () => {
    window.clearTimeout(barsTimer.current);
    setBarsOff(false);
    setDraw(false);
    aim('mine');
    setChanges(null);
    // The Pencil keeps writing with the tool it has; an eraser left on would rub out unseen.
    setTool(wrote.current);
    setSheet(null);
    // The practice tools go whole: no click, no microphone and no turn of its own on stage.
    // Leading or following turns goes on (that is when a desk needs it), with nothing of it on screen.
    setToolBox(null);
    setSoundCard('');
    setPiano(false);
    setToolsUsed(!!sync);
    setMetroOn(false);
    setAuto(false);
    setLanding(null);
    zoomAt(1, undefined, false);
    setConcert(true);
    // Off every button: a pedal that sends Space or Enter must press nothing.
    panel.current?.focus();
  };
  /** The lock was tapped: "Unlock" shows for a few seconds, then goes again. */
  const askUnlock = () => {
    window.clearTimeout(unlockTimer.current);
    setUnlocking(true);
    unlockTimer.current = window.setTimeout(() => setUnlocking(false), UNLOCK_MS);
    panel.current?.focus();
  };
  const unlock = () => { window.clearTimeout(unlockTimer.current); setUnlocking(false); setConcert(false); };
  useEffect(() => () => { window.clearTimeout(unlockTimer.current); window.clearTimeout(barsTimer.current); window.clearTimeout(throughTimer.current); }, []);
  // Marking opened or ended some other way (Done, a pedal, concert mode, closing) meanwhile: a waiting two-finger tap shuts nothing.
  // The stamps' tray and the shapes card go with marking, however it ends: left open unseen, they kept the bars up and took an
  // Escape. A stamp another finger was carrying out of the tray goes too.
  useEffect(() => () => { setTray(false); window.clearTimeout(tapTimer.current); if (trayDrag.current) { trayDrag.current = null; wiped(liveRef.current); } }, [draw]);
  useEffect(() => { openedAt.current = performance.now(); }, []);


  /** The half turn's line as it is dragged (#reader-half-split): the two pages, each kept whole, laid over each other at the line,
   *  and their marks with them. Nothing is drawn from the file until it is let go (`lineDrops`). 1: no half turn, this page whole. */
  const lineMoves = (at: number, now: number) => {
    const c = canvasRef.current, views = [...viewCache.current.views.values()];
    const [on, next] = [page, page + 1].map(n => views.find(v => v.n === n && !v.h)), ctx = c?.getContext('2d');
    lastInk.current = now; // a hand is at work: the pages ahead wait (CALM_MS)
    if (!c || !ctx || !on || !next) return; // not drawn yet: the line alone moves
    const y = Math.round(c.height * at);
    ctx.drawImage(on.c, 0, 0, c.width, c.height);
    if (at < 1) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, c.width, y);
      ctx.clip();
      ctx.fillStyle = 'white';
      ctx.fillRect(0, 0, c.width, y);
      ctx.drawImage(next.c, 0, 0, c.width, (next.c.height * c.width) / next.c.width);
      ctx.restore();
    }
    shown.current = (at < 1 ? halfRegions(on.regions[0], next.regions[0], at) : on.regions).map(({ pn, ...g }) => ({ ...g, ref: marks ? pageRef(marks.parts, pn) : null }));
    toSpots.current?.(shown.current);
    paintInk();
  };

  /** Crop and the Jump screens open over a page that is still: no curl over it, and no glide under it. */
  const stillPage = () => { turning.current = false; endCurl(); scroller.stop(); };
  /** Does this turn curl (#reader-curl)? Not with the metronome or automatic turns running, nor where nothing moves. */
  const turnCurls = useEffectEvent(() => curls(performance.now(), !moves() || metroOn || auto));
  /** A new page lands: a press that came before it was drawn measured the old one, so its glide and its mark go. */
  const landed = useEffectEvent(() => { scroller.stop(); setMarkOn(null); });
  // Draw the page on screen at the current zoom (#reader-instant). Every view
  // (a page, with the half-turned next page over it or the next page beside it
  // in score view) is drawn off screen ONCE into a kept bitmap at this fit, so
  // a turn swaps in a drawn page at once. The page in view is drawn first; then
  // its neighbours, then the rest of the piece, one at a time, until
  // VIEW_CACHE_PX pixels are kept (the farthest goes first). A change of size
  // or trim draws again while the old page stays up; the bars and marking change
  // neither (#reader-still). Zoomed in, the kept views stay as they are and only
  // the page in view is drawn sharp, over its kept view. Each page lets go of
  // what pdf.js kept for it once its drawing settles, so nothing piles up but
  // the bitmaps themselves.
  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!doc || !canvas || !box.w || !box.h) return;
    const tasks: RenderTask[] = [];
    let dead = false;
    const refOf = (n: number) => (marks ? pageRef(marks.parts, n) : null);
    // A page in view keeps what pdf.js decoded for it, so a redraw at a new size
    // or zoom costs a few ms, not a whole scan decoded again (#reader-speed: 58 ms
    // against 8 ms for a CCITT page). Any other page lets go once drawn, and a
    // turn lets go of what was in view, so at most two pages stay decoded. A draw the
    // last turn cancelled never lets go of a page the newer turn holds.
    const inView = (n: number) => n === page || ((spread || halfOn) && n === page + 1);
    const letGo = (q: PDFPageProxy, n: number) => { if (!inView(n)) letGoUnlessHeld(q); };
    const hold = (q: PDFPageProxy, n: number) => { heldPages.current.set(n, q); HELD_PAGES.add(q); };
    // A page from its picture (#reader-page-images) when there is one at least as sharp as this draw, mapped onto
    // the page's points (the whole page at scale `k`, its corner at -ox, -oy): marks sit where they always did.
    // Otherwise pdf.js draws it, as before.
    const sizeNow = pageSizeFor(Math.max(window.screen?.width ?? 0, window.screen?.height ?? 0) * (window.devicePixelRatio || 1));
    const paintPage = async (q: PDFPageProxy, n: number, c: HTMLCanvasElement, vp: ReturnType<PDFPageProxy['getViewport']>, k: number, cut: PageCut | null) => {
      const ref = refOf(n);
      const whole = q.getViewport({ scale: 1 });
      // Turned about the middle of what shows (#reader-straighten), as `toPagePoints` turns the marks.
      const turn = cut ? turnOf({ size: cut, r: cut.r }, k) : undefined;
      const pics = pageImagesRef.current;
      // The part is already here, so a slow connection never leaves the page blank for its picture (#reader-slow-net). A phone
      // does wait: pdf.js decoding a big scan closed iPhone Safari (#reader-phone-memory).
      const ask = async (size: PageSize) => {
        if (!ref || !pics) return undefined;
        const asked = pics(ref.path, ref.sha256, size);
        return (await (PHONE ? asked.catch(() => null) : inTime(asked, ref.sha256, latePictures.current)))?.[ref.page - 1];
      };
      let img = await ask(sizeNow);
      // A long score has no full-size pictures (its bundle passes MAX_BUNDLE_BYTES): the phone size, a little soft,
      // rather than pdf.js decoding a big scan whole, which closed iPhone Safari (#reader-phone-memory).
      const soft = !img && sizeNow === 'full' && !!ref && !!pics;
      if (soft) img = await ask('phone');
      if (dead) return;
      const fits = img && (soft || img.w >= whole.width * k * 0.9) && Math.abs(img.w / img.h - whole.width / whole.height) < 0.02;
      const bm = fits && img ? await createImageBitmap(new Blob([img.bytes as BlobPart])).catch(() => null) : null;
      if (bm) {
        const ctx = c.getContext('2d');
        if (ctx) {
          ctx.fillStyle = 'white';
          ctx.fillRect(0, 0, c.width, c.height);
          ctx.imageSmoothingQuality = 'high';
          ctx.save();
          if (turn) ctx.transform(...(turn as [number, number, number, number, number, number]));
          ctx.drawImage(bm, -(cut?.x ?? 0) * k, -(cut?.y ?? 0) * k, whole.width * k, whole.height * k);
          ctx.restore();
        }
        bm.close();
        return;
      }
      const t = q.render({ canvas: c, viewport: vp, ...(turn && { transform: turn }), ...DRAW });
      tasks.push(t);
      await t.promise;
    };
    for (const [n, q] of heldPages.current) if (!inView(n)) {
      heldPages.current.delete(n);
      if ([...heldPages.current.values()].includes(q)) continue; // shown twice (#reader-rearrange), and the other one is in view
      HELD_PAGES.delete(q);
      q.cleanup();
    }
    const geo = `${box.w}x${box.h}|${trim}|${crops}|${wide}|${spread}|${window.devicePixelRatio || 1}`;
    const kept = viewCache.current;
    if (kept.doc !== doc || kept.geo !== geo) {
      for (const d of kept.views.values()) d.c.width = d.c.height = 0;
      // Here and not in an effect of its own: this drawing may ask for a page's margins before that one runs.
      if (kept.doc !== doc) boxes.current.clear();
      viewCache.current = { doc, geo, views: new Map() };
    }
    const views = viewCache.current.views;
    const cropsOf = new Map<string, PartCrops>(JSON.parse(crops));
    const linesOf = new Map<string, Split[]>(JSON.parse(lines));
    const keptLine = (n: number) => { const ref = refOf(n); return ref ? keptSplit(linesOf.get(ref.path) ?? [], ref.page, quarterAt(n)) : undefined; };
    const keyOf = (n: number, h: boolean) => `${n}|${h && (keptLine(n) ?? 'middle')}`;
    const k0 = keyOf(page, halfOn);
    const render = async (n: number, h: boolean, z = 1): Promise<DrawnView | null> => {
      const off = document.createElement('canvas');
      const top = h && n < pages ? document.createElement('canvas') : null;
      const beside = spread && n < pages && !starts.includes(n + 1) ? document.createElement('canvas') : null;
      const [p, q2] = await Promise.all([doc.getPage(n), beside ? doc.getPage(n + 1) : null]);
      if (!dead && inView(n)) hold(p, n);
      if (!dead && q2 && inView(n + 1)) hold(q2, n + 1);
      try {
        if (dead) return null;
        const base = p.getViewport({ scale: 1 });
        // With the margins trimmed, `size` is the printed part of the page and `cut` its corner.
        const cutOf = async (q: PDFPageProxy, m: number, full: Size): Promise<PageCut | null> => {
          // Each page its own part's, by the part file's own page (#reader-crop).
          const ref = refOf(m), had = ref && cropsOf.get(ref.path), crop = had && cropFor(had, ref.page);
          if (crop) return cropPoints(crop, full);
          if (!trim) return null;
          if (boxes.current.has(m)) return boxes.current.get(m)!;
          const found = await contentBox(q, full, tasks);
          if (!dead) boxes.current.set(m, found); // or it is another page's by now: the order changed meanwhile
          return found;
        };
        // A page that stands on its side (#reader-rearrange) is turned with its marks, as a straightened one is.
        const quarter = (c: PageCut | null, full: Size, m: number): PageCut | null => { const q = order?.rows[m - 1]?.q; return q ? quarterCut(c ?? { x: 0, y: 0, width: full.width, height: full.height }, q) : c; };
        const flat = await cutOf(p, n, base), cut = quarter(flat, base, n);
        if (dead) return null;
        const size = { width: cut?.width ?? base.width, height: cut?.height ?? base.height };
        // Score view: the next page beside this one at this page's height (a last odd page: room for one more, empty).
        // `full` is the whole spread in this page's points; one scale lays it out and zooms it.
        const whole2 = q2?.getViewport({ scale: 1 });
        const cut2 = q2 && whole2 ? quarter(await cutOf(q2, n + 1, whole2), whole2, n + 1) : null;
        if (dead) return null;
        const right = whole2 ? { width: cut2?.width ?? whole2.width, height: cut2?.height ?? whole2.height } : null;
        const full = spread ? { width: size.width + (right ? (right.width * size.height) / right.height : size.width), height: size.height } : size;
        // A kept view never takes more than its share of the pixels kept, so the next page always fits beside it (a phone on its side).
        const px = Math.min(fitScale(full, box, fitsWidth(box, wide)) * z * (window.devicePixelRatio || 1), MAX_CANVAS_EDGE / Math.max(full.width, full.height),
          z > 1 ? Infinity : Math.sqrt(VIEW_CACHE_PX / 2.2 / (full.width * full.height)));
        const vp = p.getViewport({ scale: px, offsetX: -(cut?.x ?? 0) * px, offsetY: -(cut?.y ?? 0) * px });
        off.width = Math.floor(full.width * px);
        off.height = Math.floor(size.height * px);
        await paintPage(p, n, off, vp, px, cut);
        const split = size.width / full.width;
        // The room beside a last page is empty: not the part of that page its crop hides.
        if (spread) { const ctx = off.getContext('2d'), x = Math.floor(size.width * px); if (ctx) { ctx.fillStyle = 'white'; ctx.fillRect(x, 0, off.width - x, off.height); } }
        let line: HalfLine | undefined;
        let regions: KeptRegion[] = [{ pn: n, size, ...(spread ? { x0: 0, x1: split } : {}), y0: 0, y1: 1, ...laidBy(cut, base) }];
        if (q2 && right && beside && !dead) {
          // Drawn on its own canvas (pdf.js paints the whole canvas it is given), then put beside this page.
          const k = (px * size.height) / right.height;
          const nv = q2.getViewport({ scale: k, offsetX: -(cut2?.x ?? 0) * k, offsetY: -(cut2?.y ?? 0) * k });
          beside.width = Math.max(1, off.width - Math.floor(size.width * px));
          beside.height = off.height;
          await paintPage(q2, n + 1, beside, nv, k, cut2);
          off.getContext('2d')?.drawImage(beside, Math.floor(size.width * px), 0);
          beside.width = beside.height = 0;
          regions.push({ pn: n + 1, size: right, x0: split, x1: 1, y0: 0, y1: 1, ...laidBy(cut2, whole2!) });
        }
        if (top && !dead) {
          const q = await doc.getPage(n + 1);
          if (!dead && inView(n + 1)) hold(q, n + 1);
          try {
            // The next page at this page's width, over this page down to the line.
            const whole = q.getViewport({ scale: 1 });
            const ncut = quarter(await cutOf(q, n + 1, whole), whole, n + 1);
            const next = { width: ncut?.width ?? whole.width, height: ncut?.height ?? whole.height };
            const nk = off.width / next.width;
            const nv = q.getViewport({ scale: nk, offsetX: -(ncut?.x ?? 0) * nk, offsetY: -(ncut?.y ?? 0) * nk });
            top.width = off.width;
            // At its own scale, as much of it as there is (`halfRegions`).
            const ref = refOf(n), rows = eyeRows(flat, base, quarterAt(n)), at = splitOn((ref && linesOf.get(ref.path)) ?? [], ref?.page ?? 0, rows.cut, rows.tall, quarterAt(n)) ?? 0.5;
            const mid = Math.floor(off.height * at);
            top.height = Math.min(mid, Math.floor(next.height * nk));
            await paintPage(q, n + 1, top, nv, nk, ncut);
            const ctx = off.getContext('2d');
            if (ctx) {
              ctx.fillStyle = 'white';
              ctx.fillRect(0, 0, off.width, mid);
              ctx.drawImage(top, 0, 0);
              ctx.fillStyle = HALF_LINE;
              ctx.fillRect(0, mid - 1, off.width, Math.max(2, Math.round(px * 1.5)));
            }
            regions = halfRegions(regions[0], { pn: n + 1, size: next, y0: 0, y1: 1, ...laidBy(ncut, whole) }, at);
            line = { at, ...rows };
            top.width = top.height = 0;
          } finally { letGo(q, n + 1); }
        }
        // A document let go (the part opened again in this reader) draws nothing and says nothing: never an empty page over the good one.
        if (dead || doc.loadingTask.destroyed) { off.width = off.height = 0; return null; }
        return { c: off, regions, full, n, h, line };
      } finally { letGo(p, n); if (q2) letGo(q2, n + 1); }
    };
    // How far off a view is: a page behind counts as a little farther than one ahead, so where few fit (a phone on its
    // side) the next page is the one kept; the half of another page as one farther, since it takes one more turn.
    const off = (n: number, h: boolean) => (n < page ? page - n + 0.5 : n - page) + (h && n !== page ? 1 : 0);
    // Keep a drawn view; past the cap, let go of the one farthest from the page in view (never that page). False: it was
    // this one, so nothing farther is worth drawing.
    const keep = (k: string, d: DrawnView) => {
      // One half view a page: where its line was before is not kept, or a few moves of it push out the page that comes next.
      for (const [vk, v] of views) if (vk !== k && v.n === d.n && v.h === d.h) { v.c.width = v.c.height = 0; views.delete(vk); }
      views.set(k, d);
      let px = 0;
      for (const v of views.values()) px += v.c.width * v.c.height;
      while (px > VIEW_CACHE_PX && views.size > 1) {
        let far = '', gap = -1;
        for (const [vk, v] of views) { const g = off(v.n, v.h); if (vk !== k0 && g >= gap) { gap = g; far = vk; } }
        const v = views.get(far);
        if (!v) break;
        px -= v.c.width * v.c.height;
        v.c.width = v.c.height = 0;
        views.delete(far);
      }
      return views.has(k);
    };
    // Is page n worth drawing ahead: is there room for one more, or a kept view farther off to let go for it? Without this
    // every turn of a long part drew all the pages that do not fit, over and over (#reader-still).
    const worth = (n: number, h: boolean) => {
      let px = 0, far = 0;
      for (const v of views.values()) { px += v.c.width * v.c.height; far = Math.max(far, off(v.n, v.h)); }
      return px + px / (views.size || 1) <= VIEW_CACHE_PX || far > off(n, h);
    };
    /** How much of the page a turn to `d` changes: a half turn its own side of the line only. */
    const turnedBand = (d: DrawnView, from: number, half: boolean): Band => {
      const old = views.get(keyOf(from, half)), at = (halfOn ? d : old)?.line?.at;
      if (at === undefined || !old || Math.abs(old.full.width / old.full.height - d.full.width / d.full.height) >= 0.005) return [0, 1];
      return page === from ? [0, at] : half && !halfOn && page === from + 1 ? [at, 1] : [0, 1];
    };
    const paint = (d: DrawnView) => {
      const from = shownAt.current, turned = `${page}|${halfOn}|${spread}`, was = paintedFor.current;
      const isTurn = was !== '' && was !== turned;
      let band = isTurn && turnCurls() && turning.current && was.endsWith(`|${spread}`) ? turnedBand(d, from, was === `${from}|true|${spread}`) : null;
      turning.current = false;
      pageSize.current = d.full;
      canvas.width = d.c.width;
      canvas.height = d.c.height;
      canvas.getContext('2d')?.drawImage(d.c, 0, 0);
      shown.current = d.regions.map(({ pn, ...r }) => ({ ...r, ref: refOf(pn) }));
      shownAt.current = page;
      setLine(d.line ?? null);
      toSpots.current?.(shown.current);
      // What was sent since: always, but in concert mode only as the page turns.
      if (!concert || paintedFor.current !== turned) painted.current = newest.current;
      paintedFor.current = turned;
      onInk();
      if (gesture.current?.kind === 'pinch' && !isTurn) return; // the pinch lays the page out until it ends; a two-finger swipe has turned it
      live.current = zoom;
      fitNow();
      const a = areaRef.current;
      const at = landAt.current;
      landAt.current = null;
      if (a && at) {
        landed();
        const { scrollLeft, scrollTop } = a;
        a.scrollLeft = 0;
        a.scrollTop = at === 'bottom' ? a.scrollHeight : 0;
        // Seen from elsewhere, all of it is new, above a half turn's line too.
        if (band && (a.scrollLeft !== scrollLeft || a.scrollTop !== scrollTop)) band = [0, 1];
      }
      edgesNow();
      // The turn shows itself: a page's back passes over the new one, which is there already (#reader-curl).
      if (a && band) curlPage(a, canvas.parentElement!, band, page < from || (page === from && !halfOn));
    };
    // The views a reader may turn to next, nearest first: the way `turn` goes, both ways.
    const ahead = (): [number, boolean][] => {
      const out: [number, boolean][] = [];
      const by = spread && !readSettings().single ? 2 : 1;
      // A page fitted to its width is scrolled, not turned by halves (`turn`): no halves of it take the place of the next page.
      const byHalves = (n: number) => halfTurns && !spread && !fitsWidth(box, wide) && n < pages && keptLine(n) !== 1;
      // Both pages of a half turn: the next turn, either way, and the line as it is dragged (`lineMoves`).
      if (halfOn) out.push([page + 1, false], [page, false]);
      else if (byHalves(page)) out.push([page, true]);
      for (let i = 1; i <= pages; i++) {
        const f = page + i * by, b = page - i * by;
        if (f <= pages && !(halfOn && i === 1)) out.push([f, false]);
        if (b >= 1) out.push([b, false]);
        if (byHalves(f)) out.push([f, true]);
      }
      return out.slice(0, AHEAD_VIEWS);
    };
    const hit = views.get(k0);
    // Zoomed, a turn shows the kept view at once and the sharp one after it; the page already up stays up meanwhile.
    const up = paintedFor.current === `${page}|${halfOn}|${spread}`;
    void (async () => {
      if (hit && (zoom === 1 || !up)) paint(hit);
      if (!hit || zoom > 1) {
        const t0 = performance.now();
        const d = await render(page, halfOn, zoom);
        if (!d || dead) return;
        if (zoom === 1) keep(k0, d);
        paint(d);
        if (zoom > 1) d.c.width = d.c.height = 0; // painted: a zoomed page is never kept
        canvas.dataset.waitMs = hit ? '0' : String(Math.round(performance.now() - t0));
      }
      // Then the rest, quietly, one view at a time, after the page in view has shown.
      await new Promise(r => setTimeout(r, 0));
      for (const [n, h] of zoom > 1 ? [[page, halfOn] as [number, boolean], ...ahead()] : ahead()) {
        const k = keyOf(n, h);
        if (views.has(k)) continue;
        if (!worth(n, h)) return;
        // Never while a finger or the pen is on the page, nor straight after a mark: the hand comes first.
        while (!dead && (gesture.current || performance.now() - lastInk.current < CALM_MS)) await new Promise(r => setTimeout(r, CALM_MS / 2));
        if (dead) return;
        const d = await render(n, h);
        if (!d || dead) return;
        if (!keep(k, d)) return;
      }
    })().catch(() => { /* cancelled by a newer turn or zoom */ });
    if (hit) canvas.dataset.waitMs = '0';
    return () => { dead = true; for (const t of tasks) t.cancel(); };
  }, [doc, order, page, pages, halfOn, halfTurns, box, zoom, marks, concert, trim, crops, lines, lineDrops, wide, spread]);
  // Another part's pages have other boxes, and its kept pages go with it.
  useEffect(() => { for (const q of heldPages.current.values()) { HELD_PAGES.delete(q); q.cleanup(); } heldPages.current.clear(); }, [doc]);
  useEffect(() => () => { for (const d of viewCache.current.views.values()) d.c.width = d.c.height = 0; viewCache.current.views.clear(); }, []);

  /** Lay the page out at zoom `z` at once (the drawn page stretches until the
   *  sharp one lands), with the point that was under `from` at zoom `was`,
   *  scrolled to `scroll`, now under `to`. Points are in the page area. */
  const lay = (z: number, was: number, scroll: { left: number; top: number }, from: Pt, to: Pt) => {
    const a = areaRef.current, c = canvasRef.current, pg = pageSize.current;
    live.current = z;
    if (!a || !c || !pg) return;
    const r = (still.current && laidIn.current) || roomOf(), f = fitScale(pg, r, fitsWidth(drawBox(), wide));
    const size = (zz: number) => ({ w: Math.floor(pg.width * f * zz), h: Math.floor(pg.height * f * zz) });
    const [o, n] = [size(was), size(z)];
    c.style.width = `${n.w}px`;
    c.style.height = `${n.h}px`;
    inkMoves();
    const k = z / was;
    a.scrollLeft = (scroll.left + from.x - gap(a.clientWidth, o.w)) * k + gap(a.clientWidth, n.w) - to.x;
    a.scrollTop = (scroll.top + from.y - topOf(o.h, r)) * k + topOf(n.h, r) - to.y;
  };
  /** Zoom to `z` (1 to MAX_ZOOM) around a point of the area, its middle by default. */
  /** `keep`: remember it for this part (#reader-view). Concert mode's own return to the whole page is not the player's choice. */
  const zoomAt = (z: number, at?: Pt, keep = true, settle = true) => {
    // A page held under the bars (`still`) could not be read to its top once zoomed.
    // Only by a zoom that changes something: two fingers of a resting hand end here too, and the page must not move for them.
    if (still.current && settle && Math.abs(clampZoom(z) - zoom) > 0.01) { letSettle(); fitPage(); }
    const a = areaRef.current;
    const p = at ?? { x: (a?.clientWidth ?? 0) / 2, y: (a?.clientHeight ?? 0) / 2 };
    const to = clampZoom(z);
    lay(to, live.current, { left: a?.scrollLeft ?? 0, top: a?.scrollTop ?? 0 }, p, p);
    setZoom(to);
    if (keep && partHere && Math.abs(to - view.zoom) > 0.01) savePrefs(partHere, { zoom: Math.round(to * 100) / 100 });
  };
  // A part opens at the zoom its player left it at: once, when its settings arrive.
  const openZoom = useEffectEvent((path: string, z: number) => {
    if (zoomed0.current.has(path)) return;
    zoomed0.current.add(path);
    if (z > 1 && !concert) zoomAt(z, undefined, false);
  });
  const viewKnown = !!partHere && prefs.has(partHere) && !!doc;
  useEffect(() => { if (viewKnown && partHere) openZoom(partHere, view.zoom); }, [viewKnown, partHere, view.zoom]);

  // Gestures, by hand (touch-action: none): one finger taps, swipes or moves
  // the page; two pinch. The page holds each pointer until it lifts, even off
  // the page, so a finger that lifts over the header still ends its gesture.
  // Only with a part open: the message's buttons get their clicks as usual.
  const local = (e: ReactPointerEvent): Pt => {
    const r = areaRef.current?.getBoundingClientRect();
    return { x: e.clientX - (r?.left ?? 0), y: e.clientY - (r?.top ?? 0) };
  };
  /** Where a pointer is on the page canvas: the region under it (or `on`, once a
   *  stroke has started there) and the point in that page's PDF points. */
  const onPage = (e: { clientX: number; clientY: number }, on?: Region) => {
    const r = canvasRef.current?.getBoundingClientRect();
    if (!r?.width || !r.height) return null;
    const fx = (e.clientX - r.left) / r.width, fy = (e.clientY - r.top) / r.height;
    const g = on ?? regionAt(shown.current, fx, fy);
    if (!g) return null;
    // A stroke stays in the part of the page it started on: in a half turn the
    // rest of that page is under the other one, where ink would land unseen; in score view, on its own page.
    const p = pointAt(g, fx, fy);
    if (!on && offPaper(g, ...p)) return null; // a corner a turned page leaves empty is no page
    const [x, y] = heldPt(g, ...p);
    return { g, x, y, pxPerPt: (r.width * ((g.x1 ?? 1) - (g.x0 ?? 0))) / g.size.width };
  };
  /** A point on a part of the page, in PDF points, back on the screen (onPage the other way). */
  const toScreen = (on: Region, x: number, y: number): [number, number] | null => {
    const r = canvasRef.current?.getBoundingClientRect();
    if (!r?.width || !r.height) return null;
    const [fx, fy] = viewAt(on, x, y);
    return [r.left + fx * r.width, r.top + fy * r.height];
  };
  /** A point of the page area in PDF points on `on`, wherever it is: two fingers on the marks held may pass the page's edge. */
  const ptOn = (on: Region, p: Pt): [number, number] | null => {
    const r = canvasRef.current?.getBoundingClientRect(), a = areaRef.current?.getBoundingClientRect();
    if (!r?.width || !r.height || !a) return null;
    return pointAt(on, (p.x + a.left - r.left) / r.width, (p.y + a.top - r.top) / r.height);
  };
  /** The stroke being drawn, on its own canvas: only it is drawn again as it grows. */
  /** Where the stamp in a gesture sits now: under the pointer, less where it was taken hold of. */
  /** ...held to the part of the page it is on: a stamp taken by its edge cannot be left off the page, or under the other half of a half turn. */
  const putAt = (g: Ink) => {
    const d = g.put?.grab, n = g.xy.length;
    return heldPt(g.on, g.xy[n - 2] - (d?.dx ?? 0), g.xy[n - 1] - (d?.dy ?? 0));
  };
  /** What the gesture is doing was settled when it began (`put`, `rub`): a tool picked with another pointer meanwhile changes nothing. */
  const running = useRef(0);
  const paintLive = (g: Ink) => {
    const { tool } = g;
    const c = wiped(liveRef.current);
    if (!c || g.rub) return;
    const was = g.put?.grab?.s;
    if (g.sel) {
      const n = g.xy.length, [dx, dy] = held ? keepDelta(held.list.map(h => h.s), g.on, g.xy[n - 2] - g.xy[0], g.xy[n - 1] - g.xy[1]) : [0, 0];
      if (g.sel.move && held) {
        inRegion(c, g.on, ctx => { for (const h of held.list) heldMark(ctx, h.s, moved(h.s, dx, dy), g.pxPerPt, g.on.ink, picOf); });
        if (heldBox.current) heldBox.current.style.translate = spun(dx, dy, g.on.r ?? 0).map(v => `${v * g.pxPerPt}px`).join(' ');
        if (!carried && Math.hypot(dx, dy) * g.pxPerPt >= MOVED_PX / 2) setCarried(true);
      }
      else {
        // Its dashes run while it is drawn (15 pixels each half second, as round the marks held), a finger held still too.
        const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
        inRegion(c, g.on, ctx => lassoLine(ctx, g.xy, g.pxPerPt, still ? 0 : (performance.now() * 0.03) % 15));
        cancelAnimationFrame(running.current);
        if (!still) running.current = requestAnimationFrame(() => { if (gesture.current === g) paintLive(g); });
      }
      return;
    }
    if (g.shape) {
      const sh = shapeOn(g.on, g.shape, colorOn(g.on, 'sh'), g.xy, 0, styles.sh.w, styles.sh.a);
      if (sh) inRegion(c, g.on, ctx => drawStroke(ctx, sh, decodePts(sh.pts), g.on.ink));
      // The end being placed, larger, once there is a shape: a touch that is no drag never flashes the glass.
      const centre = sh && g.at && !concert ? toScreen(g.on, ...placedAt(g.shape, decodePts(sh.pts), g.xy[2], g.xy[3])) : null;
      if (centre) showLoupe(centre, g.at); else noLoupe();
      return;
    }
    if (g.snip) { inRegion(c, g.on, ctx => { const [x0, y0, x1, y1] = levelled(g.on, g.xy); lassoLine(ctx, levelled(g.on, rectPath(x0, y0, x1, y1), true), g.pxPerPt); }); return; }
    if (g.put) {
      const at = putAt(g);
      inRegion(c, g.on, ctx => drawStroke(ctx, was ?? { ...inkOf('st'), ...stands(g.on) }, at, g.on.ink));
      // The glass is centred where the stamp lands (the fingertip, less the hold on a stamp moved, held to the page).
      const centre = g.at && !concert ? toScreen(g.on, at[0], at[1]) : null;
      if (centre) showLoupe(centre); else noLoupe();
    }
    // White-out grows on its own canvas (clearLive takes it off again if the stroke is dropped); text is placed when the pointer lifts.
    else if (tool === 'wo') { if (woRef.current) { woLive.current = true; inRegion(woRef.current, g.on, ctx => drawStroke(ctx, inkOf('wo'), g.xy, undefined, paperNow())); } }
    else if (tool !== 'erase' && tool !== 'sel' && tool !== 'sh' && tool !== 'snip' && tool !== 'st' && tool !== 'tx') inRegion(c, g.on, ctx => drawStroke(ctx, g.snap?.k ? { ...inkOf(tool), k: 1 } : inkOf(tool), g.snap || g.straight ? g.xy : smooth(g.xy, tool).concat(g.guess ?? []), g.on.ink)); // as it is kept (#reader-smooth), and a little ahead
  };
  /** The time of the last move that has been drawn (the pen test). */
  const drawnTo = useRef(0);
  /** The stroke in hand, drawn once a frame, just before the screen shows it: a pen faster than the screen never queues work (#reader-still). */
  const liveSoon = () => {
    liveRaf.current ||= requestAnimationFrame(() => {
      liveRaf.current = 0;
      const g = gesture.current, began = tick();
      if (g?.kind !== 'ink') return;
      // No word of the pen for two frames: it is not where it was expected, and the line goes back to where it is.
      if (began - (g.came ?? 0) > AHEAD_MS) g.guess = undefined;
      paintLive(g);
      const t = tally.current, done = tick();
      if (t.t1 > drawnTo.current) { t.draws++; t.paint += done - began; t.wait += done - t.t1; t.late = Math.max(t.late, done - t.t1); drawnTo.current = t.t1; }
      if (g.guess?.length) liveSoon();
    });
  };
  /** The stroke in hand is gone from the screen (kept, or dropped). */
  const clearLive = () => { wiped(liveRef.current); noLoupe(); if (woLive.current) paintInk(); };
  /** The magnifier (#reader-loupe, Newzik's magnifying glass while placing): a rounded square above the fingertip, smaller on a phone on its side, showing the page
   *  under it at LOUPE_ZOOM, the stamp or shape in hand included, with a ring where it will land. Drawn from the reader's own
   *  canvases (the page, white-out, the marks, the stamp in hand), each as the screen shows it (the marks multiplied). The finger
   *  (`fx`, `fy`) can be off what is shown: a hairpin's tip stays level while the finger opens it. */
  const showLoupe = ([x, y]: readonly [number, number], [fx, fy]: readonly [number, number] = [x, y]) => {
    const l = loupeRef.current, ctx = l?.getContext('2d');
    if (!l || !ctx || !panel.current) return;
    const dpr = window.devicePixelRatio || 1, wide = Math.min(LOUPE_PX, Math.round(window.innerHeight * 0.4)), size = Math.round(wide * dpr), span = wide / LOUPE_ZOOM;
    if (l.width !== size) { l.width = size; l.height = size; }
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = paperNow();
    ctx.fillRect(0, 0, size, size);
    for (const c of panel.current.querySelectorAll<HTMLCanvasElement>('.dir-part-reader-page > canvas')) {
      const b = c.getBoundingClientRect();
      if (!b.width || !b.height || !c.width || !c.height) continue;
      // The part of the screen to show, cut to the canvas (Safari draws nothing for a source outside it).
      const x0 = Math.max(x - span / 2, b.left), y0 = Math.max(y - span / 2, b.top), x1 = Math.min(x + span / 2, b.right), y1 = Math.min(y + span / 2, b.bottom);
      if (x1 <= x0 || y1 <= y0) continue;
      const sx = c.width / b.width, sy = c.height / b.height, k = size / span;
      const look = getComputedStyle(c);
      ctx.globalCompositeOperation = look.mixBlendMode === 'multiply' ? 'multiply' : 'source-over';
      // More contrast is a CSS filter on the page, which drawImage does not copy (Safari before 18 has no ctx.filter).
      if ('filter' in ctx) ctx.filter = look.filter || 'none';
      ctx.drawImage(c, (x0 - b.left) * sx, (y0 - b.top) * sy, (x1 - x0) * sx, (y1 - y0) * sy, (x0 - (x - span / 2)) * k, (y0 - (y - span / 2)) * k, (x1 - x0) * k, (y1 - y0) * k);
    }
    ctx.globalCompositeOperation = 'source-over';
    if ('filter' in ctx) ctx.filter = 'none';
    ctx.strokeStyle = '#1d4ed8';
    ctx.lineWidth = 1.5 * dpr;
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, 5 * dpr, 0, Math.PI * 2);
    ctx.stroke();
    // Above the fingertip, clear of it; below it near the top of the screen; never off the screen.
    const top = fy - wide - LOUPE_GAP;
    l.style.width = l.style.height = `${wide}px`;
    l.style.left = `${Math.min(Math.max(fx - wide / 2, 8), window.innerWidth - wide - 8)}px`;
    l.style.top = `${top >= 8 ? top : Math.min(fy + LOUPE_GAP, window.innerHeight - wide - 8)}px`;
    l.hidden = false;
  };
  /** The marks held are in hand no more: their box is where they are, and the kept ink draws them. */
  const putDown = () => {
    liftedMany.current = new Set();
    if (heldBox.current) heldBox.current.style.translate = '';
    setCarried(false);
    setTwistNow(null);
  };
  /** A stamp that was being moved is let go without a move: it shows where it was. */
  const dropLift = (g: Gesture | null) => {
    if (g?.kind === 'ink' && g.sel?.move) { putDown(); paintInk(); return; }
    if (g?.kind !== 'ink' || !g.put?.grab) return;
    lifted.current = null;
    paintInk();
  };
  /** A stroke in hand is let go unkept: gone from the screen, a held stamp back where it was, an erase with its Undo. */
  const letGo = (g: Ink, now: number) => {
    clearLive();
    dropLift(g);
    if (!draw) letSettle();
    // A finger's erase another pointer joins at once (within TAP_MS) was the first finger of a two-finger tap, or a palm
    // the Pencil came down beside: not an erase. What it took is put back, and nothing goes on the Undo list. Otherwise
    // the erase keeps its Undo.
    const back = eraseUndo(g);
    if (back.length && g.touch && now - g.t0 < TAP_MS) for (const w of back) send(w, w.spill, w.patch);
    else if (back.length) remember(back);
    gesture.current = null;
  };
  /** What Undo does for an eraser stroke: the marks it took come back, and the pieces of lines it left go. */
  const eraseUndo = (g: Ink): UndoStep => {
    const pieces = [...(g.made ?? new Map<string, { s: Stroke; spill: Spill }>()).entries()].filter(([id]) => !g.gone?.has(id));
    if (!pieces.length) return unerase(g.on.ref, g.erased);
    const now = stamp(), ref = g.on.ref;
    return SPILLS.map(spill => ({ path: ref.path, page: ref.page, spill, patch: {
      ...Object.fromEntries(g.erased.filter(e => e.spill === spill).map(e => [e.id, { x: null }])),
      ...Object.fromEntries(pieces.filter(([, p]) => p.spill === spill).map(([id]) => [id, { x: now }])),
    } as StrokePatch })).filter(w => Object.keys(w.patch).length);
  };
  /** The eraser takes every stroke it touches, whole; or, precise (#reader-eraser), only the part of a line it rubs. */
  /** What the precise eraser has to write, a patch a page doc (#reader-eraser): gathered over every sample a pointer
   *  event brings, then sent once a doc, so a line's tombstone and its pieces land together or not at all. */
  const flushRub = (g: Ink, out: Map<Spill, StrokePatch>) => {
    const ref = g.on.ref, pages = store.current.get(ref.path);
    // A doc made by this write (pieces spilling into `<page>b`) is stamped with the copy it is on, as a new mark's is;
    // one that exists keeps its own (an older copy's marks must not read as current).
    for (const [spill, patch] of out) send(ref, spill, patch, pages?.has(pageDocId(ref.page, spill)) ? undefined : ref.sha256);
  };
  const eraseAt = (g: Ink, x: number, y: number, gather?: Map<Spill, StrokePatch>) => {
    const r = ERASER_PX / g.pxPerPt;
    if (eraseMode !== 'part') {
      for (const { id, s, spill } of strokesOn(g.on.ref)) {
        if (g.erased.some(d => d.id === id) || !rubsOut(s, x, y, r)) continue;
        g.erased.push({ id, spill });
        send(g.on.ref, spill, { [id]: { x: stamp() } });
      }
      return;
    }
    // A circle every half radius along the way from where it last was, so a quick stroke leaves no gaps.
    const [fx, fy] = g.last ?? [x, y];
    g.last = [x, y];
    const steps = Math.min(64, Math.max(1, Math.ceil(Math.hypot(x - fx, y - fy) / (r / 2))));
    const ref = g.on.ref, made = (g.made ??= new Map()), gone = (g.gone ??= new Set());
    // The page as it stands for this stroke, read once a sample: what the store holds, less what this stroke took, plus
    // the pieces it left (the store hears of a write a moment later); each with its box, so far marks are passed by.
    const here: Rubbed = new Map(strokesOn(ref).filter(h => !gone.has(h.id)).map(h => [h.id, { ...h, b: markBox(h.s) }] as const));
    for (const [id, p] of made) if (!gone.has(id)) here.set(id, { id, ...p, b: markBox(p.s) });
    // ONE write a page doc a pointer event (`gather`, from move), or a sample when there is none (the first touch).
    const out = gather ?? new Map<Spill, StrokePatch>();
    const put = (spill: Spill, patch: StrokePatch) => out.set(spill, { ...out.get(spill), ...patch });
    for (let i = 1; i <= steps; i++) rubAt(g, here, out, put, fx + ((x - fx) * i) / steps, fy + ((y - fy) * i) / steps, r);
    if (!gather) flushRub(g, out);
  };
  /** One circle of the precise eraser: a line it crosses is taken and what is left of it is kept as new marks, one per
   *  piece, each like the line (tool, colour, width, opacity, time); anything else it touches is taken whole. */
  const rubAt = (g: Ink, here: Rubbed, out: ReadonlyMap<Spill, StrokePatch>, put: (spill: Spill, patch: StrokePatch) => void, cx: number, cy: number, r: number) => {
    const ref = g.on.ref, made = g.made!, gone = g.gone!;
    // Each doc as it will be once what is gathered lands: the room left counts the pieces already put.
    const docs = () => {
      const pages = store.current.get(ref.path);
      return SPILLS.map(sp => {
        const now: Record<string, unknown> = { ...pages?.get(pageDocId(ref.page, sp))?.strokes };
        for (const [k, v] of Object.entries(out.get(sp) ?? {})) { if (v === null) delete now[k]; else if ('tool' in v) now[k] = v; }
        return now;
      });
    };
    for (const { id, s, spill, b } of [...here.values()]) {
      const m = r + s.w;
      if (cx < b.x0 - m || cx > b.x1 + m || cy < b.y0 - m || cy > b.y1 + m) continue;
      const runs = cutsPart(s) ? cutLine(decodePts(s.pts), cx, cy, r + s.w / 2) : rubsOut(s, cx, cy, r) ? [] : null;
      // Missed; or a hair off an end already cut, the points being kept to 0.1pt: nothing changes.
      if (!runs || (runs.length === 1 && sameLine(runs[0], decodePts(s.pts)))) continue;
      const now = stamp(), pieces = runs.map(run => [newStrokeId(now), { ...s, pts: encodePts(run) } as Stroke] as const);
      const place = pieces.length ? placeStroke(docs(), pieces.reduce((n, [pid, ps]) => n + strokeBytes(pid, ps), 0), now) : null;
      // No room for the pieces: the line goes whole, as the plain eraser takes it.
      if (pieces.length && !place) setInkNote(PAGE_FULL);
      here.delete(id);
      gone.add(id);
      // A piece this stroke made is deleted (Undo never brings it back, and it would only fill the page); a line that was
      // there gets a tombstone.
      if (made.has(id)) { made.delete(id); put(spill, { [id]: null }); }
      else { g.erased.push({ id, spill }); put(spill, { [id]: { x: now } }); }
      if (place) {
        put(place.spill, { ...Object.fromEntries(pieces), ...Object.fromEntries(place.drop.map(d => [d, null])) });
        for (const [pid, ps] of pieces) { made.set(pid, { s: ps, spill: place.spill }); here.set(pid, { id: pid, s: ps, spill: place.spill, b: markBox(ps) }); }
      }
    }
  };
  /** Is a point on page `ref` inside the box of the marks held, `pad` points round it? `least`: a smaller box counts as this large. */
  const inHeld = (ref: PageRef, p: { x: number; y: number }, pad: number, least = 0) => {
    const b = held && held.at === page && held.on.ref.path === ref.path && held.on.ref.page === ref.page ? boxOf(held.list.map(h => h.s)) : null;
    // Only while it is drawn: round one shape stand its handles instead, and what nobody sees must take no touch.
    if (b && held?.loop && !grips.length && inPoly(p.x, p.y, loopAt(held.loop, b))) return true;
    return !!b && Math.abs(p.x - (b.x0 + b.x1) / 2) <= Math.max((b.x1 - b.x0) / 2 + pad, least / 2) && Math.abs(p.y - (b.y0 + b.y1) / 2) <= Math.max((b.y1 - b.y0) / 2 + pad, least / 2);
  };
  /** A pointer that writes goes down. False: not on a page that takes marks (off the page, a TACET page). */
  const startInk = (e: ReactPointerEvent): boolean => {
    const p = onPage(e);
    // On a TACET page (a page, but no part's): nothing is written, and the reader says why.
    if (!p?.g.ref) { if (p) { stopFirstOff(); /* or an older note stands in place of this one */ if (draw && onPart) setOtherPart(order?.rows[page]?.path ? BLANK_NOTE : TACET_NOTE); /* the page beside this one */ else setTacetTry(page); offAtLift.current = false; /* this touch says it, the next takes it away */ } return false; }
    // The marks space the pen is on, for the part under it: the player's own, or the draft of the layer they write there.
    // Held by the stroke from here on: a page turned under it changes nothing of where it is kept.
    const on = under({ ...p.g, ref: p.g.ref }), ref = on.ref;
    const g: Ink = { kind: 'ink', id: e.pointerId, tool, on, pxPerPt: p.pxPerPt, xy: [p.x, p.y], erased: [], touch: e.pointerType === 'touch', t0: e.timeStamp, now: [e.clientX, e.clientY],
      // The eraser end, or eraser button, of an Android or Windows pen rubs out whatever tool is picked.
      rub: tool === 'erase' || (e.pointerType === 'pen' && (e.button === 5 || (e.buttons & 32) !== 0)) };
    // The Pencil's first line, outside marking: from here the page is held where it is (`still`), through whatever the
    // bars do as marking begins on the lift.
    if (e.pointerType === 'pen' && !g.rub && !draw && !concert && !still.current && panel.current) {
      const d = duoRef.current?.getBoundingClientRect();
      still.current = { w: panel.current.clientWidth, h: panel.current.clientHeight, top: d?.top ?? 0, bottom: d?.bottom ?? 0, score: scorePath };
    }
    gesture.current = g;
    tally.current = { n: 1, events: 0, t0: e.timeStamp, t1: e.timeStamp, paint: 0, draws: 0, ahead: 0, wait: 0, late: penRate(tally.current) ? 0 : tally.current.late };
    drawnTo.current = e.timeStamp;
    if (g.rub) eraseAt(g, p.x, p.y);
    else if (tool === 'sel' || (tool === 'tx' && held && inHeld(ref, p, (e.pointerType === 'touch' ? ERASER_PX : 6) / p.pxPerPt))) {
      // Inside the marks it holds (a fingertip round them): drag them. Anywhere else: a new lasso.
      const inBox = inHeld(ref, p, (e.pointerType === 'touch' ? ERASER_PX : 6) / p.pxPerPt);
      g.sel = { move: inBox, key: heldKeyOf(held) };
      if (inBox && held) { liftedMany.current = new Set(held.list.map(h => h.id)); paintInk(); }
    }
    else if (tool === 'sh') { g.shape = shape; g.xy = [p.x, p.y, p.x, p.y]; if (e.pointerType !== 'mouse') g.at = [e.clientX, e.clientY]; }
    else if (tool === 'snip') { g.snip = true; g.xy = [p.x, p.y, p.x, p.y]; }
    else if (tool === 'st') {
      // On a stamp already there: take hold of it and move it. Anywhere else: a new one.
      // A finger gets a little reach; a Pencil must be on it, so one can be put down right beside another.
      const hit = strokesOn(ref).reverse().find(h => h.s.tool === 'st' && hitsStroke(h.s, p.x, p.y, e.pointerType === 'touch' ? ERASER_PX / p.pxPerPt : 0));
      const c = hit && decodePts(hit.s.pts);
      g.put = hit && c ? { grab: { ...hit, dx: p.x - c[0], dy: p.y - c[1] } } : {};
      if (e.pointerType !== 'mouse') g.at = [e.clientX, e.clientY];
      if (hit) { lifted.current = hit.id; paintInk(); }
    }
    paintLive(g);
    tally.current.late = Math.max(tally.current.late, tick() - e.timeStamp);
    return true;
  };
  /** The layer the pen is on, on a part, by its name. */
  const nameOn = (path: string | undefined): string => { const t = penOn(path), id = ownIdOn(path); return t === 'mine' ? liveOwn(ownOn(path)).find(l => l.id === id)!.name : `${LAYER_NAME[t]} layer`; };
  /** The bar names the layer on the part `onPart`. With two pages up, or half of the next, a touch can land on another part, where the
   *  pen is on another layer: said every time, as it ends, for a mark made there, changed or taken (`remember`). By the space it went to, not by where
   *  the pen is now. */
  const sayElsewhere = (space: string) => {
    const part = marks?.parts.find(p => space === p.path || space.startsWith(`${p.path}#`))?.path;
    if (!draw || !marks || !part || part === onPart || !(halfOn || lastOn > page) || pageRef(marks.parts, page + 1)?.path !== part) return;
    const own = ownOn(part).find(l => ownPath(part, l.id) === space), name = own?.name ?? `${LAYER_NAME[space.endsWith('#o') ? 'o' : 's']} layer`;
    if (name !== nameOn(onPart)) setOtherPart(`That page is another part: what you changed there is on “${name}”. ${own ? 'Only you see it.' : 'Everyone with that part sees it once you send it.'}`);
  };
  /** A new mark (a stroke or a stamp) is kept: stored in the page's doc with room, and one Undo. */
  const keepMark = (on: Under, s: Stroke, now: number): { id: string; spill: Spill } | null => {
    const ref = on.ref;
    const id = newStrokeId(now);
    const pages = store.current.get(ref.path);
    const place = placeStroke(SPILLS.map(sp => pages?.get(pageDocId(ref.page, sp))?.strokes), strokeBytes(id, s), now);
    if (!place) { setInkNote(PAGE_FULL); return null; }
    // On the page at once, and nothing draws it again (`drawn`, `same`): so as it would be drawn with the rest, a shared layer's sign
    // and all. A page turned under the pen has other marks there: the page is drawn again instead. With a layer above this one,
    // the line lies over it only until the hand rests.
    const cv = onPaper(s) ? woRef.current : inkRef.current, xy = decodePts(s.pts), home = homeOf(ref.path);
    const here = !pages || inView(on, xy[0], xy[1]) === on, kind = LAYER_KINDS.find(k => LAYER_INK[k] === on.ink);
    if (cv && here) inRegion(cv, on, ctx => { drawMark(ctx, s, xy, on.ink, picOf, paperNow()); if (kind) drawLayerTag(ctx, kind, ...tagAt(s, xy)); });
    const twice = shown.current.filter(g => g.ref?.path === home?.path && g.ref?.page === ref.page).length > 1; // its copy beside it has the mark too, once the hand rests
    if (kind || twice || (home && ownRefs({ ...ref, path: home.path })[0]?.path !== ref.path)) { inkDue.current = true; inkRests(); }
    // And among the kept marks at once: the Hub's listener answers a moment later, and a redraw before then (marking opening after a
    // Pencil's first line, a page turned) would take the line off the screen until it did.
    if (pages) {
      const doc = pageDocId(ref.page, place.spill), was = pages.get(doc);
      store.current.set(ref.path, new Map(pages).set(doc, { ...was, sha256: ref.sha256, strokes: applyPatch(was?.strokes, { [id]: s }) }));
    }
    send(ref, place.spill, { [id]: s, ...Object.fromEntries(place.drop.map(d => [d, null])) }, ref.sha256, here);
    remember([{ path: ref.path, page: ref.page, spill: place.spill, patch: { [id]: { x: now } } }]);
    return { id, spill: place.spill };
  };
  // ── The Select tool (#reader-select; Grant 2026-12-18, "everything that is in Newzik"): a lasso or a tap takes marks; they
  // move, scale, take a colour or an opacity, and are copied, cut, pasted, duplicated or deleted, each with one Undo. ──
  /** A lasso or a drag is done: marks taken, or the marks held moved. */
  const finishSel = (g: Ink) => {
    putDown();
    const ref = g.on.ref, n = g.xy.length;
    if (g.sel?.move) {
      // A drag of the marks held: kept only if they are still the ones it took hold of.
      if (!held || g.sel.key !== heldKeyOf(held)) { paintInk(); return; }
      const [dx, dy] = keepDelta(held.list.map(h => h.s), g.on, g.xy[n - 2] - g.xy[0], g.xy[n - 1] - g.xy[1]);
      if (Math.hypot(dx, dy) * g.pxPerPt < MOVED_PX / 2) {
        paintInk();
        if (tool === 'tx' && held.list.length === 1 && held.list[0].s.tool === 'tx') typeAt(g.on, 0, 0, held.list[0]); // a tap on the words held changes them
        return;
      }
      change(held, s => ({ pts: moved(s, dx, dy).pts }));
      return;
    }
    const all = strokesOn(ref), xs = g.xy.filter((_, i) => !(i % 2)), ys = g.xy.filter((_, i) => i % 2);
    // A tap (the path stays inside a fingertip) takes the mark under it, the top one; a lasso the marks inside it.
    const tap = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) * g.pxPerPt < MOVED_PX;
    // A tap takes the newest mark under it, but ink before a picture: a picture lies under the ink (#reader-pictures).
    const under = tap ? [...all].reverse().filter(h => hitsStroke(h.s, g.xy[0], g.xy[1], (g.touch ? ERASER_PX : 6) / g.pxPerPt)) : [];
    const hit = under.find(h => h.s.tool !== 'im') ?? under[0];
    const ids = tap ? (hit ? [hit.id] : []) : lassoed(all.map(h => [h.id, h.s] as const), g.xy);
    const list = all.filter(h => ids.includes(h.id));
    const b = boxOf(list.map(h => h.s));
    setHeld(b ? { on: g.on, at: page, list, ...(tap ? {} : { loop: { xy: g.xy, b } }) } : null);
    setPickA(null);
    // Nothing under the tap, and something copied: Paste, right there (#reader-paste-here).
    setPasteAt(tap && !hit && hasClip ? { on: g.on, x: g.xy[0], y: g.xy[1], at: page } : null);
    paintInk();
  };
  /** One change to every picked mark, kept with one Undo: `fn` gives a mark's new fields (or null to leave it), and
   *  what they were is read back from the mark itself (an absent field comes back as removed). */
  const change = (p: Picked, fn: (s: Stroke) => Fields | null) => {
    const ref = p.on.ref, fwd = new Map<Spill, Record<string, Fields>>(), back = new Map<Spill, Record<string, Fields>>();
    for (const h of p.list) {
      const was = h.s as unknown as Record<string, string | number | undefined>, all = fn(h.s);
      // Only what differs: a scale that clamps to the same width, or a move stopped at the page's edge, writes nothing.
      const v = all && Object.fromEntries(Object.entries(all).filter(([k, f]) => (was[k] ?? null) !== f));
      if (!v || !Object.keys(v).length) continue;
      if (v.pts !== undefined) Object.assign(v, pairOf(h.s, v));
      (fwd.get(h.spill) ?? fwd.set(h.spill, {}).get(h.spill)!)[h.id] = v;
      (back.get(h.spill) ?? back.set(h.spill, {}).get(h.spill)!)[h.id] = Object.fromEntries(Object.keys(v).map(k => [k, was[k] ?? null]));
    }
    const step: UndoStep = [...fwd].map(([spill, patch]) => ({ path: ref.path, page: ref.page, spill, patch: back.get(spill) ?? {}, redo: patch }));
    for (const w of step) send(ref, w.spill, w.redo ?? {});
    if (step.length) remember(step);
    // A write is drawn by itself (`onOwn`); a change that wrote nothing still has lifted marks to put back.
    else paintInk();
  };
  /** New marks, held: not before their part's marks have first loaded. They are saved, but nothing can draw them again until then,
   *  so one that was lifted to be dragged went out of sight. */
  const holdable = (on: Under, list: Picked['list'], at = page): Picked | null => (list.length && store.current.has(on.ref.path) ? { on, at, list } : null);
  /** New marks, kept on `on`'s page with room (each placed after the ones before it), with ONE Undo for them all. */
  const keepMany = (on: Under, list: readonly Stroke[]): Picked['list'] => {
    const ref = on.ref, pages = store.current.get(ref.path);
    const docs = SPILLS.map(sp => ({ ...(pages?.get(pageDocId(ref.page, sp))?.strokes ?? {}) }) as Record<string, unknown>);
    const fwd = new Map<Spill, StrokePatch>(), back = new Map<Spill, StrokePatch>(), out: Picked['list'] = [];
    let now = stamp();
    for (const s0 of list) {
      const s: Stroke = { ...s0, t: now }, id = newStrokeId(now);
      const place = placeStroke(docs, strokeBytes(id, s), now);
      if (!place) { setInkNote(PAGE_FULL); break; }
      const doc = docs[SPILLS.indexOf(place.spill)], f = fwd.get(place.spill) ?? fwd.set(place.spill, {}).get(place.spill)!;
      for (const d of place.drop) { f[d] = null; delete doc[d]; }
      f[id] = s;
      doc[id] = s;
      (back.get(place.spill) ?? back.set(place.spill, {}).get(place.spill)!)[id] = { x: now };
      out.push({ id, spill: place.spill, s });
      now += 1;
    }
    for (const [spill, patch] of fwd) send(ref, spill, patch, ref.sha256);
    if (back.size) remember([...back].map(([spill, patch]) => ({ path: ref.path, page: ref.page, spill, patch })));
    return out;
  };
  /** Copy: what is picked, for Paste here or in another part. */
  const copyPicked = (p: Picked) => { keepClip(p.on, p.list.map(h => h.s)); setHasClip(true); setCopies(n => n + 1); setSaid('Copied'); };
  const deletePicked = (p: Picked) => {
    const now = stamp(), bySpill = new Map<Spill, StrokePatch>();
    for (const h of p.list) (bySpill.get(h.spill) ?? bySpill.set(h.spill, {}).get(h.spill)!)[h.id] = { x: now };
    for (const [spill, patch] of bySpill) send(p.on.ref, spill, patch);
    remember(unerase(p.on.ref, p.list.map(h => ({ id: h.id, spill: h.spill }))));
    setHeld(null);
  };
  /** Paste: round the place that was touched (`to`); from the keyboard, onto the page the picked marks are on, else the page in
   *  view, a little lower right each time on the page it came from. */
  const pastePicked = (to?: { on: Under; x: number; y: number }) => {
    // Onto the page the marks held are on, else the reader page itself (in a half turn, not the next page's top).
    const mine = marks ? pageRef(marks.parts, page) : null;
    const at = held && held.at === page ? null : shown.current.find(x => x.ref?.path === mine?.path && x.ref?.page === mine?.page) ?? shown.current.find(x => x.ref);
    const g = to ? to.on : held && held.at === page ? held.on : at?.ref ? under({ ...at, ref: at.ref }) : null;
    if (!g) return;
    // On a shared layer a mark is stored in black (the layer draws it in its own colour), as every other way of writing there;
    // and a picture is never put there: its bytes are in this person's own space, which nobody else reads (#reader-pictures).
    const from = fromClip(g, !!to), keep = g.ink ? from.filter(s => s.tool !== 'im') : from;
    if (keep.length < from.length) setInkNote(PICTURE_OWN);
    // Their middle where the finger was, and all of them in sight: this page may be cut another way than the one they were copied on.
    // From the keyboard they keep their own places, and are brought into sight only where none of them would be seen.
    const b = boxOf(keep), mx = b ? (b.x0 + b.x1) / 2 : 0, my = b ? (b.y0 + b.y1) / 2 : 0, { x, y } = to ?? { x: mx - clipSlide(g), y: my - clipSlide(g) };
    const deg = clipTurn(g), put = { dx: x - mx, dy: y - my, k: 1, deg, cx: x, cy: y }, parts = keep.map(partOf);
    // On a page that lies another way they are turned where they are, and kept on the paper: what is past its edge can never be picked up again.
    const { width, height } = g.paper ?? g.size, own = deg ? heldTo(parts, put, { l: 0, t: 0, r: width, b: height }, undefined, false) : put, there = deg ? keep.map(s => twisted(s, own)) : keep;
    const seen = !to && there.some(s => { const m = markBox(s), v = m && viewBox(g, m); return !!v && v.r > (g.x0 ?? 0) && v.l < (g.x1 ?? 1) && v.b > g.y0 && v.t < g.y1; });
    const t = b && !seen && heldOn(g, parts, put, false);
    const list = keepMany(g, (t ? keep.map(s => twisted(s, t)) : there).map(s => (g.ink ? { ...s, color: 'k' as const } : s)));
    setHeld(holdable(g, list));
    setPasteAt(null);
  };
  /** Two fingers on the marks held move, size and turn them (#reader-twist): drawn in hand, and their box with them. */
  const twistMove = (h: NonNullable<Extract<Gesture, { kind: 'pinch' }>['hold']>, m: Pt, n: Pt) => {
    const c = ptOn(h.on, m), d = ptOn(h.on, n);
    if (!held || heldKeyOf(held) !== h.key || !c || !d) return;
    const w = twist(h.a, h.b, c, d), t = heldOn(h.on, h.parts, { ...w, dx: w.dx + h.from[0], dy: w.dy + h.from[1] });
    if (!h.t) { liftedMany.current = new Set(held.list.map(x => x.id)); paintInk(); }
    h.t = t;
    setTwistNow(t);
    const cv = wiped(liveRef.current);
    if (cv) inRegion(cv, h.on, ctx => { for (const x of held.list) { const s = twisted(x.s, t); heldMark(ctx, s, s, pxOn(h.on), h.on.ink, picOf); } });
  };
  /** They are done: what they reached is kept, one write and one Undo; or dropped (`keep` false), and all is as it was. */
  const twistEnd = (g: Extract<Gesture, { kind: 'pinch' }>, keep: boolean) => {
    const h = g.hold, t = h?.t;
    if (h) g.hold = { ...h, key: 'gone', t: undefined }; // a finger still down must not zoom the page with what is left
    if (!h || !t) return;
    putDown();
    wiped(liveRef.current);
    // Turned, the line drawn round them would stand as it was: a plain box again.
    if (keep && held && heldKeyOf(held) === h.key) { if (t.deg) setHeld(was => was && { ...was, loop: undefined }); change(held, s => twistOf(s, t)); } else paintInk();
  };
  // ── Snippets and pictures (#reader-pictures, Newzik's page snippet and Insert picture) ──
  /** The page under the pen to put a picture on: the reader page itself (in a half turn, not the next page's top), on one's
   *  own copy. Null, with a word why, when there is none (a TACET page) or the pen is on a shared layer. */
  const pictureOn = (): Under | null => {
    const mine = marks ? pageRef(marks.parts, page) : null;
    const at = shown.current.find(x => x.ref?.path === mine?.path && x.ref?.page === mine?.page) ?? shown.current.find(x => x.ref);
    const g = at?.ref ? under({ ...at, ref: at.ref }) : null;
    if (g?.ink) setInkNote(PICTURE_OWN);
    return g && !g.ink ? g : null;
  };
  /** A snippet: the box dragged out on the printed page (not the marks on it) becomes a picture, kept on the device and on
   *  its way to Storage, and put on the Copy clipboard: Paste puts it on any page, of this part or another. */
  const takeSnippet = async (g: Ink) => {
    // Level with what is seen: on a turned page (#reader-straighten) the box holds what was dragged round, and the picture is upright in it.
    const [ax, ay, bx, by] = levelled(g.on, g.xy), x0 = Math.min(ax, bx), x1 = Math.max(ax, bx), y0 = Math.min(ay, by), y1 = Math.max(ay, by);
    if (!marks || !doc) return;
    if (g.on.ink) { setInkNote(PICTURE_OWN); return; }
    if (Math.min(x1 - x0, y1 - y0) * g.pxPerPt < MOVED_PX || Math.min(x1 - x0, y1 - y0) < MIN_PICTURE) { setInkNote(SNIP_SMALL); return; }
    // The reader page that shows this page of the part (in a book, the part's own page is somewhere in it).
    const n = Array.from({ length: pages }, (_, i) => i + 1).find(i => { const r = pageRef(marks.parts, i); return r?.path === homeOf(g.on.ref.path)?.path && r?.page === g.on.ref.page; });
    if (!n) return;
    setInkNote('');
    const c = document.createElement('canvas');
    try {
      const p = await doc.getPage(n);
      try {
        // Drawn afresh from the PDF at up to PICTURE_EDGE pixels on its long side, sharper than the screen's copy of it.
        const k = Math.min(PICTURE_EDGE / Math.max(x1 - x0, y1 - y0), 8);
        c.width = Math.max(1, Math.round((x1 - x0) * k));
        c.height = Math.max(1, Math.round((y1 - y0) * k));
        await p.render({ canvas: c, viewport: p.getViewport({ scale: k }), transform: levelTurn(g.on, x0, y0, k) }).promise;
      } finally { letGoUnlessHeld(p); }
      const up = makePicture(await savePicture(marks.ownerId, await toJpeg(c, c.width, c.height)), x0, y0, x1, y1, stamp());
      if (!up) return;
      const mx = (x0 + x1) / 2, my = (y0 + y1) / 2, [cx, cy] = levelled(g.on, [mx, my], true), s = twisted(up, { dx: cx - mx, dy: cy - my, k: 1, deg: -(g.on.r ?? 0), cx, cy });
      keepClip(g.on, [s]);
      setHasClip(true);
      if (marking.current) pick('sel');
      setInkNote(SNIPPED);
    } catch { setInkNote(PICTURE_FAILED); } finally { c.width = c.height = 0; }
  };
  /** The picture input (the device's own: camera, photo library or files). */
  const pictureInput = useRef<HTMLInputElement>(null);
  /** Still marking, for what ends after a wait: Done or concert mode meanwhile must not leave Select in the Pencil's hand. */
  const marking = useRef(draw);
  useEffect(() => { marking.current = draw; return () => { marking.current = false; }; }, [draw]); // nor is anyone once the reader is closed
  const keepNow = useRef(keepMany);
  useLayoutEffect(() => { keepNow.current = keepMany; });
  /** A picture from the camera or the photos, made small on the device. It waits, as what was copied does, and Paste puts it
   *  where the page is tapped (#reader-photo-place), on this page or another; then Select moves and sizes it. */
  const addPicture = async (file: File) => {
    const g = marks && pictureOn();
    if (!marks || !g) return;
    setInkNote('');
    let b: ImageBitmap | undefined;
    try {
      b = await createImageBitmap(file, { imageOrientation: 'from-image' });
      const id = await savePicture(marks.ownerId, await toJpeg(b, b.width, b.height));
      // Two fifths of the page wide, never more than three fifths of it tall.
      const W = g.size.width, H = (g.y1 - g.y0) * g.size.height, k = Math.min((W * 0.4) / b.width, (H * 0.6) / b.height);
      const w = b.width * k, h = b.height * k, [cx, cy] = pointAt(g, ((g.x0 ?? 0) + (g.x1 ?? 1)) / 2, (g.y0 + g.y1) / 2);
      const on = (c: number, size: number, most = Infinity) => Math.max(0, Math.min(c - size / 2, most - size)), x0 = on(cx, w, g.paper?.width), y0 = on(cy, h, g.paper?.height);
      const s = makePicture(id, x0, y0, x0 + w, y0 + h, stamp());
      if (!s) { setInkNote(PICTURE_FAILED); return; }
      // Marking ended while it was made small: on the page it goes, or it would be lost. As things stand now: its layer may
      // have been hidden meanwhile, which a write says and undoes.
      if (!marking.current) { keepNow.current(g, [s]); return; }
      keepClip(g, [s]);
      setHasClip(true);
      pick('sel');
      setHeld(null); // or a tap inside what is held is for that, and the picture waits on
      setInkNote(PHOTO_READY);
    } catch { setInkNote(PICTURE_FAILED); } finally { b?.close(); }
  };
  const duplicatePicked = (p: Picked) => {
    const list = keepMany(p.on, p.list.map(h => pasted(h.s, 12, 12, 0)));
    setHeld(holdable(p.on, list));
  };
  /** A colour for every picked mark: the highlighter's lighter shade on a highlight; never on white-out, nor on a shared
   *  layer, which draws in its own colour. */
  const recolourPicked = (p: Picked, ink: Color, hi: Color) => {
    if (!p.on.ink) change(p, s => (onPaper(s) ? null : { color: keptColor(s.tool, s.tool === 'hi' ? hi : ink) }));
  };
  /** The shapes card on the shape held (#reader-shapes): seen as it moves, kept once when let go, with one Undo. */
  const lookHeld = (p: Picked, v: Partial<Style>, done: boolean) => {
    const live = looking.current, all = { ...live, ...v };
    if (!Object.keys(all).length) return;
    // Pen lines only: something pasted while Shapes is in hand may be a picture or words.
    const fields = (s: Stroke): Fields | null => (s.tool !== 'pen' ? null : { ...(all.w === undefined ? {} : resized(s, all.w)),
      ...(all.c === undefined || p.on.ink ? {} : { color: keptColor(s.tool, all.c) }), ...(all.a === undefined ? {} : { a: keptAlpha(s.tool, all.a) ?? null }) });
    setLookNow({ v: all, done });
    if (done) {
      looking.current = null;
      liftedMany.current = new Set();
      wiped(liveRef.current);
      change(p, fields);
      return;
    }
    looking.current = all;
    if (!live) { liftedMany.current = new Set(p.list.map(h => h.id)); paintInk(); }
    const cv = wiped(liveRef.current);
    if (cv) inRegion(cv, p.on, ctx => { for (const h of p.list) { const s = { ...h.s, ...fields(h.s) } as Stroke; heldMark(ctx, s, s, pxOn(p.on), p.on.ink, picOf); } });
  };
  /** One choice in Safari's colour picker, which says each colour on the way: the same marks again within COLOR_MERGE_MS, the
   *  step under it the last colour's, are one Undo step back to the colour before it. Anything between (an Undo, another
   *  change) starts afresh. */
  const oneColour = (p: Picked, recolour: () => void) => {
    const key = heldKeyOf(p), at = performance.now(), was = lastRecolour.current, top = undo.current.at(-1);
    recolour();
    // The step this colour pushed, if it pushed one (nothing changed: none; the stack may be full, so not by length).
    const step = undo.current.at(-1) !== top ? undo.current.at(-1) : undefined;
    if (!step) return;
    const merged = was?.key === key && at - was.t < COLOR_MERGE_MS && undo.current.at(-2) === was.step ? mergeLastTwo() : undefined;
    lastRecolour.current = { key, t: at, step: merged ?? step };
  };
  const fadePicked = (p: Picked, a: number) => { setPickA(null); change(p, s => (s.tool === 'wo' ? null : { a: keptAlpha(s.tool, a) ?? null })); };
  /** A Pencil's line is never dropped: its lift is still on its way, or was lost, and it has landed again (#reader-fast-pen). */
  const endLine = (g: Ink, e: ReactPointerEvent) => end({ ...e, type: 'lostpointercapture', clientX: g.now[0], clientY: g.now[1], pointerId: g.id, pointerType: 'pen' });
  /** Nor its drag of a handle: kept where it had got to. True: there was one. */
  const endDrag = (e: ReactPointerEvent) => {
    const a = pulling.current, b = scaling.current, c = resizing.current, up = (id: number) => ({ ...e, type: 'pointerup', pointerId: id });
    if (a && !a.touch && held) pullUp(up(a.id), held);
    else if (b?.pen && held) pickUp(up(b.id), held);
    else if (c?.pen && chosen) handleUp(up(c.id), chosen);
    else return false;
    return true;
  };
  /** A Pencil's drag the system took back is kept too, as its line is. */
  const taken = (e: ReactPointerEvent) => (e.pointerType === 'pen' ? { ...e, type: 'pointerup' } : e);
  /** The Pencil has landed: the hand on the bar was a palm. It presses nothing when it lifts, and the tools stay where it left
   *  them (#reader-fast-pen). */
  const freeGrip = () => {
    for (const id of barHands.current.keys()) palms.current.add(id);
    barHands.current.clear();
    const grip = barDrag.current;
    if (!grip) return;
    barDrag.current = null;
    if (grip.moved) putBar(barPlace(grip.at, grip.size, grip.area));
  };
  /** A handle is taken: a finger's drag of another is let go, and a Pencil here is a Pencil in use, so the hand beside it is a palm,
   *  and what that hand was drawing is dropped. False: what the Pencil itself did last was kept first, which may have changed what
   *  this handle is on, so this touch does nothing more. */
  const takeHandle = (e: ReactPointerEvent): boolean => {
    if (pulling.current?.touch) dropPull();
    if (e.pointerType !== 'pen') return true;
    freeGrip();
    lastPen.current = e.timeStamp;
    if (!pencil) setPencil(true);
    const g = gesture.current;
    // The hand's, as in `down`: or its next move would zoom the page under the drag.
    if (g?.kind === 'pinch') { twistEnd(g, false); zoomAt(live.current); pointers.current.clear(); gesture.current = null; }
    if (g?.kind === 'ink' && g.touch) letGo(g, e.timeStamp);
    else if (g?.kind === 'ink') { endLine(g, e); return false; }
    return !endDrag(e);
  };
  /** A finger the handles leave to the page: a palm where a Pencil is used, or a second finger, which zooms. */
  const notMine = (e: ReactPointerEvent) => e.pointerType === 'touch' && (pencil || e.timeStamp - lastPen.current < PALM_MS || !!gesture.current);
  // ── The picked marks' handle: drag it away from their middle to make them larger, toward it to make them smaller ──
  const pickDown = (e: ReactPointerEvent, p: Picked) => {
    if (notMine(e)) return;
    e.stopPropagation();
    if (!takeHandle(e)) return;
    const pt = onPage(e, p.on), b = boxOf(p.list.map(h => h.s));
    if (!pt || !b) return;
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* the pointer is already gone */ }
    const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
    // The marks leave the ink only once the drag is real (past MOVED_PX): a tap or a jitter leaves them as they are.
    scaling.current = { id: e.pointerId, pen: e.pointerType === 'pen', d0: Math.max(4, Math.hypot(pt.x - cx, pt.y - cy)), cx, cy, k: 1, key: heldKeyOf(p), sx: e.clientX, sy: e.clientY, moved: false };
  };
  const pickMove = (e: ReactPointerEvent, p: Picked) => {
    const r = scaling.current, pt = onPage(e, p.on);
    if (!r || r.id !== e.pointerId || !pt) return;
    if (e.pointerType === 'pen') lastPen.current = e.timeStamp;
    if (!r.moved) {
      if (Math.hypot(e.clientX - r.sx, e.clientY - r.sy) < MOVED_PX) return;
      r.moved = true;
      liftedMany.current = new Set(p.list.map(h => h.id));
      paintInk();
    }
    const k = Math.min(Math.max(Math.hypot(pt.x - r.cx, pt.y - r.cy) / r.d0, 0.2), 5);
    r.k = k;
    setPickK(k);
    const cv = wiped(liveRef.current);
    if (cv) inRegion(cv, p.on, ctx => { for (const h of p.list) heldMark(ctx, h.s, scaled(h.s, k, r.cx, r.cy), pt.pxPerPt, p.on.ink, picOf); });
  };
  const pickUp = (e: ReactPointerEvent, p: Picked) => {
    const r = scaling.current;
    if (!r || r.id !== e.pointerId) return;
    scaling.current = null;
    if (e.pointerType === 'pen') lastPen.current = e.timeStamp;
    liftedMany.current = new Set();
    wiped(liveRef.current);
    setPickK(null);
    // The scale the drag reached (never the last render's), and only for the marks it began on.
    if (e.type === 'pointerup' && r.key === heldKeyOf(p) && Math.abs(r.k - 1) > 0.01) change(p, s => scaled(s, r.k, r.cx, r.cy));
    else paintInk();
  };
  // ── A held shape's own handles (#reader-shapes, Newzik's): an end of a line, arrow, bracket or slur, or a side or corner of a
  // box. The other end, or the opposite side, stays put, and the line keeps its thickness ──
  /** The shape made again with its handle `i` at (x, y); null where it would be too short to be one. */
  const pulled = (s: Stroke, f: Found, i: number, x: number, y: number) => ('ends' in f ? pullEnd(s, f, i as 0 | 1, x, y) : { pts: pullSide(f, GRIPS[i], x, y).pts });
  const pullDown = (e: ReactPointerEvent, p: Picked, f: Found) => {
    if (notMine(e)) return;
    // Their touch areas overlap on a small shape: the nearest one is taken. Select drags the shape itself from between them, so
    // there they reach less far when they are close.
    const all = [...e.currentTarget.parentElement!.children] as HTMLElement[], at = all.map(b => { const r = b.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2] as const; });
    const gap = Math.min(...at.flatMap(([ax, ay], j) => at.slice(j + 1).map(([bx, by]) => Math.hypot(bx - ax, by - ay))));
    const hit = all[nearest(at, e.clientX, e.clientY, tool === 'sel' ? Math.min(22, gap / 3) : 22)];
    if (!hit) return;
    e.stopPropagation();
    if (!takeHandle(e)) return;
    const pt = onPage(e, p.on), i = Number(hit.dataset.i), g = GRIPS[i];
    if (!pt) return;
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* the pointer is already gone */ }
    const [x, y] = 'ends' in f ? [f.ends[2 * i], f.ends[2 * i + 1]] : [((1 - g[0]) * f.box.x0 + (1 + g[0]) * f.box.x1) / 2, ((1 - g[1]) * f.box.y0 + (1 + g[1]) * f.box.y1) / 2];
    // It keeps its distance from where it was taken hold of (the stamp's rule), so a drag never jumps it to the finger.
    pulling.current = { id: e.pointerId, touch: e.pointerType === 'touch', i, n: all.length, f, key: heldKeyOf(p), pts: p.list[0].s.pts, x0: x, y0: y, x, y, dx: x - pt.x, dy: y - pt.y, sx: e.clientX, sy: e.clientY, moved: false };
  };
  const pullMove = (e: ReactPointerEvent, p: Picked) => {
    const r = pulling.current, pt = onPage(e, p.on);
    if (!r || r.id !== e.pointerId || !pt) return;
    if (e.pointerType === 'pen') lastPen.current = e.timeStamp;
    // A tap, a Pencil's pressure or a fingertip's jitter is not a drag; the shape leaves the ink only once it is one.
    if (!r.moved) {
      if (Math.hypot(e.clientX - r.sx, e.clientY - r.sy) < MOVED_PX) return;
      r.moved = true;
      liftedMany.current = new Set(p.list.map(h => h.id));
      paintInk();
    }
    // It stays on the part of the page in view, or where it was if it began outside it (half a page, a crop).
    const [x, y] = heldPt(p.on, pt.x + r.dx, pt.y + r.dy, [r.x0, r.y0]);
    const h = p.list[0], to = pulled(h.s, r.f, r.i, x, y);
    // Too short to be a shape: it stays as it last was.
    if (to) {
      Object.assign(r, { x, y });
      setPullPts(to.pts);
      const cv = wiped(liveRef.current);
      if (cv) inRegion(cv, p.on, ctx => heldMark(ctx, h.s, to, pt.pxPerPt, p.on.ink));
    }
    const centre = e.pointerType !== 'mouse' && 'ends' in r.f ? toScreen(p.on, r.x, r.y) : null;
    if (centre) showLoupe(centre, [e.clientX, e.clientY]);
  };
  /** The drag of a handle is over: the glass and the shape in hand go. */
  const endPull = () => {
    pulling.current = null;
    liftedMany.current = new Set();
    wiped(liveRef.current);
    noLoupe();
    setPullPts(null);
  };
  /** A finger's drag of a handle is let go, the shape as it was: the Pencil or another finger came down. */
  const dropPull = () => { endPull(); paintInk(); };
  const pullUp = (e: ReactPointerEvent, p: Picked) => {
    const r = pulling.current;
    if (!r || r.id !== e.pointerId) return;
    if (e.pointerType === 'pen') lastPen.current = e.timeStamp;
    endPull();
    // Where the drag reached, for the shape it began on; a tap moves nothing.
    if (e.type === 'pointerup' && r.moved && r.key === heldKeyOf(p)) change(p, s => pulled(s, r.f, r.i, r.x, r.y));
    else paintInk();
  };
  // The keyboard: after the Select tool's actions, which it reaches.
  const onKey = useEffectEvent((e: KeyboardEvent) => {
    window.clearTimeout(tapTimer.current);
    if (placing || cropping || arranging) return; // Jump, Crop and Rearrange have their own keys, and the page under them stays
    if (concert) {
      // Every key a pedal sends turns, and nothing else does anything. One
      // press is one page: a held pedal's repeats are ignored, and so is a
      // second press the same way inside PEDAL_MS (a bounce). A press the
      // other way is never held back.
      const by = pedalBy(rs.pedal, e.key);
      if (!by) return;
      // Tabbed onto the lock or Unlock, Space and Enter press it (a pedal sends no Tab).
      if ((e.key === ' ' || e.key === 'Enter') && e.target instanceof Element && e.target.closest('button')) return;
      e.preventDefault();
      if (e.repeat || (by === lastPedal.current.by && e.timeStamp - lastPedal.current.t < PEDAL_MS)) return;
      lastPedal.current = { by, t: e.timeStamp };
      step(by);
      return;
    }
    // Cmd/Ctrl+P prints the part itself, not the screen.
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'p') { e.preventDefault(); if (!viewOnly) void hand(printOrShare); return; }
    // In a box to type in, Cmd/Ctrl+Z is the box's own.
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && WRITES && marks && !(e.target instanceof Element && e.target.closest('input:not([type="range"], [type="color"], [type="checkbox"], [type="radio"]), textarea, [contenteditable]'))) { e.preventDefault(); if (e.shiftKey) redoLast(); else undoLast(); return; }
    // The Select tool's keys, on a keyboard (#reader-select): Delete, and Cmd/Ctrl with C, X, V and D. Never in a box to type in.
    // A shape held after it is drawn takes them too. The arrows always turn the page: a pedal sends those.
    if (draw && (tool === 'sel' || tool === 'sh' || tool === 'tx') && WRITES && marks && !(e.target instanceof Element && e.target.closest('input, textarea, select'))) {
      const h = held && held.at === page ? held : null, k = e.key.toLowerCase(), mod = e.metaKey || e.ctrlKey;
      if (h && (e.key === 'Delete' || e.key === 'Backspace')) { e.preventDefault(); deletePicked(h); return; }
      if (mod && k === 'c' && h) { e.preventDefault(); copyPicked(h); return; }
      if (mod && k === 'x' && h) { e.preventDefault(); copyPicked(h); deletePicked(h); return; }
      if (mod && k === 'v' && hasClip) { e.preventDefault(); if (!e.repeat) pastePicked(); return; }
      if (mod && k === 'd' && h) { e.preventDefault(); if (!e.repeat) duplicatePicked(h); return; }
    }
    // One key a tool, while marking (#reader-trash): P, H, E, S, T, L (shapes), W, V (select). Not with a modifier, not while typing.
    if (draw && WRITES && marks && !e.metaKey && !e.ctrlKey && !e.altKey && !e.repeat && !(e.target instanceof Element && e.target.closest('input, textarea, select, [contenteditable]'))) {
      // A letter key by its letter. A letter of another script (Cyrillic, Greek...) by where it sits (`KeyP` and so on);
      // never punctuation or a Latin letter with a mark, which sit where letters do on Dvorak, Colemak or BÉPO.
      const t = KEY_TOOL[/^[a-z]$/i.test(e.key) ? e.key.toLowerCase() : /^\p{L}$/u.test(e.key) && !/\p{Script=Latin}/u.test(e.key) && e.code.startsWith('Key') ? e.code.slice(3).toLowerCase() : ''];
      if (t) { e.preventDefault(); setSheet(null); setTray(false); setPenPick(at => (at === OFF_BAR ? -1 : at)); pick(t); return; }
    }
    // Space on a focused button presses that button. Not on Close: focus
    // starts there, and a page-turn pedal that sends Space must never shut the part.
    // Nor on a colour box a touch left with the keyboard; someone who came to it by keyboard opens it with Space.
    if (e.key === ' ' && e.target instanceof Element && e.target !== closeRef.current && !e.target.matches('input[type="color"]:not(:focus-visible)') && e.target.closest('button, a, input, select, textarea, summary')) return;
    // In a list or a box to type in (the metronome's beats), the arrows are that control's own. A colour box has no use for them.
    if (e.target instanceof Element && e.target.closest('select, input:not([type="color"]), textarea')) return;
    // Up and Down too: some pedals send those (the stage check counts them).
    // While marking, the tools stay (#reader-turn-marking) and an open panel of theirs goes: it would lie over the new page.
    const by = e.key === 'Enter' ? 0 : pedalBy(rs.pedal, e.key);
    if (by) { e.preventDefault(); if (draw) { setSheet(null); setTray(false); } step(by); }
    else if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); if (draw) { setSheet(null); setTray(false); } turnTo(e.key === 'Home' ? 1 : pages); }
  });
  useEffect(() => {
    const listen = (e: KeyboardEvent) => onKey(e);
    window.addEventListener('keydown', listen);
    return () => window.removeEventListener('keydown', listen);
  }, []);
  /** A stamp put down: kept, remembered among the last used, and chosen, so its handle shows. */
  const putStamp = (on: Under, g: Glyph, x: number, y: number, now: number) => {
    const s = newStamp(on, g, x, y, now), kept = keepMark(on, s, now);
    usedStamp(g);
    if (kept) choose({ ...kept, on, s, at: page });
  };
  /** The chosen stamp at a new size: kept, with one Undo. New ones keep their own size (the tray's "New" slider): an Undo
   *  here must leave nothing else changed. */
  const resizeChosen = (c: Chosen, w: number) => {
    const to = clampWidth('st', w);
    setChosenW(null);
    lifted.current = null;
    if (to === c.s.w) { paintInk(); return; }
    const ref = c.on.ref;
    send(ref, c.spill, { [c.id]: { w: to } });
    remember([{ path: ref.path, page: ref.page, spill: c.spill, patch: { [c.id]: { w: c.s.w } }, redo: { [c.id]: { w: to } } }]);
    setChosen({ ...c, s: { ...c.s, w: to } });
  };
  /** The chosen stamp erased, with its Undo. */
  const eraseChosen = (c: Chosen) => {
    const ref = c.on.ref;
    send(ref, c.spill, { [c.id]: { x: stamp() } });
    remember(unerase(ref, [{ id: c.id, spill: c.spill }]));
    choose(null);
  };
  // ── The chosen stamp's handle: drag it away from the stamp's middle to make it larger, toward it to make it smaller ──
  const handleDown = (e: ReactPointerEvent, c: Chosen) => {
    // A hand where a Pencil is used (a palm resting by the stamp it just put down) is the page's to read, never a size.
    if (notMine(e)) return;
    e.stopPropagation();
    if (!takeHandle(e)) return;
    const p = onPage(e, c.on), xy = decodePts(c.s.pts);
    if (!p) return;
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* the pointer is already gone */ }
    resizing.current = { id: e.pointerId, pen: e.pointerType === 'pen', sid: c.id, w0: c.s.w, d0: Math.max(4, Math.hypot(p.x - xy[0], p.y - xy[1])), w: c.s.w, sx: e.clientX, sy: e.clientY, moved: false };
  };
  const handleMove = (e: ReactPointerEvent, c: Chosen) => {
    const r = resizing.current, p = onPage(e, c.on), xy = decodePts(c.s.pts);
    if (!r || r.id !== e.pointerId || r.sid !== c.id || !p) return;
    if (e.pointerType === 'pen') lastPen.current = e.timeStamp;
    // A tap sizes nothing, as on the other handles; the stamp leaves the ink only once the drag is real.
    if (!r.moved) {
      if (Math.hypot(e.clientX - r.sx, e.clientY - r.sy) < MOVED_PX) return;
      r.moved = true;
      lifted.current = c.id;
      paintInk();
    }
    const w = clampWidth('st', (r.w0 * Math.hypot(p.x - xy[0], p.y - xy[1])) / r.d0);
    r.w = w;
    setChosenW(w);
    const cv = wiped(liveRef.current);
    if (cv) inRegion(cv, c.on, ctx => drawStroke(ctx, { ...c.s, w }, xy, c.on.ink));
  };
  const handleUp = (e: ReactPointerEvent, c: Chosen) => {
    const r = resizing.current;
    if (!r || r.id !== e.pointerId) return;
    resizing.current = null;
    if (e.pointerType === 'pen') lastPen.current = e.timeStamp;
    wiped(liveRef.current);
    // The size the drag reached (never the last render's), and only for the stamp it began on.
    if (e.type === 'pointerup' && r.sid === c.id && r.w !== r.w0) resizeChosen(c, r.w);
    else { setChosenW(null); lifted.current = null; paintInk(); }
  };
  /** Typed words as they are kept: broken where the box broke them, and brought whole into sight, smaller where they are taller
   *  than the page. */
  const laidText = (on: Under, s: Stroke): Stroke => {
    // Its own canvas where the reader is already gone (Back while typing), or the line would be kept unbroken.
    const ctx = (liveRef.current ?? document.createElement('canvas')).getContext('2d'), [x, y] = decodePts(s.pts);
    if (ctx) ctx.font = `${s.w}px Helvetica, Arial, sans-serif`;
    const long = (l: string) => ctx?.measureText(l).width ?? 0, laid = ctx ? wrapWords(s.s ?? '', textRoom(on, x, y, s.r), long) : s.s;
    // Never a letter dropped for a line break: then they stay as typed.
    const words = laid && laid.length <= MAX_TEXT ? laid : s.s, out = { ...s, s: words }, part = partOf(out);
    // As wide as they are drawn: the guess a mark's box is made of is wider, and would push them from where they were typed.
    if (ctx) {
      const half = Math.max(...(words ?? '').split('\n').map(long)) / 2, [dx, dy] = spun(1, 0, s.r ?? 0);
      if ((s.r ?? 0) % 180) { part.h = half; part.xy[1] = y + dy * half; } else { part.w = half; part.xy[0] = x + dx * half; }
    }
    const { dx, dy, k } = heldOn(on, [part], { dx: 0, dy: 0, k: 1, deg: 0, cx: 0, cy: 0 }, false);
    // Smaller letters make fewer lines, so by the root of it, and then point by point.
    const less = clampWidth('tx', Math.min(s.w - 1, Math.ceil(s.w * Math.sqrt(k))));
    if (k < 0.999 && less < s.w) return laidText(on, { ...s, w: less });
    return dx || dy ? { ...out, pts: moved(out, dx, dy).pts } : out;
  };
  /** Typed words already on the page, changed (#reader-text-edit): the words, their size and colour, only what differs and in one
   *  Undo; blank or unchanged changes nothing (the eraser takes words away). */
  const editText = ({ on, old, look }: Typing, value: string): { id: string; spill: Spill; s: Stroke } | null => {
    if (!old) return null;
    const now = makeText(value, 'k', 0, 0, 0)?.s;
    if (!now) return old;
    const s = { ...old.s, ...(look?.c ? { color: keptColor('tx', look.c) } : {}) }, w = look?.w ?? s.w;
    const next = now === s.s && w === s.w ? s : laidText(on, { ...s, s: now, w });
    change({ on, at: page, list: [old] }, () => ({ s: next.s ?? null, w: next.w, color: next.color, pts: next.pts }));
    return { ...old, s: next };
  };
  /** Words are typed on the page itself, where they will stand (#reader-page-text). Put up within the touch (flushSync), or an
   *  iPad shows no keyboard. The words already there are off the page while they are changed. */
  const typeAt = (on: Under, x: number, y: number, old?: Typing['old']) => {
    const [ox, oy] = old ? decodePts(old.s.pts) : [x, y];
    typing.current = { on, x: ox, y: oy, ...(old ? { r: old.s.r } : stands(on)), value: old?.s.s ?? '', ...(old ? { old } : {}) };
    if (old) { liftedMany.current = new Set([old.id]); paintInk(); }
    flushSync(() => { setHeld(null); setTyped(typing.current); });
  };
  /** The typing ends, however it ends: the words are kept (`keep`) in the look Text has now, and held, so they can be moved,
   *  sized and coloured. Words wiped away change nothing: the eraser and Delete take words away. */
  const typeEnd = (keep: boolean, hold = true) => {
    const t = typing.current;
    if (!t) return;
    typing.current = null;
    setTyped(null);
    if (t.old) { putDown(); paintInk(); }
    if (!keep) return;
    const now = stamp(), typed = t.old ? null : makeText(t.value, colorOn(t.on, 'tx'), t.x, t.y, now, styles.tx.w, styles.tx.a), s = typed && laidText(t.on, { ...typed, ...(t.r ? { r: t.r } : {}) }), at = s && keepMark(t.on, s, now);
    const kept = s && at ? { ...at, s } : editText(t, t.value);
    if (kept && hold) setHeld(holdable(t.on, [kept]));
  };
  // A turn, another tool, Done, concert mode or the part closed: what was typed is kept. So is it when the Hub goes out of
  // sight, which on an iPad may be the last that is heard of it.
  const typeEnds = useRef(typeEnd);
  useLayoutEffect(() => { typeEnds.current = typeEnd; });
  useEffect(() => () => typeEnds.current(true, false), [page, tool, draw, concert]);
  useEffect(() => {
    const away = () => { if (document.hidden) typeEnds.current(true); };
    document.addEventListener('visibilitychange', away);
    return () => document.removeEventListener('visibilitychange', away);
  }, []);
  /** The stroke is done: thinned and kept. A stamp is put down: a new one kept, or a moved one's place written.
   *  True: a line was kept (what a Pencil outside marking draws, and what then opens it). */
  const commit = (g: Ink): boolean | void => {
    const { tool } = g;
    if (g.rub) return;
    if (g.sel) { finishSel(g); return; }
    window.clearTimeout(holdTimer.current);
    if (g.shape) {
      const sh = shapeOn(g.on, g.shape, colorOn(g.on, 'sh'), g.xy, stamp(), styles.sh.w, styles.sh.a);
      const kept = sh && keepMark(g.on, sh, sh.t);
      // It stays held, so the card changes it. A tap draws nothing and lets it go, unless all it did was shut the card (a palm may
      // have shut it just before the Pencil landed, or after).
      if (kept) setHeld(holdable(g.on, [{ ...kept, s: sh }]));
      else if (g.t0 - cardShut.current > (g.touch ? 0 : PALM_MS)) setHeld(null);
      return;
    }
    if (g.snip) { void takeSnippet(g); return; }
    const ref = g.on.ref;
    const now = stamp();
    if (!g.put) {
      // Text: a tap (not a drag) on words already there changes them (#reader-text-edit), the topmost if two overlap;
      // a fingertip reaches a little round them, as it does a stamp.
      let far = 0;
      for (let i = 2; i < g.xy.length; i += 2) far = Math.max(far, Math.hypot(g.xy[i] - g.xy[0], g.xy[i + 1] - g.xy[1]));
      const tap = far < MOVED_PX / g.pxPerPt;
      const words = tool === 'tx' && tap ? strokesOn(ref).filter(h => h.s.tool === 'tx' && hitsStroke(h.s, g.xy[0], g.xy[1], (g.touch ? ERASER_PX / 2 : 1) / g.pxPerPt)).pop() : undefined;
      if (tool === 'tx') { typeAt(g.on, g.xy[0], g.xy[1], words); return; }
      const s = tool !== 'erase' && tool !== 'sel' && tool !== 'sh' && tool !== 'snip' && tool !== 'st' ? makeStroke(tool, colorOn(g.on, tool), g.xy, now, styles[tool].w, styles[tool].a, !g.snap) : null;
      // A line made a clean shape keeps its corners (`k`), as Shapes' do.
      return !!s && !!keepMark(g.on, g.snap?.k ? { ...s, k: 1 } : s, now);
    }
    const [x, y] = putAt(g);
    const d = g.put.grab;
    if (!d) { putStamp(g.on, glyph, x, y, now); return; }
    const pts = encodePts([x, y]), was = decodePts(d.s.pts);
    // A touch on a stamp that barely moved it is not a move: it stays put (chosen, so its handle shows), and Undo keeps its step.
    if (pts === d.s.pts || Math.hypot(x - was[0], y - was[1]) < MOVED_PX / 2 / g.pxPerPt) { paintInk(); choose({ id: d.id, spill: d.spill, on: g.on, s: d.s, at: page }); return; }
    // Where it now is, at once (the kept ink was drawn without it while it was held).
    if (inkRef.current) inRegion(inkRef.current, g.on, ctx => drawStroke(ctx, d.s, [x, y], g.on.ink));
    send(ref, d.spill, { [d.id]: { pts } });
    remember([{ path: ref.path, page: ref.page, spill: d.spill, patch: { [d.id]: { pts: d.s.pts } }, redo: { [d.id]: { pts } } }]);
    choose({ id: d.id, spill: d.spill, on: g.on, s: { ...d.s, pts }, at: page });
  };
  // ── Stamps out of the tray: press one, drag it over the page, let go ──
  /** The page point under a pointer that is over the page itself, not the tray or the bars. */
  const trayPoint = (e: ReactPointerEvent) => {
    const a = panel.current && freeRoom(panel.current)?.getBoundingClientRect(), t = e.currentTarget.closest('.dir-part-reader-tray')?.getBoundingClientRect();
    const inside = (r?: DOMRect | null) => !!r && e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
    // Nor the marking tools, where they lie over the page (#reader-toolbar): a stamp let go there would hide under them.
    const p = inside(a) && !inside(t) && !inside(barRef.current?.getBoundingClientRect()) ? onPage(e) : null;
    return p?.g.ref ? { on: under({ ...p.g, ref: p.g.ref }), x: p.x, y: p.y } : null;
  };
  const trayDown = (e: ReactPointerEvent, g: Glyph) => {
    justPut.current = false;
    // Where a Pencil is used a finger does not write, from the tray either: its tap still picks the stamp.
    if (e.pointerType === 'touch' && pencil) return;
    trayDrag.current = g;
    if (e.pointerType === 'pen') lastPen.current = e.timeStamp;
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* the pointer is already gone */ }
  };
  const trayMove = (e: ReactPointerEvent) => {
    const g = trayDrag.current;
    if (!g) return;
    // The hand that holds the Pencil is still a palm while the Pencil carries a stamp.
    if (e.pointerType === 'pen') lastPen.current = e.timeStamp;
    const p = trayPoint(e), c = wiped(liveRef.current);
    if (p && c) inRegion(c, p.on, ctx => drawStroke(ctx, { ...inkOf('st'), ...stands(p.on), g, w: sizeFor(g) }, [p.x, p.y], p.on.ink));
  };
  const trayEnd = (e: ReactPointerEvent) => {
    const g = trayDrag.current;
    if (!g) return;
    trayDrag.current = null;
    if (e.pointerType === 'pen') lastPen.current = e.timeStamp;
    wiped(liveRef.current);
    const p = e.type === 'pointerup' ? trayPoint(e) : null;
    const now = stamp();
    justPut.current = !!p;
    if (p) putStamp(p.on, g, p.x, p.y, now);
  };

  /** Pinched smaller than it fits, the page gives a little round the fingers and springs back as they let go (#reader-pinch-small),
   *  as in Newzik. Only a look: the page is laid out at 1, and any new touch finds it there. None for reduced motion. */
  const shrink = (z: number, at: Pt) => {
    const el = canvasRef.current?.parentElement, a = areaRef.current;
    if (!el || !a) return;
    if (z >= 1 || !moves()) { if (el.style.transform) stopGlide(el); return; }
    if (!el.style.transform) { const r = el.getBoundingClientRect(), o = a.getBoundingClientRect(); el.style.transformOrigin = `${at.x + o.left - r.left}px ${at.y + o.top - r.top}px`; }
    el.style.transform = `scale(${pinchedTo(z)})`;
  };
  const springBack = () => { const el = canvasRef.current?.parentElement; if (el?.style.transform) { el.setAttribute('data-glide', ''); el.style.transform = ''; } };

  const down = (e: ReactPointerEvent, stage: Element = e.currentTarget) => {
    const pen = e.pointerType === 'pen';
    stopGlide(canvasRef.current?.parentElement ?? null); // a page on its way back is where it rests, or a line would go beside the pen
    // Button 5 is a pen's eraser end.
    if ((e.button !== 0 && !(pen && e.button === 5)) || !doc) return;
    // Automatic turns: a touch on the page stops them, and does nothing else; nor do the other fingers of that touch.
    if (auto) { setAuto(false); hushed.current = true; return; }
    if (hushed.current) return;
    // Words are being typed: a touch beside them is the end of that, and nothing more.
    if (typing.current) { typeEnd(true); hushed.current = true; return; }
    // A new touch, or the Pencil, while two fingers had the marks held: they stay as they were.
    if (gesture.current?.kind === 'pinch' && (pen || e.isPrimary)) twistEnd(gesture.current, false);
    // A second pointer on the page while a stamp is carried out of the tray: the stamp is dropped, and this touch does nothing.
    if (trayDrag.current) { trayDrag.current = null; wiped(liveRef.current); return; }
    // Nor while the marking tools are being moved (#reader-toolbar): a palm or another finger on the page does nothing.
    // A hand that has lain still on the bar for a while only holds the device: the page answers, and that hand moves nothing any more.
    // Not the Pencil, nor a finger on the grip: those are there to move the tools.
    const onTools = barDrag.current;
    if (onTools && !pen && (onTools.moved || e.timeStamp - onTools.t0 < PALM_MS || ((onTools.pen || onTools.by.matches('.dir-part-reader-grip')) && onTools.by.hasPointerCapture(onTools.id)))) return;
    if (pen) freeGrip(); else { barDrag.current = null; restHands(); }
    // Nor a finger while they slide: one that reached for them and missed leaves no mark. The Pencil always writes.
    if (!pen && barRef.current?.hasAttribute('data-glide')) { hushed.current = true; return; }
    // A second finger while the first pulls a shape's handle: the pull is let go, and neither does anything more. The page never saw
    // the first, so alone the second would read as a swipe and turn it. The round handles go on, and the second finger does nothing (a
    // first finger is never a second one, even if a drag's end was lost).
    const pulls = pulling.current?.touch;
    if (pulls) dropPull();
    // What is held has just changed under it: with Select in hand, this touch would be judged by where it was.
    else if (pen && endDrag(e) && tool === 'sel') return;
    if (!pen && (pulls || (!e.isPrimary && (scaling.current || resizing.current)))) { hushed.current = true; return; }
    const was = gesture.current;
    const touch = e.pointerType === 'touch', spot = (e.target as Element).closest<HTMLElement>('.spot-on'), dot = !!(e.target as Element).closest('.dir-part-reader-split-dot');
    /** This pen writes here. Outside marking that is the player's setting (#reader-pencil); switched off, the pen is a finger. */
    const inks = pen && !!(WRITES && marks && ready) && (draw || rs.direct);
    // Only a pen that writes makes a finger a palm: one that turns pages changes nothing of what fingers do.
    if (pen) { lastPen.current = e.timeStamp; if (inks && !pencil) setPencil(true); }
    // While a pen moves the page, the hand that holds it does nothing.
    if (touch && was?.kind === 'one' && was.pen) return;
    // The half turn's line is in hand (#reader-half-split): another finger, or the palm, does nothing. The Pencil, or a new touch where the lift was lost, puts it back.
    if (was?.kind === 'one' && was.line) { if (touch && !e.isPrimary) return; splitGrip.current?.back(); gesture.current = null; if (line) lineMoves(line.at, e.timeStamp); } // at once: what this pen writes on is read next
    // Concert mode: one finger at a time, and a finger only ever turns. The Pencil still writes.
    if (concert && e.pointerType === 'touch' && !e.isPrimary) return;
    // Who writes and who moves the page is pointerRole (markings.ts, Grant's rules 1 to 4): the Pencil always
    // writes; while marking one finger writes until a Pencil has been on the page; two fingers move, zoom or turn.
    // A touch that is not the primary one has another down with it.
    const { role, drop } = pointerRole(e.pointerType, touch && !e.isPrimary ? 2 : 1, pencil || inks, draw && !concert,
      was?.kind === 'ink' ? (was.touch ? 'touch' : 'pen') : undefined);
    const writes = !!(WRITES && marks && ready) && role === 'ink' && (!pen || inks);
    // A finger's stroke is let go unkept, with no dot or line left, when another finger or the Pencil comes down;
    // and what a new stroke takes over keeps its due: an erase its Undo.
    if (was?.kind === 'ink' && (drop || writes)) { if (was.touch) letGo(was, e.timeStamp); else endLine(was, e); }
    if (writes) {
      scroller.stop(); // the page stays still under a pen
      // ...and a pinch its zoom, with the page kept where it is under the pen.
      if (was?.kind === 'pinch') zoomAt(live.current, undefined, true, false);
      pointers.current.clear();
      try { stage.setPointerCapture(e.pointerId); } catch { /* the pointer is already gone */ }
      if (startInk(e)) {
        if (e.pointerType === 'touch') pointers.current.set(e.pointerId, local(e));
        // A Pencil's tap on a spot presses it, and its line from there is a line, as on a bar (`onBar`).
        const g = gesture.current;
        if (spot && g?.kind === 'ink' && !g.rub) g.over = spot; // a pen's eraser end has rubbed already, and needs its Undo
        return;
      }
      gesture.current = null;
      // Off the page or on a TACET page nothing is written: the Pencil does
      // nothing there, and a finger moves, pinches and turns as it always does.
      if (pen && !spot) return; // a spot may hang over the paper's edge
    }
    // White beside a page, where no page is (under a shallow top half, beside the last page of a pair): it looks like paper, so one
    // finger that would write there turns nothing.
    const c = writes && !spot && !onPage(e) ? canvasRef.current?.getBoundingClientRect() : undefined, bare = !!c && e.clientX >= c.left && e.clientX < c.right && e.clientY >= c.top && e.clientY < c.bottom;
    // Settings → Annotations → Turn pages with fingers off: once a Pencil is in use, a finger outside Mark does nothing.
    if (!rs.fingers && pencil && touch && !draw && !spot && !dot) return;
    // The hand that holds the Pencil is not a tap, a swipe or a pinch.
    if (role === 'none' || (touch && e.timeStamp - lastPen.current < PALM_MS)) return;
    // A pen that moves the page takes over from two fingers: they keep their zoom.
    if (pen && was?.kind === 'pinch') zoomAt(live.current);
    // The first finger of a new touch (or the mouse) starts afresh.
    if (e.isPrimary) pointers.current.clear();
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* the pointer is already gone */ }
    const p = local(e);
    pointers.current.set(e.pointerId, p);
    const a = areaRef.current;
    if (pointers.current.size > 1) scroller.stop();
    const scroll = { left: a?.scrollLeft ?? 0, top: a?.scrollTop ?? 0 };
    if (pointers.current.size === 1) {
      gesture.current = { kind: 'one', at: p, t: e.timeStamp, ...scroll, moved: false, pen, spot, tapOnly: bare || ((!!spot || dot) && (pen ? inks : !rs.fingers && pencil && !draw)), line: dot ? false : undefined };
    } else if (pointers.current.size === 2) {
      // A second finger while one draws: the stroke was let go above, and the two pinch.
      const [m, n] = [...pointers.current.values()];
      gesture.current = { kind: 'pinch', d0: dist(m, n) || 1, z0: live.current, m0: mid(m, n), m1: mid(m, n), ...scroll, t: e.timeStamp,
        n: 2, from: new Map(pointers.current), far: was?.kind === 'one' ? was.moved : was?.kind === 'ink' && Math.hypot(was.xy[was.xy.length - 2] - was.xy[0], was.xy[was.xy.length - 1] - was.xy[1]) * was.pxPerPt > MOVED_PX,
        t0: was?.kind === 'one' ? was.t : was?.kind === 'ink' ? was.t0 : -Infinity };
      // Both on the marks held: those are what they move, size and turn. Anywhere else, the page.
      const at = [m, n].map(q => held && draw && !concert && ptOn(held.on, q)), px = held ? pxOn(held.on) : 0;
      // The first finger may have moved them already: the second joins it there, and the move goes on as part of this.
      const from: [number, number] = held && was?.kind === 'ink' && was.sel?.move && was.sel.key === heldKeyOf(held) ? keepDelta(held.list.map(h => h.s), was.on, was.xy[was.xy.length - 2] - was.xy[0], was.xy[was.xy.length - 1] - was.xy[1]) : [0, 0];
      if (held && px && at[0] && at[1] && at.every(q => q && inHeld(held.on.ref, { x: q[0] - from[0], y: q[1] - from[1] }, ERASER_PX / px, TWIST_ROOM / px))) {
        gesture.current.hold = { key: heldKeyOf(held), on: held.on, a: at[0], b: at[1], from, parts: held.list.map(h => partOf(h.s)) };
        if (gesture.current.far) twistMove(gesture.current.hold, m, n);
      }
      lastTap.current = null;
      window.clearTimeout(barsTimer.current);
    } else if (gesture.current?.kind === 'pinch') {
      // A third finger: the first two still move and zoom the page. All down together and up again, it is a tap (`tapped`).
      const g = gesture.current;
      g.n = Math.max(g.n, pointers.current.size);
      g.t = e.timeStamp;
      g.from.set(e.pointerId, p);
    }
  };
  /** Two or three fingers tapped the page (#reader-taps), the first down at `t0`, the last up at `t`. Two: the marking tools
   *  open at once, or shut, for whoever has the Mark button; twice while marking is Undo (#reader-trash), so shutting waits
   *  to see whether a second tap comes, and any touch or key meanwhile calls it off. Twice to begin with only opens them. Three: Crop, wherever its row is in the
   *  menu. Undo alone in the standalone reader, whose launch is on hold: no new ways in there yet. */
  const tapped = (n: number, t0: number, t: number) => {
    const twice = t0 - lastTwoTap.current < TWO_TAP_MS;
    lastTwoTap.current = 0;
    if (n === 3 && onPart && !__ORG_STANDALONE__) { if (draw) toggleMark(); else panel.current?.focus({ preventScroll: true }); openCrop(); return; }
    if (n !== 2 || !(WRITES && marks && ready)) return;
    if (draw && t0 - openTap.current < OPEN_TWICE_MS && lastInk.current < openTap.current) return;
    if (draw && twice) { undoLast(); return; }
    if (draw) lastTwoTap.current = t;
    if (__ORG_STANDALONE__) return;
    if (draw) { tapTimer.current = window.setTimeout(() => toggleMark(), TWO_TAP_MS); return; }
    openTap.current = t;
    // Once a Pencil has been on the page two touches can be a resting hand, and the next line must not erase: they open on what writes.
    toggleMark(pencil);
    passThrough(TWO_TAP_MS);
  };
  /** Hold still to straighten (#reader-shapes): each time the pen comes to rest the clock starts again; HOLD_MS later, still
   *  there, the line becomes straight from where it began, and follows the pointer as a straight line until it lifts. */
  const holdWatch = (ink: Ink) => {
    const n = ink.xy.length, x = ink.xy[n - 2], y = ink.xy[n - 1];
    if (ink.still && Math.hypot(x - ink.still.x, y - ink.still.y) * ink.pxPerPt <= MOVED_PX / 2) return;
    ink.still = { x, y };
    window.clearTimeout(holdTimer.current);
    const settle = () => {
      const at = ink.still;
      if (gesture.current !== ink || ink.straight || ink.snap || !at) return;
      // A drawn box, circle, triangle, hairpin, accent or slur is made clean (#reader-snap); anything else straightens.
      const got = snapOn(ink.on, ink.xy, (3 * MOVED_PX) / ink.pxPerPt);
      if (!got) return;
      if (got.kind === 'shape') { ink.snap = got; ink.xy = got.pts.slice(); }
      else if (Math.hypot(at.x - ink.xy[0], at.y - ink.xy[1]) * ink.pxPerPt < 3 * MOVED_PX) return;
      else { ink.straight = true; ink.xy = [ink.xy[0], ink.xy[1], at.x, at.y]; }
      paintLive(ink);
    };
    // The clock runs out twice, the second time a moment later: where the page was busy, the pen's moves are still waiting
    // behind the first, and a line that never stopped was made straight. Any of them starts it again (#reader-fast-pen).
    // The second wait running out late itself means the page was busy again: once more.
    const late = () => {
      const due = performance.now() + LATE_MS;
      holdTimer.current = window.setTimeout(() => { if (gesture.current === ink && performance.now() - due > LATE_MS / 5) late(); else settle(); }, LATE_MS);
    };
    holdTimer.current = window.setTimeout(late, HOLD_MS);
  };
  const move = (e: ReactPointerEvent) => {
    const ink = gesture.current;
    if (ink?.kind === 'ink') {
      if (e.pointerId !== ink.id) return;
      if (e.pointerType === 'pen') lastPen.current = e.timeStamp;
      if (ink.touch) pointers.current.set(e.pointerId, local(e));
      ink.now = [e.clientX, e.clientY];
      // Every sample the screen took since the last event, where the browser
      // gives them (Safari from 18.2); else the event itself.
      const native = e.nativeEvent;
      const all = typeof native.getCoalescedEvents === 'function' ? native.getCoalescedEvents() : [], last = all.at(-1);
      // Not the samples of another touch: with a palm down, Safari can hand the Pencil's event the palm's (#reader-pen-lag).
      const ours = !last || Math.hypot(last.clientX - e.clientX, last.clientY - e.clientY) < STRAY_PX, samples = ours ? all : [];
      const [fromX, fromY] = ink.xy.slice(-2);
      // The precise eraser's writes for all of this event's samples, sent once a page doc after them.
      const rubbed = new Map<Spill, StrokePatch>();
      for (const ev of samples.length ? samples : [native]) {
        const p = onPage(ev, ink.on);
        if (!p) continue;
        ink.xy.push(p.x, p.y);
        if ((ink.put || ink.shape) && ev.pointerType !== 'mouse') ink.at = [ev.clientX, ev.clientY];
        if (ink.rub) eraseAt(ink, p.x, p.y, rubbed);
      }
      if (rubbed.size) flushRub(ink, rubbed);
      // A line made a clean shape stays as it is; a shape, and a line already straightened, keep only where they began and
      // where the pointer is.
      if (ink.snap) ink.xy = ink.snap.pts.slice();
      else if (ink.shape || ink.straight || ink.snip) ink.xy = [ink.xy[0], ink.xy[1], ...ink.xy.slice(-2)];
      // Hold to straighten is the pen's and the highlighter's: not white-out (it is laid as it goes), text or stamps.
      else if (!ink.rub && !ink.put && !ink.sel && (ink.tool === 'pen' || ink.tool === 'hi')) holdWatch(ink);
      // Where the browser expects the pen next, where it says (Safari from 18.2), is drawn ahead of the tip and never kept
      // (#reader-pen-lag, `aheadOf`). Only a plain pen or highlighter line is (as paintLive draws it), and never in concert
      // mode. For the pen test (#pen-test), what this line was sent, and what drawing it cost, is counted.
      const plain = !ink.rub && !ink.put && !ink.sel && !ink.shape && !ink.straight && !ink.snap && (ink.tool === 'pen' || ink.tool === 'hi');
      const step = [ink.xy[ink.xy.length - 2] - fromX, ink.xy[ink.xy.length - 1] - fromY] as const;
      ink.guess = (lookAhead || !penTest) && !concert && plain && ours && ink.step && typeof native.getPredictedEvents === 'function'
        ? aheadOf(ink.xy, step, ink.step, native.getPredictedEvents().flatMap(ev => { const p = onPage(ev, ink.on); return p ? [p.x, p.y] : []; }), AHEAD_PX / ink.pxPerPt) : undefined;
      ink.step = step;
      ink.came = tick();
      const t = tally.current;
      liveSoon();
      t.n += samples.length || 1; t.events++; t.t1 = e.timeStamp;
      if (ink.guess?.length) t.ahead = Math.max(t.ahead, Math.hypot(ink.guess[ink.guess.length - 2] - ink.xy[ink.xy.length - 2], ink.guess[ink.guess.length - 1] - ink.xy[ink.xy.length - 1]) * ink.pxPerPt);
      return;
    }
    if (!pointers.current.has(e.pointerId)) return;
    const p = local(e);
    pointers.current.set(e.pointerId, p);
    const g = gesture.current;
    const a = areaRef.current;
    if (!g || !a) return;
    if (g.kind === 'pinch') {
      if (dist(g.from.get(e.pointerId) ?? p, p) > MOVED_PX) g.far = true;
      // The two that began it, whichever others come and go: a third finger's lift must not make the page jump.
      const [m, n] = [...g.from.keys()].slice(0, 2).map(id => pointers.current.get(id));
      if (g.hold) { if (g.far && m && n) twistMove(g.hold, m, n); return; }
      if (m && n) { const z = g.z0 * dist(m, n) / g.d0; g.m1 = mid(m, n); lay(Math.min(Math.max(z, 1), MAX_ZOOM), g.z0, g, g.m0, g.m1); shrink(g.far ? z : 1, g.m1); }
      return;
    }
    if (g.kind !== 'one') return;
    const dx = p.x - g.at.x, dy = p.y - g.at.y;
    if (!g.moved && Math.hypot(dx, dy) > MOVED_PX) { g.moved = true; g.line = g.line === false && !!splitGrip.current && Math.abs(dy) > Math.abs(dx); }
    if (g.line) { splitGrip.current?.drag(dy, e.timeStamp); return; }
    // A drag moves whatever does not fit: a zoomed page, or one read by scrolling down.
    // A drag takes a gliding page from where it is now; a tap lets it glide on, and counts from where it is going.
    // So too one that a pedal moved since this finger last did, or landed before it first moved.
    if (g.moved && !g.tapOnly && (scroller.stop() || a.scrollTop !== (g.put ?? g.top))) g.top = a.scrollTop + dy;
    if (g.moved && !g.tapOnly) { a.scrollLeft = g.left - dx; a.scrollTop = g.top - dy; g.put = a.scrollTop; }
  };
  /** The shapes card shuts at a touch on the page. A drag of the hand that writes draws at once; a tap draws no shape, so it only
   *  shuts the card. The hand that holds the Pencil does nothing else with that touch, nor does any touch on a page arrow (as
   *  with every panel) or where nothing can be written (beside the paper, a TACET page): it would turn the page. */
  const shutCard = (e: ReactPointerEvent) => {
    if (tool !== 'sh' || !tray) return;
    cardShut.current = e.timeStamp;
    setTray(false);
    if ((e.pointerType === 'touch' && pencil) || (e.target as Element).closest('.dir-part-reader-arrow') || !onPage(e)?.g.ref) { e.stopPropagation(); hushed.current = true; }
  };
  /** Pointer down on a bar while the page is held under it (#reader-pencil). True: it is not the bar's. The Pencil's goes to the
   *  page as a line, and its lift says whether it was a tap on the bar after all (`end`). A hand that rests where the bars
   *  come presses nothing. */
  const onBar = (e: ReactPointerEvent): boolean => {
    const t = e.target as Element, kit = !!t.closest('.dir-part-reader-arrow') || !!kitRef.current?.contains(t);
    // A page arrow lies on the music for good: while marking, a Pencil's line that begins on one is a line, however marking began
    // (#reader-fast-pen). A tap on it always turns the page: it is where a page ends, and the turn comes right after the last mark.
    const arrow = e.pointerType === 'pen' && !!t.closest('.dir-part-reader-arrow');
    if (!(still.current || arrow) || !draw || sheet || (duoRef.current?.contains(t) && !t.closest('.dir-part-reader-arrow'))) return false;
    if (kitRef.current?.contains(t) && !barRef.current?.contains(t)) return false;
    if (e.pointerType === 'touch') { if (e.timeStamp - penOpened.current >= PALM_MS) return false; palms.current.add(e.pointerId); return true; }
    const ago = e.timeStamp - lastInk.current, stage = canvasRef.current?.closest('.dir-part-reader-stage');
    if (e.pointerType !== 'pen' || e.button !== 0 || (tool !== 'pen' && tool !== 'hi') || (!arrow && ago > (kit ? PALM_MS : WRITING_MS)) || !stage || !onPage(e)?.g.ref) return false;
    down(e, stage);
    const g = gesture.current;
    if (g?.kind !== 'ink' || g.id !== e.pointerId) return false;
    g.over = t.closest<HTMLElement>('button, a');
    g.quick = !arrow && ago < TWO_TAP_MS && dist(inkAt.current, { x: e.clientX, y: e.clientY }) < NEAR_PX;
    return true;
  };
  /** A pointer lifts, is cancelled, or the page loses hold of it: only a lift taps or swipes. */
  const end = (e: ReactPointerEvent) => {
    // Every lift on the page stamps the time, a touch the page took no part in too (one that shut a panel, stopped
    // automatic turns, or was a palm), so the side buttons' click that follows it never turns (`press`).
    if (e.type === 'pointerup') lastUp.current = e.timeStamp;
    const ink = gesture.current;
    if (ink?.kind === 'ink') {
      if (e.pointerId !== ink.id) return;
      // Where it lifted is part of the line: of a quick flick the page may hear nothing between the two ends (#reader-fast-pen).
      const up = e.type === 'pointerup' ? onPage(e, ink.on) : null;
      if (up && (up.x !== ink.xy[ink.xy.length - 2] || up.y !== ink.xy[ink.xy.length - 1])) move(e);
      pointers.current.delete(e.pointerId);
      gesture.current = null;
      const small = !!ink.over?.isConnected && ink.xy.every((v, i) => Math.abs(v - ink.xy[i % 2]) * ink.pxPerPt <= MOVED_PX);
      if (ink.over !== undefined) {
        swallow.current = true;
        // A tap on a button of the bar (`onBar`) presses it, and leaves no dot. One taken for the next dot is put right by
        // the second tap on the same spot. Where there is no button, a dot is a dot.
        const again = small && dotOn.current?.over === ink.over && dotOn.current.step === undo.current.at(-1) && dist(inkAt.current, { x: e.clientX, y: e.clientY }) <= 2 * MOVED_PX;
        if (small && (!ink.quick || again)) {
          clearLive();
          lastPen.current = e.timeStamp;
          dotOn.current = null;
          inkAt.current = { x: -Infinity, y: -Infinity };
          if (!draw) letSettle();
          if (e.type === 'pointerup') { if (again) undoLast(); ink.over?.click(); }
          return;
        }
      }
      lastUp.current = lastInk.current = e.timeStamp;
      inkAt.current = { x: e.clientX, y: e.clientY };
      if (e.pointerType === 'pen') {
        lastPen.current = e.timeStamp;
      }
      clearLive();
      if (penTest) { const said = penRate(tally.current); if (said) setPenStat(said); }
      { const back = eraseUndo(ink); if (back.length) remember(back); }
      tipDone(); // not as the pen lands: where the note takes room, the page would move under it
      lifted.current = null;
      // A finger the system took back was a palm; a Pencil keeps what it drew.
      if (e.type === 'pointerup' || !ink.touch) {
        const kept = commit(ink);
        dotOn.current = kept && small && ink.over ? { over: ink.over, step: undo.current.at(-1) } : null;
        // The Pencil's first line outside marking is kept, and marking begins (#reader-pencil): after the line, so the bar's
        // coming cannot touch it, and with its Undo. Never in concert mode.
        if (kept && e.pointerType === 'pen' && !draw && !concert && !__ORG_STANDALONE__) { toggleMark(true); penOpened.current = e.timeStamp; palms.current = new Set(touches.current); }
        else if (!draw) letSettle();
      }
      else if (ink.put?.grab || ink.sel?.move) { putDown(); paintInk(); }
      return;
    }
    // The lift is a move first: of a quick flick of the line the page may hear nothing between.
    if (ink?.kind === 'one' && ink.line !== undefined && e.type === 'pointerup') move(e);
    if (!pointers.current.delete(e.pointerId)) return;
    const g = gesture.current;
    if (g?.kind === 'pinch') {
      // The pinch keeps the gesture until every finger is up: one left down neither moves nor taps.
      if (e.type !== 'pointerup') g.far = true;
      if (pointers.current.size <= 1 || e.type !== 'pointerup') twistEnd(g, e.type === 'pointerup');
      if (pointers.current.size === 1) {
        const dx = g.m1.x - g.m0.x;
        // A tap of two or three fingers (#reader-taps, #reader-trash): all down together (within TAP_MS), up again within
        // TAP_MS, none moved, no zoom, and no Pencil just before (a palm). Judged at the last lift.
        g.still = !g.far && g.t - g.t0 < TAP_MS && e.timeStamp - g.t < TAP_MS
          && Math.abs(live.current / g.z0 - 1) < 0.05 && e.timeStamp - lastPen.current >= PALM_MS;
        if (g.still) lay(g.z0, g.z0, g, g.m0, g.m0); else zoomAt(live.current);
        springBack();
        // Two fingers swept sideways on a page that was not zoomed and did not zoom: a turn, as one finger's swipe is.
        if (e.type === 'pointerup' && g.z0 === 1 && clampZoom(live.current) === 1 && Math.abs(dx) > SWIPE_PX && Math.abs(dx) > Math.abs(g.m1.y - g.m0.y)) { stopGlide(canvasRef.current?.parentElement ?? null); turn(dx < 0 ? 1 : -1, 'top'); }
      }
      if (!pointers.current.size) {
        gesture.current = null;
        if (g.still && !g.far && e.timeStamp - g.t < TAP_MS) tapped(g.n, g.t0, e.timeStamp);
        else lastTwoTap.current = 0;
      }
      return;
    }
    gesture.current = null;
    if (g?.kind === 'one' && g.line) { if (e.type === 'pointerup') splitGrip.current?.drop(); else splitGrip.current?.back(); return; }
    if (g?.kind !== 'one' || e.type !== 'pointerup') return;
    const p = local(e);
    const dx = p.x - g.at.x, dy = p.y - g.at.y;
    // A finger pulls up or down a page that was held as marking began (`still`): it goes clear of the bars. A hand that only
    // slid a little while it rested does not move it.
    if (still.current && Math.abs(dy) > SWIPE_PX && Math.abs(dy) > Math.abs(dx)) { letSettle(); fitPage(); return; }
    // Where a Pencil is used, a hand resting on the glass is a finger too:
    // only a short touch, with no Pencil down just before, turns or zooms.
    const held = e.timeStamp - g.t;
    const hand = pencil && e.pointerType === 'touch' ? handTurns(e.timeStamp - lastPen.current, held, g.moved) : undefined;
    if (hand === null) return;
    if (g.tapOnly && (g.moved || !g.spot)) return;
    // Swipes turn only while the page is not zoomed.
    if (!zoomed && Math.abs(dx) > SWIPE_PX && Math.abs(dx) > Math.abs(dy)) {
      turn(dx < 0 ? 1 : -1, 'top');
      return;
    }
    // In concert mode a tap that slid a little is still a tap; where a Pencil
    // is used it must be short and nearly still (a clean tap), decided here, on the lift.
    if (hand ? hand !== 'tap' : g.moved && !concert) return;
    // On a spot on the music (#reader-jumps): that is what it presses, and nothing of the page.
    if (g.spot) { lastTap.current = null; g.spot.click(); return; }
    // A tap on the left or right quarter (SIDE_ZONE) turns, while not zoomed. Read here, by
    // where it lands: under the page's hold the click may not reach the side
    // buttons, which stay for the keyboard and screen readers (`press`).
    const w = areaRef.current?.clientWidth ?? 0;
    // In concert mode the whole page turns: a wide strip on the left goes back, the rest goes on.
    const by = zoomed ? 0 : concert ? (p.x < w * BACK_ZONE ? -1 : 1) : p.x < w * SIDE_ZONE ? -1 : p.x > w * (1 - SIDE_ZONE) ? 1 : 0;
    if (by) { lastTap.current = null; step(by); return; }
    // Double tap: in the middle half, zoom in there; zoomed, anywhere fits the page again.
    const last = lastTap.current;
    if (last && e.timeStamp - last.t < DOUBLE_TAP_MS && dist(last.at, p) < 30) {
      lastTap.current = null;
      window.clearTimeout(barsTimer.current);
      zoomAt(zoomed ? 1 : 2, p);
    } else {
      lastTap.current = { t: e.timeStamp, at: p };
      // One tap on the middle of the page shows or hides the bars (#reader-bars), once it is clear it was not the first
      // of a double tap. Not while marking or in concert mode; zoomed, a tap only brings hidden bars back.
      if (!draw && !concert && (!zoomed || barsOff) && e.timeStamp - openedAt.current > CLICK_AFTER_OPEN_MS) { window.clearTimeout(barsTimer.current); barsTimer.current = window.setTimeout(() => flipBars(!zoomed), DOUBLE_TAP_MS); }
    }
  };
  // The side buttons, pressed by a key or a screen reader. A click that
  // follows a finger or the mouse lifting is that tap, which `end` has read.
  const press = (e: React.MouseEvent, by: 1 | -1) => { if (e.timeStamp - lastUp.current > CLICK_AFTER_UP_MS) step(by); };
  /** The visible page arrows (#reader-arrows): one step, unless there is nowhere to go. */
  const hold = (e: ReactPointerEvent) => e.stopPropagation();
  const arrow = (e: React.MouseEvent, by: 1 | -1) => {
    if (e.detail && hushed.current) return;
    const a = areaRef.current;
    const room = !!a && scroller.left(by, { top: a.scrollTop, max: a.scrollHeight - a.clientHeight }) > 1;
    if (room || (by < 0 ? page > 1 || halfOn : lastOn < pages)) step(by);
  };

  // Bookmarks (#reader-bookmarks): each open part's own, at their pages of what is open (a concert book runs its parts on).
  const here = marks ? pageRef(marks.parts, page) : null;
  /** The half turn's line may be moved here: this part's lines are in hand (one saved over a list not read yet would lose the rest). */
  const mayLine = !!here && !__ORG_STANDALONE__ && linesKnown.has(here.path);
  /** The piece of the player's own library on this page, by its id: it may carry a recording (#reader-longtail). */
  const ownPiece = partHere && isLibraryPath(partHere) ? partHere.slice(partHere.lastIndexOf('/') + 1) : '';
  const samePage = (a: number, b: number) => { const x = marks && pageRef(marks.parts, a), y = marks && pageRef(marks.parts, b); return !!x && !!y && x.path === y.path && x.page === y.page; };
  const bookmarks = useMemo(() => (marks ? placedBookmarks(marks.parts, pages, prefs) : []), [marks, pages, prefs]);
  // Pieces (#book-pieces): a book of two pieces or more lists where each begins, whatever page it is on, and says which one this page is in.
  const piecesOn = pieces.length > 1;
  /** A concert book's information page, before its first piece (#concert-front): no piece, no part, so it is page 1 of 1. */
  const front = (pieces[0]?.at ?? 1) - 1, onFront = page <= front;
  // Every piece with a page on screen is current: a two-page view can show the end of one and the start of the next.
  const fromPiece = pieceAt(pieces, page), toPiece = pieceAt(pieces, lastOn);
  // Only as one of them begins: a pedal that ends finger drawing and goes to the next piece does both in one press.
  const busy = [recording, draw, concert, cropping || !!placing || !!arranging, toolBox === 'takes'].map(Number).join('');
  const wasBusy = useRef(busy);
  useEffect(() => {
    if ([...busy].some((b, i) => b > wasBusy.current[i])) callOff();
    wasBusy.current = busy;
  }, [busy]);
  useEffect(() => { const t = trip; return () => { t.current++; }; }, []);
  const travel = (s: SetlistRow) => s.here && going ? callOff : s.open && (() => {
    if (recording) { setInkNote(STOP_FIRST); return; }
    // A finished take's card goes with this part, and what it says with it. The dim stops a tap; a pedal it does not.
    // Nothing kept: it is said there alone, too.
    const ended = panel.current?.querySelector('.dir-part-reader-changes-at:not([data-closing]) .dir-reader-rec:is([data-phase="took"], [data-phase="none"]:has([role="alert"]))');
    if (ended) { setInkNote(ended.getAttribute('data-phase') === 'took' ? SAVE_FIRST : CLOSE_FIRST); return; }
    // A second tap on what is on its way waits for it. The lit row, where they are, calls it off.
    if (going?.title === s.title) return;
    const id = ++trip.current;
    setInkNote('');
    setGoing({ id, title: s.title });
    setSaid(`Opening ${s.title}`);
    void Promise.resolve(s.open?.(() => trip.current === id && gesture.current?.kind !== 'ink')).catch(() => 'That part did not open. Try again.').then(bad => {
      setGoing(g => (g?.id === id ? null : g));
      if (bad && trip.current === id) setInkNote(bad);
    });
  });
  // The Setlist (#reader-setlist; Grant, 2026-12-19: "a setlist view that will show the entire setlist in the order of the
  // program"): a book's pieces, each to its first page (a TACET page says so), or a single part's program, each to its part.
  const setRows: { no?: number; title: string; by?: string; composer?: string; mark?: string; here: boolean; go?: () => void }[] = piecesOn
    ? pieces.map((p, i) => ({ no: p.no, title: p.title, composer: p.composer, mark: postedMarks && !pageRef(postedMarks.parts, postedPieces[i].at) ? 'Tacet' : undefined, here: i >= fromPiece && i <= toPiece, go: () => turnTo(p.at) }))
    : setlist.length > 1 ? setlist.map(s => ({ no: s.no, title: s.title, by: s.by, composer: s.composer, mark: s.mark, here: !!s.here, go: travel(s) })) : [];
  const setlistOn = setRows.length > 1;
  // The Rehearsal panel's own file, fetched as the music opens: the hall may have no signal by the time it is wanted.
  const rehearses = !!rehearsal;
  useEffect(() => { if (!__ORG_STANDALONE__ && rehearses) void import('../personnel/RehearsalPanel').catch(() => {}); }, [rehearses]);
  const partRows = parts.length > 1 ? parts.map(s => ({ title: s.title, here: !!s.here, go: travel(s) })) : [];
  /** The title is a button (#reader-title) once there is another part or piece to go to. */
  const titled = setlistOn || partRows.length > 0;
  const hereRow = setRows.findIndex(r => r.here);
  /** The piece before or after the one on the page that has something to open. */
  const stepRow = (by: -1 | 1) => { for (let i = hereRow + by; i >= 0 && i < setRows.length; i += by) if (setRows[i].go) return setRows[i]; return undefined; };
  const prevRow = stepRow(-1), nextRow = stepRow(1);
  useEffect(() => { nextGo.current = nextRow?.go; });
  // Page numbers are the piece's own (Grant, 2026-12-20): in a book, "page 3 of 11" is the current piece's, never the whole book's.
  const pc = piecesOn || front ? fromPiece : -1;
  const pFirst = pc >= 0 ? pieces[pc].at : 1;
  /** What to look for on YouTube: a book of one piece is named by its piece, not "all my music". */
  const tubePiece = pieces[Math.max(pc, 0)] ?? setlist.find(r => r.here);
  /** Whose recordings, and of which piece: with a score to study too (`sounds`). */
  const heard = marks ? { owner: marks.ownerId, piece: pieceKeyOf(partHere), title: pc >= 0 ? pieces[pc].title : title }
    : sounds && { owner: sounds.owner, piece: pieceKeyOf(sounds.path), title: sounds.title };
  const pCount = pc >= 0 ? (pieces[pc + 1]?.at ?? pages + 1) - pFirst : front || pages;
  /** The piece a page is in, for the bookmarks' numbers and the card's arrows (#reader-bookmarks). */
  const pieceOf = (at: number) => {
    const i = piecesOn || front ? pieceAt(pieces, at) : -1, first = i >= 0 ? pieces[i].at : 1;
    return { first, count: i >= 0 ? (pieces[i + 1]?.at ?? pages + 1) - first : pages, title: piecesOn ? pieces[i]?.title : undefined };
  };
  /** A bookmark made, changed, moved or (no name) taken off: saved with the part its page is in, and said when it was not. */
  const saveBookmark = (to: number, name: string, colour?: string, from?: number) => {
    const got = marks ? putBookmark(marks.parts, path => listToBuildOn(bmSent.current.get(path), prefs.get(path)?.bm ?? []), to, name, colour, from) : null;
    if (got === 'full') return `This part has ${MAX_BOOKMARKS} bookmarks, the most it keeps. Take one off first.`;
    if (got === 'other') return 'A bookmark stays with its own part. Make a new one on this page instead.';
    if (!got) return BOOKMARK_LOST;
    if (!bmKnown.has(got.path)) return 'Your saved bookmarks have not loaded yet. Open this part once with internet, then add one.';
    bmSent.current.set(got.path, asSent(got.bm));
    // A note on the page lies under the panel: shut it, so the words are seen.
    savePrefs(got.path, { bm: got.bm }, () => { bmSent.current.delete(got.path); setSheet(null); setInkNote(BOOKMARK_LOST); panel.current?.focus({ preventScroll: true }); });
    return undefined;
  };
  /** Crop (#reader-crop), once this part's crops are in hand: a list saved over one not read yet would lose what it held. */
  function openCrop() {
    if (!onPart) return;
    if (recording) { setInkNote(STOP_FIRST); return; } // it would lie over Stop, and three fingers open it from the page
    if (cropsKnown.has(onPart)) { setAuto(false); stillPage(); setCropping(true); }
    else setInkNote('Your saved crops have not loaded yet. Open this part once with internet, then crop it.');
  }
  /** A page for the Crop screen: null where nothing can be kept, a page with no part of its own or one whose crops are not in hand. */
  const cropOf = (n: number): CropPage | null => {
    const ref = marks && pageRef(marks.parts, n), span = ref && marks.parts.find(p => p.path === ref.path && n >= p.start && n < p.start + p.count);
    if (!span || !cropsKnown.has(ref.path)) return null;
    const had = prefs.get(ref.path) ?? NO_PREFS, whole = spanOf(ref.path)!, crop = cropFor(had, ref.page);
    // As the page stands for the eye; kept as it is posted (`keepCrops`).
    return { path: ref.path, p: ref.page, count: countOf(whole), crop: crop && turnedBox(crop, quarterAt(n)), trim: had.trim, no: whole.start + ref.page - postedFirst(whole.start + ref.page - 1) };
  };
  /** The posted page the piece on posted page `n` begins on. */
  const postedFirst = (n: number) => (piecesOn || front ? postedPieces[pieceAt(postedPieces, n)]?.at ?? 1 : 1);
  /** Each part's crops made from its settings as they are now, and one that was refused is said: they were set by hand. */
  const keepCrops = (changes: CropChange[], at: number) => {
    const asKept = (path: string, p: number, c: PartCrop | null) => c && turnedBox(c, 360 - (order?.rows.find(r => r.path === path && r.raw === spanOf(path)!.start + p - 1)?.q ?? 0));
    for (const c of changes) savePrefs(c.path, packCrops(prefs.get(c.path) ?? NO_PREFS, new Map([...c.pages].map(([p, crop]) => [p, asKept(c.path, p, crop)])), c.count), () => setInkNote('Your crop was not saved. Open Crop and try again.'));
    setCropping(false);
    if (changes.length) setSaid('Crop saved');
    if (at < page || at > lastOn) turnTo(at);
  };
  /** Not kept: the page is drawn as it was, and the finger that had the line has nothing now (the next page's line is not its). */
  const lineBack = () => { setLineDrops(n => n + 1); if (gesture.current?.kind === 'one' && gesture.current.line) gesture.current = null; };
  /** Let go: kept for this page, or for every page of the part. */
  const lineSet = (at: number, all = false) => {
    setLineDrops(n => n + 1);
    const ref = marks && pageRef(marks.parts, page);
    if (!ref || !line) return;
    setLine({ ...line, at });
    savePrefs(ref.path, { hs: withSplit(prefs.get(ref.path)?.hs ?? [], all ? 0 : ref.page, splitAt(at, line.cut, line.tall), quarterAt(page)) }, () => setInkNote('Your half turn line was not saved. Move it again.'));
    if (at === 1) setSaid('No half turn on this page');
    else if (all) setSaid('Half turn here on every page');
  };
  const goTo = () => flushSync(() => setQuestion({ to: 'page', here: `${onPart}|${page}` }));
  /** What the reader is asking (#reader-ask). It was asked of one page, or for a Send one part: gone from there, as an automatic
   *  turn can take it while the box is open, the question goes. */
  if (question && question.here !== (question.to === 'send' ? onPart : `${onPart}|${page}`)) setQuestion(null);
  const answer = (typed: string) => {
    const a = question;
    setQuestion(null);
    if (!a) return;
    if (a.to === 'send') void sendLayer(typed, a.say);
    else if (a.to === 'clear') clearMarks(a.every, a.of);
    else if (a.to === 'mine') clearPage(a.ref, true);
    else {
      const n = Number(typed);
      if (Number.isInteger(n) && n >= 1) turnTo(pFirst + Math.min(n, pCount) - 1);
    }
  };
  // Spots on the music (#reader-jumps). They are the part's own (prefs.btn), at its own pages: here is where those are now.
  const spotsOf = (path: string): readonly Spot[] => prefs.get(path)?.btn ?? [];
  /** Where a part lies in what is open, as posted. One that is in a book twice: the copy on screen. */
  const spanOf = (path: string) => { const at = rawOf(order, page); return postedMarks?.parts.find(p => p.path === path && at >= p.start && at < p.start + p.count) ?? postedMarks?.parts.find(p => p.path === path); };
  /** Added to a page of a part that begins on reader page `start` to say it: the pages of a piece are counted through its parts, as the page number does (#book-pieces). */
  const plusOf = (start: number) => start - (piecesOn || front ? pieces[pieceAt(pieces, start)]?.at ?? start : 1);
  const pressSpot = (s: Spot, path: string) => {
    const span = spanOf(path);
    panel.current?.focus({ preventScroll: true }); // the button pressed may go with its page, and a pedal's Space must not press it again
    if (!isJump(s)) {
      // The one it runs at stops it; any other tempo starts afresh from the first beat.
      const go = !(metroOn && bpm === s.bpm);
      ask({ what: 'metro', bpm: s.bpm, ...(s.k === 'metro' ? { go } : {}) });
      setBpm(s.bpm); // the metronome says it too, a moment later
      setSaid(s.k === 'tempo' ? `Tempo ${s.bpm}` : go ? `Metronome at ${s.bpm}` : 'Metronome stopped');
      return;
    }
    if (!span) return;
    if (s.to.p > span.count) { setInkNote('This copy has no such page. Open Jump in the “…” menu to choose another.'); return; }
    if (!goPosted(span.start + s.to.p - 1)) return;
    setLanding({ path, at: s.to, n: Date.now() }); // a number of its own, so the same jump again shows again
  };
  const placingOn = placing && posted ? spanOf(placing.path) : undefined;
  /** Its pages in their order: those two screens show and count them so, and keep a spot by the part's own page. */
  const placingAt = placingOn && pagesOf(order, placingOn, countOf(placingOn));
  /** The one door to both screens, once the part's list is in hand: one saved over a list not read yet would lose what it held. */
  const place = (kind: 'jump' | 'smart', at: { path: string; page: number }) => {
    if (recording) { closeSheet(); setInkNote(STOP_FIRST); return; }
    closeSheet();
    if (!spotsKnown.has(at.path)) { setInkNote(`Your saved ${kind === 'jump' ? 'jumps' : 'smart buttons'} have not loaded yet. Open this part once with internet, then add one.`); return; }
    setAuto(false); setLanding(null); stillPage(); setPlacing({ kind, path: at.path, page: at.page });
  };
  const keepSpots = (kind: 'jump' | 'smart', path: string, now: readonly Spot[]) => {
    const [Words, door] = kind === 'jump' ? ['Jumps', 'Jump'] : ['Smart buttons', 'Smart buttons'];
    // Those on a page that is taken out were not on the screen: they stay for when it is back.
    const pages = placingAt?.pages ?? [], aside = spotsShown(spotsOf(path).filter(s => isJump(s) === (kind === 'jump')), pages, placingOn ? countOf(placingOn) : 0).aside;
    savePrefs(path, { btn: swapSpots(spotsOf(path), kind, [...aside, ...spotsKept(now, pages)]) }, () => setInkNote(`Your ${Words.toLowerCase()} were not saved. Open ${door} and try again.`));
    setPlacing(null);
    setSaid(now.length ? `${Words} saved` : `No ${Words.toLowerCase()} on this part`);
  };
  /** Rearrange (#reader-rearrange), once this part's order is in hand: one saved over an order not read yet would put it out. */
  const openOrder = () => {
    closeSheet();
    if (!partHere) return;
    if (recording) { setInkNote(STOP_FIRST); return; }
    if (!ordKnown.has(partHere)) { setInkNote('Your saved page order has not loaded yet. Open this part once with internet, then rearrange it.'); return; }
    setAuto(false); setLanding(null); stillPage(); setArranging(partHere);
  };
  /** Where a posted page of a part is now, that copy of it (#reader-follow); 0 where it is taken out, or this copy of the part has no such page. */
  const nowAt = (path: string, { p, c }: At) => { const span = spanOf(path); return span && p <= countOf(span) ? copyAt(order, span.start + p - 1, c) : 0; };
  /** A recording comes to a line: the page turns, but never under a hand, while marking or behind a screen that holds page numbers. Two pages up, either is there already. */
  const turnWith = (path: string, at: At) => {
    if (draw || concert || cropping || placing || arranging || question || sheet === 'bookmarks' || gesture.current) return false;
    const to = nowAt(path, at);
    if (to && (to < page || to > lastOn)) turnTo(to);
    return true;
  };
  // It gives way to any other note, as one about their marks: the card says the same.
  const turnsOff = (off: boolean) => { if (WRITES) setInkNote(n => (off ? n || TURNS_OFF : n === TURNS_OFF ? '' : n)); };
  const turnsLost = () => setInkNote('Your page turns were not saved. Remember them again.');
  const arrangingOn = arranging && posted ? spanOf(arranging) : undefined;
  const keepOrder = (path: string, span: PartSpan, list: readonly OrderPage[]) => {
    const ord = packOrder(list, countOf(span), span.sha256);
    savePrefs(path, { ord }, () => setInkNote('Your page order was not saved. Open Rearrange and try again.'));
    setInkNote(n => (n.includes(ORDER_LEFT_OUT) ? '' : n));
    setArranging(null);
    setSaid(ord.length ? 'Page order saved' : 'The pages are as posted');
  };
  /** Show or hide the top bar and the foot (#reader-bars). Hiding shuts what is open over the page and keeps the focus on the reader. */
  const flipBars = (hide = true) => {
    setBarsOff(off => hide && !off);
    setHint(false);
    setSheet(null); setChanges(null); setSoundCard('');
    panel.current?.focus({ preventScroll: true });
  };
  useBarsLeave(panel, draw && !concert, !!barsOff);
  // The bars hide by themselves (#reader-bars-auto; Grant, 2026-12-20, as Newzik does): BARS_IDLE_MS after the last touch,
  // key or turn, with nothing open over the page, not marking and not in concert mode. A tap on the middle brings them back.
  // Settings → Annotations → Close the toolbar after (#reader-newzik): with nothing touched for that long, marking ends. Never by default.
  const quiet = rs.autoHide && !noFinger && !placing && !arranging && !barsOff && !draw && !concert && !remembering && !fingerMode && !picked && !changes && (!toolBox || recording) && !soundCard && !tray && !unlocking && !hint && pages > 0;
  const idleMs = quiet ? BARS_IDLE_MS : draw && !concert ? rs.closeAfter * 1000 : 0;
  /** A finger, the pen or the mouse is down: the bars never hide under a hold or a slide along the scrubber. A ref, not
   *  state: a touch must not render the whole reader again (#reader-still). */
  const pressing = useRef(false);
  const inSight = halfOn && !auto ? page + 0.5 : page; // by themselves the halves come faster than the wait, and the bars would never go
  // Nor while the keys are in the player bar: an arrow meant for the timeline would turn the page (a finger's press gives them back).
  // A button that hides with its bar hands its focus to the reader, or Tab would not bring the bars back.
  // Nor while a finger is on the page strip, whatever else lifts.
  // Never under a hand: a palm that lifts leaves the pen writing (`gesture`), and the last lift starts the wait again.
  const idle = useEffectEvent(() => { if (pressing.current || gesture.current) return; if (!quiet) stopDraw(); else { const at = document.activeElement; if (at?.closest('.dir-part-reader-foot-sound') || panel.current?.querySelector('.dir-part-reader-scrub-peek')) return; setBarsOff(true); if (at?.closest('.dir-part-reader-head, .dir-part-reader-foot, .dir-part-reader-scrub, .dir-part-reader-float, .dir-part-reader-tip')) panel.current?.focus({ preventScroll: true }); } });
  useEffect(() => {
    const el = panel.current;
    if (!el) return;
    let t = 0;
    const again = (e?: Event) => {
      if (e && e.type !== 'keydown') pressing.current = e.type === 'pointerdown';
      // A lift is not a new touch: the second finger of a swipe, or a palm, comes up after the page has turned. Nor do bars that come back go at once.
      if (e ? e.type === 'pointerdown' || e.type === 'keydown' : !wasQuiet.current) byHand.current = false;
      wasQuiet.current = quiet;
      window.clearTimeout(t);
      // A question up is something open: marking must not end under it, or its Clear would land on another layer.
      if (idleMs && !question && !pressing.current) t = window.setTimeout(idle, quiet && byHand.current ? BARS_TURNED_MS : idleMs);
    };
    const kinds = ['pointerdown', 'pointerup', 'pointercancel', 'keydown'];
    for (const k of kinds) el.addEventListener(k, again, true);
    again();
    return () => { window.clearTimeout(t); for (const k of kinds) el.removeEventListener(k, again, true); };
  }, [idleMs, quiet, question, inSight, panel]);
  // pdf.js that did not load stays failed for the life of the page: reload the app.
  const retry = () => { if (failed === 'app') loadAgain(); else { setFailed(null); setAttempt(n => n + 1); } };
  /** The shared layers the Menu has a switch for: one this person writes, or one with marks on this part. */
  const shownLayers = onPart ? LAYER_KINDS.filter(k => seat?.kind === k || layerHas(layers.get(onPart) ?? NO_DOCS, k)) : [];
  // The marking strip's Color button (#reader-groups): white-out is the paper's white and a shared layer draws in its own
  // colour, so neither takes a colour; with the eraser in hand a colour picks the pen again, in that colour.
  const inHand: Tool = tool === 'erase' || tool === 'sel' || tool === 'sh' || tool === 'snip' ? 'pen' : tool;
  const styled = pen === 'mine' && inHand !== 'wo', faintest = inHand === 'pen' || inHand === 'hi' ? PEN_ALPHA : MIN_ALPHA;
  /** The pens on the bar (#reader-pens): the saved ones, then the pen and the highlighter as they are now where no saved one
   *  is like them, so both are always one tap away. None on a shared layer, which draws in its own colour. */
  const penRow = pen === 'mine' ? [...pens, ...(['pen', 'hi'] as const).map(t => ({ t, ...styles[t] })).filter(p => !pens.some(q => samePen(p, q)))] : [];
  /** The pen or highlighter in hand, and its place among the saved ones (-1: not saved). */
  const penNow: SavedPen = { t: tool === 'hi' ? 'hi' : 'pen', ...styles[tool === 'hi' ? 'hi' : 'pen'] };
  const penAt = penIn(pens, penPick, penNow);
  /** The pen in hand comes off the bar, and the one beside it is taken up: a pen taken off is not left in hand. */
  const removePen = () => {
    const rest = pens.filter((_, i) => i !== penAt), kin = (p: SavedPen) => p.t === penNow.t;
    const before = rest.slice(0, penAt).findLastIndex(kin), at = before < 0 ? rest.findIndex(kin) : before;
    keepPens(rest);
    setPenPick(at);
    if (at >= 0) restyle(rest[at].t, { c: rest[at].c, w: rest[at].w, a: rest[at].a });
    closeSheet();
  };
  /** A second pen like the one in hand, beside it and in hand (#reader-pen-copy). Its settings stay open: what is changed now is the copy. */
  const copyPen = (e: React.MouseEvent<HTMLButtonElement>) => {
    const byKey = e.currentTarget.matches(':focus-visible');
    const next = [...pens.slice(0, penAt + 1), ...pens.slice(penAt)];
    flushSync(() => { keepPens(next); setPenPick(penAt + 1); setSaid(`${penWords(penNow)}: a second one, place ${penAt + 2} of ${next.length}`); });
    aimAt({ currentTarget: toolsBtn.current = penRowRef.current?.children[penAt + 1] as HTMLButtonElement }, '--rd-sheet-aim'); // the panel stands by the new one
    if (!byKey) panel.current?.focus({ preventScroll: true }); // or a pedal that sends Space makes another
  };
  /** A pen takes another place on the bar (#reader-pen-order), dropped there or by Move left and Move right; the pen in hand stays in
   *  hand. One shown but not saved yet is saved where it is put. The buttons are by place, so the focus goes with the pen. */
  const movePen = (from: number, to: number) => {
    const p = penRow[from], next = pens.filter((_, i) => i !== from), row = penRowRef.current;
    next.splice(to, 0, p);
    const left = penAt - (from < penAt ? 1 : 0);
    flushSync(() => { keepPens(next); setPenPick(from === penAt ? to : left + (to <= left ? 1 : 0)); setSaid(`${penWords(p)}: place ${to + 1} of ${next.length}`); });
    const was = row?.children[from], now = row?.children[to] as HTMLButtonElement | undefined;
    if (now && toolsBtn.current === was) { toolsBtn.current = now; if (sheet === 'style') aimAt({ currentTarget: now }, '--rd-sheet-aim'); }
    if (document.activeElement === was) now?.focus({ preventScroll: true });
  };
  /** Move left and Move right. At an end the button that was pressed goes out, and a keyboard's focus goes to the
   *  other; never after a tap (barPick's rule). */
  const nudgePen = (e: React.MouseEvent<HTMLButtonElement>, by: 1 | -1) => {
    const b = e.currentTarget;
    movePen(penAt, penAt + by);
    if (e.detail === 0 && b.disabled) (by < 0 ? b.nextElementSibling as HTMLElement | null : b.previousElementSibling as HTMLElement | null)?.focus({ preventScroll: true });
  };
  /** A custom colour kept among the recent ones (newest first), once the device's picker closes on it. */
  /** When the last custom colour was kept: Safari fires the picker's change on every colour chosen, so notes this close
   *  together are one choice, and the newest replaces the one before. */
  const lastNoted = useRef(-Infinity);
  /** Recent as it was when this choice began: a later colour of the same drag is built on it, so the drag's first
   *  colour is replaced and nothing already there is lost. */
  const noteBase = useRef<Color[]>([]);
  const noteColor = (c: Color) => {
    // A palette colour has its own swatch already.
    if (PALETTE.some(h => h.ink === c || h.hi === c)) return;
    const now = performance.now();
    if (now - lastNoted.current >= COLOR_MERGE_MS) noteBase.current = recentColors;
    lastNoted.current = now;
    const next = [c, ...noteBase.current.filter(x => x !== c)].slice(0, RECENT_COLORS_MAX);
    setRecentColors(next); keepJson(RECENT_COLORS_KEY, next);
  };
  /** Every tool has a size; all but white-out (always solid) an opacity. */
  // With the eraser or Select in hand these would change a pen nobody sees; a shared layer has no pens to change.
  const sized = tool === inHand || pen !== 'mine';
  const faded = sized && inHand !== 'wo';
  /** The chosen stamp, while it is on the page in view and Stamps is in hand. */
  const sel = chosen && draw && tool === 'st' && chosen.at === page ? chosen : null;
  // The handle gone while it is held (the stamp let go or another chosen, Undo, a turn, Done, concert mode, another device
  // erasing it): the drag ends, and the stamp goes back on the ink. Its pointer's lift then finds no drag and sizes nothing.
  const selId = sel?.id;
  useEffect(() => {
    const r = resizing.current;
    if (!r || r.sid === selId) return;
    resizing.current = null;
    // The size the drag reached is dropped too: the box and the slider show the stamp's own size, and nothing writes it.
    setChosenW(null);
    if (lifted.current === r.sid) { lifted.current = null; wiped(liveRef.current); onInk(); }
  }, [selId]);
  /** What the Select tool holds (or the shape just drawn), while it is in hand and its page is in view; its box (scaled while its handle moves); and the
   *  opacity its slider starts on (the first mark's). */
  const selNow = held && draw && (tool === 'sel' || tool === 'sh' || tool === 'tx') && held.at === page ? held : null;
  const selBox = selNow ? boxOf(selNow.list.map(h => (twistNow ? twisted(h.s, twistNow) : pullPts === null ? h.s : { ...h.s, pts: pullPts }))) : null;
  const selBoxNow = selNow && selBox ? (pickK === null ? selBox : (() => {
    const cx = (selBox.x0 + selBox.x1) / 2, cy = (selBox.y0 + selBox.y1) / 2;
    return { x0: cx + (selBox.x0 - cx) * pickK, y0: cy + (selBox.y0 - cy) * pickK, x1: cx + (selBox.x1 - cx) * pickK, y1: cy + (selBox.y1 - cy) * pickK };
  })()) : null;
  /** What the menu's colour and opacity begin on: the first mark that has one (null: none of them does). */
  const inked = selNow && !selNow.on.ink ? selNow.list.find(h => !onPaper(h.s))?.s : undefined, seen = selNow?.list.find(h => h.s.tool !== 'wo')?.s;
  /** Screen pixels to a PDF point on a part of the page, as laid out: the spread's own scale, shared by its two pages. */
  const pxOn = (on: Region) => (laidWide * zoom * ((on.x1 ?? 1) - (on.x0 ?? 0))) / on.size.width;
  // One held mark that is a shape (or a line held still to straighten), found from its points: what its handles hold. None for
  // several marks, handwriting, or a shape too small on screen: those keep the one round handle.
  const heldOne = selNow?.list.length === 1 ? selNow.list[0].s : null;
  const shapeNow = useMemo(() => heldOne && findShape(heldOne), [heldOne]);
  const grips = ((): number[] => {
    if (!selNow || !shapeNow) return [];
    const px = pxOn(selNow.on);
    if ('ends' in shapeNow) { const [x0, y0, x1, y1] = shapeNow.ends; return Math.hypot(x1 - x0, y1 - y0) * px >= END_GAP_PX ? [0, 1] : []; }
    const b = shapeNow.box, has = gripsOf((b.x1 - b.x0) * px, (b.y1 - b.y0) * px);
    return GRIPS.flatMap(([x, y], i) => (has.some(g => g[0] === x && g[1] === y) ? [i] : []));
  })();
  /** The line drawn round them stays (#reader-lasso), but for a shape, which has handles on its own frame. */
  const loopNow = selNow?.loop && selBoxNow && !twistNow && !grips.length ? loopAt(selNow.loop, selBoxNow) : null;
  /** Where a handle sits on the page: on the shape's end, or on the frame round a box. */
  const gripStyle = (i: number) => {
    if (!selNow || !shapeNow || !selBoxNow) return undefined;
    const [gx, gy] = GRIPS[i], b = selBoxNow, [x, y] = 'box' in shapeNow ? [(b.x0 + b.x1 + gx * (b.x1 - b.x0 + 2 * HELD_PAD)) / 2, (b.y0 + b.y1 + gy * (b.y1 - b.y0 + 2 * HELD_PAD)) / 2] : shapeNow.ends.slice(2 * i);
    return placeOn(selNow.on, x, y);
  };
  // The Select handle gone, or the marks held changed, while a drag or scale is under way (Undo, a turn, Done, a tool
  // change, concert mode, another device): it ends, and the marks go back on the ink. A lift then finds nothing to keep.
  const heldShown = heldKeyOf(selNow), gripsShown = grips.length;
  const lookKept = [heldShown, heldOne?.w, heldOne?.color, heldOne?.a].join(), [lookWas, setLookWas] = useState(lookKept);
  if (lookKept !== lookWas) { setLookWas(lookKept); if (lookNow?.done) setLookNow(null); } // not under a drag already begun again
  useEffect(() => {
    const r = scaling.current;
    if (r && r.key !== heldShown) { scaling.current = null; setPickK(null); }
    // ...and a shape's handles gone or fewer mid-drag (a zoom, a turned device, the shape changed elsewhere) end its drag.
    if (pulling.current && (pulling.current.key !== heldShown || pulling.current.n !== gripsShown || pulling.current.pts !== heldOne?.pts)) { pulling.current = null; setPullPts(null); noLoupe(); }
    const two = gesture.current?.kind === 'pinch' ? gesture.current : null;
    const gone = !!two?.hold && two.hold.key !== heldShown;
    // Those fingers do nothing more: the page under them must not take their spread for a zoom.
    if (two?.hold && gone) gesture.current = { ...two, hold: { ...two.hold, key: 'gone' } };
    if (!liftedMany.current.size || typing.current || (two?.hold?.t && !gone) || (gesture.current?.kind === 'ink' && gesture.current.sel?.move) || scaling.current || pulling.current) return;
    putDown();
    looking.current = null;
    setLookNow(null);
    wiped(liveRef.current);
    onInk();
  }, [heldShown, draw, tool, gripsShown, heldOne?.pts]);
  // The card gone while its slider or picker was at work: what was seen is kept.
  useEffect(() => { if (!tray && looking.current && selNow) lookHeld(selNow, {}, true); }, [tray]);
  /** Where Paste is offered, and where words are typed. */
  const pasteHere = pasteAt && draw && !concert && tool === 'sel' && pasteAt.at === page ? { ...placeOn(pasteAt.on, pasteAt.x, pasteAt.y), to: pasteAt } : null;
  const typedBox = typed && draw && !concert ? placeOn(typed.on, typed.x, typed.y) : null;
  const typedLook: Mark = typed?.old ? { ...typed.old.s, w: typed.look?.w ?? typed.old.s.w, color: typed.look?.c ?? typed.old.s.color } : inkOf('tx');
  /** Its size or colour, picked while typing: of words that were there, or of these and the next new ones. */
  const typedTo = (v: { w?: number; c?: Color }) => {
    if (!typing.current?.old) { tune('tx', v); return; }
    typing.current = { ...typing.current, look: { ...typing.current.look, ...v } };
    setTyped(typing.current);
  };
  const chosenBoxNow = sel ? chosenBox(sel, chosenW ?? sel.s.w) : null;
  const style = styles[tool === 'sh' ? 'sh' : inHand];
  /** The panel on screen: Color and the layers only while marking, the foot's groups only while reading. A
   *  page arrow or a pedal that ends finger drawing leaves no panel picked but unseen, which would take the next tap. */
  const sheet = picked === 'file' || (picked === 'style' ? draw && tool !== 'sh' && (styled || sized) : picked === 'bar' || picked === 'layers' ? draw : !draw && (picked !== 'pieces' || setlistOn) && (picked !== 'title' || titled)) ? picked : null;
  // ...and a panel hidden that way is let go, so it does not come back by itself on the next part page or mode.
  if (picked && !sheet) setSheet(null);
  // The marking tools on screen (#reader-toolbar): put at their place when it changes, and again whenever the
  // tools' room, the tools or the window change size (a turned device, Split View), so a place that no longer fits
  // comes back on screen. A slide under way is ended, and they are already home; a pointer moving them keeps them, in the
  // room there is now.
  const barOn = draw && !concert && pages > 0;
  useLayoutEffect(() => { placeTools(barOn ? barRef.current : null, kitRef.current, barNow.current); }, [barOn, bar, penRow.length]);
  // The button the focus was on can go with a choice (a pen not kept, once it is one of the kept): the reader takes the focus,
  // or the next Escape would reach the page behind and close the part.
  useLayoutEffect(() => { if (barOn && document.activeElement === document.body) panel.current?.focus({ preventScroll: true }); }, [barOn, penRow.length, panel]);
  useEffect(() => {
    const el = barRef.current;
    if (!barOn || !el) return;
    const again = () => {
      if (!barDrag.current) barStill();
      const got = placeTools(barRef.current, kitRef.current, barNow.current);
      if (barDrag.current && got) { Object.assign(barDrag.current, got); if (barDrag.current.moved) barFollow(0); }
    };
    const sizes = new ResizeObserver(again);
    sizes.observe(el);
    // Send coming or going leaves the page arrows' row more or less room.
    for (const row of el.querySelectorAll(BAR_ROWS)) sizes.observe(row);
    // Both: a score put beside the part or taken away changes which of them is the tools' room (`freeRoom`).
    for (const r of [roomRef.current, areaRef.current]) if (r) sizes.observe(r);
    window.addEventListener('resize', again);
    // Once the tools move, a row under the finger does not scroll too: an iPad asks this of touchmove, not of touch-action.
    const still = (e: TouchEvent) => { if (barDrag.current?.moved && e.cancelable) e.preventDefault(); };
    el.addEventListener('touchmove', still, { passive: false });
    // Turned half round, a phone on its side keeps its size and moves its notch: the tools come out from under it.
    screen.orientation?.addEventListener('change', again);
    // The tools gone mid-drag (Done, concert mode) take the drag with them: the grip never hears that pointer again.
    // A move not let go is not kept: only where they are let go is.
    return () => {
      sizes.disconnect();
      window.removeEventListener('resize', again);
      el.removeEventListener('touchmove', still);
      screen.orientation?.removeEventListener('change', again);
      barDrag.current = null;
      barHands.current = new Map();
      barStill();
    };
  }, [barOn, barStill, barFollow]);
  /** The pens' order by hand (#reader-pen-order, penDrag.ts), while they are on the bar. */
  const penLast = useEffectEvent((from: number) => (from < 0 || from >= Math.min(penRow.length, PENS_MAX) ? -1 : from < pens.length ? pens.length - 1 : pens.length));
  const penPalm = useEffectEvent((e: PointerEvent) => { if (e.pointerType === 'pen') lastPen.current = e.timeStamp; return e.pointerType === 'touch' && e.timeStamp - lastPen.current < PALM_MS; });
  const penDrop = useEffectEvent((from: number, to: number) => movePen(from, to));
  useEffect(() => {
    const row = penRowRef.current;
    return row ? dragPens(row, { last: i => penLast(i), ignore: e => penPalm(e) || !!barDrag.current?.moved, lifted: () => { setSheet(null); setTray(false); }, drop: (from, to) => penDrop(from, to) }) : undefined;
  }, [barOn, pen]);
  const action: React.CSSProperties = { minHeight: 44, minWidth: 44, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6, padding: '0 12px', fontSize: 'var(--m-15)', fontWeight: 700 };

  const side: React.CSSProperties = { position: 'absolute', top: 0, bottom: 0, width: `${SIDE_ZONE * 100}%`, background: 'transparent', border: 0, padding: 0, cursor: 'pointer' };
  const markedPages = useMemo(() => {
    const on = new Set(bookmarks.map(b => `${b.path}|${b.p}`)); // both copies of a page shown twice (#reader-rearrange)
    return new Set(marks ? Array.from({ length: pages }, (_, i) => i + 1).filter(n => { const r = pageRef(marks.parts, n); return !!r && on.has(`${r.path}|${r.page}`); }) : []);
  }, [bookmarks, marks, pages]);
  const startPages = useMemo(() => new Set(pieces.map(p => p.at)), [pieces]);
  const autoBox = useCallback((n: number) => autoCrop(eyeDoc!, n), [eyeDoc]);
  /** The page on screen as its number is written: "3", "3–4" side by side, "3½" half turned. */
  const pageSaid = `${page - pFirst + 1}${lastOn > page ? `–${lastOn - pFirst + 1}` : ''}${halfOn ? '½' : ''}`;
  /** The page number: a tap asks for a page to go to (Newzik's Jump). The pictures of the pages are the miniatures bar (#reader-newzik). */
  const pill = (
    <button type="button" className="dir-part-reader-pageno" onClick={goTo}
      aria-label={`${pageSaid} / ${pCount}. Go to a page`} title="Go to a page">
      {pageSaid}<span className="dir-part-reader-of"> / {pCount}</span>
    </button>
  );
  /** Newzik's bottom right (#reader-foot-right): the tuner (a tuning fork; its box sounds the reference note) and the metronome
   *  with its tempo and an on/off switch. The tuner and the tempo open their boxes; the switch acts at once. */
  const tools = (
    <span className="dir-part-reader-footright" role="group" aria-label="Tuner and metronome">
      <button ref={tunerPill} type="button" className="dir-part-reader-icon" data-sounding={toneOn || undefined} onClick={e => { aimAt(e); openTool('tuner'); }} aria-label={toneOn ? 'Tuner, a pitch is sounding' : 'Tuner'} title="Tuner"><TuningFork /></button>
      <button type="button" className="dir-part-reader-metro" onClick={e => { aimAt(e); openTool('metro'); }} aria-label={`Metronome, ${bpm} beats a minute`} title="Metronome"><Timer size={22} aria-hidden /><b>{bpm}</b></button>
      <button type="button" role="switch" aria-checked={metroOn} className="dir-part-reader-switch" onClick={() => ask({ what: 'metro', go: !metroOn })} aria-label="Metronome click" title={metroOn ? 'Stop the click' : 'Start the click'}><i aria-hidden /></button>
    </span>
  );
  /** What the top bar's middle says in a book: the piece and part on the page, or that this page is TACET. */
  const nowLine = onPart ? partName || 'This part' : onFront ? 'Concert information' : onBlank ? 'Blank page' : 'Tacet: nothing to play here';
  /** Why this page takes no marks. */
  const noMarks = onFront ? FRONT_NOTE : onBlank ? BLANK_NOTE : TACET_NOTE;
  /** The Setlist panel (#reader-setlist): the piece before and after, then every piece numbered, the one on the page marked. */
  const go = (row?: { go?: () => void }) => { closeSheet(); row?.go?.(); };
  const rowList = (rows: (typeof setRows[number] & { n?: number })[], count = true) => (
      <ol className="dir-part-reader-list dir-part-reader-setlist">
        {rows.map((r, i) => (
          <li key={r.n ?? i} ref={r.here ? toSight : undefined}>
            <button type="button" aria-current={r.here || undefined} disabled={!r.go} onClick={() => go(r)}>
              <b className="dir-part-reader-setno" aria-hidden>{count && ((r.no ?? i + 1) || '')}</b>
              <span>{r.title}{r.by && <small>{r.by}</small>}</span>
              <small>{r.mark}</small>
            </button>
          </li>
        ))}
      </ol>
  );
  const found = setRows.map((r, i) => ({ ...r, n: i, no: r.no ?? i + 1 })).filter(r => plain(`${r.title} ${r.by ?? ''} ${r.composer ?? ''}`).includes(plain(find.trim())));
  const setlistPanel = (
    <>
      {(prevRow || nextRow) && <div className="dir-part-reader-opts">
        <Opt Icon={ChevronLeft} word="Previous" tip={prevRow ? `Previous piece: ${prevRow.title}` : 'No piece before this one'} off={!prevRow} onClick={() => go(prevRow)} />
        <Opt Icon={ChevronRight} word="Next" tip={nextRow ? `Next piece: ${nextRow.title}` : 'No piece after this one'} off={!nextRow} onClick={() => go(nextRow)} />
      </div>}
      <label className="dir-part-reader-find"><Search size={16} aria-hidden /><input type="search" placeholder="Search" aria-label="Search the setlist" value={find} onChange={e => setFind(e.target.value)} /></label>
      {/* The number stays the program's own, however few are shown. */}
      {found.length ? rowList(found) : <p role="status">Nothing found.</p>}
    </>
  );
  /** One switch a shared layer, with its shape, only where that layer has marks on this part or this person writes it. */
  const layerSwitches = onPart ? shownLayers.map(k => (
    <Opt key={k} icon={<LayerShape kind={k} />} word={k === 'o' ? 'Orchestra' : 'Section'} on={!(prefs.get(onPart)?.hide ?? NO_PREFS.hide).includes(k)} onClick={() => toggleLayer(onPart, k)}
      tip={`Show the ${LAYER_NAME[k]} layer: ${k === 'o' ? 'marks the office sent to everyone with this part.' : 'marks the section’s principal sent to everyone with this part.'}${seat?.kind === k ? ` To write on it: tap Mark, tap the layer’s name on the marking bar, choose “${LAYER_NAME[k]} layer”, write, then tap “${sendWord}”.` : ''}`} />
  )) : null;
  /** The player's own, once there is more than one. */
  const ownHere = ownOn(onPart), ownLive = liveOwn(ownHere), ownId = ownIdOn(onPart);
  const ownSwitches = onPart && ownLive.length > 1 ? ownLive.map(l => (
    <Opt key={l.id} Icon={Layers} word={l.name} on={!l.hidden} tip={`Show “${l.name}”, a layer of your own`} onClick={() => saveOwn(onPart, hideOwn(l.id, !l.hidden))} />
  )) : null;
  /** The same layers as rows of the marking bar's card (LayersCard). */
  const sharedRows: SharedLayer[] = onPart ? shownLayers.map(k => ({
    kind: k, name: `${LAYER_NAME[k]} layer`, icon: <LayerShape kind={k} />, hidden: (prefs.get(onPart)?.hide ?? NO_PREFS.hide).includes(k), may: seat?.kind === k,
    sees: `Everyone with this part${seat?.kind === k ? `, once you tap “${sendWord}”` : ''}`,
    who: `${k === 'o' ? 'The office writes on this layer.' : 'The section’s principal writes on this layer.'} Everyone with this part sees it.${seat?.kind === k ? ` What you write here is yours alone until you tap “${sendWord}”.` : ''}`,
  })) : [];
  const penName = nameOn(onPart);
  /** Marking, on a page that takes no marks: said once they try to write there, for as long as that page is up. */
  const nowhere = draw && !onPart && tacetTry === page ? noMarks : '';
  /** What to do with the marks on this part: in More while reading, in the Layers panel while marking. */
  const marksOpts = <>
    <Opt Icon={ArchiveRestore} word="Erased" tip="Erased marks: bring back a mark erased on this page" onClick={() => openTool('erased')} />
    <Opt Icon={Trash2} word="Clear page" tip="Clear page: erase every mark on this page (Undo brings them back)" onClick={() => { closeSheet(); clearMarks(false); }} />
    <Opt Icon={Trash2} word="Clear part" tip={`Clear part: erase every mark on every page of ${partSaid} (Undo brings them back)`} onClick={() => { closeSheet(); clearMarks(true); }} />
    {marks?.ownerId.startsWith('staff:') && <Opt Icon={Gauge} word="Pen test" on={penTest} tip="Pen test: after each line you draw, say how many pen points a second this device sent" onClick={() => { closeSheet(); setPenStat(null); setPenTest(!penTest); }} />}
  </>;

  /** Send, on the top bar while reading and on the marking bar while marking. A writer's draft of the part on the page differs
   *  from what they sent: it publishes that part's and no other's (in a book it says "Send this part"). Nobody else sees a
   *  draft. In a book with nothing to send on this part but drafts on others, it goes to the next of them: never sent from here. */
  const sendDoor = seat && unsent > 0 ? (
    <button className="dir-tool-btn dir-part-reader-send" style={{ ...action, background: LAYER_INK[seat.kind], color: '#fff' }} onClick={() => { void sendLayer(); }} disabled={sending}
      aria-label={`${sendWord}${book ? ` to ${SENT_TO[seat.kind]}` : ''}: ${book && partName ? `${partName}, ` : ''}${unsent} ${unsent === 1 ? 'page' : 'pages'} changed`}
      title={`Send your ${LAYER_NAME[seat.kind]} marks to everyone with ${book && partName ? partName : 'this part'}`}>
      <SendIcon size={18} aria-hidden /> <span className="dir-part-reader-word">{sendWord}</span>
    </button>
  ) : waiting.length > 0 ? (
    <button className="dir-tool-btn" style={action} onClick={goWaiting}
      aria-label={`${waiting.length === 1 ? 'One part of this book has' : `${waiting.length} parts of this book have`} marks you have not sent. Go to ${waiting.length === 1 ? 'it' : 'the next one'}.`}
      title="Marks you wrote for everyone on other parts of this book, not sent yet. Tap to go to the next one, then send it there.">
      <SendIcon size={18} aria-hidden /> <span className="dir-part-reader-word">{waiting.length} not sent</span>
    </button>
  ) : null;

  return (
    // Its box is a class (member.css), not an inline style: opening and
    // closing melt through the page dissolve (OVERLAY in hub2Dissolve.ts),
    // which melts a COPY whose inline style it replaces with a position.
    <div ref={panel} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} className="dir-part-reader" data-draw={draw || undefined} data-stay={!rs.autoHide || noFinger || undefined} data-bars={barsOff === undefined || concert || draw ? undefined : barsOff ? 'off' : 'on'} data-finger={fingerMode || undefined} data-layer={pen !== 'mine' ? pen : undefined} data-view-only={viewOnly || undefined}
      onContextMenu={viewOnly ? e => { if (!(e.target as Element).closest('input, textarea')) e.preventDefault(); } : undefined}
      onPointerDownCapture={e => {
        window.clearTimeout(tapTimer.current);
        if (e.isPrimary) hushed.current = false;
        if (e.isPrimary) offAtLift.current = liesOver(inkNote) || !!otherPart || !!nowhere;
        pressing.current = true; // here too: a touch that shuts a panel goes no further than the stage
        // A tap of two fingers with one of them off the page (on the tools, the bars, an arrow): the page hears only the
        // other, and would keep a dot for it.
        const g = gesture.current;
        if (g?.kind === 'ink' && g.touch && !e.isPrimary && e.timeStamp - g.t0 < TAP_MS && (e.target as Element).closest('.dir-part-reader-arrow, .dir-part-reader > :not(.dir-part-reader-duo)')) letGo(g, e.timeStamp);
        if (e.pointerType === 'touch') { if (e.isPrimary) { touches.current.clear(); palms.current.clear(); } touches.current.add(e.pointerId); }
        if (onBar(e)) e.stopPropagation();
        // The metronome's and the tuner's cards shut at a tap outside them (#reader-practice). On the page that tap does
        // nothing else: no turn, no mark, no bars. The pills over the page keep their own doing.
        const at = e.target as Element;
        if ((toolBox === 'metro' || toolBox === 'tuner') && !at.closest('.dir-part-reader-changes-at[data-tool], .dir-part-reader-footright')) {
          setToolBox(null);
          panel.current?.focus({ preventScroll: true });
          if (at.closest('.dir-part-reader-duo, .dir-part-reader-scrub')) { hushed.current = true; paneHushed.current = !at.closest('.dir-part-reader-stage'); e.stopPropagation(); }
        }
        // A first finger on Select's menu: a second one, on the page alone, would drag it or turn it.
        if (e.isPrimary && e.pointerType === 'touch' && at.closest('.dir-part-reader-selmenu')) hushed.current = true;
        // The layers' card the same way (#reader-own-layers). A tap on the page is the stage's below, where the Pencil writes on.
        if (sheet === 'layers' && !at.closest('.dir-layers, .dir-part-reader-layerbtn, .dir-part-reader-duo')) { setSheet(null); panel.current?.focus({ preventScroll: true }); }
      }}
      onPointerCancelCapture={noteLift}
      onPointerUpCapture={e => { noteLift(); touches.current.delete(e.pointerId); swallow.current = palms.current.delete(e.pointerId); }}
      onClickCapture={e => { if (swallow.current && e.detail && e.nativeEvent.isTrusted) { swallow.current = false; e.stopPropagation(); e.preventDefault(); } if (!e.detail) stopFirstOff(); /* a key's press has no lift */ }}
      onKeyDownCapture={() => window.clearTimeout(tapTimer.current)}
      onKeyDown={e => {
        // The Jump screen answers its own keys (useModalA11y). Until it has come, Escape calls it off, and never shuts the part.
        if (placing || arranging) { if (e.key === 'Escape' && !panel.current?.querySelector('.place-mode, .rearr')) { e.stopPropagation(); setPlacing(null); setArranging(null); } return; }
        // Crop is over the page and answers its own keys (useModalA11y): Escape shuts its menu first, then leaves it, and never the part.
        if (cropping && eyeDoc) return;
        // A keyboard has no tap on the middle of the page: Tab brings back bars that are hidden (#reader-bars).
        if (e.key === 'Tab' && barsOff && !concert && !draw) { setBarsOff(false); return; }
        // The piano lies over the page: Escape shuts it before it shuts the part. Marking, it is away (its keys would lie over the tools).
        if (e.key === 'Escape' && piano && !draw && !concert && !(changes || toolBox || sheet || tray || selNow || soundCard)) { e.stopPropagation(); setPiano(false); return; }
        if (e.key === 'Escape' && hint && !draw && !concert && !(changes || toolBox || sheet || tray || selNow || soundCard)) { e.stopPropagation(); gotIt(() => setHint(false)); return; }
        // While marking, with nothing open over the page, Escape ends marking (there is no Close while the marking bar is up).
        if (e.key === 'Escape' && draw && !concert && !(changes || toolBox || sheet || tray || selNow)) { e.stopPropagation(); toggleDraw(); panel.current?.focus({ preventScroll: true }); return; }
        // Never the part while it records: only Stop and Close end a recording.
        if (e.key === 'Escape' && recording && !concert && !(changes || sheet || tray || selNow || (toolBox && toolBox !== 'takes'))) { e.stopPropagation(); return; }
        // The recorder's card stays up whatever shuts, so Escape presses its own Close, wherever the keys are: a press on Play gives them back to the reader.
        const shut = e.key === 'Escape' && !concert && !(changes || sheet || tray || selNow) && panel.current?.querySelector<HTMLElement>('.dir-part-reader-changes-at[data-tool="takes"]:not([hidden], [data-closing]) .dir-reader-head button');
        if (shut) { e.stopPropagation(); shut.click(); return; }
        // Escape shuts what is open over the page before it shuts the part (the modal's own Escape, on the document, comes after this one).
        if (e.key !== 'Escape' || concert || !(changes || toolBox || sheet || tray || selNow || soundCard)) return;
        e.stopPropagation();
        if (soundCard) { setSoundCard(''); return; }
        const opener = e.currentTarget.querySelector<HTMLElement>('[aria-expanded="true"]');
        if (!(changes || toolBox || sheet || tray)) { setHeld(null); opener?.focus({ preventScroll: true }); return; }
        setSheet(null); setTray(false);
        // A panel goes back to the button that opened it (openSheet keeps it), not to another button left expanded.
        if (changes) closeChanges(); else if (toolBox) closeTool(); else ((sheet && toolsBtn.current) || opener)?.focus({ preventScroll: true });
      }}>
      {marks && <canvas ref={loupeRef} className="dir-part-reader-loupe" width={0} height={0} hidden aria-hidden />}
      {/* The top bar, while reading and in concert mode. Marking, there is none: all it held then is on the marking bar (#reader-two-rows). */}
      {!barOn && <header className="dir-part-reader-head" data-concert={concert || undefined} style={{ display: 'flex', alignItems: 'center', gap: '4px 8px', padding: '2px 8px', minHeight: 48, borderBottom: '1px solid var(--dir-border)' }}>
        {/* The way out, always the top left (Newzik's): Close; in a book or a setlist its name, with a back arrow, so the player
            sees which book they are in.
            data-autofocus: the reader opens hidden under its melt, where the focus below cannot land; the dissolve focuses
            this once it shows. */}
        {!concert && !draw && <button ref={closeRef} data-autofocus onClick={onClose} aria-label={book ? `${title}: close the part` : 'Close the part'} title="Close" className="dir-part-reader-close" data-book={book || undefined}>
          {book ? <ChevronLeft size={22} aria-hidden /> : <X size={22} aria-hidden />}<span>{book ? title : 'Close'}</span>
        </button>}
        {/* The middle, Newzik's (#reader-title): the piece and part on the page, in a grey field. A tap lists this person's other
            parts of the piece, then the program. With nothing else to go to it is plain words. */}
        <div className="dir-part-reader-title">
          {titled && !concert ? (
            <button type="button" className="dir-part-reader-now" aria-expanded={sheet === 'title'} onClick={e => openSheet('title', e.currentTarget)} title={partRows.length ? 'Your parts of this piece, and the program' : 'The program: go to another piece'}>
              <span><b>{going ? `Opening ${going.title}…` : book ? nowLine : title}</b>{piecesOn && !onFront && <small>Piece {fromPiece + 1} of {pieces.length}</small>}</span><ChevronDown size={18} aria-hidden />
            </button>
          ) : book && !concert ? <b>{nowLine}</b> : <>
            <b>{title}</b>
            {book && <small>{nowLine}</small>}
          </>}
        </div>
        {/* Every button is its icon and one word (#reader-menu, #reader-groups): under 1100px the word sits under the icon. The
            buttons are one group, so when they do not fit beside the title they all go to a row below it (always, under 480px).
            Their room is in member.css (#reader-top-room), which also draws these icons at 16px whatever `size` says here. */}
        <div className="dir-part-reader-acts">
        {/* Concert mode leaves only the lock, in plain sight: tap it, then Unlock. */}
        {concert && unlocking && <button className="dir-tool-btn" style={action} onClick={unlock}>Unlock</button>}
        {concert && <button className="dir-tool-btn" style={action} onClick={askUnlock} aria-label="Concert mode is on. Tap, then Unlock, to leave it." title="Locked">
          <Lock size={18} aria-hidden /> <span>Concert mode</span>
        </button>}
        {/* Reading: Mark, the one filled button (the way to write is plain), and Undo once there is something to undo (a Pencil
            writes without Mark). */}
        {!concert && !draw && WRITES && marks && ready && canUndo && <button className="dir-tool-btn" style={action} onClick={() => { undoLast(); if (shownStep(undo.current) < 0) panel.current?.focus({ preventScroll: true }); }} aria-label="Undo" title="Undo"><Undo2 size={18} aria-hidden /> <span className="dir-part-reader-word">Undo</span></button>}
        {!concert && sendDoor}
        {!concert && WRITES && marks && ready && <button className="dir-tool-btn dir-part-reader-markbtn dir-part-reader-icon" style={action} onClick={() => toggleMark()} aria-label={draw ? 'Done marking' : 'Mark this part'} title={draw ? 'Done marking' : 'Write on this part'}>{draw ? <span>Done</span> : <ToolIcon size={18} aria-hidden />}</button>}
        {/* Reading, the top right is Newzik's (#reader-newzik; Grant, 2026-12-20: "Match Newzik exactly, but keep Save and Print at
            top"): icons only, pencil, bookmark, Save, Print, then "…". Each says its name in its label and tooltip. */}
        {!concert && !draw && ((onPart && WRITES) || bookmarks.length > 0) && <button className="dir-part-reader-icon" aria-expanded={sheet === 'bookmarks'} onClick={e => openSheet('bookmarks', e.currentTarget)}
          aria-label={`Bookmarks${bookmarks.length ? `: ${bookmarks.length}` : ''}`} title={`Bookmarks${bookmarks.length ? `: ${bookmarks.length}` : ''}`}>
          <Bookmark size={22} aria-hidden />
        </button>}
        {/* Save and Print (or Share) stay on the top bar (#reader-file-top). Never for a view-only score, never in concert mode;
            Save only where Save can work (on a touch screen, the share sheet). */}
        {!concert && !draw && saves && <button type="button" className="dir-part-reader-icon" onClick={() => { void hand(savePart); }}
          aria-label="Save this part" title="Save to this device, Files or forScore">
          <Download size={22} aria-hidden />
        </button>}
        {!concert && !draw && !viewOnly && <button type="button" className="dir-part-reader-icon" onClick={() => { void hand(printOrShare); }}
          aria-label={printWord === 'Share' ? 'Share this part' : 'Print this part'} title={printWord === 'Share' ? 'Share this part, to print it or send it' : 'Print this part'}>
          {printWord === 'Share' ? <Share size={22} aria-hidden /> : <Printer size={22} aria-hidden />}
        </button>}
        {/* The rehearsal's order and its players (#rehearsal-panel), for the conductor and the office. */}
        {!concert && !draw && rehearsal && <button type="button" className="dir-part-reader-icon" aria-expanded={sheet === 'rehearsal'} onClick={e => openSheet('rehearsal', e.currentTarget)}
          aria-label="Rehearsal order and personnel" title="Rehearsal order and personnel">
          <ClipboardList size={22} aria-hidden />
        </button>}
        {/* "…" (#reader-newzik): Newzik's menu, in its order. */}
        {!concert && !draw && <button className="dir-part-reader-icon" ref={changesBtn} aria-expanded={sheet === 'file'} onClick={e => openSheet('file', e.currentTarget)}
          aria-label={`More${news ? `: ${news} new changes` : ''}`} title="More">
          <Ellipsis size={22} aria-hidden />{news > 0 && <b className="dir-part-reader-count">{news}</b>}
        </button>}
        </div>
      </header>}
      {/* The "…" menu (#reader-newzik; Grant, 2026-12-20), Newzik's order: Performance mode, Edition, Interactivity, Piece
          details, Share and export, Settings. An arrow opens a group in place; Settings' pages and Piece details have a back
          arrow and a title. Not here, as in Newzik's menu as Grant took it: Extract pages, MIDI, Share by link, MusicXML,
          Note Identifier, Smart Annotations. The Hub's own Score, Principal, Assign and marks rows follow Settings. */}
      {!concert && sheet === 'file' && (
        <div ref={shrinkBack} className="dir-part-reader-changes-at">
          <div className="dir-part-reader-sheet dir-part-reader-menu" role="group" aria-label="More">
            {menuAt === 'root' ? <>
              {doc && <Row Icon={Lock} word="Performance mode" onClick={enterConcert} />}
              {partHere && <>
                <Row Icon={SquarePen} word="Edition" open={menuOpen === 'edition'} onClick={() => setMenuOpen(menuOpen === 'edition' ? null : 'edition')} />
                {menuOpen === 'edition' && <Sub>
                  {onPart && <><Row Icon={Crop} word="Crop" onClick={() => { closeSheet(); openCrop(); }} />
                    <Row Icon={Shrink} word="Trim margins" sw={trim} onClick={() => savePrefs(onPart, { trim: !trim })} /></>}
                  {/* As the Jump screen's row: only once the part's settings have come. */}
                  {WRITES && !viewOnly && !__ORG_STANDALONE__ && prefs.has(partHere) && <Row Icon={LayoutGrid} word="Rearrange" go onClick={openOrder} />}
                </Sub>}
              </>}
              <Row Icon={Hand} word="Interactivity" open={menuOpen === 'interactivity'} onClick={() => setMenuOpen(menuOpen === 'interactivity' ? null : 'interactivity')} />
              {menuOpen === 'interactivity' && <Sub>
                {/* Only once the part's settings have come: a list saved over an unread one would drop what it holds. */}
                {onPart && WRITES && !viewOnly && !__ORG_STANDALONE__ && here && prefs.has(here.path)
                  ? <>
                    <Row Icon={CornerDownRight} word="Jump" go onClick={() => place('jump', here)} />
                    <Row Icon={MousePointerClick} word="Smart buttons" go onClick={() => place('smart', here)} />
                  </>
                  : <Row Icon={Hash} word="Go to page" go onClick={() => { closeSheet(); goTo(); }} />}
              </Sub>}
              {!__ORG_STANDALONE__ && <Row Icon={Piano} word="Piano" onClick={() => { setSheet(null); setToolBox(null); setSoundCard(''); setPiano(true); if (rs.autoHide && !noFinger) { setBarsOff(true); setHint(false); } panel.current?.focus({ preventScroll: true }); }} />}
              <Row Icon={Info} word="Piece details" go onClick={() => setMenuAt('details')} />
              {!viewOnly && onPart && <>
                <Row Icon={Share} word="Share and export" open={menuOpen === 'share'} onClick={() => setMenuOpen(menuOpen === 'share' ? null : 'share')} />
                {menuOpen === 'share' && <Sub>
                  <Row Icon={Download} word="Export to PDF" go onClick={() => { closeSheet(); if (view.bare) savePrefs(onPart, { bare: false }); void hand(savePart); }} />
                </Sub>}
              </>}
              <Row Icon={SettingsIcon} word="Settings" open={menuOpen === 'settings'} onClick={() => setMenuOpen(menuOpen === 'settings' ? null : 'settings')} />
              {menuOpen === 'settings' && <Sub>
                <Row Icon={Monitor} word="Display" go onClick={() => setMenuAt('display')} />
                {WRITES && marks && <Row Icon={PenLine} word="Annotations" go onClick={() => setMenuAt('annotations')} />}
                <Row Icon={ArrowLeftRight} word="Page turn" go onClick={() => setMenuAt('turn')} />
                <Row Icon={Bluetooth} word="Bluetooth pedal" go onClick={() => setMenuAt('pedal')} />
              </Sub>}
              <Row Icon={CircleHelp} word="Help" onClick={() => { closeSheet(); setHint(true); }} />
              {(scoreDoor || (!viewOnly && (principal || assign)) || (WRITES && onPart) || anySends || shownLayers.length > 0) && <hr />}
              {scoreDoor && <Row Icon={BookOpen} word="Score beside the part" sw={scoreOn} onClick={() => { closeSheet(); setScoreOn(on => !on); setScore(sc => (sc?.failed ? null : sc)); }} />}
              {!viewOnly && principal && <Row Icon={Users} word="Principal" go onClick={() => setSheet('principal')} />}
              {!viewOnly && assign && <Row Icon={UserCheck} word="Assign" go onClick={() => setSheet('assign')} />}
              {anySends && <Row Icon={History} word={news ? `Changes sent (${news} new)` : 'Changes sent'} go onClick={toggleChanges} />}
            </> : <>
              <div className="dir-part-reader-menu-head">
                <button type="button" className="dir-part-reader-icon" aria-label="Back" title="Back" onClick={() => setMenuAt('root')}><ChevronLeft size={22} aria-hidden /></button>
                <h3>{menuAt === 'details' ? 'Piece details' : menuAt === 'display' ? 'PDF Display' : menuAt === 'annotations' ? 'Annotations' : menuAt === 'turn' ? 'Page turn' : 'Bluetooth pedal'}</h3>
              </div>
              {menuAt === 'details' && <dl className="dir-part-reader-details">
                <dt>Title</dt><dd>{title}</dd>
                {book && <><dt>Part</dt><dd>{partHere || onFront ? nowLine : 'Tacet'}</dd></>}
                {pieces.length > 1 && !onFront && <><dt>Piece</dt><dd>{fromPiece + 1} of {pieces.length}</dd></>}
                <dt>Pages</dt><dd>{pages}</dd>
                <dt>Bookmarks</dt><dd>{bookmarks.length}</dd>
              </dl>}
              {menuAt === 'display' && <>
                {partHere && pages > 1 && <Row word="Landscape double page" sw={view.two} onClick={() => savePrefs(partHere, { two: !view.two })} />}
                <Row word="Sepia effect" sw={rs.sepia} onClick={() => putSet({ sepia: !rs.sepia })} />
                <Row word="Show miniatures bar" sw={rs.minis} onClick={() => putSet({ minis: !rs.minis })} />
                <Row word="Auto-dismiss menu bars" sw={rs.autoHide} onClick={() => putSet({ autoHide: !rs.autoHide })} />
                {partHere && <Row word="Fit width" sw={wide} onClick={() => savePrefs(partHere, { wide: !wide })} />}
                {partHere && <Row word="More contrast" sw={view.boost} onClick={() => savePrefs(partHere, { boost: !view.boost })} />}
                {onPart && (shownLayers.length > 0 || ownSwitches) && <><h3>Layers</h3><div className="dir-part-reader-opts">{ownSwitches}{layerSwitches}</div></>}
              </>}
              {menuAt === 'annotations' && <>
                <h3>Close the toolbar after</h3>
                {([3, 6, 10, 0] as const).map(n => <Row key={n} word={n ? `${n} seconds` : 'Never'} tick={rs.closeAfter === n} onClick={() => putSet({ closeAfter: n })} />)}
                <h3>Pencil mode</h3>
                <Row word="Pencil writes when it touches the page" sw={rs.direct} onClick={() => putSet({ direct: !rs.direct })} />
                <Row word="Turn pages with fingers" sw={rs.fingers} onClick={() => putSet({ fingers: !rs.fingers })} />
                <h3>Tools</h3>
                <Row word="Insert picture" go onClick={() => { closeSheet(); if (!draw) toggleDraw(); window.setTimeout(() => { if (pictureOn()) pictureInput.current?.click(); }, 0); }} />
                {!viewOnly && partHere && <Row word="Save and Print with marks" sw={!view.bare} onClick={() => savePrefs(partHere, { bare: !view.bare })} />}
                {!viewOnly && !__ORG_STANDALONE__ && partHere && (view.asis || view.ord.length > 0 || view.crop || view.pc.length > 0 || view.turn.length > 0) && <Row word="Save and Print with my crop and page order" sw={!view.asis} onClick={() => savePrefs(partHere, { asis: !view.asis })} />}
                {onPart && <><h3>Your marks</h3><div className="dir-part-reader-opts">{marksOpts}</div></>}
              </>}
              {menuAt === 'turn' && <>
                <Row word="Animation" sw={rs.anim} onClick={() => putSet({ anim: !rs.anim })} />
                {pages > 1 && <Row word="Half-page turn" sw={halfTurns} off={spread} onClick={() => { keep(HALF_KEY, !halfTurns); setHalfTurns(!halfTurns); setHalf(false); }} />}
                {/* The way back for a page whose line was dragged off the bottom (#reader-half-split). */}
                {mayLine && halfTurns && here && page < pages && <Row word="Half turn on this page" sw={halves} off={spread} onClick={() => {
                  const hs = prefs.get(here.path)?.hs ?? [];
                  setHalf(false);
                  savePrefs(here.path, { hs: halves ? withSplit(hs, here.page, 1) : withoutSplit(hs, here.page) }, () => setInkNote('That was not saved. Try again.'));
                }} />}
                <Row word="One page at a time" sw={rs.single} off={!spread} onClick={() => putSet({ single: !rs.single })} />
                <Row word="Slow scroll" sw={rs.slow} off={!rs.anim} onClick={() => putSet({ slow: !rs.slow })} />
                <Row word="Red mark after scrolling" sw={rs.scrollMark} onClick={() => putSet({ scrollMark: !rs.scrollMark })} />
                <Row word="Next piece after last page" sw={rs.nextPiece} onClick={() => putSet({ nextPiece: !rs.nextPiece })} />
                <Row word="Show next piece title after last page" sw={rs.nextTitle} onClick={() => putSet({ nextTitle: !rs.nextTitle })} />
              </>}
              {menuAt === 'pedal' && <>
                <p className="dir-part-reader-menu-note">Pair the pedal in the iPad's Settings, under Bluetooth. After that it connects by itself when it is on. One press turns one page.</p>
                <h3>Pedal mode</h3>
                {([['both', 'Arrows and Page Up/Down'], ['arrows', 'Arrow keys (AirTurn mode 2)'], ['pages', 'Page Up/Down (AirTurn mode 1)']] as [Pedal, string][]).map(([k, w]) =>
                  <Row key={k} word={w} tick={rs.pedal === k} onClick={() => putSet({ pedal: k })} />)}
              </>}
            </>}
          </div>
        </div>
      )}
      {/* What the title opens (#reader-title): the parts of this piece, then the program, as the Setlist lists it. */}
      {!concert && sheet === 'title' && (
        <div ref={shrinkBack} className="dir-part-reader-changes-at">
          <div className="dir-part-reader-sheet" data-at="title" role="group" aria-label="Parts and pieces">
            {partRows.length > 0 && <><h3>Parts of this piece</h3>{rowList(partRows, false)}</>}
            {setlistOn && <><h3>Program</h3>{rowList(setRows)}</>}
          </div>
        </div>
      )}
      {/* The rehearsal (#rehearsal-panel): its order and who is there, both at once. A piece of it opens as the Setlist opens one. */}
      {!concert && !draw && sheet === 'rehearsal' && rehearsal && (
        <div ref={shrinkBack} className="dir-part-reader-changes-at">
          <div className="dir-part-reader-sheet dir-part-reader-rehearsal" role="group" aria-label="Rehearsal order and personnel">
            <PanelGuard>{rehearsal(p => {
              // Two of one title are told apart by composer (a part opened from Repertoire has it in `by`); one typed shorter still counts.
              const by = (x: (typeof setRows)[number]) => x.composer ?? x.by ?? '', who = p.composer ?? '', same = setRows.filter(x => x.title === p.title);
              const r = same.find(x => by(x) === who) ?? same.find(x => by(x).includes(who) || who.includes(by(x)));
              return r && { here: r.here, go: r.go && (() => go(r)) };
            })}</PanelGuard>
          </div>
        </div>
      )}
      {/* Bookmarks, Newzik's list and card (#reader-bookmarks). A part's list is changed only once it has been read (`prefs`):
          a save before then would put one bookmark over all that are kept. */}
      {!concert && !draw && sheet === 'bookmarks' && (
        <div ref={shrinkBack} className="dir-part-reader-changes-at">
          <div className="dir-part-reader-sheet dir-part-reader-menu dir-bm" role="group" aria-label="Bookmarks">
            <BookmarksPanel list={bookmarks} page={page} write={WRITES} canAdd={!!onPart && prefs.has(onPart) && bmKnown.has(onPart)} waiting={!!onPart && !(prefs.has(onPart) && bmKnown.has(onPart))} suggested={suggestedName(bookmarks)} pieceOf={pieceOf} samePage={samePage}
              picture={(n, gone) => thumbOf(n).catch(() => null).then(u => u ?? drawPicture(eyeDoc!, n, 480, () => (gone() ? '' : undefined)))} onSave={saveBookmark} onRemove={at => { saveBookmark(at, ''); }}
              onGo={at => { setSheet(null); if (rs.autoHide && !noFinger) setBarsOff(true); turnTo(at); panel.current?.focus({ preventScroll: true }); }} />
          </div>
        </div>
      )}
      {!concert && !draw && !viewOnly && sheet === 'principal' && principal && (
        <div ref={shrinkBack} className="dir-part-reader-changes-at">
          <div className="dir-part-reader-sheet dir-part-reader-principal" role="group" aria-label="Principal">
            {principal(onPart)}
          </div>
        </div>
      )}
      {!concert && !draw && !viewOnly && sheet === 'assign' && assign && (
        <div ref={shrinkBack} className="dir-part-reader-changes-at">
          <div className="dir-part-reader-sheet dir-part-reader-principal" role="group" aria-label="Assign">
            {assign(onPart)}
          </div>
        </div>
      )}
      {/* Nothing speaks up during a concert: no note, no hint, no question. */}
      {!concert && question && <ReaderAsk key={question.to} onNo={() => setQuestion(null)} onYes={answer}
        {...(question.to === 'page' ? { title: 'Go to page', yes: 'Go', field: { label: `Page, 1 to ${pCount}`, type: 'number', inputMode: 'numeric' as const, min: 1, max: pCount, placeholder: String(page - pFirst + 1) } }
          : question.to === 'send' ? { title: 'Send to everyone', say: question.say, yes: 'Send', field: { label: 'A note for them, if you like', maxLength: 200, onKeyDown: noEnter } }
          : { title: 'Clear marks', say: question.to === 'clear' ? question.say : 'Clear your marks on this page? Undo brings them back.', yes: 'Clear' })} />}
      {!concert && note && <p className="dir-part-reader-note">{note}</p>}
      {!concert && inkNote && !(failed && inkNote === SAVING_ALL) && !liesOver(inkNote) && <p className="dir-part-reader-note" role="alert">{noteSaid(inkNote, pencil)}{saves && (inkNote.endsWith(TAP_AGAIN) || inkNote === MARKS_LATE) && <>{' '}<button type="button" onClick={() => { panel.current?.focus({ preventScroll: true }); if (inkNote === MARKS_LATE) setInkNote(SAVING_ALL); void hand(savePart); }}>Save or share</button></>}</p>}
      {!concert && penTest && <p className="dir-part-reader-note" role="status">
        {penStat ? `Last line: ${penStat.points} pen points a second, in ${penStat.events} events a second. Pencil to ink: ${penStat.waitMs} ms, at most ${penStat.lateMs} ms. Drawing each took ${penStat.paintMs} ms. ${!lookAhead ? 'Look-ahead is off.' : penStat.ahead ? `Look-ahead: up to ${penStat.ahead} pixels.` : 'This browser offers no look-ahead.'}`
          : 'Pen test is on. Draw a line across the page, about a second long.'}{' '}
        <button type="button" onClick={() => { setPenStat(null); setLookAhead(!lookAhead); }}>{lookAhead ? 'Turn look-ahead off' : 'Turn look-ahead on'}</button>{' '}
        <button type="button" onClick={() => setPenTest(false)}>Done</button>
      </p>}
      {!concert && older.map(ref => (
        <p key={`${ref.path}|${ref.page}`} className="dir-part-reader-note" role="status">
          {older.length > 1 ? `Page ${ref.page}: your` : 'Your'} marks here were made on an older copy of {(book && marks?.parts.find(p => p.path === ref.path)?.part) || 'this part'}.{' '}
          {WRITES && <><button type="button" aria-label={`Keep the marks on page ${ref.page}`} onClick={() => keepPage(ref)}>Keep</button>{' '}
            <button type="button" aria-label={`Clear the marks on page ${ref.page}`} onClick={() => clearPage(ref)}>Clear this page</button></>}
        </p>
      ))}
      {/* What never moves the page lies over it (`liesOver`), from a holder with no height, under the bars. */}
      {!concert && (liesOver(inkNote) || nowhere || otherPart) && <div className="dir-part-reader-over"><p className="dir-part-reader-note" role="alert">{liesOver(inkNote) ? noteSaid(inkNote, pencil) : nowhere} {otherPart}</p></div>}
      {/* Who sent what, when, on which pages. It floats over the top of the page, so opening it moves nothing. */}
      {!concert && changes && (
        <div ref={shrinkBack} className="dir-part-reader-changes-at">
          <div ref={changesBox} className="dir-part-reader-changes" role="region" aria-label={book ? 'Changes sent on the parts of this book, this part first' : 'Changes sent on this part'}>
            <ul>
              {sendLines.map(s => (
                <li key={`${s.span.path}|${s.kind}|${s.by}|${s.at}`} data-fresh={s.fresh || undefined}>
                  <span><LayerShape kind={s.kind} /> <b>{LAYER_NAME[s.kind]}</b> · {s.name || (s.kind === 'o' ? 'The office' : 'Your principal')} · {sentAt(s.at)}{s.fresh ? ' · new' : ''}</span>
                  {(postedMarks?.parts.length ?? 0) > 1 && s.span.part && <span>{s.span.part}</span>}
                  {s.note && <span>“{s.note}”</span>}
                  <span>{s.on.length ? `Page${s.on.length === 1 ? '' : 's'} ` : !s.out.length && 'No pages'}{s.on.map(([n, at]) => (
                    <button key={n} type="button" onClick={() => { turnTo(at); closeChanges(); }} aria-label={`Go to page ${at}`}>{at}</button>
                  ))}</span>
                  {/* By its number in the part as posted: it has none in their order (#reader-rearrange). */}
                  {s.out.length > 0 && <span>{`Not in your page order: page${s.out.length === 1 ? '' : 's'} ${s.out.join(', ')} of the part as posted`}</span>}
                </li>
              ))}
            </ul>
            <button type="button" className="dir-tool-btn" style={action} onClick={closeChanges}>Close</button>
          </div>
        </div>
      )}
      {/* The practice tools: in the Changes list's place, over the top of the page. Still there with no box open, so the metronome keeps going. With the recordings too: it counts before one and clicks along (#reader-count-in). */}
      {(toolsUsed || soundsUsed) && (!concert || sync) && (
        <Suspense fallback={null}>
          <ReaderTools tool={toolBox} onClose={closeTool} onRunning={setMetroOn} onBpm={setBpm} onTone={setToneOn} recording={recording} cue={cue} erased={erased} onBring={bringBack} concert={concert}
            turns={postedMarks ? { owner: postedMarks.ownerId, parts: postedMarks.parts, path: here?.path, page: here?.page, sync, setSync, goTo: n => { const to = placeOf(order, n, page); if (to) turnTo(to); }, canLead: WRITES } : undefined}
            audio={marks && ownPiece ? { owner: marks.ownerId, fileId: ownPiece, title, canAdd: WRITES } : undefined}
            takes={WRITES && heard && !__ORG_STANDALONE__ ? { piece: heard.piece, onSaved: of => { if (of !== heard.piece) setInkNote(SAVED_THERE); else if (draw) setInkNote('Saved. It is in your recordings of this piece.'); else openSounds('list'); }, onRunning: on => { setRecording(on); if (!on) setInkNote(n => (n === STOP_FIRST ? '' : n)); }, listed: !!soundCard } : undefined}
            auto={{ pace, on: auto, setPace: n => { setPace(n); try { localStorage.setItem(PACE_KEY, String(n)); } catch { /* private mode */ } }, start: startAuto, stop: () => setAuto(false) }} />
        </Suspense>
      )}
      {piano && !concert && !draw && (
        <Suspense fallback={null}><ReaderPiano onClose={() => { setPiano(false); panel.current?.focus({ preventScroll: true }); }} /></Suspense>
      )}
      {/* Recordings: beside the page, and still there with its card shut or while marking, so the sound goes on. In concert mode
          nothing of it shows or sounds, but a file being added goes on, and is told of afterwards. */}
      {pages > 0 && heard && !__ORG_STANDALONE__ && (
        <Suspense fallback={null}>
          <ReaderSounds show={soundCard} onShow={openSounds} bar={soundBar} concert={concert} owner={heard.owner}
            piece={heard.piece} title={heard.title} canAdd={WRITES} video={tube ?? undefined}
            sayPage={at => { const n = partHere ? nowAt(partHere, at) : 0; return n ? plusOf(n) + 1 : at.p; }}
            follow={marks ? { path: partHere ?? '', page: here?.page ?? 0, copy: nthCopy(order, page), sha256: (partHere && spanOf(partHere)?.sha256) || '', known: !!partHere && turnsKnown.has(partHere), of: path => listToBuildOn(folSent.current.get(path), prefs.get(path)?.fol ?? NO_PREFS.fol), go: turnWith, onRun: setRemembering, onLost: turnsLost, onOther: turnsOff,
              save: (path, fol) => { folSent.current.set(path, asSent(fol)); savePrefs(path, { fol }, () => { folSent.current.delete(path); turnsLost(); }); } } : undefined}
            onRecord={from => { aimAt({ currentTarget: (from.closest('[data-tool]') && panel.current?.querySelector('.dir-part-reader-recs')) || from }); openTool('takes'); }} />
        </Suspense>
      )}
      {ReaderYouTube && soundsUsed && heard && (
        <Suspense fallback={null}>
          <ReaderYouTube ref={setTube} owner={heard.owner} aside={concert} onRoom={n => { tubeRoom.current = n; letSettle(); fitPage(); }}
            onNarrow={() => { if (!soundCard) return; setSoundCard(''); if (!document.activeElement?.closest('.dir-part-reader-foot')) panel.current?.focus({ preventScroll: true }); }}
            piece={{ key: WRITES ? heard.piece : '', title: tubePiece?.title ?? heard.title, composer: tubePiece?.composer ?? sounds?.composer ?? '' }} />
        </Suspense>
      )}
      {!concert && !draw && hint && <p ref={noteFits} className="dir-part-reader-tip" role="note"><span>Tap the arrow or the right side to turn the page, the left side to go back, the middle to hide or show the buttons. Pinch to zoom.{WRITES && marks && !__ORG_STANDALONE__ ? ' Tap with two fingers for the marking tools, and again to put them away.' : ''}{WRITES && marks && !__ORG_STANDALONE__ && rs.direct ? ' An Apple Pencil writes when it touches the music (“…”, Settings, Annotations turns that off).' : ''}{onPart && !__ORG_STANDALONE__ ? ' Tap with three fingers to crop.' : ''}{anySeat ? ' To write for everyone with this part, tap Mark, tap the layer’s name on the marking bar, then choose the Orchestra or Section layer.' : ''} The rest is in the buttons at the top and bottom.</span>
        <button type="button" onClick={() => gotIt(() => setHint(false))}>Got it</button></p>}
      {/* The pen, said until it has been found, once the first-time note is put away (#book-marks): how forScore and Newzik show it, a pencil button in the top bar,
          here drawn in the accent while this shows. In a book it says the marks are the parts' own. */}
      {!concert && !draw && !hint && WRITES && marks && ready && markTip && (
        <p ref={noteFits} className="dir-part-reader-tip" role="note">
          <PenLine size={16} aria-hidden />
          <span>{book
            ? `You can write on any part here: tap Mark${rs.direct ? ', or use an Apple Pencil' : ''}. A mark stays on its part wherever you open it.`
            : `You can write on this part: tap Mark${rs.direct ? ', or use an Apple Pencil' : ''}.`}</span>
          <button type="button" onClick={() => gotIt(tipDone)}>Got it</button>
        </p>
      )}
      {!concert && !draw && rs.nextTitle && pages > 0 && lastOn >= pages && nextRow && <p className="dir-part-reader-hint" role="status">Next: {nextRow.title}</p>}
      {!concert && !draw && tacetTry === page && <p className="dir-part-reader-hint" role="status">{noMarks}</p>}
      {/* The page number and the tools float over the page, as Newzik's (#reader-pills): each from a holder with no height of its
          own, one under the top bar and one over the strip, so they take no room from the page and nothing is measured. */}
      {pages > 0 && !concert && !draw && <div className="dir-part-reader-float" data-at="top">{pill}{WRITES && marks && ready && !__ORG_STANDALONE__ && <SavedSign owner={marks.ownerId} onLost={note => { setInkNote(note); panel.current?.focus({ preventScroll: true }); }} />}</div>}
      {/* A tap on the page while a panel is open shuts the panel, and does nothing else. While marking a Pencil still
          writes (and shuts Color), and a tap while the pages turn by themselves still stops them. */}
      {/* Always here, so the stage below never remounts when the score comes and goes (display: contents while it is hidden). */}
      <div ref={duoRef} className="dir-part-reader-duo" data-on={(scorePath && !concert) || undefined}
        onPointerDownCapture={e => { paneHushed.current = !!sheet && !(e.target as Element).closest('.dir-part-reader-stage'); if (paneHushed.current) { setSheet(null); e.stopPropagation(); } }}
        onClickCapture={e => { if (paneHushed.current && e.detail) e.stopPropagation(); paneHushed.current = false; }}>
      {scorePath && !concert && (score?.path === scorePath && score.bytes
        ? <Suspense fallback={null}><ScorePane key={scorePath} name={scoreDoor?.label ?? 'Score'} note="View only" doc={{ bytes: score.bytes, label: scoreDoor?.label ?? 'Score' }} /></Suspense>
        : <section className="dir-study-pane" aria-label="Score"><p className="dir-study-msg">{score?.path === scorePath && score.failed ? 'The score did not come. Check your internet, then tap Score twice.' : 'Opening the score…'}</p></section>)}
      <div className="dir-part-reader-stage" onPointerDownCapture={e => { stopGlide(canvasRef.current?.parentElement ?? null); if (sheet) { setSheet(null); if (!(draw && e.pointerType === 'pen') && !auto) { e.stopPropagation(); hushed.current = true; } } else shutCard(e); }} onPointerDown={down} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end}
        // The mouse press a browser sends after the tap that opened the typing box: beside the box, it would take the keyboard away.
        onMouseDown={e => { if (typing.current && !(e.target as Element).closest('.dir-part-reader-typing')) e.preventDefault(); }}>
        <div ref={areaRef} className="dir-part-reader-area" onScroll={edges}>
          {failed ? (
            <div className="dir-part-reader-failed">
              <p>
                This part will not open here. {failed === 'app' ? 'Try again reloads the app, then open the part again.' : 'Try again.'}
                {saves && ' Or save it and open it in Files or forScore.'}
              </p>
              <div>
                <button type="button" className="dir-tool-btn" style={action} onClick={retry}>Try again</button>
                {saves && <button type="button" className="dir-tool-btn" style={action} onClick={() => { void hand(savePart); }}>
                  <Download size={18} aria-hidden /> Save
                </button>}
              </div>
            </div>
          ) : !doc ? <p style={{ margin: 'auto', padding: 16, color: 'var(--dir-text-muted)' }}>Opening…</p>
            : (
              <div className="dir-part-reader-page" onTransitionEnd={e => { if (e.target === e.currentTarget) stopGlide(e.currentTarget); }} data-boost={view.boost || undefined} data-sepia={rs.sepia || undefined}>
                <canvas ref={canvasRef} width={0} height={0} role="img" aria-label={`${title}, ${lastOn > page ? `pages ${page - pFirst + 1} and ${lastOn - pFirst + 1}` : `page ${page - pFirst + 1}`} of ${pCount}`} />
                {/* The kept marks, and over them the stroke being drawn. */}
                {marks && <>
                  <canvas ref={woRef} className="dir-part-reader-wo" width={0} height={0} aria-hidden />
                  <canvas ref={inkRef} className="dir-part-reader-ink" width={0} height={0} aria-hidden />
                  <canvas ref={liveRef} className="dir-part-reader-ink" width={0} height={0} aria-hidden />
                  {/* What the Select tool holds: its box, and a handle to size it all. */}
                  {selNow && selBoxNow && (
                    <div ref={heldBox} className="dir-part-reader-chosen dir-part-reader-held" aria-hidden data-loop={loopNow ? true : undefined} data-by={!grips.length || !shapeNow ? undefined : 'ends' in shapeNow ? 'ends' : 'sides'} style={boxStyle(selNow.on, selBoxNow, HELD_PAD)}>
                      {loopNow && <svg viewBox={`${selBoxNow.x0 - HELD_PAD} ${selBoxNow.y0 - HELD_PAD} ${selBoxNow.x1 - selBoxNow.x0 + 2 * HELD_PAD} ${selBoxNow.y1 - selBoxNow.y0 + 2 * HELD_PAD}`} preserveAspectRatio="none">
                        <polygon points={loopNow.map(v => v.toFixed(1)).join(' ')} />
                      </svg>}
                      {!grips.length && <span className="dir-part-reader-handle" onPointerDown={e => pickDown(e, selNow)} onPointerMove={e => pickMove(e, selNow)} onPointerUp={e => { pickMove(e, selNow); pickUp(e, selNow); }} onPointerCancel={e => pickUp(taken(e), selNow)} />}
                    </div>
                  )}
                  {pasteHere && (
                    <PasteHere left={pasteHere.left} top={pasteHere.top} onPaste={() => pastePicked(pasteHere.to)} onClose={() => setPasteAt(null)} />
                  )}
                  {typed && typedBox && (
                    <PageText {...typedBox} turn={(typed.on.r ?? 0) + (typed.r ?? 0)} px={typedLook.w * pxOn(typed.on)} color={typed.on.ink ?? paintOf('tx', typedLook.color)} alpha={alphaOf(typedLook)} value={typed.value}
                      room={textRoom(typed.on, typed.x, typed.y, typed.r) * pxOn(typed.on)} size={typedLook.w} recent={recentColors} onSize={w => { typedTo({ w }); }} onColor={typed.on.ink ? undefined : c => { typedTo({ c }); }}
                      onText={value => { if (typing.current) { typing.current = { ...typing.current, value }; setTyped(typing.current); } }}
                      onDone={keep => { typeEnd(keep); panel.current?.focus({ preventScroll: true }); }} />
                  )}
                  {/* On every handle the lift is a move first: of a quick flick the page may hear nothing between (#reader-fast-pen). */}
                  {/* A held shape's own handles: hollow on its ends, which hide while one is dragged under the glass; solid round a box. */}
                  {selNow && shapeNow && grips.length > 0 && (
                    <div className="dir-part-reader-pulls" aria-hidden data-by={'ends' in shapeNow ? 'ends' : 'sides'} data-on={pullPts === null ? undefined : true}>
                      {grips.map(i => (
                        <span key={i} data-i={i} style={gripStyle(i)}
                          onPointerDown={e => pullDown(e, selNow, shapeNow)} onPointerMove={e => pullMove(e, selNow)} onPointerUp={e => { pullMove(e, selNow); pullUp(e, selNow); }} onPointerCancel={e => pullUp(taken(e), selNow)} />
                      ))}
                    </div>
                  )}
                  {/* The chosen stamp's box, and its handle: drag it to size the stamp (the tray's slider does the same). */}
                  {sel && chosenBoxNow && (
                    <div className="dir-part-reader-chosen" aria-hidden style={boxStyle(sel.on, chosenBoxNow, 0)}>
                      <span className="dir-part-reader-handle" onPointerDown={e => handleDown(e, sel)} onPointerMove={e => handleMove(e, sel)} onPointerUp={e => { handleMove(e, sel); handleUp(e, sel); }} onPointerCancel={e => handleUp(taken(e), sel)} />
                    </div>
                  )}
                </>}
                {markOn && rs.scrollMark && <ScrollMark key={markOn.n} at={markOn.at} left={markOn.left} />}
                {/* The half turn's line moves by its dot (#reader-half-split). While marking and in concert mode it is the line alone, drawn with the page. */}
                {halfOn && line && mayLine && !draw && !concert && !placing && !arranging && (
                  <SplitLine key={page} ref={splitGrip} at={line.at} onMove={lineMoves} onSet={lineSet} onDrop={lineBack} onEvery={at => { lineSet(at, true); panel.current?.focus({ preventScroll: true }); }} />
                )}
                {/* In concert mode the jumps show and press as ever (Grant: "part of the whole reason to have them"). The smart buttons do not: the metronome is off there. */}
                {marks && !draw && !placing && !arranging && !__ORG_STANDALONE__ && (
                  <MusicSpots ref={set => { toSpots.current = set; set?.(shown.current); }} of={concert ? path => spotsOf(path).filter(isJump) : spotsOf} landing={landing} playing={metroOn ? bpm : 0}
                    say={(path, p) => { const on = spanOf(path), at = on && placeOf(order, on.start + p - 1, page); return at ? plusOf(at) + 1 : p; }}
                    onPress={(s, path, e) => { if (!e.detail || e.timeStamp - lastUp.current > CLICK_AFTER_UP_MS) pressSpot(s, path); }} onLanded={() => setLanding(null)} />
                )}
              </div>
            )}
        </div>
        {doc && !zoomed && !draw && !concert && <>
          <button data-side style={{ ...side, left: 0 }} onClick={e => press(e, -1)} aria-label="Previous page" aria-disabled={page <= 1} />
          {/* The middle: for a keyboard or a screen reader, what a tap on the middle of the page does (#reader-bars). */}
          <button data-side style={{ ...side, left: `${SIDE_ZONE * 100}%`, width: `${(1 - 2 * SIDE_ZONE) * 100}%` }} onClick={e => { if (e.timeStamp - lastUp.current > CLICK_AFTER_UP_MS && e.timeStamp - openedAt.current > CLICK_AFTER_OPEN_MS) flipBars(); }} aria-label={barsOff ? 'Show the buttons' : 'Hide the buttons'} />
          <button data-side style={{ ...side, right: 0 }} onClick={e => press(e, 1)} aria-label="Next page" aria-disabled={lastOn >= pages} />
        </>}
        {/* The page arrows (#reader-arrows; Grant, 2026-12-19: "It's not obvious at all how to turn the page"): one visible
            arrow at each side, in every view but concert mode (there the whole page turns, and no button shows). Each is a
            plain button: a tap is one turn, never a side tap, a dot or a bars toggle (while marking a line may begin on one, `onBar`),
            and a Pencil taps it as it taps any button. They stay when the bars hide, so a mouse always finds them. */}
        {doc && !concert && <>
          <button type="button" className="dir-part-reader-arrow" data-to="back" aria-label="Previous page" title="Previous page" aria-disabled={(page <= 1 && !halfOn && !edge.up) || undefined}
            onPointerDown={hold} onPointerMove={hold} onPointerUp={hold} onPointerCancel={hold} onClick={e => arrow(e, -1)}>
            <ChevronLeft size={26} aria-hidden />
          </button>
          <button type="button" className="dir-part-reader-arrow" data-to="on" aria-label="Next page" title="Next page" aria-disabled={(lastOn >= pages && !edge.down) || undefined}
            onPointerDown={hold} onPointerMove={hold} onPointerUp={hold} onPointerCancel={hold} onClick={e => arrow(e, 1)}>
            <ChevronRight size={26} aria-hidden />
          </button>
        </>}
      </div>
      </div>
      {/* The gap between the bars: the page lies under them, across the whole reader, and this says what they leave of it (#reader-still). */}
      <div ref={roomRef} className="dir-part-reader-room" aria-hidden />
      {pages > 0 && !concert && !draw && <div className="dir-part-reader-float" data-at="bottom">{scorePath && pill}{tools}</div>}
      {/* A tone sounds and the tuner's button is away with the bars, or for marking: one is left low on the screen (#reader-practice).
          It brings the bars back, so the card stands over its pill. */}
      {toneOn && !concert && (barsOff || draw) && toolBox !== 'tuner' && <button type="button" className="dir-part-reader-drone" aria-label="A pitch is sounding. Open the tuner" title="A pitch is sounding"
        onClick={e => { setBarsOff(false); aimAt(e); if (tunerPill.current) aims.current['--rd-tool-aim'] = tunerPill.current; openTool('tuner'); }}><TuningFork /></button>}
      {/* The bars away, a turn shows its number for a moment (readerMotion.css): a new one each turn, seen only then. */}
      <span key={`${page} ${pageSaid}`} className="dir-part-reader-flash" aria-hidden>{pageSaid}<span className="dir-part-reader-of"> / {pCount}</span></span>
      {/* Outside the foot, which hides with the other bars (#reader-bars): a screen reader still hears the page and what was said. */}
      <span className="dir-sr" style={SR} role="status">{said}</span>
      {/* The layer the pen is on, for VoiceOver, as Mark opens and whenever it changes. The bar shows it to the eye. */}
      <span className="dir-sr" style={SR} role="status">{!barOn ? '' : onPart ? `Writing on ${penName}${book ? `, ${partSaid}` : ''}. ${pen === 'mine' ? 'Only you see it.' : 'Everyone with this part sees it once you send it.'}` : noMarks}</span>
      <span className="dir-sr" style={SR} aria-live="polite">{pages ? `${pc >= 0 && page === pFirst ? `${pieces[pc].title}. ` : ''}${lastOn > page ? `Pages ${page - pFirst + 1} and ${lastOn - pFirst + 1}` : `Page ${page - pFirst + 1}`} of ${pCount}${halfOn ? ', with the top of the next page' : ''}` : ''}</span>
      {/* Newzik's one miniatures bar (#reader-newzik): the scrubber, the only strip of pages; Settings → Display → Show miniatures bar. */}
      {cropping && eyeDoc && (
        <CropMode doc={eyeDoc} pages={pages} page={page} of={cropOf} said={n => { const { first, count } = pieceOf(n); return { n: n - first + 1, of: n <= front ? front : count }; }} starts={startPages} autoBox={autoBox}
          ink={(ctx, n, wo) => { const ref = marks && pageRef(marks.parts, n); if (ref) inPosted(ctx, quarterAt(n), () => drawMarks(ctx, wo, marksOn(ref, newest.current.get(ref.path) ?? NO_DOCS))); }}
          onDone={keepCrops} onCancel={() => setCropping(false)} />
      )}
      {placing && placingAt && doc && (
        <Suspense fallback={null}>
          {((shared, all) => placing.kind === 'jump'
            ? (({ shown, aside }) => <PlaceMode {...shared} jumps={shown} room={MAX_SPOTS - aside.length - all.filter(s => !isJump(s)).length} onDone={j => keepSpots('jump', placing.path, j)} />)(spotsShown(all.filter(isJump), placingAt.pages, countOf(placingOn!)))
            : (({ shown, aside }) => <SmartMode {...shared} buttons={shown} room={MAX_SPOTS - aside.length - all.filter(isJump).length} bpm={bpm} onDone={b => keepSpots('smart', placing.path, b)} />)(spotsShown(all.filter((s): s is Smart => !isJump(s)), placingAt.pages, countOf(placingOn!)))
          )({
            // ponytail: a page that stands on its side is shown there as it is posted. The points of a spot are its own.
            doc, first: placingAt.first, count: placingAt.pages.length, page: Math.max(1, placingAt.pages.indexOf(placing.page) + 1), plus: plusOf(placingAt.first), blank: (p: number) => !placingAt.pages[p - 1], onCancel: () => setPlacing(null),
            ink: (ctx: CanvasRenderingContext2D, p: number, wo: boolean) => { const ref = pageRef(marks!.parts, placingAt.first + p - 1); if (ref) drawMarks(ctx, wo, marksOn(ref, newest.current.get(ref.path) ?? NO_DOCS)); },
          }, spotsOf(placing.path))}
        </Suspense>
      )}
      {arranging && arrangingOn && posted && (
        <Suspense fallback={null}>
          <RearrangeMode name={book ? arrangingOn.part : undefined} count={countOf(arrangingOn)} copy={arrangingOn.sha256} page={rawOf(order, page) - arrangingOn.start + 1} ord={prefs.get(arranging)?.ord ?? []} onCancel={() => setArranging(null)}
            picture={p => thumbAt({ path: arranging, sha256: arrangingOn.sha256, page: p }).catch(() => null).then(u => u ?? drawPicture(posted, arrangingOn.start + p - 1, 300))} onDone={list => keepOrder(arranging, arrangingOn, list)} />
        </Suspense>
      )}
      {rs.minis && eyeDoc && pages > 1 && !concert && !draw && (
        <PageScrubber doc={eyeDoc} pages={pages} page={page} hidden={barsOff} lastOn={lastOn} marked={markedPages} starts={startPages} onGo={n => turnTo(n)} {...(pageImages && marks ? { thumbOf: thumbOf } : {})} />
      )}
      {/* Marking, there is no foot (#reader-toolbar): the tools and their panels are the kit, a holder with no box of its own,
          and each floats over the page. The panels are beside the tools, never in them: a moving box would carry them along.
          Each has its key: one box made into the other would have its `display` changed half way through a slide. */}
      {draw && !concert ? (
        <div key="kit" ref={kitRef} className="dir-part-reader-kit">{pages > 0 && (<>
          {/* The stamps (#reader-stamp-tray): a page each for the musician's groups, the last used and the starred, floating over
              the foot of the page so opening it moves nothing. Tap one (a pick shuts the tray, so the next touch puts it down) or
              drag it on. Its foot sizes the stamp in hand (each keeps its own size), or the stamp chosen on the page. */}
          {tool === 'st' && tray && (
            <div ref={shrinkBack} className="dir-part-reader-tray" role="group" aria-label="Stamps">
              <div className="dir-part-reader-tray-cats" role="tablist" aria-label="Kinds of stamp">
                {[{ id: 'recent', word: 'Recent' }, { id: 'fav', word: 'Starred' }, ...STAMP_CATS].map(k => (
                  <button key={k.id} type="button" role="tab" aria-selected={cat === k.id} onClick={() => setCat(k.id)}>{k.word}</button>
                ))}
              </div>
              <div className="dir-part-reader-tray-grid" role="toolbar" aria-label="Stamps: tap one, then tap the page, or drag it onto the page">
                {(cat === 'recent' ? recent : cat === 'fav' ? favs : stampsIn(cat).map(d => d.id)).filter(g => stampBox(g, 1)).map(g => (
                  <button key={g} type="button" aria-pressed={glyph === g} aria-label={stampName(g)} title={stampName(g)} onClick={() => { setGlyph(g); setTray(false); if (!justPut.current) choose(null); justPut.current = false; }}
                    onPointerDown={e => trayDown(e, g)} onPointerMove={trayMove} onPointerUp={trayEnd} onPointerCancel={trayEnd}><GlyphIcon g={g} /></button>
                ))}
                {cat === 'recent' && !recent.length && <p>The stamps you put down show here.</p>}
                {cat === 'fav' && !favs.length && <p>Star a stamp below to keep it here.</p>}
              </div>
              {sel ? (
                <div className="dir-part-reader-tray-foot">
                  <label className="dir-part-reader-slider">
                    <span>This {stampName(sel.s.g).toLowerCase()}</span>
                    <input type="range" min={WIDTH_RANGE.st[0]} max={WIDTH_RANGE.st[1]} step={0.5} value={chosenW ?? sel.s.w} aria-label={`Size of this ${stampName(sel.s.g)}, in points`}
                      onChange={e => setChosenW(clampWidth('st', Number(e.target.value)))} onPointerUp={() => { if (chosenW !== null) resizeChosen(sel, chosenW); }}
                      onKeyUp={() => { if (chosenW !== null) resizeChosen(sel, chosenW); }} onBlur={() => { if (chosenW !== null) resizeChosen(sel, chosenW); }} />
                    <output>{chosenW ?? sel.s.w} pt</output>
                  </label>
                  <button type="button" onClick={() => eraseChosen(sel)} aria-label={`Erase this ${stampName(sel.s.g)}`} title="Erase this stamp"><Eraser size={20} aria-hidden /><span className="dir-part-reader-word">Erase</span></button>
                </div>
              ) : (
                <div className="dir-part-reader-tray-foot">
                  <label className="dir-part-reader-slider">
                    <span>New {stampName(glyph).toLowerCase()}</span>
                    <input type="range" min={WIDTH_RANGE.st[0]} max={WIDTH_RANGE.st[1]} step={0.5} value={sizeFor(glyph)} aria-label={`Size of a new ${stampName(glyph)}, in points`}
                      onChange={e => sizeStamp(glyph, Number(e.target.value))} />
                    <output>{sizeFor(glyph)} pt</output>
                  </label>
                  <button type="button" aria-pressed={favs.includes(glyph)} onClick={() => starStamp(glyph)} aria-label={`Star ${stampName(glyph)}`} title={favs.includes(glyph) ? 'Starred: tap to take the star off' : 'Star: keep it under Starred'}>
                    <Star size={20} aria-hidden fill={favs.includes(glyph) ? 'currentColor' : 'none'} /><span className="dir-part-reader-word">Star</span>
                  </button>
                </div>
              )}
            </div>
          )}
          {/* The shapes (#reader-shapes): the drawings, colours, Size and Opacity in one card, which stays open while they change. */}
          {tool === 'sh' && tray && (
            <ShapesCard id={shape} look={heldOne?.tool === 'pen' ? { c: heldOne.color, w: heldOne.w, a: alphaOf(heldOne), ...lookNow?.v } : styles.sh} colors={pen === 'mine'} recent={recentColors}
              onShape={id => { setShape(id); keepJson(SHAPE_KEY, id); }}
              onLook={(v, done) => {
                // The next shape starts like this one. No pen changes with it (#reader-shape-look).
                restyle('sh', v);
                if (done && v.c && !recentColors.includes(v.c)) noteColor(v.c);
                // Only the picker shows a colour before it is done: a dot is one Undo of its own.
                if (selNow) { if (done && v.c && looking.current?.c) oneColour(selNow, () => lookHeld(selNow, v, true)); else lookHeld(selNow, v, done); }
              }} />
          )}
          {/* The marks held have their menu beside them (#reader-select-menu), and it is away while they move, size or turn. */}
          {selNow && selBoxNow && (tool === 'sel' || tool === 'tx') && !sheet && !carried && !twistNow && pickK === null && pullPts === null && (
            <SelectMenu recent={recentColors} n={selNow.list.length} at={viewBox(selNow.on, loopNow ? withLoop(selBoxNow, loopNow) : selBoxNow, HELD_PAD)} color={inked ? paintOf(inked.tool, inked.color) : null} alpha={seen ? pickA ?? alphaOf(seen) : null}
              onCopy={() => copyPicked(selNow)} onCut={() => { copyPicked(selNow); deletePicked(selNow); }} onDelete={() => deletePicked(selNow)} onDuplicate={() => duplicatePicked(selNow)}
              onColor={(ink, hi) => recolourPicked(selNow, ink, hi)} onCustom={c => oneColour(selNow, () => recolourPicked(selNow, c, c))}
              onAlpha={(v, done) => { const to = Math.min(1, Math.max(MIN_ALPHA, Math.round(v * 100) / 100)); if (done) fadePicked(selNow, to); else setPickA(to); }} />
          )}
          {copies > 0 && <div key={copies} className="dir-part-reader-copied" aria-hidden>Copied</div>}
          {/* Colour, size and opacity, one tap below the tool (#reader-groups, #reader-palette): each tool keeps its own. Picking a
              colour shuts the panel, so the next touch writes; the sliders leave it open, to be tried and tried again. */}
          {sheet === 'style' && (
            <div ref={shrinkBack} className="dir-part-reader-sheet" role="group" aria-label={`${TOOL_LABEL[inHand]}: ${styled ? 'color, ' : ''}size${faded ? ' and opacity' : ''}`}>
              {/* The eraser (#reader-eraser): whole marks, or only the part of a line it rubs. */}
              {tool === 'erase' && <>
                <h3>Eraser</h3>
                <div className="dir-part-reader-opts">
                  <Opt Icon={Eraser} word="Whole marks" on={eraseMode === 'whole'} tip="Whole marks: the eraser takes every mark it touches" onClick={() => { setEraseMode('whole'); keepJson(ERASE_KEY, 'whole'); }} />
                  <Opt Icon={Scissors} word="Part of a line" on={eraseMode === 'part'} tip="Part of a line: the eraser rubs out only what it passes over, as on paper" onClick={() => { setEraseMode('part'); keepJson(ERASE_KEY, 'part'); }} />
                </div>
              </>}
              {styled && <>
                <h3>Color</h3>
                <div className="dir-part-reader-opts dir-part-reader-colors">
                  {/* The highlighter lays down each colour's lighter shade (#hilite-colors). */}
                  {PALETTE.map(h => {
                    const c = (inHand === 'hi' ? h.hi : h.ink) as Color;
                    return <Opt key={h.name} icon={<span className="dir-part-reader-swatch" style={{ background: c }} />} word={h.name} tip={h.name}
                      on={paintOf(inHand, style.c) === c && tool !== 'erase'} onClick={() => { pick(inHand, c); closeSheet(); }} />;
                  })}
                  {/* Any other colour: the device's own colour picker. */}
                  <label className="dir-part-reader-custom" title="Custom colour: any colour you like" data-on={(tool !== 'erase' && !PALETTE.some(h => (inHand === 'hi' ? h.hi : h.ink) === paintOf(inHand, style.c))) || undefined}>
                    <input type="color" aria-label="Custom colour: any colour you like" value={paintOf(inHand, style.c)}
                      onChange={e => { const c = e.target.value.toLowerCase(); if (isColor(c)) pick(inHand, c, true); }}
                      ref={el => { if (el) el.onchange = () => { const c = el.value.toLowerCase(); if (isColor(c)) noteColor(c); }; }} />
                    <span>Custom</span>
                  </label>
                  {/* The custom colours picked lately (#reader-pens), newest first: Newzik's favourite colours. */}
                  {recentColors.map(c => (
                    <Opt key={c} icon={<span className="dir-part-reader-swatch" style={{ background: c }} />} word="Recent" tip={`Recent colour ${c}: one you picked lately`}
                      on={paintOf(inHand, style.c) === c && tool !== 'erase'} onClick={() => { pick(inHand, c); closeSheet(); }} />
                  ))}
                </div>
                <details className="dir-part-reader-more">
                  <summary>More colors</summary>
                  <div className="dir-part-reader-opts dir-part-reader-colors">
                    {MORE_COLOURS.map(h => <Opt key={h.ink} icon={<span className="dir-part-reader-swatch" style={{ background: h.ink }} />} word={h.name} tip={h.name}
                      on={paintOf(inHand, style.c) === h.ink && tool !== 'erase'} onClick={() => { pick(inHand, h.ink); noteColor(h.ink); closeSheet(); }} />)}
                  </div>
                </details>
              </>}
              {sized && <>
                <h3>{inHand === 'st' || inHand === 'tx' ? 'Size' : 'Thickness'}</h3>
                <label className="dir-part-reader-slider">
                  <span className="dir-part-reader-preview" aria-hidden><Preview m={{ ...inkOf(inHand), ...(inHand === 'tx' ? { s: 'Abc' } : {}) }} ink={pen === 'mine' ? undefined : LAYER_INK[pen]} /></span>
                  <input type="range" min={WIDTH_RANGE[inHand][0]} max={WIDTH_RANGE[inHand][1]} step={inHand === 'pen' ? 0.1 : 0.5} value={inkOf(inHand).w}
                    aria-label={inHand === 'st' ? `Size of a new ${stampName(glyph)}, in points` : inHand === 'tx' ? 'Size, in points' : 'Thickness, in points'}
                    onChange={e => (inHand === 'st' ? sizeStamp(glyph, Number(e.target.value)) : tune(inHand, { w: clampWidth(inHand, Number(e.target.value)) }))} />
                  <output>{inkOf(inHand).w} pt</output>
                </label>
              </>}
              {faded && <>
                <h3>Opacity</h3>
                <label className="dir-part-reader-slider">
                  <span className="dir-part-reader-preview dir-part-reader-checks" aria-hidden><span style={{ background: pen === 'mine' ? paintOf(inHand, style.c) : LAYER_INK[pen], opacity: style.a }} /></span>
                  <input type="range" min={faintest} max={1} step={0.05} value={style.a} aria-label="Opacity" aria-valuetext={`${Math.round(style.a * 100)} percent`}
                    onChange={e => tune(inHand, { a: Math.min(1, Math.max(faintest, Math.round(Number(e.target.value) * 100) / 100)) })} />
                  <output>{Math.round(style.a * 100)} %</output>
                </label>
              </>}
              {/* The saved pen in hand (#reader-pens) is taken off the bar here; its marks stay. */}
              {styled && (tool === 'pen' || tool === 'hi') && penAt >= 0 && <div className="dir-part-reader-opts">
                {pens.length > 1 && <>
                  <Opt Icon={ArrowLeft} word="Move left" tip={`Move left: put the ${penWords(penNow)}, one place earlier on the bar. Or hold it on the bar and drag it`} off={penAt === 0} onClick={e => nudgePen(e, -1)} />
                  <Opt Icon={ArrowRight} word="Move right" tip={`Move right: put the ${penWords(penNow)}, one place later on the bar. Or hold it on the bar and drag it`} off={penAt === pens.length - 1} onClick={e => nudgePen(e, 1)} />
                </>}
                <Opt Icon={CopyPlus} word="Duplicate" tip={pens.length < PENS_MAX ? `Duplicate: put a second ${penWords(penNow)}, beside this one` : `The bar holds ${PENS_MAX} pens and is full`} off={pens.length >= PENS_MAX} onClick={copyPen} />
                <Opt Icon={Trash2} word="Delete pen" tip={`Delete pen: take the ${penWords(penNow)}, off the bar. What it drew stays`} onClick={removePen} />
              </div>}
            </div>
          )}
          {/* The layers, from their name on the bar (#reader-own-layers): what the pen writes on, which layers show, and what to do
              with this page's marks. Always here while marking, so that it can shrink back as it shuts. */}
          <LayersCard open={sheet === 'layers'} own={ownHere} at={pen === 'mine' ? ownId : pen} owner="You" shared={sharedRows} none={onPart && anySeat && !seat ? NOT_YOURS : ''}
            mayAdd={WRITES && onPart && !__ORG_STANDALONE__ ? {
              onOwn: patch => {
                // The pen stays where they had it. Off their own layers it comes back to one that shows.
                if (pen === 'mine') setOwnAt(m => new Map(m).set(onPart, ownId));
                else if (patch[ownAt.get(onPart) ?? '']?.h) setOwnAt(m => { const n = new Map(m); n.delete(onPart); return n; });
                saveOwn(onPart, patch);
                if (pen === 'mine' && patch[ownId]) setInkNote(patch[ownId].h ? `“${penName}” is hidden. Write on it and it shows again.` : '');
              },
              marks: id => { const pages = store.current.get(ownPath(onPart, id)); return pages ? [...pages.values()].reduce((n, d) => n + liveStrokes(d.strokes).length, 0) : null; },
              onFill: (to, from) => { void fillOwn(onPart, to, from); },
              onCopy: id => { const l = ownHere.find(x => x.id === id); if (l) void copyOwn(onPart, l); },
              copied: (marks && keptLayer(marks.ownerId)?.name) ?? null,
            } : undefined}
            onPick={writeOn} onShared={k => { if (onPart) toggleLayer(onPart, k); }}>{WRITES && onPart && marksOpts}</LayersCard>
          {/* The grip's menu (#reader-toolbar): the way to move the tools without dragging. */}
          {sheet === 'bar' && (
            <div className="dir-part-reader-sheet" role="group" aria-label="Move the marking tools">
              <div className="dir-part-reader-opts">
                <Opt Icon={ArrowUpToLine} word="Top" tip="Along the top of the page" on={barEdge(bar) === 'top'} onClick={e => barPick(e, 0)} />
                <Opt Icon={ArrowDownToLine} word="Bottom" tip="Along the bottom of the page, where the tools start" on={barEdge(bar) === 'bottom'} onClick={e => barPick(e, BAR_START)} />
              </div>
            </div>
          )}
          <span className="dir-part-reader-safe" aria-hidden />
          <span ref={barRef} className="dir-part-reader-tools" role="toolbar" aria-label="Marking tools"
            onPointerDown={gripDown} onPointerMove={gripMove} onPointerUp={gripUp} onPointerCancel={gripUp} onLostPointerCapture={gripUp}
            // Not while a finger has them: with less motion asked for, every move is a transition of no length, and its end put them back.
            onTransitionEnd={e => { if (e.target === e.currentTarget && !barDrag.current) barStill(); }}>
            <span className="dir-part-reader-bar">
            {/* Two rows, as in Newzik (#reader-two-rows): the page, the layer, the grip and the way out; then the bin, Undo and Redo,
                the pens, and the tools. Where the bar is narrow the pens and tools scroll together; on a short screen all is
                one row (member.css, by the bar's own width). */}
            {/* The page arrows: a finger that writes cannot tap the sides, and a finger tap straight after the Pencil can be lost. */}
            <span className="dir-part-reader-nav">
              <button type="button" onClick={() => { setSheet(null); setTray(false); turn(-1); }} disabled={page <= 1 && !halfOn} aria-label="Back, previous page" title="Previous page"><ChevronLeft size={22} aria-hidden /></button>
              <button type="button" onClick={() => { setSheet(null); setTray(false); turn(1); }} disabled={lastOn >= pages} aria-label="Next page" title="Next page"><ChevronRight size={22} aria-hidden /></button>
              <button type="button" className="dir-part-reader-layerbtn" aria-expanded={sheet === 'layers'} onClick={e => openSheet('layers', e.currentTarget)}
                style={pen === 'mine' ? undefined : { background: LAYER_INK[pen], color: '#fff' }} aria-label={`${penName}: writing here${pen === 'mine' ? '' : ', for everyone with this part'}. Layers`} title="Layers: what the pen writes on, and which layers show">
                {pen === 'mine' ? <Layers size={20} aria-hidden /> : <LayerShape kind={pen} />}<b>{penName}</b><ChevronDown size={14} aria-hidden />
              </button>
              <span className="dir-part-reader-at">{pageSaid} / {pCount}</span>
            </span>
            {/* The grip (#reader-toolbar): the whole bar drags the tools up or down the page, or throws them at the top or bottom
                (#reader-throw, #reader-bar-grab); this is what says so, and the way for a keyboard and a screen reader. A tap, Enter
                or Space opens its menu; the up and down keys move the tools. */}
            <button type="button" className="dir-part-reader-grip" aria-expanded={sheet === 'bar'} aria-label="Move the marking tools"
              title="Move the tools: drag the bar up or down by any part of it, throw it to the top or bottom, or tap here for a menu. The up and down keys move it too."
              onKeyDown={gripKey} onClick={e => { if (!barDrag.current) openSheet('bar', e.currentTarget); }}>
              <i aria-hidden />
            </button>
            <span className="dir-part-reader-out">
              {/* An open score can be put away while marking (#one-destination); reading, Score is in the "…" menu. */}
              {scoreOn && scoreDoor && <button type="button" className="dir-part-reader-scorebtn" aria-pressed onClick={() => { setScoreOn(false); setScore(sc => (sc?.failed ? null : sc)); }} aria-label="Hide the score" title="Hide the score"><BookOpen size={20} aria-hidden /></button>}
              {sendDoor}
              <button type="button" className="dir-part-reader-done" onClick={() => toggleMark()} aria-label="Done marking" title="Done marking">Done</button>
            </span>
            <span className="dir-part-reader-break" aria-hidden />
            <button type="button" className="dir-part-reader-bin" onClick={() => { setSheet(null); setTray(false); clearMarks(false); }} aria-label="Clear page: erase every mark on this page" title="Clear page (Undo brings the marks back)"><Trash2 size={20} aria-hidden /></button>
            <span className="dir-part-reader-hist">
              <button type="button" onClick={undoLast} disabled={!canUndo} aria-label="Undo" title="Undo"><Undo2 size={20} aria-hidden /></button>
              <button type="button" onClick={redoLast} disabled={!canRedo} aria-label="Redo" title="Redo"><Redo2 size={20} aria-hidden /></button>
            </span>
            <span className="dir-part-reader-strip">
            {/* The pens (#reader-pens): one tap takes one up, a second opens its colour, size and opacity. Plus puts a black pen
                at the end, in hand; a pen in hand that is not kept yet, it keeps. */}
            {penRow.length > 0 && <span ref={penRowRef} className="dir-part-reader-pens" role="group" aria-label="Pens">
              {penRow.map((p, i) => {
                const on = tool === p.t && (penAt < 0 ? samePen(p, penNow) : i === penAt);
                return (
                  <button key={i} ref={on ? inRow : undefined} type="button" data-new={i >= pens.length || undefined} aria-pressed={on} aria-expanded={on ? sheet === 'style' : undefined}
                    aria-label={`${penWords(p)}${i >= pens.length ? ', not saved' : ''}`} title={`${penWords(p)}${on ? '. Tap it again for its colour, size and opacity' : ''}. Hold it and drag to move it along the bar`}
                    onClick={e => {
                      if (on) { if (i < pens.length) setPenPick(i); openSheet('style', e.currentTarget); return; }
                      setSheet(null); setTray(false);
                      setPenPick(i);
                      restyle(p.t, { c: p.c, w: p.w, a: p.a }); pick(p.t);
                    }}><PenDot p={p} /></button>
                );
              })}
              <button type="button" className="dir-part-reader-plus" disabled={pens.length >= PENS_MAX}
                aria-label={penAt < 0 ? `Save this pen: ${penWords(penNow)}` : 'New pen: a black one, at the end of the bar'} title={penAt < 0 ? 'Save this pen' : 'New pen'}
                onClick={e => {
                  const plus = e.currentTarget, p: SavedPen = penAt < 0 ? penNow : { ...FIRST_PENS[0] };
                  flushSync(() => { setSheet(null); setTray(false); pick(p.t); keepPens([...pens, p]); setPenPick(pens.length); restyle(p.t, { c: p.c, w: p.w, a: p.a }); });
                  // The row stays scrolled to its end, where the new pen is.
                  plus.scrollIntoView({ block: 'nearest', inline: 'nearest' });
                  if (!plus.matches(':focus-visible')) panel.current?.focus({ preventScroll: true }); // or a pedal that sends Space adds another
                }}><Plus size={22} aria-hidden /></button>
            </span>}
            <span className="dir-part-reader-kinds">
            {/* The pen and the highlighter are the pens above, but on a shared layer, which has no colours to choose. */}
            {TOOLS.filter(([id]) => pen !== 'mine' || (id !== 'pen' && id !== 'hi')).map(([id, label, Icon]) => {
              const name = id === 'sh' ? `${label}: ${SHAPE_LIST.find(d => d.id === shape)?.word}` : label;
              return <button key={id} ref={tool === id ? inRow : undefined} type="button" aria-pressed={tool === id} aria-label={name} title={tool === id && id !== 'st' && id !== 'sh' ? `${name}. Tap it again for its colour, size and opacity` : name} aria-expanded={id === 'st' || id === 'sh' ? tool === id && tray : tool === id ? sheet === 'style' : undefined}
                onClick={e => {
                  // The tool already in hand: a second tap opens its options (colour, size, opacity) right there, as in Newzik (#reader-options).
                  // Stamps and Shapes open their tray instead.
                  if (tool === id && id !== 'st' && id !== 'sh') { openSheet('style', e.currentTarget); return; }
                  setSheet(null); if (id === 'st' || id === 'sh') { aimAt(e, '--rd-sheet-aim'); setTray(tool !== id || !tray); } else setTray(false); pick(id);
                }}>{id === 'sh' ? <ShapeIcon id={shape} /> : <Icon size={20} aria-hidden />}</button>;
            })}
            {/* What the pen writes on (a writer's own marks, or the shared layer) is chosen from its name, at the start of the bar (LayersCard).
                White-out is the paper's white whatever is picked, and a shared layer draws in its own colour: no colours for them, only
                a size (and for the layer an opacity). With the eraser in hand, the pen's. */}
            <button type="button" aria-expanded={tool === 'sh' ? tray : sheet === 'style'} onClick={e => { if (tool === 'sh') { setSheet(null); aimAt(e, '--rd-sheet-aim'); setTray(!tray); } else openSheet('style', e.currentTarget); }}
              aria-label={styled ? `Color, size and opacity: ${swatchOf(inHand, style.c).name}` : faded ? 'Size and opacity' : 'Size'} title={styled ? 'Color, size and opacity' : faded ? 'Size and opacity' : 'Size'}>
              <span className="dir-part-reader-swatch" style={{ background: styled ? paintOf(inHand, style.c) : 'transparent', opacity: styled ? Math.max(style.a, 0.35) : 1 }} />
            </button>
            {/* Select (#reader-select): last, so the tools reached for most keep their places; on a narrow phone the strip scrolls to it. */}
            <button ref={tool === 'sel' ? inRow : undefined} type="button" aria-pressed={tool === 'sel'} aria-label="Select: draw round marks, or tap one, to move, size, colour, copy or delete them" title="Select marks"
              onClick={() => { setSheet(null); setTray(false); pick('sel'); }}><Lasso size={20} aria-hidden /></button>
            {/* Snippets and pictures (#reader-pictures): drag a box round printed bars to copy them, then Paste; or put a photo on
                the page. Both on one's own copy, then moved, sized and deleted with Select. */}
            <button type="button" aria-pressed={tool === 'snip'} aria-label="Snippet: drag a box round printed bars to copy them, then Paste them on any page" title="Snippet: copy part of the page"
              onClick={() => { setSheet(null); setTray(false); pick('snip'); }}><SquareDashed size={20} aria-hidden /></button>
            <button type="button" aria-label="Picture: put a photo on this page, from the camera or your photos" title="Picture: from the camera or your photos"
              onClick={() => { setSheet(null); setTray(false); if (pictureOn()) pictureInput.current?.click(); }}><ImagePlus size={20} aria-hidden /></button>
            </span>
            </span>
            </span>
            <input ref={pictureInput} type="file" accept="image/*" hidden tabIndex={-1} aria-hidden
              onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void addPicture(f); }} />
          </span>
        </>)}</div>
      ) : (
      <div key="foot" className="dir-part-reader-foot" ref={measureFoot}>
        {!pages ? ' ' : concert ? (
          <span style={{ minHeight: 44, display: 'inline-flex', alignItems: 'center', fontWeight: 700 }}>
            {pageSaid}<span style={{ color: 'var(--dir-text-muted)', fontWeight: 600 }}>&nbsp;/ {pCount}</span>
          </span>
        ) : (<>
          {/* Reading, Newzik's foot (#reader-newzik): the piece before and after, the setlist and the
              recordings. The page number and the tools float over the page (#reader-pills). Icons only; each says its name in its label and tooltip. */}
          <span className="dir-part-reader-footleft">
            <button type="button" className="dir-part-reader-icon" disabled={!prevRow?.go} onClick={() => go(prevRow)} aria-label={prevRow ? `Previous piece: ${prevRow.title}` : 'No piece before this one'} title="Previous piece"><ArrowLeft size={24} aria-hidden /></button>
            {setlistOn && <button type="button" className="dir-part-reader-icon" aria-expanded={sheet === 'pieces'} onClick={e => { setFind(''); openSheet('pieces', e.currentTarget); }} aria-label={`Setlist: ${setRows.length} pieces`} title="Setlist"><ListMusic size={22} aria-hidden /></button>}
            <button type="button" className="dir-part-reader-icon" disabled={!nextRow?.go} onClick={() => go(nextRow)} aria-label={nextRow ? `Next piece: ${nextRow.title}` : 'No piece after this one'} title="Next piece"><ArrowRight size={24} aria-hidden /></button>
          </span>
          {/* The Setlist, a popover over the foot's left corner (#reader-setlist-footer; Grant, 2026-12-20: Newzik's). */}
          {sheet === 'pieces' && setlistOn && <div ref={shrinkBack} className="dir-part-reader-changes-at" data-at="foot"><div className="dir-part-reader-sheet" data-at="start" role="group" aria-label="Setlist">{setlistPanel}</div></div>}
          {/* Audio & Video (#reader-recordings-list): the piece's recordings, and the player bar: Play and Repeat pale until
              something is loaded, and Record, from the start as Newzik's (#reader-bar-start). */}
          {heard && !__ORG_STANDALONE__ && <button type="button" className="dir-part-reader-icon dir-part-reader-recs" aria-expanded={!!soundCard} aria-label="Recordings of this piece" title="Recordings"
            onClick={() => openSounds(soundCard ? '' : 'list')}><Music size={22} aria-hidden /></button>}
          {heard && !__ORG_STANDALONE__ && <span ref={setSoundBar} className="dir-part-reader-foot-sound" />}
          {/* Synced turns: one tap leaves. */}
          {sync && <button type="button" className="dir-part-reader-layer" onClick={() => setSync(null)} aria-label={sync.mode === 'lead' ? 'Stop leading the turns' : `Stop following ${sync.name}`}>{sync.mode === 'lead' ? 'Stop leading' : 'Stop following'}</button>}
        </>)}
      </div>
      )}
    </div>
  );
}
