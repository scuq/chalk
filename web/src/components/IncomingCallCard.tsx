import { CallIcon } from "./icons";

// 149-4: The card of an incoming DM call.

interface Props {
  callerName: string;
  onAccept: () => void;
  onDecline: () => void;
}

/** IncomingCallCard shows a fixed card at the top centre of the window. It
 * names the caller and has a decline button and an accept button. callerName
 * is the display name of the caller. */
export function IncomingCallCard({ callerName, onAccept, onDecline }: Props) {
  return (
    <div
      class="chalk-incoming-call"
      role="alertdialog"
      aria-label={`incoming call from ${callerName}`}
      data-testid="incoming-call"
    >
      <span class="chalk-incoming-call-icon">
        <CallIcon size={18} />
      </span>
      <span class="chalk-incoming-call-text">
        <span class="chalk-incoming-call-name">{callerName}</span>
        <span class="chalk-incoming-call-sub">is calling you</span>
      </span>
      <button
        type="button"
        class="chalk-button chalk-button--danger"
        onClick={onDecline}
        data-testid="incoming-call-decline"
      >
        decline
      </button>
      <button
        type="button"
        class="chalk-button chalk-button--primary"
        onClick={onAccept}
        data-testid="incoming-call-accept"
      >
        accept
      </button>
    </div>
  );
}
