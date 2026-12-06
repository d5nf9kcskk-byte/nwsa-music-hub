#!/usr/bin/env node
/**
 * member-parts.mjs — read back, or take down, the members-only parts that
 * scripts/ingest-bottega-set.mjs put on a repertoire card.
 *
 *   node scripts/member-parts.mjs check "<set folder>"
 *   node scripts/member-parts.mjs clear "<posted set folder>" [--change <field> <from> <to>]... [--dry-run]
 *   node scripts/member-parts.mjs --selfcheck
 *
 * Each folder holds a Bottega manifest.json (or has one in final/), the input
 * the ingest reads.
 *
 * check, read-only: the card's memberParts, partsLicence and partsProof are
 *   exactly what the ingest writes for this manifest, and
 *   members/parts/<pieceId>/ holds exactly its files, each one's bytes equal
 *   to the file on disk (Storage's md5Hash against the local file's md5),
 *   with its sha256 metadata and no download token (a tokenized URL is public).
 *
 * clear: the ingest refuses a card that already has parts and has no replace
 *   mode, because replacing parts players hold is Grant's call. This is the
 *   step his word sends, run through Bottega's one-key wrapper. It refuses,
 *   writing nothing, unless the card's memberParts are exactly the posted
 *   manifest's (or already gone: a re-run), nothing else sits under the
 *   prefix, and each --change field still reads <from> (or already <to>).
 *   Then ONE card write, preconditioned on the card being unchanged since the
 *   read: memberParts, partsLicence and partsProof deleted, the changes made.
 *   Then each object deleted, generation-matched. Then the read-back: those
 *   fields gone, the changes in, every other field intact, the prefix empty.
 *   The bucket keeps a deleted object 7 days (soft delete), so it can be
 *   restored that long.
 *
 * Over REST: FIREBASE_SERVICE_ACCOUNT_JSON (aisymphony-hub only) if set, else
 * `gcloud auth print-access-token` under gcloud config `aiso`, so a check or a
 * dry run needs no key. A real clear REQUIRES the key, so only Grant's
 * one-key command writes. Never touches Newzik.
 */
import { createHash } from 'node:crypto';
import { readFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, basename } from 'node:path';
import { pathToFileURL } from 'node:url';
import { PROJECTS, plan, refusals } from './ingest-bottega-set.mjs';
import { plain } from './newzik-sync.mjs';

const OWNED = ['memberParts', 'partsLicence', 'partsProof'];
const STAMP = ['updatedAt', 'updatedBy'];
const entry = p => [p?.label, p?.role, p?.path, p?.sha256].join('|');
const sameParts = (a, b) => JSON.stringify((a ?? []).map(entry)) === JSON.stringify((b ?? []).map(entry));

/** What a clear would do, and every reason it may not. `card` is the doc's data, or null. */
export function clearPlan({ m, card, objects, changes = [] }) {
  const want = plan(m).fields.memberParts;
  const paths = new Set(want.map(p => p.path));
  const refused = [];
  if (!card) refused.push(`repertoire/${m.pieceId} does not exist`);
  const posted = card?.memberParts?.length ? card.memberParts : null;
  if (posted && !sameParts(posted, want)) {
    refused.push(`repertoire/${m.pieceId} holds ${posted.length} part(s) that are not this manifest's ${want.length}: not the posted set, so not cleared`);
  }
  const sets = {};
  for (const { field, from, to } of changes) {
    if (!/^[A-Za-z][A-Za-z0-9]*$/.test(field) || [...OWNED, ...STAMP].includes(field)) refused.push(`--change ${field}: not a field this may change`);
    else if (card?.[field] === to) continue;
    else if (card?.[field] === from) sets[field] = to;
    else refused.push(`${field} reads ${JSON.stringify(card?.[field])}, not ${JSON.stringify(from)}: changed since it was checked`);
  }
  for (const o of objects) if (!paths.has(o.name)) refused.push(`Storage holds ${o.name}, which is not in this manifest`);
  return { refused, drop: OWNED.filter(f => card && f in card), sets, deletes: objects };
}

