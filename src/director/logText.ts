/**
 * The longest name and detail a sign-in receipt (`loginEvents`) or an
 * activity entry (`activityLog`) may carry, as firestore.rules bounds them.
 * recordLogin and recordActivity clip to these themselves, so a long event
 * title or display name is still logged, shortened, and never refused.
 * Zero imports, so the self-check loads it bare.
 */
export const LOG_NAME_MAX = 300;
export const LOG_DETAIL_MAX = 500;

/** At most `max` characters, never ending on half of a two-part character. */
export function clipLogText(s: string, max: number): string {
  return s.length <= max ? s : s.slice(0, max).replace(/[\uD800-\uDBFF]$/, '');
}
