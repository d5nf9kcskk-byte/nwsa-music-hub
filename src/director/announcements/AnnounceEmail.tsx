import { useEffect, useImperativeHandle, useMemo, useRef, useState, type RefObject } from 'react';
import { useCurrentDirector } from '../currentDirector';
import { runsTheOffice } from '../scopedRoles';
import { usePersonnel } from '../hooks/usePersonnel';
import { usePersonnelContacts } from '../hooks/usePersonnelContacts';
import { useBroadcasts, useMailLeft } from '../office/useOffice';
import { DAILY_MAIL_CAP, TAX_ID_WORDS, announcementMail, hasTaxId, postMailId, previewReach, sendQuestion } from '../office/officeCore';
import { reportWriteError } from '../writeStatus';
import { deviceElsewhere, fmtWhen } from '../../shared/whenPick';
import { ORG } from '../../org';
import { ask } from '../../shared/overlayBack';

/** What the announcement form asks at Post: null, no email; false, stop (a
 *  tax number, or the question was answered No); else run once the post has
 *  its id. `drop` cancels a scheduled email still waiting (Delete, Archive). */
export interface AnnounceEmailHandle {
  prepare(title: string, body: string): Promise<null | false | ((id: string) => void)>;
  drop(): void;
}

const TARGET = 'all contracted players';
const TZ = ORG.timezone;

/**
 * "Also email everyone" on the announcement form (#announce-email, personnel
 * orgs only, loaded lazily so the school's bundle never holds it). Grant,
 * 2026-12-19: "Have the option to ping everyone as an email as well as post
 * as an announcement."
 *
 * The box is off EVERY time the form opens (#email-opt-in; Grant, 2026-12-31:
 * "no more announcements automatically send emails"): a new post, an edit, an
 * urgent one, one set for later, a draft carried on. The tick lives here and
 * nowhere else, so no draft or saved post can bring it back.
 *
 * Not a second mail path: Post writes the post, then ONE request in the Write
 * to players queue (useBroadcasts().send, the same function, daily count,
 * refusals and Sent list), after a question and with the same refusal of a
 * tax number. Offered to the Owner and
 * Admins (the rules' isStaff(), the only staff who may write the queue), for
 * a post shown to Everyone: a post for one group has no broadcast audience
 * to match it.
 *
 * A post set to go up later emails at its post time (Grant, 2026-12-20): the
 * request carries `sendAt` and the minute sweep sends it (#send-later). Its id
 * is `postMailId(post, time)`, so the post's form finds it again and says it is
 * waiting: saving the post cancels it, and writes it afresh with the post as
 * it now is only if the box is ticked again. Delete and Archive cancel it.
 */
