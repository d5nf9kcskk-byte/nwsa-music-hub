import { getBlob, getMetadata, ref as storageRef, uploadBytes } from 'firebase/storage';
import { db } from '../firebase';
import { auth, storage } from '../firebaseAuth';
import { FIXTURES_ON } from '../hooks/fixtures';
import { MAX_PICTURE_BYTES, PICTURE_EDGE, markImagePath } from './markings';
import { MARK_IMAGES, getPart, listParts, putPart } from './partStore';

/**
 * The pictures on a member's marks (#reader-pictures, personnel orgs only;
 * docs/reader-markings.md): a snippet of a printed page, or a photo from the
 * camera or the photo library. The mark (an `im` stroke, markings.ts) holds
 * the picture's id and its box; the bytes are one JPEG at
 * `members/markImages/<owner>/<id>` in Storage, which only that owner may read
 * or write (AISO's storage rules: no list, no download link, ever).
 *
 * Kept on this device first, with the parts (partStore.ts: IndexedDB, deleted
 * at sign-out), so a picture draws with no signal and is never lost to one:
 * it waits there (`label: WAITING`) until Storage has it, and is sent again
 * each time the reader opens and whenever the signal comes back.
 * Loaded with the reader, never before.
 */

// A fixture build has no Storage: pictures stay on this device.
const fxOn = FIXTURES_ON && !db;
const uid = () => auth?.currentUser?.uid ?? (fxOn ? 'fixture' : '');
/** Kept on the device, not in Storage yet. */
const WAITING = 'waiting';
const JPEG = 'image/jpeg';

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

const send = (path: string, bytes: Uint8Array) => uploadBytes(storageRef(storage!, path), bytes, { contentType: JPEG }).then(() => {});
const sending = new Set<string>();

/** One picture kept on this device goes to Storage, once. A failure leaves it waiting for the next try. */
async function upload(path: string): Promise<void> {
  const me = uid();
  if (fxOn || !storage || !me || sending.has(path)) return;
  sending.add(path);
  try {
    const kept = await getPart(me, path);
    if (kept?.label !== WAITING) return;
    // Refused because it is already there (a send whose answer was lost: the rules take no second one), it is sent.
    await send(path, kept.bytes).catch(() => getMetadata(storageRef(storage!, path)));
    await putPart(me, { path, label: '', pieceTitle: '', bytes: kept.bytes });
  } catch { /* still waiting */ } finally { sending.delete(path); }
}

/** Every picture this device holds that Storage does not have yet, sent (the reader opening, the signal back). */
export async function sendWaiting(): Promise<void> {
  const me = uid();
  if (fxOn || !me) return;
  for (const p of await listParts(me, MARK_IMAGES).catch(() => [])) if (p.label === WAITING) await upload(p.path);
}

/** A new picture of `owner`'s, kept here and on its way to Storage: its id, for the mark. */
export async function savePicture(owner: string, bytes: Uint8Array): Promise<string> {
  const id = newImageId(), path = markImagePath(owner, id), me = uid();
  if (!me || bytes.length > MAX_PICTURE_BYTES) throw new Error('picture');
  if (await putPart(me, { path, label: fxOn ? '' : WAITING, pieceTitle: '', bytes }).then(() => true, () => false)) void upload(path);
  // No room on the device (private browsing, a store held by an old tab): straight to Storage, or not at all.
  else if (fxOn || !storage) throw new Error('picture');
  else await send(path, bytes);
  return id;
}

/** A picture's bytes: this device's copy, or Storage's (then kept here). */
async function bytesOf(path: string): Promise<Uint8Array> {
  const me = uid();
  const kept = me ? await getPart(me, path).catch(() => undefined) : undefined;
  if (kept) return kept.bytes;
  if (fxOn || !storage) throw new Error('gone');
  const bytes = new Uint8Array(await (await getBlob(storageRef(storage, path))).arrayBuffer());
  if (me) await putPart(me, { path, label: '', pieceTitle: '', bytes }).catch(() => {});
  return bytes;
}
const decode = async (path: string) => createImageBitmap(new Blob([await bytesOf(path) as BlobPart], { type: JPEG }));

// The pictures on screen, decoded: the most recently drawn first to stay, within a budget of pixels (an iPad's memory).
// One that did not load is tried again after a while (another device's picture may not have reached Storage yet).
type Slot = { bmp?: ImageBitmap; failed?: number; wait?: Promise<unknown> };
const pics = new Map<string, Slot>();
const heard = new Set<() => void>();
const PIXELS = 32_000_000;
const RETRY_MS = 20_000;
const pixels = () => { let n = 0; for (const s of pics.values()) if (s.bmp) n += s.bmp.width * s.bmp.height; return n; };

/** Told each time a picture arrives, to draw the page again. */
export function onPictures(fn: () => void): () => void {
  heard.add(fn);
  return () => { heard.delete(fn); };
}

/** The picture to draw now, or null while it loads or when it cannot (a frame shows where it is). */
export function pictureOf(owner: string, id: string): ImageBitmap | null {
  const path = markImagePath(owner, id), slot = pics.get(path);
  if (slot?.bmp) { pics.delete(path); pics.set(path, slot); return slot.bmp; }
  if (slot?.wait || (slot?.failed !== undefined && Date.now() - slot.failed < RETRY_MS)) return null;
  const wait = decode(path).then(bmp => {
    pics.set(path, { bmp });
    for (const [k, s] of pics) { if (pixels() <= PIXELS || k === path) break; if (s.bmp) { s.bmp.close(); pics.delete(k); } }
    for (const fn of heard) fn();
  }, () => { pics.set(path, { failed: Date.now() }); });
  pics.set(path, { wait });
  return null;
}

/** Each picture named, decoded afresh for a marked copy (none if it cannot be had). The caller closes them. */
export async function loadPictures(owner: string, ids: Iterable<string>): Promise<Map<string, ImageBitmap>> {
  const out = new Map<string, ImageBitmap>();
  for (const id of new Set(ids)) { const b = await decode(markImagePath(owner, id)).catch(() => null); if (b) out.set(id, b); }
  return out;
}
