# Phase 147 — the phone bottom bar

This phase gives the phone list screen a bottom bar and removes the "conversations" head. It also gives a conversation the height of the global header. All three slices are built. This document is the plan and the record of the slices.

**Status:** built, all three slices (147-1 to 147-3). Device checks open. The owner agreed the design on a mock-up.
**Tags:** `#zucker`, `#mobile`, `#voice` → `tools/where.sh -g zucker`

## The problem

An external design review of the phone layout said that the list head has too many entries.
The "conversations" head holds the title and up to six 44 px icon buttons.
The buttons are the parking lot, threads, reminders, filter, add a friend, and new channel.
At 375 px the title gets about 84 px and needs about 90 px. These numbers come from the CSS. Nobody measured them.
Phase 137 and phase 87 added entries to the head, and the head outgrew its row.

In a conversation, the global header holds the brand, the presence picker, and the user menu.
It takes about 45 px that the conversation can use.

The review listed other points. Most of them exist already and need no work:

- Message grouping by sender with a 5-minute window (`message-runs.ts`).
- Long-press menus on messages and on list rows.
- The two-line composer that grows (137-1).
- Body text of 15 px with a line height of 1.5 (137-2).
- 44 px touch targets, and whole-row touch targets.
- The friends chips (137-8).
- The `100dvh` shell with a locked document scroll (135-4).
- Safe-area insets.
- The keyboard-safe shell (`viewport.ts`, 145-1).
- The position on re-entry (79, 143).

## The design

The owner went further than the review.

### The bottom bar

The bar shows on the phone list screen only. It is hidden while a conversation is open.
It has six entries of equal width, in this order: chats, voice, park, threads, remind, more.
Each entry has an 18 px icon and a small text label. The label is always visible.
The bar is 48 px high plus `env(safe-area-inset-bottom)`.
It uses theme variables only. It has no shadow.

The entries:

1. Chats. It shows the text channels and the direct conversations.
2. Voice. It shows the voice rooms and who is in each room. Voice rooms leave the chats list.
   If one or more people are in a voice room, the entry shows the number of people and the blinking red live dot beside it.
   The dot reuses the live indicator (`RecIndicator`, phase 131) that the desktop sidebar shows on a voice room with people in it. Both layouts give the same signal.
   If nobody is in voice, the entry shows the plain icon, with no dot and no count.
3. Park. It parks, as the old head button did. It has an active state while parked.
4. Threads. It opens the thread inbox panel and shows the count of threads that need the user. If the count is more than 0, the entry has an accent line.
5. Remind. It opens the reminders panel and shows the count of active reminders. The entry has the accent line only when a reminder is due. This is the rule of the desktop toolbar (146-1). The old head button showed only when it had content. This entry always shows, so the entries do not move.
6. More. It opens a sheet above the bar with three rows: filter conversations, add a friend, and new channel.

Chats and voice are two views of the same list.
The accent line means "needs you" only, as on the desktop toolbar (146-1). Threads and remind use it.
The mock-up used the line for the active view too, and the two looked the same.
The active view (chats or voice) shows by the accent color of its icon and label and by a selected background (`--chalk-bg-selected`). It has no line.
If the user chooses filter in the sheet, the filter field shows at the top of the list. It closes when the user empties it.

### The head and the header

This phase removes the "conversations" head completely. The friends chip row is then the first row of the list.
The global header stays on the list screen, because it holds the presence picker and the user menu.

### The conversation view

- The global header is hidden in a conversation.
- The header shows the connection state. So the chat bar shows a state dot when the connection is not open.
- The boxes around the back button and the search button are removed. The tap targets stay 44 px.
- The side padding of the feed grows from about 8 px to 12 px.

### Other rules

- The desktop layout does not change.
- Below 360 px of width, the labels hide and the bar shows icons only. Six entries share the width, about 65 px each at 390 px.

### Mock-up

The owner agreed the design on screenshots of the running phone app with the bar injected.
The mock-up files are temporary and are not in the repository.

## Phase 135 reversed

Phase 135 rejected a bottom tab bar with the words "A bottom tab bar. One list is enough."
This phase reverses that decision.
The reason: the head outgrew its row after phase 137 and phase 87 added entries.
The bar exists on the list screen only, so a conversation loses no height.
Slice 147-2 built the bar and corrected `PHASE-135-PHONE.md` in place.

## Rejected variants

