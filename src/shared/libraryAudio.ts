/**
 * Audio with a piece (#reader-longtail, personnel orgs only;
 * docs/reader-longtail.md): one audio file a member already has, attached to
 * a piece of their own library. The words both sides stand on: the
 * `memberLibrary` function (functions/src/memberLibrary.ts) enforces them,
 * the reader only says them. Pure: imports nothing, runs nothing at import.
 * Pinned by libraryAudio.selfcheck.ts.
 *
 * The audio is a field of the piece's own record
 * (`library/{owner}/files/{id}.audio`, written only by the function) and one
 * object beside the library's (`members/library-audio/{owner}/{id}`): one a
 * piece, counted in the same quota, deleted with the piece, and never copied
 * when a piece is sent.
 */

/** The three kinds taken. Also in the Storage rule (scripts/gate-rules.mjs): change both. */
export const AUDIO_TYPES = ['audio/mpeg', 'audio/mp4', 'audio/wav'] as const;
export type AudioType = typeof AUDIO_TYPES[number];
export const isAudioType = (v: unknown): v is AudioType => (AUDIO_TYPES as readonly unknown[]).includes(v);

/** The ONE place an audio file's Storage path is built. Its name is its piece's id. */
export const audioPath = (owner: string, fileId: string) => `members/library-audio/${owner}/${fileId}`;

export const NOT_AUDIO = 'That file is not an MP3, M4A or WAV recording, so it was not added.';

/**
 * What a file is by its own first bytes (the type a browser names is only a
 * word): a WAV's RIFF header, an MP4 container's `ftyp` box, or an MP3's ID3
 * tag or first frame header. null: none of them.
 */
export function audioKind(b: Uint8Array): AudioType | null {
  const has = (i: number, s: string) => [...s].every((c, k) => b[i + k] === c.charCodeAt(0));
  if (b.length < 12) return null;
  if (has(0, 'RIFF') && has(8, 'WAVE')) return 'audio/wav';
  if (has(4, 'ftyp')) return 'audio/mp4';
  if (has(0, 'ID3')) return 'audio/mpeg';
  // An MPEG audio frame: eleven sync bits, then a version, layer, bit rate and sample rate that are not the reserved values.
  const frame = b[0] === 0xff && (b[1] & 0xe0) === 0xe0 && ((b[1] >> 3) & 3) !== 1 && ((b[1] >> 1) & 3) !== 0 && (b[2] >> 4) !== 15 && ((b[2] >> 2) & 3) !== 3;
  return frame ? 'audio/mpeg' : null;
}

/** What the reader reads of a piece's audio. */
export interface PieceAudio { state: 'pending' | 'ready'; size: number; type: AudioType; at: number }

/** A piece's `audio` field as the reader reads it. Nothing stored is trusted. null: none. */
export function audioOf(v: unknown): PieceAudio | null {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  if ((o.state !== 'pending' && o.state !== 'ready') || !isAudioType(o.type)) return null;
  const n = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) && x > 0 ? x : 0);
  return { state: o.state, size: n(o.size), type: o.type, at: n(o.at) };
}

/** The speeds the reader offers. Pitch is kept (the browser's own). */
export const AUDIO_SPEEDS = [0.5, 0.75, 1] as const;

/**
 * Recordings with any piece (#reader-recordings, personnel orgs only;
 * docs/reader-longtail.md): one private list a person, `library/{owner}/
 * recordings/{id}`, each row naming its PIECE, so every door to a piece (the
 * concert's book, a single part, the score, Repertoire) shows the same rows.
 * A device file's sound is one object at `recordingPath`; a
 * YouTube row holds the video's id and no sound. Written only by the
 * `memberLibrary` function, but for the name, which its owner may change.
 */
/** A person's own microphone takes are not here: they stay on the device and never reach the Hub. */
export const RECORDING_KINDS = ['file', 'youtube'] as const;
export type RecordingKind = typeof RECORDING_KINDS[number];
export const MAX_RECORDING_NAME = 200;
/** A piece's key: `part/<repertoire card id>` or `lib/<library file id>`. */
const PIECE_KEY = /^(part|lib)\/[^/]{1,200}$/;
const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;

/** The ONE place a recording's Storage path is built. Not the older `audioPath` folder: that one's sweep knows no recordings. */
export const recordingPath = (owner: string, id: string) => `members/recordings/${owner}/${id}`;

