/**
 * Shared layers on a part (#reader-layers, personnel orgs only): the half with
 * no Firestore and no screen in it. The whole design is one page,
 * docs/reader-layers.md.
 *
 * Two layers besides a player's own marks: Orchestra (`o`: Owner, Admin,
 * Librarian write) and Section (`s`: the principal, the concertmaster). A
 * layer belongs to one part FILE. A writer draws a draft in their own private
 * marks space (markings.ts, under `draftPath`), and a Send copies each page
 * that differs, whole, into the shared layer. Readers only ever see what was
 * sent. Each writer publishes their own docs, so two writers never overwrite
 * each other.
 *
 * A published doc holds its `strokes` and `sends` as JSON TEXT, never as
 * Firestore maps. A map key that another account chose (`constructor`,
 * `toString`) breaks the Firestore SDK of everyone listening (its compare
 * reads the key off Object.prototype; security review, 2026-12-13), and text
 * has a size the rules can cap. Everything parsed here is read as untrusted.
 *
 * Loaded by plain Node too (the selfcheck, the emulator check): its one
 * import carries its `.ts`. Pinned by layers.selfcheck.ts.
 */
import { alphaOf, liveStrokes, onPaper, stampBox, type Stroke } from './markings.ts';
import { readSpots, type Spot } from './spots.ts';
import { readFollowed, type Followed } from './follow.ts';
import { readSplits, type Split } from './halfSplit.ts';
import { readOrder, type Ord } from './pageOrder.ts';

export type LayerKind = 'o' | 's';
/** Bottom to top: the Orchestra's marks, then the Section's, then the player's own. */
export const LAYER_KINDS = ['o', 's'] as const;
export const LAYER_NAME: Record<LayerKind, string> = { o: 'Orchestra', s: 'Section' };
/** A published page's cap, in marks and in characters of JSON (the rules hold the second), and how many sends a writer's log keeps. */
export const MAX_LAYER_STROKES = 1500;
export const MAX_STROKES_TEXT = 250_000;
/** The last page of a part that takes shared marks (the rules' own number). */
export const MAX_LAYER_PAGE = 200;
export const MAX_SENDS = 30;
export const MAX_SENDS_TEXT = 40_000;
/** A stroke longer than this (10,000 points) is not drawn: no pen makes one. */
const MAX_PTS = 60_000;
/** A shared mark's colour, whatever pen made it. Never the only cue: `drawLayerTag` puts the layer's shape by each mark. */
export const LAYER_INK: Record<LayerKind, string> = { o: '#15803d', s: '#7e22ce' };
const MAX_NOTE = 300;
const MAX_NAME = 100;

type StrokeMap = Record<string, unknown>;
type Docs = ReadonlyMap<string, unknown>;
const isKind = (v: unknown): v is LayerKind => v === 'o' || v === 's';
const obj = (v: unknown): Record<string, unknown> | null => (v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : null);
/** JSON text another account wrote, or null. */
const parsed = (v: unknown): unknown => { if (typeof v !== 'string') return null; try { return JSON.parse(v); } catch { return null; } };
/** A published doc's live marks, oldest first; a stroke no pen could make is left out, and so is a picture
 *  (#reader-pictures): its bytes are in its writer's own space, which nobody else reads. */
const sentLive = (d: Record<string, unknown> | null | undefined): [string, Stroke][] =>
  liveStrokes(obj(parsed(d?.strokes)) ?? undefined).filter(([, s]) => s.pts.length <= MAX_PTS && s.tool !== 'im').slice(0, MAX_LAYER_STROKES);

/** What a draft is keyed on: markKey(draftPath(path, kind)) is its part key in the writer's own marks. */
export const draftPath = (path: string, kind: LayerKind) => `${path}#${kind}`;
export const layerPagesPath = (key: string) => `partLayers/${key}/pages`;
/** A published doc's id says whose it is; the rules hold the doc's own fields to it. Page 0 is the writer's log. */
export const layerDocId = (kind: LayerKind, page: number, by: string) => `${kind}${page}_${by}`;

