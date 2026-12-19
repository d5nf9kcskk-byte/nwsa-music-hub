/**
 * Every status mark reads at 4.5:1, in light and in dark.
 *
 *   npx tsx src/director/statusMarks.selfcheck.ts
 *
 * The marks are the Absent / Late / Excused / Late (excused) / Lesson badges
 * (Who's Out, Take Roll, a player's roll), a pressed roll button (the school's
 * and the orchestra's), and the Completed / Cancelled pill on a calendar card.
 * All are 10 to 12px bold, so WCAG AA asks 4.5:1. White on the stock amber
 * was 2.15:1 and white on the stock green 2.28:1.
 *
 * Measured from the stylesheets themselves: every rule whose selector names
 * one of those marks is found, its `background` and `color` are resolved
 * through the staff tokens (the stock `:root` block, and the dark block over
 * it), and the pair is measured. A mark whose colours cannot be resolved to a
 * hex fails too, so a new mark cannot slip past by using a value this check
 * does not read.
 *
 * Also the Program order place number (#order-badge), a box you type into:
 * its fill and edge at 3:1 on the panel, its number at 4.5:1 on the fill and
 * its focus ring at 3:1, light and dark, stock and each org's look.
 */
import { readFileSync } from 'node:fs';
import { contrastRatio } from '../shared/color.ts';

const AA = 4.5;
let failed = 0;
function check(ok: boolean, msg: string): void {
  if (!ok) { failed++; console.error(`FAIL: ${msg}`); }
}

const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8').replace(/\/\*[^]*?\*\//g, '');
const css = ['./director.css', './uiUpdates.css', './personnel/personnel.css'].map(read).join('\n');

type Decls = Record<string, string>;
const decls = (body: string): Decls => Object.fromEntries(
  body.split(';').map(d => d.split(':')).filter(p => p.length >= 2)
    .map(([k, ...v]) => [k.trim(), v.join(':').replace(/!important/, '').trim()]),
);
const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(m => ({ sel: m[1].trim(), body: decls(m[2]) }));

// Tokens: the stock block, then the dark block over it.
const tokenBlock = (pick: (sel: string) => boolean): Decls => Object.fromEntries(
  rules.filter(r => pick(r.sel)).flatMap(r => Object.entries(r.body).filter(([k]) => k.startsWith('--'))),
);
const light = tokenBlock(s => s === ':root');
const dark = { ...light, ...tokenBlock(s => s.startsWith('html:has(.dir-app[data-dir-theme="dark"])')) };
check(Object.keys(dark).length > Object.keys(light).length || dark['--dir-absent-bg'] !== light['--dir-absent-bg'],
  'the dark token block was not found in uiUpdates.css');

