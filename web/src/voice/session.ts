// VoiceSession (Phase 30, slice 30-5c): the app-level owner of THE call.
//
// Discord's defining voice behavior is that a call is not a page -- you
// connect to a room and keep browsing text channels while connected, with a
// small bar showing the connection. That is impossible while the call is
// owned by the per-channel VoiceCallPanel (unmount == leave, the 30-4/30-5
// simplification). This module lifts ownership to a singleton that outlives
// any component:
//
//   * exactly ONE live VoiceCall at a time (join elsewhere = move rooms)
//   * components are VIEWS: they subscribe(), render snap(), and call the
//     imperative methods -- the panel shows the stage when you're looking at
//     the room, the call rail and the phone call bar show the connection
//     everywhere else
//   * remote AUDIO is VoiceSinks' job (rendered once, app-level), so sound
//     keeps flowing while you read a text channel
//   * lifecycle edges that used to ride on unmount now ride on explicit
//     app-level events: leaveIfChannelGone (removal/kick), handleWsDown
//     (design §9 v1: WS loss = drop from room), reset (logout)
//
// The singleton subscribes to voiceBus once at module init; frames reach the
// live call no matter which components are mounted.

import type { BlurPlan } from "./camera-effects";
import type { Frame } from "../proto";
import type { WSClient } from "../ws-client";
import type { ChannelCrypto } from "../crypto/channel-crypto";
import { loadIdentity } from "../crypto/idb";
import { notifySounds } from "../notify";
import { voiceBus } from "./bus";
import {
  VoiceCall,
  type VoiceCallOptions,
  type CallParkedMedia,
  type VoiceDiagnostics,
  type ScreenShareMode,
  type NativeVideo,
} from "./call";
import type { CallEngine, EnginePeerAudio } from "./engine";
import { nativeCallHandler, type AudioRoute } from "./native-bridge";
import { clearCrashHint, saveCrashHint, takeCrashHint } from "./crash-hint";
import { nativeAudioWaits, nativeCalls, nativePageCrashed, nativeRefusal } from "./native-support";
import { NativeVoiceCall } from "./native-call";
import { PARK_MS, closeParked } from "./parked-media";
import { VoiceDiagRing, type VoiceDiagEvent } from "./diag";
import { subscribeMicPrefs } from "./mic-prefs";
import { subscribeNetPrefs } from "./net-prefs";
import { subscribeDevicePrefs } from "./device-prefs";
import {
  isDefaultPeerAudioPref,
  loadPeerAudioStore,
  normalizePeerAudioPref,
  savePeerAudioStore,
  subscribePeerAudioStore,
  type PeerAudioPref,
  type PeerAudioStore,
} from "./peer-audio-store";
import { clampPeerVolume } from "./boost"; // 119-1
import { interruptPlan } from "./phone-call";
import { installIOSPhoneCallListener } from "../ios-shell";
export type { ScreenShareMode } from "./call";

// ---- per-peer local audio prefs (Addendum A: A1 + the element-volume
// ---- subset of A4) ---------------------------------------------------------
//
// The store itself is ./peer-audio-store (66-3, where the reasoning lives);
// what stays here is the live snapshot for the room we are in. Volume above
// 100% (boost) needs the Web Audio gain graph -- that is the vv-5 audio-engine
// slice, not this one.

export type { PeerAudioPref } from "./peer-audio-store";

// ---- refresh rejoin (30-5h) -------------------------------------------------
//
// A page reload tears down every RTCPeerConnection, the getUserMedia streams
// and the WebSocket -- WebRTC state cannot survive a reload, so a true
// "stay connected" is impossible. Instead we remember which room we were in
// (sessionStorage: survives reload, dies with the tab) and App auto-rejoins
// once on the next mount (30-5i; the call rail and the phone call view nudge if autoplay is gated). The
// same hint, held in memory with wsDrop set, drives the rejoin after a
// mid-session socket drop. Consuming the hint clears it, so a failed rejoin
// can never crash-loop.

const REJOIN_SS_KEY = "chalk-voice-rejoin";

export interface RejoinHint {
  channelID: string;
  channelName: string;
  /** Set when the hint comes from a mid-session socket drop (handleWsDown):
   * rejoin in place, without refocusing the room -- the user may be reading
   * a different channel while the call rides in the call rail or the call bar. Absent on the
   * reload path, where the fresh page has no context worth preserving. */
  wsDrop?: boolean;
}

function saveRejoinHint(h: RejoinHint): void {
  try {
    sessionStorage.setItem(REJOIN_SS_KEY, JSON.stringify(h));
  } catch {
    /* private mode / quota: rejoin simply won't be offered */
  }
}

function clearRejoinHint(): void {
  clearCrashHint();
  try {
    sessionStorage.removeItem(REJOIN_SS_KEY);
  } catch {
    /* ignore */
  }
}

/** Read (and keep) the rejoin hint left by a prior session, if any. Called
 * once on app mount. */
export function readRejoinHint(): RejoinHint | null {
  try {
    const raw = sessionStorage.getItem(REJOIN_SS_KEY);
    if (!raw) return null;
    const h = JSON.parse(raw) as RejoinHint;
    return h && typeof h.channelID === "string" ? h : null;
  } catch {
    return null;
  }
}

