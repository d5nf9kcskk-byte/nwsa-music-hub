#!/usr/bin/env node
/**
 * member-parts.mjs — read back, take down, or mark tacet the members-only
 * parts on a repertoire card (scripts/ingest-bottega-set.mjs puts them up).
 *
 *   node scripts/member-parts.mjs check "<set folder>"
 *   node scripts/member-parts.mjs clear "<posted set folder>" [--change <field> <from> <to>]... [--dry-run]
 *   node scripts/member-parts.mjs change <pieceId> --change <field> <from> <to>... [--dry-run]
 *   node scripts/member-parts.mjs tacet <pieceId> [--dry-run]
 *   node scripts/member-parts.mjs --selfcheck
 *
 * A set folder holds a Bottega manifest.json (or has one in final/), the
 * input the ingest reads. change and tacet are AISO's (its only Hub project).
 *
 * check, read-only: the card's memberParts, partsLicence and partsProof are
 *   exactly what the ingest writes for this manifest, and
 *   members/parts/<pieceId>/ holds exactly its files, each one's bytes equal
 *   to the file on disk (Storage's md5Hash against the local file's md5),
 *   with its sha256 metadata and no download token (a tokenized URL is public).
 *   A part over the 9 MB a player can be sent fails the check, as it fails the ingest.
 *
 * clear: the ingest refuses a card that already has parts and has no replace
 *   mode, because replacing parts players hold is Grant's call. This is the
 *   step his word sends, run through Bottega's one-key wrapper. It refuses,
 *   writing nothing, unless the card's memberParts are exactly the posted
 *   manifest's (or already gone: a re-run) and nothing else sits under the
 *   prefix. memberParts, partsLicence and partsProof are deleted, then each
 *   object (generation-matched). What each part was and when it last changed stays on
 *   the card as `partsWere` (#part-dates), so the ingest that follows keeps the date of
 *   every part whose bytes are the same. The bucket keeps a deleted object 7 days
 *   (soft delete), so it can be restored that long.
 *
 * change: text fields only, no parts touched. An absent field reads as "", and
 *   a change to "" deletes the field.
 * tacet: `tacet: true`, a placeholder the orchestra does not play (Grant,
 *   2026-12-06; src/director/types.ts says what the app does with it).
 *   Refused while the card carries posted parts.
 *
 * Every --change applies only while its field still reads <from> (already
 * <to> is done, not refused). Every write is ONE card write, preconditioned on
 * the card being unchanged since the read, then a read-back: the changes in,
 * deleted fields gone, every other field intact, Storage as planned.
 *
 * Over REST: FIREBASE_SERVICE_ACCOUNT_JSON (aisymphony-hub only) if set, else
 * `gcloud auth print-access-token` under gcloud config `aiso`, so a check or a
 * dry run needs no key. A real write REQUIRES the key, so only Grant's
 * one-key command writes. Never touches Newzik.
 */
import { createHash } from 'node:crypto';
import { readFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, basename } from 'node:path';
import { pathToFileURL } from 'node:url';
import { PROJECTS, pieceIdProblem, plan, refusals } from './ingest-bottega-set.mjs';
import { plain } from './newzik-sync.mjs';

const OWNED = ['memberParts', 'partsLicence', 'partsProof'];
const STAMP = ['updatedAt', 'updatedBy'];
// Not the name: a part may be renamed in the Hub (#part-rename), and it is the same part by its path and bytes.
const entry = p => [p?.role, p?.path, p?.sha256].join('|');
/** Parts whose name in the Hub is not the manifest's, once both are the same set: [{ path, was: the manifest's, label: the Hub's }]. */
const renamed = (have, want) => have.flatMap((p, i) => (p.label === want[i].label ? [] : [{ path: p.path, was: want[i].label, label: p.label }]));
const sameParts = (a, b) => JSON.stringify((a ?? []).map(entry)) === JSON.stringify((b ?? []).map(entry));
const show = v => (v === undefined ? '(absent)' : JSON.stringify(v));
// Firestore REST returns a map's keys in no fixed order (seen 2026-12-06): compare with keys sorted.
export const canon = v => JSON.stringify(v, (_, x) => (x && typeof x === 'object' && !Array.isArray(x)
  ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) : x));

/** Field changes, each from its expected old value. An absent field reads as "";
 *  a change to "" deletes the field. `tacet` is boolean: use tacetPlan. */