export default function AnnounceEmail({ handle, everyone, at, postId, postAt }: {
  handle: RefObject<AnnounceEmailHandle | null>;
  /** The post is shown to Everyone. */
  everyone: boolean;
  /** When the post goes up, if later than now. */
  at?: number;
  /** The saved post, and when it was set to go up. */
  postId?: string;
  postAt?: number;
}) {
  const me = useCurrentDirector();
  const office = runsTheOffice(me);
  const { personnel } = usePersonnel();
  const { contacts } = usePersonnelContacts();
  const { send, cancel, waiting } = useBroadcasts();
  const left = useMailLeft();
  const [on, setOn] = useState(false);
  const [taxId, setTaxId] = useState(false);
  // The saved post's email still waiting to go, found once when the form opens.
  const [pending, setPending] = useState<string | null>(null);
  // The same answer for a save that comes before it: null when there is no such
  // email to look for, else its id and whether it waits (null: could not tell).
  const lookup = useRef<{ id: string; found: Promise<boolean | null> } | null>(null);
  useEffect(() => {
    if (!office || !postId || !postAt || postAt <= Date.now()) return;
    const id = postMailId(postId, postAt);
    let open = true;
    const found = waiting(id);
    lookup.current = { id, found };
    void found.then(yes => { if (open && yes) setPending(id); });
    return () => { open = false; };
    // Once, when the form opens: the saved post does not change under it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [office]);
  const reach = useMemo(
    () => previewReach({ audience: 'all' }, personnel.map(p => ({ id: p.id, section: p.section, status: p.status })), id => contacts[id]?.email),
    [personnel, contacts]);
  const offered = office && everyone;
  // The function sends all of a message or none of it: one over what is left
  // goes nowhere. A later email meets the count of the day it goes out on.
  const tooMany = !at && left !== null && reach.send > left;
  const mails = offered && on && reach.send > 0 && !tooMany;

  /** Cancel the saved post's waiting email. True once none is left; else it says so in the save tray. */
  async function dropWaiting(): Promise<boolean> {
    const was = lookup.current;
    if (!was || await was.found === false || await cancel(was.id)) return true;
    reportWriteError('The email set to go out with this post may not be cancelled. Look under Messages, Sent.');
    return false;
  }

  useImperativeHandle(handle, () => ({
    async prepare(title, body) {
      // Cancelled first, and the new one written only once it is: a waiting
      // email the sweep has already taken cannot be cancelled, and then goes alone.
      if (!mails) return lookup.current ? () => { void dropWaiting(); } : null;
      if (hasTaxId(`${title}\n${body}`)) { setTaxId(true); return false; }
      setTaxId(false);
      if (!(await ask(sendQuestion(reach, TARGET, at ? fmtWhen(at, TZ, deviceElsewhere(TZ)) : undefined), 'Send'))) return false;
      return id => {
        const mail = { ...announcementMail({ id, title, body }, ORG.publicUrl), ...(at ? { sendAt: at } : {}) };
        void dropWaiting().then(ok => { if (ok) void send(mail, reach, at ? postMailId(id, at) : undefined); });
      };
    },
    drop() { void dropWaiting(); },
  }));

  if (!office) return null;
  const n = (k: number) => `${k} player${k === 1 ? '' : 's'}`;
  return (
    <div className="dir-when-group dir-when-email">
      <label className="tick-row">
        <input type="checkbox" className="tick" checked={offered && on} disabled={!offered}
          onChange={e => { setOn(e.target.checked); setTaxId(false); }} />
        <span>
          <strong>Also email everyone</strong>
          <div className="dir-field-hint" style={{ marginTop: 2 }} aria-live="polite">
            {!everyone ? 'Only a post shown to Everyone can also go out by email.'
              : reach.send === 0 ? 'No contracted player has an email on file.'
              : at ? (
                <>
                  <strong>Reaches {n(reach.send)} when it goes up</strong>, {fmtWhen(at, TZ, deviceElsewhere(TZ))}.
                  {reach.noAddress ? ` ${n(reach.noAddress)} with no email on file will not get it.` : ''}
                  {' '}Players get the title and text, with a link to this post. If the day&apos;s emails are used up then, nothing is sent and Messages, Sent says so. To cancel it before then, open this post again and save it without the tick.
                </>
              )
              : (
                <>
                  <strong>Reaches {n(reach.send)}</strong>
                  {left !== null && <>&nbsp;· <strong>{left} of {DAILY_MAIL_CAP} left today</strong></>}.
                  {reach.noAddress ? ` ${n(reach.noAddress)} with no email on file will not get it.` : ''}
                  {' '}Players get the title and text, with a link to this post. An email cannot be unsent.
                </>
              )}
          </div>
        </span>
      </label>
      {pending && !(offered && on) && (
        <p role="status" className="dir-field-hint" style={{ color: 'var(--dir-danger)' }}>
          An email is set to go out with this post. Saving now cancels it. To keep it, tick the box again.
        </p>
      )}
      {offered && on && tooMany && (
        <p role="alert" className="dir-field-hint" style={{ color: 'var(--dir-danger)' }}>
          This needs {reach.send} emails and {left} {left === 1 ? 'is' : 'are'} left today, so Post will post it without the email. Players still see it in the Hub.
        </p>
      )}
      {taxId && <p role="alert" className="dir-field-hint" style={{ color: 'var(--dir-danger)' }}>{TAX_ID_WORDS} Take it out, or untick the email.</p>}
    </div>
  );
}
