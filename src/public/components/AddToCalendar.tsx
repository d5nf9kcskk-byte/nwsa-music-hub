import { useEffect, useRef, useState } from 'react';
import type { CalendarEvent } from '../../director/types';
import { formatTime } from '../../director/utils';
import { detectPlatform } from '../platform';
import { t, useLang } from '../../shared/i18n';
import './addToCalendar.css';
import { ORG } from '../../org';

/* ── ICS generation (single event, client-side) ─────────────────────────
   Times in Firestore are wall-clock America/New_York. We convert them to
   UTC using the US Eastern DST rule (2nd Sunday of March → 1st Sunday of
   November) so the .ics imports at the right time in any calendar app. */

/** True if the given calendar date falls inside US Eastern daylight-saving time. */
function isEasternDST(y: number, m: number, d: number): boolean {
  if (m > 3 && m < 11) return true;          // Apr–Oct: always DST
  if (m < 3 || m === 12) return false;       // Dec–Feb: never DST
  const firstDow = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
  const firstSunday = firstDow === 0 ? 1 : 8 - firstDow;
  if (m === 3) return d >= firstSunday + 7;  // DST starts 2nd Sunday of March
  return d < firstSunday;                    // DST ends 1st Sunday of November
}

/** "YYYY-MM-DD" + "HH:MM" (America/New_York wall clock) → "YYYYMMDDTHHMMSSZ". */
function utcStamp(dateStr: string, time: string): string {
  const [y, mo, d] = dateStr.split('-').map(Number);
  const [h, mi] = time.split(':').map(Number);
  const offsetHours = isEasternDST(y, mo, d) ? 4 : 5; // EDT = UTC-4, EST = UTC-5
  const utc = new Date(Date.UTC(y, mo - 1, d, h + offsetHours, mi || 0, 0));
  return utc.toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
}

/** "YYYY-MM-DD" (+ optional day offset) → "YYYYMMDD" for VALUE=DATE fields. */
function dateStamp(dateStr: string, plusDays = 0): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + plusDays)).toISOString().slice(0, 10).replace(/-/g, '');
}

/** Escape ICS TEXT values (RFC 5545 §3.3.11). */
function esc(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

/** Fold lines longer than ~75 octets with CRLF + single space (RFC 5545 §3.1). */
function fold(line: string): string {
  if (line.length <= 74) return line;
  const out: string[] = [line.slice(0, 74)];
  for (let i = 74; i < line.length; i += 73) out.push(' ' + line.slice(i, i + 73));
  return out.join('\r\n');
}

/**
 * The entry's notes, ONE list for both ways in: the .ics file and the Google
 * Calendar link carry the same lines, the change warning and the notes
 * included.
 */
function eventDescription(event: CalendarEvent): string {
  const descParts: string[] = [];
  if (event.changeNote) descParts.push(`⚠ Changed: ${event.changeNote}`);
  // Before the logistics: whoever saves this to their phone needs to know the
  // block is not all ours before they read a call time against it.
  if (event.slot) descParts.push(event.slot);
  if (event.callTime) descParts.push(`Call time: ${formatTime(event.callTime)}`);
  if (event.type === 'Concert' && event.callTime && event.startTime) {
    descParts.push(`Concert starts: ${formatTime(event.startTime)}`);
  }
  if (event.dress) descParts.push(`Dress: ${event.dress}`);
  if (event.pickupTime) descParts.push(`Pickup: ${formatTime(event.pickupTime)}`);
  if (event.notes) descParts.push(event.notes);
  return descParts.join('\n');
}

function buildIcs(event: CalendarEvent, ensembleName?: string): string {
  const summary = event.title || (ensembleName ? `${ensembleName} — ${event.type}` : event.type);
  const location = [event.location, event.venueAddress].filter(Boolean).join(', ');

  // Concerts with a call time start the calendar entry AT call time — that is
  // when performers must arrive; a downbeat-time alert fires too late.
  const arriveBy = event.type === 'Concert' && event.callTime ? event.callTime : event.startTime;
  const description = eventDescription(event);

  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    `PRODID:${ORG.ics.fileProdId}`,
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${event.id}@${ORG.ics.fileUidDomain}`,
    `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').slice(0, 15)}Z`,
  ];

  if (arriveBy) {
    lines.push(`DTSTART:${utcStamp(event.date, arriveBy)}`);
    if (event.endTime) {
      lines.push(`DTEND:${utcStamp(event.date, event.endTime)}`);
    } else {
      // No end time on record — assume one hour.
      const [h, m] = arriveBy.split(':').map(Number);
      const end = `${String(h + 1).padStart(2, '0')}:${String(m || 0).padStart(2, '0')}`;
      lines.push(`DTEND:${utcStamp(event.date, end)}`);
    }
  } else {
    // No times at all — all-day event.
    lines.push(`DTSTART;VALUE=DATE:${dateStamp(event.date)}`);
    lines.push(`DTEND;VALUE=DATE:${dateStamp(event.date, 1)}`);
  }

  lines.push(`SUMMARY:${esc(summary)}`);
  if (location) lines.push(`LOCATION:${esc(location)}`);
  if (description) lines.push(`DESCRIPTION:${esc(description)}`);
  lines.push('END:VEVENT', 'END:VCALENDAR');

  return lines.map(fold).join('\r\n') + '\r\n';
}

