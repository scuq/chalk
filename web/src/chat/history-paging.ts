// 55-1: main-feed scrollback paging. Pure so the sizing and damping rules
// can be tested without a DOM. See docs/phases/PHASE-55-HISTORY.md.

// Every main-feed fetch_history uses this limit. It has to be ONE shared
// constant: the ack doesn't echo the limit, so "did we reach the beginning?"
// is decided by comparing the page against what we always ask for.
export const HISTORY_PAGE_SIZE = 50;

// A short page means the server ran out of rows: the beginning of the
// channel is loaded. (An exactly-full page whose next page would be empty
// stays incomplete until that empty page is fetched -- one spare roundtrip,
// bought cheap: no ack format change.)
export function pageMarksComplete(rowCount: number): boolean {
  return rowCount < HISTORY_PAGE_SIZE;
}

// Auto-fill damping. When the feed is too short to scroll, the sentinel
// stays visible and pages are fetched hands-free -- but a reply-only
// stretch adds zero visible rows per page, and unbounded hands-free
// crawling is how you accidentally download a whole channel. After this
// many consecutive auto-pages that surfaced nothing, auto-fill stops and a
// manual "load older" button takes over (a click resets the streak).
export const AUTO_PAGE_EMPTY_LIMIT = 3;

export function nextEmptyStreak(prev: number, headsAdded: number): number {
  return headsAdded > 0 ? 0 : prev + 1;
}

export function autoPagingAllowed(emptyStreak: number): boolean {
  return emptyStreak < AUTO_PAGE_EMPTY_LIMIT;
}

// Landing auto-fill budget. When the read cursor sits below every loaded
// message -- a channel never opened on this account, or an unread run longer
// than one page -- the divider is the feed's first row, so landing on it
// leaves the sentinel in view. Filling the page above is what the reader
// wants (the first unread with some context over it), but the next page
// leaves the divider on the first row again, and the fill would walk to the
// beginning of the channel hands-free. This bounds it; past the budget the
// manual "load older" button takes over, exactly as the empty-streak damping
// hands over.
export const LANDING_PAGE_LIMIT = 4;

export function landingFillAllowed(pagesFetched: number): boolean {
  return pagesFetched < LANDING_PAGE_LIMIT;
}

// 76-3: the divider only earns a scroll when the unread run is taller than
// the screen. Coming back from a phone's conversation list re-freezes the
// unread window every time, so a couple of new messages -- which are on
// screen anyway from the bottom -- were enough to land the reader mid-feed
// with the newest message hidden below the fold.
//
// The slack is what keeps a run that is only just too tall from earning a
// scroll for the sake of a line or two.
export const UNREAD_FIT_SLACK_PX = 48;

export function unreadRunFits(runPx: number, viewportPx: number): boolean {
  if (viewportPx <= 0) return false;
  return runPx + UNREAD_FIT_SLACK_PX <= viewportPx;
}

// 79-1: breathing room between the pinned header and the divider it lands
// under. This used to be the divider's `scroll-margin-top` in theme.css, back
// when the landing scrolled it flush to the top of the scrollport.
export const DIVIDER_HEADER_GAP_PX = 12;

// 79-1: how far to move the scroller so the divider lands BELOW the pinned
// channel header rather than behind it.
//
// The header is `position: sticky` INSIDE the feed's scroller (theme.css), so
// the top of the scrollport and the first row the reader can actually see are
// not the same place. Scrolling the divider flush to the top -- which is what
// `scrollIntoView({block: "start"})` does -- tucked it, and its "new messages"
// label, under the bar: the reader landed on the right message with no marker
// and the newest message below the fold, which reads as "it scrolled somewhere
// random" rather than "here is where you left off".
//
// dividerOffset is the divider's top relative to the scrollport's top;
// pinnedInset is the measured height of whatever is pinned over it (0 where
// nothing is, e.g. the thread panel). The result is a delta to add to
// scrollTop; the browser clamps it to the scrollable range.
export function dividerScrollDelta(
  dividerOffset: number,
  pinnedInset: number,
): number {
  return dividerOffset - pinnedInset - DIVIDER_HEADER_GAP_PX;
}

// 79-4: sub-pixel layout puts the same row a fraction of a pixel from where it
// was measured. Correcting that on every resize is churn the reader can't see.
export const KEEP_DRIFT_MIN_PX = 2;

// 79-4: how far to move the scroller to put the row the reader is holding back
// where it was. `recorded` is the offset the row had from the top of the
// scrollport when the reader last scrolled, `current` is where it is now; the
// difference is what late growth ABOVE it (an attachment resolving from its
// "decrypting…" strip to a full-size box) pushed it by. Positive means the row
// moved down and the scroller has to follow it.
//
// Growth BELOW the held row leaves it alone and yields 0, which is why this is
// the whole rule: it does not need to know where the growth happened.
export function keepDrift(recorded: number, current: number): number {
  const drift = current - recorded;
  return Math.abs(drift) < KEEP_DRIFT_MIN_PX ? 0 : drift;
}

