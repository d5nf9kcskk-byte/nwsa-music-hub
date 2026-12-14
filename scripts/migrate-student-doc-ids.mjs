#!/usr/bin/env node
/**
 * migrate-student-doc-ids.mjs (#privacy, #student-ids)
 *
 * Re-keys every student whose doc ID is NOT a random Firestore auto-ID to a
 * fresh random ID. Doc IDs are effectively public (studentsPublic, the
 * /student/<id> URL, feeds/student-<id>.ics), so an ID must say nothing about
 * the student. Two generations of bad IDs exist:
 *   - Aug 2026: the school-issued 7-digit Student ID (kept as `schoolId`);
 *   - June 2026: name slugs `surname-firstname-initial` from the first loader,
 *     which made a student's feed URL guessable from their name.
 * Both are "not an auto-ID", which is the one test (`isAutoStudentId`).
 *
 * Per student to move:
 *   1. stamp `migratedTo: <newId>` on the old students doc (resume marker);
 *   2. create students/<newId>, studentsPublic/<newId>, contacts/<newId>, and
 *      studentIdMoves/<oldId> = { newId, movedAt } (world-readable: the feed
 *      generator serves a "this calendar moved" notice at the old feed name
 *      for MOVE_GRACE_DAYS, so no family's subscription dies silently);
 *   3. rewrite EVERY reference, in every top-level collection, generically:
 *        - any string value equal to an old ID (fields, arrays, nested maps);
 *        - any map key or doc ID holding an old ID as a `_` or `|` segment
 *          (gradeMarks, submissionReceiptsPublic, schoolDayTardies,
 *          concertCheckins, tripArrivals, lessonLogSheets keys, ...);
 *          a doc ID move is create-new then delete-old.
 *      Generic on purpose: the Aug repair listed 11 collections by hand and
 *      nine more appeared after it. A list rots; a scan does not.
 *   4. delete the old students / studentsPublic / contacts docs (last).
 *
 * concertExcusals has no client update rule ("kept as filed"); the Admin SDK
 * rewrites only its student id and nothing else, which keeps the record as
 * filed in every way a person can read.
 *
 * DRY RUN by default: prints counts only, never an ID or a name. `--apply`
 * (or the old `--live`) writes. Idempotent: resumes from `migratedTo`, and a
 * finished run finds nothing left to move.
 * `--selfcheck` runs the pure rewrite logic offline.
 *
 * Env: FIREBASE_SERVICE_ACCOUNT_JSON. A dry run without it reads nothing.
 * Usage: node scripts/migrate-student-doc-ids.mjs [--apply|--selfcheck]
 */

/** A Firestore auto-ID: 20 alphanumerics. Anything else may mean something. */
export const AUTO_ID_RE = /^[A-Za-z0-9]{20}$/;
export const isAutoStudentId = (id) => AUTO_ID_RE.test(id);

/** Collections handled by hand (the student docs themselves) or never touched. */
const SKIP = new Set(['students', 'studentsPublic', 'contacts', 'studentIdMoves']);

/** Replace old IDs appearing as a `_`/`|`-separated segment of a key. */
export function rewriteKey(key, idMap) {
  if (idMap.has(key)) return idMap.get(key);
  if (!/[_|]/.test(key)) return key;
  return key.split(/([_|])/).map(p => idMap.get(p) ?? p).join('');
}

/** Deep rewrite. Returns the same object when nothing changed. */
export function rewriteValue(v, idMap) {
  if (typeof v === 'string') return idMap.get(v) ?? v;
  if (Array.isArray(v)) {
    const out = v.map(x => rewriteValue(x, idMap));
    return out.some((x, i) => x !== v[i]) ? out : v;
  }
  // Only plain maps; Timestamps, refs, GeoPoints pass through untouched.
  if (v && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype) {
    let changed = false;
    const out = {};
    for (const [k, x] of Object.entries(v)) {
      const nk = rewriteKey(k, idMap);
      const nx = rewriteValue(x, idMap);
      if (nk !== k || nx !== x) changed = true;
      out[nk] = nx;
    }
    return changed ? out : v;
  }
  return v;
}

function selfcheck() {
  const assert = (c, m) => { if (!c) { console.error('FAIL', m); process.exit(1); } };
  const auto = 'aB3dE5fG7hI9jK1lM3nO';
  assert(isAutoStudentId(auto), 'auto id accepted');
  assert(!isAutoStudentId('doe-jane-q'), 'name slug refused');
  assert(!isAutoStudentId('1234567'), 'school id refused');
  const m = new Map([['doe-jane-q', auto]]);
  assert(rewriteKey('doe-jane-q', m) === auto, 'bare key');
  assert(rewriteKey('ev1_doe-jane-q_in', m) === `ev1_${auto}_in`, 'composite _ key');
  assert(rewriteKey('doe-jane-q|2026-27|Fall', m) === `${auto}|2026-27|Fall`, 'sheetKey');
  assert(rewriteKey('xdoe-jane-q_1', m) === 'xdoe-jane-q_1', 'no partial-segment match');
  const src = { a: 'doe-jane-q', b: ['x', 'doe-jane-q'], c: { s: [{ studentId: 'doe-jane-q' }] }, d: 'doe-jane-qq', n: 3 };
  const out = rewriteValue(src, m);
  assert(out.a === auto && out.b[1] === auto && out.c.s[0].studentId === auto, 'deep rewrite');
  assert(out.d === 'doe-jane-qq' && out.n === 3, 'leaves others');
  const same = { x: 'y', z: [1] };
  assert(rewriteValue(same, m) === same, 'unchanged returns same object');
  console.log('migrate-student-doc-ids selfcheck OK');
}

