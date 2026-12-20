/**
 * Send later and take down (#send-later): the ONE reading of the "When"
 * controls on the announcement form and on Write to players, and the ONE test
 * of whether a post has come down.
 *
 * A typed date and time are the ORG's wall clock (ORG.timezone), never the
 * device's, so a laptop in another zone posts at the time the office meant.
 * Zero imports but zonedEpoch's zero-import module, so the self-check and any
 * Node script load it bare.
 */
import { zonedEpoch } from './concertCheckin.ts';

const DAY = 86_400_000;

/** How a post comes down: never, a set time after it goes up, or at a typed moment. */
export type TakeDown = 'never' | '1d' | '3d' | '1w' | 'pick';
export const TAKE_DOWN_PRESETS: { id: Exclude<TakeDown, 'never' | 'pick'>; label: string; ms: number }[] = [
  { id: '1d', label: '1 day', ms: DAY },
  { id: '3d', label: '3 days', ms: 3 * DAY },
  { id: '1w', label: '1 week', ms: 7 * DAY },
];

/**
 * Has this post come down? `expiresAt` is the exact moment (epoch ms);
 * `expiresOn` is the older date-only field (still shown ON that date, gone
 * the day after), which the Change a Day banners and the Hub tools still
 * write. Either one takes it down.
 */
export function isExpired(a: { expiresAt?: number; expiresOn?: string }, today: string, now: number): boolean {
  return (typeof a.expiresAt === 'number' && a.expiresAt <= now) || (!!a.expiresOn && a.expiresOn < today);
}

/** A moment as the org's wall clock: "YYYY-MM-DD" and "HH:MM". */
export function wallClock(ms: number, timeZone: string): { date: string; time: string } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(ms));
  const v = (t: string) => parts.find(x => x.type === t)?.value ?? '';
  return { date: `${v('year')}-${v('month')}-${v('day')}`, time: `${v('hour') === '24' ? '00' : v('hour')}:${v('minute')}` };
}

/** A typed date and time in the org's zone, as epoch ms; undefined when either is blank. */
export function momentOf(date: string, time: string, timeZone: string): number | undefined {
  if (!date || !time) return undefined;
  const ms = zonedEpoch(date, time, timeZone);
  return Number.isFinite(ms) ? ms : undefined;
}

/** When a post comes down. A preset counts from when it goes up (`upAt`). */
export function takeDownAt(choice: TakeDown, upAt: number, date: string, time: string, timeZone: string): number | undefined {
  if (choice === 'never') return undefined;
  if (choice === 'pick') return momentOf(date, time, timeZone);
  const preset = TAKE_DOWN_PRESETS.find(p => p.id === choice);
  return preset ? upAt + preset.ms : undefined;
}

/** "Sun, Dec 20 at 8:00 AM" in the org's zone. `zone` adds "EST" for a
 *  device somewhere else, so nobody reads the office's time as their own. */
export function fmtWhen(ms: number, timeZone: string, zone = false): string {
  const day = new Intl.DateTimeFormat('en-US', { timeZone, weekday: 'short', month: 'short', day: 'numeric' }).format(ms);
  const time = new Intl.DateTimeFormat('en-US', { timeZone, hour: 'numeric', minute: '2-digit', ...(zone ? { timeZoneName: 'short' } : {}) }).format(ms);
  return `${day} at ${time}`.replace(/\u202f/g, ' ');
}

/** Whether this device keeps another zone's clock than the org. */
export function deviceElsewhere(timeZone: string): boolean {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone !== timeZone; } catch { return false; }
}

/** The calendar day after "YYYY-MM-DD" (by date, not 24 hours: a day with a
 *  clock change is 23 or 25 hours long). */
function dayAfter(date: string): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

/** What "Later" starts on: tomorrow at 8:00 AM, org time. */
export function tomorrowMorning(now: number, timeZone: string): { date: string; time: string } {
  return { date: dayAfter(wallClock(now, timeZone).date), time: '08:00' };
}

/** What "Pick a date and time" starts on: the end of the day after it goes up. */
export function endOfNextDay(upAt: number, timeZone: string): { date: string; time: string } {
  return { date: dayAfter(wallClock(upAt, timeZone).date), time: '23:59' };
}
