// 140-3a: the call engine that runs the media in the native engine of the iOS app.
//
// NativeVoiceCall speaks the same room protocol as VoiceCall (call.ts): the
// same voice_* frames, the same sealed signals, the same signed fingerprints,
// the same perfect negotiation (negotiation.ts). The difference is where the
// media lives. Capture, the peer connections, and playback run in Swift
// (ios/chalk/Call/), behind the `chalkCalls` bridge (native-bridge.ts). The
// signal crypto and the identity key stay in the page.
//
// The engine sends audio, and it receives audio, cameras, and screen shares
// (140-5b). It sends its own camera (140-5c). The microphone follows the
// transmit mode (140-4). The gain and the processing belong to iOS in a native
// call. The own screen share comes in a later slice. Until then the methods for
// it do nothing or report false.

import {
  TypeVoiceJoin,
  TypeVoiceLeave,
  TypeVoiceState,
  TypeVoiceSignal,
  TypeVoiceParticipantJoined,
  TypeVoiceParticipantLeft,
  type Frame,
  type VoiceJoinAckPayload,
  type VoiceSignalSendPayload,
  type VoiceSignalPushPayload,
  type VoiceParticipantJoinedPayload,
  type VoiceParticipantLeftPayload,
} from "../proto";
import type { CallParkedMedia, ScreenShareMode, VoiceCallOptions, VoiceDiagnostics } from "./call";
import { DEFAULT_ADAPTIVE, FALLBACK_UPLINK_BPS, divideBudget, parseAdaptiveWire, probeUplink, type AdaptiveSettings, type BudgetPlan } from "./adaptive";
import { VoiceDiagRing } from "./diag";
import { closeParked } from "./parked-media";
import { DEFAULT_DEVICE_PREFS, loadDevicePrefs, type DevicePrefs } from "./device-prefs";
import type { CallEngine, EnginePeerAudio } from "./engine";
import { extractSelectedPair } from "./call";
import { mediaLines } from "./media-stats";
import { gateConfig, loadMicPrefs, type MicPrefs } from "./mic-prefs";
import { Negotiator, type PeerLink } from "./negotiation";
import {
  NATIVE_CALL_VERSION,
  NativeCallBridge,
  listenCallEvents,
  type NativeCallEvent,
  type NativeCandidate,
  type NativeIceServer,
  type NativeVideoState,
} from "./native-bridge";
import { pinnedPeerKey, type PeerKeyResolver } from "./peer-key";
import { candidateTypeOf, iceTransportPolicyFor, loadNetPrefs, shouldDropCandidate, type NetPrefs } from "./net-prefs";
import {
  extractFingerprints,
  openSignal,
  sealSignal,
  signFingerprints,
  verifyFingerprints,
  type FingerprintContext,
  type IceSignal,
  type SdpSignal,
  type SealedSignal,
} from "./signal-crypto";
import { SpeakingTracker } from "./speaking";

/** The wait before the lower key offers to a peer that joined at the same time (call.ts has the same value). */
const JOIN_GLARE_FALLBACK_MS = 2000;

/** The most that the camera of a phone sends to one peer, in bit/s. */
const MAX_CAMERA_BPS = 1_500_000;
/** The most tries of a key lookup that throws, and the pause in milliseconds before the second try. */
const KEY_ATTEMPTS = 5;
const KEY_RETRY_MS = 100;
/** The level events of the own microphone stop after this many milliseconds without a request. */
const METER_IDLE_MS = 1000;

/** The results of detachMedia of this engine. */
const nativeParked = new WeakSet<object>();

function peerKey(userID: string, deviceID: string): string {
  return `${userID}:${deviceID}`;
}

/** NativeLink is the PeerLink of one peer connection in Swift. It keeps a copy of the signaling state. */
class NativeLink implements PeerLink {
  signalingState = "stable";
  localSdp: string | null = null;

  constructor(
    private readonly bridge: NativeCallBridge,
    private readonly key: string,
  ) {}

  async createOffer(): Promise<string> {
    const r = await this.bridge.offer(this.key);
    this.signalingState = r.state;
    return r.sdp;
  }

  async createAnswer(): Promise<string> {
    const r = await this.bridge.answer(this.key);
    this.signalingState = r.state;
    return r.sdp;
  }

  async setLocal(type: "offer" | "answer", sdp: string): Promise<void> {
    const r = await this.bridge.local(this.key, type, sdp);
    this.signalingState = r.state;
    this.localSdp = r.sdp ?? sdp;
  }

  async setRemote(type: "offer" | "answer", sdp: string): Promise<void> {
    const r = await this.bridge.remote(this.key, type, sdp);
    this.signalingState = r.state;
  }

