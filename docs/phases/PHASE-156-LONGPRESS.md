# Phase 156 — longpress: the message menu and the reactors on the phone

This phase changes two long-press results on the phone layout. The message menu is a bottom sheet, and a long press on a reaction opens a sheet with all reactors. This document is the plan and the slice record.

**Status:** built, 156-1 to 156-3. 156-1 and 156-2 ship in v0.15.11 (12 December 2026). 156-3 ships in v0.16.1 (26 December 2026). The device checks are open.
**Tags:** `#reactions` → `tools/where.sh -g reactions`, `#mobile` → `tools/where.sh -g mobile`

## The problem

The owner reported two faults on the phone.

1. A long press on a message often led to an accidental "delete".
2. A long press on a reaction chip must show who reacted.

A Playwright walkthrough checked both. It used iPhone 14 and Pixel 7 emulation and real touch holds sent through CDP. It found these facts.

- Near the bottom of the screen, `clampMenuPosition` flips the anchored menu above the press point. The bottom edge of the menu then lands on the finger.
- The last row, "delete", sat 5 px from the press point. A row was 29 px high.
- A tap 10 px above the press point opened the delete confirm. The release of the press did not select an item, because the click goes to the row that got the `touchstart`.
- In the upper half of the screen, the menu opens downward. "delete" is about 270 px from the finger. This case is safe.
- The reactor card of 75-1 opened on a 500 ms hold and named the reactors. The chips were 43 px by 23 px. The card is a `pointer-events: none` tooltip with a cap of 12 names. Nothing showed that a press does anything.

## The design

On the phone layout, `useIsMobile()` (`MOBILE_QUERY`) decides. The pointer type does not decide. `MessageList` passes `sheet={isMobile}` to `MessageMenu` and to `ReactionBar`.

156-1, the message menu:

- `MessageMenu` shows `MessagePopover` (the old anchored menu, unchanged, for the desktop) or `MessageSheet` when the `sheet` prop is set.
- The sheet is a full-screen backdrop and a bottom sheet. It reuses the classes of the phone list sheet: `chalk-pcall-sheet`, `chalk-pcall-grip`, `chalk-pcall-sheet-head`, and `chalk-pcall-sheet-item` (48 px).
- The order is the time as the head, the six quick reactions (44 px), the common items, and then edit and delete in an owner group. The owner group has extra space and a rule above it. "delete" is red.
- The sheet has no anchor at the press point, so the flip cannot happen. The sheet can still appear under the finger. The click that ends the press then lands on the sheet or its backdrop (156-3).
- A tap on an item, a quick reaction, or the backdrop does nothing until the sheet is armed. `SHEET_ARM_MS` (350 ms) and `sheetArmed(openedAt, now)` in `web/src/chat/press.ts` set this. They sit beside the other shared gesture numbers.
- Escape closes the sheet. A scroll does not close it. The old popover closed on scroll because a fixed popover would hang over another row. A sheet over a backdrop has no anchor.
- The backdrop has `z-index: 65`, the layer of `.chalk-msgmenu`, so the emoji picker (70) stays above it.
- The sheet has its own `prefers-reduced-motion` block in `web/src/theme.css`. `theme-phone-call.test.ts` pins the exact selector list of the call view block, so the new rule cannot join it.

156-2, who reacted:

- With `sheet`, a 500 ms touch press on a chip opens `ReactorsSheet`. It does not open the `ReactionWho` tooltip.
- The sheet lists every emoji of the message, the pressed one first. Each group shows the count and all names. `reactorList` has a new optional `max` argument (default `REACTOR_LIST_MAX`), and the sheet passes `Infinity`.
- The sheet has the same arming and Escape as the message sheet.
- In sheet mode, focus does not open the tooltip. A tap focuses the button, and the card flashed.
- A chip stops the `contextmenu` event while its own press is pending or has fired. Without this, the long-press `contextmenu` of Android opens the message menu on top of the reactors sheet. A right-click with a mouse starts no press, so it still opens the row menu.
- On the phone, chips are 32 px high. An invisible `::before` extends the hit area to 44 px. The gap between chips is larger. A press shows no text selection and no iOS callout.

## What was rejected

- Keep the popover and add only the arming delay. The flipped popover still puts "delete" under the finger for the next tap.
- A confirmation inside the menu. The delete confirm modal exists already. The fault is the position of the target.
- Make "cancel" the main button of the delete confirm. `ConfirmModal` is shared across the app, so this is out of scope for the slice. It is a candidate, not built.

## Slices

1. 156-1 (built, client): the message menu is a bottom sheet on the phone layout. The code is in `web/src/components/MessageMenu.tsx`, `web/src/components/MessageList.tsx`, `web/src/chat/press.ts`, and `web/src/theme.css`. The test for `sheetArmed` is in `web/src/chat/press.test.ts`.
2. 156-2 (built, client): a long press on a chip opens the reactors sheet, and the chips are easier to hit. The code is in `web/src/components/ReactionBar.tsx`, `web/src/chat/reactions.ts`, and `web/src/theme.css`. The test for `max` is in `web/src/chat/reactions.test.ts`.