/** One published doc, as far as it can be trusted: its id matches what it says it is. */
function read(id: string, v: unknown): { kind: LayerKind; by: string; page: number; d: Record<string, unknown> } | null {
  const d = obj(v);
  if (!d || !isKind(d.kind) || typeof d.by !== 'string' || !Number.isInteger(d.page)) return null;
  // Staff write the Orchestra layer and players the Section layer, never the other way (the rules' own line).
  if ((d.kind === 'o') !== d.by.startsWith('staff:')) return null;
  return layerDocId(d.kind, d.page as number, d.by) === id ? { kind: d.kind, by: d.by, page: d.page as number, d } : null;
}

/**
 * The marks of one layer to draw on a page, from every writer, oldest first.
 * `not`: leave this writer's out (they are drafting, and see their draft).
 */
export function layerStrokes(docs: Docs, kind: LayerKind, page: number, not?: string): [string, Stroke][] {
  const out: [string, Stroke][] = [];
  for (const [id, v] of docs) {
    const r = read(id, v);
    if (r && r.kind === kind && r.page === page && r.by !== not) out.push(...sentLive(r.d));
  }
  return out.sort((a, b) => a[1].t - b[1].t || (a[0] < b[0] ? -1 : 1));
}

/** Does this layer hold any mark on any page of the part? (Its switch shows only then.) */
export function layerHas(docs: Docs, kind: LayerKind): boolean {
  for (const [id, v] of docs) {
    const r = read(id, v);
    // Without reading the text (this runs on every draw of the reader): '{}' is a page sent empty.
    if (r && r.kind === kind && r.page > 0 && typeof r.d.strokes === 'string' && r.d.strokes.length > 2) return true;
  }
  return false;
}

// ── Sending ──
/** The live marks of one draft page (both of its docs), oldest first. Never a picture: a shared layer carries none. */
export const draftLive = (draft: ReadonlyMap<string, { strokes?: StrokeMap }>, page: number): [string, Stroke][] =>
  liveStrokes(draft.get(`${page}`)?.strokes, draft.get(`${page}b`)?.strokes).filter(([, s]) => s.tool !== 'im');

const sameStroke = (a: Stroke, b: Stroke) => a.tool === b.tool && a.color === b.color && a.w === b.w && a.pts === b.pts && a.g === b.g && a.s === b.s && a.a === b.a && a.k === b.k && a.f === b.f && a.i === b.i && a.r === b.r && a.t === b.t;

/** The pages where this writer's draft is not what they last sent, in order. */
export function changedPages(draft: ReadonlyMap<string, { strokes?: StrokeMap }>, docs: Docs, kind: LayerKind, by: string): number[] {
  const pages = new Set<number>();
  // Past MAX_LAYER_PAGE the rules take no shared page: marks there stay in the draft, and the rest still goes.
  for (const id of draft.keys()) { const n = parseInt(id, 10); if (n > 0 && n <= MAX_LAYER_PAGE) pages.add(n); }
  for (const [id, v] of docs) { const r = read(id, v); if (r && r.kind === kind && r.by === by && r.page > 0 && r.page <= MAX_LAYER_PAGE) pages.add(r.page); }
  return [...pages].sort((a, b) => a - b).filter(page => {
    const mine = draftLive(draft, page);
    const sent = sentLive(obj(docs.get(layerDocId(kind, page, by))));
    return mine.length !== sent.length || mine.some(([id, s], i) => sent[i][0] !== id || !sameStroke(s, sent[i][1]));
  });
}

/**
 * The doc a Send writes for one page, whole: the draft's live strokes as JSON
 * text, and no tombstones. `left`: marks that did not fit (1,500, or the
 * text's size), newest first to go.
 */
export function publishedPage(kind: LayerKind, by: string, page: number, sha256: string, live: readonly [string, Stroke][], at: number, path?: string):
{ doc: Record<string, unknown>; left: number } {
  // No prototype: an id is a key here, whatever it is called.
  const strokes: Record<string, Stroke> = Object.create(null);
  let text = 2, n = 0;
  for (const [id, s] of live) {
    const t = JSON.stringify(id).length + JSON.stringify(s).length + 2;
    if (n >= MAX_LAYER_STROKES || text + t > MAX_STROKES_TEXT) break;
    strokes[id] = s;
    text += t;
    n++;
  }
  return { doc: { kind, by, page, sha256, strokes: JSON.stringify(strokes), at, ...(path ? { path: path.slice(0, 500) } : {}) }, left: live.length - n };
}