  addCandidate(c: RTCIceCandidateInit | null): Promise<void> {
    const native: NativeCandidate | null =
      c === null ? null : { candidate: c.candidate ?? "", sdpMid: c.sdpMid ?? null, sdpMLineIndex: c.sdpMLineIndex ?? null };
    return this.bridge.candidate(this.key, native);
  }
}

interface NativePeer {
  key: string;
  userID: string;
  deviceID: string;
  link: NativeLink;
  neg: Negotiator;
  /** Serializes the signaling of this peer, as in call.ts. The first link is the creation in Swift. */
  chain: Promise<void>;
  connectionState: string;
  /**
   * The local candidates that wait for the first description, or null after it
   * was sent. The other side drops a candidate of a peer that it does not know.
   */
  heldIce: IceSignal[] | null;
  /** True after the tile was announced with onPeerStream. */
  announced: boolean;
  /** 140-5b: the streams that the peer announced as screen shares. */
  screens: Set<string>;
  videos: NativeVideoState[];
  /** The last references that went to onPeerVideo. */
  shown: string;
}

/** NativeVoiceCall is one call in one voice room, with the media in the native engine of the app. */
export class NativeVoiceCall implements CallEngine {
  private readonly bridge: NativeCallBridge;
  private readonly selfKey: string;
  private readonly ring: VoiceDiagRing;
  private readonly peers = new Map<string, NativePeer>();
  private readonly glareTimers = new Map<string, number>();
  private readonly peerKey: PeerKeyResolver;
  private readonly speakTracker = new SpeakingTracker();
  private speakEmitted = "";
  private iceServers: NativeIceServer[] = [];
  private forceRelay = false;
  private netPrefs: NetPrefs = loadNetPrefs();
  private joined = false;
  private closed = false;
  private muted = false;
  private deafened = false;
  /** 140-5c: the app can send a camera. An older app cannot. */
  canCamera = false;
  /** 140-4: the app has a transmit gate. An older app always transmits. */
  canGate = false;
  /** 140-7: the app can blur the background. */
  private canBlur = false;
  /** 140-9b: the app can keep its audio running between two calls. */
  private canPark = false;
  private parked = false;
  private blurSent: boolean | null = null;
  private micPrefs: MicPrefs;
  private micSent = "";
  private ownLevel = 0;
  private metering = false;
  private lastPlan: BudgetPlan | null = null;
  private meterTimer: ReturnType<typeof setTimeout> | null = null;
  /** The camera line is negotiated. It stays when the camera goes off. */
  private hasVideo = false;
  private videoOn = false;
  /** The camera opens for the first time. A second tap must not start another opening. */
  private cameraOpening = false;
  /** False while iOS holds the camera back, for example in the background. */
  private cameraRunning = true;
  private devicePrefs: DevicePrefs = typeof window === "undefined" ? { ...DEFAULT_DEVICE_PREFS } : loadDevicePrefs();
  private adaptiveCfg: AdaptiveSettings = DEFAULT_ADAPTIVE;
  private probeBps: number | null = null;
  private sentBudget = "";
  private unlisten: (() => void) | null = null;
  /** 140-3b: the playback prefs by user ID, and what each peer key got last. */
  private peerPrefs: Record<string, EnginePeerAudio> = {};
  private readonly sentAudio = new Map<string, string>();

  constructor(
    private readonly o: VoiceCallOptions,
    handler: { postMessage(msg: unknown): Promise<unknown> },
    /** Where the events of the app arrive. Tests pass their own target. */
    private readonly events: EventTarget | undefined = typeof window === "undefined" ? undefined : window,
  ) {
    this.bridge = new NativeCallBridge(handler);
    this.micPrefs = loadMicPrefs();
    this.selfKey = peerKey(o.selfUserID, o.selfDeviceID);
    this.peerKey = o.peerKey ?? pinnedPeerKey(o.transport);
    this.ring = o.diag ?? new VoiceDiagRing();
  }

  get isJoined(): boolean {
    return this.joined;
  }
  get relayOnly(): boolean {
    return iceTransportPolicyFor(this.netPrefs, this.forceRelay) === "relay";
  }
  get isSharingScreen(): boolean {
    return false;
  }
  get shareMode(): ScreenShareMode {
    return "detail";
  }
  get joinedWithVideo(): boolean {
    return this.hasVideo;
  }

  private diag(msg: string): void {
    this.ring.push(msg);
  }

  // ---- lifecycle -----------------------------------------------------------

