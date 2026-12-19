#!/usr/bin/env node
/**
 * Build the Cloud Functions for ANOTHER org's project (#functions-per-org).
 *
 *   node build-org.mjs aiso        -> lib/index.js for aisymphony-hub
 *
 * The school's build is `npm run build` (index.ts, config/orgs/nwsa.json) and
 * stays exactly that: this file is not on its path, and deploy-functions.yml
 * never calls it. Here the entry is personnelIndex.ts (the functions a
 * personnel org deploys), and every `config/orgs/nwsa.json` import is
 * resolved to `config/orgs/<org>.json` instead, so ORG.publicUrl, appName and
 * the CORS origin are that org's. Same esbuild options as `npm run build`.
 *
 * Deploy (the predeploy in firebase.aiso.json runs this build):
 *   firebase deploy --config firebase.aiso.json --project aisymphony-hub --only functions
 * firebase.json's predeploy runs `npm run build`, the SCHOOL's bundle, so a
 * personnel org must always deploy with its own config file.
 *
 * Refuses nwsa (use npm run build) and any org that is not a personnel org.
 * The standalone reader (features.standalone) builds readerIndex.ts instead:
 *   node build-org.mjs reader   -> lib/index.js for the reader's own project
 */
import { build } from 'esbuild';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const org = process.argv[2] ?? '';
const config = resolve(here, `../config/orgs/${org}.json`);
if (!/^[a-z0-9-]+$/.test(org) || org === 'nwsa' || !existsSync(config)) {
  console.error('usage: node build-org.mjs <org>   (an org in config/orgs other than nwsa; the school builds with npm run build)');
  process.exit(2);
}
const features = JSON.parse(readFileSync(config, 'utf8')).features ?? {};
if (features.personnel !== true) {
  console.error(`${org} is not a personnel org; only personnelIndex.ts exists for another org.`);
  process.exit(2);
}
// The standalone reader (features.standalone, docs/fair-copy/reader-standalone.md) deploys its own few
// functions, never an orchestra's: one person's library, and the sign-in guard.
const entry = features.standalone === true ? 'readerIndex.ts' : 'personnelIndex.ts';

await build({
  entryPoints: [resolve(here, `src/${entry}`)],
  bundle: true, platform: 'node', target: 'node22', format: 'esm',
  outfile: resolve(here, 'lib/index.js'),
  external: ['firebase-functions', 'firebase-admin'],
  // Every org built here is a personnel org (checked above); Vite defines these for the site.
  // __ORG_CONFIG__: the Schedule tab imports the app's own change receipt
  // (changePlan.ts), whose module graph reads the org config at load.
  // The two SHEETS_* variables point sheetPush.ts at the emulator proofs' fake
  // Google; a deployed bundle has them as undefined, so the environment cannot.
  define: {
    __ORG_PERSONNEL__: 'true', __ORG_CONFIG__: readFileSync(config, 'utf8'),
    'process.env.SHEETS_API_BASE': 'undefined', 'process.env.SHEETS_TEST_TOKEN': 'undefined',
  },
  plugins: [{
    name: 'org-config',
    setup(b) {
      b.onResolve({ filter: /config\/orgs\/nwsa\.json$/ }, () => ({ path: config }));
    },
  }],
});
const out = readFileSync(resolve(here, 'lib/index.js'), 'utf8');
if (/"orgId":\s*"nwsa"|nwsa-music-hub/.test(out)) { console.error('✗ the school\'s config is still in the bundle'); process.exit(1); }
if (/SHEETS_API_BASE|SHEETS_TEST_TOKEN/.test(out)) { console.error('✗ the bundle still reads the sheet proofs\' test settings'); process.exit(1); }
// The reader's bundle exports its three functions and nothing else: no orchestra function rides along.
if (entry === 'readerIndex.ts' && (out.match(/\bexport\s*\{([^}]*)\}/)?.[1] ?? '').split(',').map(x => x.trim()).filter(Boolean).sort().join(' ') !== 'memberLibrary readerBeforeCreate readerBeforeSignIn') { console.error('✗ the reader\'s bundle exports something other than its three functions'); process.exit(1); }
console.log(`built lib/index.js for ${org} (entry ${entry}, config/orgs/${org}.json)`);
