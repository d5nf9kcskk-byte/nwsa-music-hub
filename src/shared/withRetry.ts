/** The code of an error that says the connection was lost: Storage's own, and orLost.ts's. */
export const LOST = 'storage/retry-limit-exceeded';

/**
 * Retries a flaky async step a few times with backoff before giving up.
 * Extracted from SubmissionForm.tsx's Phase 0 fix (#video-upload-reliability)
 * so the chunked-upload path (src/public/chunkedUpload.ts) can retry a
 * single failed chunk the same way, without a second copy of this logic.
 * What orLost.ts gave up on (`lost`) was waited for already and is not tried again. Storage's own error of the same code
 * is: it can come from one blip on a very slow piece, with the connection back.
 */
export async function withRetry<T>(fn: () => Promise<T>, attempts = 3, baseDelayMs = 1000): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await fn();
    } catch (e) {
      if (attempt >= attempts || (e as { lost?: unknown } | null)?.lost) throw e;
      await new Promise(resolve => setTimeout(resolve, baseDelayMs * 2 ** (attempt - 1)));
    }
  }
}
