import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { CalendarPlus, Check, Copy, RefreshCw, X } from 'lucide-react';
import { auth } from '../firebaseAuth';
import { FIXTURES_ON } from '../hooks/fixtures';
import { ORG } from '../../org';
import { detectPlatform, type Platform } from '../../public/platform';
import { webcalUrl } from '../../public/feedUrl';
import { backdropClose } from '../../shared/backdropClose';
import { useModalA11y } from '../../shared/useModalA11y';
import { GrowTextarea } from '../../shared/GrowTextarea';
import { Pick } from '../../shared/Pick';
import type { CalendarSheetProps } from '../../shared/CalendarSync';
import './calendarSync.css';

const FN = `https://us-central1-${import.meta.env.VITE_FIREBASE_PROJECT_ID}.cloudfunctions.net/memberCalendar`;
const DEVICES: [Platform, string][] = [['ios', 'iPhone or iPad'], ['android', 'Android'], ['desktop', 'Computer']];
const STEPS: Record<Platform, string[]> = {
  ios: [
    'Tap "Add to Apple Calendar" below.',
    'Tap Subscribe. If it asks about an insecure connection, tap Continue. Then tap Add or Done.',
    'That is all. New rehearsals and changes show up in your Calendar app by themselves.',
  ],
  android: [
    'Tap "Add to Google Calendar" below. Sign in to Google if it asks.',
    'Tap Add.',
    'If your phone never asks you to add it, do this once on a computer. The calendar then shows on your phone too.',
  ],
  desktop: [
    'Click the button for the calendar you use, then Add or Subscribe.',
    'For Outlook or any other calendar, copy the link below. In that calendar choose "Subscribe from web" or "From URL" and paste it.',
    'That is all. New rehearsals and changes show up by themselves.',
  ],
};

