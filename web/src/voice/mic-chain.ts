// chalk-web -- the send-side microphone graph (Phase 30 Addendum A3).
//
// Before this existed the mic track went straight from getUserMedia into
// pc.addTrack, which left no seam to put anything in. The graph is that seam:
//
//   raw mic track -> MediaStreamSource -> GainNode -> [suppressor slot]
//                 -> AnalyserNode -> [look-ahead delay] -> gate GainNode
//                 -> MediaStreamDestination -> published track
//
// The look-ahead delay (159-3) is in the graph only while the room guard is
// on, that is, while a linked person (159-4) is in the call. If the guard is
// off, the analyser connects to the gate directly.
//
// Two properties matter, and both come from the destination node rather than
// from any processing we do today:
//
//   1. The PUBLISHED track is the destination's, so its identity never changes.
//      The raw mic underneath can be swapped -- different device, different
//      processing flags -- with no renegotiation and no replaceTrack on any
//      peer connection. Changing your mic mid-call is free.
//   2. The analyser sits after the gain, so the level meter shows what is
//      actually being sent, which is what makes the gain slider calibratable.
//
// The suppressor slot is empty today: prefs.noiseSuppression asks the browser
// for its built-in NS3 as a getUserMedia constraint, which happens upstream of
// this graph entirely. When the vendored RNNoise worklet lands it goes between
// the gain and the analyser, and micConstraints turns NS3 off (Addendum A2 --
// stacked suppressors fight each other and erase sibilants).
//
// Nothing here weakens E2E: this is all pre-SRTP, on the device.

import { gateConfig, type MicPrefs } from "./mic-prefs";
import { browserCaptureDeps, captureMic, type CaptureOutcome } from "./mic-capture";
import { GATE_CLOSED, guardedGate, nextGate, type GateConfig, type GateState } from "./vad";
import { startTicker, type Ticker } from "./ticker";

/** How often the transmit gate re-decides. 20 ms is well under a syllable. */
const GATE_TICK_MS = 20;

/** Gate open/close ramp. Long enough not to click, short enough not to clip. */
const GATE_RAMP_S = 0.008;

/**
 * 159-3: the delay, in seconds, between the analyser and the gate while the
 * room guard is on (159-4: while a linked person is in the call). The gate decides on the undelayed audio, and the sent
 * audio is 120 ms behind. This gives the gate a head start on the signal
 * "a linked person is speaking", which arrives after network latency, the jitter
 * buffer, and the poll. The cost is 120 ms of added send latency.
 */
export const ROOM_GUARD_LOOKAHEAD_S = 0.12;

export class MicChain {
  private readonly ctx: AudioContext;
  private readonly gainNode: GainNode;
  private readonly analyser: AnalyserNode;
  /** The transmit gate: 1 while open, 0 while closed. */
  private readonly gateNode: GainNode;
  private readonly dest: MediaStreamAudioDestinationNode;
  private readonly samples: Float32Array<ArrayBuffer>;
  /** The live getUserMedia stream. Held so it is not garbage-collected. */
  private raw: MediaStream;
  private source: MediaStreamAudioSourceNode;
  private muted = false;
  private closed = false;
  /** 122-1: which recapture is the newest; an older one that finishes
   * after it is released instead of installed. */
  private swapSeq = 0;

  private cfg: GateConfig;
  private gate: GateState = GATE_CLOSED;
  private keyHeld = false;
  // 159-3: whether the room guard is on, whether a linked person speaks now
  // (159-4), and the look-ahead delay node (null while the guard is off).
  private roomGuard = false;
  private remoteSpeaking = false;
  private lookahead: DelayNode | null = null;
  private timer: Ticker | null = null;
  private onGate: ((open: boolean) => void) | null = null;
  // 136-3: runs when the system mutes the raw microphone track.
  private onInterrupt: (() => void) | null = null;

