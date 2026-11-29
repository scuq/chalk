// 140-3a: the page side of the `chalkCalls` bridge to the native call engine of
// the iOS app.
//
// The page sends requests with replies through the `chalkCalls` message
// handler. The app sends events as a `chalk-ios-call` CustomEvent on window.
// The app adds the handler only in builds that carry the native engine, so
// its presence selects the engine (session.ts). Every reply and every event
// is checked by its shape here; nothing from the app is trusted further.
// The Swift side is ios/chalk/Call/.

/** The version of the bridge protocol that this page speaks. */
export const NATIVE_CALL_VERSION = 1;

/** The name of the reply handler that the app adds. */
export const CALL_HANDLER = "chalkCalls";

/** The name of the window event that carries the events of the app. */
export const CALL_EVENT = "chalk-ios-call";

import { parseNativeStats } from "./media-stats";
import type { GateConfig } from "./vad";

interface ReplyHandler {
  postMessage(msg: unknown): Promise<unknown>;
}

/** NativeIceServer is one ICE server, as the app reads it. */
export interface NativeIceServer {
  urls: string[];
  username?: string;
  credential?: string;
}

/** NativeCandidate is one ICE candidate, in the RTCIceCandidateInit shape. */
export interface NativeCandidate {
  candidate: string;
  sdpMid: string | null;
  sdpMLineIndex: number | null;
}

/** AudioRoute is the output that a native call plays to. */
export type AudioRoute = "speaker" | "receiver" | "headphones" | "bluetooth" | "other";

const ROUTES: readonly AudioRoute[] = ["speaker", "receiver", "headphones", "bluetooth", "other"];

/** NativeVideoState is one received video. seen is true after the first frame that is not black, fresh while such frames arrive. */
export interface NativeVideoState {
  id: string;
  seen: boolean;
  fresh: boolean;
}

/** NativeCallEvent is one event from the app, after the shape check. */
export type NativeCallEvent =
  | { type: "ice"; key: string; candidate: NativeCandidate | null }
  | { type: "state"; key: string; state: string }
  | { type: "signaling"; key: string; state: string }
  | { type: "levels"; levels: Record<string, number> }
  | { type: "videos"; key: string; videos: NativeVideoState[] }
  | { type: "camera"; running: boolean }
  | { type: "gate"; open: boolean }
  | { type: "mic"; level: number }
  | { type: "interrupted" }
  | { type: "route"; output: AudioRoute };

/**
 * nativeCallHandler returns the `chalkCalls` reply handler of w, or null if w has
 * none. It reads the handler by its shape.
 */
