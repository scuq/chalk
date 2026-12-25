// The per-message context menu.
//
// Replaces the hover button strip that used to sit on the row's right edge:
// it overlapped the text of any message longer than half a line, and it made
// acting on a message a trip across the whole feed. On the desktop, this
// opens where the pointer already is, from the row's left-gutter marker, a
// right-click, a long-press, or the "r" shortcut.
//
// 156-1: On the phone layout, the menu is a sheet at the bottom of the screen
// and not a popover at the pointer. See MessageSheet.
//
// position:fixed rather than absolute because the feed (.chalk-main) is an
// overflow:auto scroller -- an absolutely positioned menu on one of the last
// rows gets clipped by it, which is exactly what the old "..." menu did.

import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import {
  QUICK_REACTIONS,
  clampMenuPosition,
  showsQuickReactions,
  type MessageMenuItem,
} from "../chat/message-menu";
import { sheetArmed } from "../chat/press";
import { useLiftGuard } from "./useLiftGuard";

interface Props {
  items: MessageMenuItem[];
  /** The full timestamp of the message. The phone shows it as the first line of the menu. */
  when?: string;
  /** Viewport coordinates of the anchor: the pointer, or the marker's corner. */
  x: number;
  y: number;
  onPick: (item: MessageMenuItem) => void;
  onQuickReact: (emoji: string) => void;
  onClose: () => void;
  // 156-1: When true, the menu is a bottom sheet and ignores x and y.
  sheet?: boolean;
}

const LABELS: Record<MessageMenuItem["kind"], string> = {
  react: "react...",
  reply: "reply in thread",
  quote: "quote",
  copy: "copy text",
  remind: "remind me...", // 87-3: unused, the menu shows item.label. The Record needs every kind
  edit: "edit",
  delete: "delete",
  report: "report...",
  block: "block sender...",
};

// 156-1: MessageMenu shows MessageSheet when the sheet prop is set. In all
// other cases it shows MessagePopover.
export function MessageMenu(props: Props) {
  return props.sheet ? <MessageSheet {...props} /> : <MessagePopover {...props} />;
}

// 156-1: The anchored menu for the desktop. It opens at the pointer. Near the
// bottom edge it flips above the pointer, so the last row can sit next to
// the press point. For this reason the phone layout does not use it.
function MessagePopover({ items, when, x, y, onPick, onQuickReact, onClose }: Props) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);

  // Measure, then place. Rendering once hidden at the raw anchor and folding
  // the real box back inside the viewport beats guessing at dimensions --
  // the height depends on which items apply, and every size here is in `ch`
  // against a user-adjustable font scale.
  //
  // items.length rather than items in the deps: the caller builds the array
  // fresh on every render, so depending on its identity would re-measure ->
  // setPos -> re-render forever. The equality guard closes the same loop from
  // the other end.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const next = clampMenuPosition(
      { x, y },
      { w: r.width, h: r.height },
      { w: window.innerWidth, h: window.innerHeight },
    );
    setPos((prev) => (prev && prev.left === next.left && prev.top === next.top ? prev : next));
  }, [x, y, items.length]);

  // Escape, a click anywhere outside, or the feed scrolling out from under
  // the anchor. The last one matters because a fixed menu does not travel
  // with its row -- it would otherwise hang over an unrelated message.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    document.addEventListener("click", onClose);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", onClose, true);
    window.addEventListener("resize", onClose);
    return () => {
      document.removeEventListener("click", onClose);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onClose, true);
      window.removeEventListener("resize", onClose);
    };
  }, [onClose]);

  if (items.length === 0) return null;

  // Edit, delete, report, and block are not about taking part in the
  // conversation. Edit and delete are about owning or moderating a message,
  // and delete is irreversible. Report goes to the operator, and it sends the
  // name of the reporter. Block ends the contact with the sender. All four
  // sit below a rule, away from the items the pointer lands on first.
  const ownerKinds = new Set(["edit", "delete", "report", "block"]);
  const common = items.filter((i) => !ownerKinds.has(i.kind));
  const owner = items.filter((i) => ownerKinds.has(i.kind));

  const renderItem = (item: MessageMenuItem) => (
    <button
      key={item.kind}
      type="button"
      role="menuitem"
      class={`chalk-msgmenu-item chalk-msgmenu-item--${item.kind}`}
      onClick={() => onPick(item)}
      data-testid={`message-menu-${item.kind}`}
    >
      {item.kind === "delete" || item.kind === "remind" ? item.label : LABELS[item.kind]}
    </button>
  );

  return (
    <div
      ref={ref}
      class="chalk-msgmenu"
      role="menu"
      aria-label="message actions"
      data-testid="message-menu"
      style={
        pos
          ? `left:${pos.left}px;top:${pos.top}px`
          : `left:${x}px;top:${y}px;visibility:hidden`
      }
      onClick={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.preventDefault()}
    >
      {when && (
        <div class="chalk-msgmenu-when" data-testid="message-menu-when">
          {when}
        </div>
      )}
      {showsQuickReactions(items) && (
        <div class="chalk-msgmenu-quick" data-testid="message-menu-quick">
          {QUICK_REACTIONS.map((emoji) => (
            <button
              key={emoji}
              type="button"
              role="menuitem"
              class="chalk-msgmenu-quick-btn"
              aria-label={`react with ${emoji}`}
              title={`react with ${emoji}`}
              onClick={() => onQuickReact(emoji)}
              data-testid={`message-menu-quick-${emoji}`}
            >
              {emoji}
            </button>
          ))}
        </div>
      )}
      {common.length > 0 && <div class="chalk-msgmenu-group">{common.map(renderItem)}</div>}
      {owner.length > 0 && <div class="chalk-msgmenu-group">{owner.map(renderItem)}</div>}
    </div>
  );
}

