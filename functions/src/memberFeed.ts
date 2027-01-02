/**
 * The orchestra's calendar in a person's own calendar app (#member-calendar;
 * Grant, 2026-12-31: "They need to be able to sync it to their own calendar...
 * We don't want downloads. We don't want single one-off things").
 *
 *   GET /memberCalendar/<id>/<token>/calls.ics   the calls that call this player
 *   GET /memberCalendar/<id>/<token>/all.ics     every service on the calendar
 *
 * AISO is members only (#members-gate), so it publishes no feed file: a file
 * on the site is open to anyone. A calendar app cannot sign in either, so each
 * person has a link of their own, and the token in it is the access control,
 * as in the school's staffFeed. The server makes the token (`linkFor`), in
 * `calendarLinks/<id>`, which no rule matches: no browser reads or writes it.
 * `id` is a hash of the sign-in address, so no address is in the link.
 *
 * Every request asks again, before anything is read for the calendar: the
 * token, then the person's entry, then a player's roster row (playerEnded).
 * So a reset link, a removed person and an archived player get nothing on the
 * very next request. Every refusal is the same null.
 */
import { createHash, randomBytes } from 'node:crypto';
import type { Firestore } from 'firebase-admin/firestore';
import { icsCalendar, icsEvent, type IcsLookups, type IcsProgramPiece } from '../../src/shared/ics.ts';
import { callsUntil } from '../../src/shared/memberView.ts';
import { concertPieces, rehearsalPieces } from '../../src/director/personnel/concertRoster.ts';
import { playersCalled } from '../../src/director/personnel/personnelOrder.ts';
import { eventPieceMovements } from '../../src/director/utils.ts';
import type { CalendarEvent, RepertoirePiece } from '../../src/director/types.ts';
import { TOKEN_RE, tokenMatches } from './appointmentsFeed.ts';
import { isMemberEntry, playerEnded } from './memberToken.ts';
import ORG from '../../config/orgs/nwsa.json' with { type: 'json' };

const LEVELS = ['executive', 'owner', 'director', 'personnel', 'librarian', 'member', 'teacher', 'classroom', 'assistant', 'chaperone'];
/** The Executive Director alone (#executive-view): sees, changes nothing. Any level held beside it has its own powers;
 *  a doubled or unknown word has none (the same test as the rules', `notViewOnly` in gate-rules.mjs). */
export const viewOnlyEntry = (d: Record<string, unknown>): boolean => {
  const roles = Array.isArray(d.roles) ? d.roles as unknown[] : [d.role];
  const known = new Set(roles.filter(r => LEVELS.includes(r as string)));
  return known.size === 1 && known.has('executive');
};

const BRANDING = {
  prodId: ORG.ics.prodId, uidDomain: ORG.ics.uidDomain, timezone: ORG.timezone, namePrefix: ORG.ics.namePrefix,
};

