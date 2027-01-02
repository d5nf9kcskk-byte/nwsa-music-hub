import { useState, type ReactNode } from 'react';
import { Copy, Mail, Send, X } from 'lucide-react';
import { gradeMailDigest, type GradeMailPlan } from './gradeMailLinks';
import { lastFirst } from '../../shared/personName';
import { plainError } from '../../shared/plainError';
import { tell } from '../../shared/overlayBack';

/**
 * "Email every graded student" (#grade-email), stepped one at a time.
 *
 * **It cannot be one mail window.** The roster bar BCCs a list because that
 * message is the same for everyone; a grade email's whole content is one
 * student's own marks, so there are as many messages as there are students and
 * the director opens them in turn. Firing thirty `mailto:` links at once does
 * not work either — mail clients open thirty windows or throttle and drop
 * some, with no error, which is the exact failure `MAILTO_MAX` already guards
 * against on the other side.
 *
 * It reuses the roster bar's own styles rather than copying forty lines of
 * CSS: same fixed bottom bar, same job. Three things on screen are deliberate:
 *
 * - **"Opened 4 of 23"**, tracked as you go, because the only thing worse than
 *   twenty-three presses is losing your place in them.
 * - **The no-address line.** A graded student nobody can be written to is
 *   REPORTED. Silently sending 31 of 40 is the failure this shape exists to
 *   avoid, and it is worse for a grade than for a notice.
 * - **The ungraded count.** On the day an exam is set most of the roster has
 *   no grade, and "23 of 32 have a grade" is what stops a director thinking
 *   this reached everybody.
 *
 * The Hub sends nothing. Every message leaves from the director's own mail
 * account, which is not incidental — a grade arriving from an address nobody
 * recognises is a different thing entirely.
 */
