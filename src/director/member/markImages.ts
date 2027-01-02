import { getBlob, getMetadata, ref as storageRef } from 'firebase/storage';
import { putFile } from '../../shared/putFile';
import { db } from '../firebase';
import { auth, storage } from '../firebaseAuth';
import { FIXTURES_ON } from '../hooks/fixtures';
import { MAX_PICTURE_BYTES, PICTURE_EDGE, markImagePath } from './markings';
import { MARK_IMAGES, getPart, listParts, putPart } from './partStore';
import { call } from './libraryStore';

/**
 * The pictures on a member's marks (#reader-pictures, personnel orgs only;
 * docs/reader-markings.md): a snippet of a printed page, or a photo from the
 * camera or the photo library. The mark (an `im` stroke, markings.ts) holds
 * the picture's id and its box; the bytes are one JPEG at
 * `members/markImages/<owner>/<id>` in Storage, which only that owner may read
 * or write (AISO's storage rules: no list, and the app never asks for a
 * download link).
 *
 * Kept on this device first, with the parts (partStore.ts: IndexedDB, deleted
 * at sign-out), so a picture draws with no signal and is never lost to one:
 * it waits there (`label: WAITING`) until Storage has it AND the Hub has taken
 * the download link Storage gave it off (memberLibrary `picture`). It is sent
 * again each time the reader or the player page opens and whenever the signal
 * comes back, and Sign out says how many are still waiting.
 * Loaded with the reader, never before.
 */

// A fixture build has no Storage: pictures stay on this device.
const fxOn = FIXTURES_ON && !db;
const uid = () => auth?.currentUser?.uid ?? (fxOn ? 'fixture' : '');
/** Kept on the device, not in Storage yet (or its link not taken off yet). */
const WAITING = 'waiting';
const JPEG = 'image/jpeg';
/** No answer in this long is no answer: Storage's own retries run for minutes, and nobody waits that long for a page. */
const READ_MS = 20_000;
const offline = () => typeof navigator !== 'undefined' && navigator.onLine === false;
const within = <T,>(p: Promise<T>, ms: number): Promise<T> =>
  new Promise((done, fail) => { const t = setTimeout(() => fail(new Error('slow')), ms); p.then(v => { clearTimeout(t); done(v); }, e => { clearTimeout(t); fail(e); }); });

/** A new picture's id: 20 letters and digits (IMAGE_ID). */
export function newImageId(): string {
  const abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  return Array.from(crypto.getRandomValues(new Uint8Array(20)), b => abc[b % 62]).join('');
}

/**
 * A picture as it is kept: a JPEG on white (a see-through PNG does not come out
 * black), at most PICTURE_EDGE pixels on its long side and MAX_PICTURE_BYTES.
 * Made smaller until it fits, which a picture that size always does.
 */
export async function toJpeg(src: CanvasImageSource, width: number, height: number): Promise<Uint8Array> {
  const c = document.createElement('canvas');
  try {
    let k = Math.min(1, PICTURE_EDGE / Math.max(width, height, 1));
    for (let i = 0; i < 4; i++, k *= 0.75) {
      c.width = Math.max(1, Math.round(width * k));
      c.height = Math.max(1, Math.round(height * k));
      const ctx = c.getContext('2d');
      if (!ctx) break;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(src, 0, 0, c.width, c.height);
      for (const q of [0.85, 0.7]) {
        const blob = await new Promise<Blob | null>(done => c.toBlob(done, JPEG, q));
        if (blob?.type === JPEG && blob.size <= MAX_PICTURE_BYTES) return new Uint8Array(await blob.arrayBuffer());
      }
    }
  } finally { c.width = c.height = 0; }
  throw new Error('picture');
}

const send = (path: string, bytes: Uint8Array) => putFile(storageRef(storage!, path), bytes, { contentType: JPEG }).then(() => {});
/** The Hub takes the download link Storage gave the upload off (memberLibrary `picture`). */
const unlink = (path: string) => call('picture', { id: path.slice(path.lastIndexOf('/') + 1) });
const sending = new Set<string>();

/** One picture kept on this device goes to Storage, once, and its link comes off. A failure leaves it waiting for the next try. */
async function upload(path: string): Promise<void> {
  const me = uid();
  if (fxOn || !storage || !me || offline() || sending.has(path)) return;
  sending.add(path);
  try {
    const kept = await getPart(me, path);
    if (kept?.label !== WAITING) return;
    // Sent only if Storage does not have it yet: a send whose answer was lost, or a link the Hub could not yet take
    // off, must not cost the bytes again each time (the rules take no second upload anyway).
    const there = await getMetadata(storageRef(storage!, path)).then(() => true, (e: { code?: string }) => (e?.code === 'storage/object-not-found' ? false : Promise.reject(e)));
    if (!there) await send(path, kept.bytes);
    await unlink(path);
    await putPart(me, { path, label: '', pieceTitle: '', bytes: kept.bytes });
  } catch { /* still waiting */ } finally { sending.delete(path); }
}

/** Every picture this device holds that is not yet safely in the Hub, sent (the reader or the player page opening, the signal back). */
export async function sendWaiting(): Promise<void> {
  const me = uid();
  if (fxOn || !me || offline()) return;
  for (const p of await listParts(me, MARK_IMAGES).catch(() => [])) if (p.label === WAITING) await upload(p.path);
}

