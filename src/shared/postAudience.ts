/** A post's sections. A script may have written one name instead of a list. */
export const postSections = (a: { sections?: string[] | string | null }): string[] =>
  [a.sections ?? []].flat().map(String).filter(s => s.trim());

/**
 * Who a post's phone alert is for, in words (#announce-push, personnel orgs):
 * "For Violin I", "For Violin I, Violin II and Viola". Blank for everyone.
 * The post itself stays readable by everyone.
 */
export function forSections(a: { sections?: string[] }): string {
  const s = postSections(a);
  return s.length ? `For ${s.length > 1 ? `${s.slice(0, -1).join(', ')} and ` : ''}${s[s.length - 1]}` : '';
}
