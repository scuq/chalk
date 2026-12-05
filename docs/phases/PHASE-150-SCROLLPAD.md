# Phase 150 — the voice-room scratchpad scrolls

This phase makes the chat in a voice room scroll like every other chat. It reverses a decision of phase 45. This document is the plan and the slice record.

**Status:** built, 150-1. The desktop browser check is done. The phone check is open.
**Tags:** `#voice` → `tools/where.sh -g voice`

## The problem

The chat in a voice room is the scratchpad. Phase 45 made it lossy on purpose (45-3). The feed showed only what fit above the composer. Older lines slid off the top and were gone. The feed kept at most 60 rows (`EPHEMERAL_MAX_ROWS`). The stylesheet clipped the feed with `overflow: hidden` and `justify-content: flex-end`.

The owner asked for a scratchpad that scrolls like every other chat. In a long call, a link or a note from an hour before was out of reach.

## The design

The scratchpad keeps one rule from phase 45. The server deletes it for everyone when the last person leaves. `PurgeVoiceScratchIfEmpty` and the `voice_purged` reducer case do not change.

The change is client only. It has three parts:

- `MessageList` keeps the `ephemeral` prop as a marker. The marker keeps the class `chalk-messages--ephemeral`, which the sizing rule and the height measure of `VoiceCallPanel` (133-12) use. The marker also keeps place reporting off, because place restore refuses voice targets.
- The row cap is gone. The feed works as any other feed does. It scrolls, follows the bottom, lands on the unread divider, scrolls to a flashed row, pages older history, and shows day marks. `onLoadOlder` was already wired in `App.tsx`.
- `.chalk-messages--ephemeral` has `overflow-y: auto` in place of `overflow: hidden` and `justify-content: flex-end`. The rules `flex: 1 1 0` and `min-height: 6em` stay, so the call panel keeps its height (45-8).

`scrollParentOf` now starts at the element itself and not at its parent. In the desktop voice pane, `.chalk-main--voice` clips, so the feed root is the scroller. In other feeds the root does not scroll, so the result is the same.

The empty-state hint is now "notes for this call. it is all deleted for everyone when the last person leaves." The words "only what fits stays on screen" are gone.

The guest room (`GuestRoom.tsx`) has its own scroller and does not use `MessageList`. Reminders stay off in voice rooms (87-3).

## What was rejected

- Keep the 60-row cap and add a scroller. A cap of 60 rows still loses old lines, and the owner asked for the whole call to stay readable.
- Put a separate scroller in a wrapper around the feed. `MessageList` follows the bottom, lands on the unread divider, and pages older rows from its own scroller. A second scroller needs a second copy of that logic.

## Slices

1. 150-1 (built, client): the scratchpad feed scrolls. The code is in `web/src/components/MessageList.tsx`, `web/src/components/App.tsx`, and `web/src/theme.css`. The test is "150-1: the scratchpad feed scrolls like any other chat" in `web/src/theme-voice-pane.test.ts`. The owner viewed a desktop demo and approved it.

## Manual checks

The desktop browser check is done. The phone check is open.

1. In a long call, scroll up to the first line.
2. With the feed at the bottom, send a new line. The feed stays at the bottom.
3. Scroll up, and then send a new line from another device. The feed does not move.
4. Scroll to the top. An older page loads.
5. Look at the call panel while the scratchpad fills. The call keeps its height.
6. Leave the call with every participant. The scratchpad is gone for everyone.
7. On a phone, open the chat of a voice room. Do checks 1 to 6.
