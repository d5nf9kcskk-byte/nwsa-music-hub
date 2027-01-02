import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, existsSync, readdirSync, rmSync, mkdirSync, copyFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import type { OrgConfig } from './src/org/types';
import { FIRST_SIGN_IN_PAGE } from './src/shared/passwordSetupLink';

const ROOT = dirname(fileURLToPath(import.meta.url));

/**
 * Org selection (#org-config): VITE_ORG picks a JSON file from config/orgs/
 * (default nwsa — every existing build command keeps producing the NWSA
 * site). The whole object is injected into the bundle as __ORG_CONFIG__
 * (see src/org/index.ts), so one org's build contains none of the other
 * org's strings.
 */
const ORG_ID = process.env.VITE_ORG || 'nwsa';
const ORG: OrgConfig = JSON.parse(
  readFileSync(resolve(ROOT, 'config', 'orgs', `${ORG_ID}.json`), 'utf8'),
);
// hub2.forEveryoneFrom (#hub2-date): the new look turns itself on for everyone
// on that date in the org's own timezone. The hourly deploy cron rebuilds, so
// the first build on or after the date flips forEveryone. Before it, the build
// is byte-identical to one without the field (determinism contract).
if (ORG.hub2?.forEveryoneFrom) {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: ORG.timezone }).format(new Date());
  if (today >= ORG.hub2.forEveryoneFrom) ORG.hub2.forEveryone = true;
}
const BASE = ORG.basePath;
/**
 * The reader add-on (#reader-addon, docs/reader-addon.md): `features.reader`
 * is "on", "read-only" or "off"; missing is off. It lives on the player page,
 * so it needs personnel. READER_BUILT: the reader's code ships (on or
 * read-only); off ships none of it, nor pdf.js's worker and decoders.
 */
const READER = ORG.features.reader ?? 'off';
if (!['on', 'read-only', 'off'].includes(READER)) throw new Error(`features.reader must be "on", "read-only" or "off", not ${JSON.stringify(READER)}`);
if (READER !== 'off' && !ORG.features.personnel) throw new Error('features.reader needs features.personnel: the reader lives on the player page');
const READER_BUILT = READER !== 'off';
/**
 * The standalone reader (docs/fair-copy/reader-standalone.md): the reader
 * alone, for one person with no orchestra. One more org build of this
 * codebase, never a second app: main.tsx hands every address to
 * src/reader/ReaderApp.tsx when this is true, and to the Hub otherwise.
 */
const STANDALONE = ORG.features.standalone === true;
/**
 * YouTube in the reader (#reader-youtube): the search sheet and the video
 * window. It needs a reader that is on, and an orchestra's own server.
 */
const YOUTUBE = ORG.features.youtube === true;
if (YOUTUBE && (READER !== 'on' || STANDALONE)) throw new Error('features.youtube needs features.reader "on" and an orchestra\'s server: YouTube opens from the reader');
/** The iPad sound test (#reader-takes): one page, AISO's build only, linked from nowhere. Deleting sound-test.html takes it out. */
const SOUND_TEST = ORG_ID === 'aiso' && existsSync(resolve(ROOT, 'sound-test.html'));
if (STANDALONE && !READER_BUILT) throw new Error('features.standalone needs features.reader "on" or "read-only": it is the reader alone');

/**
 * Content-Security-Policy via <meta> — GitHub Pages can't send headers, so
 * this is the only delivery available. Injected at build time from the FINAL
 * index.html: the two inline boot scripts (theme, SPA-redirect restore) are
 * allowed by sha256 hash computed from what actually shipped, so the policy
 * can never go stale against them. Everything the app talks to is
 * enumerated; anything else — injected script, exfiltration fetch — is
 * blocked by the browser.
 */
/** App Check's reCAPTCHA (Fraud Defense) script origins (see script-src below). */
const RECAPTCHA = ['https://www.google.com/recaptcha/', 'https://www.gstatic.com/recaptcha/'];