/** [ok, text] rows: do the card and Storage hold exactly this set? `md5` maps path → base64 md5 of the file on disk. */
export function checkSet({ m, card, objects, md5 }) {
  const { fields } = plan(m);
  const rows = [];
  const have = card?.memberParts ?? [];
  const same = sameParts(have, fields.memberParts);
  rows.push([!!card, `repertoire/${m.pieceId} exists`]);
  rows.push([same, `memberParts: ${have.length} on the card, ${fields.memberParts.length} in the manifest, ${same ? 'the same entries in order' : 'NOT the same'}`]);
  rows.push([card?.partsLicence?.status === fields.partsLicence.status && card?.partsLicence?.credit === fields.partsLicence.credit,
    `partsLicence ${JSON.stringify(card?.partsLicence ?? null)}`]);
  rows.push([card?.partsProof === fields.partsProof, `partsProof ${JSON.stringify(card?.partsProof ?? null)}`]);
  const byName = new Map(objects.map(o => [o.name, o]));
  for (const p of fields.memberParts) {
    const o = byName.get(p.path);
    const why = !o ? 'MISSING from Storage'
      : o.metadata?.firebaseStorageDownloadTokens ? 'HAS A DOWNLOAD TOKEN: anyone with its URL can read it'
      : o.md5Hash !== md5[p.path] ? 'bytes DIFFER from the file on disk'
      : !o.metadata?.sha256 ? 'bytes equal the file on disk, but its sha256 metadata is MISSING (edited after upload)'
      : o.metadata.sha256 !== p.sha256 ? 'sha256 metadata DIFFERS from the manifest'
      : null;
    rows.push([!why, `${p.path.split('/').pop()}: ${why ?? 'bytes equal the file on disk'}`]);
  }
  const paths = new Set(fields.memberParts.map(p => p.path));
  for (const o of objects) if (!paths.has(o.name)) rows.push([false, `${o.name}: in Storage, not in the manifest`]);
  return rows;
}

function fail(msg) {
  console.error(`✗ ${msg}`);
  process.exit(1);
}

function readSet(dir0) {
  const dir = existsSync(join(dir0, 'manifest.json')) ? dir0 : join(dir0, 'final');
  try { return { dir, m: JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8')) }; }
  catch (e) { fail(`no readable manifest.json in ${dir0} (${e.message})`); }
}

async function hub(project, write) {
  let token;
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (raw) {
    let sa;
    try { sa = JSON.parse(raw); } catch { fail('FIREBASE_SERVICE_ACCOUNT_JSON is not valid JSON. Nothing was read or written.'); }
    if (sa.project_id !== project) fail(`The credential is for "${sa.project_id}"; only ${project} is accepted. Nothing was read or written.`);
    const { cert } = await import('firebase-admin/app');
    token = (await cert(sa).getAccessToken()).access_token;
  } else if (write) {
    fail('A real clear needs the temporary key in FIREBASE_SERVICE_ACCOUNT_JSON (Bottega\'s one-key command sets it). Nothing was read or written.');
  } else {
    try {
      token = execFileSync('gcloud', ['auth', 'print-access-token'], { env: { ...process.env, CLOUDSDK_ACTIVE_CONFIG_NAME: 'aiso' } }).toString().trim();
    } catch { fail('gcloud gave no token (config aiso). Run: gcloud auth login. Nothing was read.'); }
  }
  const H = { Authorization: `Bearer ${token}` };
  const bucket = `${project}.firebasestorage.app`;
  const FS = `https://firestore.googleapis.com/v1/projects/${project}/databases/(default)/documents/repertoire`;
  const GCS = `https://storage.googleapis.com/storage/v1/b/${bucket}/o`;
  const go = async (what, url, init = {}, okStatus = []) => {
    const r = await fetch(url, { ...init, headers: { ...H, ...init.headers } });
    if (!r.ok && !okStatus.includes(r.status)) fail(`${what} → ${r.status} ${(await r.text()).slice(0, 300)}`);
    return r;
  };
  return {
    bucket,
    card: async id => {
      const r = await go(`read repertoire/${id}`, `${FS}/${id}`, {}, [404]);
      if (r.status === 404) return null;
      const d = await r.json();
      return { data: plain({ mapValue: { fields: d.fields ?? {} } }), updateTime: d.updateTime };
    },
    // ponytail: one page (up to 1000 objects); a set is tens.
    objects: async prefix => (await (await go(`list ${prefix}`, `${GCS}?${new URLSearchParams({ prefix })}`)).json()).items ?? [],
    patch: async (id, updateTime, sets, drop) => {
      const q = new URLSearchParams();
      for (const f of [...Object.keys(sets), ...drop, ...STAMP]) q.append('updateMask.fieldPaths', f);
      q.append('currentDocument.updateTime', updateTime);
      // A masked field absent from `fields` is deleted: that is how drop works.
      const fields = { updatedAt: { integerValue: String(Date.now()) }, updatedBy: { stringValue: 'Bottega clear' } };
      for (const [k, v] of Object.entries(sets)) fields[k] = { stringValue: v };
      await go(`write repertoire/${id} (refused if the card changed since it was read)`, `${FS}/${id}?${q}`,
        { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ fields }) });
    },
    remove: o => go(`delete ${o.name}`, `${GCS}/${encodeURIComponent(o.name)}?ifGenerationMatch=${o.generation}`, { method: 'DELETE' }),
  };
}