if (process.argv.includes('--selfcheck')) {
  selfcheck();
  process.exit(0);
}

const APPLY = process.argv.includes('--apply') || process.argv.includes('--live');
const rawSa = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
if (!rawSa) {
  console.error('FIREBASE_SERVICE_ACCOUNT_JSON is not set — aborting.');
  process.exit(1);
}
const { initializeApp, cert, getApps } = await import('firebase-admin/app');
const { getFirestore } = await import('firebase-admin/firestore');
const sa = JSON.parse(rawSa);
if (getApps().length === 0) initializeApp({ credential: cert(sa) });
const db = getFirestore();
console.log(`Project: ${sa.project_id} — ${APPLY ? 'APPLY' : 'dry run (pass --apply to write)'}`);

// Keep in sync with src/director/publicMirror.ts.
const PUBLIC_STUDENT_KEYS = ['name', 'preferredName', 'instrument', 'section', 'ensembleIds', 'status', 'grade'];
const projectStudent = (data) => Object.fromEntries(PUBLIC_STUDENT_KEYS.filter(k => data[k] !== undefined).map(k => [k, data[k]]));

const studentsSnap = await db.collection('students').get();
const toMove = studentsSnap.docs.filter(d => !isAutoStudentId(d.id));
// An interrupted run already wrote the new docs; its markers still map old → new.
const idMap = new Map();
for (const d of toMove) {
  const prior = d.get('migratedTo');
  idMap.set(d.id, typeof prior === 'string' && isAutoStudentId(prior) ? prior : db.collection('students').doc().id);
}
// Mirrors and contacts can outlive their students doc after a crash in step 4.
const pubSnap = await db.collection('studentsPublic').get();
const strayPublic = pubSnap.docs.filter(d => !isAutoStudentId(d.id) && !idMap.has(d.id)).length;

const counts = { students: toMove.length, statusActive: 0, statusOther: 0 };
const bump = (n) => { counts[n] = (counts[n] ?? 0) + 1; };
for (const d of toMove) (d.get('status') === 'Graduated' || d.get('status') === 'Inactive') ? counts.statusOther++ : counts.statusActive++;

const writer = db.bulkWriter();
writer.onWriteError(err => {
  if (err.failedAttempts < 5) return true;
  console.error('write failed', err.code ?? err.message); // no path: it holds an id
  return false;
});

// 1. Resume markers first.
if (APPLY) {
  for (const d of toMove) writer.set(d.ref, { migratedTo: idMap.get(d.id) }, { merge: true });
  await writer.flush();
}

// 2. New docs and the public move notice.
const now = Date.now();
for (const d of toMove) {
  const oldId = d.id;
  const newId = idMap.get(oldId);
  const { migratedTo, ...data } = d.data();
  void migratedTo;
  const next = { ...data, updatedAt: now, updatedBy: 'migrate-student-doc-ids' };
  if (/^\d{7}$/.test(oldId) && !next.schoolId) next.schoolId = oldId;
  if (APPLY) {
    writer.set(db.collection('students').doc(newId), next);
    writer.set(db.collection('studentsPublic').doc(newId), projectStudent(next));
    writer.set(db.collection('studentIdMoves').doc(oldId), { newId, movedAt: now });
  }
}
if (toMove.length) {
  const contactSnaps = await db.getAll(...toMove.map(d => db.collection('contacts').doc(d.id)));
  for (const c of contactSnaps) {
    if (!c.exists) continue;
    bump('contacts');
    if (APPLY) writer.set(db.collection('contacts').doc(idMap.get(c.id)), rewriteValue(c.data(), idMap));
  }
}
if (APPLY) await writer.flush();

// 3. Every other reference, in every top-level collection.
// ponytail: top-level collections only; NWSA keeps no student id in a
// subcollection today. Add listCollections() per doc if one ever does.
const moves = []; // [oldRef, newRef, data]
if (idMap.size) {
  for (const col of await db.listCollections()) {
    if (SKIP.has(col.id)) continue;
    const snap = await col.get();
    for (const d of snap.docs) {
      const data = d.data();
      const nd = rewriteValue(data, idMap);
      const nid = rewriteKey(d.id, idMap);
      if (nid !== d.id) {
        bump(`${col.id} (re-keyed)`);
        moves.push([d.ref, col.doc(nid), nd]);
      } else if (nd !== data) {
        bump(col.id);
        if (APPLY) writer.set(d.ref, nd);
      }
    }
  }
}
if (APPLY) {
  for (const [, ref, data] of moves) writer.set(ref, data);
  await writer.flush();
  for (const [ref] of moves) writer.delete(ref);
  await writer.flush();
}

// 4. Old student docs go last.
if (APPLY) {
  for (const d of toMove) {
    writer.delete(d.ref);
    writer.delete(db.collection('studentsPublic').doc(d.id));
    writer.delete(db.collection('contacts').doc(d.id));
  }
}
await writer.close();

// Counts only. An id (old or new) in a public Actions log would map to a name.
if (APPLY) {
  const after = await db.collection('students').get();
  const remaining = after.docs.filter(d => !isAutoStudentId(d.id)).length;
  console.log(JSON.stringify({ ok: remaining === 0, moved: toMove.length, remainingNonAutoIds: remaining, rewrites: counts }, null, 2));
  if (remaining > 0) process.exit(1);
} else {
  console.log(JSON.stringify({ dryRun: true, totalStudents: studentsSnap.size, wouldMove: toMove.length, strayPublicDocs: strayPublic, rewrites: counts }, null, 2));
}
