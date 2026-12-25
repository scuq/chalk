# Phase 140 — nativecall: a native call engine for the iOS app

A plan to move the call of the iOS app from the web view into Swift.
The goal is clear microphone audio for the other people in a call when the app is in the background, and picture-in-picture (PiP) for video.
The design was written on 18 November 2026.

**Status: built and shipped, 140-8 deferred, device checks open.** The server part ships with v0.14.0. The iOS app build 0.14.0 (1) was archived and validated on 29 November 2026, with one warning: there is no dSYM for WebRTC.framework, and the warning does not block the upload. The upload and the checks of a Release build on a device are open. Slice 140-1 is done: the gate passed on a device on 18 November 2026. Slice 140-2 is built. Slice 140-3a is built, and its device checks passed on 18 November 2026. Slice 140-3b is built, and its device run passed on 29 November 2026, with three checks not recorded (see "140-3b record"). Slice 140-5a is built, and its device run passed on 29 November 2026, with five checks still open (see "140-5a record"). Slice 140-5b is built, and its device run passed on 29 November 2026, with six checks still open (see "140-5b record"). Slice 140-5c is built. Its first device run of 29 November 2026 found a crash, and the fix is built. A second run had no crash and found a black self-view, and the fix is built. The device run of 140-5d closed the self-view check (see "140-5c record"). Slice 140-5d is built. Its device run of 29 November 2026 passed, except a camera that stayed on after three very fast taps. The fix is built, and a second device run passed all six indicator checks (see "140-5d record"). Slice 140-6 is built, and its device run on an iPhone passed all eleven checks on 29 November 2026, with six checks still open (see "140-6 record"). Slice 140-4 is built. A live run in an iPhone simulator passed, and its device run on an iPhone passed all eleven checks on 29 November 2026, with three checks still open (see "140-4 record"). Slice 140-7 is built. It passed a live run in an iPhone simulator, and its device run on an iPhone passed all eleven checks on 29 November 2026, with four checks still open (see "140-7 record"). Slice 140-9 is split into 140-9a to 140-9d. Slice 140-9a is built, and a quick device check on 29 November 2026 passed (see "140-9a record"). Slice 140-9b is built, and its device run of 29 November 2026 passed seven checks, with three checks still open (see "140-9b record"). Slice 140-9c is built, and its device run of 29 November 2026 passed (see "140-9c record"). Slice 140-9d is built and shipped in v0.14.0 (see "140-9d record"). The two message handlers are now in release builds, and the call handler has the new name `chalkCalls`. Slice 140-8 is deferred, and nothing of it is built (see "140-8 design").
**Tag:** `#ios` and `#voice` → `tools/where.sh -g ios` and `tools/where.sh -g voice` (this file, `ios/chalk/Call/`, and `web/src/voice/`).

Decisions from the owner:

- Swift owns capture, the peer connections, the audio session, playback, the video views, and PiP.
- A native SwiftUI call screen replaces the phone call view of the page. The page computes the complete view model, and Swift draws it and reports taps. Chat, crypto, settings, and signaling stay in the page (option B, see "Call screen").
- The WebRTC library is the prebuilt Swift package `stasel/WebRTC`, at the current stable version, with its checksum.
- No web-only fix for the stutter comes first.
- Voice-activity mode and background blur are part of the first version. Screen share from the phone is not. Decision of the owner, 29 November 2026, which replaces an earlier decision of the same day: slice 140-8 (screen share from the phone) is skipped for now, because people use it very rarely. It is deferred, not rejected, and nothing is built. Slice 140-7 (blur) and slice 140-4 stay before slice 140-9 (the switch for release builds). Slice 140-9 does not wait for 140-8. Viewing the shares of other people works and is not affected.
- Before the switch, a parity check must show what calls in the app can do with the web engine that the native engine cannot.
- CallKit and PushKit stay rejected, because chalk has no ring.
- The macOS app and all other clients keep the web engine.

---

## Problem

In the iOS app, the microphone audio stutters for the other people in a call when the app is in the background.
The app also has no PiP for video.
The cause is the design: the whole call runs in the web view, and WebKit controls what a page can do in the background.

The owner decided to move the call into Swift.
Chat, crypto, and all other UI stay in the web view.

## Design

### What stays in the page

- The WebSocket, the `voice_*` frames, and the session cookie.
- `sealSignal` and `openSignal`, and the fingerprint functions in `web/src/voice/signal-crypto.ts`.
- The Ed25519 identity key. It is not extractable, so Swift cannot get it.
- Perfect negotiation, the glare timer, and the ICE queue.
- The candidate filters in `net-prefs.ts`, the plan logic in `adaptive.ts`, and `SpeakingTracker` in `speaking.ts`.
- The session store in `session.ts` and all call components.

The server does not change.

### What moves to Swift

New folder `ios/chalk/Call/` (iOS target only):

- `CallEngine.swift`: the peer map, the peer connection factory, and the operations of the bridge.
- `CallAudio.swift`: the audio session (`playAndRecord`, voice chat mode), interruptions, and route changes.
- `MicGate.swift`: the transmit gate (slice 140-4). It decides from the microphone level that WebRTC statistics give. The engine runs it in `CallEngine.swift`. The file `CallMic.swift` does not exist, because the gate does not work on captured samples (see "140-4 record").
- `CallCamera.swift`: the camera capturer, front and back, and camera access in the background.
- `CallBlur.swift`: person segmentation with the Vision framework, between the capturer and the video source.
- `CallScreen.swift`, `CallViewModel.swift`, and `CallViewBridge.swift`: the call screen (slice 140-5a, see "140-5a record").
- `CallVideoViews.swift`: one Metal video view for each video tile, inside the call screen (slice 140-5b).
- `CallPip.swift` and `PipChoice.swift`: the PiP window (slice 140-6). `AVPictureInPictureController` with an active video-call content source, drawn through a sample buffer layer. `PipChoice` chooses the video (see "140-6 record").
- `CallBridge.swift`: the `chalkCalls` message handler.
- `CallRules.swift`: Foundation-only types for the operation parser, the gate, and the event names. The tests cover this file.

New target `chalkBroadcast`: a ReplayKit broadcast extension that sends the screen frames to the app through an app group.
The first version of the extension sends the screen video only, not the program audio.

### The seam

`session.ts` makes the call object at one place (`new VoiceCall`).
A new interface `CallEngine` in `web/src/voice/engine.ts` names the public surface that `session.ts` uses.
`VoiceCall` implements it, and a new class `NativeVoiceCall` in `web/src/voice/native-call.ts` implements it.
`session.ts` selects `NativeVoiceCall` only when the `chalkCalls` message handler exists (`nativeCallHandler()`). `NativeVoiceCall` then checks the protocol version with `hello`. See "140-3a record".

The negotiation code moves out of `call.ts` into `web/src/voice/negotiation.ts`.
It works on a small `PeerLink` interface: create offer, create answer, set local, set remote, add candidate, and the signaling state.
The web engine gives it an adapter for `RTCPeerConnection`.
The native engine gives it a proxy that calls Swift.
Each proxy reply carries the new signaling state, so the page keeps a current copy for the collision test.

### The bridge

The bridge follows the pattern of `PushBridge` in `ios/chalk/PushRegistrar.swift` and `web/src/notify/ios-push.ts`:

- Page to Swift: `window.webkit.messageHandlers.chalkCalls.postMessage({op, ...})` with a reply.
  The handler answers only the main frame of the server origin.
- Swift to page: `callAsyncJavaScript` with arguments, which dispatches a `chalk-ios-call` event. No data goes into script text.
- The page side is `web/src/voice/native-bridge.ts`. It finds the handler by shape and checks each reply strictly.

Operation groups: call start and stop, peer operations, local media, playback, sounds, video slots, PiP, and statistics.
The sound operation plays a sound file in Swift (rule 2 in "Rules from the gate").
Swift sends a wake-up event to the page at least every 1 s to 2 s during a call (rule 1).
Events: local candidate, track added, track removed, connection state, levels, gate, interruption, camera lost, and screen share state.
The exact operation list is in "140-3a record".

### The fingerprint rule

The threat model says that media must not flow before the page verifies the signed fingerprints of the peer.
The native flow keeps this rule:

1. Swift creates the offer or answer and returns the SDP to the page.
2. The page extracts the fingerprints, signs them, seals the signal, and sends it.
3. For a remote SDP, the page opens the signal and verifies the signature first.
4. Only then does the page send the SDP to Swift.

Swift gets the ICE servers and the TURN credentials from the page.
This is new data on the bridge, and the threat model must say so.

### Call screen

A native SwiftUI call screen replaces the phone call view of the page.
The owner chose this design (option B).
The page computes a complete view model with a pure function (`callViewModel` in `web/src/voice/call-view.ts`).
Swift draws the model and reports taps to the page.
Chat, crypto, settings, and signaling stay in the page.
Native video is drawn inside the call screen (slices 140-5b and 140-5c), not over the web tiles.
The record of slice 140-5a is in "140-5a record".

### Rules from the gate

The gate (see "140-1 gate") shows that the page stays connected while Swift holds the microphone.
It also shows two limits of the page.
Two rules follow:

1. During a call, Swift wakes the page at least every 1 s to 2 s with an event to the page.
   The page appears to run only when Swift wakes it. Without the wake-up, an incoming offer or ICE candidate on the page WebSocket can wait about 10 s.
2. During a native call, call sounds and notification sounds play in Swift.
   The page asks Swift through the bridge to play the sound file.
   The native audio session interrupts the Web Audio of the page, also when the app is in the foreground.

### Page lifetime

When the web content process stops, or the page loads again, the Swift engine closes the call.
The page then shows the existing rejoin hint.
The parked media of a dropped WebSocket stays in Swift for the same 30 s that `parked-media.ts` uses.

## Rejected

- A web-only fix for the stutter first. The owner rejected it. The cause is the web view design, and the owner wants the native engine.
- Native video views laid over the web call tiles. A web menu or toast that opens above a tile would be behind the video, and the rectangles must follow the scrolling of the page.
- A full rewrite of the app in Swift. Chat, crypto, and settings stay in the page.
- A self-built WebRTC framework. The prebuilt package `stasel/WebRTC` is the choice.
- The LiveKit package. The prebuilt package is the choice.
- CallKit and PushKit. chalk has no ring, and the reasons of phase 136 stay (see [PHASE-136-IOS.md](PHASE-136-IOS.md)).
- Dropping voice-activity mode or background blur on iOS. Both are in the first version. Background blur comes in slice 140-7, before the switch in slice 140-9.
- Dropping screen share from the phone for good. It is deferred and not rejected (see "140-8 design").

