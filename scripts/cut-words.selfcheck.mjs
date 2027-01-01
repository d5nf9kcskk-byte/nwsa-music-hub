/**
 * No rule in src/ cuts words short (#no-cut-words), but for the previews named in cut-words.mjs.
 * Fails on: text-overflow: ellipsis, a line clamp, one-line text in a box that hides its overflow (nowrap + hidden),
 * and the same in a component's own styles or a string cut with slice() and "…". Words only for a screen reader
 * (clipped away, 1px) are not on the screen. It reads the code; scripts/button-fit.mjs measures the screens.
 * Run: node scripts/cut-words.selfcheck.mjs
 */
import { globSync, readFileSync } from 'node:fs';
import { LEFT, PREVIEWS } from './cut-words.mjs';

const plain = s => s.replace(/\/\*[\s\S]*?\*\//g, c => c.replace(/[^\n]/g, ' '));
const one = s => s.trim().replace(/\s+/g, ' ');

/** Each text-cutting rule of a stylesheet: [line, selector]. */
export function cssCuts(text) {
  const css = plain(text), out = [];
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const body = m[2];
    if (/clip-path:\s*inset|clip:\s*rect|(^|[;\s])width:\s*1px/.test(body)) continue;
    const clamp = /line-clamp:\s*(?!none|unset|initial)/.test(body);
    const dots = /text-overflow:\s*(?!clip)[^;]*ellipsis|text-overflow:\s*["']/.test(body);
    const oneLine = /white-space:\s*(nowrap|pre)\b/.test(body) && /overflow(-x|-inline)?:\s*(hidden|clip)/.test(body);
    if (clamp || dots || oneLine) out.push([css.slice(0, m.index + m[0].indexOf('{')).split('\n').length, one(m[1])]);
  }
  return out;
}
/** Each line of a .ts or .tsx file that cuts words: [line, text]. */
export function codeCuts(text) {
  return plain(text).split('\n').flatMap((l, i) => (/textOverflow|[lL]ineClamp|maxHeight: `[^`]*em`[^}]*hidden|\.(slice|substring|substr)\(0,[^)]*\)[^;]{0,14}(…|\.\.\.['"`])/.test(l) ? [[i + 1, l.trim()]] : []));
}

let bad = 0;
const check = (ok, what) => { if (!ok) { bad++; console.error(`FAIL ${what}`); } };

// It can fail: each kind of cut is seen, and words that wrap or are for a screen reader are not.
for (const [css, n] of [
  ['.a { text-overflow: ellipsis; }', 1], ['@media (max-width: 9px) { .a { -webkit-line-clamp: 2; } }', 1], ['.a { white-space: nowrap; overflow: hidden; }', 1],
  ['.a { overflow-wrap: break-word; }', 0], ['.sr { width: 1px; white-space: nowrap; overflow: hidden; }', 0], ['/* text-overflow: ellipsis */ .a { color: red; }', 0],
]) check(cssCuts(css).length === n, `this check reads ${css}`);
for (const [code, n] of [['style={{ textOverflow: "ellipsis" }}', 1], ['`${s.slice(0, 40)}…`', 1], ['s.slice(0, 40)', 0]]) check(codeCuts(code).length === n, `this check reads ${code}`);

const seen = new Set();
for (const file of globSync('src/**/*.{css,ts,tsx}').sort()) {
  if (/\.selfcheck\./.test(file)) continue;
  const text = readFileSync(file, 'utf8'), css = file.endsWith('.css');
  for (const [line, what] of css ? cssCuts(text) : codeCuts(text)) {
    const named = PREVIEWS.find(p => p.file === file && (css ? p.css === what : p.code && what.includes(p.code))) ?? LEFT.find(([f, w]) => f === file && (css ? w === what : what.includes(w)));
    if (named) seen.add(named);
    check(named, `${file}:${line} cuts words short: ${what.slice(0, 120)}\n     Let the words wrap or their box grow. Only a preview that opens in full with one tap may be cut: name it in scripts/cut-words.mjs.`);
  }
}
for (const p of [...PREVIEWS, ...LEFT]) check(seen.has(p), `scripts/cut-words.mjs names a cut that is gone; take it off the list: ${JSON.stringify(p)}`);
if (bad) process.exit(1);
console.log(`cut-words.selfcheck: ok (${PREVIEWS.length} previews, ${LEFT.length} left to the school's pull request)`);