export interface Send { at: number; pages: number[]; note?: string }
export interface SendLine extends Send { kind: LayerKind; by: string; name: string }

/** One log line as far as it can be trusted. `now`: a send is never later than this (a writer's clock, or a made-up time). */
const readSend = (v: unknown, now = Infinity): Send | null => {
  const s = obj(v);
  if (!s || typeof s.at !== 'number' || !Number.isFinite(s.at) || !Array.isArray(s.pages)) return null;
  const pages = [...new Set(s.pages.filter((p): p is number => Number.isInteger(p) && p > 0 && p <= MAX_LAYER_PAGE))].slice(0, 100);
  return { at: Math.min(s.at, now), pages, ...(typeof s.note === 'string' && s.note ? { note: s.note.slice(0, MAX_NOTE) } : {}) };
};
const sendsOf = (d: Record<string, unknown> | null | undefined): unknown[] => { const l = parsed(d?.sends); return Array.isArray(l) ? l.slice(-MAX_SENDS) : []; };

/**
 * A writer's log doc after one more Send: the last MAX_SENDS, oldest first, as
 * JSON text. Written with a MERGE: a Section writer's `name` is the Hub's own
 * (the grant writes it, and the rules let a client only leave it be), so it
 * is never in what a player sends. Staff sign the Orchestra layer themselves.
 */
export function logDoc(kind: LayerKind, by: string, name: string, was: unknown, send: Send): Record<string, unknown> {
  const old = sendsOf(obj(was)).map(v => readSend(v)).filter(s => s != null);
  const next: Send = { at: send.at, pages: send.pages.slice(0, 100), ...(send.note?.trim() ? { note: send.note.trim().slice(0, MAX_NOTE) } : {}) };
  let list = [...old, next].slice(-MAX_SENDS);
  while (list.length > 1 && JSON.stringify(list).length > MAX_SENDS_TEXT) list = list.slice(1);
  // `at`: when the log was last written. The rules hold it to the server's clock, and no send reads as later than it.
  return { kind, by, page: 0, ...(kind === 'o' ? { name: name.slice(0, MAX_NAME) } : {}), sends: JSON.stringify(list), at: send.at };
}

/** Every send on a part, newest first: who, when, which pages, the note. */
export function layerSends(docs: Docs, now = Date.now()): SendLine[] {
  const out: SendLine[] = [];
  for (const [id, v] of docs) {
    const r = read(id, v);
    if (!r || r.page !== 0) continue;
    const name = typeof r.d.name === 'string' ? r.d.name.slice(0, MAX_NAME) : '';
    // No send is later than its log was written (the rules hold THAT to the server's clock), nor than now.
    const cap = Math.min(now, typeof r.d.at === 'number' && Number.isFinite(r.d.at) ? r.d.at : now);
    for (const s of sendsOf(r.d).map(x => readSend(x, cap))) if (s) out.push({ ...s, kind: r.kind, by: r.by, name });
  }
  return out.sort((a, b) => b.at - a.at);
}

// ── Drawing ──
/** The layer's shape, centred on (x, y) in PDF points: a square for the Orchestra, a triangle for the Section. */
export function drawLayerTag(ctx: Pick<CanvasRenderingContext2D, 'beginPath' | 'rect' | 'moveTo' | 'lineTo' | 'closePath' | 'fill' | 'fillStyle' | 'globalAlpha'>, kind: LayerKind, x: number, y: number, r = 2.2, ink: string = LAYER_INK[kind]): void {
  ctx.globalAlpha = 1;
  ctx.fillStyle = ink;
  ctx.beginPath();
  if (kind === 'o') ctx.rect(x - r, y - r, 2 * r, 2 * r);
  else { ctx.moveTo(x, y - r * 1.3); ctx.lineTo(x + r * 1.3, y + r); ctx.lineTo(x - r * 1.3, y + r); ctx.closePath(); }
  ctx.fill();
}
/** Where a mark's shape sits: up and left of where the stroke starts, or of a stamp's own box (a clef is tall, a word wide). */
export const tagAt = (s: Stroke, xy: readonly number[]): [number, number] => {
  const b = s.tool === 'st' ? stampBox(s.g, s.w) : null;
  const dx = b ? b.w / 2 + 2 : s.tool === 'tx' ? s.w / 2 + 2 : 4, dy = b ? b.h / 2 + 2 : s.tool === 'tx' ? s.w / 2 + 2 : 4;
  return [Math.max(3, xy[0] - dx), Math.max(3, xy[1] - dy)];
};