async function clear(argv) {
  const dry = argv.includes('--dry-run');
  const changes = [], rest = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--change') {
      if (argv[i + 3] === undefined) fail('--change takes three values: <field> <from> <to>');
      changes.push({ field: argv[i + 1], from: argv[i + 2], to: argv[i + 3] });
      i += 3;
    } else if (argv[i] !== '--dry-run') rest.push(argv[i]);
  }
  if (rest.length !== 1) fail('usage: member-parts.mjs clear "<posted set folder>" [--change <field> <from> <to>]... [--dry-run]');
  const { dir, m } = readSet(rest[0]);
  const project = PROJECTS[m.tenant] ?? fail(`tenant "${m.tenant}" has no Hub project`);
  const api = await hub(project, !dry);
  const prefix = `members/parts/${m.pieceId}/`;
  const got = await api.card(m.pieceId);
  const before = got?.data ?? null;
  const objects = await api.objects(prefix);
  const p = clearPlan({ m, card: before, objects, changes });
  console.log(`CLEAR repertoire/${m.pieceId} on ${project} (card last written ${got?.updateTime ?? 'never'})`);
  console.log(`  posted set: ${join(dir, 'manifest.json')}`);
  if (p.refused.length) fail(`REFUSED, nothing written:\n  - ${p.refused.join('\n  - ')}`);

  const n = before.memberParts?.length ?? 0;
  console.log(n ? `  memberParts: ${n} part(s), exactly the posted set's → DELETE` : '  memberParts: none on the card (already cleared)');
  for (const f of p.drop.filter(f => f !== 'memberParts')) console.log(`  ${f}: ${JSON.stringify(before[f])} → DELETE`);
  for (const c of changes) console.log(c.field in p.sets ? `  ${c.field}: ${JSON.stringify(c.from)} → ${JSON.stringify(c.to)}` : `  ${c.field}: already ${JSON.stringify(c.to)}`);
  console.log(`  gs://${api.bucket}/${prefix}: ${objects.length} object(s) → DELETE${objects.length ? '' : ' (none left)'}`);
  for (const o of objects) console.log(`    ${o.name.slice(prefix.length)}`);
  if (dry) { console.log('  DRY RUN: nothing written.'); return; }

  if (p.drop.length || Object.keys(p.sets).length) await api.patch(m.pieceId, got.updateTime, p.sets, p.drop);
  for (const o of objects) await api.remove(o);

  const after = (await api.card(m.pieceId))?.data ?? {};
  const left = await api.objects(prefix);
  const wrong = [
    ...OWNED.filter(f => f in after).map(f => `${f} is still on the card`),
    ...Object.entries(p.sets).filter(([f, v]) => after[f] !== v).map(([f]) => `${f} did not change`),
    ...Object.keys(before).filter(k => ![...OWNED, ...STAMP].includes(k) && !(k in p.sets)
      && JSON.stringify(before[k]) !== JSON.stringify(after[k])).map(k => `${k} changed, and was not asked to`),
    ...left.map(o => `${o.name} is still in Storage`),
  ];
  if (wrong.length) fail(`READ-BACK FAILED:\n  - ${wrong.join('\n  - ')}`);
  console.log(`  READ BACK repertoire/${m.pieceId}:`);
  for (const f of p.drop) console.log(`    ${f}: gone`);
  for (const f of Object.keys(p.sets)) console.log(`    ${f}: ${JSON.stringify(before[f])} → ${JSON.stringify(after[f])}`);
  console.log(`    every other field intact; gs://${api.bucket}/${prefix} is empty (${objects.length} deleted)`);
}

async function check(argv) {
  if (argv.length !== 1) fail('usage: member-parts.mjs check "<set folder>"');
  const { dir, m } = readSet(argv[0]);
  const hashes = {}, md5 = {};
  for (const f of m.files ?? []) {
    const path = join(dir, basename(String(f.file)));
    if (!existsSync(path)) continue;
    const bytes = readFileSync(path);
    hashes[f.file] = createHash('sha256').update(bytes).digest('hex');
    md5[`members/parts/${m.pieceId}/${f.file}`] = createHash('md5').update(bytes).digest('base64');
  }
  const offline = refusals({ manifest: m, hashes, card: undefined, licensed: true });
  if (offline.length) fail(`the folder is not the set its manifest describes:\n  - ${offline.join('\n  - ')}`);
  const api = await hub(PROJECTS[m.tenant], false);
  const card = (await api.card(m.pieceId))?.data ?? null;
  const rows = checkSet({ m, card, objects: await api.objects(`members/parts/${m.pieceId}/`), md5 });
  console.log(`CHECK repertoire/${m.pieceId} and gs://${api.bucket}/members/parts/${m.pieceId}/ against ${join(dir, 'manifest.json')}`);
  for (const [ok, text] of rows) console.log(`  ${ok ? '✓' : '✗'} ${text}`);
  const bad = rows.filter(([ok]) => !ok).length;
  if (bad) fail(`${bad} check(s) failed`);
  console.log(`  CONFIRMED: the card and Storage hold exactly this set (${m.files.length} file(s)).`);
}

