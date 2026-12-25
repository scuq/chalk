# Phase 162 — report: a user reports a message to the operator

This phase lets a user report one message to the operator of the server. This document is the plan and the slice record.

**Status:** in progress. Slice 162-1 (server) is built (2026-12-25, committed). Slice 162-2 (client) is built (2026-12-25, not committed). Slice 162-3 (admin panel) is not started.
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
| 162-1 | Server: migration `0070_message_reports.sql`, `internal/store/reports.go`, `internal/auth/reports_http.go`, and tests. | built, 2026-12-25 |
| 162-2 | Client: a report action in the message menu (desktop popover and phone sheet), and a dialog with the reason, a note, and a check box to share the message text. | built, 2026-12-25, not committed |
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

### 162-2 Client

Built on 2026-12-25, not committed.

- `web/src/chat/report.ts`: the reasons, the limits, `buildReport`, `reportMessage`, and `reportErrorMessage`.
  - The limits mirror the server (`REPORT_NOTE_MAX` is 1000, `REPORT_EXCERPT_MAX` is 4000).
  - `clampRunes` trims a text and cuts it to a number of code points. The server counts code points. A length in UTF-16 units would cut an emoji in half or let a text that is too long through.
  - `reportErrorMessage` has a text for each refusal code of the server. For an unknown code it shows the message of the server. For an error that is not from the server it shows a connection message.
- `web/src/chat/message-menu.ts`: the item kind `report` and the option `canReport`. The item is last, after delete.
- `web/src/components/MessageList.tsx`: the prop `onReportMessage`, and the function `isOwnMessage`. The row menu offers the item for a message that the viewer did not send. The prop carries the sender label, so the dialog names the sender as the reader sees them.
- `web/src/components/ThreadPanel.tsx`: forwards the prop to both lists (the thread head and the replies).
- `web/src/components/ReportModal.tsx`: the dialog.
- `web/src/components/App.tsx`: holds the target, takes the text with `clipboardText`, and renders the dialog.
- Tests: `web/src/chat/report.test.ts`, and a test in `web/src/chat/message-menu.test.ts`.

Decisions of 162-2:

- The item sits below the rule of the menu with edit and delete. It goes to the operator, and it sends the name of the reporter.
- The item shows on the messages of other people only. It shows in the feed, in a thread, and in a voice channel. The reminder does not show in a voice channel. A report does, because it is a record of the operator, and it stays after the call and its scratchpad end.
- Sharing the text is the choice of the reporter. The check box is off by default, and it is not shown for a row with no text.
- The text that the reporter can share is the text that "copy" copies. A gif or a snippet shares what copy would copy. Attachments are never shared.
- The dialog names the sender as the reader sees them.
- chalk has no toast, so the success is a view in the dialog. An error keeps the dialog open.
- The dialog mounts for each open (the key is the message ID). Escape and a click on the backdrop close it, unless a send is in flight.

Verified: `tsc`, the web tests (2327 pass), and the build. A browser probe on the dev stack checked these cases:

- The own message has no report item.
- The item opens the dialog.
- The send button is disabled before the reporter chooses a reason.
- The share check box is off by default.
- A send shows the "report sent" view, and the close button closes it.
- A second report of the same message shows the refusal for an already reported message.
- Escape closes the dialog.
- The page had no errors.

Not checked: the phone sheet, which shows the same items through the same code path, and the stored row. The refusal of a second report shows that a row exists. The test of the store in 162-1 covers the stored excerpt.

## Open checks

- Slice 162-3 is not built. Until it is built, the operator reads reports only through the admin API (`GET /api/admin/reports`). Also, the review notes of the App Store submission make no claim about a report function.
- The look of the report item and the dialog in the phone sheet is not checked by hand.
- The retention of resolved reports is not limited. A resolved report, with its excerpt, stays until the operator deletes the row.
- Both database tests skip without a database. Run them with `CHALK_TEST_PGURL` and `CHALK_TEST_DATABASE_URL` set.
