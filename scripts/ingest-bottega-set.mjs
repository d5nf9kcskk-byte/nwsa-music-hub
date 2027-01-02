#!/usr/bin/env node
/**
 * ingest-bottega-set.mjs — put one finished Bottega set on its Hub card
 * (Design A, `~/Documents/Hub App/research/bottega.md` §4).
 *
 *   node scripts/ingest-bottega-set.mjs "<piece>/final" --dry-run
 *   FIREBASE_SERVICE_ACCOUNT_JSON="$(cat aisymphony-hub-key.json)" \
 *     node scripts/ingest-bottega-set.mjs "<piece>/final" [--licensed]
 *   node scripts/ingest-bottega-set.mjs --selfcheck
 *
 * Input: a folder holding the set's PDFs and the `manifest.json` Bottega's
 * `Copista/scripts/write-manifest.py` wrote beside them (the piece folder
 * works too). Bottega never writes to the Hub; this script never writes
 * into that folder.
 *
 * Refuses, before anything is read online or written:
 *   - a manifest for a tenant with no Hub project below;
 *   - a pieceId that is not a Firestore document id (a card made with the
 *     Library's Repertoire "Add Piece" has a random one, capitals included: that works);
 *   - a file missing, a name that is not a bare filename, or a sha256 that
 *     differs from the manifest (the set changed after it was described);
 *   - a part over 9 MB: the memberPart function sends a player at most that
 *     (MAX_PART_BYTES), so every player would be refused it. Scan it smaller;
 *   - a label that skips a chair no other part in the set has ("Clarinet 1-3"
 *     with no "Clarinet 2"): the Hub reads 1 and 3, so that player gets nothing;
 *   - a licence that is not public-domain or Grant's own, unless --licensed.
 *     rental and cc-by-nc never upload, --licensed or not.
 * Then, online:
 *   - a service account for any project but the tenant's (hard abort);
 *   - a card that does not exist (the director makes the card; this fills it);
 *   - a card that already has parts (partsLinks or memberParts): replacing
 *     parts players already hold is Grant's call, not a re-run's;
 *   - a part no player on the roster gets (its label names no instrument a
 *     player has, like "Glockenspiel" or "B. Cl."), unless
 *     --unmatched: relabel it in the manifest, or post it anyway and give it
 *     out on Personnel, a concert, Parts. It prints how many players each
 *     part reaches, never who.
 *
 * Writes ONLY the fields it owns, by update() with the read's update time as
 * a precondition, so a director's edit in between fails the write instead of
 * being lost: memberParts, partsLicence, partsProof, updatedAt, updatedBy.
 * Then reads the card back and checks every earlier field survived.
 *
 * Storage: `members/parts/<pieceId>/<file>`, no download token (a tokenized
 * URL is public). Staff read it (storage.aiso.rules); a player gets only their
 * own parts, through the memberPart function (#parts-guard in CLAUDE.md).
 *
 * --dry-run needs no Firebase, no credential and no network: it checks the
 * folder and prints exactly what would be uploaded and written.
 */
import { createHash } from 'node:crypto';
import { readFileSync, existsSync } from 'node:fs';
import { join, basename } from 'node:path';
import { pathToFileURL } from 'node:url';
import { MAX_PART_BYTES } from '../functions/src/memberPart.ts';
import { heavyLine, measurePart } from '../src/director/personnel/partBudget.ts';
import { partChairs, partsForPlayer, playerSeats } from '../src/shared/memberView.ts';
import { partRights } from '../src/shared/partRights.ts';

/** Tenant → its one Hub project. A tenant not listed has no ingest. */
export const PROJECTS = { aiso: 'aisymphony-hub' };
const OK_LICENCE = ['public-domain', 'own'];
const NEVER = ['rental', 'cc-by-nc'];
/** The memberPart function refuses a longer path (functions/src/memberPart.ts). */
const MAX_PATH = 500;

/**
 * Why `id` cannot be a card's id here, or null. Firestore's own rules for a
 * document id (no slash, not "." or "..", not "__name__"), plus the part
 * guard's: a path holding ".." is never served (partAllowed).
 */
