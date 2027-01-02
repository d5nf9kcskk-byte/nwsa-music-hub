/**
 * The parts a player has opened, kept on their device so the reader works
 * with no signal (#parts-reader, personnel orgs only).
 *
 * IndexedDB, not Cache Storage and never the service worker: the SW serves
 * public app code to anyone, and a member's part must never sit where a
 * signed-out visitor's request could be answered from it. Each record is
 * keyed by the signed-in account AND the members-only Storage path, and the
 * whole database is deleted on sign-out (`clearParts`), so a signed-out
 * device keeps no parts. Two stores under the same keys: the bytes, and a
 * small record per part that the list reads instead (`listParts`).
 * Pinned by partStore.selfcheck.ts.
 */

import type { PartRights } from '../../shared/partRights';
import type { ConcertSheet } from './playerPage';
export const PARTS_DB = 'hub-member-parts';
const STORE = 'parts';
/** One small record per part, beside its bytes, so drawing the list never
 *  reads a PDF (version 2; version 1 kept the bytes only). */
const META = 'meta';
/** A part's pages as pictures (#reader-page-images, version 3): one record per
 *  account, part copy (sha256) and size, beside the part, gone with it at sign-out. */
const PAGES = 'pages';

/** What the player page lists: everything about a kept part except its bytes. */
export interface StoredPart {
  key: string;
  uid: string;
  path: string;
  label: string;
  pieceTitle: string;
  sha256: string;
  savedAt: number;
  /** The part's rights when it was kept (#reader-addon): a hire part whose permission
   *  has ended is not reopened from here, even before the Hub answers. */
  rights?: PartRights;
}

/** A kept part with its bytes (getPart): what the reader opens. */
export interface KeptPart extends StoredPart {
  bytes: Uint8Array;
}

const metaOf = ({ key, uid, path, label, pieceTitle, sha256, savedAt, rights }: StoredPart): StoredPart =>
  ({ key, uid, path, label, pieceTitle, sha256, savedAt, ...(rights ? { rights } : {}) });

/** Where the Hub's parts live, and a member's own library files (#reader-library). */
const PARTS = 'members/parts/';
export const LIBRARY = 'members/library/';
/** The audio a member attached to a piece of their library (#reader-longtail): kept here too, under no list. */
const LIBRARY_AUDIO = 'members/library-audio/';
/** A member's recordings with any piece (#reader-recordings, audioStore.ts). */
export const RECORDINGS = 'members/recordings/';
/** The pictures on a member's marks (#reader-pictures, markImages.ts): kept here too, so they draw with no signal. */
export const MARK_IMAGES = 'members/markImages/';

/** The ONE key a stored part lives under. Refuses anything that is not a members-only part or the member's own file. */
export function partKey(uid: string, path: string): string {
  if (!uid) throw new Error('no signed-in account');
  if (!(path.startsWith(PARTS) || path.startsWith(LIBRARY) || path.startsWith(LIBRARY_AUDIO) || path.startsWith(RECORDINGS) || path.startsWith(MARK_IMAGES)) || path.includes('..')) throw new Error(`not a members-only part: ${path}`);
  return `${uid}|${path}`;
}

/** The stored copy is older than the file on the card. Unknown hashes never say "updated". */
export const isUpdated = (stored: { sha256: string } | undefined, currentSha: string | undefined): boolean =>
  !!stored && !!currentSha && !!stored.sha256 && stored.sha256 !== currentSha.toLowerCase();

/** "Czardas - Violin 1.pdf": what Save calls the file. No characters Files, Windows or forScore choke on. */
export const partFileName = (pieceTitle: string, label: string): string =>
  `${[pieceTitle, label].map(s => s.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim()).filter(Boolean).join(' - ') || 'Part'}.pdf`;

