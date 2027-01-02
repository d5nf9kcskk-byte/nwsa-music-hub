/**
 * Browser-Back closes the topmost open editing overlay (#back-nav) instead of
 * leaving the page underneath it. Without this, a phone back-gesture while the
 * Event form (or another editing drawer) is open navigated the app away —
 * unmounting the drawer and silently discarding whatever was being typed.
 *
 * How: while at least one registered overlay is open, ONE extra history entry
 * (same URL, marked `__nwsaOverlay`) sits on top of the stack. Pressing Back
 * consumes that entry — a no-op navigation for the router since the URL is
 * unchanged — and we close the topmost overlay; if overlays remain open the
 * sentinel is re-pushed. When the last overlay closes normally (Save/Cancel/
 * Esc), the sentinel is consumed with history.back() so the stack is exactly
 * as the overlay found it.
 *
 * The push/pop is debounced through a 0ms timer so React StrictMode's
 * mount → cleanup → mount dance in dev nets out to a single push, and the
 * router's own `idx` bookkeeping is preserved by copying + incrementing it.
 */
type Close = () => void;
/** A public form with typed words on it: no way out of the page is taken before its question is answered. */
export const HELD = '.pub-content [data-typed]';

const stack: Close[] = [];
let sentinelOn = false;    // our extra history entry is currently on top
let ignoreNextPop = false; // the next popstate is our own history.back()
let syncScheduled = false;
let at = 0;                // where in history the page stood at the last Back or Forward, or at our own entry (the router's idx)

function sync() {
  syncScheduled = false;
  if (stack.length > 0 && !sentinelOn) {
    const s = window.history.state ?? {};
    window.history.pushState({ ...s, idx: at = (s.idx ?? 0) + 1, __nwsaOverlay: true }, '');
    sentinelOn = true;
  } else if (stack.length === 0 && sentinelOn) {
    sentinelOn = false;
    // Left by the menu, not closed: the new page is already on top, and taking our entry away would pop that page.
    if (!window.history.state?.__nwsaOverlay) return;
    ignoreNextPop = true;
    window.history.back();
  }
}

function scheduleSync() {
  if (syncScheduled) return;
  syncScheduled = true;
  setTimeout(sync, 0);
}

if (typeof window !== 'undefined') {
  at = window.history.state?.idx ?? 0;
  window.addEventListener('popstate', () => {
    const { idx = 0, __nwsaOverlay: ours } = window.history.state ?? {}, back = idx <= at; // the same one: a page was opened from it
    at = idx;
    if (ignoreNextPop) { ignoreNextPop = false; return; }
    if (!sentinelOn) {
      // A link inside an open window moved on and left our entry under the new page: nothing to see there, so go on past it.
      // Not while the router holds a half-written form on the page (askBeforeLeaving.ts): it is going back to that form itself.
      if (ours && !stack.length && !document.querySelector(HELD)) window.history.go(back ? -1 : 1);
      return;
    }
    sentinelOn = false;
    // Close the topmost overlay; its unregister re-pushes the sentinel if
    // other overlays are still open beneath it.
    stack[stack.length - 1]?.();
  });
}

/**
 * Leave the open overlays for another page. Navigate with `replace` when this
 * returns true: the new page takes the overlays' one history entry, so nothing
 * pops it when they unmount, and Back returns to the page under them. Moving
 * with a push instead is undone by that pop, and waiting for the pop never
 * ends while a page below still holds the entry (Schedule's day page on a
 * phone, which also pops it when Schedule unmounts). The overlays left
 * behind are forgotten: Back no longer closes them, and their unmount pushes
 * and pops nothing.
 */
export function leaveOverlays(): boolean {
  const had = sentinelOn;
  sentinelOn = false;
  stack.length = 0;
  return had;
}

/** Register an open overlay; returns the matching unregister. */
export function registerOverlayClose(close: Close): () => void {
  stack.push(close);
  scheduleSync();
  return () => {
    const i = stack.lastIndexOf(close);
    if (i >= 0) stack.splice(i, 1);
    scheduleSync();
  };
}

/**
 * The Hub's own box, in place of the browser's confirm(), alert() and prompt() (#own-question). After ONE press of Back, Safari
 * on an iPhone answers every one of those on the page with no, unseen, until the page is loaded again: a typed form then stayed
 * shut in, and Cancel, Delete and Sign out did nothing. This box is a part of the page, so it always shows. Back and Escape
 * answer no. Null: no. Otherwise what was typed, '' with no text box. With no second button, `text` is there to be copied.
 */
