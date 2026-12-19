/**
 * The standalone reader's privacy page, its words
 * (docs/fair-copy/reader-standalone.md). A DRAFT until Grant approves them:
 * the page says so in plain sight while PRIVACY_APPROVED is false, and the
 * publish step (scripts/reader-ready.mjs) refuses to publish the reader
 * until it is true. Only Grant's approval changes it. Every sentence must
 * stay true of what the reader keeps: its rules (firestore.reader.rules,
 * storage.reader.rules), its functions (functions/src/readerIndex.ts) and
 * the device code (src/reader/ReaderApp.tsx, partStore.ts). Change what the
 * reader keeps, and these words change in the same pull request.
 * Pure: imports nothing, runs nothing at import. Pinned by
 * readerExport.selfcheck.ts.
 */

/** Grant's approval of the words below. Until then the page is marked a draft and the reader is not published. */
export const PRIVACY_APPROVED = false;

export const DRAFT_NOTE = 'Draft: these words have not been approved yet. They describe what this app does today, and may still change before it opens.';

export interface PrivacySection { heading: string; lines: string[] }

/** `{app}` is the app's name and `{contact}` its support address, from the reader's org config. */
export const PRIVACY: PrivacySection[] = [
  {
    heading: 'What this app keeps',
    lines: [
      'Your account: your email address. If you sign in with Google, also the name and picture Google gives with it. {app} does not show them or use them for anything.',
      'Your music: the PDFs you add, any recording you attach to a piece, and the pictures you put on your marks. With them, the title, composer and tags you give each piece, and your setlists.',
      'Your marks on each piece, and its settings (zoom, margins, bookmarks and the like).',
    ],
  },
  {
    heading: 'Who can see it',
    lines: [
      'Only you, signed in to your own account. {app} has no sharing: nothing you keep is sent to anyone.',
      'It is stored with Google\'s Firebase, the service that runs {app}. The person who runs {app} can reach the stored files through Google\'s own tools, as with any online service. They do not look at them, except to fix a problem you write in about.',
    ],
  },
  {
    heading: 'On this device',
    lines: [
      'So your music opens with no signal, this device keeps a copy of the pieces you open, their recordings and pictures, your lists and your marks, and which piece you had open.',
      'Sign out removes them from this device. Signing in with another account removes the last person\'s first.',
      'It also remembers your display choices, such as pen colours, text size and the metronome\'s speed. Those stay on this device until you clear the browser\'s data for this site.',
      'The tuner listens through the microphone only while it is open. It records nothing and sends nothing.',
    ],
  },
  {
    heading: 'What it does not do',
    lines: [
      'No advertising, no tracking, and no measuring of how you use it. {app} does not sell or share anything about you.',
      'Google keeps ordinary records of each request to the service (such as the time and the device\'s internet address) for a short time, to run it and keep it safe.',
    ],
  },
  {
    heading: 'How long, and how to take it back',
    lines: [
      'Everything stays until you delete it. Deleting a piece deletes its file, its recording and your marks on it at once.',
      'A mark you erase is kept, marked as erased, so you can bring it back. It goes when its piece goes, and Export everything includes it.',
      'Export everything gives you all of it as ZIP files: your PDFs, recordings, pictures, and a list of your pieces, setlists, marks and settings.',
      'Delete my account deletes everything above and your sign-in, and signs you out on every device. It cannot be undone. A note that an account was deleted is kept, so a device still signed in cannot put anything back: it holds the account\'s id and the time, and nothing about you.',
      'Questions: write to {contact}.',
    ],
  },
];

/** The sections with the app's name and address put in. */
export const privacyText = (app: string, contact: string): PrivacySection[] =>
  PRIVACY.map(s => ({ heading: s.heading, lines: s.lines.map(l => l.split('{app}').join(app).split('{contact}').join(contact)) }));
