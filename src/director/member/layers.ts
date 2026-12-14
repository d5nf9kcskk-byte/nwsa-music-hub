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
 * Loaded by plain Node too (the selfcheck, the emulator check): its one
 * import carries its `.ts`. Pinned by layers.selfcheck.ts.
 */
import { MAX_DOC_BYTES, liveStrokes, strokeBytes, type Stroke } from './markings.ts';

export type LayerKind = 'o' | 's';
/** Bottom to top: the Orchestra's marks, then the Section's, then the player's own. */
export const LAYER_KINDS = ['o', 's'] as const;
export const LAYER_NAME: Record<LayerKind, string> = { o: 'Orchestra', s: 'Section' };
/** The rules' cap on a published page, and how many sends a writer's log keeps. */
export const MAX_LAYER_STROKES = 1500;
export const MAX_SENDS = 30;
const MAX_NOTE = 300;
const MAX_NAME = 100;

type StrokeMap = Record<string, unknown>;
type Docs = ReadonlyMap<string, unknown>;
const isKind = (v: unknown): v is LayerKind => v === 'o' || v === 's';
const obj = (v: unknown): Record<string, unknown> | null => (v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : null);

/** What a draft is keyed on: markKey(draftPath(path, kind)) is its part key in the writer's own marks. */
export const draftPath = (path: string, kind: LayerKind) => `${path}#${kind}`;
export const layerPagesPath = (key: string) => `partLayers/${key}/pages`;
/** A published doc's id says whose it is; the rules hold the doc's own fields to it. Page 0 is the writer's log. */
export const layerDocId = (kind: LayerKind, page: number, by: string) => `${kind}${page}_${by}`;

/** One published doc, as far as it can be trusted: its id matches what it says it is. */
function read(id: string, v: unknown): { kind: LayerKind; by: string; page: number; d: Record<string, unknown> } | null {
  const d = obj(v);
  if (!d || !isKind(d.kind) || typeof d.by !== 'string' || !Number.isInteger(d.page)) return null;
  return layerDocId(d.kind, d.page as number, d.by) === id ? { kind: d.kind, by: d.by, page: d.page as number, d } : null;
}

/**
 * The marks of one layer to draw on a page, from every writer, oldest first.
 * `not`: leave this writer's out (they are drafting, and see their draft).
 */
export function layerStrokes(docs: Docs, kind: LayerKind, page: number, not?: string): [string, Stroke][] {
  const maps: StrokeMap[] = [];
  for (const [id, v] of docs) {
    const r = read(id, v);
    if (r && r.kind === kind && r.page === page && r.by !== not && obj(r.d.strokes)) maps.push(r.d.strokes as StrokeMap);
  }
  return liveStrokes(...maps);
}

/** Does this layer hold any mark on any page of the part? (Its switch shows only then.) */
export function layerHas(docs: Docs, kind: LayerKind): boolean {
  for (const [id, v] of docs) {
    const r = read(id, v);
    if (r && r.kind === kind && r.page > 0 && liveStrokes(obj(r.d.strokes) ?? undefined).length) return true;
  }
  return false;
}

// ── Sending ──
/** The live marks of one draft page (both of its docs), oldest first. */
export const draftLive = (draft: ReadonlyMap<string, { strokes?: StrokeMap }>, page: number): [string, Stroke][] =>
  liveStrokes(draft.get(`${page}`)?.strokes, draft.get(`${page}b`)?.strokes);

const sameStroke = (a: Stroke, b: Stroke) => a.tool === b.tool && a.color === b.color && a.w === b.w && a.pts === b.pts && a.g === b.g && a.t === b.t;

/** The pages where this writer's draft is not what they last sent, in order. */
export function changedPages(draft: ReadonlyMap<string, { strokes?: StrokeMap }>, docs: Docs, kind: LayerKind, by: string): number[] {
  const pages = new Set<number>();
  for (const id of draft.keys()) { const n = parseInt(id, 10); if (n > 0) pages.add(n); }
  for (const [id, v] of docs) { const r = read(id, v); if (r && r.kind === kind && r.by === by && r.page > 0) pages.add(r.page); }
  return [...pages].sort((a, b) => a - b).filter(page => {
    const mine = draftLive(draft, page);
    const sent = liveStrokes(obj(obj(docs.get(layerDocId(kind, page, by)))?.strokes) ?? undefined);
    return mine.length !== sent.length || mine.some(([id, s], i) => sent[i][0] !== id || !sameStroke(s, sent[i][1]));
  });
}

/**
 * The doc a Send writes for one page, whole: the draft's live strokes and no
 * tombstones. `left`: marks that did not fit (the rules' 1,500, or the doc's
 * size), newest first to go.
 */
export function publishedPage(kind: LayerKind, by: string, page: number, sha256: string, live: readonly [string, Stroke][], at: number, path?: string):
{ doc: Record<string, unknown>; left: number } {
  const strokes: Record<string, Stroke> = {};
  let bytes = 0, n = 0;
  for (const [id, s] of live) {
    const b = strokeBytes(id, s);
    if (n >= MAX_LAYER_STROKES || bytes + b > MAX_DOC_BYTES) break;
    strokes[id] = s;
    bytes += b;
    n++;
  }
  return { doc: { kind, by, page, sha256, strokes, at, ...(path ? { path: path.slice(0, 500) } : {}) }, left: live.length - n };
}

export interface Send { at: number; pages: number[]; note?: string }
export interface SendLine extends Send { kind: LayerKind; by: string; name: string }

const readSend = (v: unknown): Send | null => {
  const s = obj(v);
  if (!s || typeof s.at !== 'number' || !Array.isArray(s.pages)) return null;
  const pages = s.pages.filter((p): p is number => Number.isInteger(p) && p > 0 && p <= 9999).slice(0, 200);
  return { at: s.at, pages, ...(typeof s.note === 'string' && s.note ? { note: s.note.slice(0, MAX_NOTE) } : {}) };
};

/** A writer's log doc after one more Send: the last MAX_SENDS, oldest first. */
export function logDoc(kind: LayerKind, by: string, name: string, was: unknown, send: Send): Record<string, unknown> {
  const old = (Array.isArray(obj(was)?.sends) ? obj(was)!.sends as unknown[] : []).map(readSend).filter(s => s != null);
  const next: Send = { at: send.at, pages: send.pages.slice(0, 200), ...(send.note?.trim() ? { note: send.note.trim().slice(0, MAX_NOTE) } : {}) };
  return { kind, by, page: 0, name: name.slice(0, MAX_NAME), sends: [...old, next].slice(-MAX_SENDS) };
}

/** Every send on a part, newest first: who, when, which pages, the note. */
export function layerSends(docs: Docs): SendLine[] {
  const out: SendLine[] = [];
  for (const [id, v] of docs) {
    const r = read(id, v);
    if (!r || r.page !== 0 || !Array.isArray(r.d.sends)) continue;
    const name = typeof r.d.name === 'string' ? r.d.name.slice(0, MAX_NAME) : '';
    for (const s of r.d.sends.map(readSend)) if (s) out.push({ ...s, kind: r.kind, by: r.by, name });
  }
  return out.sort((a, b) => b.at - a.at);
}
