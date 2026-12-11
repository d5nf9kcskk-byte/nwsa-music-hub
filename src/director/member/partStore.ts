/**
 * The parts a player has opened, kept on their device so the reader works
 * with no signal (#parts-reader, personnel orgs only).
 *
 * IndexedDB, not Cache Storage and never the service worker: the SW serves
 * public app code to anyone, and a member's part must never sit where a
 * signed-out visitor's request could be answered from it. Each record is
 * keyed by the signed-in account AND the members-only Storage path, and the
 * whole database is deleted on sign-out (`clearParts`), so a signed-out
 * device keeps no parts. Pinned by partStore.selfcheck.ts.
 */

export const PARTS_DB = 'hub-member-parts';
const STORE = 'parts';

export interface StoredPart {
  key: string;
  uid: string;
  path: string;
  label: string;
  pieceTitle: string;
  sha256: string;
  savedAt: number;
  bytes: Uint8Array;
}

/** The ONE key a stored part lives under. Refuses anything that is not a members-only part. */
export function partKey(uid: string, path: string): string {
  if (!uid) throw new Error('no signed-in account');
  if (!path.startsWith('members/parts/') || path.includes('..')) throw new Error(`not a members-only part: ${path}`);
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

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(PARTS_DB, 1);
    req.onupgradeneeded = () => { req.result.createObjectStore(STORE, { keyPath: 'key' }); };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const req = fn(db.transaction(STORE, mode).objectStore(STORE));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  } finally {
    db.close();
  }
}

export const getPart = (uid: string, path: string) =>
  run<StoredPart | undefined>('readonly', s => s.get(partKey(uid, path)));

export async function listParts(uid: string): Promise<StoredPart[]> {
  const all = await run<StoredPart[]>('readonly', s => s.getAll());
  return all.filter(p => p.uid === uid);
}

export async function putPart(uid: string, part: Omit<StoredPart, 'key' | 'uid' | 'savedAt' | 'sha256'>): Promise<StoredPart> {
  const rec: StoredPart = { ...part, key: partKey(uid, part.path), uid, savedAt: Date.now(), sha256: await sha256Hex(part.bytes) };
  await run('readwrite', s => s.put(rec));
  // Ask the browser not to evict it under storage pressure; a refusal is fine.
  void navigator.storage?.persist?.().catch(() => {});
  return rec;
}

/** One kept part, gone (a part the office no longer posts, removed by hand). */
export const deletePart = (uid: string, path: string) =>
  run<undefined>('readwrite', s => s.delete(partKey(uid, path)));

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
export const rememberedMember = (uid: string): boolean => { try { return !!uid && local()?.getItem(MEMBER_KEY) === uid; } catch { return false; } };
/** Any player's mark on this device: /director opens the light player door
 *  (PersonnelEntry.tsx) instead of downloading the staff app first. */
export const hasMemberMark = (): boolean => { try { return !!local()?.getItem(MEMBER_KEY); } catch { return false; } };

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

/** Sign-out: every stored part, every account, and the remembered player, gone. Resolves even if the browser blocks it. */
export function clearParts(): Promise<void> {
  forgetMember();
  return new Promise(resolve => {
    try {
      const req = indexedDB.deleteDatabase(PARTS_DB);
      req.onsuccess = req.onerror = req.onblocked = () => resolve();
    } catch {
      resolve();
    }
  });
}
