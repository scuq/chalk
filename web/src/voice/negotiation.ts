// 140-2: the negotiation of one peer link, apart from the engine that owns
// the link.
//
// Negotiator holds the perfect-negotiation state of one pair (30-7a), signs
// the fingerprints of each local description and checks the signature of
// each remote one (Slice F), and queues remote ICE until the remote
// description is set. It talks to the link only through PeerLink, so the web
// engine (an RTCPeerConnection) and the native engine of phase 140 (a peer
// connection in Swift) share this code. The caller serializes the calls on
// one Negotiator (the per-peer chain in call.ts).

import type { IceSignal, SdpSignal } from "./signal-crypto";

/** PeerLink is the part of a peer connection that negotiation needs. */
export interface PeerLink {
  /** The RTCSignalingState of the link, for example "stable". */
  readonly signalingState: string;
  /** The SDP of the current local description, or null if there is none. */
  readonly localSdp: string | null;
  createOffer(): Promise<string>;
  createAnswer(): Promise<string>;
  setLocal(type: "offer" | "answer", sdp: string): Promise<void>;
  setRemote(type: "offer" | "answer", sdp: string): Promise<void>;
  /** Adds one remote candidate. null is the end of the candidates. */
  addCandidate(candidate: RTCIceCandidateInit | null): Promise<void>;
}

/** NegotiatorDeps is what a Negotiator needs from its engine. */
export interface NegotiatorDeps {
  /** The perfect-negotiation role: the polite side rolls back its own offer on a collision. */
  polite: boolean;
  /** The peer key ("userID:deviceID") in the diagnostics lines. */
  label: string;
  /** Returns the fp_sig for the fingerprints in a local SDP. */
  sign(sdp: string): Promise<string>;
  /** Reports whether the fp_sig of a remote SDP signal is valid for the peer. */
  verify(sig: SdpSignal): Promise<boolean>;
  /** Seals and sends one signal to the peer. */
  send(kind: "offer" | "answer", body: SdpSignal): Promise<void>;
  /** Reports whether a remote candidate string must be dropped (the net-prefs filters). */
  dropCandidate(candidate: string): boolean;
  /** Stops the peer after a failed identity check. */
  abort(why: string): void;
  /** Writes one line to the diagnostics log. */
  diag(msg: string): void;
  /** Logs one warning. */
  warn(msg: string, err: unknown): void;
}

/** The result of an incoming offer. */
export type OfferResult = "applied" | "ignored" | "rejected";

/** rtcLink returns the PeerLink of a browser RTCPeerConnection. */
export function rtcLink(pc: RTCPeerConnection): PeerLink {
  return {
    get signalingState() {
      return pc.signalingState;
    },
    get localSdp() {
      return pc.localDescription?.sdp ?? null;
    },
    createOffer: async () => (await pc.createOffer()).sdp ?? "",
    createAnswer: async () => (await pc.createAnswer()).sdp ?? "",
    setLocal: (type, sdp) => pc.setLocalDescription({ type, sdp }),
    setRemote: (type, sdp) => pc.setRemoteDescription({ type, sdp }),
    addCandidate: (c) => (c === null ? pc.addIceCandidate() : pc.addIceCandidate(c)),
  };
}

/** Negotiator is the negotiation state and logic of one peer link. */
export class Negotiator {
  /** True while our createOffer/setLocal window is open: an incoming offer during it is a collision. */
  private makingOffer = false;
  /** True when we (the impolite side) dropped the last colliding offer: its trailing ICE errors are expected. */
  private ignoreOffer = false;
  private hasRemoteDesc = false;
  private readonly pendingIce: RTCIceCandidateInit[] = [];

  constructor(
    private readonly link: PeerLink,
    private readonly deps: NegotiatorDeps,
  ) {}