export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes as BufferSource));
  return Array.from(d, b => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Every connection closes itself when another tab upgrades or deletes the
 * database, so it never holds them up. A tab still on the old app (which has
 * no such hook) holding version 1 blocks the upgrade: that is refused at once,
 * so the caller downloads the part instead of waiting, and the connection that
 * opens once the old tab lets go is closed rather than kept.
 */
function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(PARTS_DB, 3);
    let blocked = false;
    req.onblocked = () => { blocked = true; reject(new Error('the parts store is held by another tab')); };
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'key' });
      if (!db.objectStoreNames.contains(PAGES)) db.createObjectStore(PAGES, { keyPath: 'key' });
      if (db.objectStoreNames.contains(META)) return;
      // A device on version 1 lists what it already keeps, read once here.
      const meta = db.createObjectStore(META, { keyPath: 'key' });
      const cursor = req.transaction!.objectStore(STORE).openCursor();
      cursor.onsuccess = () => {
        const c = cursor.result;
        if (!c) return;
        meta.put(metaOf(c.value as KeptPart));
        c.continue();
      };
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => db.close();
      if (blocked) db.close(); else resolve(db);
    };
    req.onerror = () => reject(req.error);
  });
}

/** One transaction over both stores, settled once it commits. */
async function run<T>(mode: IDBTransactionMode, fn: (t: IDBTransaction) => IDBRequest<T> | void): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const t = db.transaction([STORE, META], mode);
      const req = fn(t);
      t.oncomplete = () => resolve(req ? req.result : (undefined as T));
      t.onerror = t.onabort = () => reject(t.error);
    });
  } finally {
    db.close();
  }
}

export const getPart = (uid: string, path: string) =>
  run<KeptPart | undefined>('readonly', t => t.objectStore(STORE).get(partKey(uid, path)));

/** The key a part copy's pictures live under: the account, the copy's sha256 and the size. */
export function pagesKey(uid: string, sha256: string, size: string): string {
  if (!uid) throw new Error('no signed-in account');
  if (!/^[0-9a-f]{64}$/.test(sha256) || !/^[a-z]+$/.test(size)) throw new Error('not a part copy');
  return `${uid}|${sha256}|${size}`;
}

async function runPages<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const t = db.transaction([PAGES], mode);
      const req = fn(t.objectStore(PAGES));
      t.oncomplete = () => resolve(req ? req.result : (undefined as T));
      t.onerror = t.onabort = () => reject(t.error);
    });
  } finally {
    db.close();
  }
}

/** A part copy's pictures at one size, as the Hub sent them (a page bundle, src/shared/pageBundle.ts), or undefined. */
export const getPages = async (uid: string, sha256: string, size: string): Promise<Uint8Array | undefined> =>
  (await runPages<{ bytes: Uint8Array } | undefined>('readonly', st => st.get(pagesKey(uid, sha256, size))))?.bytes;

export const putPages = (uid: string, sha256: string, size: string, bytes: Uint8Array): Promise<void> =>
  runPages('readwrite', st => { st.put({ key: pagesKey(uid, sha256, size), bytes, savedAt: Date.now() }); });

/** The list: the small records only, never the bytes. The Hub's parts, or (`under` LIBRARY) the member's own files: never both, so the player page's lists stay the Hub's. */
export async function listParts(uid: string, under: string = PARTS): Promise<StoredPart[]> {
  const all = await run<StoredPart[]>('readonly', t => t.objectStore(META).getAll());
  return all.filter(p => p.uid === uid && p.path.startsWith(under));
}

/**
 * The list a tick may stand on: each part's stored bytes are read back and
 * hashed, and a part whose bytes no longer match the sha256 kept with them is
 * left out (so it is fetched again). Read one at a time: a part is a few MB.
 */
export async function listCheckedParts(uid: string): Promise<StoredPart[]> {
  const out: StoredPart[] = [];
  for (const p of await listParts(uid)) {
    const kept = await getPart(uid, p.path).catch(() => undefined);
    if (kept?.bytes && await sha256Hex(kept.bytes) === p.sha256) out.push(p);
  }
  return out;
}