// ---- global mute / deafen / camera (44-2) -----------------------------------
//
// These three are live controls AND join defaults: the state you set while you
// are idle is the state you join the next room in. Discord's
// behaviour, and the honest one -- a mute you set deliberately should not be
// silently undone by walking into a room.
//
// Per-device localStorage rather than server prefs: "is my mic hot right now"
// is a property of the machine you are sitting at, and a mute set on the laptop
// in the office has no business unmuting the desktop at home. localStorage is
// also the only store that can answer before the socket is up, which is exactly
// when join() needs it.
//
// 66-1: a machine that has NEVER been used for voice has no such property yet,
// and it used to start with a hot microphone. It now seeds from the account's
// join default (see applyAccountJoinDefault) -- and until that arrives, from
// muted, which is the safe side to be wrong on.

const GLOBAL_VOICE_LS_KEY = "chalk-voice-global";

export interface GlobalVoiceState {
  muted: boolean;
  deafened: boolean;
  /** Whether to join with the camera already publishing. */
  camOn: boolean;
}

const DEFAULT_GLOBAL_VOICE: GlobalVoiceState = { muted: true, deafened: false, camOn: false };

/** Whether this browser has a voice state of its own yet. A stored entry means
 * the user has touched the controls here, which outranks any account default. */
function hasStoredGlobalVoice(): boolean {
  try {
    return localStorage.getItem(GLOBAL_VOICE_LS_KEY) !== null;
  } catch {
    return false;
  }
}

function loadGlobalVoice(): GlobalVoiceState {
  try {
    const raw = localStorage.getItem(GLOBAL_VOICE_LS_KEY);
    if (!raw) return { ...DEFAULT_GLOBAL_VOICE };
    const p = JSON.parse(raw) as Partial<GlobalVoiceState>;
    // Deafened implies muted everywhere else in this file; normalise on read
    // so a hand-edited entry cannot produce a state the toggles can't reach.
    const deafened = !!p?.deafened;
    return { muted: deafened || !!p?.muted, deafened, camOn: !!p?.camOn };
  } catch {
    return { ...DEFAULT_GLOBAL_VOICE };
  }
}

function saveGlobalVoice(g: GlobalVoiceState): void {
  try {
    localStorage.setItem(GLOBAL_VOICE_LS_KEY, JSON.stringify(g));
  } catch {
    /* quota/private-mode: the state holds for this session only */
  }
}

export interface SessionRemoteTile {
  key: string;
  userID: string;
  deviceID: string;
  stream: MediaStream;
  connState: string;
  /** 30-7a: the peer's screen-share stream while it is sharing, else null.
   * Rendered as its own stage tile, distinct from the camera tile. */
  screenStream: MediaStream | null;
  /** 140-5b: the videos that the native engine draws. A web call has none. */
  native?: NativeVideo;
}

export type SessionPhase = "idle" | "joining" | "in-call";

/** Immutable render snapshot. A new object per change (referential
 * inequality is the re-render signal for subscribers). */
export interface VoiceSessionSnap {
  phase: SessionPhase;
  /** The room the session is in (or joining). null when idle. */
  channelID: string | null;
  channelName: string;
  tiles: Record<string, SessionRemoteTile>;
  localStream: MediaStream | null;
  /** How the call's camera blur runs now: "off" when there is none. */
  blurPlan: BlurPlan;
  muted: boolean;
  camOn: boolean;
  /** 30-7a: our own screen share -- null when not sharing. `sharing` is its
   * derived boolean, kept explicit for cheap render checks. */
  localScreenStream: MediaStream | null;
  sharing: boolean;
  /** 30-7b: the B0 priority mode of our share (sticky within the call). */
  shareMode: ScreenShareMode;
  /** 30-7b (B5/A1): remote screen shares hidden LOCALLY, by peer key.
   * View-side only -- the sharer and everyone else are untouched, nothing
   * is signaled. Transient: reset on leave, sticky across re-shares. */
  screenHidden: Record<string, boolean>;
  joinedWithVideo: boolean;
  relayOnly: boolean;
  joinedAt: number | null;
  /** Last user-visible problem; cleared on the next join attempt. */
  error: string | null;
  /** 160-1: the mic fallback notice of the call. The call also sets it as error. The desktop room header shows it. */
  micNotice: string | null;
  /** Per-peer LOCAL audio prefs for the current room, keyed by userID
   * (A1 local mute + A4-subset volume). Loaded from localStorage on join. */
  peerAudio: Record<string, PeerAudioPref>;
  /** 30-5h: a room we were connected to before a page reload. Consumed once
   * by App to auto-rejoin (30-5i). */
  rejoinHint: RejoinHint | null;
  /** 30-5i: remote audio playback is suspended by the browser's autoplay
   * policy (common right after an auto-rejoin with no user gesture). The
   * call rail shows a "click to enable audio" nudge, and the phone call bar
   * and call view say "tap anywhere to turn on the sound". Any click resumes it. */
  audioBlocked: boolean;
  /** 140-3a: the output of a native call. null for a web call, which has no route control. */
  audioRoute: AudioRoute | null;
  /** 41-5 (A4): deafened -- every remote sink silenced, and us muted with it. */
  deafened: boolean;
  /** 41-5: the transmit gate is passing audio right now. Drives the live dot. */
  micOpen: boolean;
  /** 63-2: peers currently audible (keyed "<userID>:<deviceID>"). Drives the
   * green audio dot on their tiles; self uses micOpen instead. */
  speaking: Record<string, boolean>;
}

