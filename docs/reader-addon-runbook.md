# Reader add-on — runbook

How to switch the parts reader on for an orchestra, bill for it by hand,
what a lapse does, and how to switch back. The design is
`docs/reader-addon.md`. The price is a proposal Grant has not decided
(`docs/fair-copy/COMPETITIVE.md`); nothing here sets one.

## The three states

`features.reader` in `config/orgs/<org>.json` (personnel orgs only; missing means off):

| State | Players | Staff | Rules |
|---|---|---|---|
| `on` | Open parts, mark, bookmark, save and print with marks | Same, plus Add a part (Owner, Admin, Librarian) | Marks and layers writable |
| `read-only` | Open parts, see existing marks, save and print with marks; no new mark, setting or layer | No Add a part | `readerOpen()` is false: every mark and layer write is refused |
| `off` | A part opens as a file to save or print (PartFile); no reader code ships | No Add a part | The reader block is left out of the rules |

Hire parts with no publisher permission in date are blocked in every state
(`src/shared/partRights.ts`).

## Switch on

1. Set `"reader": "on"` in the org config.
2. Regenerate the rules: `node scripts/gate-rules.mjs --org <org>`.
3. Open a PR with both, and merge it once its checks are green. CI's rules checks prove all three states on the emulator, and `rules-compile` dry-runs the AISO rules against the real Rules API.
4. Run the setup step, first as a dry run:

```bash
node scripts/setup-new-org.mjs <org> --reader --dry-run
```

   Then run it without `--dry-run`. It prints the one Google Cloud role the
   deploy service account needs, Cloud Datastore Index Admin
   (`roles/datastore.indexAdmin`), which you grant by hand in the Cloud
   console. It then dispatches `deploy-rules.yml`. For AISO, any merge that
   touches `config/orgs/aiso.json` already ships the rules.
5. Deploy the site (`deploy-<org>.yml`) and the functions
   (`deploy-functions-<org>.yml`).
6. Check: a player opens a part, marks it and sees the mark on a second
   device. A librarian adds a public-domain part, and a player whose chair
   it is opens it.

Do not change how the reader behaves inside a concert's call window. Read
the orchestra's calendar first.

## Invoice by hand

There is no payment, checkout, subscription or reminder code, and none is
planned.

- Send a yearly invoice from your own accounts, outside the Hub. Record the
  date sent, the amount and the date paid wherever you keep the books.
- Set your own calendar reminder before renewal. The Hub sends none.
- Tax on a sale (US sales tax, or VAT for a buyer outside the US) is a
  question for an accountant before the first invoice.

## What a lapse does

When an invoice goes unpaid and you decide the reader should lapse:

1. Set `"reader": "read-only"`, regenerate the rules
   (`gate-rules.mjs --org <org>`), and merge.
2. Deploy the site and the functions.

Players keep opening their parts and every mark already made, and can
still save and print with marks. Nothing is deleted. No new mark, bookmark,
view setting or layer can be saved: the client hides the controls, and the
rules refuse the writes. A librarian can no longer add parts. Replacing a
posted part (Owner or Admin) still works, so a wrong page can be fixed.

## Switch back

- **Read-only to on** (paid again): set `"on"`, regenerate, merge and
  deploy. Every mark is where it was.
- **To off** (leaving): set `"off"`, regenerate, merge and deploy. The
  rules then refuse all reads and writes of marks and layers, and the
  player page hands each part over as a file. The stored marks stay in the
  orchestra's own Firebase project until someone deletes them. Before
  switching off, offer the orchestra a last read-only period so players
  can print with their marks.

## Subs

Subs sign in like every player (invited from Personnel), so there is no
guest link to manage.

## Rights

- Each part carries a rights class: public domain, an edition the orchestra
  owns, or hire material.
- Hire material is served only with the publisher's permission recorded and
  until its end date. After that date the player page will not open it, and
  it deletes a kept copy the next time it sees the card.
- A device that stays offline keeps its copy until then. That cannot be
  promised away.
- Agreements with publishers are Grant's to make; the Hub only records them.
- A re-run of `scripts/ingest-bottega-set.mjs` on a piece replaces its
  `memberParts` whole. Parts a librarian added by hand are dropped, and
  their files stay in Storage. Re-add them after a re-ingest.
- Staff with Repertoire access can edit a piece in the Hub. The rights gate
  binds what players get, not what staff can write.
