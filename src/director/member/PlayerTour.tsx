import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Sparkles, X } from 'lucide-react';
import { TOUR_DONE, TOUR_STEPS, welcomeLine } from './helpWords';
import './playerHelp.css';

/**
 * "Show me around" (#tech-averse): a short, friendly tour of the player page,
 * offered once on a device's first visit and found again under Help.
 *
 * Two pieces, placed by MemberApp: `intro`, the greeting at the top of the
 * page (Show me around / No thanks), and `dock`, the tour itself, which sits
 * at the foot of the screen (sticky, at the end of the page, so it never
 * needs `position: fixed`, which the glass would trap) while each Next brings
 * its section into view and outlines it. Nothing here writes anything but
 * the page's own scroll position.
 */
const LIT = 'data-tour-lit';

/**
 * What a step points at: the section its heading names (aria-labelledby), the
 * section the heading sits in, or the element itself (Aa). The named section
 * comes first because a group's heading (Contract and pay) sits BEFORE the
 * section it labels, not inside it.
 */
function lightOf(el: HTMLElement): HTMLElement {
  return (el.id ? document.querySelector<HTMLElement>(`section[aria-labelledby="${CSS.escape(el.id)}"]`) : null)
    ?? el.closest<HTMLElement>('section')
    ?? el;
}

export function usePlayerTour(firstVisit: boolean, firstName: string): { intro: ReactNode; dock: ReactNode; open: () => void } {
  const [greet, setGreet] = useState(firstVisit);
  // null: off. 0..n-1: a step. n: the last word.
  const [step, setStep] = useState<number | null>(null);
  const head = useRef<HTMLHeadingElement>(null);
  // Only the steps whose section is on the page now (Messages is not, in Player view).
  const [steps, setSteps] = useState(TOUR_STEPS);

  useEffect(() => {
    if (step === null) return;
    document.querySelectorAll(`[${LIT}]`).forEach(el => el.removeAttribute(LIT));
    const el = step < steps.length ? document.querySelector<HTMLElement>(steps[step].target) : null;
    if (el) {
      const target = lightOf(el);
      target.setAttribute(LIT, '');
      const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      // A heading above its panel comes into view with it, not under the menu strip.
      (target.contains(el) ? target : el).scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'start' });
    }
    head.current?.focus({ preventScroll: true });
  }, [step, steps]);

  // Escape ends the tour, as the close button does, and no more: in Player view it closed the whole view. A window over
  // the tour keeps its own Escape.
  useEffect(() => {
    if (step === null) return;
    const key = (e: KeyboardEvent) => {
      const over = document.activeElement?.closest('[aria-modal="true"]');
      if (e.key !== 'Escape' || (over && !over.contains(head.current))) return;
      e.stopPropagation();
      setStep(null);
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [step]);

  useEffect(() => () => { document.querySelectorAll(`[${LIT}]`).forEach(el => el.removeAttribute(LIT)); }, []);
  useEffect(() => { if (step === null) document.querySelectorAll(`[${LIT}]`).forEach(el => el.removeAttribute(LIT)); }, [step]);

  function open() {
    setGreet(false);
    setSteps(TOUR_STEPS.filter(s => document.querySelector(s.target)));
    setStep(0);
  }

  const intro = greet ? (
    <div className="dir-member-tour-intro" role="region" aria-label="Welcome">
      <p>{welcomeLine(firstName)}</p>
      <div className="dir-member-tour-row">
        <button type="button" className="dir-btn dir-btn-primary" onClick={open}><Sparkles size={16} aria-hidden /> Show me around</button>
        <button type="button" className="dir-btn dir-btn-ghost" onClick={() => setGreet(false)}>No thanks</button>
      </div>
      <p className="dir-member-tour-small">About one minute. You can find it again under Help.</p>
    </div>
  ) : null;

  const last = step !== null && step >= steps.length;
  const dock = step === null ? null : (
    <div className="dir-member-tour-dock" role="region" aria-label="Show me around">
      <button type="button" className="dir-member-tour-close" onClick={() => setStep(null)} aria-label="End the tour"><X size={18} aria-hidden /></button>
      <h2 ref={head} tabIndex={-1}>
        {last ? 'All done' : <><span className="dir-member-tour-count">{step + 1} of {steps.length}</span> {steps[step].title}</>}
      </h2>
      <p aria-live="polite">{last ? TOUR_DONE : steps[step].text}</p>
      <div className="dir-member-tour-row">
        {step > 0 && <button type="button" className="dir-btn dir-btn-ghost" onClick={() => setStep(s => (s ?? 1) - 1)}>Back</button>}
        {last
          ? <button type="button" className="dir-btn dir-btn-primary" onClick={() => setStep(null)}>Done</button>
          : <button type="button" className="dir-btn dir-btn-primary" onClick={() => setStep(s => (s ?? 0) + 1)}>Next</button>}
      </div>
    </div>
  );

  return { intro, dock, open };
}
