import { useEffect, useImperativeHandle, useMemo, useState, type RefObject } from 'react';
import { useCurrentDirector } from '../currentDirector';
import { runsTheOffice } from '../scopedRoles';
import { usePersonnel } from '../hooks/usePersonnel';
import { usePersonnelContacts } from '../hooks/usePersonnelContacts';
import { useBroadcasts, useMailLeft } from '../office/useOffice';
import { DAILY_MAIL_CAP, TAX_ID_WORDS, announcementMail, hasTaxId, postMailId, previewReach, sendQuestion } from '../office/officeCore';
import { deviceElsewhere, fmtWhen } from '../../shared/whenPick';
import { ORG } from '../../org';

/** What the announcement form asks at Post: null, no email; false, stop (a
 *  tax number, or the question was answered No); else run once the post has
 *  its id. `drop` cancels a scheduled email still waiting (Delete, Archive). */
export interface AnnounceEmailHandle {
  prepare(title: string, body: string): null | false | ((id: string) => void);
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
 * Not a second mail path: Post writes the post, then ONE Write to players
 * request to all contracted players (useBroadcasts().send, the same queue,
 * function, daily count, refusals and Sent list), with the same question
 * before it and the same refusal of a tax number. Offered to the Owner and
 * Admins (the rules' isStaff(), the only staff who may write the queue), for
 * a post shown to Everyone: a post for one group has no broadcast audience
 * to match it.
 *
 * A post set to go up later emails at its post time (Grant, 2026-12-20): the
 * request carries `sendAt` and the minute sweep sends it (#send-later). Its id
 * is `postMailId(post, time)`, so the post's form finds it again: saving the
 * post cancels the waiting email and writes it afresh with the post as it now
 * is (a new time, new words, or none if unticked), and Delete and Archive
 * cancel it.
 */
export default function AnnounceEmail({ handle, on, onChange, everyone, at, postId, postAt, fromDraft }: {
  handle: RefObject<AnnounceEmailHandle | null>;
  on: boolean;
  onChange: (on: boolean) => void;
  /** The post is shown to Everyone. */
  everyone: boolean;
  /** When the post goes up, if later than now. */
  at?: number;
  /** The saved post, and when it was set to go up. */
  postId?: string;
  postAt?: number;
  /** The form carries on from a draft, which keeps its own tick. */
  fromDraft: boolean;
}) {
  const me = useCurrentDirector();
  const office = runsTheOffice(me);
  const { personnel } = usePersonnel();
  const { contacts } = usePersonnelContacts();
  const { send, cancel, waiting } = useBroadcasts();
  const left = useMailLeft();
  const [taxId, setTaxId] = useState(false);
  // The saved post's email still waiting to go, found once when the form opens.
  const [pending, setPending] = useState<string | null>(null);
  useEffect(() => {
    if (!office || !postId || !postAt || postAt <= Date.now()) return;
    const id = postMailId(postId, postAt);
    let open = true;
    void waiting(id).then(yes => {
      if (!open || !yes) return;
      setPending(id);
      if (!fromDraft) onChange(true);
    });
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

  useImperativeHandle(handle, () => ({
    prepare(title, body) {
      // Cancelled first, and the new one written only once it is: a waiting
      // email the sweep has already taken cannot be cancelled, and then goes alone.
      const replaced = () => (pending ? cancel(pending) : Promise.resolve(true));
      if (!mails) return pending ? () => { void replaced(); } : null;
      if (hasTaxId(`${title}\n${body}`)) { setTaxId(true); return false; }
      setTaxId(false);
      // A waiting email moved or reworded with its post was asked about already.
      if (!(pending && at) && !window.confirm(sendQuestion(reach, TARGET, at ? fmtWhen(at, TZ, deviceElsewhere(TZ)) : undefined))) return false;
      return id => {
        const mail = { ...announcementMail({ id, title, body }, ORG.publicUrl), ...(at ? { sendAt: at } : {}) };
        void replaced().then(ok => { if (ok) void send(mail, reach, at ? postMailId(id, at) : undefined); });
      };
    },
    drop() { if (pending) void cancel(pending); },
  }), [mails, pending, at, reach, send, cancel]);

  if (!office) return null;
  const n = (k: number) => `${k} player${k === 1 ? '' : 's'}`;
  return (
    <div className="dir-when-group dir-when-email">
      <label className="tick-row">
        <input type="checkbox" className="tick" checked={offered && on} disabled={!offered}
          onChange={e => { onChange(e.target.checked); setTaxId(false); }} />
        <span>
          <strong>Also email everyone</strong>
          <div className="dir-field-hint" style={{ marginTop: 2 }} aria-live="polite">
            {!everyone ? 'Only a post shown to Everyone can also go out by email.'
              : reach.send === 0 ? 'No contracted player has an email on file.'
              : at ? (
                <>
                  <strong>Reaches {n(reach.send)} when it goes up</strong>, {fmtWhen(at, TZ, deviceElsewhere(TZ))}.
                  {reach.noAddress ? ` ${n(reach.noAddress)} with no email on file will not get it.` : ''}
                  {' '}Players get the title and text, with a link to this post. If the day&apos;s emails are used up then, nothing is sent and Messages, Sent says so. Until then, untick this and save to cancel it.
                </>
              )
              : (
                <>
                  <strong>Reaches {n(reach.send)}</strong>
                  {left !== null && <> · <strong>{left} of {DAILY_MAIL_CAP} left today</strong></>}.
                  {reach.noAddress ? ` ${n(reach.noAddress)} with no email on file will not get it.` : ''}
                  {' '}Players get the title and text, with a link to this post. An email cannot be unsent.
                </>
              )}
          </div>
        </span>
      </label>
      {offered && on && tooMany && (
        <p role="alert" className="dir-field-hint" style={{ color: 'var(--dir-danger)' }}>
          This needs {reach.send} emails and {left} {left === 1 ? 'is' : 'are'} left today, so Post will post it without the email. Email it from Messages, Write to players, tomorrow.
        </p>
      )}
      {taxId && <p role="alert" className="dir-field-hint" style={{ color: 'var(--dir-danger)' }}>{TAX_ID_WORDS} Take it out, or untick the email.</p>}
    </div>
  );
}
