// 157-1: The LIVE dot of a voice room blinks for five minutes after this
// client sees the room become occupied. Then it holds still, unless the
// device pref `liveBlinkForever` is on. The clock runs in this client only.
// A reload or a reconnect restarts it. A room that empties and fills again
// also restarts it.

import { useEffect, useRef, useState } from "preact/hooks";

/** LIVE_BLINK_MS is the time in milliseconds that a live dot blinks. */
export const LIVE_BLINK_MS = 5 * 60_000;

/** Channel id -> epoch ms at which this client first saw the room occupied. */
export type LiveSince = Record<string, number>;

/**
 * nextLiveSince returns the start times for the rosters at time `now`.
 * A room that has people and no start time gets `now`. A room with no people,
 * or a room that is not in `rosters`, loses its start time. If nothing
 * changes, it returns `prev` itself.
 */
export function nextLiveSince(
  prev: LiveSince,
  rosters: Record<string, readonly unknown[]>,
  now: number,
): LiveSince {
  let changed = false;
  const next: LiveSince = {};
  for (const [id, roster] of Object.entries(rosters)) {
    if (roster.length === 0) continue;
    const since = prev[id];
    if (since === undefined) {
      next[id] = now;
      changed = true;
    } else {
      next[id] = since;
    }
  }
  if (!changed && Object.keys(prev).length !== Object.keys(next).length) changed = true;
  return changed ? next : prev;
}

/**
 * liveBlinking reports whether a live dot blinks at time `now`. It is true if
 * `forever` is true, if `since` is undefined, or if less than
 * [LIVE_BLINK_MS] passed since `since`.
 */
export function liveBlinking(since: number | undefined, now: number, forever: boolean): boolean {
  return forever || since === undefined || now - since < LIVE_BLINK_MS;
}

/**
 * nextLiveDeadline returns the earliest time after `now` at which a dot in
 * `since` stops blinking. It returns null if no dot is still blinking.
 */
export function nextLiveDeadline(since: LiveSince, now: number): number | null {
  let best: number | null = null;
  for (const start of Object.values(since)) {
    const end = start + LIVE_BLINK_MS;
    if (end > now && (best === null || end < best)) best = end;
  }
  return best;
}

/**
 * useLiveBlinking tracks when each room became occupied and returns a
 * function. The function reports whether the live dot of a channel blinks.
 * It starts a timer for the next deadline, so the component renders again
 * when a dot stops. If `forever` is true, no timer runs.
 */
export function useLiveBlinking(
  rosters: Record<string, readonly unknown[]>,
  forever: boolean,
): (channelID: string) => boolean {
  const sinceRef = useRef<LiveSince>({});
  const [tick, setTick] = useState(0);
  const now = Date.now();
  sinceRef.current = nextLiveSince(sinceRef.current, rosters, now);
  const since = sinceRef.current;
  useEffect(() => {
    if (forever) return;
    const deadline = nextLiveDeadline(since, Date.now());
    if (deadline === null) return;
    const t = setTimeout(() => setTick((n) => n + 1), deadline - Date.now() + 50);
    return () => clearTimeout(t);
  }, [since, forever, tick]);
  return (channelID) => liveBlinking(since[channelID], now, forever);
}
