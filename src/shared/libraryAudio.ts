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
