# Phase 159 — mictune: the voice gate opens for a quiet microphone

This phase makes the "when i speak" mode open for quiet microphones. It also adds a button that places the two gate marks, and an option for two people who sit in one room. This document is the plan and the slice record.

**Status:** built, 159-1 to 159-3. They ship in v0.15.12 (25 December 2026). The manual checks are open.
**Tags:** `#voice` → `tools/where.sh -g voice`

## The problem

A user of the Windows app reported that the mode "when i speak" never opened the microphone. Only "always on" worked. The Windows app runs the web call engine in WebView2, the same engine as Chrome. No gate code is specific to Windows.

The probable cause is the default speech mark. It was 0.2 RMS, about -14 dBFS. The comment in `meter-scale.ts` puts normal speech at about 0.05 to 0.2 RMS. With automatic gain control off and gain 1, a quiet headset never reaches 0.2. This cause is inferred. It is not measured.

A second bug is verified. `VoiceCall.applyMicPrefs` pushed only the gain to the live `MicChain`. A change of mode, marks, or hold time during a call did nothing until the user joined again.

A separate request came with the report. Two chalk users who sit in one room with headsets open the voice gate of each other. The microphone of each person hears the voice of the neighbor.

## The design

### 159-1: the fix

- `applyMicPrefs` calls `micChain.setPrefs(next)`. The gain and the gate configuration apply in the live call.
- `DEFAULT_MIC_PREFS` has `vadOpen` 0.05 (about -26 dB) and `vadClose` 0.02 (about -34 dB). The default mode is still "continuous".
- `LEGACY_VAD_OPEN` (0.2) and `LEGACY_VAD_CLOSE` (0.08) name the old defaults. `normalizeMicPrefs` maps a stored pair that equals both values to the new defaults. Any other pair stays. Stored blobs hold the old defaults even for users who never moved the marks, so the mapping is necessary.
- The iOS defaults in `ios/chalk/Call/MicGate.swift` (0.2 and 0.08) are not changed. The page sends the gate configuration at every join, so the defaults never take effect.

### 159-2: auto tune

- `suggestGate(quiet, speech)` in `web/src/voice/autotune.ts` is a pure function. It takes the per-frame RMS samples of a quiet step (`TUNE_QUIET_MS`, 3000 ms) and a speech step (`TUNE_SPEECH_MS`, 4000 ms).
- The room level is the 95th percentile of the quiet samples, in dB. It is the loud end on purpose: a neighbor who talks during the quiet step raises the floor.
- The voice level is the median of the speech samples that are at least 3 dB above the room.
- The result is "no-signal" if fewer than 10 percent of the speech samples are voiced. The result is "too-close" if voice minus room is less than `MIN_GAP_DB` (10 dB).
- Otherwise `vadOpen` is the room plus 60 percent of the gap, in dB. `vadClose` is `vadOpen` minus 6 dB, but at least the room plus 3 dB, and never above `vadOpen`.
- In `MicSettings.tsx`, `MicMeter` shows an "auto tune" button next to "test" in "vad" mode. It starts the meter and samples the level that the meter already reads in each animation frame. The preview `MicChain` gives the level outside a call. `voiceSession.micLevel()` gives it in a call. The button shows a hint for each step, then writes the marks through `setMic` or shows a note.
- The cancel button, a stopped meter, a change away from "vad" mode, and an unmount all cancel the run (`stopTune`).

### 159-3: the room guard

The option is "someone in the call sits next to me".

