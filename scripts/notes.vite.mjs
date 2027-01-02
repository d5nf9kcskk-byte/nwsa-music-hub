/**
 * The site with every message on it at once (#no-cut-words), for button-fit.mjs --notes and nothing else. An error, a
 * "saved" line or a question is on the screen only after something happened, so a walk of the screens never meets most of
 * them. Here each `{something && <p role="alert">…}` is drawn whatever `something` is, the tray of undo and failed
 * saves is full, both strips along the top show, and so does "a new version is ready". Never a build anyone visits.
 */
import { mergeConfig } from 'vite';
import base from '../vite.config.ts';

const ROLE = 'role="(?:alert|status|alertdialog)"';
const WHO = 'Hernández-Montenegro de la Vega, Isabella Guadalupe';
const TRAY = `[
  { id: 'n1', kind: 'undo', label: 'Deleted “Concierto de Invierno: Música Latinoamericana para Coro y Orquesta” for ${WHO}.', action: async () => {} },
  { id: 'n2', kind: 'error', label: 'The contract of ${WHO} did not save. Check the connection, then try again.', action: async () => {} },
  { id: 'n3', kind: 'note', label: 'Sent for approval: ${WHO}, excused on Friday.' },
]`;

const notes = {
  name: 'every-note', enforce: 'pre',
  transform(code, id) {
    const file = id.split('/src/').at(-1).split('?')[0];
    if (!id.includes('/src/')) return null;
    if (file === 'director/writeStatus.ts') return code.replace('let items: TrayItem[] = [];', `let items: TrayItem[] = ${TRAY};`);
    if (file === 'pwa.ts') return `${code}\nsetTimeout(() => promptRefresh(() => {}), 300);`;
    if (!file.endsWith('.tsx') || !new RegExp(ROLE).test(code)) return null;
    if (file === 'shared/StatusStrips.tsx') code = code.replace('if (online && !loadError) return null;', '');
    return code
      .replace(new RegExp(`(\\{|= )([^{}<>=;]*(?:[!=]==[^{}<>=;]*)*?)(\\s*&&\\s*\\(?\\s*<[A-Za-z]+\\b[^<]*?${ROLE})`, 'g'), (all, open, when, tag, at, src) => {
        // A message that reads its own record (`run.done`) cannot be drawn without one.
        const next = src.slice(at + all.length, at + all.length + 900).split('\n\n')[0];
        const thing = when.match(/[A-Za-z]\w*/g)?.some(w => new RegExp(`\\b${w}!?\\.(?!length|map|join|filter|some)\\w`).test(next));
        return thing ? all : `${open}((${when}) || true)${tag}`;
      })
      .replace(new RegExp(ROLE, 'g'), (role, at) => `${role} data-note="${file}:${code.slice(0, at).split('\n').length}"`);
  },
};

export default env => mergeConfig(base(env), { plugins: [notes] });
