---
paths:
  - "src/director/office/**"
  - "functions/src/memberMail*.ts"
  - "functions/src/memberMessages.ts"
  - "functions/src/memberPush.ts"
  - "functions/src/announcementPush.ts"
  - "functions/src/officePush.ts"
  - "functions/src/rosterReach.ts"
  - "src/shared/postAudience.ts"
  - "src/director/announcements/**"
---

# AISO messages to players

Moved word for word from the root `CLAUDE.md` on 2026-12-20 (#claude-md-split). This file loads when a session reads or edits a file matching `paths:` above. Put new invariants for this area here, not in the root file.

## Messages to players (Nov 2026, #messages, personnel orgs)

"Accountable messages, no chat room." Three things, all personnel-org only
(the school's rules, functions bundle and dist are unchanged):

- **Nobody is emailed without a tick** (#email-opt-in; Grant, 2026-12-31:
  "no more announcements automatically send emails ... it is a box check ...
  that has to be done physically instead of automatically. Same for
  messages"). One boolean, `email`, on a `memberMailQueue` request, a thread
  message and a `memberRequests` doc; the functions send only when
  `asksEmail()` (`memberMail.ts`) finds exactly `true`. The boxes
  (`office/EmailTick.tsx`, and `AnnounceEmail.tsx` for a post) start off
  every time, go off after a send, and are kept in NO draft. A message's
  email is `buildNudgeMail()`: a link, no text and no subject. Fail toward no
  email: an app copy from before the box writes no `email`, so its thread
  messages and requests email nobody, its broadcasts and posts' emails are
  refused with `OLD_COPY_WORDS` (its screen had promised an email), and a
  message it had already scheduled goes on the Hub only. Not covered, on
  purpose: contract emails, invitations, sign-in links (they are not
  messages), and phone alerts (they are not emails). ONE player's record
  emails with no tick: a sick notice (#sick-notice, below). A new path that mails
  about a message asks `asksEmail()` first. Pinned in
  `memberMail.selfcheck.ts`, `officeCore.selfcheck.ts`, `drafts.selfcheck.ts`
  and both proofs below.
- **Tracked broadcasts.** Owner/Director write to everyone, a section or one
  player (Messages → Write to players). The press writes a REQUEST to
  `memberMailQueue` (subject, body, audience, `byEmail` bound to the token; no
  address anywhere in it). `memberMailSend` (functions/src/memberMessages.ts,
  pure logic in `memberMail.ts`) re-checks it, reads recipients from the
  stored roster (`personnel` + `personnelContacts`: Contracted players for
  everyone/section, a SubList player only when named, never Inactive), and
  writes the message (`broadcastText()`) in every chosen player's own thread
  at `threads/<id>/messages/<queueId>`, email address or not, tagged
  `broadcastId` (server only: the rules refuse it from a client). With the
  box ticked it also writes ONE ping, `mail/<queueId>_<personnelId>`, per
  person. The request's status, the
  thread lines and the rows go in ONE batch before any mail, so it reaches every
  chosen player or none, and a retry finds them and sends nothing twice. A
  ticked ping also goes to a player with no sign-in yet, on purpose: the form
  says how many cannot read it, and the tick is the sender's. One row per
  player under `memberMailQueue/<id>/to/` (hub / queued / no-address /
  shared). `memberMailStatus` carries the extension's verdict
  onto that row (sent / failed + a plain reason), exactly as the school's
  `mailStatusWriteback` does for grades; the school's is NOT reused or
  edited. The Sent list reads those rows. Caps: subject 150, body 5000, 200
  recipients a request, 300 mails per UTC day (`memberMailCaps/<day>`; over
  the cap emails NOBODY, never half a roster: the message is still on the Hub
  and `reason` says so),
  `expireAt` 30 days on `mail`, 90 on the queue and its rows. Merge field:
  `{name}` only. `mail` stays denied to every client.
  A broadcast's last line says who it went to (`audienceLine()` in
  `functions/src/memberMail.ts`): all contracted players, the section by
  name, or the call by `contractLabel()`. None on a message to one player.
  Never merged. Pinned in `memberMail.selfcheck.ts`.
  **It is no turn in the conversation.** `officeMessageSent` moves the
  thread's `broadcastAt` and leaves `lastAt`/`lastFrom`/`lastText`, so a
  message to everyone never hides a player's message the office has not read.
  A thread that holds nothing else gets both, equal (`onlyBroadcasts()`).
  `memberUnread()` and `readStamp()` count `broadcastAt` too.
- **A message sent for the office shows as sent wherever the office looks**
  (#sent-shows; Grant, 2027-01-01: "Just because you send them doesn't mean
  that they shouldn't show up as sent from me on the Hub"). Two messages
  Claude had sent were under Sent, reading "On the Hub 4" with no sender, and
  nowhere in Conversations, which opens first. `inboxRows()` in `officeCore.ts` now
  puts every message that went out in Conversations as ONE row at its time
  (a tap opens it in Sent), and lists a player who has only been sent such
  messages after the conversations. It raises no unread count. Sent says "From
  you" or the address, and to whom. "Sent" is on the player's page, "Emailed"
  is the email. A list that fails to load says so and tries again
  (`watchCollection`), never "Nothing sent yet". Pinned in
  `officeCore.selfcheck.ts`.
- **A message Claude sends for Grant is a `memberMailQueue` request**, the
  same one Write to players makes: `byEmail` Grant's own staff address, `subject`,
  `body`, `audience` (with `section`, `personnelId` or `eventId`), `email:
  false` unless Grant asked for the email, `queuedAt`. NEVER written straight into
  `threads` or `mail`: those are not on the Sent list, and no function counts
  them. Check it with `parseRequest()` and `planRecipients()`
  (`functions/src/memberMail.ts`) first, then read back `status` and `counts`.
  One fixed id per message, so a second run cannot send it twice.
- **The mail count** (#332). Write to players shows "N of 175 emails
  left today" once the box is ticked.
  `useMailLeft()` in `src/director/office/useOffice.ts` reads
  `memberMailCaps/<UTC day>` live and moves to the new day at UTC midnight and
  when the tab comes back into view; `mailCapDay()` (equal to the function's
  `capDay`) and `mailLeft()` are in `officeCore.ts`. Send stays off when a
  ticked message needs more emails than are left, and stays allowed while the count
  is unknown (the function refuses over the cap). The read is AISO only
  (`scripts/gate-rules.mjs` substitution 9), owner or director (Admin on
  AISO), with no client write; the school's rules have no `memberMailCaps`
  clause. Pinned in `officeCore.selfcheck.ts` and
  `messages-rules.emulator-check.mjs`.
- **An announcement can also be emailed** (#announce-email; Grant,
  2026-12-19). The announcement form's "Also email everyone"
  (`announcements/AnnounceEmail.tsx`, lazy, personnel only) is a request in the
  Write to players queue and nothing else: `announcementMail()` in `officeCore.ts`
  makes `{ audience: 'all', subject, body, postId, email: true }` (`postId`:
  email only, the post's own words, never a thread line; title; the post's rich text as
  plain text through `richTextToPlain`, cut to `BODY_MAX`; a link to
  `/announcements#ann-<id>`), sent by `useBroadcasts().send` after the post
  saved and has its id, so the same queue, function, daily count and Sent
  list. A question first (`sendQuestion()`, with the time for a later one;
  Write's own is `messageQuestion()`) and the same tax
  number refusal (which stops the Post as well). Over the day's count, Post
  posts without the email. It is the third row of the form's When block
  (#send-later). Offered only to `runsTheOffice()`, and only for a post
  shown to Everyone (no broadcast audience matches one group). A post set to
  go up later emails at its post time (Grant, 2026-12-20): the request
  carries `sendAt` (the minute sweep sends it, #send-later) and the fixed id
  `postMailId(post, time)`, so the form finds it again. Opening the post
  finds it and says one is waiting, with the box NOT ticked; Save cancels it,
  and writes it afresh (new time or words) only if the box is ticked again,
  and writes nothing new if the cancel failed (the sweep took it; a cancel
  that may have failed says so in the save tray, and a save made before the
  lookup answered waits for it); Delete and
  Archive cancel it. Only the form does this, so a post made with the box
  must be changed there. The draft never keeps the box. The form's hooks for it
  are build-time conditional (`__ORG_PERSONNEL__ ? useState(...) :
  undefined`), so the school's dist stays byte-identical. Pinned in
  `officeCore.selfcheck.ts` and `drafts.selfcheck.ts`.
- **Office threads.** ONE `threads/<personnelId>` per player, shared by all
  Owner/Directors (the Requests pattern: one inbox, not one per staff
  member). A player reads and writes only their own (`isMemberOf(pid)`: their
  honoured member entry's `personnelId`, never the request's). Messages are
  append-only (no edit, no delete), text ≤ 2000, `at` within -1 day/+10
  minutes of the server clock. The thread doc is the function's summary
  (`officeMessageSent`: last message, who wrote it); the only client write
  to it is a read stamp, one key per side (`staffReadAt` / `memberReadAt`).
  Unread = last message is from the other side and newer than your stamp
  (`office/officeCore.ts`). With the box ticked, a player who has set a
  password gets the ping, once for every ticked message, inside the same
  daily cap; the box is not offered for a player with no sign-in. Messages is the personnel
  org's `messages` tab (the public Contact Us inbox is its "Website form"
  pane), so there is no new tab and no new nav row. Chat links and Website form
  are under More there (Jan 2027), and the count of new website messages stands
  on More itself: with Conversations' own it makes up the menu's count.
- **The office hears about it only if the player ticks the box** (Dec 2026,
  #email-opt-in). A ticked message (`officeMessageSent`) or request
  (`memberRequestFiled`) sends the office (`contactEmail`) a short email with no text, linking to Messages or
  Requests. One stamp per player (`officeAlerts/{personnelId}`, server only)
  covers both, so at most one alert per player every two hours. The Messages and Requests counts in
  the menu are how the office sees the rest. The stamp,
  the day's count and the `mail` doc are written in ONE transaction. The
  last `OFFICE_RESERVE` (25) of the daily cap is the office's: broadcasts and
  nudges stop at 275. That is the Hub's own count, not a promise against
  Gmail's limit, which also counts invitations. The staff phone menu shows a
  dot while something waits.
- **A sick notice always emails the office** (#sick-notice; Grant,
  2026-12-31: "Make the office get emailed when a player writes in sick").
  The one exception to the tick, on purpose. `memberRequests` kind `sick`,
  "I am sick" under Requests (Messages has a button that opens it): the call
  and a word are both optional, `memberRequestOk()` refuses an `email` key on
  it, and the form says the office will be emailed and draws no box.
  `memberRequestFiled` decides by `isSickNotice()`, the STORED kind, never a
  flag and never a word in the text: "I am sick" typed in Messages or
  Something else emails only with the tick. The email names the player and the
  call (read from `events`, never the request's label), links to Requests and
  holds nothing they wrote. No two-hour stamp and the whole day's count
  (`DAILY_CAP`), so nothing sent earlier can hold it back short of the
  sending account's own 300 a day; once per notice, by the mail's id. Deploy
  the functions before the site: old functions email nobody about one. It is not time off: answering it marks no roll. Pinned in
  `memberMail.selfcheck.ts`, `playerPage.selfcheck.ts` and both proofs below.
- **Section chat links.** `sectionLinks/<slug of the section>` holds one
  optional https link (WhatsApp, WeChat, GroupMe...). Staff write; any player
  can read them all (a link is only as private as its members), and the app
  shows each player their own section's. The Hub relays NO player-to-player
  message and is not a custodian of any conversation between players.
- **Phone alerts for players** (#player-push; Grant, 2026-12-11, reversing
  the earlier "not built"). A player turns them on from their own page
  ("Alerts on this device", `member/MemberAlerts.tsx` + `member/memberPush.ts`).
  A same-day change or cancellation with a change note, to a service that
  CALLS them, buzzes the phone. Who it reaches is `calledIds()` given the
  events, over the contracts the player's page sees, across
  `callsUntil(today)` (`functions/src/memberPush.ts`), never a second answer.
  AISO's `pushOnEventChange` in `personnelIndex.ts` is the school's
  `handleEventChange` with that reach: same-day test, `pushSent` claim,
  `buildPushPayload` words (title or group and the note; no name, no pay).
  Staff and family records are never sent from it. The record is
  `{ token, personnelId, createdAt, updatedAt }` at the token's hash
  (`MEMBER_SUB_KEYS`); its rule `pushMemberSub()` (`isMemberOf`, exact keys,
  no read, no update, delete by id) exists only in the generated
  `firestore.aiso.rules`, through gate-rules substitution 7, so the school's
  push rules are unchanged. Never offered in the staff Player view. Sign out
  and the auth listener turn it off, on the staff app and on the light player
  door (`PersonnelEntry.tsx`, inside the same AuthGate). AuthGate loads it by
  a personnel-only lazy import, and `memberPush.ts` fetches its own FCM token,
  because a new export from `pushClient.ts` moved the school's build. iPhone:
  Home Screen app only. The players' privacy page lists the record; change
  what it holds and that page together. Pinned in `pushAlerts.selfcheck.ts`,
  `pushSend.selfcheck.ts`, `csp.selfcheck.mjs` and
  `aiso-roles.emulator-check.mjs`. The office has its own (#office-push, next). The FCM v1 API state is line 14 of *AISO console settings*.
- **The office's own devices** (#office-push; Grant, 2026-12-31: no
  notification on his phone, iPad or Mac for a new message). "Alerts on this
  device" in the admin menu, both widths, and a line in Messages while it is
  off (`office/OfficeAlerts.tsx`), for `runsTheOffice()` only. A player's
  message, request or sick notice, and a Website form message, alert every
  device an Owner or Admin turned on (`functions/src/officePush.ts`), with no
  tick: the tick is about email. It names the player and never says what they
  wrote, because it shows on a locked screen. Whose device it is gets asked
  again at every send (`isStaffEntry()`), and `pushSent/office_<key>` is
  created first, so a retry sends nothing twice. The record is the school's
  staff record, written by `member/memberPush.ts` under the player's own
  storage key: one device, one record, so Sign out turns off either. Same-day
  call changes and announcements do not alert the office. Pinned in
  `pushSend.selfcheck.ts`, `pushAlerts.selfcheck.ts` and
  `member-messages.emulator-proof.mjs`.
- **The screen test** (#screen-test, Jan 2027; Grant: the keyboard does not
  come back and a gap stays at the foot of his iPad after another app). "Screen
  test" in the admin menu, touch devices, `runsTheOffice()` only
  (`office/returnLog.ts`, `office/ScreenTest.tsx`, drawn by
  `OfficeAlerts.tsx`). It is always on there: each return to the Hub writes the
  app version, the sizes the page reads, the kind of box in focus and the
  events that came, the last six in `localStorage`. It sends nothing and keeps
  no typed word, label or hint. It is there because neither fault can be made
  in the Simulator (#keyboard-return in `ui-conventions.md`). Once the
  cause is known delete it: those two files and `returnLog.selfcheck.ts` (which
  pins it), its two lines in `OfficeAlerts.tsx`, its step in
  `.github/actions/self-checks/action.yml`, this rule, and the pointer to it
  in `ui-conventions.md`.
- **Every new announcement alerts phones, once** (#announce-push; Grant,
  2026-12-26: "any post should push to the people it applies to if specified.
  If not specified, it should push to everyone"; and a ping is never an
  email). `functions/src/announcementPush.ts`. Any priority, whoever wrote the
  doc: the trigger is `announcements` onCreate, NEVER onUpdate, so an edit,
  pin, archive or restore cannot alert again. `pushSent/ann_<post id>` is the
  one record (`waiting`, `sent`, `closed`, or `gone` for one deleted before
  it alerted, which Undo starts again), moved to `sent` in a transaction
  before anything goes out. A post set for later waits, and
  `memberMailScheduled` (`alertDuePosts`, every minute) alerts when it goes
  up, reading the post as it is then: archived, expired, deleted, or over a
  day late alerts nobody. Without `features.sendLater` a later post never
  alerts. A post from before this shipped never alerts: it has no create, and
  `ALERTS_SINCE` with `announcementRemoved` covers one deleted and put back by
  Undo (the same doc made again).
- **Who a post's alert reaches** is `postReach()` (`functions/src/memberPush.ts`): no audience, every player on
  the roster but an archived one; `Announcement.sections` (section NAMES
  only, the collection is read by everyone signed in), whoever `inSection()`
  in `memberMail.ts` says, the same answer as Write to players, extra seats on
  the next concert included; `ensembleId`, `playerEnsembleIds()`, the page's
  own answer. The audience limits the alert, never the reading: the post shows
  "For Violin I" (`forSections()` in `src/shared/postAudience.ts`) and stays
  open to all. The form's picker is `announcements/AnnounceAlert.tsx` (lazy,
  personnel only), a row of the When block. The alert is the title and up to
  150 characters of plain text, and opens `/director#m-ann-<id>`, the post on
  the player's page. A change's banner (`eventId`) uses the change alert's
  tag, so the phone shows one of the two. Pinned in
  `functions/src/pushSend.selfcheck.ts`, `playerPage.selfcheck.ts`,
  `drafts.selfcheck.ts` and `member-messages.emulator-proof.mjs`.
- **A player on Google counts only on the tied account** (review,
  2026-12-08): `memberGoogleTied()` in `isMember()` / `isMemberOf()`, the
  member functions' own test (`memberToken.ts`), with or without the
  sign-in switch. Before it, while the switch was off, a Google session on
  an invited address that was never tied read and wrote that player's
  thread and requests. Pinned in `staffToken.selfcheck.ts`.
- Proof: `scripts/messages-rules.emulator-check.mjs` (the rules),
  `scripts/member-messages.emulator-proof.mjs` (the real trigger code on the
  emulator), `functions/src/memberMail.selfcheck.ts`,
  `src/director/office/officeCore.selfcheck.ts` (also checks the screen's
  "reaches N players" preview against the function's own plan).
- **A send is never lost silently** (Dec 2026). A message from either side,
  and a player's request, report sent / queued / refused / failed through
  `settleSend()` in `office/officeCore.ts` (wrapped by `sendOutcome()` in
  `useOffice.ts`). A write that was queued and is refused later goes to
  `onLate`: the words come back into the box, and staff also see it in the
  save tray. Answering a request is ONE `writeBatch` (answer, Excused mark,
  message); keep it one. An answered `memberRequests` doc cannot be deleted
  (rules and hook). `clearDrafts()` removes the `hub.msgDraft.*` and
  `hub.officeDraft.*` drafts in AuthGate's personnel sign-out branch. Every
  box whose words are kept refuses `hasTaxId()` on submit.
- Keep out of the school's bundle: the Office screen, its hooks and the badge
  load only through `__ORG_PERSONNEL__` ternaries in DirectorApp.tsx. A
  JSX child like `{__ORG_PERSONNEL__ && tab === 'x' && ...}` leaves a stray
  `!1` in the school build and moves its hash: put personnel-only content
  inside a ternary on an EXISTING child instead. In shared screens, never
  destructure a new prop in a shared component such as `EventChip`, and never
  add a `useState` there: either changes the school's compiled function and
  moves the `[sw-precache]` hash. A personnel-only UI state that needs no new
  hook can use a native `<details>` plus a sibling rule in
  `personnelLook.css`.
- **Contract emails** (#contract-mail, Dec 2026). `memberContractMail`
  (`contracts/{id}` onWrite) emails the player when a contract becomes Sent
  ("ready"), when a Sent contract changes in a field the player's page shows
  ("was updated"), and when a Sent, Signed or Countersigned contract is
  voided ("was withdrawn"). `contractNotice()` and `contractLabel()` in
  `src/shared/memberView.ts` are the one answer to when it sends and what it
  names. It names the concert, links to the Hub, and never carries terms or
  amounts. It goes only to a player who has set a password
  (`signsInMember()`), never to an archived one (`playerEnded()`), and only
  at `personnelContacts.email`.
- **Only a person's Hub change emails.** A write no person made stamps
  `mailQuietAt` equal to its own `updatedAt` (`quietWrite()`): every
  `sheetPush` contract update, and the Hub's automatic doubling-fee write
  (`updateContract(..., { quiet: true })`). A new automatic contract write
  must stamp it too, or a sheet pass could mail the whole roster. The rules
  refuse the stamp on a void of a signed contract.
- **One queue step for throttled mail.** `queueThrottled()` in
  `functions/src/memberMessages.ts` is the stamp, the place on the daily
  count and the mail doc, in one transaction with one read. The office alert
  uses it at `MAIL_LINE.office`, the contract email at `MAIL_LINE.broadcast`
  with `contractMail/{id}`. At most one contract email every two hours: a
  later change, a withdrawal included, sends nothing, and the player's page
  always shows the contract as it stands.
- **Mark sent is one batch.** `markSent()` in `PersonnelManager.tsx` moves
  the contract to Sent and, for an Owner or Admin, writes a thread line
  tagged `contractId`. `officeMessageSent` sends no nudge for a tagged line.
  The Personnel role's Mark sent writes no line (the thread rules are
  `isStaff()`). The nudge goes only to players who have set a password
  (`signsInMember()`), and says that replying to the email does not reach the
  thread. Mark sent's line carries no tick.
- **Players on one call** (`audience: 'call'`, `eventId`, a string of at
  most 128 characters on any audience). The function reads the call and asks
  `playersCalled()` (`personnel/personnelOrder.ts`) over the contracts in
  `MEMBER_CONTRACT_STATUSES`, with the call window's events: the same answer
  as player alerts and the player page, never a second one. `previewReach()`
  mirrors `planRecipients()`, and `officeCore.selfcheck.ts` compares them.
  "Write to the players on this call" is `runsTheOffice()` only.
- **A doubler is one chair per section, and only chairs.** A section reaches
  its doublers on the next concert (`nextConcert()`, `sectionDoublers()`),
  subs included. The seating cards (`seatRows`) and the player's own page
  (`memberView` seats) count one chair per section a doubler sits in. Pay (a
  doubling fee per extra seat in `sheetPush`) and the equipment tally are
  not this rule.
- **A shared address sends once.** The second player gets a `shared` row
  with `with`. Sent pills come from `broadcastPill()` and `tally()`. A
  `queued` row older than `STALE_MS` (one day) reads "Not emailed". A request
  with neither `counts.sent` nor `counts.failed` predates the counts and reads
  "To N players", never "Not sent"; `memberMailSend` writes both at 0 before
  any mail.
- **AISO words.** Failure reasons come from `memberMailError()`, never the
  school's `plainMailError`. The cap refusal names the reset time in the
  org's zone (`capResetsAt()`). Function logs carry `errCode(err)` only.
- **Leaving an overlay for another screen.** A button inside a
  `closeOnBack` drawer that moves to another screen calls `navigate(to, {
  replace: leaveOverlays() })` (`src/shared/overlayBack.ts`): the new page
  takes the overlays' history entry. A pushed move is undone by that entry's
  pop, and on a phone the Schedule day page keeps the entry until Schedule
  unmounts, so waiting for the pop never ends. The office's `go()` does it for
  every menu row (#hub-check).
- **On AISO the urgent-post relay** (`announcements/urgentRelay.ts`) is a
  no-op: AISO has no family push, and players get phone alerts through their
  own page.

