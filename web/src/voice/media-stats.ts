// 140-9c: what a connection sends and receives, from its statistics.
//
// The web engine gives an RTCStatsReport. The native engine gives the same
// entries through the bridge, so both use this module.

type Entry = Record<string, unknown>;

/** StatsLike is the part of an RTCStatsReport that the readers need. */
export interface StatsLike {
  forEach(fn: (value: unknown, key: string) => void): void;
}

const TYPES = ["transport", "candidate-pair", "local-candidate", "remote-candidate", "inbound-rtp", "outbound-rtp", "codec"];

/**
 * parseNativeStats checks the statistics that the app sent, and returns one map for each peer.
 * The result leaves out an entry of an unknown type, and a value that is not text, a number, or a boolean.
 */
export function parseNativeStats(v: unknown): Map<string, Map<string, Entry>> {
  const out = new Map<string, Map<string, Entry>>();
  if (typeof v !== "object" || v === null || Array.isArray(v)) return out;
  for (const [peer, list] of Object.entries(v)) {
    if (!Array.isArray(list)) continue;
    const stats = new Map<string, Entry>();
    for (const raw of list.slice(0, 400)) {
      if (typeof raw !== "object" || raw === null) continue;
      const e = raw as Entry;
      if (typeof e.id !== "string" || typeof e.type !== "string" || !TYPES.includes(e.type)) continue;
      const clean: Entry = {};
      for (const [k, x] of Object.entries(e)) {
        if (typeof x === "string" ? x.length <= 300 : typeof x === "boolean" || (typeof x === "number" && Number.isFinite(x))) clean[k] = x;
      }
      stats.set(e.id, clean);
    }
    out.set(peer, stats);
  }
  return out;
}

/** mediaLines describes each stream of a connection in one line, for example "↓ video H264 1280x720@30 VideoToolbox". */
export function mediaLines(report: StatsLike): string[] {
  const all = new Map<string, Entry>();
  report.forEach((v, k) => all.set(k, v as Entry));
  const out: string[] = [];
  for (const e of all.values()) {
    const inbound = e.type === "inbound-rtp";
    if (!inbound && e.type !== "outbound-rtp") continue;
    const codec = typeof e.codecId === "string" ? all.get(e.codecId) : undefined;
    const name = typeof codec?.mimeType === "string" ? codec.mimeType.replace(/^.*\//, "") : "?";
    const parts = [inbound ? "↓" : "↑", String(e.kind ?? "?"), name];
    if (typeof e.frameWidth === "number" && typeof e.frameHeight === "number") {
      parts.push(`${e.frameWidth}x${e.frameHeight}@${typeof e.framesPerSecond === "number" ? Math.round(e.framesPerSecond) : 0}`);
    }
    const impl = inbound ? e.decoderImplementation : e.encoderImplementation;
    if (typeof impl === "string" && impl && impl !== "unknown") parts.push(impl);
    if (typeof e.packetsLost === "number" && e.packetsLost > 0) parts.push(`lost ${e.packetsLost}`);
    if (typeof e.qualityLimitationReason === "string" && e.qualityLimitationReason !== "none") parts.push(`limited by ${e.qualityLimitationReason}`);
    out.push(parts.join(" "));
  }
  return out.sort();
}
