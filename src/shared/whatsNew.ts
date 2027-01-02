/**
 * Temporary "What's New" entries for Hub update summaries.
 * Leave empty when there is nothing new — the banner renders nothing.
 *
 * audience: 'staff' = director menu only; 'public' = public menu;
 * 'both' = either surface when relevant.
 *
 * Launch day 2026-08-13: keep the PUBLIC home clean (no public/both entries
 * dated today). Staff-only tips are fine. From 2026-08-14 onward, public
 * entries may ship again per `.cursor/rules/whats-new.mdc`.
 *
 * Agents: when shipping Hub changes, follow `.cursor/rules/whats-new.mdc`
 * and update this file in the same commit when the rule says to.
 */
import { ORG } from '../org';

/** Build-time fold (vite.config.ts define): personnel-org entries must not
 *  leave a single contract/personnel string in a school bundle. */
declare const __ORG_PERSONNEL__: boolean;
/** The same, for YouTube in the reader (#reader-youtube). */
declare const __ORG_YOUTUBE__: boolean;

export type WhatsNewAudience = 'staff' | 'public' | 'both';

export interface WhatsNewEntry {
  /** Stable id for localStorage dismiss (bump when re-showing the same topic). */
  id: string;
  date: string; // YYYY-MM-DD
  title: string;
  bullets: string[];
  audience: WhatsNewAudience;
  /** Optional: hide after this date (inclusive). */
  expires?: string;
  /** For a personnel org (adult orchestra). A personnel build shows ONLY
   *  these: its staff never used the school's Hub, so the school's history is
   *  noise to them (WhatsNewBanner.tsx). */
  personnel?: boolean;
}

