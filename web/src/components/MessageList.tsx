import { Fragment, type ComponentChildren } from "preact";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import {
  OLDER_MARGIN,
  ROW_CHECKS_MS,
  holdsPage,
  anchorWatchTargets,
  autoPagingAllowed,
  dividerScrollDelta,
  firstRowBelow,
  keepDrift,
  LANDING_HOLD_MS,
  landingFillAllowed,
  landingHoldNeeded,
  landingTarget,
  nextEmptyStreak,
  unreadRunFits,
} from "../chat/history-paging";
import { REST_MS, SETTLE_CHECKS, ScrollPhase, bottomOffset, isScrollInput, keepStep, leavesBottom } from "../chat/follow"; // 143-4
import { findPlace, PLACE_WRITE_MS, type Place, type PlaceSpot } from "../chat/place"; // 143-2
import type {
  LastSeenMap,
  Message,
  PresenceMap,
  ReactionSet,
} from "../state/types";
import { buildMessageMenu, type MessageMenuItem } from "../chat/message-menu";
import type { Reminder } from "../chat/reminders";
import { ReminderIcon } from "./icons";
import { verifyLabel, verifyTitle } from "../chat/verify"; // 83-2
import { LONG_PRESS_MS, pressWandered } from "../chat/press";
import { MessageMenu } from "./MessageMenu";
import { ReactionBar } from "./ReactionBar";
import { useIsMobile } from "../mobile";
import { AttachmentGroup } from "./AttachmentGroup";
import { Avatar } from "./Avatar"; // 112-3
import { Logo } from "./Logo";
import type { AttachmentController } from "../attachments/pipeline";
import { decideGiphyRender, type GiphyPref } from "../giphy/giphy";
import { decideLinkPreviewRender } from "../linkpreview/linkpreview";
import { decideCodeRender } from "../code/code";
import { clipboardText, messageText } from "../chat/bodytext";
import { dayMarkIndices, pinnedBottom } from "../chat/daymarks"; // 113-1
import { continuesRun } from "../chat/message-runs";
import { DEFAULT_SELF_HUE, nickTintStyle, resolveNickHue } from "../chat/nickcolor";
import { linkDisplayText, splitBodyParts } from "../chat/links";
import { splitBodyBlocks, splitBodyNano, type NanoPart } from "../chat/nanomd";
import { buildQuote, hasQuoteLine } from "../chat/quote";
import { fmtRelative } from "../chat/reltime";
import { senderCardInfo } from "../chat/hovercard";
import { HOVER_CARD_DELAY_MS, PersonCard, useHoverCard } from "./HoverCard";
import type { DisplayNameMap } from "../auth/display-names";
import { lazyComponent } from "./LazyComponent";
// Lazy: Giphy render path is opt-in; keep it out of the initial bundle.
const GiphyView = lazyComponent(() =>
  import("./GiphyView").then((m) => m.GiphyView)
);
// Lazy for the same reason: most feeds have no preview cards on screen.
const LinkPreviewView = lazyComponent(() =>
  import("./LinkPreviewView").then((m) => m.LinkPreviewView)
);
// 74-3: same again -- most feeds have no snippets on screen.
const CodeBlockView = lazyComponent(() =>
  import("./CodeBlockView").then((m) => m.CodeBlockView)
);

// 33-3 / 41-4: render a body with member mentions highlighted and http(s)
// URLs turned into links. The split yields plain strings, mention tokens and
// link tokens; the text of all three goes in as text nodes, and a link's href
// is restricted to http/https by chat/links.ts, so this adds no
// HTML-injection surface over rendering the raw body.
//
// 77-3: with nano markdown on, the split also carries three inline marks, and
// the same guarantee holds. chat/nanomd.ts only ever *drops* delimiter
// characters and hands back substrings; the <code>/<strong>/<em> around a
// piece are elements this function creates, never markup parsed out of a
// message.
//
// 107-2: quoted lines add the one block construct. splitBodyBlocks hands back
// runs of lines at a quote depth, and the depth becomes N nested spans this
// function creates -- still nothing parsed out of a message. The span is
// display:block rather than a <blockquote> because this all renders inside
// <span class="chalk-message-body">, which has to stay a valid inline tree.
const marked = (seg: NanoPart) => !!(seg.code || seg.bold || seg.italic);

function MessageBody({
  body,
  known,
  ownHandle,
  shortenLinks,
  nanoMarkdown,
}: {
  body: string;
  known: Set<string>;
  ownHandle?: string | null;
  shortenLinks?: boolean;
  nanoMarkdown?: boolean;
}) {
  if (nanoMarkdown && hasQuoteLine(body)) {
    return (
      <>
        {splitBodyBlocks(body, known).map((block, i) => {
          let out: ComponentChildren = (
            <RenderParts parts={block.parts} ownHandle={ownHandle} shortenLinks={shortenLinks} />
          );
          for (let d = 0; d < block.depth; d++) {
            out = <span class="chalk-body-quote">{out}</span>;
          }
          return <Fragment key={i}>{out}</Fragment>;
        })}
      </>
    );
  }
  const segments: NanoPart[] = nanoMarkdown
    ? splitBodyNano(body, known)
    : splitBodyParts(body, known);
  if (
    segments.length === 1 &&
    !segments[0].handle &&
    !segments[0].href &&
    !marked(segments[0])
  ) {
    return <>{body}</>;
  }
  return <RenderParts parts={segments} ownHandle={ownHandle} shortenLinks={shortenLinks} />;
}

function RenderParts({
  parts,
  ownHandle,
  shortenLinks,
}: {
  parts: NanoPart[];
  ownHandle?: string | null;
  shortenLinks?: boolean;
}) {
  const me = ownHandle ? ownHandle.toLowerCase() : null;
  return (
    <>
      {parts.map((seg, i) => {
        // 67-1: a long URL's visible text collapses to "link to <host>";
        // href and title keep the full address, so hover and the native
        // "copy link address" stay honest.
        const label = shortenLinks && seg.href ? linkDisplayText(seg.text) : seg.text;
        const node = seg.href ? (
          <a
            key={i}
            class={"chalk-body-link" + (label !== seg.text ? " chalk-body-link--label" : "")}
            href={seg.href}
            target="_blank"
            // noopener is what matters: the destination is a page someone
            // else chose, and it must not be able to reach back into this
            // tab. noreferrer additionally keeps the chalk host out of the
            // request -- a self-hosted instance's address is not something to
            // hand to every site anyone ever pastes.
            rel="noopener noreferrer"
            title={seg.href}
            data-testid="body-link"
          >
            {label}
          </a>
        ) : seg.handle ? (
          <span
            key={i}
            class={`chalk-mention ${seg.handle === me ? "chalk-mention--self" : ""}`}
            data-testid={seg.handle === me ? "mention-self" : "mention"}
            data-handle={seg.handle}
          >
            {seg.text}
          </span>
        ) : (
          seg.text
        );
        if (!marked(seg)) return node;
        let out: ComponentChildren = node;
        if (seg.code) out = <code class="chalk-body-code">{out}</code>;
        if (seg.bold) out = <strong class="chalk-body-strong">{out}</strong>;
        if (seg.italic) out = <em class="chalk-body-em">{out}</em>;
        return <Fragment key={i}>{out}</Fragment>;
      })}
    </>
  );
}

// 37-6: is the keystroke going into something the user is typing in? A bare
// letter shortcut must never eat a character meant for the composer, a search
// box, or the emoji picker's own filter field.
function isTypingTarget(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null;
  if (!el || typeof el.tagName !== "string") return false;
  const tag = el.tagName.toLowerCase();
  return tag === "input" || tag === "textarea" || tag === "select" || el.isContentEditable;
}

// 41-3: should a right-click on a row fall through to the browser's own menu?
// Only where the browser's menu is the one the user wants: over a link ("copy
// link address") and over text they have selected ("copy"). Reimplementing
// either inside the row menu would be strictly worse than not stealing the
// gesture in the first place.
function wantsNativeContextMenu(target: EventTarget | null, row: HTMLElement): boolean {
  const el = target as HTMLElement | null;
  // Links, images and the media wrappers: "copy link address" and "save image
  // as" have no equivalent in our menu, and never will. 74-3: a code card is
  // here for the same reason -- selecting part of a snippet and copying it is
  // the whole point, and the row menu's "copy" takes the entire message.
  if (
    el?.closest?.(
      "a[href], img, .chalk-message-attachments, .chalk-message-giphy, .chalk-message-code",
    )
  ) {
    return true;
  }
  const sel = typeof window !== "undefined" ? window.getSelection() : null;
  if (!sel || sel.isCollapsed || sel.toString().trim() === "") return false;
  // Only a selection inside THIS row counts -- a stale one elsewhere on the
  // page must not disable the menu here.
  return sel.anchorNode !== null && row.contains(sel.anchorNode);
}

// 33-4: how close to the bottom still counts as "following the feed". One
// message row of slack, so a partly-scrolled last line doesn't unpin you.
// 143-4: this distance starts the follow. It does not end it. A reader who
// follows leaves only by moving up (LEAVE_PX in chat/follow.ts), because
// growth of a row also makes the distance larger.
const PINNED_THRESHOLD_PX = 80;

function isNearBottom(el: HTMLElement): boolean {
  return el.scrollHeight - el.scrollTop - el.clientHeight <= PINNED_THRESHOLD_PX;
}

// Nearest scroller, or null if nothing scrolls (tests, jsdom). The search
// starts at the element itself. 150-1: in the voice pane the main column
// clips, so the feed root is the scroller. In other feeds the root does not
// scroll, so the result is the same as a search from its parent.
function scrollParentOf(el: HTMLElement | null): HTMLElement | null {
  if (typeof window === "undefined") return null;
  for (let p = el ?? null; p; p = p.parentElement) {
    const oy = window.getComputedStyle(p).overflowY;
    if (oy === "auto" || oy === "scroll") return p;
  }
  return null;
}

// 33-5: where the view should stay while the feed is still settling.
// "divider" and "end" are the two landing targets; null means the user has
// taken over and nothing should move the view but the user.
// 143-2: "place" is the row of a restored place.
type Anchor = "divider" | "end" | "place" | null;

// 76-3: does the divider deserve the view at all? Only when the unread run is
// taller than the screen; a short run is visible from the bottom anyway, and
// scrolling up to its head would hide the newest message for no gain.
//
// 79-2: asked once, at landing, and the answer is then kept. It used to be
// re-asked on every application of the anchor, on the grounds that a run
// measured while its attachments are still one-line "decrypting…" strips looks
// short and then is not -- so re-asking would let a genuinely tall run claim
// the scroll once its real heights were known. What that actually did is at
// the landing effect below.
function dividerEarnsTheScroll(
  divider: HTMLElement,
  end: HTMLElement | null,
  scroller: HTMLElement | null,
): boolean {
  if (!end || !scroller) return true;
  const run = end.getBoundingClientRect().bottom - divider.getBoundingClientRect().top;
  return !unreadRunFits(run, scroller.clientHeight);
}

// 79-1: how much of the scrollport's top edge is painted over by something
// pinned to it -- the channel header, which is `position: sticky` inside this
// very scroller. Measured rather than hard-coded: the bar is a different
// height on a phone than on a desktop, and the thread panel and the voice
// scratchpad have no pinned header at all, which is what the 0 covers.
function pinnedTopInset(scroller: HTMLElement | null): number {
  if (!scroller || typeof window === "undefined") return 0;
  let inset = 0;
  for (const child of Array.from(scroller.children)) {
    const el = child as HTMLElement;
    if (window.getComputedStyle(el).position !== "sticky") continue;
    inset = Math.max(inset, el.getBoundingClientRect().height);
  }
  return inset;
}

