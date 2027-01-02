/**
 * What a person does that changes no record (#history, personnel builds only):
 * prints, files, copies, shares, and the mail or messages app opened with
 * people in it. No save is made, so nothing but the browser can say so.
 *
 * It listens where every one of them has to pass, the browser's own print,
 * share, clipboard, download and link, so a button added later is recorded
 * without anybody remembering to. What was copied, and a link's address, are
 * never written down: only which button, and the name of the file.
 */
import { useEffect } from 'react';
import { currentDirectorRoles } from './currentDirector';
import { recordActivity } from './hooks/useActivityLog';

declare const __ORG_PERSONNEL__: boolean;

/** The record on screen: a print or a file made from a player's card is found in that player's history. */
let here: { ref: string; name: string } | undefined;
/** The button last pressed, as it reads on screen. */
let button = '';
let lastPrint = 0;

/** A record opened on screen: 'player.open', 'contract.open', 'call.open'. */
export function useOpened(action: string, ref: string, name: string) {
  useEffect(() => {
    if (!__ORG_PERSONNEL__) return;
    recordActivity(action, name, ref);
    const was = here;
    here = { ref, name };
    return () => { here = was; };
  }, [action, ref, name]);
}

// A player's own music and recordings are nobody else's to see, by name either (PlayerPrivacy.tsx).
const shown = (what: string) => ((currentDirectorRoles() as string[]).includes('member') ? '(a player\u2019s page: the name is not kept)' : what);
const say = (action: string, said: string) => { const what = shown(said); void recordActivity(action, here?.name && !what.includes(here.name) ? `${what} (${here.name})` : what, here?.ref); };
const pressed = () => (button ? `“${button}”` : 'something');

/** The same, drawn beside a card whose own file must load with no Firebase (its self-check prints it in plain Node). */
export function RecordOpened({ action, doc, name }: { action: string; doc: string; name: string }) {
  useOpened(action, doc, name);
  return null;
}

/** A screen of the office. */
export function ScreenOpened({ name }: { name: string }) {
  useEffect(() => { recordActivity('screen.open', name); }, [name]);
  return null;
}

/** A mail or messages link: how many people are in it, never their addresses or the words. */
export function linkWords(href: string): string | null {
  const [, kind, rest] = /^(mailto|sms|tel):(.*)$/is.exec(href) ?? [];
  if (!kind) return null;
  if (kind.toLowerCase() === 'tel') return 'a phone call';
  let to = rest;
  try { to = decodeURIComponent(rest.replace(/[?&](subject|body)=[^&]*/gi, '')); } catch { /* a stray % in it */ }
  const n = (to.match(kind.toLowerCase() === 'mailto' ? /@/g : /\d[\d ().-]{6,}/g) ?? []).length;
  return `${kind.toLowerCase() === 'sms' ? 'a text' : 'an email'}${n ? ` to ${n} ${n === 1 ? 'person' : 'people'}` : ''}`;
}

/** Once, as the app starts (AuthGate.tsx). Every wrapper hands back exactly what the browser would. */
export function watchOut() {
  document.addEventListener('click', e => {
    const el = e.target instanceof Element ? e.target.closest('button, a, [role="menuitem"], summary') : null;
    if (!el) return;
    button = (el.getAttribute('aria-label') || el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 80);
    if (!(el instanceof HTMLAnchorElement)) return;
    const words = linkWords(el.href);
    if (words) say('mail', words);
    else if (el.hasAttribute('download') && e.isTrusted) say('export', el.download || pressed());
  }, true);

  const click = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) {
    if (this.hasAttribute('download')) say('export', this.download || pressed());
    return click.call(this);
  };

  const print = (what: string) => {
    // One press can pass here twice: the print window's own event, and the page's.
    if (Date.now() - lastPrint < 2000) return;
    lastPrint = Date.now();
    say('print', what);
  };
  window.addEventListener('hub:print', e => print(String((e as CustomEvent).detail || document.title)));
  window.addEventListener('beforeprint', () => print(document.title));

  const open = window.open;
  window.open = function (...a: Parameters<typeof window.open>) {
    if (String(a[0] ?? '').startsWith('blob:')) say('file.open', pressed());
    return open.apply(window, a);
  };

  if (typeof Navigator !== 'undefined' && 'share' in Navigator.prototype) {
    const share = Navigator.prototype.share;
    Navigator.prototype.share = function (this: Navigator, d?: ShareData) {
      const p = share.call(this, d);
      void p.then(() => say('share', d?.files?.map(f => f.name).join(', ') || d?.title || pressed()), () => { /* closed the sheet */ });
      return p;
    };
  }
  if (typeof Clipboard !== 'undefined') {
    for (const k of ['write', 'writeText'] as const) {
      const was = Clipboard.prototype[k] as (x: never) => Promise<void>;
      (Clipboard.prototype as unknown as Record<string, unknown>)[k] = function (this: Clipboard, x: never) {
        const p = was.call(this, x);
        void p.then(() => say('copy', pressed()), () => { /* refused */ });
        return p;
      };
    }
  }
}
