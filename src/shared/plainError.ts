/**
 * What to tell a person when something they asked for failed.
 *
 * The Hub's own errors (`throw new Error('…')`) are written to be read, so their words are used. A database, storage or
 * browser error is not ("Missing or insufficient permissions."), so the caller's sentence is. A refusal by the rules gets
 * its own, because trying again changes nothing until the page is reloaded.
 */
export const REFUSED = 'The Hub did not accept that. Reload the page, then try again.';

/** A ref for a message drawn below a long form: it is brought into view. Give the element `key={text}`, so a new one is too. */
export const intoView = (n: HTMLElement | null) => n?.scrollIntoView({ block: 'nearest' });

export function plainError(e: unknown, fallback: string): string {
  const code = (e as { code?: unknown } | null)?.code;
  if (code === 'permission-denied' || code === 'storage/unauthorized') return REFUSED;
  // Firestore throws its own faults as a plain Error with no code.
  return e instanceof Error && e.name === 'Error' && code === undefined && e.message && !/INTERNAL (ASSERTION|UNHANDLED)/.test(e.message)
    ? e.message : fallback;
}
