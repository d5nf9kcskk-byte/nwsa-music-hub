// Pins the shape of the agent instructions (#claude-md-split, Dec 2026).
//
// Why this exists: the root CLAUDE.md grew from 24 KB to 328 KB in four months
// because every session appended its area's invariants to it, and every session
// then paid to read all of it. The area sections now live in `.claude/rules/`,
// each with a `paths:` list, and Claude Code loads one only when a session reads
// or edits a matching file. That only keeps working if:
//   - the root file stays short (ROOT_CAP characters);
//   - no rule file passes RULE_CAP characters. Claude Code hands a 200K-context
//     session only the first 40,000 characters of an on-demand file, so a longer
//     one silently loses its tail;
//   - every rule file has a non-empty `paths:` list (without one it loads at
//     launch, which is the cost this removes) and every pattern in it still
//     matches a tracked file (a renamed folder would otherwise leave a rule that
//     never loads);
//   - the root file's table names every rule file, and names none that is gone,
//     so a session can find an area it has not touched yet;
//   - no `## ` heading appears twice across the root file and the rule files.
//
// Plain Node, no dependencies. Usage: node scripts/claude-md.selfcheck.mjs [repoRoot]
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

const ROOT_CAP = 60000;
const RULE_CAP = 38000;

const repo = process.argv[2] || '.';
const failures = [];
const fail = (m) => failures.push(m);

const rootPath = join(repo, 'CLAUDE.md');
const rulesDir = join(repo, '.claude', 'rules');
if (!existsSync(rootPath)) {
  console.error('claude-md self-check FAILED: CLAUDE.md is missing');
  process.exit(1);
}
const root = readFileSync(rootPath, 'utf8');
const ruleNames = existsSync(rulesDir) ? readdirSync(rulesDir).filter((f) => f.endsWith('.md')).sort() : [];
const rules = new Map(ruleNames.map((f) => [f, readFileSync(join(rulesDir, f), 'utf8')]));

// ── sizes ───────────────────────────────────────────────────────────────────
if (root.length > ROOT_CAP) {
  fail(`CLAUDE.md is ${root.length} characters, over the ${ROOT_CAP} cap. Move the area section you added into a rule file in .claude/rules/ (or a new one with a paths: list).`);
}
for (const [f, t] of rules) {
  if (t.length > RULE_CAP) {
    fail(`.claude/rules/${f} is ${t.length} characters, over the ${RULE_CAP} cap. Claude Code gives a session only the first 40,000 characters of an on-demand file; split it into two files with the same paths:.`);
  }
}

// ── paths: lists ────────────────────────────────────────────────────────────
function pathsOf(text) {
  const m = /^---\n([\s\S]*?)\n---\n/.exec(text);
  if (!m) return null;
  const lines = m[1].split('\n');
  const i = lines.findIndex((l) => /^paths:\s*$/.test(l));
  if (i < 0) return null;
  const out = [];
  for (let j = i + 1; j < lines.length; j++) {
    const t = /^\s+-\s+"?([^"]+?)"?\s*$/.exec(lines[j]);
    if (!t) break;
    out.push(t[1]);
  }
  return out;
}

function globToRe(p) {
  const anchored = p.includes('/');
  const s = p.replace(/^\//, '');
  let out = '';
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '*') {
      if (s[i + 1] === '*') {
        if (s[i + 2] === '/') { out += '(?:.*/)?'; i += 2; } else { out += '.*'; i += 1; }
      } else out += '[^/]*';
    } else if (c === '?') out += '[^/]';
    else if (c === '{') {
      const j = s.indexOf('}', i);
      out += '(?:' + s.slice(i + 1, j).split(',').map((a) => a.replace(/[.+^$()|[\]\\]/g, '\\$&')).join('|') + ')';
      i = j;
    } else out += c.replace(/[.+^$()|[\]\\]/g, '\\$&');
  }
  return new RegExp((anchored ? '^' : '(?:^|.*/)') + out + '$');
}

let tracked = null;
try {
  tracked = execFileSync('git', ['ls-files'], { cwd: repo, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
    .split('\n').filter(Boolean);
} catch { /* no git here: skip the pattern-matches-a-file check */ }

for (const [f, t] of rules) {
  const ps = pathsOf(t);
  if (!ps || ps.length === 0) {
    fail(`.claude/rules/${f} has no paths: list, so it would load at the start of every session. Give it the globs of the code it covers.`);
    continue;
  }
  for (const p of ps) {
    if (p.startsWith('..') || p.includes('/../')) fail(`.claude/rules/${f}: pattern "${p}" leaves the repository`);
    if (/\[/.test(p)) fail(`.claude/rules/${f}: pattern "${p}" has a [ that Claude Code reads as a bracket expression`);
    if (tracked && !tracked.some((x) => globToRe(p).test(x))) {
      fail(`.claude/rules/${f}: pattern "${p}" matches no tracked file (a rename leaves a rule that never loads)`);
    }
  }
}

// ── the root table names every rule file, and only real ones ────────────────
const named = new Set([...root.matchAll(/`\.claude\/rules\/([A-Za-z0-9._-]+\.md)`/g)].map((m) => m[1]));
for (const f of rules.keys()) {
  if (!named.has(f)) fail(`CLAUDE.md's table does not list .claude/rules/${f}`);
}
for (const n of named) {
  if (!rules.has(n)) fail(`CLAUDE.md's table names .claude/rules/${n}, which does not exist`);
}

// ── no heading twice across the root file and the rule files ────────────────
function headings(text) {
  const out = [];
  let inFence = false;
  for (const line of text.split('\n')) {
    if (line.startsWith('```')) inFence = !inFence;
    else if (!inFence && line.startsWith('## ')) out.push(line);
  }
  return out;
}
const seen = new Map();
for (const [name, text] of [['CLAUDE.md', root], ...[...rules].map(([f, t]) => ['.claude/rules/' + f, t])]) {
  for (const h of headings(text)) {
    if (seen.has(h)) fail(`heading "${h}" is in both ${seen.get(h)} and ${name}`);
    else seen.set(h, name);
  }
}

if (failures.length) {
  console.error('claude-md self-check FAILED:\n- ' + failures.join('\n- '));
  process.exit(1);
}
console.log(`claude-md self-check OK: root ${root.length} characters (cap ${ROOT_CAP}); ${rules.size} rule files, largest ${Math.max(0, ...[...rules.values()].map((t) => t.length))} (cap ${RULE_CAP}); ${seen.size} headings, none twice`);
