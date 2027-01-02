import type { CalendarBundle } from '../shared/calendarBundles';
import type { Term } from '../shared/concertCheckin';
import type { CommentRules, GradePlans } from '../shared/ensembleGrades';
import type { GradingPeriod } from '../shared/gradingPeriods';
import type { ReportLayout } from '../shared/interimReport';

/**
 * The grading surface of the org config (#gradebook). Split out of
 * `OrgConfig` only for readability — it is one optional field there.
 */
export interface OrgGrading {
  /** The district's grading periods, in order. */
  periods: GradingPeriod[];
  /**
   * Weighted plans. `default` answers for any group without its own, which
   * is the reason existing ensembles need no migration; `byGroupKey` holds a
   * course that grades differently, keyed by ensemble id or by the pseudo-id
   * of a non-ensemble report such as `applied`. An entry present but EMPTY means
   * grading is deliberately off for that group and must never be
   * re-defaulted (the `Assignment.rubric` three-state rule). `college` is
   * every college table's plan; `default` when absent. These are the STANDING
   * plans: a period with its own `plans` uses those instead (`planFor()`).
   */
  plans: GradePlans;
  /** When the district requires a written reason alongside a grade. */
  commentRules: CommentRules;
  /** The district's comment code list: code → what it means. */
  commentCodes: Record<string, string>;
  /**
   * The teacher of record's standing request, shown at the top of the
   * Gradebook. It is the same list every period and it is the specification
   * this screen is built against, so it belongs in front of the person filling
   * the screen in rather than in a commit message.
   */
  instructions?: { title: string; items: string[]; note?: string };
  /** The standing wording of the submission email. */
  email: { recipientName: string; subjectSuffix: string; intro: string };
  /** The tables that email carries, in the order they appear in it. */
  reports: ReportLayout[];
}

/**
 * One color on the "Colors & background" sheet (#look). `color` is #rrggbb.
 * `neon`, when set, replaces the automatic white/ink: every word AND icon on
 * that surface takes this color and glows.
 */
export interface LookSwatch { id: string; color: string; neon?: string; label: { en: string; es: string } }
/** A page-background tint: one #rrggbb per theme. */
export interface LookTint { id: string; light: string; dark: string; label: { en: string; es: string } }
/**
 * A seasonal look (#seasons, src/shared/seasons.ts): a matched top bar, menu,
 * page tint and pattern, shown to everyone from `from` to `to` ('MM-DD',
 * 'easter' or 'thanksgiving'). `pattern` names a drawing in seasons.css.
 */
export interface LookSeason {
  id: string;
  label: { en: string; es: string };
  icon: string;
  from: string;
  to: string;
  header: { color: string; neon?: string };
  side: { color: string; neon?: string };
  light: string;
  dark: string;
  pattern: string;
}

/** One theme of the Hub 2.0 system palette (#hub2-look). Every value #rrggbb. */
export interface Hub2Palette {
  bg: string;
  surface: string;
  ink: string;
  muted: string;
  line: string;
  accent: string;
  /** Light only; dark keeps the light value (the stock dark site never re-tinted it). */
  plum?: string;
  sun?: string;
  /** A teal FILL under white text. Dark needs its own: the dark accent is a
   *  light teal for teal TEXT on a dark page, and white on it fails AA. */
  accentFill?: string;
  /** Plum as TEXT (a selected tab). Dark needs a lighter one than the fill. */
  plumText?: string;
  /** Text on a sun chip. Light only; the chip is sun in both themes. */
  sunInk?: string;
}

/**
 * The glass layer (#glass). The numbers, and only the numbers: every COLOUR in
 * src/shared/hub2Glass.css is mixed from the palette above, so an org re-tints
 * the glass by changing its accent and never by editing a stylesheet.
 *
 * The director chose Full glass with Dissolved edges from
 * docs/design/glass-sample.html on 2026-11-07; those are the values below and
 * the one combination the app ships. The sample keeps the other eight for
 * comparison.
 *
 * ONE WORD TURNS IT OFF: `chromeBlur` and `heroBlur` at "0px" leave the look
 * with solid panels and no blur anywhere, which is also what
 * `prefers-reduced-transparency: reduce` and a browser without
 * `backdrop-filter` get.
 *
 * ONE CLOCK FOR ALL THE LOOK'S MOTION (#hub2-motion): the page dissolve's
 * duration, peak and hold live here and nowhere else in the look; its curve
 * is the one LAW in src/shared/hub2Dissolve.ts. `dissolveMs: 0` turns the
 * dissolve off and pages simply change.
 */
