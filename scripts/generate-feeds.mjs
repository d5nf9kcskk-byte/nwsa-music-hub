#!/usr/bin/env node
/**
 * generate-feeds.mjs
 *
 * Fetches events + ensembles from the publicly-readable Firestore REST API
 * and writes subscribable ICS calendar files into dist/feeds/.
 *
 * Runs as a post-build step in deploy.yml. No auth required because the
 * Firestore security rules allow public reads on `events`, `ensembles`,
 * `studentsPublic`, and `rosterOverridesPublic` (#privacy: the full
 * students/rosterOverrides collections are staff-only — this script must
 * only ever read the public projections, credentialed or not).
 *
 * Environment variables:
 *   VITE_FIREBASE_PROJECT_ID     — required; same GitHub secret as the build.
 *   FIREBASE_SERVICE_ACCOUNT_JSON — optional; when set, reads are made with an
 *                                   access token so App Check enforcement
 *                                   doesn't break feed generation (rec #1).
 */

import { writeFileSync, readFileSync, mkdirSync } from 'fs';
import { join, dirname, resolve } from 'path';
import { fileURLToPath } from 'url';

// Shared with the app (Node strips the types): the SAME filter, slug, and ICS
// text the Schedule screen uses, so a subscribed view contains exactly what
// the screen showed. See src/shared/calendarView.ts for the view model.
import {
  assignmentMatchesView, autoViewSpecs, eventMatchesView, normalizeView,
  viewFeedFile, viewLabel, viewSlug,
} from '../src/shared/calendarView.ts';
import { icsAssignment, icsCalendar, icsEvent, icsLesson } from '../src/shared/ics.ts';
// The ONE join of a booked sign-up slot to the meeting it happens in. Imported
// as .ts — Node strips the types, the same way calendarView.ts is loaded here.
import { performersForEvent, performerNames } from '../src/shared/eventPerformers.ts';
import { isMasterClass } from '../src/director/groupKind.ts';
// The ONE answer to "what does this student have" — shared with the student's
// own page, so a personal feed and that page cannot disagree (#student-day).
import { studentDay } from '../src/shared/studentDay.ts';
import { isAutoStudentId, movedFeedIcs, MOVE_GRACE_DAYS } from '../src/shared/studentIds.ts';
import {
  assignmentMatchesBundle, bundleEnsembleIds, bundleFeedFile, eventMatchesBundle,
} from '../src/shared/calendarBundles.ts';

const PROJECT_ID = process.env.VITE_FIREBASE_PROJECT_ID;
if (!PROJECT_ID) {
  console.error('VITE_FIREBASE_PROJECT_ID is not set — skipping feed generation');
  process.exit(0); // non-fatal: local builds without secrets still succeed
}

// Org config (#org-config): same JSON the app builds with, selected by the
// ORG env var (default nwsa). Keeps feed branding, PRODID, and — critically —
// event UIDs in lockstep with the deployed site. NWSA values are frozen:
// existing subscribers' UIDs must never change.
const ORG_ID = process.env.ORG || process.env.VITE_ORG || 'nwsa';
const ORG = JSON.parse(readFileSync(
  resolve(dirname(fileURLToPath(import.meta.url)), '..', 'config', 'orgs', `${ORG_ID}.json`),
  'utf8',
));

// Keep in sync with src/public/publicStudentInfo.ts — when false, skip
// per-student ICS so personal schedules stay dark until the roster is final.
// Off for a personnel org there, so off here: it has no students to feed.
const PUBLIC_STUDENT_INFO = !ORG.features.personnel;

