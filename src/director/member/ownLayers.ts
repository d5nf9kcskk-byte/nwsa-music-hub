/**
 * A player's OWN layers on a part (#reader-own-layers, personnel orgs only;
 * docs/reader-layers.md, "Layers of your own"). Nobody else ever sees them.
 *
 * Each is one more private marks space, the way a layer's draft is: the same
 * `markings/{owner}/parts/{key}/pages`, keyed on `ownPath(path, id)`. The
 * first one is the marks a player always had, on the part's own path, so
 * nothing they have written is moved or rewritten.
 *
 * The list is `prefs.own` on the part's settings doc, a MAP by layer id and
 * not a list, because settings are merged: two devices that each add a layer
 * with no signal keep both. (A list is replaced whole, and the marks on the
 * layer that lost would be in a space nothing names.) Deleting a layer sets
 * `x` on it, one write, as erasing a mark does: its marks stay as they were
 * and Put back brings them all.
 *
 * No imports and nothing run at import: the functions load it bare. Every
 * change is a patch for `prefs.own`, saved with writeOwn (markStore.ts) and
 * nothing else. NEVER save an empty patch: a merge of an empty map replaces
 * the whole list. Pinned by ownLayers.selfcheck.ts.
 */

/** The first layer: the player's marks on the part itself. It is always there and is never deleted. */
export const FIRST = 'my';
export const FIRST_NAME = 'My marks';
/** What a new layer is called until it is given a name. */
export const NEW_NAME = 'Layer';
/** The most layers of their own on one part, the first included: each is one more thing to listen to. */
export const MAX_OWN = 8;
/** The most a part ever holds, deleted ones too. The functions clear no more than this, so no more are made. */
export const MAX_EVER = 200;
export const MAX_NAME = 40;
const OWN_ID = /^[a-z0-9]{8}$/;

export interface OwnLayer {
  id: string;
  name: string;
  /** Higher is nearer the top. */
  order: number;
  hidden: boolean;
  /** When it was deleted (ms), or 0. */
  gone: number;
}
/** As stored: name, order, hidden, deleted. */
export type OwnPatch = Record<string, { n?: string; o?: number; h?: boolean; x?: number }>;

/** What a layer's marks are keyed on: markKey(ownPath(path, id)). */
export const ownPath = (path: string, id: string) => (id === FIRST ? path : `${path}#m${id}`);
/** Tidied, and cut by whole characters: half an emoji is not text the Hub's database can keep, and the layer would not save. */
export const cleanName = (n: string) => [...n.replace(/\p{Surrogate}/gu, '').replace(/\s+/g, ' ').trim()].slice(0, MAX_NAME).join('').trim();

const obj = (v: unknown): Record<string, unknown> | null => (v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : null);

/** Every layer `prefs.own` names, deleted ones too, top first. Read through this, always. The first layer is always in it. */
export function readOwn(v: unknown): OwnLayer[] {
  const all = obj(v) ?? {};
  return [FIRST, ...Object.keys(all).filter(id => OWN_ID.test(id))].map(id => {
    const d = obj(all[id]) ?? {}, num = (n: unknown) => (typeof n === 'number' && Number.isFinite(n) ? n : 0);
    return {
      id, name: (typeof d.n === 'string' && cleanName(d.n)) || (id === FIRST ? FIRST_NAME : NEW_NAME),
      order: num(d.o), hidden: d.h === true, gone: id === FIRST ? 0 : Math.max(0, num(d.x)),
    };
  }).sort((a, b) => b.order - a.order || (a.id === FIRST ? 1 : b.id === FIRST ? -1 : a.id < b.id ? -1 : 1));
}
export const liveOwn = (all: readonly OwnLayer[]) => all.filter(l => !l.gone);
/** The deleted ones, the latest first. */
export const goneOwn = (all: readonly OwnLayer[]) => all.filter(l => l.gone).sort((a, b) => b.gone - a.gone);
/** The most are in use: "+" and Put back say so. */
export const ownFull = (all: readonly OwnLayer[]) => liveOwn(all).length >= MAX_OWN;

/** Patch: a new layer on top. Null when the part can hold no more. `id`: newLayerId(). */
export function addOwn(all: readonly OwnLayer[], id: string, name: string): OwnPatch | null {
  if (ownFull(all) || all.length >= MAX_EVER || all.some(l => l.id === id)) return null;
  return { [id]: { n: cleanName(name) || NEW_NAME, o: Math.max(...all.map(l => l.order)) + 1 } };
}
/** Eight letters or digits, from the browser's own random numbers. */
export const newLayerId = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), b => (b % 36).toString(36)).join('');
/** Patch: a layer's name. Null for no name, or the one it has. */
export function renameOwn(all: readonly OwnLayer[], id: string, name: string): OwnPatch | null {
  const n = cleanName(name), l = all.find(x => x.id === id);
  return l && n && n !== l.name ? { [id]: { n } } : null;
}
/** Patch: one place up (-1) or down (1) among the layers in use. Null at the end of the list. */
export function moveOwn(all: readonly OwnLayer[], id: string, by: -1 | 1): OwnPatch | null {
  const list = liveOwn(all), from = list.findIndex(l => l.id === id), to = from + by;
  if (from < 0 || to < 0 || to >= list.length) return null;
  [list[from], list[to]] = [list[to], list[from]];
  return Object.fromEntries(list.map((l, i) => [l.id, list.length - 1 - i, l.order] as const).filter(([, o, was]) => o !== was).map(([k, o]) => [k, { o }]));
}
export const hideOwn = (id: string, hidden: boolean): OwnPatch => ({ [id]: { h: hidden } });
/** Patch: delete a layer. Null for the first, which stays. */
export const dropOwn = (id: string, now = Date.now()): OwnPatch | null => (id === FIRST ? null : { [id]: { x: now } });
/** Patch: a deleted layer back with every mark it had, shown unless Undo says it was hidden. Null when the part can hold no more. */
export const putBackOwn = (all: readonly OwnLayer[], id: string, hidden = false): OwnPatch | null => (ownFull(all) ? null : { [id]: { x: 0, h: hidden } });

/** `prefs.own` AS STORED (never readOwn's list) with a patch on it, as the Hub's merge leaves it: for a reader that may not save (`!WRITES`) and the fixtures. */
export const mergeOwn = (was: unknown, patch: OwnPatch): Record<string, unknown> => {
  const out = { ...obj(was) };
  for (const [id, p] of Object.entries(patch)) out[id] = { ...obj(out[id]), ...p };
  return out;
};
