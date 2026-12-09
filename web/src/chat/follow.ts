// chalk-web -- 143-4: when the feed follows the newest message, and when the
// list can move the view.
//
// iOS takes back a scroll write during a touch or a glide. So the list writes
// only at rest, and it looks at the view again after the write.
// 153-5: this holds for a reader in the middle of the feed too.

/** The time without a movement after which a glide is over. `scrollend` also fires inside a glide. */
export const REST_MS = 150;
/** How often a settle looks at the view again. A phone can apply a write late or not at all (79-10). */
export const SETTLE_CHECKS = 4;
/** The distance in pixels that the reader must move up to leave the bottom. */
export const LEAVE_PX = 80;
// After a write of the list, a scroll event can still show the old offset.
const WRITE_ECHO_MS = 500;
// A wheel, a key, or a mouse press explains the scroll events that follow it.
const INPUT_MS = 1000;

/** ScrollPhase knows if the reader moves the feed: a finger is down, or the glide after it is not over. */
export class ScrollPhase {
  private fingers = 0;
  private gesture = false;
  private moved = -Infinity;
  private input = -Infinity;
  private wrote = -Infinity;

  /** touch reports the number of fingers on the screen. */
  touch(fingers: number, now: number): void {
    this.fingers = fingers;
    if (fingers > 0) this.gesture = true;
    this.moved = now;
  }

  /** scrolled reports a scroll event. */
  scrolled(now: number): void {
    this.moved = now;
  }

  /** pressed reports a wheel, key, or mouse gesture. */
  pressed(now: number): void {
    this.input = now;
  }

  /** writing reports that the list moves the view. */
  writing(now: number): void {
    this.wrote = now;
  }

  /** busy reports whether a write would be taken back. */
  busy(now: number): boolean {
    if (this.fingers > 0) return true;
    if (this.gesture && now - this.moved >= REST_MS) this.gesture = false;
    return this.gesture;
  }

  /** resting reports whether nothing moved for a while. A smooth scroll of the list also counts as movement. */
  resting(now: number): boolean {
    return !this.busy(now) && now - this.moved >= REST_MS;
  }

  /** echo reports whether a scroll event can come from a write of the list and not from a person. */
  echo(now: number): boolean {
    if (this.busy(now) || now - this.input < INPUT_MS) return false;
    return now - this.wrote < WRITE_ECHO_MS;
  }
}

// The keys that scroll. A key that types text does not explain a scroll event.
const SCROLL_KEYS = new Set(["PageUp", "PageDown", "ArrowUp", "ArrowDown", "Home", "End", " "]);

/** isScrollInput reports whether an input event of this type and key can move the feed. */
export function isScrollInput(type: string, key: string | undefined): boolean {
  return type === "keydown" ? key !== undefined && SCROLL_KEYS.has(key) : type === "wheel" || type === "mousedown";
}

/**
 * bottomOffset returns the offset that counts as the bottom, for a view near
 * the end. prev is the last such offset, or null. top is the offset now, and
 * end is the largest possible offset. A reader who moves up slowly is near the
 * end for a while and must not take the bottom along. Growth that the view did
 * not follow yet does not move it either. A shorter feed does.
 */
export function bottomOffset(prev: number | null, top: number, end: number): number {
  if (prev === null || top >= end - 1) return end;
  return Math.min(prev, end);
}

/** A KeepStep is the result of keepStep. write is the scroll distance to write now, and owed is the distance still to write at rest. */
export interface KeepStep {
  write: number;
  owed: number;
}

/**
 * keepStep decides how to hold the row of a reader in the middle of the feed.
 * drift is how far that row moved. owed is the drift that an earlier call kept back.
 * If busy is true, a touch or a glide is on, so keepStep adds drift to owed and writes nothing.
 * If busy is false, keepStep writes owed plus drift in one step and sets owed to zero.
 * A negative drift cancels owed.
 */
export function keepStep(busy: boolean, drift: number, owed: number): KeepStep {
  if (busy) return { write: 0, owed: owed + drift };
  return { write: owed + drift, owed: 0 };
}

/**
 * leavesBottom reports whether a scroll event means that the reader left the
 * bottom. base is the last offset that was at the bottom, or null. top is the
 * offset now. Growth of the feed does not move the offset, so the distance to
 * the end does not count.
 */
export function leavesBottom(base: number | null, top: number, echo: boolean): boolean {
  if (base === null) return true;
  return !echo && base - top > LEAVE_PX;
}
