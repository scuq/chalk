# Phase 145 — sideways: a phone on its side keeps the phone layout

Slice 145-1 makes a phone on its side use the phone layout.
With the keyboard open, it also hides the headers so you can type and send.
Written on 30 November 2026.

**Status: built (145-1), simulator checked. The owner passed the iPhone checks on 30 November 2026. The checks for Android, Safari, the iPad, and the admin view are open.**
**Tag:** `#mobile` → `tools/where.sh -g mobile`. The paths of this phase are on the `#mobile` line of `docs/tags.md`.

---

## Problem

A phone on its side is wider than 767px.
It got the desktop layout.
The page then lost the place of the reader.
After the turn back, the list was on screen, not the open chat.
Slice 143-2 recorded this as an open point.

The keyboard made a second problem.
On iOS, a phone on its side with the keyboard open leaves 114px of height.
It leaves 178px while the system keyboard tip is up.
The composer send button was under the keyboard.

## Design

### The query

`MOBILE_QUERY` in `web/src/mobile.ts` has three terms:

- `(max-width: 767px)`
- `(pointer: coarse) and (max-device-width: 500px)`
- `(pointer: coarse) and (max-device-height: 500px)`

The device terms read the short side of the screen.
The device size does not change when the keyboard opens.

Four media blocks in `web/src/theme.css` hold a copy of the query.
`theme-phone.test.ts` holds each copy equal to `MOBILE_QUERY`.
The test also fails if the query reads `max-height`.

The CSS terms `max-device-width` and `max-device-height` are deprecated in the media queries specification.
They are used because they do not depend on the window.

Two rules in `min-width: 768px` blocks also match a phone on its side.
The phone blocks undo them: `max-width: none` on `.chalk-voice-videos`, and `content: none` on `.chalk-typing::before`.

### The low shell

`web/src/viewport.ts` sets the class `chalk-shell-low` on `html` when the shell height is 280px or less.
`shellIsLow` makes this decision.
While the class is set:

- The app header, the channel header, and the typing line of an open chat are hidden.
- The composer is one row.
- Dialogs scroll as a whole.

The class is removed when the hook stops or the shell has no `visualViewport`.

### The notch

On a phone on its side, the camera housing is at the left or at the right.
These parts keep clear of the left and right safe-area insets:

- The admin view
- The dialogs and their backdrop
- The emoji picker
- The lightbox close button
- The row sheet of the phone

## Rejected

- `max-height` of the window. An Android tablet flips to the phone layout when its keyboard opens.
- `hover: none` alone. It matches tablets.
- One device term alone. iOS reports 402x874 in both orientations (measured). Android swaps the two sizes. Both terms are necessary.

## Slices

| Slice | Content | Status |
| --- | --- | --- |
| 145-1 | The query, the four copies, the low shell, and the insets. | built, simulator checked, device checks open |

## Verification

Simulator: iPhone 17, iOS 27.2, WebKit in the app.

- Portrait, landscape, portrait with a chat open keeps the chat layout, the stored place key, and no horizontal overflow.
- The insets are 62px on each side.
- Send works with the keyboard open.
- In the new-channel dialog, the field and the submit button are reachable by scroll.
- Portrait with the keyboard open (482px) is unchanged. The shell is not low.

Chromium emulation:

These sizes get the phone layout: 667x375, 844x390, and 932x430.
These do not match the query:

- An iPad in landscape
- An iPad at keyboard height
- A 960x600 tablet at keyboard height
- A 1200x420 desktop window

Not run:

- A real Android phone
- The Safari PWA
- The admin view on a phone on its side
- The iPad simulator

## Known limit

With the keyboard open, about one message row is visible.
The row is slightly clipped at the top.

## Device checklist

- [x] Real iPhone: turn the phone with a chat open. The chat layout and the place stay. Passed by the owner on an iPhone 17 Pro, 30 November 2026.
- [x] Real iPhone: open the keyboard on its side. Type and send. Passed by the owner on an iPhone 17 Pro, 30 November 2026.
- [ ] Real Android phone: turn the phone. The phone layout stays, with and without the keyboard.
- [ ] Safari PWA: repeat the turn and the keyboard check.
- [x] Call view and web call sheet on a phone on its side. Passed by the owner on an iPhone 17 Pro, 30 November 2026.
- [x] Lightbox on its side: the close button is clear of the notch. Passed by the owner on an iPhone 17 Pro, 30 November 2026.
- [ ] Admin view on its side: the content is clear of the notch.
- [x] Thread panel on its side. Passed by the owner on an iPhone 17 Pro, 30 November 2026.
- [x] Emoji picker on its side, with and without the keyboard. Passed by the owner on an iPhone 17 Pro, 30 November 2026.
- [ ] iPad simulator: the desktop layout stays in both orientations.
