/**
 * The site with every message on it at once (#no-cut-words), for button-fit.mjs --notes and nothing else. An error, a
 * "saved" line or a question is on the screen only after something happened, so a walk of the screens never meets most of
 * them. Here each one is drawn whatever its condition says, with made-up values for the record it reads; the tray of undo
 * and failed saves is full, both strips along the top show, and so does "a new version is ready". Never a build anyone visits.
 *
 * A message is an element with a message's role or class name, or one that hangs on something called `error`, `saved`, `done`…
 * `if (failed) return <p>…` and a message inside something shut cannot be drawn beside the rest: button-fit opens those one
 * at a time (`window.__noteForce`). notes.json, in the built site, lists every message this site has.
 */
import { mergeConfig } from 'vite';
import ts from 'typescript';
import base from '../vite.config.ts';

const WHO = 'Hernández-Montenegro de la Vega, Isabella Guadalupe';
const TRAY = `[
  { id: 'n1', kind: 'undo', label: 'Deleted “Concierto de Invierno: Música Latinoamericana para Coro y Orquesta” for ${WHO}.', action: async () => {} },
  { id: 'n2', kind: 'error', label: 'The contract of ${WHO} did not save. Check the connection, then try again.', action: async () => {} },
  { id: 'n3', kind: 'note', label: 'Sent for approval: ${WHO}, excused on Friday.' },
]`;
const CLASS = /(^|[\s`'"-])(error|err|warn|warning|notice|banner|alert|problems?|loadfail|mailfail|unsaved|msg|failed|refused|allclear|confirm|toast|says|said|conflict)(?=$|[\s`'"])/;
const WHEN = /(error|err|note|msg|said|says|problem|warn(ing)?|saved|done|copied|failed|fail|refused|bad|sent|result|conflict|clash(es)?|missing|invalid|submitted|blocked|taken|expired|tooMany|notFound|finished)\b/i;

const RUNTIME = `
import { Component, createElement, Fragment } from 'react';
const NAME = '${WHO}', ANY = Symbol('any'), made = {};
const say = k => /mail/i.test(k) ? 'amaranthine.okwuosa-featherstonehaugh@example.org' : /date|day/i.test(k) ? '2027-01-08' : /time|start|end$/i.test(k) ? '19:30' : /count|total|number|size|index|left|ms$|At$/.test(k) ? 3 : NAME;
// Stands for any record, list or text that is not there.
const any = k => made[k] ??= new Proxy({}, { get(_, p) {
  if (p === ANY) return say(k);
  if (p === Symbol.toPrimitive) return hint => hint === 'number' ? 3 : String(say(k));
  if (p === Symbol.iterator) return () => [say(k)][Symbol.iterator](); // words: React draws them, where a record would go round for ever
  if (typeof p === 'symbol' || ['$$typeof', 'then', 'toJSON', 'nodeType', 'ref', 'props', 'key'].includes(p)) return undefined;
  if (/^(to|get)[A-Z].*(String|Year|Month|Day|Hours|Minutes)$/.test(String(p))) return (...a) => new Date(2027, 0, 8)[p]?.(...a) ?? say(k);
  if (p === 'toDate') return () => new Date(2027, 0, 8);
  if (p === 'toMillis' || p === 'getTime') return () => Date.UTC(2027, 0, 8);
  if (typeof String.prototype[p] === 'function') return (...a) => String(say(k))[p](...a);
  if (typeof Array.prototype[p] === 'function') return (...a) => [any('name')][p](...a);
  return p === 'length' ? 1 : any(p);
} });
export const inv = (v, k) => v === null || v === undefined || v === '' ? any(k)
  : Array.isArray(v) ? (v.length ? v : [any('name')])
  : typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype && !v.$$typeof ? new Proxy(v, { get: (o, p) => typeof p === 'symbol' || typeof o[p] === 'function' ? o[p] : inv(o[p], p) }) : v;
export const txt = v => Array.isArray(v) ? v.map(txt) : v && typeof v === 'object' && v[ANY] !== undefined ? v[ANY] : v;
const broke = (at, e) => { (window.__noteBroke ??= {})[at] = String(e?.message ?? e).slice(0, 120); return null; };
class Hold extends Component { state = {}; static getDerivedStateFromError() { return { gone: true }; } componentDidCatch(e) { broke(this.props.at, e); } render() { return this.state.gone ? null : this.props.children; } }
export const draw = (at, make) => { let it; try { it = make(); } catch (e) { return broke(at, e); } return createElement(Hold, { at, key: at }, it); };
export const also = (_, it) => it;
export const both = (a, b) => createElement(Fragment, null, a, b);
// A condition further out: as it is, unless button-fit asks for a message behind it.
export const gate = (ids, v, want) => { const f = window.__noteForce; for (const i of ids) (window.__noteMet ??= {})[i] = 1; return f && ids.includes(f) ? want : v; };
`;

/** Every message of a file, and the file with each of them drawn. */
export function rewrite(code, file) {
  const sf = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX), found = [];
  const line = n => sf.getLineAndCharacterOfPosition(n.getStart()).line + 1;
  const open = n => ts.isJsxElement(n) ? n.openingElement : ts.isJsxSelfClosingElement(n) ? n : null;
  const attr = (el, name) => el.attributes.properties.find(p => ts.isJsxAttribute(p) && p.name.getText() === name)?.initializer?.getText() ?? '';
  const up = n => { let p = n.parent; while (ts.isParenthesizedExpression(p)) p = p.parent; return p; };
  const bare = n => { while (ts.isParenthesizedExpression(n)) n = n.expression; return n; };
  const AND = ts.SyntaxKind.AmpersandAmpersandToken;
  const isAnd = n => ts.isBinaryExpression(n) && n.operatorToken.kind === AND;
  // Names that hold data here: not an import, not a component.
  const imported = new Set(), local = new Set();
  const names = (n, into) => { if (ts.isIdentifier(n)) into.add(n.text); else n.elements?.forEach(e => e.name && names(e.name, into)); };
  (function see(n) {
    if (ts.isImportDeclaration(n)) { n.importClause?.forEachChild(function c(x) { if (ts.isIdentifier(x)) imported.add(x.text); x.forEachChild(c); }); return; }
    if (ts.isVariableDeclaration(n) || ts.isParameter(n)) names(n.name, local);
    n.forEachChild(see);
  })(sf);

  const messages = new Map(), gates = new Map(); // element -> id; condition -> what to make of it, and for whom
  const gate = (c, want, id) => { const l = gates.get(c) ?? []; gates.set(c, l); (l.find(g => g.want === want) ?? (l.push({ want, ids: [] }), l.at(-1))).ids.push(id); };
  (function see(n) {
    const el = open(n);
    if (el && /^[a-z]/.test(el.tagName.getText())) {
      const p = up(n), when = isAnd(p) && bare(p.right) === n ? p.left.getText() : ts.isConditionalExpression(p) && bare(p.condition) !== n ? p.condition.getText() : ts.isReturnStatement(p) && ts.isIfStatement(p.parent.parent) ? p.parent.parent.expression.getText() : ts.isReturnStatement(p) && ts.isIfStatement(p.parent) ? p.parent.expression.getText() : '';
      const role = /alert|status/.test(attr(el, 'role')) || /polite|assertive/.test(attr(el, 'aria-live'));
      const last = when.split(/&&|\|\|/).at(-1).split(/[=!]==/)[0];
      if (role || (when && !/^(button|a|input|option|td|svg|li)$/.test(el.tagName.getText()) && (CLASS.test(attr(el, 'className')) || WHEN.test(last) || /=== '(done|sent|error|failed|saved|confirm|missing)'/.test(when)))) {
        const id = `${file}:${line(n)}`;
        messages.set(n, id); found.push({ id, when: when.replace(/\s+/g, ' '), words: n.getText().replace(/\s+/g, ' ').slice(0, 140) });
        // What shuts it in, further out than its own condition.
        let child = n, own = true;
        for (let q = n.parent; q && !(ts.isFunctionLike(q) && !(ts.isArrowFunction(q) && ts.isCallExpression(q.parent))); child = q, q = q.parent) {
          // An earlier "if (…) return" that would leave before the message is reached.
          if (ts.isBlock(q)) for (const s of q.statements) { if (s === child) break; if (ts.isIfStatement(s) && !s.elseStatement && ts.isReturnStatement(ts.isBlock(s.thenStatement) ? s.thenStatement.statements.at(-1) ?? s : s.thenStatement)) gate(s.expression, false, id); }
          let c = null, want = true;
          if (isAnd(q) && q.right === child) c = q.left;
          else if (ts.isConditionalExpression(q) && q.condition !== child) { c = q.condition; want = q.whenTrue === child; }
          else if (ts.isIfStatement(q) && q.expression !== child) { c = q.expression; want = q.thenStatement === child; own = false; }
          if (!c) continue;
          if (own) { own = false; continue; }
          gate(c, want, id);
        }
      }
    }
    n.forEachChild(see);
  })(sf);
  if (!messages.size) return { code, found };

  const copy = (n, deep) => { let out = '', at = n.pos; n.forEachChild(c => { out += code.slice(at, c.pos) + emit(c, deep); at = c.end; }); return out + code.slice(at, n.end); };
  const lead = n => code.slice(n.pos, n.getStart());
  function emit(n, deep) { // deep: inside a message, where what is missing is made up
    const g = gates.get(n);
    if (g) return lead(n) + g.reduce((at, { ids, want }) => `__n.gate(${JSON.stringify(ids)}, ${at}, ${want})`, `(${body(n, deep)})`);
    return body(n, deep);
  }
  function body(n, deep) {
    if (isAnd(n)) {
      const m = bare(n.right), id = messages.get(m);
      if (id) return `${lead(n)}__n.also(${emit(n.left, false)}, __n.draw("${id}", () => (${emit(n.right, true)})))`;
      if (deep && open(m)) return `${lead(n)}((${emit(n.left, true)}) || true) && ${emit(n.right, true)}`;
    }
    if (ts.isConditionalExpression(n)) {
      for (const [mine, other] of [[n.whenTrue, n.whenFalse], [n.whenFalse, n.whenTrue]]) {
        const id = messages.get(bare(mine));
        if (id && !messages.has(bare(other))) { // the message, and what would be there without it
          const m = `__n.draw("${id}", () => (${emit(mine, true)}))`, is = mine === n.whenTrue ? '' : '!';
          return `${lead(n)}(${is}(${emit(n.condition, false)}) ? ${m} : __n.both(${m}, ${emit(other, deep)}))`;
        }
        if (id) return `${lead(n)}__n.also((${emit(n.condition, false)}), __n.both(${[n.whenTrue, n.whenFalse].map(x => `__n.draw("${messages.get(bare(x))}", () => (${emit(x, true)}))`).join(', ')}))`;
      }
    }
    const el = open(n), id = messages.get(n);
    if (el && id) {
      const inside = copy(n, true), cut = el.tagName.end - n.pos;
      const tagged = `${inside.slice(0, cut)} data-note="${id}"${inside.slice(cut)}`;
      const p = up(n);
      return ts.isReturnStatement(p) && p.parent && (ts.isIfStatement(p.parent) || ts.isIfStatement(p.parent.parent)) ? `${lead(n)}__n.draw("${id}", () => (${tagged}))` : tagged;
    }
    if (deep) {
      if (ts.isJsxAttribute(n) && /^(on[A-Z]|ref$|key$)/.test(n.name.getText())) return code.slice(n.pos, n.end);
      if (ts.isJsxExpression(n) && n.expression && !n.dotDotDotToken && !ts.isJsxAttribute(n.parent)) return `${code.slice(n.pos, n.expression.pos)}__n.txt(${emit(n.expression, true)})}`;
      if (ts.isShorthandPropertyAssignment(n)) return local.has(n.name.text) && !imported.has(n.name.text) ? `${lead(n)}${n.name.text}: __n.inv(${n.name.text}, "${n.name.text}")` : code.slice(n.pos, n.end);
      if (ts.isPropertyAssignment(n)) return code.slice(n.pos, n.initializer.pos) + emit(n.initializer, true);
      if (ts.isPropertyAccessExpression(n)) return emit(n.expression, true) + code.slice(n.expression.end, n.end);
      if (ts.isTypeNode(n) || ts.isParameter(n) || ts.isBindingName(n) && ts.isVariableDeclaration(n.parent)) return code.slice(n.pos, n.end);
      if (ts.isJsxOpeningElement(n) || ts.isJsxSelfClosingElement(n)) { const t = n.tagName; return code.slice(n.pos, t.end) + n.attributes.properties.map(a => emit(a, true)).join('') + code.slice(n.attributes.end, n.end); }
      if (ts.isJsxClosingElement(n) || ts.isJsxAttribute(n) && !n.initializer) return code.slice(n.pos, n.end);
      if (ts.isJsxAttribute(n)) return code.slice(n.pos, n.initializer.pos) + emit(n.initializer, true);
      if (ts.isIdentifier(n) && local.has(n.text) && !imported.has(n.text) && !/^[A-Z]/.test(n.text) && n.parent.tagName !== n) return `${lead(n)}__n.inv(${n.text}, "${n.text}")`;
    }
    return copy(n, deep);
  }
  return { code: `import * as __n from 'virtual:notes';${copy(sf, false)}`, found };
}

const all = new Map();
const notes = {
  name: 'every-note', enforce: 'pre',
  resolveId: id => id === 'virtual:notes' ? '\0notes' : null,
  load: id => id === '\0notes' ? RUNTIME : null,
  transform(code, id) {
    const file = id.split('/src/').at(-1).split('?')[0];
    if (!id.includes('/src/') || id.includes('?')) return null;
    if (file === 'director/writeStatus.ts') return code.replace('let items: TrayItem[] = [];', `let items: TrayItem[] = ${TRAY};`);
    if (file === 'pwa.ts') return `${code}\nsetTimeout(() => promptRefresh(() => {}), 300);`;
    if (!file.endsWith('.tsx')) return null;
    if (file === 'shared/StatusStrips.tsx') code = code.replace('if (online && !loadError) return null;', '');
    const r = rewrite(code, file);
    for (const m of r.found) all.set(m.id, m);
    return r.code;
  },
  generateBundle(_, bundle) { // only what is in this site: the other site's messages are folded out
    const text = Object.values(bundle).map(c => c.code ?? '').join('\n');
    this.emitFile({ type: 'asset', fileName: 'notes.json', source: JSON.stringify([...all.values()].filter(m => text.includes(m.id)), null, 1) });
  },
};

export default env => mergeConfig(base(env), { plugins: [notes] });