// 113-2: the sticky boxes pinned over the feed, as {top, height} pairs for
// pinnedBottom. The same scan as pinnedTopInset, but a day mark needs the
// stuck box's BOTTOM EDGE rather than its height: chalk's channel header
// pulls itself up with a negative `top` to swallow the pane's padding, so
// height alone would push the mark a header-padding too far down.
//
// `top` is read from computed style, where the calc() has already resolved to
// pixels. "auto" (a sticky box pinned on some other edge) reads as NaN and is
// taken as 0 rather than poisoning the maximum.
function stickyBoxes(
  scroller: HTMLElement | null,
): { top: number; height: number }[] {
  if (!scroller || typeof window === "undefined") return [];
  const out: { top: number; height: number }[] = [];
  for (const child of Array.from(scroller.children)) {
    const el = child as HTMLElement;
    const cs = window.getComputedStyle(el);
    if (cs.position !== "sticky") continue;
    const top = parseFloat(cs.top);
    out.push({
      top: Number.isFinite(top) ? top : 0,
      height: el.getBoundingClientRect().height,
    });
  }
  return out;
}

// 79-1: land the divider clear of the pinned header. scrollIntoView can only
// aim at the top of the scrollport, and that is behind the bar -- see
// dividerScrollDelta -- so the offset is applied by hand instead.
function scrollToDivider(divider: HTMLElement, scroller: HTMLElement | null) {
  if (!scroller) {
    divider.scrollIntoView({ behavior: "auto", block: "start" });
    return;
  }
  const offset =
    divider.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
  scroller.scrollTop += dividerScrollDelta(offset, pinnedTopInset(scroller));
}

// 79-3: land flush against the end of the feed. `scrollIntoView({block:
// "end"})` on the end sentinel aims the sentinel's own bottom edge at the
// bottom of the scrollport, which leaves the scroller's padding-bottom (16px
// in the main feed, 8px in the thread panel) below the fold -- so opening a
// channel stopped a few pixels short of the newest message and could still be
// nudged down. Driving scrollTop past the range and letting the browser clamp
// lands on the true end, padding included.
//
// The sentinel is still the fallback for anything with no scrolling ancestor
// (jsdom).
function scrollToEnd(
  end: HTMLElement | null,
  scroller: HTMLElement | null,
  behavior: ScrollBehavior,
) {
  if (scroller) {
    scroller.scrollTo({ top: scroller.scrollHeight, behavior });
    return;
  }
  end?.scrollIntoView({ behavior, block: "end" });
}

// 79-2: applying the anchor is now only ever "put the view back where the
// landing chose", with no judgement left in it -- which target it is was
// settled at landing.
function scrollToAnchor(
  anchor: Anchor,
  divider: HTMLElement | null,
  end: HTMLElement | null,
  scroller: HTMLElement | null,
  place: KeepAnchor | null,
) {
  if (anchor === "place" && place && scroller) {
    scroller.scrollTop += placeDelta(place, scroller);
  } else if (anchor === "divider" && divider) {
    scrollToDivider(divider, scroller);
  } else if (anchor !== null) {
    scrollToEnd(end, scroller, "auto");
  }
}

// 79-10: anchorGap returns the distance in pixels between the view and the
// held anchor. For the end, it is the distance from the bottom. For the
// divider, it is the delta that scrollToDivider applies. It returns zero if
// the anchor cannot be measured.
function anchorGap(
  anchor: Anchor,
  divider: HTMLElement | null,
  scroller: HTMLElement | null,
  place: KeepAnchor | null,
): number {
  if (!scroller) return 0;
  if (anchor === "place" && place) return placeDelta(place, scroller);
  if (anchor === "divider" && divider) {
    const offset =
      divider.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
    return dividerScrollDelta(offset, pinnedTopInset(scroller));
  }
  return scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight;
}

// 79-4: the row the reader is holding, and where it sat in the scrollport when
// they last scrolled. This is what a reader who has taken over gets instead of
// an anchor: the feed's scroller sets `overflow-anchor: none` (theme.css) so
// the pager can be the only corrector of a prepend, which also means nothing
// at all corrects for an attachment ABOVE the reader resolving from its
// "decrypting…" strip into a full-size box. Their rows are shoved down and the
// view is left sitting on the picture that grew.
interface KeepAnchor {
  row: HTMLElement;
  offset: number;
}

// 143-2: the scroll that puts the row of a place back at its offset.
function placeDelta(place: KeepAnchor, scroller: HTMLElement): number {
  const top = place.row.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
  return top - place.offset;
}

// Which row is that? The one under the top edge of the scrollport, found by
// hit test rather than by measuring every row -- this runs on scroll.
function topRowAnchor(
  root: HTMLElement | null,
  scroller: HTMLElement | null,
): KeepAnchor | null {
  if (!root || !scroller || typeof document === "undefined") return null;
  const box = scroller.getBoundingClientRect();
  // Probe below whatever is pinned over that edge: the sticky channel header
  // is not what the reader is reading.
  const line = box.top + pinnedTopInset(scroller) + 1;
  const hit = document.elementFromPoint(box.left + box.width / 2, line);
  let row = hit ? hit.closest<HTMLElement>("[data-message-id]") : null;
  if (row && !root.contains(row)) row = null;
  // 79-6: The hit test finds no row if the line is in a gap between rows, on
  // a day mark, or between the pinned header and the divider after a landing.
  // Then the first row that ends below the line is the row the reader sees
  // first. The scan runs only after a miss, so the scroll path stays one hit
  // test.
  if (!row) {
    const rows = Array.from(root.querySelectorAll<HTMLElement>("[data-message-id]"));
    const i = firstRowBelow(
      rows.map((r) => {
        const b = r.getBoundingClientRect();
        return { top: b.top, bottom: b.bottom };
      }),
      line,
    );
    if (i < 0) return null;
    row = rows[i]!;
  }
  return { row, offset: row.getBoundingClientRect().top - box.top };
}

// Put the held row back where it was. A no-op when it hasn't moved, which is
// what keeps this from fighting the pager's own restoration: by the time the
// resize is delivered that correction has already landed and the drift is 0.
function restoreKeep(keep: KeepAnchor | null, scroller: HTMLElement | null) {
  if (!keep || !scroller || !keep.row.isConnected) return;
  const offset =
    keep.row.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
  const drift = keepDrift(keep.offset, offset);
  if (drift !== 0) scroller.scrollTop += drift;
}

interface Props {
  messages: Message[];
  // 33-4: the channel these messages belong to. Identity, not data -- a
  // change means "the user navigated", which is what re-arms the landing
  // scroll. Optional so the thread panel (one continuous view) can omit it.
  channelID?: string;
  // 33-4: frozen unread window for this channel, if it had unread messages
  // when the user arrived. Drives the divider and the highlighted rows.
  unreadMark?: { afterSeq: number; throughSeq: number };
  ownDevice: string | null;
  // Phase 9.6i: lets the renderer detect "this is my own message"
  // via user_id even when the message arrived from another of my
  // devices, AND lets us resolve other senders to handles via the
  // channel's members[] (passed in alongside).
  ownUserID?: string | null;
  // Phase 9.7k: the viewer's own handle, shown instead of the literal "you"
  // on their messages. Falls back to "you" when unknown (pre-session).
  ownHandle?: string | null;
  members?: { userID: string; handle: string }[];
  // 92-6: what the sender hover card knows beyond the member list. All three
  // are optional and best-effort -- the thread panel passes none of them, and
  // a card missing a map simply draws fewer lines. presence only ever holds
  // friends (subscriptions are friends-only server-side), which is why a
  // missing entry means "no presence line" rather than "offline".
  presence?: PresenceMap;
  lastSeen?: LastSeenMap;
  displayNames?: DisplayNameMap;
  // 112-3: profile pictures. avatarFor resolves a sender to their picture in
  // THIS channel (they are stored per channel, encrypted under its key);
  // showAvatars says whether the column has the slot at all, which it does
  // only when somebody in the channel has set one -- so a channel where
  // nobody has looks exactly as it did before 112.
  avatarFor?: (userID: string) => string | null;
  showAvatars?: boolean;
  // empty is the text shown when messages.length === 0.
  empty?: string;
  // emptyTitle is the title of the empty feed. If it is set, the empty feed
  // shows the logo, the title, and then empty. If it is not set, the empty
  // feed shows empty alone, in one line.
  emptyTitle?: string;
  // Phase 9.7d: chat display settings (timestamps + compact mode).
  // Resolved upstream by selectChatPrefs() so all fields are defaulted.
  display?: {
    showTimestamps: boolean;
    timestampFormat: "hms" | "hm" | "relative";
    compactMode: boolean;
    // Phase 9.7e:
    userColors: { handle: string; color: string; scope: "all" | "dm" }[];
    // Phase 9.7f: hue-based nick coloring (see chat/nickcolor.ts).
    userColorsEnabled: boolean;
    selfColorHue: number;
    userHues: Record<string, number>;
    // 67-1: long URLs render as "[link to host]" labels.
    shortenLinks: boolean;
    // 77-3: render `code`, **bold** and *italic*. Opt-in, per reader.
    nanoMarkdown: boolean;
    // 113-3: the dated line at each calendar-day boundary. Default ON.
    dayMarks: boolean;
  };
  // Phase 9.7e: is the active channel a DM? Used to filter scoped color rules.
  isDM?: boolean;
  // att-4c: the viewer's Giphy consent pref + a way to open the consent modal
  // from a blocked-unset giphy message. Optional; absent => "unset" (giphy
  // messages render inert), which is the safe default for any caller that
  // doesn't wire these (e.g. the thread panel before att-4 lands there).
  giphyPref?: GiphyPref;
  onRequestEnableGiphy?: () => void;
  // 57-4: the viewer's "hide preview cards" display pref. Rendering a card
  // costs no fetches (everything is in the encrypted message), so unlike
  // Giphy there is no consent gate here -- just taste.
  linkPreviewHide?: boolean;
  // Phase 10b: clicked a thread indicator or the menu's "reply in thread".
  // Dispatches
  // up to App.tsx, which routes to an open_thread action.
  // parentID is the message clicked; the parent itself doesn't have
  // to be the thread head, the caller resolves that.
  onOpenThread?: (parentID: string, resolvedThreadID: string) => void;
  // 107-3: the menu's "quote". Receives the finished "> " text -- this list
  // knows the sender label and the body, the caller knows which composer it
  // belongs in. Absent means the item is not offered.
  onQuoteMessage?: (text: string) => void;
  // 87-3: the menu's "remind me...". Receives the message. Absent means the
  // item is not offered: the thread panel does not pass it, because a Reminder
  // holds no thread ID for the jump of 87-4 to open a thread with.
  onRemindMessage?: (m: Message) => void;
  // 162-2: the menu's "report...". Receives the message and the sender label
  // as this list shows it, so the dialog names the sender as the reader sees
  // them. Absent means the item is not offered.
  onReportMessage?: (m: Message, senderLabel: string) => void;
  onBlockSender?: (userID: string, senderLabel: string) => void;
  blockedUserIDs?: ReadonlySet<string>;
  // 87-3: the pending reminder of each message of this channel, by message ID.
  // A row that has an entry shows the clock mark. Absent means no marks.
  pendingReminders?: ReadonlyMap<string, Reminder>;
  // Phase 10d: per-thread "last seen reply seq" map. Used to compute
  // the unread badge ("↳ 5 replies · 2 new"). Optional -- callers
  // that don't care (e.g. the thread panel rendering its head)
  // can omit it.
  threadSeen?: Record<string, number>;
  // Phase 26 (governance prereq) / 35-3: message deletion. Both what you may
  // do and what it's called vary per message (your own vs another member's,
  // DM vs group, dictator vs democratic), so the caller owns the policy --
  // see chat/deletepolicy.ts. deleteLabelFor names the action because in a
  // democratic channel it opens a vote rather than deleting. The control sits
  // at the bottom of the row menu, below a rule: deletion is destructive and
  // irreversible, so it should not be where the pointer lands first.
  canDeleteMessage?: (m: Message) => boolean;
  onDeleteMessage?: (m: Message) => void;
  deleteLabelFor?: (m: Message) => string;
  // Phase 37-3: message editing. Same caller-owns-the-policy shape as delete
  // (see chat/editpolicy.ts), but a narrower rule: only the author, only
  // inside the edit window, and the caller additionally restricts it to their
  // most recent message. Sits beside delete in the row menu -- the primary way
  // in is cursor-up from the composer, so this is the discoverable fallback
  // rather than the main path.
  canEditMessage?: (m: Message) => boolean;
  onEditMessage?: (m: Message) => void;
  // The message currently open for editing, so its row can show it. Null when
  // not editing.
  editingMessageID?: string | null;
  // 37-5: decrypted reaction sets by message id, and the toggle callback. The
  // caller owns the crypto and the frame; this only renders chips and reports
  // clicks. Absent props mean no reaction affordance at all (the thread
  // panel's head list passes them, the same as delete/edit).
  reactions?: Record<string, ReactionSet[]>;
  onToggleReaction?: (m: Message, emoji: string) => void;
  // Opens the caller's emoji picker for this message. Separate from
  // onToggleReaction because the picker is a modal the caller owns: chips
  // toggle a KNOWN emoji, this asks for a new one.
  onPickReaction?: (m: Message) => void;
  // att-2: receive-side attachment pipeline (decrypt meta/preview/full +
  // download), bound to the channel crypto. When absent (or a message has no
  // attachments) nothing extra renders.
  attachmentController?: AttachmentController;
  // 45-3: marks the voice-channel scratchpad. The feed lives for the duration
  // of a call, so it reports no place (place restore refuses voice targets)
  // and keeps the chalk-messages--ephemeral class for its sizing.
  // 150-1: the feed scrolls, follows the bottom, pages older rows, and shows
  // day marks like any other feed. It has no row cap.
  ephemeral?: boolean;
  // 49-1: "show message" -- the row to scroll to and flash-highlight, or
  // null/absent for none. While the row is not yet in `messages` (App may
  // still be backfilling history pages to reach it) the effect simply waits;
  // onFlashDone fires once the highlight has run, and the caller clears the
  // id in response.
  flashMessageID?: string | null;
  onFlashDone?: () => void;
  // 55-1: scroll-up pagination (docs/phases/PHASE-55-HISTORY.md). onLoadOlder asks
  // the caller for the page before the oldest loaded row; historyComplete
  // says the channel's beginning is loaded; oldestSeq is the oldest loaded
  // seq from the UNFILTERED list -- it moves on every landed page, even one
  // of pure thread replies that changes nothing visible, and that movement
  // is how this component knows a page arrived. 143-4b: while a touch or a
  // glide runs, a page that arrived waits. Until rest, the list reads
  // oldestSeq as the old value and historyComplete as false. All optional: callers
  // without them (thread panel) get no paging affordance.
  onLoadOlder?: () => void;
  historyComplete?: boolean;
  oldestSeq?: number | null;
  // 143-2: where the reader was before the page started again, or null. The
  // list calls onPlaceDone when the place is spent: the reader touched the
  // feed, the row is not there, or the place is at the bottom. onPlace gets
  // the spot of the reader.
  place?: Place | null;
  onPlaceDone?: () => void;
  onPlace?: (spot: PlaceSpot) => void;
}

