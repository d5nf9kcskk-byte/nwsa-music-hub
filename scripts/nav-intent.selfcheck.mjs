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
import { runInNewContext } from 'node:vm';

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
assert(own.includes("const MARK = 'nwsa.screenReload';") && own.includes('reloadOnce(MARK, get())')
  && /setTimeout\(go, 300\)\);\s*try \{\s*if \(!sessionStorage\.getItem\(key\)\) \{\s*mayLeave\(\(\) => \{ sessionStorage\.setItem\(key, '1'\); loadAgain\(\); \}\);/.test(read('../src/shared/reloadOnce.ts')),
  'a screen whose file is gone after a deploy loads the page again once, under a mark of its own: one mark for both would reload for ever, and so would a mark that could not be kept');
// The same for what the first screens are made of: their lazy() is reloadOnce.ts's, each with a mark of its own (the import's words). An iPhone gets a refused file on a new page only.
assert(read('../src/shared/reloadOnce.ts').includes('reactLazy(() => reloadOnce(`lost ${String(get)}`, get()));'), 'lazy() of reloadOnce.ts has a second try, its mark the words of the import');
for (const f of ['main', 'director/PersonnelEntry', 'director/DirectorApp', 'director/today/TodayView', 'director/components/AuthGate', 'public/PublicSignup'])
  assert(/^import \{ lazy \} from '(?:\.\.?\/)+shared\/reloadOnce';$/m.test(read(`../src/${f}.tsx`)), `${f}.tsx takes lazy() from reloadOnce.ts, not from React: a file lost once left the person at a card`);
assert(own.includes('setTimeout(done, 3000);'), 'a style sheet that never answers does not keep a screen waiting');

// The page's first files (#first-files): index.html's own script, run here with a made-up browser. `kept` is the tab's mark (null: none; 'no': none can be kept).
const guard = read('../index.html').match(/<script>\s*(\(function \(\) \{\s*var lost[\s\S]*?\}\)\(\);)\s*<\/script>/)?.[1] ?? '';
const soon = () => new Promise(go => setImmediate(go));
// `at`: 'early' (the body is not here yet, it waits for the styles), 'waiting' (the opening line stands) or 'drawn'.
const open = async (kept, at, ...gone) => {
  const on = {}, did = [], tab = { 'hub.again': kept }, note = { hidden: true, textContent: 'Opening', append: b => { note.button = b; } };
  runInNewContext(guard, {
    window: {}, location: { reload: () => did.push('again') }, fetch: async (url, how) => { did.push(`${how.cache} ${url}`); throw new Error('busy'); },
    document: { get readyState() { return at === 'early' ? 'loading' : 'interactive'; }, getElementById: () => (at === 'waiting' ? note : null), createElement: () => ({ style: {} }) },
    sessionStorage: { getItem: k => tab[k], setItem: (k, v) => { if (kept === 'no') throw new Error('full'); tab[k] = v; }, removeItem: k => { tab[k] = null; } },
    setTimeout: (go, ms) => { if (ms < 8000) setImmediate(go); }, addEventListener: (what, go) => { on[what] = go; },
  });
  for (const target of gone) on.error({ target });
  on.load(); await soon();
  if (at === 'early') at = 'waiting';
  await soon(); await soon();
  return { did, tab, note };
};
const app = { type: 'module', src: 'app.js' }, part = { rel: 'modulepreload', href: 'part.js' }, look = { rel: 'stylesheet', href: 'look.css' };
const afresh = 'reload part.js,reload app.js,again', once = await open(null, 'waiting', part, app), styles = await open(null, 'early', look);
assert(once.did.join() === afresh && once.tab['hub.again'] === '1' && styles.did.join() === 'reload look.css,again', `a first file that is lost is asked for afresh, then the page is loaded again: ${once.did} / ${styles.did}`);
for (const [kept, at] of [['1', 'waiting'], ['1', 'early'], ['no', 'waiting']]) {
  const { did, note } = await open(kept, at, part, app);
  assert(!did.length && !note.hidden && note.textContent.startsWith('This page did not open.') && note.button?.textContent === 'Try again', `lost again, or no mark can be kept (${kept}, ${at}): it says so, and does not go round and round: ${did}`);
  note.button.onclick(); await soon();
  assert(did.join() === afresh && note.textContent === 'Opening…', `its button asks for the lost files afresh too: ${did}`);
}
const later = await open(null, 'drawn', part, look), well = await open('1', 'waiting'), other = await open(null, 'waiting', { rel: 'icon', href: 'x.png' }, {});
assert(!later.did.length && !other.did.length && well.tab['hub.again'] === null, "a later screen's file is only noted, and a page whose files all came may load itself again the next time");
assert(/<p id="opening" role="status" hidden [^>]*>Opening __ORG_APPNAME__…<\/p><\/div>[\s\S]*note\.hidden = false; \}, 1000 - performance\.now\(\)\);/.test(read('../index.html')), 'a visit that takes more than a second says the Hub is opening, from a script that stands after that line');
for (const f of ['shared/reloadOnce.ts', 'shared/AppError.tsx', 'director/member/MemberApp.tsx', 'director/member/PartReader.tsx'])
  assert(read(`../src/${f}`).includes('loadAgain') && !/location\.reload\(/.test(read(`../src/${f}`)), `${f} loads the page again with loadAgain(): a plain reload gets the same refusal from Safari`);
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
