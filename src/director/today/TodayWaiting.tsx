import { ChevronRight, Inbox, Mail } from 'lucide-react';
import { useMemberRequests } from '../hooks/useMemberRequests';
import { useThreads } from '../office/useOffice';
import { staffUnread } from '../office/officeCore';
import { useParentMessages } from '../hooks/useParentMessages';
import { ORG } from '../../org';
import type { DirNavigate } from '../types-nav';

/** The icon, the words (they wrap beside it) and the arrow of the Coming up rows. 20px is 44 with the strip's own padding. */
const LINE = { display: 'flex', alignItems: 'center', gap: 10, minHeight: 20 } as const;

/**
 * Today's "waiting for you" lines on a personnel org: players' requests not
 * yet answered, and unread messages. The same counts as the Requests and
 * Messages badges in the menu (MemberRequestsBadge, OfficeNavBadge plus new
 * Contact Us messages), so Today and the menu cannot disagree. Loaded by
 * TodayView through an __ORG_PERSONNEL__ ternary, so the school never ships it.
 */
export default function TodayWaiting({ onNavigate }: { onNavigate: DirNavigate }) {
  const requests = useMemberRequests().requests.filter(r => r.status === 'pending').length;
  const { threads } = useThreads();
  const { messages } = useParentMessages(ORG.features.contactForm);
  const unread = threads.filter(staffUnread).length + messages.filter(m => m.status === 'new').length;
  return (
    <>
      {requests > 0 && (
        <button className="dir-roll-nudge" onClick={() => onNavigate('requests')}>
          <span style={LINE}>
            <Inbox size={15} style={{ flexShrink: 0 }} />
            <span>{requests} {requests === 1 ? 'request' : 'requests'} waiting for your answer</span>
            <ChevronRight size={15} className="dir-up-chev" />
          </span>
        </button>
      )}
      {unread > 0 && (
        <button className="dir-roll-nudge" onClick={() => onNavigate('messages')}>
          <span style={LINE}>
            <Mail size={15} style={{ flexShrink: 0 }} />
            <span>{unread} unread {unread === 1 ? 'message' : 'messages'}</span>
            <ChevronRight size={15} className="dir-up-chev" />
          </span>
        </button>
      )}
    </>
  );
}