function fmtTime(d: Date): string {
  // Legacy hms format. Kept for the fallback path when display
  // prefs aren't passed (older callers, tests).
  const hh = d.getHours().toString().padStart(2, "0");
  const mm = d.getMinutes().toString().padStart(2, "0");
  const ss = d.getSeconds().toString().padStart(2, "0");
  return `${hh}:${mm}:${ss}`;
}

// Phase 9.7d: format-aware timestamp.
function fmtTimeAs(d: Date, fmt: "hms" | "hm" | "relative", now: Date): string {
  if (fmt === "hms") return fmtTime(d);
  if (fmt === "hm") {
    const hh = d.getHours().toString().padStart(2, "0");
    const mm = d.getMinutes().toString().padStart(2, "0");
    return `${hh}:${mm}`;
  }
  // 42-8: shared with the thread inbox, which formats times the same way.
  return fmtRelative(d, now);
}

// Reports whether the viewer sent m. A row with a user ID matches by user ID.
// A row without one matches by device ID.
function isOwnMessage(m: Message, ownUserID: string | null | undefined, ownDevice: string | null | undefined): boolean {
  const ownByUser = ownUserID != null && m.senderUserID !== "" && m.senderUserID === ownUserID;
  return ownByUser || (ownDevice != null && m.sender === ownDevice);
}