/**
 * A mark on a layer that is not the one being written on, while the marking
 * tools are open (#reader-own-layers): drawn in GRAY_INK and see-through.
 * On the SCREEN only, and only then: never in reading, concert mode, Save or
 * Print, which draw with the same code. White-out and pictures lie on the paper
 * and stay as they are, or what they cover would come through.
 */
export const GRAY_INK = '#6b7280';
export const grayed = (m: Stroke): Stroke => (onPaper(m) ? m : { ...m, a: alphaOf(m) * 0.45 });

// ── A player's settings for one part (`prefs` in markings/{owner}/parts/{partKey}) ──
/** A crop box (#reader-crop): where the printed part sits on the page, as fractions of the page (0 to 1, top-left origin). */
/** `r` (#reader-straighten): the page turned about the middle of the box, in degrees, clockwise; left out when it is straight. */
export interface PartCrop { x: number; y: number; w: number; h: number; r?: number }
/** One page cut its own way, by the part file's own page. A box that is the whole page says that this page is not cut. */
export interface PageCrop extends Omit<PartCrop, 'r'> { p: number }
/** One page turned to straighten it. */
export interface PageTurn { p: number; r: number }
/** What a part's crops are made of: `crop` for every page, and `pc` for the pages that differ. A list and never a map: a save
 *  merges, and a map would keep the pages that were taken out of it. An app from before the list reads `crop` alone.
 *  `turn` is the pages that are turned: a list of its own, for an app from before it writes the other two whole. */
export type PartCrops = Pick<PartPrefs, 'crop' | 'pc' | 'turn'>;
const MIN_CROP = 0.05;
/** As far as a page is turned to straighten it, each way. */
export const MAX_TURN = 45;
/** As many pages as a part can have here. */
const MAX_PAGE = 999;
const WHOLE: PartCrop = { x: 0, y: 0, w: 1, h: 1 };
/** A box on the page and not too small, or null. */
function readBox(v: unknown): PartCrop | null {
  const c = obj(v);
  if (!c || ![c.x, c.y, c.w, c.h].every(n => typeof n === 'number' && Number.isFinite(n))) return null;
  const k = { x: c.x as number, y: c.y as number, w: c.w as number, h: c.h as number };
  return k.x < 0 || k.y < 0 || k.w < MIN_CROP || k.h < MIN_CROP || k.x + k.w > 1.0001 || k.y + k.h > 1.0001 ? null : k;
}
export const isWhole = (c: PartCrop) => c.x <= 0.001 && c.y <= 0.001 && c.w >= 0.999 && c.h >= 0.999;
/** Read through this: a box off the page, too small, or the whole page reads as no crop. */
export function readCrop(v: unknown): PartCrop | null {
  const k = readBox(v);
  return k && !isWhole(k) ? k : null;
}
const same = (a: PartCrop | null, b: PartCrop | null) => JSON.stringify(a) === JSON.stringify(b);
/** The pages cut their own way: one a page, in page order, the later of two; what cannot be read is left out. Entry 0 is the
 *  crop for every page that the list was made beside. An app from before the list changes that one alone, and means every page:
 *  then the two differ, and the list has had its day. */
