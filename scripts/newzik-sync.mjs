#!/usr/bin/env node
/**
 * newzik-sync.mjs — mirror one concert's hub parts into Grant's Newzik.
 *
 *   node scripts/newzik-sync.mjs new-years-concert-2027 [--dry-run]
 *   node scripts/newzik-sync.mjs --selfcheck
 *
 * Runs on its own (the backfill) and at the end of ingest-bottega-set.mjs
 * (the hook). Every run is the whole concert, so it is idempotent:
 *   1. setlist "AISO New Year's Concert <year of the concert date>", made if absent;
 *   2. every piece on the concert card that has memberParts gets a Newzik
 *      piece in that setlist (matched by title), score + parts uploaded, the
 *      missing ones only. A part already in Newzik whose file is not the
 *      Hub's (sha256 against the card's memberParts[].sha256) is REPLACED on
 *      the same Newzik part, so a corrected part reaches Newzik too;
 *   3. parts in score order (score first, then scoreOrderRank);
 *   4. setlist in program order (the card's pieceIds, then linked extras,
 *      then anything Grant added in Newzik by hand, untouched, at the end);
 *   5. READ BACK from Newzik: setlist order, every part present and in order,
 *      every file downloaded and the same bytes as the Hub's. Prints a ✓/✗
 *      table; exits 1 on any ✗.
 *
 * ⚠️ Newzik has no public API. These are the calls Newzik Web makes
 * (recorded 2026-11-25). If Newzik changes them this fails loudly at the
 * read-back; it never touches the hub. Never deletes anything in Newzik.
 *
 * Newzik sign-in: ~/.config/aiso-newzik/auth.json (chmod 600, never in the
 * repo) = { musician, refresh_token } from a signed-in Newzik Web
 * tab (public client "newzik", no secret, same as Newzik Web). The refresh token is rotated into that file on every run.
 * Hub read (REST): FIREBASE_SERVICE_ACCOUNT_JSON for aisymphony-hub if set,
 * else `gcloud auth print-access-token` under gcloud config `aiso`.
 */