/** 97-1: the session-level diagnostics blob. The event ring is HERE rather
 * than in the call because a reconnect (ws drop -> auto-rejoin) tears the
 * VoiceCall down and builds a new one -- a per-call ring died with exactly
 * the evidence a "why did it reconnect" question needs. */
export interface VoiceSessionDiagnostics {
  /** ws-drop episodes while in a call, this page load. */
  reconnects: number;
  /** When the last such drop happened, and what it was. */
  lastDrop: { t: number; cause: string } | null;
  /** The page-lifetime event ring: session edges + every call's events. */
  events: VoiceDiagEvent[];
  /** The live call's config + per-peer stats; null while idle. */
  call: VoiceDiagnostics | null;
}

export interface JoinArgs {
  channelID: string;
  channelName: string;
  selfUserID: string;
  selfDeviceID: string;
  /** Live refs from App -- read .current at call time (reconnect-safe). */
  client: { current: WSClient | null };
  cc: { current: ChannelCrypto | null };
}

class VoiceSessionImpl {
  private call: CallEngine | null = null;
  /** 135-9: the capture of the call that a connection drop ended, kept open
   * for the rejoin. null when nothing is parked. */
  private parked: CallParkedMedia | null = null;
  /** 135-9: the timer that closes parked after PARK_MS. Set only while parked
   * is not null. */
  private parkTimer: number | null = null;
  /** 97-1: the diagnostics ring, session-owned so it survives each call --
   * handed into every VoiceCall this session creates. */
  private readonly diagRing = new VoiceDiagRing();
  /** 97-1: ws-drop episodes while in a call, and the latest one. */
  private reconnects = 0;
  private lastDrop: { t: number; cause: string } | null = null;
  /** Unsubscribes from the mic and transport prefs, live only for the
   * duration of a call. */
  private prefsUnsubs: (() => void)[] = [];
  private listeners = new Set<() => void>();
  private s: VoiceSessionSnap = {
    phase: "idle",
    channelID: null,
    channelName: "",
    tiles: {},
    localStream: null,
    blurPlan: "off",
    muted: false,
    camOn: false,
    localScreenStream: null,
    sharing: false,
    shareMode: "detail",
    screenHidden: {},
    joinedWithVideo: false,
    relayOnly: false,
    joinedAt: null,
    error: null,
    micNotice: null,
    peerAudio: {},
    rejoinHint: null,
    audioBlocked: false,
    audioRoute: null,
    deafened: false,
    micOpen: true,
    speaking: {},
  };

  /** Self-mute state from before deafening, restored when un-deafening. */
  private mutedBeforeDeafen = false;

  /** 44-2: the persisted mute/deafen/camera state. Doubles as the join
   * default -- see setGlobal and join(). */
  private global: GlobalVoiceState = { ...DEFAULT_GLOBAL_VOICE };

  constructor() {
    // One bus subscription for the app's lifetime; the manager filters by
    // channel + self, so stray frames are inert.
    voiceBus.subscribe((f: Frame) => this.call?.handleFrame(f));
    // 30-5h: a hint left by a prior page load = offer a one-click rejoin.
    this.s.rejoinHint = readRejoinHint();
    // 140-9b: after a crash of the page in the iOS app, the app holds the audio for a short time.
    void nativeCalls().then((native) => {
      const room = native ? takeCrashHint(nativeAudioWaits) : null;
      if (nativeAudioWaits) this.diagRing.push(`session: the app holds the audio of a call, room ${room ?? "unknown"}, phase ${this.s.phase}`);
      // A call that crashed the page at once must not come back, also not through the note of a reload.
      if (nativePageCrashed && !room && this.s.phase === "idle") {
        clearRejoinHint();
        if (this.s.rejoinHint) this.set({ rejoinHint: null });
      }
      if (room && this.s.phase === "idle" && !this.s.rejoinHint) this.set({ rejoinHint: { channelID: room, channelName: "" } });
    });
    // 44-2: join() joins into this state.
    this.global = loadGlobalVoice();
    this.s = { ...this.s, ...this.global };
    // 66-3: the per-peer list can now change under us -- another tab, or this
    // account's other machine via the sync. Re-read the room we are in so the
    // volume sliders and the sinks follow it mid-call.
    subscribePeerAudioStore((store) => this.adoptPeerAudio(store));
  }

  /** Fold the stored list for the current room into the snapshot. Skipped when
   * nothing changed: our own edits come back through this listener, and a new
   * object every time would re-render every tile for no reason. */
  private adoptPeerAudio(store: PeerAudioStore): void {
    const cid = this.s.channelID;
    if (cid === null) return;
    const room = store[cid] ?? {};
    if (JSON.stringify(room) === JSON.stringify(this.s.peerAudio)) return;
    this.set({ peerAudio: room });
    this.pushPeerAudio();
  }

  /** pushPeerAudio (140-3b) gives the per-person playback to an engine that plays the audio itself. */
  private pushPeerAudio(): void {
    if (!this.call?.setPeerAudio) return;
    const prefs: Record<string, EnginePeerAudio> = {};
    for (const [userID, raw] of Object.entries(this.s.peerAudio)) {
      const p = normalizePeerAudioPref(raw);
      prefs[userID] = { muted: p.muted, volume: p.volume, screenMuted: p.screenMuted, screenVolume: p.screenVolume };
    }
    this.call.setPeerAudio(prefs);
  }