// 79-5: which boxes the held landing has to be re-applied for.
//
// The landing is kept alive by a ResizeObserver, and it used to watch only the
// message list's own root -- so it saw a message row growing (an image
// resolving) and nothing else. But where "the end of the feed" is depends on
// the whole scrollport:
//
//   * the scrollport's own height -- the composer growing underneath it (a
//     wrapped draft, a link preview card with a thumbnail, attachment chips)
//     makes it shorter without touching the feed at all;
//   * everything else laid out inside it -- the sticky channel header, and in
//     the thread panel the parent head, which is a SECOND message list in the
//     same scroller and is usually the message carrying the photo.
//
// Either of those moving after the landing left the feed short by exactly that
// much, permanently: no resize of the observed root, so nothing put it back.
//
// Takes the children as an array rather than reaching into the DOM so the rule
// itself can be tested. The feed is normally one of them; deduplicated because
// the caller does real work per target.
export function anchorWatchTargets<T>(
  feed: T,
  scroller: T | null,
  scrollerChildren: readonly T[],
): T[] {
  if (!scroller) return [feed];
  return [...new Set<T>([feed, scroller, ...scrollerChildren])];
}

// 79-6: firstRowBelow returns the index of the first row whose bottom edge is
// below line. It returns -1 if every row ends above line.
//
// topRowAnchor uses it when the hit test under the top edge finds no row.
// The hit test probes one point just below the pinned header. That point can
// be in the gap between the header and the divider after a landing. After a
// scroll it can be on a day mark or between two rows. Without a held row,
// growth above the reader pushed older rows into view.
//
// rows holds the top and bottom edges of the feed rows in document order.
// line is the y position of the probe. The returned row is the row the reader
// sees first.
export function firstRowBelow(
  rows: readonly { top: number; bottom: number }[],
  line: number,
): number {
  for (let i = 0; i < rows.length; i++) {
    if (rows[i]!.bottom > line) return i;
  }
  return -1;
}

// 79-8: A LandingTarget is the place where a landing puts the view: on the
// divider, or at the end of the feed.
//
// 143-2: "place" is the row where the reader was before the page started again.
export type LandingTarget = "divider" | "end" | "place";

// 79-8: landingTarget returns the target of a landing. The first landing on a
// channel uses the rows of the first commit. Rows that a refetch brings later
// land an untouched reader again. This rule keeps the new landing from
// changing the target without a reason.
//
// previous is the landing that still holds the view, or null for a first
// landing. hasDivider reports whether the feed holds a divider now.
// dividerEarnsIt measures the unread run against the screen. landingTarget
// calls it only when the rule needs the answer.
//
// The rules, in this order:
//
//	- If the previous landing was on the divider, the target is the divider.
//	  If the divider is gone, the target is the end.
//	- If the previous landing was at the end and saw a divider, the target is
//	  the end. The run did not earn the scroll then, and a new landing must
//	  not move a reader who sees the newest message.
//	- Otherwise the target is the divider if the feed holds one and the run
//	  earns the scroll, and the end if not. This covers a first landing, and
//	  a previous landing that saw no divider because the unread rows were not
//	  loaded.
// 79-10: ANCHOR_SLACK_PX is the distance in pixels that the view can sit
// from a held anchor before the landing phase puts it back. It leaves
// sub-pixel drift alone.
export const ANCHOR_SLACK_PX = 1;

// 79-10: LANDING_HOLD_MS is the time in milliseconds after a landing write
// when the landing effect checks the view once more. The check covers a write
// that the browser applied late or not at all.
export const LANDING_HOLD_MS = 250;

// 79-10: landingHoldNeeded reports whether the landing phase must put the
// view back on its anchor. It returns false if anchor is null (the reader took
// over) or if touched is true (a gesture happened since the landing).
// Otherwise it returns true if gapPx is more than ANCHOR_SLACK_PX in either
// direction. gapPx is the distance from the anchor. For the end, it is
// scrollHeight minus scrollTop minus clientHeight. For the divider, it is
// dividerScrollDelta.
export function landingHoldNeeded(
  anchor: LandingTarget | null,
  touched: boolean,
  gapPx: number,
): boolean {
  if (anchor === null || touched) return false;
  return Math.abs(gapPx) > ANCHOR_SLACK_PX;
}

export function landingTarget(
  previous: { target: LandingTarget; hadDivider: boolean } | null,
  hasDivider: boolean,
  dividerEarnsIt: () => boolean,
  holdsPlace = false,
): LandingTarget {
  // 143-2: a saved place wins over the divider. A landing that ends its place is a first landing.
  if (holdsPlace) return "place";
  if (previous?.target === "place") previous = null;
  if (previous !== null) {
    if (previous.target === "divider") return hasDivider ? "divider" : "end";
    if (previous.hadDivider) return "end";
  }
  return hasDivider && dividerEarnsIt() ? "divider" : "end";
}

// 143-4b: OLDER_MARGIN is how far above the view the list requests an older
// page: two screens. The page is then often there before the reader needs it.
export const OLDER_MARGIN = "200% 0px 0px 0px";

// 143-4b: the times in milliseconds after an older page joins the feed at
// which the list looks at the held row again. A phone can take the write back.
export const ROW_CHECKS_MS = [16, 100, 250, 500] as const;

// 143-4b: holdsPage reports whether an older page must stay out of the feed.
// WebKit takes back the correction for a page that joins during a touch or a
// glide, and the reader skips the whole page. So the page waits for rest.
//
// shown is the oldest seq in the feed, and loaded is the oldest seq that the
// client has. held says that a page waits already. Only the release ends that.
export function holdsPage(
  shown: number | null,
  loaded: number | null,
  held: boolean,
  busy: boolean,
): boolean {
  if (shown === null || loaded === null || loaded >= shown) return false;
  return held || busy;
}
