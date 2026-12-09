# Phase 153 — mediabox: media takes its final size before the bytes arrive

This phase gives each picture, video, and GIF in the feed a box with a known size in the first frame. It also removes the empty area under a portrait video. This document is the plan and the slice record.

**Status:** in progress, 153-1 to 153-5 built. The phone checks are open.
**Tags:** `#attachments` → `tools/where.sh -g attachments`

## The problem

Three faults had one cause. A media row changed its height after the feed had set its scroll position.

1. A portrait video left a large empty area between the player and the line with the file name, the size, and the download button. The box of the video took its height from the aspect ratio and had a width limit only. The player inside the box had `max-height: 70dvh`. A tall video was cut by the player and not by the box.
2. The feed jumped back on a phone. The feed has `overflow-anchor: none`, so each late change of a row height needs a scroll write from JavaScript. WebKit takes back such a write during a touch or a glide.
3. The owner asked for media in a box with a size known before the bytes arrive, and for a low-resolution picture first.

## The design

The change is client only. It has no server change, no wire field, and no dependency.

The sender already seals the width, the height, and the duration in `enc_meta`. The 320 px JPEG preview already rides on the ref. The client can size the box and show the preview with no network.

- `mediaBoxStyle(width, height)` in `web/src/attachments/box.ts` builds the box style. The width is 100%. The aspect ratio is `W / H`. The `max-width` is the smallest of the original width, 720 px, 100% of the column, and `calc(70svh * W/H)`. The last term makes the box narrower when the height limit applies, so the box and its content always have the same size.
- The height limit uses `svh`. The `svh` unit does not change when the browser bar moves. The `dvh` unit does.
- The controller keeps the decrypted meta in memory. A row that the session saw before paints its final box in the first frame.
- The full picture is decoded before it replaces the preview. The swap shows no empty frame.
- A Giphy message carries only the URL. The box cannot take the ratio of the GIF, so the GIF sits in a fixed 4:3 frame.

## What was rejected

- Plaintext dimensions in a server column or on the wire. The server is a blind relay, and the dimensions are metadata that it must not see.
- A blurhash or thumbhash field. The encrypted preview on the ref is already the low-resolution picture. A new field needs a new sealed blob.

## Slices

1. 153-1 (built): the box style. `web/src/attachments/box.ts` is new, with `web/src/attachments/box.test.ts`. `imageBox` and `videoBox` in `web/src/components/AttachmentView.tsx` use it. In `web/src/theme.css`, `.chalk-attachment-video` lost its own `max-width` and `max-height`. The rule `.chalk-attachment-video-box:not([style]) .chalk-attachment-video` keeps the old limits for a video with no recorded dimensions. The poster in the box has `max-height: none`. `.chalk-attachment-img` has `max-height: 70svh`.
2. 153-2 (built): the meta cache. `makeAttachmentController` in `web/src/attachments/pipeline.ts` keeps a `Map` of decrypted meta. The key holds the id, the key version, and the sealed `enc_meta`. A ref that reuses an id with other sealed meta never gets the cached meta. The new methods are `peekMeta(ref)` (synchronous) and `rememberMeta(ref, meta)`. The cache lives in the controller, so a new login starts empty. `App.tsx` calls `rememberMeta` after each upload with the meta of the sender, so a sent message never shows the loading state. While the meta is unknown, a non-tile ref with a preview renders the placeholder box (`data-testid="attachment-loading"`, `aria-busy`) and not the small chip. Tests are in `web/src/attachments/pipeline.test.ts`.
3. 153-3 (built): `AttachmentView.tsx` calls `Image.decode()` before the full picture replaces the preview. A decode error still swaps.
4. 153-4 (built): `web/src/components/GiphyView.tsx` and `web/src/theme.css`. A picture sits in `.chalk-giphy-frame`, a 4:3 box with `width: min(320px, 100%)` and `object-fit: contain`. A GIF with another ratio shows bars. A failed load shows its notice in the same frame (`data-testid="giphy-blocked"`, `data-reason="load_failed"`), so a failure does not change the row height. The generic blocked chip has no `load_failed` case.
5. 153-5 (built): the `ResizeObserver` branch in `web/src/components/MessageList.tsx` for a reader in the middle of the feed. It used to call `restoreKeep` at once, also during a touch or a glide. WebKit takes back a scroll write during a touch or a glide. 143-4b measured this for the prepend path, and nobody measured it for this path. The branch for a reader at the end already waited for rest (143-4). The new pure rule `keepStep(busy, drift, owed)` in `web/src/chat/follow.ts` returns a `KeepStep` with `write` and `owed`. While `busy` is true, the drift is added to `owed` and nothing is written. At rest, `owed` plus the drift is written in one step, and `owed` becomes zero. A shrink while busy cancels what was owed. Tests are in `web/src/chat/follow.test.ts`. In `MessageList.tsx`, `keepOwedRef` holds the owed distance and `keepTimerRef` holds the timer. `keepSoon()` waits `REST_MS` and starts again while the scroll is not at rest. If the reader follows the end (`pinnedRef`), it drops the owed distance. Otherwise it writes the distance once and marks the write with `phaseRef.writing`. `stopKeepSoon()` clears the timer and the distance, and the scroll effect cleanup calls it, so a channel change drops them. `restoreKeep` stays for the prepend path and the row checks. It continues the open point of 143-4a in `docs/open-items.md`.

