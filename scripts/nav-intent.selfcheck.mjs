#!/usr/bin/env node
/**
 * Every DirNavOpts field survives the round trip (#nav-intent).
 *
 * Director navigation carries "intent" — open the roster WITH this ensemble,
 * focus THAT event — and it travels through the URL so Back and reload keep
 * your place. That trip has four stations in two files, and a field has to be
 * named at every one:
 *
 *   DirNavOpts (types-nav.ts)  ->  go() writes the param
 *                              ->  intent reads it back
 *                              ->  intentKey remounts the screen on a change
 *
 * `selectAll` was declared, documented, consumed by RosterView, and CALLED by
 * the "Email / text" button on every group page — and named at NONE of the
 * three stations in DirectorApp.tsx. So it was silently dropped on the way
 * out, `intent.selectAll` was permanently undefined, and the button landed the
 * director on the roster with nothing ticked: exactly the "three taps of
 * nothing" its own doc comment says it exists to prevent. Nothing threw. The
 * feature simply did not happen.
 *
 * TypeScript cannot catch this: every field is optional, so omitting one is
 * legal everywhere. It is source text or it is nothing.
 *
 * Lives in scripts/ rather than beside the module: it reads a file, and
 * tsconfig.app.json carries no node types, so a `node:fs` import under src/
 * fails `tsc -b` and takes the build with it.
 */
import { readFileSync } from 'node:fs';

const read = p => readFileSync(new URL(p, import.meta.url), 'utf8');

function assert(cond, msg) {
  if (!cond) {
    console.error(`nav-intent self-check FAILED: ${msg}`);
    process.exit(1);
  }
}

function slice(src, start, end, what) {
  const a = src.indexOf(start);
  assert(a !== -1, `could not find ${what} (looked for \`${start}\`) — renamed?`);
  const b = src.indexOf(end, a);
  assert(b !== -1, `${what} never closes with \`${end}\``);
  return src.slice(a, b);
}

// The fields, straight from the interface — so a new one is covered the day it
// is added, with nobody having to remember this file exists.
const opts = slice(read('../src/director/types-nav.ts'), 'export interface DirNavOpts {', '}', 'DirNavOpts');
const fields = [...opts.matchAll(/^\s*(\w+)\?:/gm)].map(m => m[1]);
assert(fields.length >= 5, `only found ${fields.length} DirNavOpts fields — the interface match is probably wrong`);

const shell = read('../src/director/DirectorApp.tsx');
const intent = slice(shell, 'const intent: DirNavOpts = {', '};', 'the intent object');
const go = slice(shell, 'function go(t: DirTab', '\n  }', 'go()');
const key = slice(shell, 'const intentKey =', '\n', 'intentKey');

// `create` is the one exception, and the other way round: "open the new form"
// is said once. In the address, the history or the key, Back and reload would
// open the form again.
assert(fields.includes('create') && go.includes('opts?.create') && shell.split('{ create: ').length === 3,
  'go() must read "create" and hand it to both screens that open a new form (Calendar and Announcements).');
