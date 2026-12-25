# Phase 162 — report: a user reports a message to the operator

This phase lets a user report one message to the operator of the server. This document is the plan and the slice record.

**Status:** built (2026-12-25). All three slices work. Slices 162-1 and 162-2 are committed. Slice 162-3 (admin panel) is not committed. Open checks remain (see "Open checks").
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
| 162-2 | Client: a report action in the message menu (desktop popover and phone sheet), and a dialog with the reason, a note, and a check box to share the message text. | built, 2026-12-25 |
| 162-3 | Admin panel: a reports tab with open and resolved lists, a resolve action with a note, and a link to the sender in the users tab. | built, 2026-12-25, not committed |

### 162-1 Server

Built on 2026-12-25.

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

Built on 2026-12-25.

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

### 162-3 Admin panel

Built on 2026-12-25, not committed.

- `web/src/auth/admin.ts`: the types `ReportStatus`, `AdminReport`, and `ListReportsResponse`, and the calls `listReports` (`GET /api/admin/reports`) and `resolveReport` (`POST /api/admin/reports/{id}/resolve`).
  - `AdminReport` mirrors the report JSON of the server. After an account is deleted, `reporter_id`, `reported_user_id`, and `resolved_by` are null, and the usernames and the channel name are empty. `resolved_at` is null while the report is open.
- `web/src/state/types.ts` and `web/src/state/reducer.ts`: the tab `reports`, the state `AdminReportsState` (list, page, status filter, refresh counter, pending resolve, errors), and the `admin_reports_*` actions.
  - The filter starts as `open`. A change of the filter starts at the first page.
  - A resolve loads the list again, whether it worked or not.
  - `route_to_chat` resets the state of the tab.
- `web/src/components/AdminPanel.tsx`: a button for the tab between blacklist and settings, the effect that loads the list, and the handler `onReportResolve`. The handler returns true on success, so the tab closes its form. On a failure the form stays.
- `web/src/components/AdminReportsTab.tsx`: the tab. The tab exports `reasonLabel` and `RESOLUTION_MAX` (1000, as on the server).
- `web/src/theme.css`: the rules `.chalk-admin-report*`, and a wrap of `.chalk-admin-tabs`, because four tabs overflow a phone width.
- Tests: `web/src/state/reducer-admin-reports.test.ts` and `web/src/auth/admin-reports.test.ts`.

Decisions of 162-3:

- A report is a card and not a table row, because the note and the shared text are long.
  A card shows the reason, the report time, the status, the sender, the channel, and the send time. It also shows the reporter, the note, and the message text.
  A resolved card also shows the resolution and its time.
- The card says that the shared text is the text that the reporter's app gave, and that the server cannot check it against the encrypted message. A report with no text shows "not shared by the reporter".
- The resolve form is inline in the card. The resolution is optional. It is the record of what the administrator did. One card at a time has the form, and its state is local to the tab.
- Block, soft-delete, and purge stay in the users tab. The card has "find in users", which sets the search of the users tab to the username of the sender and opens that tab. The admin panel has no select by id, so this is a search. Other users whose names contain the text show too. A deleted account has no "find in users".
- The list loads again after a failed resolve. A failure is usually another administrator who resolved the report first (`already_resolved`), so the list must catch up.

A fix to 162-2: the Escape listener of `ReportModal.tsx` read `busy` from its closure. `useEffect` registers the listener again after the next paint, so an Escape right after an error still saw `busy` as true, and the dialog did not close. The listener now reads `busy` through `busyRef`. The probe of 162-3 found this.

Verified: `tsc`, the web tests (2336 pass), and the build. A browser probe against a throwaway database (dropped afterwards) checked these cases:

- The reporter, made administrator, sees the open report with the reason label, the sender, the reporter, the note, and the shared text.
- "find in users" opens the users tab, searched for the sender, and the list shows the row.
- A resolve with a note removes the report from the open list.
- The resolved list shows the resolution.
- The same user can report the message again after the resolution.
- All checks of 162-2, including Escape.

Not checked: the tab on a phone width. The change is CSS only: the tabs wrap, and the facts grid is one column under 640 px.

## Open checks

- The look of the report item and the dialog in the phone sheet is not checked by hand. The reports tab on a phone width is not checked either.
- The retention of resolved reports is not limited. A resolved report, with its excerpt, stays until the operator deletes the row.
- The administrator gets no notice of a new report. The administrator must open the tab.
- The tab has no count badge for open reports.
- The reporter gets no word of the outcome.
- A button for a user to block another user does not exist in the client. Apple guideline 1.2 asks for one (see [../app-store.md](../app-store.md)).
- Both database tests skip without a database. Run them with `CHALK_TEST_PGURL` and `CHALK_TEST_DATABASE_URL` set.