function cspPlugin(authDomain: string | undefined, functionsOrigin: string | undefined, personnel: boolean, reader: boolean, youtube: boolean): Plugin {
  return {
    name: 'nwsa-csp',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(html, ctx) {
        const soundTest = ctx.path === '/sound-test.html';
        const hashes = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(
          m => `'sha256-${createHash('sha256').update(m[1]).digest('base64')}'`,
        );
        const policy = [
          "default-src 'self'",
          // apis.google.com: loaded by the Firebase Auth popup helper.
          // The two /recaptcha/ paths are App Check's reCAPTCHA loader, the
          // Fraud Defense (reCAPTCHA Enterprise) script and the files it pulls
          // in (docs/security-recommendations.md #1). Listed ALWAYS, not only
          // when VITE_RECAPTCHA_SITE_KEY is set: App Check runs in watch-only
          // mode first, and a key added to a build whose policy refuses the
          // script fails silently. The metrics would then show every real
          // visitor as unverified, and switching to enforce on that evidence
          // locks the whole school out. Same trap as connect-src and
          // media-src below, one directive up.
          // 'wasm-unsafe-eval': the reader's pitch worklet (#reader-takes) compiles
          // its own WebAssembly in the page's audio thread, which has no policy of
          // its own (pdf.js's worker does). It allows WebAssembly and no script.
          // Without it the pitch does not change and nothing says why. Reader
          // builds only: the school's policy is byte-identical.
          `script-src 'self' https://apis.google.com ${RECAPTCHA.join(' ')} ${[...(reader ? ["'wasm-unsafe-eval'"] : []), ...hashes].join(' ')}`,
          // React style attributes need unsafe-inline; no external styles.
          "style-src 'self' 'unsafe-inline'",
          // googleusercontent: Google-account avatars in the director header.
          // firebasestorage: every picture the app itself stores — announcement
          // images, sign-up reference files, attachment thumbnails. blob: is the
          // local preview of a file someone just picked, before it is uploaded.
          // Without these the browser refuses the image and the page shows an
          // empty box, which reads as "the upload didn't work" (see the
          // media-src note below — this is the same omission, one directive up).
          // i.ytimg.com: the pictures in the reader's YouTube list (#reader-youtube), AISO only.
          `img-src 'self' data: blob: https://*.googleusercontent.com https://firebasestorage.googleapis.com${youtube ? ' https://i.ytimg.com' : ''}`,
          // MEDIA IS ITS OWN DIRECTIVE and does NOT fall back to connect-src.
          // Storage was already listed for connect-src (that is the upload), so
          // submitting a playing exam worked and playing one back did not: the
          // browser refused the media against default-src and the <video> just
          // sat there, no error banner, no "cannot play this format" — the same
          // "looks like bad wifi from the inside" failure as the functions
          // origin below. blob: is the student's own recording, previewed
          // before they send it.
          "media-src 'self' blob: https://firebasestorage.googleapis.com",
          'connect-src ' + [
            "'self'",
            'https://firestore.googleapis.com', // live data + offline sync
            'https://identitytoolkit.googleapis.com', // sign-in
            'https://securetoken.googleapis.com', // token refresh
            'https://firebasestorage.googleapis.com', // uploads/downloads
            'https://www.googleapis.com',
            // The school's ICS import fetches a calendar address through this
            // proxy. A personnel build imports a calendar FILE only
            // (IcsImport.tsx), so its policy names no third-party proxy.
            ...(personnel ? [] : ['https://corsproxy.io']),
            // The Cloud Functions host: the concert door (#concert-checkin)
            // POSTs every check-in and check-out here, and ConcertTally reads
            // a student's count from it. Missing until 2026-08-31, three
            // hours before the first concert that needed it — the function
            // answered the preflight correctly and the browser refused to
            // send the request at all, which the page could only report as
            // "That did not reach the Hub." A CSP omission looks exactly like
            // bad venue wifi from the inside.
            ...(functionsOrigin ? [functionsOrigin] : []),
            ...(authDomain ? [`https://${authDomain}`] : []),
            // App Check trades the reCAPTCHA answer for a token here.
            'https://content-firebaseappcheck.googleapis.com',
            // reCAPTCHA Enterprise also fetches from its own path, and Google
            // lists it for connect-src. Personnel orgs only for now: their
            // sign-in door (passwordSetup) refuses a request without App
            // Check, so a refusal here reads as "check your internet" to a
            // player choosing a password. The school's policy stays
            // byte-identical until it is added there on purpose.
            ...(personnel ? [RECAPTCHA[0]] : []),
            // Web push (#push). getToken() registers the device with FCM in
            // two calls: an installation id from Firebase Installations, then
            // the token from the FCM registration API. Refused by the policy,
            // "Turn on alerts" would just spin — the same silent failure as
            // every other line in this list.
            'https://firebaseinstallations.googleapis.com',
            'https://fcmregistrations.googleapis.com',
            'https://fcm.googleapis.com',
            // Venue address suggestions (#venue-search): Places API (New),
            // autocomplete + the one Place Details call a pick makes. Listed
            // ALWAYS, not only when VITE_PLACES_API_KEY is set, for the same
            // reason as reCAPTCHA above: a key added to a build whose policy
            // refuses the host would just show no suggestions, ever.
            'https://places.googleapis.com',
          ].join(' '),
          // The invisible iframe signInWithPopup uses lives on authDomain;
          // reCAPTCHA runs its scoring in an iframe of its own.
          'frame-src ' + [
            ...(authDomain ? [`https://${authDomain}`] : []),
            'https://www.google.com/recaptcha/',
            'https://recaptcha.google.com/recaptcha/',
            // The parts reader's Print (personnel orgs only) loads the part,
            // already in memory, into a hidden frame as a blob: URL.
            ...(personnel ? ['blob:'] : []),
            // The reader's video window (#reader-youtube, AISO only): YouTube's
            // player and nothing else of YouTube. No YouTube script runs in our
            // own page: the window is steered by messages (youtubePlayer.ts).
            ...(youtube ? ['https://www.youtube-nocookie.com/embed/'] : []),
            // The iPad sound test's YouTube try, on that page alone.
            ...(soundTest ? ['https://www.youtube.com'] : []),
          ].join(' '),
          // The parts reader (#parts-reader, personnel orgs only) runs pdf.js in
          // a worker from the app's own assets/ and nothing else: no blob:, no
          // data:. Named outright rather than left to fall back to script-src,
          // which would also let a worker load from Google's script hosts.
          // School orgs: no directive, so their policy is byte-identical. A
          // personnel org with the reader off (#reader-addon) ships no worker.
          ...(reader ? ["worker-src 'self'"] : []),
          "object-src 'none'",
          "base-uri 'self'",
          "form-action 'self'",
        ].join('; ');
        // Injected as a raw string (not via `tags`) so the policy's single
        // quotes don't get entity-escaped in the emitted HTML. After the
        // charset meta: CSP as early as possible, charset still first.
        return html.replace(
          /(<meta charset[^>]*>)/i,
          `$1\n    <meta http-equiv="Content-Security-Policy" content="${policy}" />`,
        );
      },
    },
  };
}

