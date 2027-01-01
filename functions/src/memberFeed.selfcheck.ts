/**
 * The synced calendar (#member-calendar, memberFeed.ts). Run:
 *   npx tsx --import ./scripts/vite-defines-shim.mjs functions/src/memberFeed.selfcheck.ts
 *
 * On a stand-in Firestore: who gets a calendar and who gets nothing (one
 * refusal for all), that a player's calendar holds their own calls and nobody
 * else's, that staff and "the whole calendar" hold every service, that a reset
 * stops the old link, and that a rehearsal carries its music in order. Then
 * the wiring: no rule opens the links, and nothing logs one.
 */
import { readFileSync } from 'node:fs';
import type { Firestore } from 'firebase-admin/firestore';
// The feed runs in a personnel bundle, whose entries carry the whole card
// (#personnel-ics), so the module is loaded with the define on.
import type * as Feed from './memberFeed.ts';
import type { CalendarEvent } from '../../src/director/types.ts';
(globalThis as { __ORG_PERSONNEL__?: boolean }).__ORG_PERSONNEL__ = true;
const { callsOf, linkFor, linkId, parsePath, programOf, readSeason, serveMemberFeed, viewOnlyEntry } = await import('./memberFeed.ts') as typeof Feed;

let failures = 0;
const check = (c: unknown, m: string) => { if (!c) { failures++; console.error(`  ✗ ${m}`); } };

type Doc = Record<string, unknown>;
const TODAY = '2027-03-01';
const store: Record<string, Doc> = {
  'directors/flute@example.com': { roles: ['member'], personnelId: 'p1' },
  'directors/horn@example.com': { roles: ['member'], personnelId: 'p2' },
  'directors/new@example.com': { roles: ['member'], personnelId: 'p3' },
  'directors/gone@example.com': { roles: ['member'], personnelId: 'p4' },
  'directors/norow@example.com': { roles: ['member'], personnelId: 'p9' },
  'directors/office@example.com': { roles: ['director'] },
  'personnel/p1': { status: 'Contracted' }, 'personnel/p2': { status: 'Contracted' }, 'personnel/p3': { status: 'Contracted' },
  'personnel/p4': { status: 'Inactive' },
  'ensembles/orch': { name: 'Orchestra' }, 'ensembles/winds': { name: 'Wind Quintet' },
  'events/r0': { type: 'Rehearsal', title: 'Last week', date: '2027-02-20', startTime: '19:00', ensembleIds: ['orch'] },
  'events/r1': { type: 'Rehearsal', title: 'First rehearsal', date: '2027-03-10', startTime: '19:00', endTime: '21:30', ensembleIds: ['orch'], callTime: '18:30', dress: 'Street clothes', notes: 'Park in Lot B', links: [{ label: 'The concert', url: '/event/c1' }] },
  'events/q1': { type: 'Concert', title: 'Quintet concert', date: '2027-03-12', startTime: '19:00', ensembleIds: ['winds'], pieceIds: ['quintet'] },
  'events/r2': { type: 'Rehearsal', title: 'Dress', date: '2027-03-13', startTime: '10:00', ensembleIds: ['orch'], pieceIds: ['dvorak', 'brahms'], status: 'Cancelled' },
  'events/c1': { type: 'Concert', title: 'Spring concert', date: '2027-03-14', startTime: '19:30', ensembleIds: ['orch'], pieceIds: ['brahms', 'dvorak'], pieceMovements: { dvorak: [1] } },
  'events/old': { type: 'Concert', title: 'Long ago', date: '2026-01-01', ensembleIds: ['orch'] },
  'repertoire/brahms': { title: 'Tragic Overture', composer: 'Brahms' },
  'repertoire/dvorak': { title: 'Symphony No. 8', composer: 'Dvořák', movements: [{ title: 'I. Allegro' }, { title: 'II. Adagio' }, null] },
  'repertoire/quintet': { title: 'Quintet', composer: 'Nielsen' },
  'repertoire/tacet': { title: 'Tacet', tacet: true, eventIds: ['c1'] },
  'contracts/a': { personnelId: 'p1', status: 'Signed', eventIds: ['c1'], ensembleIds: ['orch'], startDate: '2027-02-01' },
  'contracts/b': { personnelId: 'p2', status: 'Sent', eventIds: ['q1'], ensembleIds: ['winds'] },
  'contracts/d': { personnelId: 'p2', status: 'Draft', eventIds: ['c1'], ensembleIds: ['orch'] },
};
const snap = (path: string) => ({
  id: path.split('/')[1], exists: path in store, data: () => store[path], get: (k: string) => store[path]?.[k],
});
const list = (col: string, tests: [string, string, unknown][] = []) => ({
  where: (k: string, op: string, v: unknown) => list(col, [...tests, [k, op, v]]),
  get: async () => ({ docs: Object.keys(store).filter(p => p.startsWith(`${col}/`)).map(snap).filter(d => tests.every(([k, op, v]) => {
    const x = d.get(k) as string;
    return op === '==' ? x === v : op === '>=' ? x >= (v as string) : x <= (v as string);
  })) }),
});
const db = {
  doc: (path: string) => ({ path, get: async () => snap(path) }),
  collection: (col: string) => list(col),
  runTransaction: async (fn: (tx: unknown) => Promise<unknown>) => fn({
    get: async (r: { path: string }) => snap(r.path), set: (r: { path: string }, d: Doc) => { store[r.path] = d; },
  }),
} as unknown as Firestore;
// The real season read, without the ten minutes it is kept for.
const ask = (path: string) => serveMemberFeed(db, path, TODAY, readSeason);
const titles = (ics: string | null) => [...(ics ?? '').matchAll(/SUMMARY:(.*)\r\n/g)].map(m => m[1]).join(' | ');

