// What a message's context menu contains, and where it fits on screen.
//
// The row used to carry three hover-revealed buttons pinned to its right
// edge. They painted over the text of any message longer than half a line,
// and reaching them meant crossing the whole feed. Everything now lives in
// one pointer-anchored menu; this module is the part of it worth testing
// without a DOM.

/** One-click reactions, offered above the rest of the menu.
 *
 * Deliberately a fixed list: nothing in the client tracks recently-used
 * emoji today, and six glyphs do not justify inventing persisted state for
 * it. Anything outside the six is one more click away under "react...". */
export const QUICK_REACTIONS = ["👍", "😄", "🎉", "❤️", "👀", "🚀"];

export type MessageMenuItem =
  | { kind: "react" }
  | { kind: "reply" }
  | { kind: "quote" }
  | { kind: "copy" }
  | { kind: "remind"; label: string } // 87-3: opens the reminder modal, label from the opts
  | { kind: "edit" }
  | { kind: "delete"; label: string }
  | { kind: "report" } // 162-2: opens the report dialog
  | { kind: "block" };

export interface MessageMenuOpts {
  deleted: boolean;
  canReact: boolean;
  canReply: boolean;
  /** 107-3: is there anything a quote could carry? A separate question from
   *  hasText, which asks about the raw body: a gif's body is not empty, but
   *  what its sender SAID is, and quoting "" helps nobody. */
  canQuote: boolean;
  hasText: boolean;
  /** 87-3: is a reminder offered? The caller wires it for any message, own or
   *  not, so this is a capability check and not an ownership test. */
  canRemind: boolean;
  /** 87-3: the label of the remind item. The default is "remind me...". The
   *  caller passes "change reminder..." for a message that has a pending
   *  reminder. */
  remindLabel?: string;
  canEdit: boolean;
  canDelete: boolean;
  /** Democratic channels call it "propose deletion" -- see deletepolicy.ts. */
  deleteLabel?: string;
  /** 162-2: the report item. Absent means not offered. The caller offers it
   *  for a message that the viewer did not send. */
  canReport?: boolean;
  canBlock?: boolean;
}

/** The menu's items, in display order. Empty means there is nothing to
 *  offer, and the caller should not open a menu at all. A tombstoned row is
 *  the clearest case: its body is gone server-side, so every action on it is
 *  meaningless. */
export function buildMessageMenu(opts: MessageMenuOpts): MessageMenuItem[] {
  if (opts.deleted) return [];
  const items: MessageMenuItem[] = [];
  if (opts.canReact) items.push({ kind: "react" });
  if (opts.canReply) items.push({ kind: "reply" });
  // Above copy: "reply in thread" and "quote" are the two ways to answer,
  // and they belong together. Copy is not an answer, it is an exit.
  if (opts.canQuote) items.push({ kind: "quote" });
  if (opts.hasText) items.push({ kind: "copy" });
  // 87-3: after copy, so the items that every viewer can get stay together.
  // Before edit and delete, which depend on who sent the message.
  if (opts.canRemind) items.push({ kind: "remind", label: opts.remindLabel ?? "remind me..." });
  if (opts.canEdit) items.push({ kind: "edit" });
  if (opts.canDelete) items.push({ kind: "delete", label: opts.deleteLabel ?? "delete" });
  // 162-2: last, below delete.
  if (opts.canReport) items.push({ kind: "report" });
  if (opts.canBlock) items.push({ kind: "block" });
  return items;
}

/** Do the quick-reaction buttons apply? They are a shortcut for the "react"
 *  item, so they stand or fall with it. */
export function showsQuickReactions(items: MessageMenuItem[]): boolean {
  return items.some((i) => i.kind === "react");
}

/** Keep the menu at least this far from the viewport edge. */
const MENU_MARGIN_PX = 8;

export interface Point {
  x: number;
  y: number;
}

export interface Size {
  w: number;
  h: number;
}

/** Place a menu of `size` at `p`, folded back inside `viewport`.
 *
 * The menu is position:fixed (it has to be -- the feed is an overflow:auto
 * scroller that would otherwise clip it), so this works in viewport
 * coordinates. Past the bottom edge it flips ABOVE the anchor rather than
 * merely sliding up. This suits a mouse pointer. With a touch point (156-1),
 * the flip puts the last item next to the finger, so the phone layout uses a
 * bottom sheet and not this function. The right edge slides instead. The
 * final clamp wins over both, for a menu taller or wider than the viewport
 * itself. */
export function clampMenuPosition(p: Point, size: Size, viewport: Size): { left: number; top: number } {
  let left = p.x;
  if (left + size.w + MENU_MARGIN_PX > viewport.w) left = viewport.w - size.w - MENU_MARGIN_PX;
  if (left < MENU_MARGIN_PX) left = MENU_MARGIN_PX;

  let top = p.y;
  if (top + size.h + MENU_MARGIN_PX > viewport.h) top = p.y - size.h;
  if (top < MENU_MARGIN_PX) top = MENU_MARGIN_PX;

  return { left, top };
}