export async function putPart(uid: string, part: Omit<KeptPart, 'key' | 'uid' | 'savedAt' | 'sha256'>): Promise<KeptPart> {
  const rec: KeptPart = { ...part, key: partKey(uid, part.path), uid, savedAt: Date.now(), sha256: await sha256Hex(part.bytes) };
  await run('readwrite', t => { t.objectStore(STORE).put(rec); t.objectStore(META).put(metaOf(rec)); });
  // Ask the browser not to evict it under storage pressure; a refusal is fine.
  void navigator.storage?.persist?.().catch(() => {});
  return rec;
}

/** One kept part, gone (a part the office no longer posts, removed by hand). */
export function deletePart(uid: string, path: string): Promise<void> {
  const key = partKey(uid, path);
  return run('readwrite', t => { t.objectStore(STORE).delete(key); t.objectStore(META).delete(key); });
}

/**
 * A part's bytes from the Hub's answer, telling `onProgress` the share
 * downloaded so far (0 to 1) when the answer gives its length. With no
 * length, or no stream to read, it reads the whole answer and says nothing.
 * With a length, the bytes land in one buffer of that size as they arrive
 * (one copy of the part in memory, not two), which grows if more come.
 */
export async function readPart(res: Response, onProgress: (done: number) => void): Promise<Uint8Array> {
  const total = Number(res.headers.get('content-length')) || 0;
  if (!total || !res.body) return new Uint8Array(await res.arrayBuffer());
  const reader = res.body.getReader();
  let out = new Uint8Array(total);
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (got + value.length > out.length) {
      const more = new Uint8Array(Math.max(out.length * 2, got + value.length));
      more.set(out.subarray(0, got));
      out = more;
    }
    out.set(value, got);
    got += value.length;
    onProgress(Math.min(got / total, 1));
  }
  // A copy only when the length was wrong, so what is kept is exactly the part.
  return got === out.length ? out : out.slice(0, got);
}

/** What a part's button says while it downloads: "Opening…", then "Opening… 40%". */
export const openingLabel = (done?: number): string =>
  done === undefined ? 'Opening…' : `Opening… ${Math.floor(Math.min(Math.max(done, 0), 1) * 100)}%`;

/**
 * The player this device last saw the Hub let in, by sign-in account id
 * (localStorage). It exists for ONE moment: the app reopened with no signal
 * before this device has a copy of the player's own Directors entry (the first
 * session after a sign-in keeps no Firestore copy, firestoreCache.ts). With no
 * answer in 8 seconds AuthGate opens the player page from it instead of
 * "Couldn't verify your access", so their saved parts still open. It opens the
 * page only: every read and write is still judged by the rules, and the live
 * watch takes over the moment the Hub answers. Set at a real grant, dropped by
 * a refusal and at sign-out (clearParts). Pinned by partStore.selfcheck.ts.
 */
const MEMBER_KEY = 'hub.memberUid';
const local = (): Storage | null => { try { return globalThis.localStorage ?? null; } catch { return null; } };
export function rememberMember(uid: string): void { try { local()?.setItem(MEMBER_KEY, uid); } catch { /* private mode */ } }
export function forgetMember(): void { try { local()?.removeItem(MEMBER_KEY); } catch { /* private mode */ } }
/** The saved sign's notes of what was not sent yet (`PRE` in saved.ts): whether there are any, and all of them gone. They go only once the person
 *  has agreed to lose it and the store is empty. Not in clearParts: that runs with the store still full. */