This phase retires the rejection "Native WebRTC in Swift" of phase 136.
That rejection gave two reasons: a copy of `web/src/voice/`, and key handling outside the page.
Both reasons end here.
The negotiation becomes one shared TypeScript module that both engines use, and no key leaves the page.

## Slices

| Slice | Content | Status |
| --- | --- | --- |
| 140-1 | Gate, on a device. Add the package. A DEBUG probe starts the native audio session and microphone while the page holds no media. | done. The gate passed (see "Gate decision"). |
| 140-2 | Web only. `engine.ts`, `negotiation.ts` with tests, and `VoiceCall` moved onto them. No behavior change. | built (see "140-2 record") |
| 140-3a | Bridge and audio call: join, mesh, mute, deafen, speaking marks, interruptions, and the speaker switch. | built, device checks passed (see "140-3a record") |
| 140-3b | Volume for each person, and native call sounds (rule 2 of the gate). | built, device run passed (see "140-3b record") |
| 140-4 | The transmit gate (all four modes), the hold button, and the level meter. The gate is a port of `nextGate` in `vad.ts` with the same test cases. Input gain is not possible (see "140-4 record"). | built, device run on an iPhone passed, an iPad, VoiceOver, and another microphone still open (see "140-4 record") |
| 140-5a | The native call screen. | built, device run passed, five checks open (see "140-5a record") |
| 140-5b | Receive video: a `recvonly` m-line, liveness, and a Metal view. | built, device run passed, six checks open (see "140-5b record") |
| 140-5c | Own camera and flip, and the bitrate budget. The diagnostics drawer for a native call moves to 140-9. | built, crash fixed, self-view check closed (see "140-5c record") |
| 140-5d | The tile grid of the native call screen: a stage for two people, pages for three or more, and a large tile. | built, device run passed, camera fix checked on the device (see "140-5d record") |
| 140-6 | PiP: automatic when the app leaves the screen while video arrives, and a button on the call screen. | built, device run passed, six checks open (see "140-6 record") |
| 140-7 | Background blur. It comes before 140-9 and is part of the first release of the native engine. | built, live run in a simulator passed, device run passed on 29 November 2026, four checks open (see "140-7 record") |
| 140-8 | Screen share from the phone: the `chalkBroadcast` extension sends the own screen. The tile of a remote share was built in 140-5b. It is deferred by a decision of the owner on 29 November 2026 and is not part of the first release (see "140-8 design"). | deferred, not built |
| 140-9a | The fallback to web calls if the app and the page do not fit together, and the iPad check. | built, live run in a simulator passed, quick device check passed (see "140-9a record") |
| 140-9b | A call survives a dropped connection and a page reload. The engine keeps the microphone open, because iOS does not let an app in the background open it again (see "140-3b record"). | built, live run in a simulator passed in part, device run passed, three checks open (see "140-9b record") |
| 140-9c | The diagnostics for a native call: the same call report as the web engine, a button to copy it in the settings, and the codec and size of each stream. | built, live run in a simulator passed, device run passed (see "140-9c record") |
| 140-9d | The switch: the mark in release builds, the `CHANGELOG.md` entry, the WebRTC license notice, and the export record. It comes after 140-7 and 140-9a to 140-9c, and does not wait for 140-8. | shipped in v0.14.0, release build checked in a simulator (see "140-9d record") |

Since slice 140-9d the native engine is on in release builds. Slice 140-7 came before the switch. Slice 140-8 did not.
The parity check before slice 140-9d lists what calls in the app can do with the web engine that the native engine cannot. Screen share from the phone can be a loss. Slice 140-8 is deferred, and the item below explains why the loss is not certain.
Every build adds the `chalkCalls` and `chalkCallView` message handlers. Only a DEBUG build adds the probe of 140-1 and the log lines.
The development machine has no Swift toolchain, so the owner compiles each slice on the Mac before the next slice starts.

## 140-1 gate

The page holds the WebSocket.
Today the page stays alive in the background because it holds the microphone.
The gate measures what happens when Swift holds the microphone.
If the gate fails, the phase stops and this file records the result.

### The checks

Each check runs for 5 min with the app in the background, and again with the screen locked.

1. The WebSocket of the page stays open, and the user stays in the room roster on a second client.
2. A page timer continues. The probe records the largest gap between two ticks.
3. An event from Swift gets a reply from the page.
4. A notification sound of the page plays while the native audio session is active.
5. The package gives a hook for captured samples. Slice 140-4 depends on it.

If check 1 or 3 fails, the probe measures two fallbacks.
The first is a silent audio element in the page.
The second is an unused microphone track in the page.
If no fallback passes, the phase stops.

### The probe

The probe exists in DEBUG builds only.
It is in `ios/chalk/Call/CallProbe.swift`, and `makeUIView` in `ios/chalk/ChalkWebView.swift` installs it in a DEBUG block.
The block adds a user script at document start in the main frame, and the message handler `chalkCallProbe`.
The handler answers only the main frame of the server origin.

The page script defines `window.chalkProbe` with `start(mode)`, `stop()`, and `report()`.
The modes are:

- `"none"`: the page holds no media. This is the default.
- `"silent"`: the page plays a silent audio element.
- `"mic"`: the page holds a microphone track.

`start` asks the app to start a loopback call.
The loopback call is two peer connections in the app process.
One sends the microphone to the other, and the receiving side disables the received audio track.
The probe does not set the audio session category. The report shows the category and the mode that exist.

While the probe runs:

- The page ticks a timer each second and records the largest gap.
- The page plays a 440 Hz tone each 60 s and records the state of its audio context.
- The page records each WebSocket that it opens, with the open time, the close time, and the time of the last message.
- The app sends a ping to the page each 10 s.
  The page answers, and the app records the time of the reply and the audio packets that the loopback call sent.

### Manual checklist

The person with the Mac and the phone does these steps.

Setup:

1. In Xcode, add the Swift package `https://github.com/stasel/WebRTC` to the `chalk` target. Use the exact version 157.0.0 (WebRTC M157).
2. Compare the binary checksum with the value in the `Package.swift` of the package: `ffb1221be2138ecc6bc92300ae4f0157e18694d652db9921e4251992ea91a328`.
3. Record in this file how `project.xcproj` stores the package. The record is in "Package storage" below.

NOTE: The framework links into release builds too. Slice 140-9d decided the gate, and it shipped in v0.14.0. A build from this tree can go to TestFlight. The owner decided on 2026-12-25 that the export statement covers BoringSSL (see the export record in `docs/phases/PHASE-136-IOS.md`).

CAUTION: The copy of `project.xcproj` on the Mac was older than the copy in the repository. It lacked the `chalkMac` target.
If you copy the whole file back, you remove that target.
Take only the package entries from a project file that Xcode changed on the Mac.
Compare the result with git before a commit.

Header check (gate check 5). Done, see the result table below:

1. Search the headers of the downloaded `WebRTC.xcframework` for `RTCAudioCustomProcessingDelegate`.
2. If it is absent, search for `RTCAudioDevice`.
3. Record which one exists. Slice 140-4 needs one of them for the captured samples.

Run, for the app in the background:

1. Start the Debug build on a phone from Xcode.
2. Open Web Inspector from Safari on the Mac.
3. Sign in. Do not join a voice room.
4. In the console, run `await chalkProbe.start()`.
   If the call does not start, the error is "no microphone" (the user refused the microphone) or "no peer connection" (WebRTC could not make one). The page then stops the probe.
5. Listen to the phone. The phone must not play the microphone back (no loopback echo). If it does, run `await chalkProbe.stop()`, stop the test, and report it.
6. Put the app in the background for 5 min.
7. In minute 4, send a chat message from a second client to a channel that the user is in.
8. Return to the app, and run `await chalkProbe.report()`.
9. Save the output in this file.
10. Run `await chalkProbe.stop()`.

Then do the run again with the screen locked for 5 min.

### How to read the report

`report()` returns an object with the keys `page`, `sockets`, and `app`.
Times in `page` and `sockets` are in ms since the page loaded.
The field `atMs` of each ping in `app.pings` is in ms since the start call.
Add `page.startedMs` to it to get the page time.

Check 1, the page socket:

- Find the entry in `sockets` of the page socket.
- Its `closedMs` must be `null`.
- Its `lastMessageMs` must lie in the background period.
  The entries of `page.visibility` give the start and the end of the period (`state` is `"hidden"` or `"visible"`).
  The chat message of minute 4 gives a message time in the period.
- The probe joins no room, so the room roster of a second client does not show the roster part of the check. The state of the socket is the measurement.

Check 2, the page timer:

- `page.maxGapMs` is the largest gap between two ticks. The tick interval is 1000 ms.
- `page.lateTicks` counts the gaps above 2000 ms.

Check 3, the reply of the page:

- Each entry in `app.pings` has `replyMs`.
- Every ping that was made in the background must have a `replyMs` that is not -1.
  The field `appState` shows the state of the app for each ping: 0 is active, 1 is inactive, and 2 is background.
- Microphone capture continued if `packetsSent` rises from one ping to the next.

Check 4, the tone:

- A 440 Hz tone must sound each minute.
- Each entry in `page.beeps` must have `state` equal to `"running"`.

Also record `app.interruptions`, `app.iceState`, `app.category`, and `app.mode`.

### Fallbacks

If check 1 or 3 fails, do the same procedure with each fallback:

1. `await chalkProbe.start("silent")`
2. `await chalkProbe.start("mic")`

If no mode passes, the phase stops.
Record this in the table below and in the status header.

### Results

Do not fill a cell without a measurement.