3. 156-3 (built, client, ships in v0.16.1): a long press no longer closes the sheet when the finger lifts, and no text selection or callout shows on a sheet. The code is in `web/src/theme.css`, `web/src/chat/press.ts`, `web/src/components/useLiftGuard.ts`, `web/src/components/MessageMenu.tsx`, `web/src/components/PhoneRowSheet.tsx`, and `web/src/components/ReactionBar.tsx`. The tests are in `web/src/chat/press.test.ts` (five tests for `liftStep`) and `web/src/theme-phone.test.ts` (one test for the sheet rule).

## 156-3: the lift click and the text selection

The iOS Simulator (iOS 27.2) ran the chalk iOS app in a real WKWebView. XCUITest drove the finger presses. A temporary recorder on the page logged the DOM events. The recorder is removed.

Problem 1, text selection:

- About 600 ms into a long press, iOS started its own text selection.
- The message row is not selectable on touch (`.chalk-message` in the `@media (hover: none)` block of `theme.css`). So iOS selected the nearest selectable text, which was in the sheet. It selected the time line first, then the whole sheet.
- The user saw selection handles on the sheet. On a longer hold, the native Copy / Look Up / Translate callout showed.

Problem 2, the lift click:

- Before the fix, the selection gesture swallowed the click at the end of the press. With the selection gone, iOS sends a `click` when the finger lifts.
- The click came about 35 ms after `pointerup`, on the element under the finger. After the sheet opens, that element is the sheet or its backdrop.
- A hold of 0.6 s or 0.8 s ended before `SHEET_ARM_MS` (350 ms after the sheet opened) ran out, so the click did nothing.
- A hold of 0.9 s to 1.5 s found the sheet armed. The click on the backdrop closed the sheet at once. A click on an item picked it, and a quick reaction applied at once.
- iOS sends no click after a hold of about 2 s.

Design:

- Selection: in the `@media (hover: none)` block, `.chalk-pcall-sheet`, `.chalk-msgsheet-backdrop`, and `.chalk-prow-backdrop` get `user-select: none`, `-webkit-user-select: none`, and `-webkit-touch-callout: none`. `.chalk-pcall-sheet` is the class of the message sheet, the reactors sheet, the list-row sheet (135-8), and the call sheet.
- Fields: `.chalk-pcall-sheet :is(input, textarea)` sets `user-select: text` again. On iOS a field under an ancestor with `-webkit-user-select: none` takes no typed text. The row sheet has name, short-name, and group fields.
- Lift guard, rule: `liftStep` in `press.ts` is pure. A sheet starts `pending`. A `pointerdown` is a new touch and ends `pending`. A `pointerup` records its time. A `click` is swallowed only if the state is `pending` and a `pointerup` came at most `LIFT_CLICK_MS` (300 ms) before it. Any `click` ends `pending`, so the guard swallows at most one click.
- Lift guard, edge cases: a keyboard click has no recent `pointerup`, so the guard does not swallow it. A hold with no lift click leaves the next tap alone, because that tap starts with a `pointerdown`.
- Lift guard, DOM: `useLiftGuard()` adds capture-phase listeners to the document for `pointerdown`, `pointerup`, `pointercancel` (read as `pointerup`), and `click`. A layout effect adds them, so they exist before the opening finger lifts. A swallowed click gets `preventDefault` and `stopPropagation`, so no handler in the sheet sees it. `MessageSheet`, `PhoneRowSheet`, and `ReactorsSheet` call it first.

Rejected:

- A longer arming delay. A hold can be any length, so no delay covers every lift click.
- A guard only in the `onClick` of the row. The sheet renders at the list root, so its clicks never pass through the row.

Verified in the iOS Simulator after the fix:

- Holds of 0.6, 0.8, 0.9, 1.0, 1.2, and 1.5 s each leave the message sheet open, with no callout.
- A hold of 1.0 s on a phone list row leaves the row sheet open, with no callout.
- The block flow passes: hold 1.0 s, select "block sender...", confirm, see the collapsed rows, and select show.

Not verified: a real iPhone, Android Chrome, the reactors sheet (the test channel had no reaction chip), and the phone call sheet.

Correction: a first simulator run seemed to show that the lift picked "react..." and opened the emoji picker on a 2 s hold. That was the own tap of the test in the middle of the screen, not the app.

## Manual checks

All checks are open. Emulation does not prove how a finger behaves (see the notes in PHASE-135). Use a real iPhone (Safari) and a real Android phone (Chrome) over the ngrok tunnel.

1. Long press a message near the bottom of the screen. The sheet opens.
2. Make sure that no tap can delete by accident. Tap right after the sheet opens. Nothing happens.
3. Long press a reaction chip. The reactors sheet opens, and it shows all names.
4. On an iPhone, a press on a chip shows no text callout.
5. On an Android phone, a press on a chip shows no second menu.
6. On a desktop, a right-click on a message still opens the anchored menu, and a right-click on a chip still opens the row menu.
7. 156-3, on an iPhone and on an Android phone: hold a message for about 1 s. The sheet stays open after you lift the finger, and no selection handles or callout show.
8. 156-3, on both phones: tap an item of the sheet right after the hold. The tap works.
9. 156-3, on both phones: hold a list row for about 1 s. The row sheet stays open. Type text in a field of the row sheet. The field takes the text.
10. 156-3, on both phones: hold a reaction chip for about 1 s. The reactors sheet stays open. No simulator run covered this sheet.

## Candidates

- Make "cancel" the main button of the delete confirm. `ConfirmModal` is shared, so it needs its own slice.
