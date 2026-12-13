# Hub 2.0 review reports (2026-10-19)

Raw reports behind `../hub-2-0-cross-examined-spec.md`. Each reviewer read the
original spec (`00-original-spec.md`), the live code, `CLAUDE.md` and the July
2026 redesign study, and was told to challenge rather than confirm.

- `platform.md` — native Expo rebuild vs the installed web app
- `legal.md` — FERPA, COPPA, Florida law, MDCPS/MDC authorization
- `ai-chat.md` — chat-first interface and the NL schedule editor
- `architecture.md` — collections, rules, caching, org layer, deploy gate
- `users-ux.md` — the four audiences and the Option A navigation
- `security.md` — red-team of invite codes, auto-binding, parent reads, chat writes
- `redteam-synthesis.md` — a seventh reviewer attacking the synthesis itself
  (one of its twelve findings was wrong: the repo already has five functions
  that fire on new documents)

Line references in these reports are against commit 4c9ab7b of the main
checkout; the users-ux report also read live `main` (5485347) for October ships.