| Mode | Run | Check 1: socket | Check 2: `maxGapMs` and `lateTicks` | Check 3: replies and `packetsSent` | Check 4: tone | Interruptions |
| --- | --- | --- | --- | --- | --- | --- |
| `none` | background | `closedMs` null. Last message at 358215 ms, after the app came back. | `maxGapMs` 10595, `lateTicks` 20. 91 ticks in about 275 s. | 20 of 20 pings in the background got a reply. `replyMs` 19 to 62. `packetsSent` 1525 to 11469, about 52 each second. | 4 beeps, all `"interrupted"`. The last was at 375155 ms, after the app was visible. The owner heard no beep. | 0 |
| `none` | locked | `closedMs` null. Last message at 890077 ms, after unlock. | `maxGapMs` 10640, `lateTicks` 21. 42 ticks. | 21 of 21 pings in the background got a reply. `replyMs` 16 to 49. `packetsSent` 455 to 11453, about 52 each second. | 3 beeps. The first (733397 ms, hidden) was `"running"`. The next two were `"interrupted"`. Unknown if the owner heard the first. | 0 |
| `silent` | background | | | | | |
| `silent` | locked | | | | | |
| `mic` | background | | | | | |
| `mic` | locked | | | | | |

Setup of the runs: 18 November 2026, on the iPhone of the owner.
The build was the Debug build of the `chalk` scheme with `stasel/WebRTC` 157.0.0.
The app used the dev stack through the ngrok tunnel (chalkd on 127.0.0.1:8444).
The user was signed in and not in a voice room. The probe mode was `"none"`.
The echo check passed: the phone did not play the microphone back.

Run times. Each run was about 3.5 min, not the 5 min of the procedure:

- Background run: the page was hidden for about 205 s (152753 ms to 358140 ms). The app was on the Home Screen and the owner did not swipe it away from the app switcher.
- Locked run: the page was hidden for about 212 s (677830 ms to 889986 ms).

Values for both runs: `app.category` is PlayAndRecord, `app.mode` is VoiceChat, and `app.interruptions` is 0. `app.iceState` is the raw value 3 (connected).

Notes on the checks:

- Check 1: the server kept the connection in the locked run. On the second client the user showed as "away" at once, not as offline. The probable cause is that the page passes "hidden in the iOS app" into its presence decision (`App.tsx`). This is not verified.
- Check 2: the largest gap equals the 10 s ping interval of the probe. The page probably runs only when the native ping wakes it. This is an inference, not a measurement.
- Check 4: the page tone did not sound while the native audio session was active. The state `"interrupted"` shows the native session interrupts the Web Audio of the page.
- The tests did not record if the chat message of minute 4 appeared before the app returned.

Check 5, header search:

| Header | Present in the xcframework |
| --- | --- |
| `RTCAudioCustomProcessingDelegate` | Absent |
| `RTCAudioDevice` | Present |

The headers of `WebRTC.xcframework` (`ios-arm64`) include `RTCAudioDevice.h`, `RTCAudioSession.h`, `RTCAudioSessionConfiguration.h`, `RTCAudioSource.h`, and `RTCAudioTrack.h`.
The package has no hook for the captured samples of its default audio device.
Slice 140-4 must choose between the options in "Open points".

Package storage in `project.xcproj`:

- The file has a top-level `"packages"` list with one entry. Its kind is `"remote"`, its repository is `https://github.com/stasel/WebRTC`, and its version is exactly `"157.0.0"`.
- The `chalk` target has one `"package-product-members"` entry. Its package is `"WebRTC"`, its product is `"WebRTC"`, and its build phase is `"frameworks"`. No other target links the package.
- Xcode wrote `ios/chalk.xcodeproj/project.xcworkspace/xcshareddata/swiftpm/Package.resolved` (format version 3). It pins the identity `"webrtc"` at version 157.0.0, revision `c6cde72c7638acf8dc2b070aaecca054e9e20720`.
- Commit `Package.resolved` together with the project file.
- The Debug build of the `chalk` scheme for the iOS simulator, without code signing, compiled over SSH with the package (`** BUILD SUCCEEDED **`). The gate ran the Debug build on a device.

Gate decision: passed on 18 November 2026. The page WebSocket stayed open, and the page answered every ping, in both runs. Microphone capture continued at about 52 packets each second.
The fallback modes `"silent"` and `"mic"` were not necessary and were not run.
The phase continues with slice 140-2.
Check 2 and check 4 did not pass as the procedure defines them (the page ran only when woken, and its tone was interrupted).
They do not stop the phase. They give the two rules in "Rules from the gate".

## 140-2 record

Slice 140-2 changes the web client only. The behavior of the call does not change.

What moved:

- `web/src/voice/negotiation.ts` is new. `Negotiator` holds the state of one peer link: `makingOffer`, `ignoreOffer`, and the queue of remote ICE until the remote description is set.
- `Negotiator` signs the fingerprints of each local SDP. It verifies the `fp_sig` of each remote SDP before `setRemote`. It applies the candidate filter.
- The code came from `call.ts`. The lines of the diagnostics drawer keep their text, because `Negotiator` writes the peer key through `label`.
- `Peer` in `call.ts` holds `neg: Negotiator` in place of `pendingIce`, `hasRemoteDesc`, `makingOffer`, and `ignoreOffer`.
- `sendOffer`, `onOffer`, the answer, and the ICE handling call `Negotiator`.
- `onOffer` in `call.ts` still adds the screen tracks and sends a new offer after `Negotiator` applied an offer.

The seam:

- `PeerLink` is the part of a peer connection that `Negotiator` needs. `rtcLink()` returns the `PeerLink` of a browser `RTCPeerConnection`.
- `NegotiatorDeps` gives `Negotiator` the role (`polite`), the signing and verification functions, the send function, the candidate filter, and the abort function.
- `web/src/voice/engine.ts` is new. `CallEngine` is the surface of a call that `session.ts` uses. `VoiceCall` implements it, and `VoiceSessionImpl.call` has the type `CallEngine | null`.

Tests: `web/src/voice/negotiation.test.ts` has 10 tests.

Checks:

- `tsc` has no error. `node test.mjs` passes 2070 tests. The build, `go build`, `go vet`, and `gofmt` are clean.
- Browser check: a `chalkd` with the 140-2 code ran on `127.0.0.1:8445` with voice on and a local coturn. The voice sweep ran with two users. Bob saw the camera of Alice and her screen share. The screen share needs a second negotiation round. All layout steps passed.
- The speaking step showed no highlight, because the sweep does not unmute anyone and joins start muted. This is not a regression.
- One click on "join voice" for Bob timed out at first (the element was not stable), but Bob was in the room.
- The sweep reads `CHALK_SWEEP_BASE` to use another dev instance. The default is `http://localhost:8443`.

Open for the native engine: the peer map, the glare fallback, and the signal dispatch are still in `call.ts`.
`NativeVoiceCall` (140-3a) uses `Negotiator` and has its own peer map.
Slice 140-3a decided the dispatch (see "140-3a record").

## 140-3a record

Slice 140-3a runs an audio call in Swift. It is in Debug builds only until slice 140-9, so it has no `CHANGELOG.md` entry.

The page keeps the WebSocket, the `voice_*` frames, the sealed signals, and the identity key.
It also keeps the fingerprint signatures and checks (through `Negotiator` of 140-2), the glare fallback, and the peer map.
Swift runs the microphone, one `RTCPeerConnection` for each peer, playback, and the audio session.

Files:

- Page: `web/src/voice/native-bridge.ts` (the bridge) and `web/src/voice/native-call.ts` (`NativeVoiceCall`, which implements `CallEngine`).
- Swift: `ios/chalk/Call/CallRules.swift` (protocol constants, the `CallRequest` parser, and the `CallEvent` builders), `CallEngine.swift` (`NativeCallEngine`), and `CallBridge.swift` (the handler).
- `ChalkWebView.swift` adds the engine and the handler in the DEBUG block. The engine stops on a new main-frame navigation and when the web content process ends.

### Bridge protocol, version 1

The page sends a request through the `chalkCalls` message handler and gets a reply.
The handler answers only the main frame of the server origin.
A reply is `true`, or an object, or an error string.
The page checks each reply by its shape.

Requests:

| Request | Meaning |
| --- | --- |
| `hello` | Returns the protocol version in `v`. `NativeVoiceCall` refuses to join if the version differs. |
| `start` | Asks for the microphone, starts the audio session, and starts the levels timer. |
| `stop` | Closes every peer connection and the microphone. |
| `peer` | Creates the peer connection for a peer key, with the ICE servers and the relay flag. |
| `offer`, `answer` | Create the SDP. The reply holds the SDP and the signaling state. |
| `local`, `remote` | Set a description. The reply holds the signaling state and the local SDP. |
| `candidate` | Adds a remote candidate. `null` is the end of the candidates. |
| `close` | Closes one peer connection. |
| `muted`, `deafened` | Switch the microphone track and the received tracks. |
| `speaker` | Selects the loudspeaker (true) or the earpiece (false). |
| `volume` | Since 140-3b. Sets the playback of one peer: a gain and a mute flag. See "140-3b record". |
| `sound` | Since 140-3b. Plays one sound file of the server origin. See "140-3b record". |
| `screenVolume` | Since 140-5b. Sets the playback of the program audio of the screen shares of one peer. See "140-5b record". |

Events reach the page as the window event `chalk-ios-call`:

| Event | Meaning |
| --- | --- |
| `ice` | A local candidate, or `null` at the end. |
| `state` | The connection state of a peer. |
| `signaling` | The signaling state of a peer. |
| `levels` | The audio level of each peer, every 0.25 s. The event goes out also when no level exists, because it wakes the page (rule 1 of the gate). |
| `interrupted` | The audio session was interrupted. |
| `route` | The output: `speaker`, `receiver`, `headphones`, `bluetooth`, or `other`. |
| `videos` | Since 140-5b. The received videos of a peer. See "140-5b record". |

The tiles and the local stream get empty `MediaStream` objects, because the audio plays in Swift.
A tile appears when the peer is connected.

### Speaker switch

The call starts on the loudspeaker (`defaultToSpeaker`).
The button switches to the earpiece and back.
A headset or a Bluetooth device takes over.
The page shows the output as speaker, earpiece, headset, bluetooth, or audio.
The button appears only when `audioRoute` of the session is not `null`, so a web call has no button.

Reason: in the first device run the phone played the call on the earpiece.
This is the iOS default for voice chat mode, so the call seemed silent.
The audio output picker of the web client uses `setSinkId`, which WebKit lacks, so the app had no way to choose.

### Decision: a copy of the dispatch

`NativeVoiceCall` has its own peer map and signal dispatch, about 100 lines with the same rules as `call.ts`.
The owner decided not to move them to a shared module.
Reason: the dispatch in `call.ts` is interwoven with media and screen share, and a copy keeps 140-3a small.

### Not in 140-3a