  // ---- store surface -------------------------------------------------------

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  snap(): VoiceSessionSnap {
    return this.s;
  }

  /**
   * setGlobal patches the mute/deafen/camera state. These three are both live
   * controls and join defaults, so every change is persisted and mirrored into
   * the render snapshot -- the snapshot fields carry the same names.
   */
  private setGlobal(patch: Partial<GlobalVoiceState>): void {
    this.global = { ...this.global, ...patch };
    saveGlobalVoice(this.global);
    this.set(patch);
  }

  /**
   * applyAccountJoinDefault (66-1) seeds this browser's mute state from the
   * account setting, and only ever the first time: once this machine has a
   * stored state, the local controls own it, so a mute set here is not undone
   * by another device and the account setting is not fighting the footer.
   *
   * Called with every prefs load and push. After the first one it is a no-op,
   * because seeding writes the entry it then sees.
   */
  applyAccountJoinDefault(muted: boolean): void {
    if (hasStoredGlobalVoice()) return;
    this.call?.setMuted(muted);
    this.setGlobal({ muted });
  }

  private set(patch: Partial<VoiceSessionSnap>): void {
    this.s = { ...this.s, ...patch };
    for (const fn of this.listeners) {
      try {
        fn();
      } catch (err) {
        console.error("voice session listener threw:", err);
      }
    }
  }

  // ---- lifecycle -----------------------------------------------------------

