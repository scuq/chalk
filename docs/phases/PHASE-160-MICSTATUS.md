# Phase 160 — micstatus: the room header shows the microphone of the call

This phase moves the microphone information of a call to the header of the voice room on the desktop. The header shows an icon and a faint level bar. The full text shows on hover and on click. This document is the plan and the slice record.

**Status:** built, 160-1. It ships in v0.16.0 (25 December 2026). The manual checks are open. A headed demo on 25 December 2026 confirmed the warning state, the tooltip text, and the popover. It also confirmed that the red line of the panel is gone. The moving level bar and the unplug and replug of a real device are not checked.
**Tags:** `#voice` → `tools/where.sh -g voice`

## The problem

The microphone information of a call was hard to see on the desktop. A missing microphone showed only as a red line under the bar of the call panel. Nothing showed which microphone the call used, and nothing showed the input level while the user was in the call.

The user asked for icons at the top, with the full text only on hover or click. The header must show which microphone is in use. A faint bar must show the input volume or the dB.

## The design

### 160-1: the mic status in the header

- `VoiceMicStatus` (`web/src/components/VoiceMicStatus.tsx`) shows in the header of the room, before the search button. It shows only on the desktop, and only in the room that holds the call (`railChannelID` equals the active channel).
- The icon is the mic icon. It has a line through it while the user is muted. A warning color and a red dot show that the chosen microphone was not found or did not open, and that the call fell back to the system default.
- The level bar is 28 px wide and 2 px high. A timer reads `voiceSession.micLevel()` every 100 ms. `meterPos` and `dbLabel` from `meter-scale.ts` give the bar width and the dB text on the dBFS scale. Both values go straight to the DOM, so the header does not render again at each read. A CSS transition of 90 ms smooths the bar.
- The tooltip and the accessible name give the full text: `microphone: <device> — muted — <notice>`. A click opens a popover with the device name, the state and the input level in dB, the fallback notice, and a **voice settings** button that opens the microphone settings dialog. The Escape key and a press outside close the popover.
- The text and the tone come from `micStatusView` in `web/src/voice/mic-status.ts`. It is a pure function, so a test can run it. A fallback notice gives the tone "warn". Otherwise mute or deafen gives "muted". Otherwise the tone is "ok".
- The device name is read every 2 s. `MicChain.currentLabel()` gives the label of the raw track. `VoiceCall.micDevice()` and `voiceSession.micDevice()` pass it on. `CallEngine.micDevice` is optional, so an engine that cannot name the device returns nothing.
- The snapshot of the session has a new field, `micNotice`. The call reports it through the new callback `onMicNotice`. A join and a leave reset it to null.
- On the desktop, `VoiceCallPanel` no longer shows the fallback notice as its red line. It hides an error that equals `micNotice`. Other errors still show there. The phone layout is unchanged, and it still reads the session error.

The rider is a fix of a stale notice. After the fallback notice, a switch to a microphone that opened fine, or back to the default, left the notice on the screen. `reportMicCapture` now calls `retractMicNotice` when a capture lands without a notice. The device-change path calls the same function.

## What was rejected

- Moving all voice errors to the header. Join errors and camera errors are not microphone state.
- A meter drawn in each animation frame. A read every 100 ms with a CSS transition is enough for a hint that is barely visible, and it avoids render cycles.
- The widget in any header while the user is in a call elsewhere. The call rail already covers that case.

## Slices

1. 160-1 (built): the header widget, the `micNotice` field, and the stale-notice fix. The code is in `VoiceMicStatus.tsx`, `mic-status.ts`, `App.tsx`, `VoiceCallPanel.tsx`, `call.ts`, `engine.ts`, `mic-chain.ts`, `session.ts`, and `theme.css`. The test is `web/src/voice/mic-status.test.ts`.

## Manual checks

All checks are open.

1. 160-1: look at the header in several themes. The icon, the bar, and the popover are readable, and the bar stays faint.
2. 160-1: join a call and speak. The bar moves, and the popover shows the level in dB.
3. 160-1: unplug the chosen microphone during a call. The red dot and the notice appear. Plug it in again. They go away.
4. 160-1: choose a microphone that is not found, and join. Then pick a microphone that works. The notice goes away.
5. 160-1: open the popover with a long device name. The name wraps and stays inside the popover.
6. 160-1: press Escape, and then press outside the popover. Each one closes it.
7. 160-1: on a phone layout, the header shows no widget and the call sheet shows the error as before.