export interface Hub2Glass {
  /** Blur behind the header, the rail, the tab bar, drawers and sheets. */
  chromeBlur: string;
  /** Blur behind a page's one hero card. Lower than the chrome: it sits over content. */
  heroBlur: string;
  /** Blur behind an ORDINARY card or row. Lowest of the three, and there are
   *  dozens of them on a page: this is the one that costs real compositing on
   *  an older phone, so it is the first to turn down to "0px". */
  panelBlur: string;
  /** Blur behind the floating bottom bars. The heaviest: it is what keeps the
   *  tab labels readable over whatever scrolls under them. */
  barBlur: string;
  /** How long the field's light takes to drift across the page once. */
  fieldDrift: string;
  /** The specular sweep across the brand mark. Long and slow, or it is a distraction. */
  logoShine: string;
  /** The page dissolve, start to finish (the director picked 1600, "slow"). */
  dissolveMs: number;
  /** How far out of focus a page goes at the dissolve's peak. */
  dissolveBlur: string;
  /** The longest the dissolve waits at its peak for a page still loading. */
  dissolveHoldMs: number;
}

/**
 * The Hub 2.0 look (#hub2-look, src/shared/hub2Preview.ts). Applied ONLY while
 * the owner's on-device preview is on, as CSS custom properties under
 * `:root[data-hub2="on"]`. Absent = the preview shows the stock look.
 */
export interface Hub2Look {
  /** "Studio Bright" — the system everywhere. */
  light: Hub2Palette;
  dark: Hub2Palette;
  radius: { card: string; row: string };
  shadow: string;
  /** "Concert Hall" — the serif on concert, event and program titles only. */
  concertHall: { gold: string };
  /** "Spotlight" — concert night only (the Tonight card and check-in).
   *  `muted`: secondary text on the stage (the player page's concert card). */
  spotlight: { bg: string; surface: string; ink: string; gold: string; tealGlow: string; plumGlow: string; muted?: string };
  /** The glass field's own drawing, a CSS background per theme, for an org
   *  that draws it differently from hub2Glass.css's lobes (AISO's wine field,
   *  Grant 2026-12-11). Read by src/shared/personnelLook.css only. */
  field?: { light: string; dark: string };
  /** CSS font-family stacks. The first family of each must be self-hosted in src/shared/hub2Fonts.ts. */
  fonts: { body: string; title: string; spotlightDisplay: string; spotlightBody: string };
  /** The glass layer and the page morph. Absent = the look with no glass. */
  glass?: Hub2Glass;
  /**
   * The look for EVERY visitor, not only the owner's on-device preview.
   * Written into index.html's boot script at build time (org-statics in
   * vite.config.ts) and read by hub2PreviewOn(). Absent or false = preview
   * only. NWSA's date for it is Sun Dec 17, 2026.
   */
  forEveryone?: boolean;
  /**
   * YYYY-MM-DD in the org's timezone. On or after this date the build sets
   * forEveryone itself (vite.config.ts), so the hourly deploy cron flips the
   * look with no merge. Leave `forEveryone` false until then.
   */
  forEveryoneFrom?: string;
}

/**
 * Org config — the white-label surface (#org-config). One JSON file per
 * organization lives in config/orgs/; vite.config.ts picks one by the
 * VITE_ORG env var (default: nwsa) and injects it into the bundle as the
 * __ORG_CONFIG__ global, so only the selected org's strings ever ship.
 *
 * Adding a field: extend this interface AND every file in config/orgs/ —
 * there is no partial/default merging, a missing key is a build-time hole.
 */
