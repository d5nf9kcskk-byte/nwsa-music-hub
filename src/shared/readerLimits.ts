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

/**
 * The room one library has: everyone's, and the one account the deploy names
 * as the owner's (READER_OWNER_EMAIL, a repository secret, never in the repo).
 * The reader's function writes it on the library's own record, which no
 * device may write (firestore.reader.rules).
 */
export const READER_QUOTA_BYTES = 500 * 1024 * 1024;
export const READER_OWNER_QUOTA_BYTES = 20 * 1024 * 1024 * 1024;

/** How long an upload's ticket stands: 200 MB on a slow line takes a while. */
export const READER_PENDING_MS = 60 * 60 * 1000;
