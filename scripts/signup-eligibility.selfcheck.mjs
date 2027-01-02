#!/usr/bin/env node
/**
 * Self-check for the shared sign-up model (#signups):
 *   src/shared/instrumentFamily.ts  — instrument → family
 *   src/shared/signupEligibility.ts — who a sign-up is for, and when it's open
 *
 * These two decide which students ever SEE a sign-up. If eligibility drifts,
 * a director opens "Camerata strings" and half the section never hears about
 * it — a silent failure nobody notices until the deadline has passed.
 * Run: node scripts/signup-eligibility.selfcheck.mjs
 */
import { instrumentFamily } from '../src/shared/instrumentFamily.ts';
import {
  audienceLabel, eligibleForSignup, eligibleForSignupPicker, signupClosedReason,
  signupIsOpen, signupIsPublished, signupShowsInAlerts, signupShowsInIndex,
} from '../src/shared/signupEligibility.ts';

function assert(cond, msg) {
  if (!cond) { console.error('FAIL:', msg); process.exit(1); }
}

// ── Instrument families ────────────────────────────────────────────
assert(instrumentFamily('Violin') === 'strings', 'violin is a string');
assert(instrumentFamily('Violin II') === 'strings', 'violin II is a string');
assert(instrumentFamily('Viola') === 'strings', 'viola is a string');
assert(instrumentFamily('Cello') === 'strings', 'cello is a string');
assert(instrumentFamily('Double Bass') === 'strings', 'double bass is a string');
assert(instrumentFamily('Bass') === 'strings', 'a bare "Bass" is the string bass');
// Harp is a string instrument even though score order prints it above the
// section — a director asking for "strings" means the harpist too.
assert(instrumentFamily('Harp') === 'strings', 'harp counts as a string');
assert(instrumentFamily('Pedal Harp') === 'strings', 'pedal harp counts as a string');
assert(instrumentFamily('harp') === 'strings', 'harp matching is case-insensitive');
assert(instrumentFamily('Harpsichord') === 'rhythm', 'a harpsichord is not a harp');
assert(instrumentFamily('Bass Guitar') === 'rhythm', 'bass guitar is rhythm, not strings');
assert(instrumentFamily('Flute') === 'woodwind', 'flute is a woodwind');
assert(instrumentFamily('Bass Clarinet') === 'woodwind', 'bass clarinet is a woodwind');
assert(instrumentFamily('Alto Sax') === 'woodwind', 'sax sits with the woodwinds');
assert(instrumentFamily('Trumpet') === 'brass', 'trumpet is brass');
assert(instrumentFamily('Bass Trombone') === 'brass', 'bass trombone is brass');
assert(instrumentFamily('Timpani') === 'percussion', 'timpani is percussion');
assert(instrumentFamily('Piano') === 'rhythm', 'piano is keys/rhythm');
assert(instrumentFamily(undefined) === null, 'no instrument has no family');
assert(instrumentFamily('Theremin') === null, 'an unknown instrument has no family');

// ── Eligibility ────────────────────────────────────────────────────
const cam = (instrument, extra = {}) =>
  ({ ensembleIds: ['camerata'], instrument, status: 'Active', ...extra });

const stringsInCamerata = { ensembleIds: ['camerata'], families: ['strings'] };
const everyone = { ensembleIds: [], families: [] };

assert(eligibleForSignup(cam('Violin'), stringsInCamerata), 'a Camerata violinist is in');
assert(eligibleForSignup(cam('Cello'), stringsInCamerata), 'a Camerata cellist is in');
assert(eligibleForSignup(cam('Harp'), stringsInCamerata), 'a Camerata harpist is in');
assert(!eligibleForSignup(cam('Flute'), stringsInCamerata), 'a Camerata flute is not a string');
assert(
  !eligibleForSignup({ ensembleIds: ['symphony'], instrument: 'Violin', status: 'Active' }, stringsInCamerata),
  'a violinist in another ensemble is out',
);
assert(
  !eligibleForSignup(cam('Violin', { status: 'Graduated' }), stringsInCamerata),
  'only Active students are targeted',
);
assert(
  !eligibleForSignup(cam(''), stringsInCamerata),
  'a blank instrument fails CLOSED — never shown to everyone by accident',
);
assert(eligibleForSignup(cam(''), everyone), 'an empty audience still reaches everyone');
assert(
  eligibleForSignup({ ensembleIds: ['camerata', 'symphony'], instrument: 'Viola', status: 'Active' }, stringsInCamerata),
  'membership in one targeted ensemble is enough',
);
// Ensembles and families are ANDed, not ORed.
assert(
  !eligibleForSignup({ ensembleIds: ['symphony'], instrument: 'Cello', status: 'Active' },
    { ensembleIds: ['camerata'], families: ['strings'] }),
  'ensemble AND family must both match',
);

