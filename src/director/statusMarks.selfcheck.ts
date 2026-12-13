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
    const m = /^var\((--[\w-]+)(?:,\s*([^)]+))?\)$/.exec(v.trim());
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

if (failed) {
  console.error(`statusMarks.selfcheck: ${failed} failure(s)`);
  process.exit(1);
}
console.log(`statusMarks.selfcheck: OK (${lines.length} pairs at ${AA}:1 or better)`);
