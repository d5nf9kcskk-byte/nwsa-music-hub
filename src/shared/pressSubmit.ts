/**
 * What Return does in an <input>: it presses the form's submit button, and a
 * button that is off (a send under way) stays unpressed. `requestSubmit()`
 * alone would send a second time (#no-cut-words).
 */
export function pressSubmit(form: Pick<HTMLFormElement, 'querySelector' | 'requestSubmit'> | null): void {
  if (!form) return;
  const button = form.querySelector<HTMLButtonElement>('button[type="submit"], button:not([type])');
  if (button) button.click(); // a disabled button ignores a click
  else form.requestSubmit();
}
