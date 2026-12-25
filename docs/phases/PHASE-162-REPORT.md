# Phase 162 — report: a user reports a message to the operator

This phase lets a user report one message to the operator of the server. This document is the plan and the slice record.

**Status:** in progress. Slice 162-1 (server) is built (2026-12-25, not committed). Slices 162-2 (client) and 162-3 (admin panel) are not started.
**Tags:** `#report` → `tools/where.sh -g report`

## The problem

Apple guideline 1.2 expects an app with user-generated content to let users report offensive content, and to answer reports in a timely way. chalk had no report function (see "Guideline 1.2" in [../app-store.md](../app-store.md)). The owner decided on 2026-12-25 to build one.

Messages are end-to-end encrypted, so the server cannot read them. A report therefore cannot hold the content, unless the reporter chooses to share it.

## The design

A user reports one message to the operator of the server (the administrator).

- The report names the channel, the message id, and the timestamp of the message. It also holds a reason (`spam`, `harassment`, `illegal`, or `other`).
  It can hold a note of up to 1000 characters and an excerpt of up to 4000 characters.
- The excerpt is the decrypted text of the message. The reporter shares it by an explicit choice. The server stores it in plaintext, as the reporter gave it. The server cannot check that the excerpt matches the ciphertext. The reporter can change the text, and the administrator sees it marked as text of the reporter's account.
- The server, and not the client, finds the sender of the message, from the sender device of the message. A reporter cannot name another user. If the sender device or user is gone, the report has no reported user.
- A report needs a member of the channel. A guest cannot report. A user cannot report their own message.
- A user has one open report for each message. After the administrator resolves it, the same user can report the message again.
- A user can file 20 reports in each hour.
- A non-member and an unknown message get the same answer, `message_not_found`, so a non-member learns nothing about the channel.
- The security log has the line `message_reported`. It shows whether the reporter shared text, and it never holds the text.
- The administrator lists open and resolved reports, and resolves a report with a note.

### Privacy consequence

A shared excerpt is plaintext on the server. It stays after either account is deleted, and the administrator can read it. This is a deliberate disclosure by the reporter. See "Server reading message content by accident" in [../threat-model.md](../threat-model.md) and "Reports" in [../privacy.md](../privacy.md).

The foreign keys of the report table use `ON DELETE SET NULL`. A deletion of an account (phase 161) never blocks, and the report stays with the names deleted.

## Decisions

- Build a report function (owner, 2026-12-25).
- The operator receives the report, and a report holds the text only if the reporter chooses to share it.

## Rejected

- A report of a user with no message. The administrator has nothing to evaluate.
- A report to the owner of the channel. The owner can be the abuser, and Apple asks the developer or operator to act.
- A content filter on the server. The server cannot read message bodies.
- A check of the shared text with the signature of the sender (the envelopes of phase 83). This is possible later, and it is not part of this phase.

## Slices

| Slice | What | Status |
| --- | --- | --- |
| 162-1 | Server: migration `0070_message_reports.sql`, `internal/store/reports.go`, `internal/auth/reports_http.go`, and tests. | built, 2026-12-25, not committed |
| 162-2 | Client: a report action in the message menu (desktop popover and phone sheet), and a dialog with the reason, a note, and a check box to share the message text. | not started |
| 162-3 | Admin panel: a reports tab with open and resolved lists, a resolve action with a note, and links to the block and delete actions. | not started |

### 162-1 Server

Built on 2026-12-25, not committed.

- `migrations/0070_message_reports.sql`: the table `message_reports`.
  - `reporter_id`, `reported_user_id`, and `resolved_by` reference `users` with `ON DELETE SET NULL`.
  - `channel_id`, `message_id`, and `message_ts` have no foreign key. Messages are partitioned, and a report outlives a purged channel as a record of the operator.
  - A partial unique index on `(reporter_id, message_id)` where `resolved_at` is null allows one open report for each reporter and message.
- `internal/store/reports.go`: `CreateReport`, `ListReports`, and `ResolveReport`.
- `internal/auth/reports_http.go`:
  - `POST /api/reports` answers 201 with the id. The errors are 400 (`bad_json`, `bad_message`, `bad_reason`, `too_long`), 403 `guest_forbidden`, 404 `message_not_found`, 409 (`own_message`, `already_reported`), and 429 `rate_limited`.
  - `GET /api/admin/reports?status=&limit=&offset=` lists reports. The status is `open` (default), `resolved`, or `all`.
  - `POST /api/admin/reports/{id}/resolve` resolves a report. It answers 204, or 404 `report_not_found`, or 409 `already_resolved`.
- Tests: `TestMessageReports` in `internal/store/reports_test.go` and `TestMessageReportFlow` in `internal/auth/reports_http_test.go`. Both skip without a database.

## Open checks

- Slices 162-2 and 162-3 are not built. Until both are built, the review notes of the App Store submission make no claim about a report function.
- The retention of resolved reports is not limited. A resolved report, with its excerpt, stays until the operator deletes the row.
- Both database tests skip without a database. Run them with `CHALK_TEST_PGURL` and `CHALK_TEST_DATABASE_URL` set.
