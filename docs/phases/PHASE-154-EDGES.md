# Phase 154 — edges: the desktop layout has no hard edges

This phase removes hard edges from the desktop layout. The sidebar now reaches the left window edge, and the channel header bar fades out at both ends. Slice 154-2 removes the horizontal lines in the chat area. Slice 154-3 removes the outer border of the call panel. This document is the plan and the slice record.

**Status:** built, 154-1, 154-2, and 154-3. 154-1 shipped in v0.15.7 and 154-2 in v0.15.8 (both 10 December 2026). 154-3 ships in v0.15.10 (11 December 2026). The desktop check for 154-1 and 154-2 is done in the Windows app. The macOS app has not been looked at after 154-1 or 154-2. The owner viewed the interface-sweep screenshots of 154-3 (a voice room with two people, dark and light themes) and approved them. The check of a DM call and the check in the macOS app are open.
**Tags:** `#themes` → `tools/where.sh -g themes`, `#daymarks` → `tools/where.sh -g daymarks`

## The problem

The owner sent a screenshot of the macOS app. It showed two faults.

1. A dark strip ran between the window edge and the sidebar. `.chalk-app` has `padding: 0 var(--chalk-s4)`. The 16 px left padding showed the page color (`--chalk-bg`) beside the sidebar (`--chalk-bg-elev`).
2. The channel header bar had a flat `--chalk-bg-elev` background with hard ends. The left end made a visible edge. The right end made a dark block next to the scroll lane.

## The design

All changes are in `web/src/theme.css`.

- `.chalk-app--phase08b` sets `padding-left: 0`. The sidebar runs to the window edge. The right padding stays. The phone block comes later in the file, has the same specificity, and sets its own `padding-left`, so a phone does not change.
- The base `.chalk-header` rule has a left inset `var(--chalk-s3)`, so the logo does not touch the window edge. The phone `.chalk-header` rule and the window-controls-overlay rule set their own full padding, so they do not change.
- `.chalk-channel-header` and `.chalk-channel-headwrap` have a horizontal `linear-gradient` background. It goes from `--chalk-bg` at each end to `--chalk-bg-elev` over `--chalk-headfade`. The bottom border uses `border-image` with the same shape. The border is transparent at the ends and `--chalk-border` in the middle. The inner header inside the headwrap has `border-bottom: none`, so its `border-image` draws nothing.
- The new root token `--chalk-headfade` is 48px. The phone `.chalk-channel-header` and `.chalk-channel-headwrap` rules set it to 0px. A fade width of 0px gives a flat color, so the phone bar does not change. The value is in those rules, and not in a separate rule, because `web/src/theme-phone.test.ts` reads the first indented rule for each selector.

The bar fades to the page color and not to transparent. The bar is sticky. The `box-shadow` rule of 133-3 exists so that feed text never shows through the bar. Transparent ends would show pinned feed text at the ends.

## What was rejected

- A `mask-image` fade. It also fades the title text.
- A fade to transparent. Pinned feed text shows through the bar ends.

## Slices

1. 154-1 (built, client): the sidebar reaches the left window edge, and the channel header bar fades at both ends. The code is in `web/src/theme.css`. The owner viewed the result in the Windows app and approved it. It shipped in v0.15.7.
2. 154-2 (built, client): the day divider and the composer have no horizontal lines. The code is in `web/src/theme.css`. The owner viewed the result in the Windows app and approved it. It shipped in v0.15.8.

3. 154-3 (built, client): the call panel has no border and no radius, and fades at both ends. The code is in `web/src/theme.css`. The owner viewed the interface-sweep screenshots in the dark and light themes and approved them. The check of a DM call is open. It ships in v0.15.10.

## Slice 154-2: no horizontal lines in the chat area

### The problem

An external design review named two faults. The day markers looked like terminal chapter markers, because a line ran across the chat on each side of the label. The composer looked like a separate strip, because a line ran above it. The review asked for an integrated surface and for no shadows.

### The design

All changes are in `web/src/theme.css`.