  /** sendOffer creates, applies, signs, and sends a local offer. */
  async sendOffer(): Promise<void> {
    this.makingOffer = true;
    try {
      const offerSdp = await this.link.createOffer();
      // A colliding offer can win while createOffer was in flight (the
      // polite side's implicit rollback). Setting a stale local offer would
      // throw; skip -- the pair is already renegotiating under their offer.
      if (this.link.signalingState !== "stable") {
        this.deps.diag(`offer to ${this.deps.label} superseded (state=${this.link.signalingState})`);
        return;
      }
      await this.link.setLocal("offer", offerSdp);
      const sdp = this.link.localSdp ?? offerSdp;
      await this.deps.send("offer", { sdp, fp_sig: await this.deps.sign(sdp) });
    } finally {
      this.makingOffer = false;
    }
  }

  private async sendAnswer(): Promise<void> {
    const answerSdp = await this.link.createAnswer();
    await this.link.setLocal("answer", answerSdp);
    const sdp = this.link.localSdp ?? answerSdp;
    await this.deps.send("answer", { sdp, fp_sig: await this.deps.sign(sdp) });
  }

  /**
   * onOffer handles a remote offer. It returns "rejected" after a failed
   * identity check (the peer is aborted), "ignored" for a colliding offer on
   * the impolite side, and "applied" after the answer is sent.
   */
  async onOffer(sig: SdpSignal): Promise<OfferResult> {
    if (!(await this.deps.verify(sig))) {
      this.deps.abort("identity check failed on an incoming offer (possible MITM)");
      return "rejected";
    }
    // Perfect negotiation (B2). Collision = their offer landed while ours
    // is in flight or unresolved. Impolite (lower key) ignores theirs; the
    // polite side's setRemote performs an implicit rollback of its own
    // outstanding offer. A non-colliding offer on a STABLE pair is a plain
    // renegotiation (screen add/remove) and just gets answered.
    const collision = this.makingOffer || this.link.signalingState !== "stable";
    this.ignoreOffer = !this.deps.polite && collision;
    if (this.ignoreOffer) {
      this.deps.diag(`ignored colliding offer from ${this.deps.label} (impolite)`);
      return "ignored";
    }
    await this.link.setRemote("offer", sig.sdp);
    this.deps.diag(`applied remote offer from ${this.deps.label}${collision ? " (rolled back own)" : ""}`);
    this.hasRemoteDesc = true;
    await this.drainIce();
    await this.sendAnswer();
    return "applied";
  }

  /** onAnswer applies a remote answer to our outstanding offer. A stale answer is dropped. */
  async onAnswer(sig: SdpSignal): Promise<void> {
    if (this.link.signalingState !== "have-local-offer") return; // stale
    if (!(await this.deps.verify(sig))) {
      this.deps.abort("identity check failed on an incoming answer (possible MITM)");
      return;
    }
    await this.link.setRemote("answer", sig.sdp);
    this.deps.diag(`applied remote answer from ${this.deps.label}`);
    this.hasRemoteDesc = true;
    await this.drainIce();
  }

  /** onIce adds a remote candidate, or queues it until the remote description is set. */
  async onIce(sig: IceSignal): Promise<void> {
    if (!sig || sig.candidate === undefined) return;
    // Mirror the local filter onto the peer's candidates: pairing against an
    // address this device has been told is unreachable just wastes checks.
    if (sig.candidate && this.deps.dropCandidate(sig.candidate.candidate ?? "")) return;
    if (!this.hasRemoteDesc) {
      if (sig.candidate !== null) this.pendingIce.push(sig.candidate);
      return;
    }
    try {
      await this.link.addCandidate(sig.candidate);
    } catch (err) {
      // Individual candidate failures are survivable; ICE keeps going.
      // While we ignore a colliding offer, its trailing candidates failing
      // is EXPECTED (perfect negotiation) -- don't even warn.
      if (!this.ignoreOffer) this.deps.warn("addIceCandidate:", err);
    }
  }

  private async drainIce(): Promise<void> {
    for (const c of this.pendingIce.splice(0)) {
      try {
        await this.link.addCandidate(c);
      } catch (err) {
        this.deps.warn("addIceCandidate (queued):", err);
      }
    }
  }
}
