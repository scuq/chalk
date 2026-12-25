// 156-3: Drops the click that iOS sends when the finger lifts after the long
// press that opened a bottom sheet.
//
// The click lands on whatever is under the finger after the sheet opened,
// often the backdrop. Without the guard, the click closes the sheet at once,
// or picks an item of the sheet that lies under the finger. The arming delay
// (SHEET_ARM_MS) cannot cover this, because a hold can be any length. The
// rule is pure and sits in `liftStep` in chat/press.ts. This file only wires
// it to the document.
import { useLayoutEffect } from "preact/hooks";
import { liftStart, liftStep, type LiftEvent } from "../chat/press";

/** 156-3: Guards the sheet that calls it against the lift click of the press
 *  that opened it.
 *
 * Call it first in the component of the sheet. It adds capture-phase
 * listeners to the document for `pointerdown`, `pointerup`, `pointercancel`
 * (read as `pointerup`), and `click`. A layout effect adds them, so they exist
 * before the opening finger lifts. A swallowed click gets `preventDefault` and
 * `stopPropagation`, so no handler in the sheet sees it. The listeners go when
 * the sheet unmounts. */
export function useLiftGuard(): void {
  useLayoutEffect(() => {
    let state = liftStart();
    const on = (ev: LiftEvent) => (e: Event) => {
      const step = liftStep(state, ev, performance.now());
      state = step.state;
      if (step.swallow) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    const down = on("pointerdown");
    const up = on("pointerup");
    const click = on("click");
    document.addEventListener("pointerdown", down, true);
    document.addEventListener("pointerup", up, true);
    document.addEventListener("pointercancel", up, true);
    document.addEventListener("click", click, true);
    return () => {
      document.removeEventListener("pointerdown", down, true);
      document.removeEventListener("pointerup", up, true);
      document.removeEventListener("pointercancel", up, true);
      document.removeEventListener("click", click, true);
    };
  }, []);
}