  private constructor(ctx: AudioContext, raw: MediaStream, prefs: MicPrefs) {
    this.ctx = ctx;
    this.raw = raw;
    this.watchInterruption(raw); // 136-3
    this.cfg = gateConfig(prefs);

    this.gainNode = ctx.createGain();
    this.gainNode.gain.value = prefs.gain;

    this.analyser = ctx.createAnalyser();
    // 1024 samples is ~21 ms at 48 kHz: long enough for a stable RMS, short
    // enough that the meter still reacts to a syllable.
    this.analyser.fftSize = 1024;
    this.samples = new Float32Array(this.analyser.fftSize);

    this.gateNode = ctx.createGain();
    // Start open: every mode except VAD wants to transmit immediately, and VAD
    // corrects itself on the first tick 20 ms later. Starting closed would clip
    // the first word of anyone who talks the instant they join.
    this.gateNode.gain.value = 1;
    this.gate = { open: true, holdUntil: 0 };

    this.dest = ctx.createMediaStreamDestination();

    this.source = ctx.createMediaStreamSource(raw);
    this.source.connect(this.gainNode);
    this.gainNode.connect(this.analyser);
    this.wireLookahead();
    this.gateNode.connect(this.dest);

    this.startGate();
  }

  /**
   * The gate runs on startTicker (151-6b), whose clock is in a worker, and not
   * in an AudioWorklet. A hidden page throttles window timers to about once
   * per second, with or without a call. A live getUserMedia stream and an
   * RTCPeerConnection lift only the intensive throttling, which starts after
   * about five minutes hidden.
   *
   * A worklet would not be throttled either, but it means shipping the
   * decision logic as a second copy inside a worklet script. That logic
   * (vad.ts) must stay unit-testable. Revisit if the worklet slot gets built
   * for RNNoise anyway.
   */
  private startGate(): void {
    this.timer = startTicker(GATE_TICK_MS, () => {
      const now = performance.now();
      const prev = this.gate;
      const cfg = this.roomGuard ? guardedGate(this.cfg, this.remoteSpeaking) : this.cfg;
      const next = nextGate(prev, cfg, {
        // Only VAD consults the level, and reading it means an FFT-sized copy
        // out of the analyser 50 times a second. The key-driven modes skip it.
        level: cfg.mode === "vad" ? this.level() : 0,
        keyHeld: this.keyHeld,
        now,
      });
      if (next === prev || next.open === prev.open) {
        this.gate = next;
        return;
      }
      this.gate = next;
      this.gateNode.gain.setTargetAtTime(
        next.open ? 1 : 0,
        this.ctx.currentTime,
        GATE_RAMP_S,
      );
      this.onGate?.(next.open);
    });
  }