- Camera and screen share.
- Microphone settings: gain and the voice-activity gate (140-4).
- Volume for each person, and native call sounds (140-3b).
- The parked capture across a WebSocket drop (140-9).

### Tests

- `native-bridge.test.ts` has 5 tests, and `native-call.test.ts` has 5 tests.
- The `native-call` tests run two `NativeVoiceCall` objects against each other with real Ed25519 signatures. They reach the stable state and refuse an SDP signed by a key other than the published one. This covers a served key that the sender does not hold. A key that the server swaps and also uses to sign is not covered (defect D4 of phase 142).
- `node test.mjs` passes 2080 tests. `tsc`, the build, `go build`, `go vet`, and `gofmt` are clean.
- `xcodebuild test` on the simulator passes 47 tests in 10 suites. `CallRulesTests.swift` covers the request parser and the event builders.

### Device run

The run was on 18 November 2026.
It used the owner's iPhone with a Debug build, the dev stack through a tunnel, and a second account in a browser on the Mac.

- First run: the phone did not play the browser audio, because it used the earpiece (see "Speaker switch").
- After the speaker switch: audio in both directions, and the speaker button switches.
- App in the background: no stutter on the microphone. The original problem of this phase is gone.
- Screen locked: talking works.
- After hang-up, the orange microphone indicator goes off.

Open: the 30 min run of 140-1 is still not measured.

## 140-3b record

Slice 140-3b adds the volume for each person and the call sounds.
It is in Debug builds only until slice 140-9, so it has no `CHANGELOG.md` entry.
The protocol version stays 1.

### Volume and mute for each person

The page sends the request `volume` with a peer key, a volume, and a mute flag.
The volume is a gain from 0 to 2. The Swift parser clamps a value outside this range.
The mute flag acts on this device only.

- `NativeVoiceCall.setPeerAudio` takes the prefs of all people, keyed by user ID. `session.ts` calls it through `pushPeerAudio`, when a pref changes and when the call starts.
- A person without prefs plays at volume 1, not muted.
- `NativeVoiceCall` sends the prefs for each peer key. It sends them again only when they changed. A new peer gets its prefs as soon as its connection exists.
- Swift keeps the prefs for each peer key in `peerAudio`. `applyPlayback` sets `isEnabled` of each received audio track and the `volume` of its source.
- A received track plays only if the call is not deafened and the person is not muted. Deafen and the mute of one person combine.
- `CallEngine` in `engine.ts` has the optional method `setPeerAudio`. The web engine does not have it, because the audio elements of the page play the audio there.

### Sounds

While a native call runs, the page sends each sound to the app.
The reason is rule 2 of the gate: the native audio session interrupts the Web Audio of the page.

- `NotifySounds.setNativeOutput` sets an output for all sounds, or removes it with `null`. With an output set, the gate does not wait for the unlock gesture. Previews also use the output.
- `soundURL` makes the absolute URL of the file for a category and a theme. `session.ts` sets the output when the call starts. It removes the output after the leave sound.
- The page sends the request `sound` with the URL and a volume from 0 to 1.
- `CallEngine` has the optional method `playSound`. `NativeVoiceCall` implements it.
- Swift downloads a file at its first play and keeps it in memory. Later plays use the copy. The leave sound still plays while the call stops.

Rules for a sound request:

- The parser accepts an https URL of at most 2048 characters. It refuses all other schemes.
- `CallBridge.allows` refuses the request if the URL does not have the server origin, or if the server origin is not known. The reply is `refused`.
- The download refuses every redirect (`RefuseRedirects`). A redirect gives the status of the redirect, and the engine reports "sound not found".

### Keep-alive

Defect found in the device test: the last other person left while the app was in the background.
A person who joined again could not be heard, also after the app came to the front.
A rejoin with the app in the front did work.

The probable cause is in two parts.
WebRTC stops the audio with the last peer connection.
iOS does not let an app in the background start the microphone again.
The cause is probable, not proven, because the Xcode audio log lines were not recorded.

The fix is `CallKeepAlive` (`ios/chalk/Call/CallKeepAlive.swift`):

- It holds two peer connections inside the app, from the start of the call to its end. One sends the microphone track to the other.
- The receiving side disables its track, so the phone does not play the microphone.
- If the pair cannot start, the call stops and the request fails with `peerFailed`.
- Debug builds also have `AudioSessionLog`. It prints when the audio starts and stops. Use it to check the cause.

Result: the device test passed after the fix.
Consequence: the microphone indicator stays on while the user is alone in a room.

### Candidate order

Defect found in the device log: a local ICE candidate could be sent before the first offer or answer.
The receiving side drops a candidate of a peer that it does not know.

Now `NativeVoiceCall` holds the local candidates of a peer in `heldIce` until the first description is sent.
`sendDescription` sends the description, and then the held candidates in order, including the end marker.
The test "a local candidate never overtakes the first description of its peer" failed before the fix and passes after it.
A later device run used this fix (see "Device run"). The page log order of candidate and offer was not checked on the device.

### Tests

- `native-call.test.ts` has two new tests: the prefs reach each peer once for each change and a sound reaches the app, and the candidate order.
- `native-output.test.ts` is new, with two tests for `soundURL` and `setNativeOutput`.
- `CallRulesTests.swift` covers the new requests, the origin rule, and the refusal of redirects.
- `node test.mjs` passes 2084 tests. `xcodebuild test` on the simulator passes 49 tests in 10 suites.
- `tsc`, the build, `go build`, `go vet`, `gofmt`, and `go test` are clean.

### Device run

The run was on 29 November 2026, with a Debug build and two accounts on one network.
These checks passed:

- The sounds for someone leaves and someone joins, and the sounds for the own leave and join.
- Volume low and above 100 percent, mute for one person, mute after deafen and undeafen, and the volume kept after a rejoin.
- Background audio in both directions.
- Leave and rejoin in the background after 3 s and after 60 s, and with the screen locked. These passed after the keep-alive fix.
- Six of six negotiations connected.

A second run was on 29 November 2026, after the candidate fix, with the rebuilt server and the Debug app.
These checks passed:

- The phone joined second, so the phone sent the offer. Both sides heard each other.
- The phone left and joined again two times. It connected each time.
- The message chime played on the phone during the call.
- The leave tone on hang-up. The owner reported that it was ok.

The run did not check the log order of candidate and offer on the device.

This was not recorded:

- A call through the TURN relay. The test network could not reach the relay. So the candidate fix is not tested where only a relay path exists.

## 140-5a record

Slice 140-5a adds the native call screen.
It is in Debug builds only until slice 140-9, so it has no `CHANGELOG.md` entry.
The screen shows no video yet. A tile shows the face of the person, and slice 140-5b adds the video.

### Design

- The page builds the view model in `web/src/voice/call-view.ts`. `web/src/components/NativeCallView.tsx` sends it to the app and does what the user did there.
- Swift draws the model in `ios/chalk/Call/CallScreen.swift`. In this slice it decides nothing about the layout. Slice 140-5d changed this (see "140-5d record"). `CallViewModel.swift` has the types and the parser. `CallViewBridge.swift` has the handler and `CallScreenState`.
- The page uses the native screen only if the `chalkCallView` handler exists (`nativeViewHandler()` in `web/src/voice/native-view.ts`).
- On an iPad, the app opens the same full-screen view over the desktop layout. A new call opens it, and a tap on the call rail opens it.
- The colors, the text scale, and the font kind (`mono`, `sans`, or `serif`) follow the theme of the page. Web fonts, special theme shapes, and seasons do not.
- The screen hides while a page dialog, a lightbox, or the pinwall is open. It also hides while the privacy screen, the what's-new dialog, or the avatar-nudge dialog is open.
- A phone on its side shows at least two columns, with the chat button and the controls in one row.
- This slice drew the same layout as the web view: the page chose the columns, the stage, the strip, and the corner. The owner then asked for a new grid, because a tile that is wider than tall crops an upright camera picture. Slice 140-5d replaced the layout (see "140-5d record"). The controls row stays.

### Bridge

The handler `chalkCallView` answers only the main frame of the server origin.
The version is 1.

| Request | Meaning |
| --- | --- |
| `show` | The `model` is a JSON string of at most 64 KiB. The app refuses another version or a shape that it cannot draw. |
| `hide` | Hides the screen. |
| `face` | A JPEG picture, base64 text of at most 256 KiB. The app keeps at most 64 pictures. |

The app reports what the user did as the window event `chalk-ios-call-ui`.
The page checks each event (`parseUIAction`).

The leave button has a fallback.
After the app reports a leave, the page has 3 s to hide the screen.
If the screen is still on, Swift stops the call and hides the screen.
A page load, a crash of the web content process, and a switch of the server clear the screen.

### Tests

- `web/src/voice/call-view.test.ts` and `web/src/voice/native-view.test.ts` test the model and the event parser. `ios/chalkTests/CallViewTests.swift` tests the parser, the requests, the actions, and the leave fallback.
- `xcodebuild test` passes 58 Swift tests on the iPhone simulator and on the iPad simulator. A Release build succeeds.
- A UI test with real taps ran in the simulator against a browser in the same room. The UI test project is not in the repository.
  - The iPhone run covered sign-in, the lobby, join, mute, and deafen. It also covered the person sheet and volume, settings, chat, the call bar, the swipe, rotation, the background for 8 s, and leave.
  - The iPad run covered opening the room, join into the native screen, and the person sheet (open and close). It also covered settings, chat, the call rail button back to the screen, rotation, and leave.
  - The iPad run did not cover mute, deafen, the volume slider, the swipe, the lobby, the composer, or the background.
  - A join from a second device of the same account was refused during a run. This is expected.
  - The error text on the native screen was not looked at.
- Finding: the simulator abort is a race in the audio of the simulator. The crash threads and the log show this order:
  1. A UI system sound starts on the aggregate audio device.
  2. About 5 ms later, the aggregate is rebuilt while WebRTC starts the microphone.
  3. The sound waits for a cycle of the old device.
  4. About 9 s later, AudioToolbox aborts the app (RPC timeout) in `AURemoteIO::Initialize`.
- What plays the sound is not known. Public reports show the same abort and only skip the audio. None has a fix.
- Fix: in the simulator only, the engine activates the audio session and waits 1 s before it creates the keep-alive connection. A device build does not contain this code.
- Evidence: with the original code, 4 of 4 runs crashed. A control with cold joins crashed 2 of 3 times. With the fix, 0 of 5 cold joins crashed, and the later runs had no crash. The sample is small.
- The final tap runs had the sound on, on new simulators.
  - The iPhone run passed the full list and the speaking mark of the bot. Packets flowed both ways.
  - The iPad run passed its shorter list.
