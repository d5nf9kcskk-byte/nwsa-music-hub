import { useImperativeHandle, useMemo, useState, type RefObject } from 'react';
import { useCurrentDirector } from '../currentDirector';
import { runsTheOffice } from '../scopedRoles';
import { usePersonnel } from '../hooks/usePersonnel';
import { usePersonnelContacts } from '../hooks/usePersonnelContacts';
import { useBroadcasts, useMailLeft } from '../office/useOffice';
import { DAILY_MAIL_CAP, TAX_ID_WORDS, announcementMail, hasTaxId, previewReach, sendQuestion } from '../office/officeCore';
import { ORG } from '../../org';

/** What the announcement form asks at Post: null, no email; false, stop (a
 *  tax number, or the question was answered No); else send once the post has its id. */
export interface AnnounceEmailHandle {
  prepare(title: string, body: string): null | false | ((id: string) => void);
}

const TARGET = 'all contracted players';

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
 * a post shown to Everyone that goes up now: a post for one group has no
 * broadcast audience to match it, and a scheduled post would email before
 * players could see it.
 */
export default function AnnounceEmail({ handle, on, onChange, everyone, scheduling }: {
  handle: RefObject<AnnounceEmailHandle | null>;
  on: boolean;
  onChange: (on: boolean) => void;
  /** The post is shown to Everyone. */
  everyone: boolean;
  /** The post is scheduled to go up later. */
  scheduling: boolean;
}) {
  const me = useCurrentDirector();
  const office = runsTheOffice(me);
  const { personnel } = usePersonnel();
  const { contacts } = usePersonnelContacts();
  const { send } = useBroadcasts();
  const left = useMailLeft();
  const [taxId, setTaxId] = useState(false);
  const reach = useMemo(
    () => previewReach({ audience: 'all' }, personnel.map(p => ({ id: p.id, section: p.section, status: p.status })), id => contacts[id]?.email),
    [personnel, contacts]);
  const offered = office && everyone && !scheduling;
  // The function sends all of a message or none of it: one over what is left goes nowhere.
  const tooMany = left !== null && reach.send > left;
  const mails = offered && on && reach.send > 0 && !tooMany;

  useImperativeHandle(handle, () => ({
    prepare(title, body) {
      if (!mails) return null;
      if (hasTaxId(`${title}\n${body}`)) { setTaxId(true); return false; }
      setTaxId(false);
      if (!window.confirm(sendQuestion(reach, TARGET))) return false;
      return id => { void send(announcementMail({ id, title, body }, ORG.publicUrl), reach); };
    },
  }), [mails, reach, send]);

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
              : scheduling ? 'Only a post that goes up now can also go out by email. When this one is up, email it from Messages, Write to players.'
              : reach.send === 0 ? 'No contracted player has an email on file.'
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