  async join(): Promise<void> {
    if (this.joined || this.closed) return;
    const { v, camera, mic, blur, park } = await this.bridge.hello();
    this.canCamera = camera;
    this.canGate = mic;
    this.canBlur = blur;
    this.canPark = park;
    if (v !== NATIVE_CALL_VERSION) {
      throw new Error(`the call engine of the app speaks version ${v}, this page speaks ${NATIVE_CALL_VERSION}`);
    }
    // A parked capture of a web call holds the devices open, and the native engine cannot use it.
    // The audio that a native call left waiting is different: start takes it over in the app (140-9b).
    if (this.o.adoptMedia) {
      if (!nativeParked.has(this.o.adoptMedia)) closeParked(this.o.adoptMedia);
      this.o.adoptMedia = null;
    }
    // Media first, as in call.ts: without the microphone there is no point entering the room.
    if (!this.events) throw new Error("native call: no event target");
    this.unlisten = listenCallEvents((e) => this.onEvent(e), this.events);
    try {
      await this.bridge.start(this.muted);
    } catch (err) {
      this.unlisten();
      this.unlisten = null;
      // 140-9b: iOS does not let an app in the background open the microphone.
      if (String(err).includes("in the background")) {
        throw new Error("the connection was away too long. join the call again.", { cause: err });
      }
      throw new Error("chalk cannot use the microphone. Allow it in the iOS Settings for chalk.", { cause: err });
    }
    // Before the room hears anything. A gate that the app refuses must not become an open microphone.
    try {
      await this.sendGate();
    } catch (err) {
      await this.stopNative();
      throw err;
    }
    // A camera that does not open does not stop the join. The call is then without it.
    if (this.o.startWithVideo && this.canCamera) this.hasVideo = await this.openCamera();
    // The tiles and the microphone settings read the local stream. The audio is in Swift, so the stream is empty.
    this.o.callbacks.onLocalStream(typeof MediaStream === "undefined" ? null : new MediaStream());

    let ack: VoiceJoinAckPayload;
    try {
      ack = await this.o.transport.request<{ channel_id: string }, VoiceJoinAckPayload>(TypeVoiceJoin, {
        channel_id: this.o.channelID,
      });
    } catch (err) {
      await this.stopNative();
      throw err;
    }
    this.iceServers = (ack.ice_servers ?? []).map((s) => ({
      urls: s.urls,
      ...(s.username ? { username: s.username } : {}),
      ...(s.credential ? { credential: s.credential } : {}),
    }));
    this.forceRelay = !!ack.force_relay;
    this.joined = true;
    // The settings can change while the join runs.
    void this.applyMicPrefs(this.micPrefs);
    this.diag(
      `native join ack: roster=${(ack.roster ?? []).length} ice_servers=${this.iceServers.length}` +
        ` force_relay=${this.forceRelay}`,
    );
    this.adaptiveCfg = parseAdaptiveWire(ack.adaptive);
    this.applyBudget();
    if (this.adaptiveCfg.probeEnabled) {
      void probeUplink(this.adaptiveCfg.probeBytes).then((bps) => {
        if (this.closed) return;
        this.probeBps = bps;
        this.diag(bps === null ? "uplink probe failed" : `uplink probe: ≈${Math.round(bps / 1000)} kbps`);
        this.applyBudget();
      });
    }
    // Glare-free: the joiner (this client) offers to exactly the ack roster.
    for (const p of ack.roster ?? []) {
      const key = peerKey(p.user_id, p.device_id);
      if (key === this.selfKey) continue;
      this.diag(`offering to existing peer ${key}`);
      this.enqueue(this.ensurePeer(p.user_id, p.device_id), (peer) => peer.neg.sendOffer());
    }
  }

  async leave(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    const wasJoined = this.joined;
    this.joined = false;
    for (const t of this.glareTimers.values()) window.clearTimeout(t);
    this.glareTimers.clear();
    for (const key of [...this.peers.keys()]) this.dropPeer(key, false);
    await this.stopNative();
    if (wasJoined && this.o.transport.isOpen()) {
      try {
        await this.o.transport.request(TypeVoiceLeave, { channel_id: this.o.channelID });
      } catch {
        // Best effort: the server also removes the participant by conn_id on disconnect.
      }
    }
  }

  private async stopNative(): Promise<void> {
    this.unlisten?.();
    this.unlisten = null;
    try {
      if (!this.parked) await this.bridge.stop();
    } catch (err) {
      console.warn("native call stop:", err);
    }
    this.o.callbacks.onLocalStream(null);
  }

