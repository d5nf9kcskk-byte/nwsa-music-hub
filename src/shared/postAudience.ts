/**
 * Who a post's phone alert is for, in words (#announce-push, personnel orgs):
 * "For Violin I", "For Violin I, Violin II and Viola". Blank for everyone.
 * The post itself stays readable by everyone.
 */
export function forSections(a: { sections?: string[] }): string {
  const s = a.sections ?? [];
  return s.length ? `For ${s.length > 1 ? `${s.slice(0, -1).join(', ')} and ` : ''}${s[s.length - 1]}` : '';
}
