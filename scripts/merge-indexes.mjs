#!/usr/bin/env node
// Fold a project's LIVE Firestore indexes into the indexes file we deploy, so
// a deploy only ever ADDS what the file names and never removes what is there.
//
// Why: `firebase deploy --only firestore:indexes` treats the file as the whole
// truth. Anything in the project that the file lacks (an index or exemption
// made in the console) is offered for deletion, and unattended that is an
// error without --force, and a deletion with it. Neither is wanted.
//
//   firebase firestore:indexes --project P > live.txt
//   node scripts/merge-indexes.mjs live.txt firestore.aiso.indexes.json
//
// The second file is rewritten IN THE CI WORKSPACE only; never commit the result.
// `--selfcheck` runs the merge on made-up data.
import { readFileSync, writeFileSync } from 'node:fs';

const fieldKey = (f) => `${f.collectionGroup}\n${f.fieldPath}`;
const indexKey = (i) => JSON.stringify([i.collectionGroup, i.queryScope, i.fields]);

/** Everything live, plus ours; where both name the same thing, ours stands. */
export function merge(live, ours) {
  const pick = (a = [], b = [], key) => [...a.filter((x) => !b.some((y) => key(y) === key(x))), ...b];
  return {
    indexes: pick(live.indexes, ours.indexes, indexKey),
    fieldOverrides: pick(live.fieldOverrides, ours.fieldOverrides, fieldKey),
  };
}

/** The CLI prints the JSON among other lines: take the outermost braces. */
export const parseLive = (text) => JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));

if (process.argv[2] === '--selfcheck') {
  const live = parseLive('i  note\n' + JSON.stringify({
    indexes: [{ collectionGroup: 'a', queryScope: 'COLLECTION', fields: [{ fieldPath: 'x', order: 'ASCENDING' }] }],
    fieldOverrides: [{ collectionGroup: 'mail', fieldPath: 'ttl', ttl: true, indexes: [] }, { collectionGroup: 'pages', fieldPath: 'strokes', indexes: [{ order: 'ASCENDING', queryScope: 'COLLECTION' }] }],
  }) + '\n');
  const out = merge(live, { indexes: [], fieldOverrides: [{ collectionGroup: 'pages', fieldPath: 'strokes', indexes: [] }] });
  const ok = out.indexes.length === 1 && out.fieldOverrides.length === 2
    && out.fieldOverrides.some((f) => f.collectionGroup === 'mail' && f.ttl === true)
    && out.fieldOverrides.find((f) => f.collectionGroup === 'pages').indexes.length === 0;
  console.log(ok ? 'merge-indexes self-check OK' : 'merge-indexes self-check FAILED');
  process.exit(ok ? 0 : 1);
} else {
  const [liveFile, oursFile] = process.argv.slice(2);
  if (!liveFile || !oursFile) { console.error('usage: merge-indexes.mjs <live.txt> <indexes.json>'); process.exit(2); }
  const out = merge(parseLive(readFileSync(liveFile, 'utf8')), JSON.parse(readFileSync(oursFile, 'utf8')));
  writeFileSync(oursFile, JSON.stringify(out, null, 2) + '\n');
  console.log(`${out.indexes.length} indexes and ${out.fieldOverrides.length} field overrides to deploy:`);
  console.log(JSON.stringify(out, null, 2));
}