  /**
   * join connects to a room. Joining the room we're already in is a no-op;
   * joining a DIFFERENT room first leaves the current one (Discord's
   * move-between-rooms behavior -- one call at a time, by design and by
   * the server's one-device-per-user rule).
   */
  async join(a: JoinArgs): Promise<void> {
    if (this.s.phase === "joining") return;
    if (this.s.phase === "in-call") {
      if (this.s.channelID === a.channelID) return; // already here
      await this.leave(); // move rooms
    }
    const ws = a.client.current;
    const crypto_ = a.cc.current;
    if (!ws || !ws.isOpen() || !crypto_) {
      this.set({ error: "not connected" });
      return;
    }
    this.set({
      phase: "joining",
      channelID: a.channelID,
      channelName: a.channelName,
      error: null,
      micNotice: null,
      // A1 persistence: restore this room's local mutes/volumes.
      peerAudio: Object.fromEntries(
        Object.entries(loadPeerAudioStore()[a.channelID] ?? {}).map(([u, p]) => [
          u,
          normalizePeerAudioPref(p),
        ]),
      ),
    });
    this.diagRing.push(`session: joining "${a.channelName}"`);
    try {
      const ident = await loadIdentity(a.selfUserID);
      if (!ident) throw new Error("no local identity — complete identity setup first");
      const native = await nativeCalls();
      const options: VoiceCallOptions = {
        channelID: a.channelID,
        selfUserID: a.selfUserID,
        selfDeviceID: a.selfDeviceID,
        diag: this.diagRing,
        transport: {
          request: (t, p) => a.client.current!.request(t, p),
          send: (t, p, r) => a.client.current!.send(t, p, r),
          isOpen: () => a.client.current?.isOpen() ?? false,
        },
        crypto: crypto_,
        ed25519Private: ident.ed25519Private,
        // 66-2: camera off = the device is not opened, so the browser's camera
        // indicator stays dark. The mid-call add covers turning it on later.
        startWithVideo: this.global.camOn,
        adoptMedia: this.takeParked(),
        callbacks: {
          onPeerStream: (key, userID, deviceID, stream) => {
            // 71-1: the arrival sound follows the TILE, so what you hear is
            // exactly what appears on the stage. The camera/mic stream is
            // the moment a participant becomes real -- a peer who joined
            // muted with the camera off still publishes a (disabled) audio
            // track, so this fires for them too. Later streams from the
            // same peer (a screen share, a renegotiation) find the tile
            // already there and stay quiet.
            if (!this.s.tiles[key]) notifySounds().playCall("peer_join");
            this.set({
              tiles: {
                ...this.s.tiles,
                [key]: {
                  key,
                  userID,
                  deviceID,
                  stream,
                  connState: this.s.tiles[key]?.connState ?? "connecting",
                  // Preserve a screen stream that arrived first (30-7a).
                  screenStream: this.s.tiles[key]?.screenStream ?? null,
                  native: this.s.tiles[key]?.native,
                },
              },
            });
          },
          onPeerGone: (key) => {
            const { [key]: gone, ...rest } = this.s.tiles;
            // Same rule in reverse: the tile going away is the departure.
            // This also covers a peer whose connection failed -- their tile
            // disappears either way, so the sound must not disagree with it.
            if (gone) notifySounds().playCall("peer_leave");
            this.set({ tiles: rest });
          },
          onPeerState: (key, state) => {
            const t = this.s.tiles[key];
            if (t) this.set({ tiles: { ...this.s.tiles, [key]: { ...t, connState: state } } });
          },
          onLocalStream: (stream) => this.set({ localStream: stream }),
          onBlurPlan: (plan) => this.set({ blurPlan: plan }),
          onLocalScreenStream: (stream) =>
            this.set({ localScreenStream: stream, sharing: stream !== null }),
          onPeerScreenStream: (key, userID, deviceID, stream) => {
            // 30-7b: a peer we hid earlier re-shared -- keep it hidden
            // (sticky per call) by disabling the fresh video tracks too.
            if (this.s.screenHidden[key]) {
              for (const t of stream.getVideoTracks()) t.enabled = false;
            }
            // Upsert: the camera tile normally exists already (the screen
            // renegotiation strictly follows the first negotiation), but a
            // race-created tile is tolerated -- onPeerStream will replace
            // `stream` and keep `screenStream`.
            const prev = this.s.tiles[key];
            this.set({
              tiles: {
                ...this.s.tiles,
                [key]: prev
                  ? { ...prev, screenStream: stream }
                  : {
                      key,
                      userID,
                      deviceID,
                      stream,
                      connState: "connecting",
                      screenStream: stream,
                    },
              },
            });
          },
          onPeerScreenGone: (key) => {
            const t = this.s.tiles[key];
            if (t && t.screenStream !== null) {
              this.set({ tiles: { ...this.s.tiles, [key]: { ...t, screenStream: null } } });
            }
          },
          onPeerVideo: (key, native) => {
            const t = this.s.tiles[key];
            if (t) this.set({ tiles: { ...this.s.tiles, [key]: { ...t, native } } });
          },
          onError: (msg) => this.set({ error: msg }),
          onErrorResolved: (msg) => {
            if (this.s.error === msg) this.set({ error: null });
          },
          onMicNotice: (notice) => this.set({ micNotice: notice }),
          onMicGate: (open) => this.set({ micOpen: open }),
          onMicInterrupted: () => this.interrupt(), // 136-3: the system muted the microphone track
          // 103-2: the device would not come back; keep the button honest.
          onCameraLost: () => this.setGlobal({ camOn: false }),
          onSpeaking: (keys) =>
            this.set({ speaking: Object.fromEntries(keys.map((k) => [k, true])) }),
          onAudioRoute: (route) => this.set({ audioRoute: route }),
        },
      };
      // 140-3a: inside an app with a native call engine, the media runs in the app.
      // 140-9a: if the app and the page do not fit together, the call runs in the page.
      const handler = native ? nativeCallHandler() : null;
      const call: CallEngine = handler ? new NativeVoiceCall(options, handler) : new VoiceCall(options);
      this.diagRing.push(`session: ${handler ? "native" : "web"} call engine${nativeRefusal ? ` (${nativeRefusal})` : ""}`);
      this.call = call;
      // 41-4: follow the profile panel for as long as this call lives, so a
      // gain drag or a device swap lands on the running call instead of
      // waiting for the next one. Subscribed before join() so a change made
      // while the handshake is in flight is not lost.
      this.prefsUnsubs.push(
        subscribeMicPrefs((prefs) => {
          void this.call?.applyMicPrefs(prefs);
        }),
        // Same deal for the debug drawer's transport knobs: a flip mid-call
        // lands on the running call.
        subscribeNetPrefs((prefs) => this.call?.applyNetPrefs(prefs)),
        // 44-9: and for the camera. The output device is not here -- that one
        // is applied by the <audio> elements of VoiceSinks, which own playback.
        subscribeDevicePrefs((prefs) => {
          void this.call?.applyDevicePrefs(prefs);
        }),
      );
      await call.join();
      // 44-2: join into the global state. The call
      // itself starts unmuted with the camera off (matching the server's
      // default participant row), so only a differing global needs applying --
      // and setMuted/setVideoEnabled broadcast the corrected voice_state.
      const g = this.global;
      // 109-1: deafened implies muted (normalised on load), so this one branch
      // covers both -- and it is the frame that tells the room you joined
      // already deafened.
      if (g.muted) call.setAudioState(true, g.deafened);
      // A join that degraded to audio-only has no camera track to enable; the
      // global stands for the next room that does.
      const camOn = g.camOn && call.joinedWithVideo && call.setVideoEnabled(true);
      this.set({
        phase: "in-call",
        relayOnly: call.relayOnly,
        // joinedWithVideo = a camera track was acquired (30-5h).
        joinedWithVideo: call.joinedWithVideo,
        camOn,
        muted: g.muted,
        deafened: g.deafened,
        joinedAt: Date.now(),
      });
      this.diagRing.push(
        `session: in-call (relay=${call.relayOnly} video=${call.joinedWithVideo})`,
      );
      // 140-3b: a native call silences the page's Web Audio, so its sounds play in the app.
      const playSound = call.playSound?.bind(call);
      notifySounds().setNativeOutput(playSound ? (url, volume) => playSound(url, volume) : null);
      this.pushPeerAudio();
      // 71-1: you're in. Deliberately after the snapshot flip, so the sound
      // and the call rail or call bar appearing are the same moment.
      notifySounds().playCall("call_join");
      // 30-5h: remember the room so a page reload can offer a one-click
      // rejoin. Cleared on user-initiated leave, kept across refresh.
      saveRejoinHint({ channelID: a.channelID, channelName: a.channelName });
      if (handler) saveCrashHint(a.channelID);
      if (this.s.rejoinHint) this.set({ rejoinHint: null });
    } catch (err) {
      const raw = String(err instanceof Error ? err.message : err);
      this.diagRing.push(`session: join failed: ${raw}`);
      const dead = this.call;
      this.call = null;
      this.stopPrefsWatch();
      if (dead) void dead.leave();
      this.set({
        phase: "idle",
        channelID: null,
        channelName: "",
        tiles: {},
        localStream: null,
        joinedAt: null,
        error: raw,
      });
    }
  }