// ── The link ──
const flute = await linkFor(db, 'flute@example.com', false);
check(/^[0-9a-f]{32}\/[0-9a-f]{32}$/.test(flute) && !flute.includes('flute'), 'a link is a hash and a token, with no address in it');
check(await linkFor(db, 'flute@example.com', false) === flute, 'asking again gives the same link, so a second phone syncs the same calendar');
check(parsePath(`/${flute}/calls.ics`)?.which === 'calls' && parsePath(`/${flute}/all.ics`)?.which === 'all', 'both calendars are read from the path');
for (const bad of ['', '/', `/${flute}`, `/${flute}/notes.ics`, `/${flute}/calls.ics/x`, `/${flute}/calls`, `/../${flute}/calls.ics`]) check(parsePath(bad) === null, `not a link: ${bad.length} characters`);

// ── Whose calls ──
const mine = await ask(`/${flute}/calls.ics`);
check(titles(mine) === 'Last week | First rehearsal | [CANCELLED] Dress | Spring concert', `a player gets the calls that call them, a cancelled one marked, by date (got ${titles(mine)})`);
const horn = await linkFor(db, 'horn@example.com', false);
check(titles(await ask(`/${horn}/calls.ics`)) === 'Quintet concert', 'another player gets only theirs, and a Draft contract calls nobody');
const everything = 'Last week | First rehearsal | Quintet concert | [CANCELLED] Dress | Spring concert';
check(titles(await ask(`/${horn}/all.ics`)) === everything, 'the whole calendar holds every service, inside its window');
const fresh = await linkFor(db, 'new@example.com', false);
const none = await ask(`/${fresh}/calls.ics`);
check(none?.startsWith('BEGIN:VCALENDAR') && none.endsWith('END:VCALENDAR') && titles(none) === '', 'a player with no calls yet gets an empty calendar, not a refusal');
const office = await linkFor(db, 'office@example.com', false);
check(titles(await ask(`/${office}/calls.ics`)) === everything && titles(await ask(`/${office}/all.ics`)) === everything, 'staff get every service on either link');
check(mine?.split('REFRESH-INTERVAL;VALUE=DURATION:PT1H').length === 2, 'the calendar asks, once, to be looked at every hour');

// ── The music, in order ──
{
  const season = await readSeason(db, TODAY);
  const program = (which: 'calls' | 'all', events: CalendarEvent[], id: string) =>
    programOf(season, events, which, events.find(e => e.id === id)!).pieces.map(p => [p.title, ...(p.movements ?? [])].join('/')).join(' | ');
  const calls = callsOf('p1', Object.values(store).filter(d => d.personnelId === 'p1'), season.events, TODAY);
  check(program('calls', calls, 'r2') === 'Symphony No. 8/I. Allegro/II. Adagio | Tragic Overture', 'a rehearsal with its own program keeps its own order');
  check(program('calls', calls, 'r1') === 'Tragic Overture | Symphony No. 8/II. Adagio', 'one without takes the concert\'s, with the movements that concert plays, and no tacet card');
  check(program('all', season.events, 'r1') === 'Tragic Overture | Symphony No. 8/II. Adagio', 'on the whole calendar a rehearsal takes its own orchestra\'s concert, not another group\'s sooner one');
  // What a calendar app is sent, unfolded (#personnel-ics writes the words).
  const said = (title: string) => (mine ?? '').replace(/\r\n /g, '').split('BEGIN:VEVENT').find(v => v.includes(`SUMMARY:${title}\r\n`)) ?? '';
  check(said('First rehearsal').includes('To rehearse\\, from the Spring concert program:\\n1. Tragic Overture\\, Brahms\\n2. Symphony No. 8\\, Dvořák\\n   • II. Adagio'), 'a borrowed program says which concert it is from');
  check(said('[CANCELLED] Dress').includes('Rehearsal order:\\n1. Symphony No. 8'), 'a rehearsal\'s own program is its rehearsal order');
  check(said('First rehearsal').includes('Lot B') && said('First rehearsal').includes('Call time: 6:30 PM') && said('First rehearsal').includes('Dress: Street clothes') && said('First rehearsal').includes('https://') , 'the notes, the call time, the dress and a link that opens are in the entry');
}

