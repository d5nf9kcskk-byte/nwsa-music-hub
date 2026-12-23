---
paths:
  - "src/director/components/AuthGate.tsx"
  - "src/director/passwordSetupClient.ts"
  - "src/director/directors/**"
  - "src/director/hooks/useDirectors.ts"
  - "src/director/hooks/useGoogleDrive.ts"
  - "src/director/driveSignIn.ts"
  - "src/shared/passwordSetupLink.ts"
  - "functions/src/passwordSetup*.ts"
  - "functions/src/staffToken*.ts"
  - "functions/src/googleBinding*.ts"
  - "functions/src/freshAccount.ts"
  - "firestore.rules"
  - "storage.rules"
  - "scripts/gate-rules.mjs"
  - "scripts/password-sign-in.emulator-proof.mjs"
---

# Staff email and password sign-in (Dec 2026, #password-sign-in): built, switched OFF

The school's staff can sign in with an email and a password beside Google,
behind `features.passwordSignIn` (false in every org). It is the second arm of
the SAME test as the Google tie (#google-binding in the root `CLAUDE.md`), on
the SAME record: one account per person, made afresh by the server, named on
their entry. Turning it on is `docs/password-sign-in.md`, and it comes after
the Google tie is required, never before.

- **One implementation, two kinds of entry.** `functions/src/passwordSetup.ts`
  and `passwordSetupStore.ts` serve AISO's players (#member-sign-in) and the
  school's staff. The STORE decides the kind and the caller cannot:
  `passwordSetupStore(..., 'staff')` in the school's `index.ts` hands the steps
  staff entries only, never a member's; the default, `'member'`, in
  `personnelIndex.ts` hands them member entries only. What differs by kind is
  in the store (who is found, what is written, which counts apply) and in the
  mail's words ("Ask the Owner of the Hub", not the office).
- **A player's path is not this feature's to change.** A change here that moves
  a player's link, mail, caps or sign-in is a bug. `passwordSetup.selfcheck.ts`
  runs both kinds.
- **`honouredSignIn()` honours a staff password only when the entry says all of
  it**: the entry names this account (`boundUid`), the server set a password on
  it (`passwordSet` is exactly true), the school's staff store wrote it
  (`staffPassword`), and, when the entry also names a Google identity, the
  account still has it. `isBoundPassword()` in both rules files (one test for
  staff and players) and `staffToken.ts` / `memberToken.ts` change together.
  This arm has no switch. **Keep it ONE short test**: every role helper asks
  it again, so a clause or a call more runs a Student Assistant's, chaperone's
  or teacher's ordinary reads past the rules' 1000-expression budget, and
  they are refused. Section 16 of `password-sign-in.emulator-proof.mjs` asks
  the rules that come closest, role by role (a person's own `feedSecrets`
  link included); `SIGN_IN=password` on
  `rules-verdicts.emulator-check.mjs` compares everything with Google.
- **AISO has no staff password at all.** `scripts/gate-rules.mjs` takes the
  staff kind out of AISO's generated rules, and `staffToken.ts`
  honours it only when its caller passes `staffPasswords`, which `index.ts`
  does only when the bundle is not a personnel org's (AISO bundles `index.ts`
  too). `PASSWORD_SIGN_IN` in `AuthGate.tsx` and `DirectorsManager.tsx` is
  `!__ORG_PERSONNEL__ && ORG.features.passwordSignIn`.
- **`passwordSet` and `staffPassword` are record fields**: no browser may set
  or alter them (`bindingGuard`), the Owner's included. The Owner may remove
  them from someone else's entry ("Remove password"), and a re-Add carries them
  (`BINDING_KEYS`).
- **Nothing about anyone's account changes without their inbox.**
  `passwordSetup` is the only thing that sets a password. `request` only emails
  a one-time link and answers the same, in about the same time, whether or not the
  address is listed. `owner-send` is the Owner having the Hub email one listed
  person that same link. `complete` uses the link up before anything else,
  under the same per-person claim the Google step takes (`entryLock.ts`), makes
  the FRESH account through `freshAccount.ts`, attaches the Google identity the
  ENTRY names and no other, records it, and emails the person that a password
  was set. It signs nobody in.
- **A staff record made with a password alone is not replaced by a Google
  sign-in.** `bindGoogle` answers `other-account`; the Owner's Reset is how such
  a person adds Google. Do not "helpfully" confirm them instead. (A player with
  only a password is confirmed on their Google sign-in, as before: that rule
  reads `staffPassword`.)
- **A Google tie made afterwards clears `passwordSet`**: a tie always makes the
  account afresh, and a fresh account has no password.
- **The limits are numbers pinned by the self-check**: per caller and per step,
  per inbox per hour and per day, and `STAFF_LINK_LIMIT` for everyone together
  (60 an hour by asking and, counted apart, 60 the Owner sends). A caller is
  counted by the LAST forwarded address, never one it sent.
- **The app never creates an account, sets a password, or sends a verification
  email, and keeps no password anywhere.** `passwordSetup.selfcheck.ts` fails if
  any of those calls appears in `AuthGate.tsx`, or if anything but a count, a
  "later" and an address goes into browser storage.
- **The choose-your-password screen shows no address.** What a link claims about
  whose it is is a hint for the phone's password manager; the address shown
  afterwards is the one the SERVER answers with.
- **A password session the rules refuse gets its own screen** (`refused`), never
  "not authorized", never the break-glass list, and never the Google confirm
  note.
- **Never say "one way to a password" or "10 characters enforced"** without the
  caveat in the guide: once Email/Password is on in the console, the sign-in
  service has a reset email of its own. Email LINK sign-in stays off and email
  enumeration protection on.
- **`useGoogleDrive` runs its pop-up on a throwaway second sign-in** for a
  person the Hub knows by password alone, so "Connect Google Drive" cannot
  change who is signed in, and `putBackSignIns()` puts the accounts back.
  `drivePopupApart()` (`driveSignIn.ts`) decides, by the person's ENTRY first
  (AuthGate hands it over) and the account second. Everyone else takes the old
  path, unchanged.
- `scripts/password-sign-in.emulator-proof.mjs` is this arm's emulator proof,
  with the Google tie required and not yet required; `rules-checks.yml` runs it
  before every rules deploy and every functions deploy.
