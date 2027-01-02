/** The reader's Settings (#reader-newzik; Grant, 2026-12-20: "Match Newzik exactly, but keep Save and
 *  Print at top"). One localStorage key, which follows the account (readerSetup.ts). Zero imports: any reader file may read it, and the school's bundle never does.
 *  `minis`, `autoHide`, `closeAfter` and `anim` are seams: the page strip, the bars that hide by themselves and the turn
 *  animation read them where they are built. */
export type Pedal = 'both' | 'arrows' | 'pages';
export type ReaderSettings = {
  sepia: boolean; minis: boolean; autoHide: boolean;
  closeAfter: 0 | 3 | 6 | 10; direct: boolean; fingers: boolean;
  anim: boolean; scrollMark: boolean; nextPiece: boolean; nextTitle: boolean; pedal: Pedal;
  /** Two pages showing: a turn moves one of them. */
  single: boolean;
  /** A page taller than the screen goes down slowly. */
  slow: boolean;
};
export const SETTINGS_KEY = 'hub.partReader.settings';
export const DEFAULT_SETTINGS: ReaderSettings = {
  sepia: false, minis: true, autoHide: true, closeAfter: 0, direct: true, fingers: true,
  anim: true, scrollMark: true, nextPiece: false, nextTitle: true, pedal: 'both', single: false, slow: false,
};
export function readSettings(): ReaderSettings {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? 'null');
    if (!v || typeof v !== 'object') return DEFAULT_SETTINGS;
    const out = { ...DEFAULT_SETTINGS } as Record<string, unknown>;
    for (const [k, d] of Object.entries(DEFAULT_SETTINGS)) {
      const x = (v as Record<string, unknown>)[k];
      if (typeof x === typeof d) out[k] = x;
    }
    if (![0, 3, 6, 10].includes(out.closeAfter as number)) out.closeAfter = 0;
    if (!['both', 'arrows', 'pages'].includes(out.pedal as string)) out.pedal = 'both';
    return out as ReaderSettings;
  } catch { return DEFAULT_SETTINGS; }
}
export function writeSettings(s: ReaderSettings) {
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(s)); } catch { /* private mode */ }
  try { window.dispatchEvent(new Event(SETTINGS_KEY)); } catch { /* no window */ }
}
/** Another device's values were just put on this one (PartReader's `setupCame`): an open card reads them. */
export const CAME_EVENT = 'hub.reader.came';
/** A card wrote one of those keys itself (the metronome, the tuner, the piano's A): the reader sends it on. */
export const KEPT_EVENT = 'hub.reader.kept';
export function keptWritten() {
  try { window.dispatchEvent(new Event(KEPT_EVENT)); } catch { /* no window */ }
}
/** The reader's keys (`hub.partReader.<name>`) that follow the account (#reader-setup, readerSetup.ts): one item each, or one
 *  for each thing in it. Any other key is this device's alone. */
export const SETUP_KEYS = { whole: ['pens', 'recentColors', 'erase', 'shape', 'stampFav', 'stampRecent', 'a4'], split: ['style', 'settings', 'stampSize', 'metro', 'tuner'] } as const;
/** Whose setup this device holds, and what the account's copy was when they last agreed. `at` and `base` come with the first reader opened. */
export const ACCOUNT_KEY = 'hub.partReader.account';
export type SetupRecord = { uid: string; tag: number; v?: 2; at?: Record<string, [number, unknown]>; base: { t: number; pens: unknown[] } };
/** An address as a number, so the address itself is not left on the device. */
const tagOf = (email?: string | null) => [...(email ?? '').trim().toLowerCase()].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261);
/**
 * The setup on this device is `who`'s from here on. Another person's goes first, so nobody sees or takes over the last
 * one's pens. The same person under a new account id (a new password, or Google tied, makes a new account) keeps theirs.
 * Called at every sign-in (AuthGate) and as a reader opens.
 */
export function claimSetup(ls: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>, who: { uid: string; email?: string | null }): void {
  try {
    let rec: SetupRecord | null = null;
    try { rec = JSON.parse(ls.getItem(ACCOUNT_KEY) ?? 'null') as SetupRecord | null; } catch { /* not ours */ }
    if (rec?.uid === who.uid) return;
    const tag = tagOf(who.email);
    if (rec && (!who.email || rec.tag !== tag)) for (const k of [...SETUP_KEYS.whole, ...SETUP_KEYS.split]) ls.removeItem(`hub.partReader.${k}`);
    ls.setItem(ACCOUNT_KEY, JSON.stringify({ uid: who.uid, tag, base: { t: 0, pens: [] } }));
  } catch { /* private mode: nothing is kept */ }
}
/** The same on this device's own storage, for the sign-in screen, which keeps nothing in localStorage itself. */
export const claimSetupHere = (who: { uid: string; email?: string | null }) => { try { claimSetup(localStorage, who); } catch { /* no storage here */ } };
/** Which keys a pedal in this mode turns with: arrows, Page Up and Down, or both. Space and Enter always count. */
export function pedalBy(mode: Pedal, key: string): 1 | -1 | 0 {
  const fwd = mode === 'arrows' ? ['ArrowRight', 'ArrowDown'] : mode === 'pages' ? ['PageDown'] : ['ArrowRight', 'ArrowDown', 'PageDown'];
  const back = mode === 'arrows' ? ['ArrowLeft', 'ArrowUp'] : mode === 'pages' ? ['PageUp'] : ['ArrowLeft', 'ArrowUp', 'PageUp'];
  return fwd.includes(key) || key === ' ' || key === 'Enter' ? 1 : back.includes(key) ? -1 : 0;
}