export function GradeMailBar({ plan, onClose, onSendAll, missing, top }: {
  plan: GradeMailPlan;
  /** The "you have not submitted" notices (#missing-work) rather than grades:
   *  the same stepping, different words. */
  missing?: boolean;
  /** Shown at the top of the bar (the editable message, in missing mode). */
  top?: ReactNode;
  onClose: () => void;
  /** Hand the whole list to the Hub's own mail pipeline. Absent when the
   *  director has no signed-in address to attribute the send to. */
  onSendAll?: (ids: string[]) => Promise<void>;
}) {
  const [opened, setOpened] = useState(0);
  const [copied, setCopied] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState('');

  const { items, noAddress, ungraded } = plan;
  // Already sent by the Hub. Offered again only behind a second press, because
  // the failure mode is a family reading the same marks twice.
  const unsent = items.filter(i => !i.sentAt);
  const alreadySent = items.length - unsent.length;
  const failed = items.filter(i => i.error);

  async function sendAll(list: typeof items) {
    if (!onSendAll || list.length === 0) return;
    setSending(true);
    setSendError('');
    try {
      await onSendAll(list.map(i => i.studentId));
      setConfirming(false);
    } catch (e) {
      setSendError(plainError(e, 'Could not queue those. Try again.'));
    } finally {
      setSending(false);
    }
  }

  async function copyAll() {
    const text = gradeMailDigest(items);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      // Blocked in some in-app browsers — a box with the words in it still lets
      // them be copied by hand (same as the roster bar).
      void tell('Copy these messages:', text);
    }
  }

  const names = (list: { name: string }[]) =>
    list.slice(0, 6).map(s => lastFirst(s.name)).join('; ')
    + (list.length > 6 ? `, and ${list.length - 6} more` : '');

  return (
    <>
      <div className="dir-roster-mailbar-spacer" aria-hidden="true" />
      <div className="dir-roster-mailbar" role="region" aria-label={missing ? 'Email students who have not submitted' : 'Email graded students'}>
        <div className="dir-roster-mailbar-head">
          <strong>{items.length} to send</strong>
          <span className="dir-roster-mailbar-count">
            {opened > 0 && `${opened} opened\u00a0· `}
            {ungraded > 0 && `${ungraded} not graded yet`}
          </span>
          <button className="dir-roster-mailbar-clear" onClick={onClose} aria-label="Close">
            <X size={15} /> Close
          </button>
        </div>

        {top}

        {/* The Hub's own pipeline — the Trigger Email extension, the same one
            behind the lesson log and the sign-up confirmation. It goes out AS
            THE SCHOOL, not from this director's mailbox, which is the whole
            difference from the stepped links below and the reason it asks
            twice. */}
        {onSendAll && items.length > 0 && (
          <div className="dir-roster-mailbar-row">
            {confirming ? (
              <>
                <button
                  className="dir-btn dir-btn-primary"
                  disabled={sending}
                  onClick={() => { void sendAll(unsent); }}
                >
                  {sending ? 'Sending…' : `Yes, send ${unsent.length} now`}
                </button>
                <button className="dir-tool-btn" disabled={sending} onClick={() => setConfirming(false)}>
                  Cancel
                </button>
                <span className="dir-roster-mailbar-note">
                  Sent by the Hub, from the school’s address. There is no undo.
                </span>
              </>
            ) : (
              <button
                className="dir-tool-btn"
                disabled={unsent.length === 0}
                onClick={() => setConfirming(true)}
              >
                <Send size={15} /> Send {unsent.length} from the Hub
              </button>
            )}
            {alreadySent > 0 && !confirming && (
              <span className="dir-roster-mailbar-note">
                {alreadySent} already sent; not included.
              </span>
            )}
          </div>
        )}

        {sendError && <p className="dir-roster-mailbar-note">⚠ {sendError}</p>}

        {/* A send the mail server rejected (#mail-status). The function
            withdrew its own `gradeMailedAt`, so these are already back in the
            unsent list above — this says WHY, so a second press is not the
            same press again. */}
        {failed.length > 0 && (
          <p className="dir-roster-mailbar-note">
            ⚠ {failed.length} did not arrive: {failed[0].error}
            {failed.length > 1 && ` (and ${failed.length - 1} more)`}
          </p>
        )}

        {items.length > 0 && (
          <div className="dir-roster-mailbar-row">
            {/* A real anchor, not a scripted navigation: a plain mailto href is
                what every platform's handler registration is built around, and
                the one form that works in an iOS in-app browser. */}
            {opened < items.length ? (
              <a
                className="dir-tool-btn"
                href={items[opened].href}
                // AFTER the browser follows this href, never during the click.
                // React re-renders in a microtask, which runs before the
                // link's default action: advancing here swapped the href to
                // the NEXT student first, so "Open 1 · Noah" mailed Damian
                // and Noah got nothing (director, 2026-11-23).
                onClick={() => { setTimeout(() => setOpened(n => n + 1), 0); }}
              >
                <Mail size={15} /> Open {opened + 1} of {items.length}&nbsp;· {items[opened].studentName}
              </a>
            ) : (
              <span className="dir-roster-mailbar-note">
                All {items.length} opened. Send each one from your mail app.
              </span>
            )}
            {opened > 0 && opened < items.length && (
              <button className="dir-tool-btn" onClick={() => setOpened(n => Math.max(0, n - 1))}>
                Back one
              </button>
            )}
            {opened >= items.length && (
              <button className="dir-tool-btn" onClick={() => setOpened(0)}>Start again</button>
            )}
            <button className="dir-tool-btn" onClick={() => void copyAll()}>
              <Copy size={15} /> {copied ? 'Copied' : 'Copy all'}
            </button>
          </div>
        )}

        <p className="dir-roster-mailbar-note">
          {missing
            ? 'One message per student, to the student, with their own name in it.'
            : 'One message per student: each carries their own marks, so they cannot go out together.'}{' '}
          {onSendAll ? 'Send from the Hub, or open each in your own mail app to edit it first.'
            : 'Opening one fills in your mail app; nothing is sent until you send it.'}
        </p>

        {items.some(i => i.overLong) && (
          <p className="dir-roster-mailbar-note">
            {items.filter(i => i.overLong).length} of these are long for a mail link and may
            open empty. Use “Copy all” and paste those instead.
          </p>
        )}

        {noAddress.length > 0 && (
          <p className="dir-roster-mailbar-note">
            No email on file for {noAddress.length}{missing ? '' : ' graded'} student{noAddress.length === 1 ? '' : 's'}:{' '}
            {names(noAddress)}. They are not in this list.
          </p>
        )}

        {items.length === 0 && (
          <p className="dir-roster-mailbar-note">
            {missing
              ? (noAddress.length === 0 ? 'Everyone on this sheet has submitted.' : 'Nobody missing has a student email on file.')
              : ungraded > 0 && noAddress.length === 0
              ? 'Nobody on this sheet has a grade yet.'
              : 'Nobody with a grade has an email on file. Add contacts on each student.'}
          </p>
        )}
      </div>
    </>
  );
}