// 156-1: The message menu as a bottom sheet for the phone layout. The sheet
// has no anchor at the press point, so the flip of the popover cannot happen.
// Order: the time, the quick reactions, the common items, and then edit and
// delete in an owner group. A tap on an item, a quick reaction, or the
// backdrop does nothing until the sheet is armed (SHEET_ARM_MS after it
// opened). This stops a slip right after the menu appears. Escape closes the
// sheet. Scroll does not close it, because a sheet has no anchor row.
// 156-3: When the finger lifts after the long press, iOS sends a click to the
// element under it, often the backdrop. useLiftGuard drops that one click.
function MessageSheet({ items, when, onPick, onQuickReact, onClose }: Props) {
  useLiftGuard(); // 156-3: drop the lift click of the opening press
  // The time of opening, for the arming delay.
  const openedAt = useRef(performance.now());
  const armed = () => sheetArmed(openedAt.current, performance.now());

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  if (items.length === 0) return null;

  const ownerKinds = new Set(["edit", "delete", "report", "block"]);
  const common = items.filter((i) => !ownerKinds.has(i.kind));
  const owner = items.filter((i) => ownerKinds.has(i.kind));

  const renderItem = (item: MessageMenuItem) => (
    <button
      key={item.kind}
      type="button"
      role="menuitem"
      class={`chalk-pcall-sheet-item chalk-msgsheet-item chalk-msgsheet-item--${item.kind}`}
      onClick={() => armed() && onPick(item)}
      data-testid={`message-menu-${item.kind}`}
    >
      {item.kind === "delete" || item.kind === "remind" ? item.label : LABELS[item.kind]}
    </button>
  );

  return (
    <div
      class="chalk-msgsheet-backdrop"
      data-testid="message-menu-backdrop"
      onClick={(e) => {
        e.stopPropagation();
        if (armed()) onClose();
      }}
      onContextMenu={(e) => e.preventDefault()}
    >
      <div
        class="chalk-pcall-sheet chalk-msgsheet"
        role="menu"
        aria-label="message actions"
        data-testid="message-menu"
        onClick={(e) => e.stopPropagation()}
      >
        <span class="chalk-pcall-grip" aria-hidden="true" />
        {when && (
          <div class="chalk-pcall-sheet-head" data-testid="message-menu-when">
            {when}
          </div>
        )}
        {showsQuickReactions(items) && (
          <div class="chalk-msgsheet-quick" data-testid="message-menu-quick">
            {QUICK_REACTIONS.map((emoji) => (
              <button
                key={emoji}
                type="button"
                role="menuitem"
                class="chalk-msgmenu-quick-btn"
                aria-label={`react with ${emoji}`}
                onClick={() => armed() && onQuickReact(emoji)}
                data-testid={`message-menu-quick-${emoji}`}
              >
                {emoji}
              </button>
            ))}
          </div>
        )}
        {common.length > 0 && <div class="chalk-msgsheet-group">{common.map(renderItem)}</div>}
        {owner.length > 0 && (
          <div class="chalk-msgsheet-group chalk-msgsheet-group--owner">{owner.map(renderItem)}</div>
        )}
      </div>
    </div>
  );
}
