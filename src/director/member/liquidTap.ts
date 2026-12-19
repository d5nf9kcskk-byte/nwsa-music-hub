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
 * - Nothing for reduced motion, and nothing inside a dialog on the page: the
 *   parts reader turns pages on taps, and a squishing page of music is
 *   unreadable. A dialog AROUND the page does not count: the staff Player view
 *   (MusicianView.tsx) is one, and asking `closest` alone left every tap
 *   there still, so no chip in it looked tappable (Grant, 2026-12-19).
 *
 * `liquidArrive` is its partner (#spring-feel; Grant, 2026-12-08, picked "D,
 * Liquid spring" from the spring-feel sample): when the page's details first
 * load, each section panel rises 24px into place and lands with the same
 * squish, on the same clock, one after another. Same rules: transform only,
 * on the panel itself, nothing for reduced motion.
 */
const TAPPABLE = 'button, a[href], summary, [role="button"]';
const EASE = 'cubic-bezier(.25,.9,.3,1)';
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
    if (!el || !root.contains(el) || root.contains(el.closest('[role="dialog"]')) || (el as HTMLButtonElement).disabled) return;
    el.animate?.(SQUISH, { duration: TAP_MS, easing: EASE });
  };
  root.addEventListener('pointerdown', onDown);
  return () => root.removeEventListener('pointerdown', onDown);
}

const LAND: Keyframe[] = [
  { transform: 'translateY(24px) scale(1, 1)' },
  { transform: 'translateY(0) scale(1.03, .95)', offset: 0.3 },
  { transform: 'translateY(0) scale(.985, 1.02)', offset: 0.55 },
  { transform: 'translateY(0) scale(1.005, .995)', offset: 0.78 },
  { transform: 'translateY(0) scale(1, 1)' },
];
const STAGGER_MS = 70;

/** Land every section panel under `root`, in page order. Call once, when the details arrive. */
export function liquidArrive(root: HTMLElement): void {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  root.querySelectorAll<HTMLElement>('.dir-member-main section').forEach((el, i) =>
    el.animate?.(LAND, { duration: TAP_MS, easing: EASE, delay: i * STAGGER_MS, fill: 'backwards' }));
}
