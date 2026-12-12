/**
 * "Skip to main content": a shell's first Tab stop, so a keyboard user can
 * pass the header and the menu. Off screen until it has focus (base.css).
 * It points at the shell's `<main id="main" tabIndex={-1}>`; the click moves
 * focus there itself rather than adding `#main` to the address and a step
 * to Back. One per shell, outside its nav, so it is no menu row (#one-nav).
 */
export function SkipToMain({ label = 'Skip to main content' }: { label?: string }) {
  return (
    <a
      className="skip-main no-print"
      href="#main"
      onClick={e => {
        e.preventDefault();
        document.getElementById('main')?.focus({ preventScroll: true });
      }}
    >
      {label}
    </a>
  );
}