const FIRESTORE_BASE = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents`;

/**
 * Optional service-account credentials (audit rec #1).
 *
 * These reads are anonymous by default, which is a feature: the script can
 * only ever see what the whole internet can see. But App Check enforcement on
 * Firestore applies to anonymous REST reads too, so enabling it would silently
 * kill every calendar feed at the next refresh. When
 * FIREBASE_SERVICE_ACCOUNT_JSON is present the same requests are made with an
 * access token, which App Check does not gate.
 *
 * The #privacy invariant still governs every PUBLIC feed: those are built
 * from the public projections only — `studentsPublic`,
 * `rosterOverridesPublic`, `lessonsPublic` — never `students`, never
 * `rosterOverrides`, never `lessons`. Do not add a private collection to them.
 *
 * ONE scoped exception exists (#lessons-feed): the private lessons calendar,
 * written to an unguessable `lessons-<token>.ics` and never listed in
 * index.json. It reads `lessons` (staff-only) and is built ONLY when a
 * service-account credential AND a token are both present — anonymous runs
 * cannot read either, so it fails closed. Its URL is the only thing guarding
 * it; that is why the token lives in a staff-only Firestore doc and never in
 * the app bundle or this repo. Do not widen this exception, and do not add
 * the file to any index.
 */
async function getAccessToken() {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!raw) return null;
  try {
    const { initializeApp, cert } = await import('firebase-admin/app');
    const app = initializeApp({ credential: cert(JSON.parse(raw)) });
    const token = await app.options.credential.getAccessToken();
    console.log('Feed generation authenticated with the service account');
    return token.access_token;
  } catch (err) {
    console.warn(`::warning::Service-account auth failed, falling back to anonymous reads: ${err.message}`);
    return null;
  }
}

let accessToken = null;

/**
 * Firestore reports both the free daily read allowance and per-project rate
 * limits as a bare 429 RESOURCE_EXHAUSTED. One blip used to throw away every
 * feed, so retry with backoff: a partly-throttled window still yields
 * calendars instead of 404s.
 */
async function fetchWithRetry(url, label, attempts = 6) {
  const headers = accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined;
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, { headers });
    if (res.ok) return res;
    const retriable = res.status === 429 || res.status >= 500;
    if (!retriable || attempt >= attempts - 1) {
      throw new Error(`Firestore ${label}: HTTP ${res.status}`);
    }
    await new Promise(resolve => setTimeout(resolve, 1000 * 2 ** attempt));
  }
}

async function fetchCollection(name) {
  const docs = [];
  let nextPage = null;
  do {
    const url = `${FIRESTORE_BASE}/${name}?pageSize=300${nextPage ? `&pageToken=${nextPage}` : ''}`;
    const res = await fetchWithRetry(url, name);
    const json = await res.json();
    for (const d of json.documents ?? []) {
      const id = d.name.split('/').pop();
      docs.push({ id, ...flattenFields(d.fields ?? {}) });
    }
    nextPage = json.nextPageToken ?? null;
  } while (nextPage);
  return docs;
}

/**
 * Same fetch, but a failure is a warning instead of the end of the run.
 *
 * Used for the collections feeds ENRICH rather than depend on (repertoire,
 * assignments, saved views). Rules deploy in their own workflow, and the demo
 * org's rules are deployed by hand, so a newly-added collection can be
 * unreadable for a window — losing calendar notes for one deploy is a much
 * smaller failure than publishing no feeds at all.
 */
async function fetchOptionalCollection(name) {
  try {
    return await fetchCollection(name);
  } catch (err) {
    console.warn(`::warning::Skipping ${name} in feed generation: ${err.message}`);
    return [];
  }
}

/** Convert Firestore field map → plain JS values. */
function flattenFields(fields) {
  const out = {};
  for (const [k, v] of Object.entries(fields)) {
    if ('stringValue' in v) out[k] = v.stringValue;
    else if ('integerValue' in v) out[k] = Number(v.integerValue);
    else if ('booleanValue' in v) out[k] = v.booleanValue;
    // Decode by value type — `days` is a NUMBER array; a string-only map
    // silently turned [2,5] into ['',''] and made every rotation inert.
    else if ('arrayValue' in v) out[k] = (v.arrayValue.values ?? []).map(av =>
      'integerValue' in av ? Number(av.integerValue)
      : 'doubleValue' in av ? Number(av.doubleValue)
      : 'booleanValue' in av ? av.booleanValue
      : av.stringValue ?? '');
    else if ('nullValue' in v) out[k] = null;
    else out[k] = v;
  }
  return out;
}

const BRANDING = {
  prodId: ORG.ics.prodId,
  uidDomain: ORG.ics.uidDomain,
  timezone: ORG.timezone,
  namePrefix: ORG.ics.namePrefix,
};

/**
 * Cap on registered custom views (`calendarViews`), newest first. A runaway
 * registry must not turn one deploy into thousands of files; anything dropped
 * is logged rather than silently skipped.
 */
const MAX_REGISTERED_VIEWS = 400;

/**
 * Cancelled events STAY in the feed (#30): STATUS:CANCELLED plus an explicit
 * "[CANCELLED]" summary prefix, because several phone calendar apps ignore
 * STATUS on subscribed feeds and would otherwise show the event as still on.
 * The VEVENT body itself is built by the shared ICS module.
 */
function buildVEVENT(event, lookups) {
  return icsEvent(event, lookups, BRANDING);
}

function wrapCalendar(name, description, vevents) {
  return icsCalendar(name, description, vevents, BRANDING);
}

(async () => {
  try {
    accessToken = await getAccessToken();
    const [events, ensembles, students, overrides, pieces, assignments, views, publicLessons] = await Promise.all([
      fetchCollection('events'),
      fetchCollection('ensembles'),
      fetchCollection('studentsPublic'),
      fetchCollection('rosterOverridesPublic'),
      // Repertoire is world-readable (schedule info, no PII) and is what puts
      // a rehearsal's programmed pieces into the calendar notes.
      fetchOptionalCollection('repertoire'),
      fetchOptionalCollection('assignments'),
      fetchOptionalCollection('calendarViews'),
      // The PUBLIC projection of the private-lesson schedule (#applied) — when
      // and where only, never the mark or the log. It feeds the per-student
      // calendars below and nothing else; the staff-only `lessons` collection
      // is still never read here (#privacy). Optional so a project that has
      // not backfilled the mirror yet builds normally.
      fetchOptionalCollection('lessonsPublic'),
    ]);

    // Who is playing at a master class (#masterclass-performers). Both of
    // these are already `allow read` in firestore.rules — the public sign-up
    // page fetches them to grey out times another student took — so this reads
    // nothing a browser on the student site could not already fetch, and no
    // staff-only collection is touched (#privacy). Optional so a project with
    // no sign-ups yet builds normally.
    const [signupForms, slotBookings] = await Promise.all([
      fetchOptionalCollection('signupForms'),
      fetchOptionalCollection('signupSlotBookings'),
    ]);
    // Students re-keyed off a name or school-ID doc id (#student-ids). Their
    // old feed name serves a one-event "this calendar moved" notice for
    // MOVE_GRACE_DAYS, so a family's subscription says what to do instead of
    // dying silently. Optional: absent before the migration ever runs.
    const studentIdMoves = await fetchOptionalCollection('studentIdMoves');

    console.log(`Fetched ${events.length} events, ${ensembles.length} ensembles, ${students.length} students, ${overrides.length} overrides, ${pieces.length} pieces, ${assignments.length} assignments, ${views.length} saved views, ${publicLessons.length} lesson times`);

    const ensembleMap = Object.fromEntries(ensembles.map(e => [e.id, e]));
    const pieceMap = Object.fromEntries(pieces.map(p => [p.id, p]));
    const studentNameById = new Map(students.map(s => [s.id, (s.preferredName || '').trim() || s.name]));
    const lookups = {
      ensembleName: id => ensembleMap[id]?.name,
      piece: id => pieceMap[id],
      // "Playing today:" in the calendar notes — the reason a student
      // subscribes to a master class at all (#masterclass-performers).
      performers: event => performerNames(performersForEvent(event, {
        masterClass: (event.ensembleIds ?? []).some(id => isMasterClass(ensembleMap[id] ?? {})),
        forms: signupForms,
        bookings: slotBookings,
        studentName: id => studentNameById.get(id),
      })),
    };

    // Assignment due dates only belong in a feed once they are public: a
    // scheduled assignment stays out until its publishAt moment.
    const publishedAssignments = assignments.filter(a => !a.publishAt || a.publishAt <= Date.now());

    mkdirSync('dist/feeds', { recursive: true });

    // All-events feed
    const allVevents = events.map(e => buildVEVENT(e, lookups));
    writeFileSync('dist/feeds/all.ics', wrapCalendar(`${ORG.ics.namePrefix} · All events`, ORG.ics.allDesc, allVevents));

    // Schedule-changes-only feed (#director-changes-feed): cancellations and
    // events carrying a changeNote — director/teacher side only (linked from
    // the Schedule screen, never surfaced to students/families). Deliberately
    // narrow so subscribing doesn't mean re-seeing the whole normal schedule.
    const changedEvents = events.filter(e => e.status === 'Cancelled' || e.changeNote);
    const changeVevents = changedEvents.map(e => buildVEVENT(e, lookups));
    writeFileSync(
      'dist/feeds/changes.ics',
      wrapCalendar(`${ORG.ics.namePrefix} · Schedule changes`, 'Cancellations and schedule changes only', changeVevents),
    );

    // Per-ensemble feeds
    for (const ens of ensembles) {
      const ensEvents = events.filter(e => (e.ensembleIds ?? []).includes(ens.id));
      const vevents = ensEvents.map(e => buildVEVENT(e, lookups));
      const safeName = ens.id.replace(/[^a-z0-9-]/gi, '-');
      writeFileSync(
        `dist/feeds/ensemble-${safeName}.ics`,
        wrapCalendar(`${ORG.ics.namePrefix} · ${ens.name}`, `${ens.name} — ${ORG.ics.brand}`, vevents),
      );
    }

    // Per-type feeds (Classes, Rehearsals, …) so directors can subscribe to one
    // category without every other ensemble/class on the same phone calendar.
    for (const type of ['Class', 'Rehearsal', 'Sectional', 'Concert', 'Event']) {
      const typed = events.filter(e => e.type === type);
      writeFileSync(
        `dist/feeds/type-${type}.ics`,
        wrapCalendar(`${ORG.ics.namePrefix} · ${type}s`, `${type} events only`, typed.map(e => buildVEVENT(e, lookups))),
      );
    }

    // ── Filter-view feeds (#subscribe-any-view) ────────────────────────
    // Every mix of ensembles × types the Schedule screen can show gets its own
    // live feed at feeds/view-<slug>.ics. The common mixes (one ensemble, one
    // type, school events, everything) are ALWAYS built, so their links work
    // the moment a deploy lands. Wider mixes are registered by the app in the
    // `calendarViews` collection and built here on the next refresh.
    const ensembleName = id => ensembleMap[id]?.name ?? id;
    const seenViews = new Set();
    let viewFeeds = 0;

    function writeViewFeed(spec) {
      const view = normalizeView(spec);
      const slug = viewSlug(view);
      if (seenViews.has(slug)) return;
      seenViews.add(slug);

      // Labelled from today's ensemble names, not whatever was stored when the
      // view was registered — a renamed ensemble renames its feeds.
      const label = viewLabel(view, ensembleName);
      const vevents = events.filter(e => eventMatchesView(e, view)).map(e => buildVEVENT(e, lookups));
      // Assignment due dates are part of the picture the screen shows, so a
      // view that includes them subscribes to them too.
      for (const a of publishedAssignments) {
        if (assignmentMatchesView(a, view)) vevents.push(icsAssignment(a, lookups, BRANDING));
      }
      writeFileSync(
        `dist/feeds/${viewFeedFile(view)}`,
        wrapCalendar(`${ORG.ics.namePrefix} · ${label}`, label, vevents),
      );
      viewFeeds++;
    }

    for (const spec of autoViewSpecs(ensembles.map(e => e.id))) writeViewFeed(spec);

    // Registered views, newest first so a capped registry keeps the ones
    // people just subscribed to. Docs whose id does not match their own
    // filters are ignored: the id IS the hash of the filters, so a mismatch
    // means the doc cannot be what any subscriber's URL asked for.
    const registered = [...views].sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
    const kept = registered.slice(0, MAX_REGISTERED_VIEWS);
    if (registered.length > kept.length) {
      console.warn(`::warning::calendarViews: ${registered.length - kept.length} view(s) past the ${MAX_REGISTERED_VIEWS} cap were not built`);
    }
    let mismatched = 0;
    for (const doc of kept) {
      const spec = normalizeView({
        ensembleIds: Array.isArray(doc.ensembleIds) ? doc.ensembleIds : [],
        school: Boolean(doc.school),
        types: Array.isArray(doc.types) ? doc.types : [],
        // Absent stays absent: an unfiltered view must normalize to exactly
        // the object it did before this field existed, or its id stops
        // matching its own hash and the feed is dropped as mismatched.
        ...(doc.attendance === 'required' || doc.attendance === 'optional'
          ? { attendance: doc.attendance } : {}),
      });
      if (viewSlug(spec) !== doc.id) { mismatched++; continue; }
      writeViewFeed(spec);
    }
    if (mismatched) console.warn(`::warning::calendarViews: ignored ${mismatched} doc(s) whose id does not match their filters`);
    console.log(`Generated ${viewFeeds} filter-view feeds (${kept.length} registered)`);

    // ── Named bundle feeds (#calendar-bundles) ─────────────────────────
    // Curated calendars with a STABLE address whose membership is resolved
    // fresh here on every build — so an ensemble created next term joins the
    // bundle it matches without anyone re-subscribing. See
    // src/shared/calendarBundles.ts for why these exist alongside view feeds.
    const bundles = ORG.calendarBundles ?? [];
    const bundleIndex = [];
    for (const bundle of bundles) {
      const vevents = events
        .filter(e => eventMatchesBundle(e, bundle, ensembles))
        .map(e => buildVEVENT(e, lookups));
      for (const a of publishedAssignments) {
        if (assignmentMatchesBundle(a, bundle, ensembles)) vevents.push(icsAssignment(a, lookups, BRANDING));
      }
      writeFileSync(
        `dist/feeds/${bundleFeedFile(bundle)}`,
        wrapCalendar(`${ORG.ics.namePrefix} · ${bundle.name}`, bundle.description, vevents),
      );
      const members = bundleEnsembleIds(bundle, ensembles);
      bundleIndex.push({ slug: bundle.slug, name: bundle.name, file: bundleFeedFile(bundle), ensembleIds: members, events: vevents.length });
      console.log(`  bundle ${bundle.slug}: ${vevents.length} items${members.length ? ` from ${members.length} ensemble(s)` : ''}`);
    }
    if (bundles.length) console.log(`Generated ${bundles.length} named bundle feeds`);

    // ── Private lessons feed (#lessons-feed) ───────────────────────────
    // Unlisted and credential-gated: see the privacy note on getAccessToken.
    //
    // DISABLED — do not re-enable without reading this.
    //
    // GitHub Pages IS the workflow artifact: deploy.yml hands the whole
    // `dist/` tree to actions/upload-pages-artifact, and on a PUBLIC
    // repository (this one is) that artifact is downloadable by anyone from
    // the Actions tab. So a reader does not need the secret URL — they can
    // download the run and read both the lesson schedule AND the token,
    // which then works against the live site indefinitely. Rotating does not
    // help: the new token ships in the next hourly artifact.
    //
    // The unguessable-URL model therefore does not hold here, and the
    // director agreed to a much smaller exposure than this. Publishing is
    // off until the feed has a host that is not built from a public
    // artifact. Everything below is correct and stays for that day.
    const LESSONS_FEED_ENABLED = false;
    let lessonFeedBuilt = false;
    if (LESSONS_FEED_ENABLED && accessToken) {
      const secrets = await fetchOptionalCollection('feedSecrets');
      const token = secrets.find(d => d.id === 'lessons')?.token;
      if (typeof token === 'string' && /^[a-f0-9]{32,}$/.test(token)) {
        const lessons = await fetchOptionalCollection('lessons');
        // Names come from the PUBLIC projection — student names are public
        // (#privacy); the staff-only `students` collection is not touched.
        const studentName = id => students.find(s => s.id === id)?.name ?? 'Student';
        const vevents = lessons.map(l => icsLesson({
          id: l.id,
          date: l.date,
          startTime: l.startTime,
          endTime: l.endTime,
          studentName: studentName(l.studentId),
          teacherName: l.teacherName,
          teacherEmail: l.teacherEmail,
          instrument: l.instrument,
          location: l.location,
          status: l.status,
        }, BRANDING));
        writeFileSync(
          `dist/feeds/lessons-${token}.ics`,
          wrapCalendar(
            `${ORG.ics.namePrefix} · Lessons (private)`,
            'Private lesson schedule — anyone with this link can read it. Do not share.',
            vevents,
          ),
        );
        lessonFeedBuilt = true;
        // Deliberately does NOT log the token: workflow logs are public.
        console.log(`Generated the private lessons feed (${vevents.length} lessons)`);
      } else if (secrets.length > 0) {
        console.warn('::warning::feedSecrets/lessons has no valid token — skipping the private lessons feed');
      }
    }
    if (!lessonFeedBuilt) {
      console.log(LESSONS_FEED_ENABLED
        ? 'Skipped the private lessons feed (no credential or no token)'
        : 'Private lessons feed is DISABLED (public Actions artifact would expose it) — nothing written');
    }

    // Per-student feeds (#student-day). WHICH events and lessons belong to a
    // student is src/shared/studentDay.ts — the same module the student's own
    // page calls, so the calendar somebody subscribes to from that page holds
    // what the page showed them. This script used to carry a hand copy of that
    // logic ("plain node here, no src imports"), and the copy had drifted from
    // the page in three ways; do not write a fourth. Everything it reads is a
    // public projection (#privacy): studentsPublic, rosterOverridesPublic,
    // lessonsPublic, and the world-readable sign-up collections.
    //
    // A raw REST doc can lack `ensembleIds` altogether — a shape the app's
    // own hooks never hand the resolver — so it is filled in for the question
    // and the ORIGINAL doc is what gets written to the calendar.
    const dayRecords = {
      students,
      events: events.map(e => Array.isArray(e.ensembleIds) ? e : { ...e, ensembleIds: [] }),
      overrides,
      ensembles,
      forms: signupForms,
      bookings: slotBookings,
      // A student's own lesson rides in their own feed and nowhere else — no
      // all-events feed, no ensemble feed, no view or bundle (#applied).
      lessons: publicLessons,
    };
    const feedNow = Date.now();

    let studentFeeds = 0;
    let lessonEvents = 0;
    let refusedIds = 0;
    let movedNotices = 0;
    if (PUBLIC_STUDENT_INFO) {
      for (const stu of students) {
        if (stu.status === 'Graduated' || stu.status === 'Inactive') continue;
        // A feed file name is a public URL. Only a random auto-ID may be one,
        // never a name or a school ID (#student-ids). Count only: the id is
        // the thing a public log must not carry.
        if (!isAutoStudentId(stu.id)) { refusedIds++; continue; }
        // No date range: a subscribed calendar keeps its history.
        const day = studentDay(stu.id, { now: feedNow }, dayRecords);
        // Written in the order the events were fetched, as always, so a feed
        // whose contents did not change does not change.
        const mineIds = new Set(day.events.map(x => x.event.id));
        const mine = events.filter(e => mineIds.has(e.id));
        // A cancelled lesson is OMITTED here though the page shows it struck
        // through: several calendar apps ignore STATUS:CANCELLED on a
        // subscribed feed (#30), so "absent from the next build" is the only
        // cancellation a phone reliably honours. Same reasoning as staffFeed.ts.
        const myLessons = day.lessons.filter(l => l.status !== 'Cancelled');
        lessonEvents += myLessons.length;
        const vevents = [
          ...mine.map(e => buildVEVENT(e, lookups)),
          ...myLessons.map(l => icsLesson({ ...l, studentName: stu.name }, BRANDING)),
        ];
        const safeId = stu.id.replace(/[^a-z0-9-]/gi, '-');
        writeFileSync(
          `dist/feeds/student-${safeId}.ics`,
          wrapCalendar(`${stu.name} — ${ORG.ics.brand}`, `Personal schedule for ${stu.name}`, vevents),
        );
        studentFeeds++;
      }
      for (const mv of studentIdMoves) {
        if (!isAutoStudentId(mv.newId) || isAutoStudentId(mv.id)) continue;
        if (feedNow - Number(mv.movedAt) > MOVE_GRACE_DAYS * 86400000) continue;
        writeFileSync(
          `dist/feeds/student-${mv.id.replace(/[^a-z0-9-]/gi, '-')}.ics`,
          movedFeedIcs(mv.newId, ORG.publicUrl, BRANDING.uidDomain, new Date(feedNow)),
        );
        movedNotices++;
      }
    }
    if (refusedIds) console.warn(`::warning::${refusedIds} students have a non-random doc id; no feed written for them. Run Migrate student doc IDs.`);
    if (movedNotices) console.log(`Wrote ${movedNotices} "calendar moved" notices at old feed names`);
    console.log(PUBLIC_STUDENT_INFO
      ? `Generated ${studentFeeds} per-student feeds (${lessonEvents} private-lesson times included)`
      : 'Skipped per-student feeds (PUBLIC_STUDENT_INFO=false)');

    // Index file listing all feeds (handy for debugging)
    const index = {
      generated: new Date().toISOString(),
      feeds: [
        { name: 'All Events', file: 'all.ics' },
        { name: 'Schedule Changes Only', file: 'changes.ics' },
        ...ensembles.map(e => ({ name: e.name, ensembleId: e.id, file: `ensemble-${e.id.replace(/[^a-z0-9-]/gi, '-')}.ics` })),
      ],
      viewFeeds: [...seenViews].map(slug => ({ slug, file: `view-${slug}.ics` })),
      bundles: bundleIndex,
    };
    writeFileSync('dist/feeds/index.json', JSON.stringify(index, null, 2));

    console.log(`Generated ${ensembles.length + 1 + viewFeeds} ICS feeds in dist/feeds/`);
  } catch (err) {
    console.error('Feed generation failed:', err.message);
    process.exit(0); // non-fatal — a failed ICS gen shouldn't break the deploy
  }
})();