export function pieceIdProblem(id) {
  if (typeof id !== 'string' || !id) return 'pieceId is missing';
  if (id.includes('/') || id.includes('..') || id === '.' || /^__.*__$/.test(id)) return `pieceId "${id}" is not a card id the Hub can serve parts for`;
  return null;
}

const mb = n => `${(n / 1024 / 1024).toFixed(1)} MB`;

/**
 * Chairs a part's label skips that no part of the set carries. The Hub reads
 * every number as a chair and never a range (partChairs): "Clarinet 1-3" is 1
 * and 3, right when "Clarinet 2" is its own part (Csárdás), and a second
 * clarinetist with no part when it is not (Auld Lang Syne, 2026-12-31).
 */
export function skippedChairs(files) {
  const split = l => { const n = /\d+/.exec(l); return n ? [l.slice(0, n.index), Number(n[0])] : [l, null]; };
  const parts = files.filter(f => f.role === 'part' && typeof f.label === 'string');
  const has = new Set(parts.flatMap(f => partChairs(f.label)).map(c => split(c).join('|')));
  return parts.flatMap(f => {
    const chairs = partChairs(f.label).map(split);
    if (chairs.length < 2) return [];
    const [name] = chairs[0], nums = chairs.map(c => c[1]), out = [];
    for (let n = Math.min(...nums) + 1; n < Math.max(...nums); n++) if (!has.has(`${name}|${n}`)) out.push({ label: f.label, chair: `${name}${n}` });
    return out;
  });
}

/**
 * Every reason this set may not go on this card; [] means go. `hashes` maps
 * file name → sha256 of the file on disk (absent = missing), `sizes` file
 * name → bytes. `card` is the repertoire doc, null when absent, undefined
 * when not read (dry run).
 */
export function refusals({ manifest: m, hashes, sizes = {}, card, licensed }) {
  const out = [];
  if (m?.schema !== 1) out.push(`manifest schema is ${m?.schema}, this script reads 1`);
  if (!PROJECTS[m?.tenant]) out.push(`tenant "${m?.tenant}" has no Hub project here (known: ${Object.keys(PROJECTS).join(', ')})`);
  const badId = pieceIdProblem(m?.pieceId);
  if (badId) out.push(badId);
  const files = Array.isArray(m?.files) ? m.files : [];
  if (!files.length) out.push('manifest lists no files');
  for (const f of files) {
    if (typeof f.file !== 'string' || f.file !== basename(f.file) || !f.file.toLowerCase().endsWith('.pdf')) {
      out.push(`"${f.file}" is not a bare .pdf filename`);
    } else if (!(f.file in hashes)) out.push(`${f.file}: missing from the folder`);
    else if (hashes[f.file] !== f.sha256) out.push(`${f.file}: sha256 differs from the manifest (the set changed after it was described)`);
    else if (!badId && `members/parts/${m.pieceId}/${f.file}`.length > MAX_PATH) out.push(`${f.file}: the name is too long for a player to be sent it; shorten it`);
    if (!f.label || !['score', 'part'].includes(f.role)) out.push(`${f.file}: needs a label and role score|part`);
    if (f.role === 'part' && sizes[f.file] > MAX_PART_BYTES) {
      out.push(`${f.file}: ${mb(sizes[f.file])}; a player can be sent a part of at most ${mb(MAX_PART_BYTES)}, so every player would be refused it. Scan or export it smaller`);
    }
  }
  for (const s of skippedChairs(files)) {
    out.push(`"${s.label}" skips ${s.chair}, and no other part is ${s.chair}: that player would get nothing. `
      + 'If the file holds a page for each player, split it into one file each; if they share the staff, write every number ("1-2-3")');
  }
  const status = m?.licence?.status;
  if (NEVER.includes(status)) out.push(`licence is ${status}: never uploaded`);
  else if (!OK_LICENCE.includes(status) && !licensed) out.push(`licence is ${status ?? 'missing'}: only public-domain or own upload without --licensed`);
  if (card === null) out.push(`repertoire/${m?.pieceId} does not exist: make the card in the Library first`);
  if (card && ((card.partsLinks?.length ?? 0) > 0 || (card.memberParts?.length ?? 0) > 0)) {
    out.push(`repertoire/${m?.pieceId} already has parts: replacing them is Grant's call`);
  }
  return out;
}