export function changePlan(card, changes) {
  const refused = [], sets = {}, drop = [];
  for (const { field, from, to } of changes) {
    const now = card?.[field] ?? '';
    if (!/^[A-Za-z][A-Za-z0-9]*$/.test(field) || [...OWNED, ...STAMP, 'tacet', 'partsWere'].includes(field)) refused.push(`--change ${field}: not a field this may change`);
    else if (now === to) continue;
    else if (now !== from) refused.push(`${field} reads ${JSON.stringify(card?.[field])}, not ${JSON.stringify(from)}: changed since it was checked`);
    else if (to === '') drop.push(field);
    else sets[field] = to;
  }
  return { refused, sets, drop };
}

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
  const c = changePlan(card, changes);
  refused.push(...c.refused);
  // While the posted set is on the card, Storage must hold nothing else. Once it is
  // off, anything else under the prefix is the next set going up: left alone.
  if (posted) for (const o of objects) if (!paths.has(o.name)) refused.push(`Storage holds ${o.name}, which is not in this manifest`);
  // JSON text: `patch` writes text, and nothing but the ingest reads it. A renamed part's name goes too, so the next ingest keeps it.
  const names = new Map(posted && !refused.length ? renamed(posted, want).map(r => [r.path, r]) : []);
  const were = posted ? { partsWere: JSON.stringify(posted.map(({ path, sha256, changedAt }) => ({ sha256, changedAt, ...names.get(path) }))) } : {};
  return { refused, drop: [...OWNED.filter(f => card && f in card), ...c.drop], sets: { ...c.sets, ...were }, deletes: objects.filter(o => paths.has(o.name)) };
}

/** Mark a card a tacet placeholder. A card players hold parts for is not one. */
export function tacetPlan(card) {
  const refused = [];
  if (!card) refused.push('the card does not exist');
  else if (card.memberParts?.length) refused.push(`it carries ${card.memberParts.length} posted part(s); a piece players have parts for is not tacet`);
  return { refused, drop: [], sets: card?.tacet === true ? {} : { tacet: true }, deletes: [] };
}

/** [ok, text] rows: do the card and Storage hold exactly this set? `md5` maps path → base64 md5 of the file on disk. */
export function checkSet({ m, card, objects, md5 }) {
  const { fields } = plan(m);
  const rows = [];
  const have = card?.memberParts ?? [];
  const same = sameParts(have, fields.memberParts);
  rows.push([!!card, `repertoire/${m.pieceId} exists`]);
  rows.push([same, `memberParts: ${have.length} on the card, ${fields.memberParts.length} in the manifest, ${same ? 'the same entries in order' : 'NOT the same'}${same ? renamed(have, fields.memberParts).map(r => `; "${r.was}" is renamed "${r.label}" in the Hub`).join('') : ''}`]);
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
    fail('A real write needs the temporary key in FIREBASE_SERVICE_ACCOUNT_JSON (Bottega\'s one-key command sets it). Nothing was read or written.');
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
      const r = await go(`read repertoire/${id}`, `${FS}/${encodeURIComponent(id)}`, {}, [404]);
      if (r.status === 404) return null;
      const d = await r.json();
      return { data: plain({ mapValue: { fields: d.fields ?? {} } }), updateTime: d.updateTime };
    },
    // ponytail: one page (up to 1000 objects); a set is tens.
    objects: async prefix => (await (await go(`list ${prefix}`, `${GCS}?${new URLSearchParams({ prefix })}`)).json()).items ?? [],
    patch: async (id, updateTime, sets, drop, by) => {
      const q = new URLSearchParams();
      for (const f of [...Object.keys(sets), ...drop, ...STAMP]) q.append('updateMask.fieldPaths', f);
      q.append('currentDocument.updateTime', updateTime);
      // A masked field absent from `fields` is deleted: that is how drop works.
      const fields = { updatedAt: { integerValue: String(Date.now()) }, updatedBy: { stringValue: by } };
      for (const [k, v] of Object.entries(sets)) fields[k] = typeof v === 'boolean' ? { booleanValue: v } : { stringValue: v };
      await go(`write repertoire/${id} (refused if the card changed since it was read)`, `${FS}/${encodeURIComponent(id)}?${q}`,
        { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ fields }) });
    },
    remove: o => go(`delete ${o.name}`, `${GCS}/${encodeURIComponent(o.name)}?ifGenerationMatch=${o.generation}`, { method: 'DELETE' }),
  };
}

