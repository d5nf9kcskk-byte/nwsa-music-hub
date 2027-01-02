/**
 * AISO's staff screens (personnelStaffLook.css). Run: npx tsx src/shared/personnelStaffLook.selfcheck.ts
 *
 * Pins: the sheet takes every colour from --hub2-* tokens (no hex), is screen
 * only and scoped to the staff shell, never puts opacity, filter or mask on a
 * panel (the backdrop-root trap), is loaded only behind __ORG_PERSONNEL__,
 * and every word it draws on a new fill reads at 4.5:1 or more, in light and
 * dark, measured from AISO's own palette in config/orgs/aiso.json by
 * evaluating the sheet's own --aiso-* recipes.
 */
import { readFileSync } from 'node:fs';

let failures = 0;
const check = (c: unknown, m: string) => { if (!c) { failures++; console.error(`  ✗ ${m}`); } };
const read = (f: string) => readFileSync(new URL(f, import.meta.url), 'utf8');
const css = read('./personnelStaffLook.css').replace(/\/\*[^]*?\*\//g, '');
const org = JSON.parse(read('../../config/orgs/aiso.json')).hub2 as { light: Record<string, string>; dark: Record<string, string>; concertHall: { gold: string } };

check(!/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i.test(css), 'the sheet names no colour literal: every colour is a --hub2-* token');
check(/^@media screen \{/m.test(css) && !/@media print/.test(css), 'screen only');
check([...css.matchAll(/([^{}]+)\{/g)].map(m => m[1].trim()).filter(s => !s.startsWith('@') && !s.startsWith('--')).every(s => s.startsWith(':root[data-hub2="on"] .dir-app')),
  'every selector is under the preview and the staff shell');
check(!/\b(opacity|filter|mask|mix-blend-mode|clip-path)\s*:/.test(css.replace(/backdrop-filter/g, '')), 'no opacity, filter or mask: the glass under a panel must keep painting');
// One line for the whole app (#clear-lines): cards and controls draw
// --dir-border, never an edge colour of their own.
check(!/--aiso-edge/.test(css), 'no edge colour of its own: the app has one line (--glass-line)');
// Every 1px edge and every plain border-color (accent stripes are 4px or
// more, or a side's own colour, and stay out of this).
const edges = [...css.matchAll(/(?:border(?:-[a-z]+)?:\s*1px solid|inset 0 0 0 1px|(?:^|[\s;{])border-color:) ([^;]+);/gm)];
check(edges.length >= 3, `the sheet's card and control edges are found (${edges.length})`);
check(edges.every(m => m[1].trim() === 'var(--dir-border)'), 'every 1px edge in this sheet is var(--dir-border), the app\'s one line');
// On AISO that line is the gold rule (personnelLook.css): measure the gold.
const look = read('./personnelLook.css').replace(/\/\*[^]*?\*\//g, '');
check(/:root\[data-hub2="on"\] body \.dir-app \{ --glass-line: var\(--aiso-rule\); \}/.test(look),
  'personnelLook.css makes the staff shell\'s one line the gold rule (--glass-line: var(--aiso-rule))');
const ruleLight = /:root\[data-hub2="on"\] \.dir-app \{[^}]*--aiso-rule:\s*([^;]+);/.exec(look)?.[1] ?? '';
const ruleDark = /:root\[data-hub2="on"\] \.dir-app\[data-dir-theme="dark"\] \{[^}]*--aiso-rule:\s*([^;]+);/.exec(look)?.[1] ?? '';
check(ruleLight && ruleDark, 'personnelLook.css declares --aiso-rule for the staff shell, light and dark');
const main = read('../main.tsx');
check(/if \(__ORG_PERSONNEL__\) void import\('\.\/shared\/personnelStaffLook\.css'\);/.test(main), 'loaded only behind __ORG_PERSONNEL__ (the school bundle never sees it)');

// ── a tiny evaluator for the recipes the sheet uses ──
type C = { r: number; g: number; b: number; a: number };
const hex = (h: string): C => ({ r: parseInt(h.slice(1, 3), 16), g: parseInt(h.slice(3, 5), 16), b: parseInt(h.slice(5, 7), 16), a: 1 });
const mixC = (x: C, p: number, y: C): C => {
  const a = x.a * p + y.a * (1 - p);
  const ch = (k: 'r' | 'g' | 'b') => a === 0 ? 0 : (x[k] * x.a * p + y[k] * y.a * (1 - p)) / a;
  return { r: ch('r'), g: ch('g'), b: ch('b'), a };
};
// x painted over an opaque back: x's own alpha decides how much of back shows.
const over = (x: C, back: C): C => ({ r: x.r * x.a + back.r * (1 - x.a), g: x.g * x.a + back.g * (1 - x.a), b: x.b * x.a + back.b * (1 - x.a), a: 1 });
const lum = (c: C) => { const [r, g, b] = [c.r, c.g, c.b].map(v => v / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const ratio = (a: C, b: C) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };

const palette = (theme: 'light' | 'dark') => ({ ...org.light, ...(theme === 'dark' ? org.dark : {}) });
function ev(expr: string, pal: Record<string, string>, own: Record<string, string>): C {
  expr = expr.trim();
  let m = /^var\(--hub2-([a-z-]+)\)$/.exec(expr);
  if (m) {
    const key = { 'plum-text': 'plumText', 'accent-fill': 'accentFill', 'ink-on-sun': 'sunInk', 'hall-gold': 'hallGold' }[m[1]] ?? m[1];
    const v = key === 'hallGold' ? org.concertHall.gold : pal[key];
    if (!v) throw new Error(`no ${key}`);
    return hex(v);
  }
  m = /^var\(--aiso-([a-z-]+)\)$/.exec(expr);
  if (m) return ev(own[m[1]], pal, own);
  if (expr === 'transparent') return { r: 0, g: 0, b: 0, a: 0 };
  if (expr === 'black') return { r: 0, g: 0, b: 0, a: 1 };
  m = /^color-mix\(in srgb, (.+)\)$/.exec(expr);
  if (m) {
    const parts: string[] = []; let depth = 0, cur = '';
    for (const ch of m[1]) { if (ch === '(') depth++; if (ch === ')') depth--; if (ch === ',' && depth === 0) { parts.push(cur); cur = ''; } else cur += ch; }
    parts.push(cur);
    const first = /^(.*) (\d+)%$/.exec(parts[0].trim());
    if (!first) throw new Error(`bad mix ${expr}`);
    return mixC(ev(first[1], pal, own), Number(first[2]) / 100, ev(parts[1], pal, own));
  }
  throw new Error(`cannot read ${expr}`);
}
const decls = (block: RegExp) => {
  const m = block.exec(css); if (!m) return {};
  const own: Record<string, string> = {};
  for (const d of m[1].matchAll(/--aiso-([a-z-]+):\s*([^;]+);/g)) own[d[1]] = d[2].trim();
  return own;
};
const light = decls(/:root\[data-hub2="on"\] \.dir-app:not\(\.dir-member\) \{([^}]*)\}/);
const dark = { ...light, ...decls(/\[data-dir-theme="dark"\]:not\(\.dir-member\) \{([^}]*)\}/) };

for (const [theme, own] of [['light', light], ['dark', dark]] as const) {
  const pal = palette(theme);
  const val = (e: string) => ev(e, pal, own);
  const bg = hex(pal.bg);
  const on = (fill: C) => over(fill, bg);
  const ink = hex(pal.ink), muted = hex(pal.muted);
  const card = on(val('var(--aiso-card)')), wine = on(val('var(--aiso-wine-wash)')), gold = on(val('var(--aiso-gold-wash)'));
  const pairs: [string, C, C][] = [
    ['ink on a card', ink, card], ['muted on a card', muted, card],
    ['ink on a wine-washed row, hint or empty state', ink, wine], ['muted on a wine-washed row', muted, wine],
    ['ink on a gold-washed (concert) row', ink, gold], ['muted on a gold-washed row', muted, gold],
    ['the section head wine on the page', val('var(--aiso-head)'), bg], ['the section head wine on a card', val('var(--aiso-head)'), card],
    ['wine icon on its chip', val('var(--aiso-chip-wine-fg)'), val('var(--aiso-chip-wine-bg)')],
    ['gold icon on its chip', val('var(--aiso-chip-gold-fg)'), val('var(--aiso-chip-gold-bg)')],
    ['navy icon on its chip', val('var(--aiso-chip-navy-fg)'), val('var(--aiso-chip-navy-bg)')],
  ];
  for (const [what, fg, back] of pairs) check(ratio(fg, back) >= 4.5, `${theme}: ${what} reads at ${ratio(fg, back).toFixed(2)}:1 (needs 4.5)`);
  // The edge is the app's one line (on AISO the gold rule), and it must
  // show against a card here.
  const lineEdge = val(theme === 'light' ? ruleLight : ruleDark);
  check(ratio(over(lineEdge, card), card) >= 1.15, `${theme}: the card's edge is visible (${ratio(over(lineEdge, card), card).toFixed(2)}:1)`);
  console.log(`  ${theme}: ${pairs.map(([w, f, b]) => `${w} ${ratio(f, b).toFixed(1)}`).join('; ')}`);
}

// Every office control measured at 280 to 1600px (Dec 19, 2026): what kept a
// name or a button from being cut off or running off the screen. AISO only.
{
  const has = (src: string, re: RegExp, what: string) => check(re.test(src), what);
  has(css, /\.dir-msg-head \{ flex-wrap: wrap; row-gap: 6px; \}/, 'a request\'s topic wraps (its call\'s time was cut at 600px)');
  has(css, /\.dir-section-header-actions \{ max-width: 100%; \}/, 'a header\'s buttons wrap at 280px instead of pushing the page sideways');
  has(css, /\.dir-segment \{ flex-wrap: wrap; \}/, 'a segmented row (the event\'s type) wraps at 320px');
  has(css, /\.dir-group-picker-names \{ white-space: normal;/, 'a group picker\'s choice reads whole');
  has(look, /@media screen and \(max-width: 374\.98px\) \{\s*:root \.dir-app:not\(\.dir-member\) \.dir-header \.dir-hamburger\.dir-header-player \{ width: 44px;/,
    'under 375px Player view is its eye alone (outranks uiUpdates.css\'s 0,5,1), so the page name has room');
  // The phone sweep (#phone-office, Dec 30, 2026).
  const header = /@media screen and \(min-width: 375px\) and \(max-width: 480px\) \{[^@]*\.dir-header-player > \.dir-header-word \{ width: min-content; white-space: normal;/;
  has(look, header, 'on a phone "Player view" stands on two lines, so "Announcements" reads whole beside it');
  has(look, /h1\.dir-header-title \{ white-space: normal;/, 'a player\'s own name at the top of their page is read whole, on two lines when it needs them');
  for (const box of ['.dir-input:not(.pc-name *)', '.dir-select', '.dir-textarea', '.dir-linkpick-input', '.dir-rte-font', '.dir-group-picker-search'])
    check((/\.dir-app :is\(([^{]*)\),\s*\.pub-app :is\([^{]*\) \{\s*font-size: 16px;/.exec(look)?.[1] ?? '').includes(box), `${box} is 16px on a touch screen: an iPhone zooms the page on a smaller box`);
  has(look, /\.dir-app \.dir-assign-form-footer \{ background: var\(--hub2-surface\); \}/, 'a long form\'s Save bar is solid: the form scrolls under it');
  check(!/\.dir-att-summary[^{]*\{[^}]*var\(--dir-surface\)/.test(look), 'the roll\'s count bar is solid, light and dark: names scroll under it');
  has(look, /\.dir-menu-panel,[^{]*\.pub-menu-panel \{ background: color-mix\(in srgb, var\(--hub2-bg\) 9\d%/, 'the phone menu is solid: the page does not smear through it');
  check(!/\.pm-tile|\.pc-row|\.dir-pay-row/.test(css), 'a plain line of a card (a total, a payment) gets no box of its own: it has no padding for one');
  const shell = read('../director/director.css'), kit = read('../director/qr/qrKit.css'), card = read('../director/personnel/personnel.css');
  check(!/\.dir-content \{[^}]*padding-bottom/.test(shell), 'no padding under the page scroller: it lifts every bar pinned to the bottom, and the page shows beneath');
  has(kit, /\.dir-qrkit-body \{[^}]*overflow-y: auto;/, 'the QR kit\'s posters scroll; Print and Close stay');
  has(card, /\.pc-drawer \{ height:[^}]*overflow-y: auto; \}/, 'on a phone the whole player card scrolls, not a strip under its tabs');
  has(card, /\.pc-drawer > \.dir-drawer-close \{ position: sticky;/, 'and its × stays in reach');
  has(look, /:root \.dir-app:not\(\.dir-member\) \.dir-header \.dir-logo-chip \{ display: none; \}/, 'the staff logo yields up to 480px (it took the name\'s room at 430px)');
  has(look, /\.dir-header \.dir-display-wrap \{ position: static; \}\s*:root \.dir-app:not\(\.dir-member\) \.dir-header \.dir-display-menu \{ left: auto; right: 0; \}/,
    'on a phone the Display menu hangs from the header\'s right edge (it ran 81px off screen at 320px)');
  const pm = read('../director/personnel/personnel.css').replace(/\/\*[^]*?\*\//g, '');
  has(pm, /\.pers-ask-words, \.pers-note > p \{ max-height: max\(66px, calc\(60dvh - 220px\)\); overflow-y: auto;/, 'the bar over ticked players never covers a phone: a long question scrolls inside it');
  check(!/\.pers-bar \{[^}]*overflow/.test(pm), 'the bar itself never scrolls: an iPhone crops the More card to a bar that does');
  has(pm, /\.pers-bar \.pm-menuwrap \{ flex: none; min-width: 0; \}/, 'More is as wide as its word, so the four buttons stay on one line');
  has(pm, /\.pm-name \{ flex: 1 1 6em; overflow-wrap: break-word;/, 'a player\'s name on Personnel wraps by whole words, never an ellipsis');
  has(pm, /\.pm-row-btn \{ flex-wrap: wrap;/, 'a Personnel row\'s chips drop under the name when the row is narrow');
  check(!/\.pm-name \{[^}]*text-overflow/.test(pm), 'no ellipsis on a Personnel name (it hid "· Principal")');
  const off = read('../director/office/office.css').replace(/\/\*[^]*?\*\//g, '');
  has(off, /\.off-row-title \{ font-weight: 500; font-size: 15px; overflow-wrap: break-word; \}/, 'a player\'s name in Messages wraps, never cut');
}

// Every button holds its words (#button-fit, #no-cut-words): the one rule, in base.css for both sites, and its two helpers.
const base = read('../base.css');
check(/:is\(\.dir-app:not\(\.dir-member\), \.dir-auth, \.pub-app\) :is\(button, summary, a\.dir-tool-btn, a\.dir-btn\) \{\s*white-space: normal;\s*max-width: 100%;\s*overflow-wrap: break-word;\s*\}/.test(base),
  'a button is as wide as its words, never wider than its row, and wraps between words');
check(/\.dir-btn \{ height: auto; min-height: 48px;/.test(base) && /\.dir-att-btn \{ height: auto; min-height: 48px;/.test(look), 'a button\'s height is a least height, so a second line fits');
check(/\.dir-app \.off-row:not\(\[aria-expanded\]\) \.off-row-sub \{[^}]*-webkit-line-clamp: 2;/.test(look), 'a message preview takes two lines before its "…", and a Sent line (who, when) is never cut');

// The public site measured the same way (Dec 20, 2026), at Normal, Larger and
// Largest text. AISO only: these rules live in personnelLook.css.
{
  const has = (re: RegExp, what: string) => check(re.test(look), what);
  check(/\.pub-quick > \* \{[^}]*flex: 1 1 calc\(\(100% - 20px\) \/ 3\); min-width: min-content; \}/.test(read('../public/public.css')),
    'Home\'s tiles sit three to a row, and a word too long for its tile gets a wider one ("Announcements" pushed Repertoire off a 390px phone)');
  has(/\.pub-app \.pub-upcoming-label \{ flex: 1 1 0; min-width: min-content; overflow-wrap: break-word; \}/, 'a Coming up row wraps by words, keeps its arrow inside, and its name starts where the others do');
  has(/\.pub-app \.pub-pagehead \{ flex-wrap: wrap; \}/, 'a page title row wraps (Month view ran off the Calendar at 320px)');
  has(/\.pub-app \.pub-header \{ container: pubhead \/ inline-size; \}/, 'the header measures its own room');
  has(/@container pubhead \(max-width: 251\.98px\) \{\s*\.pub-app \.pub-header \.pub-brand \{ display: none; \}/, 'the logo steps aside before it is squeezed under Share');
  has(/@container pubhead \(max-width: 199\.98px\) \{\s*\.pub-app \.pub-header \.share-btn \{ display: none; \}/, 'at the narrowest Share steps aside so Menu stays on screen');
  has(/\.pub-app \.pub-header \.pub-brand > span:last-child \{ white-space: normal;/, 'the orchestra\'s name takes two lines, never "Symphony Or..."');
  has(/\.pub-app \.pub-header \.share-btn-field \{ position: absolute;/, 'Share\'s copy-the-link box hangs under the header instead of pushing Menu off');
  has(/\.pub-app \.pub-daysheet-row:has\(> \.pub-daysheet-time\) > \* \{ flex: 0 1 auto; min-width: min-content; overflow-wrap: break-word; \}/, 'an event\'s date keeps whole words ("Decemb / er" at 280px), and its time ends at the right edge with Dress and Venue');
  has(/\.pub-app \.pub-subscribe-btn \{ white-space: normal; min-height: 44px; \}/, 'Sync to my calendar wraps inside its button');
  has(/@container pubtabs \(max-width: 199\.98px\) \{\s*\.pub-app \.pub-tabbar-btn \{ font-size: 9px; \}/, 'the tab bar\'s words never touch at 280px, Largest');
  has(/\.pub-app \.pub-header \.pub-textsize-wrap \{ position: static; \}\s*\.pub-app \.pub-header \.pub-textsize-menu \{ right: 6px;/, 'on a phone the Display menu hangs from the header\'s right edge (text size was cut off at the left)');
  has(/\.pub-app \.pub-cal-grid \{ grid-template-columns: repeat\(7, minmax\(0, 1fr\)\); \}/, 'the month grid\'s Saturday column stays on screen');
  has(/\.pub-app \.pub-h1 \{ overflow-wrap: break-word;/, 'a one-word page title breaks rather than running off ("Announcements")');
}

if (failures) { console.error(`${failures} failed`); process.exit(1); }
console.log('personnelStaffLook.selfcheck: ok');