/**
 * How many players on the roster each part reaches by their roster seat, the
 * player page's rule before any concert changes (partsForPlayer). A concert's
 * extra seats and part changes, set later on Personnel, can still give a part
 * out. Inactive players are not counted. `roster`: the personnel docs' data.
 */
export function reach(files, roster) {
  const players = roster.filter(p => p.status !== 'Inactive').map(p => playerSeats(
    { section: p.section, instrument: p.instrument, seat: typeof p.seat === 'number' ? p.seat : undefined }, []));
  return files.filter(f => f.role === 'part').map(f => ({ label: f.label, players: players.filter(seats => partsForPlayer([f], seats).length).length }));
}

/** The fields this script owns, and the Storage path of each file. */
export function plan(m) {
  const path = f => `members/parts/${m.pieceId}/${f.file}`;
  // Each part's rights class (#reader-addon), read from the licence the
  // refusals already admitted: public-domain is pd, own or purchased is owned.
  // Any other licence --licensed lets through gets none, so it is served as before.
  const r = partRights(undefined, m.licence);
  const rights = r && { ...r, holder: r.c === 'pd' ? r.holder : (m.licence.credit ?? '') };
  return {
    uploads: m.files.map(f => ({ file: f.file, path: path(f), sha256: f.sha256 })),
    fields: {
      memberParts: m.files.map(f => ({ label: f.label, role: f.role, path: path(f), sha256: f.sha256, ...(rights ? { rights } : {}) })),
      partsLicence: { status: m.licence.status, credit: m.licence.credit ?? '' },
      partsProof: m.proof ?? 'unrecorded',
      updatedBy: 'Bottega ingest',
    },
  };
}

/**
 * The parts with the day each one last changed (#part-dates), which the player
 * page shows. `partsWere` is what member-parts.mjs clear left on the card: a
 * part whose bytes were already posted keeps its date (none, if it had none),
 * so re-posting a set never makes an unchanged part look new. Else, today.
 * A name given in the Hub (#part-rename) is kept too, until the manifest itself
 * gives that file another name than it had.
 */
export function dated(parts, partsWere, now) {
  let list;
  try { list = JSON.parse(partsWere ?? '[]'); } catch { list = []; }
  const were = new Map(list.map(p => [p.sha256, p.changedAt]));
  return parts.map(was => {
    const name = list.find(x => x.label && x.path === was.path && x.was === was.label)?.label;
    const p = name ? { ...was, label: name } : was;
    const at = were.has(p.sha256) ? were.get(p.sha256) : now;
    return typeof at === 'number' ? { ...p, changedAt: at } : p;
  });
}

function fail(msg) {
  console.error(`✗ ${msg}`);
  process.exit(1);
}

