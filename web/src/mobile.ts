// chalk-web -- mobile viewport detection.
//
// The mobile layout itself is pure CSS (see the "mobile layout" section at
// the end of theme.css). This module exists for the parts CSS can't do:
// the phone shows the chat list and hides the roster, and that choice must
// not leak into the desktop layout where the roster is a permanent column.
//
// The query is duplicated in four media blocks of theme.css -- CSS has no way
// to read a TS constant. Change all of them together. theme-phone.test.ts
// holds the copies equal to MOBILE_QUERY.

import { useEffect, useState } from "preact/hooks";

export const MOBILE_MAX_WIDTH = 767;
// 145-1: a phone on its side is wider than MOBILE_MAX_WIDTH. The short side
// of its screen identifies it. The device size does not change when the
// keyboard opens, but the window height does. iOS reports the portrait size
// in both orientations and Android swaps the two sizes, so the query needs
// both device terms.
export const PHONE_SHORT_SIDE = 500;
export const MOBILE_QUERY =
  `(max-width: ${MOBILE_MAX_WIDTH}px), ` +
  `(pointer: coarse) and (max-device-width: ${PHONE_SHORT_SIDE}px), ` +
  `(pointer: coarse) and (max-device-height: ${PHONE_SHORT_SIDE}px)`;

function matchesMobile(): boolean {
  if (typeof window === "undefined" || !window.matchMedia) return false;
  return window.matchMedia(MOBILE_QUERY).matches;
}

// useIsMobile tracks MOBILE_QUERY: a narrow window, or a phone with a coarse
// pointer, also on its side. It re-renders when the match changes, so a layout
// that was mounted wide and then narrowed stays consistent. A phone that
// turns does not change the match, but a tablet or desktop window that
// resizes can.
export function useIsMobile(): boolean {
  const [isMobile, setIsMobile] = useState(matchesMobile);

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia(MOBILE_QUERY);
    const onChange = (e: MediaQueryListEvent) => setIsMobile(e.matches);
    mq.addEventListener("change", onChange);
    // The initial useState ran before mount; re-sync in case the viewport
    // changed in between (hydration, restored session, rotated device).
    setIsMobile(mq.matches);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  return isMobile;
}