/**
 * pdf.js's own image decoders (#parts-reader, personnel orgs only). A scanned
 * part (black-and-white fax-style CCITT, JBIG2, JPEG 2000) is drawn by these
 * and by nothing else: without them pdf.js draws a WHITE page, no error on
 * screen. PartReader.tsx passes this folder as `wasmUrl`, and pdf.js adds the
 * file name itself, so the names stay fixed (the precache revision still
 * changes when pdf.js does). Self-hosted: the CSP allows no CDN. The two
 * `_nowasm_fallback.js` files are what pdf.js loads where WebAssembly is
 * switched off (iPhone Lockdown Mode); they ship but are not precached.
 * Pinned by scripts/csp.selfcheck.mjs, which reads the built dist.
 */
const PDFJS_WASM_DIR = 'assets/pdfjs-wasm';
function pdfjsWasm(): Plugin {
  return {
    name: 'pdfjs-wasm',
    apply: 'build',
    generateBundle() {
      for (const name of ['jbig2.wasm', 'openjpeg.wasm', 'jbig2_nowasm_fallback.js', 'openjpeg_nowasm_fallback.js']) {
        this.emitFile({
          type: 'asset',
          fileName: `${PDFJS_WASM_DIR}/${name}`,
          source: readFileSync(resolve(ROOT, 'node_modules', 'pdfjs-dist', 'wasm', name)),
        });
      }
    },
  };
}

/**
 * Print a content hash of the generated service worker (release checklist:
 * "[sw-precache]"). Workbox precache revisions are content hashes of the
 * built files, so this hash changes exactly when the shipped app changed —
 * and stays identical across the 4-hourly cron redeploys, which is what
 * keeps those feed-only deploys from toasting every open tab.
 */
/**
 * Personnel builds only: the look's body font, regular and bold, starts
 * downloading with the page instead of after the app's code, so the text
 * reflows once rather than once per weight.
 */
function fontPreload(): Plugin {
  return {
    name: 'personnel-font-preload',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(_html, ctx) {
        return Object.keys(ctx.bundle ?? {})
          .filter(f => /plus-jakarta-sans-latin-(400|700)-normal-[\w-]+\.woff2$/.test(f))
          .map(f => ({
            tag: 'link',
            attrs: { rel: 'preload', as: 'font', type: 'font/woff2', href: `${BASE}${f}`, crossorigin: true },
            injectTo: 'head' as const,
          }));
      },
    },
  };
}