import { readFileSync, writeFileSync, existsSync, chmodSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { partsInScoreOrder } from '../src/director/scoreOrder.ts';

const PROJECT = 'aisymphony-hub';
const NZ = 'https://prod.newzik.com';
const AUTH = join(homedir(), '.config/aiso-newzik/auth.json');
const uuid = () => randomUUID().toUpperCase();

/** Score, then solo parts, then full-score order; "Violin 2" after "Violin 1". The Music Library's own order. */
export const inScoreOrder = partsInScoreOrder;

/** The card's pieceIds first, then pieces linked by eventIds (PublicProgram's rule). */
export function programOrder(event, pieces) {
  const byId = Object.fromEntries(pieces.map(p => [p.id, p]));
  const ordered = (event.pieceIds ?? []).map(id => byId[id]).filter(Boolean);
  const seen = new Set(ordered.map(p => p.id));
  return [...ordered, ...pieces.filter(p => !seen.has(p.id) && (p.eventIds ?? []).includes(event.id))];
}

/** A piece's Newzik parts: its posted parts, or for a tacet card (no parts, `tacet: true`) the one TACET page the part books carry. */
export const partsOf = p => (p.tacet && !p.memberParts?.length ? [{ label: 'Tacet', role: 'part', tacet: true, path: `tacet/${p.id}.pdf` }] : inScoreOrder(p.memberParts ?? []));
const playsOrTacet = p => p.memberParts?.length || p.tacet;

export const setlistTitle = event => `AISO New Year's Concert ${String(event.date).slice(0, 4)}`;
const norm = s => String(s ?? '').trim().toLowerCase();
/** A Newzik part made by hand may be named after the file ("X - Y - Viola"). */
export const isPart = (versionName, label) => norm(versionName) === norm(label) || norm(versionName).endsWith(` - ${norm(label)}`);

// ── Newzik ────────────────────────────────────────────────────────────────
/**
 * A part's pages for a file with `pages` pages. Page N keeps the id the old
 * file's page N had (by page number), so what Newzik hangs on that id stays
 * on it; a page the old file did not have gets a new id.
 */
export function pageSettingsFor(pages, old, newId) {
  const byNbr = new Map((old ?? []).map(p => [p.pageNbr, p.uuid]));
  return Array.from({ length: pages }, (_, i) => ({ uuid: byNbr.get(i + 1) ?? newId(), pageId: i, pageNbr: i + 1, displayIndex: i }));
}

/** The file link in Newzik's answer to download-url: the answer itself, or the first https address in it. */
export function downloadLink(answer) {
  if (typeof answer === 'string') return /^https:\/\//.test(answer.trim()) ? answer.trim() : null;
  return Object.values(answer ?? {}).find(v => typeof v === 'string' && /^https:\/\//.test(v)) ?? null;
}

/** sha256 of a Newzik file's bytes, fetched once per run (`seen` maps file → sha256). Throws if it cannot be read. */
async function nzSha(nz, fileUuid, seen) {
  if (seen.has(fileUuid)) return seen.get(fileUuid);
  const url = downloadLink(await nz('GET', `/ws3/file/data/download-url/${fileUuid}`));
  if (!url) throw new Error('Newzik answered with no file link');
  const r = await fetch(url);
  if (!r.ok) throw new Error(`Newzik file → ${r.status}`);
  const sha = createHash('sha256').update(Buffer.from(await r.arrayBuffer())).digest('hex');
  seen.set(fileUuid, sha);
  return sha;
}

async function newzik() {
  if (!existsSync(AUTH)) throw new Error(`Newzik is not set up: ${AUTH} is missing (see the header of scripts/newzik-sync.mjs).`);
  const auth = JSON.parse(readFileSync(AUTH, 'utf8'));
  const r = await fetch(`${NZ}/uaa/oauth/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8', Authorization: `Basic ${btoa('newzik:')}` },
    body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: auth.refresh_token }),
  });
  if (!r.ok) throw new Error(`Newzik sign-in refused (${r.status}). Sign in to Newzik Web and save a new ${AUTH}.`);
  const tok = await r.json();
  if (tok.refresh_token && tok.refresh_token !== auth.refresh_token) {
    writeFileSync(AUTH, JSON.stringify({ ...auth, refresh_token: tok.refresh_token }, null, 2));
    chmodSync(AUTH, 0o600);
  }
  const call = async (method, path, body, { form = false, text = false } = {}) => {
    const url = path.startsWith('/ws') ? NZ + path : `${NZ}/ws4/musicians/${auth.musician}${path}`;
    const headers = { Accept: 'application/json', 'X-NZ-Product': 'com.syncsing.Newzik4', Authorization: `Bearer ${tok.access_token}` };
    if (body && !form) headers['Content-Type'] = 'application/json; charset=utf-8';
    const res = await fetch(url, { method, headers, body: body == null ? undefined : form ? body : JSON.stringify(body) });
    if (!res.ok) throw new Error(`Newzik ${method} ${path.split('?')[0]} → ${res.status}`);
    if (text) return res.text();
    const t = await res.text();
    return t ? JSON.parse(t) : null;
  };
  return call;
}

// ── Hub (REST, so a gcloud login works as well as a key file) ─────────────
/** Firestore REST value → plain JS. */
export function plain(v) {
  if (!v || typeof v !== 'object') return v;
  if ('mapValue' in v) return Object.fromEntries(Object.entries(v.mapValue.fields ?? {}).map(([k, x]) => [k, plain(x)]));
  if ('arrayValue' in v) return (v.arrayValue.values ?? []).map(plain);
  if ('integerValue' in v) return Number(v.integerValue);
  if ('nullValue' in v) return null;
  return Object.values(v)[0];
}
const docOf = d => ({ id: d.name.split('/').pop(), ...plain({ mapValue: { fields: d.fields } }) });

async function hub() {
  let token;
  if (process.env.FIREBASE_SERVICE_ACCOUNT_JSON) {
    const sa = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON);
    if (sa.project_id !== PROJECT) throw new Error(`credential is for "${sa.project_id}", only ${PROJECT} is accepted`);
    const { cert } = await import('firebase-admin/app');
    token = (await cert(sa).getAccessToken()).access_token;
  } else {
    token = execFileSync('gcloud', ['auth', 'print-access-token'], { env: { ...process.env, CLOUDSDK_ACTIVE_CONFIG_NAME: 'aiso' } }).toString().trim();
  }
  const H = { Authorization: `Bearer ${token}` };
  const FS = `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents`;
  const ok = async (r, what) => { if (!r.ok) throw new Error(`hub ${what} → ${r.status}`); return r; };
  return {
    doc: async path => { const r = await fetch(`${FS}/${path}`, { headers: H }); return r.status === 404 ? null : docOf(await (await ok(r, path)).json()); },
    linkedTo: async eventId => (await (await ok(await fetch(`${FS}:runQuery`, {
      method: 'POST', headers: H,
      body: JSON.stringify({ structuredQuery: { from: [{ collectionId: 'repertoire' }], where: { fieldFilter: { field: { fieldPath: 'eventIds' }, op: 'ARRAY_CONTAINS', value: { stringValue: eventId } } } } }),
    }), 'repertoire query')).json()).filter(x => x.document).map(x => docOf(x.document)),
    bytes: async path => Buffer.from(await (await ok(await fetch(
      `https://storage.googleapis.com/storage/v1/b/${PROJECT}.firebasestorage.app/o/${encodeURIComponent(path)}?alt=media`, { headers: H }), path)).arrayBuffer()),
  };
}

export async function sync(eventId, { dryRun = false, log = console.log } = {}) {
  const h = await hub();
  const ev = await h.doc(`events/${eventId}`);
  if (!ev) throw new Error(`events/${eventId} does not exist`);
  const event = { ...ev, id: eventId };
  const linked = await h.linkedTo(eventId);
  const extra = await Promise.all((event.pieceIds ?? []).filter(id => !linked.some(d => d.id === id)).map(id => h.doc(`repertoire/${id}`)));
  const pieces = [...linked, ...extra.filter(Boolean)];
  const program = programOrder(event, pieces).filter(playsOrTacet);
  const title = setlistTitle(event);
  log(`${title}: ${program.length} piece(s) with parts on the hub, in program order:`);
  program.forEach((p, i) => log(`  ${i + 1}. ${p.title} (${p.tacet && !p.memberParts?.length ? 'tacet page' : `${p.memberParts.length} files`})`));
  if (dryRun) { log('\nDRY RUN: Newzik not touched.'); return true; }

  const nz = await newzik();
  const { PDFDocument } = await import('pdf-lib');
  const shaOf = new Map();
  // The same page the part books carry (tacetPage.ts). pdf-lib stamps a date, so its bytes differ every run: a tacet part is never compared by sha256, only present or not.
  const { addTacetPage } = await import('../src/director/member/tacetPage.ts');
  const tacetBytes = async p => { const d = await PDFDocument.create(); await addTacetPage(d, p.title, p.composer); return Buffer.from(await d.save()); };

  const all = await nz('GET', '/setlists');
  let setlist = Object.values(all.entities?.setlists ?? {}).find(s => s.title === title);
  if (!setlist) {
    setlist = await nz('PUT', `/setlists/${uuid()}?${new URLSearchParams({ title })}`);
    log(`\nCreated Newzik setlist "${title}"`);
  }

  let inSetlist = await nz('GET', `/setlists/${setlist.uuid}/pieces`);
  const nzOrder = [];
  for (const p of program) {
    const parts = partsOf(p);
    let song = inSetlist.find(s => norm(s.title) === norm(p.title));
    let versions = song ? (await nz('GET', `/ws3/song/full/full-subentities/${song.uuid}`)).versions : [];
    const missing = parts.filter(part => !versions.some(v => isPart(v.name, part.label)));
    // A part posted again with other bytes keeps its label: its Newzik file is
    // compared by sha256 and replaced on the same Newzik part.
    const changed = [];
    for (const part of parts) {
      const v = versions.find(x => isPart(x.name, part.label));
      if (v && part.sha256 && await nzSha(nz, v.displayFile, shaOf) !== part.sha256) changed.push({ part, v });
    }
    if (missing.length || changed.length) {
      const songUuid = song?.uuid ?? uuid();
      const now = new Date().toISOString();
      const files = [], newVersions = [], versionFiles = [];
      for (const { part, v } of [...missing.map(part => ({ part })), ...changed]) {
        const bytes = part.tacet ? await tacetBytes(p) : await h.bytes(part.path);
        const pages = (await PDFDocument.load(bytes, { ignoreEncryption: true })).getPageCount();
        const form = new FormData();
        form.append('data', new File([bytes], part.path.split('/').pop(), { type: 'application/pdf' }));
        form.append('licensed', 'false');
        const fileUuid = (await nz('POST', `/ws3/file/data/${uuid()}`, form, { form: true, text: true })).trim();
        const vUuid = v?.uuid ?? uuid();
        const pageSettings = pageSettingsFor(pages, v?.pageSettings, uuid);
        files.push({ display: true, data: fileUuid, name: part.path.split('/').pop(), song: songUuid, sound: false, uuid: fileUuid });
        // A replaced part keeps everything Newzik holds on it (its name, its
        // annotation layers) and each page that still exists keeps its id, so
        // marks made on page 3 stay on page 3. They are drawn where they were:
        // if the new file moved the music on a page, the marks need checking.
        newVersions.push(v ? { ...v, displayFile: fileUuid, pageSettings } : {
          uuid: vUuid, name: part.label, displayFile: fileUuid, instrument: '', instrumentVariant: '', customInstrument: '',
          customInstrumentVariant: '', tonality: 0, sectionNumber: 1, annotationLayers: [], bookmarks: [], pageSettings,
        });
        versionFiles.push({ cdate: now, mdate: now, file: fileUuid, soundParts: null, version: vUuid });
      }
      if (song) {
        await nz('PUT', '/ws3/song/add-multiple-version-file', { songUuid, files, versions: newVersions, versionFiles });
      } else {
        await nz('PUT', `/ws3/song/${songUuid}`, {
          uuid: songUuid, title: p.title, composer: p.composer ?? '', versions: newVersions, files, versionFiles, setlistUuids: [setlist.uuid],
        });
        song = { uuid: songUuid, title: p.title };
      }
      if (missing.length) log(`  ${p.title}: uploaded ${missing.length} file(s)`);
      if (changed.length) log(`  ${p.title}: REPLACED ${changed.length} file(s) that changed on the Hub: ${changed.map(c => c.part.label).join(', ')}`);
      versions = (await nz('GET', `/ws3/song/full/full-subentities/${song.uuid}`)).versions;
    }
    const ordered = parts.map(part => versions.find(v => isPart(v.name, part.label)).uuid);
    const order = [...ordered, ...versions.map(v => v.uuid).filter(u => !ordered.includes(u))];
    await nz('POST', '/ws3/song/version/order', { song: song.uuid, order });
    nzOrder.push(song.uuid);
  }
  inSetlist = await nz('GET', `/setlists/${setlist.uuid}/pieces`);
  const handAdded = [...inSetlist].sort((a, b) => a.sortOrder - b.sortOrder).map(s => s.uuid).filter(u => !nzOrder.includes(u));
  await nz('POST', `/setlists/${setlist.uuid}/sort`, { pieces: [...nzOrder, ...handAdded] });

  // ── Read back: the confirmation ──
  log(`\nNEWZIK READ-BACK, setlist "${title}"`);
  const back = [...(await nz('GET', `/setlists/${setlist.uuid}/pieces`))].sort((a, b) => a.sortOrder - b.sortOrder);
  let ok = JSON.stringify(back.slice(0, nzOrder.length).map(s => s.uuid)) === JSON.stringify(nzOrder);
  log(`  ${ok ? '✓' : '✗'} setlist order matches the concert card's program order`);
  for (const [i, p] of program.entries()) {
    const s = back.find(x => x.uuid === nzOrder[i]);
    const vs = s ? [...(await nz('GET', `/ws3/song/full/full-subentities/${s.uuid}`)).versions].sort((a, b) => a.sortOrder - b.sortOrder) : [];
    const want = partsOf(p).map(x => x.label);
    const have = vs.filter(v => want.some(l => isPart(v.name, l)));
    const present = want.every(l => have.some(v => isPart(v.name, l)));
    const inOrder = present && want.every((l, k) => isPart(have[k].name, l));
    // Each Newzik file is downloaded and must be the Hub's bytes (a part with no sha256 on the card: downloadable is enough).
    let same = 0;
    for (const v of have) {
      const part = partsOf(p).find(x => isPart(v.name, x.label));
      try { const sha = await nzSha(nz, v.displayFile, shaOf); if (!part?.sha256 || sha === part.sha256) same++; } catch { /* counted */ }
    }
    const good = !!s && present && inOrder && same === want.length;
    ok &&= good;
    log(`  ${good ? '✓' : '✗'} ${i + 1}. ${p.title}: ${have.length}/${want.length} parts${inOrder ? ', score order' : ', NOT in score order'}, ${same}/${want.length} files the same as the Hub's`);
  }
  log(ok ? `\nSYNCED: ${program.length} piece(s) confirmed in Newzik.` : '\nNOT SYNCED: see ✗ above. The hub is unchanged.');
  return ok;
}

function selfcheck() {
  const assert = (c, m) => { if (!c) { console.error(`✗ ${m}`); process.exit(1); } };
  const labels = inScoreOrder([
    { label: 'Violin 2', role: 'part' }, { label: 'Cello-Bass', role: 'part' }, { label: 'Score', role: 'score' },
    { label: 'Viola', role: 'part' }, { label: 'Violin 1', role: 'part' }, { label: 'Flute 2', role: 'part' },
    { label: 'Flute 1', role: 'part' }, { label: 'Horn in F 1', role: 'part' }, { label: 'Timpani', role: 'part' },
    { label: 'Solo Violin', role: 'part' },
  ]).map(p => p.label);
  assert(JSON.stringify(labels) === JSON.stringify(['Score', 'Solo Violin', 'Flute 1', 'Flute 2', 'Horn in F 1', 'Timpani', 'Violin 1', 'Violin 2', 'Viola', 'Cello-Bass']), `score order: ${labels}`);
  const ev = { id: 'c', pieceIds: ['b', 'gone', 'a'] };
  const order = programOrder(ev, [{ id: 'a' }, { id: 'b' }, { id: 'x', eventIds: ['c'] }, { id: 'y', eventIds: ['other'] }]).map(p => p.id);
  assert(JSON.stringify(order) === '["b","a","x"]', `program order: ${order}`);
  assert(partsOf({ id: 'q', tacet: true }).length === 1 && partsOf({ id: 'q', tacet: true })[0].label === 'Tacet' && !partsOf({ id: 'q', tacet: true, memberParts: [{ label: 'Viola' }] }).some(x => x.tacet), 'tacet card gets one Tacet part, a card with parts does not');
  assert(setlistTitle({ date: '2027-01-03' }) === "AISO New Year's Concert 2027", 'setlist title from the concert year');
  assert(JSON.stringify(plain({ mapValue: { fields: { a: { arrayValue: { values: [{ stringValue: 'x' }, { integerValue: '2' }] } } } } })) === '{"a":["x",2]}', 'firestore decode');
  assert(isPart('Viola', 'viola') && isPart('Monti - Czardas - Viola', 'Viola') && !isPart('Violin 1', 'Violin'), 'part matching');
  let n = 0;
  const pagesNow = pageSettingsFor(3, [{ uuid: 'p2', pageNbr: 2 }, { uuid: 'p1', pageNbr: 1 }, { uuid: 'p4', pageNbr: 4 }], () => `new${++n}`);
  assert(JSON.stringify(pagesNow.map(p => [p.uuid, p.pageNbr, p.pageId, p.displayIndex])) === '[["p1",1,0,0],["p2",2,1,1],["new1",3,2,2]]',
    `a replaced part keeps each remaining page's id, by page number: ${JSON.stringify(pagesNow)}`);
  assert(pageSettingsFor(2, undefined, () => 'x').every(p => p.uuid === 'x'), 'a new part gets new page ids');
  const u = 'https://files.newzik.example/a.pdf';
  assert(downloadLink(u) === u && downloadLink({ url: u }) === u && downloadLink({ id: 'x', link: ` ${u}` }) === null
    && downloadLink('http://plain') === null && downloadLink(null) === null && downloadLink({ a: 1 }) === null, 'download link from Newzik\'s answer');
  console.log('newzik-sync self-check OK');
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv.includes('--selfcheck')) selfcheck();
  else {
    const id = process.argv.slice(2).find(a => !a.startsWith('--'));
    if (!id) { console.error('usage: newzik-sync.mjs <concert event id> [--dry-run]'); process.exit(1); }
    try { process.exit((await sync(id, { dryRun: process.argv.includes('--dry-run') })) ? 0 : 1); }
    catch (e) { console.error(`✗ ${e.message}`); process.exit(1); }
  }
}
