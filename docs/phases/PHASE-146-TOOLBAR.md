# Phase 146 — the sidebar toolbar

This phase is about vertical space in the navigation bars, on the desktop and on the phone.

**Status:** slices 146-1 and 146-2 built. Slice 146-3 is planned, not started. The manual checklists of 146-1 and 146-2 are open.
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

1. The parking lot. It shows an icon and the fixed word "Park". It takes the free width. The name the user set is in the tooltip, in the `aria-label`, and in the parked pane header. The `aria-label` starts with the visible word, as WCAG 2.5.3 (label in name) requires. It has `aria-pressed` while parked. The button only parks. The key F9 parks and unparks (53-4).
2. Threads. It shows `ThreadsIcon` and the count of threads that need you.
3. Reminders. It shows `ReminderIcon` and the count of active reminders.

The first build showed the parking lot name as the label. At the default sidebar width of 220 px, even "Parking Lot" was cut to "Parki…", and a user can set a longer name. The user chose the fixed label "Park".

The testids, the titles, and the aria labels of the old rows stay.
The unread dot is gone.
The count and an accent line at the bottom edge replace it (`--pending`).
Threads is pending when `threadsUnread` is above 0.
Reminders is pending only when a reminder is due (`remindersFired` above 0), so the line means "needs you now".
The phone has no sidebar. The head of `ZuckerList` has the same entries.

## Rejected variants

- An icon-only bar with tooltips. The parking lot loses its word, and it is the entry that the user needs fastest.
- The icons in the header, beside the status. The header is far from the lists, and it clips a popover.

## Slices

1. 146-1: the toolbar. Built.
2. 146-2: the phone bars. Built.
3. 146-3: hover previews. Planned. After 350 ms of hover, the threads button and the reminders button open an interactive popover. The mouse can move into the popover. A click on the button still opens the full panel. The channel does not change until the user clicks a row. The data is already in state: `threadInboxActive`, `threadInboxAgedUnread`, and `panelRows(reminders)`. The parking button has no preview. `HoverCard` is not reusable, because it sets `pointer-events: none`.

## Slice 146-2: the phone bars

### The problem

The head of the conversations list and the bar at the top of a chat were each 61 px high.
Each had a 44 px row of buttons, 8 px of padding above and below, and a 1 px border.
A user asked for less height.

### The decision

The user kept the 44 px touch targets (WCAG 2.5.5, the phase 137 rule) and reduced the vertical padding.
The conversations list head is now 45 px high. It has no vertical padding.
The chat bar is now 49 px high: 2 px above and 2 px below the buttons, and a 1 px border.
The first try gave the chat bar no padding. The buttons then touched its bottom edge, so the user asked for 2 px of air.
Both heights were measured under iPhone 14 emulation.
In `theme.css`, the phone block changed these rules:

- `.chalk-zucker-head`: `padding: 0 var(--chalk-s4)`.
- `.chalk-channel-header`: `padding-top: 2px`, `padding-bottom: 2px`, `margin-bottom: var(--chalk-s1)`, and `top: calc(-1 * var(--chalk-s2))`.
- `.chalk-channel-headwrap`: `top: calc(-1 * var(--chalk-s2))` and `margin-bottom: var(--chalk-s1)`.

The negative `top` stays. It does not cancel the padding of the bar.
It cancels the top padding of `.chalk-main`, which is `var(--chalk-s2)` (8 px) on the phone.
The sticky offset starts inside the padding of the scroll pane.
With this `top`, the stuck bar is flush with the pane edge.
The first release (v0.14.4) set `top: 0`. The stuck bar then sat 8 px below the pane edge.
A user saw message text in that strip above the stuck chat bar on a phone.
The fix restored the negative `top`. The bar keeps its 2 px padding and its 49 px height.
The resting gap above the chat bar is the padding-top of `.chalk-main`. It did not change.

### Rejected variant

36 px buttons and 37 px bars. They are below the 44 px touch-target rule.

### Manual checklist for 146-2

Open. On a real phone, check these states:

- The conversations bar and the chat bar at their new height.
- The stuck chat bar while you scroll a long channel. It must be flush, with no text above it. Check this on a real phone: the v0.14.4 defect showed there.
- A channel with a banner image (111).
- The parking header.

## Manual checklist

Open for 146-1. Check the sidebar in the default theme, the light theme, and two more themes.
For each theme, check these states:

- No pending entry.
- Unread threads.
- A due reminder.
- A parked conversation.
- A long parking lot name. The tooltip shows the full name, and the button still reads "Park".
- The smallest sidebar width.

Also run `parking-privacy.mjs`. All 15 checks must pass.
