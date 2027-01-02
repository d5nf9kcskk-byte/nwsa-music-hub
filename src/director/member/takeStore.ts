/**
 * A player's own takes (#reader-takes): what they recorded through this
 * device's microphone, kept on this device and nowhere else. Nothing here, or
 * in anything that uses it, sends a take to the Hub.
 *
 * Their own database, never the parts' (partStore.ts): that one is deleted
 * whole whenever the sign-in goes null, for a moment's lost session too, and a
 * part can be fetched again while a take cannot.
 *
 * A take is one small row and its pieces of sound, about two seconds each,
 * written as they are made, so a crash or a dead battery keeps what was played
 * until then. The row is written WITH every piece, in one transaction: no row
 * without sound, and its length is always what is really kept. Every key
 * starts with whose it is (`takesOwner`), and every read asks for one person's
 * range only, so another player on the same device never sees them.
 * Pinned by takes.selfcheck.ts and scripts/reader-takes.browser-check.mjs.
 */
import type { Followed } from './follow.ts';

export const TAKES_DB = 'hub-member-takes';
const ROWS = 'takes';
const SOUND = 'sound';

/** Whose takes: the address they sign in with. Never the account's id: a new password, or tying Google, makes a new account, and their takes would be lost to them. */
export const takesOwner = (who: { email?: string | null } | null | undefined): string => who?.email?.trim().toLowerCase() ?? '';

export interface Take {
  /** `takesOwner`. */
  uid: string;
  /** Which piece it was played from: the reader's piece key. */
  piece: string;
  /** When recording began. With uid and piece, the take's key. */
  at: number;
  /** The recorder's own type, codecs and all. */
  type: string;
  /** Where the music starts: the count-in before it is in the file. */
  offsetMs: number;
  /** How much is kept, count-in included. */
  ms: number;
  /** The player's own name for it; without one it is called by its date and time. */
  name?: string;
  /** Where the pages turn as it plays (#reader-follow), a part's path at a time: they stay with the take, on this device. */
  turns?: Followed[];
}

type Key = [string, string, number];
/** The ONE key a take lives under. No account or no piece, no take: it could never be told whose it is. */
export function takeKey(t: Pick<Take, 'uid' | 'piece' | 'at'>): Key {
  if (typeof t.uid !== 'string' || !t.uid) throw new Error('no signed-in account');
  if (typeof t.piece !== 'string' || !t.piece) throw new Error('no piece');
  if (!Number.isFinite(t.at)) throw new Error('no time');
  return [t.uid, t.piece, t.at];
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const two = (n: number) => String(n).padStart(2, '0');
/** "Take Dec 30, 2026, 10:33 AM", in the device's own time. */
export function takeName(t: Pick<Take, 'at' | 'name'>): string {
  if (t.name) return t.name;
  const d = new Date(t.at), h = d.getHours();
  return `Take ${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}, ${h % 12 || 12}:${two(d.getMinutes())} ${h < 12 ? 'AM' : 'PM'}`;
}

/** The file it is shared as: its name, less what a file's name may not hold. */
export const takeFileName = (t: Pick<Take, 'at' | 'name' | 'type'>): string =>
  `${takeName(t).replace(/[\\/:*?"<>|\p{Cc}]+/gu, '-').replace(/^\.+/, '')}.${t.type.includes('webm') ? 'webm' : 'm4a'}`;

/** Everything under a key: an array key sorts after every string and number, so [] closes the range. */
const under = (...k: (string | number)[]) => IDBKeyRange.bound(k, [...k, []]);

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(TAKES_DB, 1);
    req.onupgradeneeded = () => { req.result.createObjectStore(ROWS); req.result.createObjectStore(SOUND); };
    req.onsuccess = () => { const db = req.result; db.onversionchange = () => db.close(); resolve(db); };
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('the takes are held by another tab'));
  });
}

/** One transaction over both stores, settled once it commits. `strict`: on the disk, not only handed to the system.
 *  Safari's database can go silent with no error (several tabs open, the iPad incident): past `limitMs` it is called refused. */