  /**
   * detachMedia leaves the audio of the app running, silent, after a dropped connection (140-9b).
   * iOS does not let an app in the background open the microphone again, so a rejoin with the
   * phone in the pocket needs it. The result holds no media: the next start takes the audio
   * over in the app. Its close stops the audio.
   */
  detachMedia(): CallParkedMedia | null {
    if (!this.joined || this.closed || !this.canPark) return null;
    this.parked = true;
    this.bridge.park().catch((err) => console.warn("native call park:", err));
    const bridge = this.bridge;
    const media = {
      micChain: { captureLive: true, close: () => bridge.stop().catch(() => {}) },
      cameraChain: null,
      parkedAt: Date.now(),
    } as unknown as CallParkedMedia;
    nativeParked.add(media);
    return media;
  }

  // ---- frames --------------------------------------------------------------

  handleFrame(f: Frame): void {
    if (this.closed) return;
    switch (f.type) {
      case TypeVoiceSignal: {
        const p = f.payload as VoiceSignalPushPayload;
        if (!p || p.channel_id !== this.o.channelID) return;
        if (peerKey(p.from_user, p.from_device) === this.selfKey) return;
        this.onSignal(p);
        return;
      }
      case TypeVoiceParticipantJoined: {
        const p = f.payload as VoiceParticipantJoinedPayload;
        if (!p || p.channel_id !== this.o.channelID || !this.joined) return;
        const key = peerKey(p.user_id, p.device_id);
        if (key === this.selfKey || this.peers.has(key)) return;
        // Concurrent-join fallback, as in call.ts: after a grace period the lower key offers.
        if (this.selfKey < key && !this.glareTimers.has(key)) {
          const t = window.setTimeout(() => {
            this.glareTimers.delete(key);
            if (this.closed || !this.joined || this.peers.has(key)) return;
            this.enqueue(this.ensurePeer(p.user_id, p.device_id), (peer) => peer.neg.sendOffer());
          }, JOIN_GLARE_FALLBACK_MS);
          this.glareTimers.set(key, t);
        }
        return;
      }
      case TypeVoiceParticipantLeft: {
        const p = f.payload as VoiceParticipantLeftPayload;
        if (!p || p.channel_id !== this.o.channelID) return;
        const key = peerKey(p.user_id, p.device_id);
        const t = this.glareTimers.get(key);
        if (t !== undefined) {
          window.clearTimeout(t);
          this.glareTimers.delete(key);
        }
        if (this.peers.has(key)) this.dropPeer(key, true);
        return;
      }
      default:
        return;
    }
  }

  private onSignal(p: VoiceSignalPushPayload): void {
    const key = peerKey(p.from_user, p.from_device);
    this.diag(`recv ${p.kind} <- ${key}`);
    if (p.kind !== "offer" && !this.peers.has(key)) return;
    const t = this.glareTimers.get(key);
    if (t !== undefined) {
      window.clearTimeout(t);
      this.glareTimers.delete(key);
    }
    const peer = this.ensurePeer(p.from_user, p.from_device);
    this.enqueue(peer, async (pr) => {
      const opened = await openSignal(this.o.crypto, this.o.channelID, p.payload as SealedSignal);
      if (opened === null) {
        this.o.callbacks.onError("could not decrypt a signaling message from a peer");
        return;
      }
      switch (p.kind) {
        case "offer":
          await pr.neg.onOffer(opened as SdpSignal);
          return;
        case "answer":
          await pr.neg.onAnswer(opened as SdpSignal);
          return;
        case "ice":
          await pr.neg.onIce(opened as IceSignal);
          return;
        case "screen_add":
        case "screen_remove": {
          const id = (opened as { stream_id?: unknown }).stream_id;
          if (typeof id !== "string") return;
          if (p.kind === "screen_add") pr.screens.add(id);
          else pr.screens.delete(id);
          this.showVideo(pr);
          await this.applyPeerAudio(pr.key, pr.userID);
          return;
        }
        default:
          return;
      }
    });
  }

  // ---- peers ---------------------------------------------------------------

  private ensurePeer(userID: string, deviceID: string): NativePeer {
    const key = peerKey(userID, deviceID);
    const existing = this.peers.get(key);
    if (existing) return existing;
    const link = new NativeLink(this.bridge, key);
    // The deps run only after peer exists, so they can refer to it.
    const neg = new Negotiator(link, {
      polite: this.selfKey > key,
      label: key,
      sign: (sdp) => signFingerprints(this.o.ed25519Private, this.fpContext(peer, true), extractFingerprints(sdp)),
      verify: (sig) => this.verifySdp(peer, sig),
      send: (kind, body) => this.sendDescription(peer, kind, body),
      dropCandidate: (candidate) => shouldDropCandidate(candidate, this.netPrefs),
      abort: (why) => this.abortPeer(peer, why),
      diag: (msg) => this.diag(msg),
      warn: (msg, err) => console.warn(msg, err),
    });
    const relay = iceTransportPolicyFor(this.netPrefs, this.forceRelay) === "relay";
    const peer: NativePeer = {
      key,
      userID,
      deviceID,
      link,
      neg,
      // The playback prefs of the person go to Swift as soon as the connection exists.
      chain: this.bridge.peer(key, this.iceServers, relay).then(() => this.applyPeerAudio(key, userID)),
      connectionState: "new",
      heldIce: [],
      announced: false,
      screens: new Set(),
      videos: [],
      shown: "|",
    };
    this.peers.set(key, peer);
    this.applyBudget();
    return peer;
  }