/**
 * Fontsource's one-weight files carry no unicode-range,
 * so every page fetched six or seven latin-ext files (70 to 84 kB) that no
 * letter on it needed, and waited for them before the right ones. These are
 * the letters fontsource's own whole-weight files give latin-ext, so a page
 * that holds one (Dvořák) still fetches the weight it needs, and the other
 * letters these files hold: Vietnamese (Phượng), and accents kept as marks of their own.
 * hub2Fonts.ts lists them; hub2.selfcheck.ts compares the range with fontsource's own.
 */
const LATIN_EXT = 'U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0300-036F,U+1D00-1DBF,U+1E00-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF';
function fontRanges(): Plugin {
  return {
    name: 'font-ranges',
    enforce: 'pre',
    transform: (code, id) => (/@fontsource\/[^/]+\/latin-ext-\d+\.css$/.test(id) ? code.replace(/\}\s*$/, `  unicode-range: ${LATIN_EXT};\n}\n`) : null),
  };
}

function swStamp(): Plugin {
  return {
    name: 'nwsa-sw-stamp',
    apply: 'build',
    enforce: 'post',
    closeBundle() {
      const swPath = resolve(ROOT, 'dist', 'sw.js');
      if (!existsSync(swPath)) return;
      const hash = createHash('sha256').update(readFileSync(swPath)).digest('hex').slice(0, 8);
      console.log(`[sw-precache] sw.js content hash: ${hash}`);
    },
  };
}

/**
 * Org-aware static files. index.html carries __ORG_*__ tokens replaced here
 * (before cspPlugin's `post` transform, so the CSP hashes the final HTML);
 * public/manifest.json and public/404.html stay NWSA-literal on disk (frozen
 * contracts) and are rewritten in dist/ after they're copied. closeBundle
 * runs in plugin-array order, so placing this plugin BEFORE VitePWA means
 * the rewrite lands before the service-worker precache manifest is computed
 * and the precache revisions hash the rewritten bytes. For the NWSA org
 * every replacement is an identity — output stays byte-for-byte unchanged.
 */
const FAVICON_MIME: Record<string, string> = {
  svg: 'image/svg+xml',
  png: 'image/png',
  ico: 'image/x-icon',
};

// Personnel builds only; the school's index.html never takes these.
// The frame check: no other site may show the Hub inside its own page
// (GitHub Pages cannot send a frame-ancestors header). The CSP hashes it
// like any other inline script.
const escapeAttr = (v: string) => v.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');
const PERSONNEL_HEAD =
  `<meta name="description" content="${escapeAttr(ORG.manifest.description)}" />\n    ` +
  "<script>if (self !== top) { document.documentElement.style.display = 'none'; try { top.location.replace(location.href); } catch (e) { /* refused */ } }</script>\n    ";
// Shown until the app's code arrives, then React replaces it.
const PERSONNEL_BOOT_NOTE =
  `<p role="status" style="padding:32px 16px;text-align:center;font:16px/1.4 system-ui,sans-serif;color:var(--pub-muted,#6b7686)">Opening ${escapeAttr(ORG.appName)}…</p>`;