async function run<T>(mode: IDBTransactionMode, fn: (rows: IDBObjectStore, sound: IDBObjectStore) => IDBRequest<T> | void, limitMs = 20_000): Promise<T> {
  let late = false, t: IDBTransaction | undefined, timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(() => { late = true; try { t?.abort(); } catch { /* it ended just now */ } reject(new Error('the takes did not answer')); }, limitMs);
  });
  try { return await Promise.race([limit, work()]); } finally { clearTimeout(timer); }

  async function work() {
    const db = await open();
    try {
      if (late) throw new Error('too late');
      return await new Promise<T>((resolve, reject) => {
        const tx = t = db.transaction([ROWS, SOUND], mode, { durability: 'strict' });
        let req: IDBRequest<T> | void;
        tx.oncomplete = () => resolve(req ? req.result : (undefined as T));
        // Not onerror: it comes first, before the transaction knows why (a full device).
        tx.onabort = () => reject(tx.error ?? new Error('the takes could not be written'));
        // Refused half way, none of it stands: a piece of sound without its row could never be found again.
        try { req = fn(tx.objectStore(ROWS), tx.objectStore(SOUND)); } catch (e) { reject(e); tx.abort(); }
      });
    } finally {
      db.close();
    }
  }
}

/** Piece of sound number `n`, and the row as it now stands. Writing the same one twice is harmless, so a write may be tried again.
 *  Bytes, not a Blob: Safari has lost Blobs kept in a database.
 *  False: the take was deleted while it was being made, and it is not brought back as sound with no beginning. */
export async function putSound(take: Take, n: number, bytes: ArrayBuffer): Promise<boolean> {
  const key = takeKey(take);
  let there = true, refused: unknown;
  await run('readwrite', (rows, sound) => {
    const got = rows.get(key);
    got.onsuccess = () => {
      if (n && !got.result) { there = false; return; }
      try {
        sound.put(bytes, [...key, n]);
        rows.put({ ...(got.result as Take | undefined), ...take }, key);
      } catch (e) { refused = e; got.transaction?.abort(); }
    };
  }, 4000).catch(e => { throw refused ?? e; });
  return there;
}

/** One account's takes, newest first: of one piece, or of every piece. */
export async function listTakes(uid: string, piece?: string, limitMs?: number): Promise<Take[]> {
  if (!uid || piece === '') return [];
  const all = await run<Take[]>('readonly', rows => rows.getAll(piece === undefined ? under(uid) : under(uid, piece)), limitMs);
  return all.sort((a, b) => b.at - a.at);
}

/** The take as one file, to play or to share. Compressed, about 1 MB a minute: never decoded here. */
export async function takeBlob(take: Take): Promise<Blob> {
  const parts = await run<ArrayBuffer[]>('readonly', (_, sound) => sound.getAll(under(...takeKey(take))));
  return new Blob(parts, { type: take.type });
}

/** Its row changed, as it is now. False: the take is gone. */
async function change(take: Take, to: (row: Take) => Take): Promise<boolean> {
  const key = takeKey(take);
  let there = false;
  await run('readwrite', rows => {
    const got = rows.get(key);
    got.onsuccess = () => {
      const row = got.result as Take | undefined;
      if (!row) return;
      there = true;
      rows.put(to(row), key);
    };
  });
  return there;
}
/** An empty name puts the date and time back. */
export const renameTake = (take: Take, typed: string): Promise<boolean> => {
  const name = typed.replace(/\s+/g, ' ').trim().slice(0, 80);
  return change(take, row => { const next: Take = { ...row, name }; if (!name) delete next.name; return next; });
};
export const keepTurns = (take: Take, turns: Followed[]): Promise<boolean> => change(take, row => ({ ...row, turns }));

export async function deleteTake(take: Take): Promise<void> {
  const key = takeKey(take);
  await run('readwrite', (rows, sound) => { rows.delete(key); sound.delete(under(...key)); });
}

/** Every take of one account, gone (sign-out, after the player has been asked: takesAtSignOut.ts). Another account's stay, and so do ones begun after `upTo`. */
export async function clearTakes(uid: string, upTo = Infinity, limitMs?: number): Promise<void> {
  if (!uid) return;
  await run('readwrite', (rows, sound) => {
    const got = rows.getAll(under(uid)) as IDBRequest<Take[]>;
    got.onsuccess = () => { for (const t of got.result) if (t.at <= upTo) { rows.delete(takeKey(t)); sound.delete(under(...takeKey(t))); } };
  }, limitMs);
}
