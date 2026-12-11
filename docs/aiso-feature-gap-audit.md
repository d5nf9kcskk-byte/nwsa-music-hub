# AISO: staff features NWSA has and AISO does not (audit, 2026-12-02)

What the school's Admin side has that AISO's does not, judged for an adult,
paid orchestra. History: "nothing here is built" was true on 2026-12-02.
Since then Take Roll, Who's Out and the Requests inbox have been built for
AISO; read the rest as the audit of that day. Source: `ADULT_TABS` vs `VALID_TABS` in
`src/director/DirectorApp.tsx`, and `features` in `config/orgs/*.json`.

| Feature (NWSA) | Useful for AISO? | Recommendation |
|---|---|---|
| **Take Roll** (per rehearsal, exception-only marks) | Yes. A paid service roll is the record that backs payroll. | **Build first.** Reuse the attendance docs, keyed by personnel id; a "no-show" or "late" feeds what is owed. Skip the Gradebook link. |
| **Who's Out** (one screen of absences per day/month) | Yes, once roll exists. | Build with roll; cheap, same data. |
| **Requests inbox** (absence ahead, music-copy requests, one badge) | Yes. Players asking for a night off or a part is daily life for a personnel manager. | Build, member-authenticated (no public form needed: players sign in). Approve writes an excused mark; decline sends a note through Messages, not email. |
| **Seating charts** (`/seating/<id>`) | Partly. Chairs already live on the roster (`seat`). | Defer. Personnel → concert sections already orders chairs. Add only if they want a printable chart. |
| **Part books** (one PDF per player, whole concert) | Yes, if the librarian has them. | Low cost: the fields already exist on events. Turn on the editor for AISO when asked. |
| **Concert check-in** (door scans) | No. Adults are not graded on presence; roll covers it. | Skip. |
| **Change a Day** | No; removed on purpose (Grant, 2026-11-25). | Skip. |
| **Approvals** (assistant requests) | Only if AISO adds a student-assistant-like role (e.g. a librarian with limited rights). | Skip until such a role exists. |
| **Read-Aloud board** | No. Messages and announcements cover it. | Skip. |
| **Assignments, Gradebook, Online tests, Juries, Lessons, Progress Notes, Rotations** | No. School-only. | Skip. |
| **Concert excusals** (with private reason) | Partly. Contract void/draft delete already removes a player. | Skip; void the contract. |
| **Hub Calendar / Announcement tools** (Actions-tab edits) | Low. | Skip; the app does it. |

## Short list
1. Take Roll + Who's Out (service record, ties to pay).
2. Requests inbox for players (time off, part requests).
3. Part books on concerts (if the librarian wants them).

Everything else: not worth it for an adult orchestra.
