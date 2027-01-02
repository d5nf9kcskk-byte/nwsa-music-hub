import { useState } from 'react';
import { Link } from 'react-router';
import { ClipboardList, ClipboardSignature, ListChecks, MessageCircle } from 'lucide-react';
import { useMyThread } from '../office/useOffice';
import { memberUnread } from '../office/officeCore';

/**
 * "To do" (#player-todo, Dec 2026): what the player has to act on, in one
 * card under the Next rehearsal. Grant, 2026-12-19: the musician should know
 * "what is most important and what is extra info". Before this, a contract to
 * sign was a line at the foot of the old Next call card, a form waited near the
 * bottom of the page, and a new message showed only on its own section. An
 * urgent post is not listed here: it leads the page, under Announcements.
 *
 * Each line names the thing and has ONE button that goes to it. Nothing here
 * is a second copy of a section: the line jumps to the section, or opens the
 * form, as that section's own button does. The card shows only when there is
 * something to do.
 *
 * A new message: Messages marks the thread read as soon as the page loads,
 * so this card latches "new" for the visit the way Messages' own "New" does.
 * No thread in the staff Player view (`personnelId` is '' there).
 */
export function PlayerTodo({ toSign, forms, personnelId, formTo, jump, day }: {
  toSign: boolean;
  forms: { id: string; title: string; deadline?: string }[];
  personnelId: string;
  formTo: (id: string) => string;
  jump: (e: React.MouseEvent, id: string) => void;
  day: (date: string) => string;
}) {
  const { thread } = useMyThread(personnelId);
  const [newMessage, setNewMessage] = useState(false);
  if (personnelId && memberUnread(thread) && !newMessage) setNewMessage(true);

  const items: { key: string; Icon: typeof ListChecks; what: string; sub?: string; act: React.ReactNode }[] = [];
  const go = (id: string, label: string) => (
    <a className="dir-btn dir-btn-primary" href={`#${id}`} onClick={e => jump(e, id)}>{label}</a>
  );
  if (toSign) items.push({ key: 'sign', Icon: ClipboardSignature, what: 'Read and sign your contract', act: go('m-pay', 'Open') });
  if (newMessage) items.push({ key: 'msg', Icon: MessageCircle, what: 'New message from the office', act: go('m-office', 'Read it') });
  for (const f of forms) {
    items.push({
      key: `form-${f.id}`, Icon: ClipboardList, what: f.title,
      sub: f.deadline ? `Form, answers needed by ${day(f.deadline)}` : 'Form',
      act: <Link className="dir-btn dir-btn-primary" to={formTo(f.id)}>Fill it in</Link>,
    });
  }
  if (!items.length) return null;

  return (
    <section className="dir-member-todo" aria-labelledby="m-todo">
      <h2 id="m-todo"><ListChecks size={16} aria-hidden /> To do <span className="dir-member-count">{items.length}</span></h2>
      <ul className="dir-member-todo-list">
        {items.map(({ key, Icon, what, sub, act }) => (
          <li key={key}>
            <Icon size={18} aria-hidden className="dir-member-todo-icon" />
            <div>
              <div className="dir-member-row-title">{what}</div>
              {sub && <div className="dir-member-meta">{sub}</div>}
            </div>
            {act}
          </li>
        ))}
      </ul>
    </section>
  );
}
