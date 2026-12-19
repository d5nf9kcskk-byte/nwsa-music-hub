/**
 * The standalone reader's own limits (docs/fair-copy/reader-standalone.md).
 * Its own file, not src/shared/library.ts: an orchestra's function bundles
 * library.ts, and a constant added there lands in that bundle even unused.
 * Pure: imports nothing, runs nothing at import.
 */

/**
 * One file: one person's own scores, large scans included. A recording stays
 * library.ts's MAX_FILE_BYTES. The reader's Storage rule and function say the
 * same: change all three.
 */
export const READER_FILE_BYTES = 200 * 1024 * 1024;
