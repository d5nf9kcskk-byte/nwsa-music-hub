/**
 * Student doc ids are public (#student-ids). They are in studentsPublic, in
 * /student/<id>, and in feeds/student-<id>.ics, so an id must say nothing
 * about the student: a random Firestore auto-ID and nothing else. A name slug
 * made a student's whole schedule one typed URL away from their name.
 *
 * Zero imports: scripts/generate-feeds.mjs loads this under plain Node.
 */

/** A Firestore auto-ID: 20 alphanumerics. */
export const AUTO_ID_RE = /^[A-Za-z0-9]{20}$/;

export function isAutoStudentId(id: unknown): boolean {
  return typeof id === 'string' && AUTO_ID_RE.test(id);
}

/** How long an old feed name keeps serving the "calendar moved" notice. */
export const MOVE_GRACE_DAYS = 120;

const ymd = (d: Date) => d.toISOString().slice(0, 10).replace(/-/g, '');

/**
 * The whole .ics served at a re-keyed student's OLD feed name: one all-day
 * event, dated the build day so it is always on today's page, pointing at the
 * new address. No student name anywhere in it.
 */
export function movedFeedIcs(newId: string, publicUrl: string, uidDomain: string, now: Date): string {
  const base = publicUrl.endsWith('/') ? publicUrl : `${publicUrl}/`;
  const feed = `${base}feeds/student-${newId}.ics`.replace(/^https:/, 'webcal:');
  const page = `${base}student/${newId}`;
  const next = new Date(now.getTime() + 86400000);
  const text = `This calendar has moved. Remove this subscription and subscribe again at ${feed} (or open ${page} and tap Subscribe).`;
  const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,');
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    `PRODID:-//${uidDomain}//calendar-moved//EN`,
    'X-WR-CALNAME:Calendar moved',
    `X-WR-CALDESC:${esc(text)}`,
    'BEGIN:VEVENT',
    `UID:calendar-moved-${newId}@${uidDomain}`,
    `DTSTAMP:${ymd(now)}T000000Z`,
    `DTSTART;VALUE=DATE:${ymd(now)}`,
    `DTEND;VALUE=DATE:${ymd(next)}`,
    'SUMMARY:This calendar moved. Please re-subscribe',
    `DESCRIPTION:${esc(text)}`,
    `URL:${page}`,
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ].join('\r\n');
}
