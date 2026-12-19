/**
 * The standalone reader's build (docs/fair-copy/reader-standalone.md): the
 * promises that keep it one more org build of this codebase, and keep it out
 * of every other build. Run:
 *   node --experimental-strip-types src/reader/readerBuild.selfcheck.ts
 * It reads source files only. What the BUILT site ships is checked by
 * scripts/csp.selfcheck.mjs, after a build.
 */
import { readdirSync, readFileSync } from 'node:fs';

let failures = 0;
const check = (c: unknown, m: string) => { if (!c) { failures++; console.error(`  ✗ ${m}`); } };
const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const list = (p: string) => readdirSync(new URL(`../../${p}`, import.meta.url));

// ── 1. One org is the standalone reader, and it is a reader ──
const orgs = list('config/orgs').filter(f => f.endsWith('.json')).map(f => ({ file: f, org: JSON.parse(read(`config/orgs/${f}`)) }));
const solo = orgs.filter(o => o.org.features.standalone !== undefined);
check(solo.length === 1 && solo[0].file === 'reader.json' && solo[0].org.features.standalone === true,
  'only config/orgs/reader.json sets features.standalone, and sets it true: any other build would lose its own pages');
const reader = JSON.parse(read('config/orgs/reader.json'));
check(reader.features.personnel === true && reader.features.reader === 'on',
  'the reader org is a personnel build with the reader on: that is what ships the reader\'s code, its worker and its policy lines');
check(reader.basePath === '/', 'the reader has its own address, so its base path is /: music kept on a device belongs to the address');
check(reader.features.googleConfirm === false && reader.features.contactForm === false,
  'the reader org has none of a Hub\'s server steps or forms switched on');

// ── 2. Every file of the reader's in public/ is on its own list, so every
//    other build prunes it (vite.config.ts, org-statics). One left off would
//    ship in the school's site and move its service worker. ──
const mine = list('public').filter(f => f.startsWith('reader-'));
check(mine.length >= 9, 'the reader\'s icons are in public/ as reader-*');
for (const f of mine) check(reader.assets.includes(f), `public/${f} is not in reader.json "assets": the school's and every orchestra's build would ship it`);
for (const f of [reader.logoFile, reader.markFile, reader.faviconFile, ...Object.values(reader.icons as Record<string, string>)]) {
  check(mine.includes(f), `reader.json names ${f}, which is not in public/`);
}

// ── 3. The build reads the flag as a bare define, in step with the shim ──
const vite = read('vite.config.ts');
check(/const STANDALONE = ORG\.features\.standalone === true;/.test(vite), 'vite.config.ts reads features.standalone as a strict true');
check(/if \(STANDALONE && !READER_BUILT\) throw/.test(vite), 'vite.config.ts refuses a standalone build with the reader off');
check(/__ORG_STANDALONE__: JSON\.stringify\(STANDALONE\)/.test(vite), 'vite.config.ts defines __ORG_STANDALONE__ as a bare literal, so false folds out of other builds');
check(/globalThis\.__ORG_STANDALONE__ = globalThis\.__ORG_CONFIG__\.features\.standalone === true;/.test(read('scripts/vite-defines-shim.mjs')),
  'scripts/vite-defines-shim.mjs mirrors __ORG_STANDALONE__ for checks that run outside Vite');
check(/\.\.\.\(STANDALONE \? \{ build: \{ rolldownOptions: \{ treeshake: \{ moduleSideEffects: \[\{ test: \/\\\/src\\\/public\\\/[^\n]*sideEffects: false \}\] \} \} \} \} : \{\}\)/.test(vite),
  'vite.config.ts tells the bundler, for a standalone build only, that src/public does nothing when unused (or lines of the school\'s pages stay in the reader)');