let up: Promise<string | null> | null = null; // the one on screen
function show(words: string, yes: string, no: string, back = true, text?: string): Promise<string | null> {
  // The page on top, for its colours: the office's Player view is a second one over the first. The sign-in screen is in none, so the box brings one.
  const found = [...document.querySelectorAll('.dir-app, .pub-app')].pop();
  const page = found ?? document.body.appendChild(Object.assign(document.createElement('div'), { className: 'dir-app', style: 'display: contents' }));
  const [keep, go] = page.matches('.pub-app') ? ['pub-confirm-no', 'pub-confirm-yes'] : ['dir-btn dir-btn-ghost', 'dir-btn dir-btn-primary'];
  const box = document.createElement('dialog'), opened = performance.now();
  box.className = 'hub-ask';
  box.setAttribute('aria-label', words);
  box.innerHTML = `<form method="dialog"><strong></strong><p></p><textarea class="dir-textarea" rows="4"></textarea><div><button class="${keep}"></button><button class="${go}" value="yes"></button></div></form>`;
  // The question stands out. What follows it is read as words, and so is a long notice. Never cut at a full stop ("Sonata No. 1"),
  // nor at a question mark inside quotes or brackets ("Can you play Friday? Please answer").
  const first = /^[^\n]*?\?(?=\s)(?![^“(\n]*[”)])|^[^\n]{1,80}(?=\n|$)/.exec(words)?.[0] ?? '';
  const says = [first || undefined, words.slice(first.length).trim() || undefined, text, no || undefined, yes];
  box.querySelectorAll('strong, p, textarea, button').forEach((e, i) => { if (says[i] === undefined) e.remove(); else e.textContent = says[i]; });
  const field = box.querySelector('textarea');
  if (field) { field.setAttribute('aria-label', words); field.readOnly = !no; }
  // The form under it hears no key or tap of this one: Escape would ask about that form again.
  for (const e of ['keydown', 'pointerdown', 'click']) box.addEventListener(e, x => x.stopPropagation());
  // The second tap of a double tap on what opened it is no answer.
  box.addEventListener('submit', e => { if (e.submitter?.getAttribute('value') && performance.now() - opened < 400) e.preventDefault(); });
  page.append(box);
  box.showModal();
  // Focus is on a button at its foot, so a box taller than the screen opened with the question out of sight. Safari scrolls to it a moment late.
  if (!field) requestAnimationFrame(() => { box.scrollTop = 0; });
  if (!no) field?.select();
  return (up = new Promise(answer => {
    const away = () => box.close();
    // Over an open form Back is that form's, and it gets its history entry back. Over a plain page Back leaves it, as ever.
    const off = back && stack.length ? registerOverlayClose(away) : undefined;
    if (back && !off) window.addEventListener('popstate', away);
    const done = () => {
      box.removeEventListener('close', done);
      gone.disconnect();
      off?.();
      window.removeEventListener('popstate', away);
      (found ? box : page).remove();
      up = null;
      answer(box.returnValue === 'yes' ? field?.value ?? '' : null);
    };
    // The page under it can go (the session ended): what waits for the answer still gets one, and it is no.
    const gone = new MutationObserver(() => { if (!box.isConnected) done(); });
    gone.observe(document.body, { childList: true, subtree: true });
    box.addEventListener('close', done);
  }));
}

/** confirm(). Name the button for what it does. A question asked while another is up is answered no. `back` is false only where
 *  the router itself moves history under the question (askBeforeLeaving.ts). */
export const ask = (words: string, yes = 'OK', no = 'Cancel', back = true): Promise<boolean> =>
  (up ? Promise.resolve(false) : show(words, yes, no, back).then(said => said !== null));

/** alert(): it waits for a box that is up. `copy`: what the browser would not copy by itself, picked out to be copied by hand. */
export async function tell(words: string, copy?: string): Promise<void> {
  while (up) await up;
  await show(words, 'OK', '', true, copy);
}

/** prompt(): null for Cancel, Back and Escape. */
export const askText = (words: string, yes: string): Promise<string | null> => (up ? Promise.resolve(null) : show(words, yes, 'Cancel', true, ''));

/** Close an editing form, or ask first when it holds changes (an announcement only when it has no address to keep a draft under, #drafts). */
export function askToClose(changed: boolean, close: () => void): void {
  if (!changed) close();
  else void ask('Discard changes?', 'Discard', 'Keep editing').then(yes => { if (yes) close(); });
}

/** Before a menu, a tab or search takes the page away: an open form that holds typed words has `data-typed` on its root. */
export const mayLeave = (go: () => void): void => askToClose(!!document.querySelector('[data-typed]'), go);