- A tap while the screen slides in (0.16 s) can hit a tile that passes under the finger. The test robot did this in 4 of 70 closes. No tap and no page message was lost. This is left as is.
- Simulator cookies survive an uninstall, in a device-wide cookie file. The keys do not survive. This is not checked on a device.
- Not tested in the simulator: sound quality by ear, real avatars, real video, a theme change, the lock screen, and the switch to the earpiece. The device run below covered all of these except real avatars and real video.

### Device run

The owner ran the device test of slice 140-5a on 29 November 2026.
The device was an iPhone 17 Pro with a Debug build.
The server was the development server on the same network. The second person was a desktop Chrome.
The server has slice 142-4, so this run was also a native call on a server with that slice.

All 14 steps passed:

1. Join.
2. Audio in both directions, without stutter.
3. The speaking ring and the level bars.
4. The speaker and the earpiece.
5. Mute and deafen.
6. Volume and mute for one person.
7. Chat and the call bar, without a keyboard on top.
8. Swipe to close the screen, and open it again.
9. A theme change.
10. Rotation.
11. One minute in the background, without stutter.
12. One minute with the phone locked, without stutter.
13. Leave.
14. Swipe the app away. The call ends for the other side.

### Still open on a device

- A real avatar picture. The run reported no result.
- A physical iPad.
- The error text on the native screen.
- A call through the TURN relay.
- Real video. Slice 140-5b added it, and its device run covered it (see "140-5b record").

## 140-5b record

Slice 140-5b makes a native call receive the cameras and the screen shares of other people.
The native call screen shows them.
It is in Debug builds only until slice 140-9, so it has no `CHANGELOG.md` entry.

### Design

- Each native peer connection has a `recvonly` video line (`addTransceiver` in `CallEngine.swift`). An answer cannot add a video that the offer has no line for. This is the rule of 103-1.
- The peer connection factory has the full decoder set (`RTCDefaultVideoDecoderFactory`). The factory without arguments decodes H.264 only, and a browser can send VP8, VP9, or AV1 too.
- The app draws each video with a Metal view (`CallVideo.swift`). A tile of the call screen shows the video, or the face while there is none.
- The page adds the video references to the tiles of the native call screen only (`withNativeVideo` in `web/src/voice/call-view.ts`). Web surfaces still show no video of a native call, because they can draw only a `MediaStream`.
- A tile names its video with `source` in the view model. The value is the peer key and the stream ID, joined with `|`.
- The page knows a camera from a screen share by the sealed `screen_add` signal of the peer. A stream that the peer announced is a screen share. Another stream is a camera.
- A camera counts while pictures arrive. It is stale after 3 s without a picture. A screen share counts from its first picture on, because a still share can send no frames.
- A web client that turned its camera off sends black frames or none. So the app looks at the picture two times a second and does not count a black picture (`FrameWatcher`). It does not depend on the `video_on` flag of the roster.
- Program audio of a screen share has its own volume and mute flag, and it is not counted as speech. The speaking mark ignores the audio streams that the peer announced as screen shares.
- In a native call, the page makes no audio elements (`VoiceSinks` in `VoiceDock.tsx`). The app plays the audio. Before, the play of an empty stream failed, and the page showed a false "tap anywhere to turn on the sound".

### Bridge

Both bridge versions stay 1, because the additions are not breaking.

| Name | Meaning |
| --- | --- |
| `videos` (event) | `{key, videos: [{id, seen, fresh}]}`. The `id` is the stream ID. `seen` is true after the first picture that is not black. `fresh` is true while such pictures arrive. The event goes out only when the list changes. At most 16 videos. |
| `screenVolume` (request) | `{key, streams, volume, muted}`. The `streams` are the stream IDs of the screen shares of the peer, at most 16. The volume is 0 to 2. |

An app that does not know `screenVolume` refuses it, and the page logs this and the call goes on.

### Known limits

- An almost black camera picture shows the face.
- The last picture stays up to 3 s after a camera goes off.
- The sender sends full quality. The receiver sends no request for less.
- On an iPad, the desktop room panel under the call screen shows no video.

### Tests

- 63 Swift tests and the web tests.
- A run in the simulator, with sound, against a browser bot:
  - camera on at join, off, and on again
  - a share with sound beside the camera
  - the camera off during the share
  - the end of the share
  - leave and rejoin, so that both offer directions run
  - double tap, and the sheet for the large view
  - landscape
  - 12 s in the background, and back
  - close and reopen
  - settings
  - leave
- Control for the program audio filter: without it, the speaking mark was on in 16 of 16 samples. With it, the mark was on in 0 of 16.
- No new crash.
- Not tested:
  - a device
  - more than one other person
  - senders in Firefox or Safari
  - AV1 or VP9 senders explicitly
  - the relay
  - an older server page with this app

### Device run

The owner ran the device test of slice 140-5b on 29 November 2026.
The device was an iPhone 17 Pro with a Debug build.
The server was the development server. The second person was a desktop Chrome.

Eleven of the 12 steps passed. Step 11 gave a finding. The steps were:

1. The camera of the other person shows.
2. The camera goes off and on again.
3. A screen share with sound.
4. Volume and mute of the shared sound only.
5. The shared sound gives no speaking ring.
6. Double tap for the large view, and back.
7. Rotation.
8. One minute in the background, and back.
9. One minute with the phone locked, and back.
10. The end of the share, leave, and rejoin with the camera.
11. Five minutes with the camera and the share together. This is the step with the finding.
12. Leave.

In step 11, the phone did not get warm.
The camera picture of Chrome was not smooth while the share with a playing video ran.
It was smooth again after the share stopped.
See "Camera copy during a share" in "Open points".

### Still open on a device

- A physical iPad.
- An avatar picture.
- A call through the relay. The owner tests it on the production server.
- More than one other person.
- Senders in Firefox or Safari.
- This app with an older server page.

## 140-5c record

Slice 140-5c makes a native call send the own camera.
It is in Debug builds only until slice 140-9, so it has no `CHANGELOG.md` entry.

### Design

- The `hello` reply has `camera: true`. The page shows the camera button only then, so an older app keeps working.
- The camera is one track for all peers. It is in the stream of the microphone, so a web client takes it as the camera.
- The first open adds the track to each peer connection, and the page sends one new offer to each peer. Camera off and on again sends no offer.
- The facing preference sets the front or the back camera. The action `flip` changes it.
- The self-view is mirrored for the front camera only. It is in the corner or on the own card. Slice 140-5d changed this (see "140-5d record").
- Camera off, the app in the background, and leave close the camera.
- The camera orders run one after the other through `CameraSwitch`. The newest order wins. The close checks that the capture session stopped (see "Camera that stayed on" in the 140-5d record).
- Camera off and the background send black pictures. A track without frames freezes on the other side.
- A black picture is a pixel buffer with the size and the rotation of the last camera picture, never an I420 buffer. `CameraGate` sends it (see "Device run and crash").
- The page announces the background and the return with `video_on`.
- The budget uses `divideBudget` of the web engine, with the join probe. One peer gets at most 1.5 Mbit/s.
  The app halves the picture size below 900 kbit/s, and quarters it below 350 kbit/s.
- The capture is 720p at 30 frames each second.
- The app sets no codec preference. The simulator run used VP8. On the phone, H.264 hardware encoding was in use.
- In the simulator, a generated moving bar stands for the camera. It is compiled for the simulator only.

### Bridge

Both bridge versions stay 1, because the additions are not breaking.

| Name | Meaning |
| --- | --- |
| `camera` (request) | `{on, front}`. Opens, turns, or closes the camera. |
| `budget` (request) | `{audio, camera}`. The highest bit rates for each peer, in bit/s. |
| `camera` (event) | `{running}`. False if the system took the camera away, true if it gave it back. |

### Not in this slice

- The diagnostics drawer for a native call. The plan named it for 140-5c. It moves to 140-9.
- Background blur. It is slice 140-7.

### Tests

- 2119 web tests and 65 Swift tests.
- A run in the simulator against a browser bot that measured what it received:
  - camera on
  - flip to the back camera, and to the front camera
  - camera off (black pictures, `video_on` false)
  - camera on
  - background (black pictures, `video_on` false), and return
  - leave, and rejoin with the camera on
  - both cameras at once with the corner view, in landscape
- No crash.
- Not tested:
  - the limits of the budget under load
  - more than one other person
  - receivers in Firefox or Safari

### Still open on a device

The own view after quick camera toggles is closed. The device run of 140-5d showed the own picture every time, with 10 toggles at different speeds.

- The permission question.
- Both cameras.
- An upright picture in both orientations.
- The mirror in the self-view only.
- Background and lock.
- A system phone call.
- Heat after 5 min.
- The orange and green dot off after camera off and after leave.

## 140-5d record

Slice 140-5d gives the native call screen its own tile grid.
It is in Debug builds only until slice 140-9, so it has no `CHANGELOG.md` entry.

### Problem

The call screen of slice 140-5a drew the layout of the web view.
The tiles were wider than tall, so they cropped an upright camera picture of a phone.
The owner asked for a new grid.

### Design

- The page sends all tiles in order, and the key of the large tile. The new fields are `tiles` and `focus`. The bridge version stays 1.
- An older page sends the old fields (`stage`, `strip`, and `corner`). The app builds the tile list from them (`allTiles` in `CallViewModel.swift`).
- The app owns the geometry (`CallGrid.swift` and `CallStage.swift`). The page does not know the size of the area.
- The page does not send your own screen share, because the app does not show it back to you.

The layouts:

- Two people: the other person fills the stage. The own camera floats above it and the user can drag it to a corner. The camera keeps the corner when it goes off and on.
- Three or more people: a grid with the largest tiles. On an upright area, the width of a tile is 0.6 to 1 of its height. Otherwise it is 0.75 to 1.78 of its height.
- A screen share is large until the user chooses everybody. A new share resets that choice. The other tiles are in a strip, and your own tile is last.
- A double tap on a tile, or the person sheet, makes a tile large. This works with three or more tiles. The page keeps the choice (`focusOf` in `call-view.ts`).

The pages:

- A page holds as many tiles as keep sides of at least 150 points, and at most 12 tiles. An upright phone holds 6, a phone on its side holds 4, and a tablet holds 12.
- The user swipes between pages. Dots show the page.
- The own tile stays on the first page.
- A person on another page who speaks for 1.5 s takes the place of the person on the first page who is silent longest.
  This happens only if that person did not speak in the last 5 s, and only while the first page is in view.
- While a page is not in view, a button names the speaker and goes to that page.

### Rejected

- Paging by the page. The page does not know the geometry.
- A fixed grid with two columns.

### Tests

- 2121 web tests. One new test: two quick taps at the first opening open the camera one time. It failed before the fix and passes after it.
- 76 Swift tests in the permanent suite. They ran after the last change, on the iPhone simulator and on the iPad simulator. Three are new (`CameraSwitchTests`).
- A test of `native-call` failed sometimes under load. Late work of an earlier test pinned an old identity in the shared test store. Each pair of sides now has its own names. This was a fault of the test only.
- Debug and Release builds for a device succeed.
- Rendered states of 1 to 9 people, with a share and on its side, on the phone and on the tablet.
- A run in the simulator with five people (four browser bots, three cameras, two screen shares). It covered these checks:
  - No tile is wider than tall.
  - A tile becomes large, and goes back.
  - A share is large by itself.
  - Two pages.
  - Rotation.
  - The background.
- A one-to-one run in the simulator with the floating own camera.
- Not tested in the simulator:
  - The camera hardware. The simulator has none.
  - More than five real people. The server limit is 5.
  - The move of a speaker with real audio.

### Device run

The owner ran the slice on the phone on 29 November 2026. These steps passed:

- The one-to-one layout.
- The drag of the own camera to each corner.
- Camera off and on 10 times at different speeds. The own picture was there every time. This also closes the self-view check of 140-5c.
- A screen share that is large by itself.
- A double tap on a tile.
- Rotation.
- The person sheet, and closing it.

A third account did not run. The owner accepts this without a test, so the checks for three or more people are not done.

### Camera that stayed on

One step failed. The camera button was tapped three times very fast, starting from on. The picture was gone, but the green camera indicator of iOS stayed on. The camera hardware still ran. This is relevant for privacy. It happens in Debug builds only.

Two faults were found by reading the code:

- The page did not block a second tap while the first opening ran, so it sent two camera opens. The app stored its camera only after the open, so each open made its own camera object. The app kept one of them, and nothing closed the other. A web test reproduces this half. It was red before the fix and is green after it.
- The on and off orders of the camera could overlap, and nothing checked that the hardware stopped.

It is not proven which fault caused the case of the owner. Both are fixed:

- The page opens the camera one time (`cameraOpening` in `native-call.ts`).
- The app stores the camera before it opens it. `cameraAdded` records that the peers have the track.
- `CameraSwitch` runs the orders one after the other. The newest order wins.
- The close checks that the capture session stopped and has no inputs. It tries up to three times. A DEBUG line prints the result.
- An open whose permission answer comes after a newer request does not start.

The owner tested the fix on the phone. All six checks passed:

1. A double tap on the camera button at the first opening in the call leaves the camera on.
2. After the camera goes off, the green indicator goes out.
3. With the camera on, three very fast taps turn it off, and the indicator goes out.
4. Step 3 five times at different speeds gives the same result.
5. Two fast flips and then off: the indicator goes out.
6. Leaving the call with the camera on: the indicator goes out.

The cause of the first failure is still not proven. The checks show that the indicator goes out in these cases.

### Still open on a device

Not run: a call with three or more people, the pages (swipe, dots, speaker button, and the move of a speaker), a new share, and the choice of everybody.

## 140-6 record

### Design

The window is the system video-call PiP: `AVPictureInPictureController` with an active video-call content source.
It draws through a sample buffer layer, because iOS does not let Metal draw in the background.
The background mode `audio` is enough. The slice adds no permission, no entitlement, and no dependency.
The server and the bridge do not change.

When the window opens:

- It opens by itself when the app leaves the screen while the video of another person arrives. This includes the case that the user reads the chat, because the anchor view is not part of the call screen.
- The pip button on the call screen opens it by hand. Then it floats over the chat too, and it stays when the user comes back.
- A window that opened by itself closes when the app comes back.
- An open window ends with the call.

Which video the window shows:

- The app chooses the video in Swift (`PipChoice`), so the choice works while the page hides the call screen.
- First the large tile, then a screen share that the user did not hide, then the person with a camera who speaks for 1.5 s. Silence keeps the picture.
- If no video arrives, the window shows the letter of the last person and stays open.
- The name is at the bottom left. The window has the shape of the picture.

Without a video and without an open window, the app drops the controller.
In the simulator, iOS opened the window in spite of `canStartPictureInPictureAutomaticallyFromInline = false`, with a stale letter while the user was alone in the room. The drop fixes this.

### Rejected

The own camera during PiP.
On an iPhone it needs the `voip` background mode or an Apple entitlement (`AVCaptureSession.h`, `multitaskingCameraAccessSupported`).
Developers report that App Review refuses `voip` without VoIP pushes, and PushKit is rejected for chalk.
So the own camera pauses outside the app, as in 140-5c. The owner can revisit this.

### Second fault, in the live run

The live run showed "call setup with a peer failed: transaction aborted".
An IndexedDB transaction of the page was aborted around the change to the background.
The database access in that path is the key lookup of the fingerprint check. That this lookup caused the error is concluded from reading the code and was not observed directly.
The check failed closed, but the signal was lost.
Now `trustedKey` in `native-call.ts` runs a lookup that throws up to 5 times, with short pauses.
A missing or changed identity is an answer, and the lookup does not run again.
A lookup that keeps throwing still refuses the signal. The check stays fail-closed.

### Tests

- 3 new Swift tests (79 in total), on the iPhone and the iPad simulator.
- 3 new web tests (2124 in total).
- Debug and Release device builds succeed.
- Live run on an iPad simulator, with a browser as the other side. Passed: the window opens on Home, the picture keeps moving, the window closes on return, the button, the window floats over the chat, it stays with Home and return, and it closes on leave.
- Live run, during PiP. Passed: camera off, camera on, share start, share stop, and the other side leaves.
- Live run, alone in the room: no window and no button.
- The iPhone simulator reports that PiP is not supported, so the simulator runs covered the iPad only.

### Device run

The owner ran the device checklist on 29 November 2026, on an iPhone. The other side was a desktop browser. All eleven checks passed:

1. Call with the camera of the browser on, go Home: PiP opens and the picture moves.
2. Two minutes outside the app, talking: the sound is fine both ways, and the picture keeps moving.
3. Back into the app: PiP closes, and the call screen is normal.
4. Chat open, go Home: PiP opens.
5. The pip button, then the chat: the window floats over the chat.
6. During PiP, the browser turns its camera off, turns it on, and shares a screen: the window shows the letter, the picture, and the share.
7. Own camera on, go Home, come back: the browser sees the letter, then the camera again.
8. Lock during PiP, then unlock: the sound goes on, and the picture returns.
9. A phone call during PiP, declined: the microphone is muted, and nothing is stuck.
10. The other camera off, go Home: no PiP, and the sound goes on.
11. Leave the call: PiP closes.

The run did not record the codec of the received video. Hardware H.264 decoding in the background is not confirmed.

### Still open on a device

The owner did not test these:

- A rotated (upright) phone camera of another person.
- Heat and battery over a long PiP.
- A speaker change with real voices.
- A physical iPad.
- Other browsers as the other side.
- Hardware H.264 decoding in the background (the codec was not recorded). The report of 29 November 2026 closed the check for decoding (see "140-9c record"). The check for decoding in the background is not run.

## 140-4 record

### Decision

Decision of the owner, 29 November 2026: the gate uses the statistics of WebRTC and not an own audio device. Push to talk and push to mute get a hold button on the call screen. The tested audio path does not change.

### Measured in the simulator

- The media-source audio level keeps updating while the track is off, about 10 times each second. So the gate can read the level of a closed microphone.
- The input gain cannot be set (`isInputGainSettable` is false). This was measured in the simulator only.
- So the gain slider has no effect in a native call. In the app, the settings hide it. They also hide echo cancellation, noise suppression, and automatic gain control, because iOS does these itself in a native call.

### Design

- `MicGate` in `ios/chalk/Call/MicGate.swift` is a port of `nextGate` in `web/src/voice/vad.ts`, with the same test cases.
- The gate runs in Swift, because the page sleeps in the background.
- The level is the WebRTC peak divided by 2. This is an estimate for the RMS scale of the web thresholds.
- The gate looks every 50 ms, so the start of a word can be cut.
- A hello reply with `"mic": true` tells the page that the app has the gate. The new requests are `mic` (the settings), `key` (the key of push to talk), and `meter`. The new events are `gate` and `mic` (the level).
- The meter in the settings reads the level of the running call. A request starts the events, and they stop after 1 s without a request. So the settings do not open a second microphone during a native call.
- With "when i speak", the mute button lights while the gate is open. The own tile follows the gate too.
- VoiceOver switches the hold button with a double tap.

### Fails toward silence

- The settings reach the app before the room join and before any peer.
- An app that has a gate but refuses the settings stops the join.
- A missing level counts as silence.
- Mute wins over the gate.
- The held button ends when the touch is cancelled, when the screen hides, or when the app is not active.
- In push to talk, while the call screen is closed (chat), there is no button, so nothing is sent. The same holds in the background.
- An older app without the gate (a hello without `"mic"`) always transmits, as before.

### Tests

- 10 new Swift tests (89 in total), on both simulators.
- 6 new web tests (2130 in total).
- Debug and Release device builds succeed.
- Live run in an iPhone simulator, with a browser as the other side. The table shows the energy that the browser received, in units of 1e-6 of WebRTC energy. The open values depend on the room noise.

| Mode and step | Energy received |
| --- | --- |
| Push to talk, idle | 0.004 |
| Push to talk, held | 418 |
| Push to talk, released | 0.003 |
| Push to talk, held while muted | 0.003 |
| Push to talk, background | 0.003 |
| Push to mute, idle | 656 |
| Push to mute, held | 0.004 |
| Push to mute, released | 11710 |
| "When i speak", threshold above the noise | 0.004 |
| "When i speak", threshold below the noise | 1150 |
| "When i speak", background | 258 |
| Always on | 371 |

The mute button light came after this run. It has unit tests only.

### Device run

The owner ran the checklist on an iPhone on 29 November 2026. The other side was a desktop browser. All eleven steps passed:

1. Always on: the call transmits, as before.
2. The meter in the settings during a call moves with the voice. The thresholds can be set, so the estimated factor 2 fits the voice of the owner on this phone.
3. "When i speak": the mute button lights, and the browser hears speech only.
4. The start of words: the cut is acceptable to the owner. So the statistics gate stays, and the own audio device is not necessary.
5. "When i speak" in the background: the browser hears the voice.
6. Push to talk: the call is silent until the owner holds the button.
7. Push to talk, the finger slides off the button and lets go: the call is silent.
8. Push to talk, the owner holds the button and swipes Home: the call is silent.
9. Muted and held: the call is silent.
10. Push to mute: the call works as the mode says.
11. A mode change during the call takes effect at once.

### Still open on a device

- An iPad.
- VoiceOver.
- Another phone model, or a headset microphone. The factor 2 is tested with one voice and one phone. The behavior with a headset is unknown.

## 140-7 record

Slice 140-7 blurs the room behind the person in the own camera of a native call. It is in Debug builds only until slice 140-9, so it has no `CHANGELOG.md` entry.

### Design

- `CameraBlur` in `ios/chalk/Call/CallBlur.swift` uses `VNGeneratePersonSegmentationRequest` (Vision) and Core Image. It adds no dependency.
- The strength is the same as in the web client: 14 px at 720 px.
- The result is an upright pixel buffer, so the rule "never an I420 buffer to a sent source" holds.
- The own view shows what the other people get.
- The setting is the one of the web client, for each device. It takes effect during a call.
- `CameraBlur` works on its own queue, one picture at a time. A picture that comes during the work is dropped.
- If a picture costs more than 45 ms on average, the mask changes to the fast quality. The blur never turns itself off. The web engine does turn it off, with a notice.
- The bridge has a new request `blur`. A hello reply with `"blur": true` tells the page that the app can blur.
- The settings hide the camera preview during a native call, because the app has the camera.

### Fails toward privacy

- If there is no mask, the whole picture is blurred.
- A picture that cannot be drawn is not sent.
- The app gets the setting before the camera opens. If the app refuses the setting, the camera stays closed.
- A picture in work at a change or at the close is not sent (an epoch counter in `CameraGate`).
- The web engine sends the sharp picture until the blur is ready, or after it failed, with a notice. This difference is intended.

### Tests

- Seven new Swift tests: 96 in total, on both simulators.
- Three new web tests: 2133 in total.
- Debug and Release device builds compile.
- The simulator has no person segmentation, so there everything is blurred.
- The same file compiled as a Mac program, with a public-domain portrait: the person stayed sharp and the room was blurred in all four rotations, square and wide. A picture took about 9 ms on that Mac.

### Live run in a simulator

A live call in an iPhone simulator, with a browser as the other side. The steepest edge in the received picture:

| Step | Edge |
| --- | --- |
| Blur off | 134 |
| Blur on | 8 |
| After camera off and on | 9 |
| After a flip | 13 |
| After the background | 8 |
| After a rejoin | 11 |
| Blur off again | 134 |

### Device run

The owner ran the checklist on an iPhone on 29 November 2026. The other side was a desktop browser. All eleven steps passed.

| Step | Result |
| --- | --- |
| 1. Switch blur on during the call | The person is sharp and the room is blurred, also in the browser. |
| 2. Move, and leave the picture | The blur follows the person. When the person is gone, everything is blurred. |
| 3. Smoothness | Smooth. |
| 4. Turn the phone | The picture is upright and nothing is stretched. |
| 5. Flip to the back camera | Passed. |
| 6. Camera off and on several times | The browser never showed a sharp picture. |
| 7. Leave and rejoin with camera and blur on | Blurred from the first picture. |
| 8. Home and back | Blurred. |
| 9. Five minutes with blur | The phone was warm, and the owner rated it acceptable. |
| 10. Blur off | The picture is sharp at once. |
| 11. Camera off | The camera indicator goes out. |

The device run closed these checks: quality and speed on a phone, heat, the first pictures while the model loads, and turning the phone with blur on.

### Still open on a device

- An older phone.
- The console line for the fast mask. The call report of 29 November 2026 closed this check: the phone used the better mask (see "140-9c record").
- PiP and blur together.
- An iPad.

## Parity check

This is a reading of the code before slice 140-9d, not a run. Slice 140-9d switched the engine on after it. It lists what a call in the app can do today with the web engine and not with the native engine, after slice 140-4. Slice 140-7 closed the gap "background blur".

- The choice of the microphone, and of a camera device other than front and back.
- A live change of the relay-only setting. In the native engine it applies to new connections.
- The board and tile pop-outs on the iPad desktop layout. The native engine gives PiP instead.
- Parked media after a dropped WebSocket. In the native engine the call ends and joins again.
- The full diagnostics drawer. Slice 140-9c closed this gap (see "140-9c record").

Items that are not certain or are not run:

- Own screen share. The earlier reading said that Safari has no `getDisplayMedia`, so nothing is lost. The live run of 140-9a showed a share button in the web call in the web view of iOS 27 in the simulator, so `getDisplayMedia` exists there. It is not tested if a share from the web view works on an iPhone. If it works, the switch (140-9d) takes it away until slice 140-8 is built.
- A boost above 100 % and the hidden share (it still decodes natively) are not run.

Faults and unknowns:

- Fault, closed by slice 140-9a: if the bridge versions of the page and the app differed, the join failed. Now the call runs in the page.
- Question, closed by slice 140-9a: the native screen covers the web call panel on the iPad (see "140-9a record").

## 140-9a record

Slice 140-9a gives web calls if the app and the page do not fit together.
The code is in `web/src/voice/native-support.ts`.

- The page asks the app one time for each page load (`askApp`, `nativeCalls`). Both handlers must exist, the engine version and the screen version must match.
- A missing handler, another version, a refusal, a bad answer, or no answer in 3 s gives web calls. The reason goes to the diagnostics.
- The engine choice, the call screen, and the settings read the same answer. Before, a version mismatch made the join fail.
- `hello` carries the version of the call screen (`view`). An app without it counts as 1.

The iPad check is from the code:

- The board and the pop-outs appear only for web video, so a native call shows neither.
- The call rail hides the share button in a native call and where the device cannot share.
- The native screen covers the web call panel, as the iPad runs of 140-6 showed.

Tests: five new web tests (2138 in total), 96 Swift tests on both simulators, and both device builds.
A live run in an iPhone simulator passed. A page with a wrong version on purpose ran a web call with video in the web call screen. A matching page got the native call.

Found in that run: the web call in the web view of iOS 27 in the simulator shows a share button, so `getDisplayMedia` exists there (see "Parity check").

Finding for slice 140-9b: after a dropped connection, the native engine closes the microphone. iOS does not let an app in the background open it again (see "140-3b record"). So a drop in the background ends the call. Slice 140-9b must keep the engine running.

Quick device check on 29 November 2026, on an iPhone. The owner reported it as a quick test that looked good, not step by step. These three points passed:

- A native call works as before.
- A native call works after a cold start of the app.
- The settings show no input volume outside a call.

## 140-9b record

Slice 140-9b lets a call survive a dropped connection and a reload or a crash of the page.
iOS does not let an app in the background open the microphone again, so the app keeps its audio.

The design:

- The request `park` closes the peers and the camera, and silences the microphone track. The engine keeps running for 30 s (`CallProtocol.parkSeconds`). The microphone indicator stays on as long.
- The next `start` takes the engine over. The reply to `hello` has the flags `park` and `parked`.
- A page load or a crash of the page parks the engine. Before, it stopped it.
- A leave of the user stops the engine at once. After 30 s, the engine stops.
- A `start` in the background without waiting audio fails with the text "the app is in the background". Without the refusal, the call would have a silent microphone.
- After a crash, the app says in `hello` that audio waits (`parked`). The page keeps the room ID in local storage (`crash-hint.ts`). Only both together join, and only if the call ran for 20 s or more, so a crash cannot loop.

Four more faults came up in live runs. All four are fixed:

1. iOS aborts most IndexedDB transactions of a page in the background. In one measurement, 6 of 9 reads failed in 10 s, so the rejoin could not read the identity. A read that aborts while the page is hidden now runs again, up to 40 times with 150 ms between runs. A write never runs again, because a late write could bring back a key that a logout removed.
2. After a slow reconnect, an answer to an abandoned socket was checked against the handshake of the next socket, and the client stopped for good. Each answer now belongs to its socket. In the background, the page uses the server key that it already read.
3. On a phone, only the channel on the screen gets its key. A rejoin after a reload waited for ever. The rejoin now asks for the key.
4. The page reset the voice session at each load while the page still started. The reset deleted the rejoin hint. This fault concerned every client, not only the app.

The reset rule is now this:

- The voice session resets at once only at a real logout, that is, if the page was signed in before.
- A login stage of a page that starts resets after 3 s, if the login stage is still there (`resetVoice`).
- The page does not reset while it is in the `bootstrapping` stage.

Tests: 21 new web tests (2159 in total), 96 Swift tests on both simulators, and both device builds.

Live run in an iPhone simulator, with the app in the background:

- 8 s without network: the call rejoined 1 s after the network came back, and sound arrived.
- 45 s without network: the audio had stopped. The app reconnected, and the call came back when the user opened the app.

Live run, page process killed in the foreground: the call was back after 3 s.

Live run in an iPhone simulator, page process killed four times in one call, three times in the foreground and one time in the background:

- The call was back after about 3 s each time.
- Sound arrived each time.

A leave followed by a crash: the call did not rejoin.

In an earlier run, one crash did not bring the call back. The cause is unknown. After this run, the reset rule changed (see the list of four faults), and then four of four crashes came back.

`hello` also carries `crashed`. If the page crashed and the call was shorter than 20 s, the page also clears the note of a reload, so a crash cannot loop. Unit tests cover the parts of this rule. It did not run live after the last change.

The call screen does not open again after a rejoin. The call bar shows the call.

Device run on 29 November 2026, on an iPhone, with a desktop Chrome as the other side. All seven checks passed:

1. Flight mode for 10 s with the app open: the phone was back in the call.
2. Flight mode for 10 s with the app in the background: the other side heard the phone again.
3. Flight mode for 1 min with the app in the background: the microphone indicator went out, and the call was back when the owner opened the app.
4. Wi-Fi off and mobile data on: the call continued after a short gap. The run did not record if a relay was used.
5. Muted before the drop: the phone was back and still muted.
6. Camera on before the drop: the phone was back with the camera.
7. Leave the call, then flight mode: the phone stayed out of the call, and no indicator showed.