/** Print the plan; unless dry, make it (one card write, then the deletes) and read it back. */
async function apply(api, pieceId, got, p, { dry, by, prefix = '', asked = [] }) {
  if (p.refused.length) fail(`REFUSED, nothing written:\n  - ${p.refused.join('\n  - ')}`);
  const before = got.data;
  for (const f of p.drop) console.log(f === 'memberParts' ? `  memberParts: ${before.memberParts.length} part(s), exactly the posted set's → DELETE` : `  ${f}: ${JSON.stringify(before[f])} → DELETE`);
  if (prefix && !before.memberParts?.length) console.log('  memberParts: none on the card (already cleared)');
  for (const f of new Set([...asked, ...Object.keys(p.sets)].filter(f => !p.drop.includes(f)))) {
    console.log(f in p.sets ? `  ${f}: ${show(before[f])} → ${show(p.sets[f])}` : `  ${f}: already ${show(before[f])}`);
  }
  if (prefix) {
    console.log(`  gs://${api.bucket}/${prefix}: ${p.deletes.length} object(s) → DELETE${p.deletes.length ? '' : ' (none left)'}`);
    for (const o of p.deletes) console.log(`    ${o.name.slice(prefix.length)}`);
  }
  if (dry) { console.log('  DRY RUN: nothing written.'); return; }

  if (p.drop.length || Object.keys(p.sets).length) await api.patch(pieceId, got.updateTime, p.sets, p.drop, by);
  for (const o of p.deletes) await api.remove(o);

  const after = (await api.card(pieceId))?.data ?? {};
  const left = prefix ? await api.objects(prefix) : [];
  const wrong = [
    ...p.drop.filter(f => f in after).map(f => `${f} is still on the card`),
    ...Object.entries(p.sets).filter(([f, v]) => after[f] !== v).map(([f]) => `${f} did not change`),
    ...Object.keys(before).filter(k => !STAMP.includes(k) && !p.drop.includes(k) && !(k in p.sets)
      && canon(before[k]) !== canon(after[k])).map(k => `${k} changed, and was not asked to`),
    ...left.map(o => `${o.name} is still in Storage`),
  ];
  if (wrong.length) fail(`READ-BACK FAILED:\n  - ${wrong.join('\n  - ')}`);
  console.log(`  READ BACK repertoire/${pieceId}:`);
  for (const f of p.drop) console.log(`    ${f}: gone`);
  for (const f of Object.keys(p.sets)) console.log(`    ${f}: ${show(before[f])} → ${show(after[f])}`);
  console.log(`    every other field intact${prefix ? `; gs://${api.bucket}/${prefix} is empty (${p.deletes.length} deleted)` : ''}`);
}

function parse(argv) {
  const changes = [], rest = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--change') {
      if (argv[i + 3] === undefined) fail('--change takes three values: <field> <from> <to>');
      changes.push({ field: argv[i + 1], from: argv[i + 2], to: argv[i + 3] });
      i += 3;
    } else if (argv[i] !== '--dry-run') rest.push(argv[i]);
  }
  return { dry: argv.includes('--dry-run'), changes, rest };
}

async function clear(argv) {
  const { dry, changes, rest } = parse(argv);
  if (rest.length !== 1) fail('usage: member-parts.mjs clear "<posted set folder>" [--change <field> <from> <to>]... [--dry-run]');
  const { dir, m } = readSet(rest[0]);
  const project = PROJECTS[m.tenant] ?? fail(`tenant "${m.tenant}" has no Hub project`);
  const api = await hub(project, !dry);
  const prefix = `members/parts/${m.pieceId}/`;
  const got = await api.card(m.pieceId);
  console.log(`CLEAR repertoire/${m.pieceId} on ${project} (card last written ${got?.updateTime ?? 'never'})`);
  console.log(`  posted set: ${join(dir, 'manifest.json')}`);
  const p = clearPlan({ m, card: got?.data ?? null, objects: await api.objects(prefix), changes });
  await apply(api, m.pieceId, got, p, { dry, by: 'Bottega clear', prefix, asked: changes.map(c => c.field) });
}

/** change and tacet: one card, no parts touched. */
async function onCard(kind, argv) {
  const { dry, changes, rest } = parse(argv);
  if (rest.length !== 1 || pieceIdProblem(rest[0]) || (kind === 'change') !== (changes.length > 0)) {
    fail('usage: member-parts.mjs change <pieceId> --change <field> <from> <to>... [--dry-run] | tacet <pieceId> [--dry-run]');
  }
  const [pieceId] = rest;
  const api = await hub(PROJECTS.aiso, !dry);
  const got = await api.card(pieceId);
  console.log(`${kind.toUpperCase()} repertoire/${pieceId} on ${PROJECTS.aiso} (card last written ${got?.updateTime ?? 'never'})`);
  const card = got?.data ?? null;
  const p = kind === 'tacet' ? tacetPlan(card)
    : { ...changePlan(card, changes), deletes: [] };
  if (!card && kind === 'change') p.refused.unshift('the card does not exist');
  await apply(api, pieceId, got, p, { dry, by: `Bottega ${kind}`, asked: kind === 'tacet' ? ['tacet'] : changes.map(c => c.field) });
}