export function nativeCallHandler(w: unknown = typeof window === "undefined" ? undefined : window): ReplyHandler | null {
  const h = (w as { webkit?: { messageHandlers?: Record<string, unknown> } } | undefined)?.webkit?.messageHandlers?.[
    CALL_HANDLER
  ] as Partial<ReplyHandler> | undefined;
  return h && typeof h.postMessage === "function" ? (h as ReplyHandler) : null;
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === "string";

/** parseCandidate returns the candidate in v, null for the end of candidates, or undefined for a bad shape. */
export function parseCandidate(v: unknown): NativeCandidate | null | undefined {
  if (v === null) return null;
  if (!isObj(v) || !isStr(v.candidate)) return undefined;
  const mid = v.sdpMid;
  const idx = v.sdpMLineIndex;
  return {
    candidate: v.candidate,
    sdpMid: isStr(mid) ? mid : null,
    sdpMLineIndex: typeof idx === "number" && Number.isInteger(idx) && idx >= 0 ? idx : null,
  };
}

/** parseCallEvent returns the event in detail, or null if detail is not an event this page knows. */
export function parseCallEvent(detail: unknown): NativeCallEvent | null {
  if (!isObj(detail)) return null;
  switch (detail.type) {
    case "ice": {
      if (!isStr(detail.key)) return null;
      const candidate = parseCandidate(detail.candidate);
      return candidate === undefined ? null : { type: "ice", key: detail.key, candidate };
    }
    case "state":
    case "signaling":
      return isStr(detail.key) && isStr(detail.state)
        ? { type: detail.type, key: detail.key, state: detail.state }
        : null;
    case "levels": {
      if (!isObj(detail.levels)) return null;
      const levels: Record<string, number> = {};
      for (const [k, v] of Object.entries(detail.levels)) {
        if (typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 1) levels[k] = v;
      }
      return { type: "levels", levels };
    }
    case "videos": {
      if (!isStr(detail.key) || !Array.isArray(detail.videos) || detail.videos.length > 16) return null;
      const videos: NativeVideoState[] = [];
      for (const v of detail.videos) {
        if (!isObj(v) || !isStr(v.id) || typeof v.seen !== "boolean" || typeof v.fresh !== "boolean") return null;
        videos.push({ id: v.id, seen: v.seen, fresh: v.fresh });
      }
      return { type: "videos", key: detail.key, videos };
    }
    case "camera":
      return typeof detail.running === "boolean" ? { type: "camera", running: detail.running } : null;
    case "gate":
      return typeof detail.open === "boolean" ? { type: "gate", open: detail.open } : null;
    case "mic":
      return typeof detail.level === "number" && detail.level >= 0 && detail.level <= 1 ? { type: "mic", level: detail.level } : null;
    case "interrupted":
      return { type: "interrupted" };
    case "route":
      return ROUTES.includes(detail.output as AudioRoute) ? { type: "route", output: detail.output as AudioRoute } : null;
    default:
      return null;
  }
}

/** SdpReply is the reply to "offer" and "answer": the new SDP and the signaling state after the request. */
export interface SdpReply {
  sdp: string;
  state: string;
}

/** StateReply is the reply to "local" and "remote". sdp is the current local description, if any. */
export interface StateReply {
  state: string;
  sdp: string | null;
}

/** NativeCallBridge is the typed request side of the bridge. Each method rejects on a refusal or a bad reply. */
export class NativeCallBridge {
  constructor(private readonly handler: ReplyHandler) {}

  private async request(msg: Record<string, unknown>): Promise<unknown> {
    return this.handler.postMessage(msg);
  }

  private async ok(msg: Record<string, unknown>): Promise<void> {
    if ((await this.request(msg)) !== true) throw new Error(`native call: ${String(msg.op)} refused`);
  }

  /** hello returns the bridge version of the app and the version of its call screen (140-9a, 1 if the app sends none). It also reports whether the app can send a camera, has a transmit gate (140-4), can blur the background (140-7), can park (`park`, 140-9b), and now holds parked audio (`parked`, 140-9b). */
  async hello(): Promise<{ v: number; camera: boolean; mic: boolean; blur: boolean; view: number; park: boolean; parked: boolean; crashed: boolean }> {
    const r = await this.request({ op: "hello" });
    if (!isObj(r) || typeof r.v !== "number") throw new Error("native call: bad hello reply");
    return { v: r.v, camera: r.camera === true, mic: r.mic === true, blur: r.blur === true, view: typeof r.view === "number" ? r.view : 1, park: r.park === true, parked: r.parked === true, crashed: r.crashed === true };
  }

  /** start opens the microphone and the audio session. */
  start(muted: boolean): Promise<void> {
    return this.ok({ op: "start", muted });
  }

  /** stop closes every peer connection and the microphone. */
  stop(): Promise<void> {
    return this.ok({ op: "stop" });
  }

  /** park closes the peer connections and keeps the microphone open, silent, for the next start (140-9b). */
  park(): Promise<void> {
    return this.ok({ op: "park" });
  }

  /** peer creates the peer connection for key. */
  peer(key: string, iceServers: NativeIceServer[], relay: boolean): Promise<void> {
    return this.ok({ op: "peer", key, iceServers, relay });
  }

  private async sdp(op: "offer" | "answer", key: string): Promise<SdpReply> {
    const r = await this.request({ op, key });
    if (!isObj(r) || !isStr(r.sdp) || !isStr(r.state)) throw new Error(`native call: bad ${op} reply`);
    return { sdp: r.sdp, state: r.state };
  }

  offer(key: string): Promise<SdpReply> {
    return this.sdp("offer", key);
  }

  answer(key: string): Promise<SdpReply> {
    return this.sdp("answer", key);
  }

  private async describe(op: "local" | "remote", key: string, type: "offer" | "answer", sdp: string): Promise<StateReply> {
    const r = await this.request({ op, key, type, sdp });
    if (!isObj(r) || !isStr(r.state)) throw new Error(`native call: bad ${op} reply`);
    return { state: r.state, sdp: isStr(r.sdp) ? r.sdp : null };
  }

  local(key: string, type: "offer" | "answer", sdp: string): Promise<StateReply> {
    return this.describe("local", key, type, sdp);
  }

  remote(key: string, type: "offer" | "answer", sdp: string): Promise<StateReply> {
    return this.describe("remote", key, type, sdp);
  }

  candidate(key: string, candidate: NativeCandidate | null): Promise<void> {
    return this.ok({ op: "candidate", key, candidate });
  }

  close(key: string): Promise<void> {
    return this.ok({ op: "close", key });
  }

  muted(muted: boolean): Promise<void> {
    return this.ok({ op: "muted", muted });
  }

  deafened(deafened: boolean): Promise<void> {
    return this.ok({ op: "deafened", deafened });
  }

  /** volume sets the playback of one peer: volume 0..2, muted for this device only. */
  volume(key: string, volume: number, muted: boolean): Promise<void> {
    return this.ok({ op: "volume", key, volume, muted });
  }

  /** screenVolume sets the playback of the program audio that comes with the given streams of one peer. */
  screenVolume(key: string, streams: string[], volume: number, muted: boolean): Promise<void> {
    return this.ok({ op: "screenVolume", key, streams, volume, muted });
  }

  /** camera opens, turns, or closes the own camera. front is the camera on the side of the screen. */
  camera(on: boolean, front: boolean): Promise<void> {
    return this.ok({ op: "camera", on, front });
  }

  /** blur blurs the room behind the own camera, or stops that (140-7). */
  blur(on: boolean): Promise<void> {
    return this.ok({ op: "blur", on });
  }

  /** budget sets the highest bit rates of the own microphone and camera for each peer, in bit/s. */
  budget(audio: number, camera: number): Promise<void> {
    return this.ok({ op: "budget", audio, camera });
  }

  /** mic sets the transmit gate (140-4). holdMs is in milliseconds. */
  mic(gate: GateConfig): Promise<void> {
    return this.ok({ op: "mic", mode: gate.mode, open: gate.vadOpen, close: gate.vadClose, hold: gate.holdMs });
  }

  /** key reports the key of push to talk and push to mute. */
  key(held: boolean): Promise<void> {
    return this.ok({ op: "key", held });
  }

  /** stats returns the statistics of each connection, and the cost of the blur. The blur is null if it is off (140-9c). */
  async stats(): Promise<{ peers: Map<string, Map<string, Record<string, unknown>>>; blur: { ms: number; fast: boolean } | null }> {
    const r = await this.request({ op: "stats" });
    if (!isObj(r)) throw new Error("native call: bad stats reply");
    const b = r.blur;
    const blur = isObj(b) && typeof b.ms === "number" && Number.isFinite(b.ms) && typeof b.fast === "boolean" ? { ms: b.ms, fast: b.fast } : null;
    return { peers: parseNativeStats(r.peers), blur };
  }

  /** meter turns the level events of the own microphone on and off. */
  meter(on: boolean): Promise<void> {
    return this.ok({ op: "meter", on });
  }

  /** sound plays one sound file of the server origin at volume 0..1. */
  sound(url: string, volume: number): Promise<void> {
    return this.ok({ op: "sound", url, volume });
  }

  /** speaker sends the call to the loudspeaker (true) or the earpiece (false). */
  speaker(on: boolean): Promise<void> {
    return this.ok({ op: "speaker", on });
  }
}

/**
 * listenCallEvents calls onEvent for each event of the app that passes the
 * shape check, and returns a function that removes the listener.
 */
export function listenCallEvents(onEvent: (e: NativeCallEvent) => void, target: EventTarget = window): () => void {
  const handler = (e: Event) => {
    const parsed = parseCallEvent((e as CustomEvent).detail);
    if (parsed) onEvent(parsed);
  };
  target.addEventListener(CALL_EVENT, handler);
  return () => target.removeEventListener(CALL_EVENT, handler);
}