function readPageCrops(v: unknown, crop: PartCrop | null): PageCrop[] {
  const beside = (Array.isArray(v) ? v : []).find(e => obj(e)?.p === 0);
  if (!beside || !same(readCrop(beside), crop)) return [];
  const got = new Map<number, PageCrop>();
  for (const e of Array.isArray(v) ? v : []) {
    const k = readBox(e), p = obj(e)?.p;
    if (k && Number.isInteger(p) && (p as number) >= 1 && (p as number) <= MAX_PAGE) got.set(p as number, { p: p as number, ...k });
  }
  return [...got.values()].sort((a, b) => a.p - b.p);
}
/** The pages that are turned, the same way: one a page, in page order. */
function readTurns(v: unknown): PageTurn[] {
  const got = new Map<number, PageTurn>();
  for (const e of Array.isArray(v) ? v : []) {
    const { p, r } = (obj(e) ?? {}) as Partial<PageTurn>;
    if (Number.isInteger(p) && p! >= 1 && p! <= MAX_PAGE && typeof r === 'number' && r !== 0 && Math.abs(r) <= MAX_TURN) got.set(p!, { p: p!, r });
  }
  return [...got.values()].sort((a, b) => a.p - b.p);
}
/** The crop of one page of a part: its own, else the one for every page; the whole page, where it is turned and not cut. null: none set by hand. */
export function cropFor({ crop, pc, turn }: PartCrops, p: number): PartCrop | null {
  const own = pc.find(c => c.p === p), box = own ? readCrop(own) : crop, r = turn.find(t => t.p === p)?.r;
  return r ? { ...(box ?? WHOLE), r } : box;
}
/** A box as it is kept: to a ten-thousandth of the page, and never past its edge. */
const tidyCrop = (c: PartCrop | null): PartCrop | null => {
  if (!c || isWhole(c)) return null;
  const r = (n: number) => Math.round(n * 1e4) / 1e4, x = r(c.x), y = r(c.y);
  return { x, y, w: Math.min(r(c.w), r(1 - x)), h: Math.min(r(c.h), r(1 - y)) };
};
/** A part's crops with some of its pages changed (null: no crop there), as they are saved. `count`: the pages it has: an
 *  entry past them goes. All alike is one crop and no list, which an app from before the list draws too. Otherwise the crop for
 *  every page stays as it was, and that app goes on showing it. */
export function packCrops(had: PartCrops, changed: ReadonlyMap<number, PartCrop | null>, count: number): PartCrops {
  const base = tidyCrop(had.crop), now = Array.from({ length: Math.min(count, MAX_PAGE) }, (_, i) => tidyCrop(changed.has(i + 1) ? changed.get(i + 1)! : cropFor(had, i + 1)));
  const turn = now.length ? now.flatMap((_, i) => { const p = i + 1, r = (changed.has(p) ? changed.get(p) : cropFor(had, p))?.r; return r ? [{ p, r }] : []; }) : had.turn;
  if (now.length && now.every(c => same(c, now[0]))) return { crop: now[0] ?? null, pc: [], turn };
  return { crop: base, turn, pc: [{ p: 0, ...(base ?? WHOLE) }, ...(now.length ? now.flatMap((c, i) => (same(c, base) ? [] : [{ p: i + 1, ...(c ?? WHOLE) }])) : had.pc)] }; // no pages at all is a count gone wrong, never a part with no crops
}
/** A crop box as points of one page: the corner, size and turn `cutOf` hands the page drawing. */
export const cropPoints = (c: PartCrop, full: { width: number; height: number }) => ({
  x: c.x * full.width, y: c.y * full.height, width: c.w * full.width, height: c.h * full.height, ...(c.r ? { r: c.r } : {}),
});

/** The player's own layers are on the same doc, at `prefs.own`, and are not here: they are read by readOwn and saved by writeOwn (ownLayers.ts), never whole. */
export interface PartPrefs {
  /** The crop box set by hand in Crop mode, on every page of the part that has none of its own (null: none). Read both through `cropFor`. */
  crop: PartCrop | null;
  /** The pages cut their own way (#reader-crop). */
  pc: PageCrop[];
  /** The pages turned to straighten them (#reader-straighten). */
  turn: PageTurn[];
  /** The shared layers switched off on this part. */
  hide: LayerKind[];
  /** The newest send this player has looked at (ms). */
  seen: number;
  /** How the page is shown (#reader-view): white margins cut off, the page's width fitted on a wide screen, the zoom it opens at (1 to MAX_ZOOM), darker ink for a faint scan. */
  trim: boolean;
  wide: boolean;
  zoom: number;
  boost: boolean;
  /** The player's bookmarks in this part file (#reader-bookmarks), by page. */
  bm: Bookmark[];
  /** Save and Print hand this part over as posted, without the marks (#reader-marked-pdf). */
  bare: boolean;
  /** ...and with its pages as posted: not cropped, straightened or in the player's own order (#reader-rearrange). */
  asis: boolean;
  /** Score view (#reader-score-view): on a screen wider than tall, this page and the next side by side. */
  two: boolean;
  /** The player's jumps and smart buttons on this part (#reader-jumps, spots.ts). */
  btn: Spot[];
  /** Where a half-page turn is cut (#reader-half-split, halfSplit.ts), by page; page 0 is every page. */
  hs: Split[];
  /** Where the pages turn as a recording plays (#reader-follow, follow.ts), a recording at a time. */
  fol: Followed[];
  /** The player's own order of the pages (#reader-rearrange, pageOrder.ts); empty is as posted. */
  ord: Ord;
}
/** A page of the part file (its own numbering, not a concert book's), the player's name for it and its colour (#rrggbb; none on an older one). */
export interface Bookmark { p: number; n: string; c?: string }
export const MAX_BOOKMARKS = 30;
const MAX_BOOKMARK_NAME = 40;
/** As far as two fingers zoom in. Newzik goes to about 4.3. It costs no more memory than 2 does: the page's canvas is at
 *  MAX_CANVAS_EDGE by then, and the ink never holds more than a screenful (#reader-ink-sharp). */