  private stopPrefsWatch(): void {
    for (const off of this.prefsUnsubs) off();
    this.prefsUnsubs = [];
  }

  /**
   * park keeps media for the next join and starts the PARK_MS timer. It first
   * closes any capture that is already parked. If media is null, it parks
   * nothing. When the timer fires, it closes the capture.
   */
  private park(media: CallParkedMedia | null): void {
    this.dropParked();
    if (!media) return;
    this.parked = media;
    this.diagRing.push("session: capture parked for the rejoin");
    this.parkTimer = window.setTimeout(() => {
      this.parkTimer = null;
      if (!this.parked) return;
      this.diagRing.push("session: parked capture expired — closed");
      this.dropParked();
    }, PARK_MS);
  }

  /** takeParked returns the parked capture and clears it and its timer. It
   * does not close the capture: the caller owns it now. */
  private takeParked(): CallParkedMedia | null {
    const media = this.parked;
    this.parked = null;
    if (this.parkTimer !== null) window.clearTimeout(this.parkTimer);
    this.parkTimer = null;
    return media;
  }

  /** dropParked closes the parked capture, if any, and clears its timer. */
  private dropParked(): void {
    const media = this.takeParked();
    if (media) closeParked(media);
  }

  /**
   * micLevel is the live capture level, 0..1 post-gain, or null when no call
   * is running. Lets the profile panel meter the real call rather than opening
   * a second capture of the same device.
   */
  micLevel(): number | null {
    return this.call?.micLevel() ?? null;
  }

  /** micDevice returns the name of the microphone that the running call captures, or null when no call runs or the engine cannot name it. */
  micDevice(): string | null {
    return this.call?.micDevice?.() ?? null;
  }

  /**
   * leave disconnects and resets to idle. Idempotent.
   *
   * userInitiated (default true) clears the refresh-rejoin hint: an explicit
   * "leave" means don't offer to rejoin. The App's unmount/teardown paths
   * pass false so a page reload keeps the hint and can offer a rejoin.
   *
   * 135-9: parkMedia (default false) keeps the capture of the call open for
   * up to PARK_MS instead of closing it, so the next join does not call
   * getUserMedia again. Only handleWsDown sets it. A user leave closes any
   * parked capture, because it would hold a live microphone after the user
   * hung up.
   */
  async leave(userInitiated = true, parkMedia = false): Promise<void> {
    if (userInitiated) clearRejoinHint();
    const call = this.call;
    this.call = null;
    // 135-9: park on a connection drop, close on a user leave. Other leaves
    // keep an earlier parked capture, which its timer still closes.
    if (parkMedia && call) this.park(call.detachMedia());
    else if (userInitiated) this.dropParked();
    this.stopPrefsWatch();
    this.set({
      phase: "idle",
      channelID: null,
      channelName: "",
      tiles: {},
      localStream: null,
      localScreenStream: null,
      sharing: false,
      shareMode: "detail",
      screenHidden: {},
      joinedWithVideo: false,
      relayOnly: false,
      joinedAt: null,
      peerAudio: {},
      audioBlocked: false,
      audioRoute: null,
      micNotice: null,
      micOpen: true,
      speaking: {},
      // 44-2: mute, deafen and the camera survive the call -- they are the
      // global state, and the default for the next room. Leaving a
      // room is not a reason to hand someone back a hot microphone.
      ...this.global,
    });
    // Only meaningful while deafened, which now outlives the call.
    if (!this.global.deafened) this.mutedBeforeDeafen = false;
    if (call) {
      this.diagRing.push(`session: left room (${userInitiated ? "user" : "app"})`);
      // 71-1: only when there was a live call -- leave() is idempotent and
      // is also the logout and teardown path. Before the await, so the
      // sound doesn't wait for the peer connections to tear down. This
      // fires for a dropped connection too (handleWsDown leaves the room),
      // which is exactly when you want to be told.
      notifySounds().playCall("call_leave");
      await call.leave();
      notifySounds().setNativeOutput(null); // 140-3b
    }
  }

  // ---- app-level lifecycle edges ------------------------------------------

  /** WS loss while connected (design §9 v1): drop from the room -- the
   * server already vacated our row by conn_id; lingering locally would be
   * a ghost call. The room is re-entered automatically once the socket is
   * back: we leave the SAME rejoin hint a page reload does, but in memory
   * too, and App re-arms its auto-rejoin consumer on every drop. No fresh
   * user gesture is needed -- the one that joined the call originally
   * already unlocked audio playback.
   *
   * 135-9: the capture is parked for up to PARK_MS and the rejoin adopts it.
   * A new getUserMedia call on an installed iOS web app can show the
   * permission prompt again. If the rejoin does not come in time, the capture
   * closes and the microphone indicator goes off. */
  handleWsDown(): void {
    if (this.s.phase === "idle") return;
    // 97-1: the drop is the event the whole ring exists for -- count it and
    // stamp it before the teardown starts writing its own entries.
    this.reconnects++;
    this.lastDrop = { t: Date.now(), cause: "ws drop" };
    this.diagRing.push("session: ws drop — leaving the room, auto-rejoin armed");
    const channelID = this.s.channelID;
    const channelName = this.s.channelName;
    // leave(false) keeps the sessionStorage hint; the synchronous part of
    // leave() resets the snapshot before our set() below layers the hint
    // and the banner on top.
    void this.leave(false, true);
    this.set({
      error: "connection lost — rejoining voice once the connection is back",
      rejoinHint: channelID ? { channelID, channelName, wsDrop: true } : this.s.rejoinHint,
    });
  }