// ── Labels ─────────────────────────────────────────────────────────
const name = id => ({ camerata: 'Camerata' }[id] ?? '');
const fam = f => ({ strings: 'Strings' }[f] ?? f);
assert(
  audienceLabel(stringsInCamerata, name, fam) === 'Camerata · Strings',
  'audience reads as "Camerata · Strings"',
);
assert(
  audienceLabel(everyone, name, fam) === 'Everyone in the program',
  'an empty audience says so in words',
);

// ── Specific students mode ─────────────────────────────────────────
const inviteOnly = { mode: 'students', ensembleIds: [], families: [], studentIds: ['s1', 's2'] };
assert(
  eligibleForSignup({ id: 's1', status: 'Active' }, inviteOnly),
  'an invited student is in',
);
assert(
  !eligibleForSignup({ id: 's3', status: 'Active' }, inviteOnly),
  'a student not on the invite list is out',
);
assert(
  audienceLabel(inviteOnly, name, fam) === '2 specific students',
  'invite list reads as a count',
);
assert(
  eligibleForSignupPicker({ id: 's3', status: 'Active' }, { audienceMode: 'students' }),
  'public picker shows full roster for invite-only (rules enforce submit)',
);
assert(
  !eligibleForSignupPicker({ id: 's3', status: 'Graduated' }, { audienceMode: 'students' }),
  'public picker still skips non-active students',
);
assert(!signupShowsInAlerts({ audienceMode: 'students' }), 'invite-only sign-ups skip home alerts');
assert(signupShowsInAlerts({ audienceMode: 'groups' }), 'group sign-ups still alert');
assert(signupShowsInAlerts({}), 'default group sign-ups still alert');
assert(!signupShowsInIndex({ audienceMode: 'students' }), 'invite-only stays off the /signups index too');

// ── Anyone-with-the-link mode ──────────────────────────────────────
// The form IS the intake: nobody is targeted, nobody is waiting, and there is
// no name to pick. If any of these start returning true, the director's
// screen invents a denominator ("3 of 0 responded") and the public page goes
// back to demanding a roster name from someone who has no roster record.
const anyone = { mode: 'open', ensembleIds: [], families: [] };
assert(
  !eligibleForSignup({ id: 's1', ensembleIds: ['camerata'], instrument: 'Violin', status: 'Active' }, anyone),
  'an open sign-up targets nobody on the roster — not even everyone',
);
assert(
  !eligibleForSignupPicker({ id: 's1', status: 'Active' }, { audienceMode: 'open' }),
  'an open sign-up has no name picker at all',
);
assert(
  audienceLabel(anyone, name, fam) === 'Anyone with the link',
  'an open audience says so in words',
);
assert(!signupShowsInAlerts({ audienceMode: 'open' }), 'open sign-ups stay off the Hub home page');
// ...but they must be reachable from the Sign-ups menu. Off the alert strip
// AND off the index is how an open sign-up ended up living at its own URL and
// nowhere else, which is the bug this pair of asserts exists to prevent.
assert(signupShowsInIndex({ audienceMode: 'open' }), 'open sign-ups DO list on the /signups index');
assert(signupShowsInIndex({ audienceMode: 'groups' }), 'group sign-ups list on the index');
assert(signupShowsInIndex({}), 'a sign-up with no audienceMode lists on the index');
// An open sign-up that still carries ensembleIds (a director switched the
// mode after picking groups) must not float into "For you" on that index.
assert(
  !eligibleForSignup({ id: 's1', ensembleIds: ['camerata'], instrument: 'Violin', status: 'Active' },
    { mode: 'open', ensembleIds: ['camerata'], families: [] }),
  'open mode beats leftover ensembleIds — nobody is "for you"',
);

// ── Open / closed ──────────────────────────────────────────────────
const TODAY = '2026-08-20';
const NOW = Date.parse('2026-08-20T12:00:00Z');

assert(signupIsPublished({}, NOW), 'no publishAt = live');
assert(!signupIsPublished({ publishAt: NOW + 60_000 }, NOW), 'a future publishAt is not live yet');
assert(signupIsOpen({ deadline: '2026-08-21' }, TODAY, NOW), 'open before the deadline');
assert(signupIsOpen({ deadline: TODAY }, TODAY, NOW), 'the deadline day itself still counts');
assert(!signupIsOpen({ deadline: '2026-08-19' }, TODAY, NOW), 'closed after the deadline');
assert(!signupIsOpen({ closed: true }, TODAY, NOW), 'closed by hand beats an open deadline');
assert(signupIsOpen({}, TODAY, NOW), 'no deadline = open until closed by hand');
assert(signupClosedReason({ deadline: '2026-08-19' }, TODAY, NOW) === 'deadline', 'deadline reason');
assert(signupClosedReason({ closed: true }, TODAY, NOW) === 'closed', 'closed-by-hand reason');
assert(signupClosedReason({ deadline: '2026-08-21' }, TODAY, NOW) === null, 'no reason while open');

