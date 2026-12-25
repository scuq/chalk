// The long-press gesture's rules, with no DOM in them.
//
// Touch has no hover to reveal an affordance with, so several places fall back
// on a press: the message row's context menu, the roster's colour menu, and
// the reaction chip's "who reacted" card or sheet. They must all feel like the same
// gesture, which they only will if they share the same two numbers -- so the
// numbers live here rather than being retyped at each site.
//
// Same split as swipe-back.ts: the rules are pure and tested, the event
// plumbing stays in the component that owns the element.

/** How long a touch has to rest before it counts as a press. */
export const LONG_PRESS_MS = 500;

/** How far it may wander first.
 *
 * A finger is never perfectly still, so cancelling on any movement at all
 * would make the press unreliable; this is wide enough to survive a resting
 * hand and narrow enough that a scroll or a drag never opens anything. */
export const LONG_PRESS_SLOP_PX = 10;

export interface PressPoint {
  x: number;
  y: number;
}

/** Has the finger moved far enough that this is a scroll or a drag, not a
 *  press? */
export function pressWandered(origin: PressPoint, at: PressPoint): boolean {
  return Math.hypot(at.x - origin.x, at.y - origin.y) > LONG_PRESS_SLOP_PX;
}

/** 156-1: How long a bottom sheet ignores taps after it opens.
 *
 * The finger that made the long press is still near the screen when the
 * sheet appears. A slip in that time must not pick an item. */
export const SHEET_ARM_MS = 350;

/** 156-1: Reports whether a sheet that opened at `openedAt` accepts taps at
 *  `now`. Both values are in milliseconds on the same clock. */
export function sheetArmed(openedAt: number, now: number): boolean {
  return now - openedAt >= SHEET_ARM_MS;
}

/** 156-3: The longest time between the `pointerup` that ends the opening
 *  press and the click that follows it, in milliseconds.
 *
 * When the finger lifts after a long press, iOS sends a click to the element
 * under the finger. A measured click came about 35 ms after `pointerup`. The
 * sheet is open by then, so the click lands on the sheet or its backdrop. */
export const LIFT_CLICK_MS = 300;

/** 156-3: The state of the lift guard of one sheet.
 *
 * `pending` is true until the sheet sees a new touch or a click. `upAt` is
 * the time of the last `pointerup`, or null if there was none. */

export interface LiftState {
  pending: boolean;
  upAt: number | null;
}

/** 156-3: The events that the lift guard reads. */
export type LiftEvent = "pointerdown" | "pointerup" | "click";

/** 156-3: Returns the state of a sheet that has just opened. The state is
 *  `pending`: the finger that opened the sheet can still lift. */
export function liftStart(): LiftState {
  return { pending: true, upAt: null };
}

/** 156-3: Returns the next state of the lift guard and `swallow`, which
 *  reports whether the caller must drop this event.
 *
 * Only a `click` can be swallowed. A `click` is swallowed if the state is
 * `pending` and a `pointerup` came at most `LIFT_CLICK_MS` before it. Any
 * `click` ends `pending`, so the guard swallows at most one click. A
 * `pointerdown` is a new touch and ends `pending`. A keyboard click has no
 * recent `pointerup`, so the guard does not swallow it. `now` is in
 * milliseconds. */
export function liftStep(s: LiftState, ev: LiftEvent, now: number): { state: LiftState; swallow: boolean } {
  switch (ev) {
    case "pointerdown":
      return { state: { pending: false, upAt: null }, swallow: false };
    case "pointerup":
      return { state: { pending: s.pending, upAt: now }, swallow: false };
    case "click": {
      const swallow = s.pending && s.upAt !== null && now - s.upAt <= LIFT_CLICK_MS;
      return { state: { pending: false, upAt: s.upAt }, swallow };
    }
  }
}