- The day divider (`.chalk-day-divider`, phase 113) has no lines. Its `::before` is a bar, 3px wide and 1.1em tall, in `--chalk-accent-dim`. The `::after` rule is deleted. The label is uppercase through `text-transform`, with a letter spacing of 0.12em. `dayLabel()` still returns lowercase text, so `web/src/chat/daymarks.test.ts` still holds. The sticky pinning, the background, the `box-shadow` and the `pointer-events` of 113-2 do not change. The unread divider does not change.
- The divider has `padding-left: max(0px, calc(var(--chalk-msg-gutter) - 3px))`. The bar and the flex gap fill the marker gutter of a row, so the label starts at the same x as the message times. The row padding on the left is s2 plus `--chalk-msg-gutter`. The gutter is 0px on a touch device, hence `max()`.
- The phone block sets `padding-left: 0` for the divider, because phone rows have no left padding. The bar sits at the row edge, and the label starts a little right of the time.
- `.chalk-footer` has no `border-top`. Its `::before` layer paints `linear-gradient(to bottom, var(--chalk-bg), var(--chalk-bg-elev) var(--chalk-surface-fade))`. It is absolute, with `z-index: -1`, and reaches s3 to the left (the gap to the sidebar) and s4 to the right (the shell padding, to the window edge). `isolation: isolate` on the footer keeps the layer above the page and below the composer.
- With a thread open, the layer ends s3 to the right, because the thread panel is the neighbor across a gap of s3. The phone block sets s2 on both sides, which is the phone shell padding.
- `.chalk-thread-panel-footer` has no `border-top`. It has the same gradient as its own background, because the panel has no gap to cover.
- The new root token `--chalk-surface-fade` is 14px and stands next to `--chalk-headfade`. The gradient uses only theme tokens, so each theme, light themes included, gets its own pair of colors. The raised color is the color of the sidebar. No height changes and no shadow is added.
- The typing line keeps its `--chalk-bg` background. It straddles the top of the fade.

### What was rejected

- A background on the footer box. The footer has no horizontal padding, so the background stops at the edges of the composer.
- A wider footer box with a negative margin. It moves the resize handle (91-1) and the typing line, which are placed absolutely.
- A `box-shadow` spread. The review asked for no shadows.

### Status

Built (client). The full verify chain passed. The owner checked the day divider, the composer surface, and the typing line in the Windows app.

## Slice 154-3: the call panel has one border level

### The problem

The call panel (`.chalk-voice-panel`) is the box around the call tiles, the scratchpad caption bar, and the call error line. It had a 1px border, a rounded corner, and a flat `--chalk-bg-elev` background. The call tiles have their own borders. So each tile showed two borders, one from the panel and one from the tile.

### The design

All changes are in `web/src/theme.css`. The test is the last test in `web/src/theme-voice-pane.test.ts`.

- `.chalk-voice-panel` has no `border` and no `border-radius`. The call tiles keep their own borders.
- The background is a vertical `linear-gradient`. It goes from `--chalk-bg` to `--chalk-bg-elev` over `--chalk-surface-fade` at the top. It goes back to `--chalk-bg` over the same height at the bottom.
- This is the raised surface of the 154-2 composer. The composer fades only at its top, because it sits at the bottom of the window. The panel fades at both ends, because chat follows below it.
- The comment on `--chalk-surface-fade` now names the call panel.
- The direct message call view uses the same panel, so it has the same change.

### What was rejected

- Keep the border and remove only the radius. Two lines still run around each tile.
- A fade at the top only, like the composer. The bottom edge of the panel then makes a hard edge against the chat.

### Status

Built (client). The owner viewed the voice screenshots of the interface sweep, in the dark and light themes, with two people in the voice room, and approved them. The live check of a direct message call, and the check in the macOS app, are open. 154-3 ships in v0.15.10 (11 December 2026).

## Manual checks

The check in the Windows app is done. The macOS app is open.

1. On the Mac, open the app. The sidebar reaches the left window edge. No dark strip shows.
2. Look at the logo in the header. It does not touch the window edge.
3. Open a channel and look at the channel name bar. It fades at both ends.
4. Scroll the feed so that text passes under the bar. No feed text shows through the bar ends.
5. On a phone, look at the channel header. The bar is flat and has no fade.

Open checks for 154-2. The Windows app check is done.

6. In a light theme, look at the composer. The fade goes from the page color to the raised color, with no dark band.
7. Open a thread. The composer surface ends at the thread panel gap, and the reply composer has the same fade.
8. On a phone, look at the day marker and the composer. The bar sits at the row edge, and the fade reaches the screen edges.
9. On the Mac, look at the day marker and the composer.

Open checks for 154-3. The owner approved the voice room screenshots. The live check of a DM call (check 12) and the check in the macOS app stay open.

10. In the dark theme and in a light theme, open a voice room and join the call. The panel has no outline, and each call tile has one border.
11. Look at the top and bottom of the panel. Both ends fade to the page color, with no hard edge.
12. Start a call in a direct message. The call view has the same panel look.