// High school only (#sign-pdf): a district field-trip form skips the college
// students in a mixed ensemble — on the waiting list AND in the name picker.
const symHs = { ensembleIds: ['symphony'], families: [], highSchoolOnly: true };
const sym = (grade) => ({ ensembleIds: ['symphony'], instrument: 'Violin', status: 'Active', grade });
assert(eligibleForSignup(sym('11th'), symHs), 'a high schooler is in');
assert(!eligibleForSignup(sym('College Freshman'), symHs), 'a college freshman is out');
assert(!eligibleForSignup(sym('College'), symHs), 'a bare "College" grade is out');
assert(eligibleForSignup(sym(undefined), symHs), 'a blank grade stays in (never hide a student from a form they need)');
assert(eligibleForSignup(sym('College Senior'), { ...symHs, highSchoolOnly: false }), 'off by default');
assert(!eligibleForSignupPicker(sym('College Junior'), { ensembleIds: ['symphony'], highSchoolOnly: true }), 'the picker agrees');

// A personnel org's forms (INFO-06). Players are not students and no roster is
// published for them to pick a name from, so the editor there starts every
// form as anyone-with-the-link, offers no pick-your-name audience and no
// permission slip (its signed PDF is filed under a student), and says plainly
// that an older pick-your-name form reaches no player.
{
  const { readFileSync } = await import('node:fs');
  const view = readFileSync(new URL('../src/director/signups/SignupsView.tsx', import.meta.url), 'utf8');
  assert(view.includes("...(__ORG_PERSONNEL__ || kind === 'open' ? { audienceMode: 'open' as const } : {})")
    && view.includes("{ ...registrationDraft(today), formKind: kind, ...(__ORG_PERSONNEL__ ? { audienceMode: 'open' as const } : {}) }"),
  'a personnel build starts every new form as anyone-with-the-link');
  assert(view.includes('{__ORG_PERSONNEL__ ? null : <div className="dir-checkbox-group" style={{ marginBottom: 10 }}>'),
    'a personnel build offers no pick-your-name audience');
  assert((view.match(/FORM_KINDS\.map/g) ?? []).length === 1 && view.includes('{!__ORG_PERSONNEL__ && picking && (')
    && view.includes("{(__ORG_PERSONNEL__ ? FORM_KINDS.filter(k => k !== 'permission') : FORM_KINDS).map("),
    'a personnel build offers no permission slip: it has no first question, and the kind select leaves it out');
  // There the kind select is the one place a kind is chosen, so it gives a new
  // registration its words to sign, and never touches typed ones. Run as written.
  const body = view.match(/function pickKind\(kind: FormKind\) \{\n([\s\S]*?)\n {2}\}\n/)?.[1];
  assert(body && view.includes("onClick={() => newForm('signup')}"), 'a personnel build\'s New form opens the editor at once');
  const pick = (draft, kind, isNew = true) => {
    new Function('kind', 'isNew', 'setDraft', 'registrationDraft', 'todayStr', body)(kind, isNew, f => { draft = f(draft); }, () => ({ signatureStatement: 'start' }), () => '');
    return draft.signatureStatement;
  };
  assert(pick({}, 'registration') === 'start' && pick({ signatureStatement: 'start' }, 'open') === undefined,
    'a new registration starts with words to sign, and another kind takes them out again');
  assert(pick({ signatureStatement: 'mine' }, 'registration') === 'mine' && pick({ signatureStatement: 'mine' }, 'open') === 'mine',
    'choosing a kind never touches typed words');
  assert(pick({}, 'registration', false) === undefined && pick({ signatureStatement: 'start' }, 'open', false) === 'start',
    'on a form already made, the kind is a label and nothing else');
  assert(view.includes("onClick={() => setAudienceMode('open')}") && view.includes('No player can fill this form in'),
    'an older pick-your-name form says no player can fill it in, and offers the switch');
  assert(view.includes("__ORG_PERSONNEL__ ? 'Players see this name on the form.' : <>")
    && view.includes("{__ORG_PERSONNEL__ ? 'Email' : 'Student email'}")
    && view.includes("? 'Chaperones see who turned it in and who hasn’t.'")
    && view.includes('Players also find it on their own page while it is open'),
    'a personnel build\'s form editor says players, not students, and offers no time slots or permission slips in its help');
}

console.log('signup eligibility self-check OK');