  private dropPeer(key: string, notify: boolean): void {
    const peer = this.peers.get(key);
    if (!peer) return;
    this.peers.delete(key);
    this.sentAudio.delete(key);
    this.sentAudio.delete(key + ":screen");
    if (!this.closed) this.applyBudget();
    this.bridge.close(key).catch(() => {
      /* already closed in Swift */
    });
    if (notify && peer.announced) this.o.callbacks.onPeerGone(key);
  }

  /** enqueue serializes an async op on the peer's signaling chain, as in call.ts. */
  private enqueue(peer: NativePeer, op: (p: NativePeer) => Promise<void>): void {
    peer.chain = peer.chain
      .then(() => (this.peers.get(peer.key) === peer ? op(peer) : undefined))
      .catch((err) => {
        console.error(`voice peer ${peer.key}:`, err);
        this.o.callbacks.onError(`call setup with a peer failed: ${String(err)}`);
      });
  }

  private abortPeer(peer: NativePeer, why: string): void {
    this.diag(`ABORT ${peer.key}: ${why}`);
    this.o.callbacks.onError(why);
    this.dropPeer(peer.key, true);
  }

  private fpContext(peer: NativePeer, outbound: boolean): FingerprintContext {
    const self = { user: this.o.selfUserID, device: this.o.selfDeviceID };
    const other = { user: peer.userID, device: peer.deviceID };
    const from = outbound ? self : other;
    const to = outbound ? other : self;
    return {
      channelID: this.o.channelID,
      fromUser: from.user,
      fromDevice: from.device,
      toUser: to.user,
      toDevice: to.device,
    };
  }

  /**
   * trustedKey looks up the key of a person. iOS can abort a database transaction of
   * the page when the app goes to the background. If the lookup throws, trustedKey runs it again,
   * up to KEY_ATTEMPTS times, because the signal would be lost. A missing or changed identity
   * is an answer and no error, so trustedKey does not run the lookup again.
   */
  private async trustedKey(userID: string): Promise<Uint8Array | null> {
    for (let attempt = 1; ; attempt++) {
      try {
        return await this.peerKey(userID);
      } catch (err) {
        if (attempt === KEY_ATTEMPTS || this.closed) throw err;
        this.diag(`key lookup failed, attempt ${attempt}: ${String(err)}`);
        await new Promise((r) => setTimeout(r, KEY_RETRY_MS * attempt));
      }
    }
  }

  /** verifySdp checks Slice F: the signature over the SDP's fingerprints, as in call.ts. */
  private async verifySdp(peer: NativePeer, sig: SdpSignal): Promise<boolean> {
    if (!sig || typeof sig.sdp !== "string" || typeof sig.fp_sig !== "string") return false;
    // 142-4: asked for each description, so a confirm in the members panel takes effect in the call.
    const key = await this.trustedKey(peer.userID);
    if (!key) return false; // no identity that this device can trust
    return verifyFingerprints(key, this.fpContext(peer, false), extractFingerprints(sig.sdp), sig.fp_sig);
  }

  /** sendDescription sends an offer or an answer, and then the candidates that waited for it. */
  private async sendDescription(peer: NativePeer, kind: "offer" | "answer", body: SdpSignal): Promise<void> {
    await this.sendSignal(peer, kind, body);
    while (peer.heldIce?.length) await this.sendSignal(peer, "ice", peer.heldIce.shift());
    peer.heldIce = null;
  }

  private async sendSignal(peer: NativePeer, kind: string, obj: unknown): Promise<void> {
    const sealed = await sealSignal(this.o.crypto, this.o.channelID, obj);
    if (!sealed) {
      this.o.callbacks.onError("channel key not available — cannot signal");
      return;
    }
    if (!this.o.transport.isOpen()) return;
    this.diag(`send ${kind} -> ${peer.key}`);
    try {
      this.o.transport.send<VoiceSignalSendPayload>(TypeVoiceSignal, {
        channel_id: this.o.channelID,
        to_user: peer.userID,
        to_device: peer.deviceID,
        kind,
        payload: sealed,
      });
    } catch (err) {
      console.warn("voice signal send:", err);
    }
  }

