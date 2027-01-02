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

const stack: Close[] = [];
let sentinelOn = false;    // our extra history entry is currently on top
let ignoreNextPop = false; // the next popstate is our own history.back()
let syncScheduled = false;
let at = 0;                // where in history the page stood last (the router's idx)

function sync() {
  syncScheduled = false;
  if (stack.length > 0 && !sentinelOn) {
    const s = window.history.state ?? {};
    window.history.pushState({ ...s, idx: (s.idx ?? 0) + 1, __nwsaOverlay: true }, '');
    sentinelOn = true;
  } else if (stack.length === 0 && sentinelOn) {
    sentinelOn = false;
    // Left by the menu, not closed: the new page is already on top, and taking our entry away would pop that page.
    if (!window.history.state?.__nwsaOverlay) { at = window.history.state?.idx ?? 0; return; }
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
    const { idx = 0, __nwsaOverlay: ours } = window.history.state ?? {}, back = idx < at;
    at = idx;
    if (ignoreNextPop) { ignoreNextPop = false; return; }
    if (!sentinelOn) {
      // A link inside an open window moved on and left our entry under the new page: nothing to see there, so go on past it.
      if (ours && !stack.length) window.history.go(back ? -1 : 1);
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
 * The Hub's own question, in place of the browser's confirm() (#own-question). After ONE press of Back, Safari on an iPhone
 * answers every confirm() on the page with no, unseen, until the page is loaded again: a typed form then stayed shut in, and
 * its own Cancel did nothing. This box is a part of the page, so it always shows. Back and Escape answer no, and so does a
 * question asked while another is up. `back` is false only where the router itself moves history under the question
 * (askBeforeLeaving.ts).
 */
export function ask(words: string, yes = 'OK', no = 'Cancel', back = true): Promise<boolean> {
  if (document.querySelector('.hub-ask')) return Promise.resolve(false);
  // The page on top, for its colours: the office's Player view is a second one over the first.
  const page = [...document.querySelectorAll('.dir-app, .pub-app')].pop() ?? document.body;
  const [keep, go] = page.matches('.pub-app') ? ['pub-confirm-no', 'pub-confirm-yes'] : ['dir-btn dir-btn-ghost', 'dir-btn dir-btn-primary'];
  const box = document.createElement('dialog'), opened = performance.now();
  box.className = 'hub-ask';
  box.setAttribute('aria-label', words);
  box.innerHTML = `<form method="dialog"><p></p><div><button class="${keep}"></button><button class="${go}" value="yes"></button></div></form>`;
  box.querySelectorAll('p, button').forEach((e, i) => { e.textContent = [words, no, yes][i]; });
  // The form under it hears no key or tap of this one: Escape would ask about that form again.
  for (const e of ['keydown', 'pointerdown', 'click']) box.addEventListener(e, x => x.stopPropagation());
  // The second tap of a double tap on what opened it is no answer.
  box.addEventListener('submit', e => { if (e.submitter?.getAttribute('value') && performance.now() - opened < 400) e.preventDefault(); });
  page.append(box);
  box.showModal();
  return new Promise(answer => {
    const away = () => box.close();
    // Over an open form Back is that form's, and it gets its history entry back. Over a plain page Back leaves it, as ever.
    const off = back && stack.length ? registerOverlayClose(away) : undefined;
    if (back && !off) window.addEventListener('popstate', away);
    box.addEventListener('close', () => {
      off?.();
      window.removeEventListener('popstate', away);
      box.remove();
      answer(box.returnValue === 'yes');
    });
  });
}

/** Close an editing form, or ask first when it holds changes (an announcement only when it has no address to keep a draft under, #drafts). */
export function askToClose(changed: boolean, close: () => void): void {
  if (!changed) close();
  else void ask('Discard changes?', 'Discard', 'Keep editing').then(yes => { if (yes) close(); });
}

/** Before a menu, a tab or search takes the page away: an open form that holds typed words has `data-typed` on its root. */
export const mayLeave = (go: () => void): void => askToClose(!!document.querySelector('[data-typed]'), go);
