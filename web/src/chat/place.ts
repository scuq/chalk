// chalk-web -- 143-2: the place of the reader, for a page that starts again.
//
// On a phone, the operating system can end the page at any time. The place is
// the channel, the row at the top edge, and the offset of that row. It holds
// no message text.

/** A Place is where the reader was. */
export interface Place {
  userID: string;
  channelID: string;
  /** The seq of the row at the top edge. It is 0 if atBottom is true. */
  seq: number;
  /** The distance in pixels from the top of the scrollport to the top of the row. */
  offset: number;
  atBottom: boolean;
  /** The time of the write, in milliseconds. */
  at: number;
}

/** The part of a place that the message list knows. */
export type PlaceSpot = Pick<Place, "seq" | "offset" | "atBottom">;

export const PLACE_KEY = "chalk.place.v1";
export const PLACE_MAX_AGE_MS = 24 * 60 * 60 * 1000;
// A clock that moved back a little must not drop the place.
const CLOCK_SLACK_MS = 60 * 1000;
/** The shortest time between two writes while the reader scrolls. */
export const PLACE_WRITE_MS = 1000;

/** parsePlace returns the place in raw, or null if it is not valid, too old, or of another user. */
export function parsePlace(raw: unknown, userID: string, now: number): Place | null {
  if (typeof raw !== "object" || raw === null) return null;
  const p = raw as Record<string, unknown>;
  if (p.userID !== userID || userID === "") return null;
  if (typeof p.channelID !== "string" || p.channelID === "") return null;
  if (typeof p.atBottom !== "boolean") return null;
  if (typeof p.seq !== "number" || !Number.isSafeInteger(p.seq) || p.seq < 0) return null;
  if (!p.atBottom && p.seq === 0) return null;
  if (typeof p.offset !== "number" || !Number.isFinite(p.offset)) return null;
  if (typeof p.at !== "number" || !Number.isFinite(p.at)) return null;
  if (now - p.at > PLACE_MAX_AGE_MS || p.at - now > CLOCK_SLACK_MS) return null;
  return {
    userID,
    channelID: p.channelID,
    seq: p.seq,
    offset: p.offset,
    atBottom: p.atBottom,
    at: p.at,
  };
}

/** loadPlace returns the stored place of the user, or null. */
export function loadPlace(userID: string, now = Date.now()): Place | null {
  try {
    const raw = window.localStorage.getItem(PLACE_KEY);
    return raw ? parsePlace(JSON.parse(raw), userID, now) : null;
  } catch {
    return null;
  }
}

/** savePlace stores the place. If the browser refuses storage, nothing happens. */
export function savePlace(place: Place): void {
  try {
    window.localStorage.setItem(PLACE_KEY, JSON.stringify(place));
  } catch {
    // The next start opens the conversation list.
  }
}

/** clearPlace removes the stored place. */
export function clearPlace(): void {
  try {
    window.localStorage.removeItem(PLACE_KEY);
  } catch {
    // Nothing was stored if the browser refuses storage.
  }
}

/** placeOpens reports whether a restore can open the channel. A voice room never opens without the user. */
export function placeOpens(channel: { channelType: string } | undefined): boolean {
  return channel !== undefined && channel.channelType !== "voice";
}

/** PlaceSight says where the row of a place is: in the feed, not loaded yet, or not to be found. */
export type PlaceSight = { kind: "row"; id: string } | { kind: "wait" } | { kind: "gone" };

/**
 * findPlace looks for the row with the seq. If that row is gone, the next row
 * stands in for it. messages are the rows of the feed in order. oldestSeq is
 * the oldest loaded seq, with thread replies. pagesLeft reports whether the
 * landing can request one more page.
 */
export function findPlace(
  messages: readonly { id: string; seq: number }[],
  seq: number,
  oldestSeq: number | null,
  historyComplete: boolean,
  pagesLeft: boolean,
): PlaceSight {
  if (oldestSeq === null && !historyComplete) return { kind: "wait" };
  if (historyComplete || (oldestSeq !== null && oldestSeq <= seq)) {
    const row = messages.find((m) => m.seq >= seq);
    return row ? { kind: "row", id: row.id } : { kind: "gone" };
  }
  return pagesLeft ? { kind: "wait" } : { kind: "gone" };
}