export const WHATS_NEW: WhatsNewEntry[] = [
  // The conductor's Rehearsal panel (#rehearsal-panel). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2027-01-02-rehearsal-panel',
    personnel: true,
    date: '2027-01-02',
    title: 'In a score: the rehearsal order and who is there',
    audience: 'staff' as const,
    expires: '2027-02-01',
    bullets: [
      'Open any score or part and tap the clipboard at the top. The rehearsal order and the players for the rehearsal you are in come up together. Tap the page to put them away.',
      'It opens on the rehearsal going on now, or the next one. Pick another by its name at the top.',
    ],
  }] : []),
  // Page turns that follow a recording (#reader-follow). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2027-01-02-reader-follow',
    personnel: true,
    date: '2027-01-02',
    title: 'In a part: pages that turn with your recording',
    audience: 'both' as const,
    expires: '2027-02-01',
    bullets: [
      'Play a recording of the piece, tap the sliders button beside Play, then Remember my page turns. Turn the pages as you listen. Next time they turn by themselves, at any speed.',
      'Each turn is a line on the timeline. Move one or delete it in the same place. A turn you make yourself always counts first.',
      'It works for a recording you added, one shared with you, and one you made of yourself. Only you have these turns.',
    ],
  }] : []),
  // A player changes their own contact details (#my-profile). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2027-01-02-my-profile',
    personnel: true,
    date: '2027-01-02',
    title: 'Players can change their own details',
    audience: 'both' as const,
    expires: '2027-02-01',
    bullets: [
      'On a player\u2019s own page, My profile shows their email, phone, mailing address and how they are paid, with a button to change them.',
      'The office sees the change in Personnel at once, and the personnel sheet gets the new email and phone.',
    ],
  }] : []),
  // A player's own order of the pages (#reader-rearrange). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2027-01-02-reader-rearrange',
    personnel: true,
    date: '2027-01-02',
    title: 'In a part: put the pages in your own order',
    audience: 'both' as const,
    expires: '2027-02-01',
    bullets: [
      'Open "…", Edition, Rearrange. Drag a page where you want it, turn it, copy it, take it out, or add a blank page.',
      'Only you see it. Your marks stay on their pages, and Put back as posted is always there.',
      'Save and Print now give you the pages as you have them: cropped, straightened and in your order. To get the pages as posted, turn that off under Settings, Annotations.',
    ],
  }] : []),
  // Every question in the Hub's own box (#own-question). Both sites: a personnel build shows only its own entries.
  {
    id: '2027-01-02-own-question',
    personnel: __ORG_PERSONNEL__,
    date: '2027-01-02',
    title: 'Delete, Send and Sign out always answer',
    audience: 'staff' as const,
    expires: '2027-01-31',
    bullets: ['In Safari on an iPhone, some buttons did nothing after you swiped back. Now every question shows on the page, with a button that says what it does.'],
  },
  // Save all my parts, the short menus, and the small tidy-ups (#save-all, #short-menu, #empty-section). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2027-01-02-save-all-parts',
    personnel: true,
    date: '2027-01-02',
    title: 'Save all your parts at once',
    audience: 'public' as const,
    expires: '2027-01-31',
    bullets: [
      'My parts: "Save all my parts as one PDF" saves the whole concert in order, with your marks.',
      'On a phone, your page has four places and More. More lists the rest, Help included.',
      'In the Hub menu, Announcements, Repertoire, Documents and Forms each have their own line. Concert Season is now called Concerts.',
      'Home is shorter: announcements, today, and what is coming up.',
    ],
  }, {
    id: '2027-01-02-office-tidy',
    personnel: true,
    date: '2027-01-02',
    title: 'Messages and Personnel, tidied',
    audience: 'staff' as const,
    expires: '2027-01-31',
    bullets: [
      'Messages: Chat links and Website form are now under More. More shows how many website messages are new.',
      'Personnel: an empty section with no chairs needed typed in has "Take off this concert". "Put it back" undoes it.',
    ],
  }] : []),
  // Tacet pieces keep their place (#score-book, #library-shelf). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2027-01-02-tacet-in-place',
    personnel: true,
    date: '2027-01-02',
    title: 'Tacet pieces keep their place',
    audience: 'staff' as const,
    expires: '2027-01-31',
    bullets: [
      'The score book and the Music Library now show every piece in concert order, tacet pieces too.',
      'A musician\u2019s book has a TACET page for each piece they are not in.',
      'A file you add with the name Score is now treated as the score.',
      'On slow internet, a score on an iPad or a computer no longer stays blank while its page pictures load.',
    ],
  }] : []),
  // What the look over AISO's screens put right, on the school's (#hub-check). School builds.
  ...(__ORG_PERSONNEL__ ? [] : [{
    id: '2027-01-02-hub-check-school',
    date: '2027-01-02',
    title: 'Your words are kept, and Back keeps your place',
    audience: 'both' as const,
    expires: '2027-01-16',
    bullets: [
      'A form asks "Discard changes?" before it throws away what you typed.',
      'On a phone, a page opens at its top, and Back returns to where you were.',
      'The first screen opens faster, and words that were cut, split or too faint are whole and clear.',
    ],
  }]),
  // The marking bar is its own handle (#reader-bar-grab). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2027-01-01-reader-bar-grab',
    personnel: true,
    date: '2027-01-01',
    title: 'Marking: move the bar by any part of it',
    audience: 'staff' as const,
    expires: '2027-01-31',
    bullets: ['Touch the marking bar anywhere, even on a button, and slide up or down: the bar comes along. A tap still presses the button.'],
  }] : []),
  // The look pass over every AISO screen (#hub-check). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2027-01-02-hub-check-office',
    personnel: true,
    date: '2027-01-02',
    title: 'Fewer buttons in the office',
    audience: 'staff' as const,
    expires: '2027-01-31',
    bullets: [
      'Calendar: Import and Quick Add are now under More.',
      'Forms: New form opens at once, and a form keeps its less used buttons under More.',
      'Contract templates: one list says what a new template starts from.',
      'Take Roll shows the calls around today. Other dates opens the rest.',
      'Player view: pick the player and the order from two lists. Back closes it.',
      'A form asks before it throws away what you typed, and Back closes what is open.',
      'History names a posted part, says a thing done many times once, and no longer lists what the Hub did by itself.',
    ],
  }, {
    id: '2027-01-02-hub-check-players',
    personnel: true,
    date: '2027-01-02',
    title: 'Your page: one list for requests, and Back keeps your place',
    audience: 'public' as const,
    expires: '2027-01-31',
    bullets: [
      'Under Requests, choose what it is about from one list.',
      'Open a rehearsal or a concert and go back: your page is where you left it.',
      'A form asks before it throws away what you typed.',
    ],
  }] : []),
  // The layer's name on the marking bar alone (#reader-layer-name). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2027-01-01-reader-layer-name',
    personnel: true,
    date: '2027-01-01',
    title: 'More room for the music while you mark',
    audience: 'staff' as const,
    expires: '2027-01-31',
    bullets: ['The row about layers at the top of the page is gone. The marking bar names the layer you are writing on. Tap the name to change it. A layer everyone sees fills the button with its color.'],
  }] : []),
  {
    id: '2027-01-01-sign-on-phone',
    date: '2027-01-01',
    title: 'Field trip forms: signing works again, and long answers fit their lines',
    audience: 'staff',
    expires: '2027-01-15',
    bullets: ['The box to sign in now opens in the middle of the screen.'],
  },
  // White-out is the page's own colour (#reader-sepia). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2027-01-02-reader-own-boxes',
    personnel: true,
    date: '2027-01-02',
    title: 'The reader asks in its own boxes',
    audience: 'both' as const,
    expires: '2027-01-16',
    bullets: ['Go to page, Send and Clear now ask in the reader itself, not in a grey browser box.'],
  }] : []),
  ...(__ORG_PERSONNEL__ ? [{
    id: '2027-01-02-reader-white-out-sepia',
    personnel: true,
    date: '2027-01-02',
    title: 'White-out matches the Sepia page',
    audience: 'both' as const,
    expires: '2027-01-16',
    bullets: ['With Sepia on, white-out is now cream like the page. Turn Sepia off and it is white again, at once. Saved and printed copies stay white.'],
  }] : []),
  ...(__ORG_PERSONNEL__ ? [{
    id: '2027-01-02-reader-icons-wood-block',
    personnel: true,
    date: '2027-01-02',
    title: 'A low wood block, and pictures in the reader menu',
    audience: 'both' as const,
    expires: '2027-01-16',
    bullets: [
      'The metronome has a low wood block beside the high one.',
      'Every row in the first list of the reader\'s "…" menu has its own small picture.',
    ],
  }] : []),
  {
    id: '2027-01-01-gradebook-sideways',
    date: '2027-01-01',
    title: 'Gradebook: it shows when there is more to the right',
    audience: 'staff',
    expires: '2027-01-15',
    bullets: [
      'When the table has more columns than fit, its right edge is shaded and a line above it says to swipe.',
      'On a phone, the student\'s name stays in view while you swipe.',
    ],
  },
  // Rename a posted part (#part-rename). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2027-01-02-part-rename',
    personnel: true,
    date: '2027-01-02',
    title: 'Parts: a posted part can be renamed',
    audience: 'staff' as const,
    expires: '2027-01-16',
    bullets: [
      'Owners, Admins and Librarians have a Rename button beside each part, in Repertoire and in My parts in Player view.',
      'The name decides who gets the part: "Trumpet 2 & 3" goes to both chairs. The music and everyone\'s marks stay as they are.',
    ],
  }] : []),
  // Small reader fixes. Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2027-01-02-reader-typing-undo',
    personnel: true,
    date: '2027-01-02',
    title: 'Reader: undo while typing',
    audience: 'both' as const,
    expires: '2027-01-16',
    bullets: ['With a keyboard, Cmd or Ctrl and Z in a box you are typing in now undoes your typing, not a pen line on the page.'],
  }] : []),
  // Select takes a whole mark by any part of it (#reader-select-part). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2027-01-02-reader-select-part',
    personnel: true,
    date: '2027-01-02',
    title: 'Select: touch any part of a mark',
    audience: 'both' as const,
    expires: '2027-01-31',
    bullets: ['In the reader, a loop that catches any part of a line, shape, stamp, words or picture now takes the whole thing.'],
  }] : []),
  ...(__ORG_PERSONNEL__ ? [{
    id: '2027-01-02-reader-cards-shrink',
    personnel: true,
    date: '2027-01-02',
    title: 'Cards go back into their button',
    audience: 'both' as const,
    expires: '2027-01-16',
    bullets: ['Shutting Bookmarks, the "…" menu, the title list or the Setlist in the reader now shrinks it back into the button it came from.'],
  }] : []),
  // Messages sent for the office show as sent (#sent-shows). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2027-01-01-sent-shows',
    personnel: true,
    date: '2027-01-01',
    title: 'Messages: what you sent is easier to find',
    audience: 'staff' as const,
    expires: '2027-01-15',
    bullets: [
      'Conversations now also lists each message sent to a section, a call, one player or everyone. Tap it to see who got it.',
      'Players who have only been sent such a message are listed below the conversations.',
      'Sent says who each message is from and who it went to. "Sent" means it is on the player\'s page in the Hub, and "Emailed" means an email went too.',
    ],
  }] : []),
  // Long email addresses (#no-cut-words). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2027-01-02-reader-setlist-search',
    personnel: true,
    date: '2027-01-02',
    title: 'Search the setlist while reading',
    audience: 'both' as const,
    expires: '2027-01-16',
    bullets: ['The Setlist in the reader has a search box: type a title, or a composer where the list names one.'],
  }] : []),
  ...(__ORG_PERSONNEL__ ? [{
    id: '2027-01-01-long-emails',
    personnel: true,
    date: '2027-01-01',
    title: 'Long email addresses are easier to read',
    audience: 'staff' as const,
    expires: '2027-01-15',
    bullets: ['A long email address in a list, a card or a message now turns to the next line after the @ or a dot. Copying it still gives the plain address. A box you type one in does the same, where it fits.'],
  }] : []),
  // The piano's two cards (#reader-piano-cards). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2027-01-02-reader-piano-bars',
    personnel: true,
    date: '2027-01-02',
    title: 'More music above the piano',
    audience: 'both' as const,
    expires: '2027-01-16',
    bullets: ['Opening the piano puts the bars away, so the music fills the screen above the keys. Tap the middle of the page to bring them back.'],
  }] : []),
  ...(__ORG_PERSONNEL__ ? [{
    id: '2027-01-01-reader-piano-cards',
    personnel: true,
    date: '2027-01-01',
    title: 'Piano: its cards open out of their button',
    audience: 'staff' as const,
    expires: '2027-01-31',
    bullets: ['On the reader\'s piano, the sound and settings cards now open out of their button, and each family of sounds has an icon.'],
  }] : []),
  // The grid under two fingers, in Crop. Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2027-01-02-reader-crop-done',
    personnel: true,
    date: '2027-01-02',
    title: 'Crop fades away',
    audience: 'both' as const,
    expires: '2027-01-16',
    bullets: ['Done and Cancel in Crop now fade back to your music instead of jumping.'],
  }] : []),
  ...(__ORG_PERSONNEL__ ? [{
    id: '2027-01-01-reader-crop-grid',
    personnel: true,
    date: '2027-01-01',
    title: 'Crop: a grid under two fingers',
    audience: 'staff' as const,
    expires: '2027-01-31',
    bullets: ['In Crop, the grid now shows while two fingers size or move the page, so staves can be lined up.'],
  }] : []),
  // Swipe to delete with Undo, and no browser boxes, in Bookmarks and Layers (#reader-swipe). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2027-01-01-reader-swipe',
    personnel: true,
    date: '2027-01-01',
    title: 'Bookmarks and layers: swipe to delete',
    audience: 'staff' as const,
    expires: '2027-01-31',
    bullets: [
      'Swipe a bookmark or one of your own layers to the left, then tap Delete. Undo brings it back.',
      'Naming or deleting a layer no longer opens a browser box. The card does it itself.',
    ],
  }] : []),
  // The tuner's instruments by key and name (#reader-practice). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2027-01-01-reader-tuner-keys',
    personnel: true,
    date: '2027-01-01',
    title: 'Tuner: pick your instrument by name',
    audience: 'staff' as const,
    expires: '2027-01-31',
    bullets: [
      'Tuner, Settings, Transposition now lists instruments by key and name, such as A\u00a0·\u00a0clarinet or F\u00a0·\u00a0horn.',
    ],
  }] : []),
  // A recording and a take are renamed and deleted in their own card (#reader-no-popups). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2027-01-01-reader-no-popups',
    personnel: true,
    date: '2027-01-01',
    title: 'Recordings: rename and delete without pop-up boxes',
    audience: 'both' as const,
    expires: '2027-01-31',
    bullets: ['Renaming or deleting a recording or a take now asks inside the reader, with Cancel beside it, and no longer in a browser pop-up box.'],
  }] : []),
  // Take Roll asks before it marks a call still to come (#roll-ahead). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2027-01-01-roll-ahead',
    personnel: true,
    date: '2027-01-01',
    title: 'Take Roll asks before it marks a coming rehearsal',
    audience: 'staff' as const,
    expires: '2027-01-15',
    bullets: [
      'Late, Absent or Excused on a rehearsal or concert that has not started now asks you first. One tap used to save it.',
      'Once the call has started, one tap marks it, as before.',
    ],
  }] : []),
  // A piece taken off a rehearsal stays off (#piece-unlink). Both builds.
  {
    id: '2027-01-01-piece-unlink',
    date: '2027-01-01',
    title: 'A piece you take off a rehearsal stays off',
    audience: 'staff',
    expires: '2027-01-15',
    personnel: __ORG_PERSONNEL__ ? true : undefined,
    bullets: ['In Edit Event, pressing the X on a piece in a rehearsal now takes it off when you save. Some pieces used to come back.'],
  },
  // Recordings, closer to Newzik's (#reader-takes, #reader-recordings-list). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2027-01-02-reader-home-tools',
    personnel: true,
    date: '2027-01-02',
    title: 'Metronome and tuner on your home page',
    audience: 'both' as const,
    expires: '2027-01-16',
    bullets: ['Under Music, Metronome and Tuner open without opening a part, with the same settings as in the reader.'],
  }] : []),
  ...(__ORG_PERSONNEL__ ? [{
    id: '2027-01-01-reader-recordings',
    personnel: true,
    date: '2027-01-01',
    title: 'Recordings: a clearer way to record, and a simpler list',
    audience: 'staff' as const,
    expires: '2027-01-31',
    bullets: [
      'Play, Repeat and a red Record are in the bottom bar as soon as you open a part. They are there on a score too.',
      'A large 3, 2, 1 shows over the music before a take. While you record, the foot shows a red clock and Stop.',
      'After Stop you can hear the take, do it again or save it.',
      'The list has Edit at the top, to rename and delete, and a tick at the recording that is loaded.',
      'A YouTube video you just found has the timeline, play and repeat at once.',
    ],
  }] : []),
  // Count in, click along, repeat a passage (#reader-count-in, #reader-passage). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2027-01-01-reader-practice-sound',
    personnel: true,
    date: '2027-01-01',
    title: 'Practice with a recording: count-in, clicks and a passage that repeats',
    audience: 'staff' as const,
    expires: '2027-01-31',
    bullets: [
      'Metronome, Count in: one to four bars are counted before a recording plays. Not before a YouTube video.',
      'Metronome, Metronome during playback: it clicks at your tempo while a recording plays.',
      'With a recording loaded, the sliders button at the bottom has Start here and End here. That passage then repeats.',
    ],
  }] : []),
  // The bar's edges (#reader-bar-edge). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2027-01-01-reader-bar-edge',
    personnel: true,
    date: '2027-01-01',
    title: 'The marking bar finds the edge',
    audience: 'staff' as const,
    expires: '2027-01-31',
    bullets: [
      'Move the bar near the top or bottom of the page and it goes the rest of the way. A throw works as before.',
    ],
  }] : []),
  // The magnifier, thicker pens and fainter shapes (#reader-loupe, #reader-pen-range). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2027-01-01-reader-larger-glass',
    personnel: true,
    date: '2027-01-01',
    title: 'A larger glass, thicker pens and fainter shapes',
    audience: 'staff' as const,
    expires: '2027-01-31',
    bullets: [
      'The glass over your finger shows more of the music while you place a stamp or a shape.',
      'Pens and shapes can be thicker, up to 10 points, and a shape can be fainter, down to 5%.',
    ],
  }] : []),
  // The lasso, the tools over a turn, a photo where you tap, more colours (#reader-lasso). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2027-01-01-reader-select-page',
    personnel: true,
    date: '2027-01-01',
    title: 'Turn the page and keep marking',
    audience: 'staff' as const,
    expires: '2027-01-31',
    bullets: [
      'The marking tools stay open when you turn the page, with the same tool in your hand. Done closes them.',
      'With Select, the line you draw stays around your marks. Drag anywhere inside it to move them.',
      'A photo now goes where you tap the music, not in the middle of the page.',
      'There are 26 more colors, under More colors.',
    ],
  }] : []),
  // A layer duplicated, or copied into another piece (#reader-layer-copy). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2027-01-01-reader-layer-copy',
    personnel: true,
    date: '2027-01-01',
    title: 'Copy a layer of your marks',
    audience: 'staff' as const,
    expires: '2027-01-31',
    bullets: [
      'While marking, tap the layer’s name, then the gear beside a layer. Duplicate makes a second one with the same marks.',
      'Copy for another piece takes the whole layer with you. Open the other piece, tap the layer’s name there, and tap Paste.',
    ],
  }] : []),
  // Typed words of more than one line, their size and colour while typing (#reader-page-text). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2027-01-01-reader-words-lines',
    personnel: true,
    date: '2027-01-01',
    title: 'Longer notes on your music',
    audience: 'staff' as const,
    expires: '2027-01-31',
    bullets: [
      'With Text, a note can have more than one line. Return starts a new line, and a long line goes on below by itself.',
      'A blue bar beside the words holds their size and color while you type. Tap the check mark when you are done, or tap the page.',
    ],
  }] : []),
  // Pens change where they stand; Duplicate; the shapes' own look (#reader-pen-copy, #reader-shape-look). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2027-01-01-reader-pen-copy',
    personnel: true,
    date: '2027-01-01',
    title: 'Pens: change one, or make a second like it',
    audience: 'staff' as const,
    expires: '2027-01-31',
    bullets: [
      'Tap the pen in hand again and change its color, thickness or opacity: that same pen changes. It no longer makes another one.',
      'Duplicate, in the same place, puts a second pen beside it. Plus adds a black pen at the end.',
      'Shapes now keep their own color and size. Your pens stay as they are.',
    ],
  }] : []),
  // The tool last in hand comes back with Mark (#reader-last-tool). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2027-01-01-reader-last-tool',
    personnel: true,
    date: '2027-01-01',
    title: 'Mark opens with the tool you used last',
    audience: 'staff' as const,
    expires: '2027-01-31',
    bullets: [
      'Tap Done with the eraser, a stamp or Select in hand, then Mark again: the same tool is ready.',
      'An Apple Pencil that touches the page before you tap Mark always writes, as before.',
    ],
  }] : []),
  // The half turn's line and scroll first (#reader-half-split, #reader-scroll-first). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2027-01-01-reader-turns',
    personnel: true,
    date: '2027-01-01',
    title: 'Page turns: half turns where you want them',
    audience: 'staff' as const,
    expires: '2027-01-31',
    bullets: [
      'With half-page turns on, drag the dot on the line up or down. It stays there for that page. "On every page" sets the whole part.',
      'Drag it to the very bottom and that page turns whole. Settings, Page turn, brings it back.',
      'On a page taller than your screen, a tap scrolls down first. A red mark at the left shows where you were. At the bottom, the next tap turns the page.',
      'A turned page now curls over. To turn that off: Settings, Page turn, Animation.',
    ],
  }] : []),
  // Straighten, in Crop (#reader-straighten). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2027-01-01-reader-straighten',
    personnel: true,
    date: '2027-01-01',
    title: 'Straighten a crooked page',
    audience: 'staff' as const,
    expires: '2027-01-31',
    bullets: [
      'In Crop, move the slider above the page until the staves are level with the grid. Tap the number for straight again.',
      'The "…" menu puts the same turn on all, odd or even pages, with the crop.',
      'Your marks turn with the page and stay on their notes.',
    ],
  }] : []),
  // Crop, page by page (#reader-crop). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2027-01-01-reader-crop',
    personnel: true,
    date: '2027-01-01',
    title: 'Crop: each page its own way',
    audience: 'staff' as const,
    expires: '2027-01-31',
    bullets: [
      'Tap your music with three fingers, or open "…", Edition, Crop. Two fingers size and move the page inside the frame.',
      'Go to other pages with the arrows or the strip. "…" puts a crop on all, odd or even pages, or takes it off.',
      'Done keeps it. Cancel puts everything back. Your marks stay where you wrote them.',
    ],
  }] : []),
  // Bookmarks' list and card (#reader-bookmarks). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2027-01-01-reader-bookmarks',
    personnel: true,
    date: '2027-01-01',
    title: 'Bookmarks: colors, and a card to make them',
    audience: 'staff' as const,
    expires: '2027-01-31',
    bullets: [
      'Tap the bookmark button at the top of your music, then +. Give it a name and a color, and pick the page.',
      'Tap the i beside a bookmark to change it. Edit takes one off or renames it.',
      'Tap a bookmark to go straight to it.',
    ],
  }] : []),
  // Zoom (#reader-zoom-far, #reader-pinch-small). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2027-01-01-reader-zoom',
    personnel: true,
    date: '2027-01-01',
    title: 'Zoom in closer on your music',
    audience: 'staff' as const,
    expires: '2027-01-31',
    bullets: [
      'Two fingers now go in to four and a half times, up from three.',
      'Pinch a page smaller than the screen and it springs back to full size.',
    ],
  }] : []),
  // Two page turn settings (#reader-single, #reader-scroll-first). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2027-01-01-reader-turn-settings',
    personnel: true,
    date: '2027-01-01',
    title: 'Two new choices for page turns',
    audience: 'staff' as const,
    expires: '2027-01-31',
    bullets: [
      'In your music, tap the three dots, then Settings, then Page turn.',
      'One page at a time: with two pages side by side, each turn moves one page, so the next page is always in sight.',
      'Slow scroll: a page taller than the screen moves down slowly, so your eye can follow the line.',
    ],
  }] : []),
  // The bars after a turn (#reader-bars-auto). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2027-01-01-reader-bars',
    personnel: true,
    date: '2027-01-01',
    title: 'The bars get out of the way sooner',
    audience: 'staff' as const,
    expires: '2027-01-31',
    bullets: [
      'Turn a page in your music and the bars are gone a second later, so they no longer cover the first and last lines.',
      'Tap the middle of the page to bring them back. They then stay four seconds.',
    ],
  }] : []),
  // The saved sign (#reader-saved). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2027-01-01-reader-saved',
    personnel: true,
    date: '2027-01-01',
    title: 'See that your marks are saved',
    audience: 'staff' as const,
    expires: '2027-01-31',
    bullets: [
      'At the top left of your music, "Saved" means every mark, bookmark and crop is on the Hub.',
      'With no internet it says "Waiting for a signal". Your marks are sent when the signal is back.',
      'If something could not be saved, it says so. Tap it to see what to do.',
    ],
  }] : []),
  // The reader's recorded grand piano (#reader-piano-grand). Personnel orgs only.
  ...(__ORG_PERSONNEL__ && ORG.features.recordedPiano ? [{
    id: '2027-01-01-reader-grand',
    personnel: true,
    date: '2027-01-01',
    title: 'Piano: a recorded grand',
    audience: 'both' as const,
    expires: '2027-01-31',
    bullets: ['The reader\'s Grand Piano now plays a recording of a real grand. Open the piano once with signal and it stays on that device for a hall with none.'],
  }] : []),
  // The metronome and the tuner follow the account (#reader-tool-settings). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2027-01-01-reader-tool-settings',
    personnel: true,
    date: '2027-01-01',
    title: 'Metronome and tuner: the same on all your devices',
    audience: 'both' as const,
    expires: '2027-01-31',
    bullets: ['The reader now keeps your metronome and tuner settings with your sign-in, as it does your pens, so they are the same on your phone and your tablet.'],
  }] : []),
  // The calendar opens an event to read first (#view-first). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2026-12-31-view-first',
    personnel: true,
    date: '2026-12-31',
    title: 'The calendar shows an event as players see it',
    audience: 'staff' as const,
    expires: '2027-01-30',
    bullets: [
      'Tap a rehearsal, a concert or any event to read its whole page: times, order, notes and directions.',
      'Edit is at the top of that page.',
      'A rehearsal\'s call time and dress now show on its page and its card, for players too.',
    ],
  }] : []),
  // Select's menu, two fingers, Paste at the touch, words on the page (#reader-twist). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2026-12-31-reader-select',
    personnel: true,
    date: '2026-12-31',
    title: 'Marking parts: move, turn and paste with your fingers',
    audience: 'staff' as const,
    expires: '2027-01-30',
    bullets: [
      'With Select, a small menu stands beside what you picked: copy, cut, color, delete and more.',
      'Put two fingers on it to move it, size it and turn it. This works for photos too.',
      'After you copy, tap the music where you want it, then Paste.',
      'With Text, tap the page and type right there.',
    ],
  }] : []),
  // No cut-off words (#no-cut-words). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2026-12-31-no-cut-words',
    personnel: true,
    date: '2026-12-31',
    title: 'Long names and titles now show in full',
    audience: 'both' as const,
    expires: '2027-01-30',
    bullets: [
      'Concert names, piece names and player names go on to a second line instead of ending in dots, on your page, in the music reader and in the office.',
    ],
  }] : []),
  // The same for the school (#no-cut-words).
  {
    id: '2026-12-31-no-cut-words-school',
    date: '2026-12-31',
    title: 'Long names and titles now show in full',
    audience: 'both',
    expires: '2027-01-21',
    bullets: [
      'Concert names, piece names, student names and links go on to a second line instead of ending in dots.',
      'A box you type in grows when the words do not fit on one line.',
    ],
  },
  // The office's own alerts (#office-push). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2026-12-31-office-push',
    personnel: true,
    date: '2026-12-31',
    title: 'Get alerts when a player writes',
    audience: 'staff' as const,
    expires: '2027-01-30',
    bullets: [
      'In the menu, choose Alerts on this device, then Turn on. Do it once on your phone, your iPad and your computer.',
      'You are alerted to new messages, requests, sick notices and website form messages. The alert says who wrote, never what they wrote.',
      'On an iPhone or iPad, open the Hub from its Home Screen icon first.',
    ],
  }] : []),
  // Google always shows its account list (#google-choice). Every org.
  {
    id: '2026-12-31-google-choice',
    personnel: __ORG_PERSONNEL__,
    date: '2026-12-31',
    title: 'Choose your Google account each time you sign in',
    audience: 'staff',
    expires: '2027-01-14',
    bullets: [
      'Sign in with Google now always shows your list of accounts, so you can pick which one to use.',
      'To switch accounts, sign out of the Hub, then sign in and pick the other one.',
    ],
  },
  // The office's Music Library in concert order (#library-shelf). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2026-12-31-library-concert-order',
    personnel: true,
    date: '2026-12-31',
    title: 'Music Library: the parts are in concert order',
    audience: 'staff' as const,
    expires: '2027-01-14',
    bullets: [
      'Under "The orchestra’s parts", pieces now follow the next concert’s program.',
      'Tap "A to Z" for alphabetical order. The Hub remembers your choice on that device.',
    ],
  }] : []),
  // Every button holds its words (#button-fit). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2026-12-31-button-fit',
    personnel: true,
    date: '2026-12-31',
    title: 'Buttons now show all their words',
    audience: 'staff' as const,
    expires: '2027-01-30',
    bullets: [
      'Buttons, tags and counts grow to fit their words. A contract both sides have signed now reads Signed by both.',
    ],
  }] : []),
  // Phone numbers look one way (#phone-format). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2026-12-31-phone-format',
    personnel: true,
    date: '2026-12-31',
    title: 'Phone numbers all look the same',
    audience: 'staff' as const,
    expires: '2027-01-30',
    bullets: [
      'Type a phone number any way you like in Personnel or the Google Sheet. It is saved as (404) 555-0101. A number from another country stays as you typed it.',
    ],
  }] : []),
  // The concert book opens on the concert (#concert-front). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2026-12-31-concert-front',
    personnel: true,
    date: '2026-12-31',
    title: 'The whole concert on the first page of your music',
    audience: 'both' as const,
    expires: '2027-01-30',
    bullets: [
      'Open all my music now starts with one page about the concert: the day, the times, the place, what to wear and who to call.',
      'Every piece is listed there in order, with your part at the right, or TACET when you do not play. Save and Print include the page.',
    ],
  }] : []),
  // Jumps on the music (#reader-jumps). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2026-12-31-reader-jumps',
    personnel: true,
    date: '2026-12-31',
    title: 'Jumps and metronome buttons on your music',
    audience: 'both' as const,
    expires: '2027-01-30',
    bullets: [
      'With your music open, tap the three dots, then Interactivity, then Jump.',
      'Tap the music where you jump from, then where you land. Drag a spot to move it, and tap the check mark to save.',
      'Give a jump a label if you like, such as Second ending. It shows under the spot on your music.',
      'While you read, tap the spot and the music goes there.',
      'Smart buttons, in the same menu, put a button on the music that starts the metronome at the tempo you choose, or only changes its tempo.',
      'Only you see your jumps and buttons. Jumps work in performance mode too. The metronome buttons do not show there.',
    ],
  }] : []),
  // The ink keeps up with the pen (#reader-pen-lag). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2026-12-31-reader-pen-lag',
    personnel: true,
    date: '2026-12-31',
    title: 'The ink keeps up with your Apple Pencil',
    audience: 'both' as const,
    expires: '2027-01-14',
    bullets: [
      'Fast writing no longer waits between strokes on a page with many marks, and the line stays closer to the tip.',
    ],
  }] : []),
  // Marks made fast (#reader-fast-pen). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2026-12-31-reader-fast-pen',
    personnel: true,
    date: '2026-12-31',
    title: 'Mark your music as fast as you like',
    audience: 'both' as const,
    expires: '2027-01-14',
    bullets: [
      'Quick marks with an Apple Pencil all stay on the page. Before, some of them went away for a few seconds, and a few were lost.',
      'While you are marking, a pen line can begin on top of a page arrow. A tap on the arrow still turns the page.',
    ],
  }] : []),
  // Clean pen lines in the reader (#reader-smooth, #reader-ink-sharp). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2026-12-31-clean-lines',
    personnel: true,
    date: '2026-12-31',
    title: 'Cleaner pen lines on the music',
    audience: 'both' as const,
    expires: '2027-01-14',
    bullets: [
      'What you write with the pen or the highlighter is now smooth, with small wobbles taken out. Letters, numbers and corners keep their shape.',
      'Marks are sharp when you zoom in. Marks made before stay exactly as they were.',
    ],
  }] : []),
  // The pens in any order (#reader-pen-order). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2026-12-31-reader-pen-order',
    personnel: true,
    date: '2026-12-31',
    title: 'Put your pens in any order',
    audience: 'staff' as const,
    expires: '2027-01-30',
    bullets: [
      'While you mark, hold a pen or highlighter on the bar, then drag it where you want it. The order is the same in every score, part and Music Library file, and on every device you sign in on.',
      'Or tap a pen twice and use Move left and Move right.',
    ],
  }] : []),
  // The reader's setup follows the account (#reader-setup). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2026-12-31-reader-setup',
    personnel: true,
    date: '2026-12-31',
    title: 'Your pens follow you',
    audience: 'staff' as const,
    expires: '2027-01-30',
    bullets: [
      'The pens you make in the reader are now there in every score, part and Music Library file, and on every iPad, phone or computer you sign in on. So are your stamps and reader settings.',
      'A new pen stays on the bar as soon as you make it. To take one off, tap it twice, then Delete pen.',
    ],
  }] : []),
  // Instruments picked from a list (#instrument-list). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2026-12-31-instrument-list',
    personnel: true,
    date: '2026-12-31',
    title: 'Pick an instrument from a list',
    audience: 'staff' as const,
    expires: '2027-01-30',
    bullets: [
      'On a person’s form in Personnel, Instrument and Doubles are now picked from a list in score order, so a name cannot be misspelled.',
      'To add one that is not there, press New beside it. Once you save that person, everyone in the office has it in the list.',
    ],
  }] : []),
  // First and last name boxes on Personnel (#two-names). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2026-12-31-two-names',
    personnel: true,
    date: '2026-12-31',
    title: 'First name and last name on Personnel',
    audience: 'staff' as const,
    expires: '2027-01-30',
    bullets: [
      'A person’s name now has two boxes, First name and Last name, wherever you add or edit someone.',
      'To sort people by first name, open View and choose “A to Z, first name”. Search finds a first name, a last name, or both in either order.',
    ],
  }] : []),
  // Select all and Arrange on Personnel (#select-all). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2026-12-31-select-all',
    personnel: true,
    date: '2026-12-31',
    title: 'Select all, and A to Z, on Personnel',
    audience: 'staff' as const,
    expires: '2027-01-30',
    bullets: [
      'Tick “Select all” above the players, or the tick beside a section’s name. It selects who is on the screen, so you can filter first.',
      'View now starts with Arrange: By section, A to Z by last or first name, By contract or By pay.',
      'The bar for selected people is smaller: Email, Text, Export and More. Before anything goes out it says who is left out and why, and an invitation names everyone it goes to.',
    ],
  }] : []),
  // One row of controls on Personnel (#personnel-view). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2026-12-31-personnel-view',
    personnel: true,
    date: '2026-12-31',
    title: 'A cleaner Personnel screen',
    audience: 'staff' as const,
    expires: '2027-01-30',
    bullets: [
      'Personnel now has one row at the top: the concert, a search, View, Export and More. Tick what you want to see in View, and a line above the players says what is being shown.',
      'Take Roll, Add a person, Contract templates, the Google Sheet and Import are in More. Lists and reports are in Export.',
      'Under each player is one line, such as “Signed by both · Unpaid · Said yes”. Tap a word to open that player there. Bold and in color means there is something to do.',
    ],
  }] : []),
  // Lists and export takes the place of Reports (#personnel-lists). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2026-12-31-lists-and-export',
    personnel: true,
    date: '2026-12-31',
    title: 'Lists and export on Personnel',
    audience: 'staff' as const,
    expires: '2027-01-30',
    bullets: [
      'Reports on Personnel is now Lists and export. It opens on Promised pay: every player, what they were promised, what is paid and what is left.',
      'There are also lists for checks to write, cost by section, sign-in, seating, phone numbers, names for the program, open chairs and more. Share, print or copy any of them, or save it as a PDF or CSV.',
      'Every list is about the players you ticked, or everyone on the screen when nobody is ticked. That now includes the payroll and roster files.',
    ],
  }] : []),
  // The synced calendar (#member-calendar). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2026-12-31-member-calendar',
    personnel: true,
    date: '2026-12-31',
    title: 'Sync the calendar to your own',
    audience: 'both' as const,
    expires: '2027-01-30',
    bullets: [
      'Open Calendar and tap "Sync to my calendar". Rehearsals and concerts appear in the calendar app you already use, on iPhone, Android or a computer, and changes follow by themselves. You do it once.',
      'Each rehearsal carries what its card says: call time, the music in rehearsal order, dress, place and notes.',
      'It replaces "Add to my calendar", which copied one event and never heard about a change.',
    ],
  }] : []),
  // Recordings shared with the orchestra (#reader-share). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2026-12-31-reader-share',
    personnel: true,
    date: '2026-12-31',
    title: 'Share a recording with the orchestra',
    audience: 'both' as const,
    expires: '2027-01-30',
    bullets: [
      'Owner, Admin and Librarian: in Recordings, tap the three dots beside one of yours, then Share with the orchestra. Choose all the parts, whole sections or single parts. Nothing is shared until you press Share, and you can change it or stop it at any time.',
      'Players: a recording shared with your part is in Recordings with that piece, marked From the orchestra. It plays like your own.',
    ],
  }] : []),
  // A quarter each side turns, half in the middle (#tap-zones). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2026-12-31-reader-tap-zones',
    personnel: true,
    date: '2026-12-31',
    title: 'Tapping the page in the reader',
    audience: 'both' as const,
    expires: '2027-01-30',
    bullets: [
      'The middle half of the page now hides or shows the buttons. A quarter on the left goes back, and a quarter on the right goes on.',
      'The page no longer flashes gray where you tap.',
    ],
  }] : []),
  // The 13 shapes (#reader-shapes). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2026-12-31-reader-shapes',
    personnel: true,
    date: '2026-12-31',
    title: 'Better slurs, hairpins and arrows on your music',
    audience: 'both' as const,
    expires: '2027-01-14',
    bullets: [
      'Slurs and brackets can now go up or down. A hairpin stays level and opens as wide as you move your finger up or down. Arrows have a solid head. The Shapes button shows the shape you picked last.',
      'While you place the end of a shape, a magnifier shows what is under your finger.',
      'Tap Shapes for one card with every shape, the colors, the size and the opacity. It stays open while you choose.',
      'A shape stays selected after you draw it, so you can change its color, size and opacity right away. Tap the page to let it go.',
      'Drag the small squares on a selected shape to move one end, or to make it wider or taller. It works on most shapes you drew before, too: tap one with Select. (A slanted hairpin keeps its one round handle.)',
    ],
  }] : []),
  // Layers of one's own (#reader-own-layers). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2026-12-31-reader-own-layers',
    personnel: true,
    date: '2026-12-31',
    title: 'Layers of your own on your music',
    audience: 'both' as const,
    expires: '2027-01-14',
    bullets: [
      'Tap Mark, then the layer’s name, then the plus: a new layer for bowings, fingerings or anything else. You can have eight on a part, and only you see them.',
      'The eye hides a layer. The gear renames or deletes it, and Edit puts a deleted one back with its marks.',
    ],
  }] : []),
  // The layers' card, and the gray while marking (#reader-own-layers). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2026-12-31-reader-layers-card',
    personnel: true,
    date: '2026-12-31',
    title: 'Layers while you mark your music',
    audience: 'both' as const,
    expires: '2027-01-14',
    bullets: [
      'While you mark, everything that is not on the layer you are writing on turns gray. It is back in its own color when you tap Done.',
      'Tap the layer’s name on the marking tools for a card with every layer on your part. The eye shows or hides one.',
    ],
  }] : []),
  // YouTube in the reader (#reader-youtube). AISO only.
  ...(__ORG_YOUTUBE__ ? [{
    id: '2027-01-02-reader-youtube-line',
    personnel: true,
    date: '2027-01-02',
    title: 'Shrink the YouTube window to one line',
    audience: 'both' as const,
    expires: '2027-01-31',
    bullets: [
      'Tap the minus above the video, and it becomes a slim line with its title. Or make it the smallest, then pinch once more.',
      'The video pauses while it is a line. YouTube does not allow its sound without its picture.',
      'Tap Play on the line, and the video is back at the size it had and goes on.',
    ],
  }, {
    id: '2027-01-02-reader-youtube-size',
    personnel: true,
    date: '2027-01-02',
    title: 'Make the YouTube window any size',
    audience: 'both' as const,
    expires: '2027-01-31',
    bullets: [
      'Pinch with two fingers to make the video very small or large. Put the first finger on the dark strip above the video or on its gold edge.',
      'The smallest is now smaller: the video and a thin strip, with no gold edge. Pinch on the strip, or tap the arrows, to make it larger again.',
      'You can also drag the gold edge with one finger, or tap the arrows for small, middle and large.',
      'It stays the size you leave it on this device.',
    ],
  }, {
    id: '2026-12-31-reader-youtube-tap',
    personnel: true,
    date: '2026-12-31',
    title: 'One tap keeps a YouTube video with your piece',
    audience: 'both' as const,
    expires: '2027-01-30',
    bullets: [
      'Tap a video in the YouTube results and it plays and goes on the piece’s list of recordings. You do not have to name it. Tap Undo if you did not want it there.',
      'The list shows the title YouTube gives it. For a name of your own, tap the three dots beside it, then Rename.',
      'The plus adds a video without playing it. A tick means the piece has it already.',
    ],
  }, {
    id: '2026-12-31-reader-youtube',
    personnel: true,
    date: '2026-12-31',
    title: 'Play a YouTube video beside your music',
    audience: 'both' as const,
    expires: '2027-01-30',
    bullets: [
      'Open your music, tap the note sign at the bottom, then Find on YouTube. It looks for the piece you have open.',
      'The video plays in a small window you can move to any corner or make larger. Push it off the side and it pauses until you pull it back.',
      'A video you tap stays with the piece, in your list of recordings.',
    ],
  }] : []),
  // Every line was cut short on an iPad (#reader-ink-ipad). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2026-12-31-reader-ink-ipad',
    personnel: true,
    date: '2026-12-31',
    title: 'Writing on your music is fixed on an iPad',
    audience: 'both' as const,
    expires: '2027-01-14',
    bullets: [
      'On an iPad, a line you drew stopped short and the page behind the music moved. Lines are now whole, and the page stays still.',
    ],
  }] : []),
  // A sick notice always emails the office (#sick-notice). Personnel orgs only: one for the office, one for players.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2026-12-31-sick-notice-office',
    personnel: true,
    date: '2026-12-31',
    title: 'A sick notice always emails the office',
    audience: 'staff' as const,
    expires: '2027-01-30',
    bullets: [
      'Players now have an "I am sick" choice under Requests. When one sends it, the office is emailed right away, with no box to tick: who it is and which rehearsal or concert, never what they wrote.',
      'A player who only writes "I am sick" in Messages does not email you unless they tick the box, so keep looking at Messages.',
    ],
  }, {
    id: '2026-12-31-sick-notice',
    personnel: true,
    date: '2026-12-31',
    title: 'If you are sick',
    audience: 'public' as const,
    expires: '2027-01-30',
    bullets: [
      'Open Requests on your page and tap "I am sick". The office is emailed right away. You do not need to say what is wrong.',
    ],
  }] : []),
  // Nothing emails anyone without a tick (#email-opt-in). Personnel orgs only: one for the office, one for players.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2026-12-31-email-only-when-ticked',
    personnel: true,
    date: '2026-12-31',
    title: 'No email goes out unless you tick the box',
    audience: 'staff' as const,
    expires: '2027-01-30',
    bullets: [
      'Announcements and messages stay on the Hub. To email people too, tick the box on that post or message. The box starts empty every time.',
      'Write to players now puts the message on each player\u2019s own page, under Messages, and they answer there. If you tick the box, the email only says they have a message.',
      'You are not emailed when a player writes, unless the player ticks a box to email the office or sends a sick notice. Look for the number beside Messages and Requests.',
    ],
  }, {
    id: '2026-12-31-look-in-the-hub',
    personnel: true,
    date: '2026-12-31',
    title: 'News and messages are here, not in your email',
    audience: 'public' as const,
    expires: '2027-01-30',
    bullets: [
      'The office\u2019s news and messages are on this site, and most are not sent by email. Open it often.',
      'When you write to the office, tick the box to email them too if it cannot wait.',
    ],
  }] : []),
  // The timeline has a row of its own on a phone (#reader-sound-room). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2026-12-31-reader-timeline',
    personnel: true,
    date: '2026-12-31',
    title: 'More room for a recording on a phone',
    audience: 'both' as const,
    expires: '2027-01-30',
    bullets: [
      'When a recording plays in your music on a phone, its timeline is now the width of the screen, so it is easier to drag. Record is beside the other buttons on every phone.',
    ],
  }] : []),
  // The title opens the parts and the program (#reader-title). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2026-12-30-reader-title',
    personnel: true,
    date: '2026-12-30',
    title: 'Tap the title to go to another piece',
    audience: 'both' as const,
    expires: '2027-01-29',
    bullets: [
      'In your music, tap the title at the top. It lists the pieces on the program, and your other parts of this piece if you have more than one. Tap one to open it.',
    ],
  }] : []),
  // The page number and the tools float over the page (#reader-pills). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2026-12-30-reader-pills',
    personnel: true,
    date: '2026-12-30',
    title: 'The page number and the metronome have moved',
    audience: 'both' as const,
    expires: '2027-01-29',
    bullets: [
      'In your music, the page number is at the top right of the page. Tap it to go to a page. When the buttons are hidden, it shows for a moment each time you turn.',
      'The tuner and the metronome are at the bottom right, just above the small pictures of the pages.',
    ],
  }] : []),
  // The reader's piano (#reader-piano). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2026-12-30-reader-piano',
    personnel: true,
    date: '2026-12-30',
    title: 'A piano keyboard over your music',
    audience: 'both' as const,
    expires: '2027-01-29',
    bullets: [
      'Open your music, tap the three dots at the top right, then Piano. Play it with your fingers to check a note or a chord. The page stays where it is.',
      'Help is in the same menu now.',
    ],
  }] : []),
  // A player's own takes (#reader-takes). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2026-12-30-reader-takes',
    personnel: true,
    date: '2026-12-30',
    title: 'Record yourself and listen back',
    audience: 'both' as const,
    expires: '2027-01-29',
    bullets: [
      'Open your music, tap the note sign at the bottom, then the microphone, then the red button. It counts 3, 2, 1, then you play. Tap the button again to stop, then Save.',
      'What you record waits in the list of recordings for that piece. Play it slower or faster, or change its pitch. Tap the three dots to name or delete it, and the button beside them to share it.',
      'Your recordings stay on this device only, and nobody else can play one unless you share it. Signing out deletes them, after a warning, so share the ones you want to keep.',
      'Please record only your own playing.',
    ],
  }] : []),
  // Recordings with any piece (#reader-recordings-list). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2026-12-30-reader-recordings',
    personnel: true,
    date: '2026-12-30',
    title: 'Play a recording while you read your music',
    audience: 'both' as const,
    expires: '2027-01-29',
    bullets: [
      'Open your music and tap the note sign at the bottom. Tap plus to add recordings you already have: MP3, M4A or WAV files, several at once.',
      'Play, pause and drag to any place. Make it slower or faster, or change its pitch. It plays on while you turn pages and mark.',
      'Only you can play your recordings or see their names.',
    ],
  }] : []),
  // The marking bar in two rows, with the pens on it (#reader-two-rows, #reader-pens). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2026-12-30-reader-two-rows',
    personnel: true,
    date: '2026-12-30',
    title: 'Your pens are one tap away while you mark',
    audience: 'both' as const,
    expires: '2027-01-29',
    bullets: [
      'Everything for marking is now on one bar: the page arrows, your layer, Undo and Redo, your pens, the tools and Done. The bar at the top of the page is gone while you mark.',
      'Tap a pen to write with it. Tap it again to change its color, size or opacity.',
      'Move the bar by the gray handle in its middle.',
    ],
  }] : []),
  // The Pencil starts marking (#reader-pencil; Grant, 2026-12-30). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2026-12-30-reader-pencil',
    personnel: true,
    date: '2026-12-30',
    title: 'Touch your music with an Apple Pencil to start marking',
    audience: 'both' as const,
    expires: '2027-01-29',
    bullets: [
      'The Pencil writes as soon as it touches the page. Lift it, and the marking tools are there. If they cover the music, drag the page with a finger.',
      'Prefer to turn pages with the Pencil? In your music, open the “…” menu, Settings, Annotations, and turn off “Pencil writes when it touches the page”.',
      'Either way, tap the music with two fingers, once or twice, to start marking.',
    ],
  }] : []),
  // The still page (#reader-still; Grant, 2026-12-30). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2026-12-30-reader-still',
    personnel: true,
    date: '2026-12-30',
    title: 'Your music is much quicker to mark and turn',
    audience: 'both' as const,
    expires: '2027-01-29',
    bullets: [
      'Marking opens and closes at once, and your pen keeps up with your hand.',
      'The page stays still when the buttons come and go. They lie over the music and hide by themselves.',
      'Words above the page no longer light up while you write.',
    ],
  }] : []),
  // The floating marking tools, the throw and the finger taps (#reader-throw, #reader-taps). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2026-12-30-reader-throw',
    personnel: true,
    date: '2026-12-30',
    title: 'Throw the marking tools where you want them',
    audience: 'both' as const,
    expires: '2027-01-29',
    bullets: [
      'When you mark your music, the tools float over the page. Drag them up or down by the gray handle and let go, or give them a push and they slide to the top or bottom.',
      'The bar under the page is gone while you mark, so you see more music.',
      'Tap the music with two fingers to open the marking tools, and again to put them away. Tap with three fingers to crop.',
    ],
  }] : []),
  // Two dates on each part (#part-dates; Grant, 2026-12-30). AISO only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2026-12-30-part-dates',
    personnel: true,
    date: '2026-12-30',
    title: 'See when your part last changed',
    audience: 'both' as const,
    expires: '2027-01-20',
    bullets: [
      'Under each piece in My parts you now see the day your part was last updated, and the day you last opened it.',
      'If your part changed after you last opened it, the date is marked until you open the new one.',
      'The day you opened a part is kept on your own phone or tablet only.',
    ],
  }] : []),
  // The office on a phone (#phone-office, #one-chair-editor; Grant, 2026-12-30). AISO only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2026-12-30-phone-office',
    personnel: true,
    date: '2026-12-30',
    title: 'The office fits your phone',
    audience: 'staff' as const,
    expires: '2027-01-29',
    bullets: [
      'Assign in a part, and Parts on Personnel, now choose a player right in the list. Save is always in view.',
      'A player card scrolls as one page, and its tabs and close button stay at the top.',
      'Page names read whole at the top of the screen, and typing in a box no longer zooms the page.',
      'Each page has a short tip. Tap Hide tips to put them all away, and Show tips in the Display menu to bring them back.',
    ],
  }] : []),
  // A post alerts phones (#announce-push; Grant, 2026-12-26). AISO only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2026-12-26-announce-push',
    personnel: true,
    date: '2026-12-26',
    title: 'Announcements now buzz your phone',
    audience: 'both' as const,
    expires: '2027-01-25',
    bullets: [
      'When the office posts an announcement, phones with alerts turned on get it right away. Tap the alert to read the post.',
      'A post can be for one or more sections, such as Violin I. Only those players get the alert, and everyone can still read it.',
      'To turn alerts on, go to your own page in the Hub and find Alerts on this device.',
      'Edits to a post do not buzz anyone again.',
    ],
  }] : []),
  // Home, a student's page and the menu (#quiet-pages). School builds.
  ...(__ORG_PERSONNEL__ ? [] : [{
    id: '2026-12-22-quiet-public',
    date: '2026-12-22',
    title: 'A shorter Home, and your day at the top',
    audience: 'public' as const,
    expires: '2027-01-19',
    bullets: [
      'Save your name once and Home shows where you should be now and what is next. A family with more than one student gets a card for each. The next concert is always on Home too.',
      'The rest of Home is in three rows you tap to open: Coming up, Ensembles and classes, and More. Today for the whole school is under Coming up once a name is saved.',
      'On your own page, lessons, assignments, practice and parts, coming up and your concert count are rows you tap to open. Each one says what is first inside it.',
      'Report a planned absence and Subscribe are now under More, at the bottom of your own page.',
      'A cancelled or changed rehearsal, check-in and forms to fill out are never folded away.',
    ],
  }]),
  // Ask (#ask; Grant, 2026-12-22). The school's search only.
  ...(__ORG_PERSONNEL__ ? [] : [{
    id: '2026-12-22-ask',
    date: '2026-12-22',
    title: 'Ask the Hub a question',
    audience: 'public' as const,
    expires: '2027-01-19',
    bullets: [
      'Type a question into the search, in English or Spanish, and get a plain answer: "What do I have tomorrow?", "Where is the next concert?", "¿Qué tengo hoy?"',
      'Save your name once and the answers are about you. A family with more than one student gets one answer for each.',
      'It answers only from what is posted here. When it does not know, it says so. Nothing you type is saved or sent anywhere.',
    ],
  }]),
  // The event form and four more (#quiet-forms). School builds.
  ...(__ORG_PERSONNEL__ ? [] : [{
    id: '2026-12-22-quiet-forms',
    date: '2026-12-22',
    title: 'A shorter event form, and fewer buttons on four more pages',
    audience: 'staff' as const,
    expires: '2027-01-15',
    bullets: [
      'New Event and Edit Event show the type, group, date, times and location, and the title when the event has one. The rest is in rows you tap to open: Repeats, Individual performers, Audience and credit, Concert day, Program, Status and change note, and Notes. Each closed row says what is set inside it.',
      'On a concert, Concert day and Program are open from the start. On an event that was cancelled or changed, Status is open.',
      'Gradebook: Copy is at the top. Filling empty boxes, adding a column and adding a penalty are under More. The steps are under How this works.',
      'Forms: when you open a form, Edit form, Close now, Email everyone, Copy names, CSV and the signed forms are under More.',
      'Change a Day opens on today. Month and List are under More. The ready-made changes are under Quick options, which opens by itself when the day is closed or already has changes.',
      'Move a Student: the order of the names is under Sort.',
    ],
  }]),
  // The daily screens (#quiet-pages). School builds.
  ...(__ORG_PERSONNEL__ ? [] : [{
    id: '2026-12-22-quiet-daily',
    date: '2026-12-22',
    title: 'Fewer buttons on Calendar, Roster, Requests and Take Roll',
    audience: 'staff' as const,
    expires: '2027-01-15',
    bullets: [
      'Each of these pages keeps what you use every day in sight, and puts the rest under More, Filter or View.',
      'Calendar and Concerts: List view, Quick Add, Subscribe, Changes only and My calendar are under More. The type, required or optional, and college filters are under Filter, which tells you what is set while it is closed.',
      "Roster: Who's Out, Ensembles, Repertoire and Locations are under More. Seniors, Missing info, Archived and the sort order are under View.",
      'Take Roll: the day and its rehearsals come first. Taking roll for any other ensemble, the List, the Tracker and Move a Student are under More.',
      'Requests: Waiting and Answered stay on top. My groups or everyone’s, and absences or copies, are under Filter.',
      'The Subscribe window is solid now, so the page no longer shows through its words.',
    ],
  }]),
  // The director's menu (#quiet-pages). School builds.
  ...(__ORG_PERSONNEL__ ? [] : [{
    id: '2026-12-22-quiet-menu',
    date: '2026-12-22',
    title: 'A shorter menu',
    audience: 'staff' as const,
    expires: '2027-01-15',
    bullets: [
      'The director menu now opens with the seven pages used most: Today, Take Roll, Requests, Calendar, Move a Student, Change a Day and Rotations.',
      'Most of the rest is in four rows that fold down: People, Library, Groups and Setup. Tap one to open it. The one holding the page you are on is already open. View public site and Phone alerts are below them.',
      "Who's Out is under People. QR Kit, the Start guide, Suggest a change, Install app and the app version are under Setup. All Ensembles, Classes and College are under Groups.",
      'A number on a closed row adds up what is waiting inside it. No page is gone, and saved links still work. The menu is the same on a phone and on a computer.',
    ],
  }]),
  // Quiet pages (#quiet-pages; Grant, 2026-11-10: "I can barely understand
  // what all of these buttons are for"). School builds.
  ...(__ORG_PERSONNEL__ ? [] : [{
    id: '2026-12-22-quiet-pages',
    date: '2026-12-22',
    title: 'Quieter staff pages',
    audience: 'staff' as const,
    expires: '2027-01-15',
    bullets: [
      'The dark Director Panel strip at the top is gone. The gold label at the top still tells you which side of the Hub you are on.',
      'The line that explains each page is now a tip. Tap Hide tips and they all go away on that device. Display (the sliders button) brings them back.',
      `There is a new page in the menu, Setup and tools. The buttons you use once a year moved there: ${ORG.features.calendarSeed ? 'setting up the season, the class and college programs and the string master classes, and ' : ''}loading a roster, a calendar or a contacts file.`,
      'Classes and College each have one main button at the top. Edit / Reorder and New College Ensemble are under More.',
    ],
  }]),
  // The seasons, in the glass (#season-glass; Grant, 2026-12-22). Only where the org has seasons.
  ...(ORG.personalize?.seasons ? [{
    id: '2026-12-22-season-glass',
    date: '2026-12-22',
    title: 'The seasons are back, in glass',
    audience: 'both' as const,
    expires: '2027-01-12',
    bullets: [
      'Each season now colors the whole Hub again: the top bar, the menu and the soft light behind the page, with its drawing drifting behind the frosted cards. Right now it is Nutcracker, and Auld Lang Syne starts December 26.',
      'Colors and backgrounds you picked yourself show through the glass too, the menu color included.',
      'To turn the season off or pick your own colors, open the Display menu at the top (the sliders).',
    ],
  }] : []),
  // Links to the player page (#player-links; Grant, 2026-12-20). Personnel
  // orgs only, folded out of school builds at build time.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2026-12-20-player-links',
    personnel: true,
    date: '2026-12-20',
    title: 'Link players straight to their own page',
    audience: 'staff' as const,
    expires: '2027-01-19',
    bullets: [
      'Insert link now has a Player page group: Next rehearsal, Coming up, My parts, Messages, Requests, Contract and pay and Help. A player who taps one lands on that part of their own page.',
      'A link to Repertoire or to one piece takes a player to My parts, with that piece opened. Links already posted work the same way.',
    ],
  }] : []),
  // Updated, not what it was (#player-no-history; Grant, 2026-12-20). AISO players only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2026-12-20-player-no-history',
    personnel: true,
    date: '2026-12-20',
    title: 'Changed calls just say Updated',
    audience: 'both' as const,
    expires: '2027-01-19',
    bullets: [
      'When the office changes a rehearsal or concert, players see it marked Updated with the current day, time and place.',
      'The old details and the office note are no longer shown to players. A cancelled call still says Cancelled, with its note.',
      'The office screens keep the full history.',
    ],
  }] : []),
  // Text boxes grow (#grow-boxes; Grant, 2026-12-19). Both orgs, both surfaces.
  {
    id: '2026-12-19-grow-boxes',
    ...(__ORG_PERSONNEL__ ? { personnel: true } : {}),
    date: '2026-12-19',
    title: 'Text boxes grow as you type',
    audience: 'both' as const,
    expires: '2027-01-18',
    bullets: [
      'A text box, like the Message of an announcement, grows as you type until it fills three quarters of the screen. After that it scrolls.',
      'Drag the corner at its bottom right to make it taller or shorter.',
      'On a phone or iPad, the box fits above the keyboard, so nothing you type is hidden behind it.',
    ],
  },
  // Send later and take down (#send-later; Grant, 2026-12-19). Both orgs.
  {
    id: '2026-12-19-send-later',
    ...(__ORG_PERSONNEL__ ? { personnel: true } : {}),
    date: '2026-12-19',
    title: 'Post later, and expire on time',
    audience: 'staff',
    expires: '2027-01-18',
    bullets: [
      'An announcement has one When block. Tick Post later and pick the day and time it goes up.',
      'Tick Expire post and pick when it comes down, or tap Up for 1 day, 3 days or 1 week.',
      ...(__ORG_PERSONNEL__ && ORG.features.sendLater ? ['Write to players can send later too: tick Send later. A message waiting to go out shows as Scheduled under Sent, with a Cancel button.'] : []),
    ],
  },
  // Announcements first (#announcements-first; Grant, 2026-12-19: "It goes at the top, in the section called Announcements").
  ...(__ORG_PERSONNEL__ ? [{
    id: '2026-12-19-announcements-first',
    personnel: true,
    date: '2026-12-19',
    title: 'Announcements, at the very top',
    audience: 'both' as const,
    expires: '2027-01-18',
    bullets: [
      'The office\'s announcements are now the first thing on every player\'s page, in a section called Announcements, and the first entry in the menu. Your next rehearsal follows.',
      'Urgent ones come first, marked Urgent with a warning stripe. When there are no announcements, the section is not shown at all.',
    ],
  }] : [{
    id: '2026-12-19-announcements-first',
    date: '2026-12-19',
    title: 'Announcements come first on your page',
    audience: 'public' as const,
    expires: '2027-01-18',
    bullets: [
      'On your own schedule page, announcements are now the first thing under your name, above check-in and today. Urgent ones come first.',
    ],
  }]),
  // Drafts (#drafts; Grant, 2026-12-19, after an announcement vanished mid-sentence). Both orgs.
  {
    id: '2026-12-19-drafts',
    date: '2026-12-19',
    title: 'Announcements save as you type',
    audience: 'staff',
    expires: '2027-01-18',
    bullets: [
      'Every word of an announcement is saved on this device as you type it. If the page reloads or the window closes, nothing is lost.',
      'Unposted announcements wait under Drafts at the top of Announcements. Tap one to carry on, or the bin to delete it. Posting removes it.',
      ...(__ORG_PERSONNEL__ ? ['Write to players works the same way: your message waits when you switch tabs, and New message keeps the old one under Other drafts.'] : []),
    ],
  },
  // Requests: sheet music and app issues, no time off (#app-issue; Grant, 2026-12-19). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2026-12-19-requests-app-issue',
    personnel: true,
    date: '2026-12-19',
    title: 'Requests: sheet music, a problem with the app, or something else',
    audience: 'both' as const,
    expires: '2027-01-18',
    bullets: [
      'Under Requests you can now ask for sheet music, tell the office about a problem with the app, or ask for something else.',
      'For a problem with the app, pick the page you were on and say what you were doing and what you see. If you like, add a screenshot, say whether it is stopping you, when it happened and whether it happened before.',
      'Time off is no longer asked under Requests. Write to the office in Messages, or call on the day.',
    ],
  }] : []),
  // "Also email everyone" on an announcement (#announce-email; Grant, 2026-12-19). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2026-12-19-announce-email',
    personnel: true,
    date: '2026-12-19',
    title: 'Email an announcement to everyone',
    audience: 'staff' as const,
    expires: '2027-01-18',
    bullets: [
      'An announcement for Everyone has an "Also email everyone" box in its When block. Tick it, and Post puts the announcement up and emails its title and text to every contracted player, with a link back to it.',
      'You are asked first, it shows under Messages, Sent, and it counts toward the 175 emails a day. If too few are left today, Post puts the announcement up without the email.',
      'A post set to go up later emails when it goes up.',
    ],
  }] : []),
  // A scheduled announcement emails at its post time (#announce-email; Grant, 2026-12-20). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2026-12-20-announce-email-later',
    personnel: true,
    date: '2026-12-20',
    title: 'A scheduled announcement can email too',
    audience: 'staff' as const,
    expires: '2027-01-19',
    bullets: [
      'Tick "Also email everyone" on a post set to go up later, and the email goes out when the post goes up.',
      'Change the post before then and the email is cancelled unless you tick the box again. Delete the post or archive it, and the email is cancelled. It also shows under Messages, Sent, where you can cancel it.',
    ],
  }] : []),
  // The reader's Setlist (#reader-setlist; Grant, 2026-12-19). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2026-12-19-reader-setlist',
    personnel: true,
    date: '2026-12-19',
    title: 'Setlist: every piece, one tap away',
    audience: 'both' as const,
    expires: '2027-01-18',
    bullets: [
      'When your music is open, the Setlist button at the top lists the whole program in concert order. Tap a piece to go straight to it.',
      'It works in Open all my music, in your own setlists, and when you open one part from a concert: the next piece\'s part opens in its place, no need to close first.',
      'Previous and Next at the top of the list step one piece at a time. Bookmarks now holds only the pages you bookmarked yourself.',
    ],
  }] : []),
  // The Next rehearsal (Grant, 2026-12-19: "We just call it a rehearsal"). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2026-12-19-next-rehearsal',
    personnel: true,
    date: '2026-12-19',
    title: 'Your next rehearsal, at the top',
    audience: 'both' as const,
    expires: '2027-01-18',
    bullets: [
      'The top of your page is now your next rehearsal: the day, the times, the place, what to wear, and the music you will rehearse.',
      'Your music opens only from My parts. Concerts are listed under Coming up.',
    ],
  }] : []),
  // Clearer lines, boxes and top bar (#header-bleed, #clear-lines, #tick-lists, #fm-solid,
  // #order-badge, the staff header's long page names). Both builds.
  {
    id: '2026-12-19-clear-lines-boxes',
    date: '2026-12-19',
    title: 'Clearer lines, boxes and top bar',
    audience: 'both',
    expires: '2027-01-02',
    personnel: __ORG_PERSONNEL__ ? true : undefined,
    bullets: [
      'On an iPhone, a form or drawer you open now covers the whole screen. Nothing slides under the top bar any more.',
      'Every checkbox has a clear edge, empty or ticked, and a list you tick from has a line between its rows.',
      ...(__ORG_PERSONNEL__ ? ['Cards, rows and the boxes you type into have a clear line around them, the same on the player page and the office screens. Filter menus are solid, so the page behind no longer shows through.'] : []),
      'On the staff screens, a long page name in the top bar ends in "..." instead of running under the buttons, and the place numbers in a concert\'s Program order are easy to read in dark mode.',
    ],
  },
  // Page arrows in the part reader (#reader-arrows; Grant, 2026-12-19). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2026-12-19-reader-arrows',
    personnel: true,
    date: '2026-12-19',
    title: 'Page arrows in the part reader',
    audience: 'both' as const,
    expires: '2027-01-18',
    bullets: [
      'Every part now shows an arrow at each side of the page. Tap or click one to go to the previous or next page. Swiping and tapping the sides of the page still work too.',
    ],
  }] : []),
  // My parts is one list per concert (#concert-book; Grant, 2026-12-19). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2026-12-19-parts-one-list',
    personnel: true,
    date: '2026-12-19',
    title: 'Your music, in one list per concert',
    audience: 'both' as const,
    expires: '2027-01-18',
    bullets: [
      'My parts now shows each concert once: Open all my music at the top, then every piece in concert order. Tap a piece to see your part for it.',
      'A rehearsal with its own running order has its own button just under the concert\'s.',
      'An open piece shows only what you play from: your parts and the score.',
      'The separate Program list is gone: everything it said is on the pieces in My parts.',
    ],
  }] : []),
  // A principal chooses who plays their section's parts (#principal-assign). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2026-12-19-principal-assign-v4',
    personnel: true,
    date: '2026-12-19',
    title: 'Principals choose who plays each part',
    audience: 'both' as const,
    expires: '2027-01-18',
    bullets: [
      'If you lead your section on a concert, My parts lists every part of your section, marked "For your section".',
      'Tap a piece, then open your section\'s chairs to see who plays each part, and tap Change to pick who plays it on that concert. The office sees every change on Personnel, under the concert\'s Parts.',
      'While you read a part of your section, tap Principal at the top to do the same without leaving the music, for that piece or any other on the concert.',
      'The office (Owner, Admin and Librarian) has the same in the reader: tap Assign at the top of any posted part to choose who plays each part of every section, for that piece or any other on its concert.',
    ],
  }] : []),
  // The reader's bars and page strip, as Newzik has them (#reader-top-bar). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2026-12-19-reader-top-bar-v2',
    personnel: true,
    date: '2026-12-19',
    title: 'The part reader has a new top bar',
    audience: 'both' as const,
    expires: '2027-01-18',
    bullets: [
      'The top bar has Close on the left, the piece and part in the middle, and Mark, Bookmarks, Save, Print and More on the right. In a book, tap the piece name to jump to another piece.',
      'Save and Print are their own buttons at the top now, no longer inside More. On a phone, Print is called Share and opens the share sheet. More still holds "With marks", to choose whether your copy carries your marks.',
      'Tap the page number for a strip of small pictures of every page, and tap one to go there.',
      'Tap the middle of the page to hide the bars and see more music. Tap it again to bring them back.',
      'While you mark, the marking bar shows the layer you write on, the page arrows, Undo and Redo, and Done. Tap the tool in your hand again for its colour and size.',
    ],
  }] : []),
  // The reader in colour, laid out as Newzik lays it out (#reader-colors). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2026-12-19-reader-colors',
    personnel: true,
    date: '2026-12-19',
    title: 'The part reader is easier to read',
    audience: 'both' as const,
    expires: '2027-01-18',
    bullets: [
      'Tap Mark to write. The top bar changes colour (green or violet on a shared layer) and says Marking until you tap Done.',
      'What you picked is filled in: the tool in your hand, the open panel, a setting that is on. Gold means something is running, like the metronome.',
      'In "All my music" the line under the title names the piece and part on the page.',
    ],
  }] : []),
  // Navy and gold, and parts as lists (Grant, 2026-12-19). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2026-12-19-lists-navy-gold',
    personnel: true,
    date: '2026-12-19',
    title: 'Parts listed line by line, in navy and gold',
    audience: 'both' as const,
    expires: '2027-01-18',
    bullets: [
      'A piece\'s parts are now a list: the piece\'s title on top, then one row per part with a line between, in My parts, the Music Library and today\'s card.',
      'The Hub\'s buttons, lines and chosen tabs are navy and gold throughout, in light and dark.',
    ],
  }] : []),
  // A bookmark for every piece in a book (#book-pieces). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2026-12-19-book-pieces',
    personnel: true,
    date: '2026-12-19',
    title: 'Jump to any piece in a book',
    audience: 'both' as const,
    expires: '2027-01-18',
    bullets: [
      'In a concert book or a setlist, tap Bookmarks to see every piece with the page it starts on. Tap one to go there.',
      'You do nothing to make them. Your own bookmarks are listed under them.',
    ],
  }] : []),
  {
    id: '2026-12-19-staff-header-display',
    date: '2026-12-19',
    title: 'A tidier top bar',
    audience: 'staff',
    expires: '2027-01-02',
    bullets: [
      'The light/dark, season and Colors & background buttons are now one Display button. Tap it and everything about how the Hub looks is in one menu.',
      'The top bar buttons are all the same size, and the bar stays on one line on a phone.',
    ],
  },
  // Bigger words, a tour and Help for players (#tech-averse). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2026-12-19-player-help',
    personnel: true,
    date: '2026-12-19',
    title: 'Bigger words, and help on every player\'s page',
    audience: 'both' as const,
    expires: '2027-01-18',
    bullets: [
      'Players: tap Aa at the top to make the words bigger. The phone remembers it, and the sign-in screen has it too.',
      'A new Help section, in the menu: a one-minute tour of the page, a person to write to, and paper for anyone who would rather not use the Hub.',
      'Choosing a password is one box now, and signing in after it is one tap.',
      'Each request under Requests opens what it is about: time off opens that call, a part request opens the part.',
      'In Contract and pay, tap a contract to see its calls and agreement, or to go straight to "I accept" when it waits for you. Tap a call to open its page.',
      'Office: a player\'s card prints their calls on one page in large type, and their phone number is a Call link.',
      'Picking a size under Help keeps Help on the screen instead of jumping away. Office: buttons in the Player view now squish when tapped, as on a player\'s phone.',
    ],
  }] : []),
  // The concert book, named for what is in it (#concert-book). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2026-12-19-concert-book',
    personnel: true,
    date: '2026-12-19',
    title: 'All your music for a concert, in one book',
    audience: 'both' as const,
    expires: '2027-01-18',
    bullets: [
      'My parts now starts with "All my music" for each coming concert: every piece you play, in concert order, as one book you turn page by page.',
      'It lists the pieces before you open it, and ticks the ones already on this device.',
      'Tap any piece in the list to open the book at that piece.',
      'In Program, tap the name of a piece whose part is up to open your music at that piece, or tap "No part for your chair" to ask the office in Messages.',
    ],
  }] : []),
  // Writing on parts inside a concert book (#book-marks). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2026-12-19-book-marks',
    personnel: true,
    date: '2026-12-19',
    title: 'Write on your music in "All my music"',
    audience: 'both' as const,
    expires: '2027-01-18',
    bullets: [
      'In a concert\'s "All my music" book, tap Mark (or write with an Apple Pencil) on any part.',
      'A mark made in the book is on that part when you open it by itself, and the other way round.',
    ],
  }] : []),
  // Every called player can read the full score, view only (#study-scores). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2026-12-19-study-scores',
    personnel: true,
    date: '2026-12-19',
    title: 'Read the full score, and see it beside your part',
    audience: 'both' as const,
    expires: '2027-01-18',
    bullets: [
      'My parts: each piece on a concert you are called to now has its full score, to read in the Hub until that concert is over. It cannot be saved, printed or shared.',
      'Open your part any way you like (the book or the piece list) and tap Score: the score shows beside your part, each turning pages on its own, and Mark still works on your part.',
    ],
  }] : []),
  // Share any page (#share). Both builds.
  {
    id: '2026-12-19-share-page',
    date: '2026-12-19',
    title: 'Share any page',
    audience: 'both',
    expires: '2027-01-18',
    personnel: __ORG_PERSONNEL__ ? true : undefined,
    bullets: [
      'Tap Share at the top of any page to send its link, even from the Home Screen app.',
    ],
  },
  // Hold still to snap a drawn shape (#reader-snap). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2026-12-19-reader-snap',
    personnel: true,
    date: '2026-12-19',
    title: 'Hold still to make a shape clean',
    audience: 'both' as const,
    expires: '2027-01-18',
    bullets: [
      'Marking a part: draw a box, circle, triangle, hairpin, accent or slur and hold still a moment at the end. It is made clean.',
    ],
  }] : []),
  // Staves, tuplet brackets and a line's ends (#reader-line-ends). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2026-12-19-reader-line-ends',
    personnel: true,
    date: '2026-12-19',
    title: 'Staves, tuplet brackets, and a line\'s ends',
    audience: 'both' as const,
    expires: '2027-01-18',
    bullets: [
      'Marking a part: Shapes now draws a staff and a tuplet bracket.',
      'Select a straight line and drag either end to change it.',
    ],
  }] : []),
  // The magnifier while placing a stamp (#reader-loupe). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2026-12-19-reader-loupe',
    personnel: true,
    date: '2026-12-19',
    title: 'A magnifier for stamps',
    audience: 'both' as const,
    expires: '2027-01-18',
    bullets: [
      'Marking a part: putting a stamp down with a finger or a Pencil shows the music under it, larger, just above your fingertip.',
    ],
  }] : []),
  // The precise eraser (#reader-eraser). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2026-12-19-reader-eraser',
    personnel: true,
    date: '2026-12-19',
    title: 'Rub out part of a line',
    audience: 'both' as const,
    expires: '2027-01-18',
    bullets: [
      'Marking a part: with the Eraser in hand, Color, Part of a line rubs out only what it passes over, as on paper.',
      'Undo now reaches back 1,000 steps.',
    ],
  }] : []),
  // Guitar stamps (#reader-guitar). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2026-12-19-reader-guitar',
    personnel: true,
    date: '2026-12-19',
    title: 'Guitar signs among the stamps',
    audience: 'both' as const,
    expires: '2027-01-18',
    bullets: [
      'Stamps, Guitar: chord boxes with a finger dot, x and o to fill them, string numbers, strums, a tab clef, and words like P.M., let ring and capo.',
    ],
  }] : []),
  // Changing typed words (#reader-text-edit). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2026-12-19-reader-text-edit',
    personnel: true,
    date: '2026-12-19',
    title: 'Change words you typed on a part',
    audience: 'both' as const,
    expires: '2027-01-18',
    bullets: [
      'Marking a part: with Text in hand, tap words you typed to change them. Undo puts the old words back.',
    ],
  }] : []),
  // Saved pens and recent colours (#reader-pens). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2026-12-19-reader-pens',
    personnel: true,
    date: '2026-12-19',
    title: 'Saved pens on a part',
    audience: 'both' as const,
    expires: '2027-01-18',
    bullets: [
      'Marking a part: plus, beside your pens, keeps your pen or highlighter (colour, thickness, opacity). Tap it to write with it again.',
      'Your last custom colours wait after Custom, and the pen can now be up to 8 points thick.',
    ],
  }] : []),
  // Clear a page or a part, tool keys, and two fingers tapped twice for Undo (#reader-trash). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2026-12-19-reader-trash',
    personnel: true,
    date: '2026-12-19',
    title: 'Clear your marks, and quicker marking',
    audience: 'both' as const,
    expires: '2027-01-18',
    bullets: [
      'File, Clear page or Clear part: erase every mark you made on this page or the whole part. Undo brings them back.',
      'While marking: tap the page twice with two fingers to Undo. On a keyboard, P, H, E, S, T, L, W and V pick the tools.',
    ],
  }] : []),
  // Shapes and straight lines on a part (#reader-shapes). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2026-12-19-reader-shapes',
    personnel: true,
    date: '2026-12-19',
    title: 'Shapes and straight lines on a part',
    audience: 'both' as const,
    expires: '2027-01-18',
    bullets: [
      'Marking a part: Shapes (after Text) puts down a line, arrow, crescendo, diminuendo, slur, box or circle. Pick one, then drag it out on the page.',
      'Draw a line with the pen or highlighter and hold still for a moment at its end: it snaps straight.',
    ],
  }] : []),
  // Select marks on a part: move, size, colour, copy, delete (#reader-select). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2026-12-19-reader-select',
    personnel: true,
    date: '2026-12-19',
    title: 'Select your marks on a part',
    audience: 'both' as const,
    expires: '2027-01-18',
    bullets: [
      'Marking a part: Select (the lasso, last on the tool row). Draw round marks, or tap one.',
      'Then drag them, size them by the round handle, change their colour or opacity, or Copy, Cut, Paste, Duplicate or Delete. Undo takes any of it back.',
    ],
  }] : []),
  // 155 stamps in a larger tray, each one sizeable (#reader-stamp-tray). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2026-12-19-reader-stamps',
    personnel: true,
    date: '2026-12-19',
    title: '155 stamps, each in any size',
    audience: 'both' as const,
    expires: '2027-01-18',
    bullets: [
      'Marking a part: Stamps opens a larger tray in pages (Dynamics, Articulation, Strings, Fingering, Tempo, Repeats, Cues and more), with your recent and starred stamps first.',
      'Tap a stamp on the page and drag its round handle to size it. Each stamp remembers its own size.',
    ],
  }] : []),
  // Every colour, any size, any opacity on a part (#reader-palette). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2026-12-19-reader-palette',
    personnel: true,
    date: '2026-12-19',
    title: 'Marks in any colour, size and opacity',
    audience: 'both' as const,
    expires: '2027-01-18',
    bullets: [
      'Marking a part: Color now has eleven colours for the pen, the highlighter, stamps and text, and Custom for any other.',
      'Thickness (or size) and opacity are sliders, and each tool remembers its own.',
    ],
  }] : []),
  // The part reader's buttons in groups (#reader-groups). Personnel orgs only,
  // folded out of school builds at build time.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2026-12-18-reader-groups',
    personnel: true,
    date: '2026-12-18',
    title: 'The part reader, tidied up',
    audience: 'both' as const,
    expires: '2027-01-17',
    bullets: [
      'At the bottom of an open part: View (zoom, margins, layers), Turns (half page, automatic, together), Bookmarks and Practice (metronome, tuner). File at the top has Save and Print.',
      'Marking: Pen, Highlight and Erase come first. Color opens the colours and line sizes. Redo sits beside Undo.',
    ],
  }] : []),
  // Event and announcement forms (#uncancel, #office-guards). A personnel org
  // had Edit Event's from #330, so it hears only about the announcement form.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2026-12-16-announcement-discard',
    personnel: true,
    date: '2026-12-16',
    title: 'The announcement form asks before it closes',
    audience: 'staff' as const,
    expires: '2026-12-31',
    bullets: [
      'Writing an announcement, Escape, Back, × or a tap outside now asks “Discard changes?” before it closes on something you typed.',
    ],
  }] : [{
    id: '2026-12-16-safer-edits',
    date: '2026-12-16',
    title: 'Safer edits to events and announcements',
    audience: 'staff' as const,
    expires: '2026-12-31',
    bullets: [
      'Edit Event and the announcement form ask “Discard changes?” before they close on something you typed: Escape, Back, ×, Cancel or a tap outside.',
      'Putting a cancelled event back on clears the note the cancel left, and offers to take down the urgent announcement that cancel posted.',
      'Back to normal still puts back a time, room or date change made before the cancel, and never cancels the event again.',
    ],
  }, {
    id: '2026-12-16-same-dates',
    date: '2026-12-16',
    title: 'Lesson dates and times read like the rest of the site',
    audience: 'public' as const,
    expires: '2026-12-31',
    bullets: [
      'Your lesson dates, the time a test was sent, and a lesson that takes you out of rehearsal now show dates and times the same way as everything else, in English or Spanish.',
    ],
  }]),
  // Concert equipment counts itself (#equipment-auto), in both kinds of build.
  {
    id: '2026-12-11-equipment',
    ...(__ORG_PERSONNEL__ ? { personnel: true } : {}),
    date: '2026-12-11',
    title: 'Concert equipment fills itself in',
    audience: 'staff' as const,
    expires: '2027-01-31',
    bullets: [
      'Edit Event now counts chairs and music stands from who is playing the concert, and the numbers change on their own as players are added or taken off.',
      'Basses get no chair; strings share a stand per two players; percussion gets a stand per station (timpani, mallets, battery).',
      'Percussion lists every instrument the program’s pieces call for and which pieces use it. A piece with no percussion list is flagged, here and on the public page.',
      'Type a number to replace a count. Back to automatic puts the count back.',
    ],
  },
  // Open the linked sheet (Dec 2026). Personnel orgs only, folded out of
  // school builds at build time.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2026-12-12-open-sheet',
    personnel: true,
    date: '2026-12-12',
    title: 'Open the personnel sheet from the Hub',
    audience: 'staff' as const,
    expires: '2027-01-10',
    bullets: [
      'Where Personnel says “Linked to a Google Sheet”, an Open sheet button beside Change tab and Unlink opens that sheet, on the linked tab, in a new browser tab.',
    ],
  }] : []),
  // Event form and piece guards (Dec 2026, #office-guards). Personnel orgs
  // only, folded out of school builds at build time.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2026-12-11-office-guards',
    personnel: true,
    date: '2026-12-11',
    title: 'Safer edits to calls and pieces',
    audience: 'staff' as const,
    expires: '2027-01-10',
    bullets: [
      'Edit Event asks “Discard changes?” before it closes on something you typed.',
      'A call a contract names cannot be deleted. Cancel it instead: it stays on the contract and players see it is off.',
      'Putting a cancelled call back on clears the note the cancel left, and takes down the urgent post that cancel made unless you untick the box.',
      'Every call has a Title, and the Notes box says players read it. Part books and the seating roster are gone from the form.',
      'A piece on any call cannot be deleted until it is taken off those programs. Pieces take no new part links: parts go in Posted parts, each player their own.',
      'A posted part opens in the Hub’s own reader, and the License line shows who checked the parts.',
    ],
  }] : []),
  // The player's page (Dec 2026). Personnel orgs only, folded out of school
  // builds at build time.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2026-12-11-next-call-details',
    personnel: true,
    date: '2026-12-11',
    title: 'Your calls, in full',
    audience: 'public' as const,
    expires: '2027-01-10',
    bullets: [
      'Each call on your page has a Details link to its own page: the times, the venue and the program.',
      'The menu on your page waits for your details, then shows in one go.',
    ],
  }] : []),
  // Office tools (Dec 2026). Personnel orgs only, folded out of school builds
  // at build time like the entries below.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2026-12-11-office-tools',
    personnel: true,
    date: '2026-12-11',
    title: 'New office tools in Personnel',
    audience: 'staff' as const,
    expires: '2027-01-10',
    bullets: [
      'Adding a roster player to a section on a concert now seats them there for that concert only. Their usual chair stays as it is, and “Back to their usual chair” on their card undoes it. Their phone shows that concert’s parts.',
      'A new concert with nothing set up offers “Copy from last concert”: sections, chairs needed, principals and part assignments. Contracts, who said yes and payments are never copied.',
      'Reports has a Day-of call list to print, with every player’s phone and their calls that day, and, for Owners and Admins, a 1099 file: each player’s payments and total for a year, with their mailing address.',
      'The roll (Personnel → Take Roll) has a Finish roll button, and the call then shows who took roll and when.',
      'Edit Event remembers venues: type a venue and its address once, save it, then pick it next time.',
      'Owners and Admins can replace a posted part’s PDF from the piece page. Players with a saved copy see “Updated”.',
      'On a phone, Personnel’s tools and totals fold behind one Tools button, so the players come first.',
    ],
  }] : []),
  // Office screens, round 3 (Dec 2026). Personnel orgs only, folded out of
  // school builds at build time.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2026-12-11-office-round3',
    personnel: true,
    date: '2026-12-11',
    title: 'Personnel, a little tidier',
    audience: 'staff' as const,
    expires: '2027-01-10',
    bullets: [
      'A player a contract names cannot be deleted: archive them instead. Deleting anyone else removes their card and contact details together, and Undo brings both back, but not their sign-in, and not when an email from the sheet was waiting on their card.',
      'Adding a player to a concert seats them in their own chair, or the next free one when a sub has it there. A chair someone else holds on that concert cannot be typed in.',
      'The roster import says how many rows differ from what the Hub holds, and an instrument like “Double Bass” joins the Bass section instead of starting a new one.',
      'A player’s part request opens that concert’s Parts tab.',
      'The sheet link says so when the sheet’s own script has gone quiet.',
      'On a player’s card, “Paid by” and “Pay handle” now read “Pay method” and “Pay to”, as in the exports.',
      'The Schedule has no filter by group when there is only the orchestra. Calendar import takes a calendar file (.ics).',
    ],
  }, {
    id: '2026-12-11-sign-out-public',
    personnel: true,
    date: '2026-12-11',
    title: 'Sign out from any page',
    audience: 'public' as const,
    expires: '2027-01-10',
    bullets: [
      'The menu has a Sign out row on every page.',
      'The calendar has no filter by group when there is only the orchestra.',
    ],
  }] : []),
  // Office, round 4 (Dec 2026). Personnel orgs only, folded out of school
  // builds at build time.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2026-12-13-office-round4',
    personnel: true,
    date: '2026-12-13',
    title: 'Emails left today',
    audience: 'staff' as const,
    expires: '2027-01-10',
    bullets: [
      'When you tick the email box in Messages → Write to players, it says how many emails are left today, out of 175. Send stays off for a message that needs more than are left.',
      'A part named with a short instrument name, like “Vln 1”, “Fl. 2” or “Hn 3”, now reaches its players. A Celesta part goes to the keyboard player.',
    ],
  }] : []),
  // Parts sheet, sheet link help and wider search (Dec 2026). Personnel orgs
  // only, folded out of school builds at build time.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2026-12-11-parts-search',
    personnel: true,
    date: '2026-12-11',
    title: 'Choosing who plays a part',
    audience: 'staff' as const,
    expires: '2027-01-10',
    bullets: [
      'Personnel → Parts: the list of players shows each one’s section and seat, and a box at the top finds a player by name, instrument or part.',
      'Saving a part change no longer overwrites another editor’s change.',
      'Linking the personnel sheet now shows the Hub’s address to share the sheet with, with a Copy button, in four short steps.',
    ],
  }, {
    id: '2026-12-11-search-notes',
    personnel: true,
    date: '2026-12-11',
    title: 'Search finds more',
    audience: 'public' as const,
    expires: '2027-01-10',
    bullets: [
      'Search (the magnifying glass) now looks inside event notes, the dress, the address and the call time, and inside announcements.',
      'Tap an announcement in the results to go straight to it.',
    ],
  }] : []),
  // Writing to players (Dec 2026). Personnel orgs only, folded out of
  // school builds at build time like the entries below.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2026-12-11-player-mail',
    personnel: true,
    date: '2026-12-11',
    title: 'Writing to players',
    audience: 'staff' as const,
    expires: '2027-01-10',
    bullets: [
      'When a contract is marked Sent, a player who has set up sign-in gets an email that it is ready, naming the concert, with no terms or amounts. A later change to a Sent contract sends one short “was updated” email. An Owner or Admin marking it Sent also leaves a line in the player’s conversation with the office.',
      'Write to players can reach everyone on one call, subs included. A changed or cancelled call has an “Email the players on this call” button that opens the message with the subject filled in. It sends nothing until you press Send.',
      'A message to a section also reaches anyone doubling in that section on the next concert, and a doubler counts once in each section they sit in. Two players who share one email get one message, and the Sent list says whose it was.',
      'The Sent list counts what arrived, what failed and what is still waiting, and a message still waiting after a day reads as not sent. A failure says what to check.',
      'The email about a new office message goes only to players who have set a password, and says that replying to the email does not reach the conversation.',
    ],
  }] : []),
  // Calls on the contract, office posts, time off from the call, rehearsal
  // call time and dress (Dec 2026). Personnel orgs only, folded out of school
  // builds at build time like the entries below.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2026-12-11-player-calls',
    personnel: true,
    date: '2026-12-11',
    title: 'Contracts list their calls, and players see your posts',
    audience: 'staff' as const,
    expires: '2027-01-10',
    bullets: [
      'A contract now lists the calls it covers, with day, time and place: on its sheet here, on the player’s page and on the printed copy. A concert contract lists that concert’s rehearsals and dress too. The agreement’s own words are unchanged.',
      'Your posts in Announcements show on each player’s page under From the office, for everyone or the player’s own orchestra, two at a time.',
      'Each coming call on a player’s page has an Ask for time off button that opens the request on that call. Once you approve it, the call says Time off approved.',
      'A rehearsal now has its own Call time and Dress in Edit Event, and the player’s call card shows them.',
    ],
  }] : []),
  // Open forms on the player page (Dec 2026). Personnel orgs only, folded
  // out of school builds at build time like the entries below.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2026-12-11-player-forms',
    personnel: true,
    date: '2026-12-11',
    title: 'Players see your open forms',
    audience: 'staff' as const,
    expires: '2027-01-10',
    bullets: [
      'A player’s page now has a Forms card listing every open “Any player with the link” form, soonest deadline first, with a button that opens it. You no longer have to send the link for a player to find it.',
      'The form editor now speaks of players, not students, and no longer mentions time slots or permission slips.',
      'Leftover school wording is gone from the staff screens: no school holidays, no college calendar, and no alert or private calendar panels, which need a server this site does not have.',
    ],
  }] : []),
  // Ready to invite players (Dec 2026). Personnel orgs only, folded out of
  // school builds at build time like the entries below.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2026-12-10-invite-ready',
    personnel: true,
    date: '2026-12-10',
    title: 'Getting ready to invite players',
    audience: 'staff' as const,
    expires: '2027-01-10',
    bullets: [
      'Invitations now come from the office, say where the Hub is, and last 14 days. Fixing a mistyped address and inviting again removes the old sign-in. Invite waits until the player’s contract is marked Sent, and never turns a staff address into a player.',
      'A player added for a concert now sees that concert’s rehearsals and dress on their page, not only the concert night.',
      'When a player writes to the office or asks for time off, the office email gets a short note, and the Menu button on a phone shows a dot.',
      'Players see a cancelled or changed call marked on their page, with your note.',
      'Mark sent needs the agreement text first. Mark paid waits until the contract is signed, and asks before it records a payment. Removing a payment asks first too, and the sheet’s Paid column records nothing until the contract is signed. A player who has been paid sees it on their page.',
      'Sheet tabs are now linked from Personnel only, and the personnel workbook needs the new sheet script pasted in once.',
    ],
  }] : []),
  // Part assignment (#part-assignment). Personnel orgs only, folded out of
  // school builds at build time like the entry below.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2026-11-30-parts',
    personnel: true,
    date: '2026-11-30',
    title: 'Choose who plays each part',
    audience: 'staff' as const,
    expires: '2026-12-21',
    bullets: [
      'Personnel → pick a concert → Parts lists each piece, its parts, and who plays each one. Tap a part to choose who plays it on that piece, for example when first and second clarinet switch, or the 3rd trumpet covers 1st. “Back to the usual” undoes it.',
      'A player who doubles now finds the second section’s parts on their own page too, under “Also on …”. A part given by hand shows there as “Assigned for this concert”.',
      'Giving someone a part never adds them to a concert. That is still their contract.',
    ],
  }] : []),
  // An adult orchestra's panel without the school screens (#adult-cleanup).
  // Nothing changed for a school, so the entry is folded out of school builds
  // at build time, like the two personnel entries further down.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2026-11-21-adult-panel',
    personnel: true,
    date: '2026-11-21',
    title: 'The menu now lists only what an orchestra uses',
    audience: 'staff' as const,
    expires: '2026-12-05',
    bullets: [
      'The menu is Today, Calendar, Personnel, the Library (Concerts, Repertoire, Documents, Forms, Announcements, Messages) and Ensembles. The screens built for a school are gone: Take Roll, Requests, Move a Student, Rotations, Who’s Out, lessons, progress notes, assignments, juries, concert check-in, and the Classes and College lists.',
      'Attendance is under Personnel → Attendance. On Today, each rehearsal and concert has an Attendance button that opens the roll on that service.',
      'Search (the magnifying glass) now finds people on the personnel roster by name, instrument or section, and opens them.',
      'The public site matches: one Staff sign-in link, no student lookup, and its contact page reads “Message the office”.',
    ],
  }] : []),
  // Everything below is the school's history. A personnel build shows none of
  // it (WhatsNewBanner.tsx), and folds it out of its bundle here so the
  // school's names and news never ship to the orchestra's site. Not
  // re-indented, to keep the school entries' history readable in blame.
  ...(__ORG_PERSONNEL__ ? [] : [
  {
    id: '2026-12-17-new-look',
    date: '2026-12-17',
    title: 'The Hub has a new look',
    audience: 'both' as const,
    expires: '2027-01-07',
    bullets: [
      'The Hub has a fresh new look: new colors, new type, and cards that look like frosted glass.',
      'Everything is in the same place as before. Only how it looks has changed.',
      'If your phone is set to reduce motion, the new look stays still for you.',
    ],
  },
  {
    id: '2026-12-03-past-required-concerts',
    date: '2026-12-03',
    title: 'See which required concerts counted for you',
    audience: 'public' as const,
    expires: '2027-01-07',
    bullets: [
      'Required Concerts now lists this year’s past concerts at the bottom, under Past Required Concerts.',
      'Enter the school email you check in with and each past concert says whether you got credit for it. If one looks wrong, ask a director.',
    ],
  },
  {
    id: '2027-01-02-stalled-uploads',
    date: '2027-01-02',
    title: 'Lost the internet while sending a file? The Hub tells you',
    audience: 'both',
    expires: '2027-01-16',
    bullets: [
      'If the connection drops while a file is going up, you see a message in about half a minute. Before, the bar could sit still for ten minutes.',
      'What you typed and the file you picked stay. Press the button again when you are back online. A video carries on from where it stopped.',
      'A slow connection is fine: as long as you are online, it keeps going.',
    ],
  },
] satisfies WhatsNewEntry[]),
  // A lost connection while a file goes up (#stalled-uploads). Personnel orgs only.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2027-01-02-stalled-uploads-office',
    personnel: true,
    date: '2027-01-02',
    title: 'Lost the internet while sending a file? The Hub tells you',
    audience: 'staff' as const,
    expires: '2027-01-16',
    bullets: [
      'If the connection drops while a file is going up, you see a message in about half a minute. Before, the bar could sit still for ten minutes.',
      'The file you picked is kept: press the button again when you are back online. A slow connection is never cut off.',
    ],
  }] : []),
  // Service attendance (#personnel, AS build-plan step 5). Same build-time
  // fold as the contracts entry below.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2026-08-24-service-attendance',
    personnel: true,
    date: '2026-08-24',
    title: 'Attendance, taken per service',
    audience: 'staff' as const,
    expires: '2026-09-07',
    bullets: [
      'Personnel → Attendance: pick any called service — a rehearsal or a concert — and mark each musician Present, Absent, or Excused. Tap the same mark again to clear it.',
      'Marks belong to the service, not the day, so a dress rehearsal and its concert on the same date each keep their own roll.',
      'Every service’s roster comes from the ensembles on the calendar event, sub list included — a substitute contracted for named services shows up at exactly those.',
    ],
  }] : []),
  // Contract surfaces (#personnel, AS build-plan step 4). Folded out of
  // school builds at build time — never gate this on a runtime ORG read,
  // or the strings ship in every org's bundle.
  ...(__ORG_PERSONNEL__ ? [{
    id: '2026-08-24-contracts',
    personnel: true,
    date: '2026-08-24',
    title: 'Contracts: issue, sign, and print from Personnel',
    audience: 'staff' as const,
    expires: '2026-09-07',
    bullets: [
      'Open anyone on the Personnel screen to draft their contract: position, base rate, expected services, and extra line items like cartage or doubling — totals are computed for you, to the cent.',
      '“Insert from template” drops in the agreement text. Edit the three starter templates (musician, podium, staff) under Personnel → Contract templates; a contract keeps its own frozen copy, so editing a template never changes anything already issued.',
      'The lifecycle matches how the paperwork actually moves: Mark sent, record the typed-name signature, countersign, and Void if it falls through. Terms lock the moment a contract is signed.',
      'Print / save PDF produces the one-page agreement with the compensation table and both signature blocks — same printing flow as sign-up forms.',
    ],
  }] : []),
];
