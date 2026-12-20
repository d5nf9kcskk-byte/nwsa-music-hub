import { useEffect, useImperativeHandle, useLayoutEffect, useRef, type ComponentProps } from 'react';
import { fit, reveal, watch } from './autoGrow';

/**
 * The app's one multi-line text box (#grow-boxes). It is a real <textarea>
 * (Chrome's session restore keeps what was typed in one, which is how a lost
 * announcement came back on 2026-12-19) that grows with its text up to 75% of
 * the visible screen, stays above an on-screen keyboard, and keeps a size the
 * person drags its corner to. src/shared/autoGrow.ts holds the rule; never
 * write a bare <textarea> in src/ (growBox.selfcheck.ts fails one).
 */
export function GrowTextarea({ ref, ...props }: ComponentProps<'textarea'>) {
  const box = useRef<HTMLTextAreaElement>(null);
  useImperativeHandle(ref, () => box.current as HTMLTextAreaElement, []);
  // Every new value: typing, a draft put back, a box cleared after Send.
  useLayoutEffect(() => {
    const t = box.current;
    if (t && fit(t)) reveal(t);
  }, [props.value]);
  useEffect(() => (box.current ? watch(box.current) : undefined), []);
  return <textarea {...props} ref={box} />;
}
