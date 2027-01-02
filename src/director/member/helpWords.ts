/**
 * The words that help a player find their way (#tech-averse, Dec 2026). Grant:
 * some players are unsure of the technology and some reject it outright. The
 * measure: a 75-year-old violinist who has never installed an app gets from
 * the invitation to their first part without help.
 *
 * Every sentence here must stay true of the page: a step names something the
 * page has (a section's heading id, or the Aa button), and "nothing is sent
 * or signed until you tap a button that says so" holds because Messages and
 * Requests send on Send, a contract signs on "Accept and sign", and Sign out
 * asks first.
 * playerHelp.selfcheck.ts pins the words and the ids.
 *
 * Zero imports, so the self-check loads it under plain Node.
 */

/** Bare, so a build without YouTube in the reader has no word of it; typeof, for the checks plain Node runs. */
declare const __ORG_YOUTUBE__: boolean;
const YOUTUBE = typeof __ORG_YOUTUBE__ !== 'undefined' && __ORG_YOUTUBE__ ? 'Tap Find on YouTube there to look for a video of the piece and play it beside your music. ' : '';

/** One stop on "Show me around". `target`: a selector for what it points at (a section's heading, or the Aa button). */
export interface TourStep { title: string; text: string; target: string }

export const TOUR_STEPS: readonly TourStep[] = [
  {
    title: 'Your next rehearsal',
    target: '#m-next',
    text: 'Near the top of the page, under any announcements from the office: when and where you rehearse next, the call time, what to wear, the music you will rehearse, and who to phone if you are running late. Your concerts are under Coming up.',
  },
  {
    title: 'Your music',
    target: '#m-parts',
    text: `Under My parts, each concert lists its pieces in concert order. Tap Open all my music at the top to read them all in one book, or tap a piece to see your part for it. Tap the right side of the page to turn it, the left side to go back. A part you have opened stays on this device, so it opens with no internet. With your music open, tap the note sign at the bottom to add your own recordings of a piece and play them. One the orchestra shares with your part is there too, marked From the orchestra. ${YOUTUBE}Tap the microphone there, then the red button, to record yourself: it counts 3, 2, 1, then you play. What you record stays on this device only, and signing out deletes it, after a warning. To keep one, tap the three dots beside it, then Share.`,
  },
  {
    title: 'Your contract and pay',
    target: '#m-pay',
    text: 'Read your contract here and sign it. You can also see what you have been paid, and when.',
  },
  {
    title: 'Questions for the office',
    target: '#m-office',
    text: 'Write to the office in Messages. A person reads every message. Their answer shows here, so come back and look. The Hub does not email you every time.',
  },
  {
    title: 'Bigger words',
    target: '.dir-member-aa',
    text: 'Tap Aa at the top of the page to make the words bigger. This device remembers your choice.',
  },
];

/** The last word of the tour: reassurance, and where to find it again. */
export const TOUR_DONE = 'That is everything. Nothing is sent or signed until you tap a button that says so. To see this again, tap Help in the menu. If you do not see it there, tap More.';

/** The first-visit greeting, before the tour. */
export const welcomeLine = (first: string): string =>
  `Welcome${first ? `, ${first}` : ''}. This is your own page for your calls, your music and your contract.`;

/** Where to turn when stuck: a person, always. */
export const A_PERSON = 'A person reads every message.';

/** For a player who would rather not use the Hub at all. */
export const PAPER_LINE = 'Would you rather have paper? Tell the office. They can print your music, your calls and your contract for you.';

/** After the password is saved in this tab: the password is already in the box. */
export const PASSWORD_SAVED = 'Your password is saved. Step 2 of 2: tap Sign in.';
/** After a reload, the box is empty again. */
export const PASSWORD_SET_RELOADED = 'Your password is set. Type it below and tap Sign in.';