async function main(argv) {
  const dir0 = argv.find(a => !a.startsWith('--'));
  if (!dir0) fail('usage: ingest-bottega-set.mjs <set folder> [--dry-run] [--licensed] [--unmatched]');
  const dryRun = argv.includes('--dry-run');
  const licensed = argv.includes('--licensed');
  const dir = existsSync(join(dir0, 'manifest.json')) ? dir0 : join(dir0, 'final');
  let m;
  try { m = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8')); }
  catch (e) { fail(`no readable manifest.json in ${dir0} (${e.message})`); }

  const hashes = {}, sizes = {};
  // The size budget (#part-budget): a heavy scan is said here, before it reaches a player. Never refused, never changed.
  const heavy = [];
  for (const f of m.files ?? []) {
    const p = join(dir, basename(String(f.file)));
    if (!existsSync(p)) continue;
    const bytes = readFileSync(p);
    hashes[f.file] = createHash('sha256').update(bytes).digest('hex');
    sizes[f.file] = bytes.length;
    if (f.role === 'part') { try { const line = heavyLine(f.file, await measurePart(bytes)); if (line) heavy.push(line); } catch { /* not a PDF pdf-lib reads: nothing to flag */ } }
  }
  const offline = refusals({ manifest: m, hashes, sizes, card: undefined, licensed });
  if (offline.length) fail(`REFUSED, nothing read online or written:\n  - ${offline.join('\n  - ')}`);

  const project = PROJECTS[m.tenant];
  const bucketName = process.env.FIREBASE_STORAGE_BUCKET || `${project}.firebasestorage.app`;
  const { uploads, fields } = plan(m);
  console.log(`${m.composer} — ${m.title}  →  ${project} repertoire/${m.pieceId}`);
  console.log(`licence ${m.licence.status}${m.licence.credit ? ` (credit: "${m.licence.credit}")` : ''} · proof ${fields.partsProof} · ${uploads.length} file(s), every sha256 matches, every part under ${mb(MAX_PART_BYTES)}\n`);
  if (heavy.length) console.log(`HEAVY, posted as it is (rescan it if you can):\n  - ${heavy.join('\n  - ')}\n`);
  console.log(`UPLOAD to gs://${bucketName} (no download token; staff read it, each player gets their own parts through memberPart):`);
  for (const u of uploads) console.log(`  ${u.path}`);
  console.log(`\nUPDATE repertoire/${m.pieceId} (only these fields; precondition: the card is unchanged since the read):`);
  for (const [k, v] of Object.entries(fields)) {
    if (Array.isArray(v)) console.log(`  ${k}: [\n${v.map(x => `    ${JSON.stringify(x)}`).join(',\n')}\n  ]`);
    else console.log(`  ${k}: ${JSON.stringify(v)}`);
  }
  console.log('  updatedAt: <Date.now() at write>');
  if (dryRun) {
    console.log('\nDRY RUN: Firebase not touched. Not checked yet: the card exists and has no parts, which players each part reaches, the service account\'s project.');
    return;
  }

  let sa;
  try { sa = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON ?? ''); }
  catch { fail('FIREBASE_SERVICE_ACCOUNT_JSON is not set, or is not valid JSON. Nothing was read or written.'); }
  if (sa?.project_id !== project) fail(`This set is for ${m.tenant}, so only ${project} is accepted. The credential is for "${sa?.project_id}". Nothing was read or written.`);

  const { initializeApp, cert } = await import('firebase-admin/app');
  const { getFirestore } = await import('firebase-admin/firestore');
  const { getStorage } = await import('firebase-admin/storage');
  initializeApp({ credential: cert(sa), storageBucket: bucketName });
  const db = getFirestore();
  const ref = db.collection('repertoire').doc(m.pieceId);
  const snap = await ref.get();
  const card = snap.exists ? snap.data() : null;
  const online = refusals({ manifest: m, hashes, sizes, card, licensed });
  if (online.length) fail(`REFUSED, nothing written:\n  - ${online.join('\n  - ')}`);

  // Counts only: who plays what stays in the Hub.
  const reached = reach(m.files, (await db.collection('personnel').get()).docs.map(s => s.data()));
  console.log('\nPlayers on the roster each part reaches, by their seat:');
  for (const r of reached) console.log(`  ${r.label}: ${r.players || 'NOBODY'}`);
  const nobody = reached.filter(r => !r.players);
  if (nobody.length && !argv.includes('--unmatched')) {
    fail(`REFUSED, nothing written: no player on the roster gets ${nobody.map(r => `"${r.label}"`).join(', ')}. `
      + 'Relabel it in the manifest with the instrument as the roster spells it, or run again with --unmatched and give it out on Personnel, a concert, Parts.');
  }
  console.log('');

  // ponytail: one file at a time; a 30-file set is still seconds. An object
  // left by an earlier partial run is kept only when its sha256 matches.
  const bucket = getStorage().bucket();
  for (const u of uploads) {
    const obj = bucket.file(u.path);
    const [there] = await obj.exists();
    if (there) {
      const [meta] = await obj.getMetadata();
      if (meta.metadata?.sha256 !== u.sha256) fail(`${u.path} exists with other content. Nothing written to the card.`);
      console.log(`  kept     ${u.path} (same sha256, earlier run)`);
      continue;
    }
    await obj.save(readFileSync(join(dir, u.file)), {
      resumable: false,
      preconditionOpts: { ifGenerationMatch: 0 },
      metadata: { contentType: 'application/pdf', metadata: { sha256: u.sha256 } },
    });
    console.log(`  uploaded ${u.path}`);
  }

  // Each part's pages as pictures, so the reader turns without drawing (#reader-page-images).
  // Best effort: a part without them is drawn with pdf.js, and the AISO part page pictures workflow makes them later.
  const { postPageBundles } = await import('./lib/partPages.mjs');
  for (const u of uploads) {
    try {
      const sizes = await postPageBundles(bucket, u.sha256, readFileSync(join(dir, u.file)));
      console.log(`  pictures ${u.path}: ${sizes.length ? sizes.join(', ') : 'already there'}`);
    } catch (err) {
      console.log(`  pictures ${u.path}: not made (${err?.code ?? err?.message ?? 'unknown'}); the workflow makes them later`);
    }
  }

  fields.memberParts = dated(fields.memberParts, card.partsWere, Date.now());
  await ref.update({ ...fields, updatedAt: Date.now() }, { lastUpdateTime: snap.updateTime });
  const after = (await ref.get()).data();
  const lost = Object.keys(card).filter(k => !(k in after));
  const wrong = Object.keys(fields).filter(k => JSON.stringify(after[k]) !== JSON.stringify(fields[k]));
  if (lost.length || wrong.length) fail(`READ-BACK FAILED. lost: ${lost.join(', ') || 'none'}; differs: ${wrong.join(', ') || 'none'}`);
  console.log(`\nWROTE and read back repertoire/${m.pieceId}: ${uploads.length} parts; every earlier field intact.`);

  // AISO hook: mirror each concert this piece is on into Grant's Newzik
  // (scripts/newzik-sync.mjs). The hub write above stays done whatever Newzik says.
  if (m.tenant === 'aiso' && !argv.includes('--no-newzik')) {
    const { sync } = await import('./newzik-sync.mjs');
    for (const eventId of after.eventIds ?? []) {
      console.log('');
      let ok = false;
      try { ok = await sync(eventId); } catch (e) { console.error(`✗ Newzik: ${e.message}`); }
      if (!ok) fail(`Hub parts are in. Newzik is NOT synced: fix the cause, then run  node scripts/newzik-sync.mjs ${eventId}`);
    }
  }
}