export const hasUnsent = (): boolean => { try { return Object.keys(localStorage).some(k => k.startsWith('hub.unsent.')); } catch { return false; } };
export function forgetUnsent(): void { try { for (const k of Object.keys(localStorage)) if (k.startsWith('hub.unsent.')) localStorage.removeItem(k); } catch { /* private mode */ } }
export const rememberedMember = (uid: string): boolean => { try { return !!uid && local()?.getItem(MEMBER_KEY) === uid; } catch { return false; } };
/** Whose library this account's is (#reader-library), so it lists and opens with no signal, before the Hub has said who is signed in. */
const OWNER_KEY = 'hub.libraryOwner';
export function rememberOwner(uid: string, owner: string): void { try { local()?.setItem(OWNER_KEY, `${uid}|${owner}`); } catch { /* private mode */ } }
export const rememberedOwner = (uid: string): string => {
  try { const v = local()?.getItem(OWNER_KEY) ?? ''; return uid && v.startsWith(`${uid}|`) ? v.slice(uid.length + 1) : ''; } catch { return ''; }
};
/** Any player's mark on this device: /director opens the light player door
 *  (PersonnelEntry.tsx) instead of downloading the staff app first. */
export const hasMemberMark = (): boolean => { try { return !!local()?.getItem(MEMBER_KEY); } catch { return false; } };

/**
 * Where the player was reading (#reader-resume). An iPhone or iPad closes a
 * web app when it wants the memory, mid-concert too, and starts it again at
 * its front page. So while the reader is open, what is open and its page are
 * noted here (localStorage); closing the reader drops the note. A start that
 * finds a note no older than RESUME_MS opens the same thing at the same
 * page. One player's note never opens for another, and sign-out drops it
 * (clearParts).
 * The note says WHAT was open in full (`what`: the part, or the book's
 * parts and TACET pages in order) and whose marks were on it (`owner`), so
 * the start needs nothing from the Hub: in a hall with no internet, or after
 * the call's listed end, the page knows no parts, and the stored copies
 * still open. It holds names and paths, never music.
 */
const OPEN_KEY = 'hub.partReader.open';
export const RESUME_MS = 6 * 60 * 60 * 1000;
export type OpenEntry = { part: { path: string; label: string }; pieceTitle: string } | { tacet: true; pieceTitle: string; composer?: string };
export type OpenWhat =
  | { kind: 'part'; path: string; label: string; pieceTitle: string }
  | { kind: 'book' | 'next'; call: { id: string; title?: string; type?: string; /** The book's first page (#concert-front). A note without one is a book without one, so its page numbers still hold. */ front?: ConcertSheet }; entries: OpenEntry[] };
/** `page`: as posted. `place`: where it was in the player's own order (#reader-rearrange), which may hold it twice. */
export interface OpenPlace { uid: string; what: OpenWhat; owner: string; page: number; place?: number; at: number }
const str = (v: unknown): v is string => typeof v === 'string' && v !== '';
const isWhat = (w: unknown): w is OpenWhat => {
  const o = w as { kind?: unknown; path?: unknown; label?: unknown; pieceTitle?: unknown; call?: { id?: unknown }; entries?: unknown } | null;
  if (!o || typeof o !== 'object') return false;
  if (o.kind === 'part') return str(o.path) && str(o.label) && typeof o.pieceTitle === 'string';
  return (o.kind === 'book' || o.kind === 'next') && str(o.call?.id) && Array.isArray(o.entries) && o.entries.length > 0
    && o.entries.every((e: { tacet?: unknown; pieceTitle?: unknown; part?: { path?: unknown; label?: unknown } } | null) => !!e && typeof e === 'object'
      && typeof e.pieceTitle === 'string' && (e.tacet === true || (str(e.part?.path) && str(e.part?.label))));
};
export function rememberOpen(place: Omit<OpenPlace, 'at'>, now = Date.now()): void {
  try { local()?.setItem(OPEN_KEY, JSON.stringify({ ...place, at: now })); } catch { /* private mode: it opens at the front page */ }
}
export function forgetOpen(): void { try { local()?.removeItem(OPEN_KEY); } catch { /* private mode */ } }
export function openPlace(uid: string, now = Date.now()): OpenPlace | null {
  try {
    const p = JSON.parse(local()?.getItem(OPEN_KEY) ?? 'null') as Partial<OpenPlace> | null;
    return p && uid && p.uid === uid && isWhat(p.what) && typeof p.owner === 'string'
      && typeof p.page === 'number' && Number.isInteger(p.page) && p.page >= 1 && (p.place === undefined || Number.isInteger(p.place))
      && typeof p.at === 'number' && now >= p.at && now - p.at <= RESUME_MS ? p as OpenPlace : null;
  } catch { return null; }
}