  /** 30-6 cascade, client side: our room disappeared from the channel list
   * (we were removed / the channel was deleted). */
  leaveIfChannelGone(liveChannelIDs: ReadonlySet<string>): void {
    const cid = this.s.channelID;
    if (cid !== null && !liveChannelIDs.has(cid)) {
      this.diagRing.push("session: room gone from the channel list — leaving");
      void this.leave();
      this.set({ error: "you are no longer a member of that voice room" });
    }
  }

  /** Logout: full teardown, error cleared (nothing to tell a logged-out user).
   * The in-memory rejoin hint dies too -- a drop-then-logout must not carry a
   * room across to the next sign-in. */
  reset(): void {
    void this.leave();
    this.set({ error: null, rejoinHint: null });
  }

  // ---- in-call controls ----------------------------------------------------

  /**
   * toggleMute flips self-mute. Works with no call running (44-2), where it is
   * setting the state the next room will be joined in.
   */
  toggleMute(): void {
    const next = !this.s.muted;
    // Unmuting while deafened is the usual way people discover they are still
    // deafened, so let it lift the deafen rather than leaving them talking into
    // a room they cannot hear.
    const deafened = next ? this.s.deafened : false;
    this.call?.setAudioState(next, deafened);
    this.setGlobal({ muted: next, deafened });
  }

  /**
   * toggleDeafen silences every remote sink and mutes us with them -- the
   * standard pairing, and the honest one: staying audible in a conversation you
   * have stopped listening to is worse than being off entirely.
   *
   * Receive-side deafening is a flag the audio sinks of VoiceSinks read.
   * No peer acts on it, so nobody else's client needs to agree. 109-1 does
   * broadcast it,
   * purely so the room can see that talking to you right now goes nowhere --
   * the mute alone said "their mic is off", which is a different fact.
   */
  /** toggleSpeaker (140-3a) switches a native call between the loudspeaker and the earpiece. */
  toggleSpeaker(): void {
    if (this.s.audioRoute === null) return;
    this.call?.setSpeaker?.(this.s.audioRoute !== "speaker");
  }

  toggleDeafen(): void {
    const next = !this.s.deafened;
    if (next) {
      this.mutedBeforeDeafen = this.s.muted;
      this.call?.setAudioState(true, true);
      this.setGlobal({ deafened: true, muted: true });
    } else {
      this.call?.setAudioState(this.mutedBeforeDeafen, false);
      this.setGlobal({ deafened: false, muted: this.mutedBeforeDeafen });
    }
  }

  /**
   * interrupt mutes the microphone and turns the camera off when the phone
   * takes the microphone, for example for a phone call. It uses the same
   * calls as the buttons, so the state is saved like a click. It does nothing
   * outside a call. It never turns anything on, so the user must unmute
   * after the phone call. The user's own unmute wins, because interrupt runs
   * only on a new signal.
   */
  interrupt(): void {
    const plan = interruptPlan(this.call !== null, this.s.muted, this.s.camOn);
    if (plan.mute) {
      this.call?.setAudioState(true, this.s.deafened);
      this.setGlobal({ muted: true });
    }
    if (plan.camOff && this.call?.setVideoEnabled(false)) {
      this.setGlobal({ camOn: false });
    }
  }

  /** setKeyHeld reports the push-to-talk / push-to-mute key to the live call. */
  setKeyHeld(held: boolean): void {
    this.call?.setKeyHeld(held);
  }

  /**
   * toggleCam flips the camera. With no call running (44-2) it sets whether
   * the next room is joined with the camera already publishing.
   *
   * Returns false when the running call has no camera track (joined
   * audio-only) -- enableCamera is the mid-call escape hatch for that.
   */
  toggleCam(): boolean {
    const next = !this.s.camOn;
    if (!this.call) {
      this.setGlobal({ camOn: next });
      return true;
    }
    if (!this.call.joinedWithVideo) return false;
    if (this.call.setVideoEnabled(next)) {
      this.setGlobal({ camOn: next });
      return true;
    }
    return false;
  }

  /**
   * toggleScreenShare (30-7a): start or stop the screen share. Start opens
   * the browser's display picker (needs the click's user gesture -- call
   * it synchronously from the handler). State flows exclusively through
   * the onLocalScreenStream callback, so the snapshot can never disagree
   * with the call (the browser "Stop sharing" bar also lands there).
   */
  async toggleScreenShare(): Promise<void> {
    const call = this.call;
    if (!call) return;
    if (call.isSharingScreen) {
      await call.stopScreenShare();
    } else {
      await call.startScreenShare();
    }
  }

  /** 30-7b (B0): flip our share's priority mode. Applies live (hint + fps
   * + bitrate/degradation; codec renegotiates only on a ranking change)
   * and sticks for the next share within this call. */
  setShareMode(mode: ScreenShareMode): void {
    this.call?.setScreenShareMode(mode);
    if (this.s.shareMode !== mode) this.set({ shareMode: mode });
  }