export interface OrgConfig {
  /** Stable lowercase id ('nwsa', 'asyo') — used in file/UID-ish contexts. */
  orgId: string;
  /** Full app name — "NWSA Music Hub". Sign-in screens, PWA toast, Drive folder. */
  appName: string;
  /** Short brand wordmark — "NWSA Music". Public header, icon labels. */
  brandName: string;
  /** Abbreviation — "NWSA". Spanish copy, alt text, compact labels. */
  orgShortName: string;
  /** The organization's full legal/public name. */
  orgFullName: string;
  /** GitHub Pages base path, with both slashes: '/nwsa-music-hub/'. */
  basePath: string;
  /** Canonical deployed URL (QR posters, welcome banner). */
  publicUrl: string;
  /** publicUrl without scheme, as printed ("type this in") on posters. */
  publicUrlDisplay: string;
  /** IANA timezone for ICS feeds (X-WR-TIMEZONE). */
  timezone: string;
  /** Support/contact email shown in error messages and the Start guide. */
  contactEmail: string;
  /** Staff Import Calendar (ICS) screen: which calendars a director usually
   *  imports, leading the line on where to find a calendar's address
   *  ("School calendars"). Absent = "A Google calendar". */
  icsImportSource?: string;
  /** Personnel orgs: who players phone on the day of a call, shown on the
   *  player page's call card as a tap-to-call link. Absent = no number. */
  dayOfPhone?: { name: string; phone: string };
  /** Personnel orgs: the pay methods the Personnel screens offer (`PayMethod`
   *  ids from src/director/types.ts), in order. Absent = every method. A
   *  method already stored on a player or a payment still shows as itself
   *  (payMethodChoices in src/director/personnel/contractMoney.ts). */
  payMethods?: string[];
  /** Personnel orgs: the Google account a linked personnel sheet is shared
   *  with as an Editor, the one the Cloud Functions run as and call the Sheets
   *  API with (functions/src/sheetPush.ts). Shown with a Copy button in "Link
   *  the personnel sheet". An address, not a secret. Absent = the help names
   *  the account without its address. */
  sheetShareWith?: string;
  /** Last day of the school term/year (YYYY-MM-DD) — the default end date for
   *  standing weekly rotations. Optional: when absent, the rotation form
   *  requires the director to type an end date. */
  termEnd?: string;
  /** Where Venue address suggestions lean (#venue-search): the org's home
   *  area, as a circle Google Places biases toward (radius at most 50000 m).
   *  A bias, not a fence: a tour venue in another state still turns up. */
  placesBias?: { lat: number; lng: number; radiusMeters: number };
  /** Logo/mark filenames under public/. */
  logoFile: string;
  markFile: string;
  /**
   * Browser-tab favicon filename under public/ — index.html's <link
   * rel="icon"> href AND type are both rewritten from this (type inferred
   * from the extension in vite.config.ts's orgStatics plugin). NWSA keeps
   * the existing shared 'favicon.svg'; other orgs point at their own file.
   */
  faviconFile: string;
  /**
   * PWA install-prompt / home-screen icon filenames under public/ —
   * public/manifest.json's `icons` entries and index.html's apple-touch-icon
   * link are both rewritten from these (vite.config.ts's orgStatics
   * plugin, by literal filename substring replacement against the NWSA
   * manifest since none of the five filenames overlaps another). NWSA keeps
   * the existing shared files; other orgs point at their own. `maskable192`
   * and `maskable512` must keep their artwork inside the safe-zone circle
   * (content within ~65-70% of the canvas) — Android crops anything
   * outside it, unlike the `icon192`/`icon512` "any"-purpose entries.
   */
  icons: {
    icon192: string;
    icon512: string;
    maskable192: string;
    maskable512: string;
    svg: string;
    appleTouchIcon: string;
  };
  /**
   * Every org-specific file under public/ that belongs to THIS org (logos,
   * printed collateral, campus map). At build time, other orgs' listed
   * assets are pruned from dist so one org's build never ships or precaches
   * another org's files.
   */
  assets: string[];
  /**
   * More of this org's files under public/, pruned from other orgs' dist
   * exactly like `assets`, but read by the build only and left out of the
   * injected config (vite.config.ts), so listing a file here moves no hash
   * in this org's own build.
   */
  buildOnlyAssets?: string[];
  /**
   * Personnel orgs: pictures under the player's phone steps
   * (member/InstallCoach.tsx), a step id to a file under public/. List each
   * file in `buildOnlyAssets` too, so no other org ships it; `*-phone-step-*`
   * files stay out of the precache (vite.config.ts). A step with no picture
   * shows its words alone. Absent = no pictures.
   */
  phonePictures?: Record<string, string>;
  /** PWA/browser theme color (index.html meta + manifest). */
  themeColor: string;
  /**
   * CSS custom-property overrides applied via an injected <style> tag —
   * `brand` under `:root`, `brandDark` under `:root[data-pub-theme='dark']`
   * (matching the dark-token block in src/public/uiUpdates.css). Empty
   * objects inject nothing, keeping the NWSA build untouched. Any CSS
   * variable name can go here, including `--org-font` (see `fonts` below)
   * and the `-deep`/`-light` gradient-stop variants read by public.css /
   * director.css / welcomeHub.css.
   */
  brand: Record<string, string>;
  brandDark: Record<string, string>;
  /**
   * Self-hosted @font-face files under public/ for a custom body font —
   * applyBrand() emits the @font-face rules from this list. Empty for NWSA
   * (system font stack only, via base.css's literal fallback). Pair with a
   * `--org-font` entry in `brand` naming the same family plus a fallback
   * stack, e.g. `"'Poppins', 'Segoe UI', system-ui, sans-serif"`.
   */
  fonts: { family: string; weight: number; file: string }[];
  features: {
    /** The /map page (hardcoded MDC Wolfson campus) — NWSA-only. */
    campusMap: boolean;
    /** ScheduleView's "seed 2026-27 NWSA/MDCPS calendar" buttons — NWSA-only. */
    calendarSeed: boolean;
    /** The reader's grand piano is a recording (#reader-piano-grand): the org ships `public/piano/` and asks for it. */
    recordedPiano?: boolean;
    /** Public parent→admin contact form + director Messages inbox. */
    contactForm: boolean;
    /**
     * The /absence report form (leaving early w/ office note, full-day
     * absence, parent sign-out). A K-12 school-day bureaucracy model — it
     * assumes the student is being released from a normal school day, which
     * is why this is a toggle rather than universal: an evening/weekend
     * youth-orchestra org has no "office" to get a slip from.
     */
    absenceReport: boolean;
    /**
     * Paid-roster mode: `Musician`/`Contract` records instead of the
     * `Student`/`Guardian` model, and the personnel + contracts surfaces
     * built on them. TRUE for adult professional and semi-professional
     * orgs (AS); FALSE for school and youth orgs (NWSA, ASYO), whose
     * rosters are minors with guardians.
     *
     * This flag is a PRIVACY boundary as much as a UI one. The two roster
     * models carry different sensitivity classes — student PII and
     * guardian contacts on one side, pay rates and tax status on the
     * other — and Firestore rules gate them separately. Never render a
     * personnel surface in an org with this false.
     */
    personnel: boolean;
    /**
     * The reader add-on (#reader-addon, docs/reader-addon.md): marks, shared
     * layers and the part reader on the player page. "on"; "read-only" (a
     * lapsed orchestra: parts and kept marks show, nothing new is written,
     * in the app and in the generated rules); "off" or missing: no reader
     * code ships, and a part is handed over as a file. Needs `personnel`.
     * The bundle reads it only as the bare `__ORG_READER__` define.
     */
    reader?: 'on' | 'read-only' | 'off';
    /**
     * YouTube in the reader (#reader-youtube): search through the org's own
     * `youtubeSearch` function, and a small video window over the page. Needs
     * the reader, and the secret YOUTUBE_API_KEY in the org's Google project
     * BEFORE its functions are next deployed. TRUE for AISO only. The bundle
     * reads it only as the bare `__ORG_YOUTUBE__` define; it also opens the
     * page policy to YouTube's player and pictures (vite.config.ts).
     */
    youtube?: boolean;
    /**
     * The standalone reader (docs/fair-copy/reader-standalone.md): this build
     * is the reader alone, for one person with no orchestra. Every address
     * opens the reader's own home (src/reader/ReaderApp.tsx), and none of an
     * orchestra's pages. Needs `personnel` and a reader that is not off.
     * TRUE for the `reader` org only. The bundle reads it only as the bare
     * `__ORG_STANDALONE__` define, so it folds out of every other build.
     */
    standalone?: boolean;
    /**
     * The Spanish banner drafter (#banner-drafter): a "Spanish" box and a
     * "Draft Spanish" button under the change note in the Event form and in
     * Change a Day's review sheet. The draft comes from the
     * `draftChangeNoteEs` Cloud Function, which needs the ANTHROPIC_API_KEY
     * secret and is not deployed until someone turns this on
     * (docs/banner-drafter.md). FALSE everywhere today: with it off nothing
     * renders and no write carries a Spanish note.
     */
    bannerDrafter: boolean;
    /**
     * This deployment has the server step that confirms each listed person's
     * Google account (#google-binding, the `bindGoogle` Cloud Function).
     * TRUE for NWSA only. The demo projects have no Cloud Functions, so with
     * this false their Hub never offers "Confirm now": it could only fail.
     */
    googleConfirm: boolean;
    /**
     * Write to players can send later (#send-later): the `memberMailScheduled`
     * function sends each message at its time. That is a scheduled function,
     * and a functions deploy with one in it FAILS EVERY FUNCTION unless Cloud
     * Scheduler is on in the project and the deploying account may use it
     * (#385, 2026-12-14). So it stays false until both are true. Off: the
     * function is not exported and Write to players offers no Later.
     * Announcements send later and come down on time with this off.
     */
    sendLater?: boolean;
    /**
     * Email-and-password staff sign-in beside Google (#password-sign-in).
     * FALSE everywhere today: with it off the sign-in screen and the
     * Directors screen are exactly as they were, and the `passwordSetup`
     * Cloud Function (which bundles this file for NWSA) answers nothing.
     * Turning it on is the last step of docs/password-sign-in.md. The rules
     * do not depend on this flag: they honour a password only for the
     * account the server bound to a listed person, whatever it says.
     */
    passwordSignIn: boolean;
  };
  /** Printed concert program (src/public/PublicProgram.tsx). */
  program: {
    missionStatement: string;
    wordmarkMain: string;
    wordmarkSub: string;
    /** Footer credit line under the wordmark ("New World School of the Arts / Music Division"). */
    footerLine1: string;
    footerLine2: string;
    /** Cover-page leadership list; empty array renders nothing. */
    leadership: { name: string; title: string }[];
    /** Partner-institutions line under the mission; empty renders nothing. */
    partners: string;
  };
  /** Vanity short links (see src/shared/vanity.ts). */
  vanitySlugs: { slug: string; match: string[] }[];
  /**
   * Curated always-built calendars (`feeds/bundle-<slug>.ics`). Unlike the
   * hash-addressed filter views, a bundle's ADDRESS is fixed while its
   * membership is resolved fresh each build — which is how "every ensemble
   * that isn't an orchestra" can pick up a Jazz Combo created next term
   * without anyone re-subscribing. Shape: src/shared/calendarBundles.ts.
   * Optional: an org with none simply builds no bundle feeds.
   */
  calendarBundles?: CalendarBundle[];
  /**
   * The school's semesters (#concert-checkin). Concert-attendance counts are
   * per semester — a student owes so many required concerts in the fall and a
   * fresh number in the spring — so the Hub needs to know where one term ends
   * and the next begins. A date in no term (summer) simply counts toward
   * nothing. Optional: an org with none tracks no terms.
   */
  terms?: Term[];
  /**
   * The public site's "Colors & background" choices (#look) — a CURATED
   * palette, never a free color picker, so a student can make the site theirs
   * without leaving the brand. Saved per device (src/public/look.ts). Absent
   * = the feature is off and the menu item never renders.
   *
   * `header` colors carry white text (the wordmark and header controls are
   * white by design), so they must all be dark; `sidebar` colors may be light
   * or dark — the text flips automatically. `background` tints give a color
   * for each theme. `look.selfcheck.ts` pins the contrast of every entry.
   * An org with `brand` overrides would need applyBrand() to cover the
   * sidebar subtree too before turning this on.
   */
  personalize?: {
    header: LookSwatch[];
    sidebar: LookSwatch[];
    background: LookTint[];
    /** In priority order: the first whose window holds today wins. */
    seasons?: LookSeason[];
  };
  /**
   * Grading periods, the weighted plan, the district's comment codes, and the
   * report layouts the teacher of record is emailed (#gradebook).
   *
   * Optional: an org that does not report grades through the Hub simply has
   * none, and the Gradebook screen hides itself rather than showing an empty
   * shell. Everything here is district- or org-specific by definition — the
   * comment codes are MDCPS's list, the column headings are what those
   * particular course sections ask for — which is exactly why none of it is
   * spelled out in `src/`.
   */
  grading?: OrgGrading;
  /**
   * The Hub 2.0 look (#hub2-look), behind the owner-only on-device preview.
   * Optional: an org without it previews the stock look.
   */
  hub2?: Hub2Look;
  /**
   * Concert check-in station defaults (#concert-checkin). Per-event switches
   * on the event itself override these field by field; the accepted email
   * domains are site-wide and live only here and in the staff-editable
   * settings/concertAttendance doc, never hardcoded in src/.
   */
  checkin?: {
    /** Domains a student email may end in, without the '@'. */
    emailDomains: string[];
    /**
     * Domains allowed through the COLLEGE DOOR — the check-in path for a
     * student who is not on the roster yet and types their own name. Absent
     * or empty means the org has no such door, which is every org but NWSA.
     * Never the same list as `emailDomains`: see the long note on
     * `guestEmailDomains` in src/shared/concertCheckin.ts.
     */
    guestEmailDomains?: string[];
    /**
     * The Cloud Storage bucket check-in photos are written to, named
     * explicitly rather than left to the Admin SDK's default. A project
     * created before the `.firebasestorage.app` naming still reports
     * `<project>.appspot.com` in FIREBASE_CONFIG, and a function writing to a
     * bucket that does not exist fails at the worst possible moment — mid
     * concert, with a line at the door. Not a secret: the same name is in the
     * client bundle as VITE_FIREBASE_STORAGE_BUCKET.
     */
    storageBucket?: string;
    opensMinutesBefore?: number;
    closesMinutesAfter?: number;
  };
  /** Fallback allowlist used ONLY when the directors read itself fails (AuthGate). */
  breakGlassEmails: string[];
  /**
   * ICS identity strings. NWSA values are frozen contracts — existing
   * subscribers' UIDs must never change (scripts/generate-feeds.mjs reads
   * the same JSON at deploy time, keeping page and feed output in lockstep).
   */
  ics: {
    /** Feed PRODID — '-//NWSA Music//ggmuze//EN'. */
    prodId: string;
    /** Feed UID domain — 'ggmuze.nwsa' (UID:<eventId>@<uidDomain>). */
    uidDomain: string;
    /** Calendar-name prefix — 'NWSA' ("NWSA · All events"). */
    namePrefix: string;
    /** X-WR-CALDESC for the all-events feed. */
    allDesc: string;
    /** "— NWSA Music" suffix brand in per-ensemble/per-student names. */
    brand: string;
    /** PRODID for single-event .ics downloads (AddToCalendar). */
    fileProdId: string;
    /** UID domain for single-event downloads — 'nwsa-music-hub'. */
    fileUidDomain: string;
  };
  /** public/manifest.json fields rewritten at build time. */
  manifest: {
    name: string;
    shortName: string;
    description: string;
  };
}
