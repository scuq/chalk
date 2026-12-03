# Phase 147 — the phone bottom bar

This phase gives the phone list screen a bottom bar and removes the "conversations" head. It also gives a conversation the height of the global header. **NOT IMPLEMENTED — no code exists.** This document is the plan.

**Status:** planned, not started. The owner agreed the design on a mock-up.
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
Slice 147-2, which builds the bar, must correct `PHASE-135-PHONE.md` in place. The working agreements say that a plan that turns out wrong gets a correction and stays not beside the code that contradicts it.

## Rejected variants

- The four-entry bar of the review (Chats, Park, Threads, Reminders) with the list head kept for search, filter, and create. The owner chose to remove the head completely and to add voice and more.
- The lock moved from the chat bar into an overflow menu. The lock is the encryption indicator. Under the trust model it is a security signal, so it stays visible. The crown also stays in this phase.
- Muted message body text. The owner did not choose it, because it touches all themes.
- Chat bubbles and gradients. The review excludes them.

## Slices

1. 147-1: the conversation view. Hide the global header in a conversation. Add the connection state dot in the chat bar. Remove the boxes around the back button and the search button. Set the side padding of the feed to 12 px.
2. 147-2: the bottom bar with chats, park, threads, remind, and more. Add the more sheet. Remove the head. Add the filter field behavior. Correct `PHASE-135-PHONE.md`. The voice entry arrives in 147-3.
3. 147-3: the voice view. Add the voice entry in the bar and the voice room list. Remove the voice rooms from the chats list. Show the live dot and the count on the voice entry when people are in voice.

## Open questions

Settle each question when the slice is planned in detail:

- 147-3: check that the existing indicator stops its animation under `prefers-reduced-motion`. The dot must not blink with that setting.
- What does the park entry do when the parking lot is hidden in settings (`parking.hidden`)? The old head button did not show in that case.
- Where does the phone call bar (`PhoneCallBar`) sit relative to the bottom bar?
- Does the latest message stay visible when the keyboard opens? The 143-4 probe covers feed growth. It does not cover the keyboard.
- Which tests in `theme-zucker.test.ts` assert the head? They must change with 147-2.

## Manual checklist

Open. Do these checks per slice, on a real phone:

- The safe area on a phone with a home indicator.
- The bar in the default theme, the light theme, and two more themes.
- A phone narrower than 360 px.
- Landscape (145).
- The stuck chat bar with no global header above it.