  // ---- events from the app -------------------------------------------------

  private onEvent(e: NativeCallEvent): void {
    if (this.closed) return;
    switch (e.type) {
      case "ice": {
        const peer = this.peers.get(e.key);
        if (!peer) return;
        if (e.candidate && shouldDropCandidate(e.candidate.candidate, this.netPrefs)) {
          this.diag(`dropped local ${candidateTypeOf(e.candidate.candidate)} candidate for ${peer.key}`);
          return;
        }
        // Trickle ICE: each candidate, and the null end marker, goes in a sealed signal.
        const body: IceSignal = { candidate: e.candidate };
        if (peer.heldIce) peer.heldIce.push(body);
        else void this.sendSignal(peer, "ice", body);
        return;
      }
      case "signaling": {
        const peer = this.peers.get(e.key);
        if (peer) peer.link.signalingState = e.state;
        return;
      }
      case "state": {
        const peer = this.peers.get(e.key);
        if (!peer) return;
        peer.connectionState = e.state;
        this.diag(`conn state ${peer.key} = ${e.state}`);
        if (e.state === "connected" && !peer.announced) {
          // The tile appears once the peer is connected. Its audio plays in Swift, so the stream is empty.
          peer.announced = true;
          if (typeof MediaStream !== "undefined") {
            this.o.callbacks.onPeerStream(peer.key, peer.userID, peer.deviceID, new MediaStream());
          }
        }
        this.showVideo(peer);
        this.o.callbacks.onPeerState(peer.key, e.state);
        // v1 reconnection policy, as in call.ts: no automatic ICE restart.
        if (e.state === "failed" || e.state === "closed") this.dropPeer(peer.key, true);
        return;
      }
      case "levels": {
        const now = Date.now();
        for (const [key, level] of Object.entries(e.levels)) {
          if (this.peers.has(key)) this.speakTracker.sample(key, level, true, now);
        }
        const keys = this.speakTracker.current(now);
        const joined = keys.join("\n");
        if (joined === this.speakEmitted) return;
        this.speakEmitted = joined;
        this.o.callbacks.onSpeaking?.(keys);
        return;
      }
      case "videos": {
        const peer = this.peers.get(e.key);
        if (!peer) return;
        peer.videos = e.videos;
        this.showVideo(peer);
        return;
      }
      case "camera":
        this.cameraRunning = e.running;
        this.diag(`camera ${e.running ? "runs again" : "taken by the system"}`);
        this.broadcastState();
        return;
      case "gate":
        this.o.callbacks.onMicGate?.(e.open);
        return;
      case "mic":
        this.ownLevel = e.level;
        return;
      case "interrupted":
        this.o.callbacks.onMicInterrupted?.();
        return;
      case "route":
        this.o.callbacks.onAudioRoute?.(e.output);
        return;
    }
  }

  // ---- local controls ------------------------------------------------------

  setMuted(muted: boolean): void {
    this.muted = muted;
    this.bridge.muted(muted).catch((err) => console.warn("native call muted:", err));
    this.broadcastState();
  }

  setAudioState(muted: boolean, deafened: boolean): void {
    this.deafened = deafened;
    this.bridge.deafened(deafened).catch((err) => console.warn("native call deafened:", err));
    this.setMuted(muted);
  }

  setPeerAudio(prefs: Record<string, EnginePeerAudio>): void {
    this.peerPrefs = prefs;
    for (const peer of this.peers.values()) {
      void this.applyPeerAudio(peer.key, peer.userID).catch((err) => console.warn("native call volume:", err));
    }
  }

  /** applyPeerAudio sends the prefs of userID for key, unless the last send for key had the same prefs. */
  private async applyPeerAudio(key: string, userID: string): Promise<void> {
    const pref: EnginePeerAudio = this.peerPrefs[userID] ?? { muted: false, volume: 1 };
    await this.applyScreenAudio(key, pref);
    const sig = `${pref.muted}/${pref.volume}`;
    if (this.sentAudio.get(key) === sig) return;
    this.sentAudio.set(key, sig);
    await this.bridge.volume(key, pref.volume, pref.muted);
  }

  /** applyScreenAudio sends the prefs of the program audio of the peer key. The screen shares of the peer name the streams. */
  private async applyScreenAudio(key: string, pref: EnginePeerAudio): Promise<void> {
    const streams = [...(this.peers.get(key)?.screens ?? [])];
    const volume = pref.screenVolume ?? 1;
    const muted = !!pref.screenMuted;
    const sig = `${muted}/${volume}/${streams.join(",")}`;
    const had = this.sentAudio.get(key + ":screen");
    if (had === sig || (had === undefined && streams.length === 0)) return;
    this.sentAudio.set(key + ":screen", sig);
    // An app that does not know the request refuses it. The call must go on.
    await this.bridge.screenVolume(key, streams, volume, muted).catch((err) => console.warn("native call screen audio:", err));
  }

