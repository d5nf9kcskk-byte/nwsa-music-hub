/**
 * The only places that may cut words short (#no-cut-words): a preview of a longer text that opens in full with one tap.
 * A title, a name, a date, an amount, a label or a button is never on this list. `css` is the selector as the
 * stylesheet writes it; `code` is a piece of the line that cuts in a .ts or .tsx file.
 * scripts/cut-words.selfcheck.mjs (CI) refuses any other text-cutting rule in src/, and scripts/button-fit.mjs (by hand,
 * in a browser) skips the `css` ones.
 */
export const PREVIEWS = [
  { file: 'src/shared/personnelLook.css', css: '.dir-app .off-row:not([aria-expanded]) .off-row-sub', why: 'the first lines of a message; the row opens it' },
  { file: 'src/shared/ClampedText.tsx', code: 'maxHeight: `${lines', css: ':has(+ .clamped-text-toggle)', why: 'the start of a long announcement; "Read more" opens it' },
  { file: 'src/director/requests/MemberRequestsView.tsx', code: 'r.note.slice(0, 60)', why: 'the start of a player\'s note; the row opens it' },
  { file: 'src/director/drafts.ts', code: 't.slice(0, max)', why: 'the start of a saved draft; the row opens it' },
  { file: 'src/shared/announcementPreview.ts', code: 'flat.slice(0, max)', why: 'the start of an announcement; the card or banner opens it' },
  { file: 'src/shared/pushAlerts.ts', code: 'body.slice(0, MAX_BODY - 1)', why: 'a phone alert, which the phone itself cuts; a tap opens the whole message' },
  { file: 'src/shared/quiz.ts', code: 'one.slice(0, 57)', why: 'a column heading in a downloaded spreadsheet, not on a screen' },
];

/** The school's own, until its pull request takes them out. Nothing may be added here. */
export const LEFT = [
  ['src/director/director.css', '.dir-header-sub'],
  ['src/director/director.css', '.dir-roster-name'],
  ['src/director/director.css', '.dir-note-content'],
  ['src/director/director.css', '.dir-group-picker-names'],
  ['src/director/director.css', '.dir-rep-title'],
  ['src/director/director.css', '.dir-header-sub .dir-panel-tag'],
  ['src/director/director.css', '.dir-detail-contact-row span'],
  ['src/director/director.css', '.dir-attach-name'],
  ['src/director/director.css', '.dir-ann-linkchip-label'],
  ['src/director/locations/locations.css', '.dir-loc-sub'],
  ['src/director/messages/messages.css', '.dir-msg-topic'],
  ['src/director/quiet/quiet.css', '.dir-roster-name > .dir-open-title'],
  ['src/director/signups/signups.css', '.dir-signup-share-url'],
  ['src/director/teacher/lessonLog.css', '.dir-log-attachment-open'],
  ['src/director/uiUpdates.css', '.dir-menu-title'],
  ['src/director/uiUpdates.css', '.dir-fm-btn-label'],
  ['src/director/uiUpdates.css', '.dir-fm-opt-label'],
  ['src/director/uiUpdates.css', '.dir-assign-card-desc'],
  ['src/director/uiUpdates.css', '.dir-seat-piece-title'],
  ['src/director/uiUpdates.css', '.dir-seat-share-url'],
  ['src/director/uiUpdates.css', '.dir-chart-seat-name'],
  ['src/director/uiUpdates.css', '.dir-grade-who .dir-assign-instr'],
  ['src/director/uiUpdates.css', '.dir-app .dir-header .dir-header-title, .dir-app .dir-header .dir-header-sub'],
  ['src/public/components/subscribeButton.css', '.pub-subw-url'],
  ['src/public/pubEventShell.css', '.pub-event-actionbar-venue'],
  ['src/public/pubShell.css', '.pub-header .pub-brand > span:last-child'],
  ['src/public/public.css', '.pub-announce-file-name'],
  ['src/public/quietPublic.css', '.pub-nav-says > small'],
  ['src/public/signup.css', '.pub-signup-alert-sub'],
  ['src/public/uiUpdates.css', '.pub-fm-btn-label'],
  ['src/public/uiUpdates.css', '.pub-fm-opt-label'],
  ['src/public/PublicLayout.tsx', 'textOverflow'],
];
