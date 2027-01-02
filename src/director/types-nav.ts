import type { Tab } from './types';

export type DirTab = Tab | 'scheduleChanges' | 'scheduleSwap' | 'rotations' | 'announcements' | 'readAloud' | 'today' | 'ensembleHub' | 'ensembles' | 'classes' | 'college' | 'whosOut' | 'documents' | 'lessons' | 'myLessons' | 'messages' | 'signups' | 'personnel' | 'juries' | 'concerts' | 'concertCheckin' | 'gradebook' | 'approvals' | 'requests' | 'directors' | 'history' | 'setup';

export interface DirNavOpts {
  ensembleId?: string;
  date?: string;
  eventId?: string;
  /** A student. In a personnel org it is a person on the paid roster instead:
   *  the roster tab follows the org kind (#personnel) and this goes with it,
   *  travelling as ?person= there and ?student= everywhere else. */
  studentId?: string;
  announcementId?: string;
  /** Open this assignment's sheet on the Assignments tab — so an assignment
   *  is editable from wherever it is listed, not only from that tab. */
  assignmentId?: string;
  /** Open the roster with everyone in `ensembleId` already ticked, so the
   *  contact bar is up and ready (#roster-contact). This is "Email / text
   *  this class" on a group page: the roster is where contacting people
   *  lives, and arriving there with an empty selection is three taps of
   *  nothing. */
  selectAll?: boolean;
  /** Open Change a Day ready to CLOSE school (#close-a-day): its day-cancel
   *  buttons ask which school is closed and say so in the notes and the
   *  banner. Today's "Close a day" is the caller. */
  closing?: boolean;
  /** Open the new form at once, one time (Today's New event and Post
   *  announcement, AISO). The one field that is never in the address or the
   *  history: Back and reload would open the form again. */
  create?: boolean;
}

/** Cross-tab navigation with intent (preselect an ensemble, focus an event, …). */
export type DirNavigate = (tab: DirTab, opts?: DirNavOpts) => void;
