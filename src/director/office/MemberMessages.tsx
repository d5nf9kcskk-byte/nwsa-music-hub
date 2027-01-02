import { useEffect, useState } from 'react';
import { ExternalLink, Link2, MessageCircle } from 'lucide-react';
import { ThreadPanel } from './ThreadPanel';
import { useMyThread, useSectionLinks, useThread } from './useOffice';
import { TAX_ID_WORDS, linkOk, memberUnread, msgDraftKey } from './officeCore';
import './office.css';

/**
 * A player's messages (#messages): their private thread with the office, and
 * their section's group-chat link. The thread is theirs alone (rules: a
 * player reads and writes only `threads/<their personnelId>`); every Owner and
 * Director sees it. There is no player-to-player messaging here: the section
 * link points at a WhatsApp/WeChat/GroupMe group that lives elsewhere.
 */
export function MemberMessages({ personnelId, sections, mutedStyle, toRequests }: {
  /** Every section the player plays in on their calls (playerSections): a
   *  doubler gets each section's chat, labelled by section. */
  personnelId: string; sections: string[]; mutedStyle: React.CSSProperties;
  /** Goes to the Requests card, as its chip does. */
  toRequests: () => void;
}) {
  const { messages, send } = useThread(personnelId, 'member');
  const { thread, markRead } = useMyThread(personnelId);
  const { links } = useSectionLinks(false);
  // "New" stays on for this visit even though opening the card marks it read.
  const [wasNew, setWasNew] = useState(false);
  const unread = memberUnread(thread);
  if (unread && !wasNew) setWasNew(true);
  useEffect(() => { if (thread && memberUnread(thread)) markRead(thread); }, [thread, markRead]);
  const chats = sections
    .map(section => ({ section, link: Object.entries(links).find(([s]) => s.trim().toLowerCase() === section.trim().toLowerCase())?.[1] }))
    .filter((c): c is { section: string; link: string } => !!c.link && linkOk(c.link));

  return (
    <>
      <section aria-labelledby="m-office">
        <h3 id="m-office">
          <MessageCircle size={14} /> Messages
          {wasNew && <>{' '}<span className="off-badge">New<span className="off-sr"> message</span></span></>}
        </h3>
        <ThreadPanel messages={messages} mine="member" onSend={send} draftKey={msgDraftKey(personnelId)}
          placeholder="Write to the office."
          emailLabel="Also email the office that I wrote"
          emailHint="Tick this if it cannot wait. The email does not show your message. At most one goes every two hours."
          empty="Write to the office here: a question, a conflict, a change. Only the office sees it." />
        <p style={{ ...mutedStyle, marginTop: 8 }}>
          Only the office sees this. For anything about pay, use this, not email.
          {' '}{TAX_ID_WORDS}
        </p>
        <p style={{ ...mutedStyle, marginTop: 8 }}>
          Sick? Tap “I am sick”, then “Send sick notice”. The office is emailed for you.
        </p>
        {/* Opens the sick choice in Requests, the one form that carries it (#sick-notice). */}
        <button type="button" className="dir-tool-btn" style={{ minHeight: 44 }}
          onClick={() => {
            const s = document.getElementById('m-req-kind') as HTMLSelectElement | null;
            if (!s) return;
            s.value = 'sick';
            s.dispatchEvent(new Event('change', { bubbles: true }));
            toRequests(); // the heading gets the focus there: an iPhone opens a list that is given it by a tap
          }}>
          I am sick
        </button>
      </section>
      {chats.length > 0 && (
        <section aria-labelledby="m-chat">
          <h3 id="m-chat"><Link2 size={14} /> {chats.length === 1 ? `${chats[0].section} chat` : 'Section chats'}</h3>
          {/* One row a chat, a hairline between (Grant, 2026-12-19: a list, never a pile of buttons). */}
          <ul className="dir-line-list">
            {chats.map(c => (
              <li key={c.section}>
                <a className="dir-line-item" href={c.link} target="_blank" rel="noopener noreferrer">
                  <MessageCircle aria-hidden />
                  <span className="dir-line-text"><span className="dir-line-name">Join the {c.section} chat</span></span>
                  <ExternalLink className="dir-line-go" aria-hidden />
                </a>
              </li>
            ))}
          </ul>
          <p style={{ ...mutedStyle, marginTop: 8 }}>
            {chats.length === 1 ? 'A group chat run by your section, outside the Hub. The office does not read it.' : 'Group chats run by each section, outside the Hub. The office does not read them.'}
          </p>
        </section>
      )}
    </>
  );
}