function resolve(v: string | undefined, tokens: Decls): string | null {
  for (let i = 0; v && i < 5; i++) {
    const m = /^var\((--[\w-]+)(?:,\s*(.+))?\)$/.exec(v.trim());
    if (!m) break;
    v = tokens[m[1]] ?? m[2];
  }
  if (!v) return null;
  if (/^#fff$/i.test(v) || v === 'white') return '#ffffff';
  return /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : null;
}

/** A selector names a mark: a status badge or event-status pill with a status,
 *  or a pressed roll button. */
const MARK = /\.dir-status-badge\.\w|\.dir-event-status\.\w|\.dir-att-btn\.[\w-]+\.active/;
const DARK = '.dir-app[data-dir-theme="dark"] ';
const marks = new Map<string, { light: Decls; dark: Decls }>();
for (const r of rules) {
  for (const one of r.sel.split(',').map(s => s.trim())) {
    if (!MARK.test(one) || /:hover|:not\(\.active\)/.test(one)) continue;
    const isDark = one.startsWith(DARK);
    const base = isDark ? one.slice(DARK.length) : one;
    const m = marks.get(base) ?? { light: {}, dark: {} };
    if (!isDark) Object.assign(m.light, r.body);
    Object.assign(m.dark, r.body);
    marks.set(base, m);
  }
}

// The marks the screens render: a missing one means the selector moved.
for (const want of [
  '.dir-status-badge.absent', '.dir-status-badge.late', '.dir-status-badge.excused',
  '.dir-status-badge.lateexcused', '.dir-status-badge.lesson',
  '.dir-att-btn.absent-btn.active', '.dir-att-btn.late-btn.active', '.dir-att-btn.excused-btn.active',
  '.dir-att-btn.lateexcused-btn.active', '.dir-att-btn.lesson-btn.active',
  '.dir-att-btn.svc-late.active', '.dir-att-btn.svc-absent.active', '.dir-att-btn.svc-excused.active',
  '.dir-event-status.Completed', '.dir-event-status.Cancelled',
]) check(marks.has(want), `no rule found for ${want}`);

const lines: string[] = [];
for (const [sel, m] of marks) {
  for (const [mode, body, tokens] of [['light', m.light, light], ['dark', m.dark, dark]] as const) {
    if (!body.background && !body.color) continue;
    const bg = resolve(body.background, tokens);
    const fg = resolve(body.color, tokens);
    if (!bg || !fg) { check(false, `${sel} (${mode}): could not read its colours (${body.color} on ${body.background})`); continue; }
    const r = contrastRatio(fg, bg);
    check(r >= AA, `${sel} (${mode}): ${fg} on ${bg} is ${r.toFixed(2)}:1, needs ${AA}`);
    lines.push(`${sel} ${mode} ${r.toFixed(2)}`);
  }
}

// The Program order place number (#order-badge) is a box you type into on a
// plum fill. Its fill must read at 3:1 on the panel (WCAG 1.4.11), its number
// at 4.5:1 on the fill, and its focus ring at 3:1 on the panel: light and
// dark, stock and each org's look. In dark the plum fill was about 1.6:1.
// The panel here is the look's solid surface, which is what the glass falls
// back to with reduced transparency. Over the translucent glass, measured
// from painted pixels at 390px (2026-12-19), dark: the school's box on the
// pane 6.17:1 (was 1.62:1), AISO's 6.96:1, the number 9:1 on both.
// On focus the 2px ring is the box's boundary; the 1px border inside it is
// not measured. In dark the number is the page colour, so it is also measured
// against every dark page a person or a season can pick (seasons.css points
// --dir-bg at them).
let orderPairs = 0;
const ruleBody = (sel: string): Decls => Object.assign({}, ...rules.filter(r => r.sel === sel).map(r => r.body));
const ORDER = '.dir-order-num';
const orderRest = ruleBody(ORDER), orderFocus = ruleBody(`${ORDER}:focus`);
const orderDarkRest = ruleBody(`${DARK}${ORDER}:not(:focus)`), orderDarkFocus = ruleBody(`${DARK}${ORDER}:focus`);
check(!!orderRest.background && !!orderFocus.outline, `no rule found for ${ORDER} or ${ORDER}:focus`);
check(!!orderDarkRest.background && !!orderDarkFocus['outline-color'], `no dark rule found for ${ORDER} or its focus ring`);
const ringOf = (b: Decls) => b['outline-color'] ?? b.outline?.split(/\s+/).pop();
const orgConfig = (org: string) => JSON.parse(readFileSync(new URL(`../../config/orgs/${org}.json`, import.meta.url), 'utf8'));
/** The dark pages a person (Colors & background) or a season can put behind the staff shell. */
const darkPages = (org: string): string[] => {
  const p = orgConfig(org).personalize;
  return p ? [...(p.background ?? []), ...(p.seasons ?? [])].map((x: { dark?: string }) => x.dark).filter((x): x is string => !!x) : [];
};
const ORGS = ['nwsa', 'aiso'];
const lookTokens = (org: string, mode: 'light' | 'dark', stock: Decls): Decls => {
  const h = orgConfig(org).hub2;
  const p = { ...h.light, ...(mode === 'dark' ? h.dark : {}) };
  // --dir-blue is read in light only: in dark the rules above replace the fill, edge, number and ring.
  return { ...stock, ...(mode === 'light' ? { '--dir-blue': h.light.plum } : {}), '--hub2-plum-text': p.plumText, '--dir-bg': p.bg, '--dir-surface': p.surface, '--dir-text': p.ink };
};
for (const [name, tokens, pages] of [
  ['stock light', light, null], ['stock dark', dark, ORGS.flatMap(darkPages)],
  ...ORGS.flatMap(o => [
    [`${o} look light`, lookTokens(o, 'light', light), null],
    [`${o} look dark`, lookTokens(o, 'dark', dark), darkPages(o)],
  ] as const),
] as const) {
  const rest = pages ? { ...orderRest, ...orderDarkRest } : orderRest;
  const ring = ringOf(pages ? { ...orderFocus, ...orderDarkFocus } : orderFocus);
  const [fill, num, edge, panel] = [rest.background, rest.color, rest['border-color'] ?? rest.border?.split(/\s+/).pop(), 'var(--dir-surface)']
    .map(v => resolve(v, tokens));
  const ringHex = resolve(ring, tokens);
  if (!fill || !num || !edge || !panel || !ringHex) { check(false, `${ORDER} (${name}): could not read its colours`); continue; }
  for (const [what, fg, bg, need] of [
    ['fill on the panel', fill, panel, 3], ['edge on the panel', edge, panel, 3],
    ['number on the fill', num, fill, AA], ['focus ring on the panel', ringHex, panel, 3],
    ...(pages ?? []).map(pg => [`number on the fill, page ${pg}`, resolve(rest.color, { ...tokens, '--dir-bg': pg }) ?? '', fill, AA] as const),
  ] as const) {
    const r = contrastRatio(fg, bg);
    check(r >= need, `${ORDER} (${name}): ${what}, ${fg} on ${bg}, is ${r.toFixed(2)}:1, needs ${need}`);
    orderPairs++;
  }
}

if (failed) {
  console.error(`statusMarks.selfcheck: ${failed} failure(s)`);
  process.exit(1);
}
console.log(`statusMarks.selfcheck: OK (${lines.length} mark pairs at ${AA}:1 or better; the Program order number box, ${orderPairs} pairs)`);