  /**
   * fromStream wraps an already-captured mic. Takes ownership: close() stops
   * these tracks, so pass a stream holding only the audio you want the chain
   * to own (a combined audio+video capture must be split first).
   *
   * Separate from open() because a call captures the mic and camera in ONE
   * getUserMedia -- splitting them would mean two permission prompts on a
   * user's first ever join.
   */
  static async fromStream(raw: MediaStream, prefs: MicPrefs): Promise<MicChain> {
    const Ctor =
      window.AudioContext ??
      (window as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctor();
    // Both entry points (joining a call, pressing "test") are user gestures, so
    // this should already be running -- but a context that autostarts suspended
    // would silently publish silence, which is the worst failure available here.
    if (ctx.state === "suspended") {
      try {
        await ctx.resume();
      } catch {
        /* Publishing still works in most engines; the meter is what suffers. */
      }
    }
    try {
      return new MicChain(ctx, raw, prefs);
    } catch (err) {
      void ctx.close();
      throw err;
    }
  }

  /**
   * open captures the mic itself and builds the graph, for callers that want
   * audio alone (the profile panel's level meter). Throws whatever getUserMedia
   * threw, so callers can apply their own error phrasing.
   */
  static async open(prefs: MicPrefs): Promise<MicChain> {
    // 122-1: exact device, landing check, retries (mic-capture.ts) -- and no
    // fallback, so the dialog shows the failure under the dropdown the user
    // just changed instead of metering the default as if it were the choice.
    const { stream: raw } = await captureMic(prefs, browserCaptureDeps, {
      fallbackToDefault: false,
    });
    try {
      return await MicChain.fromStream(raw, prefs);
    } catch (err) {
      for (const t of raw.getTracks()) t.stop();
      throw err;
    }
  }

  /** The track to publish. Stable across device and constraint changes. */
  get track(): MediaStreamTrack {
    return this.dest.stream.getAudioTracks()[0];
  }

  /** 63-3: which device the RAW capture is actually on right now, or null
   * when the engine doesn't report one. What devicechange compares against. */
  currentDeviceId(): string | null {
    const t = this.raw.getAudioTracks()[0];
    return t?.getSettings().deviceId ?? null;
  }

  /** currentLabel returns the name of the device that the raw capture is on, or null when there is no track or the track has no label. */
  currentLabel(): string | null {
    const t = this.raw.getAudioTracks()[0];
    return t?.label ? t.label : null;
  }

  /** captureLive reports whether the chain is open and all raw audio tracks
   * are live. iOS can end the tracks of a capture while the app is in the
   * background. */
  get captureLive(): boolean {
    if (this.closed) return false;
    const tracks = this.raw.getAudioTracks();
    return tracks.length > 0 && tracks.every((t) => t.readyState === "live");
  }

  /** wake resumes the AudioContext if it is not running. iOS can leave it
   * suspended or interrupted after the app was in the background. It does
   * nothing on a closed chain, and it does not throw if the resume fails. */
  async wake(): Promise<void> {
    if (this.closed || this.ctx.state === "running") return;
    try {
      await this.ctx.resume();
    } catch {
      /* Same as fromStream: publishing still works in most engines. */
    }
  }

  /** setGain applies instantly; no renegotiation, no capture restart. */
  setGain(gain: number): void {
    if (this.closed) return;
    // Ramped rather than assigned: a step change in gain is an audible click
    // at the far end.
    this.gainNode.gain.setTargetAtTime(gain, this.ctx.currentTime, 0.02);
  }

  /**
   * setPrefs applies everything that does not need a new capture: the gain,
   * the gate configuration. It does not touch the room guard. Since 159-4
   * the call sets the guard through [MicChain.setRoomGuard].
   */
  setPrefs(prefs: MicPrefs): void {
    if (this.closed) return;
    this.setGain(prefs.gain);
    this.cfg = gateConfig(prefs);
  }

  /**
   * setRoomGuard (159-4) turns the room guard on or off. The call turns it on
   * while a linked person is in the call. If on is false, the chain also
   * clears the speaking state. A change rewires the 120 ms look-ahead delay.
   * The preview chain in the settings dialog never gets a guard.
   */
  setRoomGuard(on: boolean): void {
    if (!on) this.remoteSpeaking = false;
    if (this.closed || on === this.roomGuard) return;
    this.roomGuard = on;
    this.wireLookahead();
  }

  /**
   * setRemoteSpeaking (159-3) tells the chain if a linked person (159-4)
   * speaks now. While it is true and the room guard is on, the gate uses
   * raised marks.
   */
  setRemoteSpeaking(on: boolean): void {
    this.remoteSpeaking = on;
  }

  // 159-3: connects the analyser to the gate. If the room guard is on (159-4:
  // a linked person is in the call), it goes through a delay node. Otherwise it is a direct connection.
  private wireLookahead(): void {
    this.analyser.disconnect();
    if (this.lookahead) {
      this.lookahead.disconnect();
      this.lookahead = null;
    }
    if (this.roomGuard) {
      this.lookahead = this.ctx.createDelay(1);
      this.lookahead.delayTime.value = ROOM_GUARD_LOOKAHEAD_S;
      this.analyser.connect(this.lookahead);
      this.lookahead.connect(this.gateNode);
    } else {
      this.analyser.connect(this.gateNode);
    }
  }

  /** setKeyHeld reports the push-to-talk / push-to-mute key's state. */
  setKeyHeld(held: boolean): void {
    this.keyHeld = held;
  }

  /** Whether the gate is currently passing audio. Drives the "live" indicator. */
  get transmitting(): boolean {
    return this.gate.open && !this.muted;
  }

  /** onGateChange fires on every gate transition. One subscriber; null clears. */
  onGateChange(fn: ((open: boolean) => void) | null): void {
    this.onGate = fn;
  }

  /**
   * onInterrupted sets the function that runs when the system mutes the raw
   * microphone track, for example for a phone call. Pass null to remove it.
   */
  onInterrupted(fn: (() => void) | null): void {
    this.onInterrupt = fn;
  }

  // Listens for the `mute` event on each raw track of stream. The event counts
  // only when the track is still muted, the chain is open, and stream is still
  // the current capture. Unknown: if WebKit fires `mute` for a phone call.
  private watchInterruption(stream: MediaStream): void {
    for (const t of stream.getAudioTracks()) {
      t.addEventListener("mute", () => {
        if (!this.closed && stream === this.raw && t.muted) this.onInterrupt?.();
      });
    }
  }

  /**
   * setMuted gates the RAW track rather than the published one. Muting the
   * destination track would leave the graph running on live mic audio, so the
   * level meter would keep bouncing while the user believes they are muted.
   *
   * As before this graph existed, the device stays open while muted -- the
   * browser's own mic indicator is the honest signal there, and releasing the
   * device on every mute would make unmuting slow and racy.
   */
  setMuted(muted: boolean): void {
    this.muted = muted;
    for (const t of this.raw.getAudioTracks()) t.enabled = !muted;
  }

  /**
   * level is the current RMS amplitude, 0..1, post-gain but PRE-gate -- what
   * the mic is hearing, not what is being sent. That is what the meter and the
   * threshold sliders need: a meter that dropped to zero the moment the gate
   * closed could never show you where to put the threshold that closed it.
   */
  level(): number {
    if (this.closed) return 0;
    this.analyser.getFloatTimeDomainData(this.samples);
    let sum = 0;
    for (const s of this.samples) sum += s * s;
    const rms = Math.sqrt(sum / this.samples.length);
    return Math.min(1, rms);
  }

  /**
   * recapture swaps in a new mic without disturbing the published track:
   * capture first, and only tear the old source down once the new one is in
   * hand, so a device that is gone or busy leaves the user still audible.
   *
   * 122-1: the capture is exact, checked and retried (mic-capture.ts), and
   * throws when the chosen device will not open -- the caller keeps the old
   * mic and says so. Returns what was captured for the caller's diagnostics,
   * or null when this swap was overtaken: a newer recapture started while
   * this one was still capturing (a device arrived and the user picked it
   * inside the same second). The newest request is the one the user means,
   * so an overtaken result is released rather than installed.
   */
  async recapture(prefs: MicPrefs): Promise<CaptureOutcome | null> {
    if (this.closed) return null;
    const seq = ++this.swapSeq;
    const outcome = await captureMic(prefs, browserCaptureDeps, { fallbackToDefault: false });
    const next = outcome.stream;
    if (this.closed || seq !== this.swapSeq) {
      for (const t of next.getTracks()) t.stop();
      return null;
    }
    const oldRaw = this.raw;
    this.source.disconnect();
    this.raw = next;
    this.watchInterruption(next); // 136-3: the new capture needs its own listener
    this.source = this.ctx.createMediaStreamSource(next);
    this.source.connect(this.gainNode);
    // A fresh capture always starts enabled; carry the mute across.
    this.setMuted(this.muted);
    for (const t of oldRaw.getTracks()) t.stop();
    return outcome;
  }

  /** close stops the real mic and releases the audio context. Idempotent. */
  async close(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    this.timer?.stop();
    this.timer = null;
    this.onGate = null;
    // The raw tracks are what hold the device -- stopping only the published
    // destination track would leave the mic (and its indicator light) on.
    for (const t of this.raw.getTracks()) t.stop();
    for (const t of this.dest.stream.getTracks()) t.stop();
    try {
      await this.ctx.close();
    } catch {
      /* Already closed, or the engine objected. The device is released either way. */
    }
  }
}