assert(!/p\.set\('create'/.test(go) && !/\bstate:/.test(go) && !intent.includes('create') && !key.includes('create'),
  '"create" must never be in the address, in history state or in intentKey: Back and reload would open the form again.');
// Forgotten only once the screen is up: in the shell itself it was forgotten while the screen's file was still on its way.
assert(/<Suspense key=\{tab\} fallback=\{LOADING\}>\s*\{__ORG_PERSONNEL__ && <SaidOnce /.test(shell) && shell.split('<SaidOnce ').length === 2,
  'SaidOnce is drawn inside the screen\'s own Suspense, or "New announcement" opens the list.');
const kept = fields.filter(f => f !== 'create');

// The menu and an open page (Jan 2027, #hub-check): a page opened over a screen holds one history entry, and a plain
// navigate() from the menu was undone by it, so the menu seemed dead. Typed words are asked about first.
assert(/else mayLeave\(\(\) => \{[\s\S]*leaveOverlays\(\);[\s\S]*navigate\(to, /.test(go) && go.includes('{ replace: over || to === location.pathname + location.search }') && !go.includes('__ORG_PERSONNEL__ && over')
  && read('../src/shared/overlayBack.ts').includes("askToClose(!!document.querySelector('[data-typed]'), go)")
  && shell.includes('visit: (path: string) => mayLeave(() => navigate(path, { replace: leaveOverlays() })),'),
  'go() must leave an open page through leaveOverlays() with replace, and ask about typed words before it.');

// A screen is a file of its own, fetched when it is opened (#screens-apart). One plain import puts it back in the first load.
const plain = [...shell.matchAll(/^import \{([^}]*)\} from '\.\/[^']*';/gm)].flatMap(m => m[1].match(/\b\w+(View|Manager|App|Kit)\b/g) ?? []);
assert(plain.sort().join() === 'ScheduleView,TodayView',
  `only Today, the calendar and Take Roll (AttendanceTab) load with the director's shell; these are plain imports: ${plain}`);
const own = read('../src/director/screen.ts');
// One whose file is here opens at once. A bare lazy() shows "Loading…" for a third of a second however quick the file.
assert(own.includes('useState(() => (here ?? Later) as ') && own.includes('AHEAD.push(() => fetched().catch(() => {}));') && shell.includes('AHEAD.forEach('),
  'screen() draws a file that is already here directly, and every screen is fetched ahead');
// Vite asks for a style sheet once only, so one that did not come is asked for again here whenever a screen opens. The page is loaded again for the file of
// the screen being opened and for no other: with one mark for them all, one file that never came made every screen load the page again, and then crash.
assert(own.includes("if (e.target instanceof HTMLLinkElement && e.target.rel === 'stylesheet') missing.add(e.target);") && own.includes('const fetched = () => styles().then(get)')
  && own.includes('useEffect(() => { void styles(); }, []);') && own.includes('lazy(() => reloadOnce(MARK, fetched())'), 'a screen asks again for the styles that did not come, and answers for its own file alone');
// The four levels' own pages open at every start: a loading line of React's would stand there a third of a second each time.
const levels = [...shell.matchAll(/\bapart\(\(\) => import\('\.\/\w+\/(\w+)'\)[^;]*, SHELL_LOADING\);/g)].map(m => m[1]).sort().join();
assert(levels === 'AssistantApp,ChaperoneApp,ClassroomTeacherApp,TeacherApp' && /export const apart = [\s\S]*useState\(\(\) => here\)[\s\S]*useEffect\(/.test(own) && !/export const apart = [\s\S]*lazy\(/.test(own),
  `the four levels' pages wait in plain state (apart), not in lazy(): ${levels}`);
const bare = ['DirectorApp', 'attendance/AttendanceTab', 'today/TodayView'].flatMap(f => read(`../src/director/${f}.tsx`).match(/^const \w*(View|Manager|Page|Out) =[^;]*\blazy\(/gm) ?? []);
assert(!bare.length, `a screen is made with screen(), not lazy(): ${bare}`);
// A screen inside another has a loading line of its own: without one the outer screen is hidden while it comes, and a menu open on it came back.
assert(shell.includes('form={<Suspense fallback={LOADING}><MessagesView /></Suspense>}')
  && read('../src/director/personnel/PersonnelMenu.tsx').includes('setRoom(was => was && roomAt(b, up))'),
  "the Website form waits inside Messages, and a menu's size watcher never opens a list that has closed");
assert(own.includes("const MARK = 'nwsa.screenReload';") && own.includes('reloadOnce(MARK, get())') && read('../src/main.tsx').includes("reloadOnce('nwsa.chunkReload', import(")
  && /setTimeout\(go, 300\)\);\s*try \{\s*if \(!sessionStorage\.getItem\(key\)\) \{\s*mayLeave\(\(\) => \{ sessionStorage\.setItem\(key, '1'\); window\.location\.reload\(\); \}\);/.test(read('../src/shared/reloadOnce.ts')),
  'a screen whose file is gone after a deploy loads the page again once, under a mark of its own: one mark for both would reload for ever, and so would a mark that could not be kept');
assert(own.includes('setTimeout(done, 3000);'), 'a style sheet that never answers does not keep a screen waiting');
const dis = read('../src/shared/hub2Dissolve.ts');
assert(dis.includes("for (const x of [e, ...e.querySelectorAll('[id], [data-typed]')]) { x.removeAttribute('id'); x.removeAttribute('data-typed'); }") && dis.includes('  picture(g);') && dis.includes('  picture(gone);'),
  'the melting picture of a page left behind, and of a drawer that closed, holds no typed words: the menu asked about them again');
// What both sites share loads on both, and before AISO's own sheet.
assert(/^import '\.\/shared\/bothSites\.css';$/m.test(read('../src/main.tsx')), 'main.tsx loads bothSites.css on every build');

for (const f of kept) {
  assert(
    go.includes(`opts?.${f}`),
    `go() never writes "${f}" to the URL, so it is dropped the moment it is passed.\n`
    + `  Add: if (opts?.${f}) p.set('${f.toLowerCase()}', …)`,
  );
  assert(
    intent.includes(`${f}:`),
    `the intent object never reads "${f}" back, so intent.${f} is always undefined.`,
  );
  assert(
    key.includes(`intent.${f}`),
    `intentKey omits "${f}", so a screen keyed on it will not remount when "${f}"\n`
    + '  is the only thing that changed.',
  );
}

console.log(`nav-intent self-check OK — ${kept.length} fields survive go() → intent → intentKey, and create is said once`);