export const MAX_ZOOM = 4.5;
export const NO_PREFS: PartPrefs = { crop: null, pc: [], turn: [], hide: [], seen: 0, trim: false, wide: false, zoom: 1, boost: false, bm: [], bare: false, asis: false, two: false, btn: [], hs: [], ord: [], fol: [] };
/** The list with page `p` bookmarked as `name`; with no name, with that page's bookmark taken off. One a page, in page order. */
export function withBookmark(list: readonly Bookmark[], p: number, name?: string, c?: unknown): Bookmark[] {
  const n = name?.replace(/\s+/g, ' ').trim().slice(0, MAX_BOOKMARK_NAME);
  const rest = list.filter(b => b.p !== p);
  const colour = typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c) ? { c } : {};
  return (n ? [...rest, { p, n, ...colour }] : rest).sort((a, b) => a.p - b.p).slice(0, MAX_BOOKMARKS);
}
/** Read through this, always: anything it does not know is ignored. */
export function readPrefs(v: unknown): PartPrefs {
  const p = obj(obj(v)?.prefs) ?? {};
  return {
    hide: Array.isArray(p.hide) ? p.hide.filter(isKind) : [],
    seen: typeof p.seen === 'number' ? p.seen : 0,
    crop: readCrop(p.crop),
    pc: readPageCrops(p.pc, readCrop(p.crop)),
    turn: readTurns(p.turn),
    trim: p.trim === true,
    wide: p.wide === true,
    zoom: typeof p.zoom === 'number' && p.zoom > 1 && p.zoom <= MAX_ZOOM ? p.zoom : 1,
    boost: p.boost === true,
    bare: p.bare === true,
    asis: p.asis === true,
    two: p.two === true,
    btn: readSpots(p.btn),
    hs: readSplits(p.hs),
    fol: readFollowed(p.fol),
    ord: readOrder(p.ord),
    bm: (Array.isArray(p.bm) ? p.bm : []).reduce<Bookmark[]>((l, v) => {
      const b = obj(v);
      return b && Number.isInteger(b.p) && (b.p as number) >= 1 && (b.p as number) <= 999 && typeof b.n === 'string' ? withBookmark(l, b.p as number, b.n, b.c) : l;
    }, []),
  };
}
/** The sends on a part this player has not looked at; their own are never news. */
export const unseenSends = (docs: Docs, prefs: PartPrefs, me?: string): SendLine[] => layerSends(docs).filter(s => s.at > prefs.seen && s.by !== me);

/** What the Parts view says beside a player (#reader-fetch-table). */
export type FetchState = 'has' | 'old' | null;

/**
 * Was this player's device handed the copy of a part that is posted now? From
 * their fetch record (`partFetches/{personnelId}`, written only by the
 * memberPart function): 'has' that copy, 'old' an earlier one, null no
 * record. Found by path: the record's keys are hashes of it.
 */
export function fetchState(record: unknown, part: { path: string; sha256?: string }): FetchState {
  const hit = Object.values(obj(obj(record)?.parts) ?? {}).map(obj).find(f => f?.path === part.path);
  if (!hit) return null;
  return !part.sha256 || hit.sha256 === part.sha256 ? 'has' : 'old';
}
