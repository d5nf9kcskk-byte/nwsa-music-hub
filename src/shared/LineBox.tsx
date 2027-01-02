import type { ComponentProps } from 'react';
import { GrowTextarea } from './GrowTextarea';
import { pressSubmit } from './pressSubmit';

/**
 * A box for one line of words that can be long: a name, a title, an address, a link (#no-cut-words). An <input> hides
 * what does not fit; this wraps and grows. It holds no line breaks: Return sends the form, as in an <input>.
 * For an address pass inputMode="email": the phone's email keyboard, and it turns after "@" or a dot (emailWrap.ts).
 */
export function LineBox({ onChange, onKeyDown, style, ...props }: ComponentProps<'textarea'>) {
  return (
    <GrowTextarea rows={1} {...(props.inputMode === 'email' ? { autoCapitalize: 'none', autoCorrect: 'off', spellCheck: false } : {})} {...props} style={{ overflowWrap: 'anywhere', ...style }}
      onKeyDown={e => { onKeyDown?.(e); if (e.key === 'Enter' && !e.nativeEvent.isComposing && !e.defaultPrevented) { e.preventDefault(); pressSubmit(e.currentTarget.form); } }}
      onChange={e => { const t = e.target; if (/[\r\n]/.test(t.value)) t.value = t.value.replace(/\s*[\r\n]+\s*/g, ' '); onChange?.(e); }} />
  );
}