- `MicPrefs.roomGuard` is a boolean. The default is false. It is local to the machine, like `deviceId`. It is not part of `SyncedMicPrefs`, `syncedMicPrefs`, or `applyRemoteMicPrefs`, because it describes where the machine sits and not how the account sounds. The option is opt-in because the raised marks apply while any peer speaks.
- `guardedGate(cfg, remoteSpeaking)` in `vad.ts` is pure. In "vad" mode, while a remote peer speaks, it multiplies `vadOpen` and `vadClose` by `ROOM_GUARD_FACTOR` (3.16, +10 dB). `vadOpen` stops at 1, and `vadClose` is never above `vadOpen`. Otherwise it returns the configuration unchanged.
- The factor applies to `vadClose` too. A gate that the bleed already opened then falls shut after its hold. Speech of the user that is already in progress usually stays inside the raised band, so it stays open.
- `MicChain` holds `roomGuard`, `remoteSpeaking`, and `lookahead`. `setRemoteSpeaking(on)` sets the flag. The gate tick calls `guardedGate` while the guard is on.
- While the guard is on, `wireLookahead` puts a `DelayNode` of `ROOM_GUARD_LOOKAHEAD_S` (0.12 s) between the analyser and the gate. The gate decides on the undelayed audio, and the sent audio is 120 ms behind. This gives the gate a head start on the signal "a peer speaks", which arrives after network latency, the jitter buffer, and the poll. The graph does not change while the guard is off.
- `speakingTick` in `call.ts` passes `keys.length > 0` to `micChain.setRemoteSpeaking`. `stopSpeakingPoll` resets it to false. While the guard is on, the poll runs every `ROOM_GUARD_POLL_MS` (50 ms) and not every `SPEAKING_POLL_MS` (250 ms). `applyMicPrefs` restarts the poll when the setting changes.
- In `MicSettings.tsx`, the check box (`data-testid` `mic-room-guard`) is under the transmit mode, in "vad" mode only.

## What was rejected

- A continuous adaptive threshold. The marks would no longer mean a fixed value, and the floor would drift like automatic gain control. See the 44-8 note in `mic-prefs.ts`.
- Speaker recognition with a voice model. It needs a new dependency of several MB and an enrollment step. chalk avoids dependencies.
- Automatic detection of a shared room.
- A lower default only. It does not help a user whose voice is quieter than the new marks, and it does not help two people in one room.

## Known limits

- The first words of a neighbor can still leak when the signal latency is longer than the look-ahead.
- The factor (3.16) and the delay (120 ms) are constants. Tune them by hand.
- The option works best when both neighbors turn it on. If only one person turns it on, the voice of that person can leak into the microphone of the other. That microphone can then mark the first person as speaking, and the first person raises their own marks.
- The option adds 120 ms to the send latency while it is on.
- The speaking state comes from `getSynchronizationSources`. Firefox returns an empty list, so the guard has no effect there.
- A hidden page slows the `window.setInterval` poll to about one tick each second. The guard reacts slowly in a background tab. This slowing already existed.
- The iOS native engine (`native-call.ts`, `MicGate.swift`) has no room guard. It could send a scaled gate through `sendGate`.
- The reset of the legacy pair also moves a deliberate drag that lands on exactly 0.2 and 0.08.

## Slices

1. 159-1 (built): `applyMicPrefs` pushes the gate. New defaults 0.05 and 0.02. The legacy mapping in `normalizeMicPrefs`. The tests are `web/src/voice/call-mic-prefs.test.ts`, `mic-prefs.test.ts`, and `native-call.test.ts`.
2. 159-2 (built): auto tune in `web/src/voice/autotune.ts` and `MicSettings.tsx`. The test is `web/src/voice/autotune.test.ts`.
3. 159-3 (built): the room guard in `vad.ts`, `mic-chain.ts`, `mic-prefs.ts`, `speaking.ts`, `call.ts`, and `MicSettings.tsx`. The tests are in `vad.test.ts` and `mic-prefs.test.ts`.

## Manual checks

All checks are open.

1. 159-1: join in "when i speak" with the default marks and speak at a normal level. The mic-open indicator lights.
2. 159-1: during the call, drag the speech mark above your voice. The gate stops opening, and you do not join again.
3. 159-2: press auto tune in the settings dialog, and again during a call. The marks land between the room and your voice.
4. 159-2: whisper during the speech step. The note says that the voice is too close to the room.
5. 159-2: use a muted or unplugged microphone. The note says that no voice was heard.
6. 159-3: use two machines in one room with headsets, and turn the option on in both. The talk of the neighbor does not light your mic-open indicator. You can still talk over them.
7. 159-3: turn the option off. The behavior is the same as before.
8. Ask the user who reported the problem to test the release on Windows.