  /**
   * showVideo reports the videos of peer that the app can draw. A camera counts
   * while its frames arrive. A screen share counts from its first frame on,
   * because a still screen can send no frames for a long time.
   */
  private showVideo(peer: NativePeer): void {
    if (!peer.announced) return;
    const ref = (v: NativeVideoState | undefined) => (v ? `${peer.key}|${v.id}` : "");
    const camera = ref(peer.videos.find((v) => v.fresh && !peer.screens.has(v.id)));
    const screen = ref(peer.videos.find((v) => v.seen && peer.screens.has(v.id)));
    if (peer.shown === `${camera}|${screen}`) return;
    peer.shown = `${camera}|${screen}`;
    this.diag(`video ${peer.key} camera=${camera !== ""} screen=${screen !== ""}`);
    this.o.callbacks.onPeerVideo?.(peer.key, { camera, screen });
  }

  playSound(url: string, volume: number): void {
    this.bridge.sound(url, volume).catch((err) => console.warn("native call sound:", err));
  }

  setSpeaker(on: boolean): void {
    this.bridge.speaker(on).catch((err) => console.warn("native call speaker:", err));
  }

  private broadcastState(): void {
    if (!this.joined || !this.o.transport.isOpen()) return;
    this.o.transport
      .request(TypeVoiceState, {
        channel_id: this.o.channelID,
        muted: this.muted,
        video_on: this.videoOn && this.cameraRunning,
        screen_on: false,
        deafened: this.deafened,
      })
      .catch((err) => console.warn("voice_state:", err));
  }

  setKeyHeld(held: boolean): void {
    if (this.joined && this.canGate) this.bridge.key(held).catch((err) => console.warn("native call key:", err));
  }

  /**
   * micLevel returns the level of the own microphone. The app sends levels only while something
   * asks: a question starts them, and METER_IDLE_MS without one stops them. An app without levels
   * gives 0 and not null, because null makes the settings open the microphone a second time.
   */
  micLevel(): number | null {
    if (!this.joined || this.closed) return null;
    if (!this.canGate) return 0;
    if (this.meterTimer !== null) clearTimeout(this.meterTimer);
    this.meterTimer = setTimeout(() => this.meter(false), METER_IDLE_MS);
    this.meter(true);
    return this.ownLevel;
  }

  private meter(on: boolean): void {
    if (this.metering === on) return;
    this.metering = on;
    if (!on) this.ownLevel = 0;
    if (!this.closed) this.bridge.meter(on).catch((err) => console.warn("native call meter:", err));
  }

  /** sendGate sends the transmit gate to the app, if it changed. */
  private async sendGate(): Promise<void> {
    if (!this.canGate) return;
    const gate = gateConfig(this.micPrefs);
    const sig = JSON.stringify(gate);
    if (sig === this.micSent) return;
    await this.bridge.mic(gate);
    this.micSent = sig;
  }

  /** openCamera opens the camera in the app. A failure goes to onError and returns false. */
  private async openCamera(): Promise<boolean> {
    try {
      await this.sendBlur();
      await this.bridge.camera(true, this.devicePrefs.facing !== "environment");
      this.cameraRunning = true;
      return true;
    } catch (err) {
      this.diag(`camera: ${String(err)}`);
      this.o.callbacks.onError("chalk cannot use the camera. Allow it in the iOS Settings for chalk.");
      return false;
    }
  }

  /** sendBlur sends the blur setting, if it changed. The camera opens only after it, so no sharp picture goes out first. */
  private async sendBlur(): Promise<void> {
    const on = this.devicePrefs.backgroundBlur;
    if (!this.canBlur || on === this.blurSent) return;
    await this.bridge.blur(on);
    this.blurSent = on;
  }

  setVideoEnabled(on: boolean): boolean {
    if (!this.hasVideo) return false;
    this.videoOn = on;
    if (on) {
      void this.openCamera().then((ok) => {
        if (ok || this.closed || !this.videoOn) return;
        this.videoOn = false;
        this.o.callbacks.onCameraLost?.();
        this.broadcastState();
      });
    } else {
      this.bridge.camera(false, true).catch((err) => console.warn("native call camera:", err));
    }
    this.applyBudget();
    this.broadcastState();
    return true;
  }

