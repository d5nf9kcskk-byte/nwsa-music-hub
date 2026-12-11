import { useEffect, useState } from 'react';
import { Link2, MessageCircle } from 'lucide-react';
import { ThreadPanel } from './ThreadPanel';
import { useMyThread, useSectionLinks, useThread } from './useOffice';
import { linkOk, memberUnread } from './officeCore';
import './office.css';

/**
 * A player's messages (#messages): their private thread with the office, and
 * their section's group-chat link. The thread is theirs alone (rules: a
 * player reads and writes only `threads/<their personnelId>`); every Owner and
 * Director sees it. There is no player-to-player messaging here: the section
 * link points at a WhatsApp/WeChat/GroupMe group that lives elsewhere.
 */
export function MemberMessages({ personnelId, section, mutedStyle }: {
  personnelId: string; section: string; mutedStyle: React.CSSProperties;
}) {
  const { messages, send } = useThread(personnelId, 'member');
  const { thread, markRead } = useMyThread(personnelId);
  const { links } = useSectionLinks(false);
  // "New" stays on for this visit even though opening the card marks it read.
  const [wasNew, setWasNew] = useState(false);
  const unread = memberUnread(thread);
  if (unread && !wasNew) setWasNew(true);
  useEffect(() => { if (thread && memberUnread(thread)) markRead(thread); }, [thread, markRead]);
  const link = Object.entries(links).find(([s]) => s.trim().toLowerCase() === section.trim().toLowerCase())?.[1];

  return (
    <>
      <section aria-labelledby="m-office">
        <h2 id="m-office">
          <MessageCircle size={14} /> Messages
          {wasNew && <>{' '}<span className="off-badge">New<span className="off-sr"> message</span></span></>}
        </h2>
        <ThreadPanel messages={messages} mine="member" onSend={send} draftKey={`hub.msgDraft.${personnelId}`}
          placeholder="Write to the office."
          empty="Write to the office here: a question, a conflict, a change. Only the office sees it." />
        <p style={{ ...mutedStyle, marginTop: 8 }}>
          Only the office sees this, and gets an email when you write. For anything about pay, use this, not email.
          Never type a Social Security or bank number here.
        </p>
        <p style={{ ...mutedStyle, marginTop: 8 }}>Can't make a rehearsal or concert? Use Requests below so the office can excuse you.</p>
      </section>
      {link && linkOk(link) && (
        <section aria-labelledby="m-chat">
          <h2 id="m-chat"><Link2 size={14} /> {section} chat</h2>
          <a className="dir-tool-btn" style={{ minHeight: 44 }} href={link} target="_blank" rel="noopener noreferrer">Join your section chat</a>
          <p style={{ ...mutedStyle, marginTop: 8 }}>A group chat run by your section, outside the Hub. The office does not read it.</p>
        </section>
      )}
    </>
  );
}