/** How much of the schedule a calendar carries, bounded on both sides. */
export const DAYS_BACK = 60;
export const DAYS_AHEAD = 400;
const daysFrom = (today: string, days: number) => {
  const d = new Date(`${today}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

export const linkId = (email: string) => createHash('sha256').update(email).digest('hex').slice(0, 32);

/** `/<id>/<token>/<calls|all>.ics`, or null. */
export function parsePath(path: string): { id: string; token: string; which: 'calls' | 'all' } | null {
  const m = /^\/([0-9a-f]{32})\/([0-9a-f]{32})\/(calls|all)\.ics$/.exec(path || '');
  return m && { id: m[1], token: m[2], which: m[3] as 'calls' | 'all' };
}

/** This person's link, as `<id>/<token>`: made the first time they ask, and
 *  made again on `reset`, which stops the old one at once. */
export async function linkFor(db: Firestore, email: string, reset: boolean): Promise<string> {
  const id = linkId(email);
  const ref = db.doc(`calendarLinks/${id}`);
  const token = await db.runTransaction(async tx => {
    const had = (await tx.get(ref)).get('token') as unknown;
    if (!reset && typeof had === 'string' && TOKEN_RE.test(had)) return had;
    const made = randomBytes(16).toString('hex');
    tx.set(ref, { token: made, email, createdAt: Date.now() });
    return made;
  });
  return `${id}/${token}`;
}

export interface Season { events: CalendarEvent[]; ensembles: Map<string, string>; pieces: RepertoirePiece[] }

/** The part of the Hub every calendar shares: no person in it. */
export async function readSeason(db: Firestore, today: string): Promise<Season> {
  const [events, ensembles, pieces] = await Promise.all([
    db.collection('events').where('date', '>=', daysFrom(today, -DAYS_BACK)).where('date', '<=', daysFrom(today, DAYS_AHEAD)).get(),
    db.collection('ensembles').get(),
    db.collection('repertoire').get(),
  ]);
  const byTime = (a: CalendarEvent, b: CalendarEvent) =>
    a.date.localeCompare(b.date) || (a.startTime ?? '').localeCompare(b.startTime ?? '');
  return {
    events: events.docs.map(d => ({ id: d.id, ...d.data() }) as CalendarEvent).sort(byTime),
    ensembles: new Map(ensembles.docs.map(d => [d.id, String(d.get('name') ?? '')])),
    pieces: pieces.docs.map(d => ({ id: d.id, ...d.data() }) as RepertoirePiece),
  };
}

/** The calls of one player, as their own page lists them: from today on, over
 *  the page's own window (a rehearsal's concert is looked for in that list),
 *  and before today over the whole one. */
export function callsOf(personnelId: string, contracts: { status?: unknown }[], events: CalendarEvent[], today: string): CalendarEvent[] {
  const coming = events.filter(e => e.date >= today && e.date <= callsUntil(today));
  return [
    ...events.filter(e => e.date < today && playersCalled(contracts, e, events).has(personnelId)),
    ...coming.filter(e => playersCalled(contracts, e, coming).has(personnelId)),
  ];
}

/** The music of one service, in order: its own program, else, for a
 *  rehearsal, the concert it leads up to (rehearsalPieces, the player page's
 *  own answer), with the movements that concert plays. On the whole calendar
 *  that is the next concert of the rehearsal's own group. `from` names the
 *  concert when the list is borrowed, so it is never called the rehearsal order. */
export function programOf(season: Season, list: CalendarEvent[], which: 'calls' | 'all', e: CalendarEvent): { pieces: IcsProgramPiece[]; from?: string } {
  const shares = (c: CalendarEvent) => (c.ensembleIds ?? []).some(id => (e.ensembleIds ?? []).includes(id));
  const found = e.type === 'Rehearsal'
    ? rehearsalPieces(e, which === 'all' ? list.filter(shares) : list, season.pieces)
    : { list: concertPieces(season.pieces, e).filter(p => !p.tacet), from: undefined };
  return {
    from: found?.from && (found.from.title || 'concert'),
    pieces: (found?.list ?? []).map(p => ({
      title: p.title, composer: p.composer,
      movements: eventPieceMovements(found?.from ?? e, p).map(m => m?.title).filter(Boolean), // an empty slot never stops the calendar
    })),
  };
}

/** The calendar itself, from the events it lists. */
export function memberIcs(season: Season, list: CalendarEvent[], which: 'calls' | 'all'): string {
  const music = new Map(list.map(e => [e.id, programOf(season, list, which, e)]));
  const lookups: IcsLookups = {
    ensembleName: id => season.ensembles.get(id) || undefined,
    program: e => music.get(e.id)?.pieces ?? [],
    programFrom: e => music.get(e.id)?.from,
    siteUrl: ORG.publicUrl,
  };
  return icsCalendar(
    `${ORG.ics.namePrefix} ${which === 'calls' ? 'my calls' : 'calendar'}`,
    `${which === 'calls' ? 'The calls you are on.' : 'Every rehearsal and concert.'} Kept up to date by ${ORG.appName}. This link is yours alone.`,
    list.map(e => icsEvent(e, lookups, BRANDING)),
    BRANDING,
  );
}

/** The season is the same for everyone, so one read serves every calendar app
 *  that asks this instance within ten minutes. Who the link belongs to, and
 *  their contracts, are never kept. */
export const SEASON_MS = 10 * 60 * 1000;
let kept: { at: number; season: Promise<Season> } | null = null;
function season(db: Firestore, today: string): Promise<Season> {
  if (!kept || Date.now() - kept.at > SEASON_MS) {
    const mine = { at: Date.now(), season: readSeason(db, today) };
    kept = mine;
    mine.season.catch(() => { if (kept === mine) kept = null; });
  }
  return kept.season;
}

/** The calendar for a link, or null for every refusal alike. A read that
 *  fails throws, and the caller answers "try again". */
export async function serveMemberFeed(db: Firestore, path: string, today: string, seasonOf = season): Promise<string | null> {
  const asked = parsePath(path);
  if (!asked) return null;
  const link = await db.doc(`calendarLinks/${asked.id}`).get();
  const token = link.get('token') as unknown;
  const email = link.get('email') as unknown;
  if (typeof token !== 'string' || !TOKEN_RE.test(token) || !tokenMatches(asked.token, token)) return null;
  if (typeof email !== 'string' || !email || email.includes('/')) return null;
  const entry = (await db.doc(`directors/${email}`).get()).data();
  if (!entry) return null;
  // Staff see the whole calendar on every screen, whichever link they hold.
  if (!isMemberEntry(entry)) { const s = await seasonOf(db, today); return memberIcs(s, s.events, 'all'); }
  const personnelId = entry.personnelId;
  if (typeof personnelId !== 'string' || !personnelId || personnelId.includes('/')) return null;
  if (playerEnded((await db.doc(`personnel/${personnelId}`).get()).data())) return null;
  if (asked.which === 'all') { const s = await seasonOf(db, today); return memberIcs(s, s.events, 'all'); }
  const [s, contracts] = await Promise.all([
    seasonOf(db, today),
    db.collection('contracts').where('personnelId', '==', personnelId).get(),
  ]);
  return memberIcs(s, callsOf(personnelId, contracts.docs.map(d => d.data()), s.events, today), 'calls');
}