/**
 * When the player last opened each part on this device, and which copy
 * (#part-dates). localStorage, this device only, never sent, gone at sign-out
 * (clearParts). `since`: when this device began to note it, because a part kept
 * before then may well have been opened: the page says nothing about it rather
 * than "Not opened yet".
 */
const OPENED_KEY = 'hub.partsOpened';
declare const __ORG_YOUTUBE__: boolean;
export interface PartsOpened { uid: string; since: number; parts: Record<string, { sha256: string; at: number }> }
export function partsOpened(uid: string, now = Date.now()): PartsOpened {
  try {
    const o = JSON.parse(local()?.getItem(OPENED_KEY) ?? 'null') as PartsOpened | null;
    if (o && o.uid === uid && typeof o.since === 'number' && o.parts && typeof o.parts === 'object') return o;
  } catch { /* unreadable: begin again */ }
  const fresh: PartsOpened = { uid, since: now, parts: {} };
  try { local()?.setItem(OPENED_KEY, JSON.stringify(fresh)); } catch { /* private mode */ }
  return fresh;
}
/** `sha256` is the copy on screen, so an old copy opened with no signal never counts as the new one. */
export function notePartOpened(uid: string, path: string, sha256: string, now = Date.now()): void {
  const o = partsOpened(uid, now);
  o.parts[path] = { sha256, at: now };
  try { local()?.setItem(OPENED_KEY, JSON.stringify(o)); } catch { /* private mode */ }
}

/** How far apart the two refused reads must be before they count as a removal. */
export const REFUSAL_GAP_MS = 3000;

/**
 * Is this player really removed? One refused read proves nothing: App Check
 * refusing a token at a venue, or a rules deploy landing mid-session, refuses
 * an active player too, and clearing then would take every saved part away
 * before a concert. `read` asks the server afresh (true = the entry exists).
 * Removed = the server answers "no such entry", or refuses twice in a row
 * REFUSAL_GAP_MS apart. Anything else (no signal, an entry that is there)
 * answers false, and the caller keeps everything.
 */
export async function removalConfirmed(
  read: () => Promise<boolean>,
  wait: (ms: number) => Promise<void> = ms => new Promise(resolve => { setTimeout(resolve, ms); }),
): Promise<boolean> {
  for (let i = 0; i < 2; i++) {
    if (i) await wait(REFUSAL_GAP_MS);
    try {
      return !(await read());
    } catch (e) {
      if ((e as { code?: string } | null)?.code !== 'permission-denied') return false;
    }
  }
  return true;
}

/** How long sign-out waits for the parts to be deleted before it goes on. */
export const CLEAR_LIMIT_MS = 5000;

/**
 * Sign-out: every stored part, every account, and the remembered player, gone.
 * Resolves once the database is deleted. Another tab's connection closes itself
 * when asked (open), so a wait is rare; a tab that will not let go holds it up
 * for `limitMs` at most, and the delete still happens once that tab lets go.
 */
export function clearParts(limitMs = CLEAR_LIMIT_MS): Promise<void> {
  forgetMember();
  forgetOpen();
  try { local()?.removeItem(OWNER_KEY); local()?.removeItem(OPENED_KEY); if (typeof __ORG_YOUTUBE__ !== 'undefined' && __ORG_YOUTUBE__) { local()?.removeItem('hub.youtubeAgreed'); local()?.removeItem('hub.youtubeTitles'); } } catch { /* private mode */ }
  return new Promise(resolve => {
    const timer = setTimeout(resolve, limitMs);
    const done = () => { clearTimeout(timer); resolve(); };
    try {
      const req = indexedDB.deleteDatabase(PARTS_DB);
      req.onsuccess = req.onerror = done;
    } catch {
      done();
    }
  });
}
