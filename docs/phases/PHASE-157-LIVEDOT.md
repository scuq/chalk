# Phase 157 — livedot: the LIVE dot blinks for one minute

This phase makes the red LIVE dot of a voice room stop blinking after one minute. A setting for each device keeps it blinking. This document is the plan and the slice record.

**Status:** built, 157-1. The five-minute version shipped in v0.15.12. The one-minute window ships in v0.16.0 (25 December 2026). The device checks are open.
**Tags:** `#voice` → `tools/where.sh -g voice`, `#roster` → `tools/where.sh -g roster`

## The problem

Phase 131 gave a voice room that has people in it a live indicator: a red dot and the word LIVE. The dot blinked without end. Phase 147-3 reused the dot on the voice tab of the phone list, and 131-9 uses it in the header. A room that stays occupied for hours kept a blinking light on the screen all that time.

## The design

The dot blinks for one minute after this client first sees the room become occupied. Then the dot stays on. The word LIVE never blinked, and it does not change.

- The code is in `web/src/voice-live.ts`. `nextLiveSince` keeps a start time for each occupied room. `liveBlinking` reports whether a dot blinks at a given time. `nextLiveDeadline` gives the next time a dot stops. `useLiveBlinking` joins the three in `App`, with one timer for the next deadline.
- The clock is client-observed. A reload or a reconnect restarts the clock. A room that empties and fills again restarts it too. A second person who joins does not restart it.
- A still dot has the class `chalk-rec-dot--still`, which sets `animation: none`. `RecIndicator` and the voice tab take a prop that selects the class.
- The sidebar and the header look up each room by channel id. The voice tab of the phone list shows one dot for all rooms. It blinks while any occupied room is inside its first minute.
- `DisplayPrefs.liveBlinkForever` (default `false`) keeps the dot blinking. It is stored in `localStorage` on the device. The checkbox **keep the live dot blinking** is in the Appearance section of the profile panel. `settings-nav.ts` lists the search terms "live", "blink", "blinking", "live dot", and "voice" for it.
- Reduced motion still holds the dot still. The `prefers-reduced-motion` rule of 131 is unchanged and the setting does not override it.

## What was rejected

- A server clock from the earliest `joined_at` of the participants. The server stores `joined_at` in the database but does not send it. The clock would need a change to the wire format. The owner chose the client clock.
- An account-wide setting in `VoicePrefs`, synced to the server. The owner chose a setting for each device. Chalk treats motion as a property of the screen, as it does for flair and the seasonal themes.

## Slices

1. 157-1 (built, client): the one-minute clock and the setting. The code is in `web/src/voice-live.ts`, `web/src/display-prefs.ts`, `web/src/components/App.tsx`, `web/src/components/RecIndicator.tsx`, `web/src/components/Sidebar.tsx`, `web/src/components/ZuckerList.tsx`, `web/src/components/ProfilePanel.tsx`, `web/src/settings-nav.ts`, and `web/src/theme.css`. The tests are in `web/src/voice-live.test.ts`, `web/src/display-prefs.test.ts`, `web/src/settings-nav.test.ts`, `web/src/theme-sidebar.test.ts`, and `web/src/theme-zucker.test.ts`.

## Manual checks

All checks are open.

1. Join a voice room with two clients. The dot in the sidebar of the second client blinks.
2. Wait one minute. The dot stays on and does not blink.
3. Stay in the room. The dot in the header, beside the version badge, also stops after one minute.
4. On a phone, open the list screen. The dot on the voice tab stops when the last occupied room passes one minute.
5. Select **keep the live dot blinking** in Appearance. All dots blink again. Clear the box. A dot older than one minute stops.
6. Reload the page. The dot blinks for one minute again.
7. Set the system to reduced motion. No dot blinks, and the box changes nothing.