## Measurements

The checks ran in a Playwright probe. A desktop browser sent, and an iPhone 14 viewport received.

- Desktop, 900 px high: the box of a portrait video and its picture are both 354x630. The gap under the picture is 4 px, which is the caption margin.
- Phone, 390x664 viewport: the video is 261x465. A tall picture is 155x465. A wide picture is 358x201.
- The height of each attachment row stayed constant from the first frame for 2 s. This held on the first visit and on the second visit.

Verification of 153-1 to 153-4: `npx tsc --noEmit` is clean, and `node test.mjs` passes 2265 of 2265 tests.

Measurements of 153-5. A Playwright probe used Chromium with iPhone 14 emulation and 40 messages. The reader was about 400 px to 1050 px above the end. A row far above grew by 350 px. The probe ran three rounds.

- At rest, the top row stayed within 2 px. The offsets before and after were 135 and 135, 53 and 53, and 58 and 58.
- With a finger held still, the list wrote 0 times. The top row moved down by about 346 px while the finger was down.
- After the finger lifted and the scroll rested, the top row was back within 2 px. The offsets were 38 and 38, 58 and 58, and 42 and 42.
- A reader who went to the end while growth was owed ended at gap 0.

Verification of 153-5: `npx tsc --noEmit` is clean, `node test.mjs` passes 2268 of 2268 tests, `node build.mjs` succeeds, and the Go chain is clean. The `follow-bottom.mjs` regression on the dev stack passed all 14 checks.

## Limits and trade-off of 153-5

Chromium does not take back scroll writes. The probe shows the new order of events and does not show the gain on iOS. The probe did not run on a real iPhone.

On a browser that does not take back writes, growth above a held finger is now visible until the finger lifts and the scroll rests. Android Chrome and desktop touch are examples. Before 153-5 the list moved the row back at once. Slices 153-1 to 153-4 remove most such growth. The remaining sources are rows without a reserved size, for example link previews and reactions.

## Manual checks

These checks are open. Do them on a real iPhone.

1. Open a channel with many pictures. Scroll while they load. The feed does not jump.
2. Visit the channel a second time. The rows have their final size in the first frame.
3. Open the keyboard. The boxes keep their size.
4. Send a portrait `.mov` file from the iPhone. HEVC gives no poster, so the video has no recorded dimensions. Look at the row.
5. Let pictures or a link preview load above you while a finger stays still on the screen. Then lift the finger. The row you read must return to its place when the scroll rests. Do this on a real iPhone and on Android.
6. Do check 5 again during a fling.
7. On Android, look for the trade-off above: growth that stays visible until the finger lifts.