  async enableCameraMidCall(): Promise<boolean> {
    if (!this.joined || this.closed || this.hasVideo || !this.canCamera || this.cameraOpening) return false;
    this.cameraOpening = true;
    const ok = await this.openCamera().finally(() => (this.cameraOpening = false));
    if (!ok || this.closed) return false;
    this.hasVideo = true;
    this.videoOn = true;
    this.diag("camera opened mid-call, renegotiating it in");
    for (const peer of this.peers.values()) this.enqueue(peer, (pr) => pr.neg.sendOffer());
    this.applyBudget();
    this.broadcastState();
    return true;
  }

  /**
   * applyBudget shares the uplink between the peers, with the divider of the web
   * engine. The probe measures the uplink. The bandwidth estimate of WebRTC
   * stays in force below the limits that this sets.
   */
  private applyBudget(): void {
    if (!this.joined || !this.canCamera) return;
    const plan = divideBudget(
      this.probeBps ?? FALLBACK_UPLINK_BPS,
      { peers: this.peers.size, screenActive: false, screenAudio: false, cameraActive: this.videoOn },
      this.adaptiveCfg,
    );
    const camera = Math.min(MAX_CAMERA_BPS, Math.max(plan.perCameraBps, this.adaptiveCfg.minVideoKbps * 1000));
    this.lastPlan = { ...plan, perCameraBps: this.videoOn ? camera : 0 };
    const audio = this.adaptiveCfg.audioKbps * 1000;
    const sig = `${audio}/${camera}`;
    if (sig === this.sentBudget) return;
    this.sentBudget = sig;
    this.diag(`budget: camera ${Math.round(camera / 1000)} kbps for each of ${this.peers.size}`);
    this.bridge.budget(audio, camera).catch((err) => console.warn("native call budget:", err));
  }

  /** applyMicPrefs sends a changed transmit gate. The gain cannot be set in a native call, and iOS does the processing. */
  async applyMicPrefs(next: MicPrefs): Promise<void> {
    this.micPrefs = next;
    // Before the join has started the app, join itself sends the newest values.
    if (!this.joined || this.closed) return;
    await this.sendGate().catch((err) => {
      this.diag(`gate: ${String(err)}`);
      this.o.callbacks.onError("chalk could not change the microphone mode of the call.");
    });
  }

  /** applyDevicePrefs turns to the other camera if the camera is on. It also sends the background blur. The native engine has no other device settings. */
  async applyDevicePrefs(next: DevicePrefs): Promise<void> {
    const turn = next.facing !== this.devicePrefs.facing;
    this.devicePrefs = next;
    if (this.joined && !this.closed) {
      await this.sendBlur().catch((err) => {
        this.diag(`blur: ${String(err)}`);
        this.o.callbacks.onError("chalk could not change the background blur of the call.");
      });
    }
    if (turn && this.videoOn) await this.openCamera();
  }

  applyNetPrefs(next: NetPrefs): void {
    this.netPrefs = next;
  }

  async startScreenShare(): Promise<boolean> {
    return false;
  }

  async stopScreenShare(): Promise<void> {}

  setScreenShareMode(_mode: ScreenShareMode): void {}

  /** diagnostics returns the state of the call. If the app refuses the stats request, the result has the states alone. */
  async diagnostics(): Promise<VoiceDiagnostics> {
    const stats = await this.bridge.stats().catch(() => null);
    const plan = this.lastPlan;
    const k = (bps: number): number => Math.round(bps / 1000);
    return {
      channelID: this.o.channelID,
      self: this.selfKey,
      forceRelay: this.forceRelay,
      net: { ...this.netPrefs, effectivePolicy: iceTransportPolicyFor(this.netPrefs, this.forceRelay) },
      iceServerURLs: this.iceServers.flatMap((s) => s.urls),
      peers: [...this.peers.values()].map((p) => {
        const report = stats?.peers.get(p.key);
        return {
          key: p.key,
          connectionState: p.connectionState,
          // The app reports one state for the connection, so the two ICE states read "native".
          iceConnectionState: "native",
          iceGatheringState: "native",
          signalingState: p.link.signalingState,
          ...(report ? { pair: extractSelectedPair(report), media: mediaLines(report) } : {}),
        };
      }),
      ...(plan
        ? {
            adaptive: {
              uplinkKbps: k(plan.uplinkBps),
              probeKbps: this.probeBps === null ? null : k(this.probeBps),
              statsKbps: null,
              videoBudgetKbps: k(plan.videoBudgetBps),
              perCameraKbps: k(plan.perCameraBps),
              perScreenKbps: 0,
              screenTier: null,
            },
          }
        : {}),
      ...(stats?.blur ? { blur: { costMs: Math.round(stats.blur.ms), every: 1, gaveUp: false, fast: stats.blur.fast } } : {}),
    };
  }
}
