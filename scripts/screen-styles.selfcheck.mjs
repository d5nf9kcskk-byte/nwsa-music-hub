#!/usr/bin/env node
/**
 * Every screen brings the styles it wears (#screens-apart). A staff screen is a file of its own, so a class whose sheet only
 * ANOTHER screen imports is unstyled until somebody opens that other screen. That has happened four times: the locations
 * rows, the sign-up rows, the printed contract's sheet, the message toolbar. This walks each dynamic import from what it
 * loads at once and fails on a class that no sheet loaded by then defines. Source text only.
 */
import { existsSync, globSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const text = new Map();
const read = f => text.get(f) ?? (text.set(f, readFileSync(f, 'utf8').replace(/\/\*[^]*?\*\//g, ' ')), text.get(f));
const find = (from, to) => {
  const at = join(dirname(from), to.replace(/\?.*$/, ''));
  return [at, `${at}.tsx`, `${at}.ts`, join(at, 'index.ts'), join(at, 'index.tsx')].find(f => /\.(tsx?|css)$/.test(f) && existsSync(f));
};
const STATIC = /(?:^|\n)\s*(?:import|export)\s+(?!type\b)(?:[^'"();]*?\sfrom\s+)?['"](\.[^'"]+)['"]/g;
const LATER = /\bimport\(\s*['"](\.[^'"]+)['"]\s*\)/g;
const named = (f, re) => [...read(f).matchAll(re)].map(m => find(f, m[1])).filter(Boolean);
/** Every file that loads with `start`. */
const closure = start => {
  const seen = new Set(), todo = [start];
  for (let f; (f = todo.pop());) if (!seen.has(f)) { seen.add(f); if (!f.endsWith('.css')) todo.push(...named(f, STATIC), ...named(f, LATER).filter(x => x.endsWith('.css'))); }
  return seen;
};

/** A class, and the sheets that make it: those with a rule that starts from it. A rule that only names it inside another
 *  part (".dir-pay-form .dir-signup-qedit-row") or recolours it (the look sheets) does not. */
const LOOK = /\/(hub2\w*|uiUpdates|personnelLook|bothSites)\.css$|\/src\/reader\//;
const sheets = new Map();
for (const f of globSync('src/**/*.css', { cwd: root }).map(f => join(root, f)).filter(f => !LOOK.test(f)))
  for (const [, list] of read(f).matchAll(/([^{}]+)\{/g))
    for (const one of list.split(',')) {
      const c = one.trim().replace(/^\.(dir|pub)-app\S*\s+/, '').match(/^\.([a-z]\w*-[\w-]+)/)?.[1];
      if (c) sheets.set(c, (sheets.get(c) ?? new Set()).add(f));
    }

const shell = new Set([...closure(join(root, 'src/main.tsx')), ...closure(join(root, 'src/director/DirectorApp.tsx'))]);
const screens = new Set([...shell].flatMap(f => (f.endsWith('.css') ? [] : named(f, LATER))).filter(f => f.endsWith('.tsx') && f.includes('/src/director/')));
// The player page and its reader load apart from the staff shell, and always did.
const bad = [];
for (const s of screens) {
  const files = closure(s);
  for (const f of files) {
    if (!f.endsWith('.tsx') || shell.has(f)) continue;
    for (const [, words] of read(f).matchAll(/['"`]([^'"`\n]*)['"`]/g))
      for (const c of words.split(/[\s${}?:]+/)) {
        const by = sheets.get(c);
        if (by && ![...by].some(x => files.has(x) || shell.has(x))) bad.push(`${f.slice(root.length + 1)} wears "${c}" from ${[...by].map(x => x.slice(root.length + 1)).join(' or ')}, which ${s.slice(root.length + 1)} does not load`);
      }
  }
}
if (!(screens.size > 25)) { console.error(`screen-styles self-check FAILED: only ${screens.size} screens found, so this reads nothing`); process.exit(1); }
if (bad.length) { console.error(`screen-styles self-check FAILED: import the sheet in the file that wears it.\n  ${[...new Set(bad)].join('\n  ')}`); process.exit(1); }
console.log(`screen-styles self-check OK: ${screens.size} screens bring their own styles`);
