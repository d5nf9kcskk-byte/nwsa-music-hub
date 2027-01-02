import { useLayoutEffect, useRef } from 'react';
import { MAX_TYPED } from './markings';
import './selectMenu.css';

/**
 * Words typed on the page itself (#reader-page-text), where they will stand, at their size and colour. `px`: that size on the
 * screen; `turn`: how far the page is turned (#reader-straighten), as the words will be. Under 16px an iPhone zooms the page at the box, so the letters are 16px and the box is scaled to fit.
 * The reader owns the words (`onText`) and says when they are kept: a close, a turn or a Pencil landing ends them too.
 */
export function PageText({ left, top, px, turn, color, alpha, value, onText, onDone }: {
  left: string; top: string; px: number; turn?: number; color: string; alpha: number; value: string; onText: (s: string) => void; onDone: (keep: boolean) => void;
}) {
  const box = useRef<HTMLInputElement>(null), size = Math.max(16, px);
  // In the touch itself, or an iPad shows no keyboard: the reader puts this up with flushSync.
  useLayoutEffect(() => {
    const b = box.current;
    b?.focus({ preventScroll: true });
    b?.setSelectionRange(b.value.length, b.value.length); // after the words that were there
  }, []);
  return (
    <label className="dir-part-reader-typing" style={{ left, top, fontSize: size, color, opacity: alpha, transform: `scale(${px / size}) translateY(-50%)`, rotate: turn ? `${turn}deg` : undefined }}
      onPointerDown={e => e.stopPropagation()}>
      <span aria-hidden>{value || 'Text'}</span>
      <input ref={box} size={1} value={value} maxLength={MAX_TYPED} placeholder="Text" aria-label="Text on the page" enterKeyHint="done" autoComplete="off"
        onChange={e => onText(e.target.value)} onBlur={() => onDone(true)}
        onKeyDown={e => {
          e.stopPropagation(); // the reader's own keys turn pages and pick tools
          if (e.nativeEvent.isComposing) return;
          if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); onDone(e.key === 'Enter'); }
        }} />
    </label>
  );
}
