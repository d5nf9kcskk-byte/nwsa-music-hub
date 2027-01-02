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
  // Running time while picking a program (#program-time), in both kinds of build.
  {
    id: '2026-12-16-program-time',
    ...(__ORG_PERSONNEL__ ? { personnel: true } : {}),
    date: '2026-12-16',
    title: 'Running time while you pick the music',
    audience: 'staff' as const,
    expires: '2026-12-31',
    bullets: [
      'Picking pieces in Edit Event now shows the running time of what you picked, counting only the movements you chose.',
      'A piece with no time in Repertoire is left out of the total, and the line says how many.',
    ],
  },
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
  // Keyboard access and readable marks (#keyboard-marks), in both kinds of build.
  {
    id: '2026-12-11-keyboard-marks',
    ...(__ORG_PERSONNEL__ ? { personnel: true } : {}),
    date: '2026-12-11',
    title: 'Easier to read, easier from the keyboard',
    audience: 'staff' as const,
    expires: '2026-12-31',
    bullets: [
      __ORG_PERSONNEL__
        ? 'The Late, Absent and Excused marks on the roll are easier to read, in light and dark. Each keeps its color.'
        : 'The Late, Absent, Excused and Lesson marks are easier to read, in light and dark. Each keeps its color.',
      'With a keyboard, press Tab to reach a calendar event or an announcement on Today, and Enter to open it. The first Tab offers Skip to main content.',
      'The form responses spreadsheet keeps every question in its own column, even one with a comma in it.',
    ],
  },
  // Small fixes on both sites: add to calendar, announcement dates, the
  // update notice (#shared-fixes), in both kinds of build.
  {
    id: '2026-12-11-calendar-choice',
    ...(__ORG_PERSONNEL__ ? { personnel: true } : {}),
    date: '2026-12-11',
    title: 'Add to my calendar asks which calendar',
    audience: 'both' as const,
    expires: '2026-12-25',
    bullets: [
      'On an Android phone or a computer, Add to my calendar now offers Google Calendar or a calendar file for Apple Calendar and Outlook. On an iPhone it works as before.',
      'Google Calendar now gets the same notes as the file, including any change to the event.',
      'An announcement from the last three days says New, and one from another year shows the year.',
      'The notice about a new version of the Hub has a Later button.',
      'A cancelled event says Cancelled once, not twice.',
    ],
  },
  {
    id: '2026-12-11-announcement-edits',
    ...(__ORG_PERSONNEL__ ? { personnel: true } : {}),
    date: '2026-12-11',
    title: 'Two people editing one announcement',
    audience: 'staff' as const,
    expires: '2026-12-25',
    bullets: [
      'If someone else saves an announcement while you have it open, your save stops and asks you to reload, instead of replacing their change.',
      'A link in an announcement can now call a number (tel:), start a text (sms:), add a calendar subscription (webcal:) or open an email with the subject filled in. Only web links open a new tab.',
      'If your browser blocks a print window, the Hub says so instead of printing the screen behind it.',
      'Escape now closes Import Calendar, and the Text size and Appearance menus at the top of the public pages.',
      'A form that slides in stops below the header on a phone, and below the black bar on a computer.',
    ],
  },
  // Typing on an iPhone (#ios-keyboard), in both kinds of build.
  {
    id: '2026-12-11-iphone-typing',
    ...(__ORG_PERSONNEL__ ? { personnel: true } : {}),
    date: '2026-12-11',
    title: 'Typing on an iPhone is easier',
    audience: 'both' as const,
    expires: '2026-12-31',
    bullets: [
      'When the keyboard comes up, the box you are typing in stays in view, with Save and Cancel right above the keyboard.',
      'The screen no longer zooms in when you tap a box, and the bottom menu steps aside while you type.',
    ],
  },
  // Event cards list their pieces (#event-card-pieces), in both kinds of build.
  {
    id: '2026-12-11-card-pieces-2',
    ...(__ORG_PERSONNEL__ ? { personnel: true } : {}),
    date: '2026-12-11',
    title: 'Concert cards list the music',
    audience: 'staff' as const,
    expires: '2026-12-31',
    bullets: [
      'On the Calendar and Concerts, a card now lists its pieces top to bottom with the composer, instead of a row of buttons.',
      'Tap a title to open that piece’s page. A long program shows the first four and a See more that opens the rest.',
      'Editing a piece, Programmed for is a plain list with the next concert on top. Older concerts fold under See more.',
    ],
  },
  // The same fold on the student site's event cards, in both kinds of build.
  {
    id: '2026-12-11-card-pieces-public-4',
    ...(__ORG_PERSONNEL__ ? { personnel: true } : {}),
    date: '2026-12-11',
    title: 'Tidier music lists',
    audience: 'public' as const,
    expires: '2026-12-31',
    bullets: [
      'A concert with a long program shows its first four pieces and a See more button. Tap it to see the rest.',
      'Each group’s page and the Repertoire page list pieces the same way: tap a title to open the piece, and the concerts it is on and the parts are plain links under it.',
      'A piece’s own page lists its concerts in date order, one per line, instead of a row of tags at the top.',
      'Concert Season names who plays each concert in plain text with a colored dot, instead of colored tags.',
    ],
  },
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
    id: '2026-12-07-backstage-login',
    date: '2026-12-07',
    title: 'One staff sign-in: Backstage Login',
    audience: 'public' as const,
    expires: '2026-12-21',
    bullets: [
      'The four staff sign-in links at the bottom of the menu are now one: Backstage Login.',
      'Directors, teachers, assistants and chaperones all sign in there, and the Hub opens the right page for each person. Old bookmarks still work.',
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
    id: '2026-11-29-rubric-not-saved',
    date: '2026-11-29',
    title: 'Rubric grades say when they are not saved',
    audience: 'staff' as const,
    bullets: [
      'On a rubric grade sheet, a student whose scores or comment you changed but did not Confirm now shows “Not saved” on their row. Open it and press Confirm, or the numbers are lost when the page closes.',
    ],
    expires: '2026-12-20',
  },
  {
    id: '2026-11-22-email-missing',
    date: '2026-11-22',
    title: 'Email students who did not submit',
    audience: 'staff' as const,
    bullets: [
      'On an assignment’s grade sheet, once the due date has passed, “Email missing” writes one email to each student who sent nothing, with their name and the assignment in it. You can change the wording first.',
    ],
    expires: '2026-12-13',
  },
  {
    id: '2026-11-22-close-assignment',
    date: '2026-11-22',
    title: 'Close an assignment',
    audience: 'staff' as const,
    expires: '2026-12-06',
    bullets: [
      'Open an assignment and press Close. Students can no longer send videos or test answers, and it leaves their lists.',
      'Press Reopen to take submissions again.',
    ],
  },
  {
    id: '2026-12-07-trip-arrivals',
    date: '2026-12-07',
    title: 'Chaperones can check students in on a field trip',
    audience: 'staff' as const,
    bullets: [
      'A chaperone opens the trip’s form and sees one list of everyone it is for, in ABC order. A check mark appears by each name as the form comes in, with a link to open the signed form.',
      'Each name has an “Arrived” box the chaperone ticks at the bus or the door. It is a head count only: it is not the roll and never reaches the Gradebook.',
      'On the Forms screen, a trip’s responses now say who has arrived.',
    ],
    expires: '2026-12-21',
  },
  {
    id: '2026-11-11-stay-signed-in',
    date: '2026-11-11',
    title: 'Keep finding yourself signed out on your iPhone?',
    audience: 'staff' as const,
    bullets: [
      'The Hub never signs you out on a timer. When a sign-in goes missing, the phone threw it away: Safari clears a site it has not seen for a week.',
      'The fix is the Home Screen. In Safari, tap Share, then Add to Home Screen, and open the Hub from that icon. It keeps its own sign-in.',
      'If you open the Hub in a Safari tab on an iPhone or iPad, a line at the bottom now says so once. Tap the x and it stays gone on that device.',
      'The Home Screen icon, a Safari tab and a link opened inside Mail or Messages each keep a separate sign-in, so pick the icon and stick with it.',
    ],
    expires: '2026-11-25',
  },
  {
    id: '2026-11-11-staff-colors',
    date: '2026-11-11',
    title: 'Pick your own colors in the Hub',
    audience: 'staff' as const,
    bullets: [
      'The palette button in the header opens Colors & background: a top bar color, a menu color and a page background, the same choices students have.',
      'It is saved on this device only, and separately from the student site, so the student pages still look the way students see them.',
      'Picking your own colors turns the season look off. Tap the season button to bring it back; your colors stay saved underneath.',
    ],
    expires: '2026-11-25',
  },
  // (#google-binding) The one thing staff see from the Google tie.
  {
    id: '2026-11-12-sign-in-once-more',
    date: '2026-11-12',
    title: 'The Hub asks you to confirm your Google account',
    audience: 'staff' as const,
    bullets: [
      'A note at the bottom of the Hub offers “Confirm now” or “Later”. Confirming is one tap and the usual Google window, one time on each device.',
      'Do it when you are not in the middle of something. If you have taken roll, let it finish saving first.',
      'Your other phones and computers will ask you to sign in again afterwards. Do each one before your next concert.',
      'After that, nothing is different. If the Hub ever says it could not confirm your account, tell the Owner.',
    ],
    expires: '2026-12-12',
  },
  // Template pass: the two sides brought onto one look, and the menu fixed.
  {
    id: '2026-11-10-appearance-and-menu',
    date: '2026-11-10',
    title: 'The panel follows your device, and the menu reads properly',
    audience: 'staff' as const,
    bullets: [
      'Light or dark now follows your phone or laptop unless you choose otherwise. The button in the header cycles Automatic, Light and Dark, and it says which one you are on.',
      'The account you are signed in as now shows in the side menu at every width, not just on a phone.',
      'Switching tabs takes you back to the top of the page instead of leaving you where the last screen was scrolled to.',
      'A selected filter preset now looks selected. It never did.',
      'Dragging out of the menu, or selecting text and releasing past its edge, no longer closes it.',
    ],
    expires: '2026-11-24',
  },
  {
    id: '2026-11-10-tap-targets',
    date: '2026-11-10',
    title: 'Easier to tap, easier to read',
    audience: 'public' as const,
    bullets: [
      'The links on a concert card, the menu button and the add-to-calendar button are all big enough to hit on a phone now. Several were a third of the size they should be.',
      'Ensemble name tags are readable: white on a pale blue was too faint, so every tag colour is a little deeper.',
      'Page headings and empty pages look the same everywhere instead of two designs each.',
    ],
    expires: '2026-11-24',
  },
  {
    id: '2026-11-10-gradebook-rebuild',
    date: '2026-11-10',
    title: 'The Gradebook fills itself in, and college has its own tables',
    audience: 'staff' as const,
    bullets: [
      'Every graded assignment, required concert and lesson average now appears as its own column by itself, the moment one student is graded. A blank box is not graded yet and never counts as a zero.',
      'College students have their own tables (for example "Orchestra · College") that copy straight into a spreadsheet, and never appear in the high school email.',
      'A number you type over the Hub\u2019s is bold with a dot; tap it to see the Hub\u2019s number and undo.',
    ],
    expires: '2026-11-30',
  },
  // #close-a-day: Today's "Close a day" goes through Change a Day.
  {
    id: '2026-11-04-phone-alerts-menu',
    date: '2026-11-04',
    title: 'Phone alerts opens from the phone menu',
    audience: 'staff' as const,
    bullets: [
      'On a phone, Menu → Phone alerts now closes the menu and opens the alerts panel on top, so you can turn alerts on.',
    ],
    expires: '2026-11-18',
  },
  {
    id: '2026-11-04-close-a-day',
    date: '2026-11-04',
    title: 'Close a day now asks which school is closed',
    audience: 'staff' as const,
    bullets: [
      'Today → Close a day now opens Change a Day. Pick the day, then Close the high school, Close the college, or Close both. The two calendars often differ, so closing one no longer cancels the other’s classes.',
      'Closing the high school cancels that day’s private lessons too. You see everything on the review sheet before it saves, and Back to normal undoes it.',
      'Families see “High school closed” (or College, or School) on each cancelled block and in the one urgent announcement.',
    ],
    expires: '2026-11-18',
  },
  // Lessons (Hub 2.0, Phase 4, #lesson-attachments). Applied teachers.
  {
    id: '2026-11-03-lesson-attachments',
    date: '2026-11-03',
    title: 'Attach a file to a lesson',
    audience: 'staff' as const,
    bullets: [
      'My Lessons → open a student → Attach on any lesson line. Add a PDF, a picture or an audio clip, up to three per lesson. Only you and the directors can open them.',
      'When you email that lesson to the family, each file can go with it as a 30-day link. Until that’s switched on, the email asks the family to get the file from you.',
      'My Lessons now opens with a line for the week: how many lessons you have and how many still need a grade or initials.',
    ],
    expires: '2026-11-24',
  },
  // Hub 2.0, Phase 3: director tools on Change a Day.
  {
    id: '2026-11-03-type-what-changed',
    date: '2026-11-03',
    title: 'Change a Day: just type what changed',
    audience: 'staff' as const,
    bullets: [
      'On Change a Day there’s a new box: type “Cancel Camerata today” or “Move Thursday’s Symphony block to 3:30” and tap Review. You get the same review sheet as the buttons, and nothing saves until you say so.',
      'Combining and room changes work too: “Combine Philharmonic and Camerata on Friday”, “Symphony is in the Recital Hall tomorrow”. If it can’t tell what you mean, it says so and you can use the buttons.',
      'The review sheet now warns you when two groups would end up in the same room at the same time.',
      'Changed a rehearsal’s time, room or date in the event form? Back to normal now puts that back too.',
      'Used School closed on Today? Back to normal on Change a Day now puts that day’s rehearsals back on too.',
    ],
    expires: '2026-11-24',
  },
  // Web push trial (Hub 2.0, Phase 2, #push). Staff only: families stay off
  // until App Check enforcement and the iPhone trial are done.
  {
    id: '2026-11-03-push-trial',
    date: '2026-11-03',
    title: 'Trial: alerts on your phone for today’s changes',
    audience: 'staff' as const,
    bullets: [
      'Menu → Phone alerts → Turn on alerts on this phone. When anything happening today is changed or cancelled, your phone buzzes with the change note. Then tap Send a test alert to make sure it arrives.',
      'iPhone: add the Hub to your Home Screen first (Safari → Share → Add to Home Screen) and open it from that icon. iOS only sends alerts to a Hub opened that way.',
      'Families can’t sign up yet. That waits until the trial shows alerts keep arriving on iPhones.',
      'QR kit: every poster now starts with how to put the Hub on your Home Screen, and the launch flyer prints on one page again with the web address at the bottom.',
    ],
    expires: '2026-11-24',
  },
  // Hub 2.0 follow-up: Spanish leftovers on the four tabs.
  {
    id: '2026-11-03-more-spanish',
    date: '2026-11-03',
    title: 'More of the Hub in Spanish',
    audience: 'public' as const,
    bullets: [
      'In Español, the name search on My Schedule, the search box, and the planned absence form are now in Spanish too.',
      'En español, la búsqueda de nombres en Mi horario, el buscador y el formulario de ausencia planificada ya están en español también.',
    ],
    expires: '2026-11-17',
  },
  // Send to my other phone (Hub 2.0, Phase 1, item 9).
  {
    id: '2026-11-03-send-to-other-phone',
    date: '2026-11-03',
    title: 'Put your students on your other phone',
    audience: 'public' as const,
    bullets: [
      'Saved your kids on one phone? Open My Schedule in the menu and tap Send to my other phone. Share or text the link, then open it on the other phone and tap Save. Works for the other parent too.',
      '¿Guardaste a tus hijos en un teléfono? Abre Mi horario en el menú y toca Enviar a mi otro teléfono. Comparte o manda el enlace por mensaje, ábrelo en el otro teléfono y toca Guardar. También sirve para el otro padre o madre.',
    ],
    expires: '2026-11-17',
  },
  // Next due on the student's own page (Hub 2.0, Phase 1, item 8).
  {
    id: '2026-11-03-next-due',
    date: '2026-11-03',
    title: 'See what’s due next, right at the top',
    audience: 'public' as const,
    bullets: [
      'Your schedule page now shows your next assignment and its due date right under Now / Next. Tap it to jump to all your assignments.',
      'Tu página de horario ahora muestra tu próxima tarea y su fecha de entrega justo debajo de Ahora / Próximo. Tócala para ver todas tus tareas.',
    ],
    expires: '2026-11-17',
  },
  // Hub 2.0 Phase 1: the stress forms in Spanish. /absence first, then
  // Forms and Concert Check-In (id bumped so the banner shows again).
  {
    id: '2026-11-02-forms-checkin-spanish',
    date: '2026-11-02',
    title: 'Absences, Forms and Check-In, now in Spanish',
    audience: 'public' as const,
    bullets: [
      'Tap ES at the top of the Hub and the whole absence form reads in Spanish, photo step included.',
      'Forms (sign-ups, permission slips, signing the official PDF) and Concert Check-In read in Spanish too. What your director wrote stays as they wrote it.',
      'Toca ES arriba y todo el formulario de ausencia aparece en español, incluida la foto del justificante.',
      'Los formularios (inscripciones, permisos, firmar el PDF oficial) y el registro de conciertos también aparecen en español. Lo que escribió tu director se queda tal como lo escribió.',
      'The banners at the top of the page follow ES too: concert tonight, cancellations and changes, check in and check out, forms you still owe, and your concert count.',
      'Los avisos de arriba también cambian a español: concierto esta noche, cancelaciones y cambios, registrar llegada y salida, formularios pendientes y tu conteo de conciertos.',
    ],
    expires: '2026-11-17',
  },
  // One inbox for student requests (#requests).
  {
    id: '2026-10-30-requests-inbox',
    date: '2026-10-30',
    title: 'Student requests now come to you',
    audience: 'staff' as const,
    bullets: [
      'Absence requests and copy requests are together on one screen: Requests, in the menu. The number beside it counts the ones for your groups, and Today tells you when any are waiting.',
      'Approve an absence and the student is marked excused on that day’s roll. Decline it with a note. Either way, the student gets your answer by email.',
    ],
    expires: '2026-11-13',
  },
  {
    id: '2026-10-30-requests-answered',
    date: '2026-10-30',
    title: 'You’ll hear back about your requests',
    audience: 'public' as const,
    bullets: [
      'When you report an absence, your director now approves or declines it, and you get the answer by email.',
      'Asking for a music copy? Add your email and you’ll hear back if your director can’t make it.',
    ],
    expires: '2026-11-13',
  },
  // Booked form times ride on My calendar (#my-calendar-slots).
  {
    id: '2026-10-29-booked-times-my-calendar',
    date: '2026-10-29',
    title: 'Booked form times now sync to My calendar',
    audience: 'staff' as const,
    bullets: [
      'When someone books a time on a form you own, it shows up on your subscribed My calendar (Apple Calendar, Fantastical, Google) automatically, with who booked and what the meeting is for.',
      'New forms are yours by default. To check an older one, open it and look at "Whose form is this?"',
    ],
    expires: '2026-11-12',
  },
  // Student schedule leads with today (#clear-cards).
  {
    id: '2026-10-27-my-schedule-today-first',
    date: '2026-10-27',
    title: 'My Schedule now opens on today',
    audience: 'public' as const,
    bullets: [
      'Where you need to be today is the first thing on your schedule page. Announcements, practice and assignments come right after.',
      'Long announcements show a short preview. Tap Read more for the whole thing.',
    ],
    expires: '2026-11-10',
  },
  // Clearer cards everywhere + Check-In concert pages (#clear-cards).
  {
    id: '2026-10-27-clear-cards',
    date: '2026-10-27',
    title: 'Clearer screens: concerts and days open on their own page',
    audience: 'staff' as const,
    bullets: [
      'Tap a concert to open its page: who checked in, who checked out, and who is still inside. Back (or swipe back) returns to the list.',
      'Tap a count to show just those students. Still inside is the one to check before everyone leaves.',
      'Cards across the Hub now have clearer edges, and the seasonal background is lighter so it stays behind what you are reading.',
      'On a phone, tapping a date on the Schedule opens that day on its own page. Use the arrows for the next day, or Back for the month.',
    ],
    expires: '2026-11-10',
  },
  // Concerts to attend without playing (#required-audience).
  {
    id: '2026-10-26-required-concerts',
    date: '2026-10-26',
    title: 'New: Required Concerts, the ones you have to attend even when you are not playing',
    audience: 'public' as const,
    bullets: [
      'Every concert card now says right on it which groups have to be in the audience.',
      'Open Required Concerts in the menu to see the whole list. If your name is saved, it opens on yours.',
    ],
    expires: '2026-11-09',
  },
  // Read-Aloud board for Student Assistants (#read-aloud).
  {
    id: '2026-10-20-read-aloud',
    date: '2026-10-20',
    title: 'New: Read-Aloud, what your Student Assistants announce at rehearsal',
    audience: 'staff' as const,
    bullets: [
      'Each ensemble gets a numbered list to read out. Recent announcements for that ensemble and for everyone in music show up on their own.',
      'Add your own points under Library → Read-Aloud. When an assistant adds one, it waits for you under Approvals.',
      'Every item carries its Hub links, and the bottom of the list says where students go with questions.',
    ],
    expires: '2026-11-03',
  },
  // One-off meetings on My calendar (#my-calendar-extras).
  {
    id: '2026-10-18-my-calendar-extras',
    date: '2026-10-18',
    title: 'Covering a class for a day? Add just that meeting to My calendar',
    audience: 'staff' as const,
    bullets: [
      'On the Schedule, a rehearsal or class that is not one of your groups now has a + My calendar button. Tap it and that one meeting goes on your synced calendar.',
      'Tap it again (✓ On my calendar) to take it off. Your phone picks up the change on its next calendar refresh.',
    ],
    expires: '2026-11-01',
  },
  // Announcements first on both home pages (#announcements-first).
  {
    id: '2026-10-16-announcements-first',
    date: '2026-10-16',
    title: 'Announcements are now at the top of Home',
    audience: 'both' as const,
    bullets: [
      'Announcements are the first thing on the home page and on Today, including ensemble announcements.',
      'Two show at a time. Tap "Show more" for the rest, and "Read more" to open a long one.',
    ],
    expires: '2026-10-30',
  },
  // Part books on a concert (#part-books): one PDF per player, whole program.
  {
    id: '2026-10-15-part-books',
    date: '2026-10-15',
    title: 'Your whole concert in one PDF',
    audience: 'public' as const,
    expires: '2026-10-29',
    bullets: [
      'A concert can now carry part books: one PDF for each player with every piece you play, in program order, so you download one file instead of opening every piece.',
      'Open the concert and look for Part books, or tap My book on the concert in your own schedule.',
    ],
  },
  {
    id: '2026-10-15-part-books-staff',
    date: '2026-10-15',
    title: 'Part books on concerts',
    audience: 'staff' as const,
    expires: '2026-10-29',
    bullets: [
      'A concert’s Event form has a Part books list under the day sheet: one PDF link per player, plus an optional folder link. Students see the list on the concert page, and a My book link on their own schedule.',
      'Only performers get a My book link; students who are only required to attend the concert do not.',
    ],
  },
  // Seasonal looks (#seasons). NWSA-only (the seasons are org config).
  ...(ORG.personalize?.seasons ? [{
    id: '2026-10-02-seasonal-looks',
    date: '2026-10-02',
    title: 'The Hub dresses up for the season',
    audience: 'public' as const,
    expires: '2026-10-16',
    bullets: [
      'Right now it’s Autumn Leaves 🍂 — matching colors, with falling leaves whose stems are note stems. New looks arrive through the year: Danse Macabre for Halloween, Nutcracker in December, Jazz Month in April, and more.',
      'Rather have your own colors? Tap the sun/moon button and untick the season. Your own setup comes right back, and it comes back by itself when the season ends.',
    ],
  }, {
    id: '2026-10-02-seasonal-looks-staff',
    date: '2026-10-02',
    title: 'Seasonal colors on the staff side too',
    audience: 'staff' as const,
    expires: '2026-10-16',
    bullets: [
      'The header, menu and page take on this time of year’s look — Autumn Leaves 🍂 now, with a new one every few weeks through the year. Students see the same look on the public site.',
      'Tap the 🍂 button in the header for the standard colors; tap it again to bring the season back. It only changes this device.',
    ],
  }] : []),
  // Concerts take roll; excuse a student from one in two taps (#concert-roll).
  {
    id: '2026-10-02-concert-roll',
    date: '2026-10-02',
    title: 'Concerts take roll, and you can excuse a student from one',
    audience: 'staff' as const,
    expires: '2026-10-16',
    bullets: [
      'Take Roll now lists concerts beside rehearsals — one roll per ensemble playing, with the same four marks. A concert on Today has a Take Roll button, and Today reminds you when a concert’s roll was never taken.',
      'On a concert still to come, tap Excuse… beside a student — on its roll, or on its Roster from the calendar — and pick Religious, Medical, Family or Other. They come off that concert only (roster, printed program, seating page), and the reason stays private to directors and applied teachers.',
      'In the Gradebook, a performer marked Absent at a concert no longer gets full credit, and an excused student isn’t counted against them.',
    ],
  },
  // The Gradebook follows the Hub, and takes columns of your own (#gradebook-columns).
  {
    id: '2026-10-14-gradebook-live-columns',
    date: '2026-10-14',
    title: 'Gradebook: numbers that follow the Hub, and columns of your own',
    audience: 'staff' as const,
    expires: '2026-10-28',
    bullets: [
      'Exams, concerts and the lesson average now FOLLOW the Hub instead of being copied into a box. They show as slanted grey numbers and move by themselves when a lesson is graded, an exam is regraded or a roll is finished. Type over one to replace it; ↺ brings the Hub’s number back, and “Follow the Hub” does it for a whole box.',
      'Add a column offers every exam and every concert of the quarter — not only concerts marked Required. A concert a group plays in counts as required of that group unless you mark it Optional; a concert in the audience still needs Required.',
      'Add a grade of your own (a quiz, extra credit) and it averages into its box. Add something that costs points — a phone out, acting out — name it, set the points, and tap +1 beside each student: every one takes those points off the box.',
      'Each box says what it is made of, and “What is counting toward each box” lists the exams and concerts behind it. For final grades choose End of quarter — what you entered at the interim carries over, it is the same grades.',
    ],
  },
  // Today shows every group's announcements (#today-announcements).
  {
    id: '2026-10-02-today-all-announcements',
    date: '2026-10-02',
    title: 'Today now shows every announcement',
    audience: 'staff' as const,
    expires: '2026-10-16',
    bullets: [
      'The Announcements list on Today shows the same posts students see, for every ensemble and class, even when the picker at the top is set to one group. Before, it showed only that group’s posts.',
      'It shows three at a time. Tap Show all to see the rest.',
    ],
  },
  // A student's own colors (#look), back without the personal photo.
  // NWSA-only palette, so the entry is too.
  ...(ORG.personalize ? [{
    id: '2026-10-01-colors-and-background-back',
    date: '2026-10-01',
    title: 'Pick your own colors again — with five new backgrounds',
    audience: 'public' as const,
    expires: '2026-10-15',
    bullets: [
      'Tap the sun/moon button at the top, then “Colors & background…”, to choose a color for the top bar and the menu, and a background for the page.',
      'New backgrounds: Piano keys, Eighth notes, Sound waves, Vinyl and Equalizer. Aqua neon and Pink neon are back too.',
      'Everything is saved on this device only. “Reset to default” puts it all back.',
    ],
  }] : []),
  // "Sign-ups" became "Forms" (#forms) — landed Monday after the Freedom
  // Tower trip on purpose, so nothing moved while families were mid-form.
  {
    id: '2026-10-05-forms',
    date: '2026-10-05',
    title: 'Sign-ups are now called Forms',
    audience: 'public' as const,
    expires: '2026-10-19',
    bullets: [
      'Resources → Forms holds everything your director needs you or your family to fill out: sign-ups, permission slips and registrations.',
      'Forms waiting for you are at the top; ones you have sent are under Done. Old sign-up links still work.',
    ],
  },
  {
    id: '2026-10-05-forms-staff',
    date: '2026-10-05',
    title: 'Sign-ups are now Forms',
    audience: 'staff' as const,
    expires: '2026-10-19',
    bullets: [
      'Same screen, new name. New form asks what kind — Sign-up, Permission slip, Registration or Open form — and starts you from the right template.',
      'Your list is grouped Open / Scheduled / Closed. Closed forms stay here with everything collected but no longer show to students.',
    ],
  },
  // One menu arrangement at every width (#one-nav) + the iPad empty-lists fix.
  {
    id: '2026-10-01-same-menu-everywhere',
    date: '2026-10-01',
    title: 'Same menu on iPad, laptop and phone',
    audience: 'staff' as const,
    expires: '2026-10-15',
    bullets: [
      'The side menu on an iPad or laptop now lists everything in the same order as the phone menu, with Library always open, so a screen is in the same place on every device.',
      'An iPad with several Hub tabs open could show empty lists (no ensembles, no My Lessons). The Hub now notices and reloads that tab on its own.',
    ],
  },
  // Sign the official PDF on the page (#sign-pdf).
  {
    id: '2026-10-01-sign-pdf',
    date: '2026-10-01',
    title: 'Sign-ups can collect a signed PDF',
    audience: 'staff' as const,
    expires: '2026-10-22',
    bullets: [
      'Sign-ups → Edit → “Attach the PDF to sign”. Families see the real form, type into its blanks, sign with a finger, date it, and send.',
      'Each response carries their filled-in PDF — Open signed form, or Download all signed forms as one file for the office. Only directors can open them.',
    ],
  },
  // Duplicate a seating chart (#seating-duplicate).
  {
    id: '2026-10-01-seating-duplicate',
    date: '2026-10-01',
    title: 'Duplicate a seating chart',
    audience: 'staff' as const,
    expires: '2026-10-15',
    bullets: [
      'Seating → the copy icon beside a chart starts a new chart with the same seats, sections and works. Adjust it and press Publish; the original stays as it was.',
      'Searching for a work under “For which works” now lets you type again.',
    ],
  },
  // Music copy requests (#copy-requests).
  {
    id: '2026-09-25-copy-requests',
    date: '2026-09-25',
    title: 'Ask for a copy of your music',
    audience: 'public' as const,
    expires: '2026-10-09',
    bullets: [
      'Need a practice copy, a fix for a bad page turn, or a bigger print? Resources → Request Music Copies.',
      'Pick the piece, type your exact part (like “Violin 2” or “Horn 3 in F”), and it goes straight to your director.',
    ],
  },
  {
    id: '2026-09-25-copy-requests-staff',
    date: '2026-09-25',
    title: 'Copy Requests',
    audience: 'staff' as const,
    expires: '2026-10-09',
    bullets: [
      'Students can now ask for a copy of a part from the public site. Their requests land on Library → Copy Requests, with a badge for the ones in your groups.',
      'Each request names the piece, the exact part, pages, and when they need it. Mark it copied once it’s in the folder.',
    ],
  },
  // Grade-level excusal from an audience requirement (#audience-excusal).
  {
    id: '2026-09-25-seniors-excused',
    date: '2026-09-25',
    title: 'Excuse the seniors from a required concert',
    audience: 'staff' as const,
    expires: '2026-10-25',
    bullets: [
      'On a concert with groups “required to attend”, tick “Seniors are excused” to take every 12th grader in those groups off the requirement.',
      'It comes off their schedules, their calendar feeds and the Gradebook’s required-concert count. A senior who performs, or one you add by name, is still expected.',
      'The concert page tells everyone seniors are excused.',
    ],
  },
  // Movement order on an event (#pieceMovements): stored list order is the
  // playing order.
  {
    id: '2026-09-24-movement-order-2',
    date: '2026-09-24',
    title: 'Play movements in any order',
    audience: 'staff' as const,
    expires: '2026-10-25',
    bullets: [
      'On a rehearsal or concert, open a piece’s movements and, under “Playing order”, drag ≡ or type over a movement’s number to put them in the order you’ll play or rehearse them — e.g. Carmen III, then I.',
      'Pieces on the program reorder the same way: drag ≡, or type the place you want.',
      'The program, the event page and students’ schedules list the movements in that order.',
    ],
  },
  // A student's repertoire is only what they play (#student-repertoire).
  {
    id: '2026-09-24-my-repertoire-only',
    date: '2026-09-24',
    title: 'Your practice list is only your music',
    audience: 'public' as const,
    expires: '2026-10-15',
    bullets: [
      'A concert you are only required to attend no longer adds its music to your practice list or “My parts”.',
      'On a concert shared by several ensembles, you see just the pieces your ensemble plays.',
    ],
  },
  // Arriving late heads-up (#arriving-late). Staff-only.
  {
    id: '2026-09-29-arriving-late',
    date: '2026-09-29',
    title: 'Tell roll a student is arriving late',
    audience: 'staff' as const,
    expires: '2026-10-29',
    bullets: [
      'Roll → Subs & Pull-outs → pick the student → “Arriving late”. Set the date, about when they will arrive, and why (SAT testing, an appointment).',
      'Take Roll shows an “Arriving late” note under their name. They stay on the roster and are never pre-marked absent.',
    ],
  },
  // Excused from a concert (#concert-excusals). Staff-only: the public site
  // only ever sees that a student isn't playing, never why.
  {
    id: '2026-09-24-concert-excusals',
    date: '2026-09-24',
    title: 'Excuse a student from a concert — with the paper trail',
    audience: 'staff' as const,
    expires: '2026-10-25',
    bullets: [
      'Roll → Subs & Pull-outs → pick the student → “Excused from a concert”. Tick the concerts, pick Religious, Medical, Family or Other, and paste the request word for word.',
      'They come off the roster, the printed program and its seating page for those concerts only. Their ensembles, their seating chart and every other date stay as they are.',
      'An excused required concert doesn’t count against them in the Gradebook.',
      'The reason and the record are visible to directors and applied teachers only, on the student’s page and the concert’s roster. Assistants and the public see just that they aren’t playing.',
    ],
  },
  // The Hub now says when an email did NOT arrive (#mail-status). Staff-only:
  // it corrects a claim only staff ever saw.
  {
    id: '2026-09-23-mail-failure-warning',
    date: '2026-09-23',
    title: 'The Hub now tells you when an email did not arrive',
    audience: 'staff' as const,
    expires: '2026-10-24',
    bullets: [
      'A lesson-log row used to say “Emailed” the moment you pressed send, whether or not the message ever left. It now waits for the mail server and says “⚠ Not delivered” with the reason if it failed.',
      'A failed send goes back to reading “Not emailed”, because that is the truth — so a row you still need to send looks like one.',
      'Same on a grade sheet: a grade the Hub could not send is counted as unsent, not as done.',
      'This was found the hard way — messages had been failing silently since early September. If you see the warning, the reason line says who needs to fix what.',
    ],
  },
  // The Hub can now send a grade itself (#grade-email). Staff-only: nothing a
  // student sees changed, and grades still have no public projection.
  {
    id: '2026-09-22-grade-mail-send',
    date: '2026-09-22',
    title: 'The Hub can send grades for you now',
    audience: 'staff' as const,
    expires: '2026-10-23',
    bullets: [
      '“Email grades” on a grade sheet has a Send button: the Hub emails every graded student itself, from the school’s address, instead of you stepping through one mail window at a time.',
      'It asks twice, and there is no undo. A student already sent is left out of the next run, and their row says so.',
      'Opening each one in your own mail app still works, and is still the way to edit a message before it goes.',
      'Same rules as before: your staff-only comment never travels, an adult student is written to directly rather than a guardian on their record, and a student with no email on file is named rather than skipped quietly.',
    ],
  },
  // One index per menu group, on both shells (#one-nav). 'both': the public
  // menu gains Classes and College pages, the director menu loses three
  // duplicate rows.
  {
    id: '2026-09-22-one-way-into-each-group',
    date: '2026-09-22',
    title: 'One way into every group, on both sides of the Hub',
    audience: 'both' as const,
    expires: '2026-10-23',
    bullets: [
      'Ensembles, Classes and College each have their own page now. “All ensembles” used to list every group in the school under headings, so a class or a college course had two different ways in that looked nothing alike.',
      'Staff: the Ensembles, Classes and College rows under People are gone. They went to exactly the same screens as “All Ensembles”, “All Classes” and “College Hub” in the lists below them — two differently named rows, inches apart, landing on one page.',
      'A class or ensemble with nobody enrolled still appears everywhere, and says its roster has not been built yet rather than looking broken.',
      'A class meeting now shows the unit or chapter written on it. That has been typed on the event form since classes existed and only ever appeared inside a calendar subscription, so a class schedule read as a list of bare dates.',
      'A college course shows the semester IT runs, set on the group. It used to show whichever semester the high school was currently in — the wrong calendar for a dual-enrollment course, whose term starts and ends on different days.',
    ],
  },
  // The class page finally shows the work set on it, and a grade can be
  // emailed from the row it was given on. 'both': students genuinely gain a
  // section on their own class page, and staff gain the email button.
  {
    // Bumped when the whole-sheet bullet was added: the card shipped hours
    // ago, and a director who dismissed it would never see the new line.
    id: '2026-09-22-class-page-work-and-grade-email-2',
    date: '2026-09-22',
    title: 'Your class page now shows its assignments — and grades can be emailed from the grade sheet',
    audience: 'both' as const,
    expires: '2026-10-23',
    bullets: [
      'A class or ensemble page now lists its own assignments and exams, with recent ones kept under “Past”. They were only ever on the Assignments page before, which is why an exam could look missing.',
      'Assignments no longer disappear the day after they are due — recently due work stays on the Assignments page for three weeks, folded up.',
      'Class pages carry the course number, the days they meet and the semester, beside the room and time.',
      'Staff: open a student on a grade sheet and “Email grade” hands your own mail app a clean summary — points on each section and the final score. Nothing is sent by the Hub, and your staff-only comment never travels with it.',
      'Staff: “Email grades” at the top of a sheet does the whole class, one message at a time, and tells you who has a grade but no email on file.',
    ],
  },
  // Grading an online test where you grade everything else (#online-test).
  // Staff-only: nothing about taking a test changed, and a grade has never
  // been visible to a student.
  {
    // Bumped when the chosen-answer bullets were added below: the card shipped
    // earlier today, so anyone who already dismissed it would never see them.
    id: '2026-09-22-test-answer-key-and-grading-2',
    date: '2026-09-22',
    title: 'Online tests: set the answers yourself, and grade the writing in the row',
    audience: 'staff' as const,
    expires: '2026-10-23',
    bullets: [
      'Answer key: on a test, tap “Answer key” to set what the correct answer actually was — which listening excerpt you played is decided in the room, not when the test file was written.',
      'Changing an answer re-scores every test already sent, including ones taken before you changed it. A submission stores the student’s answers and never a score.',
      'The grade sheet row is now the whole exam: open a student and their written answers are there, each with its own mark box, with the multiple-choice part already scored from the key.',
      'The two add up to one grade, the way a playing exam’s rubric does. A part the key can’t score yet is left blank rather than counted as zero.',
      'A missed multiple-choice question now names the right answer beside what the student put — “✗ Excerpt 2: Hildegard — correct: Léonin” — instead of leaving you to go and look it up.',
      'The results sheet says the same thing. Each column is headed with the question itself and the correct answer; it used to read “L1 answer”, which told you nothing without the test file open beside it, and the key was nowhere in the sheet at all. The sortable right/wrong column is still there for finding everyone who missed the same question.',
    ],
  },
  // The college classes that were missing, and cancelling the right day
  // (#college-hs-calendar-deps). Staff-only: the restored classes show up on
  // the public calendar on their own, and nothing about what a family sees
  // when a day is cancelled has changed.
  {
    id: '2026-09-19-college-calendar-restored',
    date: '2026-09-19',
    title: 'The missing college classes are back, and cancelling a day asks which school',
    audience: 'staff' as const,
    expires: '2026-10-20',
    bullets: [
      'Miami Dade College runs its own calendar and it does not line up with MDCPS: Monday Sep 21 is a teacher planning day at the high school and an ordinary Monday at MDC. Fifty-one college class sessions across seven of those dates had never been put on the calendar at all. They are on it now — Sep 21, Nov 3, Nov 23, Nov 24, Nov 25, Jan 15 and Mar 10.',
      'On a day with both, Change a Day now offers “Cancel the high school day” and “Cancel the college day” separately, and says at the top which one is actually closed. “Cancel everything” is still there for the days that close both, and putting a day back is split the same way.',
      'College Chamber Orchestra is a college ensemble, so it follows MDC now — it used to be generated on the high school calendar, which put rehearsals inside MDC’s winter break. A master class is a high school class and follows MDCPS. The two programs do not cross over.',
      'Cancelling a day now cancels that day’s private lessons too. They were being left behind — a rehearsal-free Monday with one violin lesson still on it — and the weekly time could not clean that up afterwards, because a week that holds a lesson counts as covered. A lesson you already graded is left alone and named, and Back to normal only restores the lessons the day cancel took, never one a teacher cancelled themselves.',
    ],
  },
  {
    id: '2026-09-17-group-picker-everywhere',
    date: '2026-09-17',
    title: 'Picking ensembles is a list everywhere now, not a wall of buttons',
    audience: 'staff' as const,
    expires: '2026-10-15',
    bullets: [
      'Events, students, repertoire, documents, personnel and staff assignments all use the same dropdown the assignment editor got: sections for Ensembles, Master classes, Classes, College and the other divisions, with a search box once there are more than eight.',
      'Tick as many as you need — nothing clears your other picks. The closed row tells you what is chosen without opening it.',
      'On the Directors screen, the ensembles someone conducts and the classes they teach are still two separate lists, and saving one no longer has any way to disturb the other.',
    ],
  },
  // Online tests (#online-test). Staff-only: students only meet one when a
  // director opens it in class, and the page explains itself then.
  {
    id: '2026-09-17-online-tests',
    date: '2026-09-17',
    title: 'Written tests can be taken online',
    audience: 'staff' as const,
    expires: '2026-10-01',
    bullets: [
      'Open a Written Test and use “Load test file”. Students take it on the assignment page with their name, on any phone.',
      'Press “Open test” when class starts and “Close test” when time is up. Closed means closed: no late submissions get in.',
      'Choice questions grade themselves. “Results sheet” downloads everything for Excel, with written answers and an empty column for your score.',
    ],
  },
  {
    id: '2026-09-17-assignment-page',
    date: '2026-09-17',
    title: 'Writing an assignment no longer loses what you typed',
    audience: 'staff' as const,
    expires: '2026-10-15',
    bullets: [
      'New and Edit Assignment open as a full page instead of a side panel, so the Hub stays open beside you while you write — and there is no longer an edge to click past by accident.',
      'Everything you type is kept on your device as you go. Leave the page, close the tab, or lose the browser, and it is still there when you come back.',
      'Ensembles are a dropdown list now, grouped into Ensembles, Master classes, Classes, College ensembles and College classes, with checkboxes for as many as you need.',
      'Everywhere else in the Hub: selecting text inside a panel and releasing outside it no longer closes the panel.',
    ],
  },
  {
    id: '2026-09-17-menu-same-everywhere',
    date: '2026-09-17',
    title: 'The menu now says the same thing on a phone and a computer',
    audience: 'both' as const,
    expires: '2026-10-08',
    bullets: [
      'Ensembles, Classes, College, Resources and Help are the same five headings at any screen size, in the same order.',
      'Directors: Install app, App version and the Start guide are in the left sidebar now. They used to be in the phone menu only — and the phone menu is hidden on a laptop, so on a computer there was no way to reach them.',
      'Directors: “Email / text” on a group page now arrives at the roster with that group already ticked, the way it was meant to. It had been landing there with nothing selected.',
    ],
  },
  {
    id: '2026-09-17-phone-menu-college',
    date: '2026-09-17',
    title: 'Classes and College are their own menu items on a phone',
    audience: 'public' as const,
    expires: '2026-10-08',
    bullets: [
      'Tap the menu (☰) and you now see Ensembles, Classes, and College as separate headings — the same four the computer version has. Tap one to open it.',
      'Classes and College used to be buried inside Ensembles, below every orchestra, so on a phone you had to scroll a long way to find them.',
    ],
  },
  // "Our slot" — a new field on a concert, so staff-facing, but it prints on
  // the public Concert Season sheet the moment one is set, hence 'both'.
  {
    id: '2026-09-16-concert-slot',
    date: '2026-09-16',
    title: 'Concerts can say what part of the night is ours',
    audience: 'both' as const,
    expires: '2026-09-30',
    bullets: [
      'Some dates belong to someone else and we are one part of them. A concert now has an “Our slot” line — “Opens the show · 20 minutes” — set it on the event and leave it blank for our own concerts.',
      'It prints on the Concert Season sheet, the event page, and anyone’s subscribed calendar, so nobody reads a two-hour block and assumes we play all of it.',
    ],
  },
  // Shared piece rosters (#piece-rosters). Staff-only: nothing a family sees
  // changes unless a director seats a work, and then it is a program page.
  {
    id: '2026-09-15-shared-piece-rosters',
    date: '2026-09-15',
    title: 'One roster for the whole concert — or a different one per work',
    audience: 'staff' as const,
    expires: '2026-09-29',
    bullets: [
      'A concert now leads with “Roster for this concert”: pick one chart and every work on the program prints under it. Pick nothing and it still uses each ensemble’s most recent chart, as always.',
      'A seating chart can be several works’ personnel now — the reduced orchestra that plays a whole half is one chart, ticked on each of those works, instead of one chart per piece.',
      'A chart another work already uses is no longer hidden from you. Ticking it adds your piece; it does not take the chart away from theirs.',
      'Playing a work again in a later season? Make that season’s chart, attach it to that concert, and each program prints its own personnel.',
    ],
  },
  // Per-piece rosters (#piece-rosters) — staff-only: a family sees no change
  // unless a director seats a work, and then it is just another program page.
  {
    id: '2026-09-15-piece-rosters',
    date: '2026-09-15',
    title: 'A single work can have its own roster page',
    audience: 'staff' as const,
    expires: '2026-09-29',
    bullets: [
      'The winds-only Mozart, the chamber players out of the full orchestra: seat just those players in a chart, then open the piece in Repertoire and tick it under “Roster for this piece”.',
      'The program prints that chart as its own page, headed by the work, beside the ensemble’s full roster page.',
      'Tick nothing and nothing changes — the program lists the whole ensemble, the way it always has.',
    ],
  },
  // Roster pages on a concert (#concert-rosters) — staff-only: the printed
  // program looks the same to families unless a director attaches a chart.
  {
    id: '2026-09-15-concert-rosters',
    date: '2026-09-15',
    title: 'Pick which roster prints in a concert program',
    audience: 'staff' as const,
    expires: '2026-09-29',
    bullets: [
      'Open a concert and scroll to “Roster for this concert”, right under the pieces. Tick a seating chart to print that one as the roster page.',
      'Attach one per ensemble if you like. If two charts for the SAME ensemble are attached, a “Print this one” choice appears so you say which.',
      'Attach nothing and nothing changes — the program still prints each ensemble’s most recent chart, as it always has.',
    ],
  },
  // Concerts tab (#concerts) — staff-only: the public season page already
  // existed and is unchanged, so there is nothing here for families.
  {
    id: '2026-09-15-director-concerts',
    date: '2026-09-15',
    title: 'Concerts now has its own entry in the Library menu',
    audience: 'staff' as const,
    expires: '2026-09-29',
    bullets: [
      'Library → Concerts lists what’s coming up, soonest first, with everything earlier in the season under “Earlier”. No hunting for the date on the calendar first.',
      'Tap one to open the same concert form as always — date, time, place, who is playing, and the program with its pieces in order.',
      'The filter chips are still live, so you can widen it back out to rehearsals or a single ensemble without leaving the screen.',
    ],
  },
  // A CONCERT, not a Hub change — `.cursor/rules/whats-new.mdc` normally
  // excludes content a director posts. Here by the director's explicit ask
  // (2026-09-15): faculty are playing four days out and he wanted it on this
  // surface too. Expires the day of, so the banner cleans itself up.
  {
    id: '2026-09-15-between-the-lines',
    date: '2026-09-15',
    title: 'Mr. Fleischman performs — and reads his own writing — Saturday',
    audience: 'both' as const,
    expires: '2026-09-19',
    bullets: [
      'Richard Fleischman, who teaches viola here, is playing viola AND reading from his own writing in “Between the Lines” — a concert built around the musician as storyteller.',
      'Saturday, September 19: reception at 4:00 PM, concert 4:30–6:00 PM, at The Gallery at The Betsy Hotel in Miami Beach.',
      'He plays Schubert, Schumann and Brahms with Marina Radiushina (piano), Nathan Meltzer (violin) and Vicky Wang (cello).',
      'Tickets and the flyer are on the announcement — open Announcements to find them.',
    ],
  },
  // Rehearsal absence report (#absence-report): a native form replacing what
  // was scoped as an external Google Form, built on the existing
  // plannedAbsences collection and PlannedAbsenceButton pattern.
  {
    id: '2026-09-15-absence-report',
    date: '2026-09-15',
    title: 'Report a rehearsal absence from your phone — no schedule page needed first',
    audience: 'both' as const,
    expires: '2026-09-29',
    bullets: [
      'There’s a new "Report an Absence" page in the menu. Pick your name, the ensembles or classes it affects, and what’s going on — leaving early with a photo of your office note, out for the whole day, or a parent signing you out. Each asks for exactly what your director needs, nothing more.',
      'Put your email on it and you get a confirmation back — proof you sent it, in writing.',
      'Directors: Take Roll’s "Reported ahead" chip now shows the category and a photo link when there is one, and a report naming specific ensembles only shows on those rolls. Older reports (and ones from the absence-email pipeline) keep showing on every roll for that day, exactly as before.',
    ],
  },
  // Contacting a roster (#roster-contact). Reported from a college class:
  // "select everyone and it says there are no addresses", while every student
  // plainly had one — the bar opens on Parents / guardians and college
  // students have none.
  {
    id: '2026-09-15-roster-contact',
    date: '2026-09-15',
    title: 'Email or text a whole class, and college students are their own contact',
    audience: 'staff' as const,
    expires: '2026-10-06',
    bullets: [
      'A college class that said "nobody has an address on file" now reaches everyone. Every student had an email; the bar was asking for their parents, and college students do not have any. An adult student is now their own contact everywhere — their email and their phone, no guardian, and a guardian left on the record by an old import is never written to.',
      'Adult is ticked for you for anyone in a college group, and there is a checkbox on the student to decide it yourself either way — for a dual-enrollment student who is only in shared high-school groups, or a senior who handles their own paperwork.',
      'Students have their own phone number box at last. Until now the only place to type a phone was inside a "Parent / Guardian" block, which filed every college student’s own cell under a parent who does not exist.',
      'Every ensemble and class page has an Email / text button that opens the roster with that whole group already ticked. From there: one blind-copied email, one group text, Share… for WhatsApp or anything else your phone offers, or copy the addresses or numbers. Nothing is sent by the Hub — your own mail and messaging apps open with the message ready.',
      'Names read surname-first in every list — roster cards, Take Roll, Who’s Out, class rosters — however each one happens to be stored.',
      'Importing a sign-up into the roster now puts everything where it belongs: what they go by and their section fill those boxes instead of sitting as loose text, the phone they typed is theirs, and a college intake collects no guardian at all, because the signature on it is the student’s own.',
    ],
  },
  // Roster names and archiving (#gradebook, #roster). The name parser assumed
  // "First Last" and the live roster stores most students "Last, First", which
  // put the middle initial in the district's Last Name column.
  {
    id: '2026-09-14-roster-names-archive',
    date: '2026-09-14',
    title: 'Grade tables read your roster\u2019s names correctly, and archiving says why',
    audience: 'staff' as const,
    expires: '2026-10-05',
    bullets: [
      'The grade report was reading names wrongly. Most of your roster is stored "Beyra, Benjamin A." and the report assumed "Benjamin A. Beyra", so the Last Name column printed the middle initial and the tables sorted by it. Both storage styles now read correctly: Full Name prints as first-then-last, Last Name is the surname, and one alphabetical list covers the whole roster however each name happens to be typed.',
      'Archiving a student now asks why. Set someone to Inactive or Graduated and a "Why they left" box appears \u2014 "Withdrew September 2026" \u2014 saved with the date, so a year from now the archive can tell a withdrawal from a transfer. Putting them back to Active clears both.',
      'Until now only the bulk "graduate the seniors" button recorded a date. A student archived one at a time got no date and no reason at all.',
    ],
  },
  // Gradebook follow-ups the same evening (#gradebook): fill at full marks,
  // the standing request on screen, the whole studio on the applied table, and
  // the faculty recital credited on arrival.
  {
    id: '2026-09-14-gradebook-fill',
    date: '2026-09-14',
    title: 'Gradebook: start at full marks and adjust down',
    audience: 'staff' as const,
    expires: '2026-10-05',
    bullets: [
      'Every column now has a Fill button. Attendance, Preparation, Performance and Professionalism fill at 100 so you can adjust down from there, the same way you take roll by marking the exceptions. Playing Exams and Required Performance Attendance still fill with their computed number.',
      'One press at the bottom fills every empty box on the table. Nothing you have already typed is ever overwritten, so filling twice is safe and filling after you adjust somebody does not undo it.',
      'Worth knowing: once a column is filled, a student you never looked at reads the same as one you considered and left at 100. Blank used to be the signal that a row still needed you.',
      'The standing request sits at the top of the screen now: alphabetical, 0 to 100 with no letters, effort 1 to 3, conduct A to F, and a comment for anyone at 79 or lower, effort 3, or conduct C or lower. All 25 district comment codes are listed there too.',
      'The Applied tab lists every violin student assigned to you, whether or not a lesson has been logged this quarter. One with no graded lessons yet says so and leaves the box blank rather than dropping off the report.',
      'The NWSA Music Faculty Recital on Aug 31 now counts on the arrival scan alone, because the check-out station failed that night. It is the only required concert so far this quarter, so that was 15% of the grade reading as zero for anyone who did not check out.',
    ],
  },
  // Lesson scheduling (#applied): a real Cancel for one date, a
  // schedule-only save for a future ungraded lesson, cancelled lessons
  // dropping out of both calendar feeds instead of just being labeled, the
  // Lessons/My Lessons nav split getting its own icon, and repertoire entry
  // redone as paired rows with an explicit "same as last lesson" suggestion.
  {
    id: '2026-09-14-lesson-scheduling',
    date: '2026-09-14',
    title: 'Lesson scheduling: cancel one date, reschedule without grading it, and a clearer calendar',
    audience: 'staff' as const,
    expires: '2026-10-05',
    bullets: [
      'Each lesson row has a Cancel button beside Edit and Delete now. Cancel skips just that one date — your weekly time and every other row are untouched — and a cancelled lesson drops off "My calendar" and the student’s own calendar completely instead of only showing [CANCELLED]. Delete still exists, but means what it always did: gone completely, including from the weekly time’s memory of that week, so it can schedule right back over an empty one.',
      'A future lesson that has not been graded yet can be rescheduled with a "Save schedule only" button — no need to invent a grade or hand the student the device just to fix a date or time.',
      '"Lessons" in the menu is now "All Lessons" with its own icon, so it reads at a glance as the Dean’s overview of every teacher’s log, not a second copy of "My Lessons".',
      'Composer and title are one paired row per piece now, with a "Same as last lesson" button for repertoire and for technique/comments — instead of two separate boxes you had to keep lined up yourself by counting lines.',
    ],
  },
  // Quarter grades and the district report (#gradebook). Staff-only: grades
  // are staff-only data, `gradeMarks` has no public projection, and nothing
  // on the student site changed.
  {
    id: '2026-09-14-gradebook',
    date: '2026-09-14',
    title: 'Grade a quarter, and build the report in one press',
    audience: 'staff' as const,
    expires: '2026-10-05',
    bullets: [
      'New Gradebook tab. Pick the quarter and whether it is the interim or the end of it, and every student on that section comes up with what the Hub already knows on the same line: unexcused absences, excused absences, lateness, how many rehearsals actually took roll, every playing exam score, and required concerts credited. The district publishes quarter boundaries and no interim dates, so an interim opens on today and the cutoff is yours to set to whatever you were asked for.',
      'You type the category scores. The Hub does not grade attendance for you — an excused absence costs nothing and is a record, and how much an unexcused one weighs on Preparation is your call, made with the count in front of you.',
      'Playing Exams and Required Performance Attendance arrive with a suggested number in grey, worked out from the exams you have already graded and the concerts that were held. Take it, type over it, or use Fill to drop it into every empty box in the column at once.',
      'A category you have not scored leaves the average entirely, so an interim in week three is not dragged down by an exam that has not happened. Until half the plan is scored there is no number at all, because a 94 built from one category is not a grade.',
      'Effort, conduct and the district comment codes are on the same row, and the row tells you when a comment is required: 79 or lower, an effort of 3, or a conduct of C or lower. The footer counts what is still missing before you send anything.',
      'Build the email and all three tables come out in the layouts the district expects, alphabetical by surname, with Camerata saying Behavior and Orchestra saying Conduct. One button copies them with their borders and header colours, so they paste straight into Outlook. A student you have not graded arrives as a blank cell, never a zero.',
      'Concerts: a concert can now be set to count on the arrival scan alone, on the Event form, for the night the check-out did not work. It is per concert on purpose — everywhere else both scans still matter.',
    ],
  },
  // Chunked resumable upload (#video-upload-reliability Phase 2): a video
  // submission now survives a closed tab or a killed app mid-upload instead
  // of having to start over from byte zero.
  {
    id: '2026-09-12-resumable-upload',
    date: '2026-09-12',
    title: 'Submitting a video is sturdier now',
    audience: 'public' as const,
    expires: '2026-09-26',
    bullets: [
      'A video now uploads in pieces, so a dropped connection only has to retry the piece that failed — not the whole video.',
      'If a tab closes or an app gets killed right after you finish recording, the Hub can pick the recording back up next time you open the assignment, instead of losing it.',
    ],
  },
  // Submission receipts (#video-upload-reliability Phase 1): a student who
  // closes the tab mid-upload had no way to tell whether their video landed.
  // A tiny world-readable receipt, written only by the Cloud Function that
  // sees the real submission arrive, now answers that on return visits.
  {
    id: '2026-09-12-submission-receipt',
    date: '2026-09-12',
    title: 'The Hub remembers what you submitted',
    audience: 'public' as const,
    expires: '2026-09-26',
    bullets: [
      'Submit a video for a Playing Exam, and the next time you open that assignment it says "Submitted" instead of showing a blank upload box again.',
      'The Hub also remembers your name on this device, so you don’t have to pick it from the list every visit.',
      'Want to send a better take? "Upload another version?" is right there — whatever you send most recently is what your director sees.',
    ],
  },
  // Roster email (#roster-email): tick students or whole ensembles and hand
  // the director's own mail app a prefilled BCC message. Staff-only — it is a
  // change to what the roster screen does, and the public site has no roster.
  {
    id: '2026-09-11-roster-email',
    date: '2026-09-11',
    title: 'Email people straight from the roster',
    audience: 'staff' as const,
    expires: '2026-10-02',
    bullets: [
      'Tick students on the Roster — search for them, or tick an ensemble’s header to take the whole group — and an Email bar appears at the bottom. Press Email and your own mail app opens with everyone already in the blind copy line. The Hub does not send anything; you write and send it yourself, from your own address.',
      'Choose parents/guardians, students, or both. A parent with three children in the program is listed once, not three times.',
      'If a very long list will not fit in one mail window, you get “Open 1 of 3” and so on — phones and school laptops quietly cut a long address list off partway, so it is split instead. There is also Copy addresses for a device whose mail is a browser tab.',
      'Anyone selected with no email on file is named on the bar rather than quietly skipped, so you always know who did not get it.',
    ],
  },
  // Student Assistant approvals (#approvals): the four optional capabilities
  // now submit for a director's sign-off instead of publishing. Roll is
  // unchanged and still lands immediately.
  {
    id: '2026-09-09-assistant-approvals',
    date: '2026-09-09',
    title: 'Student assistants can now submit work for your approval',
    audience: 'staff' as const,
    expires: '2026-09-30',
    bullets: [
      'Give a student assistant any of the four extras — rehearsals and concerts, repertoire, sign-ups, announcements — and what they do there comes to you first. Nothing they write reaches families until you say yes.',
      'A new Approvals screen in the menu carries a count of what is waiting. Open a request to see exactly what it changes, then approve it or decline it with a note back to them.',
      'Taking roll is not on this list. Attendance still saves the moment they mark it, the way it always has.',
      'Assistants see their own requests on their screen — waiting, approved, or declined with your note — and can take one back before you get to it.',
    ],
  },
  // Master class sign-ups reach the class itself (#masterclass-performers):
  // the booked students are listed on the meeting, ride into their own
  // personal calendar, and the four string sections stop wearing the 📚 icon.
  {
    id: '2026-09-09-masterclass-playing-today',
    date: '2026-09-09',
    title: 'Master classes now say who is playing',
    audience: 'both' as const,
    expires: '2026-09-30',
    bullets: [
      'Open a master class on the calendar and it lists everyone playing, under “Playing today”, in the order the times were booked. The list is built from the sign-up itself — book a slot and your name appears, free the slot and it goes away. Nothing to type in twice.',
      'Students who signed up to play get the class on their own schedule and in their subscribed calendar, even if they are not on the master class roster. The calendar entry carries the same list in its notes, so it is there on a phone without opening the Hub.',
      'Guest performers the director added — visiting players who are on no roster — are listed too, marked as guests.',
      'The four string master classes wear their instrument on the schedule instead of the class book: 🎻 for Violin and Viola, 🎸 for Cello and Bass. Four Tuesday afternoon rows you can finally tell apart at a glance.',
    ],
  },
  // Seating editor (#seating-sections): sections can be reordered, chair
  // numbers are typeable, the piece picker reaches the whole library, and a
  // chart can announce itself to its group.
  {
    id: '2026-09-08-seating-sections',
    date: '2026-09-08',
    title: 'Seating charts: put the sections in the right order, and type chair numbers straight in',
    audience: 'staff' as const,
    expires: '2026-09-29',
    bullets: [
      'Sections can be moved now. Use the up and down arrows beside a section name, or press \u201cScore order\u201d to drop all of them into full-score order at once \u2014 so a Violin 2 you added later sits right after Violin 1 instead of under the basses.',
      'The chair number beside a name is a box you can type in. Put 5 next to a player and they move to chair 5; everyone else shuffles around them. Dragging the \u2261 grip still works.',
      'The \u201cFor piece\u201d picker starts with the ensemble\u2019s own repertoire, but typing now searches every piece in the library \u2014 useful for a combined concert or a piece not filed under this group yet.',
      'There is an \u201cAnnounce this to \u2026\u201d button in the chart editor. It posts straight to that ensemble\u2019s page without a trip to Announcements.',
      'Every seating chart now has its own link. Copy it from the chart editor, or from the link button beside a chart in the list, and paste it into a text, an email, or an announcement. The \u201cAnnounce this to \u2026\u201d button attaches it for you.',
      'Seating opens full screen now instead of in a narrow panel down the side.',
      'Charts you already published have had their sections put into score order for you. Chair order inside each section was left exactly as you set it.',
    ],
  },
  // Students get an address for seating too (#seating-link) — /seating/<id>.
  {
    id: '2026-09-08-seating-link-public',
    date: '2026-09-08',
    title: 'Seating charts have their own page',
    audience: 'public' as const,
    expires: '2026-09-29',
    bullets: [
      'A seating chart is now a page you can bookmark or be sent a link to, instead of something you have to find part-way down your ensemble page. Your own name is still highlighted on it.',
      'Nothing new is being shown. It is the same chart, at an address that can be shared.',
    ],
  },
  // A time change is not always "from now on" — a studio moves a student after
  // winter break, or fixes a time that was entered wrong three weeks ago. Both
  // were the same button, and it always meant today.
  {
    id: '2026-09-08-weekly-time-start-date',
    date: '2026-09-08',
    title: 'Change a weekly lesson time from a date you pick',
    audience: 'staff' as const,
    expires: '2026-09-29',
    bullets: [
      'Applied teachers: changing a student’s weekly time now has a “New time starts” date on it. Leave it on today and it behaves exactly as before. Put it after winter break and the lessons between now and then keep the old time — only the ones from that date on are offered for the move. Put it back a few weeks and the rows already on the sheet are offered too, which is how a time entered wrong gets corrected without editing each row by hand.',
      'The offer that follows says which window it covers, so a change dated forward does not read as one that missed half the year.',
      'A week that already has a lesson is no longer offered a second one. “Add the remaining …” used to count days rather than weeks, so a student kept on Mondays for the fall and moved to Thursdays in January would have been offered a Thursday on top of every one of those Mondays.',
    ],
  },
  // The exam video never played in the row: the page's security policy had no
  // rule for media, so the browser refused the file without saying so. Same
  // omission hid announcement pictures and every upload preview.
  {
    id: '2026-09-08-video-and-pictures-load',
    date: '2026-09-08',
    title: 'Exam videos play, and pictures show up again',
    audience: 'both' as const,
    expires: '2026-09-29',
    bullets: [
      'Playing-exam videos now actually play inside the grade sheet instead of sitting on a black frame. The page had a security rule that quietly refused to load video from our own storage, so the player appeared but never got the file, and there was no error to tell you why.',
      'The same rule was hiding pictures attached to announcements and sign-ups, and the preview of a video or photo you just picked before you send it. Those all show again.',
      'Nothing changed about who can see what. The fix names our own storage as an allowed source for pictures and video; every other protection on the page is unchanged.',
    ],
  },
  // Everything term-shaped now opens on the term we are in. The lesson log was
  // landing on SPRING in September, because generating a standing weekly time
  // in August writes lessons through May and the sheet followed the newest one.
  {
    id: '2026-09-08-default-to-this-semester',
    date: '2026-09-08',
    title: 'Lessons and assignments open on this semester',
    audience: 'staff' as const,
    expires: '2026-09-29',
    bullets: [
      'Assignments now open filtered to the semester you are in, with a Semester picker above the list if you need last term or “All semesters”. It uses the school’s real dates, so Fall starts on the day Fall actually starts, not the first of August.',
      'The lesson log opens a student on this term’s sheet. If you set up a student’s weekly time back in August, their lessons run through May, and the log was landing you on the spring sheet — blank jury list, blank signatures, none of this term’s lessons in sight. A student with nothing yet this term still opens where their lessons are.',
      'A new jury starts with the current semester filled in.',
    ],
  },
  // The last mile of the rubric ship: the breakdown existed on screen and
  // nowhere else, so getting grades into the district gradebook meant reading
  // numbers off a monitor.
  {
    id: '2026-09-08-assignment-grades-csv',
    date: '2026-09-08',
    title: 'Download an assignment’s grades as a spreadsheet',
    audience: 'staff' as const,
    expires: '2026-09-29',
    bullets: [
      'Any assignment’s grade sheet now has a CSV button next to Edit. It downloads one row per student — name, instrument, status, score, the date you graded, and your notes — ready to open in Excel or Sheets and paste into the district gradebook.',
      'On an exam graded with a rubric you also get a column per line, headed with what the line is worth, plus the raw total. Students you have not graded yet come down as blank cells rather than zeros, so importing the file never files a grade nobody gave.',
      'A grade you filed before re-weighting the exam still shows its own numbers and is marked “Scored on an earlier rubric”, and any line that no longer matches is left blank instead of being dropped into the wrong column. Videos from students no longer on the list come along too, marked as such.',
    ],
  },
  // Playing exams grade in one place now (#exam-rubric). The ask: the roster
  // row and the video row were two lists of the same people, and grading meant
  // opening the video in another tab and coming back to type a number.
  {
    id: '2026-09-08-playing-exam-rubric',
    date: '2026-09-08',
    title: 'Grade a playing exam while you watch it',
    audience: 'staff' as const,
    expires: '2026-09-29',
    bullets: [
      'A playing exam’s grade sheet is one line per student now. The line says whether they sent a video and when, and opening it plays the video right there. The separate “Video submissions” list underneath is gone, along with reading every name twice.',
      'Under the video is your rubric: pick a number for each line and the Hub adds them up. Nothing saves until you press Confirm, and Confirm also marks the video watched and drops you on the next student still owed a grade. “Full marks” fills every line so a strong player takes two presses.',
      'The rubric belongs to the exam, not to the Hub. Edit it on the assignment, press “Save as my default” to start every future exam from it, and it stays yours — another director’s exams keep their own. A grade also remembers the lines it was given, so re-weighting an exam later never quietly changes a grade you already filed.',
    ],
  },
  // Announcements can carry pictures and files (#announce-attachments). The
  // ask: a full-size screenshot of the all-state audition times, readable on a
  // phone, instead of a link out to a site families have to pinch and zoom.
  {
    id: '2026-09-07-announcement-pictures',
    date: '2026-09-07',
    title: 'Announcements can carry pictures and files',
    audience: 'both' as const,
    expires: '2026-09-28',
    bullets: [
      'Posting an announcement now takes up to four pictures and four files. A picture shows full width inside the post, so a flyer or a screenshot of an audition-times list is readable on a phone without downloading anything, and tapping it opens the original.',
      'Files show as a download row under the message with the file size, for the PDF or form you want families to actually have. Use the existing “Related links” row when the thing already lives somewhere else.',
      'Anything you attach is public, exactly like the post it is on. The Hub deletes a picture or file for real when you remove it from the post or delete the post.',
    ],
  },
  // Reported: a student left with a full Monday series AND a full Tuesday
  // series after a time change. Every move was refused as a collision and
  // filed as "set by hand", so the screen offered no way out of a mess it had
  // helped make.
  {
    id: '2026-09-07-doubled-up-lessons',
    date: '2026-09-07',
    title: 'Two lessons in the same week? The Hub now says so, and clears it in one press',
    audience: 'staff' as const,
    expires: '2026-09-28',
    bullets: [
      'Applied teachers: if a student ends up with two lessons in the same week — one at their weekly time and one that is not — their sheet now says so at the top and offers to remove the extra ones, keeping the weekly time. It shows the count and the next date before you press, and it never touches a lesson that is graded or cancelled.',
      'This is what a time change looks like when the new weeks got added before the old ones were moved. Previously those leftovers were labelled “set by hand” and left alone, which meant a full old series could sit alongside a full new one with nothing on screen offering to fix it.',
      'The warning is standing, not just a message after an edit. Open any student and if the weeks are doubled up, it is there.',
      'Moving a weekly time is also safer now: what actually gets written is worked out at the moment you press, not when the offer first appeared. Pressing “Add the remaining …” first can no longer leave the move stale and put two lessons on one day.',
    ],
  },
  // Sign-up responses go straight into the roster (#signups). An open sign-up
  // is the intake for people who have no student record yet, and the second
  // half of that job was a human retyping every name on the Roster screen.
  {
    id: '2026-09-07-signup-roster-intake',
    date: '2026-09-07',
    title: 'Sign-up responses can go straight into the roster',
    audience: 'staff' as const,
    expires: '2026-09-28',
    bullets: [
      'Open a sign-up and look under the responses: “Add to the roster” turns everyone who answered into student records, in one press. Tick the groups they all join — Symphony and College Chamber for the college cohort, a theory section next term — and they join those and keep every group they are already in.',
      'Everything they filled in comes across, not just the name: instrument and grade onto the student, and email, phone, the parents/guardians and the answers to your questions onto their contact record, which stays staff-only.',
      'College students get their own year, not a flat “College”. Point the import at the question that asks what year they are in and each one lands as College Freshman, Sophomore, Junior or Senior — “1st year”, “Soph”, “JR”, “Year 4” all read correctly. Anything it can’t read keeps the plain grade rather than guessing, and what they typed stays on their record. Searching the roster for “College” still returns everybody.',
      'A family can have more than one parent on file. The Hub reads your own questions — “Mother’s email”, “Father cell phone”, “Parent 2 name” — and makes each person their own entry, added beside anyone already recorded rather than replacing them. Ask for a third and you get a third. Signature and consent lines are left alone.',
      'You see the whole plan before anything is written: who is new, who is already on the roster and what changes on their record, and who already has all of it. Running it twice adds nobody twice.',
      'People who already exist are matched by the name they typed, so that row says so. Where the roster and the form disagree about a field, you pick which one is right — the fuller answer is chosen for you, so you are only flipping the exceptions. If two students on the roster have the same name the Hub refuses to guess and offers a new record instead.',
      'Everyone imported gets marked “In the system”, so the tick you used to set by hand after typing a name is already done. Nothing gets blanked: an existing guardian is kept and the signed-up one added beside them, and no status or school ID is ever written from a form.',
    ],
  },
  // The no-school skip already shipped; this is the other half of it. Dropping
  // weeks without saying so reads as a broken generator, not a holiday.
  {
    id: '2026-09-07-no-school-skips-counted',
    date: '2026-09-07',
    title: 'Lesson generation says how many weeks it skipped for holidays',
    audience: 'staff' as const,
    expires: '2026-09-28',
    bullets: [
      'Applied teachers: weekly lesson generation already skips MDCPS closures, so no lesson lands on Labor Day, Thanksgiving, winter or spring break, or a teacher planning day. It now tells you how many weeks it skipped, both on the button before you press it and in the confirmation after.',
      'That number is why “add the remaining 31” can be fewer than the Fridays you counted on a wall calendar. Fewer lessons than weeks is the school year, not a bug.',
      'If you do teach through a day off, add that lesson by hand from “Add lesson” — and a lesson you already put on a closure day is left alone, never counted as skipped.',
      'The same count appears when you turn booked sign-up times into weekly lessons.',
      'Sign-ups: the time-slot builder now marks MDCPS no-school days in its calendar and warns you if the days you picked include one. It also tells you when a form is ALREADY offering times on a day off, which is how a booked audition ends up on a calendar for a day nobody is at school. It warns rather than blocks — you may well mean to meet on a teacher planning day.',
    ],
  },
  // Lesson times reach the people they are about (#applied). Two separate
  // holes, reported together: changing a standing weekly time never moved the
  // lessons it had already created, and `lessonsPublic` had no reader on the
  // public site at all — so a student's own schedule page showed nothing.
  {
    id: '2026-09-04-lesson-times-visible',
    date: '2026-09-04',
    title: 'Your lesson time now shows on your schedule — and changing one actually moves the lessons',
    audience: 'both' as const,
    expires: '2026-09-25',
    bullets: [
      'Students: your private lesson times are on your own schedule page now — today’s beside your rehearsals, and the rest under “Your lessons”, with the room and who you have it with. Each one has an Add to calendar button. Before this they only reached you if you had subscribed to your personal calendar feed, so most people never saw them at all.',
      'Applied teachers: changing a weekly lesson time used to save the new time and leave every lesson already on the calendar sitting at the old one — and the screen then told you the whole year was already scheduled. Now the Hub counts what is affected and offers to move it, in one press. It never touches a lesson you already graded, one you cancelled, or one you set by hand.',
      'If moving a lesson withdraws a pull-out you had confirmed for a rehearsal, the Hub says so — re-open that row and confirm the new time, because that confirmation is what tells the ensemble director.',
      'Applied teachers: a weekly time on its own has never put lessons on anyone’s calendar — the “Add the remaining …” button is what does that. The screen now says which of the two situations you are in instead of leaving both looking the same.',
    ],
  },
  // Sign-ups: the honeypot decoy on an 'open' form was being filled by
  // browser autofill, which made the payload carry `website` and the rules
  // reject the create — so the form went through on iOS Safari and nowhere
  // else. Fixed in components/Honeypot.tsx; the /signups index also stopped
  // reusing the alert-strip predicate and hiding open sign-ups outright.
  {
    id: '2026-09-03-open-signup-fixes',
    date: '2026-09-03',
    title: 'Sign-ups: “anyone with the link” forms now send from any browser, and they list on the Sign-ups page',
    audience: 'both' as const,
    expires: '2026-09-24',
    bullets: [
      'If a sign-up said “Could not send right now — check your connection” no matter how many times you pressed Send, that is fixed. It was not your connection: a hidden anti-spam field on the form was being filled in by your browser’s autofill, and the form turned itself down. iPhones did not autofill it, which is why the same form worked there and nowhere else. Please send it again.',
      'A sign-up set to “Anyone with the link” now appears on the Sign-ups page like every other one. Before, it lived only at its own address, so anyone who lost the link had no way back to it.',
      'Directors: nothing to redo. Your existing open sign-ups list themselves — and any response that failed with that message never arrived, so it is worth telling those students to try once more.',
    ],
  },
  // Sign-ups opened to the Applied Teacher role (#signups, #roles). Staff-only
  // by definition — it is a change to what a staff shell contains.
  {
    id: '2026-09-03-teacher-signups',
    date: '2026-09-03',
    title: 'Applied teachers can run their own sign-ups',
    audience: 'staff' as const,
    expires: '2026-09-24',
    bullets: [
      'If you teach private lessons, your screen now has two tabs: Lesson Log and Sign-ups. Post your own lesson-times sign-up, let students pick a slot, then press "Make these weekly lessons" — the times become your standing lessons and land on the Lesson Log tab ready to grade.',
      'Nobody has to grant you anything. Every applied teacher has it.',
      'Booked times also go to your appointments calendar, so you can subscribe on your phone and see who is coming when.',
      'Worth knowing: the Sign-ups screen shows every sign-up in the music division, not only yours — the same view directors have had. Treat what students write on a form as you would anything else on a roster.',
    ],
  },
  // My Lessons now matches the paper High School Lesson Log blank for blank,
  // and the lesson grade is a number (#applied).
  {
    id: '2026-09-03-lesson-log-full-form',
    date: '2026-09-03',
    title: 'My Lessons is the lesson log itself now — numeric grades, every blank, previous lessons in view',
    audience: 'staff' as const,
    expires: '2026-09-24',
    bullets: [
      'The lesson grade is a number from 0 to 100, not a letter, so it goes into the gradebook as typed. A student’s term grade is the average of those numbers.',
      'Lessons you graded with a letter before today still show the letter, flagged “re-enter as a number”. They are left out of the average until you do — they are not counted as zeros.',
      'The log is a spreadsheet with every blank the paper form has: lesson number, date, time, grade, teacher initial, student initial, composer, title, technique/comments, and payroll length. Time is new — the paper form only has a date.',
      'Adding a lesson opens its own page with the term’s earlier lessons still on screen, directly above the row you are filling in and in the same columns. On lesson five you can read all four previous lines before you write.',
      'Repertoire and technique/comments are proper writing boxes that grow as you type — several pieces, one per line, and as many notes as the lesson needed. Earlier lessons keep those line breaks, so you can read back exactly what you worked on last time.',
      'The initials the student types are theirs, on their own line beside yours. Change the date, time, grade, repertoire, comments or payroll after they have initialled and the initials clear — they sign the corrected line.',
      'The rest of the form is there too: Term (Fall or Spring, one sheet each, switch at the top), the five-line Jury Repertoire List, and the Faculty, Student and Dean signature and date lines.',
      'The family email is yours to send, per line, and it now actually sends. Saving a finished lesson only offers it — press "Email the family" and the student and their guardians get that lesson by email, or say Not now and nothing goes. Every finished row keeps an envelope button, and the row says "Emailed Sep 3" or "Not emailed" so you never have to guess whether a family already had it.',
    ],
  },
  // Booked sign-up times → standing weekly lessons (#signups, #applied).
  // Staff-only: the button lives on the sign-up's owner's screen, and what it
  // creates is ordinary Lesson docs, whose TIME the student's own feed
  // already carried before this shipped.
  {
    id: '2026-09-03-signup-weekly-lessons',
    date: '2026-09-03',
    title: 'Turn booked lesson times into weekly lessons in one press',
    audience: 'staff' as const,
    expires: '2026-09-24',
    bullets: [
      'Run a sign-up where students pick a lesson time, then press "Make these weekly lessons" under Time slots. Every booking becomes a standing weekly time and real lessons through the end of the school year — no retyping fourteen students into your sheet.',
      'The students are added to your assigned list at the same time, so they are on your My Lessons sheet ready to grade.',
      'Nobody has to subscribe to anything new. The lessons appear on your own lessons calendar, and the time appears in each student’s existing calendar feed beside their rehearsals.',
      'It tells you what it did: how many lessons it made, and how many land during a rehearsal or class that student is expected at. It never pulls anyone out of an ensemble on its own — you cancel or move those. Holidays are included too; cancel the handful that do not happen.',
      'Nothing is created twice. A date that already has a lesson is left alone, cancelled ones included, so pressing it again after a few more students sign up only adds the new ones.',
    ],
  },
  // Firestore cache policy (b815): the public site no longer opens IndexedDB,
  // so the latched-queue assertion cannot reach a student's Submit tap again.
  {
    id: '2026-09-02-video-submit-fix',
    date: '2026-09-02',
    title: 'Playing-exam videos: the red error some phones showed on Submit is fixed',
    audience: 'public' as const,
    expires: '2026-09-16',
    bullets: [
      'If your phone showed a long red message starting "FIRESTORE … INTERNAL ASSERTION FAILED" when you pressed Submit Video, that is fixed. Record or upload again and it will go through.',
      'If you got that message earlier, your video did not reach your director’s grade sheet — please submit it once more.',
    ],
  },
  // One calendar per staff member, derived from their own assignments
  // (#my-calendar). Staff-only: it carries an applied teacher's lessons and
  // it is served by a Cloud Function, never published to the site.
  {
    id: '2026-09-03-my-calendar',
    date: '2026-09-03',
    title: 'A calendar with only your own ensembles, classes and lessons',
    audience: 'staff' as const,
    expires: '2026-09-24',
    bullets: [
      'Subscribe once and get just your things: the ensembles and classes you are assigned to, the private lessons you teach, and the school-wide days — with nothing from the groups you do not teach.',
      'Classes count, and that needed a fix: the Directors screen only ever offered PERFORMING ensembles to a director, so a director who teaches AP Theory, a college course, or a master class had no way to record it — and it could not reach their calendar. Directors and applied teachers now get the class-section list too. Tick your classes there and they appear on your calendar on their own.',
      'It follows your assignments rather than a filter you picked. Take on a group next term and it appears on the calendar by itself; you never re-subscribe. That is the difference from the Subscribe button beside it, which follows whatever filters are on screen and gets a new address when they change.',
      'Every role has one: directors, classroom teachers, student assistants, and applied teachers. Find it under "My calendar" on the Schedule screen, or at the bottom of your own screen if you sign in as a teacher or assistant.',
      'The link has no sign-in, so treat it like a password — anyone you send it to can read your whole schedule, and for an applied teacher that includes which students you teach and when. Reset it from the same panel if it gets out.',
    ],
  },
  // Booked time slots reach the OWNING director's calendar
  // (#signup-appointments). The staff counterpart to the student-facing
  // "the time you signed up for" entry below.
  {
    id: '2026-09-01-signup-appointments',
    date: '2026-09-01',
    title: 'Sign-up times now land on the right director’s calendar',
    audience: 'staff' as const,
    expires: '2026-09-22',
    bullets: [
      'A sign-up now has an owner — “Whose sign-up is this?” at the top of the editor. Build one for another director and the appointments are theirs, not yours. Students see the name too, so they know whose time they are booking.',
      'Every slot a student books shows on that person’s Schedule screen, on the day itself: the time, who booked it, and whether their paperwork is finished.',
      'You can also subscribe to them in Apple Calendar, Fantastical, or Google Calendar — the link is at the bottom of the Sign-ups screen. Each appointment carries the sign-up, the student, and everything they wrote on the form. That link has no sign-in, so treat it like a password and reset it if it gets out.',
      'Your calendar app decides how often it checks, so a slot booked just now can take up to an hour to appear on your phone. The Hub’s own Schedule screen is instant.',
      'Two safety changes to the slot builder: once someone has booked, you can no longer delete a time at or before theirs (it used to silently shift them onto someone else’s slot), and hand-typed slot labels now say plainly that they cannot reach a calendar — only slots built on the calendar carry a real date and time.',
    ],
  },
  // Standing weekly lesson time, and lessons on the student's calendar
  // (#applied). Public half is real: a student's own feed now carries it.
  {
    id: '2026-09-01-weekly-lesson-time',
    date: '2026-09-01',
    title: 'Private lessons now have a weekly time — and land on your calendar',
    audience: 'both' as const,
    expires: '2026-09-22',
    bullets: [
      'Your private lesson now shows up on your own calendar alongside your rehearsals — same subscription, nothing new to add.',
      'It carries the day, the time and the room, and updates on its own if your teacher moves it.',
      'Applied teachers: open a student and set their weekly lesson time once — the day, the time, the room. One tap then puts every week on the calendar through the end of the school year.',
      'Dates that already have a lesson are left alone, cancelled ones included, so you can press it again later without duplicating anything.',
      'Holidays and breaks are still generated — cancel the handful that do not happen. Lessons that land on top of a rehearsal are counted for you; open those to confirm the pull-out, which is what tells the ensemble director.',
      'Grades, comments, repertoire and initials stay staff-only and never leave the lesson log.',
    ],
  },
  // Confirmation email for a sign-up (#signups).
  {
    id: '2026-09-01-signup-confirmation-email',
    date: '2026-09-01',
    title: 'Sign-ups now email you a confirmation',
    audience: 'both' as const,
    expires: '2026-09-22',
    bullets: [
      'Put your email on a sign-up and the Hub sends you a confirmation naming the time you booked, so you have it in writing.',
      'The email carries the time as a calendar file — open the attachment and it drops straight into your calendar.',
      'If a parent or guardian signed the form, they get a copy too. One address in both places is only mailed once.',
      'Directors: this is on for every sign-up that collects an email; there is no switch to flip. Times you typed by hand are named in the email but carry no calendar file — only slots built with the time picker have a real date on them.',
    ],
  },
  // Booked sign-up times are now visible after you book them (#signups).
  {
    id: '2026-09-01-signup-slot-visible',
    date: '2026-09-01',
    title: 'The time you signed up for now stays where you can see it',
    audience: 'both' as const,
    expires: '2026-09-22',
    bullets: [
      'Picked a time on a sign-up? The confirmation screen now tells you which one you got, instead of just “you\u2019re signed up”.',
      'It is still there when you come back to the sign-up later — read from the booking itself, so it shows up even on a different phone.',
      'Your own schedule page lists every time you have booked under “Your times”, with a link back to the sign-up it came from.',
      'Tap Add to my calendar next to a time and it goes into your phone\u2019s calendar with its own reminder, the same way a rehearsal does.',
      'Directors: this only works for slots built with the slot picker. Times typed in by hand still show as text — there is no date in them to put on a calendar.',
    ],
  },
  // The college door on concert check-in (#concert-checkin).
  {
    id: '2026-08-31-checkin-college-door',
    date: '2026-08-31',
    title: 'College students can check in to concerts too',
    audience: 'both' as const,
    expires: '2026-09-21',
    bullets: [
      'Concert check-in now has a second door for the dual-enrollment college students, who are not in the Hub yet: under the name search, tap “I am a college student and I am not on this list” and type your first name, last name and MDC email instead.',
      'Use the SAME email to check out at the end of the night — the address is how the Hub matches the two, so a different one counts as a different person and neither scan gets credit.',
      'It only accepts @mymdc.net and @mdc.edu. If you have a school address you are on the student list — go back and find your name.',
      'Directors: these rows show up on the live board and in the attendance CSV like any other, with College in the grade column. The name is typed by the student, so check it before you rely on it.',
    ],
  },
  // Sign-up editor moved from a bottom sheet onto its own page (#signups).
  {
    id: '2026-08-31-signup-editor-page',
    date: '2026-08-31',
    title: 'Building a sign-up now gets the whole page',
    audience: 'staff' as const,
    expires: '2026-09-14',
    bullets: [
      'New sign-up and Edit open as a full page instead of a sheet you had to scroll inside — one scrollbar, and long forms with a lot of time slots stay readable.',
      'Save and Cancel now ride along the bottom of the screen, and anything that stops a save is spelled out right next to the Save button instead of at the foot of the form.',
      'Escape inside a grade or ensemble menu closes just that menu now — it used to close the whole editor and lose what you had typed.',
    ],
  },
  // Anyone-with-the-link sign-ups (#signups) — no roster name to pick.
  {
    id: '2026-08-31-signup-open-audience',
    date: '2026-08-31',
    title: 'A sign-up can now reach people who aren’t on a roster yet',
    audience: 'staff' as const,
    expires: '2026-09-14',
    bullets: [
      'Under “Who is this for?”, pick Anyone with the link. Whoever opens it types their own name instead of finding it on a list — for new college students, incoming freshmen, or anyone whose details you’re collecting for the first time.',
      'Share the link yourself (email, a flyer, a QR code): an open sign-up deliberately stays off the Hub home page, and you get a list of responses rather than “3 of 14 responded”.',
      'Time slots can’t be offered on an open sign-up — a slot is held for someone on the roster. Everything else works the same, signatures included.',
    ],
  },
  // Sign-up time slots sort themselves; grip-drag to override (#signups).
  {
    id: '2026-08-31-signup-slot-order',
    date: '2026-08-31',
    title: 'Sign-up times put themselves in order',
    audience: 'staff' as const,
    expires: '2026-09-14',
    bullets: [
      'Time slots you add to a sign-up now land in date and time order, however you added them — described in a sentence, picked on the calendar, or both.',
      'To put them in your own order, drag a slot by the grip on its left (arrow keys work too), or tap Sort by time to go back to chronological.',
      'Once a student has booked one of the times, the order locks — their slot stays their slot.',
    ],
  },
  // Concert-day reminder banner (#concert-day-alert), top of every page.
  {
    id: '2026-08-31-concert-day-banner',
    date: '2026-08-31',
    title: 'A concert tonight now shows up the moment you open the Hub',
    audience: 'both' as const,
    expires: '2026-09-14',
    bullets: [
      'On any concert day, a banner sits at the top of every page — tap it for who’s playing, the time, the location, and repertoire if it’s been added.',
      'It also says whether attendance is required or optional, and drops a Check in button straight through when it’s required and the check-in station is on.',
    ],
  },
  // Important/Urgent shown in words, not just color, on announcement lists.
  {
    id: '2026-08-31-announcement-priority-badge',
    date: '2026-08-31',
    title: 'Important and Urgent announcements now say so',
    audience: 'both' as const,
    expires: '2026-09-14',
    bullets: [
      'An Important or Urgent post now carries a small labeled tag, on the director’s own announcements list and on the public site — not just a colored edge you had to already know to look for.',
    ],
  },
  // Required/Optional clarity on sign-up questions (#signups).
  {
    id: '2026-08-31-signup-required-clarity',
    date: '2026-08-31',
    title: 'Required or optional now says so, on every sign-up question',
    audience: 'staff' as const,
    expires: '2026-09-14',
    bullets: [
      'Each question’s Required / Optional tag now reads whichever it is, in red or green, instead of one color-only "Required" pill you had to guess the state of.',
      'Open a published sign-up (before hitting Edit) and a new Questions list shows every question with the same tag, so you can check what students are being asked without opening the editor.',
    ],
  },
  // Per-record Spanish fields removed; spell check made consistent.
  {
    id: '2026-08-31-one-message-spellcheck',
    date: '2026-08-31',
    title: 'One message per post, and spell check everywhere',
    audience: 'staff' as const,
    expires: '2026-09-14',
    bullets: [
      'The "Spanish translation" boxes are gone from announcements, documents, assignments and ensemble names — write the post once.',
      'The Español button still switches the site\u2019s buttons and menus; it never translated what you typed, and nobody had filled in a translation.',
      'Spell check now works in every box you write in, including one-line Title fields (Firefox skipped those).',
      'No red underlines where they would be noise: pasted calendar text, roster spreadsheets, Quick Add, and link boxes.',
    ],
  },
  // Announcement rows preview publicly instead of jumping to edit (#announce-preview).
  {
    id: '2026-08-31-announcement-preview',
    date: '2026-08-31',
    title: 'Tap an announcement to see it the way families do',
    audience: 'staff' as const,
    expires: '2026-09-14',
    bullets: [
      'In Announcements and on Today, tapping a post now shows the exact public preview — the pencil icon opens it for editing.',
    ],
  },
  // Concert check-in as its own menu page (#concert-checkin).
  {
    id: '2026-08-31-checkin-page',
    date: '2026-08-31',
    title: 'Concert Check-In is in the menu now',
    audience: 'public' as const,
    expires: '2026-09-14',
    bullets: [
      'There is a Concert Check-In page in the menu: open it at the venue and pick your concert instead of hunting for the right concert card.',
      'Concerts are listed with the time their check-in opens, and stay dimmed until then. The one that is open right now is at the top.',
      'The concert page still has its own check-in button \u2014 both go to the same place.',
    ],
  },
  // Director-side Concert Check-In setup list + the link-picker's check-in
  // step (#concert-checkin). Staff-only: a director-facing workflow change.
  {
    id: '2026-08-31-checkin-director-setup',
    date: '2026-08-31',
    title: 'Turn on a concert’s check-in station from Concert Check-In',
    audience: 'staff' as const,
    expires: '2026-09-14',
    bullets: [
      'Concert Check-In now lists every concert, with or without a station — search it, and tap Add check-in to switch one on right there. No more trip to the event editor to find the checkbox.',
      'Required/Optional and the check-in window still live in the event editor — tap Edit on a concert to jump straight there.',
      'Linking to a check-in from an announcement now opens a second step: pick the concert from a full searchable list, station on or off, and switch it on inline if it isn’t yet.',
    ],
  },
  // Formatting toolbar: link, font, strikethrough, quote (#linking phase 1).
  {
    id: '2026-08-31-text-links-fonts',
    date: '2026-08-31',
    title: 'Links and fonts in the formatting toolbar',
    audience: 'staff' as const,
    expires: '2026-09-14',
    bullets: [
      'The formatting bar now has a link button: select some words, tap it, and paste an address — students see the words, not the raw URL.',
      'A link can point inside the Hub too (a concert, a class, a document, a sign-up), and it opens without reloading the page.',
      'Also new: a font picker (Sans, Serif, Georgia, Mono), strikethrough, and block quotes.',
      'The same toolbar is now on every text box you write in — announcements, notes, jury notes, program notes, sign-up forms.',
      'An announcement can also carry Related links: pick a concert or a document and it appears as a button under the message.',
      'Tap Preview to see exactly what students will read.',
    ],
  },
  // Public half of the same ship: formatted posts and the link buttons.
  {
    id: '2026-08-31-announcement-links',
    date: '2026-08-31',
    title: 'Announcements can point you straight to things',
    audience: 'public' as const,
    expires: '2026-09-14',
    bullets: [
      'Posts can now carry buttons that take you right to the concert, document, or sign-up they are about.',
      'Directors can format a post too — headings, bold, lists — so longer notices are easier to read.',
    ],
  },
  // Calendar filter + the narrower check-in window (#concert-checkin).
  {
    id: '2026-08-31-required-optional-filter',
    date: '2026-08-31',
    title: 'Filter the calendar by required and optional concerts',
    bullets: [
      'The calendar has a new filter: Required concerts / Optional concerts, so you can see at a glance which ones you actually have to be at.',
      'Both are subscribable calendars of their own \u2014 subscribe once and concerts join them as they are marked.',
      'Check-in now opens 10 minutes before the downbeat rather than an hour, so check in as you find your seat.',
    ],
    audience: 'both',
    expires: '2026-10-15',
  },
  // Drive archive for concert photos (#concert-checkin). Staff-only: it is a
  // director's filing workflow, nothing a student or family acts on.
  {
    id: '2026-08-31-concert-photo-drive',
    date: '2026-08-31',
    title: 'Concert photos file themselves into Drive',
    bullets: [
      'Paste your Concert Attendance folder id in Concert Check-In \u2192 Settings and every check-in photo is filed there, one subfolder per concert.',
      'concert-attendance.csv is kept up to date in the same folder, so the record is there whether or not anyone opens the Hub.',
      'Share the folder with the service account as Editor first, or the sync has nowhere to write.',
    ],
    audience: 'staff',
    expires: '2026-10-15',
  },
  // Concert check-in (#concert-checkin). Public: it changes what a student
  // does at a concert door, and they need to know before Monday.
  {
    id: '2026-08-30-concert-checkin',
    date: '2026-08-30',
    title: 'Concert check-in and check-out',
    bullets: [
      'Some concerts now ask you to check in when you arrive and check out at the end — find your name, give your school email, and take a photo with the stage behind you.',
      'You need BOTH to get credit. Come back to the same page when the concert ends.',
      'Concerts now say whether they are required or optional on the concert card.',
      'Your own page now shows how many required and optional concerts you have completed this semester — enter the school email you check in with.',
    ],
    audience: 'both',
    expires: '2026-10-15',
  },
  // Move a Student sentence page (docs/schedule-ux-two-doors.md, Phase 4b).
  // Staff-only: roster moves and director notices never touch the public site.
  {
    id: '2026-08-29-move-a-student-sentence',
    date: '2026-08-29',
    title: 'Move a Student is now one sentence',
    audience: 'staff' as const,
    expires: '2026-09-12',
    bullets: [
      'Pick the student and finish the sentence — "is with [Jazz] instead of Symphony [today]". The screen already knows where they were expected, so you only say where they\'re going.',
      'Before you save, a card spells out exactly what happens to each roll. The student\'s active moves list right below — deleting one is the undo.',
      'New: when a move is saved, the affected ensembles\' directors get a heads-up notice on their Today screen.',
    ],
  },
  // Student Assistant rename + optional extras beyond take-roll.
  {
    id: '2026-08-29-student-assistant',
    date: '2026-08-29',
    title: 'Personnel Assistant is now Student Assistant',
    audience: 'staff' as const,
    expires: '2026-09-12',
    bullets: [
      'Same login path, new name. Most still just take roll for their assigned ensembles.',
      'On the Directors screen, you can grant optional extras: rehearsals & concerts, repertoire, sign-ups, and announcements — pick several from a dropdown. Contacts, notes, and grades stay off-limits.',
    ],
  },
  // Rotations page (docs/schedule-ux-two-doors.md §4, Phase 4d). Staff-only:
  // rosterOverrides writes, nothing new is world-readable.
  {
    id: '2026-08-29-rotations-page',
    date: '2026-08-29',
    title: 'Rotations has its own page',
    audience: 'staff' as const,
    expires: '2026-09-12',
    bullets: [
      'Every student on a standing weekly rotation is listed in one place — who rehearses where on which weekdays, with the date range.',
      'Add, edit, or delete a rotation right there. Deleting removes only the rotation — the student stays a member of both ensembles.',
      'Rotations cover rehearsals only: on a concert day the student plays with whichever ensemble is on stage.',
    ],
  },
  // Roll reminders (§5.1). Staff-only: roll receipts are attendance-side data.
  {
    id: '2026-08-29-roll-reminders',
    date: '2026-08-29',
    title: 'Today now reminds you to take roll',
    audience: 'staff' as const,
    expires: '2026-09-12',
    bullets: [
      'When a rehearsal starts, an amber banner on Today nudges you to take roll — tap it to jump straight there.',
      'If a rehearsal ends (today or yesterday) with roll never taken, a red banner stays on Today until it’s done.',
    ],
  },
  // Change a Day: the day board (docs/schedule-ux-two-doors.md, Phase 4c).
  // Staff-only: director tooling; families just see the same red banners.
  {
    id: '2026-08-29-day-board',
    date: '2026-08-29',
    title: 'Change a Day: the day board',
    audience: 'staff' as const,
    expires: '2026-09-12',
    bullets: [
      'The day view now shows blocks in their rehearsal periods, with ready-made options on top: swap the two periods, combine co-resident blocks, cancel the day, back to normal.',
      'Every option opens one review — the whole day before and after, any warnings (roll already taken, stranded student moves, lesson pull-outs that no longer fit), and the exact banner text. One save, one banner.',
      'Moving a block onto an occupied time is never silent: the review leads with the collision and one-tap fixes — swap with the occupant, combine, or overlap on purpose.',
    ],
  },
  // What's New moved into the menu (staff rail + public hamburger).
  {
    id: '2026-08-29-menu-staff-logins',
    date: '2026-08-29',
    title: "What's new is in the menu now",
    audience: 'both' as const,
    expires: '2026-09-12',
    bullets: [
      'Scroll to the bottom of the menu for Hub updates (no longer on Today / Home).',
      'On the student site, Director, Personnel Assistant, Applied Teacher, and Classroom Teacher logins sit just above it.',
    ],
  },
  // Two-door schedule changes (docs/schedule-ux-two-doors.md, Phase 4a).
  // Staff-only: pure navigation, nothing public changed.
  {
    id: '2026-08-29-two-doors',
    date: '2026-08-29',
    title: 'Schedule Changes is now two doors',
    audience: 'staff' as const,
    expires: '2026-09-12',
    bullets: [
      'Move a Student: one student somewhere different — with another ensemble, at a lesson, or out for the day. Staff-only, both rosters update instantly.',
      'Change a Day: whole-ensemble changes — swap blocks, combine, move time or room, or cancel. Families get the red banner automatically.',
      'Old links still work, and each screen points to the other when you’re in the wrong one.',
    ],
  },
  // High School Private Lesson Log for Applied Teachers (#applied). Staff-only:
  // grades and family emails never touch the public site.
  {
    id: '2026-08-29-applied-lesson-log',
    date: '2026-08-29',
    title: 'Applied Teachers: the High School Lesson Log is in the Hub',
    audience: 'staff' as const,
    expires: '2026-09-12',
    bullets: [
      'Open a student to see their progressive lesson log: prior rows stay visible, then add the next line (date, grade, repertoire, technique, payroll length, your initials).',
      'Hand the phone to the student so they type their initials before you save. Once the line is finished you can send that lesson’s summary to the family — you choose, per line; nothing goes out on its own (Open in Mail is available until Power Automate is wired).',
      'Directors: the Lessons CSV download now includes initials, repertoire, technique, school grade, and payroll minutes for the Dean spreadsheet.',
    ],
  },
  {
    id: '2026-08-29-collapsible-nav',
    date: '2026-08-29',
    title: 'Menus fold so you see less at once',
    audience: 'both' as const,
    expires: '2026-09-12',
    bullets: [
      'Secondary links and long ensemble/class lists sit under expandable sections — tap the heading to open.',
      'Daily destinations stay one tap: Home, Calendar, Concerts, and My Schedule on the student side; Today and Take Roll stay at the top for directors.',
    ],
  },
  {
    id: '2026-08-29-signups-slots-grades',
    date: '2026-08-29',
    title: 'Sign-ups: easier targeting and lesson-time slots',
    audience: 'both' as const,
    expires: '2026-09-12',
    bullets: [
      'Directors: “Who is this for?” and “Narrow to instruments” are compact dropdowns — pick several ensembles or instrument families without a wall of checkboxes.',
      'Each question can include a picture or PDF for students to look at while they answer.',
      'Time-slot sign-ups can limit individual times by grade (e.g. two Monday lessons for 12th only). After you pick your name, times that aren’t for your grade show as not available.',
    ],
  },
  {
    id: '2026-08-28-college-area',
    date: '2026-08-28',
    title: 'College ensembles and classes',
    audience: 'both' as const,
    expires: '2026-09-11',
    bullets: [
      'College Chamber Orchestra and College Vocal Ensemble live under College, not All Ensembles.',
      'Dual-enrollment college classes (with instructor names) are on the calendar — filter for College ensembles, College classes, or All college.',
      'Directors: College tab → Set up college program (or Calendar → Add college program) to create groups and sessions.',
    ],
  },
  {
    id: '2026-08-28-all-movements-clear',
    date: '2026-08-28',
    title: 'Clear all movements on a rehearsal piece',
    audience: 'staff' as const,
    expires: '2026-09-11',
    bullets: [
      'On a multi-movement work, uncheck All movements to clear every box, then check only the movements you are playing.',
      'If nothing is selected, a quiet note reminds you to pick movements — boxes stay empty until you do.',
    ],
  },
  {
    id: '2026-08-28-scores-and-late-excused',
    date: '2026-08-28',
    title: 'Number grades + Late (Excused) on roll',
    audience: 'staff' as const,
    expires: '2026-09-11',
    bullets: [
      'Assignments: type a number grade next to each student (Pass / Fail / Exempt still work as quick marks).',
      'Take Roll marks are now Absent, Late, Absent (Excused), and Late (Excused) — plus Lesson. Existing Excused marks are Absent (Excused).',
    ],
  },
  {
    id: '2026-08-28-assignment-full-page',
    date: '2026-08-28',
    title: 'Assignments open as a full page',
    audience: 'staff' as const,
    expires: '2026-09-11',
    bullets: [
      'Tap an assignment and it fills the screen — no more cramped side drawer. Scroll as far as you need.',
      'Students & grades and Video submissions each fold open or closed. Anyone who turned in a video shows a Submitted badge next to their name.',
    ],
  },
  {
    id: '2026-08-28-playing-exam-videos',
    date: '2026-08-28',
    title: 'Playing-exam videos show up in the grade sheet',
    audience: 'staff' as const,
    expires: '2026-09-11',
    bullets: [
      'Open the assignment → each student who turned in a video has a Submitted badge on their grade row, and the Video submissions fold lists every take.',
      'If a list ever looked empty while students said they submitted, that was a Hub bug (not a delay) — refresh after this update and reopen the exam.',
    ],
  },
  {
    id: '2026-08-28-string-masterclasses-classes',
    date: '2026-08-28',
    title: 'String master classes live under Classes',
    audience: 'both' as const,
    expires: '2026-09-11',
    bullets: [
      'Violin, Viola, Cello, and Bass master classes are class groups now — find them on the Classes tab (director) or under Classes on the public Ensembles page.',
      'Each section has its own roster, roll, and calendar with the correct room. Owner: tap Set up string master classes on the Classes screen to migrate existing data.',
    ],
  },
  {
    id: '2026-08-28-director-assignments',
    date: '2026-08-28',
    title: 'Assign ensembles and classes to each director',
    audience: 'staff' as const,
    expires: '2026-09-11',
    bullets: [
      'Directors screen (Owner only): when you edit someone, pick the ensembles they conduct and the class sections they teach.',
      'Jazz directors can tick “All Jazz Combos” so every combo — even ones added later — stays on their list automatically.',
    ],
  },
  {
    id: '2026-08-28-group-staff-contacts',
    date: '2026-08-28',
    title: 'Director and teacher contact on each group page',
    audience: 'both' as const,
    expires: '2026-09-11',
    bullets: [
      'Each ensemble and class page shows the assigned director or teacher with their MDC work email — not their Gmail sign-in.',
      'Owner: add or edit MDC email and phone on the Directors screen; it syncs to the public site when you save assignments.',
    ],
  },
  {
    id: '2026-08-28-classroom-teacher-role',
    date: '2026-08-28',
    title: 'Classroom Teacher access level',
    audience: 'staff' as const,
    expires: '2026-09-11',
    bullets: [
      'Directors screen: a new Classroom Teacher checkbox for theory sections and other class groups — separate from Applied Teacher (private lessons).',
      'Assign their class sections; they get roll, assignments, and documents for those classes only.',
      'Works with multi-role: someone can be Director and Classroom Teacher, or Classroom Teacher and Applied Teacher, on one login.',
    ],
  },
  {
    id: '2026-08-28-multi-role',
    date: '2026-08-28',
    title: 'One login, several access levels',
    audience: 'staff' as const,
    expires: '2026-09-11',
    bullets: [
      'Directors screen: pick every level that applies — Director, Applied Teacher, Personnel Assistant — not just one.',
      'A director who also teaches private lessons keeps the full Hub and gets a My Lessons tab for their own students.',
    ],
  },
  {
    id: '2026-08-28-signup-specific-students',
    date: '2026-08-28',
    title: 'Sign-ups can target specific students',
    audience: 'both' as const,
    expires: '2026-09-11',
    bullets: [
      'When creating a sign-up, choose “Specific students” instead of whole ensembles — search and add exactly who should see it.',
      'Invite-only sign-ups stay off the Hub home page; share the link directly with those students.',
    ],
  },
  {
    id: '2026-08-28-signup-time-slots-v2',
    date: '2026-08-28',
    title: 'Sign-ups can offer time slots — with a calendar to build them',
    audience: 'both' as const,
    expires: '2026-09-11',
    bullets: [
      'Add a “Time slot” question to any sign-up — auditions, meetings, callbacks, anything with a fixed window.',
      'Describe many slots at once (“March 3-5, 3-5pm every 15 minutes”) or shift-click several days on the calendar and add the same window to all of them.',
      'Staff: open the sign-up to see who booked each slot, or tap Free slot if someone cancels.',
    ],
  },
  {
    id: '2026-08-28-announcement-archive',
    date: '2026-08-28',
    title: 'Archive old announcements instead of deleting them',
    audience: 'staff' as const,
    expires: '2026-09-11',
    bullets: [
      'Open Announcements and use Active / Archived at the top. Archive pulls a post off the public site but keeps it in the Hub — restore anytime.',
      'Owners see who posted each announcement and can browse everyone’s archive, active or not.',
    ],
  },
  {
    id: '2026-08-28-director-classes-tab',
    date: '2026-08-28',
    title: 'Classes have their own menu — with rosters, roll, and class-only posts',
    audience: 'staff' as const,
    expires: '2026-09-11',
    bullets: [
      'People → Classes lists every theory, history, and vocal class separately from Ensembles. Open one to post assignments and announcements for just that roster.',
      'On Calendar, “Add classes & choir” now also creates the seven standard academic class groups, enrolls students from grade and choir rules, and links each class session on the calendar to its group so Take Roll works per class.',
      'New Classes page: “Set up academic classes” creates theory, choir, and AP Theory groups and enrolls students by grade.',
    ],
  },
  // Classes get a home on the PUBLIC site (#classes) + the juries stub grows a
  // running order that can be filled in bulk (#juries). Public half is real:
  // students and families see the Documents page and the Ensembles list change.
  // Nothing new became world-readable — `documents` and `ensembles` were
  // already public; this only regroups and labels what was always there.
  {
    id: '2026-08-24-classes-on-the-public-site',
    date: '2026-08-24',
    title: 'Find your class — and its syllabus — without scrolling past the orchestras',
    audience: 'both' as const,
    expires: '2026-09-07',
    bullets: [
      'Classes now list under their own “Classes” heading on the Ensembles page, in the menu, and on the Documents page — so Music Theory is not buried among the orchestras.',
      'Open a class and its documents come first: the syllabus, the handouts, the assignment sheets, before the meeting schedule. There is no repertoire list or seating chart on a class, because a class has neither.',
      'A dual-enrollment course is labelled “college class” (or “college master class”) wherever it appears, so it is clear which ones carry college credit.',
      'Staff: juries can now take a whole roster at once. Open a jury, pick “Add a whole group”, and everyone is appended in score order — winds, brass, percussion, strings — on top of whatever you had already sequenced. “Score order” re-sorts the whole list; the arrows still move one person. Nothing else about juries changed: the date, the room, and the panel are still optional until you know them.',
    ],
  },
  // Applied Teacher role + lesson grades (#applied). Staff-only: the public
  // site has no idea private lessons exist, let alone their grades.
  {
    id: '2026-08-24-applied-teacher-grades',
    date: '2026-08-24',
    title: 'Applied Teachers can grade their lessons',
    audience: 'staff' as const,
    expires: '2026-09-07',
    bullets: [
      'The “Teacher” access level is now called Applied Teacher — a private studio or instrument teacher (violin, cello, voice), not a classroom theory teacher. Nothing changed about who can sign in or what they can reach; only the name. A theory section is still taught by a Director.',
      'Applied Teachers can now grade a lesson. Open a lesson that has already happened, pick a mark (A–F), and add a comment about what to practise. A mark on a lesson that has not happened yet is not offered.',
      'Each of your students now shows a term grade next to their name — the average of their graded lessons, with how many of them you have marked so far. A cancelled lesson never counts against it.',
      'Anything past and unmarked is flagged “Needs a grade”, with a count at the top of the screen, so nothing quietly goes unrecorded at the end of a term.',
      'Directors: the Lessons screen shows the mark and its comment on every lesson, and the CSV export now carries both — that is the record for the Dean.',
    ],
  },
  // Classes as their own thing, juries stub, school-day tardies (#classes,
  // #juries, #tardies). Staff-only: none of it changes the public site.
  {
    id: '2026-08-24-classes-juries-tardies',
    date: '2026-08-24',
    title: 'Classes are their own thing now — plus juries and school-day tardies',
    audience: 'staff' as const,
    expires: '2026-09-07',
    bullets: [
      'Groups are now Ensembles or Classes. A class — Music Theory, Music Appreciation, a master class, a college course — gets a roster, roll, assignments, and documents, but no repertoire library and no seating chart, and it lists under its own “Classes” heading instead of sitting among the orchestras.',
      'The four string master classes are classes now, not ensembles. A master class meeting picks who is playing and the pieces they are bringing; a theory meeting asks for the unit or chapter instead. Visiting college players can be added by name as guest performers — they get no record, no roster spot, and no attendance mark.',
      'Any new calendar item can repeat weekly: tick the weekdays, pick an end date, and it tells you how many meetings it will create. Each one is a normal event afterward, editable or cancellable on its own.',
      'Late to SCHOOL is no longer the same thing as late to class. The office bulletin’s tardies used to mark a student Late in every one of their ensembles; now they show as a “Late to school” chip next to the name on Take Roll, and your own marks are yours alone.',
      'New Juries screen — a place to start organizing while the details are still moving. A name is enough to create one; add the date, room, panel, and running order whenever each gets decided.',
      'Owner: you can edit your own name on the Directors list now, from the same pencil as everyone else. Your access level stays Owner.',
    ],
  },
  // What's New itself became one roll-up at the bottom of Today.
  {
    id: '2026-08-24-whats-new-rollup',
    date: '2026-08-24',
    title: 'What’s new, rolled up in one place',
    audience: 'both' as const,
    expires: '2026-09-07',
    bullets: [
      'Updates no longer stack as separate cards across the app — there is one “What’s new” line at the bottom of Today, showing the most recent date.',
      'Open it to read everything you haven’t seen yet, each item dated with the day it shipped. Dismissing marks the whole list as seen.',
    ],
  },
] satisfies WhatsNewEntry[]),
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
  // The school's history again (see above).
  ...(__ORG_PERSONNEL__ ? [] : [
  // Verb-named student moves + standing rotations (#schedule-ux-redesign Phase 3).
  {
    id: '2026-08-22-student-verbs-rotations',
    date: '2026-08-22',
    title: 'Student moves in plain words — and standing rotations',
    audience: 'staff' as const,
    expires: '2026-09-05',
    bullets: [
      'Moving a student now starts from what happened: Lesson pull-out, Send to another ensemble today, Sub someone in, Out today, or Standing weekly rotation. Pick the one that matches and the form asks only for the details — no more Temporary/Lesson/Permanent quiz ("Something else…" keeps the full form for odd cases).',
      'Standing weekly rotations ("Camerata, but Wind Ensemble on Fridays") finally have a form: pick the base ensemble, tap the weekdays, pick where they go, and it runs through the end of term (editable). Saving makes the student a member of both ensembles with the rotation carving out rehearsal days — so both rosters, every schedule view, and BOTH ensembles’ concerts stay right (rotations never touch a performance).',
      'A student’s panel now shows each rotation as one line: "Mon/Wed: Camerata · Fri: Wind Ensemble".',
    ],
  },
  // Combine blocks (#schedule-ux-redesign Phase 2).
  {
    id: '2026-08-22-combine-blocks',
    date: '2026-08-22',
    title: 'Combine blocks into one rehearsal',
    audience: 'staff' as const,
    expires: '2026-09-05',
    bullets: [
      'Change ▾ on any block now offers "Combine with another block…": tap the other block(s), pick whose time slot (or a custom one) and the room, and save. One combined event, one family banner — worded as a where/when change ("WE + SO combined rehearsal Tue: 2:00 in the Auditorium"), and it shows in both ensembles’ calendars and feeds automatically.',
      'Revert to normal un-combines: the original blocks come back exactly as they were, subscribed calendars included. A combine is for one day — for another day, just combine again.',
      'Before saving it warns if roll was already taken on a block being absorbed, and lists any per-event roster moves that would stop applying.',
    ],
  },
  // One door for schedule changes (#schedule-ux-redesign Phase 1).
  {
    id: '2026-08-22-schedule-changes-one-door',
    date: '2026-08-22',
    title: 'Changing the schedule now starts in one place',
    audience: 'staff' as const,
    expires: '2026-09-05',
    bullets: [
      '"Schedule Changes" (menu, top level) is now the one door: pick the day, tap Change on a block, and swap, shift, move rooms, cancel, or move a student — no more separate "Temporary Roster Changes" screen (its student picker lives on as the Students tab).',
      'Get there from wherever you are: "Change this day" on the calendar’s day panel, "Change" on any event card, or "Change today’s schedule" on Today.',
      'Cancelling from the calendar’s event editor now behaves like cancelling anywhere else: it’s revertible and can post the family banner. No more silent cancels.',
    ],
  },
  // Ready-made calendars (#calendar-bundles) + the private lessons feed.
  {
    id: '2026-08-22-lessons-calendar',
    date: '2026-08-22',
    title: 'Your lessons, on your phone calendar',
    audience: 'staff' as const,
    expires: '2026-09-05',
    bullets: [
      'Lessons → "Private lessons calendar" gives you one private link. Subscribe once and every scheduled lesson shows in your own calendar app — student, teacher and room.',
      'It stays current on its own: add a lesson at 2:15 and it is there the next time your calendar checks.',
      'Treat the link like a key. Anyone who has it can read every student\u2019s lesson schedule, so do not post it anywhere shared — and if it does get out, Reset link stops the old one immediately.',
    ],
  },
  // Only for orgs that actually have bundles — the bullets name NWSA's.
  ...((ORG.calendarBundles?.length ?? 0) > 0 ? [{
    id: '2026-08-21-ready-made-calendars',
    date: '2026-08-21',
    title: 'Ready-made calendars you can subscribe to instantly',
    audience: 'both' as const,
    expires: '2026-09-04',
    bullets: [
      'Three new school calendars are always ready — no waiting, no setup: Ensembles (no orchestras), Classes & school days, and Dance, Theatre & Visual Arts. Find them in any Subscribe window.',
      'They are built not to overlap, so you can subscribe to all three and still see each holiday only once.',
      'The Ensembles calendar keeps itself current: a new Jazz Combo joins it automatically the next time feeds refresh, and your subscription link never changes.',
      'Each string masterclass — Violin, Viola, Cello, Bass — already had its own calendar, with the room on every entry.',
    ],
  }] : []),
  {
    id: '2026-08-21-assignment-page',
    date: '2026-08-21',
    title: 'Assignments now open on their own page — and read the way they were written',
    audience: 'both',
    expires: '2026-09-04',
    bullets: [
      'An assignment in the list is now a short card — title, what kind it is, when it is due, and whose it is. Tap it to open the whole thing on its own page.',
      'On that page you get the full instructions, the music it is on, any files, and the video recorder — all together, so you can read the instructions while you record instead of switching screens.',
      'Formatting works properly now: bold, underline, bigger and smaller text, bullets and numbered steps, and your line breaks exactly where you put them. Text that used to show stray ** asterisks reads normally.',
      'Directors: the Description box has Bold, Underline, heading sizes, small print, and lists, plus a Preview button that shows exactly what students will see. You can also link a piece of music to an assignment — students tap through to grab their part and come back.',
    ],
  },
  {
    id: '2026-08-21-tap-anything',
    date: '2026-08-21',
    title: 'Tap anything on the Director side to edit it',
    audience: 'staff',
    expires: '2026-09-04',
    bullets: [
      'On Today, tapping a rehearsal, class, concert, or event opens it for editing — no hunting for the Edit button. Each ensemble on a card is its own chip that opens that ensemble\u2019s hub.',
      'Today\u2019s lessons open the student\u2019s temporary-change screen, and a coming-up assignment opens that assignment, not just the Assignments list.',
      'Same everywhere else: Who\u2019s Out headings open the ensemble and its time opens the rehearsal, logged lessons open the student, and a student\u2019s upcoming events and assignment results open their own editors. Ensemble hubs now have an Assignments button.',
    ],
  },
  {
    id: '2026-08-21-subscribe-custom-mix',
    date: '2026-08-21',
    title: 'Fixed: subscribing to a custom calendar mix',
    audience: 'both',
    expires: '2026-09-04',
    bullets: [
      'Picking several ensembles at once and subscribing used to end in "Validation failed" in Apple Calendar. That mix gets its own calendar file, and it was being handed out before the file existed.',
      'The subscribe window now checks first. If your mix is not built yet it says so, offers the ready-made calendars that cover the same events right now, and has a Check again button.',
      'Custom mixes are also built every hour instead of every four, so the wait is much shorter.',
      'If your iPhone or iPad warns about an "insecure connection", tap Continue — that is Apple trying the old address first. The link is https.',
    ],
  },
  // Shared/combined blocks (#shared-block). Combining two ensembles used to
  // mean creating one event per ensemble and hoping nobody read them as a
  // double-booking; now it is one event with a checkbox.
  {
    id: '2026-08-21-shared-blocks',
    date: '2026-08-21',
    title: 'Rehearsing two ensembles together is now one event',
    audience: 'both',
    expires: '2026-09-11',
    bullets: [
      'When a rehearsal has more than one ensemble on it, a new "They meet together" checkbox says they share the room \u2014 for two ensembles or for the whole department.',
      'Combined blocks say so everywhere: on the calendar, on your own schedule, and in subscribed calendar feeds, so nobody has to guess which room to walk into.',
      'The director\u2019s roster for a combined block lists everyone in the room once, even players who belong to two of the ensembles. Roll is still taken per ensemble.',
    ],
  },
  // Stale-client visibility (#stale-client). A phone running an older build
  // does not fail — it renders wrong rosters (a build predating `days` on
  // RosterOverride applies a standing rotation every day of its range and
  // drops the rotating student from both ensembles). Directors need to be
  // able to tell, from the phone, which build they are on.
  {
    id: '2026-08-21-app-version',
    date: '2026-08-21',
    title: 'The menu now shows which version of the Hub you\u2019re running',
    audience: 'staff',
    expires: '2026-09-04',
    bullets: [
      'Menu \u2192 "App version" shows the build this phone or tab is actually running, and checks for a newer one when you tap it.',
      'Worth a tap if a roster looks wrong: the installed app waits for you to tap Refresh before taking an update, so it can keep showing yesterday\u2019s data all day.',
      'Rotating students (Wind Ensemble/Camerata, Symphony/Jazz) are the ones this shows up on first \u2014 an out-of-date app drops them from both of their ensembles.',
    ],
  },
  // Absence email → Who's Out (#absence-email): parent/student "not going
  // to be there" emails feed into planned absences instead of being
  // manually entered. Off by default until soft-launched per
  // docs/ABSENCE-EMAIL.md; ships in advance so the section is recognizable
  // once it starts writing.
  {
    id: '2026-08-20-absence-email',
    date: '2026-08-20',
    title: 'Parent absence emails now feed Who’s Out',
    audience: 'staff',
    expires: '2026-09-03',
    bullets: [
      'A new local pipeline reads "not going to be there" emails from Mail.app and reports clear, single-student matches the same way the "Report a planned absence" button does.',
      'Anything unclear — no name found, more than one name, or an unclear date — shows under Who’s Out → "Absence email — needs a look" instead of guessing.',
      'Setup and the soft-launch dry run are in docs/ABSENCE-EMAIL.md.',
    ],
  },
  // Fixed: Class (Theory, etc.) events couldn't be saved at all — the Save
  // button silently disabled itself because Classes have no ensemble
  // attached by design. Directors need to know Cancel now works.
  {
    id: '2026-08-20-class-status-save-fix',
    date: '2026-08-20',
    title: 'Fixed: saving changes to a Class (Theory, etc.) event',
    audience: 'staff',
    expires: '2026-09-03',
    bullets: [
      'Editing a Class event — marking it Cancelled, changing the time, anything — now saves. It used to silently refuse to save because Classes don\'t have an ensemble attached.',
      'A cancelled class shows a "cancelled today" banner on the public calendar only on the day it happens — not before, not after.',
    ],
  },
  // Sign-ups (#signups): interest + paperwork + signature in one place, so a
  // director stops running collect-names → email-the-file → chase-the-file
  // by hand.
  {
    id: '2026-08-20-signups',
    date: '2026-08-20',
    title: 'Sign-ups: say yes and fill out the form in one place',
    audience: 'both',
    expires: '2026-09-03',
    bullets: [
      'When your director opens a sign-up — All-State auditions, a trip, anything — it shows up on the Hub home page and on your own schedule page.',
      'Tap it, find your name, confirm the grade you are in, answer whatever your director asked, and sign by typing your name. That is the whole thing.',
      'Directors: Sign-ups is a new section in the Director Panel. Aim one at an ensemble and, if you want, only its strings, winds, brass, or percussion.',
      'You get the names and grades in one tap to copy, a spreadsheet, printable signed forms you can save as a PDF, one email to everyone who signed up, and a list of who has not answered yet.',
    ],
  },
  // Appearance + iOS recording fixes. Deliberately says nothing about whether
  // a submission SENDS — that path is still being verified against the
  // Storage rules; only claims what these fixes actually restore.
  {
    id: '2026-08-20-scroll-and-ios-recording',
    date: '2026-08-20',
    title: 'Two fixes: scrolling colors and recording on iPhone/iPad',
    audience: 'both',
    expires: '2026-09-03',
    bullets: [
      'Scrolling quickly no longer flashes a dark background behind the page — the Hub stays in the appearance you picked.',
      'Recording a video assignment on an iPhone or iPad now plays back properly when you watch your take back before sending it.',
    ],
  },
  // Calendar subscribe + video submissions round (#subscribe-any-view,
  // #video-submissions): filter-view feeds, repertoire in calendar notes,
  // classes out of ensemble views, and a real record → watch → submit flow.
  {
    id: '2026-08-17-subscribe-any-view',
    date: '2026-08-17',
    title: 'Subscribe to any calendar view — and a fixed video submit',
    audience: 'both',
    expires: '2026-08-31',
    bullets: [
      'Subscribe now works for whatever the calendar is showing — any mix of ensembles and event types, not just one at a time. Pick the ensembles and categories you care about, subscribe once, and your phone calendar keeps itself up to date.',
      'Repertoire shows up in the notes of synced calendar events, including pieces linked from the Repertoire page.',
      'Filtering to an ensemble no longer mixes in academic classes; pick "Classes" in the type filter when you want them.',
      'Video assignments: the camera preview works, you can watch your take back before sending it, and there is a Submit button — nothing uploads until you press it.',
    ],
  },
  // Student page links were re-keyed on 2026-08-17 (#privacy: doc IDs no
  // longer expose school Student IDs), which reset saved schedules and
  // personal calendar subscriptions made before that date.
  {
    id: '2026-08-17-schedule-links-reset',
    date: '2026-08-17',
    title: 'Pick your schedule again (one-time reset)',
    audience: 'public',
    expires: '2026-08-31',
    bullets: [
      'We changed how student schedule pages are linked behind the scenes to better protect student information.',
      'If your saved schedule or a bookmarked link stopped working, open Find My Schedule and pick your name once — saving works the same as before.',
      'If you subscribed to a personal calendar feed, re-subscribe from your schedule page so it keeps updating.',
    ],
  },
  // Contact form + Messages inbox (#parent-messages) — only shown for orgs
  // with the feature enabled (NWSA ships with contactForm: false, so this
  // entry is invisible there until the director opts in).
  ...(ORG.features.contactForm ? [{
    id: '2026-08-15-parent-messages',
    date: '2026-08-15',
    title: 'Families can message the staff from the site',
    audience: 'both' as const,
    expires: '2026-08-29',
    bullets: [
      'New Contact Us page on the public site: name, email, topic, and message — no account needed.',
      'Staff see every message in the new Messages inbox (Library group), with an unread badge and one-tap email reply.',
      'Messages are only visible to staff.',
    ],
  }] : []),
  {
    id: '2026-08-20-ensemble-rotations',
    date: '2026-08-20',
    title: 'Rotating players now show the right ensemble each day',
    audience: 'both',
    expires: '2026-09-03',
    bullets: [
      'Students who split the week between two ensembles — Jazz and Symphony, or Wind Ensemble and Camerata — now see the correct one on each day of their schedule.',
      'Your subscribed calendar feed follows the same rotation, so phone calendars match the Hub.',
      'Rosters, Take Roll and Who\u2019s Out all use the day\u2019s actual line-up.',
    ],
  },
  {
    id: '2026-08-13-office-bulletin-roll',
    date: '2026-08-13',
    title: 'Office attendance on Take Roll',
    audience: 'staff',
    expires: '2026-08-27',
    bullets: [
      'The daily school Attendance Bulletin can mark music students Absent / Late / Excused with an Office badge (other departments are ignored).',
      'Your own taps still win. Ambiguous names show under Who’s Out for a quick check.',
      'Cloud ingest starts in dry-run; see docs/ATTENDANCE-BULLETIN.md to flip it on.',
    ],
  },
  {
    id: '2026-08-13-easter-eggs-batch2',
    date: '2026-08-13',
    title: 'Hidden musical delights (staff map)',
    audience: 'staff',
    expires: '2026-08-27',
    bullets: [
      'Students can find quiet easter eggs on the public site; this tip is only for directors so you know what is there.',
      'Text ribbons: first day of school, last day before break, Monday morning, Friday after 3, empty Who’s Out, subscribe footer, all-clear extra line, roster-of-one.',
      'One-time toasts: first Dark mode → “notturno”; first switch to ES → bilingual tip.',
      'Taps: hold Home hero (fermata), long-press empty calendar day, double-tap month title, pinch calendar, filter ens→type→ens→type, triple-tap ensemble title, 4× your name on My Schedule, double-tap a cancelled banner, 3× Announcements title (p/mf/ff), 5× DIRECTOR PANEL strip.',
    ],
  },
  {
    id: '2026-08-13-launch-flyer',
    date: '2026-08-13',
    title: 'Campus launch flyer ready to print',
    audience: 'staff',
    expires: '2026-08-27',
    bullets: [
      'Director → QR kit now opens with a bright one-page “Music Hub is here” flyer (logo, big QR, full URL).',
      'Or open hub-launch-flyer.html on the public site and tap Print flyer for a single letter page to post around campus.',
    ],
  },
  {
    id: '2026-08-13-choir-blocks',
    date: '2026-08-13',
    title: 'Choir block times are staggered from instrumental',
    audience: 'staff',
    expires: '2026-08-27',
    bullets: [
      'Choir Block 1 is 1:10–2:15 and Block 2 is 2:25–3:45, so bathroom breaks do not line up with instrumental.',
      'That clock applies to HS Choir, Vocal Lit, Vocal Forum, and Theory (9th and 10th).',
      'Instrumental ensembles and Jazz Theory / Music History stay on 1:10–2:25 and 2:30–3:45.',
    ],
  },
  {
    id: '2026-08-13-piece-picker-cross-ensemble',
    date: '2026-08-13',
    title: 'Any orchestra piece on any rehearsal',
    audience: 'staff',
    expires: '2026-08-27',
    bullets: [
      'When linking repertoire to a rehearsal or concert, that ensemble’s pieces still appear first.',
      'Search the piece field to add any other library piece (for example Nutcracker on a Camerata strings rehearsal).',
      'Cross-ensemble picks show the piece’s home ensemble name so you can tell where it lives in the library.',
    ],
  },
  {
    id: '2026-08-13-event-detail-clarity',
    date: '2026-08-13',
    title: 'Opening a rehearsal or class card stays focused',
    audience: 'staff',
    expires: '2026-08-27',
    bullets: [
      'Tap a rehearsal, class, or event card and you land on that item only: a clear “Rehearsal / Class / Event information” heading, then time, place, and notes.',
      'Site-wide schedule alerts and urgent notices stay on Home, Calendar, and each ensemble page — not stacked on every detail page.',
      'Alerts on those overview pages are grouped under Classes, ensemble, or Everyone, with Show all when a group is long.',
      'Linked repertoire on a rehearsal or concert lists each movement on its own line, so you can see exactly what is planned.',
      'Get directions only appears when the event has a full street address, not for campus room numbers.',
    ],
  },
  {
    id: '2026-08-14-roster-live-v2',
    date: '2026-08-14',
    title: 'Find your name and your schedule',
    audience: 'both',
    expires: '2026-08-28',
    bullets: [
      'Search your name on Home to open your personal schedule, including ensembles and theory class by grade.',
      'Ensemble pages list members. Public records show name, instrument, and grade; contact details stay on the director side.',
      'Parents can remember more than one student on a phone. Teachers (or anyone) can tap Find a different student, then Stop remembering on this device, to clear it.',
    ],
  },
  {
    id: '2026-08-14-public-calendar-window-v2',
    date: '2026-08-14',
    title: 'Public site loads the calendar in a window',
    audience: 'staff',
    expires: '2026-08-28',
    bullets: [
      'Every public page used to load the entire school year of rehearsals and classes, which ran the site out of its daily database allowance most mornings.',
      'Public pages now load about a week back and six weeks ahead. Paging to another month on the calendar loads that month on the spot, so nothing is lost.',
      'Concerts and school calendar dates still load for the whole year everywhere, so the Concerts page, repertoire links, and programs are unchanged.',
      'The director side is untouched: you still see the full year.',
      'Calendar subscription links (Add to Calendar) are working again. They went briefly dead this morning when the same allowance stopped the feed files from being built.',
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
];