/** This person's own link, from the Hub. A refusal throws the Hub's words. */
async function askLink(op: 'link' | 'reset'): Promise<{ link: string; player: boolean }> {
  const user = auth?.currentUser;
  // A fixture build has no Hub to ask.
  if (FIXTURES_ON) return { link: `${'0'.repeat(32)}/${op === 'link' ? '1'.repeat(32) : '2'.repeat(32)}`, player: true };
  if (!user) throw new Error('Your sign-in has ended. Sign in again, then sync your calendar.');
  let answer: { ok?: boolean; message?: string; link?: string; player?: boolean } | null;
  try {
    const res = await fetch(FN, {
      method: 'POST',
      headers: { Authorization: `Bearer ${await user.getIdToken()}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ op }),
    });
    answer = await res.json();
  } catch {
    throw new Error('That did not reach the Hub. Check your connection and try again.');
  }
  if (!answer?.ok || !answer.link) throw new Error(answer?.message || 'That did not work on our side. Try again in a moment.');
  return { link: answer.link, player: answer.player === true };
}

/** The sheet behind "Sync to my calendar" (#member-calendar). */
export function CalendarSyncSheet({ first, onClose }: CalendarSheetProps) {
  const [mine, setMine] = useState<{ link: string; player: boolean } | null>(null);
  const [error, setError] = useState('');
  const [which, setWhich] = useState(first);
  const [device, setDevice] = useState<Platform>(detectPlatform);
  const [copied, setCopied] = useState('');
  const [reset, setReset] = useState<'' | 'ask' | 'busy' | 'done'>('');
  const panel = useModalA11y<HTMLDivElement>(onClose, true, { closeOnBack: true });

  const ask = useCallback((op: 'link' | 'reset') => askLink(op).then(
    got => { setMine(got); setReset(op === 'reset' ? 'done' : ''); },
    (e: Error) => { setError(e.message); setReset(''); },
  ), []);
  useEffect(() => { void ask('link'); }, [ask]);

  // Staff have one calendar, everything, so nothing to choose.
  const url = mine ? `${FN}/${mine.link}/${mine.player ? which : 'all'}.ics` : '';
  const google = `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcalUrl(url))}`;
  const name = ORG.ics.namePrefix;
  const copy = () => navigator.clipboard.writeText(url).then(() => setCopied(url), () => setError('Your browser did not let us copy it. Press and hold the link to copy it yourself.'));
  const apple = <a className="cal-sync-go" href={webcalUrl(url)}><CalendarPlus size={18} aria-hidden /> Add to Apple Calendar</a>;

  const sheet = (
    <div className="pub-subw-overlay cal-sync no-print" {...backdropClose(onClose)}>
      <div className="cal-sync-sheet" ref={panel} role="dialog" aria-modal="true" aria-labelledby="cal-sync-title" tabIndex={-1}>
        <div className="cal-sync-head">
          <h2 id="cal-sync-title">Sync to my calendar</h2>
          <button type="button" className="cal-sync-x" onClick={onClose} aria-label="Close"><X size={20} aria-hidden /></button>
        </div>
        <p>The {name} calendar appears in your own calendar app and stays up to date. You do this once.</p>

        {mine?.player && (
          <div className="cal-sync-tabs" role="group" aria-label="What to sync">
            <button type="button" aria-pressed={which === 'calls'} onClick={() => setWhich('calls')}>Only my calls</button>
            <button type="button" aria-pressed={which === 'all'} onClick={() => setWhich('all')}>Every {name} event</button>
          </div>
        )}
        {mine?.player && which === 'calls' && <p className="cal-sync-quiet">The rehearsals and concerts your contract covers. If you have none yet, they appear here once the office sends your contract.</p>}

        {/* The Hub knows which device this is; the list is for setting up another one. */}
        <label className="cal-sync-device">Steps for
          <Pick className="cal-sync-pick" value={device} onChange={e => setDevice(e.target.value as Platform)}>
            {DEVICES.map(([d, label]) => <option key={d} value={d}>{label}</option>)}
          </Pick>
        </label>
        <ol>{STEPS[device].map(s => <li key={s}>{s}</li>)}</ol>

        {error && <p className="cal-sync-error" role="alert">{error}</p>}
        {!mine ? (
          error ? <button type="button" className="cal-sync-go" onClick={() => { setError(''); void ask('link'); }}><RefreshCw size={18} aria-hidden /> Try again</button>
            : <p role="status">Getting your private link…</p>
        ) : (
          <>
            {device !== 'android' && apple}
            {device !== 'ios' && <a className="cal-sync-go" href={google} target="_blank" rel="noreferrer"><CalendarPlus size={18} aria-hidden /> Add to Google Calendar</a>}
            <div className="cal-sync-link">
              {/* Nobody reads it: it is here only when the browser would not copy it. */}
              {error && <GrowTextarea readOnly rows={1} value={url} aria-label="Your calendar link" onFocus={e => e.target.select()} />}
              <button type="button" onClick={() => { void copy(); }}>{copied === url ? <><Check size={16} aria-hidden /> Copied</> : <><Copy size={16} aria-hidden /> Copy link</>}</button>
            </div>
            <p className="cal-sync-quiet">Your calendar app decides how often it looks for changes. Google can take up to a day. For a change on the same day, trust the Hub.</p>
            <p className="cal-sync-quiet" role="status">
              {reset === 'done' ? 'You have a new link, and the old one has stopped. Remove the old calendar from your calendar app and add this one.' : 'This link is yours alone. Anyone who has it can read this calendar, so do not pass it on.'}
            </p>
            {reset === 'ask' || reset === 'busy' ? (
              <div className="cal-sync-reset">
                <p>Make a new link? The old one stops at once, so you will need to sync again on every device.</p>
                <button type="button" disabled={reset === 'busy'} onClick={() => { setError(''); setReset('busy'); void ask('reset'); }}>{reset === 'busy' ? 'Making it…' : 'Make a new link'}</button>
                <button type="button" onClick={() => setReset('')}>Keep this one</button>
              </div>
            ) : reset === '' && <button type="button" className="cal-sync-plain" onClick={() => setReset('ask')}>Someone else has my link</button>}
          </>
        )}
      </div>
    </div>
  );
  // From <body>, over everything. In the office and on the player page it takes that shell's own light or dark.
  const shell = document.querySelector('#root .dir-app');
  return createPortal(shell
    ? <div className="dir-app" data-dir-theme={shell.getAttribute('data-dir-theme') === 'dark' ? 'dark' : undefined} style={{ display: 'contents' }}>{sheet}</div>
    : sheet, document.body);
}
