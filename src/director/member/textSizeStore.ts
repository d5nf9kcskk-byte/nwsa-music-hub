/**
 * A player's own text size (#tech-averse, Dec 2026). The player page already
 * follows the phone's Larger Text setting (memberScale.css), but most people
 * never find that setting. This is the same scale with a choice of our own,
 * one tap away on the page (Aa in the header, and in Help) and on the sign-in
 * screen before it. It multiplies the page's unit (--m-zoom in
 * memberScale.css), so the phone's own setting still counts too.
 *
 * Kept per device in localStorage, like the public site's Aa (#44). Applied
 * on <html> as data-m-size, at import, so the first paint already has it.
 * Personnel builds only: nothing in the school's bundle imports this.
 */
export const TEXT_SIZE_KEY = 'hub.member.textSize';

export const TEXT_SIZES = [
  { id: 'normal', label: 'Normal', zoom: 1 },
  { id: 'larger', label: 'Larger', zoom: 1.2 },
  { id: 'largest', label: 'Largest', zoom: 1.4 },
] as const;

export type TextSizeId = typeof TEXT_SIZES[number]['id'];

const known = (v: unknown): v is TextSizeId => TEXT_SIZES.some(s => s.id === v);

export function readTextSize(): TextSizeId {
  try {
    const v = localStorage.getItem(TEXT_SIZE_KEY);
    return known(v) ? v : 'normal';
  } catch { return 'normal'; }
}

export function applyTextSize(id: TextSizeId): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  if (id === 'normal') delete root.dataset.mSize;
  else root.dataset.mSize = id;
}

export function saveTextSize(id: TextSizeId): void {
  try {
    if (id === 'normal') localStorage.removeItem(TEXT_SIZE_KEY);
    else localStorage.setItem(TEXT_SIZE_KEY, id);
  } catch { /* private mode: it lasts this visit */ }
  applyTextSize(id);
}

/**
 * Run `change` (a new size) and hold `el`, the choice just tapped, where it was
 * on the screen. A bigger size moves everything below the top of the page,
 * but the page's scroller keeps its scroll position (the browser's own scroll
 * anchoring did not hold it), so a size chosen in Help, at the foot of the
 * page, sent Help and the chip just tapped about 2,000px out of sight, and the
 * tap looked like it did nothing (Grant, 2026-12-19). Measured after the
 * change, so a browser that already kept the place is not moved twice.
 */
export function keepPlace(el: Element, change: () => void): void {
  const before = el.getBoundingClientRect().top;
  change();
  let s = el.parentElement;
  while (s && !(s.scrollHeight > s.clientHeight && /auto|scroll/.test(getComputedStyle(s).overflowY))) s = s.parentElement;
  (s ?? document.scrollingElement)?.scrollBy(0, el.getBoundingClientRect().top - before);
}

applyTextSize(readTextSize());
