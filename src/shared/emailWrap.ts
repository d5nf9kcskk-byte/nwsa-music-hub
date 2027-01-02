/**
 * An email typed in a box turns after "@" or a dot, not in the middle of a name (#email-boxes).
 *
 * No CSS does this (Chrome and iPhone Safari both split "@e|xample", Jan 2027), and a box's value cannot hold a
 * <wbr>. So the text's room is narrowed (padding-right) to a width at which the browser's own break lands there.
 * The value, caret, autofill and VoiceOver are the browser's, untouched. Where no width does it (large text, a
 * narrow box, a long part with no dot), the box is left as it was.
 */
const SAME = ['fontFamily', 'fontSize', 'fontStyle', 'fontWeight', 'fontStretch', 'fontVariant',
  'letterSpacing', 'wordSpacing', 'textTransform'] as const;
let mirror: HTMLDivElement | null = null;

export function emailWrap(t: HTMLTextAreaElement): void {
  t.style.paddingRight = '';
  const v = t.value;
  if (!/^\S+@\S+$/.test(v)) return;
  const cs = getComputedStyle(t);
  const pad = parseFloat(cs.paddingRight);
  // Not clientWidth: until the box has grown to two lines a scrollbar can take part of it, for that moment only.
  const room = t.offsetWidth - parseFloat(cs.borderLeftWidth) - parseFloat(cs.borderRightWidth) - parseFloat(cs.paddingLeft) - pad;
  if (!mirror) {
    mirror = document.createElement('div');
    mirror.setAttribute('aria-hidden', 'true');
    mirror.style.cssText = 'position:absolute;top:0;left:-9999px;visibility:hidden;white-space:pre-wrap;overflow-wrap:anywhere';
    document.body.appendChild(mirror);
  }
  const m = mirror;
  for (const k of SAME) m.style[k] = cs[k];
  m.textContent = v;
  const text = m.firstChild as Text;
  const at = document.createRange();
  /** At this width, does every new line start after "@", a dot, or a hyphen (where a browser turns anyway)? */
  const clean = (width: number): boolean => {
    m.style.width = `${width}px`;
    let top: number | undefined;
    for (let i = 0; i < v.length; i++) {
      at.setStart(text, i);
      at.setEnd(text, i + 1);
      const y = at.getBoundingClientRect().top;
      if (top !== undefined && y > top + 2 && !'@.-'.includes(v[i - 1])) return false;
      top = y;
    }
    return true;
  };
  // Widest first, and never under half the box.
  for (let w = room; w >= room / 2; w--) {
    if (!clean(w)) continue;
    if (w < room) t.style.paddingRight = `${pad + room - w}px`;
    break;
  }
  m.textContent = '';
}