function selfcheck() {
  const assert = (c, msg) => { if (!c) { console.error(`✗ ${msg}`); process.exit(1); } };
  const m = {
    schema: 1, tenant: 'aiso', pieceId: 'ny27-x', composer: 'C', title: 'T',
    licence: { status: 'purchased', credit: 'arr. Y' }, proof: 'waived-by-grant',
    files: [{ label: 'Score', role: 'score', file: 'Score.pdf', sha256: 'a'.repeat(64) },
      { label: 'Viola', role: 'part', file: 'Viola.pdf', sha256: 'b'.repeat(64) }],
  };
  const { fields } = plan(m);
  const posted = { title: 'T', arranger: 'Old', ...fields };
  const objs = fields.memberParts.map((p, i) => ({ name: p.path, generation: String(i + 1), md5Hash: `md5-${i}`, metadata: { sha256: p.sha256 } }));
  const stranger = { name: 'members/parts/ny27-x/Other.pdf', generation: '9' };
  const arr = [{ field: 'arranger', from: 'Old', to: 'New' }];

  // clear: the posted set comes off, its objects with it, the change made.
  let p = clearPlan({ m, card: posted, objects: objs, changes: arr });
  assert(!p.refused.length, `the posted set clears: ${p.refused}`);
  assert(JSON.stringify(p.drop) === JSON.stringify(OWNED), 'drops the three fields the ingest owns');
  assert(p.sets.arranger === 'New' && p.deletes.length === 2, 'change and both deletes planned');
  // A re-run after a partial one: card cleared, one object left, change made.
  p = clearPlan({ m, card: { title: 'T', arranger: 'New' }, objects: objs.slice(1), changes: arr });
  assert(!p.refused.length && !p.drop.length && !Object.keys(p.sets).length && p.deletes.length === 1, 'a re-run only finishes the deletes');
  // Refusals: another set, one changed sha, a stranger in Storage, a field edited since, an owned field, no card.
  assert(clearPlan({ m, card: { ...posted, memberParts: fields.memberParts.slice(1) }, objects: objs }).refused.length === 1, 'another set refuses');
  assert(clearPlan({ m, card: { ...posted, memberParts: [{ ...fields.memberParts[0], sha256: 'c'.repeat(64) }, fields.memberParts[1]] }, objects: objs }).refused.length === 1, 'one changed sha refuses');
  assert(clearPlan({ m, card: posted, objects: [...objs, stranger] }).refused.some(r => r.includes('Other.pdf')), 'a stranger object refuses');
  assert(clearPlan({ m, card: { ...posted, arranger: 'Edited' }, objects: objs, changes: arr }).refused.some(r => r.includes('changed since')), 'an edited field refuses');
  assert(clearPlan({ m, card: posted, objects: objs, changes: [{ field: 'memberParts', from: '', to: '' }] }).refused.length === 1, 'an owned field refuses');
  assert(clearPlan({ m, card: null, objects: [] }).refused.some(r => r.includes('does not exist')), 'no card refuses');

  // check: the posted set passes; changed bytes, a missing or extra object, another proof each fail.
  const md5 = Object.fromEntries(objs.map(o => [o.name, o.md5Hash]));
  const bad = rows => rows.filter(([ok]) => !ok).length;
  assert(bad(checkSet({ m, card: posted, objects: objs, md5 })) === 0, 'the posted set checks clean');
  assert(bad(checkSet({ m, card: posted, objects: objs, md5: { ...md5, [objs[1].name]: 'other' } })) === 1, 'changed bytes fail');
  assert(bad(checkSet({ m, card: posted, objects: objs.slice(1), md5 })) === 1, 'a missing object fails');
  assert(bad(checkSet({ m, card: posted, objects: [...objs, stranger], md5 })) === 1, 'an extra object fails');
  assert(bad(checkSet({ m, card: { ...posted, partsProof: 'unrecorded' }, objects: objs, md5 })) === 1, 'another proof fails');
  assert(bad(checkSet({ m, card: posted, objects: [objs[0], { ...objs[1], metadata: { ...objs[1].metadata, firebaseStorageDownloadTokens: 't' } }], md5 })) === 1, 'a download token fails');
  assert(bad(checkSet({ m, card: { title: 'T' }, objects: [], md5 })) > 0, 'a cleared card fails');
  console.log('member-parts self-check OK');
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [cmd, ...args] = process.argv.slice(2);
  if (cmd === '--selfcheck') selfcheck();
  else if (cmd === 'check') await check(args);
  else if (cmd === 'clear') await clear(args);
  else fail('usage: member-parts.mjs check "<set folder>" | clear "<posted set folder>" [--change <field> <from> <to>]... [--dry-run] | --selfcheck');
}
