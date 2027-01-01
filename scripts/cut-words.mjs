/**
 * The only places that may cut words short (#no-cut-words): a preview of a longer text that opens in full with one tap.
 * A title, a name, a date, an amount, a label or a button is never on this list. `css` is the selector as the
 * stylesheet writes it; `code` is a piece of the line that cuts in a .ts or .tsx file.
 * scripts/cut-words.selfcheck.mjs (CI) refuses any other text-cutting rule in src/, and scripts/button-fit.mjs (by hand,
 * in a browser) skips the `css` ones.
 */
export const PREVIEWS = [
  { file: 'src/shared/personnelLook.css', css: '.dir-app .off-row:not([aria-expanded]) .off-row-sub', why: 'the first lines of a message; the row opens it' },
  { file: 'src/director/director.css', css: '.dir-note-content', why: 'the first lines of a progress note; a tap on the card opens it' },
  { file: 'src/director/uiUpdates.css', css: '.dir-assign-card-desc', why: 'the first lines of an assignment\'s instructions; a tap on the card opens it' },
  { file: 'src/shared/ClampedText.tsx', code: 'maxHeight: `${lines', css: ':has(+ .clamped-text-toggle)', why: 'the start of a long announcement; "Read more" opens it' },
  { file: 'src/director/requests/MemberRequestsView.tsx', code: 'r.note.slice(0, 60)', why: 'the start of a player\'s note; the row opens it' },
  { file: 'src/director/drafts.ts', code: 't.slice(0, max)', why: 'the start of a saved draft; the row opens it' },
  { file: 'src/shared/announcementPreview.ts', code: 'flat.slice(0, max)', why: 'the start of an announcement; the card or banner opens it' },
  { file: 'src/shared/pushAlerts.ts', code: 'body.slice(0, MAX_BODY - 1)', why: 'a phone alert, which the phone itself cuts; a tap opens the whole message' },
  { file: 'src/shared/quiz.ts', code: 'one.slice(0, 57)', why: 'a column heading in a downloaded spreadsheet, not on a screen' },
];
