# Phase 146 — the sidebar toolbar

**Status:** slice 146-1 built. Slice 146-2 is planned, not started. The manual checklist of 146-1 is open.
**Tags:** `#roster`, `#parking`, `#reminders` → `tools/where.sh -g roster`

## The problem

Three full-width rows sat between the friends list and the voice section: reminders (87-4), the parking lot (53-1), and the threads entry (49-6).
Together they took about 130 px of height.
On a short window that height comes out of the channel list.
A user asked for one bar instead of three rows.
A design review set the shape of the bar.

## The design

One toolbar, `div.chalk-sidebar-tools`, has `role="toolbar"` and the testid `sidebar-tools`.
It is the first child of `.chalk-sidebar-inner`, above the friends.
`.chalk-sidebar-inner` does not scroll, because its lists do, so the bar stays in view.
The bar is 36 px high and uses theme variables only. It has no shadow.

The buttons, in order:

1. The parking lot. It shows an icon and the name the user set. It takes the free width, and the name ends in an ellipsis when it is too long. It has `aria-pressed` while parked. The button only parks. The key F9 parks and unparks (53-4).
2. Threads. It shows `ThreadsIcon` and the count of threads that need you.
3. Reminders. It shows `ReminderIcon` and the count of active reminders.

The testids, the titles, and the aria labels of the old rows stay.
The unread dot is gone.
The count and an accent line at the bottom edge replace it (`--pending`).
Threads is pending when `threadsUnread` is above 0.
Reminders is pending only when a reminder is due (`remindersFired` above 0), so the line means "needs you now".
The phone has no sidebar. The head of `ZuckerList` has the same entries.

## Rejected variants

- An icon-only bar with tooltips. The parking lot loses its name, and it is the entry that the user needs fastest.
- The icons in the header, beside the status. The header is far from the lists, and it clips a popover.

## Slices

1. 146-1: the toolbar. Built.
2. 146-2: hover previews. Planned. After 350 ms of hover, the threads button and the reminders button open an interactive popover. The mouse can move into the popover. A click on the button still opens the full panel. The channel does not change until the user clicks a row. The data is already in state: `threadInboxActive`, `threadInboxAgedUnread`, and `panelRows(reminders)`. The parking button has no preview. `HoverCard` is not reusable, because it sets `pointer-events: none`.

## Manual checklist

Open for 146-1. Check the sidebar in the default theme, the light theme, and two more themes.
For each theme, check these states:

- No pending entry.
- Unread threads.
- A due reminder.
- A parked conversation.
- A long parking lot name.
- The smallest sidebar width.

Also run `parking-privacy.mjs`. All 15 checks must pass.