function selfcheck() {
  const sha = 'a'.repeat(64);
  const m = {
    schema: 1, tenant: 'aiso', pieceId: 'ny27-radetzky', composer: 'Strauss', title: 'Radetzky March',
    licence: { status: 'public-domain', credit: '' }, proof: 'autopilot-sweep',
    files: [{ label: 'Score', role: 'score', file: 'Strauss - Radetzky March - Score.pdf', sha256: sha }],
  };
  const ok = { [m.files[0].file]: sha };
  const has = (r, s) => r.some(x => x.includes(s));
  const assert = (c, msg) => { if (!c) { console.error(`✗ ${msg}`); process.exit(1); } };

  assert(refusals({ manifest: m, hashes: ok, card: undefined }).length === 0, 'a clean PD set passes offline');
  assert(refusals({ manifest: m, hashes: ok, card: { title: 'x', order: 1 } }).length === 0, 'an empty card passes online');
  // Hash mismatch and a missing file.
  assert(has(refusals({ manifest: m, hashes: { [m.files[0].file]: 'b'.repeat(64) } }), 'sha256 differs'), 'hash mismatch refuses');
  assert(has(refusals({ manifest: m, hashes: {} }), 'missing'), 'missing file refuses');
  // A path in the manifest can never reach outside the folder.
  const evil = { ...m, files: [{ ...m.files[0], file: '../../x.pdf' }] };
  assert(has(refusals({ manifest: evil, hashes: { '../../x.pdf': sha } }), 'bare .pdf'), 'path traversal refuses');
  // Existing parts, either kind, and a missing card.
  assert(has(refusals({ manifest: m, hashes: ok, card: { partsLinks: [{ instrument: 'V1', url: 'u' }] } }), 'already has parts'), 'partsLinks refuses');
  assert(has(refusals({ manifest: m, hashes: ok, card: { memberParts: [{}] } }), 'already has parts'), 'memberParts refuses');
  assert(refusals({ manifest: m, hashes: ok, card: { partsLinks: [] } }).length === 0, 'an empty partsLinks is a placeholder, not parts');
  assert(has(refusals({ manifest: m, hashes: ok, card: null }), 'does not exist'), 'absent card refuses');
  // Licence.
  const lic = s => ({ ...m, licence: { status: s, credit: '' } });
  assert(refusals({ manifest: lic('own'), hashes: ok }).length === 0, 'own uploads');
  assert(has(refusals({ manifest: lic('purchased'), hashes: ok }), '--licensed'), 'purchased needs --licensed');
  assert(refusals({ manifest: lic('purchased'), hashes: ok, licensed: true }).length === 0, '--licensed admits purchased');
  assert(has(refusals({ manifest: lic('unknown'), hashes: ok }), '--licensed'), 'unknown needs --licensed');
  for (const s of ['rental', 'cc-by-nc']) {
    assert(has(refusals({ manifest: lic(s), hashes: ok, licensed: true }), 'never uploaded'), `${s} never uploads, even --licensed`);
  }
  // A card made in the Library has a random Firestore id, capitals and all: it takes parts.
  const withId = id => refusals({ manifest: { ...m, pieceId: id }, hashes: ok });
  assert(withId('Xk3PqZ9aB1cD2eF3gH4i').length === 0 && withId('ny27-radetzky').length === 0, 'an app-made or a slug id passes');
  for (const id of ['', 'a/b', '.', '..', 'a..b', '__name__', undefined]) assert(has(withId(id), 'pieceId'), `pieceId ${JSON.stringify(id)} refuses`);
  // A part over the memberPart limit refuses, saying why; a score of any size is staff's and passes.
  const big = { ...m, files: [{ label: 'Flute 1', role: 'part', file: 'Flute 1.pdf', sha256: sha }, { ...m.files[0] }] };
  const bigOk = { 'Flute 1.pdf': sha, [m.files[0].file]: sha };
  assert(refusals({ manifest: big, hashes: bigOk, sizes: { 'Flute 1.pdf': MAX_PART_BYTES, [m.files[0].file]: 40e6 } }).length === 0, 'a part at the limit and a big score pass');
  assert(has(refusals({ manifest: big, hashes: bigOk, sizes: { 'Flute 1.pdf': MAX_PART_BYTES + 1 } }), 'at most 9.0 MB'), 'a part over 9 MB refuses, saying why');
  // A label that skips a chair: refused unless another part is that chair.
  const gap = (...labels) => skippedChairs(labels.map(label => ({ label, role: 'part' }))).map(x => x.chair).join();
  assert(gap('Clarinet 1-3', 'Trombone 1-3') === 'Clarinet 2,Trombone 2', 'a range read as two chairs is caught');
  assert(gap('Clarinet 1-3', 'Clarinet 2') === '' && gap('Horn 1-3', 'Horn 2-4') === '' && gap('Clarinet 1-3 in A', 'Clarinet 2 in A') === '', 'a chair in its own part is no gap');
  assert(gap('Trumpet 1-2-3', 'Flute 1-2', 'Harp', 'Violin 2') === '', 'every number written is no gap');
  const range = { ...m, files: [{ label: 'Clarinet 1-3', role: 'part', file: 'c.pdf', sha256: sha }] };
  assert(has(refusals({ manifest: range, hashes: { 'c.pdf': sha } }), 'skips Clarinet 2'), 'a skipped chair refuses');
  // Who each part reaches, by the player page's own rule; Inactive players do not count.
  const roster = [
    { section: 'Violin I', instrument: 'Violin', seat: 1 }, { section: 'Viola', instrument: 'Viola' },
    { section: 'Keyboard', instrument: 'Keyboard' }, { section: 'Flute', instrument: 'Flute', seat: 2, doubles: ['Piccolo'] },
    { section: 'Oboe', instrument: 'Oboe', seat: 1, status: 'Inactive' },
  ];
  const part = label => ({ label, role: 'part', file: `${label}.pdf` });
  // Short names reach their players (round 4); "B. Cl." still reaches nobody, never a clarinetist.
  const counts = reach([part('Violin I'), part('Vln 1'), part('Viola'), part('Vla'), part('Celesta'), part('B. Cl.'), part('Piccolo'), part('Flute 2'), part('Oboe 1'), { ...m.files[0] }], roster)
    .map(r => `${r.label}=${r.players}`).join(' ');
  assert(counts === 'Violin I=1 Vln 1=1 Viola=1 Vla=1 Celesta=1 B. Cl.=0 Piccolo=0 Flute 2=1 Oboe 1=0', `reach: ${counts}`);
  // Tenant pins the project.
  assert(has(refusals({ manifest: { ...m, tenant: 'nwsa' }, hashes: ok }), 'no Hub project'), 'unknown tenant refuses');
  assert(PROJECTS.aiso === 'aisymphony-hub', 'aiso ingests into aisymphony-hub only');
  // The plan writes only owned fields, to the members path.
  const p = plan(m);
  assert(JSON.stringify(Object.keys(p.fields)) === JSON.stringify(['memberParts', 'partsLicence', 'partsProof', 'updatedBy']), 'owned fields only');
  assert(p.uploads[0].path === 'members/parts/ny27-radetzky/Strauss - Radetzky March - Score.pdf', 'members-only path');
  // Rights class on each part (#reader-addon); never hire, since rental never uploads.
  assert(p.fields.memberParts.every(f => JSON.stringify(f.rights) === '{"c":"pd","holder":"Public domain"}'), 'public-domain parts carry pd');
  const own = plan({ ...m, licence: { status: 'own', credit: 'AISO edition' } }).fields.memberParts;
  assert(own.every(f => f.rights?.c === 'owned' && f.rights.holder === 'AISO edition'), 'own parts carry owned and the credit');
  assert(plan({ ...m, licence: { status: 'purchased', credit: 'Kalmus' } }).fields.memberParts.every(f => f.rights?.c === 'owned'), 'purchased parts carry owned');
  assert(plan({ ...m, licence: { status: 'licensed-other', credit: '' } }).fields.memberParts.every(f => !('rights' in f)), 'another --licensed licence carries none (served as before)');
  // The day each part changed (#part-dates): kept for the same bytes, today for new ones, none where none was known.
  const days = (were, now = 9) => dated([{ sha256: 'a' }, { sha256: 'b' }, { sha256: 'c' }], were, now).map(x => x.changedAt ?? '-').join();
  assert(days('[{"sha256":"a","changedAt":5},{"sha256":"b"}]') === '5,-,9', 'an unchanged part keeps its date');
  assert(days(undefined) === '9,9,9' && days('rubbish') === '9,9,9', 'a first post dates every part today');
  const named = (path, label) => dated([{ path, label, sha256: 'n' }], '[{"sha256":"a","path":"p/2.pdf","was":"Trumpet 2","label":"Trumpet 2 & 3"}]', 9)[0].label;
  assert(named('p/2.pdf', 'Trumpet 2') === 'Trumpet 2 & 3' && named('p/2.pdf', 'Trumpet 2-4') === 'Trumpet 2-4' && named('p/3.pdf', 'Trumpet 2') === 'Trumpet 2', 'a name given in the Hub is kept on a re-post, unless the manifest renamed the file (#part-rename)');
  console.log('ingest-bottega-set self-check OK');
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv.includes('--selfcheck')) selfcheck();
  else await main(process.argv.slice(2));
}