check(/if \(STANDALONE\) \{\s*adult\.start_url = BASE;\s*delete adult\.shortcuts;/.test(vite), 'the reader\'s Home Screen icon opens its home and has no shortcuts');

// ── 4. main.tsx: one screen for every address, and none of the Hub's lazy
//    screens (a top-level lazy() is kept by the bundler even when unused, so
//    each must fold on the flag or the whole Hub ships in the reader). ──
const main = read('src/main.tsx');
check(/const ReaderApp = __ORG_STANDALONE__ \? lazy\(\(\) => import\('\.\/reader\/ReaderApp'\)\) : \(null as never\);/.test(main),
  'main.tsx loads the reader\'s home only in a standalone build');
// The router's test is the bare flag alone. `__ORG_STANDALONE__ && ReaderApp ?`
// reads a runtime value, so the bundler cannot drop the Hub's routes and the
// whole public site ships inside the reader (it did, in this file's first form).
check(/createBrowserRouter\(\s*(?:\/\/[^\n]*\n\s*)*__ORG_STANDALONE__ \? \[\s*\{ path: '\*',[^\n]*<ReaderApp \/>[^\n]*\},\s*\] : \[/.test(main),
  'main.tsx hands every address to the reader\'s home in a standalone build, on the bare flag alone, and keeps the Hub\'s routes otherwise');
const lazies = [...main.matchAll(/^const (\w+) = ([^\n]*?)lazy\(/gm)];
check(lazies.length >= 4, 'main.tsx still declares its lazy screens at the top level (this check reads them)');
for (const [, name, before] of lazies) {
  if (name === 'ReaderApp') continue;
  check(/__ORG_STANDALONE__/.test(before), `main.tsx: the lazy screen ${name} must fold on __ORG_STANDALONE__, or a standalone build ships it`);
}

// ── 5. The reader's home is a shell around the Hub's own reader code, never
//    a copy of it: one codebase (docs/fair-copy/NON-GOALS.md). ──
const home = read('src/reader/ReaderApp.tsx');
check(/lazy\(\(\) => import\('\.\.\/director\/member\/Library'\)\)/.test(home), 'the home shows the Hub\'s own library screen (member/Library.tsx)');
for (const f of list('src/reader')) {
  if (!/\.tsx?$/.test(f) || f.endsWith('.selfcheck.ts')) continue;
  const text = read(`src/reader/${f}`);
  check(!/pdfjs-dist|getDocument\(|PointerEvent|getCoalescedEvents/.test(text), `src/reader/${f} draws pages or reads the pen itself: the reader is member/PartReader.tsx, used as it is`);
}

// ── 6. One person's library, with no orchestra: nothing is sent or received ──
const lib = read('src/director/member/Library.tsx');
check(/\{__ORG_STANDALONE__ \? null : <Offers /.test(lib), 'Library.tsx shows no offers from colleagues in a standalone build');
check(/\{__ORG_STANDALONE__ \? null : <div className="dir-library-sendbox"><SendForm /.test(lib), 'Library.tsx shows no Send form in a standalone build');
check(/\{__ORG_STANDALONE__ \? null : <label className="dir-library-tick">/.test(lib), 'Library.tsx shows no "never sent to anyone" tick in a standalone build, where nothing is sent');
check(!/const \w+ = __ORG_STANDALONE__;/.test(lib), 'Library.tsx reads __ORG_STANDALONE__ bare at each use: through a variable it may not fold, and an orchestra\'s bundle would change');

// ── 6b. Nothing that needs an orchestra (docs/fair-copy/reader-standalone.md):
//    no Turn together, and no listener on shared layers the reader's project
//    has no rule for. What the reader says is read in the built site
//    (scripts/csp.selfcheck.mjs: no "the Hub" words). ──
check(/\{__ORG_STANDALONE__ \? null : marks && <Opt Icon=\{Users\} word="Together"/.test(read('src/director/member/PartReader.tsx')),
  'PartReader.tsx shows no "Together" tile in a standalone build: Turn together needs others with the same part');
check(/export function watchLayers\([^)]*\)[^{]*\{\s*(?:\/\/[^\n]*\n\s*)*return __ORG_STANDALONE__ \? \(\) => \{\} : watch\(layerPagesPath\(key\)/.test(read('src/director/member/markStore.ts')),
  'markStore.ts watchLayers listens to nothing in a standalone build: one person has no shared layers');

// ── 6c. One file can be larger in the reader alone: its own scores, scans
//    included (READER_FILE_BYTES). Every size test the screen makes before
//    reading or sending a file asks for it, on the bare flag. ──
const shared = read('src/shared/library.ts');
const limits = read('src/shared/readerLimits.ts');
check(/export const READER_FILE_BYTES = 200 \* 1024 \* 1024;/.test(limits), 'src/shared/readerLimits.ts: READER_FILE_BYTES is 200 MB, the plan\'s starting limit');
check(!/^import /m.test(limits), 'src/shared/readerLimits.ts imports nothing: the reader\'s function and checks load it bare');
check(/export const MAX_FILE_BYTES = 25 \* 1024 \* 1024;/.test(shared) && !/READER/.test(shared), 'src/shared/library.ts keeps MAX_FILE_BYTES at 25 MB and holds none of the reader\'s limits: an orchestra\'s function bundles it, and an unused constant there still lands in that bundle');
const store = read('src/director/member/libraryStore.ts');
const sized = (text: string) => (text.match(/__ORG_STANDALONE__ \? READER_FILE_BYTES : MAX_FILE_BYTES/g) ?? []).length;
const bare = (text: string) => (text.replace(/^import [^\n]*$/gm, '').replace(/__ORG_STANDALONE__ \? READER_FILE_BYTES : MAX_FILE_BYTES/g, '').match(/\bMAX_FILE_BYTES\b/g) ?? []).length;
check(sized(store) === 2 && sized(lib) === 1, 'libraryStore.ts (tooBig, importPdf) and Library.tsx (add) ask the reader\'s limit in a standalone build');
check(bare(store) === 0 && bare(lib) === 0, 'libraryStore.ts and Library.tsx test no file size against MAX_FILE_BYTES alone: the reader would refuse what its own project takes');

// ── 7. The docs say what this is, in the words the plan set ──
check(/A second codebase beside this repo\. The parts reader is not one\./.test(read('docs/fair-copy/NON-GOALS.md')), 'docs/fair-copy/NON-GOALS.md keeps the words "A second codebase beside this repo. The parts reader is not one."');
check(/The reader also stands on its own/.test(read('docs/fair-copy/VISION.md')), 'docs/fair-copy/VISION.md keeps the words "The reader also stands on its own"');

if (failures) { console.error(`\nreaderBuild self-check: ${failures} failed`); process.exit(1); }
console.log('readerBuild self-check OK');