function orgStatics(): Plugin {
  return {
    // No `apply: 'build'` — the dev server needs the index.html token
    // replacement too (closeBundle's existsSync guards make it dev-safe).
    name: 'org-statics',
    transformIndexHtml: {
      order: 'pre',
      handler(html) {
        const ext = ORG.faviconFile.split('.').pop() ?? '';
        return html
          .replaceAll('__ORG_APPNAME__', ORG.appName)
          // The iPhone Home Screen label: the short name on personnel builds,
          // where the brand name is cut short under the icon.
          .replaceAll('__ORG_HOMESCREEN_TITLE__', ORG.features.personnel ? ORG.manifest.shortName : ORG.brandName)
          .replaceAll('__ORG_THEMECOLOR__', ORG.themeColor)
          .replaceAll('__ORG_FAVICONFILE__', ORG.faviconFile)
          .replaceAll('__ORG_FAVICONTYPE__', FAVICON_MIME[ext] ?? 'image/png')
          .replaceAll('__ORG_APPLETOUCHICON__', ORG.icons.appleTouchIcon)
          // The Hub 2.0 look for everyone (#hub2-look): a literal true/false in
          // the boot script, so it is on before first paint. The CSP hashes the
          // script after this runs (cspPlugin is order 'post').
          .replaceAll('__ORG_HUB2_EVERYONE__', String(ORG.hub2?.forEveryone === true))
          .replace('<title>', ORG.features.personnel ? PERSONNEL_HEAD + '<title>' : '<title>')
          .replace('<div id="root"></div>', ORG.features.personnel ? `<div id="root">${PERSONNEL_BOOT_NOTE}</div>` : '<div id="root"></div>');
      },
    },
    closeBundle() {
      // String-level replacement (never a JSON re-stringify) so the NWSA
      // build's output stays byte-for-byte identical to the source file.
      const manifestPath = resolve(ROOT, 'dist', 'manifest.json');
      if (existsSync(manifestPath)) {
        const nwsa = JSON.parse(readFileSync(resolve(ROOT, 'public', 'manifest.json'), 'utf8'));
        // PWA icon filenames — keyed on the exact literal filenames in
        // public/manifest.json's `icons` array (also reused 4x in
        // `shortcuts[].icons`; replaceAll catches every occurrence). None of
        // the five is a substring of another, so order doesn't matter.
        const iconMap: Record<string, string> = {
          'icon-192.png': ORG.icons.icon192,
          'icon-512.png': ORG.icons.icon512,
          'icon-maskable-192.png': ORG.icons.maskable192,
          'icon-maskable-512.png': ORG.icons.maskable512,
          'icon.svg': ORG.icons.svg,
        };
        let manifest = readFileSync(manifestPath, 'utf8')
          .replaceAll('/nwsa-music-hub/', BASE)
          .replaceAll(JSON.stringify(nwsa.name), JSON.stringify(ORG.manifest.name))
          .replaceAll(JSON.stringify(nwsa.short_name), JSON.stringify(ORG.manifest.shortName))
          .replaceAll(JSON.stringify(nwsa.description), JSON.stringify(ORG.manifest.description))
          .replaceAll(JSON.stringify(nwsa.theme_color), JSON.stringify(ORG.themeColor));
        for (const [from, to] of Object.entries(iconMap)) manifest = manifest.replaceAll(from, to);
        // An adult orchestra (#personnel) is not a school: its install prompt
        // gets no "education" category, no Take Roll / Find My Schedule
        // shortcuts and none of the school's calendar screenshots. This one
        // branch may re-stringify, because the NWSA build never takes it.
        if (ORG.features.personnel) {
          const adult = JSON.parse(manifest);
          const icons = adult.shortcuts[0].icons;
          delete adult.screenshots;
          // The Home Screen icon opens the player's own page (signed out, the
          // sign-in), not the public front page. `id` stays the base, so an
          // install keeps its identity; /director is inside `scope`. Must ship
          // before players install: an iPhone keeps the address it was
          // installed with.
          adult.start_url = `${BASE}director`;
          adult.categories = ['music', 'productivity'];
          // The launch screen paints this before the page loads: the
          // midnight page, not the school's grey.
          adult.background_color = ORG.themeColor;
          // A player's parts and calls are on their own page.
          adult.shortcuts = [
            { name: 'My page', url: `${BASE}director`, icons },
            { name: 'Calendar', url: `${BASE}calendar`, icons },
          ];
          // The standalone reader has one page, its home, and no shortcuts.
          if (STANDALONE) {
            adult.start_url = BASE;
            delete adult.shortcuts;
          }
          manifest = `${JSON.stringify(adult, null, 2)}\n`;
          rmSync(resolve(ROOT, 'dist', 'screenshots'), { recursive: true, force: true });
        }
        writeFileSync(manifestPath, manifest);
      }
      const notFoundPath = resolve(ROOT, 'dist', '404.html');
      if (existsSync(notFoundPath)) {
        const html = readFileSync(notFoundPath, 'utf8')
          .replaceAll('/nwsa-music-hub/', BASE)
          .replaceAll('NWSA Music Hub', ORG.appName);
        writeFileSync(notFoundPath, html);
      }
      // `/director` is a real page, not a GitHub Pages 404 that happens to
      // load the app: Pages serves dist/director/index.html (after its own
      // redirect to /director/) with a 200. Same bytes as index.html, so the
      // CSP hashes hold; kept out of the precache (globIgnores), where the
      // SW's navigateFallback already answers /director.
      const indexPath = resolve(ROOT, 'dist', 'index.html');
      if (existsSync(indexPath)) {
        mkdirSync(resolve(ROOT, 'dist', 'director'), { recursive: true });
        copyFileSync(indexPath, resolve(ROOT, 'dist', 'director', 'index.html'));
        // An invitation's own address (#first-sign-in), the same way.
        if (ORG.features.personnel && !STANDALONE) copyFileSync(indexPath, resolve(ROOT, 'dist', FIRST_SIGN_IN_PAGE));
      }
      // Prune OTHER orgs' assets (logos, org-specific collateral) from dist
      // so they neither ship nor enter the SW precache — runs before
      // VitePWA's closeBundle computes the precache manifest.
      for (const file of readdirSync(resolve(ROOT, 'config', 'orgs'))) {
        const otherId = file.replace(/\.json$/, '');
        if (!file.endsWith('.json') || otherId === ORG_ID) continue;
        const other: OrgConfig = JSON.parse(
          readFileSync(resolve(ROOT, 'config', 'orgs', file), 'utf8'),
        );
        for (const asset of [...other.assets, ...(other.buildOnlyAssets ?? [])]) {
          if (ORG.assets.includes(asset)) continue; // shared asset
          const p = resolve(ROOT, 'dist', asset);
          if (existsSync(p)) rmSync(p, { recursive: true });
        }
      }
    },
  };
}

