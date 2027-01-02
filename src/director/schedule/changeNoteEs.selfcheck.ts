/**
 * The Spanish change note (#banner-drafter). Run:
 *   npx tsx --import ./scripts/vite-defines-shim.mjs src/director/schedule/changeNoteEs.selfcheck.ts
 *
 * Pins:
 *  1. A changed or cleared English note never keeps an old Spanish note —
 *     in `reconcileChangeNoteEs`, in "Back to normal" (`revertPlan`), and in
 *     the write paths that must call it (useEvents, the Event form, the Hub
 *     Calendar tool). A Spanish note saying the opposite of the English one is
 *     the worst outcome this feature has.
 *  2. Every public surface reads the note through `changeNoteFor`.
 *  3. The flag is false in every org config.
 * The function side (only the note is sent; not deployed) is pinned in
 * functions/src/bannerDrafter.selfcheck.ts.
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { changeNoteBesideStatus, changeNoteFor, noteAfterWord, noteAlone, reconcileChangeNoteEs } from '../../shared/changeNoteEs.ts';
import { revertPlan } from './changePlan.ts';
import type { CalendarEvent } from '../types.ts';
import { keepTimes } from '../utils.ts';
import { capDetails, eventDescription, googleDetails, GOOGLE_DETAILS_MAX } from '../../public/components/calendarText.ts';

const repo = resolve(import.meta.dirname, '../../..');
const read = (p: string) => readFileSync(join(repo, p), 'utf8');
let checks = 0;
function assert(cond: unknown, msg: string): void {
  checks++;
  if (!cond) throw new Error(`changeNoteEs self-check: ${msg}`);
}

// ── 1a. changeNoteFor ────────────────────────────────────────────────────
const withEs = { changeNote: 'Rehearsal cancelled', changeNoteEs: 'Ensayo cancelado' };
assert(changeNoteFor(withEs, 'es') === 'Ensayo cancelado', 'a Spanish reader gets the confirmed Spanish note');
assert(changeNoteFor(withEs, 'en') === 'Rehearsal cancelled', 'an English reader gets the English note');
assert(changeNoteFor({ changeNote: 'Moved' }, 'es') === 'Moved', 'no Spanish note: a Spanish reader gets the English, exactly');
assert(changeNoteFor({ changeNote: 'Moved', changeNoteEs: '   ' }, 'es') === 'Moved', 'a blank Spanish note is no note');
assert(changeNoteFor({ changeNoteEs: 'Huérfano' }, 'es') === undefined, 'Spanish without English never shows');
assert(changeNoteFor({}, 'en') === undefined, 'no note stays undefined');
// Beside a status: the bare word a cancel writes is not printed again; a reason is.
assert(changeNoteBesideStatus({ status: 'Cancelled', changeNote: 'Cancelled', changeNoteEs: 'Cancelado' }, 'es') === undefined, 'a cancelled row does not repeat "Cancelled", in either language');
assert(changeNoteBesideStatus({ status: 'Cancelled', changeNote: ' canceled. ' }, 'en') === undefined, 'nor a spelling of it');
assert(changeNoteBesideStatus({ status: 'Cancelled', changeNote: 'Cancelled: the hall flooded' }, 'en') === 'Cancelled: the hall flooded', 'a reason still prints');
assert(noteAfterWord('Cancelled') === '' && noteAfterWord() === '' && noteAfterWord('Cancelled: the hall flooded') === '\u00a0· The hall flooded' && noteAfterWord('Changed hall') === '\u00a0· Changed hall', 'after "Cancelled:" a note does not say the word again');
assert(changeNoteBesideStatus({ status: 'Scheduled', changeNote: 'Cancelled' }, 'en') === 'Cancelled', 'a live event keeps its note, whatever it says');
assert(changeNoteBesideStatus({ status: 'Cancelled', changeNote: 'Cancelled', changeNoteEs: 'Cancelado' }, 'en') === undefined && changeNoteFor({ changeNote: 'Cancelled' }, 'en') === 'Cancelled', 'the stored note is untouched');

// ── 1b. reconcileChangeNoteEs ────────────────────────────────────────────
const before = { changeNote: 'Cancelled', changeNoteEs: 'Cancelado' };
const clears = (patch: Record<string, unknown>, b?: typeof before | object) => {
  const out = reconcileChangeNoteEs(patch, b);
  return 'changeNoteEs' in out && out.changeNoteEs === undefined;
};
assert(clears({ changeNote: 'Moved to 3:30' }, before), 'a NEW English note with no Spanish clears the old Spanish');
assert(clears({ changeNote: '' }, before), 'clearing the English note clears the Spanish');
assert(clears({ changeNote: undefined }, before), 'an undefined English note (revert shape) clears the Spanish');
assert(clears({ changeNote: 'Moved' }, undefined), 'with the event unseen, any English change clears the Spanish');
assert(clears({ changeNote: '', changeNoteEs: 'Algo' }, before), 'Spanish riding with an EMPTY English note is cleared, not kept');
assert(clears({ changeNoteEs: '  ' }, before), 'an emptied Spanish box clears it');
assert(clears({ changeNoteEs: 'Cancelado' }, { changeNote: '' }), 'Spanish on an event with no English is refused');
{
  const out = reconcileChangeNoteEs({ changeNote: 'Moved', changeNoteEs: ' Trasladado ' }, before);
  assert(out.changeNoteEs === 'Trasladado', 'a Spanish note confirmed WITH the new English is kept (trimmed)');
}
{
  const out = reconcileChangeNoteEs({ changeNote: 'Cancelled ' }, before);
  assert(!('changeNoteEs' in out), 're-saving the same English note keeps its confirmed Spanish');
}
{
  const patch = { startTime: '15:00', rollTaken: {} };
  assert(reconcileChangeNoteEs(patch, before) === patch, 'a write that does not touch the note is returned untouched');
}
{
  const out = reconcileChangeNoteEs({ changeNote: 'Moved' }, { changeNote: 'Cancelled' });
  assert(!('changeNoteEs' in out), 'with no Spanish note to clear, a write gains no Spanish key (flag-off writes unchanged)');
}

// ── 1c. Back to normal ───────────────────────────────────────────────────
const ev = {
  id: 'x', type: 'Rehearsal', date: '2026-11-03', ensembleIds: ['so'], status: 'Cancelled',
  changeNote: 'Cancelled', changeNoteEs: 'Cancelado', changeFrom: { status: 'Scheduled' },
} as unknown as CalendarEvent;
for (const e of [ev, { ...ev, changeFrom: undefined } as CalendarEvent, undefined]) {
  const { fields } = revertPlan(e);
  assert('changeNoteEs' in fields && fields.changeNoteEs === undefined, 'revertPlan clears the Spanish note with the English one');
}

// ── 1d. The write paths call it ──────────────────────────────────────────
const useEvents = read('src/director/hooks/useEvents.ts');
const updateBody = useEvents.slice(useEvents.indexOf('async function updateEvent'), useEvents.indexOf('async function deleteEvent'));
assert(/reconcileChangeNoteEs\(data,/.test(updateBody), 'useEvents.updateEvent runs every patch through reconcileChangeNoteEs');
assert(/changeNoteEs = deleteField\(\)/.test(updateBody), 'useEvents.updateEvent turns a cleared Spanish note into deleteField()');
const revertBody = useEvents.slice(useEvents.indexOf('async function revertEvent'));
assert(/undefined \? deleteField\(\)/.test(revertBody), 'revertEvent maps revertPlan undefineds (changeNoteEs included) to deleteField()');

const form = read('src/director/schedule/EventForm.tsx');
assert(/onChange=\{e => setChangeNote\(e\.target\.value\)\}/.test(form), 'the Event form edits the English note through setChangeNote');
assert(/changeNote: v, changeNoteEs: ''/.test(form), 'editing the English note empties the Spanish box');
assert(/if \(!bannerDrafterOn\(\)\) delete data\.changeNoteEs/.test(form), 'with the drafter off the Event form never writes changeNoteEs');

const swap = read('src/director/schedule/ScheduleSwapView.tsx');
assert(/spanish\[id\]\?\.en === en/.test(swap), 'the review sheet only offers Spanish written for the CURRENT English note');
assert(/if \(!drafter\) return undefined;/.test(swap), 'with the drafter off the review sheet passes no Spanish');

const tool = read('scripts/hub-calendar.mjs');
const stageBody = tool.slice(tool.indexOf('function stage('), tool.indexOf('async function dayContext'));
assert(/app\.reconcileChangeNoteEs\(/.test(stageBody), 'the Hub Calendar tool reconciles every staged event write');

// ── 2. Every public surface goes through changeNoteFor ───────────────────
function walk(dir: string): string[] {
  return readdirSync(join(repo, dir)).flatMap(n => {
    const p = `${dir}/${n}`;
    return statSync(join(repo, p)).isDirectory() ? walk(p) : /\.tsx?$/.test(n) && !n.includes('selfcheck') ? [p] : [];
  });
}
// Calendar files stay English on purpose (subscribers' .ics), so the one
// public component that builds an .ics description is not a reading surface.
const ICS_BUILDERS = new Set(['src/public/components/AddToCalendar.tsx']);
const rendered: string[] = [];
for (const p of walk('src/public')) {
  if (ICS_BUILDERS.has(p)) continue;
  const src = read(p);
  // A note RENDERED raw: {e.changeNote} or ${e.changeNote}. Truthiness checks
  // (`e.changeNote ?`, `&& e.changeNote`, `!e.changeNote`) are fine.
  if (/[{$]\{?\s*[\w.]+\.changeNote\s*\}/.test(src)) rendered.push(p);
}
assert(rendered.length === 0, `public file(s) render changeNote without changeNoteFor: ${rendered.join(', ')}`);
for (const p of [
  'src/public/PublicHome.tsx', 'src/public/PublicEvent.tsx', 'src/public/components/GlobalAlerts.tsx',
  'src/public/components/EnsembleAlerts.tsx', 'src/public/components/PubEventCard.tsx',
]) {
  assert(/changeNoteFor\(|changeNoteBesideStatus\(/.test(read(p)), `${p} shows a change note and must read it through changeNoteFor`);
}
// A row that already says Cancelled does not repeat the note a cancel writes
// ("Cancelled"), on the three surfaces that print the status beside the note.
for (const p of ['src/public/components/GlobalAlerts.tsx', 'src/public/components/EnsembleAlerts.tsx', 'src/public/components/PubEventCard.tsx']) {
  assert(read(p).includes('changeNoteBesideStatus(e, formatLang())'), `${p} prints the note beside the status through changeNoteBesideStatus`);
}

// ── 3. Off everywhere ────────────────────────────────────────────────────
for (const f of readdirSync(join(repo, 'config/orgs')).filter(n => n.endsWith('.json'))) {
  const org = JSON.parse(read(`config/orgs/${f}`));
  assert(org.features?.bannerDrafter === false, `config/orgs/${f}: features.bannerDrafter must be false until docs/banner-drafter.md is followed`);
  // Pinned here, not in functions/src/googleBinding.selfcheck.ts: any edit under
  // functions/ redeploys the school's Cloud Functions (deploy-functions.yml).
  // The server step is bindGoogle: the school's index.ts, or personnelIndex.ts
  // for a personnel org that deploys its own functions (firebase.<org>.json,
  // today AISO). The demo sites deploy no functions. The standalone reader
  // deploys its own entry (readerIndex.ts, functions/build-org.mjs), which has
  // no bindGoogle.
  const name = f.replace(/\.json$/, '');
  const entry = org.features?.standalone === true ? 'functions/src/readerIndex.ts' : 'functions/src/personnelIndex.ts';
  const hasServerStep = f === 'nwsa.json'
    || (existsSync(join(repo, `firebase.${name}.json`)) && existsSync(join(repo, entry)) && /export \{ bindGoogle \}/.test(read(entry)));
  assert(org.features?.googleConfirm === hasServerStep, `config/orgs/${f}: features.googleConfirm is true only where the server step exists (NWSA, and a personnel org that deploys bindGoogle)`);
}

// Add to my calendar: the Google link carries the reader's note; the .ics
// file keeps the stored English one (every .ics the Hub writes is English).
// Google's notes ride in the link, so long ones stop and point to the Hub.
{
  const ev = { id: 'e1', date: '2026-12-15', type: 'Rehearsal', ensembleIds: [], changeNote: 'Moved to 4 PM', changeNoteEs: 'Cambiado a las 4 PM', notes: 'Bring a stand.' } as unknown as CalendarEvent;
  const link = 'https://hub.test/event/e1';
  const es = googleDetails(ev, 'es', link);
  assert(es.includes('Cambiado a las 4 PM') && !es.includes('Moved to 4 PM') && es.includes('Bring a stand.'), 'Google notes for a Spanish reader carry the Spanish change note');
  assert(googleDetails(ev, 'en', link).includes('Moved to 4 PM'), 'Google notes for an English reader carry the English note');
  assert(googleDetails({ ...ev, changeNoteEs: undefined }, 'es', link).includes('Moved to 4 PM'), 'with no confirmed Spanish note, the English one');
  assert(eventDescription(ev).includes('Moved to 4 PM') && !eventDescription(ev).includes('Cambiado'), 'the .ics notes keep the English note');
  assert(googleDetails(ev, 'es', link) === eventDescription(ev, 'Cambiado a las 4 PM'), 'one list of lines for both');
  const long = { ...ev, notes: 'word '.repeat(1000) } as CalendarEvent;
  const capped = googleDetails(long, 'en', link);
  assert(capped.length <= GOOGLE_DETAILS_MAX && capped.endsWith(link) && capped.includes('Moved to 4 PM'), `long Google notes stop at ${GOOGLE_DETAILS_MAX} characters and end with the event's link`);
  assert(/word…\n\nThe rest is on the Hub: /.test(capped), 'a cut ends on a whole word');
  assert(capDetails('short', link) === 'short', 'short notes are left whole');
  {
    // An emoji straddling the cut, in one unbroken run (no word end to fall
    // back on): its high half must not be left behind on its own.
    const tail = `…\n\nThe rest is on the Hub: ${link}`;
    const room = 60 - tail.length;
    const out = capDetails('a'.repeat(room - 1) + '🎻' + 'b'.repeat(100), link, 60);
    const body = out.slice(0, out.length - tail.length);
    assert(body === 'a'.repeat(room - 1) && !/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/.test(out),
      'a cut through an emoji drops its lone high half');
    const whole = capDetails('a'.repeat(room - 2) + '🎻' + 'b'.repeat(100), link, 60);
    assert(whole.startsWith('a'.repeat(room - 2) + '🎻'), 'an emoji that fits is kept whole');
  }
  assert(capDetails('x'.repeat(GOOGLE_DETAILS_MAX), link) === 'x'.repeat(GOOGLE_DETAILS_MAX), 'notes exactly at the limit are left whole');
  const atc = read('src/public/components/AddToCalendar.tsx');
  assert(/const description = eventDescription\(event\);/.test(atc), 'the .ics file is written from eventDescription with the stored note');
  assert(/const description = googleDetails\(event, formatLang\(\), link\);/.test(atc), 'the Google link is written from googleDetails in the reader\'s language');
}

// Both sites say the word once, in either language, and a time keeps its AM or PM in both.
assert(noteAlone('Cancelada: el salón se inundó') === 'El salón se inundó' && noteAlone('Cancelado') === '' && noteAlone('Cancelled: the hall flooded') === 'The hall flooded',
  'the word already on the row is not said again, in English or Spanish');
assert(keepTimes('Sale a las 6:00 p.m. · Patio') === 'Sale a las 6:00\u00a0p.m.\u00a0· Patio' && keepTimes('6:00 PM · Hall') === '6:00\u00a0PM\u00a0· Hall',
  'a time keeps its AM or PM and a line never starts with the dot, in both languages');

assert(noteAlone('Cancelled: brass and percussion', true) === 'Cancelled: brass and percussion' && noteAlone('Cancelado', true) === 'Cancelado' && noteAlone('Changed: now 3:30', true) === 'Now 3:30' && noteAfterWord('Cancelled', true) === '\u00a0· Cancelled',
  'on a call that is still on, a note that says Cancelled keeps the word');
assert(keepTimes('Mon, Mar 3 · 3:00 PM – 3:20 PM (20 min)') === 'Mon, Mar 3\u00a0· 3:00\u00a0PM – 3:20\u00a0PM (20\u00a0min)', 'a length in minutes stays whole');

console.log(`changeNoteEs self-check: ok (${checks} checks)`);