- The four-entry bar of the review (Chats, Park, Threads, Reminders) with the list head kept for search, filter, and create. The owner chose to remove the head completely and to add voice and more.
- The lock moved from the chat bar into an overflow menu. The lock is the encryption indicator. Under the trust model it is a security signal, so it stays visible. The crown also stays in this phase.
- Muted message body text. The owner did not choose it, because it touches all themes.
- Chat bubbles and gradients. The review excludes them.

## Slices

1. 147-1 (built): the conversation view. Hide the global header in a conversation. Add the connection state dot in the chat bar. Remove the boxes around the back button and the search button. Set the side padding of the feed to 12 px.
2. 147-2 (built): the bottom bar with chats, park, threads, remind, and more. Add the more sheet. Remove the head. Add the filter field behavior. Correct `PHASE-135-PHONE.md`. The voice entry arrives in 147-3.
3. 147-3 (built): the voice view. Add the voice entry in the bar and the voice room list. Remove the voice rooms from the chats list. Show the live dot and the count on the voice entry when people are in voice.

## Slice 147-1 record

The slice changes `theme.css`, `App.tsx`, `StatusBar.tsx`, and `theme-phone.test.ts`.

- A conversation on the phone hides the global header. The list screen keeps it.
- The shell takes `env(safe-area-inset-top)` in a conversation, because the header carried it.
- The chat bar shows a `chalk-status-dot` when the WebSocket is not open. It uses `CONNECTION_LABELS`, which `StatusBar.tsx` now exports.
- The back button and the search button have a transparent border. Both keep 44 px.
- The feed has 4 px of extra side padding, so the text starts 12 px from the screen edge.

Measured under iPhone 14 emulation:

- The header is hidden and the chat bar is at y 0.
- The back button and the search button are 44 px by 44 px with transparent borders.
- The message text starts at x 12.
- With the WebSocket cut, the dot shows "offline". It goes away on reconnect.
- The list screen keeps the header.

Open for 147-1, on a real phone:

- A phone with a notch: the chat bar sits below the status bar.
- A real network drop: the connection dot shows and goes away.
- Landscape.

## Slice 147-2 record

The slice changes `ZuckerList.tsx`, `App.tsx`, `icons.tsx`, `theme.css`, `theme-zucker.test.ts`, and `theme-phone.test.ts`.
It also changes the scripts in `.claude/skills/run-chalk/` and its `SKILL.md`.

- The "conversations" head is gone: the title and the six icon buttons.
- The list renders the bottom bar (`.chalk-zucker-dock`) through `createPortal` from `preact/compat`. This is part of the existing preact package. It is not a new dependency.
- `App.tsx` keeps the dock element in the state `phoneDock`. The footer renders it as its first child on the phone layout. `ZuckerList` gets it in the new prop `dockTarget`.
- The bar has the tabs chats, park, threads, remind, and more. Chats is active. A tap on chats closes the sheet and scrolls the list to the top.
- The park tab does not show when `parkingName` is null.
- The threads tab shows the count when it is above 0. The remind tab always shows. It shows the count of active reminders.
- A tab has the accent line only when it needs the user: threads with unread replies and a due reminder.
- The more sheet (`role="menu"`) holds filter conversations, add a friend, and new channel. A tap on the backdrop, the Escape key, and the choice of an item close it. It also closes when the list is hidden.
- The filter bar is the first row of the list when it is open. The test ids of the old head buttons stay. The new test ids are `zucker-tabbar`, `zucker-tab-chats`, `zucker-more`, `zucker-more-sheet`, `zucker-more-backdrop`, and `zucker-filter-close`.
- Scripts that add a friend or create a channel on the phone call the helper `openMore` first.

Why a portal: the footer is a column-reverse stack, and its last child, the phone call bar (135-5), is at the top.
The dock as the first child sits at the bottom, so a call bar sits above the tab bar.
The footer also owns the bottom of the screen. With the dock inside the list, an empty footer strip of 17 px showed under the bar.

Deviation from the plan: the plan said that the filter closes when the user empties the field.
The slice gives the bar a close button (`zucker-filter-close`) instead.
A bar that closes on an empty field would close when the user clears the text and then taps a kind chip.
The button clears the text and the kind and hides the bar.

Measured under iPhone 14 emulation, 16 checks pass:

- The list has no head. The bar ends at the screen bottom (664 of 664).
- Five tabs of 75 px by 48 px, in order. Chats is active. Remind shows the count 2.
- The dock is inside the footer.
- More opens the sheet with three items. A tap on the backdrop and the choice of an item close it.
- The filter field is at the top and has focus. The close button clears it and hides the bar.
- Threads opens the thread inbox, remind opens the reminders panel, and park parks.
- Below 360 px the labels hide.
- The driver flow on the phone (register, add a friend, create a channel) passes through the sheet.

The long-chat phone test found a bug.
After a chat, the list restored its scroll offset before the slot and the bar were back.
The list was 48 px taller at that moment, so the browser clamped the offset.
The list came back 48 px higher (the offset went from 435 to 387).
The change: `App.tsx` renders the slot on the whole phone layout, so the bar renders in the same commit as the list.
`ZuckerList` still gets `dockTarget` only on the list screen, so the slot is empty in a chat.
The rule `.chalk-footer-dock:empty` hides the empty slot, so it adds no gap to the footer.

Open for 147-2, on a real phone:

- The safe area on a phone with a home indicator.
- A call bar above the tab bar during a call. Nobody saw it yet.
- The four themes.
- A narrow phone, on a real device.

## Slice 147-3 record

The slice changes `ZuckerList.tsx`, `icons.tsx`, `theme.css`, `App.tsx`, and `theme-zucker.test.ts`.
It also changes `readme-shots.mjs` and `ui-sweep.mjs` in `.claude/skills/run-chalk/`.

- `icons.tsx` has the new `VoiceIcon`, a speaker of 18 px.
- The list has the state `view` (chats or voice). The value `inVoice` is true when the view is voice and at least one voice room exists. So the list falls back to chats when the last room goes.
- A layout effect scrolls the rows list to the top when the view changes.
- The chats view does not show voice rooms. The voice view shows them in the main rows list, with the existing row (occupant line and badges). A filter narrows them. If the filter has no voice hit, the voice view shows "no matches".
- The voice tab sits between chats and park. A tap on the other tab switches the view. A tap on the active tab scrolls the list to the top.
- With people in voice, the tab shows a small red live dot and the count. The dot is `.chalk-zucker-tab-live` around the `.chalk-rec-dot` of the 131 live indicator. The count is the sum of the people in all voice rooms. The aria-label is "voice, N in voice".
- `theme.css` has `.chalk-zucker-tab-live` and a 6 px dot instead of 8 px.
- `App.tsx` only got a comment on the `phoneDock` state.
- Two scripts click `zucker-tab-voice` and no longer click the shelf row `zucker-voice` to reach a voice room on the phone.

Decision: the voice tab shows only when the user has at least one voice room.
A server without voice rooms gets no dead tab, and the other tabs keep their width.

Decision: the voice shelf (95-2) shows in the chats view only when a filter has a hit among the voice rooms.
So a search from chats still finds a room. The hidden shelf shows in the chats view only.

Measured under iPhone 14 emulation, with a desktop second user who created and joined a voice room, 10 checks pass:

- Without a voice room, the bar has no voice tab.
- With a room, the tab sits after chats.
- With one person in voice, the tab shows the blinking red dot and "1".
- The room is not in the chats view.
- The voice view lists the room with the name of the occupant and the mute badge, and no text channel.
- Voice is the active tab.
- A filter in chats finds the room in the voice shelf.
- With reduced motion, the dot does not blink.

Open for 147-3, on a real phone:

- A real call: the call bar sits above the tab bar during the call, and the live dot shows.
- The four themes.

## Open questions

Settle each question when the slice is planned in detail:

- Answered in 147-3: the existing indicator stops its animation under `prefers-reduced-motion`. `.chalk-rec-dot` has `animation: none` with that setting, and the probe showed it. The dot stays on and does not blink.
- Answered in 147-2: when the parking lot is hidden in settings (`parking.hidden`), the park tab does not show. The old head button did not show in that case.
- Answered in 147-2: the call bar sits above the bottom bar, by design. Nobody saw it in a live call yet.
- Does the latest message stay visible when the keyboard opens? The 143-4 probe covers feed growth. It does not cover the keyboard.
- Answered in 147-2: two head tests in `theme-zucker.test.ts` became two bottom bar tests.

## Manual checklist

Open. Do these checks per slice, on a real phone:

- The safe area on a phone with a home indicator.
- The bar in the default theme, the light theme, and two more themes.
- A phone narrower than 360 px.
- Landscape (145).
- The stuck chat bar with no global header above it.