// ── Refused, all alike ──
const refused: [string, string][] = [
  [`/${flute.slice(0, 33)}${'0'.repeat(32)}/calls.ics`, 'a wrong token'],
  [`/${linkId('nobody@example.com')}/${flute.slice(33)}/calls.ics`, 'no such link'],
  [`/${linkId('horn@example.com')}/${flute.slice(33)}/calls.ics`, 'one player\'s token on another\'s link'],
];
for (const who of ['gone', 'norow']) refused.push([`/${await linkFor(db, `${who}@example.com`, false)}/all.ics`, `an archived player, or one with no roster row (${who})`]);
for (const [path, why] of refused) check(await ask(path) === null, `refused: ${why}`);
const next = await linkFor(db, 'flute@example.com', true);
check(next !== flute && await ask(`/${flute}/calls.ics`) === null && await ask(`/${next}/calls.ics`) !== null, 'a reset stops the old link at once and the new one works');
delete store['directors/horn@example.com'];
check(await ask(`/${horn}/calls.ics`) === null && await ask(`/${horn}/all.ics`) === null, 'a person taken off the list gets nothing on the next request');

// ── The wiring ──
const text = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');
const index = text('./personnelIndex.ts');
const fn = index.slice(index.indexOf('export const memberCalendar'), index.indexOf('export const memberPart'));
check((fn.match(/console\./g) ?? []).length === 2 && !/console\.\w+\([^)]*(path|link|token|email|body)/i.test(fn) && !/console\./.test(text('./memberFeed.ts')),
  'neither file logs a link, a token or an address');
check(/await signedInMember\(idToken\)/.test(fn) && /staff\?\.director && !isMemberEntry\(staff\.director\)/.test(fn) && /await ended\(personnelId\)/.test(fn),
  'a link is made for a player on the roster or for staff, and nobody else');
for (const f of ['../../firestore.rules', '../../firestore.aiso.rules']) check(!text(f).includes('calendarLinks'), `${f}: no rule opens the links, so no browser reads one`);

// The Executive Director only looks (#executive-view): making or resetting a link is a write, so it is refused first.
check(viewOnlyEntry({ roles: ['executive'] }) && viewOnlyEntry({ role: 'executive' }) && viewOnlyEntry({ roles: ['executive', 'executive', 'else'] }) && !viewOnlyEntry({ roles: ['executive', 'personnel'] }) && !viewOnlyEntry({ roles: ['director'] })
  && !viewOnlyEntry({ roles: ['member'] }) && !viewOnlyEntry({}) && !viewOnlyEntry({ role: 'director' }), 'view only is the Executive Director alone');
check(/const LEVELS = (\[[^\]]+\])/.exec(text('./memberFeed.ts'))?.[1] === /intersection\((\[[^\]]+\])/.exec(text('../../scripts/gate-rules.mjs'))?.[1], 'the function and the rules know the same levels');
{
  const all = readFileSync(new URL('./personnelIndex.ts', import.meta.url), 'utf8');
  const fn = all.slice(all.indexOf('export const memberCalendar'), all.indexOf('export const memberPart'));
  check(fn.indexOf('viewOnlyEntry(staff.director)) { refuse(403') > 0 && fn.indexOf('viewOnlyEntry(staff.director)) { refuse(403') < fn.indexOf('linkFor('), 'a view-only sign-in is refused before a link is made');
  // Every other function that takes staff asks for a level by name, and this one is in none of those lists.
  for (const f of ['personnelIndex.ts', 'index.ts', 'memberLibrary.ts', 'recordingShare.ts', 'staffToken.ts', 'passwordSetup.ts', 'youtubeSearch.ts', 'officeCalls.ts'])
    check(!/'executive'/.test(readFileSync(new URL(`./${f}`, import.meta.url), 'utf8')), `${f} lets the Executive Director in nowhere`);
}

if (failures) { console.error(`member calendar self-check: ${failures} failure(s)`); process.exit(1); }
console.log('member calendar self-check: ok');