The owner also did a quick check, and reported it as a quick test that looked good, not step by step. These points passed:

- Chrome joins the call again after a reload.
- The call does not rejoin after a logout and a login during a call.

Still open on a device:

- A phone call in the 30 s.
- Memory pressure.
- The rule that stops a crash loop, live.

## 140-9c record

The diagnostics of a native call now have the content of the web call.

- Request `stats`: the app returns the entries of seven types of each connection (`transport`, `candidate-pair`, `local-candidate`, `remote-candidate`, `inbound-rtp`, `outbound-rtp`, and `codec`), and the cost of the blur. The page checks the entries again in `parseNativeStats`.
- An older app refuses the request. The report then has the states alone.
- The native engine reports one state for a connection, so the two ICE states read "native".
- `media-stats.ts` gives one line for each stream: codec, size, rate, implementation, losses, and limit. Both engines use it.
- The report has the ICE server URLs. It does not have the username or the credential. It has the network addresses of the people in the call.
- The drawer exists only in the panel of the desktop layout, so a phone user could not open it. The report of the panel and the report of the settings are the same function (`call-report.ts`). The settings have a button to copy it, in the section for calls.

Tests: 4 new web tests (2169 in total), 96 Swift tests on both simulators, and both device builds.

Live run in an iPhone simulator, with a camera and the blur: the copied report had the pair, four streams, the plan, and the cost of the blur. It had no credential.

Device run on 29 November 2026, on an iPhone, on Wi-Fi. The button to copy the report works. The report showed:

- H.264 in both directions, with VideoToolbox.
- The own camera at 720x1280 and 30 frames each second.
- The blur at 22 ms for each picture, with the better mask.
- A direct path, with a round trip of 9 ms.

This closes the open check on hardware decoding (140-6) and the open check on the mask (140-7).

Open on a device: a report over mobile data, and a report over a relay. The owner did not run them.

## 140-9d record

Slice 140-9d switches the native engine on in release builds. A user needs the new version of the app.

- The `chalkCalls` handler and the `chalkCallView` handler are in release builds. Only the probe of 140-1 and the log lines stay in DEBUG.
- The call handler has a new name, `chalkCalls`. The page of v0.13.1 knows `chalkCall`. With the old name, that page would find the handler, make a call with audio only, and have no fallback. With the new name, a page of v0.13.1 finds no handler and makes web calls. A page of an older DEBUG build does not matter.
- The app has a list of licenses. A link on the server selection screen of the iOS app shows it. The file is `ios/chalk/Licenses/licenses.txt`.
- The file holds 24 texts: chalk, the package, WebRTC and its patent grant, and the libraries that the strings of the binary name (BoringSSL, Opus, libvpx, libyuv, Abseil, libsrtp, libaom, dav1d, Protocol Buffers, zlib, and Rust). It also holds the libraries that WebRTC is known to hold: RNNoise, PFFFT, CRC32C, Ooura, the square root, G.711, G.722, and FFT.
- The texts come from the sources of the projects in their current state, not from the exact versions in the binary.
- The package ships only the license of WebRTC.

Tests: 2 new Swift tests (98 in total, on both simulators), 2169 web tests, Debug and Release device builds, and the macOS app builds.

Release build in an iPhone simulator:

- Ten camera toggles.
- A network cut of 8 s in the background. The call joined again and sound arrived.
- The license screen.

The Release build against a server built from v0.13.1 made a web call with video in the web call screen.

Open:

- A Release build on a phone and on a physical iPad.
- A call through a relay.
- An upload to TestFlight.

## 140-8 design

Slice 140-8 is deferred by a decision of the owner on 29 November 2026.
People use screen share from the phone very rarely.
The web call in the app can possibly share a screen today (see "Parity check"), and the switch of slice 140-9d takes this away until this slice is built.
Nothing is built and nothing is tested.
This design is a record for a later start.

- A ReplayKit broadcast extension, `chalkBroadcast`, is a new target in `project.xcproj`, like `chalkPush`. It uses automatic signing.
- A new bundle ID and an app group must exist in the developer account. Xcode registers them at a run on a device. The app gets the app group entitlement.
- The extension scales each picture down, with the longest side at about 1600 pixels. It sends the picture as a pixel buffer with two planes over a Unix domain socket in the app group container. No file with screen content goes to the disk.
- The extension drops pictures while it sends, because its memory limit is about 50 MB.
- If no call runs, the extension ends with the message to join a call first.
- The app listens on the socket only during a call. It checks the size and the format of each picture.
- The app gives a pixel buffer to a second video source. It never gives an I420 buffer (see the rule in "140-5c record").
- The app repeats the last picture while the screen does not change, so that a new peer gets a picture.
- The page sends `screen_add` before the offer, on the chain of each peer, and after an applied offer, as `attachScreenTracks` in `call.ts` does.
- The page sets `screen_on` in `voice_state` and counts the share in the budget with `screenActive`.
- The first version has no program audio.
- The broadcast cannot run in the simulator.

## Open points

- Camera copy during a share: candidate for a later slice, not fixed in 140-5b.
  In the device run of 140-5b, a desktop Chrome shared a screen with a playing video.
  Its camera picture was not smooth during the share. The picture was smooth after the share stopped. The probable cause is from the code and is not measured. While a share runs, `divideBudget` in `web/src/voice/adaptive.ts` limits the camera copy to `CAMERA_THUMB_BPS` (250 kbit/s). `applyBudget` in `call.ts` sets no resolution limit and no frame-rate limit for a camera copy. So the full picture size at that rate probably loses frames. This concerns every receiver, not only the phone. The load of the sending CPU is not excluded. Fix idea: scale the camera copy down while a share runs.
- The runs lasted about 3.5 min, not 5 min. A longer run, for example 30 min, is not measured.
- Unknown: if the first beep of the locked run (state `"running"`) was audible.
- Camera access in the background needs a device check on iOS 17, the lowest supported version.
- Slice 140-4 chose the statistics option, on 29 November 2026. The other options are not built. The own audio device follows only if the gate is too slow in practice (see "140-4 record").
- Export: the package links into release builds, and it contains BoringSSL. Decision of the owner, 2026-12-25: the decision of 16 November 2026 (standard encryption algorithms in addition to those of the operating system) also covers BoringSSL inside WebRTC in release builds. WebRTC uses DTLS-SRTP with standard algorithms. The question of the annual self-classification report stays open (see the export record in `docs/phases/PHASE-136-IOS.md`).
- Licenses: the list in the app was not checked by anyone with legal training. Its texts come from the current sources of the projects, not from the versions in the binary. The package ships only the license of WebRTC.
- `docs/threat-model.md` names the call bridge and the data on it. Slice 140-3a added the bridge, slice 140-3b added two requests, and slice 140-5a added the `chalkCallView` handler. The entry is in the section "The iOS shell (phase 136)".
- The voice fingerprint check in `call.ts` and `native-call.ts` read the identity with `fetchIdentity` and not through the pin store. Slice 142-4 fixed this for both engines: they now get the key through `peerKey`, and a member uses the pin store. A guest trusts the first key of each person in the session. The native engine in the iOS app was not run with a replaced identity.
- A call through the TURN relay is not tested, because the test network could not reach the relay (see "140-3b record"). The candidate fix is not tested where only a relay path exists.

### Device run and crash

The device run was on 29 November 2026, on an iPhone 17 Pro, with a Debug build.
Steps 1 to 9 passed:

- Camera
- Orientation
- Flip
- Mirror
- Both cameras
- Off and on
- Background
- Lock
- 5 min with both cameras: smooth, and the phone was not warm

Step 10 (a phone call that was declined) crashed the app.
Xcode held the app, so it looked frozen.
Steps 11 and 12 (rejoin with the camera on, and the camera indicator after leave) were not tested.

The crash was on the thread `VideoEncoderQueue`, with `EXC_BAD_ACCESS`.
The H.264 encoder of WebRTC (`RTCVideoEncoderH264`) copies an I420 picture into its pixel buffer without a check of the size.
The black picture of this slice was I420 640x360, and the encoder was set to a smaller picture.
So the copy wrote past the end of the buffer.
The encoder scales a `CVPixelBuffer` correctly.

Two checks support this cause:

- The machine code of the encoder.
- A temporary test that gives a large I420 picture to the encoder. The app crashed. The same size as a pixel buffer did not crash.

A smaller overrun does not crash and corrupts memory.
So a run without a crash proves nothing.
The earlier passes of camera off, background, and lock (VP8 in the simulator, H.264 on the phone) must be read in that light.
Why only step 10 crashed is unknown.

The fix has three parts:

- Black pictures are pixel buffers with the size and the rotation of the last camera picture.
- `CameraGate` drops late camera pictures after close.
- `CameraGate` lets only one thread send at a time.

Rule for later slices, blur (140-7) and a later screen share (140-8): never give an I420 buffer to a video source that is sent.

After the fix, 66 Swift tests pass, and the simulator camera run passed again.

### Second device run and self-view fix

The second device run was on 29 November 2026, on an iPhone 17 Pro, with a Debug build and the encoder fix.
The app did not crash.

These checks passed:

- Ten quick camera toggles on the remote side
- A flip while the camera toggles
- Background and lock, three times
- A declined phone call
- Unmute and camera after the declined call
- An answered phone call
- Rejoin with the camera on
- The dots after camera off and after leave

One check failed.
After some toggles, the own small view stayed black until the user turned the phone or flipped the camera.
The remote picture was always right.

The cause was found by reading the code.
The page shows the self tile before the camera is open.
Nothing made the call screen look again when the camera opened.

The simulator reproduced the fault with a camera that opens as slowly as a real one (500 ms).
Before the fix, 10 of 10 toggles ended without the own picture.
After the fix, 0 of 10 did.
In the simulator, a missing picture shows the letter.
The phone showed black.
So the phone must show that the fix works.

The fix has these parts:

- The engine reports each change of a video, with `onVideoChange`.
- The call screen has a revision (`videoRevision`) that makes it look again.
- A camera open that takes long no longer wins over a later close. A request counter decides.
- The black picture is also marked Metal compatible.

Open device check:

- The self-view after quick camera toggles on the phone
