# Phase 154 — edges: the desktop layout has no hard edges

This phase removes two hard edges from the desktop layout. The sidebar now reaches the left window edge, and the channel header bar fades out at both ends. This document is the plan and the slice record.

**Status:** built, 154-1. The desktop check is done in the Windows app. The macOS app has not been looked at after the change.
**Tags:** `#themes` → `tools/where.sh -g themes`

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

1. 154-1 (built, client): the sidebar reaches the left window edge, and the channel header bar fades at both ends. The code is in `web/src/theme.css`. The owner viewed the result in the Windows app and approved it.

## Manual checks

The check in the Windows app is done. The macOS app is open.

1. On the Mac, open the app. The sidebar reaches the left window edge. No dark strip shows.
2. Look at the logo in the header. It does not touch the window edge.
3. Open a channel and look at the channel name bar. It fades at both ends.
4. Scroll the feed so that text passes under the bar. No feed text shows through the bar ends.
5. On a phone, look at the channel header. The bar is flat and has no fade.