/**
 * Quiet pages (#quiet-pages) are the school's. A stylesheet import cannot be
 * folded out on __ORG_PERSONNEL__, so a personnel build reads this one as an
 * empty file and its CSS does not move.
 */
function quietPages(): Plugin {
  return {
    name: 'quiet-pages-school-only',
    enforce: 'pre',
    load: id => (/\/src\/(director\/quiet\/quiet|public\/quietPublic)\.css$/.test(id) ? '' : null),
  };
}

export default defineConfig(({ mode }) => {
  // Auth domain for the CSP frame-src/connect-src entries. loadEnv covers
  // .env.local; process.env covers CI (deploy.yml sets the VITE_* secrets).
  // Fixture builds without Firebase config simply omit the auth entries.
  const authDomain =
    loadEnv(mode, ROOT, 'VITE_').VITE_FIREBASE_AUTH_DOMAIN
    || process.env.VITE_FIREBASE_AUTH_DOMAIN;

  // Same derivation the app uses (checkinSubmit.ts, ConcertTally.tsx,
  // LessonsFeedPanel.tsx): a v1 function's host is the project id, which is
  // the whole reason those endpoints are v1. Omitted for fixture builds with
  // no Firebase config, exactly like the auth entries.
  const projectId =
    loadEnv(mode, ROOT, 'VITE_').VITE_FIREBASE_PROJECT_ID
    || process.env.VITE_FIREBASE_PROJECT_ID;
  const functionsOrigin = projectId
    ? `https://us-central1-${projectId}.cloudfunctions.net`
    : undefined;

  return {
  base: BASE,
  // The standalone reader shows none of the Hub's public pages, but main.tsx
  // imports them all, and a page file's own top-level lines (a lazy() for a
  // chunk, a table of words) stay in a bundle even when no page is ever shown.
  // Telling the bundler that loading one of those files does nothing by itself
  // lets it leave them, and everything only they reach, out of the reader.
  // Every other build gets no option at all, so its bytes cannot move.
  ...(STANDALONE ? { build: { rolldownOptions: { treeshake: { moduleSideEffects: [{ test: /\/src\/public\/[^?]*\.tsx?$/, sideEffects: false }] } } } } : {}),
  ...(SOUND_TEST ? { build: { rolldownOptions: { input: { index: resolve(ROOT, 'index.html'), soundTest: resolve(ROOT, 'sound-test.html') } } } } : {}),
  // Every save in an orchestra's Hub says whose it is (#history): each
  // `firebase/firestore` import there is historyStamp.ts, which is that
  // package with a signed note added to every write. No key at all for the
  // school or the standalone reader, so their bundles cannot move.
  ...(ORG.features.personnel && !STANDALONE ? { resolve: { alias: [{ find: /^firebase\/firestore$/, replacement: resolve(ROOT, 'src/director/historyStamp.ts') }] } } : {}),
  define: {
    // `buildOnlyAssets` is the prune list's alone (see OrgConfig), so it is
    // left out here and adding a file to it changes no bundle.
    // `features.reader` too: the bundle reads it only as __ORG_READER__ below,
    // so setting it in a config changes no bundle by itself.
    __ORG_CONFIG__: JSON.stringify(ORG, function (this: unknown, k, v) {
      return k === 'buildOnlyAssets' || (k === 'reader' && this === ORG.features) ? undefined : v;
    }),
    // ORG.features.personnel again, as a BARE boolean literal: the bundler
    // does not constant-fold member reads off the __ORG_CONFIG__ object, so
    // gating the personnel chunk on `ORG.features.personnel` shipped the
    // whole paid-roster surface (chunk, CSS, strings) in school-org bundles.
    // A bare `false` folds its dead branches at build time, which is what
    // keeps the chunk out of an NWSA/ASYO dist. Mirrored in
    // scripts/vite-defines-shim.mjs like every other define here.
    __ORG_PERSONNEL__: JSON.stringify(ORG.features.personnel),
    // Does this deployment have Cloud Functions behind it? Today
    // features.googleConfirm is true exactly where they are deployed (NWSA).
    // A bare literal for the same reason as above: entry points to features a
    // function has to finish (a phone alert is SENT by one) fold out where it
    // is false, and the school's bundle stays byte-identical.
    // ponytail: one flag stands for server functions until a second server feature needs its own
    __ORG_SERVER_FUNCTIONS__: JSON.stringify(ORG.features.googleConfirm),
    // The reader add-on's state (#reader-addon), a BARE string literal for the
    // same reason: `__ORG_READER__ === 'off'` folds, and the reader's chunks,
    // marks and layers code fall out of a build that has it off.
    __ORG_READER__: JSON.stringify(READER),
    // The standalone reader, a BARE boolean for the same reason: `false`
    // folds, so a school's and an orchestra's bundle hold none of it.
    __ORG_STANDALONE__: JSON.stringify(STANDALONE),
    // YouTube in the reader (#reader-youtube), a BARE boolean for the same reason.
    __ORG_YOUTUBE__: JSON.stringify(YOUTUBE),
    // Build stamp shown in the director menu (#stale-client). MUST stay
    // deterministic: the deploy cron rebuilds the SAME commit every 4 hours
    // to refresh ICS feeds, and anything that varies between those rebuilds
    // changes dist/sw.js and toasts every open tab (docs/release-checklist.md).
    // GITHUB_SHA is fixed per commit, and unset locally — never a timestamp.
    __BUILD_ID__: JSON.stringify((process.env.GITHUB_SHA ?? '').slice(0, 7) || 'dev'),
  },
  plugins: [
    react(),
    orgStatics(),
    ...(READER_BUILT ? [pdfjsWasm()] : []),
    fontRanges(),
    ...(ORG.features.personnel ? [fontPreload(), quietPages()] : []),
    VitePWA({
      // Prompt flow: the new SW installs and WAITS; src/pwa.ts shows the
      // refresh toast and only then posts SKIP_WAITING. (The old hand-rolled
      // sw.js called skipWaiting() on install, which put the new SW in
      // control of tabs still running the previous build's code.)
      registerType: 'prompt',
      manifest: false, // public/manifest.json stays the source of truth
      injectRegister: null, // registration lives in src/pwa.ts
      workbox: {
        // Precache the whole app — including the lazy director chunk and the
        // campus map — so a staff device works offline immediately after a
        // deploy, not just after re-visiting every surface.
        // Personnel orgs add the parts reader's pdf.js worker (emitted as .mjs)
        // and its decoders (.wasm, pdfjsWasm above).
        globPatterns: [`**/*.{js,css,html,svg,png,ico,jpg,json,woff2${READER_BUILT ? ',mjs,wasm' : ''}}`],
        // dist/feeds/ is written AFTER vite build by generate-feeds.mjs and
        // regenerated every 4 hours; it must never enter the precache.
        // sw-cleanup.js is part of the SW itself (importScripts below) — the
        // browser caches it with the SW script, so precaching it is redundant.
        // screenshots/** are read once by the OS install prompt, never by the
        // app — precaching ~200 KB of them would cost every visitor bytes
        // they never use.
        // The PDF signer's chunks (pdf.js + pdf-lib, ~330 KB gzipped, #sign-pdf)
        // serve one sign-up page that needs the network to send anyway —
        // precaching them would cost every visitor bytes they never use. Once a
        // second page (the emergency-contacts reader) shared pdf.js, Rollup
        // split it into its own chunk, which it names after the worker file.
        // The Hub 2.0 preview fonts (#hub2-look, src/shared/hub2Fonts.ts) are
        // the only woff2 Vite emits into assets/: they serve one owner's
        // preview, so they are runtime-cached below instead and a visitor
        // without the preview downloads none of them. (An org's own body
        // font lives at the dist root, ORG.fonts, and stays precached.)
        // Once hub2.forEveryone is on, every visitor uses them, so they ARE
        // precached: a staff phone at a concert venue with no signal still
        // has the concert-night fonts.
        globIgnores: [
          'feeds/**', 'sw-cleanup.js', 'push-handler.js', 'screenshots/**',
          // Pictures under a player's phone steps (ORG.phonePictures): shown
          // once, on a phone, while setting it up, so not every device's download.
          '*-phone-step-*.png',
          // Web push (#push): the FCM SDK and the subscribe code load only when
          // someone taps "Turn on alerts". Precaching them would make every
          // visitor download what only the opted-in few use.
          'assets/fcmLazy-*', 'assets/pushClient-*',
          // The iPad sound test. What changes a recording's pitch
          // (assets/SignalsmithStretch-*) is the reader's too, so it is kept.
          ...(SOUND_TEST ? ['sound-test.html', 'assets/soundTest-*'] : []),
          'assets/PdfSigner-*', 'assets/emergencyContacts-*',
          // A player's part book stamps its tacet pages with it, offline too.
          ...(ORG.features.personnel ? [] : ['assets/pdfStamp-*']),
          // pdf.js (its chunk and its worker). Personnel orgs PRECACHE it, with
          // the decoders: a player relaunching the app with no signal must be
          // able to open a part they saved, and the first visit after install
          // is never controlled by the service worker, so a runtime cache
          // could miss it. Only the no-WebAssembly fallbacks stay out.
          ...(READER_BUILT ? [`${PDFJS_WASM_DIR}/*.js`] : ['assets/pdf.worker.min-*']),
          ...(ORG.hub2?.forEveryone === true ? [] : ['assets/*.woff2']),
          // The look's latin-ext letters (ř, ł, ş, ő) load only on a page
          // that holds one, and are runtime-cached then: precaching them
          // would make every visitor download what a few names need.
          'assets/*-latin-ext-*.woff2',
          // A copy of index.html for the /director address (org-statics).
          'director/index.html',
          // And one for an invitation (#first-sign-in). Never precached: a
          // phone with an older copy of the Hub must get it from the network.
          ...(ORG.features.personnel ? [FIRST_SIGN_IN_PAGE] : []),
        ],
        // Legacy-cache migration runs inside the SW's own activate (see
        // public/sw-cleanup.js) — never from the page, where it would race
        // the still-controlling old SW's offline fallback.
        // push-handler.js is the web-push display + tap handler (#push): a
        // static file, so the generated sw.js stays deterministic.
        importScripts: ['sw-cleanup.js', 'push-handler.js'],
        navigateFallback: `${BASE}index.html`,
        // Never serve the SPA shell for feeds or for anything with a file
        // extension (real files should 404 honestly, not render the app).
        // The standalone reader is served from Firebase Hosting, whose sign-in
        // pages (/__/auth/handler, /__/auth/iframe) Google's sign-in opens on
        // the reader's own address: the service worker must leave them to the
        // server. Other builds have no such pages, and their sw.js is unchanged.
        navigateFallbackDenylist: [/\/feeds\//, /\/[^/?]+\.[a-z0-9]+(\?|$)/i, ...(STANDALONE ? [/^\/__\//] : [])],
        cleanupOutdatedCaches: true,
        // Firestore/Auth/Storage are cross-origin and must keep bypassing the
        // SW (the Firestore SDK has its own IndexedDB offline cache; see
        // src/director/firebase.ts). The ONE runtime cache is same-origin:
        // the Hub 2.0 preview fonts kept out of the precache above, cached
        // the first time the preview asks for them so it still works offline.
        runtimeCaching: [{
          urlPattern: ({ sameOrigin, url }) => sameOrigin && /\/assets\/[^/]+\.woff2$/.test(url.pathname),
          handler: 'CacheFirst',
          options: { cacheName: 'hub2-fonts', expiration: { maxEntries: 24 } },
        }],
        // (The parts reader's pdf.js used to be runtime-cached here, which
        // missed a part saved in the first, uncontrolled visit. It is in the
        // precache for personnel orgs now. A member's part itself never
        // touches the SW: src/director/member/partStore.ts.)
      },
    }),
    cspPlugin(authDomain, functionsOrigin, ORG.features.personnel, READER_BUILT, YOUTUBE),
    swStamp(),
  ],
  };
});