/** How many pictures on this device have not reached the Hub. */
export async function picturesLeft(): Promise<number> {
  const me = uid();
  return fxOn || !me ? 0 : (await listParts(me, MARK_IMAGES)).filter(p => p.label === WAITING).length;
}

/** How many are left after one more try (at most `ms`). Sign out asks with it,
 *  on the player page and on the public menu's Sign out row (PersonnelEntry.tsx). */
export async function picturesWaiting(ms = 8_000): Promise<number> {
  if (fxOn || !uid()) return 0;
  await within(sendWaiting(), ms).catch(() => {});
  return picturesLeft().catch(() => 0);
}

/** A new picture of `owner`'s, kept here and on its way to Storage: its id, for the mark. */
export async function savePicture(owner: string, bytes: Uint8Array): Promise<string> {
  const id = newImageId(), path = markImagePath(owner, id), me = uid();
  if (!me || bytes.length > MAX_PICTURE_BYTES) throw new Error('picture');
  if (await putPart(me, { path, label: fxOn ? '' : WAITING, pieceTitle: '', bytes }).then(() => true, () => false)) void upload(path);
  // No room on the device (private browsing, a store held by an old tab): straight to Storage, or not at all.
  else if (fxOn || !storage || offline()) throw new Error('picture');
  else { await send(path, bytes); await unlink(path).catch(() => {}); }
  return id;
}

/** A picture's bytes: this device's copy, or (with `net`) Storage's, then kept here. */
async function bytesOf(path: string, net = true): Promise<Uint8Array> {
  const me = uid();
  const kept = me ? await getPart(me, path).catch(() => undefined) : undefined;
  if (kept) return kept.bytes;
  if (!net || fxOn || !storage || offline()) throw new Error('gone');
  const bytes = new Uint8Array(await (await within(getBlob(storageRef(storage, path)), READ_MS)).arrayBuffer());
  if (me) await putPart(me, { path, label: '', pieceTitle: '', bytes }).catch(() => {});
  return bytes;
}
const decode = async (path: string, net = true) => createImageBitmap(new Blob([await bytesOf(path, net) as BlobPart], { type: JPEG }));

// The pictures on screen, decoded, within a budget of pixels (an iPad's memory): the least recently drawn go first, but
// never one drawn in the last SEEN_MS (it is on screen: taking it would only decode it again, and again). One that did
// not load is tried again after a while (another device's picture may not have reached Storage yet).
type Slot = { bmp?: ImageBitmap; failed?: number; wait?: Promise<unknown>; seen?: number };
const pics = new Map<string, Slot>();
const heard = new Set<() => void>();
const PIXELS = 24_000_000;
const SEEN_MS = 2_000;
const RETRY_MS = 20_000;
const pixels = () => { let n = 0; for (const s of pics.values()) if (s.bmp) n += s.bmp.width * s.bmp.height; return n; };

/** Told each time a picture arrives, to draw the page again. */
export function onPictures(fn: () => void): () => void {
  heard.add(fn);
  return () => { heard.delete(fn); };
}

/** Every decoded picture let go (the reader closing). */
export function clearPictures(): void {
  for (const s of pics.values()) s.bmp?.close();
  pics.clear();
}

/** The picture to draw now, or null while it loads or when it cannot (a frame shows where it is). */
export function pictureOf(owner: string, id: string): ImageBitmap | null {
  const path = markImagePath(owner, id), slot = pics.get(path);
  if (slot?.bmp) { slot.seen = Date.now(); pics.delete(path); pics.set(path, slot); return slot.bmp; }
  if (slot?.wait || (slot?.failed !== undefined && Date.now() - slot.failed < RETRY_MS)) return null;
  const wait = decode(path).then(bmp => {
    // Closed while it loaded (the reader shut): not kept.
    if (pics.get(path)?.wait !== wait) { bmp.close(); return; }
    pics.set(path, { bmp, seen: Date.now() });
    const now = Date.now();
    for (const [k, s] of pics) {
      if (pixels() <= PIXELS) break;
      if (s.bmp && k !== path && now - (s.seen ?? 0) > SEEN_MS) { s.bmp.close(); pics.delete(k); }
    }
    for (const fn of heard) fn();
  }, () => { if (pics.get(path)?.wait === wait) pics.set(path, { failed: Date.now() }); });
  pics.set(path, { wait });
  return null;
}

/** Each picture named, decoded afresh for a marked copy (none if it cannot be had). The caller closes them, and hands every page
 *  the same `line`. */
export async function loadPictures(owner: string, ids: Iterable<string>, line: { up: boolean }): Promise<Map<string, ImageBitmap>> {
  const out = new Map<string, ImageBitmap>();
  // After one slow answer the rest come from this device only: a bad signal costs Save and Print one wait, not one each.
  for (const id of new Set(ids)) {
    const b = await decode(markImagePath(owner, id), line.up).catch((e: Error) => { if (e?.message === 'slow') line.up = false; return null; });
    if (b) out.set(id, b);
  }
  return out;
}
