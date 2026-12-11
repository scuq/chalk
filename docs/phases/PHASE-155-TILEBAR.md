# Phase 155 — tilebar: one row of label on every call tile

This phase makes the label bar of a call tile one row on every tile. Before, the tiles of other people had a label of two rows. This document is the plan and the slice record.

**Status:** built, 155-1. The desktop check is open. The phone check is open.
**Tags:** `#voice` → `tools/where.sh -g voice`

## The problem

The owner sent a screenshot of a video call with four people in the grid. The dark label bar at the bottom of each tile had two different heights.

1. On the tiles of other people, the bar had two rows. The first row held the name. The second row held the mute-for-me button and the volume slider of that person.
2. On the tile of the owner, the bar had one row.

The slider was always visible on every tile of another person. It covered a large part of the video.

## The design

All changes are in `web/src/theme.css`, in the rule block that 133-17 made for the grid tiles.

- `.chalk-voice-peer-audio` is `display: contents` on a grid tile. The mute-for-me button, and the hide and mute buttons of a screen share, now sit in the name row.
- The first button of that group has `margin-left: auto`. It moves the buttons to the right edge of the row.
- `.chalk-voice-volume` has `order: 1` and `flex: 1 0 100%`. The slider takes its own row at the end of the label.
- Under `@media (hover: hover)`, the slider has `display: none` unless the tile is hovered or has focus inside (`:focus-within`). The focus rule lets a keyboard user reach the slider.
- A device with no hover, such as a touch screen, always shows the slider, as before 155-1.
- The 133-17 comment keeps its reason. The slider sits on grid tiles because an all-audio call has no spotlight.

## What was rejected

- The slider inline in the name row. With three or more tiles, the slider shrinks to almost no width next to the name, the flags, and the buttons.
- A popover on hover. It needs more code, and the slider works as a row that appears.

## Slices

1. 155-1 (built, client): a grid tile label is one row. The slider shows on hover or focus on a device with hover. The code is in `web/src/theme.css`. The test is the last test in `web/src/theme-voice-pane.test.ts`.

## Manual checks

All checks are open.

1. On a desktop, join a call with a remote person. Point at their tile. The volume slider shows. Move the pointer away. The slider hides.
2. Press Tab until the focus is inside a remote tile. The slider shows.
3. On a touch device, look at a remote tile. The slider stays visible.
4. Join a call with three or more cameras. Every label has one row, and the buttons sit at the right edge.
5. Mute a person for yourself. Their tile shows no slider.