/** The piece a page belongs to, from the Storage path of the file it is in. '' for a page with none (TACET). Never the file: a piece's parts, its score and a replaced copy all give one key. */
export function pieceKeyOf(path: string | undefined): string {
  const [, room, piece, rest] = /^members\/(parts|library)\/([^/]+)\/([^/]+)/.exec(path ?? '') ?? [];
  const key = room === 'parts' ? `part/${piece}` : room === 'library' ? `lib/${rest}` : '';
  return PIECE_KEY.test(key) && !path!.includes('..') ? key : '';
}

const words = (v: unknown) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, MAX_RECORDING_NAME) : '');
export const cleanRecordingName = words;
/** "03 Largo_live.mp3" gives "03 Largo live": the name a file starts with. */
export const nameFromFile = (file: string) => words(file.replace(/\.[a-z0-9]{2,4}$/i, '').replace(/_+/g, ' ')) || 'Recording';

/** `title`: the piece's, in words, for the list of a person's recordings on other pieces. `name`: typed or confirmed by the person, never a title YouTube gave. */
export interface RecordingMeta { piece: string; title: string; kind: RecordingKind; name: string; video?: string }
export interface Recording extends RecordingMeta { id: string; state: 'pending' | 'ready'; size: number; type?: AudioType; at: number; share?: RecordingShare }

/** What a recording's row says, whatever was sent. null: no piece, no name, no such kind, or a YouTube row with no video. */
export function cleanRecording(v: unknown): RecordingMeta | null {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  const kind = RECORDING_KINDS.find(k => k === o.kind), name = words(o.name);
  if (!kind || !name || typeof o.piece !== 'string' || !PIECE_KEY.test(o.piece)) return null;
  const row = { piece: o.piece, title: words(o.title), kind, name };
  if (kind !== 'youtube') return row;
  return typeof o.video === 'string' && VIDEO_ID.test(o.video) ? { ...row, video: o.video } : null;
}

/** One stored row as the reader reads it. Nothing stored is trusted. null: not a row to show (one being deleted, or damaged). */
export function recordingOf(id: string, v: unknown): Recording | null {
  const row = cleanRecording(v), o = v as Record<string, unknown>;
  if (!row || (o.state !== 'pending' && o.state !== 'ready')) return null;
  if (row.kind !== 'youtube' && !isAudioType(o.type)) return null;
  const n = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) && x > 0 ? x : 0);
  const share = shareOf(o.share);
  return { ...row, id, state: o.state, size: n(o.size), ...(isAudioType(o.type) ? { type: o.type } : {}), at: n(o.at), ...(share ? { share } : {}) };
}

/**
 * Shared with the orchestra (#reader-share, docs/reader-longtail.md): a
 * recording an Owner, Admin or Librarian gave to every part of its piece, or
 * to some, each by the name the Hub posts it under (`label`), never a file
 * path: a replaced part keeps it. Kept as `share` on the recording's own row,
 * written only by the `memberLibrary` function.
 */
export type RecordingShare = { all: true } | { parts: string[] };
export const MAX_SHARE_PARTS = 200;

/** A share as stored or sent, or null: no share. A damaged one is no share, never a wider one. */
export function shareOf(v: unknown): RecordingShare | null {
  const o = (v && typeof v === 'object' ? v : {}) as { all?: unknown; parts?: unknown };
  if (o.all === true && o.parts === undefined) return { all: true };
  if (o.all !== undefined || !Array.isArray(o.parts) || !o.parts.length || o.parts.length > MAX_SHARE_PARTS) return null;
  return o.parts.every((p): p is string => typeof p === 'string' && !!p && p.length <= 200) ? { parts: [...new Set(o.parts)] } : null;
}

/**
 * Does this share reach a player who holds these parts of the piece? "All"
 * reaches everyone the Hub hands any part or score of it. A score every
 * called player may read (`study`) is nobody's part: naming the score reaches
 * the conductor alone, or one tick would reach the whole orchestra.
 */
export const shareReaches = (share: RecordingShare, held: readonly { label: string; study?: boolean }[]): boolean =>
  'all' in share ? held.length > 0 : held.some(h => !h.study && share.parts.includes(h.label));

/** What a player is told of a recording shared with them: never whose it is, or who else has it. */
export type SharedRecording = Pick<Recording, 'id' | 'kind' | 'name' | 'video' | 'size' | 'type' | 'at'>;

/** A shared recording's sound comes from the Hub in pieces of this size: a function's answer holds 10 MB, a recording 25. */
export const SOUND_SLICE = 8 * 1024 * 1024;