async function check(argv) {
  if (argv.length !== 1) fail('usage: member-parts.mjs check "<set folder>"');
  const { dir, m } = readSet(argv[0]);
  const hashes = {}, md5 = {}, sizes = {};
  for (const f of m.files ?? []) {
    const path = join(dir, basename(String(f.file)));
    if (!existsSync(path)) continue;
    const bytes = readFileSync(path);
    hashes[f.file] = createHash('sha256').update(bytes).digest('hex');
    sizes[f.file] = bytes.length;
    md5[`members/parts/${m.pieceId}/${f.file}`] = createHash('md5').update(bytes).digest('base64');
  }
  const offline = refusals({ manifest: m, hashes, sizes, card: undefined, licensed: true });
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
  const dated = clearPlan({ m, card: { ...posted, memberParts: [{ ...fields.memberParts[0], changedAt: 5 }, fields.memberParts[1]] }, objects: objs });
  assert(!dated.refused.length && dated.sets.partsWere === JSON.stringify([{ sha256: 'a'.repeat(64), changedAt: 5 }, { sha256: 'b'.repeat(64) }]), 'a clear leaves each part\'s sha256 and date for the next ingest (#part-dates)');
  const hub = clearPlan({ m, card: { ...posted, memberParts: [fields.memberParts[0], { ...fields.memberParts[1], label: 'Viola & Viola d\u2019amore' }] }, objects: objs });
  assert(!hub.refused.length && JSON.stringify(JSON.parse(hub.sets.partsWere)[1]) === JSON.stringify({ sha256: 'b'.repeat(64), path: fields.memberParts[1].path, was: 'Viola', label: 'Viola & Viola d\u2019amore' }) && !('label' in JSON.parse(hub.sets.partsWere)[0]), 'a part renamed in the Hub is still the posted set, and its name is left for the next ingest (#part-rename)');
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

  // Once the posted set is off the card, the next set's uploads are left alone.
  p = clearPlan({ m, card: { title: 'T' }, objects: [stranger, objs[0]] });
  assert(!p.refused.length && p.deletes.length === 1 && p.deletes[0] === objs[0], 'after the clear, a stranger is the next set: kept');

  // change: text only, from its old value; tacet is not text.
  // An absent field reads as ""; a change to "" deletes the field.
  p = changePlan({ percussion: 'glock' }, [{ field: 'composer', from: '', to: 'Liu' }, { field: 'percussion', from: 'glock', to: '' }]);
  assert(!p.refused.length && p.sets.composer === 'Liu' && JSON.stringify(p.drop) === '["percussion"]', 'absent from, delete to');
  assert(!changePlan({}, [{ field: 'percussion', from: 'glock', to: '' }]).drop.length, 'already deleted is done');
  assert(changePlan({ instrumentation: 'old' }, [{ field: 'instrumentation', from: 'old', to: 'new' }]).sets.instrumentation === 'new', 'a text change plans');
  assert(changePlan({ tacet: false }, [{ field: 'tacet', from: 'false', to: 'true' }]).refused.length === 1, 'tacet is refused as text');
  // tacet: set once, refused on a card with posted parts or no card.
  assert(tacetPlan({ title: 'Choir' }).sets.tacet === true && !tacetPlan({ title: 'Choir' }).refused.length, 'a card with no parts goes tacet');
  assert(!Object.keys(tacetPlan({ title: 'Choir', tacet: true }).sets).length, 'already tacet is nothing to do');
  assert(tacetPlan(posted).refused.length === 1 && tacetPlan(null).refused.length === 1, 'parts on the card, or no card, refuse');

  assert(canon({ a: 1, b: { d: [{ y: 1, x: 2 }], c: 2 } }) === canon({ b: { c: 2, d: [{ x: 2, y: 1 }] }, a: 1 }), 'key order never counts');
  assert(canon([1, 2]) !== canon([2, 1]), 'array order still counts');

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
  else if (cmd === 'change' || cmd === 'tacet') await onCard(cmd, args);
  else fail('usage: member-parts.mjs check "<set folder>" | clear "<posted set folder>" [--change <field> <from> <to>]... [--dry-run] | change <pieceId> --change <field> <from> <to>... [--dry-run] | tacet <pieceId> [--dry-run] | --selfcheck');
}
