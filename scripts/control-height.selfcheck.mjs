#!/usr/bin/env node
/**
 * Form controls never get a fixed height (#control-height, Dec 2026).
 *
 * A <select> or text box carries the shared padding (`.dir-select` is
 * 11px + 11px plus a 1.5px border on each side). A later rule that set
 * `height: 38px` on top left about 13px for a 15px line, and iPhone Safari
 * draws a select's text from the top of that box and cuts the rest: the
 * answer key's dropdowns showed the top half of every word (2026-12-01).
 * The same shape was on the grade sheet's rubric score and the Assignments
 * term filter. A floor (`min-height`) keeps the row lined up and lets the
 * box grow when the text needs it, so that is the only height allowed.
 *
 * This collects the classes written on each <select>, <input> and
 * <textarea> (written <GrowTextarea>, <LineBox> or <Pick>) in src/. A class that rides on the same element as a PADDED
 * class (one whose own rule sets padding, like .dir-select) may not set a
 * fixed `height` or `block-size` unless that same rule sets its own padding
 * too, which is a control that owns its whole box (.dir-assign-score).
 * Checkboxes and radios are not text boxes and are skipped.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const walk = (dir, ext) => readdirSync(dir, { withFileTypes: true }).flatMap(e =>
  e.isDirectory() ? walk(join(dir, e.name), ext) : e.name.endsWith(ext) ? [join(dir, e.name)] : []);

const classes = new Set();
const groups = []; // the class list of each control
for (const file of walk('src', '.tsx')) {
  const src = readFileSync(file, 'utf8');
  for (const m of src.matchAll(/<(select|input|textarea|GrowTextarea|LineBox|Pick)\b([^>]*?)\/?>/gs)) {
    const attrs = m[2];
    if (/type=["'{](checkbox|radio|range|color|file|hidden)/.test(attrs)) continue;
    const cn = attrs.match(/className=(?:"([^"]*)"|\{`([^`]*)`\}|\{'([^']*)'\})/s);
    if (!cn) continue;
    const text = (cn[1] ?? cn[2] ?? cn[3]).replace(/\$\{[^}]*\}/g, ' ');
    const list = text.split(/\s+/).filter(c => /^[a-z][\w-]*$/.test(c));
    list.forEach(c => classes.add(c));
    groups.push(list);
  }
}
if (!classes.has('dir-select') || !classes.has('dir-input')) {
  console.error('control-height: found no .dir-select / .dir-input in src/ — the scan is broken');
  process.exit(1);
}

const rules = walk('src', '.css').flatMap(file =>
  [...readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .map(m => ({ file, sel: m[1], body: m[2] })));
const ownsPadding = body => /(?:^|;)\s*padding(-top|-bottom|-block)?\s*:/.test(body);
const padded = new Set();
for (const r of rules) {
  if (!ownsPadding(r.body) || /(?:^|;)\s*padding\s*:\s*0(px)?\s*(;|$)/.test(r.body)) continue;
  for (const c of classes) if (new RegExp(`\\.${c}(?![\\w-])`).test(r.sel)) padded.add(c);
}
const ridesOnPadded = c => groups.some(g => g.includes(c) && g.some(o => o !== c && padded.has(o)));

const bad = [];
for (const { file, sel, body } of rules) {
  const h = body.match(/(?:^|;)\s*(height|block-size)\s*:\s*([^;]+)/);
  if (!h || /^(auto|inherit|initial|unset|fit-content|max-content|min-content|0|0px)$/.test(h[2].trim()) || ownsPadding(body)) continue;
  for (const part of sel.split(',')) {
    const last = part.trim().split(/\s+|>|\+|~/).filter(Boolean).pop() ?? '';
    const hit = [...last.matchAll(/\.([\w-]+)/g)].map(x => x[1]).find(c => classes.has(c) && ridesOnPadded(c));
    if (hit && !/::?(before|after|placeholder|-webkit)/.test(last)) {
      bad.push(`${file}: ${part.trim()} { ${h[1]}: ${h[2].trim()} } — .${hit} sits on a padded form control; use min-height`);
      break;
    }
  }
}
if (bad.length) {
  console.error(`control-height: ${bad.length} fixed height(s) on a form control (text gets cut):\n  ${bad.join('\n  ')}`);
  process.exit(1);
}
console.log(`control-height: ok (${classes.size} form-control classes, none with a fixed height)`);