  /**
   * toggleScreenHidden (30-7b, B5/A1): locally hide/show one peer's screen
   * share. Disables OUR copy of the receiver's video tracks (skips render;
   * never signaled -- the sharer keeps streaming to everyone else) and
   * flags the tile so the stage renders the placeholder.
   */
  toggleScreenHidden(key: string): void {
    const hidden = !this.s.screenHidden[key];
    const t = this.s.tiles[key];
    if (t?.screenStream) {
      for (const v of t.screenStream.getVideoTracks()) v.enabled = !hidden;
    }
    this.set({ screenHidden: { ...this.s.screenHidden, [key]: hidden } });
  }

  /**
   * enableCamera (30-7b): the audio-only escape hatch -- acquire a camera
   * mid-call and renegotiate it in. Resolves false when acquisition failed
   * (the call surfaces the reason via its error callback).
   */
  async enableCamera(): Promise<boolean> {
    const call = this.call;
    if (!call) return false;
    const ok = await call.enableCameraMidCall();
    if (ok) {
      this.set({ joinedWithVideo: true });
      this.setGlobal({ camOn: true });
    }
    return ok;
  }

  /** canCamera reports whether the running call can send a camera (140-5c). */
  get canCamera(): boolean {
    return this.call !== null && this.call.canCamera !== false;
  }

  /** canGate reports whether a native call runs whose microphone follows the transmit mode (140-4). */
  get canGate(): boolean {
    return this.call?.canGate === true;
  }

  clearError(): void {
    if (this.s.error !== null) this.set({ error: null });
  }

  /** 30-5h: user declined the post-reload rejoin (or it was consumed). */
  dismissRejoin(): void {
    clearRejoinHint();
    // 135-9: no rejoin will come, so the parked capture would only hold the devices.
    this.dropParked();
    if (this.s.rejoinHint) this.set({ rejoinHint: null });
  }

  /**
   * consumeRejoinHint (30-5i) returns the stored room ONCE and immediately
   * clears both storage and the snapshot flag, so the auto-rejoin can never
   * fire twice or crash-loop: a failed rejoin has already consumed the hint
   * and won't retry. Returns null if there's nothing to rejoin.
   */
  consumeRejoinHint(): RejoinHint | null {
    const h = this.s.rejoinHint ?? readRejoinHint();
    if (!h) return null;
    clearRejoinHint();
    if (this.s.rejoinHint) this.set({ rejoinHint: null });
    this.diagRing.push(
      `session: rejoin hint consumed (${h.wsDrop ? "ws drop" : "page reload"})`,
    );
    return h;
  }

  /** 30-5i: flag/clear the autoplay-blocked state for the nudge. */
  notifyAudioBlocked(): void {
    if (!this.s.audioBlocked) this.set({ audioBlocked: true });
  }

  clearAudioBlocked(): void {
    if (this.s.audioBlocked) this.set({ audioBlocked: false });
  }

  // ---- per-peer local audio (A1 + A4 subset) -------------------------------

  peerAudioFor(userID: string): PeerAudioPref {
    return normalizePeerAudioPref(this.s.peerAudio[userID]);
  }

  /** A1: locally silence one participant. Persisted per channel. */
  setPeerLocalMute(userID: string, muted: boolean): void {
    this.updatePeerAudio(userID, (p) => ({ ...p, muted }));
  }

  /** A4 subset: playback volume 0..1 for one participant. Persisted. */
  setPeerVolume(userID: string, volume: number): void {
    // 119-1: 0..2; over 1 the VoiceSinks sink adds gain (boost.ts).
    this.updatePeerAudio(userID, (p) => ({ ...p, volume: clampPeerVolume(volume) }));
  }

  /** 96-3: locally silence the program audio riding one participant's screen
   * share. Their VOICE is untouched -- that is the point of the split. */
  setPeerScreenLocalMute(userID: string, muted: boolean): void {
    this.updatePeerAudio(userID, (p) => ({ ...p, screenMuted: muted }));
  }

  /** 96-3: playback volume for that shared program audio, 0..2 since
   * 119-1. Persisted. */
  setPeerScreenVolume(userID: string, volume: number): void {
    this.updatePeerAudio(userID, (p) => ({ ...p, screenVolume: clampPeerVolume(volume) }));
  }

  private updatePeerAudio(
    userID: string,
    fn: (p: PeerAudioPref) => PeerAudioPref,
  ): void {
    const cid = this.s.channelID;
    const next = fn(normalizePeerAudioPref(this.s.peerAudio[userID]));
    this.set({ peerAudio: { ...this.s.peerAudio, [userID]: next } });
    this.pushPeerAudio();
    if (cid !== null) {
      const store = loadPeerAudioStore();
      const room = { ...(store[cid] ?? {}) };
      if (isDefaultPeerAudioPref(next)) {
        // Defaults need no row -- keep the store tidy.
        delete room[userID];
      } else {
        room[userID] = next;
      }
      store[cid] = room;
      savePeerAudioStore(store);
    }
  }

  /** 97-1: the session blob -- the page-lifetime event ring, the reconnect
   * count, and (while a call is live) the call's config + per-peer stats.
   * Never null: "copy report" after the call died is the whole point. */
  async diagnostics(): Promise<VoiceSessionDiagnostics> {
    return {
      reconnects: this.reconnects,
      lastDrop: this.lastDrop,
      events: this.diagRing.events(),
      call: this.call ? await this.call.diagnostics() : null,
    };
  }
}

/** The one session. Import and use; never construct another. */
export const voiceSession = new VoiceSessionImpl();

// 136-3: inside the iOS app, a connected phone call runs interrupt.
installIOSPhoneCallListener(() => voiceSession.interrupt());
