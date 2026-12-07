/**
 * The player page's one tap motion (#tap-feel; Grant, 2026-12-06, picked "E,
 * Liquid" from the tap-feel sample: a slow, soft squish that settles, in the
 * spirit of the page dissolve).
 *
 * Personnel orgs only: it is imported by member/MemberApp.tsx alone, which the
 * school build never loads. hub2.selfcheck.ts §7 pins that, and that this is
 * the only other mover beside the dissolve.
 *
 * - Transform only. Never opacity or filter on the tapped element's ancestors
 *   (#glass, the backdrop-root trap); transform on the element itself is safe.
 * - Nothing for reduced motion, and nothing inside a dialog: the parts reader
 *   turns pages on taps, and a squishing page of music is unreadable.
 */
const TAPPABLE = 'button, a[href], summary, [role="button"]';
const SQUISH: Keyframe[] = [
  { transform: 'scale(1, 1)' },
  { transform: 'scale(1.04, .93)', offset: 0.18 },
  { transform: 'scale(.98, 1.03)', offset: 0.42 },
  { transform: 'scale(1.01, .99)', offset: 0.7 },
  { transform: 'scale(1, 1)' },
];
export const TAP_MS = 900;

/** Listen on `root`; returns the cleanup for a useEffect. */
export function liquidTap(root: HTMLElement): () => void {
  const still = window.matchMedia('(prefers-reduced-motion: reduce)');
  const onDown = (e: PointerEvent) => {
    if (still.matches || !(e.target instanceof Element)) return;
    const el = e.target.closest<HTMLElement>(TAPPABLE);
    if (!el || !root.contains(el) || el.closest('[role="dialog"]') || (el as HTMLButtonElement).disabled) return;
    el.animate?.(SQUISH, { duration: TAP_MS, easing: 'cubic-bezier(.25,.9,.3,1)' });
  };
  root.addEventListener('pointerdown', onDown);
  return () => root.removeEventListener('pointerdown', onDown);
}