export function MessageList({ messages: allMessages, channelID, unreadMark, ownDevice, ownUserID, ownHandle, members, presence, lastSeen, displayNames, empty, emptyTitle, display, isDM, onOpenThread, onQuoteMessage, onRemindMessage, onReportMessage, onBlockSender, blockedUserIDs, pendingReminders, threadSeen, canDeleteMessage, onDeleteMessage, deleteLabelFor, canEditMessage, onEditMessage, editingMessageID, reactions, onToggleReaction, onPickReaction, attachmentController, avatarFor, showAvatars = false, giphyPref, onRequestEnableGiphy, linkPreviewHide, ephemeral, flashMessageID, onFlashDone, onLoadOlder, historyComplete: loadedComplete, oldestSeq: loadedOldest, place, onPlaceDone, onPlace }: Props) {
  // 143-4: the phase of the scroll.
  const phaseRef = useRef(new ScrollPhase());
  // 143-4b: the oldest seq that the feed shows, with its channel, and whether
  // an older page waits for the rest of the scroll. A page that waits is not in
  // messages, oldestSeq, and historyComplete, so no code below knows it.
  const shownRef = useRef<{ channel: string | null; oldest: number | null }>({ channel: null, oldest: null });
  const heldRef = useRef(false);
  const [, setReleases] = useState(0);
  const shownOldest = shownRef.current.channel === (channelID ?? null) ? shownRef.current.oldest : null;
  const held =
    holdsPage(shownOldest, loadedOldest ?? null, heldRef.current, phaseRef.current.busy(performance.now()));
  heldRef.current = held;
  const oldestSeq = held ? shownOldest : loadedOldest;
  const historyComplete = held ? false : loadedComplete;
  const messages = held
    ? allMessages.filter((m) => m.seq >= shownOldest!)
    : allMessages;
  const endRef = useRef<HTMLDivElement | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const dividerRef = useRef<HTMLDivElement | null>(null);
  // 33-4: the channel we've already done the one-time landing scroll for.
  // Re-arms whenever channelID changes, i.e. on every navigation.
  const landedRef = useRef<string | null>(null);
  // 33-4: is the reader sitting at the bottom of the feed? Only then does a
  // new message scroll the view. Without this, landing on the divider is
  // undone by the first message that arrives afterwards -- and scrolling
  // back through history was already interrupted by every new message.
  // 143-4: the scroll listener sets it to true near the bottom. It sets it to
  // false only when the reader moves up, not when a row grows.
  const pinnedRef = useRef(true);
  // 33-5: what the view is currently anchored to, if anything. Landing is
  // not a single scroll -- attachments render a 200x120 placeholder and then
  // swap in a full-size image, and Giphy embeds are lazily imported with no
  // reserved height. Both inflate the feed AFTER the landing scroll has run,
  // and neither changes messages.length, so nothing re-ran and the view was
  // left parked at whichever image grew. Holding the anchor until the user
  // takes over is what makes the landing survive that.
  const anchorRef = useRef<Anchor>(null);
  // 79-8: true after the first gesture of the reader since the landing.
  // Until then, each row that arrives lands the view again.
  const touchedRef = useRef(false);
  // 79-8: true if the last landing saw a divider. landingTarget uses it to
  // keep a new landing from changing the target without a reason.
  const landedWithDividerRef = useRef(false);
  // 79-4: what holds the view once the anchor is released and the reader is
  // somewhere other than the bottom -- the row they are reading from, and its
  // offset in the scrollport. See KeepAnchor.
  const keepRef = useRef<KeepAnchor | null>(null);
  // 153-5: growth above the held row that the list has not written yet, in
  // pixels, and the timer that writes it at rest.
  const keepOwedRef = useRef(0);
  const keepTimerRef = useRef<number | null>(null);
  // 153-5: drop the owed growth and the timer, for example after a channel change.
  const stopKeepSoon = () => {
    if (keepTimerRef.current !== null) window.clearTimeout(keepTimerRef.current);
    keepTimerRef.current = null;
    keepOwedRef.current = 0;
  };
  // 153-5: write the owed growth once, when the scroll rests. The reader at
  // the end of the feed does not need it, so that case drops it.
  const keepSoon = () => {
    if (keepTimerRef.current !== null) return;
    keepTimerRef.current = window.setTimeout(() => {
      keepTimerRef.current = null;
      const sc = scrollParentOf(rootRef.current);
      const owed = keepOwedRef.current;
      if (!sc || owed === 0 || pinnedRef.current) {
        keepOwedRef.current = 0;
        return;
      }
      const now = performance.now();
      if (!phaseRef.current.resting(now)) {
        keepSoon();
        return;
      }
      keepOwedRef.current = 0;
      phaseRef.current.writing(now);
      sc.scrollTop += owed;
    }, REST_MS);
  };
  // 143-4b: the row that a page pushed down, while the list still checks it.
  const checkedRowRef = useRef<KeepAnchor | null>(null);
  const rowTimersRef = useRef<number[]>([]);
  const stopRowChecks = () => {
    for (const t of rowTimersRef.current) window.clearTimeout(t);
    rowTimersRef.current = [];
    checkedRowRef.current = null;
  };
  const checkRow = (row: KeepAnchor) => {
    stopRowChecks();
    checkedRowRef.current = row;
    rowTimersRef.current = ROW_CHECKS_MS.map((ms, i) =>
      window.setTimeout(() => {
        const now = performance.now();
        if (checkedRowRef.current !== row) return;
        if (!phaseRef.current.busy(now)) {
          phaseRef.current.writing(now);
          restoreKeep(row, scrollParentOf(rootRef.current));
        }
        if (i === ROW_CHECKS_MS.length - 1) stopRowChecks();
      }, ms),
    );
  };
  // 143-4: the last offset that was at the bottom, and the timer of a write
  // that waits for rest.
  const bottomRef = useRef<number | null>(null);
  const settleRef = useRef<number | null>(null);
  const settleChecksRef = useRef(0);
  const noteBottom = (sc: HTMLElement) => {
    bottomRef.current = bottomOffset(bottomRef.current, sc.scrollTop, sc.scrollHeight - sc.clientHeight);
  };
  const stopSettle = () => {
    if (settleRef.current !== null) window.clearTimeout(settleRef.current);
    settleRef.current = null;
    settleChecksRef.current = 0;
  };
  // settleSoon puts a reader who follows the feed at the end when the scroll
  // is at rest. It looks at the view again, because a phone can take a write back.
  const settleSoon = (checks = SETTLE_CHECKS) => {
    settleChecksRef.current = Math.max(settleChecksRef.current, checks);
    if (settleRef.current !== null) return;
    settleRef.current = window.setTimeout(() => {
      settleRef.current = null;
      const left = settleChecksRef.current;
      settleChecksRef.current = 0;
      const sc = scrollParentOf(rootRef.current);
      if (!sc || !pinnedRef.current) return;
      // A held divider or place wins, also if it is near the end.
      if (anchorRef.current === "divider" || anchorRef.current === "place") return;
      const now = performance.now();
      if (!phaseRef.current.resting(now)) {
        settleSoon(left);
        return;
      }
      if (sc.scrollHeight - sc.scrollTop - sc.clientHeight > 1) {
        phaseRef.current.writing(now);
        scrollToEnd(endRef.current, sc, "auto");
      }
      noteBottom(sc);
      if (left > 1) settleSoon(left - 1);
    }, REST_MS);
  };
  // Pages the landing has spent looking for context above the divider, or for
  // the row of a place (143-2).
  const landingPagesRef = useRef(0);
  // 143-2: the row of the place, if the feed holds it. At the bottom, the
  // normal landing applies. A place at the bottom is spent at once.
  const placeHere = place && place.channelID === channelID && !place.atBottom ? place : null;
  const sight = placeHere
    ? findPlace(
        messages,
        placeHere.seq,
        oldestSeq ?? null,
        !!historyComplete,
        landingFillAllowed(landingPagesRef.current),
      )
    : null;
  const placeStep = sight === null ? "" : sight.kind === "row" ? sight.id : sight.kind;
  // The observers and timers outlive renders, so they read these refs.
  const placeRowRef = useRef<{ id: string; offset: number } | null>(null);
  placeRowRef.current =
    placeHere && sight?.kind === "row" ? { id: sight.id, offset: placeHere.offset } : null;
  const placeRow = (): KeepAnchor | null => {
    const p = placeRowRef.current;
    if (!p) return null;
    const row = rootRef.current?.querySelector<HTMLElement>(`[data-message-id="${p.id}"]`);
    return row ? { row, offset: p.offset } : null;
  };
  const placeStepRef = useRef("");
  const onPlaceRef = useRef(onPlace);
  onPlaceRef.current = onPlace;
  const onPlaceDoneRef = useRef(onPlaceDone);
  onPlaceDoneRef.current = onPlaceDone;
  const messagesRef = useRef(messages);
  messagesRef.current = messages;
  // 143-2: report where the reader is. A landing that still looks for its row has no spot.
  const reportPlace = () => {
    const report = onPlaceRef.current;
    if (!report || landedRef.current === null || landedRef.current !== (channelID ?? null)) return;
    if (anchorRef.current === "place" && placeRowRef.current === null) return;
    const sc = scrollParentOf(rootRef.current);
    if (!sc) return;
    // 143-4: a reader who follows the feed is at the bottom, also while a row grows.
    if (pinnedRef.current || isNearBottom(sc)) {
      report({ seq: 0, offset: 0, atBottom: true });
      return;
    }
    const keep = topRowAnchor(rootRef.current, sc);
    const id = keep?.row.dataset.messageId;
    const seq = messagesRef.current.find((m) => m.id === id)?.seq ?? 0;
    if (keep && seq > 0) report({ seq, offset: keep.offset, atBottom: false });
  };
  const reportPlaceRef = useRef(reportPlace);
  reportPlaceRef.current = reportPlace;
  const placeTimerRef = useRef<number | null>(null);
  const reportPlaceSoon = () => {
    if (placeTimerRef.current !== null || !onPlaceRef.current) return;
    placeTimerRef.current = window.setTimeout(() => {
      placeTimerRef.current = null;
      reportPlaceRef.current();
    }, PLACE_WRITE_MS);
  };
  useEffect(() => {
    if (ephemeral || !channelID) return;
    const now = () => reportPlaceRef.current();
    const hidden = () => {
      if (document.visibilityState === "hidden") now();
    };
    window.addEventListener("pagehide", now);
    document.addEventListener("visibilitychange", hidden);
    return () => {
      window.removeEventListener("pagehide", now);
      document.removeEventListener("visibilitychange", hidden);
      if (placeTimerRef.current !== null) window.clearTimeout(placeTimerRef.current);
      placeTimerRef.current = null;
    };
  }, [channelID, ephemeral]);
  // 79-10: reapplyAnchor puts the view back on the held anchor. It does
  // nothing if the landing phase is off (no anchor, or the reader touched the
  // screen) or if the view is already on the anchor.
  const reapplyAnchor = (scroller: HTMLElement | null) => {
    const gap = anchorGap(anchorRef.current, dividerRef.current, scroller, placeRow());
    if (!landingHoldNeeded(anchorRef.current, touchedRef.current, gap)) return;
    scrollToAnchor(anchorRef.current, dividerRef.current, endRef.current, scroller, placeRow());
  };
  // 79-10: A landing write in the mount commit can take effect late, or not
  // at all, on a phone. holdLanding checks the view again on the next frame
  // and after LANDING_HOLD_MS, and reapplies the anchor if the view is off.
  // A callback does nothing if the channel changed. It returns the function
  // that cancels both checks, for the effect cleanup.
  const holdLanding = (): (() => void) | undefined => {
    if (typeof window === "undefined") return undefined;
    const landed = landedRef.current;
    const again = () => {
      if (landedRef.current !== landed) return;
      reapplyAnchor(scrollParentOf(rootRef.current));
    };
    const frame = window.requestAnimationFrame(again);
    const timer = window.setTimeout(again, LANDING_HOLD_MS);
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
  };
  // 41-3: the open row menu -- which message, and where the pointer was.
  // Coordinates are viewport-relative because the menu is position:fixed. The
  // message is held by id, not by value: a reaction or an edit landing while
  // the menu is open replaces the Message object, and a captured one would go
  // stale under it.
  const [menu, setMenu] = useState<{ id: string; x: number; y: number } | null>(null);

  // Never leave a menu hanging over a different channel's feed.
  useEffect(() => setMenu(null), [channelID]);

  // 92-6: the sender hover card. Held by the row's own identity fields --
  // a message names a user AND a device, and a user with two devices has one
  // presence state but two ids, so the card cannot be resolved from a userID
  // alone the way the roster's can.
  const {
    card: senderCard,
    arm: armSenderCard,
    close: closeSenderCard,
  } = useHoverCard<{
    userID: string;
    device: string;
    handle: string | null;
    hue: number | null;
    own: boolean;
  }>();

  // 163-3: the IDs of collapsed rows that the user opened with "show". The
  // set is local and not stored, so the next visit collapses the rows again.
  const [revealed, setRevealed] = useState<ReadonlySet<string>>(() => new Set());

  // What this caller lets the viewer do to a given message. One place, so the
  // marker's visibility, the right-click, the long-press and the "r" shortcut
  // can never disagree about whether there is a menu to open.
  const menuItemsFor = useCallback(
    (m: Message): MessageMenuItem[] =>
      buildMessageMenu({
        deleted: Boolean(m.deleted),
        canReact: Boolean(onPickReaction),
        canReply: Boolean(onOpenThread),
        canQuote: Boolean(onQuoteMessage) && messageText(m.body).trim().length > 0,
        hasText: m.body.trim().length > 0,
        canRemind: Boolean(onRemindMessage),
        // 87-3: a message with a pending reminder gets a different label.
        // The default of buildMessageMenu applies when this is undefined.
        remindLabel: pendingReminders?.has(m.id) ? "change reminder..." : undefined,
        canEdit: Boolean(canEditMessage?.(m) && onEditMessage),
        canDelete: Boolean(canDeleteMessage?.(m) && onDeleteMessage),
        deleteLabel: deleteLabelFor?.(m),
        // 162-2: only for a message that the viewer did not send.
        canReport: Boolean(onReportMessage) && !isOwnMessage(m, ownUserID, ownDevice),
        canBlock:
          Boolean(onBlockSender) &&
          m.senderUserID !== "" &&
          !isOwnMessage(m, ownUserID, ownDevice) &&
          !blockedUserIDs?.has(m.senderUserID),
      }),
    [onPickReaction, onOpenThread, onQuoteMessage, onRemindMessage, onReportMessage, onBlockSender, blockedUserIDs, ownUserID, ownDevice, pendingReminders, canEditMessage, onEditMessage, canDeleteMessage, onDeleteMessage, deleteLabelFor],
  );

  // Phase 9.6i: one userID → handle lookup instead of re-scanning members per
  // row. 107-3 lifted it out of the render body so senderLabelOf can share it.
  const handleByUser = useMemo(() => {
    const byUser = new Map<string, string>();
    for (const mem of members ?? []) {
      if (mem.userID && mem.handle) byUser.set(mem.userID, mem.handle);
    }
    return byUser;
  }, [members]);

  // 107-3: the name this message renders under, resolved outside the row map
  // so the menu -- which lives at the bottom of the list, not inside a row --
  // can quote with the same label the reader sees. The row and the
  // sender-column measurement call it too; the expression existed twice
  // already and quoting would have made three copies of it.
  const senderLabelOf = useCallback(
    (m: Message): string => {
      if (isOwnMessage(m, ownUserID, ownDevice)) {
        return ownHandle && ownHandle.length > 0 ? ownHandle : "you";
      }
      const h = m.senderUserID ? handleByUser.get(m.senderUserID) : undefined;
      if (h) return h;
      return m.sender === "" ? "[unknown]" : m.sender.slice(-8);
    },
    [handleByUser, ownHandle, ownUserID, ownDevice],
  );

  // 156-1: The phone layout, and not the pointer type, picks the sheets for
  // the message menu and the reactors.
  const isMobile = useIsMobile();

  const openMenu = useCallback((m: Message, x: number, y: number) => {
    setMenu({ id: m.id, x, y });
  }, []);

  const closeMenu = useCallback(() => setMenu(null), []);

  // 37-6: id of the row the pointer is over, for the "r" shortcut.
  //
  // A ref rather than state on purpose: hovering must not re-render the feed
  // (that would be a full list re-render per row you sweep past), and the only
  // reader is the keydown handler, which runs outside render anyway.
  const hoverRef = useRef<string | null>(null);

  // Hover a message, press "r", get the menu. Guarded three ways: no
  // modifiers (so Ctrl-R still reloads), not while typing anywhere (so "r" in
  // the composer stays an "r"), and only when the pointer is actually over a
  // row. Both mounted lists register this, but only the one under the pointer
  // has a hoverRef set, so exactly one responds.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "r" || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
      if (isTypingTarget(e.target)) return;
      const id = hoverRef.current;
      if (!id) return;
      const m = messages.find((x) => x.id === id);
      if (!m || menuItemsFor(m).length === 0) return;
      // Anchor to the row rather than the pointer: the keyboard has no
      // pointer, and the row's left edge is where the marker would be.
      const row = rootRef.current?.querySelector<HTMLElement>(`[data-message-id="${id}"]`);
      const r = row?.getBoundingClientRect();
      e.preventDefault();
      openMenu(m, r ? r.left + 8 : 0, r ? r.bottom : 0);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [messages, menuItemsFor, openMenu]);

  // Touch has no hover to reveal the marker with, so a 500ms press on the row
  // opens the menu -- the same gesture the roster's colour menu uses.
  const longPressTimer = useRef<number | null>(null);
  const longPressFired = useRef(false);
  const pressOrigin = useRef<{ x: number; y: number } | null>(null);
  const cancelLongPress = () => {
    if (longPressTimer.current !== null) {
      window.clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
    pressOrigin.current = null;
  };

  // Watch the scroll position of whichever ancestor actually scrolls
  // (.chalk-main today). Found by computed style rather than by walking a
  // known number of parents, so a layout change doesn't silently break it.
  useEffect(() => {
    const sc = scrollParentOf(rootRef.current);
    if (!sc) return;
    // A record from the channel we just left would be a row that is no longer
    // in the document -- harmless, but never let it outlive the navigation.
    keepRef.current = null;
    bottomRef.current = null;
    if (pinnedRef.current && isNearBottom(sc)) noteBottom(sc);
    const phase = phaseRef.current;
    const onScroll = () => {
      const now = performance.now();
      phase.scrolled(now);
      // 143-4: A scroll event can come in the frame in which a row grows. The
      // distance to the end then says that the reader scrolled up. So only the
      // movement of the reader ends the follow, and growth is settled at rest.
      if (isNearBottom(sc)) {
        pinnedRef.current = true;
        noteBottom(sc);
      } else if (pinnedRef.current) {
        if (leavesBottom(bottomRef.current, sc.scrollTop, phase.echo(now))) {
          pinnedRef.current = false;
          stopSettle();
          // The follow of a message can hold the end while a finger is down.
          if (touchedRef.current && anchorRef.current === "end") anchorRef.current = null;
        } else {
          settleSoon();
        }
      }
      // 79-4: remember where the reader put themselves, so late growth above
      // them can be undone. Nothing to hold while pinned: the bottom is its
      // own anchor, and the branch below follows it.
      // 143-4b: an offset that a phone took back is not the reader's.
      keepRef.current = pinnedRef.current
        ? null
        : checkedRowRef.current && phase.echo(now)
          ? checkedRowRef.current
          : topRowAnchor(rootRef.current, sc);
      // 79-10: During the landing phase, a scroll away from the anchor is not
      // the reader's, because a touch releases the anchor before any scroll
      // event. Put the view back. Our own instant writes land on the anchor,
      // so they cause no write here.
      reapplyAnchor(sc);
      reportPlaceSoon();
    };
    // Release the anchor on a real user gesture, not on scroll events --
    // our own programmatic scrolls fire those too, and couldn't be told
    // apart. keydown goes on the window because page-level scroll keys
    // (space, PageDown) are rarely delivered to the scroller itself.
    const release = (e: Event) => {
      if (isScrollInput(e.type, (e as KeyboardEvent).key)) phase.pressed(performance.now());
      // A wheel is the reader, so no later check moves the view back.
      if (e.type === "wheel") stopSettle();
      if (e.type === "touchstart" || isScrollInput(e.type, (e as KeyboardEvent).key)) stopRowChecks();
      // 79-6: A reader who taps after a landing, without a scroll, had no
      // held row. Then growth above the reader pushed older rows into view.
      // Reactions and previews that load after the landing cause this growth.
      // Hold the row under the top edge when the anchor is released. The next
      // scroll event replaces it.
      if (anchorRef.current !== null && !pinnedRef.current) {
        keepRef.current = topRowAnchor(rootRef.current, sc);
      }
      // 143-2: the reader takes over, so the place is spent.
      if (anchorRef.current === "place") onPlaceDoneRef.current?.();
      anchorRef.current = null;
      touchedRef.current = true;
    };
    // 143-4: the removal of a touched row ends the bubble of its touch events,
    // so the end of a touch is heard on the touched element itself.
    const onTouch = (e: TouchEvent) => {
      phase.touch(e.touches.length, performance.now());
      if (e.type !== "touchstart" || !e.target) return;
      for (const end of ["touchend", "touchcancel"] as const) {
        e.target.addEventListener(end, onTouch as EventListener, { passive: true, once: true });
      }
    };
    sc.addEventListener("touchstart", onTouch, { passive: true });
    sc.addEventListener("scroll", onScroll, { passive: true });
    sc.addEventListener("wheel", release, { passive: true });
    sc.addEventListener("touchstart", release, { passive: true });
    sc.addEventListener("mousedown", release);
    window.addEventListener("keydown", release);
    return () => {
      sc.removeEventListener("touchstart", onTouch);
      phase.touch(0, performance.now());
      stopSettle();
      stopKeepSoon();
      stopRowChecks();
      sc.removeEventListener("scroll", onScroll);
      sc.removeEventListener("wheel", release);
      sc.removeEventListener("touchstart", release);
      sc.removeEventListener("mousedown", release);
      window.removeEventListener("keydown", release);
    };
    // hasMessages is a dependency because the empty state renders a
    // different root element -- without it, a channel entered while empty
    // would never get a listener once its history arrived. It flips only on
    // the empty/non-empty edge, not per message.
  }, [channelID, messages.length > 0, ephemeral]);

  // 33-5: re-apply the anchor whenever the feed changes height. This is the
  // fix for late-loading media: every image that resolves fires this, and
  // the view is put back where the landing meant to leave it.
  //
  // 79-5: watching the whole scrollport, not just our own rows -- see
  // anchorWatchTargets for what the extra boxes are and what they broke.
  //
  // Scrolling changes scrollTop, not layout, so this can't feed itself.
  useEffect(() => {
    const el = rootRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => {
      // 143-4: WebKit takes back a write during a touch or a glide. A reader
      // who follows the feed gets the write at rest.
      const now = performance.now();
      if (pinnedRef.current && phaseRef.current.busy(now)) {
        settleSoon();
        return;
      }
      phaseRef.current.writing(now);
      if (anchorRef.current !== null) {
        scrollToAnchor(
          anchorRef.current,
          dividerRef.current,
          endRef.current,
          scrollParentOf(el),
          placeRow(),
        );
        return;
      }
      // 64-7: anchor released (the user touched) but the reader is still at
      // the bottom. WebKit has no scroll anchoring, so rows above the
      // viewport growing late -- an attachment meta decrypting into its
      // sized image box, a giphy embed materializing -- push the newest
      // messages away, often WITHOUT firing a scroll event. pinnedRef
      // still says "following the feed", and following means staying at
      // the end through that growth. 143-4: a scroll event in the same frame
      // does not change this, and the write waits for rest (see above).
      if (pinnedRef.current) {
        const sc = scrollParentOf(el);
        scrollToAnchor("end", dividerRef.current, endRef.current, sc, null);
        if (sc) noteBottom(sc);
        return;
      }
      // 79-4: anchor released AND parked mid-feed -- the reader is reading.
      // The third state, and until now the one with no corrector at all.
      // 153-5: during a touch or a glide the drift is owed and not written,
      // because WebKit can take back the write. The write comes at rest.
      const sc = scrollParentOf(el);
      const keep = keepRef.current;
      if (!keep || !sc || !keep.row.isConnected) return;
      const offset = keep.row.getBoundingClientRect().top - sc.getBoundingClientRect().top;
      const step = keepStep(
        phaseRef.current.busy(now),
        keepDrift(keep.offset, offset),
        keepOwedRef.current,
      );
      keepOwedRef.current = step.owed;
      if (step.write !== 0) {
        sc.scrollTop += step.write;
      } else if (step.owed !== 0) {
        keepRef.current = { row: keep.row, offset };
        keepSoon();
      }
    });
    const scroller = scrollParentOf(el);
    const targets = anchorWatchTargets(
      el,
      scroller,
      scroller ? (Array.from(scroller.children) as HTMLElement[]) : [],
    );
    // border-box, because what moves the end of the feed is the space a box
    // occupies, not the space inside it: a header that gains padding pushes
    // the feed down just as surely as one that gains a line of text.
    for (const t of targets) ro.observe(t, { box: "border-box" });
    return () => ro.disconnect();
  }, [channelID, messages.length > 0, ephemeral]);

  // 113-2: keep --chalk-daymark-top in step with whatever is pinned over the
  // feed, so a stuck day mark sits just under it instead of behind it.
  //
  // Measured rather than declared because the header's height is not a
  // constant: 111 put a channel banner inside it, and that image resolves
  // after the feed has already rendered. Watching the sticky boxes themselves
  // is enough -- nothing else can move the inset -- and where nothing is
  // pinned (thread panel, voice scratchpad) this measures 0 and the mark
  // sticks to the top of the pane.
  //
  // No feedback loop: the property only changes a sticky offset, and sticky
  // positioning doesn't change any box's size.
  useEffect(() => {
    const el = rootRef.current;
    if (!el || typeof window === "undefined") return;
    const apply = () => {
      el.style.setProperty(
        "--chalk-daymark-top",
        `${pinnedBottom(stickyBoxes(scrollParentOf(el)))}px`,
      );
    };
    apply();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(apply);
    const scroller = scrollParentOf(el);
    for (const child of scroller ? Array.from(scroller.children) : []) {
      const box = child as HTMLElement;
      if (window.getComputedStyle(box).position !== "sticky") continue;
      ro.observe(box, { box: "border-box" });
    }
    return () => ro.disconnect();
  }, [channelID, messages.length > 0, ephemeral]);

  // 33-4: index of the first message that was unread on arrival -- where the
  // "new messages" divider goes. -1 when there's nothing to mark.
  //
  // Note this looks only at afterSeq. If the unread run is longer than the
  // page of history we loaded, every visible message is new and the divider
  // lands at the top, which is honest.
  const dividerIndex = unreadMark
    ? messages.findIndex((m) => m.seq > unreadMark.afterSeq)
    : -1;

  // Scroll behaviour, in two modes.
  //
  // On arrival (first commit for this channelID that has messages) we land
  // once: on the divider if there is one and the unread run is too tall to
  // read from the bottom, otherwise at the newest message. The landing is
  // instant rather than smooth -- animating a jump the user didn't ask for
  // just makes the view feel like it's still settling.
  //
  // After that, a new message moves the view to the bottom if the reader
  // follows the feed. 143-4: while a finger is down or a glide runs, the
  // move waits until the scroll is at rest.
  //
  // 79-10: The landing phase also holds the view on its anchor after the
  // write. The write can take effect late, or not at all, in the commit that
  // mounts the list. holdLanding and the scroll listener put the view back
  // until the reader touches the screen.
  useEffect(() => {
    if (messages.length === 0) {
      // 79-9: an empty feed is a visit too. Clear the ref so the next
      // channel with rows gets a fresh landing. Before, the ref still named
      // the previous channel, and a return to it looked like a re-landing.
      landedRef.current = null;
      return undefined;
    }
    // 79-8: the landing is not spent until the reader takes over.
    // On a re-entry, the first commit holds the window of the last visit.
    // The rows that arrived while the socket was down come later, through
    // the key-ready refetch.
    // A landing made once on that old window put the newest old row at the
    // bottom. The follow of the late append was a smooth scroll, and a phone
    // did not carry it out.
    // So the landing runs again on every row change, at once, on the rows
    // that exist now, while no gesture has happened and the anchor is held.
    // A gesture, or a dropped anchor (the flash target), ends the landing
    // phase.
    const relanding = landedRef.current === (channelID ?? null);
    const placeChanged = placeStepRef.current !== placeStep;
    placeStepRef.current = placeStep;
    if (!relanding || (!touchedRef.current && anchorRef.current !== null)) {
      if (!relanding) {
        landedRef.current = channelID ?? null;
        touchedRef.current = false;
      }
      // Landing mid-history means not pinned. Set it here rather than
      // waiting for the scroll event, so a message arriving in the same
      // tick can't win the race and yank us to the bottom.
      const scroller = scrollParentOf(rootRef.current);
      const divider = dividerIndex >= 0 ? dividerRef.current : null;
      const previous =
        relanding && anchorRef.current !== null
          ? { target: anchorRef.current, hadDivider: landedWithDividerRef.current }
          : null;
      const target = landingTarget(
        previous,
        divider !== null,
        () => divider !== null && dividerEarnsTheScroll(divider, endRef.current, scroller),
        placeStep !== "" && placeStep !== "gone",
      );
      landedWithDividerRef.current = divider !== null;
      pinnedRef.current = target === "end";
      // 79-2: hold the target the landing actually used, not "divider
      // whenever one exists". A divider that did not earn the scroll left the
      // anchor claiming the divider anyway, and every later application
      // re-asked whether it had earned it by now -- so an unread run of three
      // messages built around one photo, ~200px tall while the photo was a
      // "decrypting…" strip and ~650px once it wasn't, changed its mind a
      // frame after landing and dragged the reader from the newest message up
      // to the top of the picture. A reader who is already reading must not be
      // scrolled by an image finishing. The cost is landing at the bottom of a
      // run that turns out to be taller than the screen, which still leaves
      // the newest message in view and the divider a scroll away.
      anchorRef.current = target;
      scrollToAnchor(target, dividerRef.current, endRef.current, scroller, placeRow());
      reportPlaceSoon();
      // 79-10: Check the landing again after the write. See holdLanding.
      return holdLanding();
    }
    // A held divider anchor outranks pinnedRef. The reader was put
    // mid-history deliberately and has not taken over yet, so nothing that
    // arrives -- or that our own paging surgery does to the scroll offset --
    // may re-aim the view at the newest message. pinnedRef is derived from
    // scroll events, and a scrollback page prepending under the landing
    // moves the offset without the reader touching anything.
    if (anchorRef.current === "divider" || anchorRef.current === "place") return undefined;
    // 143-2: a place that ends is not a new message.
    if (placeChanged) return undefined;
    if (!pinnedRef.current) return undefined;
    // 143-4: during a touch or a glide, set no anchor and write nothing.
    // The message comes into view at rest.
    const now = performance.now();
    if (phaseRef.current.busy(now)) {
      settleSoon();
      return undefined;
    }
    // Re-arm the anchor: we're following the feed, so keep following it
    // while this message's images resolve.
    anchorRef.current = "end";
    phaseRef.current.writing(now);
    // A touch screen gets no smooth scroll. A phone does not carry it out (79-8).
    const coarse = window.matchMedia?.("(pointer: coarse)").matches ?? false;
    scrollToEnd(endRef.current, scrollParentOf(rootRef.current), coarse ? "auto" : "smooth");
    if (coarse) settleSoon();
    return undefined;
  }, [messages.length, channelID, dividerIndex, ephemeral, placeStep]);

  // 49-1: "show message" -- scroll the flash target into view once it
  // exists. Declared after the landing effect so a channel-switch-and-jump
  // in one action ends on the target, not on the landing anchor. Backfill
  // pages arriving change messages.length, so a target that isn't loaded yet
  // is retried, not failed. The anchor is dropped for good: the user asked
  // to be HERE, and the next live message must not yank them to the bottom.
  useEffect(() => {
    if (!flashMessageID) return;
    const row = rootRef.current?.querySelector<HTMLElement>(
      `[data-message-id="${flashMessageID}"]`,
    );
    if (!row) return;
    anchorRef.current = null;
    pinnedRef.current = false;
    row.scrollIntoView({ behavior: "auto", block: "center" });
    // Outlives the highlight animation; the caller clears flashMessageID in
    // response, which removes the row class.
    const t = window.setTimeout(() => onFlashDone?.(), 1600);
    return () => window.clearTimeout(t);
    // onFlashDone is deliberately not a dep: the caller recreates it every
    // render, and re-arming the timer each render would keep pushing "done"
    // out under a busy feed.
  }, [flashMessageID, messages.length, channelID, ephemeral]);

  // ---- 55-1: scroll-up pagination ----------------------------------------
  //
  // A sentinel row above the oldest message, watched by an
  // IntersectionObserver. 143-4b: the root margin (OLDER_MARGIN) makes the
  // observer fire when the sentinel is two screens above the view, so the
  // request starts before the reader reaches the top. A feed too short to
  // scroll at all also fires it, because the sentinel is visible there. That
  // is the auto-fill that heals a first page eaten by thread replies.
  const paging = !!onLoadOlder;
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const [olderWaiting, setOlderWaiting] = useState(false);
  const [autoBlocked, setAutoBlocked] = useState(false);
  const emptyStreakRef = useRef(0);
  const headsAtRequestRef = useRef(0);
  const prevOldestRef = useRef<number | null>(null);
  const prevHeightRef = useRef<number | null>(null);
  const pagingChannelRef = useRef<string | null>(null);

  // Fresh channel, fresh paging posture.
  useEffect(() => {
    setOlderWaiting(false);
    setAutoBlocked(false);
    emptyStreakRef.current = 0;
    landingPagesRef.current = 0;
  }, [channelID]);

  const requestOlder = () => {
    // oldestSeq == null means the initial page hasn't landed -- the caller
    // would drop the request and the spinner would strand.
    if (!paging || olderWaiting || historyComplete || oldestSeq == null) return;
    headsAtRequestRef.current = messages.length;
    setOlderWaiting(true);
    onLoadOlder!();
  };
  // The observer callback outlives renders; give it the fresh closure.
  const requestOlderRef = useRef(requestOlder);
  requestOlderRef.current = requestOlder;

  // A page landed: oldestSeq moved (any rows at all, even reply-only) or
  // the channel completed (an empty page moves nothing). Feed the damping
  // counter with how many VISIBLE rows the page surfaced. messages.length
  // is read, not a dep: heads changing without the oldest seq moving is an
  // append (live message), not a page.
  useEffect(() => {
    if (!olderWaiting) return;
    setOlderWaiting(false);
    emptyStreakRef.current = nextEmptyStreak(
      emptyStreakRef.current,
      messages.length - headsAtRequestRef.current,
    );
    // A page fetched while the landing anchor is still held was not asked for
    // by the reader -- the divider landed on the first row, which leaves the
    // sentinel in view. Spend a bounded budget filling context above it; a
    // cursor older than the whole channel would otherwise keep the divider on
    // the first row page after page, all the way to the beginning.
    let landingSpent = false;
    if (anchorRef.current === "divider" || anchorRef.current === "place") {
      landingPagesRef.current += 1;
      landingSpent = !landingFillAllowed(landingPagesRef.current);
    }
    setAutoBlocked(!autoPagingAllowed(emptyStreakRef.current) || landingSpent);
  }, [oldestSeq, historyComplete]);

  // 143-2: look for the row of the place in older pages, or end the search.
  useEffect(() => {
    if (placeStep === "gone" || (place && place.channelID === channelID && place.atBottom)) {
      onPlaceDoneRef.current?.();
    } else if (placeStep === "wait" && anchorRef.current === "place") {
      requestOlderRef.current();
    }
  }, [placeStep, oldestSeq, olderWaiting, messages.length, channelID]);

  // 143-4b: a page that waits joins the feed when the scroll is at rest.
  useEffect(() => {
    if (!held) return;
    const t = window.setInterval(() => {
      if (!phaseRef.current.resting(performance.now())) return;
      heldRef.current = false;
      setReleases((n) => n + 1);
    }, 50);
    return () => window.clearInterval(t);
  }, [held]);

  // 143-4b: the row under the top edge before the page joins. The feed on
  // screen is still the old one here, so this is the last look at it. The row
  // is exact. The height is not, if a row grew since the last render.
  const prependRowRef = useRef<KeepAnchor | null>(null);
  prependRowRef.current =
    shownOldest !== null && oldestSeq != null && oldestSeq < shownOldest
      ? topRowAnchor(rootRef.current, scrollParentOf(rootRef.current))
      : null;

  // Keep the same rows on screen when a page prepends above them. Manual
  // restoration (Safari has no overflow-anchor). Snapshot the scroll height
  // every pass. When the oldest seq in the feed moved DOWN, a page joined.
  // 143-4b: if prependRowRef holds a row, restoreKeep puts that row back at its
  // offset before paint. The height delta is only the fallback, for a feed
  // with no such row. It is exactly the prepended content only if no row grew
  // since the last render, so it is not the first choice. If the delta is
  // used: push scrollTop by it before paint.
  // No dep array on purpose: the snapshot must be from the render directly
  // before the prepend, or an interleaved append would inflate the delta.
  useLayoutEffect(() => {
    const el = scrollParentOf(rootRef.current);
    const oldest = oldestSeq ?? null;
    const prevOldest = prevOldestRef.current;
    const prevHeight = prevHeightRef.current;
    const sameChannel = pagingChannelRef.current === (channelID ?? null);
    pagingChannelRef.current = channelID ?? null;
    prevOldestRef.current = oldest;
    prevHeightRef.current = el ? el.scrollHeight : null;
    shownRef.current = { channel: channelID ?? null, oldest };
    if (!el || !sameChannel || prevOldest === null || oldest === null) return;
    if (oldest >= prevOldest || prevHeight === null) return;
    const row = prependRowRef.current;
    phaseRef.current.writing(performance.now());
    if (!row || !row.row.isConnected) {
      el.scrollTop += el.scrollHeight - prevHeight;
      return;
    }
    restoreKeep(row, el);
    if (pinnedRef.current) return;
    keepRef.current = row;
    if (!touchedRef.current) return;
    checkRow(row);
  });

  // The observer. Recreated after every landed page on purpose: observe()
  // fires an initial callback with the current intersection, and that is
  // what keeps auto-fill going while the feed is still too short to scroll
  // (a sentinel that never leaves the viewport never crosses a threshold).
  useEffect(() => {
    if (!paging || historyComplete || autoBlocked || olderWaiting) return;
    if (typeof IntersectionObserver === "undefined") return;
    const el = sentinelRef.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) requestOlderRef.current();
      },
      { root: scrollParentOf(el), rootMargin: OLDER_MARGIN },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [paging, historyComplete, autoBlocked, olderWaiting, channelID, oldestSeq]);

  // Phase 9.7d: resolved display settings + "now" for relative time.
  // We capture "now" once per render so all rows in a batch share the
  // same reference point; a setInterval would re-render every minute
  // for staleness, but that's out of scope for v1.
  const display_ = display ?? {
    showTimestamps: true,
    timestampFormat: "hms" as const,
    compactMode: false,
    userColors: [] as { handle: string; color: string; scope: "all" | "dm" }[],
    userColorsEnabled: true,
    selfColorHue: DEFAULT_SELF_HUE,
    userHues: {} as Record<string, number>,
    shortenLinks: true,
    nanoMarkdown: false,
    dayMarks: true,
  };
  const now = new Date();

  // 55-1: the paging row above the oldest message. Exactly one of: the end
  // cap (nothing older exists), a loading line (page in flight), the manual
  // button (auto-fill damped out on a reply-only stretch), or the sentinel the
  // observer watches. 143-4b: the sentinel shows a no-break space, so it has the
  // height of the loading line. A height change above the reader moves the
  // rows during a glide. While a page waits (held), the loading line shows.
  const pagingRow = !paging ? null : historyComplete ? (
    <div class="chalk-history-cap" data-testid="history-beginning">
      — beginning of channel —
    </div>
  ) : olderWaiting ? (
    <div class="chalk-history-cap chalk-history-cap--loading" data-testid="history-loading">
      loading older…
    </div>
  ) : autoBlocked ? (
    <button
      type="button"
      class="chalk-history-more"
      data-testid="history-load-older"
      onClick={() => {
        emptyStreakRef.current = 0;
        landingPagesRef.current = 0;
        setAutoBlocked(false);
        requestOlder();
      }}
    >
      load older messages
    </button>
  ) : (
    <div
      ref={sentinelRef}
      class="chalk-history-cap chalk-history-sentinel"
      data-testid="history-sentinel"
      aria-hidden="true"
    >
      {"\u00a0"}
    </div>
  );

  if (messages.length === 0) {
    return (
      <div
        ref={rootRef}
        class={`chalk-messages chalk-messages--empty ${ephemeral ? "chalk-messages--ephemeral" : ""}`}
        data-testid="messages"
      >
        {/* A feed can be visibly empty while replies fill the loaded window
            (the extreme of the starvation this slice fixes) -- the sentinel
            must render here too or auto-fill could never start. Suppressed
            until the initial page lands (oldestSeq set), and the "beginning"
            cap is noise above "no messages yet", so complete shows nothing. */}
        {oldestSeq != null && !historyComplete && pagingRow}
        {/* 133-6: a titled empty feed shows the mark and the title above the hint. */}
        {emptyTitle ? (
          <div class="chalk-empty">
            <Logo class="chalk-empty-mark" tone="theme" />
            <p class="chalk-empty-title">{emptyTitle}</p>
            <p class="chalk-empty-hint">{empty ?? "say something."}</p>
          </div>
        ) : (
          <p class="chalk-empty-hint">{empty ?? "no messages yet. say something."}</p>
        )}
      </div>
    );
  }

  return (
    <div ref={rootRef} class={`chalk-messages ${display_.compactMode ? "chalk-messages--compact" : ""} ${display_.showTimestamps ? "" : "chalk-messages--no-time"} ${ephemeral ? "chalk-messages--ephemeral" : ""}`} data-testid="messages">
      {pagingRow}
      {(() => {
        // 33-3: the handles a mention may resolve to in this channel. Only
        // members get highlighted, so "@nobody" reads as ordinary text
        // instead of implying someone was pinged.
        const knownHandles = new Set<string>();
        for (const h of handleByUser.values()) knownHandles.add(h.toLowerCase());
        if (ownHandle) knownHandles.add(ownHandle.toLowerCase());
        // Phase 9.7e: lowercase-keyed lookup of user color rules
        // that apply in the current channel. Scope "all" always
        // applies; "dm" only when isDM is true. First-match wins,
        // so we build a Map (later identical-handle rules are
        // overwritten by earlier ones via set-once-if-absent).
        const colorByHandle = new Map<string, string>();
        for (const rule of display_.userColors) {
          if (!rule.handle || !rule.color) continue;
          if (rule.scope === "dm" && !isDM) continue;
          const key = rule.handle.toLowerCase();
          if (!colorByHandle.has(key)) colorByHandle.set(key, rule.color);
        }
        // Phase 9.7k: size the sender column to the WIDEST label actually in
        // this view, not a fixed 8ch. Short-name channels ("you", "alice9")
        // tighten up; a long handle widens the column just enough. Capped at
        // 10ch: past that the label wraps (white-space: normal on the cell)
        // rather than pushing the body arbitrarily far right. Min 4ch so a
        // channel of only "you" still has a sane gutter.
        //
        // Computed from the labels we're about to render, via the same
        // senderLabelOf the rows and the menu use -- three copies of this
        // expression is how the column and the name drift apart.
        let maxNameLen = 4;
        for (const mm of messages) {
          const label = senderLabelOf(mm);
          if (label.length > maxNameLen) maxNameLen = label.length;
        }
        // Cap so an outlier name wraps instead of shoving every body right.
        // 112-3: the picture sits in this column too, so it needs about two
        // more characters of room -- otherwise every handle ellipsises the
        // moment somebody in the channel sets one.
        const senderColCh = Math.min(maxNameLen, 10) + (showAvatars ? 2 : 0);

        // 113-1: where the calendar-day boundaries fall in what we are about
        // to render -- derived from the rows themselves every pass, so paging,
        // edits and deletions need no bookkeeping. Empty for a feed that is
        // all from today, which is what keeps a live channel unchanged.
        // 113-3: and off for a reader who has turned them off.
        const dayMarks =
          !display_.dayMarks
            ? new Map<number, string>()
            : dayMarkIndices(messages.map((msg) => msg.ts), now);

        return messages.map((m, mi) => {
        // "Own" detection prefers user_id matching when both sides
        // are known; falls back to device matching otherwise. This
        // means if you have multiple devices for the same account,
        // your own messages from another device still render as "you".
        const ownByUser = ownUserID !== null && ownUserID !== undefined
          && m.senderUserID !== "" && m.senderUserID === ownUserID;
        const ownByDevice = ownDevice !== null && m.sender === ownDevice;
        const own = ownByUser || ownByDevice;
        // 137-2: a day mark or the unread divider always starts a new run.
        const cont =
          mi > 0 &&
          !dayMarks.has(mi) &&
          mi !== dividerIndex &&
          continuesRun(messages[mi - 1], m);
        // Sender label: prefer member handle (resolved via
        // sender_user_id), fall back to device-id slice for legacy
        // / purged-user messages. `handle` is still wanted on its own for
        // the colour rules and the hover card, which key off the real
        // handle and must not see a device-id fallback.
        const handle = m.senderUserID
          ? handleByUser.get(m.senderUserID)
          : undefined;
        const senderLabel = senderLabelOf(m);
        // 33-4: highlight only what was unread on arrival. The upper bound
        // is what stops messages arriving while you read from joining the
        // highlighted block.
        const isUnread =
          unreadMark !== undefined &&
          m.seq > unreadMark.afterSeq &&
          m.seq <= unreadMark.throughSeq;
        // 57-4: a linkpreview-marked body splits into the accompanying text
        // (rendered as the normal body, mentions and all) and a card that
        // breaks out below like an attachment. "hidden" (the viewer's
        // display pref) keeps just the text; the thumbnail then shows as a
        // plain image attachment via the normal row below. A corrupt or
        // hostile payload degrades to mode "text" -- the raw body renders
        // as-is and nothing else happens.
        // 74-3: a code-marked body splits the same way -- caption plus a card
        // that breaks out below. Checked first because only one sentinel can
        // be the body's prefix, so a match here settles the row.
        // 163-3: a message from a blocked user shows as one line with a "show"
        // button. A collapsed row has no code card, link preview, GIF,
        // attachments, or edited marker. Deleted rows stay as they are.
        const collapsed =
          !m.deleted &&
          m.senderUserID !== "" &&
          (blockedUserIDs?.has(m.senderUserID) ?? false) &&
          !revealed.has(m.id);
        const cr = m.deleted || collapsed ? null : decideCodeRender(m.body);
        const codeBlock = cr !== null && cr.mode === "code" ? cr : null;
        const lp =
          m.deleted || collapsed || codeBlock
            ? null
            : decideLinkPreviewRender(m.body, linkPreviewHide ?? false);
        const lpPreview = lp !== null && lp.mode === "preview" ? lp : null;
        const displayBody = codeBlock
          ? codeBlock.text
          : lp !== null && lp.mode !== "text"
          ? lp.text
          : m.body;
        // giphy-layout: a giphy-marked body renders as a gated GIF that
        // BREAKS OUT to the row's left edge (grid-column 1/-1), exactly
        // like an attachment image -- not inline in the narrow body
        // column. Non-giphy bodies render as plain text in the body span.
        const gr =
          m.deleted || collapsed || codeBlock !== null || (lp !== null && lp.mode !== "text")
            ? null
            : decideGiphyRender(m.body, giphyPref ?? "unset");
        const isGiphy = gr !== null && gr.mode !== "text";
        // The body span renders nothing (no text, no deletion notice, no
        // edited marker); media on such rows pulls up beside the sender.
        const noBody = !m.deleted && !collapsed && (isGiphy || displayBody.trim() === "") && !m.editedAt;
        return (
          <Fragment key={m.id}>
          {/* 113-1: the day mark goes ABOVE the unread divider when both land
              on the same row -- "new messages" has to stay immediately over
              the first unread message, because the landing scroll aims at it
              and the reader reads it as "everything below this is new". */}
          {dayMarks.has(mi) && (
            <div class="chalk-day-divider" data-testid="day-divider">
              <span class="chalk-day-divider-label">{dayMarks.get(mi)}</span>
            </div>
          )}
          {mi === dividerIndex && (
            <div
              class="chalk-unread-divider"
              ref={dividerRef}
              data-testid="unread-divider"
            >
              <span class="chalk-unread-divider-label">new messages</span>
            </div>
          )}
          <div
            class="chalk-message-group"
            onMouseEnter={() => (hoverRef.current = m.id)}
            onMouseLeave={() => {
              if (hoverRef.current === m.id) hoverRef.current = null;
            }}
          >
          <div
            class={`chalk-message ${own ? "chalk-message--own" : ""} ${isUnread ? "chalk-message--unread" : ""} ${display_.showTimestamps ? "" : "chalk-message--no-time"} ${editingMessageID === m.id ? "chalk-message--editing" : ""} ${menu?.id === m.id ? "chalk-message--menu-open" : ""} ${flashMessageID === m.id ? "chalk-message--flash" : ""} ${noBody ? "chalk-message--no-body" : ""} ${cont ? "chalk-message--cont" : ""}`}
            style={`--chalk-msg-sender-col:${senderColCh}ch`}
            data-testid="message"
            data-message-id={m.id}
            title={display_.showTimestamps ? undefined : m.ts.toLocaleString()}
            onContextMenu={(e) => {
              const row = e.currentTarget as HTMLElement;
              if (wantsNativeContextMenu(e.target, row)) return;
              if (menuItemsFor(m).length === 0) return;
              e.preventDefault();
              openMenu(m, e.clientX, e.clientY);
            }}
            onPointerDown={(e) => {
              if (e.pointerType === "mouse") return; // right-click covers desktop
              cancelLongPress();
              longPressFired.current = false;
              if (menuItemsFor(m).length === 0) return;
              const x = e.clientX;
              const y = e.clientY;
              pressOrigin.current = { x, y };
              longPressTimer.current = window.setTimeout(() => {
                longPressFired.current = true;
                openMenu(m, x, y);
              }, LONG_PRESS_MS);
            }}
            // A press that turns into a scroll or a drag is not a press.
            onPointerMove={(e) => {
              const o = pressOrigin.current;
              if (!o) return;
              if (pressWandered(o, { x: e.clientX, y: e.clientY })) cancelLongPress();
            }}
            onPointerUp={cancelLongPress}
            onPointerLeave={cancelLongPress}
            onPointerCancel={cancelLongPress}
            onClick={(e) => {
              // The browser synthesises a click when the finger lifts. It
              // would reach the menu's own document-level dismissal and close
              // the menu the press just opened, so it stops here -- and it is
              // cancelled outright, because a press that started on a link
              // would otherwise navigate away to it.
              if (longPressFired.current) {
                longPressFired.current = false;
                e.preventDefault();
                e.stopPropagation();
              }
            }}
          >
            {(() => {
              // 41-3: the menu's handle, in the row's left padding. It has to
              // live outside the grid columns -- the strip this replaces was
              // an overlay on the row's right edge, and it painted over the
              // text of every message longer than half a line.
              if (menuItemsFor(m).length === 0) return null;
              return (
                <button
                  type="button"
                  class="chalk-message-marker"
                  title="message actions (r)"
                  aria-label="message actions"
                  aria-haspopup="menu"
                  aria-expanded={menu?.id === m.id}
                  data-testid={`message-marker-${m.id}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (menu?.id === m.id) {
                      closeMenu();
                      return;
                    }
                    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
                    openMenu(m, r.left, r.bottom + 2);
                  }}
                >
                  <span aria-hidden="true">⋮</span>
                </button>
              );
            })()}
            {display_.showTimestamps && (
              <span class="chalk-message-time" title={m.ts.toLocaleString()}>
                {fmtTimeAs(m.ts, display_.timestampFormat, now)}
              </span>
            )}
            {(() => {
              // Phase 9.7f: resolve the sender's hue (own -> self color,
              // otherwise explicit pick / legacy 9.7e hex / auto hash). The
              // hue goes out as a CSS custom property and the theme supplies
              // saturation + lightness, so one stored value reads correctly
              // on both dark and light themes.
              const nickHue = resolveNickHue({
                enabled: display_.userColorsEnabled,
                own,
                handle,
                selfHue: display_.selfColorHue,
                userHues: display_.userHues,
                legacyColorByHandle: colorByHandle,
              });
              // 92-6: the name carries no `title`. The sender column is
              // capped at 10ch and ellipsis-truncates, so the browser's
              // tooltip was the only way to read a long handle -- and it also
              // said the account and device, which the card's footer keeps.
              // Mouse only: in the feed a long press is already the message
              // menu, and the DOM text is the full handle either way, so a
              // screen reader never needed the tooltip.
              return (
                <span
                  class={`chalk-message-sender ${nickHue !== null ? "chalk-message-sender--tinted" : ""}`}
                  style={nickHue !== null ? nickTintStyle(nickHue) : undefined}
                  onPointerEnter={(e) => {
                    if (e.pointerType !== "mouse") return;
                    armSenderCard(
                      {
                        userID: m.senderUserID ?? "",
                        device: m.sender,
                        handle: handle ?? null,
                        hue: nickHue,
                        own,
                      },
                      e.currentTarget as HTMLElement,
                      HOVER_CARD_DELAY_MS,
                      "below",
                    );
                  }}
                  onPointerLeave={closeSenderCard}
                  onPointerDown={closeSenderCard}
                >
                  {/* 112-3: inside the sender cell, never beside it. The
                      row is a three-column grid (time | sender | body); a
                      fourth child of it lands in a column of its own and
                      shoves the message text out of the layout. One line
                      tall, and an empty box of the same width when this
                      sender has no picture, so names stay in a straight
                      column. */}
                  {showAvatars && (
                    <Avatar
                      channelID={channelID ?? ""}
                      attachmentID={
                        m.senderUserID && avatarFor ? avatarFor(m.senderUserID) : null
                      }
                      controller={attachmentController ?? null}
                      alt=""
                      size="line"
                      reserve
                    />
                  )}
                  {senderLabel}
                </span>
              );
            })()}
            <span class="chalk-message-body" data-testid="message-body">
              {/* 87-3: the clock mark, a ReminderIcon. One element, the first
                  child of the body span. On a pointer that can hover, theme.css
                  moves it to the left gutter, where the marker is. With
                  (hover: none) it stays inline before the text. Only a pending
                  reminder shows it, and a deleted row shows none. */}
              {(() => {
                const reminder = m.deleted ? undefined : pendingReminders?.get(m.id);
                if (!reminder) return null;
                return (
                  <span
                    class="chalk-message-reminder"
                    title={`reminder: ${new Date(reminder.dueAt).toLocaleString()}`}
                    data-testid={`message-reminder-${m.id}`}
                  >
                    <ReminderIcon />
                  </span>
                );
              })()}
              {m.deleted ? (
                <span class="chalk-message-deleted" data-testid="message-deleted">
                  message deleted
                </span>
              ) : collapsed ? (
                // 163-3: the placeholder replaces the body. "show" opens this one row.
                <span class="chalk-message-blocked" data-testid="message-blocked">
                  message from a blocked user{" "}
                  <button
                    type="button"
                    class="chalk-message-blocked-show"
                    data-testid="message-blocked-show"
                    onClick={() => setRevealed((prev) => new Set(prev).add(m.id))}
                  >
                    show
                  </button>
                </span>
              ) : isGiphy ? null : (
                // 33-3: mentions of channel members render highlighted,
                // with the user's own mention louder. Segments are text
                // nodes either way -- nothing here is parsed as markup.
                <MessageBody
                  body={displayBody}
                  known={knownHandles}
                  ownHandle={ownHandle}
                  shortenLinks={display_.shortenLinks}
                  nanoMarkdown={display_.nanoMarkdown}
                />
              )}
              {/* 37-3: only one version of a message is ever stored, so
                  this marks that the text changed after it was sent
                  without offering any history to look at. */}
              {!m.deleted && !collapsed && m.editedAt && (
                // 83-3: the marker also carries the revision-chain verdict.
                // "verified" needs no extra chrome; anything else renders the
                // honest unverified-recency hint rather than false trust.
                <span
                  class={
                    "chalk-message-edited" +
                    (m.editAncestry && m.editAncestry !== "verified"
                      ? " chalk-message-edited-unverified"
                      : "")
                  }
                  title={
                    `edited ${fmtTimeAs(m.editedAt, display_.timestampFormat, now)}` +
                    (m.editAncestry === "verified"
                      ? " — edit history verified"
                      : m.editAncestry === "forked"
                        ? " — ⚠ this edit does not extend the version previously shown"
                        : m.editAncestry === "unknown"
                          ? " — edit history not verified"
                          : "")
                  }
                  data-testid={`message-edited-${m.id}`}
                >
                  (edited)
                </span>
              )}
              {/* 83-2: envelope verification verdict. Nothing for the healthy
                  "verified" state; one uniform quiet label for pre-83
                  history; unmistakable warnings for the fail-closed states.
                  Content is always shown -- the label is the boundary. */}
              {!m.deleted && verifyLabel(m.verify) !== "" && (
                <span
                  class={`chalk-message-verify chalk-message-verify-${m.verify}`}
                  title={verifyTitle(m.verify)}
                  data-testid={`message-verify-${m.id}`}
                >
                  {verifyLabel(m.verify)}
                </span>
              )}
            </span>
            {gr && gr.mode !== "text" && (
              <div class="chalk-message-giphy" data-testid="message-giphy">
                <GiphyView render={gr} onRequestEnableGiphy={onRequestEnableGiphy} />
              </div>
            )}
            {/* 74-3: the code card. Unlike the preview card it claims none of
                the row's attachments -- a snippet and a file are independent
                things to send -- so the generic block below still renders. */}
            {codeBlock && (
              <div class="chalk-message-code" data-testid="message-code-wrap">
                <CodeBlockView payload={codeBlock.payload} />
              </div>
            )}
            {/* 57-4: the preview card. It owns ALL of the row's attachments
                (thumb inside the card, the rest as a normal row), so the
                generic attachments block below is suppressed for it. */}
            {lpPreview && (
              <div class="chalk-message-linkpreview" data-testid="message-linkpreview-wrap">
                <LinkPreviewView
                  payload={lpPreview.preview}
                  channelID={m.channelID}
                  attachments={m.attachments}
                  controller={attachmentController}
                />
              </div>
            )}
            {/* att-2: encrypted attachments. Each decrypts independently and
                fails closed to a locked placeholder if the key is missing.
                Suppressed on deleted rows. 101-1: two or more images tile
                into a grid (AttachmentGroup); files keep their rows. */}
            {/* 163-3: a collapsed row does not fetch or decrypt its attachments. */}
            {!m.deleted && !collapsed && !lpPreview && attachmentController && m.attachments && m.attachments.length > 0 && (
              <div class="chalk-message-attachments" data-testid="message-attachments">
                <AttachmentGroup
                  channelID={m.channelID}
                  attachments={m.attachments}
                  controller={attachmentController}
                />
              </div>
            )}
          </div>
          {/* 37-5: reaction chips (ReactionBar.tsx, which also owns the 75-1
              "who reacted" card). Suppressed on tombstoned rows (the server
              scrubs reactions with the body), and rendered only when there is
              something to show -- an always-present empty bar would add a row
              of dead space to every message in the feed. Adding the FIRST
              reaction therefore happens from the row menu, not from here. */}
          {!m.deleted && onToggleReaction && (() => {
            const sets = reactions?.[m.id];
            if (!sets || sets.length === 0) return null;
            return (
              <ReactionBar
                message={m}
                sets={sets}
                ownUserID={ownUserID}
                handleByUser={handleByUser}
                onToggle={onToggleReaction}
                sheet={isMobile}
              />
            );
          })()}
          {/* Phase 10b: thread indicator. Only rendered for messages
              that are themselves thread heads (no parentID) AND that
              have at least one reply. Clicking opens the thread. */}
          {!m.parentID && (m.replyCount ?? 0) > 0 && onOpenThread && (() => {
            // Phase 10d: compute unread state.
            const seen = threadSeen?.[m.id] ?? 0;
            const lastSeq = m.lastReplySeq ?? 0;
            const hasUnread = lastSeq > seen;
            // Phase 10e: resolve the last-reply preview's sender label.
            // Mirrors the main row's "you" logic: if the sender_user_id
            // matches ownUserID, show "you"; else look up in members.
            let previewSenderLabel: string | null = null;
            // 163-3: the preview does not show the body of a reply from a blocked user.
            if (m.lastReplyBody && m.lastReplySenderUserID && !blockedUserIDs?.has(m.lastReplySenderUserID)) {
              if (ownUserID && m.lastReplySenderUserID === ownUserID) {
                previewSenderLabel = "you";
              } else {
                const handle = handleByUser.get(m.lastReplySenderUserID);
                if (handle) previewSenderLabel = handle;
              }
            }
            return (
              // Phase 9.7j: wrapper carries the body-column indent. It must,
              // because `ch` is font-relative: the indicator (12px) and the
              // preview (11px) would each resolve the same ch-based offset to
              // a different width. The wrapper sits at the base font size, so
              // the offset matches the message grid exactly.
              <div class="chalk-message-thread-meta">
                <button
                  type="button"
                  class={`chalk-message-thread-indicator ${hasUnread ? "chalk-message-thread-indicator--unread" : ""}`}
                  onClick={() => onOpenThread(m.id, m.id)}
                  data-testid={`thread-indicator-${m.id}`}
                >
                  ↳ {m.replyCount} {(m.replyCount === 1) ? "reply" : "replies"}
                  {hasUnread && (
                    <span class="chalk-message-thread-indicator-new"> · new</span>
                  )}
                </button>
                {previewSenderLabel && m.lastReplyBody && (
                  <button
                    type="button"
                    class="chalk-message-thread-preview"
                    onClick={() => onOpenThread(m.id, m.id)}
                    title={m.lastReplyBody}
                    data-testid={`thread-preview-${m.id}`}
                  >
                    <span class="chalk-message-thread-preview-sender">
                      {previewSenderLabel}:
                    </span>{" "}
                    <span class="chalk-message-thread-preview-body">
                      {m.lastReplyBody}
                    </span>
                  </button>
                )}
              </div>
            );
          })()}
          </div>
          </Fragment>
        );
      });
      })()}
      <div ref={endRef} />
      {/* One menu for the whole feed, resolved from the id at render time so
          it always acts on the message as it stands now. */}
      {menu && (() => {
        const m = messages.find((x) => x.id === menu.id);
        if (!m) return null; // the message went away while the menu was open
        return (
          <MessageMenu
            items={menuItemsFor(m)}
            // 137-2: the phone hides the time of a follow-up row, so the menu shows it.
            when={m.ts.toLocaleString()}
            x={menu.x}
            y={menu.y}
            sheet={isMobile}
            onClose={closeMenu}
            onQuickReact={(emoji) => {
              closeMenu();
              onToggleReaction?.(m, emoji);
            }}
            onPick={(item) => {
              closeMenu();
              switch (item.kind) {
                case "react":
                  onPickReaction?.(m);
                  break;
                case "reply":
                  onOpenThread?.(m.id, m.threadID ?? m.id);
                  break;
                case "quote":
                  // 107-3: the "> " text is built here, where the sender
                  // label lives; the caller only decides which composer it
                  // lands in. Nothing is sent -- this is a paste the user
                  // can still edit or delete.
                  onQuoteMessage?.(buildQuote(senderLabelOf(m), m.body));
                  break;
                case "copy":
                  // 74-4: through clipboardText -- the raw body of a snippet,
                  // preview or gif message is sentinel framing plus payload
                  // JSON, which is not what anyone means by "copy".
                  navigator.clipboard?.writeText(clipboardText(m.body)).catch(() => {});
                  break;
                case "remind":
                  // 87-3: the caller owns the modal and the store. This list
                  // only hands over the message.
                  onRemindMessage?.(m);
                  break;
                case "edit":
                  onEditMessage?.(m);
                  break;
                case "delete":
                  onDeleteMessage?.(m);
                  break;
                // 162-2: the dialog of the caller does the send.
                case "report":
                  onReportMessage?.(m, senderLabelOf(m));
                  break;
                case "block":
                  onBlockSender?.(m.senderUserID, senderLabelOf(m));
                  break;
              }
            }}
          />
        );
      })()}
      {/* 92-6: one card for the whole feed, next to the menu for the same
          reason -- a fixed-position overlay owned by the list, not by a row
          that scrolls out from under it. */}
      {senderCard && (
        <PersonCard
          avatar={(() => {
            // 112-4: the feed's card knows its channel, so it uses that
            // channel's copy directly.
            const id =
              senderCard.data.userID && avatarFor ? avatarFor(senderCard.data.userID) : null;
            if (!id) return null;
            return (
              <Avatar
                channelID={channelID ?? ""}
                attachmentID={id}
                controller={attachmentController ?? null}
                alt=""
                size="card"
                userID={senderCard.data.userID ?? undefined} // 115-6
                live={presence?.[senderCard.data.userID ?? ""] === "online"} // 115-7
              />
            );
          })()}
          x={senderCard.x}
          y={senderCard.y}
          info={senderCardInfo({
            ...senderCard.data,
            presence: presence?.[senderCard.data.userID],
            displayName: displayNames?.[senderCard.data.userID],
            lastSeenMS: lastSeen?.[senderCard.data.userID],
            now,
          })}
          testID="sender-hover-card"
        />
      )}
    </div>
  );
}