/* Google Calendar event-template URL: a visible "save event" screen, one of
   the two choices on Android and on a computer (the other is the .ics file,
   for Apple Calendar and Outlook). iOS keeps .ics: it opens straight into
   the Apple Calendar add sheet. */
function googleCalendarUrl(event: CalendarEvent, ensembleName?: string): string {
  const summary = event.title || (ensembleName ? `${ensembleName} — ${event.type}` : event.type);
  const location = [event.location, event.venueAddress].filter(Boolean).join(', ');
  const arriveBy = event.type === 'Concert' && event.callTime ? event.callTime : event.startTime;

  let dates: string;
  if (arriveBy) {
    let end: string;
    if (event.endTime) {
      end = utcStamp(event.date, event.endTime);
    } else {
      const [h, m] = arriveBy.split(':').map(Number);
      end = utcStamp(event.date, `${String(h + 1).padStart(2, '0')}:${String(m || 0).padStart(2, '0')}`);
    }
    dates = `${utcStamp(event.date, arriveBy)}/${end}`;
  } else {
    dates = `${dateStamp(event.date)}/${dateStamp(event.date, 1)}`;
  }

  const description = eventDescription(event);

  const p = new URLSearchParams({ action: 'TEMPLATE', text: summary, dates });
  if (location) p.set('location', location);
  if (description) p.set('details', description);
  return `https://calendar.google.com/calendar/render?${p.toString()}`;
}

function downloadIcs(event: CalendarEvent, ensembleName?: string) {
  const ics = buildIcs(event, ensembleName);
  const base = (event.title || ensembleName || event.type || 'event')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'event';
  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${base}.ics`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/**
 * "Add to my calendar" (#14, reworked in the redesign). On iOS one tap sends
 * the .ics straight to the Apple Calendar add sheet. On Android and on a
 * computer the tap offers two plain choices, Google Calendar or a .ics file
 * (Apple Calendar, Outlook), because a phone or laptop may use either. Every
 * path ends in a visible confirmation, because the old silent .ics download
 * stranded non-technical Android users. Refuses cancelled events with a
 * tooltip instead of adding a dead entry.
 */
export function AddToCalendarButton({ event, ensembleName, variant }: { event: CalendarEvent; ensembleName?: string; variant?: 'primary' }) {
  useLang();
  const [tip, setTip] = useState<'cancelled' | 'choose' | 'opened' | 'sent' | 'file' | null>(null);
  const tipTimer = useRef<number | undefined>(undefined);
  const cancelled = event.status === 'Cancelled';

  useEffect(() => () => window.clearTimeout(tipTimer.current), []);

  function showTip(kind: 'cancelled' | 'choose' | 'opened' | 'sent' | 'file', ms: number) {
    setTip(kind);
    window.clearTimeout(tipTimer.current);
    tipTimer.current = window.setTimeout(() => setTip(null), ms);
  }

  function handleClick() {
    if (cancelled) {
      showTip('cancelled', 2400);
      return;
    }
    if (detectPlatform() === 'ios') {
      downloadIcs(event, ensembleName);
      showTip('sent', 6000);
    } else if (tip === 'choose') {
      setTip(null);
    } else {
      showTip('choose', 12000);
    }
  }

  function openGoogle() {
    // window.open WITHOUT a features string: passing 'noopener' as a
    // feature makes browsers treat it as a suppressible popup window (and
    // some suppress it silently — the exact dead-button failure this rework
    // exists to fix). Nulling opener on the handle gives the same security.
    const w = window.open(googleCalendarUrl(event, ensembleName), '_blank');
    if (w) w.opener = null;
    showTip('opened', 6000);
  }

  function saveFile() {
    downloadIcs(event, ensembleName);
    showTip('file', 6000);
  }

  return (
    <span className={`pub-atc${variant === 'primary' ? ' pub-atc-primary' : ''}`}>
      <button
        type="button"
        className={`pub-atc-btn${cancelled ? ' pub-atc-btn-off' : ''}`}
        onClick={handleClick}
        aria-disabled={cancelled}
        aria-expanded={cancelled ? undefined : tip === 'choose'}
        title={cancelled ? t('atc.cancelledTitle') : t('misc.addToCalendar')}
      >
        <span aria-hidden="true">📅</span> {t('misc.addToCalendar')}
      </button>
      {tip === 'cancelled' && (
        <span className="pub-atc-tip" role="tooltip">{t('atc.cancelledTip')}</span>
      )}
      {tip === 'choose' && (
        <span className="pub-atc-tip pub-atc-choose" role="group" aria-label={t('misc.addToCalendar')}>
          <button type="button" className="pub-atc-pick" onClick={openGoogle}>{t('atc.google')}</button>
          <button type="button" className="pub-atc-pick" onClick={saveFile}>{t('atc.icsFile')}</button>
        </span>
      )}
      {(tip === 'opened' || tip === 'sent' || tip === 'file') && (
        <span className="pub-atc-tip pub-atc-ok" role="status">
          {t(tip === 'opened' ? 'atc.openedGoogle' : tip === 'file' ? 'atc.savedFile' : 'atc.sentIos')}
          {tip !== 'file' && (
            <>
              {' '}
              <button type="button" className="pub-atc-alt" onClick={() => { downloadIcs(event, ensembleName); setTip(null); }}>
                {t('atc.icsInstead')}
              </button>
            </>
          )}
        </span>
      )}
    </span>
  );
}
