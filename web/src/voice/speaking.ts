// 63-2: who is audible right now.
//
// The call layer samples each peer's inbound audio level a few times a
// second (RTCRtpReceiver.getSynchronizationSources -- a synchronous, passive
// read, so it never competes with media the way an extra getStats would).
// This tracker turns those raw samples into a stable "speaking" set: a tile
// lights the moment a loud-enough sample arrives and stays lit for a short
// hold window, so the dot doesn't strobe in the pauses between words. Pure
// module, testable without WebRTC.

/** Poll cadence for the sync-source reads. */
export const SPEAKING_POLL_MS = 250;

/**
 * 159-3: the poll cadence while at least one person is linked (159-4). It is
 * shorter than [SPEAKING_POLL_MS] so that the guard reacts sooner to the
 * voice of a linked person.
 */
export const ROOM_GUARD_POLL_MS = 50;

/** Inbound audioLevel (0..1) at or above this counts as sound, not noise. */
export const SPEAKING_LEVEL = 0.02;

/** How long a tile stays lit after the last loud sample. */
export const SPEAKING_HOLD_MS = 600;

export class SpeakingTracker {
  private lastLoud = new Map<string, number>();

  /** Feed one sample. `fresh` = the receiver actually played out new audio
   * since the previous poll (a frozen timestamp means DTX/silence, whose
   * stale level must not count). */
  sample(key: string, level: number, fresh: boolean, now: number): void {
    if (fresh && level >= SPEAKING_LEVEL) this.lastLoud.set(key, now);
  }

  /** Keys currently within the hold window, sorted for cheap comparison.
   * Expired entries are dropped so departed peers don't accumulate. */
  current(now: number): string[] {
    const out: string[] = [];
    for (const [key, t] of this.lastLoud) {
      if (now - t <= SPEAKING_HOLD_MS) out.push(key);
      else this.lastLoud.delete(key);
    }
    return out.sort();
  }
}

/**
 * 159-4: A RoomGuardState is the result of [roomGuardState] for one poll tick.
 * Active reports whether a linked person is in the call. LinkedSpeaking
 * reports whether one of those people speaks now.
 */
export interface RoomGuardState {
  active: boolean;
  linkedSpeaking: boolean;
}

/**
 * 159-4: roomGuardState returns the room guard state for one poll tick.
 * A peer is linked if its userID is in links. Active is true if at least one
 * peer is linked. LinkedSpeaking is true if the key of a linked peer is in
 * speakingKeys. If links is empty, both are false.
 */
export function roomGuardState(
  peers: Iterable<{ key: string; userID: string }>,
  speakingKeys: readonly string[],
  links: readonly string[],
): RoomGuardState {
  if (links.length === 0) return { active: false, linkedSpeaking: false };
  let active = false;
  let linkedSpeaking = false;
  for (const p of peers) {
    if (!links.includes(p.userID)) continue;
    active = true;
    if (speakingKeys.includes(p.key)) linkedSpeaking = true;
  }
  return { active, linkedSpeaking };
}
